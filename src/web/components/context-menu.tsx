import { type ReactElement, useEffect, useLayoutEffect, useRef, useState } from "react";

export type MenuItem =
  | {
      label: string;
      hint?: string;
      run?: () => void;
      disabled?: boolean;
      checked?: boolean;
      danger?: boolean;
      items?: MenuItem[];
    }
  | "-";

export type MenuAt = {
  x: number;
  y: number;
  items: MenuItem[];
};

type Entry = Exclude<MenuItem, "-">;

function isUsableEntry(item: MenuItem): item is Entry {
  return item !== "-" && !item.disabled;
}

type PanelProps = {
  x: number;
  y: number;
  flip?: number;
  items: MenuItem[];
  onClose: () => void;
  focusFirst: boolean;
  onBack?: () => void;
};

function MenuPanel({ x, y, flip, items, onClose, focusFirst, onBack }: PanelProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y, ready: false });
  const [open, setOpen] = useState<{
    index: number;
    x: number;
    y: number;
    flip: number;
    keys: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }

    if (el.popover) {
      el.showPopover();
    }

    const rect = el.getBoundingClientRect();
    const pad = 8;
    const nextX = x + rect.width > innerWidth - pad ? Math.max(pad, (flip ?? x) - rect.width) : x;
    const nextY =
      y + rect.height > innerHeight - pad ? Math.max(pad, innerHeight - pad - rect.height) : y;
    setPos({ x: nextX, y: nextY, ready: true });
  }, [x, y, flip]);

  useEffect(() => {
    if (pos.ready && focusFirst) {
      ref.current
        ?.querySelector<HTMLElement>(":scope > [role=menuitem]:not([aria-disabled=true])")
        ?.focus();
    }
  }, [pos.ready, focusFirst]);

  const buttons = (): HTMLElement[] => [
    ...(ref.current?.querySelectorAll<HTMLElement>(
      ":scope > [role=menuitem]:not([aria-disabled=true])",
    ) ?? []),
  ];

  const openSubmenu = (index: number, el: HTMLElement, keys = false): void => {
    const rect = el.getBoundingClientRect();
    setOpen({ index, x: rect.right - 4, y: rect.top - 5, flip: rect.left + 4, keys });
  };

  const choose = (entry: Entry, index: number, el: HTMLElement): void => {
    if (entry.items) {
      openSubmenu(index, el, true);
      return;
    }

    onClose();
    entry.run?.();
  };

  const keyedItems = (() => {
    const counts = new Map<string, number>();
    return items.map((item) => {
      const base = item === "-" ? "sep" : item.label;
      const seen = counts.get(base) ?? 0;
      counts.set(base, seen + 1);
      return { item, key: `${base}-${seen}` };
    });
  })();

  const openItem = open ? items[open.index] : undefined;
  const openSubItems = openItem && openItem !== "-" ? openItem.items : undefined;

  return (
    <div
      ref={ref}
      popover={onBack ? undefined : "manual"}
      className="fixed max-h-[calc(100dvh-1rem)] min-w-55 max-w-80 animate-fade-fast select-none overflow-y-auto overscroll-contain rounded-md bg-raised p-1.25 text-fg text-sm shadow-menu motion-safe:animate-zoom-fast forced-colors:outline"
      role="menu"
      style={{ left: pos.x, top: pos.y, visibility: pos.ready ? "visible" : "hidden" }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        const list = buttons();
        const currentIndex =
          document.activeElement instanceof HTMLElement ? list.indexOf(document.activeElement) : -1;

        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          event.stopPropagation();
          const step = event.key === "ArrowDown" ? 1 : -1;
          list[(currentIndex + step + list.length) % list.length]?.focus();
        } else if (event.key === "ArrowLeft" && onBack) {
          event.preventDefault();
          event.stopPropagation();
          onBack();
        } else if (event.key === "ArrowRight") {
          const el = list[currentIndex];
          const index = Number(el?.dataset["index"]);
          const item = items[index];
          if (el && item && item !== "-" && item.items) {
            event.preventDefault();
            event.stopPropagation();
            openSubmenu(index, el, true);
          }
        }
      }}
    >
      {keyedItems.map(({ item, key }, index) =>
        item === "-" ? (
          <hr key={key} className="mx-1.5 my-1 border-border" />
        ) : (
          <button
            key={key}
            type="button"
            role="menuitem"
            data-index={index}
            aria-disabled={item.disabled || undefined}
            aria-haspopup={item.items ? "menu" : undefined}
            aria-expanded={item.items ? open?.index === index : undefined}
            className={`grid min-h-control w-full cursor-default grid-cols-[1rem_1fr_auto] items-center gap-1.5 rounded-sm py-1.5 pr-2 pl-1 text-left focus:bg-hover focus:outline-hidden aria-disabled:opacity-40 aria-expanded:bg-hover ${item.danger ? "text-danger-fg" : ""}`}
            onMouseEnter={(event) => {
              event.currentTarget.focus();
              if (item.items && !item.disabled) {
                if (open?.index !== index) {
                  openSubmenu(index, event.currentTarget);
                }
              } else {
                setOpen(null);
              }
            }}
            onClick={(event) => {
              if (isUsableEntry(item)) {
                choose(item, index, event.currentTarget);
              }
            }}
          >
            <span className="text-center text-accent" aria-hidden="true">
              {item.checked ? "✓" : ""}
            </span>
            <span>{item.label}</span>
            {item.items || item.hint ? (
              <span className="pl-4 font-mono text-fg-3 text-xs">
                {item.items ? "›" : item.hint}
              </span>
            ) : null}
          </button>
        ),
      )}
      {open && openSubItems ? (
        <MenuPanel
          x={open.x}
          y={open.y}
          flip={open.flip}
          items={openSubItems}
          onClose={onClose}
          focusFirst={open.keys}
          onBack={() => {
            const idx = open.index;
            setOpen(null);
            ref.current?.querySelector<HTMLElement>(`:scope > [data-index="${idx}"]`)?.focus();
          }}
        />
      ) : null}
    </div>
  );
}

export function ContextMenu({ at, onClose }: { at: MenuAt; onClose: () => void }): ReactElement {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (event: Event): void => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        onClose();
      }
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    window.addEventListener("wheel", onClose, { passive: true });

    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("wheel", onClose);
    };
  }, [onClose]);

  return (
    <div ref={root}>
      <MenuPanel x={at.x} y={at.y} items={at.items} onClose={onClose} focusFirst />
    </div>
  );
}
