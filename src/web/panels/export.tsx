import type { ReactElement } from "react";
import { PLACEMENTS, type Placement } from "../../core/embed.ts";
import { INTERACTIONS, MIRRORS, type Params } from "../../core/params.ts";
import { Button, Chip } from "../components/button.tsx";
import { Ic, Row, Section, Segmented, Slider } from "../components/controls.tsx";
import { ColorSwatch, Field, Group, Hint } from "../components/field.tsx";
import type { VideoOptions } from "../export.ts";
import type { SetParam } from "./params.tsx";

export function InteractionPanel({ params, set }: { params: Params; set: SetParam }): ReactElement {
  const off = params.interact === "none";

  return (
    <Section
      title="Interaction"
      count={INTERACTIONS.find((entry) => entry.id === params.interact)?.label}
    >
      <div className="grid grid-cols-2 gap-1 @3xs/pane:grid-cols-3 @md/pane:grid-cols-6">
        {INTERACTIONS.map((entry) => (
          <Chip
            key={entry.id}
            wide
            aria-pressed={params.interact === entry.id}
            onClick={() => set("interact", entry.id)}
          >
            {entry.label}
          </Chip>
        ))}
      </div>
      {off ? null : (
        <>
          <Slider
            label="Radius"
            value={params.interactRadius}
            min={0.1}
            max={2}
            step={0.01}
            reset={0.6}
            onChange={(value) => set("interactRadius", value)}
          />
          <Slider
            label="Strength"
            value={params.interactStrength}
            min={0}
            max={3}
            step={0.01}
            reset={1}
            onChange={(value) => set("interactStrength", value)}
          />
          <Slider
            label="Smoothing"
            value={params.interactEase}
            min={0}
            max={0.98}
            step={0.01}
            reset={0.85}
            format={(value) => (value < 0.05 ? "Instant" : `${Math.round(value * 100)}%`)}
            onChange={(value) => set("interactEase", value)}
          />
        </>
      )}
    </Section>
  );
}

export function AdvancedPanel({ params, set }: { params: Params; set: SetParam }): ReactElement {
  return (
    <Section title="Advanced" defaultOpen={false}>
      <Group title="Geometry">
        <Slider
          label="Twist"
          value={params.twist}
          min={-3}
          max={3}
          step={0.01}
          reset={0}
          onChange={(value) => set("twist", value)}
        />
        <Slider
          label="Stretch"
          value={params.stretch}
          min={-1.5}
          max={1.5}
          step={0.01}
          reset={0}
          onChange={(value) => set("stretch", value)}
        />
        <Slider
          label="Centre X"
          value={params.centerX}
          min={-2}
          max={2}
          step={0.01}
          reset={0}
          onChange={(value) => set("centerX", value)}
        />
        <Slider
          label="Centre Y"
          value={params.centerY}
          min={-2}
          max={2}
          step={0.01}
          reset={0}
          onChange={(value) => set("centerY", value)}
        />
        <Segmented
          label="Mirror"
          value={params.mirror}
          onChange={(value) => set("mirror", value)}
          options={MIRRORS.map((entry) => ({
            value: entry.id,
            label: entry.id === "none" ? "Off" : entry.id.toUpperCase(),
            tip: entry.label,
          }))}
        />
        <Slider
          label="Phase"
          value={params.phase}
          min={0}
          max={Math.PI * 2}
          step={0.01}
          reset={0}
          format={(value) => `${Math.round((value * 180) / Math.PI)}°`}
          onChange={(value) => set("phase", value)}
        />
      </Group>

      <Group title="Pixels">
        <Slider
          label="Gap"
          value={params.cellGap}
          min={0}
          max={0.8}
          step={0.01}
          reset={0}
          format={(value) => `${Math.round(value * 100)}%`}
          onChange={(value) => set("cellGap", value)}
        />
        {params.cellGap > 0 || params.cellStyle !== "square" ? (
          <Field
            id="gapc"
            label={params.cellStyle === "ascii" ? "Empty space" : "Gap colour"}
            layout="inline"
          >
            <ColorSwatch
              id="gapc"
              color={params.background}
              onPick={(color) => set("background", color)}
            />
          </Field>
        ) : null}
        <Slider
          label="Grain"
          value={params.grain}
          min={0}
          max={0.6}
          step={0.01}
          reset={0}
          onChange={(value) => set("grain", value)}
        />
      </Group>

      <Group title="Tone">
        <Slider
          label="Bias"
          value={params.bias}
          min={-0.5}
          max={0.5}
          step={0.01}
          reset={0}
          onChange={(value) => set("bias", value)}
        />
        <Slider
          label="Gamma"
          value={params.gamma}
          min={0.3}
          max={3}
          step={0.01}
          reset={1}
          onChange={(value) => set("gamma", value)}
        />
        <Slider
          label="Palette cycle"
          value={params.shift}
          min={0}
          max={Math.max(params.palette.length - 1, 1)}
          step={1}
          reset={0}
          onChange={(value) => set("shift", value)}
        />
      </Group>
    </Section>
  );
}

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
        options={PLACEMENTS.map((entry) => ({
          value: entry.id,
          label: entry.id === "page" ? "Page" : entry.id === "fill" ? "Fill" : "Inline",
          tip: entry.label,
        }))}
      />
      <Hint>{PLACEMENTS.find((entry) => entry.id === placement)?.hint}</Hint>
      <Row>
        <Button size="sm" onClick={onCopy}>
          <Ic name="code" size={12} /> Copy HTML
        </Button>
        <Button variant="ghost" size="sm" onClick={onDownload}>
          <Ic name="download" size={12} /> Demo page
        </Button>
      </Row>
    </Section>
  );
}

export function VideoPanel({
  options,
  onChange,
}: {
  options: VideoOptions;
  onChange: (next: VideoOptions) => void;
}): ReactElement {
  return (
    <Section title="Video" count={`${options.seconds}s, ${options.fps} fps`}>
      <Segmented
        label="Container"
        value={options.format}
        onChange={(format) => onChange({ ...options, format })}
        options={[
          { value: "mp4", label: "MP4 (H.264)" },
          { value: "webm", label: "WebM (VP9)" },
        ]}
      />
      <Slider
        label="Length"
        value={options.seconds}
        min={1}
        max={30}
        step={1}
        reset={6}
        format={(value) => `${value}s`}
        onChange={(seconds) => onChange({ ...options, seconds })}
      />
      <Segmented
        label="Frame rate"
        value={String(options.fps)}
        onChange={(value) => onChange({ ...options, fps: Number(value) })}
        options={["24", "30", "60"].map((fps) => ({ value: fps, label: `${fps} fps` }))}
      />
      <Slider
        label="Loops in clip"
        value={options.cycles}
        min={1}
        max={8}
        step={1}
        reset={1}
        format={(value) => `${value}×`}
        onChange={(cycles) => onChange({ ...options, cycles })}
      />
    </Section>
  );
}
