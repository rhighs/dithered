import type { IncomingMessage, ServerResponse } from "node:http";
import * as Schema from "effect/Schema";
import { decodeInput, decodeOrNull, JsonObject } from "../core/decode.ts";
import { errorMessage } from "../core/errors.ts";
import { type MediaKind, MediaKindSchema } from "../core/protocol.ts";
import {
  ExportHtmlSchema,
  LoadImageSchema,
  LoadLogoSchema,
  RandomizeSchema,
  RenderImageSchema,
  RenderVideoSchema,
  SetDesignSchema,
  UndoSchema,
} from "../core/studio-inputs.ts";
import type { DitheredEngine } from "./engine.ts";
import { ServerError, toServerError } from "./errors.ts";

const MAX_BODY_BYTES = 64 * 1024 * 1024;

const NotifySchema = Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  level: Schema.optionalKey(Schema.Literals(["ok", "error"])),
});

export function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

export function sendError(res: ServerResponse, error: unknown): void {
  const { statusCode, code, message } = toServerError(error);
  sendJson(res, statusCode, { error: { code, message } });
}

async function readBody<S extends Schema.ConstraintDecoder<unknown>>(
  req: IncomingMessage,
  schema: S,
): Promise<S["Type"]> {
  const contentType = req.headers["content-type"];
  const mediaType =
    typeof contentType === "string"
      ? (contentType.split(";", 1)[0] ?? "").trim().toLowerCase()
      : "";

  if (mediaType !== "application/json") {
    throw new ServerError(
      415,
      "unsupported-media-type",
      'Content-Type must be "application/json".',
    );
  }

  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
    total += buffer.byteLength;
    if (total > MAX_BODY_BYTES) {
      throw new ServerError(413, "payload-too-large", "Request body exceeds 64 MB limit.");
    }

    chunks.push(buffer);
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (raw.length === 0) {
    return decodeInput(schema, {});
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new ServerError(400, "invalid-json", `Invalid JSON body: ${errorMessage(error)}`);
  }

  if (!decodeOrNull(JsonObject, parsed)) {
    throw new ServerError(400, "invalid-json", "Request body must be a JSON object.");
  }

  return decodeInput(schema, parsed);
}

function parseMediaKind(value: string): MediaKind {
  const kind = decodeOrNull(MediaKindSchema, value);
  if (!kind) {
    throw new ServerError(400, "invalid-media-kind", 'Media kind must be "image" or "logo".');
  }

  return kind;
}

function assertMethod(req: IncomingMessage, allowed: string): void {
  if (req.method !== allowed) {
    throw new ServerError(
      405,
      "method-not-allowed",
      `Method ${req.method ?? "UNKNOWN"} not allowed.`,
    );
  }
}

export async function handleApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  engine: DitheredEngine,
): Promise<boolean> {
  const method = req.method ?? "GET";
  const pathname = url.pathname;

  if (pathname === "/__health") {
    assertMethod(req, "GET");
    const status = engine.getStatus();
    sendJson(res, 200, {
      app: status.app,
      ok: status.ok,
      tabs: status.tabs,
      version: status.version,
      revision: status.revision,
      stateFile: status.stateFile,
    });
    return true;
  }

  if (!pathname.startsWith("/api/v1/")) {
    return false;
  }

  try {
    if (pathname === "/api/v1/options") {
      assertMethod(req, "GET");
      sendJson(res, 200, engine.describeOptions());
      return true;
    }

    if (pathname === "/api/v1/state") {
      assertMethod(req, "GET");
      sendJson(res, 200, engine.getState());
      return true;
    }

    if (pathname === "/api/v1/design") {
      if (method === "GET") {
        sendJson(res, 200, engine.getDesign());
        return true;
      }

      assertMethod(req, "POST");
      sendJson(res, 200, await engine.setDesign(await readBody(req, SetDesignSchema)));
      return true;
    }

    if (pathname === "/api/v1/design/randomize") {
      assertMethod(req, "POST");
      sendJson(res, 200, await engine.randomize(await readBody(req, RandomizeSchema)));
      return true;
    }

    if (pathname.startsWith("/api/v1/media/")) {
      const kind = parseMediaKind(pathname.slice("/api/v1/media/".length));

      if (method === "DELETE") {
        const note = url.searchParams.get("note") ?? undefined;
        sendJson(res, 200, await engine.clearMedia(kind, note));
        return true;
      }

      assertMethod(req, "POST");
      const result =
        kind === "image"
          ? await engine.loadImage(await readBody(req, LoadImageSchema))
          : await engine.loadLogo(await readBody(req, LoadLogoSchema));
      sendJson(res, 200, result);
      return true;
    }

    if (pathname === "/api/v1/undo") {
      assertMethod(req, "POST");
      sendJson(res, 200, await engine.undo(await readBody(req, UndoSchema)));
      return true;
    }

    if (pathname === "/api/v1/render/image") {
      assertMethod(req, "POST");
      sendJson(res, 200, await engine.renderImage(await readBody(req, RenderImageSchema)));
      return true;
    }

    if (pathname === "/api/v1/render/video") {
      assertMethod(req, "POST");
      sendJson(res, 200, await engine.renderVideo(await readBody(req, RenderVideoSchema)));
      return true;
    }

    if (pathname === "/api/v1/export/html") {
      assertMethod(req, "POST");
      sendJson(res, 200, engine.exportHtml(await readBody(req, ExportHtmlSchema)));
      return true;
    }

    if (pathname === "/api/v1/notify") {
      assertMethod(req, "POST");
      const { message, level } = await readBody(req, NotifySchema);
      if (message) {
        engine.notify(message, level);
      }

      sendJson(res, 200, { ok: true });
      return true;
    }

    throw new ServerError(404, "not-found", `Unknown API route: ${pathname}`);
  } catch (error) {
    sendError(res, error);
    return true;
  }
}
