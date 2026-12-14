import type { ReactElement } from "react";
import type { Placement } from "../../core/embed.ts";
import type {
  ElementChange,
  Landing,
  LandingPatch,
  LandingPreset,
  SectionOperation,
  VariantOperation,
} from "../../core/landing/index.ts";
import type { Design, Format, Mode, Params } from "../../core/params.ts";
import { applyPreset } from "../../core/presets.ts";
import type { SelectedElement } from "../components/element-inspector.tsx";
import type { VideoOptions } from "../export.ts";
import type { LoadedImage } from "../image.ts";
import { AdvancedPanel, EmbedPanel, InteractionPanel, VideoPanel } from "./export-panel.tsx";
import { LandingPanel } from "./landing-panel.tsx";
import { ImagePanel, LogoPanel } from "./media-panel.tsx";
import { ParamsPanel, type SetParam } from "./params-panel.tsx";
import { FormatPanel, PresetsPanel } from "./presets-panel.tsx";

export function InspectorSidebar({
  landingOn,
  mode,
  design,
  params,
  landing,
  image,
  logo,
  imageVersion,
  selectedSection,
  selectedElement,
  placement,
  video,
  onResetDesign,
  onCommitDesign,
  onSetParam,
  onSetFormat,
  onLandingPreset,
  onLandingChange,
  onTokensFromPalette,
  onSectionOperation,
  onSelectSection,
  onElementChange,
  onSelectElement,
  onVariantOperation,
  onPickImage,
  onClearImage,
  onImportImage,
  onExtractPalette,
  onPickLogo,
  onDropLogo,
  onClearLogo,
  onImportLogo,
  onPlacementChange,
  onCopyHtml,
  onDownloadHtml,
  onVideoChange,
}: {
  landingOn: boolean;
  mode: Mode;
  design: Design;
  params: Params;
  landing: Landing;
  image: LoadedImage | null;
  logo: LoadedImage | null;
  imageVersion: number;
  selectedSection: string | null;
  selectedElement: SelectedElement | null;
  placement: Placement;
  video: VideoOptions;
  onResetDesign: () => void;
  onCommitDesign: (next: Design) => void;
  onSetParam: SetParam;
  onSetFormat: (format: Format) => void;
  onLandingPreset: (preset: LandingPreset) => void;
  onLandingChange: (patch: LandingPatch) => void;
  onTokensFromPalette: () => void;
  onSectionOperation: (operation: SectionOperation) => void;
  onSelectSection: (id: string | null) => void;
  onElementChange: (change: ElementChange) => void;
  onSelectElement: (node: string) => void;
  onVariantOperation: (operation: VariantOperation) => void;
  onPickImage: () => void;
  onClearImage: () => void;
  onImportImage: (source: string) => Promise<void>;
  onExtractPalette: () => void;
  onPickLogo: () => void;
  onDropLogo: (file: File) => void;
  onClearLogo: () => void;
  onImportLogo: (source: string) => Promise<void>;
  onPlacementChange: (next: Placement) => void;
  onCopyHtml: () => void;
  onDownloadHtml: () => void;
  onVideoChange: (next: VideoOptions) => void;
}): ReactElement {
  return (
    <aside className="pane right">
      <header className="ph">
        <span className="t">
          {landingOn ? "Landing" : mode === "avatar" ? "Avatar" : "Background"}
        </span>
        <span className="p mono">{params.pattern}</span>
        <button type="button" className="go ghost sm" onClick={onResetDesign}>
          Reset
        </button>
      </header>
      <div className="scroll">
        {landingOn ? (
          <LandingPanel
            landing={landing}
            version={imageVersion}
            onPreset={onLandingPreset}
            onChange={onLandingChange}
            onTokensFromPalette={onTokensFromPalette}
            onSection={onSectionOperation}
            selectedSection={selectedSection}
            onSelectSection={onSelectSection}
            selectedElement={selectedElement}
            onElementChange={onElementChange}
            onSelectElement={onSelectElement}
            onVariant={onVariantOperation}
          />
        ) : null}
        {params.pattern === "image" ? (
          <ImagePanel
            image={image}
            params={params}
            set={onSetParam}
            onPick={onPickImage}
            onClear={onClearImage}
            onImport={onImportImage}
          />
        ) : null}
        {!landingOn ? (
          <LogoPanel
            logo={logo}
            params={params}
            set={onSetParam}
            onPick={onPickLogo}
            onDropFile={onDropLogo}
            onClear={onClearLogo}
            onImport={onImportLogo}
          />
        ) : null}
        {mode === "background" ? (
          <>
            <PresetsPanel
              format={design.format}
              current={params}
              version={imageVersion}
              onApply={(preset) => onCommitDesign({ ...design, background: applyPreset(preset) })}
            />
            <FormatPanel format={design.format} onChange={onSetFormat} />
          </>
        ) : null}
        <ParamsPanel
          mode={mode}
          params={params}
          set={onSetParam}
          {...(image ? { onExtract: onExtractPalette } : {})}
        />
        <InteractionPanel params={params} set={onSetParam} />
        <AdvancedPanel params={params} set={onSetParam} />
        <EmbedPanel
          placement={placement}
          onPlacement={onPlacementChange}
          onCopy={onCopyHtml}
          onDownload={onDownloadHtml}
        />
        <VideoPanel options={video} onChange={onVideoChange} />
        <p className="keys">
          <kbd>1</kbd>
          <kbd>2</kbd>
          <kbd>3</kbd> tabs, <kbd>R</kbd> randomize, <kbd>S</kbd> PNG, <kbd>V</kbd> video,{" "}
          <kbd>Space</kbd> animate, <kbd>←</kbd>
          <kbd>→</kbd> pattern, <kbd>[</kbd>
          <kbd>]</kbd> seed, <kbd>P</kbd> pointer, <kbd>D</kbd> dither, <kbd>I</kbd> invert,{" "}
          <kbd>F</kbd> focus, <kbd>⌘Z</kbd> undo
        </p>
      </div>
    </aside>
  );
}
