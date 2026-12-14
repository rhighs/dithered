import type { ReactElement, RefObject } from "react";
import { type Mode, PATTERNS, type Params, type PatternId } from "../../core/params.ts";
import type { Activity, BridgeStatus } from "../bridge.ts";
import type { ThemePreference } from "../theme.ts";
import { AgentBadge, AgentView } from "./agent-view.tsx";
import { ContextMenu, type MenuAt } from "./context-menu.tsx";
import { Ic, QuickToggle, Segmented, ThemeToggle } from "./controls.tsx";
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
  onPickImage,
}: {
  tiles: readonly PatternTile[];
  activePattern: PatternId;
  hasImage: boolean;
  imageVersion: number;
  onSelectPattern: (pattern: PatternId) => void;
  onPickImage: () => void;
}): ReactElement {
  return (
    <aside className="pane left">
      <header className="ph">
        <span className="mark" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="t">Dithered</span>
        <span className="p">{PATTERNS.length} patterns</span>
      </header>
      <div className="scroll">
        <div className="tiles" role="listbox" aria-label="Pattern">
          {tiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              role="option"
              aria-selected={tile.id === activePattern}
              data-pattern={tile.id}
              className="tile"
              onClick={() => {
                onSelectPattern(tile.id);
                if (tile.id === "image" && !hasImage) {
                  onPickImage();
                }
              }}
            >
              <span className="tthumb">
                <Thumb params={tile.params} width={96} height={96} version={imageVersion} />
                {tile.id === "image" && !hasImage ? (
                  <span className="tile-ic">
                    <Ic name="upload" size={24} />
                  </span>
                ) : null}
              </span>
              <span>{tile.label}</span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}

export function StudioToolbar({
  landingOn,
  mode,
  params,
  focus,
  canUndo,
  canRedo,
  bridgeStatus,
  bridgeLog,
  themePreference,
  onShowTab,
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
  landingOn: boolean;
  mode: Mode;
  params: Params;
  focus: boolean;
  canUndo: boolean;
  canRedo: boolean;
  bridgeStatus: BridgeStatus;
  bridgeLog: Activity[];
  themePreference: ThemePreference;
  onShowTab: (tab: Mode | "landing") => void;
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
    <div className="toolbar">
      <div className="tabs">
        <Segmented<Mode | "landing">
          label="Mode"
          value={landingOn ? "landing" : mode}
          onChange={onShowTab}
          options={[
            { value: "avatar", label: "Avatar" },
            { value: "background", label: "Background" },
            { value: "landing", label: "Landing" },
          ]}
        />
      </div>
      <button
        type="button"
        className="go"
        onClick={onRandomize}
        data-tip={landingOn ? "New page composition (R)" : "Randomize (R)"}
      >
        <Ic name="dice" /> Randomize
      </button>
      <button
        type="button"
        className="go ghost icon"
        onClick={onUndo}
        disabled={!canUndo}
        data-tip="Undo (⌘Z)"
        aria-label="Undo"
      >
        <Ic name="undo" />
      </button>
      <button
        type="button"
        className="go ghost icon redo"
        onClick={onRedo}
        disabled={!canRedo}
        data-tip="Redo (⇧⌘Z)"
        aria-label="Redo"
      >
        <Ic name="undo" />
      </button>
      <div className="seed">
        <span>Seed</span>
        <input
          type="number"
          min={0}
          max={999}
          value={params.seed}
          onChange={(event) =>
            onSeedChange(Math.max(0, Math.min(999, Number(event.target.value) || 0)))
          }
        />
      </div>
      <div className="quick" role="toolbar" aria-label="Quick toggles">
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
      <span className="grow" />
      <AgentBadge status={bridgeStatus} log={bridgeLog} onWatch={onWatchAgent} />
      <ThemeToggle value={themePreference} onChange={onThemeChange} />
    </div>
  );
}

export function StudioOverlays({
  dragging,
  landingOn,
  logoZoneRef,
  watching,
  params,
  outputSize,
  watchLabel,
  bridgeStatus,
  bridgeLog,
  imageVersion,
  landingHtml,
  onStopWatching,
  menu,
  onCloseMenu,
  toast,
}: {
  dragging: boolean;
  landingOn: boolean;
  logoZoneRef: RefObject<HTMLDivElement | null>;
  watching: boolean;
  params: Params;
  outputSize: { width: number; height: number };
  watchLabel: string;
  bridgeStatus: BridgeStatus;
  bridgeLog: Activity[];
  imageVersion: number;
  landingHtml: string;
  onStopWatching: () => void;
  menu: MenuAt | null;
  onCloseMenu: () => void;
  toast: string | null;
}): ReactElement {
  return (
    <>
      {dragging ? (
        <div className={`drop${landingOn ? "" : " split"}`}>
          <div>
            <Ic name="upload" size={32} />
            <strong>Drop to dither</strong>
          </div>
          {landingOn ? null : (
            <div ref={logoZoneRef} className="logozone">
              <Ic name="image" size={28} />
              <strong>Drop as logo</strong>
            </div>
          )}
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
          {...(landingOn ? { html: landingHtml } : {})}
          onClose={onStopWatching}
        />
      ) : null}

      {menu ? <ContextMenu at={menu} onClose={onCloseMenu} /> : null}

      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </>
  );
}
