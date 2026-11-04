import { type ReactElement, useEffect, useLayoutEffect, useRef, useState } from "react";

/* The studio's own right-click menu. What it offers depends on where the
   click landed (the stage, a slide, a pattern tile) and on the tab; the app
   builds the items, this draws them and handles the keys. Text fields keep
   the browser's menu, for cut, copy and paste. */

export type MenuItem =
  | {
      label: string;
      /** A shortcut, shown right-aligned. */
      hint?: string;
      run?: () => void;
      disabled?: boolean;
      /** A tick, for on/off items. */
      checked?: boolean;
      danger?: boolean;
      /** A submenu, opened on hover or →. */
      items?: MenuItem[];
    }
  | "-";

export type MenuAt = { x: number; y: number; items: MenuItem[] };

type Entry = Exclude<MenuItem, "-">;

const usable = (m: MenuItem): m is Entry => m !== "-" && !m.disabled;

type PanelProps = {
  x: number;
  y: number;
  /** Where its right edge goes when it has to flip left: a submenu's parent item's left edge. */
  flip?: number;
  items: MenuItem[];
  onClose: () => void;
  /** Focus the first item on open: the root menu, and submenus opened from the keyboard. */
  focusFirst: boolean;
  onBack?: () => void;
};

function Panel({ x, y, flip, items, onClose, focusFirst, onBack }: PanelProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y, ready: false });
  const [open, setOpen] = useState<{ index: number; x: number; y: number; flip: number; keys: boolean } | null>(null);

  // Keep it on screen: flip left or up when it would run off an edge.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pad = 8;
    const nx = x + r.width > innerWidth - pad ? Math.max(pad, (flip ?? x) - r.width) : x;
    const ny = y + r.height > innerHeight - pad ? Math.max(pad, innerHeight - pad - r.height) : y;
    setPos({ x: nx, y: ny, ready: true });
  }, [x, y, flip]);

  useEffect(() => {
    if (pos.ready && focusFirst) ref.current?.querySelector<HTMLElement>(":scope > [role=menuitem]:not([aria-disabled=true])")?.focus();
  }, [pos.ready, focusFirst]);

  const buttons = (): HTMLElement[] => [...(ref.current?.querySelectorAll<HTMLElement>(":scope > [role=menuitem]:not([aria-disabled=true])") ?? [])];

  const openSub = (index: number, el: HTMLElement, keys = false): void => {
    const r = el.getBoundingClientRect();
    setOpen({ index, x: r.right - 4, y: r.top - 5, flip: r.left + 4, keys });
  };

  const choose = (m: Entry, index: number, el: HTMLElement): void => {
    if (m.items) return openSub(index, el, true);
    onClose();
    m.run?.();
  };

  return (
    <div
      ref={ref}
      className="ctxmenu"
      role="menu"
      style={{ left: pos.x, top: pos.y, visibility: pos.ready ? "visible" : "hidden" }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        const list = buttons();
        const at = list.indexOf(document.activeElement as HTMLElement);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          e.stopPropagation();
          const step = e.key === "ArrowDown" ? 1 : -1;
          list[(at + step + list.length) % list.length]?.focus();
        } else if (e.key === "ArrowLeft" && onBack) {
          e.preventDefault();
          e.stopPropagation();
          onBack();
        } else if (e.key === "ArrowRight") {
          const el = list[at];
          const index = Number(el?.dataset.index);
          const m = items[index];
          if (el && m && m !== "-" && m.items) {
            e.preventDefault();
            e.stopPropagation();
            openSub(index, el, true);
          }
        }
      }}
    >
      {items.map((m, i) =>
        m === "-" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: separators have no identity
          <div key={`sep${i}`} className="sep" role="separator" />
        ) : (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: labels can repeat across menus, not within one
            key={`${m.label}${i}`}
            type="button"
            role="menuitem"
            data-index={i}
            aria-disabled={m.disabled || undefined}
            aria-haspopup={m.items ? "menu" : undefined}
            aria-expanded={m.items ? open?.index === i : undefined}
            className={`${m.danger ? "danger" : ""}${open?.index === i ? " open" : ""}`}
            onMouseEnter={(e) => {
              e.currentTarget.focus();
              if (m.items && !m.disabled) {
                if (open?.index !== i) openSub(i, e.currentTarget);
              } else setOpen(null);
            }}
            onClick={(e) => {
              if (usable(m)) choose(m, i, e.currentTarget);
            }}
          >
            <span className="tick" aria-hidden="true">
              {m.checked ? "✓" : ""}
            </span>
            <span className="lbl">{m.label}</span>
            {m.items ? <span className="kbd">›</span> : m.hint ? <span className="kbd">{m.hint}</span> : null}
          </button>
        ),
      )}
      {open && items[open.index] !== "-" && (items[open.index] as Entry).items ? (
        <Panel
          x={open.x}
          y={open.y}
          flip={open.flip}
          items={(items[open.index] as Entry).items ?? []}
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

/** The menu, open at a point; closes on a click elsewhere, Escape, scrolling or leaving the window. */
export function ContextMenu({ at, onClose }: { at: MenuAt; onClose: () => void }): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: Event): void => {
      if (!root.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    // Submenus open inside the root, so a click in one isn't "elsewhere".
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    window.addEventListener("wheel", onClose, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("wheel", onClose);
    };
  }, [onClose]);
  return (
    <div ref={root} className="ctxroot">
      <Panel x={at.x} y={at.y} items={at.items} onClose={onClose} focusFirst />
    </div>
  );
}
