import type { ReactElement } from "react";
import { blendWithPattern, FIRST_MIX, imageOnly, isImageAlone } from "../../core/image-blend.ts";
import { COLOR_MAPS, FITS, IMAGE_BLENDS, type Mode, type Params } from "../../core/params.ts";
import { Button } from "../components/button.tsx";
import { Ic, Section, Segmented, Select, Slider, Switch } from "../components/controls.tsx";
import { Group, Hint } from "../components/field.tsx";
import { UrlImport } from "../components/media-field.tsx";
import { tip } from "../components/tooltip.tsx";
import type { LoadedImage } from "../image.ts";
import type { SetParam } from "./params.tsx";

const formatPercent = (value: number): string => `${Math.round(value * 100)}%`;

function LoadedMedia({
  kind,
  name,
  onPick,
  onClear,
}: {
  kind: "image" | "logo";
  name: string;
  onPick: () => void;
  onClear: () => void;
}): ReactElement {
  return (
    <div className="flex items-center gap-1.5 text-fg-3">
      <Ic name="image" size={14} />
      <span className="min-w-0 flex-1 truncate text-fg text-sm" title={name}>
        {name}
      </span>
      <Button variant="ghost" size="sm" onClick={onPick}>
        Replace
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onClear}
        aria-label={`Remove ${kind}`}
        {...tip("Remove", "")}
      >
        <Ic name="x" size={12} />
      </Button>
    </div>
  );
}

function MediaPicker({
  kind,
  onPick,
}: {
  kind: "image" | "logo";
  onPick: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      className="flex min-h-16 items-center justify-center gap-1.5 rounded-sm border border-border-strong border-dashed bg-surface px-3 py-2 font-medium hover:border-accent hover:text-accent-fg"
      data-drop-target={kind}
      onClick={onPick}
    >
      <Ic name="upload" /> Drop {kind === "image" ? "an image" : "a logo"}, or choose…
    </button>
  );
}

export function ImagePanel({
  image,
  mode,
  params,
  set,
  onCommit,
  onPick,
  onClear,
  onImport,
}: {
  image: LoadedImage | null;
  mode: Mode;
  params: Params;
  set: SetParam;
  onCommit: (next: Params) => void;
  onPick: () => void;
  onClear: () => void;
  onImport: (source: string) => Promise<void>;
}): ReactElement {
  return (
    <Section title="Image" count={image ? `${image.width}×${image.height}` : "None"}>
      {image ? (
        <LoadedMedia kind="image" name={image.name} onPick={onPick} onClear={onClear} />
      ) : (
        <MediaPicker kind="image" onPick={onPick} />
      )}
      <UrlImport label="Image URL" onImport={onImport} />
      {image ? (
        <>
          <Segmented<"blend" | "image">
            label="Image use"
            value={isImageAlone(params) ? "image" : "blend"}
            onChange={(use) =>
              onCommit(use === "image" ? imageOnly(params) : blendWithPattern(params, mode))
            }
            options={[
              { value: "blend", label: "Blend with pattern" },
              { value: "image", label: "Image only" },
            ]}
          />
          {params.pattern === "image" ? null : (
            <>
              <Slider
                label="Mix"
                value={params.imageMix}
                min={0}
                max={1}
                step={0.01}
                reset={FIRST_MIX}
                format={formatPercent}
                onChange={(value) => set("imageMix", value)}
              />
              <Select
                label="Blend mode"
                value={params.imageBlend}
                options={IMAGE_BLENDS}
                onChange={(value) => set("imageBlend", value)}
              />
            </>
          )}
          <Segmented
            label="Colour mapping"
            value={params.colorMap}
            onChange={(value) => set("colorMap", value)}
            options={COLOR_MAPS.map((entry) => ({ value: entry.id, label: entry.label }))}
          />
          <Hint>
            {params.colorMap === "nearest"
              ? "Each pixel takes the closest palette colour; dither blends between neighbours. Try “From image” in Palette."
              : "Brightness runs along the palette, dark to light: a gradient map. Order the swatches to taste."}
          </Hint>
          <Segmented
            label="Fit"
            value={params.fit}
            onChange={(value) => set("fit", value)}
            options={FITS.map((entry) => ({ value: entry.id, label: entry.label }))}
          />
        </>
      ) : null}
    </Section>
  );
}

export function LogoPanel({
  logo,
  params,
  reach,
  set,
  onPick,
  onClear,
  onImport,
}: {
  logo: LoadedImage | null;
  params: Params;
  reach: { x: number; y: number };
  set: SetParam;
  onPick: () => void;
  onClear: () => void;
  onImport: (source: string) => Promise<void>;
}): ReactElement {
  return (
    <Section title="Logo" count={logo ? (params.logo ? "On" : "Hidden") : "None"}>
      {logo ? (
        <LoadedMedia kind="logo" name={logo.name} onPick={onPick} onClear={onClear} />
      ) : (
        <MediaPicker kind="logo" onPick={onPick} />
      )}
      <UrlImport label="Logo URL" onImport={onImport} />
      {logo ? (
        <>
          <Switch
            label="Show logo"
            checked={params.logo}
            onChange={(value) => set("logo", value)}
          />
          <Group disabled={!params.logo}>
            <Slider
              label="Size"
              value={params.logoSize}
              min={0.1}
              max={1.4}
              step={0.01}
              reset={0.55}
              format={formatPercent}
              onChange={(value) => set("logoSize", value)}
            />
            <Slider
              label="Tone"
              value={params.logoTone}
              min={0}
              max={1}
              step={0.01}
              reset={1}
              format={(value) => (value > 0.66 ? "Light" : value < 0.34 ? "Dark" : "Mid")}
              onChange={(value) => set("logoTone", value)}
            />
            <Slider
              label="Solid"
              value={params.logoMix}
              min={0}
              max={1}
              step={0.01}
              reset={1}
              format={formatPercent}
              onChange={(value) => set("logoMix", value)}
            />
            <Slider
              label="Halo"
              value={params.logoHalo}
              min={0}
              max={1}
              step={0.01}
              reset={0.5}
              format={formatPercent}
              onChange={(value) => set("logoHalo", value)}
            />
            <div className="grid grid-cols-2 gap-3">
              <Slider
                label="X"
                value={params.logoX}
                min={-reach.x}
                max={reach.x}
                step={0.01}
                reset={0}
                onChange={(value) => set("logoX", value)}
              />
              <Slider
                label="Y"
                value={params.logoY}
                min={-reach.y}
                max={reach.y}
                step={0.01}
                reset={0}
                onChange={(value) => set("logoY", value)}
              />
            </div>
            <Switch
              label="Keep the logo's own shading"
              checked={params.logoColors}
              onChange={(value) => set("logoColors", value)}
            />
          </Group>
        </>
      ) : null}
    </Section>
  );
}
