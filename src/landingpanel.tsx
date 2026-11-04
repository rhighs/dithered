import { type ReactElement, useId } from "react";
import { PRESETS, applyPreset } from "./presets.ts";
import { Thumb } from "./thumb.tsx";
import { Ic, Row, Section, Segmented, Select, Slider, Switch } from "./controls.tsx";
import {
  ACCENTS,
  BUTTON_STYLES,
  COMPONENTS,
  LANDING_PRESETS,
  type LandingPreset,
  WORDMARKS,
  type Cta,
  FONTS,
  LAYOUTS,
  POINTERS,
  type Landing,
  type LandingPatch,
  type Link,
  SHADES,
  SOCIALS,
  SYSTEM_FONT,
  type SocialId,
  type Tokens,
} from "./landing.ts";

/* The landing tab's controls: copy, actions, type, colour, and a way out to
   raw CSS and HTML for whatever the recipe can't say. */

type Props = {
  landing: Landing;
  /** Image version, so preset thumbnails of an image background redraw. */
  version: number;
  onPreset: (preset: LandingPreset) => void;
  onChange: (patch: LandingPatch) => void;
  /** Take text, accent and shade colours from the background's palette. */
  onTokensFromPalette: () => void;
};

const FONT_OPTIONS = [{ id: SYSTEM_FONT, label: "System" }, ...Object.keys(FONTS).map((f) => ({ id: f, label: f }))];

export function Text({ label, value, onChange, area, placeholder }: { label: string; value: string; onChange: (v: string) => void; area?: number; placeholder?: string }): ReactElement {
  const id = useId();
  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      {area ? (
        <textarea id={id} rows={area} value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

export function Colour({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }): ReactElement {
  const id = useId();
  return (
    <div className="fld inline">
      <label htmlFor={id}>{label}</label>
      <span className="colour">
        <span className="mono">{value}</span>
        <input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
    </div>
  );
}

/** Label + href pairs, with add and remove. */
function Links<T extends Link>({
  items,
  max,
  make,
  onChange,
  extra,
}: {
  items: T[];
  max: number;
  make: () => T;
  onChange: (next: T[]) => void;
  extra?: (item: T, set: (next: T) => void) => ReactElement;
}): ReactElement {
  const put = (i: number, next: T): void => onChange(items.map((x, j) => (j === i ? next : x)));
  return (
    <div className="links">
      {items.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
        <div key={i} className="link">
          <input type="text" aria-label="Label" value={item.label} placeholder="Label" onChange={(e) => put(i, { ...item, label: e.target.value })} />
          <input type="text" aria-label="Link" className="mono" value={item.href} placeholder="https://" onChange={(e) => put(i, { ...item, href: e.target.value })} />
          {extra?.(item, (next) => put(i, next))}
          <button type="button" className="go ghost sm" aria-label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}>
            <Ic name="x" size={12} />
          </button>
        </div>
      ))}
      {items.length < max ? (
        <button type="button" className="go ghost sm" onClick={() => onChange([...items, make()])}>
          <Ic name="plus" size={12} /> Add
        </button>
      ) : null}
    </div>
  );
}

export function LandingPanel({ landing: l, version, onPreset, onChange, onTokensFromPalette }: Props): ReactElement {
  const tok = <K extends keyof Tokens>(key: K, value: Tokens[K]): void => onChange({ tokens: { [key]: value } });
  const social = (kind: SocialId): string | undefined => l.socials.find((s) => s.kind === kind)?.href;
  const custom = l.html.trim() !== "";

  return (
    <>
      <Section title="Presets" count={String(LANDING_PRESETS.length)}>
        <p className="hint">A whole look: background, layout, type, colour, effects. Your copy stays.</p>
        <div className="presetgrid">
          {LANDING_PRESETS.map((p) => {
            const bg = PRESETS.find((x) => x.id === p.background);
            const layout = LAYOUTS.find((x) => x.id === p.style.layout)?.label;
            return (
              <button key={p.id} type="button" className="pcard lcard" onClick={() => onPreset(p)}>
                <span className="pthumb" style={{ height: 76 }}>
                  {bg ? <Thumb params={{ ...applyPreset(bg), cells: Math.min(applyPreset(bg).cells, 64) }} width={132} height={76} version={version} /> : null}
                  <span className={`lmock ${p.style.layout ?? "left"}`} aria-hidden="true">
                    <b style={{ background: p.style.tokens?.fg ?? "#fff" }} />
                    <b style={{ background: p.style.tokens?.accent ?? "#fff" }} />
                    <i style={{ background: p.style.tokens?.accent ?? "#fff" }} />
                  </span>
                </span>
                <span>{p.name}</span>
                <span className="lmeta mono">
                  {layout} · {p.style.fonts?.display}
                </span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Components" count={`${COMPONENTS.length - l.hidden.length} shown`}>
        <p className="hint">In the preview: drag a part to move it, double-click text to edit it, ✕ to delete.</p>
        <div className="comps">
          {COMPONENTS.map((c) => {
            const shown = !l.hidden.includes(c.id);
            const placed = l.place[c.id] !== undefined;
            return (
              <div key={c.id} className="comp">
                <Switch
                  label={c.label}
                  checked={shown}
                  onChange={(on) => onChange({ hidden: on ? l.hidden.filter((h) => h !== c.id) : [...l.hidden, c.id] })}
                />
                {placed ? (
                  <button
                    type="button"
                    className="go ghost sm"
                    data-tip="Put it back in the layout"
                    onClick={() => onChange({ place: Object.fromEntries(Object.entries(l.place).filter(([k]) => k !== c.id)) })}
                  >
                    Unpin
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
        {Object.keys(l.place).length ? (
          <button type="button" className="go ghost sm" onClick={() => onChange({ place: {} })}>
            Reset all positions
          </button>
        ) : null}
      </Section>

      <Section title="Page" count={LAYOUTS.find((x) => x.id === l.layout)?.label}>
        <Segmented
          label="Layout"
          value={l.layout}
          onChange={(layout) => onChange({ layout })}
          options={LAYOUTS.map((x) => ({ value: x.id, label: x.label, tip: x.hint }))}
        />
        {custom ? <p className="hint">Custom HTML is on: the copy below only shows if you clear it.</p> : null}
        <Text label="Brand" value={l.brand} onChange={(brand) => onChange({ brand, title: l.title === l.brand ? brand : l.title })} />
        <Text label="Eyebrow" value={l.eyebrow} onChange={(eyebrow) => onChange({ eyebrow })} />
        <Text label="Headline · *stars* for accent" value={l.headline} area={3} onChange={(headline) => onChange({ headline })} />
        <Text label="Copy" value={l.sub} area={3} onChange={(sub) => onChange({ sub })} />
        <Text label="Status note" value={l.note} onChange={(note) => onChange({ note })} />
        <Text label="Footer" value={l.footer} onChange={(footer) => onChange({ footer })} />
        <Text label="Corner, top" value={l.corners[0]} onChange={(c) => onChange({ corners: [c, l.corners[1]] })} />
        <Text label="Corner, bottom" value={l.corners[1]} onChange={(c) => onChange({ corners: [l.corners[0], c] })} />
      </Section>

      <Section title="Buttons" count={String(l.ctas.length)}>
        <Links<Cta>
          items={l.ctas}
          max={3}
          make={() => ({ label: "Get started", href: "#", kind: l.ctas.some((c) => c.kind === "primary") ? "secondary" : "primary" })}
          onChange={(ctas) => onChange({ ctas })}
          extra={(c, put) => (
            <button
              type="button"
              className={`go sm${c.kind === "primary" ? "" : " ghost"}`}
              data-tip="Primary or secondary"
              onClick={() => put({ ...c, kind: c.kind === "primary" ? "secondary" : "primary" })}
            >
              {c.kind === "primary" ? "1st" : "2nd"}
            </button>
          )}
        />
        <span className="cap">Top links</span>
        <Links<Link> items={l.nav} max={4} make={() => ({ label: "Docs", href: "#" })} onChange={(nav) => onChange({ nav })} />
      </Section>

      <Section title="Socials" count={String(l.socials.length)} defaultOpen={false}>
        {SOCIALS.map((s) => {
          const href = social(s.id);
          return (
            <div key={s.id} className="social">
              <Switch
                label={s.label}
                checked={href !== undefined}
                onChange={(on) =>
                  onChange({ socials: on ? [...l.socials, { kind: s.id, href: "#" }] : l.socials.filter((x) => x.kind !== s.id) })
                }
              />
              {href !== undefined ? (
                <input
                  type="text"
                  className="mono"
                  aria-label={`${s.label} link`}
                  value={href}
                  placeholder={s.id === "email" ? "hello@…" : "https://"}
                  onChange={(e) => onChange({ socials: l.socials.map((x) => (x.kind === s.id ? { ...x, href: e.target.value } : x)) })}
                />
              ) : null}
            </div>
          );
        })}
      </Section>

      <Section title="Type" count={l.fonts.display}>
        <Select label="Display" value={l.fonts.display} options={withCurrent(l.fonts.display)} onChange={(display) => onChange({ fonts: { display } })} />
        <Select label="Body" value={l.fonts.body} options={withCurrent(l.fonts.body)} onChange={(body) => onChange({ fonts: { body } })} />
        <Select label="Mono" value={l.fonts.mono} options={withCurrent(l.fonts.mono)} onChange={(mono) => onChange({ fonts: { mono } })} />
        <Slider label="Headline size" value={l.tokens.headlineScale} min={0.5} max={2} step={0.05} reset={1} onChange={(v) => tok("headlineScale", v)} />
        <Slider label="Weight" value={l.tokens.headlineWeight} min={100} max={900} step={100} reset={500} onChange={(v) => tok("headlineWeight", v)} />
        <Slider label="Tracking" value={l.tokens.tracking} min={-0.12} max={0.3} step={0.005} reset={-0.045} onChange={(v) => tok("tracking", v)} />
        <Row>
          <Switch label="Uppercase" checked={l.tokens.uppercase} onChange={(v) => tok("uppercase", v)} />
          <Switch label="Italic accent" checked={l.tokens.italicAccent} onChange={(v) => tok("italicAccent", v)} />
        </Row>
        <Segmented label="Accent words" value={l.tokens.accentStyle} onChange={(v) => tok("accentStyle", v)} options={ACCENTS.map((x) => ({ value: x.id, label: x.label, tip: x.hint }))} />
        <Segmented label="Wordmark" value={l.tokens.wordmark} onChange={(v) => tok("wordmark", v)} options={WORDMARKS.map((x) => ({ value: x.id, label: x.label, tip: x.hint }))} />
      </Section>

      <Section title="Colour" count={l.tokens.buttonStyle}>
        <button type="button" className="go ghost sm" onClick={onTokensFromPalette}>
          <Ic name="sparkle" size={12} /> From background palette
        </button>
        <Colour label="Text" value={l.tokens.fg} onChange={(v) => tok("fg", v)} />
        <Colour label="Muted" value={l.tokens.muted} onChange={(v) => tok("muted", v)} />
        <Colour label="Accent" value={l.tokens.accent} onChange={(v) => tok("accent", v)} />
        <Colour label="On accent" value={l.tokens.accentFg} onChange={(v) => tok("accentFg", v)} />
        <Colour label="Ink" value={l.tokens.ink} onChange={(v) => tok("ink", v)} />
        <Segmented label="Buttons" value={l.tokens.buttonStyle} onChange={(v) => tok("buttonStyle", v)} options={BUTTON_STYLES.map((x) => ({ value: x.id, label: x.label }))} />
        <Slider label="Radius" value={l.tokens.radius} min={0} max={40} step={1} reset={6} onChange={(v) => tok("radius", v)} />
        <Segmented label="Shade" value={l.tokens.shade} onChange={(v) => tok("shade", v)} options={SHADES.map((x) => ({ value: x.id, label: x.label }))} />
        <Slider label="Shade strength" value={l.tokens.shadeStrength} min={0} max={1} step={0.05} reset={0.7} onChange={(v) => tok("shadeStrength", v)} />
        <Switch label="Sky traffic" checked={l.tokens.sky} onChange={(v) => tok("sky", v)} />
        <Segmented label="Pointer" value={l.tokens.pointer} onChange={(v) => tok("pointer", v)} options={POINTERS.map((x) => ({ value: x.id, label: x.label, tip: x.hint }))} />
      </Section>

      <Section title="Custom code" count={custom ? "HTML on" : l.css ? "CSS" : "None"} defaultOpen={false}>
        <Text label="Extra CSS" value={l.css} area={6} placeholder="h1 { … }" onChange={(css) => onChange({ css })} />
        <Text label="HTML, replaces the generated content" value={l.html} area={8} placeholder="<header>…</header>" onChange={(html) => onChange({ html })} />
        {custom ? (
          <button type="button" className="go ghost sm" onClick={() => onChange({ html: "" })}>
            Back to generated
          </button>
        ) : null}
      </Section>
    </>
  );
}

/** The curated fonts, plus whatever odd name the agent picked, so the select can show it. */
export function withCurrent(name: string): { id: string; label: string }[] {
  return FONT_OPTIONS.some((o) => o.id === name) ? FONT_OPTIONS : [...FONT_OPTIONS, { id: name, label: name }];
}
