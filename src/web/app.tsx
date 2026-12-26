import { type ReactElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type LoadedImageSettings, paramsWithImage } from "../core/image-blend.ts";
import {
  DITHERS,
  type DitherId,
  FORMATS,
  type InteractionId,
  type Mode,
  PATTERNS,
  type Params,
  type PatternId,
} from "../core/params.ts";
import type { MenuAt, MenuItem, MenuSource } from "./components/context-menu.tsx";
import { PatternRail } from "./components/pattern-rail.tsx";
import { StudioOverlays, StudioToolbar } from "./components/studio-chrome.tsx";
import { fitBox, useStill } from "./components/thumb.tsx";
import { buildContextMenuItems } from "./context-menu-items.ts";
import { firstImage } from "./image.ts";
import { InspectorSidebar } from "./panels/inspector-sidebar.tsx";
import { ArtStage } from "./stage/art.tsx";
import { ExportBar, VariationsStrip } from "./stage/footer.tsx";
import { buildPatternTiles, buildVariations } from "./studio-persistence.ts";
import { useTheme } from "./theme.ts";
import {
  type DropKind,
  useContextMenuListeners,
  useDropAndPaste,
  useStudioKeyboardShortcuts,
} from "./use-studio-events.ts";
import { useStudioState } from "./use-studio-state.ts";

export function App(): ReactElement {
  const theme = useTheme();
  const studio = useStudioState();
  const [dragging, setDragging] = useState<DropKind | null>(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const menuCountRef = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const pickerRef = useRef<HTMLInputElement>(null);
  const pickedSettingsRef = useRef<LoadedImageSettings>({});
  const logoPickerRef = useRef<HTMLInputElement>(null);
  const logoZoneRef = useRef<HTMLDivElement>(null);
  const lastInteractRef = useRef<Record<Mode, InteractionId>>({
    avatar: "lens",
    background: "lens",
  });
  const lastDitherRef = useRef<Record<Mode, DitherId>>({
    avatar: "bayer4",
    background: "bayer8",
  });

  const { design, mode, params } = studio;

  useEffect(() => {
    if (params.interact !== "none") {
      lastInteractRef.current[mode] = params.interact;
    }
  }, [mode, params.interact]);

  const openPicker = useCallback((settings: LoadedImageSettings) => {
    pickedSettingsRef.current = settings;
    pickerRef.current?.click();
  }, []);
  const pickImage = useCallback(() => openPicker({}), [openPicker]);
  const pickLogo = useCallback(() => logoPickerRef.current?.click(), []);
  const openMenu = useCallback((source: MenuSource, items: MenuItem[]) => {
    menuCountRef.current += 1;
    setMenu({ id: menuCountRef.current, source, items });
  }, []);
  const closeMenu = useCallback(
    (id: number) => setMenu((current) => (current?.id === id ? null : current)),
    [],
  );
  const stopWatching = useCallback(() => studio.setWatching(false), [studio]);

  const toggleAnimate = useCallback(() => {
    const active = studio.getState().design;
    studio.setParam("animate", !active[active.mode].animate);
  }, [studio]);

  const togglePointer = useCallback(() => {
    const active = studio.getState().design;
    const current = active[active.mode];
    if (current.interact === "none") {
      studio.setParam("interact", lastInteractRef.current[active.mode]);
    } else {
      lastInteractRef.current[active.mode] = current.interact;
      studio.setParam("interact", "none");
    }
  }, [studio]);

  const toggleDither = useCallback(() => {
    const active = studio.getState().design;
    const current = active[active.mode];
    if (current.ditherMode === "none") {
      studio.setParam("ditherMode", lastDitherRef.current[active.mode]);
    } else {
      lastDitherRef.current[active.mode] = current.ditherMode;
      studio.setParam("ditherMode", "none");
    }
  }, [studio]);

  const commitParams = useCallback(
    (next: Params) => studio.commitDesign({ ...design, [mode]: next }),
    [studio, design, mode],
  );

  const selectPattern = useCallback(
    (pattern: PatternId) => {
      if (pattern !== "image") {
        studio.setParam("pattern", pattern);
        return;
      }

      if (!studio.media.image) {
        openPicker({ pattern });
        return;
      }

      if (params.pattern !== pattern) {
        commitParams(paramsWithImage(params, { pattern }));
      }
    },
    [studio, params, openPicker, commitParams],
  );

  const stepPattern = useCallback(
    (dir: number) => {
      const index = PATTERNS.findIndex((entry) => entry.id === params.pattern);
      const patternAt = (offset: number) =>
        PATTERNS[(index + offset + PATTERNS.length) % PATTERNS.length];
      const neighbour = patternAt(dir);
      const next =
        neighbour?.id === "image" && !studio.media.image ? patternAt(dir * 2) : neighbour;
      if (next) {
        studio.setParam("pattern", next.id);
      }
    },
    [params.pattern, studio],
  );

  const still = useStill(params);
  const tiles = useMemo(() => buildPatternTiles(still), [still]);
  const variations = useMemo(
    () => buildVariations(still, mode, studio.variationSeed),
    [still, mode, studio.variationSeed],
  );

  const menuBuilderRef = useRef<(target: Element | null) => MenuItem[]>(() => []);

  menuBuilderRef.current = (target) =>
    buildContextMenuItems(
      {
        mode,
        design,
        params,
        variations,
        image: studio.media.image,
        logo: studio.media.logo,
        canUndo: studio.designHistoryCount > 0,
        canRedo: studio.designFutureCount > 0,
        isExportingPng: studio.exports.isExportingPng,
        isExportingVideo: studio.exports.progress !== null,
        focus: studio.focus,
        setMode: studio.setMode,
        commitDesign: studio.commitDesign,
        selectPattern,
        setParam: studio.setParam,
        shuffle: studio.shuffle,
        undo: studio.undoDesign,
        redo: studio.redoDesign,
        savePng: studio.exports.savePng,
        copyPng: studio.exports.copyPng,
        saveVideo: studio.exports.saveVideo,
        copyHtml: studio.exports.copyHtml,
        copyLink: studio.exports.copyLink,
        pickImage,
        pickLogo,
        clearLogo: studio.clearLogo,
        toggleAnimate,
        toggleDither,
        toggleFocus: () => studio.setFocus((current) => !current),
      },
      target,
    );

  const getMenuItems = useCallback((target: Element | null) => menuBuilderRef.current(target), []);

  useDropAndPaste({
    logoZoneRef,
    onDraggingChange: setDragging,
    onImageFile: studio.onImageFile,
    onLogoFile: studio.onLogoFile,
  });

  useStudioKeyboardShortcuts({
    params,
    isExportingVideo: studio.exports.progress !== null,
    shuffle: studio.shuffle,
    undo: studio.undoDesign,
    redo: studio.redoDesign,
    savePng: studio.exports.savePng,
    saveVideo: studio.exports.saveVideo,
    setMode: studio.setMode,
    stepPattern,
    toggleAnimate,
    togglePointer,
    toggleDither,
    setParam: studio.setParam,
    setFocus: studio.setFocus,
  });

  useContextMenuListeners({ getMenuItems, onOpenMenu: openMenu });

  const actionsMenu = menu?.source instanceof HTMLElement ? menu : null;
  const out = studio.outputSize(design);
  const vthumb =
    mode === "avatar" ? { width: 64, height: 64 } : fitBox(out.width, out.height, 96, 64);
  const formatLabel = FORMATS.find((entry) => entry.id === design.format.id)?.label ?? "Custom";
  const patternLabel = PATTERNS.find((entry) => entry.id === params.pattern)?.label;
  const pixel = Math.min(out.width, out.height) / params.cells;

  return (
    <div
      className="group/app grid h-screen grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-clip bg-canvas pt-(--safe-top) pr-(--safe-right) pl-(--safe-left) supports-[height:100dvh]:h-dvh md:grid-cols-[minmax(0,1fr)_var(--width-inspector-compact)] md:data-focus:grid-cols-[minmax(0,1fr)_0] lg:grid-cols-[var(--width-rail)_minmax(0,1fr)_var(--width-inspector)] lg:data-focus:grid-cols-[0_minmax(0,1fr)_0]"
      data-focus={studio.focus || undefined}
    >
      <button
        type="button"
        className="fixed top-(--safe-top) left-(--safe-left) m-2 rounded-sm bg-inverse px-3 py-2 font-medium text-on-inverse shadow-md not-focus:sr-only focus:z-3 forced-colors:border"
        onClick={() => headingRef.current?.focus()}
      >
        Skip to canvas
      </button>

      <PatternRail
        tiles={tiles}
        activePattern={params.pattern}
        hasImage={studio.media.image !== null}
        imageVersion={studio.media.imageVersion}
        focus={studio.focus}
        onSelectPattern={selectPattern}
      />

      <div
        className="@container/main flex min-h-0 min-w-0 flex-col overflow-y-auto overflow-x-hidden group-has-[:is(nav,aside):popover-open]/app:pointer-events-none scroll-py-2 tall:scroll-pt-0"
        data-region="column"
      >
        <StudioToolbar
          mode={mode}
          params={params}
          focus={studio.focus}
          canUndo={studio.designHistoryCount > 0}
          canRedo={studio.designFutureCount > 0}
          bridgeStatus={studio.bridge.status}
          bridgeLog={studio.bridge.log}
          themePreference={theme.preference}
          onModeChange={studio.setMode}
          onRandomize={studio.shuffle}
          onUndo={studio.undoDesign}
          onRedo={studio.redoDesign}
          onSeedChange={(seed) => studio.setParam("seed", seed)}
          onToggleAnimate={toggleAnimate}
          onTogglePointer={togglePointer}
          onToggleDither={toggleDither}
          onToggleInvert={() => studio.setParam("invert", !params.invert)}
          onToggleFocus={() => studio.setFocus((current) => !current)}
          onWatchAgent={() => studio.setWatching(true)}
          onThemeChange={theme.setPreference}
        />

        <main
          aria-label="Canvas"
          className="relative flex min-w-0 shrink-0 grow flex-col items-center gap-3 px-3 pt-3 pb-safe-6 md:gap-4 md:px-6 md:pt-4 tall:**:scroll-mt-[calc(var(--toolbar-height)+--spacing(2))]"
        >
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="absolute top-1 max-w-[calc(100%-1rem)] rounded-sm bg-surface px-3 py-2 text-center font-semibold shadow-md not-focus:sr-only focus:z-1"
          >
            {mode === "avatar" ? "Avatar" : "Background"} canvas, {patternLabel}
          </h1>

          <ArtStage
            mode={mode}
            params={params}
            phaseOffsetRef={studio.phaseOffsetRef}
            outputSize={out}
            imageVersion={studio.media.imageVersion}
            hasImage={studio.media.image !== null}
            bridgeStatus={studio.bridge.status}
            bridgeLog={studio.bridge.log}
            onPickImage={pickImage}
          />

          <div
            className="-mt-1 max-w-full shrink-0 text-balance text-center font-mono text-fg-3 text-xs max-md:group-data-focus/app:hidden md:-mt-2"
            data-region="output"
          >
            {mode === "background" ? `${formatLabel}, ` : ""}
            {out.width}×{out.height},{" "}
            {pixel >= 1 ? `${Number(pixel.toFixed(1))} px cells` : `${params.cells} cells`},{" "}
            {params.palette.length} colours,{" "}
            {DITHERS.find((entry) => entry.id === params.ditherMode)?.label}
          </div>

          <VariationsStrip
            variations={variations}
            thumbSize={vthumb}
            imageVersion={studio.media.imageVersion}
            onReroll={studio.rerollVariations}
            onSelect={commitParams}
          />

          <ExportBar
            mode={mode}
            params={params}
            outputSize={out}
            avatarSize={studio.avatarSize}
            onAvatarSize={studio.setAvatarSize}
            video={studio.video}
            isExportingPng={studio.exports.isExportingPng}
            progress={studio.exports.progress}
            onSavePng={() => void studio.exports.savePng()}
            onSaveVideo={() => void studio.exports.saveVideo()}
            onCancelVideo={studio.exports.cancelVideo}
            onCopyHtml={() => void studio.exports.copyHtml()}
            onCopyLink={studio.exports.copyLink}
            isMenuOpen={actionsMenu !== null}
            onToggleMenu={(button) =>
              actionsMenu ? closeMenu(actionsMenu.id) : openMenu(button, getMenuItems(null))
            }
          />
        </main>
      </div>

      <InspectorSidebar
        mode={mode}
        design={design}
        params={params}
        image={studio.media.image}
        logo={studio.media.logo}
        placement={studio.placement[mode]}
        video={studio.video}
        focus={studio.focus}
        onResetDesign={studio.resetDesign}
        onSetParam={studio.setParam}
        onCommitParams={commitParams}
        onSelectPattern={selectPattern}
        onSetFormat={studio.setFormat}
        onPickImage={pickImage}
        onClearImage={studio.clearImage}
        onImportImage={studio.importImage}
        onExtractPalette={studio.extractPaletteFromImage}
        onPickLogo={pickLogo}
        onClearLogo={studio.clearLogo}
        onImportLogo={studio.importLogo}
        onPlacementChange={(next) =>
          studio.setPlacement((current) => ({ ...current, [mode]: next }))
        }
        onCopyHtml={() => void studio.exports.copyHtml()}
        onDownloadHtml={() => void studio.exports.downloadHtml()}
        onVideoChange={studio.setVideo}
      />

      <input
        ref={logoPickerRef}
        type="file"
        accept="image/*,.svg"
        hidden
        onChange={(event) => {
          studio.onLogoFile(firstImage(event.target.files));
          event.target.value = "";
        }}
      />
      <input
        ref={pickerRef}
        type="file"
        accept="image/*,.svg"
        hidden
        onChange={(event) => {
          studio.onImageFile(firstImage(event.target.files), pickedSettingsRef.current);
          event.target.value = "";
        }}
      />

      <StudioOverlays
        dragging={dragging}
        logoZoneRef={logoZoneRef}
        watching={studio.watching}
        params={params}
        outputSize={out}
        watchLabel={mode === "background" ? formatLabel : "avatar"}
        bridgeStatus={studio.bridge.status}
        bridgeLog={studio.bridge.log}
        imageVersion={studio.media.imageVersion}
        onStopWatching={stopWatching}
        menu={menu}
        onCloseMenu={closeMenu}
        toast={studio.toast}
        onUndo={studio.undoDesign}
      />
    </div>
  );
}
