import DiscordIcon from "@hugeicons/core-free-icons/DiscordIcon";
import GithubIcon from "@hugeicons/core-free-icons/GithubIcon";
import InstagramIcon from "@hugeicons/core-free-icons/InstagramIcon";
import Linkedin01Icon from "@hugeicons/core-free-icons/Linkedin01Icon";
import Mail01Icon from "@hugeicons/core-free-icons/Mail01Icon";
import NewTwitterIcon from "@hugeicons/core-free-icons/NewTwitterIcon";
import TelegramIcon from "@hugeicons/core-free-icons/TelegramIcon";
import YoutubeIcon from "@hugeicons/core-free-icons/YoutubeIcon";

export type Composition = {
  html: string;
  css: string;
};

export type SectionVariant = {
  id: string;
  name: string;
  html?: string;
  css: string;
};

export type ElementChange =
  | { kind: "text"; value: string }
  | { kind: "html"; html: string }
  | { kind: "attributes"; values: Record<string, string | null> }
  | { kind: "style"; values: Record<string, string | null> }
  | { kind: "remove" }
  | { kind: "insert"; where: "before" | "after" | "start" | "end"; html: string };

export type ElementInfo = {
  node: string;
  tag: string;
  text: string;
  html: string;
  attributes: Record<string, string>;
  style: Record<string, string>;
  ancestors: { node: string; tag: string; label: string }[];
};

export type AssetMapper = (src: string) => Promise<string>;

export const LAYOUTS = [
  { id: "left", label: "Left", hint: "Headline left, centred vertically; art shows on the right" },
  { id: "center", label: "Center", hint: "Everything centred on the art" },
  { id: "bottom", label: "Bottom", hint: "Poster type anchored to the bottom-left corner" },
  {
    id: "split",
    label: "Split",
    hint: "Giant headline left, copy and buttons in a right column",
  },
  { id: "stack", label: "Stack", hint: "Edge-to-edge headline across the top, actions below" },
  {
    id: "poster",
    label: "Poster",
    hint: "Huge headline at the bottom, then a ruled row: status note left, copy and buttons right",
  },
  {
    id: "right",
    label: "Right",
    hint: "Copy on the right, leaving an open art region on the left",
  },
  { id: "inset", label: "Inset", hint: "A bounded two-column content panel over the art" },
  {
    id: "compact",
    label: "Compact",
    hint: "A short introduction that leads directly into the page",
  },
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
  | {
      op: "insert-variant";
      id: string;
      node?: string;
      variant: string;
      where?: "before" | "after" | "start" | "end";
    };

export type VariantOperation =
  | { op: "save"; variant: SectionVariant }
  | { op: "remove"; id: string };

export const REGION_IDS = ["header", "hero", "footer", "wordmark", "corner1", "corner2"] as const;

export type RegionId = (typeof REGION_IDS)[number];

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
  {
    id: "gradient",
    label: "Gradient",
    hint: "Accent words filled with a gradient from the accent",
  },
] as const;

export type AccentId = (typeof ACCENTS)[number]["id"];

export const WORDMARKS = [
  { id: "none", label: "None", hint: "No wordmark" },
  {
    id: "scan",
    label: "Scan",
    hint: "The brand huge along the bottom: the palette rolling under scanlines, with a sweep",
  },
  {
    id: "dither",
    label: "Dither",
    hint: "The brand huge along the bottom, its letters a window onto a live dithered field",
  },
  {
    id: "pixel",
    label: "Pixel",
    hint: "The brand huge along the bottom as a pixel swarm: assembles in a wave, scatters from the pointer",
  },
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

export const TEXT_FIELDS = ["headline", "sub", "eyebrow", "note", "footer", "brand"] as const;

export const COMPONENT_REGION: Partial<Record<string, RegionId>> = {
  brand: "header",
  nav: "header",
  eyebrow: "hero",
  headline: "hero",
  sub: "hero",
  ctas: "hero",
  note: "hero",
  footer: "footer",
  socials: "footer",
  wordmark: "wordmark",
  corner1: "corner1",
  corner2: "corner2",
  cta: "hero",
  social: "footer",
};

export type Place = {
  x: number;
  y: number;
  ax: number;
  ay: number;
  w?: number;
};

export type Link = {
  label: string;
  href: string;
};

export type Cta = Link & {
  kind: "primary" | "secondary";
};

export type Social = {
  kind: SocialId;
  href: string;
};

export type Tokens = {
  fg: string;
  muted: string;
  accent: string;
  accentFg: string;
  ink: string;
  shade: ShadeId;
  shadeStrength: number;
  radius: number;
  buttonStyle: ButtonStyleId;
  headlineScale: number;
  headlineWeight: number;
  tracking: number;
  uppercase: boolean;
  italicAccent: boolean;
  accentStyle: AccentId;
  wordmark: WordmarkId;
  ambient: boolean;
};

export type Landing = {
  layout: LayoutId;
  brand: string;
  mark: string;
  nav: Link[];
  eyebrow: string;
  headline: string;
  sub: string;
  ctas: Cta[];
  note: string;
  socials: Social[];
  footer: string;
  corners: [string, string];
  fonts: { display: string; body: string; mono: string };
  tokens: Tokens;
  sections: LandingSection[];
  sectionVariants: SectionVariant[];
  regions: Partial<Record<RegionId, Composition>>;
  hidden: ComponentId[];
  place: Partial<Record<ComponentId, Place>>;
  css: string;
  html: string;
  title: string;
  description: string;
};

export type LandingPatch = Partial<Omit<Landing, "tokens" | "fonts">> & {
  tokens?: Partial<Tokens>;
  fonts?: Partial<Landing["fonts"]>;
};

export type EditableRoot = {
  id: string;
  html: string;
  css: string;
  revision: string;
  generated: boolean;
};

export type LandingPreset = {
  id: string;
  name: string;
  background: string;
  fromPalette?: boolean;
  style: Pick<LandingPatch, "layout" | "fonts" | "tokens" | "corners" | "hidden" | "place">;
};

export type EditorMessage =
  | { dither: "move"; id: ComponentId; place: Place }
  | { dither: "text"; key: string; value: string }
  | { dither: "remove"; id: string }
  | { dither: "section-text"; id: string; key: "headline" | "body"; value: string; item?: number }
  | { dither: "section-select"; id: string | null }
  | { dither: "element-select"; id: string; node: string; revision: string; info: ElementInfo }
  | { dither: "element-action"; id: string; node: string; revision: string; change: ElementChange }
  | {
      dither: "section-html";
      id: string;
      revision: string;
      html: string;
      selectedNode: string | null;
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
