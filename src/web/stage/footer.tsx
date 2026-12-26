import { type ReactElement, useId, useState } from "react";
import type { Mode, Params } from "../../core/params.ts";
import { Button } from "../components/button.tsx";
import { CHEVRON, Ic, Segmented } from "../components/controls.tsx";
import { Thumb } from "../components/thumb.tsx";
import { tip } from "../components/tooltip.tsx";
import type { VideoOptions } from "../export.ts";
import { AspectGlyph } from "../panels/format.tsx";
import {
  AVATAR_SIZES,
  type AvatarSize,
  nativeAvatarSide,
  type Variation,
} from "../studio-persistence.ts";
import { useMediaQuery } from "../use-media-query.ts";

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
  const stripId = useId();
  const isTall = useMediaQuery("(height > 45em)");
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? isTall;

  return (
    <div className="flex w-full max-w-160 shrink-0 flex-col gap-2 max-md:group-data-focus/app:hidden">
      <div className="flex min-h-control-sm items-center justify-between">
        <h2>
          <button
            type="button"
            className={`flex min-h-control-sm select-none items-center font-semibold text-fg-2 text-xs uppercase tracking-caps hover:text-fg ${CHEVRON}`}
            aria-expanded={open}
            aria-controls={open ? stripId : undefined}
            onClick={() => setChosen(!open)}
          >
            Variations
          </button>
        </h2>
        {open ? (
          <Button variant="ghost" size="sm" onClick={onReroll}>
            <Ic name="shuffle" size={12} /> Reroll
          </Button>
        ) : null}
      </div>
      {open ? (
        <div id={stripId} className="flex flex-wrap justify-center gap-1 @md/main:gap-2">
          {variations.map(({ id, params }) => (
            <button
              key={id}
              type="button"
              className="grid min-h-control-sm min-w-10 max-w-max flex-[1_1_2.5rem] place-items-center rounded-sm border border-border bg-surface p-0.75 hover:shadow-md motion-safe:transition-[translate,box-shadow] motion-safe:ease-[var(--ease-spring),var(--ease-out)] motion-safe:hover:-translate-y-0.5"
              data-variation={id}
              onClick={() => onSelect(params)}
              aria-label={`Use ${params.pattern} variation`}
            >
              <span className="max-w-full" aria-hidden="true">
                <Thumb
                  params={params}
                  width={thumbSize.width}
                  height={thumbSize.height}
                  version={imageVersion}
                />
              </span>
            </button>
          ))}
        </div>
      ) : null}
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
  isExportingPng,
  progress,
  onSavePng,
  onSaveVideo,
  onCancelVideo,
  onCopyHtml,
  onCopyLink,
  isMenuOpen,
  onToggleMenu,
}: {
  mode: Mode;
  params: Params;
  outputSize: { width: number; height: number };
  avatarSize: AvatarSize;
  onAvatarSize: (size: AvatarSize) => void;
  video: VideoOptions;
  isExportingPng: boolean;
  progress: number | null;
  onSavePng: () => void;
  onSaveVideo: () => void;
  onCancelVideo: () => void;
  onCopyHtml: () => void;
  onCopyLink: () => void;
  isMenuOpen: boolean;
  onToggleMenu: (button: HTMLElement) => void;
}): ReactElement {
  return (
    <div
      className="flex max-w-full shrink-0 flex-wrap items-center justify-center gap-x-1 gap-y-2 rounded-lg border border-border bg-surface p-2 shadow-sm @md/main:gap-x-2"
      data-region="export"
    >
      {mode === "avatar" ? (
        <Segmented
          label="Export size"
          className="w-65 max-w-full"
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
      <Button
        unavailable={isExportingPng}
        aria-busy={isExportingPng}
        onClick={onSavePng}
        {...tip("Save PNG (S)")}
      >
        <span className="grid place-items-center *:col-start-1 *:row-start-1">
          <span className={`flex items-center gap-1.5 ${isExportingPng ? "invisible" : ""}`}>
            <Ic name="download" /> PNG
          </span>
          <span className={isExportingPng ? "" : "invisible"}>Saving</span>
        </span>
      </Button>
      {progress === null ? (
        <Button onClick={onSaveVideo} {...tip("Save looping video (V)")}>
          <Ic name="film" /> {video.format.toUpperCase()}
        </Button>
      ) : (
        <Button
          variant="ghost"
          className="relative overflow-hidden @max-md/main:px-1.5"
          onClick={onCancelVideo}
        >
          <Ic name="x" size={12} /> Cancel{" "}
          <span className="min-w-[4ch] text-right font-mono text-sm @max-md/main:sr-only">
            {Math.round(progress * 100)}%
          </span>
          <i
            className="absolute inset-x-0 bottom-0 h-0.75 origin-left bg-accent motion-safe:transition-[scale] motion-safe:ease-linear"
            style={{ scale: `${progress} 1` }}
          />
        </Button>
      )}
      <Button variant="ghost" onClick={onCopyHtml} {...tip("Live snippet for any web page")}>
        <Ic name="code" /> HTML
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={onCopyLink}
        aria-label="Copy share link"
        {...tip("Copy share link", "")}
      >
        <Ic name="link" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={(event) => onToggleMenu(event.currentTarget)}
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        {...(isMenuOpen ? {} : tip("More actions", ""))}
      >
        <Ic name="more" />
      </Button>
    </div>
  );
}
