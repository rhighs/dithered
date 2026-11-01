import { useEffect, useRef, useState } from "react";
import { BRIDGE_PORT, type Envelope, type Notice, type Reply, type Request, type Result } from "./protocol.ts";

export type BridgeStatus = "offline" | "connected" | "busy";

/** One step of agent work, as the activity feed shows it. */
export type Activity = {
  id: number;
  title: string;
  /** The agent's own reason, when it gave one. */
  note?: string;
  /** What came of it: the changes made, the file written, the error. */
  detail?: string;
  state: "running" | "ok" | "error";
  /** 0..1 for long jobs that report it. */
  progress?: number;
  started: number;
  ms?: number;
};

/** What a request handler can tell the feed while it works. */
export type Job = { progress: (done: number) => void; detail: (text: string) => void };

const RETRY_MS = 2000;
const KEEP = 40;

/**
 * Keep a connection to a local MCP server, if one is running, and answer its
 * requests with `handle`. No server is the normal case: the socket fails
 * quietly and retries in the background. Every request lands in `log`, newest
 * last, titled by `describe`.
 */
export function useBridge(
  handle: (request: Request, job: Job) => Promise<Result>,
  describe: (request: Request) => string,
): { status: BridgeStatus; log: Activity[] } {
  const [status, setStatus] = useState<BridgeStatus>("offline");
  const [log, setLog] = useState<Activity[]>([]);
  const latest = useRef({ handle, describe });
  latest.current = { handle, describe };

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry = 0;
    let closed = false;
    let running = 0;
    // Server notices get ids of their own, apart from request ids.
    let noticeId = -1;

    const push = (entry: Activity): void => setLog((l) => [...l.slice(1 - KEEP), entry]);
    const patch = (id: number, change: Partial<Activity>): void => setLog((l) => l.map((a) => (a.id === id ? { ...a, ...change } : a)));

    const connect = (): void => {
      socket = new WebSocket(`ws://127.0.0.1:${BRIDGE_PORT}`);
      socket.onopen = () => {
        setStatus("connected");
        socket?.send(JSON.stringify({ hello: "dither", url: location.origin + location.pathname }));
      };
      socket.onclose = () => {
        // A socket closed by cleanup must not mark its successor offline.
        if (closed) return;
        setStatus("offline");
        retry = window.setTimeout(connect, RETRY_MS);
      };
      socket.onerror = () => socket?.close();
      socket.onmessage = async (event) => {
        const msg = JSON.parse(String(event.data)) as Envelope | Notice;
        if ("notice" in msg) {
          push({ id: noticeId--, title: msg.notice, state: msg.level, started: Date.now(), ms: 0 });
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
          patch(id, { state: "error", detail: message, ms: Date.now() - started, progress: undefined });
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
    };
  }, []);

  return { status, log };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
