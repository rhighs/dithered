import { cleanComposition } from "./markup.ts";
import {
  ACCENTS,
  BUTTON_STYLES,
  LAYOUTS,
  type Landing,
  type LandingPatch,
  type LandingSection,
  type Link,
  type Place,
  REGION_IDS,
  SECTION_LAYOUTS,
  type SectionLayout,
  type SectionPatch,
  SHADES,
  SOCIALS,
  WORDMARKS,
} from "./schema.ts";
import { cleanFontFamily } from "./typography.ts";
import { clamp, hex, isComponent, oneOf, SECTION_ID, sectionImage, str } from "./validators.ts";
import { cleanVariants } from "./variants.ts";

let sectionSequence = 0;

export function sectionId(): string {
  const unique =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${(++sectionSequence).toString(36)}`;
  return `section-${unique}`;
}

function cleanPlace(value: unknown): Place | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  const num = (key: string, min: number, max: number, fallback: number): number =>
    clamp(record[key], min, max, fallback);
  const place: Place = {
    x: num("x", -0.2, 1.2, 0),
    y: num("y", -0.2, 1.2, 0),
    ax: num("ax", 0, 1, 0),
    ay: num("ay", 0, 1, 0),
  };

  if (typeof record["w"] === "number") {
    place.w = num("w", 0.05, 1, 0.5);
  }

  return place;
}

export function starterSection(layout: SectionLayout): LandingSection {
  const headline =
    layout === "columns"
      ? "The details that matter"
      : layout === "visual"
        ? "See the bigger picture"
        : layout === "steps"
          ? "How it works"
          : layout === "faq"
            ? "Common questions"
            : layout === "gallery"
              ? "Selected work"
              : layout === "quote"
                ? "Good work starts with a clear idea."
                : "A closer look";

  const items =
    layout === "columns" || layout === "steps"
      ? [
          {
            headline: layout === "steps" ? "Start with an idea" : "First detail",
            body: "Explain what makes it useful.",
          },
          {
            headline: layout === "steps" ? "Make it your own" : "Second detail",
            body: "Give your reader a little more context.",
          },
          {
            headline: layout === "steps" ? "Share the result" : "Third detail",
            body: "Leave them with something worth remembering.",
          },
        ]
      : layout === "faq"
        ? [
            { headline: "Who is this for?", body: "Describe who benefits and why." },
            { headline: "How do I get started?", body: "Give your reader a clear next step." },
          ]
        : [];

  return {
    id: sectionId(),
    layout: oneOf(SECTION_LAYOUTS, layout, "text"),
    headline,
    body: layout === "quote" ? "Your name, role" : "Tell the next part of your story.",
    image: "",
    alt: "",
    items,
    ...(layout === "custom" ? { composition: { html: "", css: "" } } : {}),
  };
}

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
      ? patch.items.slice(0, 12).map((item) => ({
          headline: str(item?.headline, "", 240),
          body: str(item?.body, "", 3000),
        }))
      : section.items,
    ...(composition !== undefined ? { composition } : {}),
    ...(typeof patch.variant === "string"
      ? { variant: str(patch.variant, "", 80) }
      : section.variant !== undefined
        ? { variant: section.variant }
        : {}),
  };
}

function cleanSections(value: unknown, fallback: LandingSection[]): LandingSection[] {
  if (!Array.isArray(value)) {
    return fallback;
  }

  const ids = new Set<string>();

  return value
    .filter(
      (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object",
    )
    .slice(0, 64)
    .map((entry) => {
      let id =
        typeof entry["id"] === "string" && SECTION_ID.test(entry["id"]) ? entry["id"] : sectionId();
      while (ids.has(id)) {
        id = sectionId();
      }
      ids.add(id);

      return patchSection(
        { id, layout: "text", headline: "", body: "", image: "", alt: "", items: [] },
        entry as SectionPatch,
      );
    });
}

function cleanRegions(value: unknown, fallback: Landing["regions"]): Landing["regions"] {
  if (value === undefined) {
    return fallback;
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Page regions must be an object");
  }

  const regions = { ...fallback };
  const record = value as Record<string, unknown>;

  for (const region of REGION_IDS) {
    if (Object.hasOwn(record, region)) {
      regions[region] = cleanComposition(record[region], `page:${region}`);
    }
  }

  return regions;
}

export function patchLanding(base: Landing, patch: LandingPatch): Landing {
  const tokens = { ...base.tokens, ...patch.tokens };
  const fonts = { ...base.fonts, ...patch.fonts };

  if (typeof patch.mark === "string" && patch.mark.length > 4_000_000) {
    throw new Error("Header logo is too large. Choose a smaller image.");
  }

  const cleanLinks = (value: unknown, fallback: Link[]): Link[] =>
    Array.isArray(value)
      ? value.slice(0, 6).map((item) => {
          const entry = item as Partial<Link> | null | undefined;
          return { label: str(entry?.label, "", 60), href: str(entry?.href, "#", 500) };
        })
      : fallback;

  return {
    layout: oneOf(LAYOUTS, patch.layout ?? base.layout, base.layout),
    brand: str(patch.brand, base.brand, 60),
    mark: str(patch.mark, base.mark, 4_000_000),
    nav: cleanLinks(patch.nav, base.nav),
    eyebrow: str(patch.eyebrow, base.eyebrow, 120),
    headline: str(patch.headline, base.headline, 240),
    sub: str(patch.sub, base.sub, 600),
    ctas: Array.isArray(patch.ctas)
      ? patch.ctas.slice(0, 3).map((cta) => ({
          label: str(cta?.label, "", 60),
          href: str(cta?.href, "#", 500),
          kind: cta?.kind === "secondary" ? "secondary" : "primary",
        }))
      : base.ctas,
    note: str(patch.note, base.note, 120),
    socials: Array.isArray(patch.socials)
      ? patch.socials
          .filter((social) => SOCIALS.some((entry) => entry.id === social?.kind))
          .slice(0, 8)
          .map((social) => ({ kind: social.kind, href: str(social.href, "#", 500) }))
      : base.socials,
    footer: str(patch.footer, base.footer, 200),
    corners: Array.isArray(patch.corners)
      ? [str(patch.corners[0], "", 80), str(patch.corners[1], "", 80)]
      : base.corners,
    fonts: {
      display: cleanFontFamily(fonts.display, base.fonts.display || "Instrument Sans"),
      body: cleanFontFamily(fonts.body, base.fonts.body || "Inter"),
      mono: cleanFontFamily(fonts.mono, base.fonts.mono || "Geist Mono"),
    },
    sections: cleanSections(patch.sections, base.sections ?? []),
    sectionVariants: cleanVariants(patch.sectionVariants, base.sectionVariants ?? []),
    regions: cleanRegions(patch.regions, base.regions ?? {}),
    tokens: {
      fg: hex(tokens.fg, base.tokens.fg),
      muted: hex(tokens.muted, base.tokens.muted),
      accent: hex(tokens.accent, base.tokens.accent),
      accentFg: hex(tokens.accentFg, base.tokens.accentFg),
      ink: hex(tokens.ink, base.tokens.ink),
      shade: oneOf(SHADES, tokens.shade, base.tokens.shade),
      shadeStrength: clamp(tokens.shadeStrength, 0, 1, base.tokens.shadeStrength),
      radius: clamp(tokens.radius, 0, 40, base.tokens.radius),
      buttonStyle: oneOf(BUTTON_STYLES, tokens.buttonStyle, base.tokens.buttonStyle),
      headlineScale: clamp(tokens.headlineScale, 0.5, 2, base.tokens.headlineScale),
      headlineWeight: clamp(tokens.headlineWeight, 100, 900, base.tokens.headlineWeight),
      tracking: clamp(tokens.tracking, -0.12, 0.3, base.tokens.tracking),
      uppercase: typeof tokens.uppercase === "boolean" ? tokens.uppercase : base.tokens.uppercase,
      italicAccent:
        typeof tokens.italicAccent === "boolean" ? tokens.italicAccent : base.tokens.italicAccent,
      accentStyle: oneOf(ACCENTS, tokens.accentStyle, base.tokens.accentStyle),
      wordmark: oneOf(WORDMARKS, tokens.wordmark, base.tokens.wordmark),
      ambient: typeof tokens.ambient === "boolean" ? tokens.ambient : base.tokens.ambient,
    },
    hidden: Array.isArray(patch.hidden)
      ? [...new Set(patch.hidden.filter(isComponent))]
      : base.hidden,
    place:
      patch.place && typeof patch.place === "object"
        ? Object.fromEntries(
            Object.entries(patch.place)
              .filter(([key]) => isComponent(key))
              .map(([key, value]) => [key, cleanPlace(value)] as const)
              .filter((entry): entry is [string, Place] => entry[1] !== undefined),
          )
        : base.place,
    css: str(patch.css, base.css, 40000),
    html: str(patch.html, base.html, 80000),
    title: str(patch.title, base.title, 120),
    description: str(patch.description, base.description, 300),
  };
}
