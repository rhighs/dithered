import type { Params } from "../params.ts";
import { applyPreset, PRESETS } from "../presets.ts";
import { defined, ValidationError } from "../safety.ts";
import { componentCss, editRootStyle } from "./css-scope.ts";
import { cleanComposition, editMarkup } from "./markup.ts";
import { patchLanding, patchSection, sectionId, starterSection } from "./patch.ts";
import { applyLandingPreset, LANDING_PRESETS } from "./presets.ts";
import { randomLanding } from "./randomize.ts";
import { getEditableRoot } from "./roots.ts";
import {
  type Composition,
  LANDING_DEFAULTS,
  type Landing,
  type LandingPatch,
  SECTION_LAYOUTS,
  type SectionOperation,
  type VariantOperation,
} from "./schema.ts";
import { tokensFromPalette } from "./typography.ts";
import { regionFor } from "./validators.ts";
import {
  applyCompositionVariant,
  applyVariantOperation,
  instantiateComposition,
} from "./variants.ts";

export type LandingUpdateInput = {
  patch?: LandingPatch;
  reset?: boolean;
  preset?: string;
  randomize?: number;
  tokensFromPalette?: boolean;
  variants?: VariantOperation[];
  sections?: SectionOperation[];
};

export type LandingUpdateResult = {
  landing: Landing;
  background: Params;
};

function ownRoot(
  landing: Landing,
  id: string,
  composition: Composition,
  variant?: string,
): Landing {
  const clean = cleanComposition(composition, id);
  const region = regionFor(id);

  if (region) {
    return { ...landing, regions: { ...landing.regions, [region]: clean } };
  }

  const index = landing.sections.findIndex((section) => section.id === id);
  if (index < 0) {
    throw new Error(`Unknown section: ${id}`);
  }

  return {
    ...landing,
    sections: landing.sections.map((section, current) =>
      current === index
        ? { ...section, composition: clean, ...(variant !== undefined ? { variant } : {}) }
        : section,
    ),
  };
}

export function applySectionOperation(landing: Landing, operation: SectionOperation): Landing {
  if (
    operation.op === "compose" ||
    operation.op === "element" ||
    operation.op === "apply-variant" ||
    operation.op === "insert-variant"
  ) {
    const root = getEditableRoot(landing, operation.id);

    if (operation.op === "compose") {
      return ownRoot(landing, operation.id, {
        html: operation.html,
        css: operation.css ?? root.css,
      });
    }

    if (operation.op === "element") {
      return operation.node === "root" && operation.change.kind === "style"
        ? ownRoot(landing, operation.id, {
            html: root.html,
            css: editRootStyle(root.css, operation.id, operation.change.values),
          })
        : ownRoot(landing, operation.id, {
            html: editMarkup(root.html, operation.id, operation.node, operation.change),
            css: root.css,
          });
    }

    const variant = (landing.sectionVariants ?? []).find((entry) => entry.id === operation.variant);
    if (!variant) {
      throw new Error(`Unknown variant: ${operation.variant}`);
    }

    if (operation.op === "apply-variant") {
      return ownRoot(
        landing,
        operation.id,
        applyCompositionVariant(root, variant, operation.id),
        variant.id,
      );
    }

    if (variant.html === undefined) {
      throw new Error(
        "A CSS-only layout cannot be inserted as a component; apply it as a layout instead",
      );
    }

    const node = sectionId();
    const instance = instantiateComposition(
      { html: variant.html, css: variant.css },
      node,
      operation.id,
    );
    const html = editMarkup(root.html, operation.id, operation.node ?? "root", {
      kind: "insert",
      where: operation.where ?? "end",
      html: `<div data-node-id="${node}">${instance.html}</div>`,
    });

    return ownRoot(landing, operation.id, {
      html,
      css: `${root.css}\n${componentCss(instance.css, node)}`,
    });
  }

  const sections = [...landing.sections];

  if (operation.op === "add") {
    if (sections.length >= 64) {
      throw new Error("A page can contain up to 64 sections");
    }

    if (!SECTION_LAYOUTS.some((layout) => layout.id === operation.layout)) {
      throw new Error("Unknown section layout");
    }

    const index =
      operation.after === undefined
        ? sections.length - 1
        : sections.findIndex((section) => section.id === operation.after);
    if (operation.after !== undefined && index < 0) {
      throw new Error(`Unknown section: ${operation.after}`);
    }

    const section = patchSection(starterSection(operation.layout), operation.patch ?? {});
    while (sections.some((existing) => existing.id === section.id)) {
      section.id = sectionId();
    }

    sections.splice(index + 1, 0, section);
    return { ...landing, sections };
  }

  const index = sections.findIndex((section) => section.id === operation.id);
  if (index < 0) {
    throw new Error(`Unknown section: ${operation.id}`);
  }

  const section = defined(sections[index], "target landing section");

  switch (operation.op) {
    case "edit": {
      if (
        !operation.patch ||
        typeof operation.patch !== "object" ||
        Array.isArray(operation.patch)
      ) {
        throw new ValidationError("Section edit operation requires a patch object.");
      }

      if (
        section.composition !== undefined &&
        ["layout", "headline", "body", "image", "alt", "items"].some((key) =>
          Object.hasOwn(operation.patch, key),
        )
      ) {
        throw new Error(
          "This section owns custom composition; edit its HTML, CSS or elements instead of generated fields",
        );
      }

      sections[index] = patchSection(section, operation.patch);
      break;
    }

    case "duplicate": {
      if (sections.length >= 64) {
        throw new Error("A page can contain up to 64 sections");
      }

      let id = sectionId();
      while (sections.some((existing) => existing.id === id)) {
        id = sectionId();
      }

      sections.splice(index + 1, 0, {
        ...section,
        id,
        items: section.items.map((item) => ({ ...item })),
        ...(section.composition !== undefined
          ? { composition: cleanComposition(section.composition, id) }
          : {}),
      });
      break;
    }

    case "remove":
      sections.splice(index, 1);
      break;

    case "move":
      if (!Number.isInteger(operation.to) || operation.to < 0 || operation.to >= sections.length) {
        throw new Error("Section position is out of range");
      }

      sections.splice(index, 1);
      sections.splice(operation.to, 0, section);
      break;

    default:
      throw new ValidationError("Unknown section operation.");
  }

  return { ...landing, sections };
}

export function applyLandingUpdate(
  currentLanding: Landing,
  currentBackground: Params,
  input: LandingUpdateInput,
): LandingUpdateResult {
  let next = input.reset ? LANDING_DEFAULTS : currentLanding;
  let background = currentBackground;

  if (input.preset) {
    const preset = LANDING_PRESETS.find((entry) => entry.id === input.preset);
    if (!preset) {
      throw new Error(
        `Unknown landing preset "${input.preset}". Known: ${LANDING_PRESETS.map((entry) => entry.id).join(", ")}`,
      );
    }

    const bgPreset = PRESETS.find((entry) => entry.id === preset.background);
    if (bgPreset) {
      background = applyPreset(bgPreset);
    }

    next = applyLandingPreset(next, preset, background.palette);
  }

  if (input.randomize !== undefined) {
    const backgrounds = PRESETS.map((entry) => ({
      id: entry.id,
      palette: applyPreset(entry).palette,
    }));
    const randomized = randomLanding(next, input.randomize, backgrounds);
    next = randomized.landing;

    const bgPreset = PRESETS.find((entry) => entry.id === randomized.background);
    if (bgPreset) {
      background = applyPreset(bgPreset);
    }
  }

  if (input.tokensFromPalette) {
    next = patchLanding(next, { tokens: tokensFromPalette(background.palette) });
  }

  if (input.patch) {
    next = patchLanding(next, input.patch);
  }

  for (const operation of input.variants ?? []) {
    next = applyVariantOperation(next, operation);
  }

  for (const operation of input.sections ?? []) {
    next = applySectionOperation(next, operation);
  }

  return { landing: next, background };
}
