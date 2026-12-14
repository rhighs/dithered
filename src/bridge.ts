import { useCallback, useEffect, useRef, useState } from "react";
import type {
  Reply,
  Request,
  Result,
  ServerToTabMessage,
  StatePushMessage,
  StateSyncMessage,
} from "./core/protocol.ts";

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

export type Job = { progress: (done: number) => void; detail: (text: string) => void };

export type BridgeOptions = {
  onStateSync?: (message: StateSyncMessage) => void;
};

const RETRY_MS = 2000;
const KEEP = 40;

function bridgeWebSocketUrl(): string {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${location.host}/ws`;
}

export function useBridge(
  handle: (request: Request, job: Job) => Promise<Result>,
  describe: (request: Request) => string,
  options: BridgeOptions = {},
): {
  status: BridgeStatus;
  log: Activity[];
  pushState: (payload: Omit<StatePushMessage, "type">) => void;
} {
  const [status, setStatus] = useState<BridgeStatus>("offline");
  const [log, setLog] = useState<Activity[]>([]);
  const socketRef = useRef<WebSocket | null>(null);
  const latest = useRef({ handle, describe, onStateSync: options.onStateSync });
  latest.current = { handle, describe, onStateSync: options.onStateSync };

  const pushState = useCallback((payload: Omit<StatePushMessage, "type">) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const message: StatePushMessage = { type: "state_push", ...payload };
    socket.send(JSON.stringify(message));
  }, []);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry = 0;
    let closed = false;
    let running = 0;
    let noticeId = -1;

    const push = (entry: Activity): void =>
      setLog((entries) => [...entries.slice(1 - KEEP), entry]);
    const patch = (id: number, change: Partial<Activity>): void =>
      setLog((entries) =>
        entries.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)),
      );

    const connect = (): void => {
      socket = new WebSocket(bridgeWebSocketUrl());
      socketRef.current = socket;

      socket.onopen = () => {
        setStatus("connected");
        socket?.send(JSON.stringify({ hello: "dither", url: location.origin + location.pathname }));
      };

      socket.onclose = () => {
        if (socketRef.current === socket) socketRef.current = null;
        if (closed) return;
        setStatus("offline");
        retry = window.setTimeout(connect, RETRY_MS);
      };

      socket.onerror = () => socket?.close();

      socket.onmessage = async (event) => {
        const msg = JSON.parse(String(event.data)) as ServerToTabMessage;

        if ("notice" in msg) {
          push({ id: noticeId--, title: msg.notice, state: msg.level, started: Date.now(), ms: 0 });
          return;
        }

        if ("type" in msg) {
          latest.current.onStateSync?.(msg);
          if (msg.note) {
            push({ id: noticeId--, title: msg.note, state: "ok", started: Date.now(), ms: 0 });
          }
          return;
        }

        const { id, request, note } = msg;
        const started = Date.now();
        push({ id, title: latest.current.describe(request), note, state: "running", started });
        running++;
        setStatus("busy");

        const job: Job = {
          progress: (done) => patch(id, { progress: done }),
          detail: (text) => patch(id, { detail: text }),
        };

        let reply: Reply;
        try {
          reply = { id, ok: true, result: await latest.current.handle(request, job) };
          patch(id, { state: "ok", ms: Date.now() - started, progress: undefined });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          reply = { id, ok: false, error: message };
          patch(id, {
            state: "error",
            detail: message,
            ms: Date.now() - started,
            progress: undefined,
          });
        }

        socket?.send(JSON.stringify(reply));
        if (--running === 0) setStatus("connected");
      };
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(retry);
      socket?.close();
      socketRef.current = null;
    };
  }, []);

  return { status, log, pushState };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
