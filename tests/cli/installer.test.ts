import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const INSTALL_SH = join(REPO_ROOT, "install.sh");

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeExecutable(filePath: string, content: string): void {
  writeFileSync(filePath, content, "utf8");
  chmodSync(filePath, 0o755);
}

function createFixtureRepo(root: string, versionLabel: string): string {
  const repoDir = join(root, "fixture-repo");
  execFileSync("git", ["init", "-b", "main", repoDir], { stdio: "ignore" });
  execFileSync("git", ["-C", repoDir, "config", "user.email", "test@example.com"], {
    stdio: "ignore",
  });
  execFileSync("git", ["-C", repoDir, "config", "user.name", "Test User"], {
    stdio: "ignore",
  });
  execFileSync("git", ["-C", repoDir, "config", "core.hooksPath", "/dev/null"], {
    stdio: "ignore",
  });
  writeFileSync(join(repoDir, "version.txt"), `${versionLabel}\n`, "utf8");
  execFileSync("git", ["-C", repoDir, "add", "version.txt"], { stdio: "ignore" });
  execFileSync("git", ["-C", repoDir, "commit", "-m", `chore: release ${versionLabel}`], {
    stdio: "ignore",
  });
  return repoDir;
}

function createFakePnpmBin(root: string): string {
  const binDir = join(root, "fake-bin");
  execFileSync("mkdir", ["-p", binDir], { stdio: "ignore" });
  writeExecutable(
    join(binDir, "pnpm"),
    [
      "#!/bin/sh",
      "set -eu",
      'if [ "$1" = "install" ]; then',
      "  exit 0",
      "fi",
      'if [ "$1" = "run" ] && [ "$2" = "build" ]; then',
      "  mkdir -p dist-node/cli",
      "  ver=$(cat version.txt)",
      '  printf \'%s\\n\' "import { argv } from \\"node:process\\"; console.log(JSON.stringify({ version: \\"$ver\\", args: argv.slice(2) }));" > dist-node/cli/index.js',
      "  exit 0",
      "fi",
      "exit 1",
      "",
    ].join("\n"),
  );
  return binDir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("install.sh", () => {
  test("passes POSIX sh syntax check", () => {
    execFileSync("sh", ["-n", INSTALL_SH], { stdio: "pipe" });
  });

  test("rejects Node.js versions older than 22.12", () => {
    const root = makeTempDir("dithered-inst-node-");
    const fakeBin = join(root, "bin");
    execFileSync("mkdir", ["-p", fakeBin], { stdio: "ignore" });
    writeExecutable(
      join(fakeBin, "node"),
      ["#!/bin/sh", 'if [ "$1" = "-v" ]; then echo "v20.11.0"; exit 0; fi', "exit 1", ""].join(
        "\n",
      ),
    );
    writeExecutable(join(fakeBin, "pnpm"), "#!/bin/sh\nexit 0\n");

    let stderr = "";
    try {
      execFileSync("sh", [INSTALL_SH], {
        env: {
          ...process.env,
          PATH: `${fakeBin}:${process.env["PATH"] ?? ""}`,
          DITHERED_INSTALL_DIR: join(root, "out-bin"),
          DITHERED_HOME: join(root, "out-home"),
        },
        stdio: "pipe",
      });
    } catch (error) {
      const err = error as { stderr?: Buffer };
      stderr = err.stderr?.toString("utf8") ?? "";
    }

    expect(stderr).toContain("Node.js 22.12 or later is required");
  });

  test("installs, upgrades idempotently, and handles spaces in install paths", () => {
    const root = makeTempDir("dithered-inst-flow-");
    const repoDir = createFixtureRepo(root, "v1");
    const fakeBin = createFakePnpmBin(root);
    const installDir = join(root, "bin dir");
    const appHome = join(root, "app home");
    const env = {
      ...process.env,
      PATH: `${fakeBin}:${process.env["PATH"] ?? ""}`,
      DITHERED_REPO_URL: `file://${repoDir}`,
      DITHERED_REF: "main",
      DITHERED_INSTALL_DIR: installDir,
      DITHERED_HOME: appHome,
    };

    const firstOut = execFileSync("sh", [INSTALL_SH], { env, encoding: "utf8" });
    expect(firstOut).toContain(`Installed dithered to ${installDir}/dithered`);

    const launcher = join(installDir, "dithered");
    expect((statSync(launcher).mode & 0o111) !== 0).toBe(true);

    const runV1 = JSON.parse(
      execFileSync(launcher, ["design", "get", "--json"], { encoding: "utf8" }),
    ) as { version: string; args: string[] };
    expect(runV1).toEqual({ version: "v1", args: ["design", "get", "--json"] });

    writeFileSync(join(repoDir, "version.txt"), "v2\n", "utf8");
    execFileSync("git", ["-C", repoDir, "commit", "-am", "chore: release v2"], {
      stdio: "ignore",
    });

    execFileSync("sh", [INSTALL_SH], { env, encoding: "utf8" });
    const runV2 = JSON.parse(execFileSync(launcher, ["status"], { encoding: "utf8" })) as {
      version: string;
      args: string[];
    };
    expect(runV2).toEqual({ version: "v2", args: ["status"] });
  }, 30_000);
});
