import * as Schema from "effect/Schema";
import { useCallback, useEffect, useRef, useState } from "react";
import { decodeInput, decodeOrNull } from "../core/decode.ts";
import { errorMessage } from "../core/errors.ts";
import {
  type FileResult,
  HealthSchema,
  type Hello,
  type RenderVideoRequest,
  type Reply,
  ServerMessageSchema,
  type ServerToTabMessage,
  type StatePushMessage,
  type StateSyncMessage,
} from "../core/protocol.ts";

export type BridgeStatus = "offline" | "connected" | "busy";

export type Activity = {
  id: number;
  title: string;
  note?: string | undefined;
  detail?: string | undefined;
  state: "running" | "ok" | "error";
  progress?: number | undefined;
  started: number;
  ms?: number | undefined;
};

export type Job = {
  progress: (done: number) => void;
  detail: (text: string) => void;
};

export type BridgeOptions = {
  onStateSync?: (message: StateSyncMessage) => void;
};

const ServerFrame = Schema.fromJsonString(ServerMessageSchema);

const INITIAL_RETRY_MS = 2000;

const MAX_RETRY_MS = 30_000;

const KEEP_ACTIVITIES = 40;

export function nextRetryDelay(delay: number): number {
  return Math.min(MAX_RETRY_MS, delay * 2);
}

export function bridgeWebSocketUrl(loc: { protocol: string; host: string }): string | null {
  if (loc.protocol !== "http:" && loc.protocol !== "https:") {
    return null;
  }

  if (!loc.host) {
    return null;
  }

  const wsProtocol = loc.protocol === "https:" ? "wss:" : "ws:";
  return `${wsProtocol}//${loc.host}/ws`;
}

export function isDitheredHealthPayload(value: unknown): boolean {
  return decodeOrNull(HealthSchema, value) !== null;
}

export async function probeSameOriginBridge(
  fetchImpl?: typeof fetch,
  signal?: AbortSignal,
): Promise<boolean> {
  try {
    const init: RequestInit = {
      cache: "no-store",
      headers: { accept: "application/json" },
      ...(signal ? { signal } : {}),
    };
    const response = fetchImpl
      ? await fetchImpl("/__health", init)
      : await globalThis.fetch("/__health", init);

    if (!response.ok) {
      return false;
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return false;
    }

    return isDitheredHealthPayload(await response.json());
  } catch {
    return false;
  }
}

export function useBridge(
  handle: (request: RenderVideoRequest, job: Job) => Promise<FileResult>,
  options: BridgeOptions = {},
): {
  status: BridgeStatus;
  log: Activity[];
  pushState: (payload: Omit<StatePushMessage, "type">) => void;
} {
  const [status, setStatus] = useState<BridgeStatus>("offline");
  const [log, setLog] = useState<Activity[]>([]);
  const socketRef = useRef<WebSocket | null>(null);
  const latest = useRef({ handle, onStateSync: options.onStateSync });
  latest.current = { handle, onStateSync: options.onStateSync };

  const pushState = useCallback((payload: Omit<StatePushMessage, "type">) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    const message: StatePushMessage = { type: "state_push", ...payload };
    socket.send(JSON.stringify(message));
  }, []);

  useEffect(() => {
    const wsUrl = bridgeWebSocketUrl(window.location);
    if (!wsUrl) {
      return;
    }

    let retryTimer = 0;
    let closed = false;
    let backendDetected = false;
    let retryDelay = INITIAL_RETRY_MS;
    let noticeId = -1;
    const probeAbort = new AbortController();

    const pushActivity = (entry: Activity): void => {
      setLog((entries) => [...entries.slice(1 - KEEP_ACTIVITIES), entry]);
    };

    const patchActivity = (id: number, change: Partial<Activity>): void => {
      setLog((entries) =>
        entries.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)),
      );
    };

    const scheduleReconnect = (): void => {
      if (closed || !backendDetected || retryTimer !== 0) {
        return;
      }

      const wait = retryDelay;
      retryDelay = nextRetryDelay(retryDelay);
      retryTimer = window.setTimeout(() => {
        retryTimer = 0;
        void attemptConnect();
      }, wait);
    };

    const openSocket = (): void => {
      if (closed) {
        return;
      }

      const ws = new WebSocket(wsUrl);
      let inFlight = 0;
      socketRef.current = ws;

      const isCurrentOpen = (): boolean =>
        !closed && socketRef.current === ws && ws.readyState === WebSocket.OPEN;

      ws.onopen = () => {
        if (closed || socketRef.current !== ws) {
          ws.close();
          return;
        }

        backendDetected = true;
        retryDelay = INITIAL_RETRY_MS;
        setStatus("connected");
        ws.send(
          JSON.stringify({
            hello: "dither",
            url: window.location.origin + window.location.pathname,
          } satisfies Hello),
        );
      };

      ws.onclose = () => {
        if (socketRef.current !== ws) {
          return;
        }

        socketRef.current = null;
        if (closed) {
          return;
        }

        setStatus("offline");
        scheduleReconnect();
      };

      ws.onerror = () => {
        ws.close();
      };

      ws.onmessage = async (event) => {
        if (closed || socketRef.current !== ws) {
          return;
        }

        let msg: ServerToTabMessage;
        try {
          msg = decodeInput(ServerFrame, event.data);
        } catch (error) {
          pushActivity({
            id: noticeId--,
            title: "Refused an invalid server message",
            detail: errorMessage(error),
            state: "error",
            started: Date.now(),
            ms: 0,
          });
          return;
        }

        if ("notice" in msg) {
          pushActivity({
            id: noticeId--,
            title: msg.notice,
            state: msg.level,
            started: Date.now(),
            ms: 0,
          });
          return;
        }

        if ("type" in msg) {
          latest.current.onStateSync?.(msg);
          if (msg.note) {
            pushActivity({
              id: noticeId--,
              title: msg.note,
              state: "ok",
              started: Date.now(),
              ms: 0,
            });
          }

          return;
        }

        const { id, request, note } = msg;
        const started = Date.now();
        pushActivity({
          id,
          title: `Encoding ${request.format.toUpperCase()} (${request.mode})`,
          note,
          state: "running",
          started,
        });
        inFlight++;
        setStatus("busy");

        const job: Job = {
          progress: (done) => patchActivity(id, { progress: done }),
          detail: (text) => patchActivity(id, { detail: text }),
        };

        let reply: Reply;
        try {
          reply = { id, ok: true, result: await latest.current.handle(request, job) };
          patchActivity(id, { state: "ok", ms: Date.now() - started, progress: undefined });
        } catch (error) {
          const message = errorMessage(error);
          reply = { id, ok: false, error: message };
          patchActivity(id, {
            state: "error",
            detail: message,
            ms: Date.now() - started,
            progress: undefined,
          });
        }

        inFlight = Math.max(0, inFlight - 1);
        if (!isCurrentOpen()) {
          return;
        }

        ws.send(JSON.stringify(reply));
        if (inFlight === 0) {
          setStatus("connected");
        }
      };
    };

    const attemptConnect = async (): Promise<void> => {
      if (closed || socketRef.current) {
        return;
      }

      if (backendDetected && document.hidden) {
        scheduleReconnect();
        return;
      }

      const available = await probeSameOriginBridge(undefined, probeAbort.signal);
      if (closed || socketRef.current) {
        return;
      }

      if (available) {
        backendDetected = true;
        openSocket();
      } else if (backendDetected) {
        scheduleReconnect();
      }
    };

    const onResume = (): void => {
      if (!closed && backendDetected && !socketRef.current && !document.hidden) {
        window.clearTimeout(retryTimer);
        retryTimer = 0;
        retryDelay = INITIAL_RETRY_MS;
        void attemptConnect();
      }
    };

    void attemptConnect();
    window.addEventListener("online", onResume);
    document.addEventListener("visibilitychange", onResume);

    return () => {
      closed = true;
      probeAbort.abort();
      window.clearTimeout(retryTimer);
      window.removeEventListener("online", onResume);
      document.removeEventListener("visibilitychange", onResume);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, []);

  return { status, log, pushState };
}
