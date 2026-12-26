import { type RefObject, useEffect } from "react";
import type { Mode, Params } from "../core/params.ts";
import type { MenuItem, MenuSource } from "./components/context-menu.tsx";
import { firstImage } from "./image.ts";
import { controlUsesKey, isDrawerOpen, isMenuOpen, isTypingTarget } from "./shortcuts.ts";

export type DropKind = "image" | "logo";

export function useDropAndPaste(options: {
  logoZoneRef: RefObject<HTMLDivElement | null>;
  onDraggingChange: (over: DropKind | null) => void;
  onImageFile: (file: File | null) => void;
  onLogoFile: (file: File | null) => void;
}): void {
  const { logoZoneRef, onDraggingChange, onImageFile, onLogoFile } = options;

  useEffect(() => {
    const hasFiles = (event: DragEvent): boolean =>
      [...(event.dataTransfer?.types ?? [])].includes("Files");

    const isOverLogo = (event: DragEvent): boolean => {
      const rect = logoZoneRef.current?.getBoundingClientRect();
      const inZone =
        rect !== undefined &&
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      return (
        inZone ||
        (event.target instanceof Element &&
          event.target.closest('[data-drop-target="logo"]') !== null)
      );
    };

    const stopDragging = (): void => onDraggingChange(null);

    const onDragOver = (event: DragEvent): void => {
      if (!hasFiles(event)) {
        return;
      }

      event.preventDefault();
      onDraggingChange(isOverLogo(event) ? "logo" : "image");
    };

    const onDragLeave = (event: DragEvent): void => {
      if (event.relatedTarget === null) {
        stopDragging();
      }
    };

    const onDrop = (event: DragEvent): void => {
      stopDragging();
      if (!hasFiles(event)) {
        return;
      }

      event.preventDefault();
      (isOverLogo(event) ? onLogoFile : onImageFile)(firstImage(event.dataTransfer?.files));
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        stopDragging();
      }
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
    window.addEventListener("dragend", stopDragging);
    window.addEventListener("blur", stopDragging);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("paste", onPaste);

    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragend", stopDragging);
      window.removeEventListener("blur", stopDragging);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("paste", onPaste);
    };
  }, [logoZoneRef, onDraggingChange, onImageFile, onLogoFile]);
}

export function useStudioKeyboardShortcuts(options: {
  params: Params;
  isExportingVideo: boolean;
  shuffle: () => void;
  undo: () => void;
  redo: () => void;
  savePng: () => Promise<void>;
  saveVideo: () => Promise<void>;
  setMode: (mode: Mode) => void;
  stepPattern: (dir: number) => void;
  toggleAnimate: () => void;
  togglePointer: () => void;
  toggleDither: () => void;
  setParam: <K extends keyof Params>(key: K, value: Params[K]) => void;
  setFocus: (next: boolean | ((prev: boolean) => boolean)) => void;
}): void {
  const {
    params,
    isExportingVideo,
    shuffle,
    undo,
    redo,
    savePng,
    saveVideo,
    setMode,
    stepPattern,
    toggleAnimate,
    togglePointer,
    toggleDither,
    setParam,
    setFocus,
  } = options;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || isTypingTarget(event.target) || isMenuOpen()) {
        return;
      }

      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

      if ((event.metaKey || event.ctrlKey) && (key === "z" || key === "y")) {
        event.preventDefault();
        const back = key === "z" && !event.shiftKey;
        (back ? undo : redo)();
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey || controlUsesKey(event.target, key)) {
        return;
      }

      if (key === "Escape") {
        if (!isDrawerOpen()) {
          setFocus(false);
        }
        return;
      }

      switch (key) {
        case "r":
          shuffle();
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
          setMode("avatar");
          break;
        case "2":
          setMode("background");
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
          return;
      }

      event.preventDefault();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    params.invert,
    params.seed,
    isExportingVideo,
    shuffle,
    undo,
    redo,
    savePng,
    saveVideo,
    setMode,
    stepPattern,
    toggleAnimate,
    togglePointer,
    toggleDither,
    setParam,
    setFocus,
  ]);
}

export function useContextMenuListeners(options: {
  getMenuItems: (target: Element | null) => MenuItem[];
  onOpenMenu: (source: MenuSource, items: MenuItem[]) => void;
}): void {
  const { getMenuItems, onOpenMenu } = options;

  useEffect(() => {
    const heldPointers = new Set<number>();
    let openOnRelease: (() => void) | null = null;

    const onPointerDown = ({ pointerId, pointerType }: PointerEvent): void => {
      if (pointerType !== "mouse") {
        heldPointers.add(pointerId);
      }
    };

    const onPointerEnd = ({ pointerId }: PointerEvent): void => {
      heldPointers.delete(pointerId);
      if (openOnRelease && heldPointers.size === 0) {
        window.setTimeout(openOnRelease);
        openOnRelease = null;
      }
    };

    const onContextMenu = (event: MouseEvent): void => {
      if (event.defaultPrevented || isTypingTarget(event.target)) {
        return;
      }

      event.preventDefault();
      const target = event.target instanceof Element ? event.target : null;
      const open = (): void =>
        onOpenMenu({ x: event.clientX, y: event.clientY }, getMenuItems(target));

      if (heldPointers.size > 0) {
        openOnRelease = open;
      } else {
        open();
      }
    };

    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerEnd, true);
    window.addEventListener("pointercancel", onPointerEnd, true);
    window.addEventListener("contextmenu", onContextMenu);

    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerEnd, true);
      window.removeEventListener("pointercancel", onPointerEnd, true);
      window.removeEventListener("contextmenu", onContextMenu);
    };
  }, [getMenuItems, onOpenMenu]);
}
