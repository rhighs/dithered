import { type ReactElement, useEffect, useId, useRef, useState } from "react";
import { Ic, Row, Section, Segmented, Select, Slider, Switch } from "./controls.tsx";
import {
  ARTS,
  CHART_TYPES,
  DECK_TEMPLATES,
  DECK_THEMES,
  type Deck,
  type DeckPatch,
  type DeckTemplate,
  type DeckTheme,
  type DeckTokens,
  type Item,
  KIND_IDS,
  type Row as TableRow,
  type Slide,
  type SlideKind,
  type SlidePatch,
  kindOf,
} from "./deck.ts";
import { ACCENTS, FONTS, SYSTEM_FONT } from "./landing.ts";
import { Colour, Text, withCurrent } from "./landingpanel.tsx";
import { PRESETS, applyPreset } from "./presets.ts";
import { Thumb } from "./thumb.tsx";

/* The deck tab's controls: a template to start from, a theme, the slide in
   hand (its kind, copy, numbers, chart, table and pictures), the company,
   and type and colour for the whole deck. */

type Props = {
  deck: Deck;
  /** The slide being edited, an index into deck.slides. */
  at: number;
  /** Image version, so theme thumbnails of an image background redraw. */
  version: number;
  onTemplate: (template: DeckTemplate) => void;
  onTheme: (theme: DeckTheme) => void;
  onChange: (patch: DeckPatch) => void;
  onSlide: (patch: SlidePatch) => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onKind: (kind: SlideKind) => void;
  /** Take text, accent and ink colours from the background's palette. */
  onTokensFromPalette: () => void;
  /** Dithered portraits for everyone on the team slide without a photo, from the Avatar tab's design. */
  onFaces: () => void;
  /** A picked file as a data: URL no larger than `max` on a side. */
  readImage: (file: File, max: number) => Promise<string>;
  /** Put things on the slide: picked files, a link, or a new text box. */
  onPlace: (what: { files?: File[]; link?: string; text?: string }) => void;
  onUnplace: (id: string) => void;
};

const PLACED_LABEL: Record<string, string> = { text: "Text", image: "Image", video: "Video", embed: "Embed", file: "File", draw: "Drawing" };

/** Free elements on the slide: add text, media, files and links; see and remove what's there. */
function Placed({ slide, onPlace, onUnplace }: { slide: Slide; onPlace: Props["onPlace"]; onUnplace: Props["onUnplace"] }): ReactElement {
  const files = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  return (
    <div className="placed">
      <span className="cap">Placed on this slide</span>
      <div className="row placebtns">
        <button type="button" className="go ghost sm" onClick={() => onPlace({ text: "Type here" })} data-tip="Or double-click the slide, or press T">
          <Ic name="plus" size={12} /> Text
        </button>
        <button type="button" className="go ghost sm" onClick={() => files.current?.click()} data-tip="Images, video, PDFs, anything. Or drop it on the slide">
          <Ic name="upload" size={12} /> Media or file…
        </button>
        <input
          ref={files}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const list = [...(e.target.files ?? [])];
            if (list.length) onPlace({ files: list });
            e.target.value = "";
          }}
        />
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!/^https?:\/\//i.test(link.trim())) return;
          onPlace({ link: link.trim() });
          setLink("");
        }}
      >
        <input className="mono linkin" type="url" value={link} placeholder="https://youtube.com/… or any link" aria-label="Link to embed" onChange={(e) => setLink(e.target.value)} />
        <button type="submit" className="go ghost sm" disabled={!/^https?:\/\//i.test(link.trim())}>
          Embed
        </button>
      </form>
      {slide.extras.length ? (
        <ul className="placedlist">
          {slide.extras.map((x) => (
            <li key={x.id}>
              <span className="mono k">{PLACED_LABEL[x.type]}</span>
              <span className="l" title={x.text}>
                {x.type === "text" ? x.text.replace(/\*/g, "") : x.text || x.src.slice(0, 40)}
              </span>
              <button type="button" className="go ghost icon sm" aria-label="Remove" data-tip="Remove" onClick={() => onUnplace(x.id)}>
                <Ic name="x" size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">Drop or paste anything on the slide, double-click to type anywhere. Click to select, drag to move, the corner resizes, Delete removes.</p>
      )}
    </div>
  );
}

const FONT_OPTIONS = [{ id: SYSTEM_FONT, label: "System" }, ...Object.keys(FONTS).map((f) => ({ id: f, label: f }))];
const RESOLVED_ARTS = ARTS.filter((a) => a.id !== "auto");

/** A comma-separated list, kept as typed while focused and parsed when it settles. */
function CommaField({ label, value, onChange, placeholder }: { label: string; value: string[]; onChange: (next: string[]) => void; placeholder?: string }): ReactElement {
  const id = useId();
  const joined = value.join(", ");
  const [text, setText] = useState(joined);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(joined);
  }, [joined]);
  const commit = (): void => onChange(text.split(",").map((x) => x.trim()).filter((x, i, all) => x !== "" || i < all.length - 1));
  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        className="mono"
        value={text}
        placeholder={placeholder}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          focused.current = false;
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </div>
  );
}

/** A file picker behind a small button: the file comes back as a data: URL. */
function ImagePick({ label, value, max, readImage, onChange }: { label: string; value: string; max: number; readImage: Props["readImage"]; onChange: (src: string) => void }): ReactElement {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="imgpick">
      {value ? <img src={value} alt="" /> : null}
      <button type="button" className="go ghost sm" onClick={() => input.current?.click()} disabled={busy}>
        <Ic name="upload" size={12} /> {value ? "Replace" : label}
      </button>
      {value ? (
        <button type="button" className="go ghost sm" aria-label={`Remove ${label.toLowerCase()}`} onClick={() => onChange("")}>
          <Ic name="x" size={12} />
        </button>
      ) : null}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          readImage(file, max)
            .then(onChange)
            .finally(() => setBusy(false));
        }}
      />
    </span>
  );
}

/** The slide's items, with the fields its kind uses. */
function Items({ slide, readImage, onSlide }: { slide: Slide; readImage: Props["readImage"]; onSlide: Props["onSlide"] }): ReactElement | null {
  const spec = kindOf(slide.kind).items;
  if (!spec) return null;
  const put = (i: number, next: Partial<Item>): void => onSlide({ items: slide.items.map((it, j) => (j === i ? { ...it, ...next } : it)) });
  const move = (i: number, dir: number): void => {
    const items = [...slide.items];
    const [it] = items.splice(i, 1);
    if (it) items.splice(Math.max(0, Math.min(items.length, i + dir)), 0, it);
    onSlide({ items });
  };
  return (
    <div className="items">
      {slide.items.map((it, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
        <div key={i} className="item">
          <div className="itemhead">
            <span className="cap">{String(i + 1).padStart(2, "0")}</span>
            <span className="grow" />
            <button type="button" className="go ghost sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </button>
            <button type="button" className="go ghost sm" aria-label="Move down" disabled={i === slide.items.length - 1} onClick={() => move(i, 1)}>
              ↓
            </button>
            <button type="button" className="go ghost sm" aria-label="Remove" onClick={() => onSlide({ items: slide.items.filter((_, j) => j !== i) })}>
              <Ic name="x" size={12} />
            </button>
          </div>
          {spec.value ? <Text label={spec.value} value={it.value} onChange={(value) => put(i, { value })} /> : null}
          {spec.title ? <Text label={spec.title} value={it.title} onChange={(title) => put(i, { title })} /> : null}
          {spec.body ? <Text label={spec.body} value={it.body} area={2} onChange={(body) => put(i, { body })} /> : null}
          {spec.image ? <ImagePick label={spec.image} value={it.image} max={slide.kind === "team" ? 512 : 800} readImage={readImage} onChange={(image) => put(i, { image })} /> : null}
        </div>
      ))}
      {slide.items.length < spec.max ? (
        <button type="button" className="go ghost sm" onClick={() => onSlide({ items: [...slide.items, { title: spec.title ?? "", value: "", body: "", image: "" }] })}>
          <Ic name="plus" size={12} /> Add {(spec.title ?? spec.value ?? "item").toLowerCase()}
        </button>
      ) : null}
    </div>
  );
}

function ListField({ slide, onSlide }: { slide: Slide; onSlide: Props["onSlide"] }): ReactElement | null {
  const spec = kindOf(slide.kind).list;
  if (!spec) return null;
  return (
    <div className="fld">
      <span className="cap">{spec.label}</span>
      <div className="links">
        {slide.list.map((x, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
          <div key={i} className="link">
            <input type="text" aria-label={`${spec.label} ${i + 1}`} value={x} onChange={(e) => onSlide({ list: slide.list.map((y, j) => (j === i ? e.target.value : y)) })} />
            <button type="button" className="go ghost sm" aria-label="Remove" onClick={() => onSlide({ list: slide.list.filter((_, j) => j !== i) })}>
              <Ic name="x" size={12} />
            </button>
          </div>
        ))}
        {slide.list.length < spec.max ? (
          <button type="button" className="go ghost sm" onClick={() => onSlide({ list: [...slide.list, ""] })}>
            <Ic name="plus" size={12} /> Add
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ChartFields({ slide, onSlide }: { slide: Slide; onSlide: Props["onSlide"] }): ReactElement {
  const c = slide.chart;
  return (
    <>
      <span className="cap">Chart</span>
      <Segmented label="Chart" value={c.type} onChange={(type) => onSlide({ chart: { type } })} options={CHART_TYPES.map((x) => ({ value: x.id, label: x.label }))} />
      <CommaField label="Labels, comma separated" value={c.labels} placeholder="Apr, May, Jun" onChange={(labels) => onSlide({ chart: { labels } })} />
      <CommaField
        label="Values, actuals, not cumulative"
        value={c.values.map(String)}
        placeholder="380000, 440000, 520000"
        onChange={(v) => onSlide({ chart: { values: v.map((x) => Number(x.replace(/[^\d.eE-]/g, "")) || 0) } })}
      />
      <Row>
        <Text label="Prefix" value={c.prefix} placeholder="$" onChange={(prefix) => onSlide({ chart: { prefix } })} />
        <Text label="Suffix" value={c.suffix} placeholder="%" onChange={(suffix) => onSlide({ chart: { suffix } })} />
      </Row>
    </>
  );
}

function TableFields({ slide, onSlide }: { slide: Slide; onSlide: Props["onSlide"] }): ReactElement {
  const t = slide.table;
  const put = (i: number, next: Partial<TableRow>): void => onSlide({ table: { rows: t.rows.map((r, j) => (j === i ? { ...r, ...next } : r)) } });
  return (
    <>
      <CommaField label="Criteria buyers use" value={t.cols} placeholder="Price, Speed, …" onChange={(cols) => onSlide({ table: { cols: cols.slice(0, 6) } })} />
      <p className="hint">Each row's scores, comma separated: yes, partial, no, or any short text.</p>
      <div className="items">
        {t.rows.map((r, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
          <div key={i} className="item">
            <div className="itemhead">
              <input type="text" aria-label="Name" value={r.label} placeholder="Competitor" onChange={(e) => put(i, { label: e.target.value })} />
              <Switch label="Us" checked={r.us} onChange={(us) => put(i, { us })} />
              <button type="button" className="go ghost sm" aria-label="Remove" onClick={() => onSlide({ table: { rows: t.rows.filter((_, j) => j !== i) } })}>
                <Ic name="x" size={12} />
              </button>
            </div>
            <CommaField label="Scores" value={r.cells} placeholder="yes, partial, no" onChange={(cells) => put(i, { cells })} />
          </div>
        ))}
        {t.rows.length < 8 ? (
          <button type="button" className="go ghost sm" onClick={() => onSlide({ table: { rows: [...t.rows, { label: "", cells: t.cols.map(() => "no"), us: false }] } })}>
            <Ic name="plus" size={12} /> Add row
          </button>
        ) : null}
      </div>
    </>
  );
}

export function DeckPanel(p: Props): ReactElement {
  const { deck, at } = p;
  const slide = deck.slides[at];
  const spec = slide ? kindOf(slide.kind) : null;
  const tok = <K extends keyof DeckTokens>(key: K, value: DeckTokens[K]): void => p.onChange({ tokens: { [key]: value } });

  return (
    <>
      <Section title="Templates" count={String(DECK_TEMPLATES.length)}>
        <p className="hint">Outlines of decks that raise, with starter copy and the guidance in each slide's notes. Replaces the slides; the company and the look stay.</p>
        <div className="templates">
          {DECK_TEMPLATES.map((t) => (
            <button key={t.id} type="button" className="pcard tcard" onClick={() => p.onTemplate(t)}>
              <span className="tname">
                {t.name} <span className="mono">{t.slides.length}</span>
              </span>
              <span className="lmeta">{t.hint}</span>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Themes" count={String(DECK_THEMES.length)}>
        <p className="hint">A whole look: background, type, colour, where the art shows. The slides stay.</p>
        <div className="presetgrid">
          {DECK_THEMES.map((t) => {
            const bg = PRESETS.find((x) => x.id === t.background);
            const params = bg ? applyPreset(bg) : null;
            return (
              <button key={t.id} type="button" className="pcard lcard" onClick={() => p.onTheme(t)}>
                <span className="pthumb" style={{ height: 74 }}>
                  {params ? <Thumb params={{ ...params, cells: Math.min(params.cells, 64) }} width={132} height={74} version={p.version} /> : null}
                  <span className="dmock" aria-hidden="true" style={{ background: t.tokens.ink ?? "#000", color: t.tokens.fg ?? "#fff" }}>
                    <b style={{ fontFamily: `"${t.fonts.display}", serif` }}>Aa</b>
                    <i style={{ background: t.tokens.accent ?? "#fff" }} />
                  </span>
                </span>
                <span>{t.name}</span>
                <span className="lmeta mono">{t.fonts.display}</span>
              </button>
            );
          })}
        </div>
      </Section>

      {slide && spec ? (
        <Section title={`Slide ${at + 1}`} count={spec.label}>
          <div className="slidebar">
            <button type="button" className="go ghost sm" aria-label="Move earlier" disabled={at === 0} onClick={() => p.onMove(-1)} data-tip="Move earlier">
              ←
            </button>
            <button type="button" className="go ghost sm" aria-label="Move later" disabled={at === deck.slides.length - 1} onClick={() => p.onMove(1)} data-tip="Move later">
              →
            </button>
            <button type="button" className="go ghost sm" onClick={p.onDuplicate}>
              Duplicate
            </button>
            <span className="grow" />
            <button type="button" className="go ghost sm" disabled={deck.slides.length <= 1} onClick={p.onRemove}>
              <Ic name="x" size={12} /> Delete
            </button>
          </div>
          <Switch label="Skip when presenting and in the PDF" checked={slide.skip} onChange={(skip) => p.onSlide({ skip })} />
          <Select<SlideKind> label="Kind" value={slide.kind} options={KIND_IDS.map((id) => ({ id, label: kindOf(id).label }))} onChange={p.onKind} />
          <p className="hint">{spec.hint}</p>
          <Segmented label="Art" value={slide.art} onChange={(art) => p.onSlide({ art })} options={ARTS.map((x) => ({ value: x.id, label: x.label, tip: x.hint }))} />
          <p className="hint">Double-click text on the slide to edit it there.</p>
          {spec.eyebrow && (slide.kind === "cover" || deck.tokens.labels) ? <Text label={slide.kind === "cover" ? "Eyebrow · empty shows the round" : spec.eyebrow} value={slide.eyebrow} onChange={(eyebrow) => p.onSlide({ eyebrow })} /> : null}
          <Text label={`${spec.headline} · *stars* for accent`} value={slide.headline} area={3} onChange={(headline) => p.onSlide({ headline })} />
          {spec.body ? <Text label={spec.body} value={slide.body} area={2} onChange={(body) => p.onSlide({ body })} /> : null}
          {spec.image ? <ImagePick label={spec.image} value={slide.image} max={1600} readImage={p.readImage} onChange={(image) => p.onSlide({ image })} /> : null}
          {spec.chart ? <ChartFields slide={slide} onSlide={p.onSlide} /> : null}
          {spec.table ? <TableFields slide={slide} onSlide={p.onSlide} /> : null}
          <Items slide={slide} readImage={p.readImage} onSlide={p.onSlide} />
          {slide.kind === "team" ? (
            <button type="button" className="go ghost sm" onClick={p.onFaces} data-tip="Dithered portraits from the Avatar tab, one seed per person">
              <Ic name="sparkle" size={12} /> Faces from the Avatar tab
            </button>
          ) : null}
          <ListField slide={slide} onSlide={p.onSlide} />
          <Placed slide={slide} onPlace={p.onPlace} onUnplace={p.onUnplace} />
          <Text label="Speaker notes · N while presenting" value={slide.notes} area={3} onChange={(notes) => p.onSlide({ notes })} />
        </Section>
      ) : null}

      <Section title="Company" count={deck.company}>
        <Text label="Company" value={deck.company} onChange={(company) => p.onChange({ company })} />
        <Text label="Round" value={deck.round} placeholder="Seed · raising $3M" onChange={(round) => p.onChange({ round })} />
        <Text label="Contact" value={deck.contact} onChange={(contact) => p.onChange({ contact })} />
        <Text label="Footer" value={deck.footer} onChange={(footer) => p.onChange({ footer })} />
        <Row>
          <Switch label="Brand and footer" checked={deck.tokens.chrome} onChange={(v) => tok("chrome", v)} />
          <Switch label="Slide numbers" checked={deck.tokens.numbers} onChange={(v) => tok("numbers", v)} />
          <Switch label="Section labels" checked={deck.tokens.labels} onChange={(v) => tok("labels", v)} />
        </Row>
      </Section>

      <Section title="Type" count={deck.fonts.display}>
        <Select label="Display" value={deck.fonts.display} options={withCurrent(deck.fonts.display)} onChange={(display) => p.onChange({ fonts: { display } })} />
        <Select label="Body" value={deck.fonts.body} options={withCurrent(deck.fonts.body)} onChange={(body) => p.onChange({ fonts: { body } })} />
        <Select label="Mono" value={deck.fonts.mono} options={FONT_OPTIONS.some((o) => o.id === deck.fonts.mono) ? FONT_OPTIONS : withCurrent(deck.fonts.mono)} onChange={(mono) => p.onChange({ fonts: { mono } })} />
        <Slider label="Headline size" value={deck.tokens.headlineScale} min={0.5} max={1.6} step={0.05} reset={1} onChange={(v) => tok("headlineScale", v)} />
        <Slider label="Weight" value={deck.tokens.headlineWeight} min={100} max={900} step={100} reset={400} onChange={(v) => tok("headlineWeight", v)} />
        <Slider label="Tracking" value={deck.tokens.tracking} min={-0.12} max={0.3} step={0.005} reset={-0.02} onChange={(v) => tok("tracking", v)} />
        <Row>
          <Switch label="Uppercase" checked={deck.tokens.uppercase} onChange={(v) => tok("uppercase", v)} />
          <Switch label="Italic accent" checked={deck.tokens.italicAccent} onChange={(v) => tok("italicAccent", v)} />
        </Row>
        <Segmented label="Accent words" value={deck.tokens.accentStyle} onChange={(v) => tok("accentStyle", v)} options={ACCENTS.map((x) => ({ value: x.id, label: x.label, tip: x.hint }))} />
      </Section>

      <Section title="Colour and art" count={deck.tokens.artBody}>
        <button type="button" className="go ghost sm" onClick={p.onTokensFromPalette}>
          <Ic name="sparkle" size={12} /> From background palette
        </button>
        <Colour label="Text" value={deck.tokens.fg} onChange={(v) => tok("fg", v)} />
        <Colour label="Muted" value={deck.tokens.muted} onChange={(v) => tok("muted", v)} />
        <Colour label="Accent" value={deck.tokens.accent} onChange={(v) => tok("accent", v)} />
        <Colour label="On accent" value={deck.tokens.accentFg} onChange={(v) => tok("accentFg", v)} />
        <Colour label="Ink" value={deck.tokens.ink} onChange={(v) => tok("ink", v)} />
        <Segmented label="Art on cover and statements" value={deck.tokens.artCover} onChange={(v) => tok("artCover", v)} options={RESOLVED_ARTS.map((x) => ({ value: x.id, label: x.label, tip: x.hint }))} />
        <Segmented label="Art on every other slide" value={deck.tokens.artBody} onChange={(v) => tok("artBody", v)} options={RESOLVED_ARTS.map((x) => ({ value: x.id, label: x.label, tip: x.hint }))} />
        <Slider label="Shade over full art" value={deck.tokens.shadeStrength} min={0} max={1} step={0.05} reset={0.85} onChange={(v) => tok("shadeStrength", v)} />
        <Slider label="Drift per slide" value={deck.tokens.drift} min={0} max={2} step={0.05} reset={0.35} onChange={(v) => tok("drift", v)} />
        <Slider label="Radius" value={deck.tokens.radius} min={0} max={40} step={1} reset={4} onChange={(v) => tok("radius", v)} />
        <Switch label="Dither team photos onto the palette" checked={deck.tokens.ditherPhotos} onChange={(v) => tok("ditherPhotos", v)} />
      </Section>

      <Section title="Custom code" count={deck.css ? "CSS" : "None"} defaultOpen={false}>
        <Text label="Extra CSS" value={deck.css} area={6} placeholder=".k-cover h1 { … }" onChange={(css) => p.onChange({ css })} />
      </Section>
    </>
  );
}
