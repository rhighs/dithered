import type { ReactElement } from "react";
import type { Placement } from "../../core/embed.ts";
import type { Design, Format, Mode, Params, PatternId } from "../../core/params.ts";
import { logoReach } from "../../core/shader-uniforms.ts";
import { Button } from "../components/button.tsx";
import { Pane } from "../components/pane.tsx";
import type { VideoOptions } from "../export.ts";
import type { LoadedImage } from "../image.ts";
import { HISTORY_KEYS } from "../shortcuts.ts";
import { AdvancedPanel, EmbedPanel, InteractionPanel, VideoPanel } from "./export.tsx";
import { FormatPanel } from "./format.tsx";
import { ImagePanel, LogoPanel } from "./media.tsx";
import { ParamsPanel, type SetParam } from "./params.tsx";

export function InspectorSidebar({
  mode,
  design,
  params,
  image,
  logo,
  placement,
  video,
  focus,
  onResetDesign,
  onSetParam,
  onCommitParams,
  onSelectPattern,
  onSetFormat,
  onPickImage,
  onClearImage,
  onImportImage,
  onExtractPalette,
  onPickLogo,
  onClearLogo,
  onImportLogo,
  onPlacementChange,
  onCopyHtml,
  onDownloadHtml,
  onVideoChange,
}: {
  mode: Mode;
  design: Design;
  params: Params;
  image: LoadedImage | null;
  logo: LoadedImage | null;
  placement: Placement;
  video: VideoOptions;
  focus: boolean;
  onResetDesign: () => void;
  onSetParam: SetParam;
  onCommitParams: (next: Params) => void;
  onSelectPattern: (pattern: PatternId) => void;
  onSetFormat: (format: Format) => void;
  onPickImage: () => void;
  onClearImage: () => void;
  onImportImage: (source: string) => Promise<void>;
  onExtractPalette: () => void;
  onPickLogo: () => void;
  onClearLogo: () => void;
  onImportLogo: (source: string) => Promise<void>;
  onPlacementChange: (next: Placement) => void;
  onCopyHtml: () => void;
  onDownloadHtml: () => void;
  onVideoChange: (next: VideoOptions) => void;
}): ReactElement {
  return (
    <Pane
      id="controls"
      side="right"
      label="Inspector"
      focus={focus}
      title={mode === "avatar" ? "Avatar" : "Background"}
      subtitle={params.pattern}
      mono
      action={
        <Button variant="ghost" size="sm" onClick={onResetDesign}>
          Reset
        </Button>
      }
    >
      <ImagePanel
        image={image}
        mode={mode}
        params={params}
        set={onSetParam}
        onCommit={onCommitParams}
        onPick={onPickImage}
        onClear={onClearImage}
        onImport={onImportImage}
      />
      <LogoPanel
        logo={logo}
        params={params}
        reach={
          mode === "avatar" ? { x: 1, y: 1 } : logoReach(design.format.width, design.format.height)
        }
        set={onSetParam}
        onPick={onPickLogo}
        onClear={onClearLogo}
        onImport={onImportLogo}
      />
      {mode === "background" ? <FormatPanel format={design.format} onChange={onSetFormat} /> : null}
      <ParamsPanel
        mode={mode}
        params={params}
        set={onSetParam}
        onSelectPattern={onSelectPattern}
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
      <p className="px-3 py-4 text-fg-3 text-xs leading-loose [@media(hover:none)_and_(pointer:coarse)]:hidden">
        <kbd>1</kbd>
        <kbd>2</kbd> tabs, <kbd>R</kbd> randomize, <kbd>S</kbd> PNG, <kbd>V</kbd> video,{" "}
        <kbd>Space</kbd> animate, <kbd>←</kbd>
        <kbd>→</kbd> pattern, <kbd>[</kbd>
        <kbd>]</kbd> seed, <kbd>P</kbd> pointer, <kbd>D</kbd> dither, <kbd>I</kbd> invert,{" "}
        <kbd>F</kbd> focus, <kbd>{HISTORY_KEYS.undo}</kbd> undo, <kbd>{HISTORY_KEYS.redo}</kbd> redo
      </p>
    </Pane>
  );
}
