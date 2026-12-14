import * as csstree from "css-tree";
import { fragmentTarget, namespaced, safeUrl } from "./scope-identity.ts";

const ANIMATION_WORDS: Record<string, true> = Object.fromEntries(
  "none initial inherit unset revert revert-layer linear ease ease-in ease-out ease-in-out step-start step-end infinite normal reverse alternate alternate-reverse forwards backwards both running paused auto replace add accumulate"
    .split(" ")
    .map((name) => [name, true]),
);

const CSS_WIDE_WORDS: Record<string, true> = {
  none: true,
  initial: true,
  inherit: true,
  unset: true,
  revert: true,
  "revert-layer": true,
};

export function parseCss(source: string, context = "stylesheet"): csstree.CssNode {
  try {
    return csstree.parse(source, {
      context,
      parseCustomProperty: true,
      onParseError(error) {
        throw error;
      },
    });
  } catch (error) {
    throw new Error(`Invalid CSS: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function cssOutput(ast: csstree.CssNode): string {
  return csstree.generate(ast).replaceAll("</", "\\3c /");
}

export function validateValue(ast: csstree.CssNode, scopeId?: string): void {
  csstree.walk(ast, function (node) {
    if (node.type === "Raw") {
      throw new Error("Unsupported or malformed CSS; use parsed CSS declarations and selectors.");
    }

    if (node.type === "Function") {
      const name = csstree.ident.decode(node.name).toLowerCase();
      if (name === "expression" || name === "-moz-binding") {
        throw new Error(`Unsafe CSS function: ${name}.`);
      }

      if (name === "url") {
        throw new Error("CSS URLs must use a literal url() source.");
      }
    }

    if (node.type === "Url") {
      node.value = node.value.trim();
      if (!safeUrl(node.value, true)) {
        throw new Error("CSS contains an unsafe URL.");
      }

      if (scopeId && node.value.startsWith("#")) {
        node.value = `#${namespaced(fragmentTarget(node.value.slice(1)), scopeId)}`;
      }
    }

    if (node.type === "String" && this.function?.type === "Function") {
      const name = csstree.ident.decode(this.function.name).toLowerCase();
      if ((name === "image-set" || name === "-webkit-image-set") && !safeUrl(node.value, true)) {
        throw new Error("CSS image-set contains an unsafe URL.");
      }
    }
  });
}

export function animationNames(
  declaration: csstree.Declaration,
  rename: (name: string) => string,
): void {
  const property = csstree.ident.decode(declaration.property).toLowerCase();
  if (
    !["animation", "animation-name", "-webkit-animation", "-webkit-animation-name"].includes(
      property,
    )
  ) {
    return;
  }

  const nameOnly = property.endsWith("animation-name");

  csstree.walk(declaration.value, function (node) {
    if (node.type === "Function") {
      const name = csstree.ident.decode(node.name).toLowerCase();
      if (["var", "env", "attr"].includes(name)) {
        throw new Error("Animation names must be literal so they can be isolated to this section.");
      }

      return this.skip;
    }

    if (node.type === "Identifier") {
      const name = csstree.ident.decode(node.name);
      const keywords = nameOnly ? CSS_WIDE_WORDS : ANIMATION_WORDS;
      if (!Object.hasOwn(keywords, name.toLowerCase())) {
        node.name = csstree.ident.encode(rename(name));
      }
    } else if (node.type === "String") {
      node.value = rename(node.value);
    }
  });
}

export function validateDeclaration(declaration: csstree.Declaration, scopeId?: string): void {
  const property = csstree.ident.decode(declaration.property).toLowerCase();
  const invalidProperty = property.startsWith("--")
    ? property.length === 2
    : !/^-?[a-zA-Z][a-zA-Z0-9-]*$/.test(property);

  if (invalidProperty || property === "behavior" || property === "-moz-binding") {
    throw new Error(`Unsupported CSS property: ${declaration.property}.`);
  }

  validateValue(declaration.value, scopeId);

  if (scopeId) {
    animationNames(declaration, (name) => namespaced(name, scopeId, "animation"));
  }
}

export function declarations(
  source: string,
  scopeId?: string,
  sanitize = false,
): csstree.DeclarationList {
  let ast: csstree.CssNode;

  try {
    ast = parseCss(source, "declarationList");
  } catch (error) {
    if (sanitize) {
      return { type: "DeclarationList", children: new csstree.List() };
    }

    throw error;
  }

  if (ast.type !== "DeclarationList") {
    throw new Error("Expected CSS declarations.");
  }

  ast.children.forEach((node, item, list) => {
    try {
      if (node.type !== "Declaration") {
        throw new Error("Inline styles must contain declarations only.");
      }

      validateDeclaration(node, scopeId);
    } catch (error) {
      if (!sanitize) {
        throw error;
      }

      list.remove(item);
    }
  });

  return ast;
}

export function rewriteCssReferences(ast: csstree.CssNode, rename: (id: string) => string): void {
  csstree.walk(ast, (node) => {
    if (node.type === "Url" && node.value.trim().startsWith("#")) {
      node.value = `#${rename(fragmentTarget(node.value.trim().slice(1)))}`;
    }

    if (node.type === "IdSelector") {
      node.name = csstree.ident.encode(rename(csstree.ident.decode(node.name)));
    }

    if (
      node.type === "AttributeSelector" &&
      csstree.ident.decode(node.name.name).toLowerCase() === "id" &&
      node.value
    ) {
      if (node.matcher !== "=") {
        throw new Error(
          'Use #id, [id], or an exact [id="name"] selector for namespaced element IDs.',
        );
      }

      const rawId =
        node.value.type === "String" ? node.value.value : csstree.ident.decode(node.value.name);
      node.value = { type: "String", value: rename(rawId) };
    }
  });
}
