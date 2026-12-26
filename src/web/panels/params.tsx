import type { ReactElement } from "react";
import {
  BACKGROUND_DEFAULTS,
  CELL_STYLES,
  DEFAULTS,
  DITHER_MOTIONS,
  DITHERS,
  DRIVES,
  type Mode,
  PALETTES,
  PATTERNS,
  type Params,
  type PatternId,
  randomPalette,
  rng,
  SHAPES,
} from "../../core/params.ts";
import { Button, Chip } from "../components/button.tsx";
import { Ic, Row, Section, Segmented, Select, Slider, Switch } from "../components/controls.tsx";
import { ColorSwatch, Field, Group, Hint } from "../components/field.tsx";
import { useStableKeys } from "../components/stable-keys.ts";
import { tip } from "../components/tooltip.tsx";
import { useScrollPreview } from "../use-media-query.ts";

export type SetParam = <K extends keyof Params>(key: K, value: Params[K]) => void;

function ShapeGlyph({ id }: { id: string }): ReactElement {
  const paths: Record<string, string> = {
    square: "M5 5h14v14H5z",
    circle: "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z",
    squircle: "M12 5c6 0 7 1 7 7s-1 7-7 7-7-1-7-7 1-7 7-7z",
    hexagon: "M12 4.5 18.5 8.2v7.6L12 19.5 5.5 15.8V8.2z",
    diamond: "M12 4l8 8-8 8-8-8z",
  };

  return (
    <svg
      width={13}
      height={13}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <path d={paths[id]} />
    </svg>
  );
}

export function ParamsPanel({
  mode,
  params,
  set,
  onSelectPattern,
  onExtract,
}: {
  mode: Mode;
  params: Params;
  set: SetParam;
  onSelectPattern: (pattern: PatternId) => void;
  onExtract?: () => void;
}): ReactElement {
  const defaults = mode === "avatar" ? DEFAULTS : BACKGROUND_DEFAULTS;
  const palette = params.palette;
  const swatchKeys = useStableKeys(palette.length, "swatch");
  const setPalette = (next: string[]): void => set("palette", next);
  const paletteName = PALETTES.find((entry) => entry.colors.join() === palette.join())?.name;
  const hasScrollPreview = useScrollPreview(params);
  const grids = mode === "avatar" ? [16, 32, 48, 64, 128] : [96, 140, 180, 240, 320];

  return (
    <>
      <Section title="Pattern">
        <Select
          label="Pattern"
          value={params.pattern}
          options={PATTERNS}
          onChange={onSelectPattern}
        />
        <Slider
          label="Scale"
          value={params.scale}
          min={0.2}
          max={6}
          step={0.05}
          reset={defaults.scale}
          onChange={(value) => set("scale", value)}
        />
        <Slider
          label="Detail"
          value={params.detail}
          min={1}
          max={8}
          step={1}
          reset={defaults.detail}
          onChange={(value) => set("detail", value)}
        />
        <Slider
          label="Warp"
          value={params.warp}
          min={0}
          max={2}
          step={0.01}
          reset={defaults.warp}
          onChange={(value) => set("warp", value)}
        />
        <Slider
          label="Rotation"
          value={params.rotation}
          min={-180}
          max={180}
          step={1}
          reset={0}
          format={(value) => `${Math.round(value)}°`}
          onChange={(value) => set("rotation", value)}
        />
      </Section>

      <Section title="Pixels & dither">
        <Segmented
          label="Cell style"
          value={params.cellStyle}
          onChange={(value) => set("cellStyle", value)}
          options={CELL_STYLES.map((entry) => ({ value: entry.id, label: entry.label }))}
        />
        <Slider
          label={
            params.cellStyle === "ascii"
              ? "Characters (short side)"
              : mode === "avatar"
                ? "Grid"
                : "Grid (short side)"
          }
          value={params.cells}
          min={8}
          max={mode === "avatar" ? 256 : 512}
          step={1}
          reset={defaults.cells}
          format={(value) => (params.cellStyle === "ascii" ? `${value} chars` : `${value} px`)}
          onChange={(value) => set("cells", value)}
        />
        <Row>
          {grids.map((count) => (
            <Chip
              key={count}
              aria-pressed={params.cells === count}
              onClick={() => set("cells", count)}
            >
              {count}
            </Chip>
          ))}
        </Row>
        {params.cellStyle === "ascii" ? (
          <Hint>
            Fewer characters make glyphs clearer. Allow at least 8 pixels per cell; gaps need more
            room.
          </Hint>
        ) : null}
        <Select
          label="Dither"
          value={params.ditherMode}
          options={DITHERS}
          onChange={(value) => set("ditherMode", value)}
        />
        <Group disabled={params.ditherMode === "none"}>
          <Slider
            label="Spread"
            value={params.ditherAmount}
            min={0}
            max={2.5}
            step={0.01}
            reset={defaults.ditherAmount}
            onChange={(value) => set("ditherAmount", value)}
          />
          <Segmented
            label="Dither motion"
            value={params.ditherMotion}
            onChange={(value) => set("ditherMotion", value)}
            options={DITHER_MOTIONS.map((entry) => ({
              value: entry.id,
              label: entry.label,
              tip: entry.hint,
            }))}
          />
          {params.ditherMotion === "locked" ? null : (
            <Slider
              label="Dither speed"
              value={params.ditherSpeed}
              min={1}
              max={8}
              step={1}
              reset={1}
              format={(value) => `${value}× per loop`}
              onChange={(value) => set("ditherSpeed", value)}
            />
          )}
          {!params.animate && params.ditherMotion !== "locked" ? (
            <Hint>Dither motion plays while animating.</Hint>
          ) : null}
        </Group>
      </Section>

      <Section title="Tone">
        <Slider
          label="Contrast"
          value={params.contrast}
          min={0.2}
          max={3}
          step={0.01}
          reset={defaults.contrast}
          onChange={(value) => set("contrast", value)}
        />
        <Slider
          label="Vignette"
          value={params.vignette}
          min={0}
          max={1}
          step={0.01}
          reset={defaults.vignette}
          onChange={(value) => set("vignette", value)}
        />
        <Switch label="Invert" checked={params.invert} onChange={(value) => set("invert", value)} />
      </Section>

      <Section title="Palette" count={paletteName ?? "Custom"}>
        <div className="flex flex-wrap items-center gap-1">
          {palette.map((color, index) => (
            <ColorSwatch
              key={swatchKeys[index]}
              color={color}
              tip={color}
              onPick={(next) =>
                setPalette(palette.map((existing, idx) => (idx === index ? next : existing)))
              }
              aria-label={`Colour ${index + 1}`}
            />
          ))}
          <div className="ml-auto flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              unavailable={palette.length <= 2}
              onClick={() => setPalette(palette.slice(0, -1))}
              aria-label="Remove colour"
            >
              <Ic name="minus" size={12} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              unavailable={palette.length >= 8}
              onClick={() => setPalette([...palette, palette.at(-1) ?? "#ffffff"])}
              aria-label="Add colour"
            >
              <Ic name="plus" size={12} />
            </Button>
          </div>
        </div>
        <Row>
          <Button variant="ghost" size="sm" onClick={() => setPalette([...palette].reverse())}>
            <Ic name="swap" size={12} /> Reverse
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              setPalette(randomPalette(rng(Math.floor(Math.random() * 2 ** 31)), palette.length))
            }
          >
            <Ic name="sparkle" size={12} /> Generate
          </Button>
          {onExtract ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={onExtract}
              {...tip("Its dominant colours, one per swatch")}
            >
              <Ic name="image" size={12} /> From image
            </Button>
          ) : null}
        </Row>
        <div className="grid grid-cols-4 gap-1.5 @md/pane:grid-cols-6">
          {PALETTES.map((entry) => (
            <button
              key={entry.name}
              type="button"
              className="flex min-h-control-sm overflow-hidden rounded-xs ring ring-border aria-pressed:ring-[1.5px] aria-pressed:ring-inverse aria-pressed:ring-offset-2 aria-pressed:ring-offset-pane motion-safe:transition-[scale] motion-safe:ease-spring motion-safe:hover:scale-106"
              aria-pressed={entry.name === paletteName}
              onClick={() => setPalette(entry.colors)}
              aria-label={entry.name}
              {...tip(entry.name, "")}
            >
              {entry.colors.map((swatchColor) => (
                <i
                  key={swatchColor}
                  className="flex-1 forced-color-adjust-none"
                  style={{ background: swatchColor }}
                />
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
            onChange={(value) => set("shape", value)}
            options={SHAPES.map((entry) => ({
              value: entry.id,
              label: <ShapeGlyph id={entry.id} />,
              tip: entry.label,
            }))}
          />
          <Field id="bg" label="Background" layout="inline">
            <ColorSwatch
              id="bg"
              color={params.background}
              onPick={(color) => set("background", color)}
            />
          </Field>
          <Switch
            label="Transparent outside shape"
            checked={params.transparent}
            onChange={(value) => set("transparent", value)}
          />
        </Section>
      ) : null}

      <Section title="Motion">
        <Switch
          label="Animate"
          checked={params.animate}
          onChange={(value) => set("animate", value)}
        />
        <Group disabled={!params.animate}>
          <Segmented
            label="Driven by"
            value={params.drive}
            onChange={(value) => set("drive", value)}
            options={DRIVES.map((entry) => ({ value: entry.id, label: entry.label }))}
          />
          <Hint>
            {params.drive === "time"
              ? "Loops on its own. Video exports always use time."
              : `Moves as the page scrolls, in the HTML embed.${hasScrollPreview ? " To try it, use the slider under the preview or the wheel over it." : ""}`}
          </Hint>
          <Slider
            label="Speed"
            value={params.speed}
            min={0.05}
            max={4}
            step={0.05}
            reset={defaults.speed}
            onChange={(value) => set("speed", value)}
          />
        </Group>
        <Slider
          label="Steps"
          value={params.steps}
          min={0}
          max={48}
          step={1}
          reset={0}
          format={(value) => (value === 0 ? "Smooth" : `${value} per loop`)}
          onChange={(value) => set("steps", value)}
        />
      </Section>
    </>
  );
}
