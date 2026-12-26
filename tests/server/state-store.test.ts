import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { DEFAULT_DESIGN } from "../../src/core/params.ts";
import { setDesign, setMedia, undo } from "../../src/core/studio-state.ts";
import { resolveStateFilePath, StudioStateStore } from "../../src/server/state-store.ts";

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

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
    await store.mutate((state) => setDesign(state, { params: { seed: 412 } }));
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
    expect(reopened.getState().design.background.seed).toBe(412);

    await reopened.mutate((state) => undo(state));
    expect(reopened.getState().design.background.pattern).toBe("linear");
    expect(reopened.getState().design.background.seed).not.toBe(412);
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

  test.each([
    {
      shape: "valid",
      landing: { headline: "Old page", layout: "center", sections: [], sectionVariants: [] },
      landingHistory: [{ headline: "Older page", sections: [] }],
    },
    {
      shape: "malformed",
      landing: [{ sections: "broken" }, null],
      landingHistory: { 0: "broken" },
    },
  ])(
    "ignores $shape Landing data in version 1 files and drops it on the next write",
    async ({ landing, landingHistory }) => {
      const dir = await makeTempDir();
      const stateFile = join(dir, "state.json");
      const seeded = await StudioStateStore.open(stateFile);
      await seeded.mutate((state) =>
        setMedia(state, {
          kind: "logo",
          mode: "background",
          data: PNG_1X1_BASE64,
          mime: "image/png",
          name: "mark.png",
        }),
      );
      await seeded.mutate((state) => setDesign(state, { params: { seed: 512 } }));

      const current = JSON.parse(await readFile(stateFile, "utf8")) as { history: object };
      await writeFile(
        stateFile,
        JSON.stringify({
          ...current,
          landing,
          history: { ...current.history, landing: landingHistory },
        }),
      );

      const store = await StudioStateStore.open(stateFile);
      expect(store.getState()).toEqual(seeded.getState());

      await store.mutate((state) => setDesign(state, { params: { seed: 513 } }));
      const rewritten = await readFile(stateFile, "utf8");
      expect(rewritten).not.toContain("landing");
      const persisted = JSON.parse(rewritten) as {
        version: number;
        revision: number;
        design: { background: { seed: number } };
        media: { logo: { name: string } };
      };
      expect(persisted.version).toBe(1);
      expect(persisted.revision).toBe(3);
      expect(persisted.design.background.seed).toBe(513);
      expect(persisted.media.logo.name).toBe("mark.png");
    },
  );

  test("keeps the valid parts of a state file with malformed values", async () => {
    const dir = await makeTempDir();
    const stateFile = join(dir, "state.json");
    const logo = { data: PNG_1X1_BASE64, mime: "image/png", name: 7 };
    await writeFile(
      stateFile,
      JSON.stringify({
        design: { mode: "background", avatar: { cells: "64", seed: 9 }, format: { id: "nope" } },
        media: { image: { dataUrl: "data:text/html;base64,AAAA" }, logo },
        history: { design: [3, { mode: "background" }] },
        revision: -1,
      }),
    );

    const state = (await StudioStateStore.open(stateFile)).getState();
    expect(state.design).toEqual({
      ...DEFAULT_DESIGN,
      mode: "background",
      avatar: { ...DEFAULT_DESIGN.avatar, seed: 9 },
    });
    expect(state.media).toMatchObject({ image: null, logo: { name: "image", mime: "image/png" } });
    expect(state.history.design).toEqual([
      DEFAULT_DESIGN,
      { ...DEFAULT_DESIGN, mode: "background" },
    ]);
    expect(state.revision).toBe(0);
  });

  test("throws a clear error on corrupt JSON state files", async () => {
    const dir = await makeTempDir();
    const stateFile = join(dir, "corrupt.json");
    await writeFile(stateFile, "{ not valid json", "utf8");

    await expect(StudioStateStore.open(stateFile)).rejects.toThrow("Could not parse");

    await writeFile(stateFile, "[]", "utf8");
    await expect(StudioStateStore.open(stateFile)).rejects.toMatchObject({
      code: "invalid-state-file",
    });
  });

  test("resolves explicit state paths cleanly", () => {
    const resolved = resolveStateFilePath("/tmp/custom-dithered-state.json");
    expect(resolved).toBe("/tmp/custom-dithered-state.json");
  });
});
