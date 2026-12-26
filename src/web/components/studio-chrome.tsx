import { type ReactElement, type RefObject, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { type Mode, PATTERNS, type Params, type PatternId } from "../../core/params.ts";
import type { Activity, BridgeStatus } from "../bridge.ts";
import { HISTORY_KEYS } from "../shortcuts.ts";
import type { ThemePreference } from "../theme.ts";
import { useLayerHost } from "../use-layer-host.ts";
import type { DropKind } from "../use-studio-events.ts";
import type { Toast } from "../use-studio-state.ts";
import { AgentBadge, AgentView } from "./agent-view.tsx";
import { Button } from "./button.tsx";
import { ContextMenu, type MenuAt } from "./context-menu.tsx";
import { Ic, QuickToggle, Segmented, ThemeToggle } from "./controls.tsx";
import { closeDrawer, Pane } from "./pane.tsx";
import { Thumb } from "./thumb.tsx";
import { Tooltip, tip } from "./tooltip.tsx";

const COLLAPSED = "@max-md/main:w-control @max-md/main:px-0";

export type PatternTile = {
  id: PatternId;
  label: string;
  params: Params;
};

function BrandMark(): ReactElement {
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
      <div className="grid grid-cols-2 gap-2 p-3" role="listbox" aria-label="Pattern">
        {tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            role="option"
            aria-selected={tile.id === activePattern}
            data-pattern={tile.id}
            className="group flex min-w-0 flex-col items-center gap-1.5 rounded-md border border-transparent px-1.5 pt-1.5 pb-2 text-fg-2 text-sm transition-[background-color,border-color] hover:bg-hover aria-selected:border-border-strong aria-selected:bg-surface aria-selected:font-medium aria-selected:text-fg aria-selected:shadow-xs"
            onClick={(event) => {
              onSelectPattern(tile.id);
              closeDrawer(event);
            }}
          >
            <span className="relative block max-w-full">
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
      className="sticky top-0 z-2 -mx-3 flex min-h-11 shrink-0 flex-wrap items-center gap-2 self-stretch border-border border-b bg-canvas px-3 py-2 [anchor-name:--toolbar] md:-mx-6 md:px-4 lg:gap-y-1.5 lg:py-1.5"
      data-region="toolbar"
    >
      <div className="flex basis-full gap-2 @md/main:contents">
        <Button variant="ghost" popoverTarget="patterns" className={`${COLLAPSED} lg:hidden`}>
          <BrandMark /> <span className="@max-md/main:sr-only">Patterns</span>
        </Button>
        <Segmented<Mode>
          label="Mode"
          value={mode}
          className="flex-1 *:px-2 @md/main:w-44 @md/main:flex-none"
          onChange={onModeChange}
          options={[
            { value: "avatar", label: "Avatar" },
            { value: "background", label: "Background" },
          ]}
        />
        <Button variant="ghost" popoverTarget="controls" className={`${COLLAPSED} md:hidden`}>
          <Ic name="sliders" /> <span className="@max-md/main:sr-only">Controls</span>
        </Button>
      </div>
      <div className="flex basis-full gap-2 @md/main:contents">
        <Button className={COLLAPSED} onClick={onRandomize} {...tip("Randomize (R)")}>
          <Ic name="dice" /> <span className="@max-md/main:sr-only">Randomize</span>
        </Button>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            {...tip(`Undo (${HISTORY_KEYS.undo})`)}
          >
            <Ic name="undo" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="*:-scale-x-100"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            {...tip(`Redo (${HISTORY_KEYS.redo})`)}
          >
            <Ic name="undo" />
          </Button>
        </div>
        <div className="focus-ring-within flex min-h-control min-w-25 rounded-sm">
          <span className="grid shrink-0 place-items-center rounded-l-sm border border-border bg-sunken px-2 text-fg-3 text-sm">
            Seed
          </span>
          <input
            type="number"
            className="w-14 min-w-0 rounded-r-sm border border-border border-l-0 bg-surface px-2 font-mono text-sm focus:outline-hidden"
            min={0}
            max={999}
            value={params.seed}
            onChange={(event) =>
              onSeedChange(Math.max(0, Math.min(999, Number(event.target.value) || 0)))
            }
          />
        </div>
        <AgentBadge status={bridgeStatus} log={bridgeLog} onWatch={onWatchAgent} />
      </div>
      <div className="flex basis-full flex-wrap justify-between gap-2 @md/main:contents">
        <div
          className="inline-flex gap-px rounded-md border border-border bg-sunken p-0.5 @3xl/main:ml-auto"
          role="toolbar"
          aria-label="Quick toggles"
        >
          <QuickToggle
            icon={params.animate ? "pause" : "play"}
            label={params.animate ? "Pause" : "Animate"}
            keyHint="Space"
            onClick={onToggleAnimate}
          />
          <QuickToggle
            on={params.interact !== "none"}
            icon={params.interact !== "none" ? "pointer" : "pointerOff"}
            label="Pointer"
            keyHint="P"
            onClick={onTogglePointer}
          />
          <QuickToggle
            on={params.ditherMode !== "none"}
            icon="dither"
            label="Dither"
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
          <QuickToggle on={focus} icon="focus" label="Focus" keyHint="F" onClick={onToggleFocus} />
        </div>
        <ThemeToggle value={themePreference} onChange={onThemeChange} />
      </div>
    </div>
  );
}

function ToastNotice({ toast, onUndo }: { toast: Toast; onUndo: () => void }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    void toast;
    const el = ref.current;
    el?.showPopover();
    return () => el?.hidePopover();
  }, [toast]);

  return (
    <div
      ref={ref}
      popover="manual"
      className="below-toolbar pointer-events-none fixed flex w-fit max-w-[calc(100%-1.5rem)] animate-fade items-center gap-3 rounded-md bg-inverse px-3 py-2 font-medium text-on-inverse shadow-md motion-safe:animate-rise forced-colors:border"
      role="status"
    >
      <span className="wrap-anywhere">{toast.message}</span>
      {toast.undoable ? (
        <button
          type="button"
          className="pointer-events-auto min-h-control-sm min-w-control-sm font-semibold underline underline-offset-2"
          onClick={onUndo}
        >
          Undo
        </button>
      ) : null}
    </div>
  );
}

function DropOverlay({
  over,
  logoZoneRef,
}: {
  over: DropKind;
  logoZoneRef: RefObject<HTMLDivElement | null>;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => ref.current?.showPopover(), []);

  return (
    <div
      ref={ref}
      popover="manual"
      data-region="drop"
      className="scheme-dark pointer-events-none inset-0 grid size-auto animate-fade grid-rows-[2fr_1fr] place-items-center gap-4 bg-scrim p-safe-6 text-center text-fg sm:grid-cols-[2fr_1fr] sm:grid-rows-1"
    >
      <div className="flex size-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-accent border-dashed">
        <Ic name="upload" size={32} />
        <strong className="font-semibold text-2xl">Drop to dither</strong>
      </div>
      <div
        ref={logoZoneRef}
        data-hot={over === "logo" || undefined}
        className="flex size-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-accent/75 border-dotted transition-colors duration-base data-hot:border-accent data-hot:border-dashed data-hot:bg-accent/18"
      >
        <Ic name="image" size={28} />
        <strong className="font-semibold text-2xl">Drop as logo</strong>
      </div>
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
  dragging: DropKind | null;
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
  onCloseMenu: (id: number) => void;
  toast: Toast | null;
  onUndo: () => void;
}): ReactElement {
  const host = useLayerHost();
  const notice = toast ? <ToastNotice toast={toast} onUndo={onUndo} /> : null;

  return (
    <>
      {dragging ? <DropOverlay over={dragging} logoZoneRef={logoZoneRef} /> : null}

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

      {menu ? (
        <ContextMenu key={menu.id} at={menu} host={host} onClose={() => onCloseMenu(menu.id)} />
      ) : null}

      {host ? createPortal(notice, host) : notice}

      <Tooltip />
    </>
  );
}
