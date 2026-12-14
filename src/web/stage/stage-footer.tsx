import type { ReactElement } from "react";
import { encode, type Mode, type Params } from "../../core/params.ts";
import { Ic, Segmented } from "../components/controls.tsx";
import { Thumb } from "../components/thumb.tsx";
import type { VideoOptions } from "../export.ts";
import { AspectGlyph } from "../panels/presets-panel.tsx";
import { AVATAR_SIZES, type AvatarSize, nativeAvatarSide } from "../studio-persistence.ts";

export function VariationsStrip({
  variations,
  thumbSize,
  imageVersion,
  onReroll,
  onSelect,
}: {
  variations: readonly Params[];
  thumbSize: { width: number; height: number };
  imageVersion: number;
  onReroll: () => void;
  onSelect: (params: Params) => void;
}): ReactElement {
  return (
    <div className="variations">
      <div className="vh">
        <span className="cap">Variations</span>
        <button type="button" className="go ghost sm" onClick={onReroll}>
          <Ic name="shuffle" size={12} /> Reroll
        </button>
      </div>
      <div className="vrow">
        {variations.map((variation) => {
          const encoded = encode(variation);
          return (
            <button
              key={encoded}
              type="button"
              className="vtile"
              data-variation={encoded}
              onClick={() => onSelect(variation)}
              aria-label={`Use ${variation.pattern} variation`}
            >
              <Thumb
                params={variation}
                width={thumbSize.width}
                height={thumbSize.height}
                version={imageVersion}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ExportBar({
  landingOn,
  mode,
  params,
  outputSize,
  avatarSize,
  onAvatarSize,
  video,
  progress,
  onSavePng,
  onSaveVideo,
  onCancelVideo,
  onCopyHtml,
  onCopyLink,
  onDownloadLanding,
  onCopyLanding,
  onOpenLanding,
}: {
  landingOn: boolean;
  mode: Mode;
  params: Params;
  outputSize: { width: number; height: number };
  avatarSize: AvatarSize;
  onAvatarSize: (size: AvatarSize) => void;
  video: VideoOptions;
  progress: number | null;
  onSavePng: () => void;
  onSaveVideo: () => void;
  onCancelVideo: () => void;
  onCopyHtml: () => void;
  onCopyLink: () => void;
  onDownloadLanding: () => void;
  onCopyLanding: () => void;
  onOpenLanding: () => void;
}): ReactElement {
  if (landingOn) {
    return (
      <div className="exportbar">
        <button
          type="button"
          className="go"
          onClick={onDownloadLanding}
          data-tip="Save the page as one HTML file"
        >
          <Ic name="download" /> Page HTML
        </button>
        <button
          type="button"
          className="go ghost"
          onClick={onCopyLanding}
          data-tip="Copy the page's HTML"
        >
          <Ic name="code" /> Copy
        </button>
        <button
          type="button"
          className="go ghost icon"
          onClick={onOpenLanding}
          data-tip="Open in a new tab"
          aria-label="Open in a new tab"
        >
          <Ic name="link" />
        </button>
      </div>
    );
  }

  return (
    <div className="exportbar">
      {mode === "avatar" ? (
        <Segmented
          label="Export size"
          value={avatarSize}
          onChange={onAvatarSize}
          options={AVATAR_SIZES.map((size) => ({
            value: size,
            label: size === "native" ? (params.cellStyle === "ascii" ? "Glyph" : "1:1") : size,
            tip:
              size === "native"
                ? params.cellStyle === "ascii"
                  ? `Character resolution (${nativeAvatarSide(params)}px, up to 4096px)`
                  : `One pixel per cell (${params.cells}px)`
                : `${size}px`,
          }))}
        />
      ) : (
        <span className="outsize">
          <AspectGlyph width={outputSize.width} height={outputSize.height} />
          <span className="mono">
            {outputSize.width}×{outputSize.height}
          </span>
        </span>
      )}
      <button type="button" className="go" onClick={onSavePng} data-tip="Save PNG (S)">
        <Ic name="download" /> PNG
      </button>
      {progress === null ? (
        <button
          type="button"
          className="go"
          onClick={onSaveVideo}
          data-tip="Save looping video (V)"
        >
          <Ic name="film" /> {video.format.toUpperCase()}
        </button>
      ) : (
        <button
          type="button"
          className="go ghost progress"
          onClick={onCancelVideo}
          data-tip="Cancel"
        >
          <i style={{ width: `${Math.round(progress * 100)}%` }} />
          <span className="mono">{Math.round(progress * 100)}%</span>
        </button>
      )}
      <button
        type="button"
        className="go ghost"
        onClick={onCopyHtml}
        data-tip="Live snippet for any web page"
      >
        <Ic name="code" /> HTML
      </button>
      <button
        type="button"
        className="go ghost icon"
        onClick={onCopyLink}
        data-tip="Copy share link"
        aria-label="Copy share link"
      >
        <Ic name="link" />
      </button>
    </div>
  );
}
