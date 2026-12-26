import { type ReactElement, useState } from "react";
import { FORMATS, type Format, formatOf, type Params } from "../../core/params.ts";
import { applyPreset, PRESETS, type Preset } from "../../core/presets.ts";
import { Ic, Section } from "../components/controls.tsx";
import { fitBox, Thumb } from "../components/thumb.tsx";

const FORMAT_GROUPS = [...new Set(FORMATS.map((entry) => entry.group))];

export function AspectGlyph({ width, height }: { width: number; height: number }): ReactElement {
  const scale = 14 / Math.max(width, height);
  return (
    <span className="aspect">
      <i style={{ width: Math.max(3, width * scale), height: Math.max(3, height * scale) }} />
    </span>
  );
}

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
  const size = fitBox(format.width, format.height, 132, 76);
  const active = PRESETS.find((preset) =>
    Object.entries(preset.params).every(
      ([key, value]) => JSON.stringify(current[key as keyof Params]) === JSON.stringify(value),
    ),
  );

  return (
    <Section title="Presets" count={active?.name}>
      <div className="presetgrid">
        {PRESETS.map((preset) => {
          const preview = applyPreset(preset);
          return (
            <button
              key={preset.id}
              type="button"
              className="pcard"
              aria-pressed={active?.id === preset.id}
              onClick={() => onApply(preset)}
            >
              <span className="pthumb" style={{ height: 76 }}>
                <Thumb
                  params={{ ...preview, cells: Math.min(preview.cells, 64) }}
                  width={size.width}
                  height={size.height}
                  version={version}
                />
              </span>
              <span>{preset.name}</span>
            </button>
          );
        })}
      </div>
    </Section>
  );
}

function SizeInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (next: number) => void;
}): ReactElement {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (): void => {
    setDraft(null);
    if (draft && Number(draft) !== value) {
      onCommit(Number(draft));
    }
  };

  return (
    <input
      type="number"
      aria-label={label}
      value={draft ?? value}
      min={16}
      max={4096}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          commit();
        } else if (event.key === "Escape") {
          setDraft(null);
        }
      }}
    />
  );
}

export function FormatPanel({
  format,
  onChange,
}: {
  format: Format;
  onChange: (next: Format) => void;
}): ReactElement {
  return (
    <Section title="Format" count={`${format.width}×${format.height}`}>
      {FORMAT_GROUPS.filter((group) => group !== "Custom").map((group) => (
        <div key={group} className="fgroup">
          <span className="fcap">{group}</span>
          <div className="formats">
            {FORMATS.filter((entry) => entry.group === group).map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="fmt"
                aria-pressed={format.id === entry.id}
                onClick={() => onChange(formatOf(entry.id))}
              >
                <AspectGlyph width={entry.width} height={entry.height} />
                <span className="l">{entry.label}</span>
                <span className="d mono">
                  {entry.width}×{entry.height}
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="fgroup">
        <span className="fcap">Custom</span>
        <div className="custom">
          <SizeInput
            label="Width"
            value={format.width}
            onCommit={(width) => onChange(formatOf("custom", { width, height: format.height }))}
          />
          <span>×</span>
          <SizeInput
            label="Height"
            value={format.height}
            onCommit={(height) => onChange(formatOf("custom", { width: format.width, height }))}
          />
          <button
            type="button"
            className="go ghost icon sm"
            aria-label="Swap width and height"
            data-tip="Rotate"
            onClick={() =>
              onChange(formatOf("custom", { width: format.height, height: format.width }))
            }
          >
            <Ic name="swap" size={12} />
          </button>
        </div>
      </div>
    </Section>
  );
}
