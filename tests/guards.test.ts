import { readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import {
  ALLOWED_BUILT_DEPENDENCIES,
  checkDependencies,
  checkFilenames,
  checkGateCompleteness,
  checkModuleSize,
  checkPowershellComments,
  checkTomlComments,
  checkUnsafePatterns,
  checkWorkspaceSupplyChain,
  countNonBlankLines,
  findPowershellCommentLines,
  findTomlCommentLines,
  findUnsafePatterns,
  isKebabCaseFilename,
  MAX_MODULE_LINES,
  MAX_RUNTIME_DEPENDENCIES,
  runRepoGuards,
} from "../scripts/guards.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function makeDeps(count: number): Record<string, string> {
  return Object.fromEntries(Array.from({ length: count }, (_, i) => [`dep-${i + 1}`, "^1.0.0"]));
}

function makeNonBlankLines(count: number): string {
  return Array.from({ length: count }, (_, i) => `export const line${i} = ${i};`).join("\n");
}

function validScripts(): Record<string, string> {
  return {
    "build:web": "vite build",
    "build:node": "tsc -p tsconfig.node.json",
    build: "pnpm run build:web && pnpm run build:node",
    "lint:comments": "ast-grep scan --config .ast-grep/sgconfig.yml src scripts tests",
    "lint:biome": "biome check .",
    "lint:md": "rumdl check .",
    typecheck: "tsc --noEmit",
    guards: "node scripts/guards.ts",
    test: "vitest run",
    check:
      "pnpm run lint:comments && pnpm run lint:biome && pnpm run typecheck && pnpm run build && pnpm run guards && pnpm run test && pnpm run lint:md",
  };
}

describe("structural guard constants", () => {
  test("module ceiling is pinned at 400 non-blank lines", () => {
    expect(MAX_MODULE_LINES).toBe(400);
  });

  test("runtime dependency ceiling is pinned at 10 packages", () => {
    expect(MAX_RUNTIME_DEPENDENCIES).toBe(10);
  });
});

describe("module size guard", () => {
  test("counts non-blank lines only and ignores empty or whitespace-only lines", () => {
    const content = ["const a = 1;", "", "   ", "\t", "const b = 2;", "", "const c = 3;"].join(
      "\n",
    );
    expect(countNonBlankLines(content)).toBe(3);
    expect(countNonBlankLines("")).toBe(0);
  });

  test("passes at exactly 400 non-blank lines even with generous blank lines and fails at 401", () => {
    const atLimitWithSpacing = [makeNonBlankLines(MAX_MODULE_LINES), "", "   ", "", "\t"].join(
      "\n\n",
    );
    const overLimit = makeNonBlankLines(MAX_MODULE_LINES + 1);

    expect(checkModuleSize([{ path: "src/ok.ts", content: atLimitWithSpacing }]).ok).toBe(true);

    const failure = checkModuleSize([{ path: "src/too-big.ts", content: overLimit }]);
    expect(failure.ok).toBe(false);
    expect(failure.errors[0]).toContain("src/too-big.ts");
    expect(failure.errors[0]).toContain(String(MAX_MODULE_LINES + 1));
    expect(failure.errors[0]).toContain(String(MAX_MODULE_LINES));
  });

  test("checks .ts, .tsx, and .css files and ignores non-module files", () => {
    const overLimit = makeNonBlankLines(MAX_MODULE_LINES + 1);
    const result = checkModuleSize([
      { path: "src/style.css", content: overLimit },
      { path: "src/view.tsx", content: overLimit },
      { path: "src/notes.md", content: overLimit },
    ]);
    expect(result.ok).toBe(false);
    expect(result.errors).toHaveLength(2);
  });

  test("enforces shrink-only legacy exemptions and rejects stale entries", () => {
    const legacy = { "src/legacy.ts": 500 };

    expect(
      checkModuleSize([{ path: "src/legacy.ts", content: makeNonBlankLines(500) }], legacy).ok,
    ).toBe(true);
    expect(
      checkModuleSize([{ path: "src/legacy.ts", content: makeNonBlankLines(501) }], legacy).ok,
    ).toBe(false);

    const shrunk = checkModuleSize(
      [{ path: "src/legacy.ts", content: makeNonBlankLines(MAX_MODULE_LINES) }],
      legacy,
    );
    expect(shrunk.ok).toBe(false);
    expect(shrunk.errors[0]).toContain("stale legacy exemption");

    const missing = checkModuleSize([], legacy);
    expect(missing.ok).toBe(false);
    expect(missing.errors[0]).toContain("missing file");
  });
});

describe("dependency guard", () => {
  test("ten runtime dependencies pass and eleven fail", () => {
    expect(checkDependencies({ dependencies: makeDeps(10), installScripts: {} }).ok).toBe(true);
    const over = checkDependencies({ dependencies: makeDeps(11), installScripts: {} });
    expect(over.ok).toBe(false);
    expect(over.errors[0]).toContain("11");
  });

  test("rejects runtime dependencies declaring install lifecycle scripts", () => {
    const bad = checkDependencies({
      dependencies: { shady: "^1.0.0" },
      installScripts: { shady: ["postinstall", "build"] },
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors[0]).toContain("postinstall");

    const clean = checkDependencies({
      dependencies: { safe: "^1.0.0" },
      installScripts: { safe: ["build", "test"] },
    });
    expect(clean.ok).toBe(true);

    const missing = checkDependencies({
      dependencies: { safe: "^1.0.0" },
      installScripts: {},
      missingManifests: ["safe"],
    });
    expect(missing.ok).toBe(false);
    expect(missing.errors[0]).toContain("missing");

    const allowedTransitive = checkDependencies({
      dependencies: { safe: "^1.0.0" },
      installScripts: { esbuild: ["postinstall"] },
      allowedBuiltDependencies: ALLOWED_BUILT_DEPENDENCIES,
    });
    expect(allowedTransitive.ok).toBe(true);

    const unallowedTransitive = checkDependencies({
      dependencies: { safe: "^1.0.0" },
      installScripts: { "rogue-pkg": ["postinstall"] },
      allowedBuiltDependencies: ALLOWED_BUILT_DEPENDENCIES,
    });
    expect(unallowedTransitive.ok).toBe(false);
    expect(unallowedTransitive.errors[0]).toContain("rogue-pkg");
  });

  test("validates pnpm-workspace.yaml supply-chain hardening and TOML comments", () => {
    expect(
      checkWorkspaceSupplyChain(
        "minimumReleaseAge: 10080\nstrictDepBuilds: true\nblockExoticSubdeps: true\ntrustPolicy: no-downgrade\nonlyBuiltDependencies:\n  - esbuild\n",
      ).ok,
    ).toBe(true);
    expect(checkWorkspaceSupplyChain("minimumReleaseAge: 10080\n").ok).toBe(false);

    expect(findTomlCommentLines('[MD013]\nline_length = 100\nlabel = "has # inside"\n')).toEqual(
      [],
    );
    expect(findTomlCommentLines("# banned\n[MD013]\nline_length = 100 # inline\n")).toEqual([1, 3]);
    expect(checkTomlComments([{ path: ".rumdl.toml", content: "[MD013]\n# comment\n" }]).ok).toBe(
      false,
    );
  });
});

describe("unsafe pattern guard", () => {
  test("allows safe code including logical negation, inequality, and handled catch blocks", () => {
    const source = `
      const label = "any as unknown as foo!";
      export function run(flag: boolean): boolean {
        try {
          return !flag && label !== "other";
        } catch (error) {
          console.error(error);
          return false;
        }
      }
    `;
    expect(findUnsafePatterns("src/clean.ts", source)).toEqual([]);
    expect(checkUnsafePatterns([{ path: "src/clean.ts", content: source }]).ok).toBe(true);
  });

  test("rejects any, as unknown as, non-null assertions, and empty catch blocks", () => {
    const cases = [
      { kind: "any", code: "export const x: any = 1;" },
      { kind: "as-unknown-as", code: "export const x = (1 as unknown as string);" },
      { kind: "as-unknown-as", code: "export const x = (1 as unknown) as string;" },
      { kind: "as-unknown-as", code: "export const x = ((1 as unknown)) as string;" },
      { kind: "as-unknown-as", code: "export const x = 1 as never as string;" },
      { kind: "non-null", code: "export const x = (a?: string) => a!.length;" },
      { kind: "empty-catch", code: "export function x() { try { return 1; } catch {} }" },
      { kind: "empty-catch", code: "export function x() { try { return 1; } catch (e) {} }" },
      { kind: "empty-catch", code: "export function x() { try { return 1; } catch { ; } }" },
    ] as const;

    for (const item of cases) {
      const hits = findUnsafePatterns("src/bad.ts", item.code);
      expect(hits.some((hit) => hit.kind === item.kind)).toBe(true);
      expect(checkUnsafePatterns([{ path: "src/bad.ts", content: item.code }]).ok).toBe(false);
    }
  });

  test("supports shrink-only legacy counts and explicit helper allowlist", () => {
    const oneHit = "export const x = (a?: string) => a!.length;";
    const twoHits = "export const x = (a?: string, b?: string) => a!.length + b!.length;";

    expect(
      checkUnsafePatterns([{ path: "src/old.ts", content: oneHit }], { "src/old.ts": 1 }).ok,
    ).toBe(true);
    expect(
      checkUnsafePatterns([{ path: "src/old.ts", content: twoHits }], { "src/old.ts": 1 }).ok,
    ).toBe(false);
    expect(
      checkUnsafePatterns([{ path: "src/old.ts", content: "export const x = 1;" }], {
        "src/old.ts": 1,
      }).ok,
    ).toBe(false);
    expect(
      checkUnsafePatterns(
        [{ path: "src/helpers.ts", content: oneHit }],
        {},
        new Set(["src/helpers.ts"]),
      ).ok,
    ).toBe(true);
  });
});

describe("kebab-case filename guard", () => {
  test("accepts kebab-case files and mandated filenames", () => {
    expect(isKebabCaseFilename("src/core/color-space.ts")).toBe(true);
    expect(isKebabCaseFilename("tests/guards.test.ts")).toBe(true);
    expect(isKebabCaseFilename("README.md")).toBe(true);
    expect(isKebabCaseFilename("AGENTS.md")).toBe(true);
    expect(isKebabCaseFilename("LICENSE")).toBe(true);
    expect(isKebabCaseFilename("index.html")).toBe(true);
    expect(isKebabCaseFilename("vite.config.ts")).toBe(true);
  });

  test("rejects camelCase, PascalCase, and snake_case files or directories", () => {
    const result = checkFilenames([
      "src/DeckPanel.tsx",
      "src/myModule.ts",
      "src/bad_name.ts",
      "src/BadDir/file.ts",
    ]);
    expect(result.ok).toBe(false);
    expect(result.errors).toHaveLength(4);
  });
});

describe("gate completeness guard", () => {
  test("passes when check chains all required validation tools", () => {
    expect(checkGateCompleteness(validScripts()).ok).toBe(true);
  });

  test("fails when check is missing, omits any step, or guts a sub-script", () => {
    const noCheck = validScripts();
    delete noCheck["check"];
    expect(checkGateCompleteness(noCheck).ok).toBe(false);

    const omittedGuards = {
      ...validScripts(),
      check:
        "pnpm run lint:comments && pnpm run lint:biome && pnpm run typecheck && pnpm run build && pnpm run test && pnpm run lint:md",
    };
    const omitResult = checkGateCompleteness(omittedGuards);
    expect(omitResult.ok).toBe(false);
    expect(omitResult.errors.some((error) => error.includes("guards"))).toBe(true);

    const guttedComments = { ...validScripts(), "lint:comments": "echo skipped" };
    const gutResult = checkGateCompleteness(guttedComments);
    expect(gutResult.ok).toBe(false);
    expect(gutResult.errors.some((error) => error.includes("lint:comments"))).toBe(true);
  });
});

describe("PowerShell comment guard", () => {
  test("ignores # and <# inside quoted PowerShell strings", () => {
    const clean = "$a = 'it''s # fine'\n$b = \"`\"#<#\"\nWrite-Host $a\n";
    expect(findPowershellCommentLines(clean)).toEqual([]);
    expect(checkPowershellComments([{ path: "install.ps1", content: clean }]).ok).toBe(true);
  });

  test("rejects full-line, trailing, and block comments in PowerShell files", () => {
    expect(findPowershellCommentLines("# header\n$x = 1\n")).toEqual([1]);
    expect(findPowershellCommentLines("$x = 'a#b' # trailing\n")).toEqual([1]);
    expect(findPowershellCommentLines("$x = 1\n<# block\ncomment #>\n$y = 2\n")).toEqual([2]);

    const failed = checkPowershellComments([
      { path: "install.ps1", content: "$x = 1 # trailing\n" },
    ]);
    expect(failed.ok).toBe(false);
    expect(failed.errors[0]).toContain("install.ps1");
  });
});

describe("live repository guards", () => {
  test("repository passes every structural guard with zero legacy exemptions", () => {
    const result = runRepoGuards(REPO_ROOT);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  test("top-level src contains only canonical subsystem directories", () => {
    const entries = readdirSync(resolve(REPO_ROOT, "src")).sort();
    expect(entries).toEqual(["cli", "core", "mcp", "server", "web"]);
  });
});
