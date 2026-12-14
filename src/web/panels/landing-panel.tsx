import type { ReactElement } from "react";
import {
  ACCENTS,
  BUTTON_STYLES,
  type ElementChange,
  getEditableRoot,
  LANDING_PRESETS,
  LAYOUTS,
  type Landing,
  type LandingPatch,
  type LandingPreset,
  type SectionOperation,
  SHADES,
  type Tokens,
  type VariantOperation,
  WORDMARKS,
} from "../../core/landing/index.ts";
import { applyPreset, PRESETS } from "../../core/presets.ts";
import { Ic, Row, Section, Segmented, Slider, Switch } from "../components/controls.tsx";
import { DraftField, type SelectedElement } from "../components/element-inspector.tsx";
import { Thumb } from "../components/thumb.tsx";
import { ColourField, FontField } from "./landing-fields.tsx";
import { LandingRegionPanel } from "./landing-region-panel.tsx";
import { LandingSectionsPanel } from "./landing-sections-panel.tsx";

const PAGE_ROOT_IDS = [
  "page:header",
  "page:hero",
  "page:footer",
  "page:wordmark",
  "page:corner1",
  "page:corner2",
];

type Props = {
  landing: Landing;
  version: number;
  onPreset: (preset: LandingPreset) => void;
  onChange: (patch: LandingPatch) => void;
  onSection: (operation: SectionOperation) => void;
  selectedSection: string | null;
  onSelectSection: (id: string | null) => void;
  selectedElement: SelectedElement | null;
  onElementChange: (change: ElementChange) => void;
  onSelectElement: (node: string) => void;
  onVariant: (operation: VariantOperation) => void;
  onTokensFromPalette: () => void;
};

export function LandingPanel({
  landing,
  version,
  onPreset,
  onChange,
  onTokensFromPalette,
  onSection,
  selectedSection,
  onSelectSection,
  selectedElement,
  onElementChange,
  onSelectElement,
  onVariant,
}: Props): ReactElement {
  const setToken = <K extends keyof Tokens>(key: K, value: Tokens[K]): void => {
    onChange({ tokens: { [key]: value } });
  };

  const custom = landing.html.trim() !== "";
  const selectedIndex = landing.sections.findIndex((section) => section.id === selectedSection);
  const selected = landing.sections[selectedIndex];
  const rootId =
    selected?.id ??
    (selectedSection && PAGE_ROOT_IDS.includes(selectedSection) ? selectedSection : "page:hero");
  const root = getEditableRoot(landing, rootId);

  const decorativeRows = [
    {
      id: "page:wordmark",
      label: "Wordmark",
      relevant:
        landing.tokens.wordmark !== "none" ||
        landing.regions?.wordmark !== undefined ||
        landing.place.wordmark !== undefined,
    },
    {
      id: "page:corner1",
      label: "Corner, top",
      relevant:
        Boolean(landing.corners[0]) ||
        landing.regions?.corner1 !== undefined ||
        landing.place.corner1 !== undefined,
    },
    {
      id: "page:corner2",
      label: "Corner, bottom",
      relevant:
        Boolean(landing.corners[1]) ||
        landing.regions?.corner2 !== undefined ||
        landing.place.corner2 !== undefined,
    },
  ].filter((row) => row.relevant);

  return (
    <>
      <LandingSectionsPanel
        landing={landing}
        custom={custom}
        root={root}
        selected={selected}
        selectedIndex={selectedIndex}
        selectedSection={selectedSection}
        selectedElement={selectedElement}
        decorativeRows={decorativeRows}
        onChange={onChange}
        onSection={onSection}
        onSelectSection={onSelectSection}
        onElementChange={onElementChange}
        onSelectElement={onSelectElement}
        onVariant={onVariant}
      />

      <Section title="Page presets" count={String(LANDING_PRESETS.length)}>
        <div className="presetgrid">
          {LANDING_PRESETS.map((preset) => {
            const bg = PRESETS.find((entry) => entry.id === preset.background);
            const layout = LAYOUTS.find((entry) => entry.id === preset.style.layout)?.label;
            const bgParams = bg ? applyPreset(bg) : null;
            return (
              <button
                key={preset.id}
                type="button"
                className="pcard lcard"
                onClick={() => onPreset(preset)}
              >
                <span className="pthumb" style={{ height: 76 }}>
                  {bgParams ? (
                    <Thumb
                      params={{ ...bgParams, cells: Math.min(bgParams.cells, 64) }}
                      width={132}
                      height={76}
                      version={version}
                    />
                  ) : null}
                  <span className={`lmock ${preset.style.layout ?? "left"}`} aria-hidden="true">
                    <b style={{ background: preset.style.tokens?.fg ?? "#fff" }} />
                    <b style={{ background: preset.style.tokens?.accent ?? "#fff" }} />
                    <i style={{ background: preset.style.tokens?.accent ?? "#fff" }} />
                  </span>
                </span>
                <span>{preset.name}</span>
                <span className="lmeta mono">
                  {layout}, {preset.style.fonts?.display}
                </span>
              </button>
            );
          })}
        </div>
      </Section>

      {!custom && !selected ? (
        <LandingRegionPanel landing={landing} root={root} onChange={onChange} />
      ) : null}

      <p className="hint">Type and colour apply to the whole page.</p>

      <Section title="Type" count={landing.fonts.display}>
        <FontField
          label="Display"
          value={landing.fonts.display}
          onChange={(display) => onChange({ fonts: { display } })}
        />
        <FontField
          label="Body"
          value={landing.fonts.body}
          onChange={(body) => onChange({ fonts: { body } })}
        />
        <FontField
          label="Mono"
          value={landing.fonts.mono}
          onChange={(mono) => onChange({ fonts: { mono } })}
        />
        <Slider
          label="Headline size"
          value={landing.tokens.headlineScale}
          min={0.5}
          max={2}
          step={0.05}
          reset={1}
          onChange={(value) => setToken("headlineScale", value)}
        />
        <Slider
          label="Weight"
          value={landing.tokens.headlineWeight}
          min={100}
          max={900}
          step={100}
          reset={500}
          onChange={(value) => setToken("headlineWeight", value)}
        />
        <Slider
          label="Tracking"
          value={landing.tokens.tracking}
          min={-0.12}
          max={0.3}
          step={0.005}
          reset={-0.045}
          onChange={(value) => setToken("tracking", value)}
        />
        <Row>
          <Switch
            label="Uppercase"
            checked={landing.tokens.uppercase}
            onChange={(value) => setToken("uppercase", value)}
          />
          <Switch
            label="Italic accent"
            checked={landing.tokens.italicAccent}
            onChange={(value) => setToken("italicAccent", value)}
          />
        </Row>
        <Segmented
          label="Accent words"
          value={landing.tokens.accentStyle}
          onChange={(value) => setToken("accentStyle", value)}
          options={ACCENTS.map((entry) => ({
            value: entry.id,
            label: entry.label,
            tip: entry.hint,
          }))}
        />
        <Segmented
          label="Wordmark"
          value={landing.tokens.wordmark}
          onChange={(value) => setToken("wordmark", value)}
          options={WORDMARKS.map((entry) => ({
            value: entry.id,
            label: entry.label,
            tip: entry.hint,
          }))}
        />
      </Section>

      <Section title="Colour" count={landing.tokens.buttonStyle}>
        <button type="button" className="go ghost sm" onClick={onTokensFromPalette}>
          <Ic name="sparkle" size={12} /> From background palette
        </button>
        <ColourField
          label="Text"
          value={landing.tokens.fg}
          onChange={(value) => setToken("fg", value)}
        />
        <ColourField
          label="Muted"
          value={landing.tokens.muted}
          onChange={(value) => setToken("muted", value)}
        />
        <ColourField
          label="Accent"
          value={landing.tokens.accent}
          onChange={(value) => setToken("accent", value)}
        />
        <ColourField
          label="On accent"
          value={landing.tokens.accentFg}
          onChange={(value) => setToken("accentFg", value)}
        />
        <ColourField
          label="Ink"
          value={landing.tokens.ink}
          onChange={(value) => setToken("ink", value)}
        />
        <Segmented
          label="Buttons"
          value={landing.tokens.buttonStyle}
          onChange={(value) => setToken("buttonStyle", value)}
          options={BUTTON_STYLES.map((entry) => ({ value: entry.id, label: entry.label }))}
        />
        <Slider
          label="Radius"
          value={landing.tokens.radius}
          min={0}
          max={40}
          step={1}
          reset={6}
          onChange={(value) => setToken("radius", value)}
        />
        <Segmented
          label="Shade"
          value={landing.tokens.shade}
          onChange={(value) => setToken("shade", value)}
          options={SHADES.map((entry) => ({ value: entry.id, label: entry.label }))}
        />
        <Slider
          label="Shade strength"
          value={landing.tokens.shadeStrength}
          min={0}
          max={1}
          step={0.05}
          reset={0.7}
          onChange={(value) => setToken("shadeStrength", value)}
        />
        <Switch
          label="Ambient marks"
          checked={landing.tokens.ambient}
          onChange={(value) => setToken("ambient", value)}
        />
      </Section>

      <Section
        title="Page-wide code"
        count={custom ? "HTML on" : landing.css ? "CSS" : "None"}
        defaultOpen={false}
      >
        <p className="hint">
          These legacy overrides affect the whole page. Use section layout and source above for
          isolated changes.
        </p>
        <DraftField
          label="Extra page CSS"
          value={landing.css}
          area={6}
          placeholder="h1 { … }"
          onCommit={(css) => onChange({ css })}
        />
        <DraftField
          label="HTML, replaces the generated page"
          value={landing.html}
          area={8}
          placeholder="<header>…</header>"
          onCommit={(html) => onChange({ html })}
        />
        {custom ? (
          <button type="button" className="go ghost sm" onClick={() => onChange({ html: "" })}>
            Back to generated
          </button>
        ) : null}
      </Section>
    </>
  );
}
