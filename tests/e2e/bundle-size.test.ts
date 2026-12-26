import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { DIST_DIR } from "./harness.ts";

const MAX_ASSET_BYTES = 500_000;

describe("web bundle", () => {
  test("keeps every built asset at or below 500,000 bytes", async () => {
    const dir = join(DIST_DIR, "assets");
    const names = await readdir(dir);
    expect(names.some((name) => name.endsWith(".js"))).toBe(true);

    const sizes = await Promise.all(
      names.map(async (name) => ({ name, size: (await stat(join(dir, name))).size })),
    );
    expect(sizes.filter(({ size }) => size > MAX_ASSET_BYTES)).toEqual([]);
  });
});
