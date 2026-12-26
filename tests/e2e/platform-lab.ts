import type { CdpBrowserSession } from "./cdp-browser.ts";

const withoutAttribute = (owner: string, property: string, attribute: string): string => `(() => {
  delete ${owner}.prototype.${property};
  const { setAttribute } = Element.prototype;
  Element.prototype.setAttribute = function (name, value) {
    if (name !== "${attribute}") setAttribute.call(this, name, value);
  };
})()`;

export const WITHOUT_INTEREST = withoutAttribute(
  "HTMLButtonElement",
  "interestForElement",
  "interestfor",
);

export const WITHOUT_CLOSEDBY = withoutAttribute("HTMLDialogElement", "closedBy", "closedby");

export const WITHOUT_ANCHORS = `(() => {
  const supports = CSS.supports.bind(CSS);
  CSS.supports = (...query) => !query.join().includes("position-area") && supports(...query);
  const strip = (at) => {
    for (let i = at.cssRules.length - 1; i >= 0; i--) {
      const rule = at.cssRules[i];
      if (rule instanceof CSSPositionTryRule || rule.conditionText?.includes("position-area")) at.deleteRule(i);
      else if (rule.cssRules?.length) strip(rule);
    }
  };
  addEventListener("DOMContentLoaded", () => Array.from(document.styleSheets).forEach(strip));
})()`;

export const WITHOUT_DELAYS = `(() => {
  const { setTimeout } = window;
  window.setTimeout = (run, ms, ...args) => setTimeout(run, ms === 500 ? 0 : ms, ...args);
  addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = "* { interest-delay: 0s } [role=tooltip] { animation: none !important }";
    document.head.append(style);
  });
})()`;

export async function withPlatform(
  browser: CdpBrowserSession,
  sources: readonly string[],
  run: () => Promise<void>,
): Promise<void> {
  const added: unknown[] = [];
  for (const source of sources) {
    const { identifier } = await browser.send("Page.addScriptToEvaluateOnNewDocument", { source });
    added.push(identifier);
  }

  try {
    await run();
  } finally {
    for (const identifier of added) {
      await browser.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    }
  }
}
