import { useEffect, useRef, useState } from "react";
import { BRIDGE_PORT, type Envelope, type Notice, type Reply, type Request, type Result } from "./core/protocol.ts";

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

const RETRY_MS = 2000;
const KEEP = 40;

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
