import {
  type KeyboardEvent,
  type ReactElement,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { type PopoverSide, showPopoverBeside } from "../popover-placement.ts";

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

export type MenuSource = HTMLElement | { x: number; y: number };

export type MenuAt = {
  id: number;
  source: MenuSource;
  items: MenuItem[];
};

type Entry = Exclude<MenuItem, "-">;

function isUsableEntry(item: MenuItem): item is Entry {
  return item !== "-" && !item.disabled;
}

const ENABLED_ITEMS = ":scope > button:not([aria-disabled=true])";

const PLACES = {
  pointer: "menu-under -mt-0.75 -ml-0.75",
  button: "menu-under m-1",
  item: "menu-after mx-1.25 -mt-1.25",
};

function MenuPanel({
  id,
  panel,
  source,
  place,
  items,
  focusFirst,
  returnTo,
  onChoose,
  onClosed,
}: {
  id?: string;
  panel: RefObject<HTMLDivElement | null>;
  source: HTMLElement;
  place: keyof typeof PLACES;
  items: MenuItem[];
  focusFirst: boolean;
  returnTo: HTMLElement | null;
  onChoose: () => void;
  onClosed: () => void;
}): ReactElement {
  const menuId = useId();
  const submenu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ index: number; source: HTMLElement; keys: boolean } | null>(
    null,
  );
  const side: PopoverSide = place === "item" ? "after" : "under";

  useLayoutEffect(() => {
    if (panel.current) {
      showPopoverBeside(panel.current, source, side);
    }
  }, [panel, source, side]);

  useEffect(() => {
    if (focusFirst) {
      panel.current?.querySelector<HTMLElement>(ENABLED_ITEMS)?.focus();
    }
  }, [panel, focusFirst]);

  const choose = (entry: Entry, index: number, el: HTMLElement): void => {
    if (entry.items) {
      setOpen({ index, source: el, keys: true });
      return;
    }

    onChoose();
    entry.run?.();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Tab") {
      onChoose();
      return;
    }

    const list = [...(panel.current?.querySelectorAll<HTMLElement>(ENABLED_ITEMS) ?? [])];
    const currentIndex =
      document.activeElement instanceof HTMLElement ? list.indexOf(document.activeElement) : -1;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      const step = event.key === "ArrowDown" ? 1 : -1;
      list[(currentIndex + step + list.length) % list.length]?.focus();
    } else if (event.key === "ArrowLeft" && place === "item") {
      event.preventDefault();
      event.stopPropagation();
      panel.current?.hidePopover();
    } else if (event.key === "ArrowRight") {
      const el = list[currentIndex];
      const index = Number(el?.dataset["index"]);
      const item = items[index];
      if (el && item && item !== "-" && item.items) {
        event.preventDefault();
        event.stopPropagation();
        setOpen({ index, source: el, keys: true });
      }
    }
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
      ref={panel}
      id={id}
      popover="auto"
      className={`max-h-[calc(100dvh-1rem)] min-w-[min(13.75rem,100vw-1rem)] max-w-[min(20rem,100vw-1rem)] animate-fade-fast select-none overflow-y-auto overscroll-contain rounded-md bg-raised p-1.25 text-fg text-sm shadow-menu motion-safe:animate-zoom-fast forced-colors:outline ${PLACES[place]}`}
      role="menu"
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={onKeyDown}
      onBeforeToggle={({ target, currentTarget, newState }) => {
        const isClosing = target === currentTarget && newState === "closed";
        if (isClosing && currentTarget.contains(document.activeElement)) {
          returnTo?.focus({ preventScroll: true });
        }
      }}
      onToggle={({ target, currentTarget, newState }) => {
        if (target === currentTarget && newState === "closed") {
          onClosed();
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
            {...(item.checked === undefined
              ? { role: "menuitem" }
              : { role: "menuitemcheckbox", "aria-checked": item.checked })}
            data-index={index}
            aria-disabled={item.disabled || undefined}
            aria-haspopup={item.items ? "menu" : undefined}
            aria-expanded={item.items ? open?.index === index : undefined}
            popoverTarget={item.items ? `${menuId}-${index}` : undefined}
            popoverTargetAction={item.items ? "show" : undefined}
            className={`grid min-h-control w-full cursor-default grid-cols-[1rem_1fr_auto] items-center gap-1.5 rounded-sm py-1.5 pr-2 pl-1 text-left -outline-offset-2 focus:bg-hover aria-disabled:opacity-40 aria-expanded:bg-hover ${item.danger ? "text-danger-fg" : ""}`}
            onMouseMove={(event) => {
              if (isUsableEntry(item)) {
                event.currentTarget.focus({ preventScroll: true });
              }

              if (!isUsableEntry(item) || !item.items) {
                submenu.current?.hidePopover();
              } else if (open?.index !== index) {
                setOpen({ index, source: event.currentTarget, keys: false });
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
          key={open.index}
          id={`${menuId}-${open.index}`}
          panel={submenu}
          source={open.source}
          place="item"
          items={openSubItems}
          focusFirst={open.keys}
          returnTo={open.source}
          onChoose={onChoose}
          onClosed={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

export function ContextMenu({
  at,
  host,
  onClose,
}: {
  at: MenuAt;
  host: Element | null;
  onClose: () => void;
}): ReactElement {
  const panel = useRef<HTMLDivElement>(null);
  const [layer] = useState(host);
  const [pointer, setPointer] = useState<HTMLElement | null>(null);
  const button = at.source instanceof HTMLElement ? at.source : null;
  const [focused] = useState(() => document.activeElement);
  const returnTo = button ?? (focused instanceof HTMLElement ? focused : null);
  const source = button ?? pointer;

  useEffect(() => {
    const close = (): void => panel.current?.hidePopover();
    const onWheel = (event: WheelEvent): void => {
      if (!(event.target instanceof Node && panel.current?.contains(event.target))) {
        close();
      }
    };

    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    window.addEventListener("wheel", onWheel, { passive: true });

    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("wheel", onWheel);
    };
  }, []);

  const menu = source ? (
    <MenuPanel
      panel={panel}
      source={source}
      place={button ? "button" : "pointer"}
      items={at.items}
      focusFirst
      returnTo={returnTo}
      onChoose={() => panel.current?.hidePopover()}
      onClosed={onClose}
    />
  ) : null;

  return (
    <>
      {at.source instanceof HTMLElement ? null : (
        <span
          ref={setPointer}
          className="pointer-events-none fixed"
          style={{
            left: `clamp(3px, ${at.source.x}px, 100vw - 3px)`,
            top: `clamp(3px, ${at.source.y}px, 100dvh - 3px)`,
          }}
        />
      )}
      {layer ? createPortal(menu, layer) : menu}
    </>
  );
}
