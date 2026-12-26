import type { ReactElement } from "react";
import { COLOR_MAPS, FITS, type Params } from "../../core/params.ts";
import { Ic, Row, Section, Segmented, Slider, Switch } from "../components/controls.tsx";
import { UrlImport } from "../components/media-field.tsx";
import type { LoadedImage } from "../image.ts";
import type { SetParam } from "./params.tsx";

export function ImagePanel({
  image,
  params,
  set,
  onPick,
  onClear,
  onImport,
}: {
  image: LoadedImage | null;
  params: Params;
  set: SetParam;
  onPick: () => void;
  onClear: () => void;
  onImport: (source: string) => Promise<void>;
}): ReactElement {
  return (
    <Section title="Image" count={image ? `${image.width}×${image.height}` : "None"}>
      {image ? (
        <div className="imgrow">
          <Ic name="image" size={14} />
          <span className="l" title={image.name}>
            {image.name}
          </span>
          <button type="button" className="go ghost sm" onClick={onPick}>
            Replace
          </button>
          <button
            type="button"
            className="go ghost icon sm"
            onClick={onClear}
            aria-label="Remove image"
            data-tip="Remove"
          >
            <Ic name="x" size={12} />
          </button>
        </div>
      ) : (
        <button type="button" className="go ghost" onClick={onPick}>
          <Ic name="upload" /> Choose image…
        </button>
      )}
      <UrlImport label="Image URL" onImport={onImport} />
      {params.pattern === "image" ? (
        <>
          <Segmented
            label="Colour mapping"
            value={params.colorMap}
            onChange={(value) => set("colorMap", value)}
            options={COLOR_MAPS.map((entry) => ({ value: entry.id, label: entry.label }))}
          />
          <p className="hint">
            {params.colorMap === "nearest"
              ? "Each pixel takes the closest palette colour; dither blends between neighbours. Try “From image” in Palette."
              : "Brightness runs along the palette, dark to light: a gradient map. Order the swatches to taste."}
          </p>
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
  onDropFile,
  onClear,
  onImport,
}: {
  logo: LoadedImage | null;
  params: Params;
  reach: { x: number; y: number };
  set: SetParam;
  onPick: () => void;
  onDropFile: (file: File) => void;
  onClear: () => void;
  onImport: (source: string) => Promise<void>;
}): ReactElement {
  const formatPercent = (value: number): string => `${Math.round(value * 100)}%`;

  return (
    <Section title="Logo" count={logo ? (params.logo ? "On" : "Hidden") : "None"}>
      {logo ? (
        <div className="imgrow">
          <Ic name="image" size={14} />
          <span className="l" title={logo.name}>
            {logo.name}
          </span>
          <button type="button" className="go ghost sm" onClick={onPick}>
            Replace
          </button>
          <button
            type="button"
            className="go ghost icon sm"
            onClick={onClear}
            aria-label="Remove logo"
            data-tip="Remove"
          >
            <Ic name="x" size={12} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="go ghost logodrop"
          onClick={onPick}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            const file = [...event.dataTransfer.files].find(
              (entry) => entry.type.startsWith("image/") || /\.svg$/i.test(entry.name),
            );
            if (!file) {
              return;
            }

            event.preventDefault();
            event.stopPropagation();
            onDropFile(file);
          }}
        >
          <Ic name="upload" /> Drop a logo, or choose…
        </button>
      )}
      <UrlImport label="Logo URL" onImport={onImport} />
      {logo ? (
        <>
          <Switch
            label="Show logo"
            checked={params.logo}
            onChange={(value) => set("logo", value)}
          />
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
          <Row>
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
          </Row>
          <Switch
            label="Keep the logo's own shading"
            checked={params.logoColors}
            onChange={(value) => set("logoColors", value)}
          />
        </>
      ) : null}
    </Section>
  );
}
