import * as csstree from "css-tree";
import { defined } from "../safety.ts";
import {
  cssOutput,
  declarations,
  parseCss,
  rewriteCssReferences,
  validateDeclaration,
  validateValue,
} from "./css-values.ts";
import { assertCss, namespaced, validateScope } from "./scope-identity.ts";

const WRAPPER_DISPLAYS: Record<string, true> = Object.fromEntries(
  "block flow-root inline-block flex inline-flex grid inline-grid table inline-table list-item none"
    .split(" ")
    .map((name) => [name, true]),
);

function scopeSelector(
  selector: csstree.Selector,
  scopeId: string,
  root: string,
): { selector: csstree.Selector; matchesRoot: boolean } {
  let scopeCount = 0;

  rewriteCssReferences(selector, (id) => namespaced(id, scopeId));

  csstree.walk(selector, (node) => {
    if (node.type === "Raw" || node.type === "NestingSelector") {
      throw new Error(
        "Nested or unsupported selectors are not supported; write explicit section-local selectors.",
      );
    }

    if (node.type === "Combinator" && ![" ", ">", "+", "~"].includes(node.name)) {
      throw new Error("Unsupported CSS selector combinator.");
    }

    if (
      node.type === "PseudoClassSelector" &&
      csstree.ident.decode(node.name).toLowerCase() === "scope"
    ) {
      scopeCount++;
    }

    if (
      node.type === "PseudoElementSelector" &&
      ["slotted", "part"].includes(csstree.ident.decode(node.name).toLowerCase())
    ) {
      throw new Error("Shadow/global pseudo-elements are not section-local selectors.");
    }
  });

  const children = selector.children.toArray();
  const first = children[0];
  const leadingScope =
    first?.type === "PseudoClassSelector" &&
    csstree.ident.decode(first.name).toLowerCase() === "scope" &&
    !first.children;

  if (scopeCount > 0 && (!leadingScope || scopeCount !== 1)) {
    throw new Error(
      ":scope must appear once, at the start of a selector, outside selector functions.",
    );
  }

  if (first?.type === "Combinator") {
    throw new Error("Start relative selectors with :scope, for example :scope > .item.");
  }

  let matchesRoot = false;

  if (leadingScope) {
    const combinator = children.find((child) => child.type === "Combinator");
    if (
      combinator?.type === "Combinator" &&
      (combinator.name === "+" || combinator.name === "~" || combinator.name === "||")
    ) {
      throw new Error(
        ":scope cannot select siblings outside its section. Target a descendant instead.",
      );
    }

    matchesRoot = !combinator && !children.some((child) => child.type === "PseudoElementSelector");
    const parsedRoot = parseCss(root, "selector") as csstree.Selector;
    const attribute = defined(parsedRoot.children.first, "parsed scope attribute selector");

    selector.children.forEach((child, item, list) => {
      if (child === first) {
        list.replace(item, csstree.List.createItem(attribute));
      }
    });
  }

  const scoped = leadingScope
    ? csstree.generate(selector)
    : `${root} ${csstree.generate(selector)}`;
  return { selector: parseCss(scoped, "selector") as csstree.Selector, matchesRoot };
}

function validateWrapperDeclaration(
  declaration: csstree.Declaration,
  scopeId: string,
  matchesRoot: boolean,
): void {
  const property = csstree.ident.decode(declaration.property).toLowerCase();
  const value = csstree.generate(declaration.value).toLowerCase();
  const pageRoot = scopeId.startsWith("page:");

  const protectedProperty =
    matchesRoot &&
    (property === "all" ||
      (!pageRoot && property === "position" && value !== "relative") ||
      (property === "isolation" && value !== "isolate") ||
      (!pageRoot &&
        property === "contain" &&
        value !== "layout paint" &&
        value !== "paint layout"));

  if (protectedProperty) {
    throw new Error(
      `The section wrapper's '${property}' is protected for layout and paint isolation; apply it to a child instead.`,
    );
  }

  if (property === "display" && !Object.hasOwn(WRAPPER_DISPLAYS, value)) {
    throw new Error(
      "The section wrapper and its animations need a literal boxed display (block, flex, grid, or similar), not contents/inline/inherited display.",
    );
  }
}

export function scopeCss(css: string, scopeId: string): string {
  assertCss(css);
  validateScope(scopeId);

  const ast = parseCss(css);
  if (ast.type !== "StyleSheet") {
    throw new Error("Expected a CSS stylesheet.");
  }

  validateValue(ast);
  const root = `[data-section-id=${csstree.string.encode(scopeId)}]`;

  const visitRules = (children: csstree.List<csstree.CssNode>, frames = false): void => {
    children.forEach((node) => {
      if (node.type === "Rule") {
        if (node.prelude.type !== "SelectorList") {
          throw new Error("CSS rules must have parsed selectors.");
        }

        let matchesRoot = false;

        if (!frames) {
          node.prelude.children.forEach((selector, item, list) => {
            if (selector.type !== "Selector") {
              throw new Error("Unsupported CSS selector.");
            }

            const scoped = scopeSelector(selector, scopeId, root);
            matchesRoot ||= scoped.matchesRoot;
            list.replace(item, csstree.List.createItem(scoped.selector));
          });
        } else {
          node.prelude.children.forEach((selector) => {
            if (selector.type !== "Selector" || selector.children.size !== 1) {
              throw new Error("Keyframe selectors must be from, to, or a percentage.");
            }

            const step = defined(selector.children.first, "keyframe selector step");
            const validPercent =
              step.type === "Percentage" && Number(step.value) >= 0 && Number(step.value) <= 100;
            const validKeyword =
              step.type === "TypeSelector" &&
              ["from", "to"].includes(csstree.ident.decode(step.name).toLowerCase());

            if (!validPercent && !validKeyword) {
              throw new Error(
                "Keyframe selectors must be from, to, or a percentage between 0 and 100.",
              );
            }
          });
        }

        node.block.children.forEach((declaration) => {
          if (declaration.type !== "Declaration") {
            throw new Error(
              "Nested CSS rules are not supported; use explicit selectors or media queries.",
            );
          }

          validateDeclaration(declaration, scopeId);
          if (matchesRoot || frames) {
            validateWrapperDeclaration(declaration, scopeId, matchesRoot);
          }
        });
      } else if (node.type === "Atrule") {
        const name = csstree.ident.decode(node.name).toLowerCase();
        if (!node.block || !node.prelude) {
          throw new Error(`Unsupported global CSS rule: @${name}.`);
        }

        if (name === "media" || name === "supports") {
          if (frames) {
            throw new Error("Media/supports rules cannot be nested inside keyframes.");
          }

          visitRules(node.block.children);
        } else if (name === "keyframes" || name === "-webkit-keyframes") {
          if (frames || node.prelude.type !== "AtrulePrelude" || node.prelude.children.size !== 1) {
            throw new Error("A keyframes rule must have one literal animation name.");
          }

          const identifier = defined(node.prelude.children.first, "keyframes identifier");
          if (identifier.type === "Identifier") {
            identifier.name = namespaced(
              csstree.ident.decode(identifier.name),
              scopeId,
              "animation",
            );
          } else if (identifier.type === "String") {
            identifier.value = namespaced(identifier.value, scopeId, "animation");
          } else {
            throw new Error("Keyframes require a literal name.");
          }

          visitRules(node.block.children, true);
        } else {
          throw new Error(
            `@${name} is not section-local. Use local selectors, @media, @supports, or namespaced @keyframes.`,
          );
        }
      } else {
        throw new Error("Unsupported CSS outside a style rule.");
      }
    });
  };

  visitRules(ast.children);

  const boundary = scopeId.startsWith("page:")
    ? "isolation:isolate!important"
    : "position:relative!important;isolation:isolate!important;contain:layout paint!important";

  return `${cssOutput(ast)}\n${root.replaceAll("</", "\\3c /")}{${boundary}}`;
}

export function componentCss(css: string, node: string): string {
  const scope = `component:${node}`;
  const tree = csstree.parse(scopeCss(css, scope));

  csstree.walk(tree, (part) => {
    if (
      part.type === "AttributeSelector" &&
      part.name.name === "data-section-id" &&
      part.value?.type === "String" &&
      part.value.value === scope
    ) {
      part.name.name = "data-node-id";
      part.value.value = node;
    }
  });

  return csstree.generate(tree);
}

export function styleProperty(property: string): string {
  const decoded = csstree.ident.decode(property);
  return decoded.startsWith("--") ? decoded : decoded.toLowerCase();
}

export function styleDeclaration(
  property: string,
  value: string,
  scopeId?: string,
): csstree.Declaration {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Style values must be nonempty strings; use null to remove a declaration.");
  }

  const ast = declarations(`${property}:${value}`, scopeId);
  const declaration = ast.children.first;

  if (
    ast.children.size !== 1 ||
    declaration?.type !== "Declaration" ||
    styleProperty(declaration.property) !== styleProperty(property)
  ) {
    throw new Error(`Style '${property}' must contain exactly one declaration value.`);
  }

  return declaration;
}

function bareRootSelector(selector: csstree.CssNode): boolean {
  if (selector.type !== "Selector" || selector.children.size !== 1) {
    return false;
  }

  const first = defined(selector.children.first, "root selector item");
  return (
    first.type === "PseudoClassSelector" &&
    csstree.ident.decode(first.name).toLowerCase() === "scope" &&
    !first.children
  );
}

export function readRootStyle(css: string): Record<string, string> {
  assertCss(css);
  const ast = parseCss(css);

  if (ast.type !== "StyleSheet") {
    throw new Error("Expected a CSS stylesheet.");
  }

  validateValue(ast);
  const result: Record<string, string> = Object.create(null);
  const important = new Set<string>();

  ast.children.forEach((node) => {
    if (
      node.type !== "Rule" ||
      node.prelude.type !== "SelectorList" ||
      !node.prelude.children.toArray().some(bareRootSelector)
    ) {
      return;
    }

    node.block.children.forEach((declaration) => {
      if (declaration.type !== "Declaration") {
        throw new Error("Root styles must contain declarations only.");
      }

      const property = styleProperty(declaration.property);
      if (important.has(property) && !declaration.important) {
        return;
      }

      if (declaration.important) {
        important.add(property);
      }

      result[property] =
        `${cssOutput(declaration.value)}${declaration.important ? " !important" : ""}`;
    });
  });

  return result;
}

export function editRootStyle(
  css: string,
  scopeId: string,
  values: Record<string, string | null>,
): string {
  scopeCss(css, scopeId);
  const ast = parseCss(css);

  if (ast.type !== "StyleSheet") {
    throw new Error("Expected a CSS stylesheet.");
  }

  const updates = new Map<string, csstree.Declaration | null>();
  for (const [property, value] of Object.entries(values)) {
    updates.set(styleProperty(property), value === null ? null : styleDeclaration(property, value));
  }

  const children: csstree.CssNode[] = [];

  ast.children.forEach((node) => {
    if (node.type !== "Rule" || node.prelude.type !== "SelectorList") {
      children.push(node);
      return;
    }

    const rootSelectors = node.prelude.children.toArray().filter(bareRootSelector);
    if (rootSelectors.length === 0) {
      children.push(node);
      return;
    }

    const otherSelectors = node.prelude.children
      .toArray()
      .filter((selector) => !bareRootSelector(selector));
    const remaining = node.block.children
      .toArray()
      .filter(
        (declaration) =>
          declaration.type !== "Declaration" || !updates.has(styleProperty(declaration.property)),
      );

    if (otherSelectors.length > 0) {
      node.prelude.children = new csstree.List<csstree.CssNode>().fromArray(otherSelectors);
      children.push(node);
    }

    if (remaining.length > 0) {
      children.push({
        type: "Rule",
        prelude: {
          type: "SelectorList",
          children: new csstree.List<csstree.CssNode>().fromArray(rootSelectors),
        },
        block: {
          type: "Block",
          children: new csstree.List<csstree.CssNode>().fromArray(remaining),
        },
      });
    }
  });

  const overrides = [...updates.values()].filter(
    (declaration): declaration is csstree.Declaration => declaration !== null,
  );

  if (overrides.length > 0) {
    children.push({
      type: "Rule",
      prelude: parseCss(":scope", "selectorList") as csstree.SelectorList,
      block: {
        type: "Block",
        children: new csstree.List<csstree.CssNode>().fromArray(overrides),
      },
    });
  }

  ast.children = new csstree.List<csstree.CssNode>().fromArray(children);
  const result = cssOutput(ast);
  scopeCss(result, scopeId);
  return result;
}
