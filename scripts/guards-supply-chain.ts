import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

export type GuardResult = { ok: boolean; errors: string[] };

export type SourceFile = { path: string; content: string };

export const ALLOWED_BUILT_DEPENDENCIES: ReadonlySet<string> = new Set(["esbuild"]);

export const LIFECYCLE_SCRIPTS: readonly string[] = ["preinstall", "install", "postinstall"];

export type PackageManifest = {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
};

export type CollectedInstallScripts = {
  installScripts: Record<string, string[]>;
  missingManifests: string[];
};

export function readPackageJson(filePath: string): PackageManifest {
  return JSON.parse(readFileSync(filePath, "utf8")) as PackageManifest;
}

export function findTomlCommentLines(content: string): number[] {
  const lines: number[] = [];
  let line = 1;
  let state: "code" | "basic" | "multiline-basic" | "literal" | "multiline-literal" = "code";
  let index = 0;

  while (index < content.length) {
    const char = content[index] ?? "";
    const next3 = content.slice(index, index + 3);

    if (char === "\n") {
      if (state === "basic" || state === "literal") {
        state = "code";
      }

      line++;
      index++;
      continue;
    }

    if (state === "code") {
      if (char === "#") {
        lines.push(line);
        while (index < content.length && content[index] !== "\n") {
          index++;
        }

        continue;
      }

      if (next3 === '"""') {
        state = "multiline-basic";
        index += 3;
        continue;
      }

      if (next3 === "'''") {
        state = "multiline-literal";
        index += 3;
        continue;
      }

      if (char === '"') {
        state = "basic";
      } else if (char === "'") {
        state = "literal";
      }

      index++;
      continue;
    }

    if (state === "basic") {
      if (char === "\\") {
        index += 2;
        continue;
      }

      if (char === '"') {
        state = "code";
      }

      index++;
      continue;
    }

    if (state === "multiline-basic") {
      if (char === "\\") {
        index += 2;
        continue;
      }

      if (next3 === '"""') {
        state = "code";
        index += 3;
        continue;
      }

      index++;
      continue;
    }

    if (state === "literal") {
      if (char === "'") {
        state = "code";
      }

      index++;
      continue;
    }

    if (next3 === "'''") {
      state = "code";
      index += 3;
      continue;
    }

    index++;
  }

  return lines;
}

export function checkTomlComments(files: readonly SourceFile[]): GuardResult {
  const errors: string[] = [];

  for (const file of files) {
    if (extname(file.path).toLowerCase() !== ".toml") {
      continue;
    }

    const lines = findTomlCommentLines(file.content);
    if (lines.length > 0) {
      errors.push(`${file.path}: TOML comments are banned (line(s) ${lines.join(", ")})`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function findPowershellCommentLines(content: string): number[] {
  const lines: number[] = [];
  let line = 1;
  let quote: "single" | "double" | null = null;
  let index = 0;

  while (index < content.length) {
    const char = content[index] ?? "";

    if (char === "\n") {
      line++;
      index++;
      continue;
    }

    if (quote === "single") {
      if (char === "'") {
        if (content[index + 1] === "'") {
          index += 2;
          continue;
        }

        quote = null;
      }

      index++;
      continue;
    }

    if (quote === "double") {
      if (char === "`") {
        index += 2;
        continue;
      }

      if (char === '"') {
        quote = null;
      }

      index++;
      continue;
    }

    if (char === "'") {
      quote = "single";
      index++;
      continue;
    }

    if (char === '"') {
      quote = "double";
      index++;
      continue;
    }

    if (char === "#") {
      lines.push(line);
      while (index < content.length && content[index] !== "\n") {
        index++;
      }

      continue;
    }

    if (char === "<" && content[index + 1] === "#") {
      lines.push(line);
      index += 2;
      while (index < content.length) {
        if (content[index] === "\n") {
          line++;
        }

        if (content[index] === "#" && content[index + 1] === ">") {
          index += 2;
          break;
        }

        index++;
      }

      continue;
    }

    index++;
  }

  return lines;
}

export function checkPowershellComments(files: readonly SourceFile[]): GuardResult {
  const errors: string[] = [];

  for (const file of files) {
    if (extname(file.path).toLowerCase() !== ".ps1") {
      continue;
    }

    const lines = findPowershellCommentLines(file.content);
    if (lines.length > 0) {
      errors.push(`${file.path}: PowerShell comments are banned (line(s) ${lines.join(", ")})`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function collectInstallScripts(
  rootDir: string,
  dependencies: Readonly<Record<string, string>>,
  devDependencies: Readonly<Record<string, string>> = {},
): CollectedInstallScripts {
  const installScripts: Record<string, string[]> = {};
  const missingManifests: string[] = [];

  const recordManifest = (name: string, manifestPath: string): void => {
    const parsed = readPackageJson(manifestPath);
    const scripts = Object.keys(parsed.scripts ?? {});
    const existing = installScripts[name] ?? [];
    installScripts[name] = [...new Set([...existing, ...scripts])];
  };

  const declared = [...new Set([...Object.keys(dependencies), ...Object.keys(devDependencies)])];
  for (const name of declared) {
    const manifest = join(rootDir, "node_modules", name, "package.json");
    if (!existsSync(manifest)) {
      missingManifests.push(name);
      continue;
    }

    recordManifest(name, manifest);
  }

  const pnpmDir = join(rootDir, "node_modules", ".pnpm");
  if (existsSync(pnpmDir) && statSync(pnpmDir).isDirectory()) {
    for (const storeEntry of readdirSync(pnpmDir)) {
      const nestedModules = join(pnpmDir, storeEntry, "node_modules");
      if (!existsSync(nestedModules) || !statSync(nestedModules).isDirectory()) {
        continue;
      }

      for (const pkgEntry of readdirSync(nestedModules)) {
        if (pkgEntry.startsWith(".")) {
          continue;
        }

        const packageNames = pkgEntry.startsWith("@")
          ? readdirSync(join(nestedModules, pkgEntry)).map((child) => `${pkgEntry}/${child}`)
          : [pkgEntry];

        for (const packageName of packageNames) {
          const manifest = join(nestedModules, packageName, "package.json");
          if (existsSync(manifest)) {
            recordManifest(packageName, manifest);
          }
        }
      }
    }
  }

  return { installScripts, missingManifests };
}

export function checkWorkspaceSupplyChain(content: string): GuardResult {
  const errors: string[] = [];

  if (!/^strictDepBuilds:\s*true\s*$/m.test(content)) {
    errors.push("pnpm-workspace.yaml must set strictDepBuilds: true");
  }

  if (!/^blockExoticSubdeps:\s*true\s*$/m.test(content)) {
    errors.push("pnpm-workspace.yaml must set blockExoticSubdeps: true");
  }

  if (!/^trustPolicy:\s*no-downgrade\s*$/m.test(content)) {
    errors.push("pnpm-workspace.yaml must set trustPolicy: no-downgrade");
  }

  if (!/^(?:onlyBuiltDependencies|allowBuilds):/m.test(content)) {
    errors.push("pnpm-workspace.yaml must declare an explicit build-script allowlist");
  }

  return { ok: errors.length === 0, errors };
}
