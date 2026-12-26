import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import * as Schema from "effect/Schema";
import { type WebSocket, WebSocketServer } from "ws";
import { decodeInput, decodeOrNull, JsonObject } from "../core/decode.ts";
import { errorMessage } from "../core/errors.ts";
import {
  type Envelope,
  type FileResult,
  type Notice,
  type RenderVideoRequest,
  type Reply,
  ReplySchema,
  type StatePush,
  StatePushSchema,
  type StateSyncMessage,
} from "../core/protocol.ts";
import type { StudioState } from "../core/studio-model.ts";
import { ServerError } from "./errors.ts";

export type BridgeCallbacks = {
  getState: () => StudioState;
  onStatePush: (message: StatePush, sender: WebSocket) => Promise<void>;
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

const TabFrame = Schema.fromJsonString(JsonObject);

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
        const frame = decodeOrNull(TabFrame, String(raw));

        if (frame?.["hello"] === "dither") {
          this.sendJson(ws, stateSyncPayload(this.callbacks.getState()));
        } else if (frame?.["type"] === "state_push") {
          void this.receivePush(ws, frame);
        } else if (typeof frame?.["id"] === "number") {
          this.receiveReply(frame["id"], frame);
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

  private async receivePush(ws: WebSocket, frame: unknown): Promise<void> {
    try {
      await this.callbacks.onStatePush(decodeInput(StatePushSchema, frame), ws);
    } catch (error) {
      this.sendJson(ws, {
        notice: `Sync error: ${errorMessage(error)}`,
        level: "error",
      } satisfies Notice);
    }
  }

  private receiveReply(id: number, frame: unknown): void {
    const entry = this.pending.get(id);
    if (!entry) {
      return;
    }

    clearTimeout(entry.timer);
    this.pending.delete(id);

    try {
      entry.resolve(decodeInput(ReplySchema, frame));
    } catch (error) {
      entry.resolve({
        id,
        ok: false,
        error: `The browser tab sent an invalid reply: ${errorMessage(error)}`,
      });
    }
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

  async requestTab(
    request: RenderVideoRequest,
    options: { timeoutMs?: number; note?: string } = {},
  ): Promise<FileResult> {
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

    return reply.result;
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
