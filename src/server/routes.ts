import type { IncomingMessage, ServerResponse } from "node:http";
import type { MediaKind } from "../core/protocol.ts";
import { isValidationError } from "../core/safety.ts";
import type {
  ExportHtmlInput,
  RandomizeDesignInput,
  SetDesignInput,
  SetLandingInput,
  UndoInput,
} from "../core/studio-state.ts";
import {
  validateExportHtmlInput,
  validateRandomizeDesignInput,
  validateSetDesignInput,
  validateSetLandingInput,
  validateUndoInput,
} from "../core/studio-validation.ts";
import type {
  DitheredEngine,
  LoadImageInput,
  LoadLogoInput,
  RenderImageInput,
  RenderLandingInput,
  RenderVideoInput,
} from "./engine.ts";
import { errorMessage, ServerError } from "./errors.ts";

const MAX_BODY_BYTES = 64 * 1024 * 1024;

export function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

export function sendError(res: ServerResponse, error: unknown): void {
  if (error instanceof ServerError) {
    sendJson(res, error.statusCode, {
      error: { code: error.code, message: error.message },
    });
    return;
  }

  const message = errorMessage(error);
  const isValidation = isValidationError(error);

  sendJson(res, isValidation ? 400 : 500, {
    error: { code: isValidation ? "bad-request" : "internal-error", message },
  });
}

export async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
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
    return {};
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new ServerError(400, "invalid-json", `Invalid JSON body: ${errorMessage(error)}`);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new ServerError(400, "invalid-json", "Request body must be a JSON object.");
  }

  return parsed as Record<string, unknown>;
}

function parseMediaKind(value: string): MediaKind {
  if (value === "image" || value === "logo") {
    return value;
  }

  throw new ServerError(400, "invalid-media-kind", 'Media kind must be "image" or "logo".');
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
      const body = await readJsonBody(req);
      validateSetDesignInput(body);
      sendJson(res, 200, await engine.setDesign(body as SetDesignInput & { note?: string }));
      return true;
    }

    if (pathname === "/api/v1/design/randomize") {
      assertMethod(req, "POST");
      const body = await readJsonBody(req);
      validateRandomizeDesignInput(body);
      sendJson(res, 200, await engine.randomize(body as RandomizeDesignInput & { note?: string }));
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
      const body = await readJsonBody(req);
      const hasSource =
        typeof body["path"] === "string" ||
        typeof body["dataUrl"] === "string" ||
        (typeof body["data"] === "string" && typeof body["mime"] === "string");
      if (!hasSource) {
        throw new ServerError(
          400,
          "invalid-media-source",
          "Media load requires path, dataUrl, or data and mime.",
        );
      }

      const result =
        kind === "image"
          ? await engine.loadImage(body as LoadImageInput)
          : await engine.loadLogo(body as LoadLogoInput);
      sendJson(res, 200, result);
      return true;
    }

    if (pathname === "/api/v1/landing") {
      if (method === "GET") {
        const section = url.searchParams.get("section") ?? undefined;
        const editor = url.searchParams.get("editor") === "true";
        sendJson(
          res,
          200,
          engine.getLanding({
            ...(section !== undefined ? { section } : {}),
            ...(editor ? { editor: true } : {}),
          }),
        );
        return true;
      }

      assertMethod(req, "POST");
      const body = await readJsonBody(req);
      validateSetLandingInput(body);
      sendJson(res, 200, await engine.setLanding(body as SetLandingInput & { note?: string }));
      return true;
    }

    if (pathname === "/api/v1/undo") {
      assertMethod(req, "POST");
      const body = await readJsonBody(req);
      validateUndoInput(body);
      sendJson(res, 200, await engine.undo(body as UndoInput & { note?: string }));
      return true;
    }

    if (pathname === "/api/v1/render/image") {
      assertMethod(req, "POST");
      const body = await readJsonBody(req);
      sendJson(res, 200, await engine.renderImage(body as RenderImageInput));
      return true;
    }

    if (pathname === "/api/v1/render/video") {
      assertMethod(req, "POST");
      const body = await readJsonBody(req);
      sendJson(res, 200, await engine.renderVideo(body as RenderVideoInput));
      return true;
    }

    if (pathname === "/api/v1/render/landing") {
      assertMethod(req, "POST");
      const body = await readJsonBody(req);
      const images = await engine.renderLanding(body as RenderLandingInput);
      sendJson(res, 200, { images });
      return true;
    }

    if (pathname === "/api/v1/export/html") {
      assertMethod(req, "POST");
      const body = await readJsonBody(req);
      validateExportHtmlInput(body);
      sendJson(res, 200, engine.exportHtml(body as ExportHtmlInput));
      return true;
    }

    if (pathname === "/api/v1/export/landing") {
      assertMethod(req, "POST");
      const body = await readJsonBody(req);
      const editor = body["editor"] === true;
      sendJson(res, 200, engine.exportLanding(editor ? { editor: true } : {}));
      return true;
    }

    if (pathname === "/api/v1/notify") {
      assertMethod(req, "POST");
      const body = await readJsonBody(req);
      const message = typeof body["message"] === "string" ? body["message"] : "";
      const level = body["level"] === "error" ? "error" : "ok";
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
