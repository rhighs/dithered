import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  fetchImageSource,
  isPrivateOrReservedHost,
  validateImageUrl,
} from "../../src/core/media.ts";
import { pinnedNodeFetchHop } from "../../src/server/net-fetch.ts";
import { imageSourceFromFile, imageSourceFromUrl } from "../../src/web/image.ts";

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
    case "/redirect-ok":
      res.writeHead(302, { Location: "/extensionless" });
      res.end();
      return;
    case "/redirect-private":
      res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data/" });
      res.end();
      return;
    case "/redirect-loop":
      res.writeHead(302, { Location: "/redirect-loop" });
      res.end();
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
    case "/tarpit":
      res.writeHead(200, { "Content-Type": "image/png" });
      res.write(Buffer.from(pixel.slice(0, 4)));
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
      if (error) {
        rejectClose(error);
      } else {
        resolveClose();
      }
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

const url = (path: string): string => new URL(path, baseUrl).href;

const ALLOW_LOOPBACK = { allowPrivateHosts: true };

describe("HTTP image SSRF protection", () => {
  test("blocks loopback, private, link-local, metadata, and IPv6-mapped local hosts by default", async () => {
    for (const source of [
      "http://127.0.0.1/image.png",
      "http://localhost/image.png",
      "http://sub.localhost/image.png",
      "http://10.0.0.1/image.png",
      "http://172.16.0.1/image.png",
      "http://192.168.1.1/image.png",
      "http://169.254.169.254/latest/meta-data/",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://0.0.0.0/image.png",
      "http://[::1]/image.png",
      "http://[fe80::1]/image.png",
      "http://[fc00::1]/image.png",
      "http://[::ffff:127.0.0.1]/image.png",
      "http://[::ffff:169.254.169.254]/image.png",
      "http://[64:ff9b::127.0.0.1]/image.png",
      "http://[64:ff9b::169.254.169.254]/image.png",
      "http://[64:ff9b:1::1]/image.png",
      "http://[::ffff:0:127.0.0.1]/image.png",
    ]) {
      await expect(fetchImageSource(source)).rejects.toThrow(/private|loopback|link-local/i);
    }
  });

  test("rejects DNS hostnames resolving to private IPs on initial request and redirects", async () => {
    await expect(
      fetchImageSource("http://rebind.example/secret.png", 4096, {
        resolveHost: async () => [{ address: "127.0.0.1", family: 4 }],
      }),
    ).rejects.toThrow(/private|loopback|link-local/i);

    await expect(
      fetchImageSource("http://mixed.example/secret.png", 4096, {
        resolveHost: async () => [
          { address: "93.184.216.34", family: 4 },
          { address: "169.254.169.254", family: 4 },
        ],
      }),
    ).rejects.toThrow(/private|loopback|link-local/i);

    await expect(
      fetchImageSource("http://public.example/start", 4096, {
        resolveHost: async (host) =>
          host === "public.example"
            ? [{ address: "93.184.216.34", family: 4 }]
            : [{ address: "10.0.0.8", family: 4 }],
        fetchHop: async () =>
          new Response(null, {
            status: 302,
            headers: { location: "http://internal-hop.example/final.png" },
          }),
      }),
    ).rejects.toThrow(/private|loopback|link-local/i);
  });

  test("pins outgoing connections to the validated IP and enforces fetch timeouts", async () => {
    const fixturePort = new URL(baseUrl).port;
    const pinnedResponse = await pinnedNodeFetchHop(
      new URL(`http://fake-host.invalid:${fixturePort}/extensionless`),
      {
        signal: AbortSignal.timeout(5_000),
        resolved: { address: "127.0.0.1", family: 4 },
      },
    );
    expect(pinnedResponse.status).toBe(200);
    expect(new Uint8Array(await pinnedResponse.arrayBuffer())).toEqual(pixel);

    await expect(
      fetchImageSource(url("/tarpit"), 4096, {
        allowPrivateHosts: true,
        timeoutMs: 80,
      }),
    ).rejects.toThrow(/timed out/i);
  });

  test("rejects embedded URL credentials", () => {
    expect(() => validateImageUrl("https://user:secret@example.com/photo.png")).toThrow(
      /credentials/i,
    );
  });

  test("allows public hostnames and public IPv4/IPv6 addresses", () => {
    expect(isPrivateOrReservedHost("example.com")).toBe(false);
    expect(isPrivateOrReservedHost("93.184.216.34")).toBe(false);
    expect(isPrivateOrReservedHost("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
    expect(validateImageUrl("https://example.com/art.png").href).toBe(
      "https://example.com/art.png",
    );
  });

  test("follows safe redirects and rejects redirect loops", async () => {
    const { blob, name } = await fetchImageSource(url("/redirect-ok"), 1024, ALLOW_LOOPBACK);
    expect(blob.type).toBe("image/png");
    expect(name).toBe("extensionless.png");
    await expect(
      fetchImageSource(url("/redirect-loop"), 1024, { allowPrivateHosts: true, maxRedirects: 2 }),
    ).rejects.toThrow(/redirects/i);
  });
});

describe("HTTP image import boundary", () => {
  test("accepts extensionless images using response MIME and retains exact bytes", async () => {
    const { blob, name } = await fetchImageSource(url("/extensionless"), 4096, ALLOW_LOOPBACK);
    expect(blob.type).toBe("image/png");
    expect(name).toBe("extensionless.png");
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(pixel);
  });

  test("preserves SVG bytes and supplies its MIME extension", async () => {
    const { blob, name } = await fetchImageSource(url("/vector"), 4096, ALLOW_LOOPBACK);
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
    await expect(fetchImageSource(url("/absent"), 4096, ALLOW_LOOPBACK)).rejects.toThrow(/404/);
  });

  test("does not trust a filename in place of an image MIME type", async () => {
    await expect(fetchImageSource(url("/misleading.png"), 4096, ALLOW_LOOPBACK)).rejects.toThrow(
      /image.*text\/plain/i,
    );
    await expect(fetchImageSource(url("/missing-type"), 4096, ALLOW_LOOPBACK)).rejects.toThrow(
      /did not return an image/i,
    );
  });

  test("rejects byte limits that cannot bound a download", async () => {
    for (const maxBytes of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(
        fetchImageSource(url("/extensionless"), maxBytes, ALLOW_LOOPBACK),
      ).rejects.toThrow(/byte limit/i);
    }
  });

  test("rejects declared oversize bytes before accepting an asset", async () => {
    await expect(fetchImageSource(url("/too-large"), 16, ALLOW_LOOPBACK)).rejects.toThrow(
      /too large.*16 bytes/i,
    );
  });

  test("bounds streamed bytes when Content-Length is absent", async () => {
    await expect(fetchImageSource(url("/streamed"), 16, ALLOW_LOOPBACK)).rejects.toThrow(
      /too large.*16 bytes/i,
    );
  });

  test("accepts an image exactly at the byte limit", async () => {
    const { blob } = await fetchImageSource(
      url("/extensionless"),
      pixel.byteLength,
      ALLOW_LOOPBACK,
    );
    expect(blob.size).toBe(pixel.byteLength);
  });

  test("rejects empty image responses", async () => {
    await expect(fetchImageSource(url("/empty"), 4096, ALLOW_LOOPBACK)).rejects.toThrow(/empty/i);
  });

  test("reports network failure with actionable browser CORS guidance", async () => {
    const closed = createServer((_req, res) => res.end());
    const closedUrl = await listenOnLoopback(closed);
    const address = new URL("/image", closedUrl).href;
    await closeServer(closed);
    await expect(fetchImageSource(address, 4096, ALLOW_LOOPBACK)).rejects.toThrow(/CORS.*upload/i);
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
