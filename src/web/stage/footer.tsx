import type { ReactElement } from "react";
import type { Mode, Params } from "../../core/params.ts";
import { Button } from "../components/button.tsx";
import { Ic, Segmented } from "../components/controls.tsx";
import { Thumb } from "../components/thumb.tsx";
import type { VideoOptions } from "../export.ts";
import { AspectGlyph } from "../panels/presets.tsx";
import {
  AVATAR_SIZES,
  type AvatarSize,
  nativeAvatarSide,
  type Variation,
} from "../studio-persistence.ts";

export function VariationsStrip({
  variations,
  thumbSize,
  imageVersion,
  onReroll,
  onSelect,
}: {
  variations: readonly Variation[];
  thumbSize: { width: number; height: number };
  imageVersion: number;
  onReroll: () => void;
  onSelect: (params: Params) => void;
}): ReactElement {
  return (
    <div className="w-full shrink-0 md:max-w-160 short:hidden">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-semibold text-fg-2 text-xs uppercase tracking-caps">Variations</span>
        <Button variant="ghost" size="sm" onClick={onReroll}>
          <Ic name="shuffle" size={12} /> Reroll
        </Button>
      </div>
      <div className="flex justify-center gap-2 max-md:justify-start max-md:overflow-x-auto max-md:pb-1 max-md:[scrollbar-width:thin]">
        {variations.map(({ id, params }) => (
          <button
            key={id}
            type="button"
            className="min-w-0 rounded-sm border border-border bg-surface p-0.75 transition-[translate,box-shadow] hover:shadow-md motion-safe:hover:-translate-y-0.5 max-md:shrink-0 max-md:basis-14"
            data-variation={id}
            onClick={() => onSelect(params)}
            aria-label={`Use ${params.pattern} variation`}
          >
            <Thumb
              params={params}
              width={thumbSize.width}
              height={thumbSize.height}
              version={imageVersion}
              className="h-auto! max-w-full"
            />
          </button>
        ))}
      </div>
    </div>
  );
}

export function ExportBar({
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
}: {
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
}): ReactElement {
  return (
    <div className="flex shrink-0 items-center gap-2 rounded-lg border border-border bg-surface p-2 shadow-sm max-md:flex-wrap max-md:justify-center max-md:rounded-md">
      {mode === "avatar" ? (
        <Segmented
          label="Export size"
          className="w-full md:w-65"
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
        <span className="inline-flex items-center gap-1.5 px-2 text-fg-2 text-sm">
          <AspectGlyph width={outputSize.width} height={outputSize.height} />
          <span className="font-mono">
            {outputSize.width}×{outputSize.height}
          </span>
        </span>
      )}
      <Button onClick={onSavePng} data-tip="Save PNG (S)">
        <Ic name="download" /> PNG
      </Button>
      {progress === null ? (
        <Button onClick={onSaveVideo} data-tip="Save looping video (V)">
          <Ic name="film" /> {video.format.toUpperCase()}
        </Button>
      ) : (
        <Button
          variant="ghost"
          className="w-19 overflow-hidden"
          onClick={onCancelVideo}
          data-tip="Cancel"
        >
          <i
            className="absolute inset-y-0 left-0 bg-accent-soft transition-[width] ease-linear"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
          <span className="relative font-mono text-sm">{Math.round(progress * 100)}%</span>
        </Button>
      )}
      <Button variant="ghost" onClick={onCopyHtml} data-tip="Live snippet for any web page">
        <Ic name="code" /> HTML
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={onCopyLink}
        data-tip="Copy share link"
        aria-label="Copy share link"
      >
        <Ic name="link" />
      </Button>
    </div>
  );
}
