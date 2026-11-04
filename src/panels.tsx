import type { ReactElement } from "react";
import { Ic, Row, Section, Segmented, Select, Slider, Switch } from "./controls.tsx";
import { PLACEMENTS, type Placement } from "./embed.ts";
import type { VideoOptions } from "./export.ts";
import type { LoadedImage } from "./image.ts";
import { PRESETS, type Preset, applyPreset } from "./presets.ts";
import { Thumb, fit } from "./thumb.tsx";
import {
  BACKGROUND_DEFAULTS,
  CELL_STYLES,
  COLOR_MAPS,
  DEFAULTS,
  DITHER_MOTIONS,
  DITHERS,
  DRIVES,
  INTERACTIONS,
  MIRRORS,
  FITS,
  FORMATS,
  type Format,
  type Mode,
  PALETTES,
  PATTERNS,
  type Params,
  SHAPES,
  formatOf,
  randomPalette,
  rng,
} from "./params.ts";

/* The right pane: every knob of the current tab's recipe. */

type SetParam = <K extends keyof Params>(key: K, value: Params[K]) => void;

export function ParamsPanel({
  mode,
  params,
  set,
  onExtract,
}: {
  mode: Mode;
  params: Params;
  set: SetParam;
  /** Present when an image is loaded: replace the palette with its colours. */
  onExtract?: () => void;
}): ReactElement {
  const d = mode === "avatar" ? DEFAULTS : BACKGROUND_DEFAULTS;
  const pal = params.palette;
  const setPal = (next: string[]): void => set("palette", next);
  const presetName = PALETTES.find((p) => p.colors.join() === pal.join())?.name;
  const gridPresets = mode === "avatar" ? [16, 32, 48, 64, 128] : [96, 140, 180, 240, 320];

  return (
    <>
      <Section title="Pattern">
        <Select label="Pattern" value={params.pattern} options={PATTERNS} onChange={(v) => set("pattern", v)} />
        <Slider label="Scale" value={params.scale} min={0.2} max={6} step={0.05} reset={d.scale} onChange={(v) => set("scale", v)} />
        <Slider label="Detail" value={params.detail} min={1} max={8} step={1} reset={d.detail} onChange={(v) => set("detail", v)} />
        <Slider label="Warp" value={params.warp} min={0} max={2} step={0.01} reset={d.warp} onChange={(v) => set("warp", v)} />
        <Slider
          label="Rotation"
          value={params.rotation}
          min={-180}
          max={180}
          step={1}
          reset={0}
          format={(v) => `${Math.round(v)}°`}
          onChange={(v) => set("rotation", v)}
        />
      </Section>

      <Section title="Pixels & dither">
        <Slider
          label={mode === "avatar" ? "Grid" : "Grid (short side)"}
          value={params.cells}
          min={8}
          max={mode === "avatar" ? 256 : 512}
          step={1}
          reset={d.cells}
          format={(v) => `${v} px`}
          onChange={(v) => set("cells", v)}
        />
        <Row>
          {gridPresets.map((n) => (
            <button key={n} type="button" className={`chip${params.cells === n ? " on" : ""}`} onClick={() => set("cells", n)}>
              {n}
            </button>
          ))}
        </Row>
        <Select label="Dither" value={params.ditherMode} options={DITHERS} onChange={(v) => set("ditherMode", v)} />
        <Slider
          label="Spread"
          value={params.ditherAmount}
          min={0}
          max={2.5}
          step={0.01}
          reset={d.ditherAmount}
          onChange={(v) => set("ditherAmount", v)}
        />
        <Segmented
          label="Dither motion"
          value={params.ditherMotion}
          onChange={(v) => set("ditherMotion", v)}
          options={DITHER_MOTIONS.map((m) => ({ value: m.id, label: m.label, tip: m.hint }))}
        />
        {params.ditherMotion === "locked" ? null : (
          <Slider
            label="Dither speed"
            value={params.ditherSpeed}
            min={1}
            max={8}
            step={1}
            reset={1}
            format={(v) => `${v}× per loop`}
            onChange={(v) => set("ditherSpeed", v)}
          />
        )}
        {!params.animate && params.ditherMotion !== "locked" ? <p className="hint">Dither motion plays while animating.</p> : null}
      </Section>

      <Section title="Tone">
        <Slider label="Contrast" value={params.contrast} min={0.2} max={3} step={0.01} reset={d.contrast} onChange={(v) => set("contrast", v)} />
        <Slider label="Vignette" value={params.vignette} min={0} max={1} step={0.01} reset={d.vignette} onChange={(v) => set("vignette", v)} />
        <Switch label="Invert" checked={params.invert} onChange={(v) => set("invert", v)} />
      </Section>

      <Section title="Palette" count={presetName ?? "Custom"}>
        <div className="swatches">
          {pal.map((c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: swatches are positional
            <label key={i} className="swatch" style={{ background: c }} data-tip={c}>
              <input type="color" value={c} onChange={(e) => setPal(pal.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Colour ${i + 1}`} />
            </label>
          ))}
          <span className="grow" />
          <button type="button" className="go ghost icon sm" disabled={pal.length <= 2} onClick={() => setPal(pal.slice(0, -1))} aria-label="Remove colour">
            <Ic name="minus" size={12} />
          </button>
          <button
            type="button"
            className="go ghost icon sm"
            disabled={pal.length >= 8}
            onClick={() => setPal([...pal, pal.at(-1) ?? "#ffffff"])}
            aria-label="Add colour"
          >
            <Ic name="plus" size={12} />
          </button>
        </div>
        <Row>
          <button type="button" className="go ghost sm" onClick={() => setPal([...pal].reverse())}>
            <Ic name="swap" size={12} /> Reverse
          </button>
          <button type="button" className="go ghost sm" onClick={() => setPal(randomPalette(rng(Math.floor(Math.random() * 2 ** 31)), pal.length))}>
            <Ic name="sparkle" size={12} /> Generate
          </button>
          {onExtract ? (
            <button type="button" className="go ghost sm" onClick={onExtract} data-tip="Its dominant colours, one per swatch">
              <Ic name="image" size={12} /> From image
            </button>
          ) : null}
        </Row>
        <div className="presets">
          {PALETTES.map((p) => (
            <button
              key={p.name}
              type="button"
              className="preset"
              aria-pressed={p.name === presetName}
              onClick={() => setPal(p.colors)}
              data-tip={p.name}
              aria-label={p.name}
            >
              {p.colors.map((c) => (
                <i key={c} style={{ background: c }} />
              ))}
            </button>
          ))}
        </div>
      </Section>

      {mode === "avatar" ? (
        <Section title="Frame">
          <Segmented
            label="Shape"
            value={params.shape}
            onChange={(v) => set("shape", v)}
            options={SHAPES.map((s) => ({ value: s.id, label: <ShapeGlyph id={s.id} />, tip: s.label }))}
          />
          <div className="fld inline">
            <label htmlFor="bg">Background</label>
            <label className="swatch" style={{ background: params.background }}>
              <input id="bg" type="color" value={params.background} onChange={(e) => set("background", e.target.value)} />
            </label>
          </div>
          <Switch label="Transparent outside shape" checked={params.transparent} onChange={(v) => set("transparent", v)} />
        </Section>
      ) : null}

      <Section title="Motion">
        <Switch label="Animate" checked={params.animate} onChange={(v) => set("animate", v)} />
        <Segmented label="Driven by" value={params.drive} onChange={(v) => set("drive", v)} options={DRIVES.map((x) => ({ value: x.id, label: x.label }))} />
        <p className="hint">
          {params.drive === "time"
            ? "Loops on its own. Video exports always use time."
            : "Moves as the page scrolls, in the HTML embed. Scroll the wheel over the preview to try it."}
        </p>
        <Slider label="Speed" value={params.speed} min={0.05} max={4} step={0.05} reset={d.speed} onChange={(v) => set("speed", v)} />
        <Slider
          label="Steps"
          value={params.steps}
          min={0}
          max={48}
          step={1}
          reset={0}
          format={(v) => (v === 0 ? "Smooth" : `${v} per loop`)}
          onChange={(v) => set("steps", v)}
        />
      </Section>
    </>
  );
}

/** Curated backgrounds, previewed at the current format. */
export function PresetsPanel({
  format,
  current,
  version,
  onApply,
}: {
  format: Format;
  current: Params;
  version: number;
  onApply: (preset: Preset) => void;
}): ReactElement {
  const size = fit(format.width, format.height, 132, 76);
  const active = PRESETS.find((p) => Object.entries(p.params).every(([k, v]) => JSON.stringify(current[k as keyof Params]) === JSON.stringify(v)));
  return (
    <Section title="Presets" count={active?.name}>
      <div className="presetgrid">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className="pcard" aria-pressed={active?.id === p.id} onClick={() => onApply(p)}>
            <span className="pthumb" style={{ height: 76 }}>
              <Thumb params={{ ...applyPreset(p), cells: Math.min(applyPreset(p).cells, 64) }} width={size.width} height={size.height} version={version} />
            </span>
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}

/** What the pointer does, in the preview and the HTML embed. */
export function InteractionPanel({ params, set }: { params: Params; set: SetParam }): ReactElement {
  const off = params.interact === "none";
  return (
    <Section title="Interaction" count={INTERACTIONS.find((x) => x.id === params.interact)?.label}>
      <div className="chips">
        {INTERACTIONS.map((x) => (
          <button key={x.id} type="button" className={`chip wide${params.interact === x.id ? " on" : ""}`} onClick={() => set("interact", x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      {off ? (
        <p className="hint">Pick an effect, then move the pointer over the preview.</p>
      ) : (
        <>
          <Slider label="Radius" value={params.interactRadius} min={0.1} max={2} step={0.01} reset={0.6} onChange={(v) => set("interactRadius", v)} />
          <Slider label="Strength" value={params.interactStrength} min={0} max={3} step={0.01} reset={1} onChange={(v) => set("interactStrength", v)} />
          <Slider
            label="Smoothing"
            value={params.interactEase}
            min={0}
            max={0.98}
            step={0.01}
            reset={0.85}
            format={(v) => (v < 0.05 ? "Instant" : `${Math.round(v * 100)}%`)}
            onChange={(v) => set("interactEase", v)}
          />
          <p className="hint">Exports render without the pointer; the HTML embed follows the visitor's.</p>
        </>
      )}
    </Section>
  );
}

/** The knobs most designs never touch. */
export function AdvancedPanel({ params, set }: { params: Params; set: SetParam }): ReactElement {
  return (
    <Section title="Advanced" defaultOpen={false}>
      <span className="fcap">Geometry</span>
      <Slider label="Twist" value={params.twist} min={-3} max={3} step={0.01} reset={0} onChange={(v) => set("twist", v)} />
      <Slider label="Stretch" value={params.stretch} min={-1.5} max={1.5} step={0.01} reset={0} onChange={(v) => set("stretch", v)} />
      <Slider label="Centre X" value={params.centerX} min={-2} max={2} step={0.01} reset={0} onChange={(v) => set("centerX", v)} />
      <Slider label="Centre Y" value={params.centerY} min={-2} max={2} step={0.01} reset={0} onChange={(v) => set("centerY", v)} />
      <Segmented label="Mirror" value={params.mirror} onChange={(v) => set("mirror", v)} options={MIRRORS.map((m) => ({ value: m.id, label: m.id === "none" ? "Off" : m.id.toUpperCase(), tip: m.label }))} />
      <Slider
        label="Phase"
        value={params.phase}
        min={0}
        max={Math.PI * 2}
        step={0.01}
        reset={0}
        format={(v) => `${Math.round((v * 180) / Math.PI)}°`}
        onChange={(v) => set("phase", v)}
      />

      <span className="fcap">Pixels</span>
      <Segmented label="Pixel style" value={params.cellStyle} onChange={(v) => set("cellStyle", v)} options={CELL_STYLES.map((c) => ({ value: c.id, label: c.label }))} />
      <Slider label="Gap" value={params.cellGap} min={0} max={0.8} step={0.01} reset={0} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set("cellGap", v)} />
      {params.cellGap > 0 || params.cellStyle !== "square" ? (
        <div className="fld inline">
          <label htmlFor="gapc">Gap colour</label>
          <label className="swatch" style={{ background: params.background }}>
            <input id="gapc" type="color" value={params.background} onChange={(e) => set("background", e.target.value)} />
          </label>
        </div>
      ) : null}
      <Slider label="Grain" value={params.grain} min={0} max={0.6} step={0.01} reset={0} onChange={(v) => set("grain", v)} />

      <span className="fcap">Tone</span>
      <Slider label="Bias" value={params.bias} min={-0.5} max={0.5} step={0.01} reset={0} onChange={(v) => set("bias", v)} />
      <Slider label="Gamma" value={params.gamma} min={0.3} max={3} step={0.01} reset={1} onChange={(v) => set("gamma", v)} />
      <Slider label="Palette cycle" value={params.shift} min={0} max={Math.max(params.palette.length - 1, 1)} step={1} reset={0} onChange={(v) => set("shift", v)} />
    </Section>
  );
}

/** "Copy HTML": the live design as a pasteable snippet. */
export function EmbedPanel({
  placement,
  onPlacement,
  onCopy,
  onDownload,
}: {
  placement: Placement;
  onPlacement: (next: Placement) => void;
  onCopy: () => void;
  onDownload: () => void;
}): ReactElement {
  return (
    <Section title="Embed">
      <Segmented
        label="Placement"
        value={placement}
        onChange={onPlacement}
        options={PLACEMENTS.map((p) => ({ value: p.id, label: p.id === "page" ? "Page" : p.id === "fill" ? "Fill" : "Inline", tip: p.label }))}
      />
      <p className="hint">{PLACEMENTS.find((p) => p.id === placement)?.hint}. One canvas and one script, no dependencies; it animates, follows the pointer and pauses offscreen.</p>
      <Row>
        <button type="button" className="go sm" onClick={onCopy}>
          <Ic name="code" size={12} /> Copy HTML
        </button>
        <button type="button" className="go ghost sm" onClick={onDownload}>
          <Ic name="download" size={12} /> Demo page
        </button>
      </Row>
    </Section>
  );
}

/** The dropped image: what it is, how it sits in the frame, how colours map. */
export function ImagePanel({
  image,
  params,
  set,
  onPick,
  onClear,
}: {
  image: LoadedImage | null;
  params: Params;
  set: SetParam;
  onPick: () => void;
  onClear: () => void;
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
          <button type="button" className="go ghost icon sm" onClick={onClear} aria-label="Remove image" data-tip="Remove">
            <Ic name="x" size={12} />
          </button>
        </div>
      ) : (
        <button type="button" className="go ghost" onClick={onPick}>
          <Ic name="upload" /> Choose image…
        </button>
      )}
      <Segmented label="Colour mapping" value={params.colorMap} onChange={(v) => set("colorMap", v)} options={COLOR_MAPS.map((c) => ({ value: c.id, label: c.label }))} />
      <p className="hint">
        {params.colorMap === "nearest"
          ? "Each pixel takes the closest palette colour; dither blends between neighbours. Try “From image” in Palette."
          : "Brightness runs along the palette, dark to light: a gradient map. Order the swatches to taste."}
      </p>
      <Segmented label="Fit" value={params.fit} onChange={(v) => set("fit", v)} options={FITS.map((f) => ({ value: f.id, label: f.label }))} />
      <p className="hint">Scale zooms out, warp and twist distort, and animation drifts the warp.</p>
    </Section>
  );
}

/** A dropped logo, dithered into the design in the same cells and palette. */
export function LogoPanel({
  logo,
  params,
  set,
  onPick,
  onDropFile,
  onClear,
}: {
  logo: LoadedImage | null;
  params: Params;
  set: SetParam;
  onPick: () => void;
  onDropFile: (file: File) => void;
  onClear: () => void;
}): ReactElement {
  const pct = (v: number): string => `${Math.round(v * 100)}%`;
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
          <button type="button" className="go ghost icon sm" onClick={onClear} aria-label="Remove logo" data-tip="Remove">
            <Ic name="x" size={12} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="go ghost logodrop"
          onClick={onPick}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/") || /\.svg$/i.test(f.name));
            if (!file) return;
            // Ours, not the stage's: the window's drop would make it the pattern.
            e.preventDefault();
            e.stopPropagation();
            onDropFile(file);
          }}
        >
          <Ic name="upload" /> Drop a logo, or choose…
        </button>
      )}
      {logo ? (
        <>
          <Switch label="Show logo" checked={params.logo} onChange={(v) => set("logo", v)} />
          <Slider label="Size" value={params.logoSize} min={0.1} max={1.4} step={0.01} reset={0.55} format={pct} onChange={(v) => set("logoSize", v)} />
          <Slider label="Tone" value={params.logoTone} min={0} max={1} step={0.01} reset={1} format={(v) => (v > 0.66 ? "Light" : v < 0.34 ? "Dark" : "Mid")} onChange={(v) => set("logoTone", v)} />
          <Slider label="Solid" value={params.logoMix} min={0} max={1} step={0.01} reset={1} format={pct} onChange={(v) => set("logoMix", v)} />
          <Slider label="Halo" value={params.logoHalo} min={0} max={1} step={0.01} reset={0.5} format={pct} onChange={(v) => set("logoHalo", v)} />
          <Row>
            <Slider label="X" value={params.logoX} min={-1} max={1} step={0.01} reset={0} onChange={(v) => set("logoX", v)} />
            <Slider label="Y" value={params.logoY} min={-1} max={1} step={0.01} reset={0} onChange={(v) => set("logoY", v)} />
          </Row>
          <Switch label="Keep the logo's own shading" checked={params.logoColors} onChange={(v) => set("logoColors", v)} />
          <p className="hint">The mark breaks into the same pixels and palette as the pattern. Lower Solid to let the pattern dither through it; Halo clears a ring so it reads.</p>
        </>
      ) : (
        <p className="hint">A PNG or SVG with transparency works best. A logo on a flat background has that background keyed out.</p>
      )}
    </Section>
  );
}

const GROUPS = [...new Set(FORMATS.map((f) => f.group))];

/** Background sizes, grouped by where they end up. */
export function FormatPanel({ format, onChange }: { format: Format; onChange: (next: Format) => void }): ReactElement {
  return (
    <Section title="Format" count={`${format.width}×${format.height}`}>
      {GROUPS.filter((g) => g !== "Custom").map((group) => (
        <div key={group} className="fgroup">
          <span className="fcap">{group}</span>
          <div className="formats">
            {FORMATS.filter((f) => f.group === group).map((f) => (
              <button key={f.id} type="button" className="fmt" aria-pressed={format.id === f.id} onClick={() => onChange(formatOf(f.id))}>
                <AspectGlyph width={f.width} height={f.height} />
                <span className="l">{f.label}</span>
                <span className="d mono">
                  {f.width}×{f.height}
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="fgroup">
        <span className="fcap">Custom</span>
        <div className="custom">
          <input
            type="number"
            aria-label="Width"
            value={format.width}
            min={16}
            max={4096}
            onChange={(e) => onChange(formatOf("custom", { width: Number(e.target.value) || 16, height: format.height }))}
          />
          <span>×</span>
          <input
            type="number"
            aria-label="Height"
            value={format.height}
            min={16}
            max={4096}
            onChange={(e) => onChange(formatOf("custom", { width: format.width, height: Number(e.target.value) || 16 }))}
          />
          <button
            type="button"
            className="go ghost icon sm"
            aria-label="Swap width and height"
            data-tip="Rotate"
            onClick={() => onChange(formatOf("custom", { width: format.height, height: format.width }))}
          >
            <Ic name="swap" size={12} />
          </button>
        </div>
      </div>
    </Section>
  );
}

export function VideoPanel({ options, onChange }: { options: VideoOptions; onChange: (next: VideoOptions) => void }): ReactElement {
  return (
    <Section title="Video" count={`${options.seconds}s · ${options.fps}fps`}>
      <Segmented
        label="Container"
        value={options.format}
        onChange={(format) => onChange({ ...options, format })}
        options={[
          { value: "mp4", label: "MP4 · H.264" },
          { value: "webm", label: "WebM · VP9" },
        ]}
      />
      <Slider label="Length" value={options.seconds} min={1} max={30} step={1} reset={6} format={(v) => `${v}s`} onChange={(v) => onChange({ ...options, seconds: v })} />
      <Segmented
        label="Frame rate"
        value={String(options.fps)}
        onChange={(v) => onChange({ ...options, fps: Number(v) })}
        options={["24", "30", "60"].map((v) => ({ value: v, label: `${v} fps` }))}
      />
      <Slider
        label="Loops in clip"
        value={options.cycles}
        min={1}
        max={8}
        step={1}
        reset={1}
        format={(v) => `${v}×`}
        onChange={(v) => onChange({ ...options, cycles: v })}
      />
      <p className="hint">Every clip loops seamlessly: the last frame flows back into the first.</p>
    </Section>
  );
}

export function AspectGlyph({ width, height }: { width: number; height: number }): ReactElement {
  const k = 14 / Math.max(width, height);
  return (
    <span className="aspect">
      <i style={{ width: Math.max(3, width * k), height: Math.max(3, height * k) }} />
    </span>
  );
}

function ShapeGlyph({ id }: { id: string }): ReactElement {
  const d: Record<string, string> = {
    square: "M5 5h14v14H5z",
    circle: "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z",
    squircle: "M12 5c6 0 7 1 7 7s-1 7-7 7-7-1-7-7 1-7 7-7z",
    hexagon: "M12 4.5 18.5 8.2v7.6L12 19.5 5.5 15.8V8.2z",
    diamond: "M12 4l8 8-8 8-8-8z",
  };
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path d={d[id]} />
    </svg>
  );
}
