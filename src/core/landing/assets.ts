import * as csstree from "css-tree";
import { parseFragment, serialize } from "parse5";
import { cssOutput, declarations, parseCss, validateValue } from "./css-values.ts";
import { elements, SVG_NS } from "./markup-tree.ts";
import type { AssetMapper } from "./schema.ts";
import { assertCss, assertMarkup, SVG_STYLE_ATTRS, safeUrl } from "./scope-identity.ts";

function localAsset(source: string): boolean {
  const value = source.trim().toLowerCase();
  return (
    Boolean(value) &&
    !value.startsWith("#") &&
    !value.startsWith("//") &&
    !value.startsWith("http:") &&
    !value.startsWith("https:") &&
    !value.startsWith("data:")
  );
}

async function mappedAsset(source: string, mapper: AssetMapper): Promise<string> {
  if (!safeUrl(source, true)) {
    throw new Error(`Unsafe image/CSS asset URL: ${source.slice(0, 80)}.`);
  }

  if (!localAsset(source)) {
    return source;
  }

  const result = await mapper(source);
  if (typeof result !== "string" || !result || !safeUrl(result, true)) {
    throw new Error("The asset mapper returned an invalid or unsafe image URL.");
  }

  return result;
}

async function mapCssTree(ast: csstree.CssNode, mapper: AssetMapper): Promise<void> {
  validateValue(ast);
  const pending: Promise<void>[] = [];

  csstree.walk(ast, function (node) {
    if (node.type === "Url") {
      pending.push(
        mappedAsset(node.value, mapper).then((value) => {
          node.value = value;
        }),
      );
    }

    if (node.type === "String" && this.function?.type === "Function") {
      const name = csstree.ident.decode(this.function.name).toLowerCase();
      if (name === "image-set" || name === "-webkit-image-set") {
        pending.push(
          mappedAsset(node.value, mapper).then((value) => {
            node.value = value;
          }),
        );
      }
    }
  });

  await Promise.all(pending);
}

export async function mapMarkupAssets(html: string, mapper: AssetMapper): Promise<string> {
  assertMarkup(html);
  const fragment = parseFragment(html);
  const pending: Promise<void>[] = [];

  for (const element of elements(fragment)) {
    for (const attr of element.attrs) {
      if (
        (element.tagName === "img" && attr.name === "src") ||
        ((element.tagName === "image" || element.tagName === "feImage") && attr.name === "href")
      ) {
        pending.push(
          mappedAsset(attr.value, mapper).then((value) => {
            attr.value = value;
          }),
        );
      } else if (attr.name === "style") {
        const ast = declarations(attr.value);
        pending.push(
          mapCssTree(ast, mapper).then(() => {
            attr.value = cssOutput(ast);
          }),
        );
      } else if (
        element.namespaceURI === SVG_NS &&
        Object.hasOwn(SVG_STYLE_ATTRS, attr.name.toLowerCase())
      ) {
        const ast = parseCss(attr.value, "value");
        pending.push(
          mapCssTree(ast, mapper).then(() => {
            attr.value = cssOutput(ast);
          }),
        );
      }
    }
  }

  await Promise.all(pending);
  return serialize(fragment);
}

export async function mapCssAssets(css: string, mapper: AssetMapper): Promise<string> {
  assertCss(css);
  const ast = parseCss(css);
  await mapCssTree(ast, mapper);
  return cssOutput(ast);
}
