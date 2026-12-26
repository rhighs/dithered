import type { ReactElement, RefObject } from "react";
import { type Mode, PATTERNS, type Params, type PatternId } from "../../core/params.ts";
import type { Activity, BridgeStatus } from "../bridge.ts";
import { HISTORY_KEYS } from "../shortcuts.ts";
import type { ThemePreference } from "../theme.ts";
import type { Toast } from "../use-studio-state.ts";
import { AgentBadge, AgentView } from "./agent-view.tsx";
import { Button } from "./button.tsx";
import { ContextMenu, type MenuAt } from "./context-menu.tsx";
import { Ic, QuickToggle, Segmented, ThemeToggle } from "./controls.tsx";
import { Pane } from "./pane.tsx";
import { Thumb } from "./thumb.tsx";

export type PatternTile = {
  id: PatternId;
  label: string;
  params: Params;
};

export function PatternRail({
  tiles,
  activePattern,
  hasImage,
  imageVersion,
  onSelectPattern,
}: {
  tiles: readonly PatternTile[];
  activePattern: PatternId;
  hasImage: boolean;
  imageVersion: number;
  onSelectPattern: (pattern: PatternId) => void;
}): ReactElement {
  return (
    <Pane
      side="left"
      title="Dithered"
      subtitle={`${PATTERNS.length} patterns`}
      mark={
        <span
          className="grid size-5 grid-cols-2 gap-0.5 rounded-sm bg-inverse p-1"
          aria-hidden="true"
        >
          <i className="rounded-3xs bg-accent" />
          <i className="rounded-3xs bg-scenario" />
          <i className="rounded-3xs bg-warn" />
          <i className="rounded-3xs bg-danger" />
        </span>
      }
    >
      <div className="grid grid-cols-2 gap-2 p-3" role="listbox" aria-label="Pattern">
        {tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            role="option"
            aria-selected={tile.id === activePattern}
            data-pattern={tile.id}
            className="group flex min-w-0 flex-col items-center gap-1.5 rounded-md border border-transparent px-1.5 pt-1.5 pb-2 text-fg-2 text-sm transition-[background-color,border-color] hover:bg-hover aria-selected:border-border-strong aria-selected:bg-surface aria-selected:font-medium aria-selected:text-fg aria-selected:shadow-xs"
            onClick={() => onSelectPattern(tile.id)}
          >
            <span className="relative block">
              <Thumb
                params={tile.params}
                width={96}
                height={96}
                version={imageVersion}
                className="h-auto! group-aria-selected:ring-2 group-aria-selected:ring-inverse"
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

export function StudioToolbar({
  mode,
  params,
  focus,
  canUndo,
  canRedo,
  bridgeStatus,
  bridgeLog,
  themePreference,
  onModeChange,
  onRandomize,
  onUndo,
  onRedo,
  onSeedChange,
  onToggleAnimate,
  onTogglePointer,
  onToggleDither,
  onToggleInvert,
  onToggleFocus,
  onWatchAgent,
  onThemeChange,
}: {
  mode: Mode;
  params: Params;
  focus: boolean;
  canUndo: boolean;
  canRedo: boolean;
  bridgeStatus: BridgeStatus;
  bridgeLog: Activity[];
  themePreference: ThemePreference;
  onModeChange: (mode: Mode) => void;
  onRandomize: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSeedChange: (seed: number) => void;
  onToggleAnimate: () => void;
  onTogglePointer: () => void;
  onToggleDither: () => void;
  onToggleInvert: () => void;
  onToggleFocus: () => void;
  onWatchAgent: () => void;
  onThemeChange: (next: ThemePreference) => void;
}): ReactElement {
  return (
    <div
      className="sticky top-0 z-2 -mx-3 flex min-h-11 shrink-0 flex-wrap items-center gap-2 self-stretch border-border border-b bg-canvas px-3 py-2 md:-mx-6 md:px-4 lg:gap-y-1.5 lg:py-1.5"
      data-region="toolbar"
    >
      <div className="w-full min-w-0 max-w-full md:w-auto">
        <Segmented<Mode>
          label="Mode"
          value={mode}
          className="w-full max-w-full md:w-48"
          onChange={onModeChange}
          options={[
            { value: "avatar", label: "Avatar" },
            { value: "background", label: "Background" },
          ]}
        />
      </div>
      <Button onClick={onRandomize} data-tip="Randomize (R)">
        <Ic name="dice" /> Randomize
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={onUndo}
        disabled={!canUndo}
        data-tip={`Undo (${HISTORY_KEYS.undo})`}
        aria-label="Undo"
      >
        <Ic name="undo" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="*:-scale-x-100"
        onClick={onRedo}
        disabled={!canRedo}
        data-tip={`Redo (${HISTORY_KEYS.redo})`}
        aria-label="Redo"
      >
        <Ic name="undo" />
      </Button>
      <div className="inline-flex h-7 items-center overflow-hidden rounded-sm border border-border bg-surface">
        <span className="grid h-full place-items-center border-border border-r bg-sunken px-2 text-fg-3 text-sm">
          Seed
        </span>
        <input
          type="number"
          className="w-14 px-2 font-mono text-sm focus:outline-hidden"
          min={0}
          max={999}
          value={params.seed}
          onChange={(event) =>
            onSeedChange(Math.max(0, Math.min(999, Number(event.target.value) || 0)))
          }
        />
      </div>
      <div
        className="inline-flex gap-px rounded-md border border-border bg-sunken p-0.5"
        role="toolbar"
        aria-label="Quick toggles"
      >
        <QuickToggle
          on={params.animate}
          icon={params.animate ? "pause" : "play"}
          label={params.animate ? "Pause" : "Animate"}
          keyHint="Space"
          onClick={onToggleAnimate}
        />
        <QuickToggle
          on={params.interact !== "none"}
          icon={params.interact !== "none" ? "pointer" : "pointerOff"}
          label={params.interact !== "none" ? "Pointer on" : "Pointer off"}
          keyHint="P"
          onClick={onTogglePointer}
        />
        <QuickToggle
          on={params.ditherMode !== "none"}
          icon="dither"
          label={params.ditherMode !== "none" ? "Dither on" : "Dither off"}
          keyHint="D"
          onClick={onToggleDither}
        />
        <QuickToggle
          on={params.invert}
          icon="invert"
          label="Invert"
          keyHint="I"
          onClick={onToggleInvert}
        />
        <QuickToggle
          on={focus}
          icon="focus"
          label={focus ? "Show panels" : "Focus"}
          keyHint="F"
          onClick={onToggleFocus}
        />
      </div>
      <span className="flex-1" />
      <AgentBadge status={bridgeStatus} log={bridgeLog} onWatch={onWatchAgent} />
      <ThemeToggle value={themePreference} onChange={onThemeChange} />
    </div>
  );
}

export function StudioOverlays({
  dragging,
  logoZoneRef,
  watching,
  params,
  outputSize,
  watchLabel,
  bridgeStatus,
  bridgeLog,
  imageVersion,
  onStopWatching,
  menu,
  onCloseMenu,
  toast,
  onUndo,
}: {
  dragging: boolean;
  logoZoneRef: RefObject<HTMLDivElement | null>;
  watching: boolean;
  params: Params;
  outputSize: { width: number; height: number };
  watchLabel: string;
  bridgeStatus: BridgeStatus;
  bridgeLog: Activity[];
  imageVersion: number;
  onStopWatching: () => void;
  menu: MenuAt | null;
  onCloseMenu: () => void;
  toast: Toast | null;
  onUndo: () => void;
}): ReactElement {
  return (
    <>
      {dragging ? (
        <div
          data-region="drop"
          className="scheme-dark pointer-events-none fixed inset-0 z-50 grid animate-zoom grid-cols-[2fr_1fr] place-items-center gap-4 bg-scrim p-6 text-fg"
        >
          <div className="flex size-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-accent border-dashed">
            <Ic name="upload" size={32} />
            <strong className="font-semibold text-2xl">Drop to dither</strong>
          </div>
          <div
            ref={logoZoneRef}
            className="flex size-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-accent/75 border-dotted transition-colors duration-base data-hot:border-accent data-hot:border-dashed data-hot:bg-accent/18"
          >
            <Ic name="image" size={28} />
            <strong className="font-semibold text-2xl">Drop as logo</strong>
          </div>
        </div>
      ) : null}

      {watching ? (
        <AgentView
          params={params}
          width={outputSize.width}
          height={outputSize.height}
          label={watchLabel}
          status={bridgeStatus}
          log={bridgeLog}
          version={imageVersion}
          onClose={onStopWatching}
        />
      ) : null}

      {menu ? <ContextMenu at={menu} onClose={onCloseMenu} /> : null}

      {toast ? (
        <div
          className="below-frame fixed flex -translate-x-1/2 animate-rise items-center gap-3 rounded-md bg-inverse px-3 py-2 font-medium text-on-inverse shadow-md forced-colors:border"
          role="status"
        >
          {toast.message}
          {toast.undoable ? (
            <button
              type="button"
              className="font-semibold underline underline-offset-2"
              onClick={onUndo}
            >
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
