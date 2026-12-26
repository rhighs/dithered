import { describe, expect, test, vi } from "vitest";
import type { MediaAsset } from "../../src/core/studio-model.ts";
import type { LoadedImage } from "../../src/web/image.ts";
import { createMediaSlot } from "../../src/web/media-slot.ts";

const asset = (name: string): MediaAsset => ({
  data: name,
  mime: "image/png",
  name,
  dataUrl: `data:image/png;base64,${name}`,
});

const [A, B, C] = [asset("A"), asset("B"), asset("C")];

function setup() {
  const events: string[] = [];
  const started: PromiseWithResolvers<LoadedImage>[] = [];
  const decoded: string[] = [];
  const names = new Map<ImageBitmap, string>();
  let copies = 0;

  const image = (name: string): LoadedImage => {
    const label = `${name}${++copies}`;
    const bitmap: ImageBitmap = {
      width: 1,
      height: 1,
      close: () => events.push(`close ${label}`),
    };
    names.set(bitmap, label);
    return { name, width: 1, height: 1, bitmap };
  };

  const slot = createMediaSlot({
    decode: ({ name }) => {
      const work = Promise.withResolvers<LoadedImage>();
      decoded.push(name);
      started.push(work);
      return work.promise;
    },
    setBitmap: (bitmap) => events.push(`draw ${bitmap ? names.get(bitmap) : "nothing"}`),
    onShow: (loaded, dataUrl) =>
      events.push(`show ${loaded?.name ?? "nothing"} ${dataUrl?.at(-1) ?? "-"}`),
  });

  const finish = async (index: number): Promise<void> => {
    started[index]?.resolve(image(decoded[index] ?? ""));
    await Promise.resolve();
    await Promise.resolve();
  };

  const fail = async (index: number): Promise<void> => {
    started[index]?.reject(new Error("broken"));
    await Promise.resolve();
    await Promise.resolve();
  };

  return { slot, events, decoded, image, finish, fail };
}

describe("media slot", () => {
  test("switches the renderer to the new bitmap before closing the old one", async () => {
    const { slot, events, finish } = setup();
    slot.sync(A);
    await finish(0);
    slot.sync(B);
    await finish(1);
    slot.sync(null);

    expect(events).toEqual([
      "draw A1",
      "show A A",
      "draw B2",
      "close A1",
      "show B B",
      "draw nothing",
      "close B2",
      "show nothing -",
    ]);
    expect(slot.current()).toBeNull();
  });

  test("decodes a data URL once while it is wanted or shown", async () => {
    const { slot, decoded, finish } = setup();
    slot.sync(A);
    slot.sync(A);
    await finish(0);
    slot.sync({ ...A });

    expect(decoded).toEqual(["A"]);
  });

  test.each([
    ["before", [1, 2]],
    ["after", [2, 1]],
  ])("ends on A for A, B, A when the last decode finishes %s B", async (_name, order) => {
    const { slot, events, decoded, finish } = setup();
    slot.sync(A);
    slot.sync(B);
    slot.sync(A);
    expect(decoded).toEqual(["A", "B", "A"]);

    await finish(0);
    for (const index of order) {
      await finish(index);
    }

    expect(slot.current()?.name).toBe("A");
    expect(events.filter((event) => event.startsWith("show"))).toEqual(["show A A"]);
    expect(events.filter((event) => event.startsWith("close"))).toHaveLength(2);
    expect(new Set(events).size).toBe(events.length);
  });

  test("returns to the shown A without a second decode and closes the late B", async () => {
    const { slot, events, decoded, finish } = setup();
    slot.sync(A);
    await finish(0);
    slot.sync(B);
    slot.sync(A);
    await finish(1);

    expect(slot.current()?.name).toBe("A");
    expect(decoded).toEqual(["A", "B"]);
    expect(events).toEqual(["draw A1", "show A A", "close B2"]);
  });

  test("a removal wins over the decode it interrupts", async () => {
    const { slot, events, finish } = setup();
    slot.sync(A);
    slot.sync(null);
    await finish(0);

    expect(slot.current()).toBeNull();
    expect(events).toEqual(["close A1"]);
  });

  test("a newer request and a shown upload make older work stale", async () => {
    const { slot, events, image, finish } = setup();
    slot.sync(A);
    const first = slot.begin();
    const second = slot.begin();
    await finish(0);
    expect(slot.isCurrent(first)).toBe(false);
    expect(slot.isCurrent(second)).toBe(true);

    slot.show(image("C"), C.dataUrl);
    expect(slot.isCurrent(second)).toBe(false);
    expect(events).toEqual(["close A1", "draw C2", "show C C"]);
  });

  test("decodes again after an abandoned upload interrupted the wanted image", async () => {
    const { slot, decoded, finish } = setup();
    slot.sync(A);
    slot.begin();
    await finish(0);
    expect(slot.current()).toBeNull();

    slot.sync(A);
    await finish(1);
    expect(decoded).toEqual(["A", "A"]);
    expect(slot.current()?.name).toBe("A");
  });

  test("decodes again after a failure and keeps the shown image until then", async () => {
    const skipped = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const { slot, decoded, finish, fail } = setup();
    slot.sync(A);
    await fail(0);
    expect(slot.current()).toBeNull();

    slot.sync(A);
    await finish(1);
    expect(slot.current()?.name).toBe("A");

    slot.sync(B);
    await fail(2);
    expect(slot.current()?.name).toBe("A");

    slot.sync(A);
    expect(decoded).toEqual(["A", "A", "B"]);
    slot.sync(B);
    await finish(3);
    expect(slot.current()?.name).toBe("B");
    expect(skipped).toHaveBeenCalledTimes(2);
    skipped.mockRestore();
  });

  test("a late failure leaves the newer request alone", async () => {
    const skipped = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const { slot, decoded, finish, fail } = setup();
    slot.sync(A);
    slot.sync(B);
    await fail(0);
    slot.sync(B);
    expect(decoded).toEqual(["A", "B"]);

    await finish(1);
    expect(slot.current()?.name).toBe("B");
    skipped.mockRestore();
  });

  test("dispose clears the renderer, closes the bitmap, and leaves the slot usable", async () => {
    const { slot, events, finish } = setup();
    slot.dispose();
    slot.sync(A);
    await finish(0);
    slot.sync(B);
    slot.dispose();
    await finish(1);
    expect(events).toEqual([
      "draw nothing",
      "draw A1",
      "show A A",
      "draw nothing",
      "close A1",
      "close B2",
    ]);

    slot.sync(A);
    await finish(2);
    expect(slot.current()?.name).toBe("A");
  });

  test("ready waits for the latest decode and survives a failed one", async () => {
    const skipped = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const { slot, finish, fail } = setup();
    let ready = false;
    slot.sync(A);
    const waiting = slot.ready().then(() => {
      ready = true;
    });
    slot.sync(B);
    await finish(0);
    await new Promise((resolve) => setTimeout(resolve));
    expect(ready).toBe(false);

    await fail(1);
    await waiting;
    expect(slot.current()).toBeNull();
    expect(skipped).toHaveBeenCalledOnce();
    skipped.mockRestore();
  });
});
