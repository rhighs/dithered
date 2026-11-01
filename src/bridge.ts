import { useEffect, useRef, useState } from "react";
import { BRIDGE_PORT, type Envelope, type Reply, type Request, type Result } from "./protocol.ts";

export type BridgeStatus = "offline" | "connected" | "busy";

const RETRY_MS = 2000;

/**
 * Keep a connection to a local MCP server, if one is running, and answer its
 * requests with `handle`. No server is the normal case: the socket fails
 * quietly and retries in the background.
 */
export function useBridge(handle: (request: Request) => Promise<Result>): BridgeStatus {
  const [status, setStatus] = useState<BridgeStatus>("offline");
  const latest = useRef(handle);
  latest.current = handle;

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry = 0;
    let closed = false;

    const connect = (): void => {
      socket = new WebSocket(`ws://127.0.0.1:${BRIDGE_PORT}`);
      socket.onopen = () => {
        setStatus("connected");
        socket?.send(JSON.stringify({ hello: "dither", url: location.origin + location.pathname }));
      };
      socket.onclose = () => {
        setStatus("offline");
        if (!closed) retry = window.setTimeout(connect, RETRY_MS);
      };
      socket.onerror = () => socket?.close();
      socket.onmessage = async (event) => {
        const { id, request } = JSON.parse(String(event.data)) as Envelope;
        setStatus("busy");
        let reply: Reply;
        try {
          reply = { id, ok: true, result: await latest.current(request) };
        } catch (error) {
          reply = { id, ok: false, error: error instanceof Error ? error.message : String(error) };
        }
        socket?.send(JSON.stringify(reply));
        setStatus("connected");
      };
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(retry);
      socket?.close();
    };
  }, []);

  return status;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
