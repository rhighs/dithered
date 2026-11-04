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

/* Landing pages: one screen, no scroll. A dithered background fills the
   viewport (the background tab's design, as its live embed), and over it
   sits a hero: brand, a headline that carries the page, a line or two of
   copy, a couple of buttons, socials, a footer.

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
] as const;
export type LayoutId = (typeof LAYOUTS)[number]["id"];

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

export const POINTERS = [
  { id: "footer", label: "Footer", hint: "A dithered glow follows the pointer along the footer; the art stays still" },
  { id: "background", label: "Background", hint: "The art itself reacts, with the background design's pointer effect" },
  { id: "none", label: "None", hint: "Nothing follows the pointer" },
] as const;
export type PointerId = (typeof POINTERS)[number]["id"];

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
  /** Where the pointer effect lives. */
  pointer: PointerId;
  /** Little pixel ships, UFOs, satellites and shooting stars crossing the sky. */
  sky: boolean;
};

export type Landing = {
  layout: LayoutId;
  /** Shown top-left. */
  brand: string;
  /** Inline SVG markup for the logo mark, or "" for the default pixel mark, or "none". */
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
  brand: "Orbital",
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
  footer: "© 2026 Orbital",
  corners: ["+ All systems nominal", "Built in orbit ↗"],
  fonts: { display: "Space Grotesk", body: "Inter", mono: "JetBrains Mono" },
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
    pointer: "footer",
    sky: true,
  },
  hidden: [],
  place: {},
  css: "",
  html: "",
  title: "Orbital",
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

/** `patch` over `base`, every field checked; tokens and fonts merge key by key. */
export function patchLanding(base: Landing, patch: LandingPatch): Landing {
  const t = { ...base.tokens, ...patch.tokens };
  const f = { ...base.fonts, ...patch.fonts };
  const links = (v: unknown, fallback: Link[]): Link[] =>
    Array.isArray(v) ? v.slice(0, 6).map((l) => ({ label: str(l?.label, "", 60), href: str(l?.href, "#", 500) })) : fallback;
  return {
    layout: oneOf(LAYOUTS, patch.layout ?? base.layout, base.layout),
    brand: str(patch.brand, base.brand, 60),
    mark: str(patch.mark, base.mark, 20000),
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
    fonts: { display: str(f.display, "Space Grotesk", 60), body: str(f.body, "Inter", 60), mono: str(f.mono, "JetBrains Mono", 60) },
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
      pointer: oneOf(POINTERS, t.pointer, base.tokens.pointer),
      sky: typeof t.sky === "boolean" ? t.sky : base.tokens.sky,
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
        : `linear-gradient(90deg, ${a(0.95)} 0%, ${a(0.8)} 28%, ${a(0.35)} 52%, transparent 72%), linear-gradient(0deg, ${a(0.8)}, transparent 22%)`;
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
.btn.primary{background:var(--accent);color:var(--accent-fg);box-shadow:0 6px 30px color-mix(in srgb,var(--accent) 25%,transparent)}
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
};

function heroHtml(l: Landing): string {
  const on = (c: ComponentId): boolean => !l.hidden.includes(c);
  const eyebrow = l.eyebrow && on("eyebrow") ? `<p class="eyebrow" data-c="eyebrow"><span class="pip"></span><span data-edit="eyebrow">${esc(l.eyebrow)}</span></p>` : "";
  const h1 = l.headline && on("headline") ? `<h1 data-c="headline" data-edit="headline">${headlineHtml(l.headline)}</h1>` : "";
  const sub = l.sub && on("sub") ? `<p class="sub" data-c="sub" data-edit="sub">${esc(l.sub)}</p>` : "";
  const buttons = on("ctas")
    ? l.ctas
        .map((c, i) =>
          c.label
            ? `<a class="btn ${c.kind}" href="${attr(c.href)}" data-item="cta:${i}"><span data-edit="cta:${i}">${esc(c.label)}</span>${c.kind === "primary" ? ' <span class="arr" aria-hidden="true">↗</span>' : ""}</a>`
            : "",
        )
        .join("")
    : "";
  const ctas = buttons ? `<div class="ctas" data-c="ctas">${buttons}</div>` : "";
  // A satellite circling a pip, and the line typing itself out in mono.
  const note =
    l.note && on("note")
      ? `<span class="note" data-c="note"><span class="orbit" aria-hidden="true"><i></i></span><span class="type" data-edit="note" style="--n:${[...l.note].length}">${esc(l.note)}</span></span>`
      : "";
  const act = ctas || note ? `<div class="act">${ctas}${note}</div>` : "";
  if (l.layout === "split") return `<section class="hero"><div class="copy">${eyebrow}${h1}</div><div class="side">${sub}${act}</div></section>`;
  if (l.layout === "poster") {
    const act2 = ctas ? `<div class="act">${ctas}</div>` : "";
    return `<section class="hero"><div class="copy">${eyebrow}${h1}</div><div class="lower">${note || "<span></span>"}<div class="pitch">${sub}${act2}</div></div></section>`;
  }
  if (l.layout === "stack") return `<section class="hero"><div class="copy">${eyebrow}${h1}</div><div class="lower">${sub}${act}</div></section>`;
  return `<section class="hero">${eyebrow}${h1}${sub}${act}</section>`;
}

function contentHtml(l: Landing): string {
  const on = (c: ComponentId): boolean => !l.hidden.includes(c);
  const mark = l.mark === "none" ? "" : l.mark.trim().startsWith("<svg") ? l.mark : PIXEL_MARK;
  const nav = on("nav")
    ? l.nav
        .map((n, i) => (n.label ? `<a class="pill" href="${attr(n.href)}" data-item="nav:${i}"><span data-edit="nav:${i}">${esc(n.label)}</span></a>` : ""))
        .join("")
    : "";
  const socials = on("socials")
    ? l.socials
        .map((s, i) => {
          const def = SOCIALS.find((x) => x.id === s.kind);
          if (!def) return "";
          const href = s.kind === "email" && s.href && !s.href.startsWith("mailto:") && s.href.includes("@") ? `mailto:${s.href}` : s.href;
          return `<a class="soc" href="${attr(href)}" aria-label="${def.label}" data-item="social:${i}">${iconSvg(def.icon as IconNode, 18)}</a>`;
        })
        .join("")
    : "";
  const [c1, c2] = l.corners;
  const brand = on("brand") && (l.brand || mark) ? `<a class="brand" href="#" data-c="brand">${mark}<span data-edit="brand">${esc(l.brand)}</span></a>` : "<span></span>";
  const wordmark = l.tokens.wordmark !== "none" && on("wordmark") && l.brand;
  return `<header class="top">${brand}${nav ? `<nav class="nav" aria-label="Main" data-c="nav">${nav}</nav>` : ""}</header>
<main class="mid">${heroHtml(l)}</main>
${wordmark ? `<div class="wm" data-c="wordmark" data-fill="${l.tokens.wordmark}" aria-hidden="true"><span>${esc(l.brand)}</span></div>` : ""}
<footer class="bottom">${l.footer && on("footer") ? `<span class="foot" data-c="footer" data-edit="footer">${esc(l.footer)}</span>` : "<span></span>"}${socials ? `<nav class="socials" aria-label="Social" data-c="socials">${socials}</nav>` : ""}</footer>
${c1 && on("corner1") ? `<div class="corner c1" data-c="corner1" data-edit="corner1">${esc(c1)}</div>` : ""}${c2 && on("corner2") ? `<div class="corner c2" data-c="corner2" data-edit="corner2">${esc(c2)}</div>` : ""}`;
}

/** Placed parts: out of flow and pinned, on screens wide enough for a composition. */
function placeCss(l: Landing): string {
  const rules = (Object.entries(l.place) as [ComponentId, Place][]).map(([id, p]) => {
    const w = p.w !== undefined ? `width:calc(${p.w} * (100% - 2 * var(--px)));max-width:none;` : "";
    return `[data-c="${id}"]{position:absolute;left:calc(var(--px) + ${p.x} * (100% - 2 * var(--px)));top:calc(var(--py) + ${p.y} * (100% - 2 * var(--py)));right:auto;bottom:auto;transform:translate(${-p.ax * 100}%,${-p.ay * 100}%);margin:0;z-index:2;${w}}`;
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
  return `:root{color-scheme:dark;--fg:${t.fg};--muted:${t.muted};--accent:${t.accent};--accent-fg:${t.accentFg};--ink:${t.ink};--radius:${t.radius}px;--hs:${t.headlineScale};--display:${fontStack(l.fonts.display, "display")};--body:${fontStack(l.fonts.body, "body")};--mono:${fontStack(l.fonts.mono, "mono")}}
*{box-sizing:border-box}
html,body{height:100%}
html{background:var(--ink)}
body{margin:0;overflow:hidden;color:var(--fg);font:400 16px/1.6 var(--body);-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
:focus-visible{outline:2px solid var(--accent);outline-offset:4px}
::selection{background:var(--accent);color:var(--accent-fg)}
.shade{position:fixed;inset:0;z-index:-1;pointer-events:none;background:${shadeCss(t, l.layout)}}
.page{position:relative;height:100vh;height:100svh;display:grid;grid-template-rows:auto 1fr auto auto;grid-template-columns:minmax(0,1fr);--px:clamp(20px,5.5vw,96px);--py:clamp(18px,3vw,40px);padding:var(--py) var(--px);gap:16px}
.top,.bottom{display:flex;align-items:center;justify-content:space-between;gap:16px}
.brand{display:inline-flex;align-items:center;gap:12px;font:600 22px/1 var(--display);letter-spacing:-.03em}
.brand svg{display:block;width:28px;height:28px}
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
.wm[data-fill="dither"] span,.wm[data-fill="pixel"] span{color:transparent}
@keyframes roll{to{background-position:0 0,300% 0}}
@keyframes sweep{from{background-position:150% 0}to{background-position:-50% 0}}
.sub{margin:24px 0 0;font-size:clamp(16px,1.3vw,20px);line-height:1.65;color:color-mix(in srgb,var(--fg) 80%,var(--muted));text-shadow:0 0 2px var(--ink),0 1px 18px var(--ink),0 0 42px var(--ink);text-wrap:pretty}
.act{display:flex;align-items:center;flex-wrap:wrap;gap:14px 22px;margin-top:30px}
.ctas{display:flex;align-items:center;flex-wrap:wrap;gap:12px}
.note{display:inline-flex;align-items:center;gap:12px;font:500 12px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--fg)}
.orbit{position:relative;flex-shrink:0;width:22px;height:22px;border:1px dashed color-mix(in srgb,var(--accent) 55%,transparent);border-radius:50%;animation:spin 3.2s linear infinite}
.orbit::before{content:"";position:absolute;inset:7px;background:var(--accent);box-shadow:0 0 12px var(--accent)}
.orbit i{position:absolute;top:-3px;left:calc(50% - 2.5px);width:5px;height:5px;background:var(--fg);box-shadow:0 0 8px var(--fg)}
@keyframes spin{to{transform:rotate(1turn)}}
.type{display:inline-block;overflow:hidden;white-space:nowrap;width:calc(var(--n) * (1ch + .08em) + 1.6ch);max-width:100%;animation:type 1.6s steps(var(--n)) .4s both}
.type::after{content:"";display:inline-block;width:.62em;height:1.05em;margin-left:.35em;vertical-align:-.18em;background:var(--accent);animation:blink 1s steps(1) infinite}
@keyframes type{from{width:0}}
@keyframes blink{50%{opacity:0}}
.bottom{font-size:12px;color:var(--muted)}
.socials{display:flex;gap:6px}
.soc{display:grid;place-items:center;width:38px;height:38px;border-radius:var(--radius);color:var(--muted);transition:color .2s,background .2s}
.soc:hover{color:var(--fg);background:color-mix(in srgb,var(--fg) 10%,transparent)}
.fx{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;image-rendering:pixelated}
.corner{position:fixed;font:500 10px/1.4 var(--mono);letter-spacing:.16em;text-transform:uppercase;color:var(--muted);opacity:.85;pointer-events:none}
.c1{top:clamp(76px,12vh,130px);right:clamp(20px,5.5vw,96px)}
.c2{bottom:clamp(64px,10vh,110px);right:clamp(20px,5.5vw,96px)}
${buttonCss(t)}
${LAYOUT_CSS[l.layout]}
${placeCss(l)}
@media (max-width:760px){
.page{padding:18px 20px}
.nav .pill:not(:last-child){display:none}
.hero{align-self:end!important;justify-self:stretch!important;display:block!important;padding:0 0 2vh!important}
.side,.lower{display:block!important;margin-top:20px}
h1{font-size:calc(var(--hs) * clamp(38px,11vw,64px))!important;line-height:1.02!important}
.sub{font-size:15px;margin-top:18px!important}
.act{margin-top:22px!important}
.corner{display:none}
.shade{background:linear-gradient(0deg,color-mix(in srgb,var(--ink) ${Math.round(t.shadeStrength * 95)}%,transparent) 0%,color-mix(in srgb,var(--ink) ${Math.round(t.shadeStrength * 70)}%,transparent) 50%,transparent 85%)}
}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
}

/** The page: `background` is the dithered canvas snippet (see buildEmbed, placement "page"). */
export function buildLanding(l: Landing, background: string, palette: string[] = [], opts: { editor?: boolean } = {}): string {
  const content = l.html.trim() ? l.html : contentHtml(l);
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
</style>
</head>
<body>
${background}
<div class="shade" aria-hidden="true"></div>
${fxOn(l) ? '<canvas class="fx" aria-hidden="true"></canvas>' : ""}
<div class="page">
${content}
</div>
${fxOn(l) ? `<script>${fxScript(l, palette)}</script>` : ""}
${opts.editor && !l.html.trim() ? `<style>${EDITOR_CSS}</style><script>${EDITOR_RUNTIME}</script>` : ""}
</body>
</html>
`;
}

const fxOn = (l: Landing): boolean => l.tokens.pointer === "footer" || l.tokens.sky || l.tokens.wordmark !== "none";

/* Effects over the art, on one canvas at a coarse pixel grid so they read as
   part of the dither: the footer glow (pointer-led, drifting on its own on
   touch screens), the sky (ships crossing, shooting stars), and the
   wordmark's dither and pixel fills. */
function fxScript(l: Landing, palette: string[]): string {
  const lit = palette.filter((c) => HEX.test(c) && luminance(c) > 0.02);
  const cfg = {
    footer: l.tokens.pointer === "footer",
    sky: l.tokens.sky,
    mark: l.tokens.wordmark,
    ramp: lit.length >= 2 ? lit : [l.tokens.muted, l.tokens.accent, l.tokens.fg],
    accent: l.tokens.accent,
    fg: l.tokens.fg,
    muted: l.tokens.muted,
  };
  return FX_RUNTIME.replace("__CFG__", JSON.stringify(cfg));
}

// Plain ES5-ish, like the background runtime. Sprites: f text colour, a accent, m muted.
const FX_RUNTIME = `(function(){
var C=__CFG__,cv=document.querySelector(".fx"),g=cv.getContext("2d"),P=3,W=0,H=0;
var col={f:C.fg,a:C.accent,m:C.muted};
var still=matchMedia("(prefers-reduced-motion: reduce)").matches,touch=matchMedia("(pointer:coarse)").matches;
var M=null,parts=[],pm={x:-1e4,y:-1e4};
function rgb(h){return[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]}
var RAMP=C.ramp.map(rgb);
// The wordmark: fit the brand to the row's width, then (for dither and pixel) rasterise
// it onto the grid as a mask; the span only holds the space.
function mark(){var wm=document.querySelector(".wm");if(!wm){M=null;return}var sp=wm.firstElementChild;sp.style.fontSize="";
var fs=parseFloat(getComputedStyle(sp).fontSize),k=wm.clientWidth/Math.max(1,sp.scrollWidth);fs=Math.min(fs*k*.995,innerHeight*.2);sp.style.fontSize=fs+"px";wm.style.height=fs*.8+"px";
if(C.mark!=="dither"&&C.mark!=="pixel"){M=null;return}
var r=sp.getBoundingClientRect(),box=wm.getBoundingClientRect(),cs=getComputedStyle(sp),ox=Math.floor(r.left/P),mw=Math.ceil(r.width/P)+2,mh=Math.ceil(fs/P);
var oc=document.createElement("canvas");oc.width=mw;oc.height=mh;var o=oc.getContext("2d");o.font=cs.fontWeight+" "+(fs/P)+"px "+cs.fontFamily;
try{o.letterSpacing=(parseFloat(cs.letterSpacing)||0)/P+"px"}catch(e){}
// Caps sit in the box (line-height .8); descenders hang below it, into the gap.
o.fillStyle="#fff";o.textBaseline="alphabetic";o.fillText(sp.textContent,0,fs*.76/P);
var a=o.getImageData(0,0,mw,mh).data,m=new Uint8Array(mw*mh);for(var i=0;i<mw*mh;i++)m[i]=a[i*4+3]>110?1:0;
M={x:ox,y:Math.round(box.top/P),w:mw,h:mh,m:m,img:g.createImageData(mw,mh)};
if(C.mark==="pixel"){var S=Math.max(2,Math.round(mw/150)),old=parts;parts=[];for(var y=0;y<mh;y+=S)for(var x=0;x<mw;x+=S){if(!m[y*mw+x])continue;var pr=old[parts.length];
parts.push({hx:M.x+x,hy:M.y+y,x:pr?pr.x:M.x+Math.random()*mw,y:pr?pr.y:H+Math.random()*mh*2,vx:0,vy:0,seed:Math.random(),s:S-1})}
if(still)parts.forEach(function(p){p.x=p.hx;p.y=p.hy})}}
function size(){W=Math.ceil(innerWidth/P);H=Math.ceil(innerHeight/P);cv.width=W;cv.height=H;mark()}
size();addEventListener("resize",size);if(document.fonts)document.fonts.ready.then(size);
addEventListener("pointermove",function(e){pm.x=e.clientX/P;pm.y=e.clientY/P},{passive:true});
document.documentElement.addEventListener("pointerleave",function(){pm.x=pm.y=-1e4});
var B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
var S={
ship:["...ff...",".ffffff.","fafafaff","..m..m.."],
ufo:["...fff...",".fffffff.","famfamfam","..f...f.."],
sat:["aa.f.aa","aafffaa","aa.f.aa"]
};
function draw(sp,x,y,flip,blink){for(var r=0;r<sp.length;r++){var row=sp[r];for(var c=0;c<row.length;c++){var ch=row.charAt(flip?row.length-1-c:c);if(ch===".")continue;if(ch==="a"&&!blink)ch="m";g.fillStyle=col[ch];g.fillRect(Math.round(x)+c,Math.round(y)+r,1,1)}}}
var glow={x:.5,tx:.5,on:0,ton:touch?.6:0},flyers=[],stars=[],spawn=1.5,comet=4;
addEventListener("pointermove",function(e){if(!C.footer)return;var h=Math.min(160,innerHeight*.22);glow.tx=e.clientX/innerWidth;if(!touch)glow.ton=e.clientY>innerHeight-h?1:0},{passive:true});
document.documentElement.addEventListener("pointerleave",function(){if(!touch)glow.ton=0});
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
if(C.sky&&!still){
spawn-=dt;if(spawn<0){spawn=4+Math.random()*6;var kinds=["ship","ship","ufo","sat"],k=kinds[Math.floor(Math.random()*kinds.length)],dir=Math.random()<.5?1:-1,sp=S[k];
flyers.push({k:k,dir:dir,x:dir>0?-sp[0].length:W,y:4+Math.random()*H*.45,v:(k==="sat"?4:8+Math.random()*10)*dir,bob:Math.random()*6})}
comet-=dt;if(comet<0){comet=6+Math.random()*8;stars.push({x:Math.random()*W*.8+W*.1,y:Math.random()*H*.3,vx:(Math.random()<.5?-1:1)*(50+Math.random()*30),vy:22,life:.7})}
for(var i=flyers.length-1;i>=0;i--){var f=flyers[i];f.x+=f.v*dt;var spr=S[f.k];draw(spr,f.x,f.y+Math.sin(t*2+f.bob)*.8,f.dir<0,Math.floor(t*3+f.bob)%2===0);
if(f.k==="ship"){g.fillStyle=col.a;g.globalAlpha=.6;g.fillRect(Math.round(f.dir>0?f.x-2-Math.random()*2:f.x+spr[0].length+Math.random()*2),Math.round(f.y+1),1,1);g.globalAlpha=1}
if(f.x<-20||f.x>W+20)flyers.splice(i,1)}
for(i=stars.length-1;i>=0;i--){var s=stars[i];s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt;for(var j=0;j<7;j++){g.globalAlpha=Math.max(0,s.life)*(1-j/7);g.fillStyle=j?col.m:col.f;g.fillRect(Math.round(s.x-s.vx*j*.012),Math.round(s.y-s.vy*j*.012),1,1)}g.globalAlpha=1;if(s.life<=0)stars.splice(i,1)}
}
g.globalAlpha=1;
if(C.footer){
if(touch&&!still)glow.tx=.5+.38*Math.sin(t*.35);
var e=1-Math.pow(.9,dt*60);glow.x+=(glow.tx-glow.x)*e;glow.on+=(glow.ton-glow.on)*e*.6;
if(glow.on>.01){var band=Math.round(Math.min(160,innerHeight*.22)/P),R=Math.round(Math.min(W*.35,190/P*1.6)),cx=glow.x*W;
for(var y=H-band;y<H;y++){var up=(H-y)/band;for(var x=Math.max(0,Math.floor(cx-R));x<Math.min(W,cx+R);x++){var dx=(x-cx)/R,dy=up*1.15,d=Math.sqrt(dx*dx+dy*dy);
var v=(1-d)*glow.on*1.25*(1-up*.55),b=B[(x&3)+(y&3)*4]/16;if(v>b){g.fillStyle=v>b+.45?col.a:col.m;g.fillRect(x,y,1,1)}}}}}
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
    id: "mission-control",
    name: "Mission Control",
    background: "planet-rise",
    style: {
      hidden: ["eyebrow", "corner1", "corner2"],
      layout: "left",
      fonts: { display: "Space Grotesk", body: "Inter", mono: "JetBrains Mono" },
      tokens: {
        fg: "#f7f3ee",
        muted: "#b9b4c4",
        accent: "#f271de",
        accentFg: "#12071a",
        ink: "#050507",
        shade: "side",
        shadeStrength: 0.75,
        radius: 0,
        buttonStyle: "pixel",
        headlineWeight: 500,
        tracking: -0.05,
        pointer: "footer",
        sky: true,
      },
    },
  },
  {
    id: "cobalt-poster",
    name: "Cobalt Poster",
    background: "spiral-galaxy",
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
        pointer: "footer",
        sky: false,
      },
    },
  },
  {
    id: "signal-wordmark",
    name: "Signal Wordmark",
    background: "outer-space",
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
        pointer: "none",
        sky: true,
      },
    },
  },
  {
    id: "ink-swarm",
    name: "Ink Swarm",
    background: "ink-galaxy",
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
        pointer: "none",
        sky: true,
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
        pointer: "none",
        sky: false,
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
        pointer: "footer",
        sky: false,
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
        pointer: "footer",
        sky: true,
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
        pointer: "footer",
        sky: false,
      },
    },
  },
  {
    id: "minimal",
    name: "Minimal",
    background: "ink-planet",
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
        pointer: "none",
        sky: false,
      },
    },
  },
  {
    id: "coordinates",
    name: "Coordinates",
    background: "spiral-galaxy",
    style: {
      layout: "bottom",
      corners: ["+ 41.9028° N, 12.4964° E", "T-minus 30 days ↗"],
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
        pointer: "footer",
        sky: true,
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
        pointer: "none",
        sky: false,
      },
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
  | { dither: "remove"; id: string };

const EDITOR_CSS = `[data-c]{cursor:grab}
[data-c].hov{outline:1px dashed color-mix(in srgb,var(--accent) 80%,transparent);outline-offset:6px}
[data-c].drag{cursor:grabbing;outline-style:solid;opacity:.9}
[data-edit][contenteditable]{cursor:text;outline:1px solid var(--accent);outline-offset:4px;animation:none!important;width:auto!important;overflow:visible!important}
.ed-bar{position:fixed;z-index:99;display:none;gap:2px;padding:2px;border-radius:6px;background:#0b0b0d;box-shadow:0 4px 16px #0008;font:500 11px/1 ui-monospace,Menlo,monospace}
.ed-bar button{all:unset;padding:5px 7px;border-radius:4px;color:#e8e8ec;cursor:pointer}
.ed-bar button:hover{background:#2a2a30}
.ed-bar span{padding:5px 7px;color:#8c8c94}`;

const EDITOR_RUNTIME = `(function(){
var page=document.querySelector(".page"),bar=document.createElement("div"),hov=null,item=null,drag=null,editing=null;
bar.className="ed-bar";bar.innerHTML='<span></span><button data-a="del" title="Delete">✕</button>';document.body.append(bar);
function send(m){parent.postMessage(m,"*")}
function box(){var r=page.getBoundingClientRect(),cs=getComputedStyle(page),px=parseFloat(cs.paddingLeft),py=parseFloat(cs.paddingTop);return{l:r.left+px,t:r.top+py,w:r.width-2*px,h:r.height-2*py}}
function showBar(){if(!hov||drag||editing){bar.style.display="none";return}var r=(item||hov).getBoundingClientRect();bar.style.display="flex";bar.firstChild.textContent=item?item.dataset.item.split(":")[0]:hov.dataset.c;
bar.style.left=Math.max(4,Math.min(innerWidth-120,r.left))+"px";bar.style.top=Math.max(4,r.top-34)+"px"}
addEventListener("pointerover",function(e){if(drag||editing)return;var c=e.target.closest&&e.target.closest("[data-c]");if(e.target.closest&&e.target.closest(".ed-bar"))return;
if(hov&&hov!==c)hov.classList.remove("hov");hov=c;item=e.target.closest&&e.target.closest("[data-item]");if(hov)hov.classList.add("hov");showBar()});
bar.addEventListener("click",function(e){var b=e.target.closest("button");if(!b||!hov)return;send({dither:"remove",id:item?item.dataset.item:hov.dataset.c});bar.style.display="none"});
addEventListener("click",function(e){if(e.target.closest("a"))e.preventDefault()},true);
addEventListener("contextmenu",function(e){if(editing)return;e.preventDefault();var i=e.target.closest("[data-item]"),c=e.target.closest("[data-c]");send({dither:"menu",from:"landing",x:e.clientX,y:e.clientY,hit:i?i.dataset.item:c?c.dataset.c:""})});
addEventListener("pointerdown",function(e){if(editing||e.button!==0||e.target.closest(".ed-bar"))return;var c=e.target.closest("[data-c]");if(!c)return;
var r=c.getBoundingClientRect();drag={el:c,x0:e.clientX,y0:e.clientY,r:r,moved:false};e.preventDefault()});
addEventListener("pointermove",function(e){if(!drag)return;var dx=e.clientX-drag.x0,dy=e.clientY-drag.y0;
if(!drag.moved&&Math.abs(dx)+Math.abs(dy)<4)return;if(!drag.moved){drag.moved=true;drag.el.classList.add("drag");drag.base=drag.el.style.translate||"";showBar()}
drag.el.style.translate=dx+"px "+dy+"px"});
addEventListener("pointerup",function(e){if(!drag)return;var d=drag;drag=null;d.el.classList.remove("drag");if(!d.moved)return;
var b=box(),r=d.el.getBoundingClientRect(),id=d.el.dataset.c,wide=id==="headline"||id==="sub"||id==="eyebrow"||id==="wordmark";
var place={x:+((r.left-b.l)/b.w).toFixed(4),y:+((r.top-b.t)/b.h).toFixed(4),ax:0,ay:0};if(wide)place.w=+Math.max(.1,Math.min(r.width/b.w,1-place.x)).toFixed(4);
send({dither:"move",id:id,place:place})});
function serial(el){var out="";el.childNodes.forEach(function(n){if(n.nodeType===3)out+=n.textContent;else if(n.nodeName==="BR")out+="\\n";
else if(n.nodeName==="EM")out+="*"+serial(n)+"*";else if(n.nodeName==="DIV"||n.nodeName==="P")out+=(out?"\\n":"")+serial(n);else out+=serial(n)});return out}
addEventListener("dblclick",function(e){var t=e.target.closest("[data-edit]");if(!t)return;e.preventDefault();editing=t;t.dataset.before=t.innerHTML;t.contentEditable="true";t.focus();
var sel=getSelection(),rg=document.createRange();rg.selectNodeContents(t);sel.removeAllRanges();sel.addRange(rg);bar.style.display="none"});
addEventListener("keydown",function(e){if(!editing)return;if(e.key==="Escape"){editing.innerHTML=editing.dataset.before;editing.blur()}
else if(e.key==="Enter"&&!(editing.dataset.edit==="headline"&&e.shiftKey)){e.preventDefault();editing.blur()}},true);
addEventListener("focusout",function(e){if(!editing||e.target!==editing)return;var t=editing;editing=null;t.removeAttribute("contenteditable");
var v=t.dataset.edit==="headline"?serial(t):t.textContent;if(t.innerHTML!==t.dataset.before)send({dither:"text",key:t.dataset.edit,value:v.replace(/\\u00a0/g," ").trim()})});
})();`;

const TEXT_FIELDS = ["headline", "sub", "eyebrow", "note", "footer", "brand"] as const;

/** A preview edit applied to the recipe. Unknown or malformed edits change nothing. */
export function applyEdit(l: Landing, m: EditorMessage): Landing {
  if (m.dither === "move") return isComponent(m.id) ? patchLanding(l, { place: { ...l.place, [m.id]: m.place } }) : l;
  if (m.dither === "text") {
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
    const [list, at] = m.id.split(":");
    const i = Number(at);
    if (list === "cta") return patchLanding(l, { ctas: l.ctas.filter((_, j) => j !== i) });
    if (list === "nav") return patchLanding(l, { nav: l.nav.filter((_, j) => j !== i) });
    if (list === "social") return patchLanding(l, { socials: l.socials.filter((_, j) => j !== i) });
    return isComponent(m.id) ? patchLanding(l, { hidden: [...l.hidden, m.id] }) : l;
  }
  return l;
}

export function isEditorMessage(v: unknown): v is EditorMessage {
  if (!v || typeof v !== "object") return false;
  const m = v as Record<string, unknown>;
  if (m.dither === "move") return typeof m.id === "string" && typeof m.place === "object" && m.place !== null;
  if (m.dither === "text") return typeof m.key === "string" && typeof m.value === "string";
  if (m.dither === "remove") return typeof m.id === "string";
  return false;
}

// ---- randomize ----

/* Type pairings that hold together, with the weight the display face wants
   and how it likes to be set. */
export const PAIRINGS: { display: string; body: string; mono: string; weight: number; tracking: number; caps?: boolean; serif?: boolean; scale?: number }[] = [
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
  center: ["rightTop", "leftTop"],
  bottom: ["rightTop", "rightMid", "centerTop"],
  split: ["rightTop", "leftTop", "centerTop"],
  stack: ["rightLow"],
  poster: ["rightTop", "rightMid"],
};
const SHADE_FOR: Record<LayoutId, ShadeId[]> = {
  left: ["side", "side", "bottom"],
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
      pointer: chance(0.6) ? "footer" : "none",
      sky: chance(0.4),
    },
  });
  return { landing, background: bg?.id ?? null };
}
