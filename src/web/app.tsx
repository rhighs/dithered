import { type ReactElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DITHERS,
  type DitherId,
  FORMATS,
  type InteractionId,
  type Mode,
  PATTERNS,
} from "../core/params.ts";
import type { MenuAt, MenuItem } from "./components/context-menu.tsx";
import { Segmented } from "./components/controls.tsx";
import { PatternRail, StudioOverlays, StudioToolbar } from "./components/studio-chrome.tsx";
import { fitBox } from "./components/thumb.tsx";
import { buildContextMenuItems } from "./context-menu-items.ts";
import { firstImage } from "./image.ts";
import { InspectorSidebar } from "./panels/inspector-sidebar.tsx";
import { ArtStage } from "./stage/art.tsx";
import { ExportBar, VariationsStrip } from "./stage/footer.tsx";
import { DEVICES } from "./stage/landing-preview.tsx";
import { buildPatternTiles, buildVariations } from "./studio-persistence.ts";
import { useTheme } from "./theme.ts";
import {
  useContextMenuListeners,
  useDropAndPaste,
  useStudioKeyboardShortcuts,
} from "./use-studio-events.ts";
import { useStudioState } from "./use-studio-state.ts";

export function App(): ReactElement {
  const theme = useTheme();
  const studio = useStudioState();
  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState<MenuAt | null>(null);

  const pickerRef = useRef<HTMLInputElement>(null);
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

  const { design, mode, params, landing, landingOn } = studio;

  useEffect(() => {
    if (params.interact !== "none") {
      lastInteractRef.current[mode] = params.interact;
    }
  }, [mode, params.interact]);

  const pickImage = useCallback(() => pickerRef.current?.click(), []);
  const pickLogo = useCallback(() => logoPickerRef.current?.click(), []);
  const closeMenu = useCallback(() => setMenu(null), []);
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

  const stepPattern = useCallback(
    (dir: number) => {
      const index = PATTERNS.findIndex((entry) => entry.id === params.pattern);
      const next = PATTERNS[(index + dir + PATTERNS.length) % PATTERNS.length];
      if (next) {
        studio.setParam("pattern", next.id);
      }
    },
    [params.pattern, studio],
  );

  const tiles = useMemo(() => buildPatternTiles(params), [params]);
  const variations = useMemo(
    () => buildVariations(params, mode, studio.variationSeed),
    [params, mode, studio.variationSeed],
  );

  const menuBuilderRef = useRef<
    (
      target: Element | null,
      from?: "landing",
      hit?: string,
      act?: (action: string) => void,
    ) => MenuItem[]
  >(() => []);

  menuBuilderRef.current = (target, from, hit, act) =>
    buildContextMenuItems(
      {
        landingOn,
        mode,
        design,
        params,
        variations,
        image: studio.media.image,
        logo: studio.media.logo,
        hasHistory: landingOn ? studio.landingHistoryCount > 0 : studio.designHistoryCount > 0,
        isExportingVideo: studio.exports.progress !== null,
        focus: studio.focus,
        showTab: studio.showTab,
        getLanding: studio.getLanding,
        commitLanding: studio.commitLanding,
        commitDesign: studio.commitDesign,
        setParam: studio.setParam,
        shuffle: studio.shuffle,
        shuffleLanding: studio.shuffleLanding,
        undo: landingOn ? studio.undoLanding : studio.undoDesign,
        savePng: studio.exports.savePng,
        copyPng: studio.exports.copyPng,
        saveVideo: studio.exports.saveVideo,
        copyHtml: studio.exports.copyHtml,
        copyLink: studio.exports.copyLink,
        openLanding: studio.exports.openLanding,
        copyLanding: studio.exports.copyLanding,
        downloadLanding: studio.exports.downloadLanding,
        pickImage,
        pickLogo,
        clearLogo: studio.clearLogo,
        toggleAnimate,
        toggleDither,
        toggleFocus: () => studio.setFocus((current) => !current),
      },
      target,
      from,
      hit,
      act,
    );

  const getMenuItems = useCallback(
    (target: Element | null, from?: "landing", hit?: string, act?: (action: string) => void) =>
      menuBuilderRef.current(target, from, hit, act),
    [],
  );

  useDropAndPaste({
    logoZoneRef,
    onDraggingChange: setDragging,
    onImageFile: studio.onImageFile,
    onLogoFile: studio.onLogoFile,
  });

  useStudioKeyboardShortcuts({
    landingOn,
    params,
    isExportingVideo: studio.exports.progress !== null,
    shuffle: studio.shuffle,
    shuffleLanding: studio.shuffleLanding,
    undo: studio.undoDesign,
    redo: studio.redoDesign,
    undoLanding: studio.undoLanding,
    redoLanding: studio.redoLanding,
    savePng: studio.exports.savePng,
    saveVideo: studio.exports.saveVideo,
    showTab: studio.showTab,
    stepPattern,
    toggleAnimate,
    togglePointer,
    toggleDither,
    setParam: studio.setParam,
    setFocus: studio.setFocus,
  });

  useContextMenuListeners({ getMenuItems, onOpenMenu: setMenu });

  const out = studio.outputSize(design);
  const vthumb =
    mode === "avatar" ? { width: 64, height: 64 } : fitBox(out.width, out.height, 96, 64);
  const formatLabel = FORMATS.find((entry) => entry.id === design.format.id)?.label ?? "Custom";
  const pixel = Math.min(out.width, out.height) / params.cells;

  return (
    <div className={studio.focus ? "app focus" : "app"}>
      <PatternRail
        tiles={tiles}
        activePattern={params.pattern}
        hasImage={studio.media.image !== null}
        imageVersion={studio.media.imageVersion}
        onSelectPattern={(pattern) => studio.setParam("pattern", pattern)}
        onPickImage={pickImage}
      />

      <main className="stage">
        <StudioToolbar
          landingOn={landingOn}
          mode={mode}
          params={params}
          focus={studio.focus}
          canUndo={landingOn ? studio.landingHistoryCount > 0 : studio.designHistoryCount > 0}
          canRedo={landingOn ? studio.landingFutureCount > 0 : studio.designFutureCount > 0}
          bridgeStatus={studio.bridge.status}
          bridgeLog={studio.bridge.log}
          themePreference={theme.preference}
          onShowTab={studio.showTab}
          onRandomize={() => (landingOn ? studio.shuffleLanding() : studio.shuffle())}
          onUndo={landingOn ? studio.undoLanding : studio.undoDesign}
          onRedo={landingOn ? studio.redoLanding : studio.redoDesign}
          onSeedChange={(seed) => studio.setParam("seed", seed)}
          onToggleAnimate={toggleAnimate}
          onTogglePointer={togglePointer}
          onToggleDither={toggleDither}
          onToggleInvert={() => studio.setParam("invert", !params.invert)}
          onToggleFocus={() => studio.setFocus((current) => !current)}
          onWatchAgent={() => studio.setWatching(true)}
          onThemeChange={theme.setPreference}
        />

        <ArtStage
          mode={mode}
          params={params}
          outputSize={out}
          imageVersion={studio.media.imageVersion}
          hasImage={studio.media.image !== null}
          landingOn={landingOn}
          landingHtml={studio.landingHtml}
          device={studio.device}
          selectedSection={studio.selectedSection}
          selectedElement={
            studio.selectedElement
              ? { id: studio.selectedElement.id, node: studio.selectedElement.node }
              : null
          }
          bridgeStatus={studio.bridge.status}
          bridgeLog={studio.bridge.log}
          onPickImage={pickImage}
        />

        {landingOn ? (
          <div className="meta devices">
            <Segmented
              label="Device"
              value={studio.device}
              onChange={studio.setDevice}
              options={DEVICES.map((entry) => ({
                value: entry.id,
                label: entry.label,
                tip: `${entry.width}×${entry.height}`,
              }))}
            />
          </div>
        ) : (
          <div className="meta mono">
            {mode === "background" ? `${formatLabel}, ` : ""}
            {out.width}×{out.height},{" "}
            {pixel >= 1 ? `${Number(pixel.toFixed(1))} px cells` : `${params.cells} cells`},{" "}
            {params.palette.length} colours,{" "}
            {DITHERS.find((entry) => entry.id === params.ditherMode)?.label}
          </div>
        )}

        <VariationsStrip
          variations={variations}
          thumbSize={vthumb}
          imageVersion={studio.media.imageVersion}
          onReroll={studio.rerollVariations}
          onSelect={(variation) => studio.commitDesign({ ...design, [mode]: variation })}
        />

        <ExportBar
          landingOn={landingOn}
          mode={mode}
          params={params}
          outputSize={out}
          avatarSize={studio.avatarSize}
          onAvatarSize={studio.setAvatarSize}
          video={studio.video}
          progress={studio.exports.progress}
          onSavePng={() => void studio.exports.savePng()}
          onSaveVideo={() => void studio.exports.saveVideo()}
          onCancelVideo={studio.exports.cancelVideo}
          onCopyHtml={() => void studio.exports.copyHtml()}
          onCopyLink={studio.exports.copyLink}
          onDownloadLanding={() => void studio.exports.downloadLanding()}
          onCopyLanding={() => void studio.exports.copyLanding()}
          onOpenLanding={() => void studio.exports.openLanding()}
        />
      </main>

      <InspectorSidebar
        landingOn={landingOn}
        mode={mode}
        design={design}
        params={params}
        landing={landing}
        image={studio.media.image}
        logo={studio.media.logo}
        imageVersion={studio.media.imageVersion}
        selectedSection={studio.selectedSection}
        selectedElement={studio.selectedElement}
        placement={studio.placement[mode]}
        video={studio.video}
        onResetDesign={studio.resetDesign}
        onCommitDesign={studio.commitDesign}
        onSetParam={studio.setParam}
        onSetFormat={studio.setFormat}
        onLandingPreset={studio.applyLandingPresetItem}
        onLandingChange={studio.changeLanding}
        onTokensFromPalette={studio.landingTokensFromPalette}
        onSectionOperation={studio.sectionOperation}
        onSelectSection={studio.selectLandingSection}
        onElementChange={studio.changeLandingElement}
        onSelectElement={studio.selectLandingElement}
        onVariantOperation={studio.variantOperation}
        onPickImage={pickImage}
        onClearImage={studio.clearImage}
        onImportImage={studio.importImage}
        onExtractPalette={studio.extractPaletteFromImage}
        onPickLogo={pickLogo}
        onDropLogo={studio.onLogoFile}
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
        accept="image/*"
        hidden
        onChange={(event) => {
          studio.onImageFile(firstImage(event.target.files));
          event.target.value = "";
        }}
      />

      <StudioOverlays
        dragging={dragging}
        landingOn={landingOn}
        logoZoneRef={logoZoneRef}
        watching={studio.watching}
        params={params}
        outputSize={out}
        watchLabel={mode === "background" ? formatLabel : "avatar"}
        bridgeStatus={studio.bridge.status}
        bridgeLog={studio.bridge.log}
        imageVersion={studio.media.imageVersion}
        landingHtml={studio.landingHtml}
        onStopWatching={stopWatching}
        menu={menu}
        onCloseMenu={closeMenu}
        toast={studio.toast}
      />
    </div>
  );
}
