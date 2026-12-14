#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import {
  ALLOWED_BUILT_DEPENDENCIES,
  checkPowershellComments,
  checkTomlComments,
  checkWorkspaceSupplyChain,
  collectInstallScripts,
  findPowershellCommentLines,
  findTomlCommentLines,
  type GuardResult,
  LIFECYCLE_SCRIPTS,
  readPackageJson,
  type SourceFile,
} from "./guards-supply-chain.ts";

export {
  ALLOWED_BUILT_DEPENDENCIES,
  checkPowershellComments,
  checkTomlComments,
  checkWorkspaceSupplyChain,
  collectInstallScripts,
  findPowershellCommentLines,
  findTomlCommentLines,
  type GuardResult,
  LIFECYCLE_SCRIPTS,
  type SourceFile,
};

export const MAX_MODULE_LINES = 400;

export const MAX_RUNTIME_DEPENDENCIES = 10;

export const MODULE_LINE_EXTENSIONS: ReadonlySet<string> = new Set([".ts", ".tsx", ".css"]);

export const UNSAFE_PATTERN_EXTENSIONS: ReadonlySet<string> = new Set([".ts", ".tsx"]);

export const SCAN_DIRECTORIES: readonly string[] = ["src", "scripts", "tests"];

export const SKIP_DIRECTORIES: ReadonlySet<string> = new Set([
  "node_modules",
  "dist",
  "dist-node",
  "coverage",
]);

export const MANDATED_FILENAMES: ReadonlySet<string> = new Set([
  "README.md",
  "AGENTS.md",
  "LICENSE",
  "index.html",
  "vite.config.ts",
  "vitest.config.ts",
]);

export const UNSAFE_HELPER_ALLOWLIST: ReadonlySet<string> = new Set();

export type GateStep = {
  readonly script: string;
  readonly pattern: RegExp;
  readonly description: string;
};

export const REQUIRED_GATE_STEPS: readonly GateStep[] = [
  { script: "lint:comments", pattern: /\bast-grep\b/, description: "ast-grep comment ban" },
  { script: "lint:biome", pattern: /\bbiome\s+check\b/, description: "Biome format and lint" },
  { script: "typecheck", pattern: /\btsc\s+--noEmit\b/, description: "TypeScript typecheck" },
  { script: "build", pattern: /\bbuild:web\b.*\bbuild:node\b/, description: "web and node build" },
  { script: "guards", pattern: /\bscripts\/guards\.ts\b/, description: "structural guards" },
  { script: "test", pattern: /\bvitest\s+run\b/, description: "Vitest test suite" },
  { script: "lint:md", pattern: /\brumdl\s+check\b/, description: "Markdown lint" },
];

export type UnsafeHitKind = "any" | "as-unknown-as" | "non-null" | "empty-catch";

export type UnsafeHit = { kind: UnsafeHitKind; line: number };

const KEBAB_SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const KEBAB_FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+)+$/;

export function countNonBlankLines(content: string): number {
  if (content.length === 0) {
    return 0;
  }

  return content.split(/\r?\n/).filter((line) => line.trim().length > 0).length;
}

export function checkModuleSize(
  files: readonly SourceFile[],
  legacyLimits: Readonly<Record<string, number>> = {},
): GuardResult {
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const file of files) {
    if (!MODULE_LINE_EXTENSIONS.has(extname(file.path))) {
      continue;
    }

    seen.add(file.path);
    const lines = countNonBlankLines(file.content);
    const legacy = legacyLimits[file.path];

    if (legacy !== undefined) {
      if (lines <= MAX_MODULE_LINES) {
        errors.push(
          `${file.path}: ${lines} non-blank lines is at or below ${MAX_MODULE_LINES}; remove stale legacy exemption`,
        );
      } else if (lines > legacy) {
        errors.push(
          `${file.path}: ${lines} non-blank lines exceeds legacy ratchet ${legacy} (ceiling ${MAX_MODULE_LINES})`,
        );
      }
    } else if (lines > MAX_MODULE_LINES) {
      errors.push(`${file.path}: ${lines} non-blank lines exceeds ceiling ${MAX_MODULE_LINES}`);
    }
  }

  for (const legacyPath of Object.keys(legacyLimits)) {
    if (!seen.has(legacyPath)) {
      errors.push(`${legacyPath}: stale legacy module-size exemption for missing file`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function checkDependencies(input: {
  dependencies: Readonly<Record<string, string>>;
  installScripts: Readonly<Record<string, readonly string[]>>;
  missingManifests?: readonly string[];
  allowedBuiltDependencies?: ReadonlySet<string>;
}): GuardResult {
  const errors: string[] = [];
  const runtimeNames = Object.keys(input.dependencies);
  const runtimeSet = new Set(runtimeNames);
  const allowedBuilt = input.allowedBuiltDependencies ?? ALLOWED_BUILT_DEPENDENCIES;

  if (runtimeNames.length > MAX_RUNTIME_DEPENDENCIES) {
    errors.push(
      `runtime dependencies: ${runtimeNames.length} exceeds ceiling ${MAX_RUNTIME_DEPENDENCIES}`,
    );
  }

  for (const missing of input.missingManifests ?? []) {
    errors.push(`${missing}: declared dependency manifest is missing from node_modules`);
  }

  const allPackages = new Set([...runtimeNames, ...Object.keys(input.installScripts)]);
  for (const name of allPackages) {
    const scripts = input.installScripts[name] ?? [];
    const offending = scripts.filter((script) => LIFECYCLE_SCRIPTS.includes(script));
    if (offending.length === 0) {
      continue;
    }

    if (runtimeSet.has(name) || !allowedBuilt.has(name)) {
      errors.push(`${name} declares install lifecycle script(s): ${offending.join(", ")}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

function unwrapParens(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }

  return current;
}

function isEmptyCatchBlock(block: ts.Block): boolean {
  return block.statements.every((statement) => statement.kind === ts.SyntaxKind.EmptyStatement);
}

export function findUnsafePatterns(filePath: string, content: string): UnsafeHit[] {
  const ext = extname(filePath);
  if (!UNSAFE_PATTERN_EXTENSIONS.has(ext)) {
    return [];
  }

  const scriptKind = ext === ".tsx" ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );
  const hits: UnsafeHit[] = [];

  const lineOf = (node: ts.Node): number =>
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

  const visit = (node: ts.Node): void => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      hits.push({ kind: "any", line: lineOf(node) });
    } else if (ts.isAsExpression(node)) {
      const inner = unwrapParens(node.expression);
      if (
        ts.isAsExpression(inner) &&
        (inner.type.kind === ts.SyntaxKind.UnknownKeyword ||
          inner.type.kind === ts.SyntaxKind.NeverKeyword)
      ) {
        hits.push({ kind: "as-unknown-as", line: lineOf(node) });
      }
    } else if (node.kind === ts.SyntaxKind.NonNullExpression) {
      hits.push({ kind: "non-null", line: lineOf(node) });
    } else if (ts.isCatchClause(node) && isEmptyCatchBlock(node.block)) {
      hits.push({ kind: "empty-catch", line: lineOf(node) });
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return hits;
}

export function checkUnsafePatterns(
  files: readonly SourceFile[],
  legacyLimits: Readonly<Record<string, number>> = {},
  allowlist: ReadonlySet<string> = UNSAFE_HELPER_ALLOWLIST,
): GuardResult {
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const file of files) {
    if (!UNSAFE_PATTERN_EXTENSIONS.has(extname(file.path))) {
      continue;
    }

    seen.add(file.path);
    if (allowlist.has(file.path)) {
      continue;
    }

    const hits = findUnsafePatterns(file.path, file.content);
    const legacy = legacyLimits[file.path];
    const summary = hits.map((hit) => `${hit.kind}@L${hit.line}`).join(", ");

    if (legacy !== undefined) {
      if (hits.length === 0) {
        errors.push(`${file.path}: has 0 unsafe patterns; remove stale legacy exemption`);
      } else if (hits.length > legacy) {
        errors.push(
          `${file.path}: ${hits.length} unsafe pattern(s) exceeds legacy ratchet ${legacy} (${summary})`,
        );
      }
    } else if (hits.length > 0) {
      errors.push(`${file.path}: ${hits.length} forbidden unsafe pattern(s) (${summary})`);
    }
  }

  for (const legacyPath of Object.keys(legacyLimits)) {
    if (!seen.has(legacyPath)) {
      errors.push(`${legacyPath}: stale legacy unsafe-pattern exemption for missing file`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function isKebabCaseFilename(
  filePath: string,
  mandated: ReadonlySet<string> = MANDATED_FILENAMES,
): boolean {
  const normalized = filePath.replace(/\\/g, "/").replace(/^\.\//, "");
  const segments = normalized.split("/").filter(Boolean);
  const basename = segments.at(-1);
  if (!basename) {
    return false;
  }

  const directories = segments.slice(0, -1);
  if (!directories.every((dir) => KEBAB_SEGMENT.test(dir))) {
    return false;
  }

  if (mandated.has(basename)) {
    return true;
  }

  return KEBAB_FILE.test(basename);
}

export function checkFilenames(
  paths: readonly string[],
  mandated: ReadonlySet<string> = MANDATED_FILENAMES,
): GuardResult {
  const errors: string[] = [];

  for (const path of paths) {
    if (!isKebabCaseFilename(path, mandated)) {
      errors.push(`${path}: filename or directory is not kebab-case`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function checkGateCompleteness(
  scripts: Readonly<Record<string, string | undefined>>,
): GuardResult {
  const errors: string[] = [];
  const checkScript = scripts["check"];

  if (!checkScript) {
    errors.push('package.json is missing the "check" gate script');
    return { ok: false, errors };
  }

  for (const step of REQUIRED_GATE_STEPS) {
    const command = scripts[step.script];
    if (!command) {
      errors.push(`package.json is missing required gate sub-script "${step.script}"`);
    } else if (!step.pattern.test(command)) {
      errors.push(
        `package.json script "${step.script}" does not run ${step.description} (got "${command}")`,
      );
    }

    const callPattern = new RegExp(`\\bpnpm\\s+(?:run\\s+)?${step.script.replace(":", "\\:")}\\b`);
    if (!callPattern.test(checkScript)) {
      errors.push(`package.json "check" script omits required step "${step.script}"`);
    }
  }

  const buildWeb = scripts["build:web"];
  if (!buildWeb || !/\bvite\s+build\b/.test(buildWeb)) {
    errors.push('package.json "build:web" script must invoke "vite build"');
  }

  const buildNode = scripts["build:node"];
  if (!buildNode || !/\btsc\s+-p\s+tsconfig\.node\.json\b/.test(buildNode)) {
    errors.push('package.json "build:node" script must invoke "tsc -p tsconfig.node.json"');
  }

  return { ok: errors.length === 0, errors };
}

function walkTree(rootDir: string, currentDir: string, out: string[]): void {
  for (const entry of readdirSync(currentDir)) {
    if (entry.startsWith(".") || SKIP_DIRECTORIES.has(entry)) {
      continue;
    }

    const full = join(currentDir, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) {
      walkTree(rootDir, full, out);
    } else {
      out.push(relative(rootDir, full).replace(/\\/g, "/"));
    }
  }
}

export function runRepoGuards(rootDir: string): GuardResult {
  const paths: string[] = [];
  const tomlPaths: string[] = [];
  const ps1Paths: string[] = [];

  for (const dir of SCAN_DIRECTORIES) {
    const target = join(rootDir, dir);
    if (existsSync(target) && statSync(target).isDirectory()) {
      walkTree(rootDir, target, paths);
    }
  }

  for (const entry of readdirSync(rootDir)) {
    const full = join(rootDir, entry);
    if (!statSync(full).isFile()) {
      continue;
    }

    const ext = extname(entry).toLowerCase();
    if (!entry.startsWith(".") && MODULE_LINE_EXTENSIONS.has(ext)) {
      paths.push(entry);
    }

    if (ext === ".toml") {
      tomlPaths.push(entry);
    }

    if (ext === ".ps1") {
      ps1Paths.push(entry);
    }
  }

  paths.sort();
  tomlPaths.sort();
  ps1Paths.sort();

  const files: SourceFile[] = paths.map((path) => ({
    path,
    content: readFileSync(join(rootDir, path), "utf8"),
  }));
  const tomlFiles: SourceFile[] = [
    ...files.filter((file) => extname(file.path).toLowerCase() === ".toml"),
    ...tomlPaths.map((path) => ({
      path,
      content: readFileSync(join(rootDir, path), "utf8"),
    })),
  ];
  const ps1Files: SourceFile[] = ps1Paths.map((path) => ({
    path,
    content: readFileSync(join(rootDir, path), "utf8"),
  }));

  const pkg = readPackageJson(join(rootDir, "package.json"));
  const dependencies = pkg.dependencies ?? {};
  const devDependencies = pkg.devDependencies ?? {};
  const collected = collectInstallScripts(rootDir, dependencies, devDependencies);
  const workspacePath = join(rootDir, "pnpm-workspace.yaml");
  const workspaceResult = existsSync(workspacePath)
    ? checkWorkspaceSupplyChain(readFileSync(workspacePath, "utf8"))
    : { ok: false, errors: ["pnpm-workspace.yaml is missing"] };

  const results = [
    checkModuleSize(files),
    checkDependencies({
      dependencies,
      installScripts: collected.installScripts,
      missingManifests: collected.missingManifests,
    }),
    checkUnsafePatterns(files),
    checkFilenames(paths),
    checkGateCompleteness(pkg.scripts ?? {}),
    checkTomlComments(tomlFiles),
    checkPowershellComments(ps1Files),
    workspaceResult,
  ];

  const errors = results.flatMap((result) => result.errors);
  return { ok: errors.length === 0, errors };
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }

  return import.meta.url === pathToFileURL(resolve(entry)).href;
}

if (isDirectRun()) {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const result = runRepoGuards(rootDir);

  if (!result.ok) {
    for (const error of result.errors) {
      console.error(`guard failed: ${error}`);
    }

    process.exit(1);
  }

  console.log("All structural guards passed.");
}
