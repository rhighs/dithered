/* Compile the MCP server to one binary and put it where Tauri bundles it, so
   the installed app carries its own agent connection and nobody needs Bun. */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const host = /host: (\S+)/.exec(Bun.spawnSync(["rustc", "-vV"]).stdout.toString())?.[1];
const triple = process.env.TAURI_ENV_TARGET_TRIPLE || host;

const TARGETS: Record<string, string> = {
  "aarch64-apple-darwin": "bun-darwin-arm64",
  "x86_64-apple-darwin": "bun-darwin-x64",
  "x86_64-pc-windows-msvc": "bun-windows-x64",
  "x86_64-unknown-linux-gnu": "bun-linux-x64",
  "aarch64-unknown-linux-gnu": "bun-linux-arm64",
};
const target = triple && TARGETS[triple];
if (!target) throw new Error(`No Bun target for ${triple}`);

mkdirSync(resolve(root, "src-tauri/binaries"), { recursive: true });
const out = resolve(root, `src-tauri/binaries/dithered-mcp-${triple}${triple?.includes("windows") ? ".exe" : ""}`);
const build = Bun.spawnSync(["bun", "build", "--compile", "--minify", `--target=${target}`, resolve(root, "mcp/server.ts"), "--outfile", out], { stdout: "inherit", stderr: "inherit" });
process.exit(build.exitCode ?? 1);
