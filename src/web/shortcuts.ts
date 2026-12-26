const TEXT_ENTRY_SELECTOR =
  'textarea, input:not([type="range"], [type="color"], [type="checkbox"], [type="radio"])';

const SPACE_OWNER_SELECTOR = 'button, summary, select, input:not([type="range"])';

const ARROW_OWNER_SELECTOR = "summary, select, input";

const APPLE_PLATFORM = /mac|iphone|ipad|ipod/i;

export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches(TEXT_ENTRY_SELECTOR))
  );
}

export function controlUsesKey(target: EventTarget | null, key: string): boolean {
  if (!(target instanceof Element)) {
    return false;
  }

  return (
    (key === " " && target.matches(SPACE_OWNER_SELECTOR)) ||
    (key.startsWith("Arrow") && target.matches(ARROW_OWNER_SELECTOR))
  );
}

export function isMenuOpen(): boolean {
  return document.querySelector('[role="menu"]:popover-open') !== null;
}

export function isDrawerOpen(): boolean {
  return document.querySelector(":is(nav, aside):popover-open") !== null;
}

export function historyKeyLabels(platform: string): { undo: string; redo: string } {
  return APPLE_PLATFORM.test(platform)
    ? { undo: "⌘Z", redo: "⇧⌘Z" }
    : { undo: "Ctrl+Z", redo: "Ctrl+Shift+Z" };
}

export const HISTORY_KEYS = historyKeyLabels(navigator.platform);
