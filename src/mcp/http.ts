import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { errorMessage, InvalidInput } from "../core/errors.ts";
import type { DitheredBackend } from "../server/backend.ts";
import type { McpRequestHandler } from "../server/http.ts";
import { type CreateMcpServerOptions, createMcpServer } from "./tools.ts";

type ActiveSession = {
  readonly server: Server;
  readonly transport: StreamableHTTPServerTransport;
};

const MAX_MCP_BODY_BYTES = 64 * 1024 * 1024;

function sendJsonRpcError(
  res: ServerResponse,
  statusCode: number,
  code: number,
  message: string,
): void {
  res.writeHead(statusCode, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }));
}

function readSessionId(req: IncomingMessage): string | undefined {
  const header = req.headers["mcp-session-id"];
  if (typeof header === "string" && header.trim().length > 0) {
    return header.trim();
  }

  return undefined;
}

function hasInitializeMessage(body: unknown): boolean {
  if (Array.isArray(body)) {
    return body.some((entry) => isInitializeRequest(entry));
  }

  return isInitializeRequest(body);
}

async function readMcpBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
    total += buffer.byteLength;
    if (total > MAX_MCP_BODY_BYTES) {
      throw new InvalidInput({ message: "MCP request body exceeds 64 MB limit." });
    }

    chunks.push(buffer);
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (raw.length === 0) {
    return undefined;
  }

  return JSON.parse(raw);
}

function isJsonContentType(req: IncomingMessage): boolean {
  const header = req.headers["content-type"];
  if (typeof header !== "string") {
    return false;
  }

  return (header.split(";", 1)[0] ?? "").trim().toLowerCase() === "application/json";
}

export function createMcpHttpHandler(
  backend: DitheredBackend,
  options: CreateMcpServerOptions = {},
): McpRequestHandler {
  const sessions = new Map<string, ActiveSession>();
  const serverOptions: CreateMcpServerOptions = {
    ...options,
    confineSavesToOutDir: options.confineSavesToOutDir ?? true,
  };

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = req.method ?? "GET";
    const sessionId = readSessionId(req);

    if (method === "POST") {
      if (!isJsonContentType(req)) {
        sendJsonRpcError(
          res,
          415,
          -32000,
          'Unsupported Media Type: Content-Type must be "application/json".',
        );
        return;
      }

      let body: unknown;

      try {
        body = await readMcpBody(req);
      } catch (error) {
        sendJsonRpcError(res, 400, -32700, `Parse error: ${errorMessage(error)}`);
        return;
      }

      if (sessionId !== undefined) {
        const existing = sessions.get(sessionId);
        if (!existing) {
          sendJsonRpcError(res, 404, -32001, "Session not found.");
          return;
        }

        await existing.transport.handleRequest(req, res, body);
        return;
      }

      if (!hasInitializeMessage(body)) {
        sendJsonRpcError(res, 400, -32000, "Bad Request: No valid session ID provided.");
        return;
      }

      const server = createMcpServer(backend, serverOptions);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => {
          sessions.set(id, { server, transport });
        },
      });

      transport.onclose = () => {
        const id = transport.sessionId;
        if (id) {
          sessions.delete(id);
        }

        void server.close();
      };

      await server.connect(transport);
      await transport.handleRequest(req, res, body);
      return;
    }

    if (method === "GET" || method === "DELETE") {
      if (sessionId === undefined) {
        sendJsonRpcError(res, 400, -32000, "Bad Request: Missing mcp-session-id header.");
        return;
      }

      const existing = sessions.get(sessionId);
      if (!existing) {
        sendJsonRpcError(res, 404, -32001, "Session not found.");
        return;
      }

      await existing.transport.handleRequest(req, res);
      return;
    }

    res.writeHead(405, {
      allow: "GET, POST, DELETE",
      "content-type": "application/json; charset=utf-8",
    });
    res.end(
      JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32000, message: `Method ${method} not allowed.` },
        id: null,
      }),
    );
  };

  const close = async (): Promise<void> => {
    const active = [...sessions.values()];
    sessions.clear();
    await Promise.all(
      active.map(async ({ server, transport }) => {
        await transport.close().catch(() => undefined);
        await server.close().catch(() => undefined);
      }),
    );
  };

  return { handleRequest, close };
}
