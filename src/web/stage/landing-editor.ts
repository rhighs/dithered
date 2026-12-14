import { useEffect } from "react";
import {
  applyEdit,
  type ElementInfo,
  getEditableRoot,
  inspectEditableElement,
  isEditorMessage,
  type Landing,
} from "../../core/landing/index.ts";

export type SelectedElement = {
  id: string;
  node: string;
  revision: string;
  info: ElementInfo;
};

export type PreviewFrameMessage =
  | { kind: "ready" }
  | { kind: "scroll"; x: number; y: number }
  | { kind: "section-focused"; id: string | null }
  | { kind: "section-select"; id: string | null };

export function parsePreviewFrameMessage(raw: unknown): PreviewFrameMessage | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const message = raw as Record<string, unknown>;
  if (message["dither"] === "preview-ready") {
    return { kind: "ready" };
  }

  if (
    message["dither"] === "preview-scroll" &&
    typeof message["x"] === "number" &&
    Number.isFinite(message["x"]) &&
    typeof message["y"] === "number" &&
    Number.isFinite(message["y"])
  ) {
    return { kind: "scroll", x: message["x"], y: message["y"] };
  }

  if (
    message["dither"] === "section-focused" &&
    (message["id"] === null || typeof message["id"] === "string")
  ) {
    return { kind: "section-focused", id: message["id"] };
  }

  if (
    message["dither"] === "section-select" &&
    (message["id"] === null || typeof message["id"] === "string")
  ) {
    return { kind: "section-select", id: message["id"] };
  }

  return null;
}

export function postPreviewRestore(target: Window | null | undefined, x: number, y: number): void {
  target?.postMessage({ dither: "preview-restore", x, y }, "*");
}

export function postSectionFocus(
  target: Window | null | undefined,
  id: string | null,
  scroll: boolean,
): void {
  target?.postMessage({ dither: "section-focus", id, scroll }, "*");
}

export function postElementFocus(
  target: Window | null | undefined,
  selected: { id: string; node: string } | null,
): void {
  target?.postMessage(
    selected
      ? { dither: "element-focus", id: selected.id, node: selected.node }
      : { dither: "element-focus", id: null },
    "*",
  );
}

export function postElementAction(target: Window | null | undefined, action: string): void {
  target?.postMessage({ dither: "element-do", a: action }, "*");
}

export function useLandingEditorMessages(options: {
  enabled: boolean;
  getLanding: () => Landing;
  onCommitLanding: (next: Landing, continuous: boolean) => void;
  onSelectSection: (id: string | null) => void;
  onSelectElement: (selected: SelectedElement | null) => void;
  onUndo: () => void;
  onRedo: () => void;
  onError: (message: string) => void;
}): void {
  const {
    enabled,
    getLanding,
    onCommitLanding,
    onSelectSection,
    onSelectElement,
    onUndo,
    onRedo,
    onError,
  } = options;

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const onMessage = (event: MessageEvent): void => {
      const frame = document.querySelector<HTMLIFrameElement>(".lframe iframe");
      if (event.origin !== "null" || event.source !== frame?.contentWindow) {
        return;
      }

      if (
        event.data &&
        typeof event.data === "object" &&
        (event.data as { dither?: unknown }).dither === "history"
      ) {
        const action = (event.data as { action?: unknown }).action;
        if (action === "undo") {
          onUndo();
        } else if (action === "redo") {
          onRedo();
        }

        return;
      }

      if (!isEditorMessage(event.data)) {
        return;
      }

      const edit = event.data;
      const landing = getLanding();

      if (edit.dither === "section-select") {
        const id = edit.id === "page:hero" ? null : edit.id;
        const valid =
          id !== null &&
          (id.startsWith("page:") || landing.sections.some((section) => section.id === id));
        onSelectSection(valid ? id : null);
        return;
      }

      if (edit.dither === "element-select") {
        try {
          const root = getEditableRoot(landing, edit.id);
          if (root.revision !== edit.revision) {
            return;
          }

          const info = inspectEditableElement(landing, edit.id, edit.node);
          if (!info) {
            return;
          }

          onSelectSection(edit.id === "page:hero" ? null : edit.id);
          onSelectElement({ id: edit.id, node: edit.node, revision: root.revision, info });
        } catch (error) {
          console.debug("landing editor: element select ignored", error);
        }

        return;
      }

      try {
        const next = applyEdit(landing, edit);
        const continuous =
          edit.dither === "text" ||
          edit.dither === "section-text" ||
          edit.dither === "section-html";
        onCommitLanding(next, continuous);
        if (edit.dither === "section-html" && !edit.selectedNode) {
          onSelectElement(null);
        }
      } catch (cause) {
        onError(cause instanceof Error ? cause.message : String(cause));
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [
    enabled,
    getLanding,
    onCommitLanding,
    onSelectSection,
    onSelectElement,
    onUndo,
    onRedo,
    onError,
  ]);
}
