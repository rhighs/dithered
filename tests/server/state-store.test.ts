import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { setDesign, setLanding, undo } from "../../src/core/studio-state.ts";
import { resolveStateFilePath, StudioStateStore } from "../../src/server/state-store.ts";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dithered-store-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("StudioStateStore", () => {
  test("creates default state when file does not exist and persists atomically across reloads", async () => {
    const dir = await makeTempDir();
    const stateFile = join(dir, "nested", "state.json");

    const store = await StudioStateStore.open(stateFile);
    expect(store.getState().revision).toBe(0);

    const events: { revision: number; note?: string; source: string }[] = [];
    const unsubscribe = store.subscribe((event) => {
      events.push({
        revision: event.state.revision,
        source: event.source,
        ...(event.note !== undefined ? { note: event.note } : {}),
      });
    });

    await store.mutate(
      (state) => setDesign(state, { mode: "background", preset: "synth-sunset" }),
      { note: "switch to synth sunset" },
    );
    await store.mutate((state) =>
      setLanding(state, { patch: { headline: "Saved landing headline" } }),
    );
    unsubscribe();

    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ revision: 1, source: "api", note: "switch to synth sunset" });

    const persisted = JSON.parse(await readFile(stateFile, "utf8")) as {
      version: number;
      revision: number;
    };
    expect(persisted.version).toBe(1);
    expect(persisted.revision).toBe(2);

    const reopened = await StudioStateStore.open(stateFile);
    expect(reopened.getState().revision).toBe(2);
    expect(reopened.getState().design.mode).toBe("background");
    expect(reopened.getState().design.background.pattern).toBe("linear");
    expect(reopened.getState().landing.headline).toBe("Saved landing headline");

    await reopened.mutate((state) => undo(state, { target: "landing" }));
    expect(reopened.getState().landing.headline).not.toBe("Saved landing headline");
  });

  test("serializes concurrent mutations without dropping updates", async () => {
    const dir = await makeTempDir();
    const stateFile = join(dir, "state.json");
    const store = await StudioStateStore.open(stateFile);

    await Promise.all([
      store.mutate((state) => setDesign(state, { params: { seed: 10 } })),
      store.mutate((state) => setDesign(state, { params: { seed: 20 } })),
      store.mutate((state) => setDesign(state, { params: { seed: 30 } })),
    ]);

    expect(store.getState().revision).toBe(3);
    expect(store.getState().design.avatar.seed).toBe(30);
    expect(store.getState().history.design).toHaveLength(3);
  });

  test("throws a clear error on corrupt JSON state files", async () => {
    const dir = await makeTempDir();
    const stateFile = join(dir, "corrupt.json");
    await writeFile(stateFile, "{ not valid json", "utf8");

    await expect(StudioStateStore.open(stateFile)).rejects.toThrow("Could not parse");
  });

  test("resolves explicit state paths cleanly", () => {
    const resolved = resolveStateFilePath("/tmp/custom-dithered-state.json");
    expect(resolved).toBe("/tmp/custom-dithered-state.json");
  });
});
