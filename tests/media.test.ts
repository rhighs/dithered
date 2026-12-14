import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { imageSourceFromFile, imageSourceFromUrl } from "../src/image.ts";
import { fetchImageSource } from "../src/media.ts";

const pixel = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
  ),
  (char) => char.charCodeAt(0),
);
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="red"/></svg>';

let fixture: Server;
let baseUrl = "";

function handleFixture(req: IncomingMessage, res: ServerResponse): void {
  const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
  switch (pathname) {
    case "/extensionless":
      res.writeHead(200, { "Content-Type": "image/png; charset=binary" });
      res.end(Buffer.from(pixel));
      return;
    case "/vector":
      res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8" });
      res.end(svg);
      return;
    case "/misleading.png":
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("Not an image");
      return;
    case "/missing-type":
      res.writeHead(200);
      res.end(Buffer.from(pixel));
      return;
    case "/too-large":
      res.writeHead(200, { "Content-Type": "image/png", "Content-Length": "32" });
      res.end(Buffer.alloc(32));
      return;
    case "/streamed":
      res.writeHead(200, { "Content-Type": "image/png" });
      res.write(Buffer.alloc(8));
      res.write(Buffer.alloc(8));
      res.end(Buffer.alloc(8));
      return;
    case "/empty":
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end();
      return;
    default:
      res.writeHead(404);
      res.end("Missing");
  }
}

function listenOnLoopback(server: Server): Promise<string> {
  return new Promise((resolveUrl, rejectUrl) => {
    server.once("error", rejectUrl);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", rejectUrl);
      const address = server.address() as AddressInfo | null;
      if (!address) {
        rejectUrl(new Error("Fixture server did not expose a bound address"));
        return;
      }
      resolveUrl(`http://127.0.0.1:${address.port}`);
    });
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolveClose, rejectClose) => {
    server.close((error) => {
      if (error) rejectClose(error);
      else resolveClose();
    });
  });
}

beforeAll(async () => {
  fixture = createServer(handleFixture);
  baseUrl = await listenOnLoopback(fixture);
});

afterAll(async () => {
  await closeServer(fixture);
});

const url = (path: string) => new URL(path, baseUrl).href;

describe("HTTP image import boundary", () => {
  test("accepts extensionless images using response MIME and retains exact bytes", async () => {
    const { blob, name } = await fetchImageSource(url("/extensionless"));
    expect(blob.type).toBe("image/png");
    expect(name).toBe("extensionless.png");
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(pixel);
  });

  test("preserves SVG bytes and supplies its MIME extension", async () => {
    const { blob, name } = await fetchImageSource(url("/vector"));
    expect(blob.type).toBe("image/svg+xml");
    expect(name).toBe("vector.svg");
    expect(await blob.text()).toBe(svg);
  });

  test("rejects unsupported schemes before attempting a download", async () => {
    for (const source of [
      "file:///tmp/image.png",
      "ftp://localhost/image.png",
      "data:image/png;base64,AAAA",
      "javascript:alert(1)",
      "not a URL",
    ]) {
      await expect(fetchImageSource(source)).rejects.toThrow(/HTTP\(S\)/);
    }
  });

  test("reports HTTP failures with the returned status", async () => {
    await expect(fetchImageSource(url("/absent"))).rejects.toThrow(/404/);
  });

  test("does not trust a filename in place of an image MIME type", async () => {
    await expect(fetchImageSource(url("/misleading.png"))).rejects.toThrow(/image.*text\/plain/i);
    await expect(fetchImageSource(url("/missing-type"))).rejects.toThrow(
      /did not return an image/i,
    );
  });

  test("rejects byte limits that cannot bound a download", async () => {
    for (const maxBytes of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(fetchImageSource(url("/extensionless"), maxBytes)).rejects.toThrow(
        /byte limit/i,
      );
    }
  });

  test("rejects declared oversize bytes before accepting an asset", async () => {
    await expect(fetchImageSource(url("/too-large"), 16)).rejects.toThrow(/too large.*16 bytes/i);
  });

  test("bounds streamed bytes when Content-Length is absent", async () => {
    await expect(fetchImageSource(url("/streamed"), 16)).rejects.toThrow(/too large.*16 bytes/i);
  });

  test("accepts an image exactly at the byte limit", async () => {
    const { blob } = await fetchImageSource(url("/extensionless"), pixel.byteLength);
    expect(blob.size).toBe(pixel.byteLength);
  });

  test("rejects empty image responses", async () => {
    await expect(fetchImageSource(url("/empty"))).rejects.toThrow(/empty/i);
  });

  test("reports network failure with actionable browser CORS guidance", async () => {
    const closed = createServer((_req, res) => res.end());
    const closedUrl = await listenOnLoopback(closed);
    const address = new URL("/image", closedUrl).href;
    await closeServer(closed);
    await expect(fetchImageSource(address)).rejects.toThrow(/CORS.*upload/i);
  });
});

describe("portable document image sources", () => {
  test("rejects non-image data and non-HTTP source schemes", async () => {
    for (const source of [
      "data:text/html,<h1>Not an image</h1>",
      "file:///tmp/image.png",
      "javascript:alert(1)",
    ]) {
      await expect(imageSourceFromUrl(source)).rejects.toThrow(/HTTP\(S\).*image data/i);
    }
  });

  test("rejects malformed base64 image data before decoding", async () => {
    await expect(imageSourceFromUrl("data:image/png;base64,%%%")).rejects.toThrow(
      /invalid image data/i,
    );
  });

  test("rejects source strings that document recipes cannot retain", async () => {
    await expect(
      imageSourceFromUrl(`data:image/png;base64,${"A".repeat(4_000_000)}`),
    ).rejects.toThrow(/too large.*document/i);
  });

  test("rejects SVG files whose portable encoding would exceed document limits", async () => {
    const file = new File([new Uint8Array(3_000_000)], "oversized.svg", {
      type: "image/svg+xml",
    });
    await expect(imageSourceFromFile(file)).rejects.toThrow(/too large.*document/i);
  });
});
