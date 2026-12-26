import { type KeyboardEvent, type ReactElement, useState } from "react";
import { PATTERNS, type Params, type PatternId } from "../../core/params.ts";
import { Ic } from "./controls.tsx";
import { closeDrawer, Pane } from "./pane.tsx";
import { nextIndex } from "./roving-focus.ts";
import { Thumb } from "./thumb.tsx";

type PatternTile = {
  id: PatternId;
  label: string;
  params: Params;
};

export function BrandMark(): ReactElement {
  return (
    <span
      className="grid size-5 shrink-0 grid-cols-2 gap-0.5 rounded-sm bg-inverse p-1"
      aria-hidden="true"
    >
      <i className="rounded-3xs bg-accent" />
      <i className="rounded-3xs bg-scenario" />
      <i className="rounded-3xs bg-warn" />
      <i className="rounded-3xs bg-danger" />
    </span>
  );
}

export function PatternRail({
  tiles,
  activePattern,
  hasImage,
  imageVersion,
  focus,
  onSelectPattern,
}: {
  tiles: readonly PatternTile[];
  activePattern: PatternId;
  hasImage: boolean;
  imageVersion: number;
  focus: boolean;
  onSelectPattern: (pattern: PatternId) => void;
}): ReactElement {
  const [focused, setFocused] = useState<number | null>(null);
  const stop =
    focused ??
    Math.max(
      0,
      tiles.findIndex((tile) => tile.id === activePattern),
    );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const { gridTemplateColumns } = getComputedStyle(event.currentTarget);
    const index = nextIndex(event.key, stop, tiles.length, gridTemplateColumns.split(" ").length);
    if (index !== null) {
      event.preventDefault();
      event.currentTarget.querySelectorAll<HTMLElement>("[role=option]")[index]?.focus();
    }
  };

  return (
    <Pane
      id="patterns"
      side="left"
      label="Patterns"
      focus={focus}
      title="Dithered"
      subtitle={`${PATTERNS.length} patterns`}
      mark={<BrandMark />}
    >
      <div
        className="grid grid-cols-[repeat(auto-fill,minmax(min(6rem,100%),1fr))] gap-2 p-3"
        role="listbox"
        aria-label="Pattern"
        onKeyDown={onKeyDown}
        onBlur={() => setFocused(null)}
      >
        {tiles.map((tile, index) => (
          <button
            key={tile.id}
            type="button"
            role="option"
            aria-selected={tile.id === activePattern}
            tabIndex={index === stop ? 0 : -1}
            data-pattern={tile.id}
            onFocus={() => setFocused(index)}
            className="group flex min-w-0 flex-col items-center gap-1.5 rounded-md border border-transparent px-1.5 pt-1.5 pb-2 text-fg-2 text-sm transition-[background-color,border-color] hover:bg-hover aria-selected:border-border-strong aria-selected:bg-surface aria-selected:font-medium aria-selected:text-fg aria-selected:shadow-xs"
            onClick={(event) => {
              onSelectPattern(tile.id);
              closeDrawer(event);
            }}
          >
            <span className="relative block max-w-full" aria-hidden="true">
              <Thumb
                params={tile.params}
                width={96}
                height={96}
                version={imageVersion}
                className="group-aria-selected:ring-2 group-aria-selected:ring-inverse"
              />
              {tile.id === "image" && !hasImage ? (
                <span className="absolute inset-0 grid place-items-center rounded-sm bg-surface/70 text-fg-2 group-hover:text-accent-fg">
                  <Ic name="upload" size={24} />
                </span>
              ) : null}
            </span>
            <span>{tile.label}</span>
          </button>
        ))}
      </div>
    </Pane>
  );
}
