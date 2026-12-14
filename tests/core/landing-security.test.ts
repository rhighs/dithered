import { describe, expect, test } from "vitest";
import {
  buildLanding,
  fontLink,
  LANDING_DEFAULTS,
  patchLanding,
} from "../../src/core/landing/index.ts";
import { safeUrl } from "../../src/core/landing/scope-identity.ts";
import { fontStack } from "../../src/core/landing/typography.ts";

describe("landing HTML, CSS, font, and URL hardening", () => {
  test("blocks style breakout via landing.fonts and prototype lookup in fontLink", () => {
    const malicious = "x</style><script>alert(1)</script>";
    const patched = patchLanding(LANDING_DEFAULTS, {
      fonts: {
        display: malicious,
        body: 'Inter";}</style><script>alert(2)</script>',
        mono: "Geist Mono",
      },
    });

    expect(patched.fonts.display).toBe(LANDING_DEFAULTS.fonts.display);
    expect(patched.fonts.body).toBe(LANDING_DEFAULTS.fonts.body);
    expect(fontStack(malicious, "display")).not.toContain("</style>");
    expect(fontStack(malicious, "display")).not.toContain("<script>");

    const built = buildLanding(
      { ...LANDING_DEFAULTS, fonts: { display: malicious, body: "Inter", mono: "system" } },
      "",
      [],
    );
    expect(built).not.toContain("<script>alert(1)</script>");

    const protoLink = fontLink({ display: "toString", body: "constructor", mono: "system" });
    expect(protoLink).not.toContain("native");
    expect(protoLink).not.toContain("function");
  });

  test("escapes style breakout in landing.css and sanitizes landing.html", () => {
    const landing = patchLanding(LANDING_DEFAULTS, {
      css: "body { color: red; }</style><script>window.pwn=1</script>",
      html: '<section><h1>Safe</h1><script>window.pwn=2</script><img src="file:///etc/passwd" onerror="window.pwn=3"></section>',
    });

    const built = buildLanding(landing, "", []);
    expect(built).toContain("\\3c /style>");
    expect(built).not.toContain("<script>window.pwn=1</script>");
    expect(built).not.toContain("<script>window.pwn=2</script>");
    expect(built).not.toContain("onerror=");
    expect(built).not.toContain("file:///etc/passwd");
    expect(built).toContain("Safe");
  });

  test("disallows file: URLs in safeUrl for both link and asset contexts", () => {
    expect(safeUrl("file:///etc/passwd", true)).toBe(false);
    expect(safeUrl("file:///etc/passwd", false)).toBe(false);
    expect(safeUrl("data:image/png;base64,AAAA", true)).toBe(true);
    expect(safeUrl("https://example.com/photo.png", true)).toBe(true);
  });

  test("emits FX runtime without empty catch blocks", () => {
    const landing = patchLanding(LANDING_DEFAULTS, {
      tokens: { ambient: true, wordmark: "dither" },
    });

    const built = buildLanding(landing, "", ["#111111", "#ffffff"]);
    expect(built).toContain('"letterSpacing" in o');
    expect(built).not.toMatch(/catch\s*\([^)]*\)\s*\{\s*\}/);
  });
});
