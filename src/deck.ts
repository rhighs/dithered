import {
  ACCENTS,
  type AccentId,
  FONTS,
  HEX,
  PAIRINGS,
  PIXEL_MARK,
  accentCss,
  clamp,
  esc,
  fontLink,
  fontStack,
  headlineHtml,
  hex,
  luminance,
  mix,
  oneOf,
  str,
  tokensFromPalette,
} from "./landing.ts";
import { rng } from "./params.ts";

/* Pitch decks: slides at 1920×1080 over the background design, built for the
   way investors read them in 2026. Mostly on a laptop, in DocSend or a PDF,
   for two to four minutes, one idea per slide, with the headline carrying the
   takeaway. So the art is loud on the cover and the statements and steps
   back everywhere else, and every slide kind is one of the shapes funded
   decks keep using: a statement, three points, a few big numbers, one
   traction curve, bottom-up market math, a competition table, the team, the
   ask.

   A deck is a `Deck` recipe: company details, a theme (fonts and tokens) and
   a list of slides. One HTML file presents it (arrow keys, fullscreen,
   speaker notes, the art drifting from slide to slide) and prints it, one
   slide per page, for a PDF. Shared by the app and the MCP server, so this
   file must stay free of DOM and Node imports. */

export const DECK_W = 1920;
export const DECK_H = 1080;

export const KIND_IDS = ["cover", "statement", "points", "metric", "chart", "market", "product", "photo", "process", "divider", "compare", "team", "logos", "quote", "ask"] as const;
export type SlideKind = (typeof KIND_IDS)[number];

/** What a slide kind shows, and what to put in each field. Labels drive the editor panel and the agent's schema. */
export type KindSpec = {
  id: SlideKind;
  label: string;
  /** How funded decks use it. */
  hint: string;
  eyebrow?: string;
  headline: string;
  body?: string;
  items?: { max: number; title?: string; value?: string; body?: string; image?: string };
  list?: { max: number; label: string };
  chart?: boolean;
  table?: boolean;
  image?: string;
};

export const SLIDE_KINDS: KindSpec[] = [
  {
    id: "cover",
    label: "Cover",
    hint: "Company, a one-line behavioural positioning, the round. No buzzwords: what you do and for whom.",
    eyebrow: "Round and date",
    headline: "One-line positioning",
    body: "What it is, for whom",
  },
  {
    id: "statement",
    label: "Statement",
    hint: "One big claim: the problem, the solution, why now, the vision. The headline is the takeaway; the copy backs it.",
    eyebrow: "Section",
    headline: "The takeaway, as a sentence",
    body: "One or two lines that back it up",
    list: { max: 3, label: "Proof points" },
  },
  {
    id: "points",
    label: "Points",
    hint: "Two to four parallel points: frictions, tailwinds, how it works, why we win. Each one specific and checkable.",
    eyebrow: "Section",
    headline: "The takeaway",
    body: "Optional context",
    items: { max: 4, title: "Point", value: "Number (optional)", body: "Detail" },
  },
  {
    id: "metric",
    label: "Big numbers",
    hint: "Two to four numbers that matter: early signal, unit economics, the business model in one price and one number.",
    eyebrow: "Section",
    headline: "What the numbers say",
    body: "Optional context",
    items: { max: 4, value: "Number", title: "Label", body: "Context" },
  },
  {
    id: "chart",
    label: "Traction",
    hint: "One number, one curve of actuals: non-cumulative, labelled, titled with the conclusion. A line shows trajectory, which is what a seed investor buys.",
    eyebrow: "Section",
    headline: "Growth, as a sentence",
    body: "The supporting signal",
    items: { max: 2, value: "Headline number", title: "Label", body: "Context" },
    chart: true,
  },
  {
    id: "market",
    label: "Market",
    hint: "Bottom-up and checkable: buyers × price, with the math on the slide. The method matters more than the number.",
    eyebrow: "Section",
    headline: "How big, and how you know",
    body: "Where you start",
    items: { max: 3, value: "Size", title: "Label", body: "The math" },
  },
  {
    id: "product",
    label: "Product",
    hint: "One real screen, shown large and cropped, captioned like a headline. Not a grid of six screens.",
    eyebrow: "Section",
    headline: "What it does, as a sentence",
    body: "What the person sees",
    items: { max: 3, title: "Callout", body: "Detail" },
    image: "Screenshot",
  },
  {
    id: "photo",
    label: "Photo",
    hint: "One real photograph with an editorial caption. Upload or import the image, then frame the moment that matters.",
    eyebrow: "Location or date",
    headline: "Image caption",
    body: "Context or credit",
    image: "Photograph",
  },
  {
    id: "process",
    label: "Process",
    hint: "An ordered sequence of two to six steps. Explain the actual work, with an optional image and timing for each step.",
    eyebrow: "Section",
    headline: "How the process works",
    body: "Optional context",
    items: { max: 6, title: "Step", value: "Timing (optional)", body: "What happens", image: "Step image (optional)" },
  },
  {
    id: "divider",
    label: "Divider",
    hint: "A section break with a prominent chapter label, a short title and a one-line introduction.",
    eyebrow: "Chapter or section number",
    headline: "Section title",
    body: "Section introduction",
  },
  {
    id: "compare",
    label: "Competition",
    hint: "A matrix read in five seconds, honestly scored, and a line on the moat: why a model provider won't just ship this.",
    eyebrow: "Section",
    headline: "Why we win",
    body: "Optional context",
    table: true,
  },
  {
    id: "team",
    label: "Team",
    hint: "Why this team wins this market now: founder–market fit, one proof line each. Not LinkedIn bios.",
    eyebrow: "Section",
    headline: "Why us",
    body: "Optional context",
    items: { max: 6, title: "Name", value: "Role", body: "Proof: what they built or ran", image: "Photo" },
  },
  {
    id: "logos",
    label: "Logos",
    hint: "Customers, design partners, pilots, backers. Names investors recognise or can call.",
    eyebrow: "Section",
    headline: "Who is already in",
    body: "Optional context",
    items: { max: 12, title: "Name", image: "Logo (optional)" },
  },
  {
    id: "quote",
    label: "Quote",
    hint: "A customer in their own words, named. Pain or pull, not praise.",
    eyebrow: "Section",
    headline: "The quote",
    body: "Name, role, company",
  },
  {
    id: "ask",
    label: "Ask",
    hint: "The amount, the instrument, use of funds, and the milestones this round buys. Not 'to fuel growth'.",
    eyebrow: "Section",
    headline: "The raise",
    body: "Instrument, terms, who is in",
    items: { max: 5, title: "Use of funds", value: "Share, %", body: "Detail" },
    list: { max: 4, label: "Milestones this round buys" },
  },
];

export const kindOf = (id: SlideKind): KindSpec => SLIDE_KINDS.find((k) => k.id === id) ?? (SLIDE_KINDS[0] as KindSpec);

export const ARTS = [
  { id: "auto", label: "Auto", hint: "The theme's choice for this kind of slide" },
  { id: "full", label: "Full", hint: "The art fills the slide, shaded so the copy reads" },
  { id: "right", label: "Right", hint: "The art in a panel on the right, the copy on solid ink. On auto, data slides keep the full width" },
  { id: "strip", label: "Strip", hint: "A thin band of art along the bottom; the slide is calm" },
  { id: "none", label: "None", hint: "Solid ink, no art" },
] as const;
export type ArtId = (typeof ARTS)[number]["id"];
type ResolvedArt = Exclude<ArtId, "auto">;
const LOUD: SlideKind[] = ["cover", "statement", "quote", "divider"];

export const CHART_TYPES = [
  { id: "line", label: "Line" },
  { id: "bar", label: "Bars" },
] as const;
export type ChartType = (typeof CHART_TYPES)[number]["id"];

/** How an image sits in its frame: the point in view (0–100 each way), the zoom, and a frame size in px for portraits (0 keeps the layout's). */
export type Crop = { x: number; y: number; z: number; s: number };
export const NO_CROP: Crop = { x: 50, y: 50, z: 1, s: 0 };

export type Item = { title: string; value: string; body: string; image: string; crop: Crop };

/* Free elements: anything put on a slide by hand or by an agent, on top of
   its layout. Text typed anywhere, and whatever was dropped: images, video,
   a link to embed (YouTube, Vimeo, Loom, Figma…), or any other file, shown
   as a download. Placed in slide pixels, 1920×1080. */
export const EXTRA_TYPES = ["text", "image", "video", "embed", "file", "draw"] as const;
export type ExtraType = (typeof EXTRA_TYPES)[number];
export type Extra = {
  id: string;
  type: ExtraType;
  x: number;
  y: number;
  w: number;
  /** 0 for text: as tall as it needs. */
  h: number;
  /** Text: the words (*stars* for accent). Otherwise a caption, or the file's name. */
  text: string;
  /** A data: URL or an https URL. */
  src: string;
  /** Text size in px. */
  size: number;
  font: "display" | "body" | "mono";
  weight: number;
  align: "left" | "center" | "right";
  /** A hex colour; empty follows the theme. */
  color: string;
  /** Images and video: fill the box (cover) or show all of it (contain). */
  fit: "cover" | "contain";
  /** Images and video: what's in view when filling the box. */
  crop: Crop;
  /** Draw: an SVG path in a 0–1000 square stretched over the box (a pen stroke, a shape, an arrow). */
  path: string;
  /** Draw: line width in slide px. */
  stroke: number;
  /** Draw: fill colour, hex; empty for none. */
  fill: string;
};

/** Ready-made paths for draw elements, in the 0–1000 box. */
export const SHAPE_PATHS = {
  rect: "M0 0H1000V1000H0Z",
  ellipse: "M500 0A500 500 0 1 1 499.9 0Z",
  line: "M0 0L1000 1000",
  hline: "M0 500H1000",
  vline: "M500 0V1000",
  arrow: "M0 500H1000M760 180L1000 500L760 820",
} as const;
export type ShapeName = keyof typeof SHAPE_PATHS;
export type Chart = { type: ChartType; labels: string[]; values: number[]; prefix: string; suffix: string };
export type Row = { label: string; cells: string[]; us: boolean };
export type Table = { cols: string[]; rows: Row[] };

export type Slide = {
  id: string;
  kind: SlideKind;
  art: ArtId;
  eyebrow: string;
  /** Wrap words in *stars* for the accent colour; a newline breaks the line. */
  headline: string;
  body: string;
  items: Item[];
  list: string[];
  chart: Chart;
  table: Table;
  /** A data: URL or https URL. */
  image: string;
  imageCrop: Crop;
  /** Speaker notes: shown with N while presenting, never printed. */
  notes: string;
  /** Left out of the presentation and the PDF, kept in the deck. */
  skip: boolean;
  /** Free elements on top of the layout. */
  extras: Extra[];
};

export type DeckTokens = {
  fg: string;
  muted: string;
  accent: string;
  accentFg: string;
  ink: string;
  radius: number;
  headlineScale: number;
  headlineWeight: number;
  tracking: number;
  uppercase: boolean;
  italicAccent: boolean;
  accentStyle: AccentId;
  /** The art on the cover, statements and quotes. */
  artCover: ResolvedArt;
  /** The art on every other slide. */
  artBody: ResolvedArt;
  /** How dark the shade over full art is, 0..1. */
  shadeStrength: number;
  /** Radians the art's phase moves per slide, so it drifts as the deck advances. */
  drift: number;
  /** Slide numbers bottom-right. */
  numbers: boolean;
  /** Brand top-left and footer bottom-left on every slide but the cover. */
  chrome: boolean;
  /** Small section labels ("Problem", "Traction") over headlines. Off: the headline says it, and the slide reads calmer. */
  labels: boolean;
  /** Team photos dithered onto the palette. Screenshots stay sharp: they have to be read. */
  ditherPhotos: boolean;
};

export type Deck = {
  company: string;
  /** Inline SVG, an image URL/data URL, "" for the default pixel mark, or "none". */
  mark: string;
  /** e.g. "Pre-seed · November 2026". */
  round: string;
  contact: string;
  /** Bottom-left on every slide, e.g. "Confidential". */
  footer: string;
  fonts: { display: string; body: string; mono: string };
  tokens: DeckTokens;
  slides: Slide[];
  /** Appended after the generated stylesheet. */
  css: string;
};

export const DECK_TOKENS: DeckTokens = {
  fg: "#f4f7f8",
  muted: "#a3b3bd",
  accent: "#7fe7dc",
  accentFg: "#03142b",
  ink: "#03142b",
  radius: 4,
  headlineScale: 1,
  headlineWeight: 400,
  tracking: -0.02,
  uppercase: false,
  italicAccent: true,
  accentStyle: "color",
  artCover: "full",
  artBody: "strip",
  shadeStrength: 0.85,
  drift: 0.35,
  numbers: true,
  chrome: true,
  labels: false,
  ditherPhotos: true,
};

// ---- slides ----

const EMPTY_CHART: Chart = { type: "line", labels: [], values: [], prefix: "", suffix: "" };
const EMPTY_TABLE: Table = { cols: [], rows: [] };

let made = 0;
const newId = (): string => `s${Date.now().toString(36)}${(made++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

const item = (title: string, value = "", body = "", image = ""): Item => ({ title, value, body, image, crop: NO_CROP });

/** A slide of `kind`, with `patch` over empty fields. */
export function makeSlide(kind: SlideKind, patch: Partial<Slide> = {}): Slide {
  return cleanSlide({ kind, eyebrow: kind === "cover" ? "" : kindOf(kind).label, ...patch }, { ...BLANK, id: newId(), kind });
}

const BLANK: Slide = {
  id: "",
  kind: "statement",
  art: "auto",
  eyebrow: "",
  headline: "",
  body: "",
  items: [],
  list: [],
  chart: EMPTY_CHART,
  table: EMPTY_TABLE,
  image: "",
  notes: "",
  skip: false,
  imageCrop: NO_CROP,
  extras: [],
};

/* Starter slides for each kind: real-looking copy for a made-up company, so a
   new slide shows the shape it wants, with the guidance in the notes. */
const STARTERS: Record<SlideKind, Partial<Slide>> = {
  cover: { eyebrow: "", headline: "Close the books\nin *hours, not weeks*", body: "Studio is the autonomous close for mid-market finance teams." },
  statement: { headline: "Finance teams spend *a third of every month* reconciling", body: "Mid-market controllers still close in spreadsheets: 9 working days, every month." },
  points: {
    headline: "Three frictions, *every close*",
    items: [item("Bank feeds don't match the ledger", "9 days", "Median close at 200–2,000-person companies."), item("Every exception is an email thread", "41%", "Of close time goes to chasing context."), item("Audits find what the close missed", "1 in 4", "Mid-market audits with a material adjustment.")],
  },
  metric: {
    headline: "Pilots are *converting*",
    items: [item("Design partners", "14", "From a 60-company waitlist"), item("Paid pilots", "6", "$18k average"), item("Close time", "−72%", "Across live pilots")],
  },
  chart: {
    headline: "Revenue *tripled* in two quarters",
    body: "Net revenue retention 138%, no paid acquisition.",
    items: [item("ARR", "$1.2M", "Up from $380k in March")],
    chart: { type: "line", labels: ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"], values: [380e3, 440e3, 520e3, 640e3, 790e3, 980e3, 1.2e6], prefix: "$", suffix: "" },
  },
  market: {
    headline: "A *$4.8B* market we can count",
    body: "We start with NetSuite shops in the US and EU.",
    items: [
      item("Every mid-market company", "$4.8B", "120k companies × $40k ACV"),
      item("On a modern ERP", "$1.4B", "35k companies × $40k ACV"),
      item("Reachable by 2029", "$96M", "2,400 customers × $40k ACV"),
    ],
  },
  product: {
    headline: "Every transaction matched *before you look*",
    body: "Studio reads the bank, the ledger and the inbox, and closes what it can prove.",
    items: [item("Matches 94% on day one", "Trained on your history, not a template"), item("Explains every exception", "With the email thread that settles it")],
  },
  photo: {
    headline: "See the work *where it happens*",
    body: "A photograph from the team, the customer or the field. Add your image and its context.",
  },
  process: {
    headline: "From first question to *a working answer*",
    body: "A clear sequence, with a decision at each stage.",
    items: [
      item("Discover", "Week 1", "Meet the people doing the work and map the constraints."),
      item("Prototype", "Week 2", "Build the smallest version that tests the core idea."),
      item("Deliver", "Week 3", "Measure the result, document the decisions and hand it over."),
    ],
  },
  divider: { eyebrow: "02 · The approach", headline: "A different way\nto *do the work*", body: "The method, the decisions and what comes next." },
  compare: {
    headline: "Built for the close, *not bolted on*",
    table: {
      cols: ["Autonomous matching", "Explains exceptions", "Live in a week", "Mid-market price"],
      rows: [
        { label: "Studio", cells: ["yes", "yes", "yes", "yes"], us: true },
        { label: "BlackLine", cells: ["partial", "no", "no", "no"], us: false },
        { label: "FloQast", cells: ["no", "partial", "yes", "yes"], us: false },
        { label: "Spreadsheets", cells: ["no", "no", "yes", "yes"], us: false },
      ],
    },
  },
  team: {
    headline: "We closed the books *at scale* before",
    items: [
      item("Ada Moreno", "CEO", "Ran the close at a 3,000-person fintech. Took it from 11 days to 4."),
      item("Kenji Sato", "CTO", "Built ledger infrastructure at a payments company, 2B transactions a year."),
      item("Lena Fischer", "Head of Product", "Shipped the first reconciliation product at an ERP vendor."),
    ],
  },
  logos: {
    headline: "Design partners *across three countries*",
    items: ["Northwind", "Contoso", "Fabrikam", "Initech", "Globex", "Umbrella", "Hooli", "Vandelay"].map((n) => item(n)),
  },
  quote: { headline: "“We closed October in *two days*. I didn’t believe it until the auditors did.”", body: "Maya Chen, Controller at Northwind" },
  ask: {
    headline: "Raising *$2.5M* to reach $3M ARR",
    body: "SAFE · $15M post · $900k committed",
    items: [item("Engineering", "55%", "4 hires: ML, ledger, integrations"), item("Go-to-market", "30%", "2 AEs, partner channel"), item("Operations", "15%", "SOC 2, audit readiness")],
    list: ["$3M ARR in 18 months", "60 paying customers", "SOC 2 Type II"],
  },
};

const NOTES: Record<SlideKind, string> = {
  cover: "Say what you do in one sentence a stranger repeats correctly. Name the round.",
  statement: "One idea. The headline should still make the point if it is the only thing read.",
  points: "Specific, quantified, in the customer's words. Three beats four.",
  metric: "Pick the numbers you would bet the round on. Say where each comes from.",
  chart: "Show the curve, not a cumulative vanity line. Label the last point. Say what drives it.",
  market: "Bottom-up: buyers × price, math on the slide. Then say where you start.",
  product: "One frame, captioned like a headline. Live demo beats screenshots when you present.",
  photo: "Use a real image you have permission to share. The caption explains what to notice; the context gives place, date or credit.",
  process: "Keep the sequence concrete. Each step names an action, explains its outcome and optionally shows the work.",
  divider: "A pause between chapters. Keep the title short, and use the chapter label to orient the audience.",
  compare: "Criteria the buyer uses. Be honest: partial credit reads as credible.",
  team: "Founder–market fit: why you, why now. One proof line per person.",
  logos: "Only names you can stand behind. Group them: customers, partners, backers.",
  quote: "A named customer, describing the pain or the change. Not a testimonial.",
  ask: "Amount, instrument, what it buys: the milestones that make the next round easy.",
};

/** A new slide of `kind` with starter copy and guidance in its notes. */
export function starterSlide(kind: SlideKind): Slide {
  return makeSlide(kind, { ...STARTERS[kind], notes: NOTES[kind] });
}

// ---- recipe hygiene ----

const IMAGE = /^(data:image\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*(?:;base64,[a-z0-9+/=\s]+|,[^\s]+)|https?:\/\/\S+)$/i;
const image = (v: unknown, fallback: string): string => (typeof v === "string" && (v === "" || (v.length < 4_000_000 && IMAGE.test(v))) ? v : fallback);
const strs = (v: unknown, max: number, len: number, fallback: string[]): string[] =>
  Array.isArray(v) ? v.slice(0, max).map((x) => str(x, "", len)) : fallback;

/** `v` as a slide, every field checked, missing ones from `base`. */
export function cleanSlide(v: unknown, base: Slide = BLANK): Slide {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const c = (o.chart && typeof o.chart === "object" ? o.chart : {}) as Record<string, unknown>;
  const t = (o.table && typeof o.table === "object" ? o.table : {}) as Record<string, unknown>;
  const kind = oneOf(SLIDE_KINDS, o.kind, base.kind);
  return {
    id: str(o.id, base.id || newId(), 40) || newId(),
    kind,
    art: oneOf(ARTS, o.art, base.art),
    eyebrow: str(o.eyebrow, base.eyebrow, 80),
    headline: str(o.headline, base.headline, 240),
    body: str(o.body, base.body, 600),
    items: Array.isArray(o.items)
      ? o.items.slice(0, 12).map((x) => {
          const i = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
          return { title: str(i.title, "", 80), value: str(i.value, "", 24), body: str(i.body, "", 240), image: image(i.image, ""), crop: cleanCrop(i.crop) };
        })
      : base.items,
    list: strs(o.list, 6, 160, base.list),
    chart: {
      type: oneOf(CHART_TYPES, c.type, base.chart.type),
      labels: strs(c.labels, 24, 16, base.chart.labels),
      values: Array.isArray(c.values) ? c.values.slice(0, 24).map((n) => clamp(Number(n), -1e15, 1e15, 0)) : base.chart.values,
      prefix: str(c.prefix, base.chart.prefix, 4),
      suffix: str(c.suffix, base.chart.suffix, 6),
    },
    table: {
      cols: strs(t.cols, 6, 40, base.table.cols),
      rows: Array.isArray(t.rows)
        ? t.rows.slice(0, 8).map((x) => {
            const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
            return { label: str(r.label, "", 40), cells: strs(r.cells, 6, 40, []), us: r.us === true };
          })
        : base.table.rows,
    },
    image: image(o.image, base.image),
    imageCrop: o.imageCrop === undefined ? base.imageCrop : cleanCrop(o.imageCrop),
    notes: str(o.notes, base.notes, 2000),
    skip: typeof o.skip === "boolean" ? o.skip : base.skip,
    extras: Array.isArray(o.extras) ? o.extras.slice(0, 40).map((x) => cleanExtra(x)) : base.extras,
  };
}

export function cleanCrop(v: unknown): Crop {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { x: clamp(o.x, 0, 100, 50), y: clamp(o.y, 0, 100, 50), z: clamp(o.z, 1, 8, 1), s: clamp(o.s, 0, 900, 0) };
}

// Media can be big (a screen recording); the deck lives in IndexedDB, which takes it.
const MEDIA = /^(data:[a-z0-9.+-]+\/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*;base64,[a-z0-9+/=\s]+|https?:\/\/\S+)$/i;
// Every edit re-checks the whole deck; a video is checked once, not on every keystroke.
const checked = new Set<string>();
const media = (v: unknown, fallback: string): string => {
  if (typeof v !== "string") return fallback;
  if (v === "" || checked.has(v)) return v;
  if (v.length > 80_000_000 || !MEDIA.test(v)) return fallback;
  if (checked.size > 64) checked.clear();
  if (v.length > 4096) checked.add(v);
  return v;
};

export function newExtraId(): string {
  return `x${newId().slice(1)}`;
}

/** `v` as a free element, every field checked. */
export function cleanExtra(v: unknown, base?: Extra): Extra {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const type = EXTRA_TYPES.includes(o.type as ExtraType) ? (o.type as ExtraType) : (base?.type ?? "text");
  const b: Extra = base ?? { id: newExtraId(), type, x: 760, y: 440, w: type === "text" ? 640 : 480, h: type === "text" ? 0 : 270, text: "", src: "", size: 40, font: "body", weight: 500, align: "left", color: "", fit: type === "image" ? "contain" : "cover", crop: NO_CROP, path: "", stroke: 6, fill: "" };
  const shape = typeof o.shape === "string" && o.shape in SHAPE_PATHS ? SHAPE_PATHS[o.shape as ShapeName] : undefined;
  return {
    id: str(o.id, b.id, 40) || newExtraId(),
    type,
    x: clamp(Number(o.x ?? b.x), -1920, 3840, b.x),
    y: clamp(Number(o.y ?? b.y), -1080, 2160, b.y),
    w: clamp(Number(o.w ?? b.w), 24, 3840, b.w),
    h: clamp(Number(o.h ?? b.h), 0, 2160, b.h),
    text: str(o.text, b.text, 4000),
    src: media(o.src, b.src),
    size: clamp(Number(o.size ?? b.size), 8, 400, b.size),
    font: o.font === "display" || o.font === "body" || o.font === "mono" ? o.font : b.font,
    weight: clamp(Number(o.weight ?? b.weight), 100, 900, b.weight),
    align: o.align === "left" || o.align === "center" || o.align === "right" ? o.align : b.align,
    color: typeof o.color === "string" && (o.color === "" || HEX.test(o.color)) ? o.color : b.color,
    fit: o.fit === "cover" || o.fit === "contain" ? o.fit : b.fit,
    crop: o.crop === undefined ? b.crop : cleanCrop(o.crop),
    path: typeof o.path === "string" && o.path.length < 200_000 && /^[MLHVCSQTAZmlhvcsqtaz0-9 ,.eE+-]*$/.test(o.path) ? o.path : (shape ?? b.path),
    stroke: clamp(Number(o.stroke ?? b.stroke), 0, 120, b.stroke),
    fill: typeof o.fill === "string" && (o.fill === "" || HEX.test(o.fill)) ? o.fill : b.fill,
  };
}

/** Loose on purpose, for agents: missing item fields come out empty, a row without `us` isn't us. */
export type ExtraPatch = Partial<Omit<Extra, "crop">> & { crop?: Partial<Crop> };
export type SlidePatch = Partial<Omit<Slide, "chart" | "table" | "items" | "extras" | "imageCrop">> & {
  items?: (Partial<Omit<Item, "crop">> & { crop?: Partial<Crop> })[];
  imageCrop?: Partial<Crop>;
  /** Replaces the list; each element's missing fields are filled in. */
  extras?: ExtraPatch[];
  chart?: Partial<Chart>;
  table?: { cols?: string[]; rows?: (Omit<Row, "us"> & { us?: boolean })[] };
};

/** `patch` over `slide`; chart and table merge key by key. */
export function patchSlide(slide: Slide, patch: SlidePatch): Slide {
  return cleanSlide({ ...slide, ...patch, id: slide.id, chart: { ...slide.chart, ...patch.chart }, table: { ...slide.table, ...patch.table } }, slide);
}

export type DeckPatch = Partial<Omit<Deck, "tokens" | "fonts" | "slides">> & {
  tokens?: Partial<DeckTokens>;
  fonts?: Partial<Deck["fonts"]>;
  /** Replaces the whole list. */
  slides?: unknown[];
};

const RESOLVED = ARTS.filter((a) => a.id !== "auto");
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === "boolean" ? v : fallback);

/** `patch` over `base`, every field checked; tokens and fonts merge key by key. */
export function patchDeck(base: Deck, patch: DeckPatch): Deck {
  const t = { ...base.tokens, ...patch.tokens };
  const f = { ...base.fonts, ...patch.fonts };
  return {
    company: str(patch.company, base.company, 60),
    mark: typeof patch.mark === "string" && /^(?:data:image\/|https?:\/\/)/i.test(patch.mark) ? image(patch.mark, base.mark) : str(patch.mark, base.mark, 20000),
    round: str(patch.round, base.round, 80),
    contact: str(patch.contact, base.contact, 120),
    footer: str(patch.footer, base.footer, 80),
    fonts: { display: str(f.display, "Instrument Sans", 60), body: str(f.body, "Inter", 60), mono: str(f.mono, "Geist Mono", 60) },
    tokens: {
      fg: hex(t.fg, base.tokens.fg),
      muted: hex(t.muted, base.tokens.muted),
      accent: hex(t.accent, base.tokens.accent),
      accentFg: hex(t.accentFg, base.tokens.accentFg),
      ink: hex(t.ink, base.tokens.ink),
      radius: clamp(t.radius, 0, 40, base.tokens.radius),
      headlineScale: clamp(t.headlineScale, 0.5, 1.6, base.tokens.headlineScale),
      headlineWeight: clamp(t.headlineWeight, 100, 900, base.tokens.headlineWeight),
      tracking: clamp(t.tracking, -0.12, 0.3, base.tokens.tracking),
      uppercase: bool(t.uppercase, base.tokens.uppercase),
      italicAccent: bool(t.italicAccent, base.tokens.italicAccent),
      accentStyle: oneOf(ACCENTS, t.accentStyle, base.tokens.accentStyle),
      artCover: oneOf(RESOLVED, t.artCover, base.tokens.artCover),
      artBody: oneOf(RESOLVED, t.artBody, base.tokens.artBody),
      shadeStrength: clamp(t.shadeStrength, 0, 1, base.tokens.shadeStrength),
      drift: clamp(t.drift, 0, 2, base.tokens.drift),
      numbers: bool(t.numbers, base.tokens.numbers),
      chrome: bool(t.chrome, base.tokens.chrome),
      labels: bool(t.labels, base.tokens.labels),
      ditherPhotos: bool(t.ditherPhotos, base.tokens.ditherPhotos),
    },
    slides: Array.isArray(patch.slides) ? patch.slides.slice(0, 30).map((s) => cleanSlide(s)) : base.slides,
    css: str(patch.css, base.css, 40000),
  };
}

// ---- templates ----

/* Outlines of decks that raise, each slide with starter copy and the
   guidance for it in its notes. Applying one replaces the slides and keeps
   the company and the theme. */

type Outline = { kind: SlideKind; eyebrow: string; patch?: Partial<Slide>; notes?: string };

export type DeckTemplate = { id: string; name: string; hint: string; round: string; slides: Outline[] };

const statement = (eyebrow: string, headline: string, body: string, notes: string, list: string[] = []): Outline => ({
  kind: "statement",
  eyebrow,
  patch: { headline, body, list },
  notes,
});

/* Shared beats, reused across templates. Sources: YC (design, Demo Day),
   Sequoia's business plan outline, CRV's 2026 seed deck guide, Point Nine. */
const SOLUTION = statement(
  "Solution",
  "Studio closes the books *on its own*, and shows its work",
  "It matches bank, ledger and inbox, and leaves the controller only the exceptions it can't prove.",
  "The 'eureka', tied straight to the problem. A behaviour change, not a feature list.",
);
const WHY_NOW: Outline = {
  kind: "points",
  eyebrow: "Why now",
  patch: {
    headline: "Why this is possible *now*",
    items: [
      item("Bank data is open", "2024", "Open banking rules made transaction-level feeds standard."),
      item("Models read ledgers", "94%", "Matching accuracy on real books, up from 61% in 2023."),
      item("Cloud ERPs won the mid-market", "35k", "Companies on NetSuite, Sage Intacct or Business Central."),
    ],
  },
  notes: "Three named, checkable changes: a capability, a regulation, a cost curve. Not 'AI is changing everything'.",
};
const MOAT: Outline = {
  kind: "compare",
  eyebrow: "Competition",
  patch: {
    headline: "Built for the close, *not bolted on*",
    body: "A model provider can match transactions. It can't own the controller's workflow or 14 months of labelled exceptions.",
  },
  notes: "Criteria the buyer uses, honestly scored, and one sentence on why you win. In 2026, answer 'why won't a foundation lab ship this?': owned workflow, proprietary data, retention.",
};
const ASK = (amount: string, round: string, terms: string, miles: string[]): Outline => ({
  kind: "ask",
  eyebrow: "The ask",
  patch: { headline: `Raising *${amount}* ${round}`, body: terms, list: miles },
  notes: "One amount, three or four use-of-funds buckets, dated milestones that make the next round easy, and any commitments already in.",
});
const THANKS: Outline = {
  kind: "cover",
  eyebrow: "Thank you",
  patch: { headline: "Let's close the books\n*together*", body: "hello@studio.example · studio.example" },
  notes: "Contact, and the one line you want remembered.",
};

export const DECK_TEMPLATES: DeckTemplate[] = [
  {
    id: "pre-seed",
    round: "Pre-seed · raising $1.5M",
    name: "Pre-seed",
    hint: "10 slides and a close: raising on vision, team and first signal",
    slides: [
      { kind: "cover", eyebrow: "" },
      {
        kind: "points",
        eyebrow: "Problem",
        notes: "Name the buyer and quantify the cost in dollars or hours, in their words. Problem, team and first signal carry a pre-seed deck.",
      },
      WHY_NOW,
      SOLUTION,
      { kind: "product", eyebrow: "Product", notes: "Prototype or real screens, shown large and cropped, three callouts." },
      {
        kind: "metric",
        eyebrow: "Early signal",
        notes: "Whatever proves pull before revenue: LOIs, a waitlist, design partners, paid pilots, the first users coming back.",
      },
      { kind: "market", eyebrow: "Market" },
      MOAT,
      { kind: "team", eyebrow: "Team", notes: "Founder–market fit and who owns what. The team slide gets the most reading time of any slide: make every line a proof." },
      ASK("$1.5M", "to prove the close runs itself", "Pre-seed SAFE · $10M cap · $400k committed", ["10 paying customers by Q3 2027", "Every pilot closing in under 2 days", "Seed-ready by Q4 2027"]),
      THANKS,
    ],
  },
  {
    id: "seed",
    round: "Seed · raising $4M",
    name: "Seed",
    hint: "13 slides and a close: one curve, retention, unit economics after inference",
    slides: [
      { kind: "cover", eyebrow: "" },
      statement(
        "Summary",
        "*$1.2M ARR* in 7 months, closing the books for 38 finance teams",
        "Mid-market controllers close in 2 days instead of 9. Net revenue retention 138%.",
        "The whole deck in one slide: what you do and your strongest number. Some readers stop here.",
        ["38 customers, 0 churned", "82% gross margin after inference", "Burn multiple 1.2×"],
      ),
      { kind: "points", eyebrow: "Problem" },
      SOLUTION,
      WHY_NOW,
      { kind: "chart", eyebrow: "Traction", notes: "Actuals only, non-cumulative, labelled axes and the timeframe. Title it with the conclusion." },
      {
        kind: "chart",
        eyebrow: "Retention",
        patch: {
          headline: "Customers *expand* after the first close",
          body: "Net revenue retention by quarterly cohort.",
          items: [item("Net revenue retention", "138%", "Trailing 12 months")],
          chart: { type: "bar", labels: ["Q4 '25", "Q1 '26", "Q2 '26", "Q3 '26"], values: [112, 121, 131, 138], prefix: "", suffix: "%" },
        },
        notes: "Cohorts or usage depth. For AI-native products, pilot-to-production conversion and usage beat a young NRR number.",
      },
      {
        kind: "metric",
        eyebrow: "Business model",
        patch: {
          headline: "*$40k* a year, paid back in 7 months",
          items: [item("Average contract", "$40k", "Per entity, annual"), item("Gross margin", "82%", "After inference, up from 64%"), item("CAC payback", "7 mo", "Founder-led sales")],
        },
        notes: "One price, one number, unit economics. For AI products show gross margin after inference, and its trend.",
      },
      {
        kind: "points",
        eyebrow: "Go-to-market",
        patch: {
          headline: "Controllers *sell it to each other*",
          items: [
            item("Founder-led to first 40", "62%", "Of pipeline from customer referrals."),
            item("ERP partner channel", "3", "NetSuite partners reselling from Q1."),
            item("Audit firms", "2", "Mid-market auditors recommending Studio to clients."),
          ],
        },
        notes: "The channel that works today, with evidence, and the one you'll add with this round.",
      },
      { kind: "market", eyebrow: "Market" },
      MOAT,
      { kind: "team", eyebrow: "Team" },
      ASK("$4M", "to reach $5M ARR", "Seed · priced round · $1.5M committed", ["$5M ARR by Q4 2027", "120 customers, 2 ERP channels live", "SOC 2 Type II"]),
      THANKS,
    ],
  },
  {
    id: "demo-day",
    round: "Demo day · 2026",
    name: "Demo day",
    hint: "7 slides for a one-to-two-minute pitch: strongest point first, few words",
    slides: [
      { kind: "cover", eyebrow: "", patch: { body: "We close the books for mid-market finance teams." }, notes: "What you do, plainly, in one sentence." },
      { kind: "chart", eyebrow: "Traction", notes: "Lead with your strongest point. If it's traction, open with it." },
      statement("Problem", "Closing the books takes *9 days* a month", "", "About seven words a slide. Say the rest out loud."),
      { kind: "product", eyebrow: "Product", patch: { items: [] }, notes: "One simplified visual. No video, no live demo." },
      {
        kind: "market",
        eyebrow: "Market",
        patch: { items: [item("Bottom-up", "$4.8B", "120k companies × $40k a year")], body: "" },
        notes: "Price × number of customers. The method matters more than the number.",
      },
      { kind: "team", eyebrow: "Team", patch: { headline: "We ran the close *at scale*" } },
      statement(
        "Close",
        "Raising *$2M* · hello@studio.example",
        "",
        "Three things to remember, the ask and how to reach you.",
        ["$1.2M ARR in 7 months", "Close in 2 days, not 9", "Team that ran it at scale"],
      ),
    ],
  },
  {
    id: "eu-efficient",
    round: "Seed · Berlin · raising €3M",
    name: "EU capital-efficient",
    hint: "12 slides and a close for evidence-first rooms: unit economics, burn, runway",
    slides: [
      { kind: "cover", eyebrow: "" },
      { kind: "points", eyebrow: "Problem" },
      SOLUTION,
      WHY_NOW,
      { kind: "chart", eyebrow: "Traction", patch: { chart: { type: "line", labels: ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"], values: [380e3, 440e3, 520e3, 640e3, 790e3, 980e3, 1.2e6], prefix: "€", suffix: "" }, items: [item("ARR", "€1.2M", "Up from €380k in April")] } },
      {
        kind: "chart",
        eyebrow: "Unit economics",
        patch: {
          headline: "Margins *improve* as models get cheaper",
          body: "Gross margin after inference, by quarter. Payback 7 months.",
          items: [item("Gross margin", "82%", "After inference")],
          chart: { type: "bar", labels: ["Q4 '25", "Q1 '26", "Q2 '26", "Q3 '26"], values: [64, 71, 77, 82], prefix: "", suffix: "%" },
        },
        notes: "Rooms in 2026 watch the margin trend after compute more than its level.",
      },
      {
        kind: "metric",
        eyebrow: "Efficiency",
        patch: {
          headline: "Every euro *works*",
          items: [item("Burn multiple", "1.1×", "Net burn ÷ net new ARR"), item("ARR per FTE", "€150k", "8 people"), item("Runway", "26 mo", "With this round")],
        },
        notes: "Burn multiple under 1.5× reads as strong. ARR per FTE is now an explicit signal. Show the hiring plan behind the runway.",
      },
      {
        kind: "market",
        eyebrow: "Market",
        patch: {
          headline: "Win the *DACH mid-market*, then Europe",
          body: "EU-first wedge, then the US through ERP partners.",
          items: [item("Europe mid-market", "€2.9B", "72k companies × €40k"), item("DACH on cloud ERPs", "€380M", "9.5k companies × €40k"), item("Reachable by 2029", "€60M", "1,500 customers × €40k")],
        },
      },
      MOAT,
      { kind: "team", eyebrow: "Team" },
      {
        kind: "points",
        eyebrow: "Plan",
        patch: {
          headline: "Default alive in *24 months*",
          items: [item("Q2 2027", "01", "DACH partner channel live, 80 customers."), item("Q4 2027", "02", "€4M ARR, burn multiple under 1×."), item("Q2 2028", "03", "Cash-flow positive without a Series A.")],
        },
        notes: "Dated milestones, the runway behind them, and a credible path to profitability: the next round is an option, not a lifeline.",
      },
      ASK("€3M", "for 26 months of runway", "Seed · priced · €1M committed, lead open", ["€4M ARR by Q4 2027", "Burn multiple under 1×", "Default alive by Q2 2028"]),
      THANKS,
    ],
  },
];

/** The slides of `template`, with fresh ids. */
export function templateSlides(template: DeckTemplate): Slide[] {
  return template.slides.map((o) => makeSlide(o.kind, { ...STARTERS[o.kind], ...o.patch, eyebrow: o.patch?.eyebrow ?? o.eyebrow, notes: o.notes ?? NOTES[o.kind] }));
}

export const DECK_DEFAULTS: Deck = {
  company: "Studio",
  mark: "",
  round: "Pre-seed · raising $1.5M",
  contact: "hello@studio.example",
  footer: "Confidential",
  fonts: { display: "Instrument Sans", body: "Inter", mono: "Geist Mono" },
  tokens: DECK_TOKENS,
  slides: templateSlides(DECK_TEMPLATES[0] as DeckTemplate),
  css: "",
};

// ---- themes ----

/* Whole looks for a deck: a background preset, type and tokens. Applying one
   keeps the slides and the copy. `fromPalette` themes take their colours from
   the background, so they always sit on it. */

export type DeckTheme = {
  id: string;
  name: string;
  /** A background preset id (see PRESETS). */
  background: string;
  fromPalette?: boolean;
  fonts: Deck["fonts"];
  tokens: Partial<DeckTokens>;
};

export const DECK_THEMES: DeckTheme[] = [
  {
    id: "midnight-memo",
    name: "Midnight Memo",
    background: "deep-sea",
    fonts: { display: "Instrument Serif", body: "Inter", mono: "IBM Plex Mono" },
    tokens: DECK_TOKENS,
  },
  {
    id: "ink",
    name: "Ink",
    background: "ink-horizon",
    fonts: { display: "Geist", body: "Geist", mono: "Geist Mono" },
    tokens: {
      fg: "#ffffff",
      muted: "#a3a3a3",
      accent: "#ffffff",
      accentFg: "#000000",
      ink: "#000000",
      radius: 0,
      headlineScale: 1,
      headlineWeight: 600,
      tracking: -0.05,
      italicAccent: false,
      accentStyle: "outline",
      artCover: "full",
      artBody: "none",
      shadeStrength: 0.8,
    },
  },
  {
    id: "editorial",
    name: "Editorial",
    background: "soft-horizon",
    fonts: { display: "Instrument Sans", body: "Inter", mono: "Geist Mono" },
    tokens: {
      fg: "#f7f3ee",
      muted: "#b9b4c4",
      accent: "#f271de",
      accentFg: "#12071a",
      ink: "#050507",
      radius: 0,
      headlineWeight: 500,
      tracking: -0.045,
      italicAccent: false,
      accentStyle: "color",
      artCover: "full",
      artBody: "strip",
      shadeStrength: 0.8,
    },
  },
  {
    id: "signal",
    name: "Signal",
    background: "paper-folds",
    fonts: { display: "Sora", body: "Inter", mono: "JetBrains Mono" },
    tokens: {
      fg: "#f7f3ee",
      muted: "#b9b4c4",
      accent: "#f271de",
      accentFg: "#12071a",
      ink: "#050507",
      radius: 8,
      headlineScale: 0.92,
      headlineWeight: 700,
      tracking: -0.05,
      italicAccent: false,
      accentStyle: "gradient",
      artCover: "full",
      artBody: "right",
      shadeStrength: 0.75,
    },
  },
  {
    id: "aurora",
    name: "Aurora",
    background: "northern-lights",
    fromPalette: true,
    fonts: { display: "Bricolage Grotesque", body: "Inter", mono: "Geist Mono" },
    tokens: { radius: 12, headlineWeight: 700, tracking: -0.05, italicAccent: false, accentStyle: "color", artCover: "full", artBody: "strip", shadeStrength: 0.8 },
  },
  {
    id: "terminal",
    name: "Terminal",
    background: "terminal",
    fromPalette: true,
    fonts: { display: "JetBrains Mono", body: "Inter", mono: "JetBrains Mono" },
    tokens: { radius: 0, headlineScale: 0.82, headlineWeight: 700, tracking: -0.06, italicAccent: false, accentStyle: "color", artCover: "right", artBody: "strip", shadeStrength: 0.7 },
  },
  {
    id: "paper",
    name: "Paper",
    background: "paper",
    fonts: { display: "Fraunces", body: "Inter", mono: "IBM Plex Mono" },
    tokens: {
      fg: "#1f1611",
      muted: "#6b5747",
      accent: "#a0431f",
      accentFg: "#fff7ec",
      ink: "#f4ecdf",
      radius: 2,
      headlineScale: 1,
      headlineWeight: 500,
      tracking: -0.035,
      italicAccent: true,
      accentStyle: "color",
      artCover: "right",
      artBody: "strip",
      shadeStrength: 0.85,
    },
  },
  {
    id: "pop",
    name: "Pop",
    background: "halftone-pop",
    fonts: { display: "Syne", body: "Inter", mono: "Space Mono" },
    tokens: {
      fg: "#1b1b3a",
      muted: "#5b5b7a",
      accent: "#3a5bd9",
      accentFg: "#ffffff",
      ink: "#fff7fb",
      radius: 0,
      headlineScale: 0.95,
      headlineWeight: 800,
      tracking: -0.04,
      uppercase: false,
      italicAccent: false,
      accentStyle: "color",
      artCover: "full",
      artBody: "strip",
      shadeStrength: 0.88,
    },
  },
  {
    id: "sunset",
    name: "Sunset",
    background: "synth-sunset",
    fromPalette: true,
    fonts: { display: "Unbounded", body: "Inter", mono: "JetBrains Mono" },
    tokens: { radius: 24, headlineScale: 0.78, headlineWeight: 600, tracking: -0.04, italicAccent: false, accentStyle: "color", artCover: "full", artBody: "strip", shadeStrength: 0.85 },
  },
];

/** `theme`'s look over `current`'s slides and copy. `palette` is the theme background's. */
export function applyDeckTheme(current: Deck, theme: DeckTheme, palette: string[]): Deck {
  const tokens = { ...DECK_TOKENS, ...(theme.fromPalette ? tokensFromPalette(palette) : {}), ...theme.tokens };
  return patchDeck(current, { fonts: theme.fonts, tokens, css: "" });
}

/**
 * A fresh look over the same slides: type, colours from a background preset,
 * where the art shows. `backgrounds` are the preset ids to choose from, with
 * their palettes; dark ones only, since tokens from a palette assume dark.
 */
export function randomDeck(current: Deck, seed: number, backgrounds: { id: string; palette: string[] }[]): { deck: Deck; background: string | null } {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const dark = backgrounds.filter((b) => {
    const sorted = [...b.palette].filter((c) => HEX.test(c)).sort((a, z) => luminance(a) - luminance(z));
    return sorted[0] !== undefined && luminance(sorted[0]) < 0.05;
  });
  const bg = dark.length ? pick(dark) : null;
  // Pixel faces don't hold a paragraph; decks keep to type that reads.
  const type = pick(PAIRINGS.filter((p) => !["Press Start 2P", "Pixelify Sans"].includes(p.display)));
  const deck = patchDeck(current, {
    css: "",
    fonts: { display: type.display, body: type.body === "JetBrains Mono" ? "Inter" : type.body, mono: type.mono },
    tokens: {
      ...DECK_TOKENS,
      ...(bg ? tokensFromPalette(bg.palette) : {}),
      radius: pick([0, 2, 6, 12]),
      headlineScale: Math.min(1.1, (type.scale ?? 1) * (0.9 + r() * 0.15)),
      headlineWeight: type.weight,
      tracking: type.tracking,
      uppercase: Boolean(type.caps) && r() < 0.3,
      italicAccent: Boolean(type.serif) && r() < 0.7,
      accentStyle: pick(["color", "color", "outline", "gradient"] as const),
      artCover: pick(["full", "full", "right"] as const),
      artBody: pick(["strip", "strip", "none", "right"] as const),
      shadeStrength: 0.75 + r() * 0.15,
      drift: pick([0, 0.25, 0.35, 0.5]),
    },
  });
  return { deck, background: bg?.id ?? null };
}

// ---- markup ----

/** The art each slide shows, its own choice or the theme's. */
export function artOf(deck: Deck, slide: Slide): ResolvedArt {
  if (slide.art !== "auto") return slide.art;
  if (LOUD.includes(slide.kind)) return deck.tokens.artCover;
  // A side panel of art would squeeze a chart or a table into 60% of the slide: data keeps the full width.
  return deck.tokens.artBody === "right" ? "strip" : deck.tokens.artBody;
}

const isLight = (t: DeckTokens): boolean => luminance(t.ink) > 0.4;

/** 1234 → "1.2k", in the chart's units. */
function compact(n: number, c: Chart): string {
  const a = Math.abs(n);
  const [v, unit] = c.suffix ? [n, ""] : a >= 1e9 ? [n / 1e9, "B"] : a >= 1e6 ? [n / 1e6, "M"] : a >= 1e4 ? [n / 1e3, "k"] : [n, ""];
  const s = Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, "");
  return `${c.prefix}${s}${unit}${c.suffix}`;
}

/** "$4.8B" → 4.8e9, "35k" → 35000, "55%" → 55. */
export function amount(s: string): number {
  const m = /(-?[\d.,]+)\s*([kmbt])?/i.exec(s.replace(/,(?=\d{3})/g, ""));
  if (!m) return 0;
  const k = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[(m[2] ?? "").toLowerCase() as "k"] ?? 1;
  return (Number.parseFloat(m[1] ?? "0") || 0) * k;
}

/* Ordered-dither fills for charts and bars: the deck's own pixel grain, in
   vector so it stays sharp in a PDF. */
function patterns(id: string): string {
  const p = (name: string, cells: string): string =>
    `<pattern id="${id}-${name}" width="8" height="8" patternUnits="userSpaceOnUse">${cells}</pattern>`;
  const px = (x: number, y: number): string => `<rect x="${x}" y="${y}" width="4" height="4" fill="var(--accent)"/>`;
  return `<defs>${p("d25", px(0, 0))}${p("d50", px(0, 0) + px(4, 4))}${p("d75", px(0, 0) + px(4, 4) + px(4, 0))}</defs>`;
}

function chartSvg(c: Chart, id: string, w: number, h: number): string {
  const n = Math.min(c.labels.length || c.values.length, c.values.length);
  if (n === 0) return `<div class="nochart mono">Add values to draw the chart</div>`;
  const values = c.values.slice(0, n);
  const top = Math.max(...values, 0);
  const bottom = Math.min(...values, 0);
  // A round ceiling a little above the top, so the last point has headroom.
  const mag = 10 ** Math.floor(Math.log10(Math.max(1e-9, top - bottom)));
  const ceil = Math.ceil((top * 1.08) / (mag / 4)) * (mag / 4) || 1;
  const L = 8;
  const R = w - 8;
  const T = 56;
  const B = h - 52;
  const y = (v: number): number => B - ((v - bottom) / (ceil - bottom || 1)) * (B - T);
  const grid = [0.5, 1]
    .map((k) => {
      const v = bottom + (ceil - bottom) * k;
      return `<line x1="${L}" x2="${R}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${L}" y="${y(v) - 12}" class="yl">${esc(compact(v, c))}</text>`;
    })
    .join("");
  const base = `<line x1="${L}" x2="${R}" y1="${B}" y2="${B}" class="axis"/>`;
  const labels = (x: (i: number) => number): string =>
    values.map((_, i) => `<text x="${x(i)}" y="${h - 12}" class="xl" text-anchor="middle">${esc(c.labels[i] ?? "")}</text>`).join("");
  let marks: string;
  if (c.type === "bar") {
    const slot = (R - L) / n;
    const bw = Math.min(120, slot * 0.64);
    const x = (i: number): number => L + slot * (i + 0.5);
    marks =
      values
        .map((v, i) => {
          const last = i === n - 1;
          const fill = last ? "var(--accent)" : `url(#${id}-${i >= n - 3 ? "d75" : i >= n / 2 ? "d50" : "d25"})`;
          return `<rect x="${x(i) - bw / 2}" y="${Math.min(y(v), y(0))}" width="${bw}" height="${Math.abs(y(0) - y(v))}" fill="${fill}"/>`;
        })
        .join("") +
      `<text x="${x(n - 1)}" y="${y(values[n - 1] ?? 0) - 18}" class="vl" text-anchor="middle">${esc(compact(values[n - 1] ?? 0, c))}</text>` +
      labels(x);
  } else {
    const x = (i: number): number => (n === 1 ? (L + R) / 2 : L + 24 + ((R - L - 140) * i) / (n - 1));
    const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    const lx = x(n - 1);
    const ly = y(values[n - 1] ?? 0);
    marks =
      `<polygon points="${x(0)},${B} ${pts.join(" ")} ${lx},${B}" fill="url(#${id}-d25)"/>` +
      `<polyline points="${pts.join(" ")}" class="ln"/>` +
      values.map((v, i) => `<rect x="${x(i) - 6}" y="${y(v) - 6}" width="12" height="12" class="pt"/>`).join("") +
      `<rect x="${lx - 11}" y="${ly - 11}" width="22" height="22" fill="var(--accent)"/>` +
      `<text x="${lx + 24}" y="${ly + 12}" class="vl">${esc(compact(values[n - 1] ?? 0, c))}</text>` +
      labels(x);
  }
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" shape-rendering="crispEdges">${patterns(id)}${grid}${base}${marks}</svg>`;
}

/** A 5×5 mirrored pixel face from a name: someone without a photo still gets a portrait. */
function identicon(name: string): string {
  let h = 2166136261;
  for (const ch of name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const cells: string[] = [];
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 3; x++) {
      if (!((h >>> (y * 3 + x)) & 1)) continue;
      const fill = (h >>> (16 + ((y + x) % 8))) & 1 ? "var(--accent)" : "var(--fg)";
      cells.push(`<rect x="${x + 1}" y="${y + 1}" width="1" height="1" fill="${fill}"/>`);
      if (x < 2) cells.push(`<rect x="${5 - x}" y="${y + 1}" width="1" height="1" fill="${fill}"/>`);
    }
  return `<svg viewBox="0 0 7 7" class="face" aria-hidden="true" shape-rendering="crispEdges"><rect width="7" height="7" fill="color-mix(in srgb,var(--fg) 7%,var(--ink))"/>${cells.join("")}</svg>`;
}

/** The crop as styles on the image: the same point anchors the fit and the zoom, so panning is linear at any zoom. */
function cropCss(c: Crop): string {
  if (c.x === 50 && c.y === 50 && c.z === 1) return "";
  return `object-fit:cover;object-position:${c.x}% ${c.y}%;transform-origin:${c.x}% ${c.y}%;transform:scale(${c.z});`;
}

/** A photo, dithered onto the palette at runtime when the theme asks for it. */
function photo(src: string, alt: string, cls: string, aspect: number, cells: number, dither: boolean, crop: Crop = NO_CROP): string {
  const css = cropCss(crop);
  return `<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" draggable="false"${css ? ` style="${css}"` : ""} data-z="${crop.z}"${dither ? ` data-dither="${cells}" data-aspect="${aspect}"` : ""}>`;
}

/** Marks a frame in the editor: click to select, crop or replace the image in it. */
const box = (on: boolean, key: string): string => (on ? ` data-imgbox="${key}"` : "");

/** Dither densities for allocation and market bars, solid first. */
const FILLS = ["d100", "d75", "d50", "d25"] as const;

/** Cell glyphs for the competition table: yes, partial, no, or the text itself. */
function cell(v: string): string {
  const k = v.trim().toLowerCase();
  if (["yes", "y", "✓", "true", "full"].includes(k)) return `<i class="mk yes" title="Yes"></i>`;
  if (["partial", "some", "~", "half", "◐"].includes(k)) return `<i class="mk part" title="Partly"></i>`;
  if (["no", "n", "✗", "x", "false", "-", "—", ""].includes(k)) return `<i class="mk no" title="No"></i>`;
  return `<span>${esc(v)}</span>`;
}

const ed = (on: boolean, key: string): string => (on ? ` data-edit="${key}"` : "");

function head(s: Slide, tag: "h1" | "h2", e: boolean, extra = "", eyebrowKey = "eyebrow"): string {
  const eyebrow = s.eyebrow ? `<p class="eyebrow"><span class="pip"></span><span${ed(e, eyebrowKey)}>${esc(s.eyebrow)}</span></p>` : "";
  const h = s.headline ? `<${tag} class="hl"${ed(e, "headline")}>${headlineHtml(s.headline)}</${tag}>` : "";
  const body = s.body ? `<p class="lede"${ed(e, "body")}>${esc(s.body)}</p>` : "";
  return `<div class="head">${eyebrow}${h}${body}${extra}</div>`;
}

function itemsHtml(s: Slide, e: boolean, f: (it: Item, i: number, k: (field: keyof Item) => string) => string): string {
  return s.items.map((it, i) => f(it, i, (field) => ed(e, `item:${i}:${field}`))).join("");
}

function slideContent(deck: Deck, slide: Slide, at: number, e: boolean): string {
  const t = deck.tokens;
  // Chapter labels orient dividers even when ordinary section labels are hidden.
  const s = t.labels || slide.kind === "cover" || slide.kind === "divider" ? slide : { ...slide, eyebrow: "" };
  switch (s.kind) {
    case "cover": {
      const contact = deck.contact ? `<p class="contact mono"${ed(e, "contact")}>${esc(deck.contact)}</p>` : "";
      // The round stands in for an empty eyebrow, and edits there change the deck's round.
      const own = s.eyebrow ? s : { ...s, eyebrow: deck.round };
      return `<div class="main cover">${head(own, "h1", e, "", s.eyebrow ? "eyebrow" : "round")}${contact}</div>`;
    }
    case "statement": {
      const list = s.list.filter(Boolean).length
        ? `<ul class="proof">${s.list.map((x, i) => (x ? `<li><span class="pip"></span><span${ed(e, `list:${i}`)}>${esc(x)}</span></li>` : "")).join("")}</ul>`
        : "";
      return `<div class="main statement">${head(s, "h2", e)}${list}</div>`;
    }
    case "points":
      return `<div class="main stack">${head(s, "h2", e)}<div class="cards n${s.items.length}">${itemsHtml(
        s,
        e,
        (it, i, k) =>
          `<div class="card">${it.value ? `<span class="fig"${k("value")}>${esc(it.value)}</span>` : `<span class="num mono">${String(i + 1).padStart(2, "0")}</span>`}<h3${k("title")}>${esc(it.title)}</h3>${it.body ? `<p${k("body")}>${esc(it.body)}</p>` : ""}</div>`,
      )}</div></div>`;
    case "metric":
      return `<div class="main stack">${head(s, "h2", e)}<div class="metrics n${s.items.length}">${itemsHtml(
        s,
        e,
        (it, _i, k) =>
          `<div class="metric"><span class="big"${k("value")}>${esc(it.value)}</span><span class="lbl mono"${k("title")}>${esc(it.title)}</span>${it.body ? `<p${k("body")}>${esc(it.body)}</p>` : ""}</div>`,
      )}</div></div>`;
    case "chart": {
      const nums = itemsHtml(
        s,
        e,
        (it, _i, k) =>
          `<div class="metric"><span class="big"${k("value")}>${esc(it.value)}</span><span class="lbl mono"${k("title")}>${esc(it.title)}</span>${it.body ? `<p${k("body")}>${esc(it.body)}</p>` : ""}</div>`,
      );
      return `<div class="main split chartsplit">${head(s, "h2", e, nums ? `<div class="nums">${nums}</div>` : "")}<div class="plot">${chartSvg(s.chart, `c${at}`, 1000, 640)}</div></div>`;
    }
    case "market": {
      const max = Math.max(1, ...s.items.map((it) => amount(it.value)));
      return `<div class="main split">${head(s, "h2", e)}<div class="tiers">${itemsHtml(s, e, (it, i, k) => {
        // Markets span orders of magnitude: a soft root keeps the smallest tier visible.
        const w = Math.max(10, 100 * (amount(it.value) / max) ** 0.35);
        return `<div class="tier"><div class="tv"><span class="big"${k("value")}>${esc(it.value)}</span><span class="lbl mono"${k("title")}>${esc(it.title)}</span></div><div class="bar"><b class="${i === s.items.length - 1 ? "d100" : i ? "d50" : "d25"}" style="width:${w.toFixed(1)}%"></b></div>${it.body ? `<p class="math mono"${k("body")}>${esc(it.body)}</p>` : ""}</div>`;
      })}</div></div>`;
    }
    case "product": {
      const shot = s.image
        ? `<div class="shotbox"${box(e, "image")}>${photo(s.image, s.headline.replace(/\*/g, ""), "shot", 16 / 10, 0, false, s.imageCrop)}</div>`
        : `<div class="shot empty mono"${box(e, "image")}>Drop in a screenshot</div>`;
      const callouts = s.items.length
        ? `<ul class="callouts">${itemsHtml(s, e, (it, _i, k) => `<li><b${k("title")}>${esc(it.title)}</b>${it.body ? `<span${k("body")}>${esc(it.body)}</span>` : ""}</li>`)}</ul>`
        : "";
      return `<div class="main split product">${head(s, "h2", e, callouts)}<div class="window"><div class="bar3"><i></i><i></i><i></i></div>${shot}</div></div>`;
    }
    case "photo": {
      const frame = s.image
        ? photo(s.image, s.headline.replace(/\*/g, ""), "photo-image", 4 / 3, 0, false, s.imageCrop)
        : e ? '<span class="image-empty mono">Add a photograph</span>' : "";
      return `<div class="main photo-slide"><figure class="photo-frame"${box(e, "image")}>${frame}</figure><div class="photo-caption">${head(s, "h2", e)}</div></div>`;
    }
    case "process":
      return `<div class="main stack process">${head(s, "h2", e)}<ol class="process-steps n${s.items.length}">${itemsHtml(s, e, (it, i, k) => {
        const media = it.image || e
          ? `<div class="step-image"${box(e, `item:${i}`)}>${it.image ? photo(it.image, it.title, "step-photo", 16 / 9, 0, false, it.crop) : '<span class="image-empty mono">Add step image</span>'}</div>`
          : "";
        return `<li class="step"><div class="step-meta"><span class="step-number mono">${String(i + 1).padStart(2, "0")}</span>${it.value ? `<span class="step-time mono"${k("value")}>${esc(it.value)}</span>` : ""}</div>${media}<h3${k("title")}>${esc(it.title)}</h3>${it.body ? `<p${k("body")}>${esc(it.body)}</p>` : ""}</li>`;
      })}</ol></div>`;
    case "divider":
      return `<div class="main divider">${head(s, "h2", e)}</div>`;
    case "compare": {
      const cols = s.table.cols;
      const th = `<tr><th></th>${cols.map((c, i) => `<th class="mono"${ed(e, `col:${i}`)}>${esc(c)}</th>`).join("")}</tr>`;
      const rows = s.table.rows
        .map(
          (r, ri) =>
            `<tr${r.us ? ' class="us"' : ""}><td class="who"${ed(e, `row:${ri}:label`)}>${esc(r.label)}</td>${cols.map((_, ci) => `<td>${cell(r.cells[ci] ?? "")}</td>`).join("")}</tr>`,
        )
        .join("");
      return `<div class="main stack">${head(s, "h2", e)}<table class="matrix"><thead>${th}</thead><tbody>${rows}</tbody></table></div>`;
    }
    case "team":
      return `<div class="main stack">${head(s, "h2", e)}<div class="people n${s.items.length}">${itemsHtml(
        s,
        e,
        (it, i, k) =>
          `<div class="person"><div class="portrait"${box(e, `item:${i}`)}${it.crop.s ? ` style="width:${it.crop.s}px;height:${it.crop.s}px"` : ""}>${it.image ? photo(it.image, it.title, "face", 1, 72, t.ditherPhotos, it.crop) : identicon(it.title || "?")}</div><h3${k("title")}>${esc(it.title)}</h3><span class="role mono"${k("value")}>${esc(it.value)}</span>${it.body ? `<p${k("body")}>${esc(it.body)}</p>` : ""}</div>`,
      )}</div></div>`;
    case "logos":
      return `<div class="main stack">${head(s, "h2", e)}<div class="logos n${s.items.length}">${itemsHtml(s, e, (it, i, k) =>
        it.image ? `<div class="logo"${box(e, `item:${i}`)}><img src="${esc(it.image)}" alt="${esc(it.title)}" draggable="false"></div>` : `<div class="logo"><span${k("title")}>${esc(it.title)}</span></div>`,
      )}</div></div>`;
    case "quote": {
      const eyebrow = s.eyebrow ? `<p class="eyebrow"><span class="pip"></span><span${ed(e, "eyebrow")}>${esc(s.eyebrow)}</span></p>` : "";
      return `<div class="main quote">${eyebrow}<blockquote class="hl"${ed(e, "headline")}>${headlineHtml(s.headline)}</blockquote>${s.body ? `<p class="who mono"${ed(e, "body")}>${esc(s.body)}</p>` : ""}</div>`;
    }
    case "ask": {
      const total = s.items.reduce((a, it) => a + Math.max(0, amount(it.value)), 0) || 1;
      const segs = s.items
        .map((it, i) => `<b class="${FILLS[Math.min(i, 3)]}" style="flex:${Math.max(0, amount(it.value)) / total}"></b>`)
        .join("");
      const legend = itemsHtml(
        s,
        e,
        (it, i, k) =>
          `<div class="use"><i class="${FILLS[Math.min(i, 3)]}"></i><span class="big"${k("value")}>${esc(it.value)}</span><div><b${k("title")}>${esc(it.title)}</b>${it.body ? `<span${k("body")}>${esc(it.body)}</span>` : ""}</div></div>`,
      );
      const miles = s.list.filter(Boolean).length
        ? `<div class="miles"><span class="lbl mono">${esc(kindOf("ask").list?.label ?? "")}</span><ol>${s.list.map((x, i) => (x ? `<li><span${ed(e, `list:${i}`)}>${esc(x)}</span></li>` : "")).join("")}</ol></div>`
        : "";
      return `<div class="main split ask">${head(s, "h2", e, miles)}<div class="funds"><span class="lbl mono">Use of funds</span><div class="alloc">${segs}</div><div class="uses">${legend}</div></div></div>`;
    }
  }
}

function slideHtml(deck: Deck, s: Slide, at: number, n: number, opts: { editor: boolean; on: boolean; still: number; shift: string; live: boolean }): string {
  const t = deck.tokens;
  const art = artOf(deck, s);
  const e = opts.editor;
  const mark = deck.mark === "none" ? "" : deck.mark.trim().startsWith("<svg") ? deck.mark : image(deck.mark, "") ? `<img src="${esc(deck.mark)}" alt="" draggable="false">` : PIXEL_MARK;
  const cover = s.kind === "cover";
  const brand =
    (cover || t.chrome) && (deck.company || mark) ? `<span class="brand">${mark}<span${ed(e, "company")}>${esc(deck.company)}</span></span>` : "<span></span>";
  const foot = !cover && t.chrome && deck.footer ? `<span class="foot mono"${ed(e, "footer")}>${esc(deck.footer)}</span>` : "<span></span>";
  const num = t.numbers && !cover ? `<span class="num mono">${String(at + 1).padStart(2, "0")} / ${String(n).padStart(2, "0")}</span>` : "<span></span>";
  const notes = s.notes ? `<aside class="sn">${esc(s.notes)}</aside>` : "";
  return `<section class="slide k-${s.kind} a-${art}${opts.on ? " on" : ""}" data-i="${at}" data-s="${deck.slides.indexOf(s)}" data-shift="${opts.shift}" aria-label="Slide ${at + 1}">
<div class="still p${opts.still}"></div><div class="shade"></div><div class="veil"></div>
<div class="frame"><header class="top">${brand}</header>${slideContent(deck, s, at, e)}<footer class="bottom">${foot}${num}</footer></div>${s.extras.map((x) => extraHtml(x, e, opts.still >= 0 && !opts.live)).join("")}${notes}
</section>`;
}

/** A page's own URL as one that embeds: YouTube, Vimeo, Loom and Figma links turn into their players. */
export function embedUrl(url: string): string {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0`;
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;
  const loom = url.match(/loom\.com\/(?:share|embed)\/(\w+)/);
  if (loom) return `https://www.loom.com/embed/${loom[1]}`;
  if (/figma\.com\/(file|design|proto)\//.test(url)) return `https://www.figma.com/embed?embed_host=dither&url=${encodeURIComponent(url)}`;
  return url;
}

function bytes(n: number): string {
  return n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
}

/** A free element, placed in slide pixels. In the editor it carries its id, for picking, moving and typing. */
function extraHtml(x: Extra, editor: boolean, still: boolean): string {
  const frame = `left:${x.x}px;top:${x.y}px;width:${x.w}px;${x.h ? `height:${x.h}px;` : ""}`;
  const tag = editor ? ` data-x="${esc(x.id)}"` : "";
  const cls = `xel x-${x.type}`;
  switch (x.type) {
    case "text": {
      const font = `font:${x.weight} ${x.size}px/1.2 var(--${x.font});text-align:${x.align};${x.color ? `color:${x.color};` : ""}`;
      return `<div class="${cls}"${tag} style="${frame}${font}"><div class="xt"${editor ? ` data-edit="x:${esc(x.id)}"` : ""}>${headlineHtml(x.text) || "&nbsp;"}</div></div>`;
    }
    case "image":
      return `<div class="${cls}"${tag} style="${frame}"><div class="xc"><img src="${esc(x.src)}" alt="${esc(x.text)}" style="object-fit:${x.fit};${cropCss(x.crop)}" data-z="${x.crop.z}" draggable="false"></div></div>`;
    case "video":
      return `<div class="${cls}"${tag} style="${frame}"><div class="xc"><video src="${esc(x.src)}" style="object-fit:${x.fit};${cropCss(x.crop)}" data-z="${x.crop.z}" autoplay muted loop playsinline preload="auto"></video></div></div>`;
    case "embed": {
      // YouTube won't play in a page without a web address (a saved file, the present tab):
      // its poster, opening the video, works everywhere, the PDF included.
      const yt = x.src.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/)?.[1];
      if (yt) return `<div class="${cls}"${tag} style="${frame}"><a class="yt" href="https://youtu.be/${yt}" target="_blank" rel="noopener"><img src="https://i.ytimg.com/vi/${yt}/hqdefault.jpg" alt="${esc(x.text || "Video")}" draggable="false"><i></i></a></div>`;
      // Thumbnails have no network to spare: a still stand-in for the player.
      if (still) return `<div class="${cls}"${tag} style="${frame}"><div class="ph"><i></i><span>${esc(x.src.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] ?? "")}</span></div></div>`;
      return `<div class="${cls}"${tag} style="${frame}"><iframe src="${esc(embedUrl(x.src))}" title="${esc(x.text || "Embedded page")}" loading="lazy" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`;
    }
    case "draw":
      // Strokes keep their width however the box is stretched.
      return `<div class="${cls}"${tag} style="${frame}"><svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><path d="${esc(x.path)}" fill="${x.fill || "none"}" stroke="${x.stroke ? x.color || "var(--accent)" : "none"}" stroke-width="${x.stroke}" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;
    case "file": {
      const size = x.src.startsWith("data:") ? bytes((x.src.length - x.src.indexOf(",") - 1) * 0.75) : "";
      return `<div class="${cls}"${tag} style="${frame}"><a href="${esc(x.src)}" download="${esc(x.text || "file")}" target="_blank" rel="noopener"><svg class="xic" viewBox="0 0 8 10" aria-hidden="true" shape-rendering="crispEdges"><path fill="currentColor" d="M0 0h5v1H0zM0 1h1v9H0zM1 9h7v1H1zM7 3h1v6H7zM5 1h1v1H5zM6 2h1v1H6zM4 1h1v3h3v1H4z"/></svg><span><b>${esc(x.text || "File")}</b>${size ? `<small>${size}</small>` : ""}</span></a></div>`;
    }
  }
}

/* A 2×2 ordered-dither tile with `n` of its four cells filled, as an SVG data
   URL. Conic gradients would do in a browser, but print rasterises them at
   page size, one bitmap per slide; a tile repeats as a pattern, and stays small. */
function tile(colour: string, n: 1 | 2 | 3, cell: number): string {
  const at = [
    [0, 0],
    [1, 1],
    [1, 0],
  ].slice(0, n);
  const rects = at.map(([x, y]) => `<rect x='${(x ?? 0) * cell}' y='${(y ?? 0) * cell}' width='${cell}' height='${cell}' fill='${colour}'/>`).join("");
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${cell * 2}' height='${cell * 2}' shape-rendering='crispEdges'>${rects}</svg>`)}")`;
}

function styles(deck: Deck, stills: [number, string][]): string {
  const t = deck.tokens;
  const k = t.shadeStrength;
  const a = (x: number): string => `color-mix(in srgb,var(--ink) ${Math.round(Math.min(1, x * k) * 100)}%,transparent)`;
  const stillCss = stills.map(([i, src]) => `.still.p${i}{background-image:url("${src}")}`).join("\n");
  return `:root{color-scheme:${isLight(t) ? "light" : "dark"};--fg:${t.fg};--muted:${t.muted};--accent:${t.accent};--accent-fg:${t.accentFg};--ink:${t.ink};--line:color-mix(in srgb,var(--fg) 16%,transparent);--card:color-mix(in srgb,var(--fg) 5%,transparent);--radius:${t.radius}px;--hs:${t.headlineScale};--display:${fontStack(deck.fonts.display, "display")};--body:${fontStack(deck.fonts.body, "body")};--mono:${fontStack(deck.fonts.mono, "mono")}}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:var(--ink);overflow:hidden}
body{color:var(--fg);font:400 30px/1.45 var(--body);-webkit-font-smoothing:antialiased}
.stage{position:absolute;left:0;top:0;width:${DECK_W}px;height:${DECK_H}px;transform-origin:0 0;overflow:hidden;background:var(--ink)}
.live{position:absolute;inset:0}
/* Moving between slides: the new slide's art fades in over the old one's,
   which stays put underneath until it's covered, so the background never
   flashes; the words cross over quickly; the brand, footer and number sit
   at the same place on every slide, so they hold still. */
.slide{position:absolute;inset:0;z-index:0;visibility:hidden;transition:visibility 0s linear .5s}
.slide.on{z-index:1;visibility:visible;transition:none}
.slide.enter>.still,.slide.enter>.shade,.slide.enter>.veil{animation:art-in .45s ease both}
.main,.xel{transition:opacity .14s ease,translate .14s ease}
.slide:not(.on) .main,.slide:not(.on) .xel{opacity:0;translate:0 8px}
.slide.on .main,.slide.on .xel{transition:opacity .32s ease .1s,translate .42s cubic-bezier(.2,.7,.2,1) .1s}
.slide:not(.on) .top,.slide:not(.on) .bottom{visibility:hidden}
@keyframes art-in{from{opacity:0}}
html.boot .slide *{animation:none!important;transition:none!important}
@media (prefers-reduced-motion:reduce){.slide *{animation:none!important;transition:none!important}}
.still{position:absolute;inset:0;background:var(--ink) center/cover no-repeat;image-rendering:pixelated}
html.livebg .still{display:none}
.shade,.veil{position:absolute;pointer-events:none}
.shade{inset:0;display:none;background:linear-gradient(90deg,${a(1)} 0%,${a(0.82)} 38%,${a(0.3)} 75%,${a(0.15)} 100%),linear-gradient(0deg,${a(0.8)},transparent 45%)}
.veil{background:var(--ink)}
.veil::after{content:"";position:absolute;background:${tile(t.ink, 2, 6)} 0 0/12px 12px}
.a-full .shade{display:block}
.a-full .veil{display:none}
.a-right .veil{left:0;top:0;bottom:0;width:62%}
.a-right .veil::after{top:0;bottom:0;left:100%;width:24px}
.a-strip .veil{left:0;top:0;right:0;bottom:56px}
.a-strip .veil::after{left:0;right:0;top:100%;height:12px}
.a-none .veil{inset:0}
.a-none .veil::after{display:none}
.xel{position:absolute;z-index:3}
.xel img,.xel video,.xel iframe{display:block;width:100%;height:100%;border:0;border-radius:var(--radius)}
.x-image img{border-radius:0}
.xc{width:100%;height:100%;overflow:hidden;border-radius:var(--radius)}
.x-image .xc{border-radius:0}
.shotbox{overflow:hidden}
.x-embed .yt{position:relative;display:block;height:100%;overflow:hidden;border-radius:var(--radius);background:#000}
.x-embed .yt img{object-fit:cover;border-radius:0}
.x-embed .yt i{position:absolute;left:50%;top:50%;width:96px;height:68px;translate:-50% -50%;border-radius:18px;background:#f00}
.x-embed .yt i::after{content:"";position:absolute;left:38px;top:20px;border-left:26px solid #fff;border-top:14px solid transparent;border-bottom:14px solid transparent}
.x-embed .ph{display:grid;place-content:center;justify-items:center;gap:20px;height:100%;border-radius:var(--radius);background:var(--card);border:1px solid var(--line);color:var(--muted);font:500 22px/1 var(--mono)}
.x-embed .ph i{width:0;height:0;border-left:56px solid var(--accent);border-top:34px solid transparent;border-bottom:34px solid transparent}
.xt{overflow-wrap:anywhere}
.x-draw svg{display:block;width:100%;height:100%;overflow:visible}
.xt em{font-style:${deck.tokens.italicAccent ? "italic" : "normal"};color:var(--accent)}
.x-file a{display:flex;gap:20px;align-items:center;box-sizing:border-box;height:100%;min-height:96px;padding:20px 28px;border-radius:var(--radius);background:var(--card);border:1px solid var(--line);color:inherit;text-decoration:none;font:500 26px/1.25 var(--body)}
.x-file b{display:block;font-weight:600;overflow-wrap:anywhere}
.x-file small{display:block;margin-top:6px;color:var(--muted);font:500 18px/1 var(--mono)}
.xic{flex:none;width:40px;height:50px;color:var(--accent)}
.frame{position:absolute;inset:0;padding:64px 112px 88px;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:24px}
.a-right .frame{padding-right:calc(38% + 72px)}
.top,.bottom{display:flex;align-items:center;justify-content:space-between;gap:24px;min-height:40px}
.a-right .bottom .num{position:absolute;right:112px}
.brand{display:inline-flex;align-items:center;gap:14px;font:600 30px/1 var(--display);letter-spacing:-.02em}
.brand svg,.brand img{display:block;flex:none;width:32px;height:32px;object-fit:contain}
.mono{font-family:var(--mono)}
.foot,.num{font-size:18px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.main{min-height:0;display:flex;flex-direction:column;justify-content:center}
.eyebrow{display:inline-flex;align-items:center;gap:14px;margin:0 0 32px;font:500 20px/1 var(--mono);letter-spacing:.16em;text-transform:uppercase;color:var(--accent)}
.pip{flex-shrink:0;width:9px;height:9px;background:var(--accent)}
.hl{margin:0;font:${t.headlineWeight} calc(var(--hs) * 76px)/1.04 var(--display);letter-spacing:${t.tracking}em;text-wrap:balance${t.uppercase ? ";text-transform:uppercase" : ""}}
.hl em{font-style:${t.italicAccent ? "italic" : "normal"};${accentCss(t.accentStyle)}}
h1.hl{font-size:calc(var(--hs) * 150px);line-height:.98;max-width:15ch}
.statement h2.hl{font-size:calc(var(--hs) * 112px);line-height:1;max-width:17ch}
.lede{margin:32px 0 0;max-width:36ch;font-size:32px;line-height:1.45;color:color-mix(in srgb,var(--fg) 82%,var(--muted));text-wrap:pretty}
.cover{justify-content:flex-end;padding-bottom:12px}
.cover .lede{font-size:36px}
.contact{margin:48px 0 0;font-size:22px;letter-spacing:.06em;color:var(--muted)}
.proof{display:flex;gap:56px;margin:64px 0 0;padding:0;list-style:none}
.proof li{display:flex;align-items:baseline;gap:16px;max-width:15em;font-size:26px;line-height:1.4;color:var(--muted)}
.proof .pip{transform:translateY(-4px)}
/* The headline holds the top-left on every slide, so flipping through reads steady; what backs it sits centred below. */
.stack{justify-content:flex-start;padding-top:24px}
.stack>.head{margin-bottom:64px}
.stack>:last-child:not(.head){margin-block:auto}
.stack .lede{margin-top:20px}
.cards,.metrics,.people{display:grid;gap:56px;grid-template-columns:repeat(var(--n,3),minmax(0,1fr))}
.n1{--n:1}.n2{--n:2}.n3{--n:3}.n4{--n:4}.n5{--n:3}.n6{--n:3}
.card{padding-top:28px;border-top:2px solid var(--line)}
.card .num{display:block;margin-bottom:22px;font-size:22px;letter-spacing:.08em;color:var(--accent)}
.card .fig{display:block;margin-bottom:18px;font:${Math.max(400, t.headlineWeight)} calc(var(--hs) * 84px)/1 var(--display);letter-spacing:-.035em;color:var(--accent);font-variant-numeric:tabular-nums}
.card h3,.person h3{margin:0;font:600 36px/1.15 var(--body);letter-spacing:-.015em}
.card p,.person p,.metric p{margin:14px 0 0;font-size:25px;line-height:1.45;color:var(--muted)}
.metric{padding-left:32px;border-left:2px solid var(--line)}
.metric:first-child{border-left-color:var(--accent)}
.big{display:block;font:${Math.max(400, t.headlineWeight)} calc(var(--hs) * 132px)/1 var(--display);letter-spacing:-.04em;font-variant-numeric:tabular-nums}
.lbl{display:block;margin-top:18px;font-size:19px;letter-spacing:.14em;text-transform:uppercase;color:var(--fg)}
.split{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:96px;align-items:center}
.a-right .split{grid-template-columns:minmax(0,1fr);gap:48px;align-content:center}
.a-right .chart{max-height:420px}
.a-right .cards,.a-right .metrics,.a-right .people{gap:32px}
.chartsplit{grid-template-columns:minmax(0,.75fr) minmax(0,1.25fr)}
.nums{display:flex;gap:48px;margin-top:56px}
.nums .big{font-size:calc(var(--hs) * 112px);color:var(--accent)}
.plot{min-width:0}
.chart{display:block;width:100%;height:auto;overflow:visible}
.chart .g{stroke:var(--line);stroke-width:2;stroke-dasharray:4 8}
.chart .axis{stroke:color-mix(in srgb,var(--fg) 40%,transparent);stroke-width:2}
.chart .ln{fill:none;stroke:var(--accent);stroke-width:5;stroke-linejoin:miter}
.chart .pt{fill:var(--ink);stroke:var(--accent);stroke-width:3}
.chart text{font-family:var(--mono);fill:var(--muted)}
.chart .xl,.chart .yl{font-size:20px;letter-spacing:.06em}
.chart .vl{font-family:var(--display);font-size:56px;font-weight:${Math.max(400, t.headlineWeight)};fill:var(--fg);letter-spacing:-.03em}
.nochart{display:grid;place-items:center;height:400px;border:2px dashed var(--line);color:var(--muted);font-size:22px}
.tiers{display:flex;flex-direction:column;gap:44px}
.tv{display:flex;align-items:baseline;gap:28px}
.tier .big{font-size:calc(var(--hs) * 88px)}
.tier .lbl{margin:0;color:var(--muted)}
.tier .bar{height:28px;margin-top:16px;background:color-mix(in srgb,var(--fg) 6%,transparent)}
.tier .bar b{display:block;height:100%}
.math{margin:14px 0 0;font-size:21px;letter-spacing:.02em;color:var(--muted)}
.window{min-width:0;border:2px solid var(--line);border-radius:calc(var(--radius) * 2);overflow:hidden;background:color-mix(in srgb,var(--fg) 4%,var(--ink));box-shadow:0 40px 120px color-mix(in srgb,var(--ink) 70%,transparent)}
.bar3{display:flex;gap:10px;padding:16px 20px;border-bottom:2px solid var(--line)}
.bar3 i{width:12px;height:12px;background:var(--line)}
.shot{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;object-position:top left}
.shot.empty{display:grid;place-items:center;color:var(--muted);font-size:22px;background:${tile(mix(t.ink, t.fg, 0.06), 2, 8)} 0 0/16px 16px}
.photo-slide{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);align-items:center;gap:72px}
.photo-frame{position:relative;align-self:stretch;min-width:0;min-height:0;margin:0;overflow:hidden;border-radius:var(--radius);background:var(--card)}
.photo-image{display:block;width:100%;height:100%;object-fit:cover}
.photo-caption .hl{font-size:calc(var(--hs) * 68px)}
.photo-caption .lede{font-size:28px}
.image-empty{display:grid;place-items:center;min-height:100%;padding:24px;color:var(--muted);font-size:20px;text-align:center}
.a-right .photo-slide{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;gap:32px}
.a-right .photo-caption .hl{font-size:calc(var(--hs) * 56px)}
.a-right .photo-caption .lede{margin-top:18px;font-size:26px}
.process>.head{margin-bottom:40px}
.process .hl{font-size:calc(var(--hs) * 68px)}
.process .lede{margin-top:20px;font-size:28px;max-width:60ch}
.process-steps{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:36px 48px;margin:0;padding:0;list-style:none}
.process-steps .step{min-width:0;padding-top:18px;border-top:2px solid var(--line)}
.step-meta{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:22px;font-size:20px}
.step-number{color:var(--accent)}
.step-time{color:var(--muted);text-align:right}
.step h3{margin:0;font:600 34px/1.15 var(--body);letter-spacing:-.015em;overflow-wrap:anywhere}
.step p{margin:14px 0 0;font-size:25px;line-height:1.4;color:var(--muted)}
.step-image{height:160px;margin-bottom:22px;overflow:hidden;border-radius:var(--radius);background:var(--card)}
.step-photo{display:block;width:100%;height:100%;object-fit:cover}
.process-steps.n5,.process-steps.n6{gap:28px 40px}
.process-steps.n5 .step-meta,.process-steps.n6 .step-meta{margin-bottom:14px;font-size:18px}
.process-steps.n5 .step-image,.process-steps.n6 .step-image{height:88px;margin-bottom:14px}
.process-steps.n5 h3,.process-steps.n6 h3{font-size:28px}
.process-steps.n5 p,.process-steps.n6 p{margin-top:10px;font-size:21px}
.a-right .process-steps{gap:24px}
.a-right .step h3{font-size:28px}
.a-right .step p{font-size:22px}
.divider{justify-content:center}
.divider .head{padding-top:40px;border-top:2px solid var(--accent)}
.divider .eyebrow{margin-bottom:48px}
.divider .hl{max-width:18ch;font-size:calc(var(--hs) * 132px);line-height:1}
.divider .lede{margin-top:40px;max-width:46ch}
.callouts{margin:48px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:24px}
.callouts li{padding-left:24px;border-left:3px solid var(--accent)}
.callouts b{display:block;font-size:28px;font-weight:600}
.callouts span{display:block;margin-top:4px;font-size:24px;color:var(--muted)}
.matrix{width:100%;border-collapse:collapse;font-size:28px}
.matrix th{padding:0 16px 24px;font-size:19px;font-weight:500;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);text-align:center;vertical-align:bottom}
.matrix td{padding:22px 16px;border-top:2px solid var(--line);text-align:center}
.matrix td.who{text-align:left;font-weight:500;color:var(--muted)}
.matrix tr.us td{background:color-mix(in srgb,var(--accent) 12%,transparent)}
.matrix tr.us td.who{color:var(--fg);font-weight:700;box-shadow:inset 6px 0 0 var(--accent)}
.mk{display:inline-block;width:26px;height:26px;vertical-align:middle}
.mk.yes{background:var(--accent)}
.mk.part{background:${tile(t.accent, 2, 4)} 0 0/8px 8px;outline:2px solid var(--accent);outline-offset:-2px}
.mk.no{width:26px;height:4px;background:var(--line)}
.people{gap:56px}
.people.n4,.people.n5,.people.n6{gap:40px}
.portrait{width:200px;height:200px;margin-bottom:28px;border-radius:var(--radius);overflow:hidden;background:var(--card)}
.people.n4 .portrait{width:170px;height:170px}
.people.n5 .portrait,.people.n6 .portrait{width:120px;height:120px;margin-bottom:20px}
.people.n5 h3,.people.n6 h3{font-size:30px}
.people.n5 p,.people.n6 p{font-size:22px}
.portrait .face,.portrait canvas{display:block;width:100%;height:100%;object-fit:cover;image-rendering:pixelated}
.role{display:block;margin-top:10px;font-size:19px;letter-spacing:.12em;text-transform:uppercase;color:var(--accent)}
.logos{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2px;background:var(--line);border:2px solid var(--line)}
.logos.n1,.logos.n2,.logos.n3{grid-template-columns:repeat(3,minmax(0,1fr))}
.logos.n5,.logos.n6,.logos.n9{grid-template-columns:repeat(3,minmax(0,1fr))}
.logo{display:grid;place-items:center;height:180px;padding:24px;background:var(--ink);font:600 44px/1 var(--display);letter-spacing:-.03em;color:color-mix(in srgb,var(--fg) 80%,var(--muted))}
.logo img{max-width:70%;max-height:90px;object-fit:contain}
.quote{justify-content:center}
.quote blockquote{margin:0;max-width:22ch;font-size:calc(var(--hs) * 92px);line-height:1.08}
.quote .who{margin:48px 0 0;font-size:22px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.ask .hl{font-size:calc(var(--hs) * 96px)}
.funds .lbl,.miles .lbl{margin:0 0 22px;color:var(--muted)}
.alloc{display:flex;gap:6px;height:56px}
.alloc b{display:block;min-width:8px}
.uses{display:flex;flex-direction:column;gap:28px;margin-top:44px}
.use{display:grid;grid-template-columns:28px 180px minmax(0,1fr);gap:24px;align-items:baseline}
.use i{width:28px;height:28px;align-self:center}
.use .big{font-size:calc(var(--hs) * 64px)}
.use b{display:block;font-size:30px;font-weight:600}
.use span:not(.big){display:block;font-size:23px;color:var(--muted)}
.miles{margin-top:56px}
.miles ol{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:14px;counter-reset:m}
.miles li{display:flex;gap:18px;align-items:baseline;font-size:28px;counter-increment:m}
.miles li::before{content:counter(m,decimal-leading-zero);font:500 20px/1 var(--mono);color:var(--accent)}
.d100{background:var(--accent)}
.d75{background:${tile(t.accent, 3, 4)} 0 0/8px 8px}
.d50{background:${tile(t.accent, 2, 4)} 0 0/8px 8px}
.d25{background:${tile(t.accent, 1, 4)} 0 0/8px 8px}
.sn{display:none}
.hud{position:fixed;left:0;right:0;bottom:0;height:4px;z-index:5;background:color-mix(in srgb,var(--fg) 8%,transparent)}
.hud i{display:block;height:100%;width:0;background:var(--accent);transition:width .4s ease}
.cm{position:fixed;z-index:9;display:none;min-width:220px;padding:5px;border-radius:8px;background:color-mix(in srgb,var(--ink) 92%,var(--fg));color:var(--fg);box-shadow:0 12px 32px #0008,0 0 0 1px var(--line);font:500 14px/1 var(--body)}
.cm.open{display:block}
.cm button{all:unset;box-sizing:border-box;display:flex;justify-content:space-between;gap:24px;width:100%;padding:8px 10px;border-radius:5px;cursor:default}
.cm button:hover,.cm button:focus{background:color-mix(in srgb,var(--fg) 10%,transparent)}
.cm kbd{font:500 12px/1 var(--mono);color:var(--muted)}
.cm i{display:block;height:1px;margin:4px 6px;background:var(--line)}
.help{position:fixed;left:50%;bottom:22px;z-index:5;translate:-50% 0;padding:10px 16px;border-radius:6px;background:color-mix(in srgb,var(--ink) 85%,transparent);color:var(--muted);font:500 13px/1 var(--mono);letter-spacing:.06em;transition:opacity .6s}
.help.gone{opacity:0;pointer-events:none}
.notes{position:fixed;left:24px;right:24px;bottom:24px;z-index:6;display:none;max-height:40vh;overflow:auto;padding:20px 24px;border-radius:10px;background:color-mix(in srgb,var(--ink) 92%,transparent);border:1px solid var(--line);color:var(--fg);font:400 18px/1.5 var(--body);white-space:pre-wrap}
.notes.open{display:block}
${stillCss}
@page{size:${DECK_W}px ${DECK_H}px;margin:0}
@media print{
html,body{height:auto;overflow:visible}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact;animation:none!important;transition:none!important;text-shadow:none!important}
/* PDF engines flatten blurred shadows and clipped gradients into boxes: print them plain. */
.hl em{color:var(--accent)!important;background:none!important;-webkit-text-fill-color:currentColor}
.stage{position:static;transform:none!important;width:${DECK_W}px;height:auto;overflow:visible}
.live,.hud,.help,.notes,.cm{display:none!important}
html.livebg .still{display:block}
.slide .main,.slide .xel,.slide .top,.slide .bottom{opacity:1!important;visibility:visible!important;translate:none!important}
.slide{position:relative;opacity:1;visibility:visible;width:${DECK_W}px;height:${DECK_H}px;overflow:hidden;break-after:page;page-break-after:always}
.slide:last-child{break-after:auto;page-break-after:auto}
}`;
}

/* Presenting: fit the 1920×1080 stage to the window, step with the keys,
   a click or a swipe, and ease the art's phase from slide to slide. */
/* Easing the live art's phase to a slide's place in the drift: one frame
   loop at a time, however fast the keys come. */
const DRIFT = `var cv=document.querySelector(".live canvas"),sh=cv?+cv.dataset.shift||0:0,from=sh,to=sh,t0=0,run=0;
var calm=matchMedia("(prefers-reduced-motion: reduce)").matches;
function ease(now){var k=Math.min(1,(now-t0)/900);k=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;sh=from+(to-from)*k;cv.dataset.shift=sh.toFixed(4);if(k<1)requestAnimationFrame(ease);else run=0}
function drift(v,now){if(!cv)return;from=sh;to=v;t0=performance.now();if(calm||now){sh=to;cv.dataset.shift=sh.toFixed(4);return}if(!run){run=1;requestAnimationFrame(ease)}}`;

const PRESENT_RUNTIME = `(function(){
var C=__CFG__,stage=document.querySelector(".stage"),S=[].slice.call(document.querySelectorAll(".slide")),n=S.length,i=0;
var bar=document.querySelector(".hud i"),help=document.querySelector(".help"),notes=document.querySelector(".notes"),root=document.documentElement;
${DRIFT}
function fit(){var k=Math.min(innerWidth/C.w,innerHeight/C.h);stage.style.transform="translate("+(innerWidth-C.w*k)/2+"px,"+(innerHeight-C.h*k)/2+"px) scale("+k+")"}
addEventListener("resize",fit);fit();
/* In the desktop app's Present window the shell owns fullscreen and closing; the page asks by navigating. */
var app=location.search.indexOf("app")>=0;
function full(){if(app)location.href="/__fullscreen";else if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(function(){})}
function enter(el){el.classList.remove("enter");void el.offsetWidth;el.classList.add("enter");setTimeout(function(){el.classList.remove("enter")},500)}
function show(j){j=Math.max(0,Math.min(n-1,j));if(j===i&&S[i].classList.contains("on"))return;S[i].classList.remove("on");i=j;S[i].classList.add("on");if(!root.classList.contains("boot"))enter(S[i]);
if(bar)bar.style.width=(n>1?i/(n-1)*100:100)+"%";history.replaceState(null,"","#"+(i+1));
var sn=S[i].querySelector(".sn");notes.textContent=sn?sn.textContent:"(no notes)";
drift(i*C.drift)}
root.classList.add("boot");var start=parseInt(location.hash.slice(1),10);show(start>0?start-1:0);
requestAnimationFrame(function(){requestAnimationFrame(function(){root.classList.remove("boot")})});
addEventListener("keydown",function(e){if(e.metaKey||e.ctrlKey||e.altKey)return;var k=e.key;
if(cm.classList.contains("open")){if(k==="Escape"){closeCm();return}if(k==="ArrowDown"||k==="ArrowUp"){e.preventDefault();var bs=[].slice.call(cm.querySelectorAll("button")),j=bs.indexOf(document.activeElement);bs[(j+(k==="ArrowDown"?1:-1)+bs.length)%bs.length].focus()}return}
if(k==="ArrowRight"||k==="PageDown"||k===" "||k==="Enter"||k==="ArrowDown"){e.preventDefault();show(i+1)}
else if(k==="ArrowLeft"||k==="PageUp"||k==="Backspace"||k==="ArrowUp"){e.preventDefault();show(i-1)}
else if(k==="Home")show(0);else if(k==="End")show(n-1);
else if(k==="f")full();
else if(k==="Escape"&&app)location.href="/__close";
else if(k==="n")notes.classList.toggle("open")});
var cm=document.createElement("div");cm.className="cm";cm.setAttribute("role","menu");document.body.append(cm);
var acts=[["Next","→",function(){show(i+1)}],["Previous","←",function(){show(i-1)}],["First slide","Home",function(){show(0)}],["Last slide","End",function(){show(n-1)}],0,
["Fullscreen","F",full],
["Speaker notes","N",function(){notes.classList.toggle("open")}],0,["Save as PDF…","⌘P",function(){print()}]];
acts.forEach(function(a){if(!a){var s=document.createElement("i");cm.append(s);return}var b=document.createElement("button");b.setAttribute("role","menuitem");b.innerHTML="<span></span><kbd></kbd>";b.firstChild.textContent=a[0];b.lastChild.textContent=a[1];b.onclick=function(e){e.stopPropagation();cm.classList.remove("open");a[2]()};cm.append(b)});
function closeCm(){cm.classList.remove("open")}
addEventListener("contextmenu",function(e){e.preventDefault();cm.classList.add("open");var w=cm.offsetWidth,h=cm.offsetHeight;cm.style.left=Math.min(e.clientX,innerWidth-w-8)+"px";cm.style.top=Math.min(e.clientY,innerHeight-h-8)+"px";cm.querySelector("button").focus()});
addEventListener("pointerdown",function(e){if(!e.target.closest(".cm"))closeCm()},true);addEventListener("blur",closeCm);
addEventListener("click",function(e){if(e.button!==0||e.target.closest("a,.notes,.cm"))return;if(cm.classList.contains("open")){closeCm();return}show(e.clientX>innerWidth/3?i+1:i-1)});
var tx=null;addEventListener("touchstart",function(e){tx=e.touches[0].clientX},{passive:true});
addEventListener("touchend",function(e){if(tx===null)return;var d=e.changedTouches[0].clientX-tx;if(Math.abs(d)>40)show(d<0?i+1:i-1);tx=null});
setTimeout(function(){help.classList.add("gone")},3500);
if(location.search.indexOf("print")>=0||location.hash==="#print"){var go=function(){setTimeout(function(){print()},700)};(document.fonts?document.fonts.ready:Promise.resolve()).then(go)}
})();`;

/* Photos dithered onto the palette: a few dozen cells across, ordered
   (Bayer 4×4) thresholds between the ramp's steps, contrast stretched first
   so a dim photo still uses the whole ramp. Data URLs only: a cross-origin
   image can't be read back, so it stays as it is. */
const PHOTO_RUNTIME = `(function(){
var R=__RAMP__,B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
function go(im){var a=+im.dataset.aspect||1,w=+im.dataset.dither||72,h=Math.max(1,Math.round(w/a)),W=im.naturalWidth,H=im.naturalHeight;if(!W||!H)return;
var cv=document.createElement("canvas");cv.width=w;cv.height=h;var g=cv.getContext("2d"),ia=W/H,sw,sh,sx,sy;
var cs=im.style.objectPosition.split(" "),px=(parseFloat(cs[0])||50)/100,py=(parseFloat(cs[1])||50)/100;
if(ia>a){sh=H;sw=H*a;sx=(W-sw)*px;sy=0}else{sw=W;sh=W/a;sx=0;sy=(H-sh)*py}
g.drawImage(im,sx,sy,sw,sh,0,0,w,h);var d;try{d=g.getImageData(0,0,w,h)}catch(e){return}
var p=d.data,L=new Float32Array(w*h),lo=1,hi=0,n=R.length,j,v;
for(j=0;j<w*h;j++){v=(.2126*p[j*4]+.7152*p[j*4+1]+.0722*p[j*4+2])/255;L[j]=v;if(v<lo)lo=v;if(v>hi)hi=v}
for(j=0;j<w*h;j++){var x=j%w,y=(j/w)|0;v=(L[j]-lo)/((hi-lo)||1);var s=Math.max(0,Math.min(n-1,Math.floor(v*(n-1)+B[(x&3)+(y&3)*4]/16))),c=R[s];p[j*4]=c[0];p[j*4+1]=c[1];p[j*4+2]=c[2];p[j*4+3]=255}
g.putImageData(d,0,0);cv.className=im.className;cv.style.cssText=im.style.cssText;cv.dataset.z=im.dataset.z||"1";cv.setAttribute("role","img");cv.setAttribute("aria-label",im.alt);im.replaceWith(cv)}
[].forEach.call(document.querySelectorAll("img[data-dither]"),function(im){if(im.complete)go(im);else im.addEventListener("load",function(){go(im)})})})();`;

/* Only in the app's preview: double-click text to edit it in place. The
   slide tells the app what changed, through postMessage; the app owns the
   recipe and rebuilds.
     { dither: "deck", slide, key, value }   key: headline, body, item:i:title, list:i, col:i, row:r:label, company… */
const EDITOR_CSS = `:root{--ui:1}
[data-edit]{cursor:text;transition:outline-color .15s;outline:calc(2px*var(--ui)) dashed transparent;outline-offset:calc(6px*var(--ui))}
[data-edit]:hover{outline-color:color-mix(in srgb,var(--accent) 70%,transparent)}
[data-edit][contenteditable]{outline:calc(2px*var(--ui)) solid var(--accent);animation:none!important;cursor:text}
[data-x]{cursor:move;user-select:none;-webkit-user-select:none;outline:calc(1.5px*var(--ui)) solid transparent;outline-offset:calc(3px*var(--ui))}
[data-x]:hover{outline-color:color-mix(in srgb,var(--accent) 60%,transparent)}
[data-x] .xt{cursor:inherit;outline:none!important}
[data-x] iframe,[data-x] video,[data-x] a{pointer-events:none}
.sel{outline:calc(2px*var(--ui)) solid var(--accent)!important}
[data-imgbox]{cursor:pointer;outline:calc(1.5px*var(--ui)) solid transparent;outline-offset:calc(3px*var(--ui))}
[data-imgbox]:hover{outline-color:color-mix(in srgb,var(--accent) 60%,transparent)}
html.cropping,html.cropping *{cursor:grab!important}
html.cropping .sel{outline-style:dashed!important}
.ed-grip{position:absolute;right:calc(-8px*var(--ui));bottom:calc(-8px*var(--ui));width:calc(16px*var(--ui));height:calc(16px*var(--ui));box-sizing:border-box;background:var(--accent);border:calc(3px*var(--ui)) solid var(--ink);cursor:nwse-resize}
.ed-bar{position:fixed;z-index:99;display:none;transform:scale(var(--ui));transform-origin:0 0;gap:2px;padding:3px;border-radius:7px;background:#0b0b0d;box-shadow:0 4px 16px #0008;font:500 12px/1 ui-monospace,Menlo,monospace}
.ed-bar.on{display:flex}
.ed-bar button{all:unset;padding:6px 8px;border-radius:4px;color:#e8e8ec;cursor:pointer;white-space:nowrap}
.ed-bar button:hover{background:#2a2a30}
.ed-bar button.on{background:#2a2a30;color:#fff}
.ed-guide{position:fixed;z-index:98;display:none;background:#ff2bd6;pointer-events:none}
.ed-guide.x{top:0;bottom:0;width:calc(1px*var(--ui))}
.ed-guide.y{left:0;right:0;height:calc(1px*var(--ui))}
.ed-tools{position:fixed;left:calc(16px*var(--ui));bottom:calc(16px*var(--ui));z-index:99;display:flex;gap:2px;padding:4px;transform:scale(var(--ui));transform-origin:0 100%;border-radius:9px;background:#0b0b0d;box-shadow:0 4px 18px #0009;font:500 12px/1 ui-monospace,Menlo,monospace}
.ed-tools button{all:unset;display:grid;place-items:center;min-width:30px;height:30px;padding:0 7px;border-radius:6px;color:#c9c9d0;cursor:pointer;white-space:nowrap;box-sizing:border-box}
.ed-tools button:hover{background:#25252b;color:#fff}
.ed-tools button.on{background:#3a3a44;color:#fff}
.ed-tools i{width:1px;margin:4px 3px;background:#333}
.ed-tools .sw{width:16px;height:16px;min-width:0;padding:0;border-radius:50%;box-shadow:0 0 0 2px #0b0b0d,0 0 0 3px #888}
.ed-draw{position:fixed;inset:0;z-index:97;width:100%;height:100%;pointer-events:none;overflow:visible}
html.drawing,html.drawing *{cursor:crosshair!important}
html.texting,html.texting *{cursor:text!important}
html.dragging .stage::after{content:"Drop it anywhere on the slide";position:absolute;inset:24px;z-index:50;display:grid;place-items:center;border:calc(3px*var(--ui)) dashed var(--accent);border-radius:16px;background:color-mix(in srgb,var(--ink) 60%,transparent);color:var(--fg);font:600 56px/1 var(--body);pointer-events:none}`;

/* In the app's preview: the slide is a canvas to work on.
     click            select (a free element or any text); the bar above it has its tools
     drag             move a free element; its corner resizes (Shift frees the ratio, Alt skips snapping)
     double-click     type into text; on empty space, start a new text box there
     Delete           remove the selection (layout text is cleared, a card or row goes)
     Enter / Esc      type into the selection / let go of it
     arrows           nudge the selection (Shift: 10px); with nothing selected, change slides
     T                a new text box where the pointer is
     ⌘D / ⌘Z          duplicate / undo
     drop or paste    images, video, links, text, any file: placed where it lands
   The app owns the recipe and rebuilds; the page tells it what happened. */
const EDITOR_RUNTIME = `(function(){
var editing=null,S=[].slice.call(document.querySelectorAll(".slide")),cur=document.querySelector(".slide.on"),sel=null,act=null,last={x:860,y:500},root=document.documentElement;
${DRIFT}
function send(m){parent.postMessage(m,"*")}
/* While hands are on the page (typing, dragging, drawing), the app holds back a rebuilt one. */
function busy(b){send({dither:"deck-busy",on:b})}
function op(m){m.dither="deck-op";m.slide=+cur.dataset.s;send(m)}
function isX(el){return !!(el&&el.hasAttribute("data-x"))}
var bar=document.createElement("div");bar.className="ed-bar";var grip=document.createElement("i");grip.className="ed-grip";
var gx=document.createElement("b"),gy=document.createElement("b");gx.className="ed-guide x";gy.className="ed-guide y";document.body.append(bar,gx,gy);
var TOOLS={text:[["smaller","A−"],["bigger","A+"],["bold","B"],["align","Align"],["font","Font"],["color","Colour"],["dup","Copy"],["del","✕"]],
image:[["crop","Crop"],["replace","Replace"],["fit","Fit"],["dup","Copy"],["del","✕"]],video:[["crop","Crop"],["replace","Replace"],["fit","Fit"],["dup","Copy"],["del","✕"]],embed:[["dup","Copy"],["del","✕"]],file:[["dup","Copy"],["del","✕"]],
draw:[["color","Colour"],["thinner","−"],["thicker","+"],["fill","Fill"],["dup","Copy"],["back","Back"],["del","✕"]]};
function isBox(el){return !!(el&&el.hasAttribute("data-imgbox"))}
function hasPic(el){return !!el.querySelector("img,canvas,video")}
function tools(){if(!sel||act&&act.moved||editing){bar.classList.remove("on");return}
var list=cropping?[["zoomout","−"],["zoomin","+"],["reset","Reset"],["done","Done"]]:isX(sel)?TOOLS[sel.className.match(/x-(\\w+)/)[1]]||[]:
isBox(sel)?(sel.classList.contains("logo")?[["replace","Replace"],["del","Remove"]]:hasPic(sel)?[["crop","Crop"],["replace","Replace"],["del","Remove"]]:[["replace","Add photo"]]):[["del","Clear"]];
bar.innerHTML="";list.forEach(function(t){var b=document.createElement("button");b.type="button";b.dataset.a=t[0];b.textContent=t[1];bar.append(b)});
bar.classList.add("on");var r=sel.getBoundingClientRect(),k=parseFloat(getComputedStyle(root).getPropertyValue("--ui"))||1,h=bar.offsetHeight*k,w=bar.offsetWidth*k;
var top=r.top-h-10*k;if(top<4)top=r.bottom+10*k;bar.style.left=Math.max(4,Math.min(innerWidth-w-4,r.left))+"px";bar.style.top=Math.min(innerHeight-h-4,top)+"px"}
function placeGrip(){var r=sel.getBoundingClientRect(),k=parseFloat(getComputedStyle(root).getPropertyValue("--ui"))||1;grip.style.cssText="position:fixed;right:auto;bottom:auto;z-index:98;left:"+(r.right-8*k)+"px;top:"+(r.bottom-8*k)+"px"}
function select(el,quiet){if(sel&&sel!==el){sel.classList.remove("sel");grip.remove();grip.removeAttribute("style")}sel=el;if(el){el.classList.add("sel");if(isX(el))el.append(grip);
/* A portrait clips what's inside it, so its handle sits on the page. */
else if(el.classList.contains("portrait")){document.body.append(grip);placeGrip()}}
if(!quiet)send({dither:"deck-op",op:"select",slide:+cur.dataset.s,id:isX(el)?el.dataset.x:""});tools()}
function remove(){if(!sel)return;if(isX(sel))op({op:"remove",id:sel.dataset.x});else if(isBox(sel))op({op:"clear",key:"img:"+sel.dataset.imgbox});else op({op:"clear",key:sel.dataset.edit});sel.style.visibility="hidden";select(null,true)}
function serial(el){var out="";el.childNodes.forEach(function(n){if(n.nodeType===3)out+=n.textContent;else if(n.nodeName==="BR")out+="\\n";
else if(n.nodeName==="EM")out+="*"+serial(n)+"*";else if(n.nodeName==="DIV"||n.nodeName==="P")out+=(out?"\\n":"")+serial(n);else if(n.nodeName!=="I")out+=serial(n)});return out}
function rich(t){return t.dataset.edit==="headline"||t.dataset.edit.indexOf("x:")===0}
function edit(t){if(!t)return;editing=t;busy(true);tools();t.dataset.before=t.innerHTML;t.contentEditable="true";t.focus();
var s=getSelection(),rg=document.createRange();rg.selectNodeContents(t);s.removeAllRanges();s.addRange(rg)}
function at(x){var cs=x.style;return{x:parseFloat(cs.left)||0,y:parseFloat(cs.top)||0,w:x.offsetWidth,h:x.offsetHeight,fixed:!!cs.height}}
/* Snap the moving box's edges and centre to the slide's margins and middle. */
var VX=[112,960,1808],VY=[64,540,1016];
function snap(v,len,lines,guide,axis){var best=null;[0,len/2,len].forEach(function(o){lines.forEach(function(l){var d=l-(v+o);if(Math.abs(d)<10&&(!best||Math.abs(d)<Math.abs(best.d)))best={d:d,l:l}})});
if(best){guide.style.display="block";if(axis==="x")guide.style.left=best.l+"px";else guide.style.top=best.l+"px";return v+best.d}guide.style.display="none";return v}
/* Cropping: drag to reframe, scroll or the bar to zoom, Enter or a click away to keep, Esc to drop. */
var cropping=null,pan=null;
function keyOf(el){return isX(el)?"x:"+el.dataset.x:el.dataset.imgbox}
function showCrop(){var c=cropping,s=c.im.style;s.objectFit="cover";s.objectPosition=c.x+"% "+c.y+"%";s.transformOrigin=c.x+"% "+c.y+"%";s.transform="scale("+c.z+")"}
function startCrop(b){if(!b||!hasPic(b))return;var im=b.querySelector("img,canvas,video");var was=im.style.cssText;im.style.objectFit="cover";var p=getComputedStyle(im).objectPosition.split(" ");
cropping={b:b,im:im,was:was,x:parseFloat(p[0])||0,y:parseFloat(p[1])||0,z:+im.dataset.z||1};busy(true);root.classList.add("cropping");grip.style.display="none";showCrop();tools()}
function endCrop(keep){var c=cropping;if(!c)return;cropping=null;pan=null;busy(false);root.classList.remove("cropping");grip.style.display="";
if(keep){c.im.dataset.z=c.z;op({op:"crop",key:keyOf(c.b),crop:{x:Math.round(c.x*10)/10,y:Math.round(c.y*10)/10,z:Math.round(c.z*100)/100}})}else c.im.style.cssText=c.was;tools()}
function zoom(k){cropping.z=Math.max(1,Math.min(8,cropping.z*k));showCrop()}
function doTool(a){if(!sel)return;
if(cropping){if(a==="zoomin")zoom(1.2);else if(a==="zoomout")zoom(1/1.2);else if(a==="reset"){cropping.x=cropping.y=50;cropping.z=1;showCrop()}else if(a==="done")endCrop(true);return}
if(a==="del")remove();else if(a==="dup")op({op:"duplicate",id:sel.dataset.x});else if(a==="crop")startCrop(sel);else if(a==="replace")op({op:"replace",key:keyOf(sel)});
else if(a==="edit")edit(sel.matches("[data-edit]")?sel:sel.querySelector("[data-edit]"));else op({op:"style",id:sel.dataset.x,style:a})}
addEventListener("message",function(e){var m=e.data;if(m&&m.dither==="deck-do"){doTool(m.a);return}if(!m||m.dither!=="deck-show")return;if(m.scale)root.style.setProperty("--ui",String(1/m.scale));
if(m.tool){tool=m.tool.tool;ink=m.tool.ink;wid=m.tool.wid;paint()}
var t=S.filter(function(x){return +x.dataset.s===m.slide})[0];if(!t)return;
if(m.now)root.classList.add("boot");
if(t!==cur){if(editing)editing.blur();select(null,true);if(cur)cur.classList.remove("on");t.classList.add("on");cur=t;
if(!m.now){t.classList.remove("enter");void t.offsetWidth;t.classList.add("enter");setTimeout(function(){t.classList.remove("enter")},500)}}
drift(+t.dataset.shift||0,m.now);if(m.now)requestAnimationFrame(function(){requestAnimationFrame(function(){root.classList.remove("boot")})});
if(m.select){var x=cur.querySelector('[data-x="'+m.select+'"]');if(x){select(x,true);if(m.edit)edit(x.querySelector("[data-edit]"))}}});
addEventListener("contextmenu",function(e){if(editing)return;e.preventDefault();if(cropping)endCrop(true);
var x=e.target.closest("[data-x]"),b=x?null:e.target.closest("[data-imgbox]"),f=x||b?null:e.target.closest("[data-edit]");select(x||b||f);
var hit=x?x.className.match(/x-(\\w+)/)[1]:b?(b.classList.contains("logo")?"logo":hasPic(b)?"photo":"frame"):f?"field":"";
send({dither:"menu",from:"deck",x:e.clientX,y:e.clientY,hit:hit})});
addEventListener("click",function(e){if(e.target.closest("a"))e.preventDefault()},true);
bar.addEventListener("pointerdown",function(e){e.stopPropagation();e.preventDefault()});
bar.addEventListener("click",function(e){var b=e.target.closest("button");if(b)doTool(b.dataset.a)});
addEventListener("pointermove",function(e){last={x:e.clientX,y:e.clientY};if(!act)return;var dx=e.clientX-act.x0,dy=e.clientY-act.y0,r=act.r,el=act.el;
if(!act.moved&&Math.abs(dx)+Math.abs(dy)<4)return;if(!act.moved){act.moved=true;tools()}
if(act.mode==="portrait"){var n=Math.round(Math.max(64,Math.min(700,act.w+Math.max(dx,dy))));el.style.width=el.style.height=n+"px";placeGrip();return}
if(act.mode==="move"){var nx=r.x+dx,ny=r.y+dy;if(!e.altKey){nx=snap(nx,r.w,VX,gx,"x");ny=snap(ny,r.h,VY,gy,"y")}el.style.left=Math.round(nx)+"px";el.style.top=Math.round(ny)+"px"}
else{var nw=Math.max(40,r.w+dx);el.style.width=Math.round(nw)+"px";if(r.fixed)el.style.height=Math.round(e.shiftKey?Math.max(24,r.h+dy):nw*r.h/r.w)+"px"}});
addEventListener("pointerdown",function(e){if(e.button!==0)return;if(!document.hasFocus())window.focus();if(editing){if(editing.contains(e.target))return;editing.blur()}
if(e.target===grip&&isBox(sel)){act={el:sel,mode:"portrait",x0:e.clientX,y0:e.clientY,w:sel.offsetWidth,moved:false};busy(true);e.preventDefault();return}
var x=e.target.closest("[data-x]"),b=x?null:e.target.closest("[data-imgbox]"),f=x||b?null:e.target.closest("[data-edit]");if(b){select(b);return}
if(x){select(x);act={el:x,mode:e.target===grip?"size":"move",x0:e.clientX,y0:e.clientY,r:at(x),moved:false};busy(true)}else select(f)});
addEventListener("pointerup",function(){if(!act)return;var a=act;act=null;busy(false);gx.style.display=gy.style.display="none";
if(a.mode==="portrait"){if(a.moved)op({op:"crop",key:a.el.dataset.imgbox,crop:{s:a.el.offsetWidth}});tools();return}
if(a.moved){var b=at(a.el);op({op:"move",id:a.el.dataset.x,x:b.x,y:b.y,w:b.w,h:b.fixed?b.h:0})}tools()});
addEventListener("dblclick",function(e){if(tool!=="select"||cropping)return;var pic=e.target.closest("[data-imgbox],.x-image,.x-video");if(pic&&hasPic(pic)&&!pic.classList.contains("logo")){select(pic,true);startCrop(pic);return}
var t=e.target.closest("[data-edit]");if(t){e.preventDefault();select(t.closest("[data-x]")||t,true);edit(t);return}
if(e.target.closest("[data-x],.ed-bar"))return;op({op:"add",edit:true,extra:{type:"text",x:Math.round(e.clientX-16),y:Math.round(e.clientY-30),text:"Type here"}})});
var nudged=0;
addEventListener("keydown",function(e){var k=e.key,mod=e.metaKey||e.ctrlKey;
if(editing){if(k==="Escape"){editing.innerHTML=editing.dataset.before;editing.blur()}
else if(k==="Enter"&&(mod||!rich(editing))){e.preventDefault();editing.blur()}return}
if(mod&&(k==="z"||k==="Z"||k==="y")){e.preventDefault();send({dither:"deck-key",key:e.shiftKey||k==="y"?"redo":"undo"});return}
if(mod&&k==="d"&&isX(sel)){e.preventDefault();op({op:"duplicate",id:sel.dataset.x});return}
if(mod||e.altKey)return;
if(sel&&(k==="Delete"||k==="Backspace")){e.preventDefault();remove();return}
if(sel&&k==="Escape"){select(null);return}
if(sel&&k==="Enter"){e.preventDefault();if(isBox(sel)||sel.matches(".x-image,.x-video"))startCrop(sel);else edit(sel.matches("[data-edit]")?sel:sel.querySelector("[data-edit]"));return}
if(isX(sel)&&k.indexOf("Arrow")===0){e.preventDefault();var n=e.shiftKey?10:1,b=at(sel);
sel.style.left=b.x+(k==="ArrowLeft"?-n:k==="ArrowRight"?n:0)+"px";sel.style.top=b.y+(k==="ArrowUp"?-n:k==="ArrowDown"?n:0)+"px";tools();
clearTimeout(nudged);var el=sel;nudged=setTimeout(function(){var c=at(el);op({op:"move",id:el.dataset.x,x:c.x,y:c.y,w:c.w,h:c.fixed?c.h:0})},350);return}
if(k==="ArrowLeft"||k==="ArrowRight"){e.preventDefault();send({dither:"deck-key",key:k})}});
addEventListener("focusout",function(e){if(!editing||e.target!==editing)return;var t=editing;editing=null;busy(false);t.removeAttribute("contenteditable");
var v=rich(t)?serial(t):t.textContent;if(t.innerHTML!==t.dataset.before)send({dither:"deck",slide:+t.closest(".slide").dataset.s,key:t.dataset.edit,value:v.replace(/\\u00a0/g," ").trim()});tools()});
function payload(d,x,y,onto){op({op:"drop",x:Math.round(x),y:Math.round(y),onto:onto||"",files:[].slice.call(d.files||[]),uri:(d.getData("text/uri-list")||"").split("\\n").filter(function(l){return l&&l[0]!=="#"})[0]||"",text:d.getData("text/plain")||""})}
addEventListener("dragover",function(e){e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect="copy";root.classList.add("dragging")});
addEventListener("dragleave",function(e){if(!e.relatedTarget)root.classList.remove("dragging")});
addEventListener("drop",function(e){e.preventDefault();root.classList.remove("dragging");var x=e.target.closest&&e.target.closest(".x-image,.x-video,[data-imgbox]");payload(e.dataTransfer,e.clientX,e.clientY,x&&keyOf(x))});
addEventListener("paste",function(e){var d=e.clipboardData;if(!d)return;e.preventDefault();
if(editing){document.execCommand("insertText",false,d.getData("text/plain"));return}payload(d,last.x,last.y)});
addEventListener("resize",tools);
/* Drawing: a pen, shapes and lines, picked in the tool strip or with a key
   (V select, T text, P pen, R rectangle, O ellipse, L line, A arrow; Esc back
   to select). Shift keeps squares, circles and 45° lines. A finished stroke
   becomes a free element like any other: select it, move it, recolour it. */
var C=__TOOLCFG__,tool="select",ink="",wid=6,drawing=null,NS="http://www.w3.org/2000/svg";
var strip=document.createElement("div");strip.className="ed-tools";
var TL=[["select","Select","V"],["text","Text","T"],["pen","Pen","P"],["rect","▭","R"],["ellipse","◯","O"],["line","╱","L"],["arrow","→","A"]];
TL.forEach(function(t){var b=document.createElement("button");b.type="button";b.dataset.t=t[0];b.textContent=t[1];b.title=t[1]+" ("+t[2]+")";strip.append(b)});
strip.append(document.createElement("i"));
var sw=document.createElement("button");sw.type="button";sw.className="sw";sw.title="Colour";strip.append(sw);
var wb=document.createElement("button");wb.type="button";wb.title="Line width";strip.append(wb);
document.body.append(strip);
var COLS=[""].concat(C.colors);
function paint(){[].forEach.call(strip.querySelectorAll("[data-t]"),function(b){b.classList.toggle("on",b.dataset.t===tool)});
sw.style.background=ink||C.accent;wb.textContent=wid+"px";root.classList.toggle("drawing",tool!=="select"&&tool!=="text");root.classList.toggle("texting",tool==="text")}
function tell(){send({dither:"deck-tool",tool:tool,ink:ink,wid:wid})}
function use(t){tool=t;if(t!=="select")select(null);paint();tell()}
strip.addEventListener("pointerdown",function(e){e.stopPropagation();e.preventDefault()});
strip.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;
if(b.dataset.t)use(b.dataset.t);else if(b===sw){ink=COLS[(COLS.indexOf(ink)+1)%COLS.length];paint();tell()}else if(b===wb){var W=[3,6,12,20];wid=W[(W.indexOf(wid)+1)%W.length];paint();tell()}});
paint();
var prev=document.createElementNS(NS,"svg");prev.setAttribute("class","ed-draw");var pp=document.createElementNS(NS,"path");
pp.setAttribute("fill","none");pp.setAttribute("stroke-linecap","round");pp.setAttribute("stroke-linejoin","round");prev.append(pp);
function r1(n){return Math.round(n*10)/10}
function smooth(P){if(P.length<3)return"M"+P.map(function(p){return r1(p[0])+" "+r1(p[1])}).join("L");var d="M"+r1(P[0][0])+" "+r1(P[0][1]);
for(var i=1;i<P.length-1;i++){d+="Q"+r1(P[i][0])+" "+r1(P[i][1])+" "+r1((P[i][0]+P[i+1][0])/2)+" "+r1((P[i][1]+P[i+1][1])/2)}var l=P[P.length-1];return d+"L"+r1(l[0])+" "+r1(l[1])}
function head(a,b){var ang=Math.atan2(b[1]-a[1],b[0]-a[0]),L=Math.max(22,wid*4),s=0.5;return[[b[0]-L*Math.cos(ang-s),b[1]-L*Math.sin(ang-s)],b,[b[0]-L*Math.cos(ang+s),b[1]-L*Math.sin(ang+s)]]}
function end(a,b,e){var x=b[0],y=b[1];if(e.shiftKey){var dx=x-a[0],dy=y-a[1];
if(tool==="rect"||tool==="ellipse"){var m=Math.max(Math.abs(dx),Math.abs(dy));x=a[0]+m*Math.sign(dx||1);y=a[1]+m*Math.sign(dy||1)}
else{var ang=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*(Math.PI/4),len=Math.hypot(dx,dy);x=a[0]+len*Math.cos(ang);y=a[1]+len*Math.sin(ang)}}return[x,y]}
function preview(d){pp.setAttribute("d",d);pp.setAttribute("stroke",ink||C.accent);pp.setAttribute("stroke-width",String(wid))}
function shapeD(a,b){if(tool==="rect")return"M"+a[0]+" "+a[1]+"H"+b[0]+"V"+b[1]+"H"+a[0]+"Z";
if(tool==="ellipse"){var cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2,rx=Math.abs(b[0]-a[0])/2,ry=Math.abs(b[1]-a[1])/2;return"M"+(cx-rx)+" "+cy+"A"+rx+" "+ry+" 0 1 1 "+(cx+rx)+" "+cy+"A"+rx+" "+ry+" 0 1 1 "+(cx-rx)+" "+cy}
var d="M"+a[0]+" "+a[1]+"L"+b[0]+" "+b[1];if(tool==="arrow"){var h=head(a,b);d+="M"+h[0][0]+" "+h[0][1]+"L"+b[0]+" "+b[1]+"L"+h[2][0]+" "+h[2][1]}return d}
/* Points in slide px to a box and a path in its 0–1000 square. */
function finish(P,closed){var xs=P.map(function(p){return p[0]}),ys=P.map(function(p){return p[1]}),pad=closed?0:wid/2+2;
var x0=Math.min.apply(0,xs)-pad,y0=Math.min.apply(0,ys)-pad,w=Math.max(Math.max.apply(0,xs)+pad-x0,4),h=Math.max(Math.max.apply(0,ys)+pad-y0,4);
return{x:Math.round(x0),y:Math.round(y0),w:Math.round(w),h:Math.round(h),n:function(p){return[r1((p[0]-x0)/w*1000),r1((p[1]-y0)/h*1000)]}}}
addEventListener("pointerdown",function(e){if(e.button!==0||tool==="select"||e.target.closest(".ed-tools,.ed-bar"))return;e.stopImmediatePropagation();e.preventDefault();
if(!document.hasFocus())window.focus();if(editing)editing.blur();
if(tool==="text"){op({op:"add",edit:true,extra:{type:"text",x:Math.round(e.clientX-16),y:Math.round(e.clientY-30),text:"Type here",color:ink}});use("select");return}
drawing={a:[e.clientX,e.clientY],P:[[e.clientX,e.clientY]]};busy(true);document.body.append(prev);preview("")},true);
addEventListener("pointermove",function(e){if(!drawing)return;e.stopImmediatePropagation();var p=[e.clientX,e.clientY];
if(tool==="pen"){var l=drawing.P[drawing.P.length-1];if(Math.hypot(p[0]-l[0],p[1]-l[1])>=2.5)drawing.P.push(p);preview(smooth(drawing.P))}
else{drawing.b=end(drawing.a,p,e);preview(shapeD(drawing.a,drawing.b))}},true);
addEventListener("pointerup",function(e){if(!drawing)return;e.stopImmediatePropagation();var dr=drawing;drawing=null;
var x={type:"draw",color:ink,stroke:wid,fill:"",text:{pen:"Pen",rect:"Rectangle",ellipse:"Ellipse",line:"Line",arrow:"Arrow"}[tool]};
if(tool==="pen"){if(dr.P.length<2){prev.remove();busy(false);return}var f=finish(dr.P,false);x.x=f.x;x.y=f.y;x.w=f.w;x.h=f.h;x.path=smooth(dr.P.map(f.n))}
else{var b=dr.b;if(!b||Math.hypot(b[0]-dr.a[0],b[1]-dr.a[1])<6){prev.remove();busy(false);return}
if(tool==="rect"||tool==="ellipse"){var g=finish([dr.a,b],true);x.x=g.x;x.y=g.y;x.w=g.w;x.h=g.h;x.path=tool==="rect"?"M0 0H1000V1000H0Z":"M0 500A500 500 0 1 1 1000 500A500 500 0 1 1 0 500"}
else{var pts=[dr.a,b];if(tool==="arrow")pts=pts.concat(head(dr.a,b));var k=finish(pts,false),A=k.n(dr.a),B=k.n(b);
x.x=k.x;x.y=k.y;x.w=k.w;x.h=k.h;x.path="M"+A[0]+" "+A[1]+"L"+B[0]+" "+B[1];if(tool==="arrow"){var H=head(dr.a,b).map(k.n);x.path+="M"+H[0][0]+" "+H[0][1]+"L"+B[0]+" "+B[1]+"L"+H[2][0]+" "+H[2][1]}}}
/* Straight onto the page, with an id the recipe keeps: no rebuild, so the next stroke can start at once. */
prev.remove();busy(false);x.id="x"+Date.now().toString(36)+Math.floor(Math.random()*1e6).toString(36);
var el=document.createElement("div");el.className="xel x-draw";el.dataset.x=x.id;el.style.cssText="left:"+x.x+"px;top:"+x.y+"px;width:"+x.w+"px;height:"+x.h+"px";
var sv=document.createElementNS(NS,"svg");sv.setAttribute("viewBox","0 0 1000 1000");sv.setAttribute("preserveAspectRatio","none");var pa=document.createElementNS(NS,"path");
pa.setAttribute("d",x.path);pa.setAttribute("fill","none");pa.setAttribute("stroke",ink||"var(--accent)");pa.setAttribute("stroke-width",String(wid));pa.setAttribute("vector-effect","non-scaling-stroke");pa.setAttribute("stroke-linecap","round");pa.setAttribute("stroke-linejoin","round");
sv.append(pa);el.append(sv);cur.append(el);op({op:"add",local:true,extra:x})},true);
addEventListener("keydown",function(e){if(editing||e.metaKey||e.ctrlKey||e.altKey)return;var k=e.key.toLowerCase(),M={v:"select",t:"text",p:"pen",r:"rect",o:"ellipse",l:"line",a:"arrow"};
if(M[k]&&!(k==="v"&&tool==="select")){e.preventDefault();e.stopImmediatePropagation();use(M[k]);return}
if(k==="escape"&&tool!=="select"){e.stopImmediatePropagation();use("select")}},true);
addEventListener("pointerdown",function(e){if(!cropping||e.target.closest(".ed-bar"))return;e.stopImmediatePropagation();e.preventDefault();
if(cropping.b.contains(e.target))pan={x0:e.clientX,y0:e.clientY,x:cropping.x,y:cropping.y};else endCrop(true)},true);
addEventListener("pointermove",function(e){if(!pan)return;e.stopImmediatePropagation();var c=cropping,w=c.b.clientWidth,h=c.b.clientHeight,nw=c.im.naturalWidth||c.im.videoWidth||c.im.width,nh=c.im.naturalHeight||c.im.videoHeight||c.im.height,k=Math.max(w/nw,h/nh),rx=nw*k*c.z-w,ry=nh*k*c.z-h;
if(rx>1)c.x=Math.max(0,Math.min(100,pan.x-(e.clientX-pan.x0)/rx*100));if(ry>1)c.y=Math.max(0,Math.min(100,pan.y-(e.clientY-pan.y0)/ry*100));showCrop()},true);
addEventListener("pointerup",function(e){if(pan){pan=null;e.stopImmediatePropagation()}},true);
addEventListener("wheel",function(e){if(!cropping)return;e.preventDefault();zoom(Math.exp(-e.deltaY*.0025))},{passive:false});
addEventListener("keydown",function(e){if(!cropping)return;if(e.key==="Enter"){e.preventDefault();e.stopImmediatePropagation();endCrop(true)}else if(e.key==="Escape"){e.stopImmediatePropagation();endCrop(false)}},true);
// Ready once painted: the load event waits for every embed on every slide.
requestAnimationFrame(function(){requestAnimationFrame(function(){send({dither:"deck-ready"})})});
})();`;

/** The art behind the deck: a live canvas (an embed with placement "fill"), and stills, one per phase step, for print and thumbnails. */
export type DeckArt = { live: string; stills: string[]; palette: string[] };

export type DeckMode =
  /** Every slide, presenting: keys, clicks, notes, print. */
  | "present"
  /** One slide, editable in place, live art. */
  | "editor"
  /** One slide, still art, no scripts. */
  | "thumb";

/** Slides that are presented, with their positions. */
export function shownSlides(deck: Deck): Slide[] {
  return deck.slides.filter((s) => !s.skip);
}

/** How many stills a deck needs: one per presented slide when the art drifts, else one. */
export function stillCount(deck: Deck): number {
  return deck.tokens.drift > 0 ? Math.max(1, shownSlides(deck).length) : 1;
}

/** The deck as one HTML file. `only` is a slide index into `deck.slides`, for the editor and thumbnails. */
export function buildDeck(deck: Deck, art: DeckArt, opts: { mode: DeckMode; only?: number }): string {
  const shown = shownSlides(deck);
  // The editor holds every slide, skipped ones too, and switches between them in place; a thumbnail holds one.
  const focus = opts.mode !== "present" ? deck.slides[Math.max(0, Math.min(deck.slides.length - 1, opts.only ?? 0))] : undefined;
  const list = opts.mode === "thumb" && focus ? [focus] : opts.mode === "editor" ? deck.slides : shown;
  const n = shown.length;
  const at = (s: Slide): number => {
    const i = shown.indexOf(s);
    return i >= 0 ? i : deck.slides.indexOf(s);
  };
  const stills = art.stills.length ? art.stills : [];
  const stillOf = (s: Slide): number => (stills.length ? at(s) % stills.length : 0);
  const live = opts.mode !== "thumb" && art.live ? art.live : "";
  // One slide at a time: its art sits at that slide's place in the drift.
  const shift = focus ? (at(focus) * deck.tokens.drift).toFixed(4) : "0";
  const liveHtml = live ? `<div class="live">${live.replace("<canvas ", `<canvas data-shift="${shift}" `)}</div>` : "";
  const slides = list.map((s) => slideHtml(deck, s, at(s), n, { editor: opts.mode === "editor", on: s === (focus ?? list[0]), still: stillOf(s), shift: (at(s) * deck.tokens.drift).toFixed(4), live: opts.mode !== "thumb" })).join("\n");
  const ramp = [...new Set([deck.tokens.ink, ...art.palette.filter((c) => HEX.test(c)), deck.tokens.fg])]
    .sort((a, b) => luminance(a) - luminance(b))
    .map((c) => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16)));
  const scripts: string[] = [];
  if (opts.mode === "present")
    scripts.push(PRESENT_RUNTIME.replace("__CFG__", JSON.stringify({ w: DECK_W, h: DECK_H, drift: deck.tokens.drift })));
  if (opts.mode !== "thumb" && deck.tokens.ditherPhotos) scripts.push(PHOTO_RUNTIME.replace("__RAMP__", JSON.stringify(ramp)));
  if (opts.mode === "editor")
    scripts.push(EDITOR_RUNTIME.replace("__TOOLCFG__", JSON.stringify({ accent: deck.tokens.accent, colors: [deck.tokens.fg, deck.tokens.muted, ...art.palette.filter((c) => HEX.test(c)).slice(-4)] })));
  const title = `${deck.company || "Deck"}${deck.round ? ` · ${deck.round}` : ""}`;
  return `<!doctype html>
<html lang="en"${live ? ' class="livebg"' : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="theme-color" content="${deck.tokens.ink}">
${fontLink(deck.fonts)}
<style>
${styles(deck, [...new Set(list.map(stillOf))].flatMap((i): [number, string][] => (stills[i] ? [[i, stills[i]]] : [])))}
${opts.mode === "editor" ? EDITOR_CSS : ""}
${deck.css}
</style>
</head>
<body>
<main class="stage">
${liveHtml}
${slides}
</main>
${opts.mode === "present" ? `<div class="hud" aria-hidden="true"><i></i></div><div class="help">← → to move · F fullscreen · N notes · ⌘P for a PDF</div><div class="notes" aria-live="polite"></div>` : ""}
${scripts.map((s) => `<script>${s}</script>`).join("\n")}
</body>
</html>
`;
}

// ---- in-preview editing ----

export type DeckEdit = { dither: "deck"; slide: number; key: string; value: string };

export function isDeckEdit(v: unknown): v is DeckEdit {
  if (!v || typeof v !== "object") return false;
  const m = v as Record<string, unknown>;
  return m.dither === "deck" && typeof m.slide === "number" && typeof m.key === "string" && typeof m.value === "string";
}

/** A key pressed inside the preview that the app acts on: arrows move between slides, undo undoes. */
export type DeckKey = { dither: "deck-key"; key: "ArrowLeft" | "ArrowRight" | "undo" | "redo" };

export function isDeckKey(v: unknown): v is DeckKey {
  if (!v || typeof v !== "object") return false;
  const m = v as Record<string, unknown>;
  return m.dither === "deck-key" && (m.key === "ArrowLeft" || m.key === "ArrowRight" || m.key === "undo" || m.key === "redo");
}

/** Work done on the slide with the mouse and keys, as the preview reports it. */
export type DeckOp = { dither: "deck-op"; slide: number } & (
  | { op: "select"; id: string }
  | { op: "move"; id: string; x: number; y: number; w: number; h: number }
  | { op: "remove"; id: string }
  | { op: "duplicate"; id: string }
  | { op: "style"; id: string; style: string }
  /** Clear a piece of the layout's text; a card, list line or table row goes altogether. */
  | { op: "clear"; key: string }
  /** `local`: the page already shows it, under the id it made. */
  | { op: "add"; extra: Partial<Extra>; edit?: boolean; local?: boolean }
  /** Reframe an image, or resize a portrait. `key`: x:<id>, item:<i> or image. */
  | { op: "crop"; key: string; crop: Partial<Crop> }
  /** Ask for a new file for an image. */
  | { op: "replace"; key: string }
  /** Anything dropped or pasted. `onto` names an image or video it landed on, to replace. */
  | { op: "drop"; x: number; y: number; files: File[]; uri: string; text: string; onto: string }
);

export function isDeckOp(v: unknown): v is DeckOp {
  if (!v || typeof v !== "object") return false;
  const m = v as Record<string, unknown>;
  return m.dither === "deck-op" && typeof m.slide === "number" && typeof m.op === "string";
}

const XFONTS = ["body", "display", "mono"] as const;
const ALIGNS = ["left", "center", "right"] as const;
const next = <T>(list: readonly T[], v: T): T => list[(list.indexOf(v) + 1) % list.length] as T;

/** A free element on slide `at` changed by `f`; an unknown id changes nothing. */
export function changeExtra(deck: Deck, at: number, id: string, f: (x: Extra) => Extra | null): Deck {
  const s = deck.slides[at];
  if (!s?.extras.some((x) => x.id === id)) return deck;
  const extras = s.extras.flatMap((x) => {
    if (x.id !== id) return [x];
    const y = f(x);
    return y ? [y] : [];
  });
  return patchDeck(deck, { slides: deck.slides.map((x, i) => (i === at ? { ...x, extras } : x)) });
}

/** Add free elements to slide `at`. */
export function addExtras(deck: Deck, at: number, extras: Partial<Extra>[]): Deck {
  const s = deck.slides[at];
  if (!s) return deck;
  return patchDeck(deck, { slides: deck.slides.map((x, i) => (i === at ? { ...x, extras: [...x.extras, ...extras.map((e) => cleanExtra({ ...e, id: e.id || newExtraId() }))] } : x)) });
}

/** Change the crop of the image at `key` (x:<id>, item:<i> or image). */
function cropAt(deck: Deck, at: number, key: string, crop: Partial<Crop>): Deck {
  const s = deck.slides[at];
  if (!s) return deck;
  if (key.startsWith("x:")) return changeExtra(deck, at, key.slice(2), (x) => ({ ...x, fit: "cover", crop: cleanCrop({ ...x.crop, ...crop }) }));
  const put = (patch: SlidePatch): Deck => patchDeck(deck, { slides: deck.slides.map((x, j) => (j === at ? patchSlide(x, patch) : x)) });
  if (key === "image") return put({ imageCrop: cleanCrop({ ...s.imageCrop, ...crop }) });
  const i = Number(key.split(":")[1]);
  return put({ items: s.items.map((it, j) => (j === i ? { ...it, crop: cleanCrop({ ...it.crop, ...crop }) } : it)) });
}

/** Put a new image at `key`, framed afresh; an empty `src` takes it away. A bare id is a free element. */
export function setImageAt(deck: Deck, at: number, key: string, src: string, type?: "image" | "video"): Deck {
  const s = deck.slides[at];
  if (!s) return deck;
  const put = (patch: SlidePatch): Deck => patchDeck(deck, { slides: deck.slides.map((x, j) => (j === at ? patchSlide(x, patch) : x)) });
  if (key === "image") return put({ image: src, imageCrop: NO_CROP });
  if (key.startsWith("item:")) {
    const i = Number(key.split(":")[1]);
    return put({ items: s.items.map((it, j) => (j === i ? { ...it, image: src, crop: { ...NO_CROP, s: it.crop.s } } : it)) });
  }
  return changeExtra(deck, at, key.replace(/^x:/, ""), (x) => ({ ...x, src, crop: NO_CROP, type: type ?? x.type }));
}

/** The ops that only change the recipe (select, drop and replace need the app). */
export function applyDeckOp(deck: Deck, m: DeckOp, theme: { accent: string; muted: string; fg: string; palette: string[] }): Deck {
  const at = m.slide;
  switch (m.op) {
    case "move":
      return changeExtra(deck, at, m.id, (x) => cleanExtra({ ...x, x: Math.round(m.x), y: Math.round(m.y), w: Math.round(m.w), h: x.h || x.type !== "text" ? Math.round(m.h) : 0 }, x));
    case "remove":
      return changeExtra(deck, at, m.id, () => null);
    case "duplicate": {
      const x = deck.slides[at]?.extras.find((e) => e.id === m.id);
      return x ? addExtras(deck, at, [{ ...x, id: "", x: x.x + 40, y: x.y + 40 }]) : deck;
    }
    case "style":
      if (m.style === "back" || m.style === "front") {
        // Order among the free elements (they all sit over the layout).
        const s = deck.slides[at];
        const x = s?.extras.find((e) => e.id === m.id);
        if (!s || !x) return deck;
        const rest = s.extras.filter((e) => e !== x);
        return patchDeck(deck, { slides: deck.slides.map((y, i) => (i === at ? { ...y, extras: m.style === "back" ? [x, ...rest] : [...rest, x] } : y)) });
      }
      return changeExtra(deck, at, m.id, (x) => {
        const colours = ["", theme.fg, theme.muted, ...theme.palette];
        const style: Partial<Extra> =
          m.style === "smaller" ? { size: Math.round(x.size / 1.2) }
          : m.style === "bigger" ? { size: Math.round(x.size * 1.2) }
          : m.style === "bold" ? { weight: x.weight >= 600 ? 400 : 700 }
          : m.style === "align" ? { align: next(ALIGNS, x.align) }
          : m.style === "font" ? { font: next(XFONTS, x.font) }
          : m.style === "color" ? { color: next(colours, colours.includes(x.color) ? x.color : ""), ...(x.fill && x.type === "draw" ? { fill: next(colours, colours.includes(x.color) ? x.color : "") || theme.accent } : {}) }
          : m.style === "fit" ? { fit: x.fit === "cover" ? "contain" : "cover" }
          : m.style === "thicker" ? { stroke: Math.min(120, Math.round(Math.max(1, x.stroke) * 1.5)) }
          : m.style === "thinner" ? { stroke: Math.max(1, Math.round(x.stroke / 1.5)) }
          : m.style === "fill" ? { fill: x.fill ? "" : (x.color || theme.accent) }
          : {};
        return cleanExtra({ ...x, ...style }, x);
      });
    case "crop":
      return cropAt(deck, at, m.key, m.crop);
    case "clear": {
      const s = deck.slides[at];
      if (!s) return deck;
      if (m.key.startsWith("img:")) return setImageAt(deck, at, m.key.slice(4), "");
      const [list, a] = m.key.split(":");
      const i = Number(a);
      const put = (patch: SlidePatch): Deck => patchDeck(deck, { slides: deck.slides.map((x, j) => (j === at ? patchSlide(x, patch) : x)) });
      if (list === "item") return put({ items: s.items.filter((_, j) => j !== i) });
      if (list === "list") return put({ list: s.list.filter((_, j) => j !== i) });
      if (list === "row") return put({ table: { rows: s.table.rows.filter((_, j) => j !== i) } });
      if (list === "col") return put({ table: { cols: s.table.cols.filter((_, j) => j !== i), rows: s.table.rows.map((r) => ({ ...r, cells: r.cells.filter((_, j) => j !== i) })) } });
      return applyDeckEdit(deck, { dither: "deck", slide: at, key: m.key, value: "" });
    }
    case "add":
      return addExtras(deck, at, [m.extra]);
    default:
      return deck;
  }
}

/** A preview edit applied to the recipe. Unknown or malformed edits change nothing. */
export function applyDeckEdit(deck: Deck, m: DeckEdit): Deck {
  const value = String(m.value);
  if (m.key === "company" || m.key === "footer" || m.key === "contact" || m.key === "round") return patchDeck(deck, { [m.key]: value });
  const s = deck.slides[m.slide];
  if (!s) return deck;
  const put = (patch: SlidePatch): Deck => patchDeck(deck, { slides: deck.slides.map((x, i) => (i === m.slide ? patchSlide(x, patch) : x)) });
  if (m.key === "headline" || m.key === "body" || m.key === "eyebrow") return put({ [m.key]: value });
  if (m.key.startsWith("x:")) {
    const id = m.key.slice(2);
    // An emptied text box goes.
    return changeExtra(deck, m.slide, id, (x) => (value ? { ...x, text: value } : null));
  }
  const [list, a, b] = m.key.split(":");
  const i = Number(a);
  if (list === "item" && s.items[i] && (b === "title" || b === "value" || b === "body")) return put({ items: s.items.map((it, j) => (j === i ? { ...it, [b]: value } : it)) });
  if (list === "list" && i < s.list.length) return put({ list: s.list.map((x, j) => (j === i ? value : x)) });
  if (list === "col" && i < s.table.cols.length) return put({ table: { cols: s.table.cols.map((x, j) => (j === i ? value : x)) } });
  if (list === "row" && s.table.rows[i] && b === "label") return put({ table: { rows: s.table.rows.map((r, j) => (j === i ? { ...r, label: value } : r)) } });
  return deck;
}

/** Every piece of text in the deck run through `f`: for find and replace. */
export function mapDeckText(deck: Deck, f: (text: string) => string): Deck {
  const slides = deck.slides.map((s) => ({
    ...s,
    eyebrow: f(s.eyebrow),
    headline: f(s.headline),
    body: f(s.body),
    notes: f(s.notes),
    list: s.list.map(f),
    items: s.items.map((it) => ({ ...it, title: f(it.title), value: f(it.value), body: f(it.body) })),
    chart: { ...s.chart, labels: s.chart.labels.map(f) },
    table: { cols: s.table.cols.map(f), rows: s.table.rows.map((r) => ({ ...r, label: f(r.label), cells: r.cells.map(f) })) },
    extras: s.extras.map((x) => (x.type === "text" || x.type === "file" ? { ...x, text: f(x.text) } : x)),
  }));
  return patchDeck(deck, { company: f(deck.company), round: f(deck.round), contact: f(deck.contact), footer: f(deck.footer), slides });
}

/** A short label for a slide, for lists: "Traction · Revenue tripled…". */
export function slideLabel(s: Slide): string {
  const h = s.headline.replace(/\*/g, "").replace(/\n/g, " ").trim();
  return `${s.eyebrow || kindOf(s.kind).label}${h ? ` · ${h.length > 42 ? `${h.slice(0, 40)}…` : h}` : ""}`;
}

/** Light decks print better on white paper; dark decks keep their ink. Used by the app's thumbnails too. */
export const deckIsLight = (deck: Deck): boolean => isLight(deck.tokens);

export { FONTS, mix };

/** `template`'s slides and round over `current`, keeping the company and the theme. */
export function applyDeckTemplate(current: Deck, template: DeckTemplate): Deck {
  return patchDeck(current, { round: template.round, slides: templateSlides(template) });
}
