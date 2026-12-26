import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { type WebSocket, WebSocketServer } from "ws";
import type {
  Envelope,
  Notice,
  Reply,
  Request,
  Result,
  StatePushMessage,
  StateSyncMessage,
  TabToServerMessage,
} from "../core/protocol.ts";
import type { StudioState } from "../core/studio-model.ts";
import { ServerError } from "./errors.ts";

export type BridgeCallbacks = {
  getState: () => StudioState;
  onStatePush: (message: StatePushMessage, sender: WebSocket) => Promise<void>;
  baseUrl?: () => string;
};

type PendingRequest = {
  resolve: (reply: Reply) => void;
  timer: NodeJS.Timeout;
  ws: WebSocket;
  envelope: string;
};

const MAX_WS_PAYLOAD = 512 * 1024 * 1024;

const WS_OPEN = 1;

function stateSyncPayload(state: StudioState, note?: string): StateSyncMessage {
  return {
    type: "state_sync",
    revision: state.revision,
    design: state.design,
    media: state.media,
    ...(note !== undefined ? { note } : {}),
  };
}

function parseTabMessage(raw: string): TabToServerMessage | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  if ("hello" in parsed && (parsed as { hello?: unknown }).hello === "dither") {
    return parsed as TabToServerMessage;
  }

  if ("type" in parsed && (parsed as { type?: unknown }).type === "state_push") {
    return parsed as StatePushMessage;
  }

  if ("id" in parsed && typeof (parsed as { id?: unknown }).id === "number" && "ok" in parsed) {
    return parsed as Reply;
  }

  return null;
}

export class StudioBridge {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD });
  private readonly tabs: WebSocket[] = [];
  private readonly pending = new Map<number, PendingRequest>();
  private readonly callbacks: BridgeCallbacks;
  private nextId = 1;

  constructor(callbacks: BridgeCallbacks) {
    this.callbacks = callbacks;

    this.wss.on("error", (error) => {
      console.error("[dithered-bridge] websocket server error", error);
    });

    this.wss.on("connection", (ws) => {
      this.tabs.push(ws);

      ws.on("error", () => {
        ws.terminate();
      });

      ws.on("message", (raw) => {
        const message = parseTabMessage(String(raw));
        if (!message) {
          return;
        }

        if ("hello" in message) {
          this.sendJson(ws, stateSyncPayload(this.callbacks.getState()));
          return;
        }

        if ("type" in message && message.type === "state_push") {
          void this.callbacks.onStatePush(message, ws).catch((error) => {
            const detail = error instanceof Error ? error.message : String(error);
            this.sendJson(ws, { notice: `Sync error: ${detail}`, level: "error" } satisfies Notice);
          });
          return;
        }

        if ("id" in message) {
          const entry = this.pending.get(message.id);
          if (!entry) {
            return;
          }

          clearTimeout(entry.timer);
          this.pending.delete(message.id);
          entry.resolve(message);
        }
      });

      ws.on("close", () => {
        const index = this.tabs.indexOf(ws);
        if (index >= 0) {
          this.tabs.splice(index, 1);
        }

        const fallback = this.currentTab();

        for (const [id, entry] of this.pending) {
          if (entry.ws !== ws) {
            continue;
          }

          if (fallback && this.sendRaw(fallback, entry.envelope)) {
            entry.ws = fallback;
            entry.timer.refresh();
          } else {
            clearTimeout(entry.timer);
            this.pending.delete(id);
            entry.resolve({
              id,
              ok: false,
              error: "The browser tab closed before completing the request. Reopen it and retry.",
            });
          }
        }
      });
    });
  }

  private currentTab(): WebSocket | null {
    for (let index = this.tabs.length - 1; index >= 0; index -= 1) {
      const candidate = this.tabs[index];
      if (candidate && candidate.readyState === WS_OPEN) {
        return candidate;
      }
    }

    return null;
  }

  private sendRaw(ws: WebSocket, payload: string): boolean {
    if (ws.readyState !== WS_OPEN) {
      return false;
    }

    try {
      ws.send(payload, (error) => {
        if (error) {
          ws.terminate();
        }
      });
      return true;
    } catch {
      ws.terminate();
      return false;
    }
  }

  private sendJson(ws: WebSocket, payload: unknown): void {
    this.sendRaw(ws, JSON.stringify(payload));
  }

  tabCount(): number {
    return this.tabs.filter((tab) => tab.readyState === WS_OPEN).length;
  }

  hasTabs(): boolean {
    return this.currentTab() !== null;
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.wss.emit("connection", ws, req);
    });
  }

  broadcastState(state: StudioState, options: { note?: string; exclude?: WebSocket } = {}): void {
    const payload = JSON.stringify(stateSyncPayload(state, options.note));

    for (const tab of this.tabs) {
      if (tab === options.exclude) {
        continue;
      }

      this.sendRaw(tab, payload);
    }
  }

  notify(notice: string, level: Notice["level"] = "ok"): void {
    const payload = JSON.stringify({ notice, level } satisfies Notice);

    for (const tab of this.tabs) {
      this.sendRaw(tab, payload);
    }
  }

  async requestTab<T extends Result>(
    request: Request,
    options: { timeoutMs?: number; note?: string } = {},
  ): Promise<T> {
    const tab = this.currentTab();

    if (!tab) {
      const url = this.callbacks.baseUrl?.() ?? "http://127.0.0.1:5199";
      throw new ServerError(
        409,
        "no-browser-tab",
        `No browser tab is connected for this operation. Start \`dithered serve\` and run \`dithered open\` (or open ${url} in a browser), then retry.`,
      );
    }

    const timeoutMs = options.timeoutMs ?? 60_000;
    const id = this.nextId++;

    const reply = await new Promise<Reply>((resolveReply) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolveReply({
          id,
          ok: false,
          error: `The browser tab did not answer within ${timeoutMs / 1000}s.`,
        });
      }, timeoutMs);

      const envelopeObj: Envelope = {
        id,
        request,
        ...(options.note !== undefined ? { note: options.note } : {}),
      };
      const envelope = JSON.stringify(envelopeObj);
      this.pending.set(id, { resolve: resolveReply, timer, ws: tab, envelope });

      if (!this.sendRaw(tab, envelope)) {
        clearTimeout(timer);
        this.pending.delete(id);
        resolveReply({
          id,
          ok: false,
          error: "The browser tab closed before receiving the request. Reopen it and retry.",
        });
      }
    });

    if (!reply.ok) {
      throw new ServerError(500, "tab-error", reply.error);
    }

    return reply.result as T;
  }

  async close(): Promise<void> {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer);
      this.pending.delete(id);
      entry.resolve({ id, ok: false, error: "Server is shutting down." });
    }

    for (const tab of [...this.tabs]) {
      tab.terminate();
    }

    this.tabs.length = 0;

    await new Promise<void>((resolveClose) => {
      this.wss.close(() => resolveClose());
    });
  }
}
