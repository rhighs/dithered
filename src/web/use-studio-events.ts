import { type RefObject, useEffect } from "react";
import type { Mode, Params } from "../core/params.ts";
import type { MenuAt, MenuItem } from "./components/context-menu.tsx";
import { firstImage } from "./image.ts";
import { postElementAction } from "./stage/landing-editor.ts";
import { isInteractiveTarget, isTypingTarget } from "./studio-persistence.ts";

export function useDropAndPaste(options: {
  logoZoneRef: RefObject<HTMLDivElement | null>;
  onDraggingChange: (dragging: boolean) => void;
  onImageFile: (file: File | null) => void;
  onLogoFile: (file: File | null) => void;
}): void {
  const { logoZoneRef, onDraggingChange, onImageFile, onLogoFile } = options;

  useEffect(() => {
    const hasFiles = (event: DragEvent): boolean =>
      [...(event.dataTransfer?.types ?? [])].includes("Files");

    const onDragOver = (event: DragEvent): void => {
      if (!hasFiles(event)) {
        return;
      }

      event.preventDefault();
      onDraggingChange(true);
      const zone = logoZoneRef.current;
      if (zone) {
        const rect = zone.getBoundingClientRect();
        const inside =
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom;
        zone.classList.toggle("hot", inside);
      }
    };

    const onDragLeave = (event: DragEvent): void => {
      if (event.relatedTarget === null) {
        onDraggingChange(false);
      }
    };

    const onDrop = (event: DragEvent): void => {
      if (!hasFiles(event)) {
        return;
      }

      event.preventDefault();
      onDraggingChange(false);
      const rect = logoZoneRef.current?.getBoundingClientRect();
      const onLogo =
        rect !== undefined &&
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      (onLogo ? onLogoFile : onImageFile)(firstImage(event.dataTransfer?.files));
    };

    const onPaste = (event: ClipboardEvent): void => {
      const file = firstImage(event.clipboardData?.files);
      if (!file || isTypingTarget(event.target)) {
        return;
      }

      event.preventDefault();
      onImageFile(file);
    };

    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("paste", onPaste);

    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("paste", onPaste);
    };
  }, [logoZoneRef, onDraggingChange, onImageFile, onLogoFile]);
}

export function useStudioKeyboardShortcuts(options: {
  landingOn: boolean;
  params: Params;
  isExportingVideo: boolean;
  shuffle: () => void;
  shuffleLanding: () => void;
  undo: () => void;
  redo: () => void;
  undoLanding: () => void;
  redoLanding: () => void;
  savePng: () => Promise<void>;
  saveVideo: () => Promise<void>;
  showTab: (tab: Mode | "landing") => void;
  stepPattern: (dir: number) => void;
  toggleAnimate: () => void;
  togglePointer: () => void;
  toggleDither: () => void;
  setParam: <K extends keyof Params>(key: K, value: Params[K]) => void;
  setFocus: (next: boolean | ((prev: boolean) => boolean)) => void;
}): void {
  const {
    landingOn,
    params,
    isExportingVideo,
    shuffle,
    shuffleLanding,
    undo,
    redo,
    undoLanding,
    redoLanding,
    savePng,
    saveVideo,
    showTab,
    stepPattern,
    toggleAnimate,
    togglePointer,
    toggleDither,
    setParam,
    setFocus,
  } = options;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || isTypingTarget(event.target)) {
        return;
      }

      if (
        (event.metaKey || event.ctrlKey) &&
        (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y")
      ) {
        event.preventDefault();
        const back = event.key.toLowerCase() === "z" && !event.shiftKey;
        if (landingOn) {
          (back ? undoLanding : redoLanding)();
        } else {
          (back ? undo : redo)();
        }
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      if (event.key === "Escape") {
        if (document.querySelector(".ctxmenu") === null) {
          setFocus(false);
        }

        return;
      }

      if (isInteractiveTarget(event.target)) {
        return;
      }

      switch (event.key) {
        case "r":
          if (landingOn) {
            shuffleLanding();
          } else {
            shuffle();
          }
          break;
        case "s":
          void savePng();
          break;
        case "v":
          if (!isExportingVideo) {
            void saveVideo();
          }
          break;
        case "1":
          showTab("avatar");
          break;
        case "2":
          showTab("background");
          break;
        case "3":
          showTab("landing");
          break;
        case "p":
          togglePointer();
          break;
        case "d":
          toggleDither();
          break;
        case "i":
          setParam("invert", !params.invert);
          break;
        case "f":
          setFocus((current) => !current);
          break;
        case " ":
          event.preventDefault();
          toggleAnimate();
          break;
        case "ArrowRight":
          stepPattern(1);
          break;
        case "ArrowLeft":
          stepPattern(-1);
          break;
        case "]":
          setParam("seed", (params.seed + 1) % 1000);
          break;
        case "[":
          setParam("seed", (params.seed + 999) % 1000);
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    landingOn,
    params.invert,
    params.seed,
    isExportingVideo,
    shuffle,
    shuffleLanding,
    undo,
    redo,
    undoLanding,
    redoLanding,
    savePng,
    saveVideo,
    showTab,
    stepPattern,
    toggleAnimate,
    togglePointer,
    toggleDither,
    setParam,
    setFocus,
  ]);
}

export function useContextMenuListeners(options: {
  getMenuItems: (
    target: Element | null,
    from?: "landing",
    hit?: string,
    act?: (action: string) => void,
  ) => MenuItem[];
  onOpenMenu: (menu: MenuAt) => void;
}): void {
  const { getMenuItems, onOpenMenu } = options;

  useEffect(() => {
    const onContextMenu = (event: MouseEvent): void => {
      if (isTypingTarget(event.target)) {
        return;
      }

      event.preventDefault();
      const target = event.target instanceof Element ? event.target : null;
      onOpenMenu({ x: event.clientX, y: event.clientY, items: getMenuItems(target) });
    };

    const onFrameMessage = (event: MessageEvent): void => {
      const msg = event.data as {
        dither?: unknown;
        x?: unknown;
        y?: unknown;
        from?: unknown;
        hit?: unknown;
      } | null;

      if (
        event.origin !== "null" ||
        !msg ||
        msg.dither !== "menu" ||
        msg.from !== "landing" ||
        typeof msg.x !== "number" ||
        typeof msg.y !== "number"
      ) {
        return;
      }

      const frame = [...document.querySelectorAll("iframe")].find(
        (iframe) => iframe.contentWindow === event.source,
      );
      if (!frame) {
        return;
      }

      const rect = frame.getBoundingClientRect();
      const scale = rect.width / (frame.offsetWidth || rect.width);
      const act = (action: string): void => postElementAction(frame.contentWindow, action);
      const hit = typeof msg.hit === "string" ? msg.hit : "";

      onOpenMenu({
        x: rect.left + msg.x * scale,
        y: rect.top + msg.y * scale,
        items: getMenuItems(frame, "landing", hit, act),
      });
    };

    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("message", onFrameMessage);

    return () => {
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("message", onFrameMessage);
    };
  }, [getMenuItems, onOpenMenu]);
}
