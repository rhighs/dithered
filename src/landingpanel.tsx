import { type ReactElement, useEffect, useId, useState } from "react";
import { PRESETS, applyPreset } from "./presets.ts";
import { Thumb } from "./thumb.tsx";
import { Ic, Row, Section, Segmented, Select, Slider, Switch } from "./controls.tsx";
import type { ElementChange } from "./composition.ts";
import { DraftField, ElementInspector, type SelectedElement, VOID_ELEMENTS } from "./elementinspector.tsx";
import { ImageSourceField } from "./mediafield.tsx";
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
  type Landing,
  type EditableRoot,
  type LandingPatch,
  type Link,
  SHADES,
  SECTION_LAYOUTS,
  type LandingSection,
  type SectionLayout,
  type SectionOperation,
  type SectionPatch,
  type VariantOperation,
  getEditableRoot,
  inspectEditableElement,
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
  onSection: (operation: SectionOperation) => void;
  selectedSection: string | null;
  onSelectSection: (id: string | null) => void;
  selectedElement: SelectedElement | null;
  onElementChange: (change: ElementChange) => void;
  onSelectElement: (node: string) => void;
  onVariant: (operation: VariantOperation) => void;
  /** Take text, accent and shade colours from the background's palette. */
  onTokensFromPalette: () => void;
};

const FONT_OPTIONS = [{ id: SYSTEM_FONT, label: "System" }, ...Object.keys(FONTS).map((f) => ({ id: f, label: f }))];
const COMPONENT_REGION: Record<string, string> = { brand: "page:header", nav: "page:header", wordmark: "page:wordmark", corner1: "page:corner1", footer: "page:footer", socials: "page:footer", corner2: "page:corner2" };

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

/** A curated family or any Google Fonts name, committed after editing. */
export function FontField({ label, value, onChange }: { label: string; value: string; onChange: (name: string) => void }): ReactElement {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = (): void => {
    const name = draft.trim().slice(0, 60);
    setDraft(name || value);
    if (name && name !== value) onChange(name);
  };
  return <div className="fld">
    <label htmlFor={id}>{label}</label>
    <input id={id} type="text" list={`${id}-families`} value={draft} placeholder="Google Fonts family" onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => {
      if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
      if (event.key === "Escape") { event.preventDefault(); setDraft(value); }
    }} />
    <datalist id={`${id}-families`}>{FONT_OPTIONS.map((font) => <option key={font.id} value={font.id} label={font.label} />)}</datalist>
  </div>;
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

function SectionFields({ section, revision, onChange }: { section: LandingSection; revision: string; onChange: (patch: SectionPatch) => void }): ReactElement {
  const visual = ["split", "split-reverse", "visual", "gallery"].includes(section.layout);
  const repeated = ["columns", "steps", "faq"].includes(section.layout);
  const itemLabel = section.layout === "steps" ? "step" : section.layout === "faq" ? "question" : "column";
  return <>
    <Select label="Section layout" value={section.layout} options={SECTION_LAYOUTS} onChange={(layout) => onChange({ layout })} />
    <Text label={section.layout === "quote" ? "Quotation" : "Section headline"} value={section.headline} area={section.layout === "quote" ? 3 : undefined} onChange={(headline) => onChange({ headline })} />
    <Text label={section.layout === "quote" ? "Attribution" : "Section body"} value={section.body} area={3} onChange={(body) => onChange({ body })} />
    {visual ? <>
      <ImageSourceField label={section.layout === "gallery" ? "First gallery image" : "Section image"} value={section.image} revision={`${section.id}:${revision}`} onChange={(image) => onChange({ image })} />
      <Text label="Image description" value={section.alt} onChange={(alt) => onChange({ alt })} />
    </> : null}
    {section.layout === "gallery" ? <p className="hint">Select any gallery slot on the canvas and use Insert image in Selected element to add a URL or upload. Select the gallery grid to add more images. Each image becomes independently editable.</p> : null}
    {repeated ? <div className="links">
      {section.items.map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: repeated fields are positional
        <div className="fld" key={index}>
          <Text label={section.layout === "faq" ? `Question ${index + 1}` : `${section.layout === "steps" ? "Step" : "Column"} ${index + 1} headline`} value={item.headline} onChange={(headline) => onChange({ items: section.items.map((entry, i) => i === index ? { ...entry, headline } : entry) })} />
          <Text label={section.layout === "faq" ? `Answer ${index + 1}` : `${section.layout === "steps" ? "Step" : "Column"} ${index + 1} body`} value={item.body} area={3} onChange={(body) => onChange({ items: section.items.map((entry, i) => i === index ? { ...entry, body } : entry) })} />
          <button type="button" className="go ghost sm" onClick={() => onChange({ items: section.items.filter((_, i) => i !== index) })}>
            <Ic name="x" size={12} /> Remove {itemLabel} {index + 1}
          </button>
        </div>
      ))}
      <button type="button" className="go ghost sm" disabled={section.items.length >= 12} onClick={() => onChange({ items: [...section.items, { headline: section.layout === "faq" ? "Your question?" : `New ${itemLabel}`, body: "" }] })}>
        <Ic name="plus" size={12} /> Add {itemLabel}
      </button>
    </div> : null}
  </>;
}


function RootSource({ root, onSection }: { root: EditableRoot; onSection: Props["onSection"] }): ReactElement {
  const [html, setHtml] = useState(root.html);
  const [css, setCss] = useState(root.css);
  const id = useId();
  useEffect(() => { setHtml(root.html); setCss(root.css); }, [root.html, root.css]);
  return <Section title="Section layout & source" count={root.generated ? "Generated" : "Custom"} defaultOpen={!root.generated}>
    <p className="hint">Local HTML and CSS belong only to this section. Page fonts and colours still inherit unless you override them here.</p>
    {root.generated ? <button type="button" className="go ghost sm" onClick={() => onSection({ op: "compose", id: root.id, html: root.html, css: root.css })}>Customize this section</button> : <div className="fld">
      <label htmlFor={`${id}-html`}>Section HTML</label>
      <textarea id={`${id}-html`} rows={8} spellCheck={false} value={html} onChange={(event) => setHtml(event.target.value)} />
    </div>}
    <div className="fld">
      <label htmlFor={`${id}-css`}>Local CSS</label>
      <textarea id={`${id}-css`} rows={6} spellCheck={false} value={css} placeholder=":scope { display: grid; gap: 2rem; }" onChange={(event) => setCss(event.target.value)} />
    </div>
    <button type="button" className="go ghost sm" disabled={html === root.html && css === root.css} onClick={() => onSection({ op: "compose", id: root.id, html: root.generated ? root.html : html, css })}>Apply section source</button>
    <p className="hint">Applying source switches this section to custom editing. Empty HTML intentionally clears its content. Other sections stay unchanged.</p>
  </Section>;
}

function Variants({ landing, root, selected, onVariant, onSection }: {
  landing: Landing; root: EditableRoot; selected: SelectedElement | null; onVariant: Props["onVariant"]; onSection: Props["onSection"];
}): ReactElement {
  const [name, setName] = useState("");
  const [saveKind, setSaveKind] = useState<"layout" | "component" | "section">("layout");
  const [where, setWhere] = useState<"before" | "after" | "start" | "end">("end");
  const id = useId();
  const variants = landing.sectionVariants ?? [];
  const node = selected?.node ?? "root";
  const isRoot = node === "root";
  const leaf = selected ? VOID_ELEMENTS[selected.info.tag] === true : false;
  const position = isRoot && (where === "before" || where === "after") ? "end" : leaf && (where === "start" || where === "end") ? "after" : where;
  return <Section title="Saved layouts & components" count={String(variants.length)} defaultOpen={false}>
    <p className="hint">Save a CSS-only layout to preserve content by default. Components are independent copies, not linked instances.</p>
    <div className="fld"><label htmlFor={id}>Variant name</label><input id={id} type="text" value={name} placeholder="Editorial two-column" onChange={(event) => setName(event.target.value)} /></div>
    <Select label="Save as" value={saveKind} options={[
      { id: "layout", label: "Layout (CSS only)" }, { id: "component", label: "Component (selected element)" }, { id: "section", label: "Component (whole section)" },
    ]} onChange={setSaveKind} />
    <button type="button" className="go ghost sm" disabled={!name.trim() || (saveKind === "component" && !selected)} onClick={() => {
      onVariant({ op: "save", variant: {
        id: crypto.randomUUID(), name: name.trim(), css: root.css,
        ...(saveKind !== "layout" ? { html: saveKind === "component" && selected ? selected.info.html : root.html } : {}),
      } });
    }}>Save {saveKind === "layout" ? "layout" : "component"}</button>
    {saveKind === "component" && !selected ? <p className="hint">Select an element on the canvas first, or save the whole section.</p> : null}
    {variants.some((variant) => variant.html !== undefined) ? <Select label="Component insert position" value={position} options={[
      ...(!isRoot ? [{ id: "before" as const, label: "Before selection" }, { id: "after" as const, label: "After selection" }] : []),
      ...(!leaf ? [{ id: "start" as const, label: "Inside, at start" }, { id: "end" as const, label: "Inside, at end" }] : []),
    ]} onChange={setWhere} /> : null}
    <div className="variant-list">
      {variants.map((variant) => <div className="variant-row" key={variant.id}>
        <div><strong>{variant.name}</strong><span className="hint">{variant.html === undefined ? "CSS-only layout" : "Component template"}</span></div>
        <Row>
          <button type="button" className="go ghost sm" onClick={() => onSection({ op: "apply-variant", id: root.id, variant: variant.id })}>{variant.html === undefined ? "Apply layout" : "Apply preserving content"}</button>
          {variant.html !== undefined ? <button type="button" className="go ghost sm" onClick={() => onSection({ op: "insert-variant", id: root.id, node, variant: variant.id, where: position })}>Insert component</button> : null}
          <button type="button" className="go ghost icon sm" aria-label={`Delete saved variant ${variant.name}`} onClick={() => onVariant({ op: "remove", id: variant.id })}><Ic name="x" size={12} /></button>
        </Row>
      </div>)}
    </div>
    {variants.length ? <p className="hint">Apply changes this section’s layout without dropping accepted content. Templates need matching data-content-key slots; if they cannot preserve content, insert a copy instead.</p> : <p className="hint">Saved variants appear here. Applying one never changes your other sections.</p>}
  </Section>;
}

export function LandingPanel({ landing: l, version, onPreset, onChange, onTokensFromPalette, onSection, selectedSection, onSelectSection, selectedElement, onElementChange, onSelectElement, onVariant }: Props): ReactElement {
  const tok = <K extends keyof Tokens>(key: K, value: Tokens[K]): void => onChange({ tokens: { [key]: value } });
  const social = (kind: SocialId): string | undefined => l.socials.find((s) => s.kind === kind)?.href;
  const custom = l.html.trim() !== "";
  const [addLayout, setAddLayout] = useState<SectionLayout>("text");
  const selectedIndex = l.sections.findIndex((section) => section.id === selectedSection);
  const selected = l.sections[selectedIndex];
  const rootId = selected?.id ?? (selectedSection && ["page:header", "page:hero", "page:footer", "page:wordmark", "page:corner1", "page:corner2"].includes(selectedSection) ? selectedSection : "page:hero");
  const root = getEditableRoot(l, rootId);
  const element = selectedElement?.id === root.id && selectedElement.revision === root.revision ? selectedElement : null;
  const rootInfo = inspectEditableElement(l, root.id, "root");
  const inspectorTarget: SelectedElement | null = element ?? (rootInfo ? { id: root.id, node: "root", revision: root.revision, info: rootInfo } : null);
  const regionComponents = COMPONENTS.filter((component) => (COMPONENT_REGION[component.id] ?? "page:hero") === root.id);
  const decorativeRows = [
    { id: "page:wordmark", label: "Wordmark", relevant: l.tokens.wordmark !== "none" || l.regions?.wordmark !== undefined || l.place.wordmark !== undefined },
    { id: "page:corner1", label: "Corner, top", relevant: !!l.corners[0] || l.regions?.corner1 !== undefined || l.place.corner1 !== undefined },
    { id: "page:corner2", label: "Corner, bottom", relevant: !!l.corners[1] || l.regions?.corner2 !== undefined || l.place.corner2 !== undefined },
  ].filter((row) => row.relevant);

  return (
    <>
      <Section title="Sections" count={String(l.sections.length + 3 + decorativeRows.length)}>
        {custom ? (
          <>
            <p className="hint">Custom HTML replaces the hero and generated sections and disables inline editing. Clear it to edit this page's sections.</p>
            <button type="button" className="go ghost sm" onClick={() => onChange({ html: "" })}>Back to generated</button>
          </>
        ) : (
          <>
            <div className="landing-sections" aria-label="Page sections">
              <button type="button" className="landing-section-row" aria-pressed={selectedSection === "page:header"} onClick={() => onSelectSection("page:header")}>
                <span>Header</span><span className="lmeta">Brand & navigation</span>
              </button>
              <button type="button" className="landing-section-row" aria-pressed={selectedSection === null || selectedSection === "page:hero"} onClick={() => onSelectSection(null)}>
                <span>Hero</span><span className="lmeta">First screen</span>
              </button>
              {l.sections.map((section, index) => (
                <button type="button" key={section.id} className="landing-section-row" aria-pressed={selectedSection === section.id} onClick={() => onSelectSection(section.id)}>
                  <span>{section.headline || `Section ${index + 1}`}</span>
                  <span className="lmeta">{section.composition ? "Custom" : SECTION_LAYOUTS.find((layout) => layout.id === section.layout)?.label}</span>
                </button>
              ))}
              <button type="button" className="landing-section-row" aria-pressed={selectedSection === "page:footer"} onClick={() => onSelectSection("page:footer")}>
                <span>Footer</span><span className="lmeta">Footer & socials</span>
              </button>
              {decorativeRows.map((row) => <button type="button" key={row.id} className="landing-section-row" aria-pressed={selectedSection === row.id} onClick={() => onSelectSection(row.id)}>
                <span>{row.label}</span><span className="lmeta">Decoration</span>
              </button>)}
            </div>
            <Select label="New section layout" value={addLayout} options={SECTION_LAYOUTS} onChange={setAddLayout} />
            <button type="button" className="go ghost sm" disabled={l.sections.length >= 64} onClick={() => onSection({ op: "add", layout: addLayout, ...(selected ? { after: selected.id } : {}) })}>
              <Ic name="plus" size={12} /> Add section
            </button>
            {selected ? (
              <>
                <Row>
                  <button type="button" className="go ghost sm" disabled={selectedIndex === 0} onClick={() => onSection({ op: "move", id: selected.id, to: selectedIndex - 1 })}>Move up</button>
                  <button type="button" className="go ghost sm" disabled={selectedIndex === l.sections.length - 1} onClick={() => onSection({ op: "move", id: selected.id, to: selectedIndex + 1 })}>Move down</button>
                </Row>
                <Row>
                  <button type="button" className="go ghost sm" disabled={l.sections.length >= 64} onClick={() => onSection({ op: "duplicate", id: selected.id })}>Duplicate section</button>
                  <button type="button" className="go ghost sm" onClick={() => { onSection({ op: "remove", id: selected.id }); onSelectSection(null); }}>
                    <Ic name="x" size={12} /> Delete section
                  </button>
                </Row>
                {root.generated ? <SectionFields key={selected.id} section={selected} revision={root.revision} onChange={(patch) => {
                  if (patch.layout === "custom") onSection({ op: "compose", id: root.id, html: root.html, css: root.css });
                  else onSection({ op: "edit", id: selected.id, patch });
                }} /> : <p className="hint">This section has custom content. Select any element on the canvas, or edit its local source below.</p>}
              </>
            ) : <p className="hint">Select any element on the canvas to change, move into its parent, or delete it. Header, hero and footer are editable sections too.</p>}
          </>
        )}
      </Section>

      {!custom ? <>
        <Section title="Selected element" count={element?.info.tag ?? "Section"}>
          {inspectorTarget ? <ElementInspector key={`${inspectorTarget.id}:${inspectorTarget.node}`} selected={inspectorTarget} generated={root.generated} onSelect={onSelectElement} onChange={(change) => {
            if (element) onElementChange(change);
            else onSection({ op: "element", id: root.id, node: "root", change });
          }} /> : <p className="hint">Select an element on the canvas to inspect it.</p>}
        </Section>
        <RootSource key={`source:${root.id}`} root={root} onSection={onSection} />
        <Variants key={`variants:${root.id}`} landing={l} root={root} selected={element} onVariant={onVariant} onSection={onSection} />
      </> : null}

      <Section title="Page presets" count={String(LANDING_PRESETS.length)}>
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

      {!custom && !selected ? <>
      <Section title="Components" count={`${regionComponents.filter((component) => !l.hidden.includes(component.id)).length} shown`}>
        <div className="comps">
          {regionComponents.map((c) => {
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
        {regionComponents.some((component) => l.place[component.id] !== undefined) ? (
          <button type="button" className="go ghost sm" onClick={() => onChange({ place: Object.fromEntries(Object.entries(l.place).filter(([id]) => (COMPONENT_REGION[id] ?? "page:hero") !== root.id)) })}>
            Reset section positions
          </button>
        ) : null}
      </Section>
      {root.id === "page:header" && l.regions?.corner1 === undefined ? <Text label="Corner, top" value={l.corners[0]} onChange={(value) => onChange({ corners: [value, l.corners[1]] })} /> : null}
      {root.id === "page:footer" && l.regions?.corner2 === undefined ? <Text label="Corner, bottom" value={l.corners[1]} onChange={(value) => onChange({ corners: [l.corners[0], value] })} /> : null}
      </> : null}

      {!custom && !selected && root.generated ? <>

      {root.id === "page:header" ? <Section title="Header">
        <Text label="Brand" value={l.brand} onChange={(brand) => onChange({ brand, title: l.title === l.brand ? brand : l.title })} />
        <ImageSourceField label="Header logo" value={l.mark === "none" || l.mark.trim().startsWith("<svg") ? "" : l.mark} revision={`${root.id}:${root.revision}`} onChange={(mark) => onChange({ mark: mark || "none" })} />
        <Row>
          <button type="button" className="go ghost sm" aria-pressed={l.mark === ""} onClick={() => onChange({ mark: "" })}>Default mark</button>
          <button type="button" className="go ghost sm" aria-pressed={l.mark === "none"} onClick={() => onChange({ mark: "none" })}>No mark</button>
        </Row>
        <Links<Link> items={l.nav} max={4} make={() => ({ label: "Docs", href: "#" })} onChange={(nav) => onChange({ nav })} />
      </Section> : null}

      {root.id === "page:hero" ? <>
      <Section title="Hero" count={LAYOUTS.find((x) => x.id === l.layout)?.label}>
        <Segmented
          label="Layout"
          value={l.layout}
          onChange={(layout) => onChange({ layout })}
          options={LAYOUTS.map((x) => ({ value: x.id, label: x.label, tip: x.hint }))}
        />
        <Text label="Eyebrow" value={l.eyebrow} onChange={(eyebrow) => onChange({ eyebrow })} />
        <Text label="Headline · *stars* for accent" value={l.headline} area={3} onChange={(headline) => onChange({ headline })} />
        <Text label="Copy" value={l.sub} area={3} onChange={(sub) => onChange({ sub })} />
        <Text label="Status note" value={l.note} onChange={(note) => onChange({ note })} />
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
      </Section>
      </> : null}

      {root.id === "page:footer" ? <>
      <Section title="Footer">
        <Text label="Footer" value={l.footer} onChange={(footer) => onChange({ footer })} />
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
      </> : null}

      {root.id === "page:wordmark" ? <Section title="Wordmark">
        <Text label="Wordmark text (shared brand)" value={l.brand} onChange={(brand) => onChange({ brand, title: l.title === l.brand ? brand : l.title })} />
      </Section> : null}
      {root.id === "page:corner1" || root.id === "page:corner2" ? <Section title={root.id === "page:corner1" ? "Corner, top" : "Corner, bottom"}>
        <Text label="Corner text" value={l.corners[root.id === "page:corner1" ? 0 : 1]} onChange={(value) => onChange({ corners: root.id === "page:corner1" ? [value, l.corners[1]] : [l.corners[0], value] })} />
      </Section> : null}
      </> : null}

      <p className="hint">Type and colour apply to the whole page.</p>

      <Section title="Type" count={l.fonts.display}>
        <FontField label="Display" value={l.fonts.display} onChange={(display) => onChange({ fonts: { display } })} />
        <FontField label="Body" value={l.fonts.body} onChange={(body) => onChange({ fonts: { body } })} />
        <FontField label="Mono" value={l.fonts.mono} onChange={(mono) => onChange({ fonts: { mono } })} />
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
        <Switch label="Ambient marks" checked={l.tokens.ambient} onChange={(v) => tok("ambient", v)} />
      </Section>

      <Section title="Page-wide code" count={custom ? "HTML on" : l.css ? "CSS" : "None"} defaultOpen={false}>
        <p className="hint">These legacy overrides affect the whole page. Use section layout and source above for isolated changes.</p>
        <DraftField label="Extra page CSS" value={l.css} area={6} placeholder="h1 { … }" onCommit={(css) => onChange({ css })} />
        <DraftField label="HTML, replaces the generated page" value={l.html} area={8} placeholder="<header>…</header>" onCommit={(html) => onChange({ html })} />
        {custom ? (
          <button type="button" className="go ghost sm" onClick={() => onChange({ html: "" })}>
            Back to generated
          </button>
        ) : null}
      </Section>
    </>
  );
}

