import {
  DiscordIcon,
  GithubIcon,
  InstagramIcon,
  Linkedin01Icon,
  Mail01Icon,
  NewTwitterIcon,
  TelegramIcon,
  YoutubeIcon,
} from "@hugeicons/core-free-icons";
import { rng } from "./params.ts";
import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";
import * as cssTree from "css-tree";
import {
  applyCompositionVariant,
  cleanComposition,
  editMarkup,
  editRootStyle,
  inspectMarkup,
  instantiateComposition,
  normalizeMarkup,
  readRootStyle,
  scopeCss,
  type Composition,
  type ElementChange,
  type ElementInfo,
  type SectionVariant,
} from "./composition.ts";
import { EDITOR_CSS, editorScript } from "./landingeditor.ts";

export type { Composition, ElementChange, ElementInfo, SectionVariant } from "./composition.ts";

/* Landing pages: a viewport-height hero over a live dithered background,
   followed by optional ordered content sections and the document footer.

   A page is a `Landing` recipe: copy, a layout, fonts and design tokens.
   For anything the recipe can't say, `css` is appended after the generated
   styles and `html` replaces the generated content outright, keeping the
   background and the tokens. Shared by the app and the MCP server, so this
   file must stay free of DOM and Node imports. */

export const LAYOUTS = [
  { id: "left", label: "Left", hint: "Headline left, centred vertically; art shows on the right" },
  { id: "center", label: "Center", hint: "Everything centred on the art" },
  { id: "bottom", label: "Bottom", hint: "Poster type anchored to the bottom-left corner" },
  { id: "split", label: "Split", hint: "Giant headline left, copy and buttons in a right column" },
  { id: "stack", label: "Stack", hint: "Edge-to-edge headline across the top, actions below" },
  { id: "poster", label: "Poster", hint: "Huge headline at the bottom, then a ruled row: status note left, copy and buttons right" },
  { id: "right", label: "Right", hint: "Copy on the right, leaving an open art region on the left" },
  { id: "inset", label: "Inset", hint: "A bounded two-column content panel over the art" },
  { id: "compact", label: "Compact", hint: "A short introduction that leads directly into the page" },
] as const;
export type LayoutId = (typeof LAYOUTS)[number]["id"];

export const SECTION_LAYOUTS = [
  { id: "text", label: "Text" },
  { id: "split", label: "Text + visual" },
  { id: "visual", label: "Full-width visual" },
  { id: "columns", label: "Columns" },
  { id: "editorial", label: "Editorial" },
  { id: "split-reverse", label: "Visual + text" },
  { id: "steps", label: "Steps" },
  { id: "faq", label: "FAQ" },
  { id: "gallery", label: "Gallery" },
  { id: "quote", label: "Quote" },
  { id: "custom", label: "Custom" },
] as const;
export type SectionLayout = (typeof SECTION_LAYOUTS)[number]["id"];
export type LandingSection = {
  id: string;
  layout: SectionLayout;
  headline: string;
  body: string;
  image: string;
  alt: string;
  items: { headline: string; body: string }[];
  composition?: Composition;
  variant?: string;
};
export type SectionPatch = Partial<Omit<LandingSection, "id">>;
export type SectionOperation =
  | { op: "add"; layout: SectionLayout; after?: string; patch?: SectionPatch }
  | { op: "edit"; id: string; patch: SectionPatch }
  | { op: "duplicate"; id: string }
  | { op: "remove"; id: string }
  | { op: "move"; id: string; to: number }
  | { op: "compose"; id: string; html: string; css?: string }
  | { op: "element"; id: string; node: string; change: ElementChange }
  | { op: "apply-variant"; id: string; variant: string }
  | { op: "insert-variant"; id: string; node?: string; variant: string; where?: "before" | "after" | "start" | "end" };

export type VariantOperation = { op: "save"; variant: SectionVariant } | { op: "remove"; id: string };
export type RegionId = "header" | "hero" | "footer" | "wordmark" | "corner1" | "corner2";

export const BUTTON_STYLES = [
  { id: "solid", label: "Solid" },
  { id: "outline", label: "Outline" },
  { id: "glass", label: "Glass" },
  { id: "pixel", label: "Pixel" },
] as const;
export type ButtonStyleId = (typeof BUTTON_STYLES)[number]["id"];

export const ACCENTS = [
  { id: "color", label: "Colour", hint: "Accent words in the accent colour" },
  { id: "outline", label: "Outline", hint: "Accent words outlined, the art showing through them" },
  { id: "gradient", label: "Gradient", hint: "Accent words filled with a gradient from the accent" },
] as const;
export type AccentId = (typeof ACCENTS)[number]["id"];

export const WORDMARKS = [
  { id: "none", label: "None", hint: "No wordmark" },
  { id: "scan", label: "Scan", hint: "The brand huge along the bottom: the palette rolling under scanlines, with a sweep" },
  { id: "dither", label: "Dither", hint: "The brand huge along the bottom, its letters a window onto a live dithered field" },
  { id: "pixel", label: "Pixel", hint: "The brand huge along the bottom as a pixel swarm: assembles in a wave, scatters from the pointer" },
] as const;
export type WordmarkId = (typeof WORDMARKS)[number]["id"];


export const SHADES = [
  { id: "none", label: "None" },
  { id: "side", label: "Side" },
  { id: "bottom", label: "Bottom" },
  { id: "vignette", label: "Vignette" },
  { id: "full", label: "Full" },
] as const;
export type ShadeId = (typeof SHADES)[number]["id"];

export type IconNode = readonly (readonly [string, Readonly<Record<string, string | number>>])[];

export const SOCIALS = [
  { id: "x", label: "X", icon: NewTwitterIcon },
  { id: "github", label: "GitHub", icon: GithubIcon },
  { id: "discord", label: "Discord", icon: DiscordIcon },
  { id: "linkedin", label: "LinkedIn", icon: Linkedin01Icon },
  { id: "instagram", label: "Instagram", icon: InstagramIcon },
  { id: "youtube", label: "YouTube", icon: YoutubeIcon },
  { id: "telegram", label: "Telegram", icon: TelegramIcon },
  { id: "email", label: "Email", icon: Mail01Icon },
] as const;
export type SocialId = (typeof SOCIALS)[number]["id"];

/* Google Fonts with the weights each one really has: asking for a weight a
   family lacks fails the whole stylesheet. Any other name loads its regular. */
export const FONTS: Record<string, string> = {
  "Space Grotesk": "wght@300..700",
  Inter: "wght@300..800",
  "Instrument Sans": "wght@400..700",
  "DM Sans": "wght@100..1000",
  Manrope: "wght@200..800",
  "Plus Jakarta Sans": "wght@200..800",
  "Work Sans": "wght@100..900",
  "Public Sans": "wght@100..900",
  Figtree: "wght@300..900",
  Outfit: "wght@100..900",
  Onest: "wght@100..900",
  "Source Sans 3": "wght@200..900",
  "Hanken Grotesk": "wght@100..900",
  "Source Serif 4": "wght@200..900",
  Newsreader: "wght@200..800",
  Lora: "wght@400..700",
  "Libre Baskerville": "wght@400;700",
  "Crimson Pro": "wght@200..900",
  "Bodoni Moda": "wght@400..900",
  "Roboto Mono": "wght@100..700",
  Inconsolata: "wght@200..900",
  "Source Code Pro": "wght@200..900",
  "DM Mono": "wght@300;400;500",
  Geist: "wght@300..800",
  "Bricolage Grotesque": "wght@300..800",
  Syne: "wght@400..800",
  Unbounded: "wght@300..800",
  Sora: "wght@300..800",
  "Archivo Black": "",
  "Instrument Serif": "ital@0;1",
  "DM Serif Display": "ital@0;1",
  Fraunces: "wght@300..800",
  "Press Start 2P": "",
  VT323: "",
  Silkscreen: "wght@400;700",
  "Pixelify Sans": "wght@400..700",
  "Major Mono Display": "",
  "Space Mono": "wght@400;700",
  "JetBrains Mono": "wght@300..700",
  "IBM Plex Mono": "wght@300;400;500;700",
  "Geist Mono": "wght@300..700",
};
export const SYSTEM_FONT = "system";

/* The page's parts. Any can be hidden (the copy is kept, so it can come
   back), and any can be placed: pulled out of the layout's flow and pinned at
   a point of the content box. Placement applies on wide screens; phones
   stack everything in flow. */
export const COMPONENTS = [
  { id: "brand", label: "Brand" },
  { id: "nav", label: "Top links" },
  { id: "eyebrow", label: "Eyebrow" },
  { id: "headline", label: "Headline" },
  { id: "sub", label: "Copy" },
  { id: "ctas", label: "Buttons" },
  { id: "note", label: "Status note" },
  { id: "wordmark", label: "Wordmark" },
  { id: "footer", label: "Footer" },
  { id: "socials", label: "Socials" },
  { id: "corner1", label: "Corner, top" },
  { id: "corner2", label: "Corner, bottom" },
] as const;
export type ComponentId = (typeof COMPONENTS)[number]["id"];

/** Where a placed part sits: (x, y) in 0..1 of the content box, and which of its own points goes there (ax, ay in 0..1). `w` fixes its width as a share of the box. */
export type Place = { x: number; y: number; ax: number; ay: number; w?: number };

export type Link = { label: string; href: string };
export type Cta = Link & { kind: "primary" | "secondary" };
export type Social = { kind: SocialId; href: string };

export type Tokens = {
  /** Text. */
  fg: string;
  /** Secondary text: copy, footer. */
  muted: string;
  /** Primary buttons, the headline's *accent*, dots and rules. */
  accent: string;
  /** Text on the accent. */
  accentFg: string;
  /** What the shade darkens toward, usually the palette's darkest colour. */
  ink: string;
  shade: ShadeId;
  /** 0..1 */
  shadeStrength: number;
  /** Corner radius of buttons and pills, px. */
  radius: number;
  buttonStyle: ButtonStyleId;
  /** Headline size multiplier, ~0.6..1.6. */
  headlineScale: number;
  headlineWeight: number;
  /** Headline letter spacing, em. */
  tracking: number;
  uppercase: boolean;
  italicAccent: boolean;
  accentStyle: AccentId;
  /** The brand set huge along the bottom edge, and how it is filled. */
  wordmark: WordmarkId;
  /** Opt-in geometric marks drifting over the background. */
  ambient: boolean;
};

export type Landing = {
  layout: LayoutId;
  /** Shown top-left. */
  brand: string;
  /** Inline SVG, HTTP(S)/image data URL, "" for the default mark, or "none". */
  mark: string;
  nav: Link[];
  /** A small mono label above the headline. */
  eyebrow: string;
  /** Wrap words in *stars* for the accent colour; a newline breaks the line. */
  headline: string;
  sub: string;
  ctas: Cta[];
  /** A status line beside the buttons, with a pulsing dot ("Launching soon"). */
  note: string;
  socials: Social[];
  footer: string;
  /** Tiny mono labels floating in two corners, the instrument-panel kind. */
  corners: [string, string];
  fonts: { display: string; body: string; mono: string };
  tokens: Tokens;
  sections: LandingSection[];
  sectionVariants: SectionVariant[];
  regions: Partial<Record<RegionId, Composition>>;
  hidden: ComponentId[];
  place: Partial<Record<ComponentId, Place>>;
  /** Appended after the generated stylesheet. */
  css: string;
  /** Replaces the generated content (not the background), when set. */
  html: string;
  /** <title> and description meta. */
  title: string;
  description: string;
};

export const LANDING_DEFAULTS: Landing = {
  layout: "left",
  brand: "Studio",
  mark: "",
  nav: [
    { label: "Docs", href: "#" },
    { label: "Changelog", href: "#" },
  ],
  eyebrow: "Private beta / 2026",
  headline: "Ship the thing\nyour users *dream about*",
  sub: "One sentence that says what it is and who it is for. A second one that says why now. Then get out of the way.",
  ctas: [
    { label: "Join the waitlist", href: "#", kind: "primary" },
    { label: "Read the manifesto", href: "#", kind: "secondary" },
  ],
  note: "Launching soon",
  socials: [
    { kind: "x", href: "#" },
    { kind: "github", href: "#" },
    { kind: "discord", href: "#" },
  ],
  footer: "© 2026 Studio",
  corners: ["+ Open for ideas", "Made with care ↗"],
  fonts: { display: "Instrument Sans", body: "Inter", mono: "Geist Mono" },
  tokens: {
    fg: "#f7f3ee",
    muted: "#b9b4c4",
    accent: "#f271de",
    accentFg: "#12071a",
    ink: "#050507",
    shade: "side",
    shadeStrength: 0.7,
    radius: 6,
    buttonStyle: "solid",
    headlineScale: 1,
    headlineWeight: 500,
    tracking: -0.045,
    uppercase: false,
    italicAccent: false,
    accentStyle: "color",
    wordmark: "none",
    ambient: false,
  },
  sections: [],
  sectionVariants: [],
  regions: {},
  hidden: [],
  place: {},
  css: "",
  html: "",
  title: "Studio",
  description: "",
};

// ---- recipe hygiene ----

export const HEX = /^#[0-9a-fA-F]{6}$/;
export const clamp = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
export const oneOf = <T extends string>(list: readonly { id: T }[], v: unknown, fallback: T): T =>
  list.some((x) => x.id === v) ? (v as T) : fallback;
export const str = (v: unknown, fallback: string, max = 2000): string => (typeof v === "string" ? v.slice(0, max) : fallback);
export const hex = (v: unknown, fallback: string): string => (typeof v === "string" && HEX.test(v) ? v : fallback);

export type LandingPatch = Partial<Omit<Landing, "tokens" | "fonts">> & { tokens?: Partial<Tokens>; fonts?: Partial<Landing["fonts"]> };

const isComponent = (v: unknown): v is ComponentId => COMPONENTS.some((c) => c.id === v);

function cleanPlace(v: unknown): Place | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const n = (k: string, lo: number, hi: number, d: number): number => clamp(o[k], lo, hi, d);
  const place: Place = { x: n("x", -0.2, 1.2, 0), y: n("y", -0.2, 1.2, 0), ax: n("ax", 0, 1, 0), ay: n("ay", 0, 1, 0) };
  if (typeof o.w === "number") place.w = n("w", 0.05, 1, 0.5);
  return place;
}

const SECTION_ID = /^[a-zA-Z0-9_-]{1,80}$/;
const REGION_IDS = ["header", "hero", "footer", "wordmark", "corner1", "corner2"] as const;
function regionFor(id: string): RegionId | undefined {
  return REGION_IDS.find((region) => id === `page:${region}`);
}
function isRootId(id: unknown): id is string {
  return typeof id === "string" && (SECTION_ID.test(id) || regionFor(id) !== undefined);
}
let sectionSequence = 0;
function sectionId(): string {
  return `section-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${(++sectionSequence).toString(36)}`}`;
}

function sectionImage(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  if (!value || value.length > 4_000_000) return "";
  if (/^data:image\/[a-zA-Z0-9.+-]+(?:;[^,]*)?,/i.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

export function starterSection(layout: SectionLayout): LandingSection {
  return {
    id: sectionId(),
    layout: oneOf(SECTION_LAYOUTS, layout, "text"),
    headline: layout === "columns" ? "The details that matter" : layout === "visual" ? "See the bigger picture" : layout === "steps" ? "How it works" : layout === "faq" ? "Common questions" : layout === "gallery" ? "Selected work" : layout === "quote" ? "Good work starts with a clear idea." : "A closer look",
    body: layout === "quote" ? "Your name, role" : "Tell the next part of your story.",
    image: "",
    alt: "",
    items: layout === "columns" || layout === "steps" ? [
      { headline: layout === "steps" ? "Start with an idea" : "First detail", body: "Explain what makes it useful." },
      { headline: layout === "steps" ? "Make it your own" : "Second detail", body: "Give your reader a little more context." },
      { headline: layout === "steps" ? "Share the result" : "Third detail", body: "Leave them with something worth remembering." },
    ] : layout === "faq" ? [
      { headline: "Who is this for?", body: "Describe who benefits and why." },
      { headline: "How do I get started?", body: "Give your reader a clear next step." },
    ] : [],
    ...(layout === "custom" ? { composition: { html: "", css: "" } } : {}),
  };
}

/** A section owns content only; page-wide typography and colour stay shared. */
export function patchSection(section: LandingSection, patch: SectionPatch): LandingSection {
  const composition = Object.hasOwn(patch, "composition")
    ? cleanComposition(patch.composition, section.id)
    : section.composition;
  return {
    id: section.id,
    layout: oneOf(SECTION_LAYOUTS, patch.layout, section.layout),
    headline: str(patch.headline, section.headline, 240),
    body: str(patch.body, section.body, 6000),
    image: sectionImage(patch.image, section.image),
    alt: str(patch.alt, section.alt, 500),
    items: Array.isArray(patch.items)
      ? patch.items.slice(0, 12).map((item) => ({ headline: str(item?.headline, "", 240), body: str(item?.body, "", 3000) }))
      : section.items,
    ...(composition !== undefined ? { composition } : {}),
    ...(typeof patch.variant === "string" ? { variant: str(patch.variant, "", 80) } : section.variant !== undefined ? { variant: section.variant } : {}),
  };
}

function cleanSections(value: unknown, fallback: LandingSection[]): LandingSection[] {
  if (!Array.isArray(value)) return fallback;
  const ids = new Set<string>();
  return value.filter((entry) => entry && typeof entry === "object").slice(0, 64).map((entry) => {
    let id = typeof entry.id === "string" && SECTION_ID.test(entry.id) ? entry.id : sectionId();
    while (ids.has(id)) id = sectionId();
    ids.add(id);
    return patchSection({ id, layout: "text", headline: "", body: "", image: "", alt: "", items: [] }, entry);
  });
}

function cleanVariant(value: SectionVariant): SectionVariant {
  if (!value || typeof value !== "object" || typeof value.id !== "string" || !SECTION_ID.test(value.id) || typeof value.name !== "string" || !value.name.trim()) {
    throw new Error("A variant needs an id and a name");
  }
  if (value.html !== undefined && typeof value.html !== "string") throw new Error("Variant HTML must be text");
  const composition = cleanComposition({ html: value.html ?? "", css: value.css }, `variant:${value.id}`);
  return { id: value.id, name: value.name.slice(0, 120), css: composition.css, ...(value.html !== undefined ? { html: composition.html } : {}) };
}

function cleanVariants(value: unknown, fallback: SectionVariant[]): SectionVariant[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value) || value.length > 128) throw new Error("A page can contain up to 128 section variants");
  const seen = new Set<string>();
  return value.map((entry) => {
    const variant = cleanVariant(entry);
    if (seen.has(variant.id)) throw new Error(`Duplicate variant: ${variant.id}`);
    seen.add(variant.id);
    return variant;
  });
}

function cleanRegions(value: unknown, fallback: Landing["regions"]): Landing["regions"] {
  if (value === undefined) return fallback;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Page regions must be an object");
  const regions = { ...fallback };
  for (const region of REGION_IDS) {
    if (Object.hasOwn(value, region)) regions[region] = cleanComposition((value as Record<string, unknown>)[region], `page:${region}`);
  }
  return regions;
}

export function applyVariantOperation(landing: Landing, operation: VariantOperation): Landing {
  const variants = landing.sectionVariants ?? [];
  if (operation.op === "remove") return { ...landing, sectionVariants: variants.filter((variant) => variant.id !== operation.id) };
  const variant = cleanVariant(operation.variant);
  const at = variants.findIndex((entry) => entry.id === variant.id);
  if (at < 0 && variants.length >= 128) throw new Error("A page can contain up to 128 section variants");
  return {
    ...landing,
    sectionVariants: at < 0 ? [...variants, variant] : variants.map((entry, index) => index === at ? variant : entry),
  };
}

function ownRoot(landing: Landing, id: string, composition: Composition, variant?: string): Landing {
  const clean = cleanComposition(composition, id);
  const region = regionFor(id);
  if (region) return { ...landing, regions: { ...landing.regions, [region]: clean } };
  const at = landing.sections.findIndex((section) => section.id === id);
  if (at < 0) throw new Error(`Unknown section: ${id}`);
  return {
    ...landing,
    sections: landing.sections.map((section, index) => index === at
      ? { ...section, composition: clean, ...(variant !== undefined ? { variant } : {}) }
      : section),
  };
}

/** Compile a reusable component's styles against its own inserted wrapper. */
function componentCss(css: string, node: string): string {
  const scope = `component:${node}`;
  const tree = cssTree.parse(scopeCss(css, scope));
  cssTree.walk(tree, (part) => {
    if (part.type === "AttributeSelector" && part.name.name === "data-section-id" && part.value?.type === "String" && part.value.value === scope) {
      part.name.name = "data-node-id";
      part.value.value = node;
    }
  });
  return cssTree.generate(tree);
}

export function applySectionOperation(landing: Landing, operation: SectionOperation): Landing {
  if (operation.op === "compose" || operation.op === "element" || operation.op === "apply-variant" || operation.op === "insert-variant") {
    const root = getEditableRoot(landing, operation.id);
    if (operation.op === "compose") return ownRoot(landing, operation.id, { html: operation.html, css: operation.css ?? root.css });
    if (operation.op === "element") {
      return operation.node === "root" && operation.change.kind === "style"
        ? ownRoot(landing, operation.id, { html: root.html, css: editRootStyle(root.css, operation.id, operation.change.values) })
        : ownRoot(landing, operation.id, { html: editMarkup(root.html, operation.id, operation.node, operation.change), css: root.css });
    }
    const variant = (landing.sectionVariants ?? []).find((entry) => entry.id === operation.variant);
    if (!variant) throw new Error(`Unknown variant: ${operation.variant}`);
    if (operation.op === "apply-variant") return ownRoot(landing, operation.id, applyCompositionVariant(root, variant, operation.id), variant.id);
    if (variant.html === undefined) throw new Error("A CSS-only layout cannot be inserted as a component; apply it as a layout instead");
    const node = sectionId();
    const instance = instantiateComposition({ html: variant.html, css: variant.css }, node, operation.id);
    const html = editMarkup(root.html, operation.id, operation.node ?? "root", {
      kind: "insert",
      where: operation.where ?? "end",
      html: `<div data-node-id="${node}">${instance.html}</div>`,
    });
    return ownRoot(landing, operation.id, { html, css: `${root.css}\n${componentCss(instance.css, node)}` });
  }
  const sections = [...landing.sections];
  if (operation.op === "add") {
    if (sections.length >= 64) throw new Error("A page can contain up to 64 sections");
    if (!SECTION_LAYOUTS.some((layout) => layout.id === operation.layout)) throw new Error("Unknown section layout");
    const at = operation.after === undefined ? sections.length - 1 : sections.findIndex((section) => section.id === operation.after);
    if (operation.after !== undefined && at < 0) throw new Error(`Unknown section: ${operation.after}`);
    const section = patchSection(starterSection(operation.layout), operation.patch ?? {});
    while (sections.some((existing) => existing.id === section.id)) section.id = sectionId();
    sections.splice(at + 1, 0, section);
  } else {
    const at = sections.findIndex((section) => section.id === operation.id);
    if (at < 0) throw new Error(`Unknown section: ${operation.id}`);
    const section = sections[at]!;
    switch (operation.op) {
      case "edit": {
        if (section.composition !== undefined && ["layout", "headline", "body", "image", "alt", "items"].some((key) => Object.hasOwn(operation.patch, key))) {
          throw new Error("This section owns custom composition; edit its HTML, CSS or elements instead of generated fields");
        }
        sections[at] = patchSection(section, operation.patch);
        break;
      }
      case "duplicate": {
        if (sections.length >= 64) throw new Error("A page can contain up to 64 sections");
        let id = sectionId();
        while (sections.some((existing) => existing.id === id)) id = sectionId();
        sections.splice(at + 1, 0, {
          ...section,
          id,
          items: section.items.map((item) => ({ ...item })),
          ...(section.composition !== undefined ? { composition: cleanComposition(section.composition, id) } : {}),
        });
        break;
      }
      case "remove":
        sections.splice(at, 1);
        break;
      case "move":
        if (!Number.isInteger(operation.to) || operation.to < 0 || operation.to >= sections.length) throw new Error("Section position is out of range");
        sections.splice(at, 1);
        sections.splice(operation.to, 0, section);
        break;
    }
  }
  return { ...landing, sections };
}

/** `patch` over `base`, every field checked; tokens and fonts merge key by key. */
export function patchLanding(base: Landing, patch: LandingPatch): Landing {
  const t = { ...base.tokens, ...patch.tokens };
  const f = { ...base.fonts, ...patch.fonts };
  if (typeof patch.mark === "string" && patch.mark.length > 4_000_000) throw new Error("Header logo is too large. Choose a smaller image.");
  const links = (v: unknown, fallback: Link[]): Link[] =>
    Array.isArray(v) ? v.slice(0, 6).map((l) => ({ label: str(l?.label, "", 60), href: str(l?.href, "#", 500) })) : fallback;
  return {
    layout: oneOf(LAYOUTS, patch.layout ?? base.layout, base.layout),
    brand: str(patch.brand, base.brand, 60),
    mark: str(patch.mark, base.mark, 4_000_000),
    nav: links(patch.nav, base.nav),
    eyebrow: str(patch.eyebrow, base.eyebrow, 120),
    headline: str(patch.headline, base.headline, 240),
    sub: str(patch.sub, base.sub, 600),
    ctas: Array.isArray(patch.ctas)
      ? patch.ctas.slice(0, 3).map((c) => ({ label: str(c?.label, "", 60), href: str(c?.href, "#", 500), kind: c?.kind === "secondary" ? "secondary" : "primary" }))
      : base.ctas,
    note: str(patch.note, base.note, 120),
    socials: Array.isArray(patch.socials)
      ? patch.socials.filter((s) => SOCIALS.some((x) => x.id === s?.kind)).slice(0, 8).map((s) => ({ kind: s.kind, href: str(s.href, "#", 500) }))
      : base.socials,
    footer: str(patch.footer, base.footer, 200),
    corners: Array.isArray(patch.corners) ? [str(patch.corners[0], "", 80), str(patch.corners[1], "", 80)] : base.corners,
    fonts: { display: str(f.display, "Instrument Sans", 60), body: str(f.body, "Inter", 60), mono: str(f.mono, "Geist Mono", 60) },
    sections: cleanSections(patch.sections, base.sections ?? []),
    sectionVariants: cleanVariants(patch.sectionVariants, base.sectionVariants ?? []),
    regions: cleanRegions(patch.regions, base.regions ?? {}),
    tokens: {
      fg: hex(t.fg, base.tokens.fg),
      muted: hex(t.muted, base.tokens.muted),
      accent: hex(t.accent, base.tokens.accent),
      accentFg: hex(t.accentFg, base.tokens.accentFg),
      ink: hex(t.ink, base.tokens.ink),
      shade: oneOf(SHADES, t.shade, base.tokens.shade),
      shadeStrength: clamp(t.shadeStrength, 0, 1, base.tokens.shadeStrength),
      radius: clamp(t.radius, 0, 40, base.tokens.radius),
      buttonStyle: oneOf(BUTTON_STYLES, t.buttonStyle, base.tokens.buttonStyle),
      headlineScale: clamp(t.headlineScale, 0.5, 2, base.tokens.headlineScale),
      headlineWeight: clamp(t.headlineWeight, 100, 900, base.tokens.headlineWeight),
      tracking: clamp(t.tracking, -0.12, 0.3, base.tokens.tracking),
      uppercase: typeof t.uppercase === "boolean" ? t.uppercase : base.tokens.uppercase,
      italicAccent: typeof t.italicAccent === "boolean" ? t.italicAccent : base.tokens.italicAccent,
      accentStyle: oneOf(ACCENTS, t.accentStyle, base.tokens.accentStyle),
      wordmark: oneOf(WORDMARKS, t.wordmark, base.tokens.wordmark),
      ambient: typeof t.ambient === "boolean" ? t.ambient : base.tokens.ambient,
    },
    hidden: Array.isArray(patch.hidden) ? [...new Set(patch.hidden.filter(isComponent))] : base.hidden,
    place:
      patch.place && typeof patch.place === "object"
        ? Object.fromEntries(
            Object.entries(patch.place)
              .filter(([k]) => isComponent(k))
              .map(([k, v]) => [k, cleanPlace(v)])
              .filter(([, v]) => v),
          )
        : base.place,
    css: str(patch.css, base.css, 40000),
    html: str(patch.html, base.html, 80000),
    title: str(patch.title, base.title, 120),
    description: str(patch.description, base.description, 300),
  };
}

// ---- colour ----

export function luminance(c: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function saturation(c: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

export function mix(a: string, b: string, k: number): string {
  const ch = (i: number): string => {
    const v = Math.round(Number.parseInt(a.slice(i, i + 2), 16) * (1 - k) + Number.parseInt(b.slice(i, i + 2), 16) * k);
    return v.toString(16).padStart(2, "0");
  };
  return `#${ch(1)}${ch(3)}${ch(5)}`;
}

/** Text, accent and shade colours that sit on a background in `palette`. */
export function tokensFromPalette(palette: string[]): Partial<Tokens> {
  const sorted = [...palette].filter((c) => HEX.test(c)).sort((a, b) => luminance(a) - luminance(b));
  const ink = sorted[0] ?? "#000000";
  const light = sorted.at(-1) ?? "#ffffff";
  // The accent is colourful and bright enough to read on the dark side.
  const upper = sorted.slice(Math.floor(sorted.length / 2));
  const score = (c: string): number => saturation(c) * Math.sqrt(luminance(c));
  const accent = [...upper].sort((a, b) => score(b) - score(a))[0] ?? light;
  const fg = luminance(light) > 0.6 ? light : "#ffffff";
  return {
    ink,
    fg,
    muted: mix(fg, ink, 0.32),
    accent: saturation(accent) < 0.15 ? fg : accent,
    accentFg: luminance(saturation(accent) < 0.15 ? fg : accent) > 0.35 ? ink : "#ffffff",
  };
}

// ---- markup ----

export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const attr = esc;

export function iconSvg(node: IconNode, size: number): string {
  const kebab = (k: string): string => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const parts = node.map(([tag, attrs]) => {
    const a = Object.entries(attrs)
      .filter(([k]) => k !== "key")
      .map(([k, v]) => `${kebab(k)}="${attr(String(v))}"`)
      .join(" ");
    return `<${tag} ${a}/>`;
  });
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" aria-hidden="true">${parts.join("")}</svg>`;
}

/** Headline copy to markup: *stars* become the accent, newlines become breaks. */
export function headlineHtml(text: string): string {
  return esc(text)
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\n/g, "<br>");
}

export const PIXEL_MARK = `<svg viewBox="0 0 8 8" width="28" height="28" aria-hidden="true" shape-rendering="crispEdges"><path fill="currentColor" d="M0 0h3v3H0zM5 0h3v3H5zM0 5h3v3H0z"/><path fill="var(--accent)" d="M5 5h3v3H5z"/></svg>`;

export function fontStack(name: string, kind: "display" | "body" | "mono"): string {
  const generic = kind === "mono" ? 'ui-monospace, "SF Mono", Menlo, monospace' : 'ui-sans-serif, system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
  return name === SYSTEM_FONT || !name ? generic : `"${name.replace(/"/g, "")}", ${generic}`;
}

export function fontLink(fonts: Landing["fonts"]): string {
  const families = [...new Set([fonts.display, fonts.body, fonts.mono])].filter((f) => f && f !== SYSTEM_FONT);
  if (!families.length) return "";
  const q = families
    .map((f) => {
      const axes = FONTS[f];
      return `family=${encodeURIComponent(f).replace(/%20/g, "+")}${axes ? `:${axes}` : ""}`;
    })
    .join("&");
  return `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${q}&display=swap">`;
}

function shadeCss(t: Tokens, layout: LayoutId): string {
  const k = t.shadeStrength;
  const a = (x: number): string => `color-mix(in srgb, var(--ink) ${Math.round(x * k * 100)}%, transparent)`;
  switch (t.shade) {
    case "none":
      return "none";
    case "side":
      return layout === "center"
        ? `radial-gradient(ellipse at center, ${a(0.85)} 0%, ${a(0.5)} 45%, transparent 75%)`
        : `linear-gradient(${layout === "right" ? "270deg" : "90deg"}, ${a(0.95)} 0%, ${a(0.8)} 28%, ${a(0.35)} 52%, transparent 72%), linear-gradient(0deg, ${a(0.8)}, transparent 22%)`;
    case "bottom":
      return `linear-gradient(0deg, ${a(1)} 0%, ${a(0.75)} 30%, transparent 70%)`;
    case "vignette":
      return `radial-gradient(ellipse at center, transparent 35%, ${a(0.9)} 100%)`;
    case "full":
      return a(0.75);
  }
}

function buttonCss(t: Tokens): string {
  const base = `.btn{display:inline-flex;align-items:center;justify-content:center;gap:14px;min-height:48px;padding:0 20px;border-radius:var(--radius);font:600 14px/1 var(--body);letter-spacing:-.01em;text-decoration:none;cursor:pointer;transition:transform .2s,background .2s,box-shadow .2s,border-color .2s,color .2s}
.btn:hover{transform:translateY(-2px)}
.btn .arr{font-weight:400;font-size:18px;line-height:0}`;
  switch (t.buttonStyle) {
    case "solid":
      return `${base}
.btn.primary{background:var(--accent);color:var(--accent-fg)}
.btn.primary:hover{background:color-mix(in srgb,var(--accent) 85%,#fff)}
.btn.secondary{color:var(--fg);border:1px solid color-mix(in srgb,var(--fg) 28%,transparent);background:color-mix(in srgb,var(--ink) 25%,transparent);backdrop-filter:blur(8px)}
.btn.secondary:hover{border-color:var(--accent)}`;
    case "outline":
      return `${base}
.btn.primary{border:1.5px solid var(--accent);color:var(--accent)}
.btn.primary:hover{background:var(--accent);color:var(--accent-fg)}
.btn.secondary{border:1.5px solid color-mix(in srgb,var(--fg) 30%,transparent);color:var(--fg)}
.btn.secondary:hover{border-color:var(--fg)}`;
    case "glass":
      return `${base}
.btn{backdrop-filter:blur(14px) saturate(1.4)}
.btn.primary{background:color-mix(in srgb,var(--accent) 30%,transparent);color:var(--fg);border:1px solid color-mix(in srgb,var(--accent) 60%,transparent)}
.btn.primary:hover{background:color-mix(in srgb,var(--accent) 45%,transparent)}
.btn.secondary{background:color-mix(in srgb,var(--fg) 8%,transparent);color:var(--fg);border:1px solid color-mix(in srgb,var(--fg) 18%,transparent)}`;
    case "pixel":
      return `${base}
.btn{border-radius:0;font:400 13px/1 var(--mono);text-transform:uppercase;letter-spacing:.08em}
.btn.primary{background:var(--accent);color:var(--accent-fg);box-shadow:4px 4px 0 var(--fg)}
.btn.primary:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 var(--fg)}
.btn.secondary{color:var(--fg);border:2px solid var(--fg);background:var(--ink)}
.btn.secondary:hover{transform:translate(-2px,-2px);box-shadow:4px 4px 0 var(--accent)}`;
  }
}

/* Each layout places the same three blocks (top bar, hero, bottom bar) on a
   full-viewport grid. Hero is `.copy` (eyebrow, h1, sub) and `.act` (buttons, note). */
const LAYOUT_CSS: Record<LayoutId, string> = {
  left: `.hero{align-self:center;max-width:min(820px,100%)}
.sub{max-width:520px}`,
  center: `.hero{align-self:center;justify-self:center;text-align:center;max-width:min(980px,100%);display:flex;flex-direction:column;align-items:center}
.sub{max-width:560px}
.act,.ctas{justify-content:center}`,
  bottom: `.hero{align-self:end;max-width:min(1100px,100%);padding-bottom:2vh}
h1{font-size:calc(var(--hs) * clamp(52px,7.4vw,140px))}
.sub{max-width:540px}`,
  split: `.hero{align-self:end;display:grid;grid-template-columns:minmax(0,1.5fr) minmax(260px,1fr);gap:clamp(24px,5vw,96px);align-items:end;padding-bottom:2vh}
h1{font-size:calc(var(--hs) * clamp(52px,7vw,132px))}
.side{display:flex;flex-direction:column;gap:26px}
.sub{margin:0}
.act{margin:0}`,
  poster: `.hero{align-self:end;display:flex;flex-direction:column}
h1{max-width:15ch;font-size:calc(var(--hs) * clamp(48px,8.4vw,156px));line-height:.94}
.lower{display:flex;align-items:flex-end;justify-content:space-between;gap:32px;margin-top:clamp(20px,3.5vh,44px);padding-top:22px;border-top:1px solid color-mix(in srgb,var(--fg) 14%,transparent)}
.pitch{max-width:500px}
.sub{margin:0;font-size:16px}
.act{margin-top:18px}`,
  stack: `.hero{align-self:stretch;display:flex;flex-direction:column;justify-content:space-between;padding:2vh 0}
h1{font-size:calc(var(--hs) * clamp(56px,10.5vw,220px));line-height:.92}
.lower{display:flex;justify-content:space-between;align-items:end;gap:32px;flex-wrap:wrap}
.sub{max-width:460px;margin:0}
.act{margin:0}`,
  right: `.hero{align-self:center;justify-self:end;width:min(700px,58%);min-width:0}
.sub{max-width:520px}`,
  inset: `.hero{align-self:center;justify-self:center;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);align-items:center;gap:clamp(28px,5vw,80px);width:min(1120px,100%);padding:clamp(28px,4vw,64px);border:1px solid color-mix(in srgb,var(--fg) 22%,transparent);background:color-mix(in srgb,var(--ink) 90%,transparent)}
h1{font-size:calc(var(--hs) * clamp(40px,4.8vw,80px))}
.side .sub{margin:0}`,
  compact: `.page{height:auto;min-height:0}
.mid{padding:clamp(56px,9vw,120px) 0}
.hero{align-self:start;max-width:960px}
h1{font-size:calc(var(--hs) * clamp(40px,5vw,80px))}
.sub{max-width:660px}`,
};

function heroChildren(l: Landing): string {
  const on = (c: ComponentId): boolean => !l.hidden.includes(c);
  const eyebrow = l.eyebrow && on("eyebrow") ? `<p class="eyebrow" data-c="eyebrow"><span class="pip"></span><span data-content-key="eyebrow" data-edit="eyebrow">${esc(l.eyebrow)}</span></p>` : "";
  const h1 = l.headline && on("headline") ? `<h1 data-content-key="headline" data-c="headline" data-edit="headline">${headlineHtml(l.headline)}</h1>` : "";
  const sub = l.sub && on("sub") ? `<p class="sub" data-content-key="body" data-c="sub" data-edit="sub">${esc(l.sub)}</p>` : "";
  const buttons = on("ctas")
    ? l.ctas.map((c, i) => c.label
      ? `<a class="btn ${c.kind}" data-content-key="cta:${i}" href="${attr(c.href)}" data-item="cta:${i}"><span data-edit="cta:${i}">${esc(c.label)}</span>${c.kind === "primary" ? ' <span class="arr" aria-hidden="true">↗</span>' : ""}</a>`
      : "").join("")
    : "";
  const ctas = buttons ? `<div class="ctas" data-c="ctas">${buttons}</div>` : "";
  const note = l.note && on("note")
    ? `<span class="note" data-c="note"><span class="orbit" aria-hidden="true"><i></i></span><span class="type" data-content-key="note" data-edit="note" style="--n:${[...l.note].length}">${esc(l.note)}</span></span>`
    : "";
  const act = ctas || note ? `<div class="act">${ctas}${note}</div>` : "";
  if (l.layout === "split" || l.layout === "inset") return `<div class="copy">${eyebrow}${h1}</div><div class="side">${sub}${act}</div>`;
  if (l.layout === "poster") {
    const act2 = ctas ? `<div class="act">${ctas}</div>` : "";
    return `<div class="copy">${eyebrow}${h1}</div><div class="lower">${note || "<span></span>"}<div class="pitch">${sub}${act2}</div></div>`;
  }
  if (l.layout === "stack") return `<div class="copy">${eyebrow}${h1}</div><div class="lower">${sub}${act}</div>`;
  return `${eyebrow}${h1}${sub}${act}`;
}

function sectionChildren(section: LandingSection): string {
  const field = (key: "headline" | "body", value: string, tag: string, contentKey: string = key): string =>
    value ? `<${tag} class="section-${key}" data-content-key="${contentKey}" data-section-field="${key}">${key === "headline" ? headlineHtml(value) : esc(value)}</${tag}>` : "";
  const copy = `<div class="section-copy">${field("headline", section.headline, "h2")}${field("body", section.body, "p")}</div>`;
  const visual = section.image
    ? `<figure class="section-media"><img data-content-key="image" src="${attr(section.image)}" alt="${attr(section.alt)}" loading="lazy" decoding="async"></figure>`
    : "";
  const item = (index: number, tag: string): string => {
    const entry = section.items[index]!;
    return `<${tag} class="section-column" data-section-item="${index}">${field("headline", entry.headline, tag === "details" ? "summary" : "h3", `item:${index}:headline`)}${field("body", entry.body, "p", `item:${index}:body`)}</${tag}>`;
  };
  if (section.layout === "quote") return `<figure class="section-quotation">${field("headline", section.headline, "blockquote")}${field("body", section.body, "figcaption")}</figure>`;
  if (section.layout === "editorial") return `${field("headline", section.headline, "h2")}<div class="section-prose">${field("body", section.body, "p")}</div>`;
  if (section.layout === "split-reverse") return `${visual}${copy}`;
  if (section.layout === "steps") return `${copy}<ol class="section-step-list">${section.items.map((_, index) => item(index, "li")).join("")}</ol>`;
  if (section.layout === "faq") return `${copy}<div class="section-faq-list">${section.items.map((_, index) => item(index, "details")).join("")}</div>`;
  if (section.layout === "gallery") return `${copy}<div class="section-gallery-grid">${[0, 1, 2].map((index) => `<figure class="gallery-slot" aria-label="Gallery image ${index + 1}">${index === 0 && section.image ? `<img data-content-key="image" src="${attr(section.image)}" alt="${attr(section.alt)}" loading="lazy" decoding="async">` : ""}</figure>`).join("")}</div>`;
  const items = section.layout === "columns" ? `<div class="section-column-grid">${section.items.map((_, index) => item(index, "div")).join("")}</div>` : "";
  return section.layout === "split" ? `${copy}${visual}` : section.layout === "visual" ? `${visual}${copy}` : `${copy}${items}`;
}

function headerChildren(l: Landing): string {
  const image = sectionImage(l.mark, "");
  const mark = l.mark === "none" ? "" : l.mark.trim().startsWith("<svg") ? normalizeMarkup(l.mark, "page:header") : image ? `<img class="brand-mark" src="${attr(image)}" alt="" decoding="async">` : PIXEL_MARK;
  const brand = !l.hidden.includes("brand") && (l.brand || mark)
    ? `<a class="brand" href="#" data-c="brand">${mark}<span data-content-key="brand" data-edit="brand">${esc(l.brand)}</span></a>` : "<span></span>";
  const nav = !l.hidden.includes("nav")
    ? l.nav.map((n, i) => n.label ? `<a class="pill" data-content-key="nav:${i}" href="${attr(n.href)}" data-item="nav:${i}"><span data-edit="nav:${i}">${esc(n.label)}</span></a>` : "").join("")
    : "";
  return `${brand}${nav ? `<nav class="nav" aria-label="Main" data-c="nav">${nav}</nav>` : ""}`;
}

function footerChildren(l: Landing): string {
  const socials = !l.hidden.includes("socials")
    ? l.socials.map((s, i) => {
      const def = SOCIALS.find((x) => x.id === s.kind);
      if (!def) return "";
      const href = s.kind === "email" && s.href && !s.href.startsWith("mailto:") && s.href.includes("@") ? `mailto:${s.href}` : s.href;
      return `<a class="soc" data-content-key="social:${i}" href="${attr(href)}" aria-label="${def.label}" data-item="social:${i}">${iconSvg(def.icon as IconNode, 18)}</a>`;
    }).join("")
    : "";
  return `${l.footer && !l.hidden.includes("footer") ? `<span class="foot" data-content-key="footer" data-c="footer" data-edit="footer">${esc(l.footer)}</span>` : "<span></span>"}${socials ? `<nav class="socials" aria-label="Social" data-c="socials">${socials}</nav>` : ""}`;
}

type MarkupElement = DefaultTreeAdapterTypes.Element;
type MarkupParent = DefaultTreeAdapterTypes.ParentNode;
const TRUSTED_ATTRIBUTES: Record<string, true> = { "data-c": true, "data-edit": true, "data-item": true, "data-section-field": true, "data-section-item": true };
function walkElements(parent: MarkupParent, visit: (element: MarkupElement) => void): void {
  for (const child of parent.childNodes) {
    if ("tagName" in child) {
      visit(child);
      walkElements(child, visit);
    }
  }
}

/** Identity is assigned before sanitizing so trusted generated metadata can be
 * reapplied by identity, never by matching author-controlled markup. */
function generatedMarkup(source: string, id: string, normalized?: string): string {
  const raw = parseFragment(source);
  const trusted = new Map<string, MarkupElement["attrs"]>();
  let sequence = 0;
  walkElements(raw, (element) => {
    const node = `generated-${++sequence}`;
    element.attrs = element.attrs.filter((attribute) => attribute.name !== "data-node-id");
    element.attrs.push({ name: "data-node-id", value: node });
    const component = element.attrs.find((attribute) => attribute.name === "data-c")?.value;
    if (component && isComponent(component)) {
      const className = element.attrs.find((attribute) => attribute.name === "class");
      if (className) className.value += ` landing-part-${component}`;
      else element.attrs.push({ name: "class", value: `landing-part-${component}` });
    }
    trusted.set(node, element.attrs.filter((attribute) => TRUSTED_ATTRIBUTES[attribute.name]));
  });
  if (normalized === undefined) return normalizeMarkup(serialize(raw), id);
  const rendered = parseFragment(normalized);
  walkElements(rendered, (element) => {
    const node = element.attrs.find((attribute) => attribute.name === "data-node-id")?.value;
    if (node) element.attrs.push(...(trusted.get(node) ?? []));
  });
  return serialize(rendered);
}

/** Drag identities are app-owned and can only reattach once per matching root.
 * Legacy text/item mutations stay absent once composition owns the content. */
function ownedMarkup(html: string, id: string): string {
  const root = parseFragment(html);
  const parts = new Map<ComponentId, MarkupElement[]>();
  walkElements(root, (element) => {
    const classes = element.attrs.find((attribute) => attribute.name === "class")?.value.split(/\s+/) ?? [];
    const matches = COMPONENTS.filter((component) => classes.includes(`landing-part-${component.id}`) && id === `page:${COMPONENT_REGION[component.id]}`);
    if (matches.length !== 1) return;
    const component = matches[0]!.id;
    parts.set(component, [...(parts.get(component) ?? []), element]);
  });
  for (const [component, elements] of parts) {
    if (elements.length !== 1) continue;
    const element = elements[0]!;
    element.attrs.push({ name: "data-c", value: component });
  }
  return serialize(root);
}

function generatedSource(l: Landing, id: string): string {
  const region = regionFor(id);
  if (region === "header") return headerChildren(l);
  if (region === "hero") return heroChildren(l);
  if (region === "footer") return footerChildren(l);
  if (region === "wordmark") return l.brand ? `<span data-content-key="wordmark">${esc(l.brand)}</span>` : "";
  if (region === "corner1" || region === "corner2") {
    const text = l.corners[region === "corner1" ? 0 : 1];
    return text ? `<span data-content-key="${region}">${esc(text)}</span>` : "";
  }
  const section = l.sections.find((entry) => entry.id === id);
  if (!section) throw new Error(`Unknown section: ${id}`);
  return sectionChildren(section);
}

export type EditableRoot = { id: string; html: string; css: string; revision: string; generated: boolean };
function rootRevision(html: string, css: string): string {
  let hash = 2166136261;
  const value = `${html.length}:${html}${css.length}:${css}`;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

export function getEditableRoot(l: Landing, id: string): EditableRoot {
  const region = regionFor(id);
  const section = region ? undefined : l.sections.find((entry) => entry.id === id);
  if (!region && !section) throw new Error(`Unknown section: ${id}`);
  const composition = region ? l.regions?.[region] : section!.composition;
  const html = composition !== undefined ? normalizeMarkup(composition.html, id) : generatedMarkup(generatedSource(l, id), id);
  const css = composition?.css ?? "";
  return { id, html, css, revision: rootRevision(html, css), generated: composition === undefined };
}

export function inspectEditableElement(l: Landing, id: string, node: string): ElementInfo | null {
  const root = getEditableRoot(l, id);
  const info = inspectMarkup(root.html, id, node);
  return info && node === "root" ? { ...info, style: readRootStyle(root.css) } : info;
}

function contentHtml(l: Landing, roots: Record<string, EditableRoot>): string {
  const on = (c: ComponentId): boolean => !l.hidden.includes(c);
  const render = (id: string): string => {
    const root = roots[id]!;
    return root.generated ? generatedMarkup(generatedSource(l, id), id, root.html) : ownedMarkup(root.html, id);
  };
  const isEmpty = (id: string): boolean => roots[id]!.generated === false && !roots[id]!.html.trim();
  const emptyAttributes = (id: string): string => isEmpty(id) ? ' data-composition-empty style="display:none!important"' : "";
  const emptyHero = isEmpty("page:hero");
  const decorative = (region: "wordmark" | "corner1" | "corner2"): boolean => {
    const root = roots[`page:${region}`]!;
    return on(region) && !isEmpty(root.id) && (!root.generated || (region === "wordmark" ? l.tokens.wordmark !== "none" && !!l.brand : !!l.corners[region === "corner1" ? 0 : 1]));
  };
  const wordmark = decorative("wordmark");
  const footer = `<footer class="bottom${l.sections.length ? " document-bottom" : ""}" data-section-id="page:footer"${emptyAttributes("page:footer")}>${render("page:footer")}</footer>`;
  const sections = l.sections.map((section) => `<section id="${attr(section.id)}" class="page-section section-${section.layout}${!section.image && (section.layout === "split" || section.layout === "split-reverse" || section.layout === "visual") ? " no-media" : ""}" data-section-id="${attr(section.id)}"${emptyAttributes(section.id)}>${render(section.id)}</section>`).join("");
  const collapsedChrome = emptyHero || isEmpty("page:header") || isEmpty("page:footer") || isEmpty("page:wordmark");
  const frameRows = [
    !isEmpty("page:header") ? "auto" : "",
    !emptyHero ? "1fr" : "",
    wordmark ? "auto" : "",
    !isEmpty("page:footer") && (!l.sections.length || !emptyHero) ? "auto" : "",
  ].filter(Boolean);
  const frameStyle = collapsedChrome
    ? `grid-template-rows:${frameRows.join(" ") || "none"}!important;${emptyHero ? "height:auto!important;min-height:0!important;" : ""}${!frameRows.length ? "padding:0!important;gap:0!important;" : ""}`
    : "";
  return `<div class="page" data-hero data-layout="${l.layout}"${frameStyle ? ` style="${frameStyle}"` : ""}>
<header class="top" data-section-id="page:header"${emptyAttributes("page:header")}>${render("page:header")}</header>
<div class="mid"${emptyHero ? ' style="display:none!important"' : ""}><section class="hero" data-section-id="page:hero"${emptyAttributes("page:hero")}>${render("page:hero")}</section></div>
${wordmark ? `<div class="wm" data-section-id="page:wordmark" data-c="wordmark" data-fill="${l.tokens.wordmark}"${roots["page:wordmark"]!.generated ? ' data-wordmark-fit' : ""}>${render("page:wordmark")}</div>` : ""}
${l.sections.length ? emptyHero || isEmpty("page:footer") ? "" : `<div aria-hidden="true" style="min-height:${l.socials.length && on("socials") ? 38 : l.footer && on("footer") ? 19.2 : 0}px"></div>` : footer}
${decorative("corner1") ? `<div class="corner c1" data-section-id="page:corner1" data-c="corner1">${render("page:corner1")}</div>` : ""}${decorative("corner2") ? `<div class="corner c2" data-section-id="page:corner2" data-c="corner2">${render("page:corner2")}</div>` : ""}
</div>${l.sections.length ? `<main class="page-sections">${sections}</main>${footer}` : ""}`;
}

/** Placed parts: out of flow and pinned, on screens wide enough for a composition. */
function placeCss(l: Landing): string {
  const rules = (Object.entries(l.place) as [ComponentId, Place][]).map(([id, p]) => {
    const w = p.w !== undefined ? `width:calc(${p.w} * (100% - 2 * var(--px)));max-width:none;` : "";
    return `.page [data-c="${id}"],.document-bottom [data-c="${id}"]{position:absolute;left:calc(var(--px) + ${p.x} * (100% - 2 * var(--px)));top:calc(var(--py) + ${p.y} * (100% - 2 * var(--py)));right:auto;bottom:auto;transform:translate(${-p.ax * 100}%,${-p.ay * 100}%);margin:0;z-index:2;${w}}`;
  });
  return rules.length ? `@media (min-width:761px){
${rules.join("\n")}
}` : "";
}

/** The palette's brighter half there and back, for the scan wordmark's rolling fill. */
function rampCss(palette: string[]): string {
  const lit = palette.filter((c) => HEX.test(c) && luminance(c) > 0.04);
  const ramp = lit.length >= 2 ? lit : ["#3d5afe", "#93a5ff", "#ffffff"];
  return [...ramp, ...ramp.slice(0, -1).reverse()].join(",");
}

export function accentCss(style: AccentId): string {
  if (style === "outline") return "color:transparent;-webkit-text-stroke:max(1.5px,.014em) var(--accent)";
  if (style === "gradient")
    return "color:transparent;background:linear-gradient(120deg,color-mix(in srgb,var(--accent) 55%,var(--ink)),var(--accent) 55%,color-mix(in srgb,var(--accent) 40%,#fff));-webkit-background-clip:text;background-clip:text";
  return "color:var(--accent)";
}

function styles(l: Landing, palette: string[]): string {
  const t = l.tokens;
  // Visibility is render-only: native edits must never persist derived hiding.
  const visibility = l.hidden.map((id) => `[data-section-id="page:${COMPONENT_REGION[id]}"] [data-c="${id}"]{display:none!important}`).join("\n");
  return `:root{color-scheme:dark;--fg:${t.fg};--muted:${t.muted};--accent:${t.accent};--accent-fg:${t.accentFg};--ink:${t.ink};--radius:${t.radius}px;--hs:${t.headlineScale};--display:${fontStack(l.fonts.display, "display")};--body:${fontStack(l.fonts.body, "body")};--mono:${fontStack(l.fonts.mono, "mono")}}
*{box-sizing:border-box}
html,body{height:100%}
html{background:var(--ink)}
body{margin:0;overflow-x:hidden;color:var(--fg);font:400 16px/1.6 var(--body);-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
:focus-visible{outline:2px solid var(--accent);outline-offset:4px}
::selection{background:var(--accent);color:var(--accent-fg)}
.shade{position:fixed;inset:0;z-index:-1;pointer-events:none;background:${shadeCss(t, l.layout)}}
.page{position:relative;height:100vh;height:100svh;display:grid;grid-template-rows:auto 1fr auto auto;grid-template-columns:minmax(0,1fr);--px:clamp(20px,5.5vw,96px);--py:clamp(18px,3vw,40px);padding:var(--py) var(--px);gap:16px}
.page-sections{position:relative}
.page-section{position:relative;padding:clamp(64px,9vw,144px) clamp(20px,5.5vw,96px);border-top:1px solid color-mix(in srgb,var(--fg) 16%,transparent);background:color-mix(in srgb,var(--ink) 94%,transparent);overflow-wrap:anywhere}
.section-copy{min-width:0}
.section-headline{margin:0;font:${t.headlineWeight} calc(var(--hs) * clamp(32px,4.4vw,72px))/1.08 var(--display);letter-spacing:${t.tracking}em;text-wrap:balance${t.uppercase ? ";text-transform:uppercase" : ""}}
.section-headline em{font-style:${t.italicAccent ? "italic" : "normal"};${accentCss(t.accentStyle)}}
.section-body{max-width:68ch;margin:24px 0 0;font-size:clamp(16px,1.35vw,20px);line-height:1.75;color:color-mix(in srgb,var(--fg) 85%,var(--muted));white-space:pre-line;text-wrap:pretty}
.section-text .section-copy{max-width:960px;margin-inline:auto}
.section-text .section-headline{max-width:20ch}
.section-split,.section-split-reverse{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(32px,6vw,96px);align-items:center;background:linear-gradient(90deg,var(--ink),color-mix(in srgb,var(--ink) 94%,transparent) 50%,transparent)}
.section-split .section-headline,.section-split-reverse .section-headline{font-size:calc(var(--hs) * clamp(32px,3.5vw,58px))}
.section-media{margin:0;min-width:0;overflow:hidden}
.section-media img{display:block;width:100%;height:auto;max-height:80vh;object-fit:contain}
:where(section).section-visual{background:linear-gradient(0deg,var(--ink),color-mix(in srgb,var(--ink) 94%,transparent) 20%,transparent 55%)}
:where(section).section-visual>.section-media{margin-bottom:clamp(32px,5vw,64px)}
:where(section).section-visual>.section-copy{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(24px,6vw,96px);padding-top:28px;border-top:1px solid color-mix(in srgb,var(--fg) 24%,transparent)}
:where(section).section-visual>.section-copy .section-body{margin:0}
:where(section).section-visual>.section-copy:has(>:only-child){grid-template-columns:minmax(0,1fr)}
:where(.page-section).no-media{display:block;background:color-mix(in srgb,var(--ink) 94%,transparent)}
:where(.page-section).no-media>.section-copy{display:block;max-width:960px;margin-inline:auto;padding:0;border:0}
:where(.page-section).no-media .section-headline{max-width:20ch}
:where(section.section-visual).no-media>.section-copy .section-body{margin-top:24px}
.section-column-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:clamp(28px,4vw,64px);margin-top:clamp(40px,6vw,80px)}
.section-column{min-width:0;padding-top:24px;border-top:1px solid color-mix(in srgb,var(--accent) 60%,transparent)}
.section-column .section-headline{font-size:clamp(23px,2.1vw,32px);letter-spacing:${Math.max(t.tracking, -0.04)}em}
.section-column .section-body{margin-top:14px;font-size:16px}
.section-editorial{display:grid;grid-template-columns:minmax(180px,1fr) minmax(0,2fr);gap:clamp(32px,7vw,120px);align-items:start}
.section-editorial>.section-headline{font-size:calc(var(--hs) * clamp(28px,3vw,48px));max-width:12ch}
.section-prose .section-body{margin:0}
.section-step-list{counter-reset:step;list-style:none;margin:48px 0 0;padding:0;max-width:1000px}
.section-step-list>.section-column{position:relative;counter-increment:step;padding:28px 0 28px 72px;border-color:color-mix(in srgb,var(--fg) 22%,transparent)}
.section-step-list>.section-column::before{content:counter(step,decimal-leading-zero);position:absolute;left:0;top:32px;font:400 16px/1 var(--mono);color:var(--accent)}
.section-step-list .section-headline{font-size:clamp(24px,3vw,40px)}
.section-faq-list{margin-top:48px;max-width:1000px}
.section-faq-list details{padding:24px 0;border-color:color-mix(in srgb,var(--fg) 22%,transparent)}
.section-faq-list summary{cursor:pointer;padding-right:24px}
.section-faq-list summary::marker{color:var(--accent)}
.section-faq-list .section-body{max-width:68ch;margin-top:20px}
.section-gallery-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(16px,3vw,40px);margin-top:48px;align-items:start}
.section-gallery-grid>figure{margin:0;min-width:0}
.section-gallery-grid img{display:block;width:100%;height:auto;object-fit:contain}
.gallery-slot:where(:not(:has(img))){display:grid;place-items:center;min-height:240px;border:1px dashed color-mix(in srgb,var(--fg) 25%,transparent)}
.gallery-slot:where(:not(:has(img)))::before{content:"Add your image";padding:24px;color:var(--muted);font-size:14px}
.section-quotation{max-width:1080px;margin:0 auto}
.section-quotation blockquote{font-size:calc(var(--hs) * clamp(36px,5.6vw,88px));line-height:1.15;text-wrap:balance}
.section-quotation figcaption{font-size:16px;color:var(--muted);margin-top:32px}
.document-bottom{position:relative;--px:clamp(20px,5.5vw,96px);--py:32px;min-height:102px;padding:var(--py) var(--px);background:var(--ink);border-top:1px solid color-mix(in srgb,var(--fg) 16%,transparent)}
.top,.bottom{display:flex;align-items:center;justify-content:space-between;gap:16px}
.brand{display:inline-flex;align-items:center;gap:12px;font:600 22px/1 var(--display);letter-spacing:-.03em}
.brand svg,.brand img{display:block;width:28px;height:28px;flex-shrink:0;object-fit:contain}
.nav{display:flex;gap:8px}
.pill{display:inline-flex;align-items:center;min-height:38px;padding:0 14px;border:1px solid color-mix(in srgb,var(--fg) 20%,transparent);border-radius:var(--radius);background:color-mix(in srgb,var(--ink) 30%,transparent);backdrop-filter:blur(8px);font-size:13px;transition:border-color .2s}
.pill:hover{border-color:var(--accent)}
.mid{display:grid;grid-template-columns:minmax(0,1fr);min-height:0}
.eyebrow{display:inline-flex;align-items:center;gap:10px;margin:0 0 22px;font:500 11px/1 var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}
.pip{width:6px;height:6px;background:var(--accent)}
h1{margin:0;font:${t.headlineWeight} calc(var(--hs) * clamp(44px,5.6vw,96px))/1.02 var(--display);letter-spacing:${t.tracking}em;text-wrap:balance${t.uppercase ? ";text-transform:uppercase" : ""}}
h1 em{white-space:nowrap;font-style:${t.italicAccent ? "italic" : "normal"};${accentCss(t.accentStyle)}}
.wm{position:relative;display:flex;align-items:flex-start;height:min(15vw,16vh);margin:0 -.04em;font:700 min(18vw,24vh)/.8 var(--display);letter-spacing:-.05em;white-space:nowrap;user-select:none}
.wm span{display:block}
.wm[data-fill="scan"] span{color:transparent;background:repeating-linear-gradient(0deg,color-mix(in srgb,var(--ink) 60%,transparent) 0 2px,transparent 2px 6px),linear-gradient(90deg,${rampCss(palette)});background-size:auto,300% 100%;-webkit-background-clip:text;background-clip:text;animation:roll 7s linear infinite}
.wm[data-fill="scan"]::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 40%,color-mix(in srgb,var(--fg) 70%,transparent) 50%,transparent 60%);background-size:250% 100%;mix-blend-mode:overlay;animation:sweep 3.2s cubic-bezier(.6,0,.2,1) infinite;pointer-events:none}
.wm[data-fill="dither"]>span:only-child,.wm[data-fill="pixel"]>span:only-child{color:transparent}
@keyframes roll{to{background-position:0 0,300% 0}}
@keyframes sweep{from{background-position:150% 0}to{background-position:-50% 0}}
.sub{margin:24px 0 0;font-size:clamp(16px,1.3vw,20px);line-height:1.65;color:color-mix(in srgb,var(--fg) 80%,var(--muted));text-wrap:pretty}
.act{display:flex;align-items:center;flex-wrap:wrap;gap:14px 22px;margin-top:30px}
.ctas{display:flex;align-items:center;flex-wrap:wrap;gap:12px}
.note{display:inline-flex;align-items:center;gap:12px;font:500 12px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--fg)}
.orbit{position:relative;flex-shrink:0;width:22px;height:22px;border:1px dashed color-mix(in srgb,var(--accent) 55%,transparent);border-radius:50%;animation:spin 3.2s linear infinite}
.orbit::before{content:"";position:absolute;inset:7px;background:var(--accent)}
.orbit i{position:absolute;top:-3px;left:calc(50% - 2.5px);width:5px;height:5px;background:var(--fg)}
@keyframes spin{to{transform:rotate(1turn)}}
.type{display:inline-block;overflow:hidden;white-space:nowrap;width:calc(var(--n) * (1ch + .08em) + 1.6ch);max-width:100%;animation:type 1.6s steps(var(--n)) .4s both}
.type::after{content:"";display:inline-block;width:.62em;height:1.05em;margin-left:.35em;vertical-align:-.18em;background:var(--accent);animation:blink 1s steps(1) infinite}
@keyframes type{from{width:0}}
@keyframes blink{50%{opacity:0}}
.bottom{isolation:isolate;font-size:12px;color:var(--muted)}
.socials{display:flex;gap:6px}
.soc{display:grid;place-items:center;width:38px;height:38px;border-radius:var(--radius);color:var(--muted);transition:color .2s,background .2s}
.soc:hover{color:var(--fg);background:color-mix(in srgb,var(--fg) 10%,transparent)}
.fx{position:${l.sections.length ? "absolute" : "fixed"};inset:0;width:100%;height:100vh;height:100svh;pointer-events:none;image-rendering:pixelated}
.corner{position:${l.sections.length ? "absolute" : "fixed"};font:500 10px/1.4 var(--mono);letter-spacing:.16em;text-transform:uppercase;color:var(--muted);opacity:.85;pointer-events:none}
.c1{top:clamp(76px,12vh,130px);right:clamp(20px,5.5vw,96px)}
.c2{bottom:clamp(64px,10vh,110px);right:clamp(20px,5.5vw,96px)}
${buttonCss(t)}
${LAYOUT_CSS[l.layout]}
${placeCss(l)}
${visibility}
@media (max-width:760px){
.page{padding:18px 20px}
.nav .pill:not(:last-child){display:none}
.hero{align-self:end!important;justify-self:stretch!important;display:block!important;width:auto!important;max-width:100%!important;padding:0 0 2vh!important}
.page[data-layout="inset"] .hero{padding:24px!important}
.side,.lower{display:block!important;margin-top:20px}
h1{font-size:calc(var(--hs) * clamp(38px,11vw,64px))!important;line-height:1.02!important}
.sub{font-size:15px;margin-top:18px!important}
.act{margin-top:22px!important}
.corner{display:none}
.section-split,.section-split-reverse,.section-editorial,:where(section).section-visual>.section-copy{grid-template-columns:minmax(0,1fr);gap:32px}
.section-split .section-headline,.section-split-reverse .section-headline,.section-headline{font-size:calc(var(--hs) * clamp(30px,8.5vw,48px))}
.section-editorial>.section-headline{max-width:none}
.section-gallery-grid{grid-template-columns:minmax(0,1fr);gap:24px}
.gallery-slot:where(:not(:has(img))){min-height:200px}
.section-quotation blockquote{font-size:calc(var(--hs) * clamp(32px,8vw,48px))}
.section-step-list>.section-column{padding-left:52px}
.section-step-list>.section-column::before{font-size:14px}
.section-column .section-headline{font-size:25px}
.section-body{margin-top:20px;font-size:16px}
.section-column-grid{gap:32px}
.document-bottom{--px:20px;--py:24px;flex-wrap:wrap;min-height:86px}
.shade{background:linear-gradient(0deg,color-mix(in srgb,var(--ink) ${Math.round(t.shadeStrength * 95)}%,transparent) 0%,color-mix(in srgb,var(--ink) ${Math.round(t.shadeStrength * 70)}%,transparent) 50%,transparent 85%)}
}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
}

/** The page: `background` is the dithered canvas snippet (see buildEmbed, placement "page"). */
export function buildLanding(l: Landing, background: string, palette: string[] = [], opts: { editor?: boolean } = {}): string {
  const roots: Record<string, EditableRoot> = l.html.trim() ? {} : Object.fromEntries(
    [...REGION_IDS.map((region) => `page:${region}`), ...l.sections.map((section) => section.id)].map((id) => [id, getEditableRoot(l, id)]),
  );
  const content = l.html.trim() ? `<div class="page">${l.html}</div>` : contentHtml(l, roots);
  const localCss = Object.values(roots).filter((root) => !root.generated).map((root) => scopeCss(root.css, root.id)).join("\n").replace(/</g, "\\3c ");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(l.title || l.brand)}</title>
${l.description ? `<meta name="description" content="${attr(l.description)}">\n` : ""}<meta name="theme-color" content="${l.tokens.ink}">
${fontLink(l.fonts)}
<style>
${styles(l, palette)}
${l.css}
${localCss}
</style>
</head>
<body>
${background}
<div class="shade" aria-hidden="true"></div>
${fxOn(l) ? '<canvas class="fx" aria-hidden="true"></canvas>' : ""}
${content}
${fxOn(l) ? `<script>${fxScript(l, palette)}</script>` : ""}
${opts.editor && !l.html.trim() ? `<style>${EDITOR_CSS}</style><script>${editorScript(roots)}</script>` : ""}
</body>
</html>
`;
}

const fxOn = (l: Landing): boolean => l.tokens.ambient || l.tokens.wordmark !== "none";

/* Opt-in geometric marks and the wordmark's dither/pixel fills share the
   coarse canvas. Pointer interaction belongs to the background renderer. */
function fxScript(l: Landing, palette: string[]): string {
  const lit = palette.filter((c) => HEX.test(c) && luminance(c) > 0.02);
  const cfg = {
    ambient: l.tokens.ambient,
    mark: l.tokens.wordmark,
    scrolls: l.sections.length > 0,
    ramp: lit.length >= 2 ? lit : [l.tokens.muted, l.tokens.accent, l.tokens.fg],
    accent: l.tokens.accent,
    fg: l.tokens.fg,
    muted: l.tokens.muted,
  };
  return FX_RUNTIME.replace("__CFG__", JSON.stringify(cfg));
}

// Plain ES5-ish, like the background runtime.
const FX_RUNTIME = `(function(){
var C=__CFG__,cv=document.querySelector(".fx"),g=cv.getContext("2d"),P=3,W=0,H=0;
var col={f:C.fg,a:C.accent,m:C.muted};
var still=matchMedia("(prefers-reduced-motion: reduce)").matches;
var M=null,parts=[],pm={x:-1e4,y:-1e4};
function rgb(h){return[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]}
var RAMP=C.ramp.map(rgb);
// The wordmark: fit the brand to the row's width, then (for dither and pixel) rasterise
// it onto the grid as a mask; the span only holds the space.
function mark(){var wm=document.querySelector('[data-section-id="page:wordmark"]'),sp=wm&&wm.firstElementChild;if(!wm||!sp||wm.children.length!==1||sp.localName!=="span"||getComputedStyle(wm).display==="none"){M=null;return}
var fs=parseFloat(getComputedStyle(sp).fontSize);if(wm.hasAttribute("data-wordmark-fit")){sp.style.fontSize="";fs=parseFloat(getComputedStyle(sp).fontSize);var k=wm.clientWidth/Math.max(1,sp.scrollWidth);fs=Math.min(fs*k*.995,innerHeight*.2);sp.style.fontSize=fs+"px";wm.style.height=fs*.8+"px"}
if(C.mark!=="dither"&&C.mark!=="pixel"){M=null;return}
var r=sp.getBoundingClientRect(),box=wm.getBoundingClientRect(),cs=getComputedStyle(sp),ox=Math.floor(r.left/P),mw=Math.ceil(r.width/P)+2,mh=Math.ceil(fs/P);
var oc=document.createElement("canvas");oc.width=mw;oc.height=mh;var o=oc.getContext("2d");o.font=cs.fontWeight+" "+(fs/P)+"px "+cs.fontFamily;
try{o.letterSpacing=(parseFloat(cs.letterSpacing)||0)/P+"px"}catch(e){}
// Caps sit in the box (line-height .8); descenders hang below it, into the gap.
o.fillStyle="#fff";o.textBaseline="alphabetic";o.fillText(sp.textContent,0,fs*.76/P);
var a=o.getImageData(0,0,mw,mh).data,m=new Uint8Array(mw*mh);for(var i=0;i<mw*mh;i++)m[i]=a[i*4+3]>110?1:0;
M={x:ox,y:Math.round((box.top+(C.scrolls?scrollY:0))/P),w:mw,h:mh,m:m,img:g.createImageData(mw,mh)};
if(C.mark==="pixel"){var S=Math.max(2,Math.round(mw/150)),old=parts;parts=[];for(var y=0;y<mh;y+=S)for(var x=0;x<mw;x+=S){if(!m[y*mw+x])continue;var pr=old[parts.length];
parts.push({hx:M.x+x,hy:M.y+y,x:pr?pr.x:M.x+Math.random()*mw,y:pr?pr.y:H+Math.random()*mh*2,vx:0,vy:0,seed:Math.random(),s:S-1})}
if(still)parts.forEach(function(p){p.x=p.hx;p.y=p.hy})}}
function size(){W=Math.ceil(innerWidth/P);H=Math.ceil(innerHeight/P);cv.width=W;cv.height=H;mark()}
size();addEventListener("resize",size);if(document.fonts)document.fonts.ready.then(size);
addEventListener("pointermove",function(e){pm.x=e.clientX/P;pm.y=(e.clientY+(C.scrolls?scrollY:0))/P},{passive:true});
document.documentElement.addEventListener("pointerleave",function(){pm.x=pm.y=-1e4});
var B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
var marks=[
["..a..","..a..","aaaaa","..a..","..a.."],
["..m..",".m.m.","m...m",".m.m.","..m.."],
[".fff.","f...f","f...f",".fff."],
["aaaaa"],
["mm","mm"]
];
var last=performance.now(),t=0;
function frame(now){requestAnimationFrame(frame);if(document.hidden)return;
var dt=Math.min(.05,(now-last)/1000);last=now;t+=dt;
g.clearRect(0,0,W,H);
if(M&&C.mark==="dither"){var d=M.img.data,n=RAMP.length;for(var yy=0;yy<M.h;yy++)for(var xx=0;xx<M.w;xx++){var q=(yy*M.w+xx)*4;if(!M.m[yy*M.w+xx]){d[q+3]=0;continue}
var gx=M.x+xx,gy=M.y+yy,v=.5+.25*Math.sin(gx*.07+t*1.1+Math.sin(gy*.13-t*.7)*2)+.25*Math.sin((gx+gy)*.045-t*.9);
var lv=Math.max(0,Math.min(n-1,Math.floor(v*(n-1)+B[(gx&3)+(gy&3)*4]/16))),c=RAMP[lv];d[q]=c[0];d[q+1]=c[1];d[q+2]=c[2];d[q+3]=255}
g.putImageData(M.img,M.x,M.y)}
if(M&&C.mark==="pixel"){var reach=14*(parts[0]?parts[0].s+1:3),nr=RAMP.length;
for(var pi=0;pi<parts.length;pi++){var p=parts[pi];if(!still){if(t>(p.hx/W)*.9+p.seed*.25){p.vx+=(p.hx-p.x)*.06;p.vy+=(p.hy-p.y)*.06}
var ddx=p.x-pm.x,ddy=p.y-pm.y,dd=ddx*ddx+ddy*ddy;if(dd<reach*reach){var dl=Math.sqrt(dd)||1,push=(1-dl/reach)*3.2;p.vx+=ddx/dl*push;p.vy+=ddy/dl*push}
p.vx*=.8;p.vy*=.8;p.x+=p.vx;p.y+=p.vy}
var wv=Math.sin(p.hx*.036-t*2.2+p.hy*.06)*.5+.5,ci=RAMP[Math.min(nr-1,Math.floor(wv*nr))];g.fillStyle="rgb("+ci[0]+","+ci[1]+","+ci[2]+")";g.fillRect(Math.round(p.x),Math.round(p.y),p.s,p.s)}}
if(C.ambient){for(var i=0;i<8;i++){var sp=marks[i%marks.length],x=((i*.137+.08)*W+(still?0:t*(i%2?1:-1)*1.5)+W)%W,y=(.12+(i*.113)% .7)*H;
g.globalAlpha=.45;for(var r=0;r<sp.length;r++)for(var c=0;c<sp[r].length;c++){var ch=sp[r].charAt(c);if(ch!=="."){g.fillStyle=col[ch];g.fillRect(Math.round(x)+c,Math.round(y)+r,1,1)}}}g.globalAlpha=1}
}
requestAnimationFrame(frame)})();`;

// ---- presets ----

/* Whole looks for a page: a background preset, a layout, type, colour and
   effects. Applying one keeps the copy (brand, headline, links) and replaces
   everything else; `fromPalette` presets take their colours from the
   background, so they always sit on it. */

export type LandingPreset = {
  id: string;
  name: string;
  /** A background preset id (see PRESETS). */
  background: string;
  fromPalette?: boolean;
  style: Pick<LandingPatch, "layout" | "fonts" | "tokens" | "corners" | "hidden" | "place">;
};

export const LANDING_PRESETS: LandingPreset[] = [
  {
    id: "editorial",
    name: "Editorial",
    background: "paper-folds",
    style: {
      hidden: ["eyebrow", "corner1", "corner2"],
      layout: "left",
      fonts: { display: "Instrument Sans", body: "Inter", mono: "Geist Mono" },
      tokens: {
        fg: "#f7f3ee",
        muted: "#b9b4c4",
        accent: "#f271de",
        accentFg: "#12071a",
        ink: "#050507",
        shade: "side",
        shadeStrength: 0.75,
        radius: 0,
        buttonStyle: "solid",
        headlineWeight: 500,
        tracking: -0.05,
        ambient: false,
      },
    },
  },
  {
    id: "cobalt-poster",
    name: "Cobalt Poster",
    background: "deep-sea",
    style: {
      layout: "poster",
      fonts: { display: "Sora", body: "Instrument Sans", mono: "JetBrains Mono" },
      tokens: {
        fg: "#fafaf8",
        muted: "#a1a1aa",
        accent: "#93a5ff",
        accentFg: "#18181b",
        ink: "#000000",
        shade: "bottom",
        shadeStrength: 0.92,
        radius: 10,
        buttonStyle: "solid",
        headlineWeight: 700,
        tracking: -0.045,
        accentStyle: "outline",
        ambient: false,
      },
    },
  },
  {
    id: "signal-wordmark",
    name: "Signal Wordmark",
    background: "paper-folds",
    style: {
      layout: "poster",
      fonts: { display: "Sora", body: "Inter", mono: "JetBrains Mono" },
      tokens: {
        fg: "#f7f3ee",
        muted: "#b9b4c4",
        accent: "#f271de",
        accentFg: "#12071a",
        ink: "#050507",
        shade: "bottom",
        shadeStrength: 0.85,
        radius: 8,
        buttonStyle: "glass",
        headlineScale: 0.8,
        headlineWeight: 700,
        tracking: -0.05,
        accentStyle: "gradient",
        wordmark: "dither",
        ambient: false,
      },
    },
  },
  {
    id: "ink-swarm",
    name: "Ink Swarm",
    background: "ink-horizon",
    style: {
      layout: "left",
      fonts: { display: "Archivo Black", body: "Inter", mono: "Space Mono" },
      tokens: {
        fg: "#ffffff",
        muted: "#a3a3a3",
        accent: "#ffffff",
        accentFg: "#000000",
        ink: "#000000",
        shade: "side",
        shadeStrength: 0.8,
        radius: 0,
        buttonStyle: "pixel",
        headlineScale: 0.9,
        headlineWeight: 400,
        tracking: -0.02,
        uppercase: true,
        accentStyle: "outline",
        wordmark: "pixel",
        ambient: false,
      },
    },
  },
  {
    id: "scanline",
    name: "Scanline",
    background: "northern-lights",
    fromPalette: true,
    style: {
      layout: "center",
      fonts: { display: "Unbounded", body: "Inter", mono: "JetBrains Mono" },
      tokens: {
        shade: "vignette",
        shadeStrength: 0.85,
        radius: 24,
        buttonStyle: "solid",
        headlineScale: 0.85,
        headlineWeight: 600,
        tracking: -0.04,
        wordmark: "scan",
        ambient: false,
      },
    },
  },
  {
    id: "quiet-serif",
    name: "Quiet Serif",
    background: "deep-sea",
    fromPalette: true,
    style: {
      hidden: ["eyebrow", "nav", "corner1", "corner2"],
      layout: "center",
      fonts: { display: "Instrument Serif", body: "Inter", mono: "IBM Plex Mono" },
      tokens: {
        shade: "vignette",
        shadeStrength: 0.9,
        radius: 0,
        buttonStyle: "solid",
        headlineScale: 1.2,
        headlineWeight: 400,
        tracking: -0.02,
        italicAccent: true,
        ambient: false,
      },
    },
  },
  {
    id: "arcade",
    name: "Arcade",
    background: "synth-sunset",
    fromPalette: true,
    style: {
      layout: "bottom",
      fonts: { display: "Press Start 2P", body: "Space Mono", mono: "VT323" },
      tokens: {
        shade: "bottom",
        shadeStrength: 0.8,
        radius: 0,
        buttonStyle: "pixel",
        headlineScale: 0.55,
        headlineWeight: 400,
        tracking: 0,
        uppercase: true,
        ambient: false,
      },
    },
  },
  {
    id: "terminal",
    name: "Terminal",
    background: "terminal",
    fromPalette: true,
    style: {
      layout: "split",
      fonts: { display: "JetBrains Mono", body: "JetBrains Mono", mono: "JetBrains Mono" },
      tokens: {
        shade: "full",
        shadeStrength: 0.55,
        radius: 0,
        buttonStyle: "outline",
        headlineScale: 0.8,
        headlineWeight: 700,
        tracking: -0.06,
        wordmark: "scan",
        ambient: false,
      },
    },
  },
  {
    id: "minimal",
    name: "Minimal",
    background: "ink-horizon",
    style: {
      layout: "center",
      hidden: ["eyebrow", "nav", "note", "socials", "footer", "corner1", "corner2"],
      fonts: { display: "Geist", body: "Geist", mono: "Geist Mono" },
      tokens: {
        fg: "#ffffff",
        muted: "#b5b5b5",
        accent: "#ffffff",
        accentFg: "#000000",
        ink: "#000000",
        shade: "vignette",
        shadeStrength: 0.9,
        radius: 40,
        buttonStyle: "solid",
        headlineScale: 1.1,
        headlineWeight: 600,
        tracking: -0.055,
        accentStyle: "outline",
        ambient: false,
      },
    },
  },
  {
    id: "coordinates",
    name: "Coordinates",
    background: "soft-horizon",
    style: {
      layout: "bottom",
      corners: ["+ 41.9028° N, 12.4964° E", "An independent studio ↗"],
      place: { eyebrow: { x: 0, y: 0.12, ax: 0, ay: 0 }, note: { x: 1, y: 0.12, ax: 1, ay: 0 } },
      hidden: ["nav"],
      fonts: { display: "Space Grotesk", body: "Inter", mono: "IBM Plex Mono" },
      tokens: {
        fg: "#f7f3ee",
        muted: "#b9b4c4",
        accent: "#f271de",
        accentFg: "#12071a",
        ink: "#050507",
        shade: "bottom",
        shadeStrength: 0.85,
        radius: 2,
        buttonStyle: "outline",
        headlineScale: 1,
        headlineWeight: 500,
        tracking: -0.05,
        ambient: false,
      },
    },
  },
  {
    id: "billboard",
    name: "Billboard",
    background: "lava-lamp",
    fromPalette: true,
    style: {
      layout: "stack",
      hidden: ["sub", "eyebrow", "corner1", "corner2"],
      place: { note: { x: 1, y: 0.82, ax: 1, ay: 1 } },
      fonts: { display: "Syne", body: "Inter", mono: "Space Mono" },
      tokens: {
        shade: "bottom",
        shadeStrength: 0.8,
        radius: 0,
        buttonStyle: "solid",
        headlineScale: 0.95,
        headlineWeight: 800,
        tracking: -0.04,
        uppercase: true,
        ambient: false,
      },
    },
  },
  {
    id: "right-aligned",
    name: "Right Aligned",
    background: "northern-lights",
    fromPalette: true,
    style: {
      layout: "right",
      hidden: ["corner1", "corner2"],
      fonts: { display: "Manrope", body: "Public Sans", mono: "Roboto Mono" },
      tokens: { shade: "side", headlineWeight: 600, tracking: -0.035, ambient: false },
    },
  },
  {
    id: "inset",
    name: "Inset",
    background: "paper-folds",
    fromPalette: true,
    style: {
      layout: "inset",
      hidden: ["corner1", "corner2"],
      fonts: { display: "Source Serif 4", body: "Source Sans 3", mono: "Source Code Pro" },
      tokens: { shade: "none", headlineWeight: 600, tracking: -0.025, ambient: false },
    },
  },
  {
    id: "compact",
    name: "Compact",
    background: "paper",
    fromPalette: true,
    style: {
      layout: "compact",
      hidden: ["corner1", "corner2", "note"],
      fonts: { display: "Figtree", body: "Hanken Grotesk", mono: "Geist Mono" },
      tokens: { shade: "full", headlineWeight: 600, tracking: -0.035, ambient: false },
    },
  },
];

/** `preset`'s look over `current`'s copy. `palette` is the preset background's. */
export function applyLandingPreset(current: Landing, preset: LandingPreset, palette: string[]): Landing {
  const tokens = { ...LANDING_DEFAULTS.tokens, ...(preset.fromPalette ? tokensFromPalette(palette) : {}), ...preset.style.tokens };
  return patchLanding(current, {
    layout: preset.style.layout,
    fonts: { ...LANDING_DEFAULTS.fonts, ...preset.style.fonts },
    tokens,
    corners: preset.style.corners ?? current.corners,
    hidden: preset.style.hidden ?? [],
    place: preset.style.place ?? {},
    css: "",
    html: "",
  });
}

// ---- in-preview editing ----

/* Only in the app's preview, never in an export. The page tells the app what
   the person did, through postMessage: the app owns the recipe and rebuilds.
     { dither: "move", id, place }   a part dragged to a new spot
     { dither: "text", key, value }  text edited in place (key: field, or cta:i / nav:i)
     { dither: "remove", id }        a part deleted (or an item: cta:i, nav:i, social:i) */

export type EditorMessage =
  | { dither: "move"; id: ComponentId; place: Place }
  | { dither: "text"; key: string; value: string }
  | { dither: "remove"; id: string }
  | { dither: "section-text"; id: string; key: "headline" | "body"; value: string; item?: number }
  | { dither: "section-select"; id: string | null }
  | { dither: "element-select"; id: string; node: string; revision: string; info: ElementInfo }
  | { dither: "element-action"; id: string; node: string; revision: string; change: ElementChange }
  | { dither: "section-html"; id: string; revision: string; html: string; selectedNode: string | null };

const TEXT_FIELDS = ["headline", "sub", "eyebrow", "note", "footer", "brand"] as const;
const COMPONENT_REGION: Partial<Record<string, RegionId>> = {
  brand: "header", nav: "header",
  eyebrow: "hero", headline: "hero", sub: "hero", ctas: "hero", note: "hero",
  footer: "footer", socials: "footer",
  wordmark: "wordmark", corner1: "corner1", corner2: "corner2",
  cta: "hero", social: "footer",
};

/** A preview edit applied to the recipe. Unknown or malformed edits change nothing. */
export function applyEdit(l: Landing, m: EditorMessage): Landing {
  if (!isEditorMessage(m)) return l;
  if (m.dither === "section-select" || m.dither === "element-select") return l;
  if (m.dither === "section-html" || m.dither === "element-action") {
    const region = regionFor(m.id);
    if (!region && !l.sections.some((section) => section.id === m.id)) return l;
    const root = getEditableRoot(l, m.id);
    if (m.revision !== root.revision) return l;
    return m.dither === "section-html"
      ? applySectionOperation(l, { op: "compose", id: m.id, html: m.html })
      : applySectionOperation(l, { op: "element", id: m.id, node: m.node, change: m.change });
  }
  if (m.dither === "section-text") {
    const section = l.sections.find((entry) => entry.id === m.id);
    if (!section || section.composition !== undefined) return l;
    if (m.item === undefined) return applySectionOperation(l, { op: "edit", id: m.id, patch: { [m.key]: m.value } });
    if (!section.items[m.item]) return l;
    return applySectionOperation(l, {
      op: "edit",
      id: m.id,
      patch: { items: section.items.map((item, index) => index === m.item ? { ...item, [m.key]: m.value } : item) },
    });
  }
  if (m.dither === "move") {
    return patchLanding(l, { place: { ...l.place, [m.id]: m.place } });
  }
  if (m.dither === "text") {
    const region = COMPONENT_REGION[m.key.split(":")[0]!];
    if (region && l.regions?.[region] !== undefined) return l;
    const value = String(m.value);
    if ((TEXT_FIELDS as readonly string[]).includes(m.key)) {
      const key = m.key as (typeof TEXT_FIELDS)[number];
      return patchLanding(l, { [key]: value, ...(key === "brand" && l.title === l.brand ? { title: value } : {}) });
    }
    if (m.key === "corner1") return patchLanding(l, { corners: [value, l.corners[1]] });
    if (m.key === "corner2") return patchLanding(l, { corners: [l.corners[0], value] });
    const [list, at] = m.key.split(":");
    const i = Number(at);
    if (list === "cta" && l.ctas[i]) return patchLanding(l, { ctas: l.ctas.map((c, j) => (j === i ? { ...c, label: value } : c)) });
    if (list === "nav" && l.nav[i]) return patchLanding(l, { nav: l.nav.map((n, j) => (j === i ? { ...n, label: value } : n)) });
    return l;
  }
  if (m.dither === "remove") {
    if (m.id.startsWith("section:")) {
      const id = m.id.slice(8);
      if (regionFor(id)) return applySectionOperation(l, { op: "element", id, node: "root", change: { kind: "remove" } });
      return l.sections.some((section) => section.id === id) ? applySectionOperation(l, { op: "remove", id }) : l;
    }
    const [list, at] = m.id.split(":");
    const region = COMPONENT_REGION[list!];
    if (region && l.regions?.[region] !== undefined) return l;
    const i = Number(at);
    if (list === "cta") return patchLanding(l, { ctas: l.ctas.filter((_, j) => j !== i) });
    if (list === "nav") return patchLanding(l, { nav: l.nav.filter((_, j) => j !== i) });
    if (list === "social") return patchLanding(l, { socials: l.socials.filter((_, j) => j !== i) });
    return isComponent(m.id) ? patchLanding(l, { hidden: [...l.hidden, m.id] }) : l;
  }
  return l;
}

function isElementChange(value: unknown): value is ElementChange {
  if (!value || typeof value !== "object") return false;
  const change = value as Record<string, unknown>;
  if (change.kind === "remove") return true;
  if (change.kind === "text") return typeof change.value === "string" && change.value.length <= 16_000_000;
  if (change.kind === "html") return typeof change.html === "string" && change.html.length <= 16_000_000;
  if (change.kind === "insert") return typeof change.html === "string" && change.html.length <= 16_000_000
    && ["before", "after", "start", "end"].includes(change.where as string);
  if (change.kind === "attributes" || change.kind === "style") return !!change.values && typeof change.values === "object" && !Array.isArray(change.values)
    && Object.values(change.values).every((entry) => entry === null || typeof entry === "string");
  return false;
}

function isElementInfo(value: unknown): value is ElementInfo {
  if (!value || typeof value !== "object") return false;
  const info = value as Record<string, unknown>;
  return ["node", "tag", "text", "html"].every((key) => typeof info[key] === "string")
    && [info.attributes, info.style].every((record) => !!record && typeof record === "object" && !Array.isArray(record) && Object.values(record).every((entry) => typeof entry === "string"))
    && Array.isArray(info.ancestors) && info.ancestors.every((entry) => entry && typeof entry === "object"
      && ["node", "tag", "label"].every((key) => typeof entry[key] === "string"));
}

export function isEditorMessage(v: unknown): v is EditorMessage {
  if (!v || typeof v !== "object") return false;
  const m = v as Record<string, unknown>;
  if (m.dither === "section-select") return m.id === null || isRootId(m.id);
  if (m.dither === "section-html") return isRootId(m.id) && typeof m.revision === "string" && typeof m.html === "string" && m.html.length <= 16_000_000
    && (m.selectedNode === null || typeof m.selectedNode === "string");
  if (m.dither === "element-action" || m.dither === "element-select") {
    if (!isRootId(m.id) || typeof m.node !== "string" || typeof m.revision !== "string") return false;
    return m.dither === "element-action" ? isElementChange(m.change) : isElementInfo(m.info) && m.info.node === m.node;
  }
  if (m.dither === "section-text") return typeof m.id === "string" && SECTION_ID.test(m.id)
    && (m.key === "headline" || m.key === "body") && typeof m.value === "string"
    && (m.item === undefined || typeof m.item === "number" && Number.isInteger(m.item) && m.item >= 0);
  if (m.dither === "move") {
    if (!isComponent(m.id) || !m.place || typeof m.place !== "object") return false;
    const place = m.place as Record<string, unknown>;
    return ["x", "y", "ax", "ay"].every((key) => typeof place[key] === "number" && Number.isFinite(place[key]))
      && (place.w === undefined || typeof place.w === "number" && Number.isFinite(place.w));
  }
  if (m.dither === "text") return typeof m.key === "string" && typeof m.value === "string"
    && ((TEXT_FIELDS as readonly string[]).includes(m.key) || m.key === "corner1" || m.key === "corner2" || /^(cta|nav):[0-9]+$/.test(m.key));
  if (m.dither === "remove") return isComponent(m.id) || typeof m.id === "string"
    && (/^(cta|nav|social):[0-9]+$/.test(m.id) || m.id.startsWith("section:") && isRootId(m.id.slice(8)));
  return false;
}

// ---- randomize ----

/* Type pairings that hold together, with the weight the display face wants
   and how it likes to be set. */
export const PAIRINGS: { display: string; body: string; mono: string; weight: number; tracking: number; caps?: boolean; serif?: boolean; scale?: number }[] = [
  { display: "Instrument Sans", body: "Inter", mono: "Geist Mono", weight: 600, tracking: -0.04 },
  { display: "Manrope", body: "Public Sans", mono: "Roboto Mono", weight: 600, tracking: -0.035 },
  { display: "Plus Jakarta Sans", body: "DM Sans", mono: "DM Mono", weight: 700, tracking: -0.04 },
  { display: "Work Sans", body: "Source Sans 3", mono: "Source Code Pro", weight: 600, tracking: -0.035 },
  { display: "Figtree", body: "Hanken Grotesk", mono: "Geist Mono", weight: 600, tracking: -0.035 },
  { display: "Outfit", body: "Onest", mono: "Inconsolata", weight: 600, tracking: -0.03 },
  { display: "Source Serif 4", body: "Source Sans 3", mono: "Source Code Pro", weight: 600, tracking: -0.025, serif: true },
  { display: "Newsreader", body: "DM Sans", mono: "DM Mono", weight: 500, tracking: -0.025, serif: true, scale: 1.1 },
  { display: "Lora", body: "Public Sans", mono: "Roboto Mono", weight: 500, tracking: -0.02, serif: true },
  { display: "Libre Baskerville", body: "Work Sans", mono: "IBM Plex Mono", weight: 400, tracking: -0.025, serif: true },
  { display: "Crimson Pro", body: "Instrument Sans", mono: "Inconsolata", weight: 600, tracking: -0.02, serif: true, scale: 1.1 },
  { display: "Bodoni Moda", body: "Manrope", mono: "Geist Mono", weight: 500, tracking: -0.03, serif: true },
  { display: "Space Grotesk", body: "Inter", mono: "JetBrains Mono", weight: 500, tracking: -0.05 },
  { display: "Sora", body: "Instrument Sans", mono: "JetBrains Mono", weight: 700, tracking: -0.045 },
  { display: "Syne", body: "Inter", mono: "Space Mono", weight: 700, tracking: -0.03, caps: true },
  { display: "Unbounded", body: "Inter", mono: "JetBrains Mono", weight: 600, tracking: -0.04, scale: 0.85 },
  { display: "Archivo Black", body: "Inter", mono: "Space Mono", weight: 400, tracking: -0.02, caps: true, scale: 0.9 },
  { display: "Instrument Serif", body: "Inter", mono: "IBM Plex Mono", weight: 400, tracking: -0.02, serif: true, scale: 1.2 },
  { display: "DM Serif Display", body: "Inter", mono: "IBM Plex Mono", weight: 400, tracking: -0.02, serif: true, scale: 1.05 },
  { display: "Fraunces", body: "Inter", mono: "JetBrains Mono", weight: 600, tracking: -0.04, serif: true },
  { display: "Bricolage Grotesque", body: "Inter", mono: "Geist Mono", weight: 700, tracking: -0.05 },
  { display: "Geist", body: "Geist", mono: "Geist Mono", weight: 600, tracking: -0.05 },
  { display: "JetBrains Mono", body: "JetBrains Mono", mono: "JetBrains Mono", weight: 700, tracking: -0.06, scale: 0.8 },
  { display: "Press Start 2P", body: "Space Mono", mono: "VT323", weight: 400, tracking: 0, caps: true, scale: 0.55 },
  { display: "Pixelify Sans", body: "Space Mono", mono: "Silkscreen", weight: 600, tracking: -0.02, scale: 0.95 },
];

/* Spots the layouts leave free, for small parts pulled out of the flow. */
const SLOTS: Record<string, Place> = {
  rightTop: { x: 1, y: 0.1, ax: 1, ay: 0 },
  rightMid: { x: 1, y: 0.48, ax: 1, ay: 0.5 },
  rightLow: { x: 1, y: 0.82, ax: 1, ay: 1 },
  leftTop: { x: 0, y: 0.12, ax: 0, ay: 0 },
  centerTop: { x: 0.5, y: 0.1, ax: 0.5, ay: 0 },
};
const FREE_SLOTS: Record<LayoutId, string[]> = {
  left: ["rightTop", "rightMid", "rightLow"],
  right: ["leftTop", "centerTop"],
  inset: ["rightTop", "leftTop"],
  compact: [],
  center: ["rightTop", "leftTop"],
  bottom: ["rightTop", "rightMid", "centerTop"],
  split: ["rightTop", "leftTop", "centerTop"],
  stack: ["rightLow"],
  poster: ["rightTop", "rightMid"],
};
const SHADE_FOR: Record<LayoutId, ShadeId[]> = {
  left: ["side", "side", "bottom"],
  right: ["side", "full"],
  inset: ["vignette", "none"],
  compact: ["side", "full"],
  center: ["vignette", "full"],
  bottom: ["bottom"],
  split: ["bottom", "side"],
  stack: ["bottom", "full"],
  poster: ["bottom"],
};

/**
 * A fresh composition over the same copy: layout, which parts show and where
 * the small ones sit, type, buttons, effects, and colours from the background.
 * `backgrounds` are the preset ids to choose from, with their palettes.
 */
export function randomLanding(
  current: Landing,
  seed: number,
  backgrounds: { id: string; palette: string[] }[],
): { landing: Landing; background: string | null } {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const chance = (p: number): boolean => r() < p;

  const bg = backgrounds.length ? pick(backgrounds) : null;
  const layout = pick(LAYOUTS).id;
  const type = pick(PAIRINGS);
  const pixelType = type.display === "Press Start 2P" || type.display === "Pixelify Sans";
  const buttonStyle: ButtonStyleId = pixelType ? "pixel" : pick(["solid", "solid", "outline", "glass", "pixel"] as const);
  const wordmark: WordmarkId = chance(0.35) && layout !== "stack" ? pick(["scan", "dither", "pixel"] as const) : "none";

  // Which parts show: the headline and the buttons always; the rest by taste.
  const hidden: ComponentId[] = [];
  if (chance(0.4)) hidden.push("eyebrow");
  if (chance(0.3)) hidden.push("note");
  if (chance(0.35)) hidden.push("nav");
  if (chance(0.2)) hidden.push("socials");
  if (chance(0.15)) hidden.push("sub");
  if (chance(0.6)) hidden.push("corner1");
  if (chance(0.7)) hidden.push("corner2");
  if (wordmark !== "none" && chance(0.5)) hidden.push("footer");

  // Pull one or two small parts into free spots.
  const place: Partial<Record<ComponentId, Place>> = {};
  const movable = (["note", "eyebrow", "socials"] as const).filter((c) => !hidden.includes(c));
  const slots = [...FREE_SLOTS[layout]];
  if (hidden.includes("nav")) slots.push("rightTop");
  for (const c of movable) {
    if (!slots.length || !chance(0.35)) continue;
    const at = Math.floor(r() * slots.length);
    const [slot] = slots.splice(at, 1);
    if (slot && SLOTS[slot]) place[c] = SLOTS[slot];
  }

  const palette = bg?.palette ?? [];
  const colours = palette.length ? tokensFromPalette(palette) : {};
  const landing = patchLanding(current, {
    layout,
    hidden,
    place,
    css: "",
    html: "",
    fonts: { display: type.display, body: type.body, mono: type.mono },
    tokens: {
      ...LANDING_DEFAULTS.tokens,
      ...colours,
      shade: pick(SHADE_FOR[layout]),
      shadeStrength: 0.7 + r() * 0.25,
      radius: buttonStyle === "pixel" ? 0 : pick([0, 4, 8, 12, 24]),
      buttonStyle,
      headlineScale: (type.scale ?? 1) * (wordmark !== "none" ? 0.8 : 0.9 + r() * 0.25),
      headlineWeight: type.weight,
      tracking: type.tracking,
      uppercase: Boolean(type.caps) && chance(0.6),
      italicAccent: Boolean(type.serif) && chance(0.7),
      accentStyle: pick(["color", "color", "outline", "gradient"] as const),
      wordmark,
      ambient: false,
    },
  });
  return { landing, background: bg?.id ?? null };
}
