import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";
import type { FetchHopFn, FetchImageOptions, HostResolver } from "../core/media.ts";

const NULL_BODY_STATUSES = new Set([204, 205, 301, 302, 303, 304, 307, 308]);

function unbracketHostname(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
}

function buildHeaders(raw: IncomingMessage["headers"]): Headers {
  const headers = new Headers();

  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) {
      continue;
    }

    if (Array.isArray(value)) {
      for (const entry of value) {
        headers.append(key, entry);
      }
    } else {
      headers.set(key, value);
    }
  }

  return headers;
}

export const resolveHostDns: HostResolver = async (hostname) => {
  const clean = unbracketHostname(hostname);
  const entries = await lookup(clean, { all: true, verbatim: true });

  return entries.map((entry) => ({
    address: entry.address,
    family: entry.family === 6 ? 6 : 4,
  }));
};

export const pinnedNodeFetchHop: FetchHopFn = (url, { signal, resolved }) => {
  return new Promise<Response>((resolveResponse, rejectResponse) => {
    const isHttps = url.protocol === "https:";
    const hostname = unbracketHostname(url.hostname);
    const pinnedLookup: LookupFunction | undefined = resolved
      ? (_host, lookupOptions, callback) => {
          if (lookupOptions.all) {
            callback(null, [{ address: resolved.address, family: resolved.family }]);
            return;
          }

          callback(null, resolved.address, resolved.family);
        }
      : undefined;

    const reqOptions = {
      method: "GET",
      signal,
      headers: {
        accept: "image/*,*/*;q=0.8",
        "user-agent": "dithered",
      },
      ...(pinnedLookup !== undefined ? { lookup: pinnedLookup } : {}),
    };

    const req = isHttps
      ? httpsRequest(
          url,
          {
            ...reqOptions,
            ...(isIP(hostname) === 0 ? { servername: hostname } : {}),
          },
          onResponse,
        )
      : httpRequest(url, reqOptions, onResponse);

    function onResponse(incoming: IncomingMessage): void {
      const status = incoming.statusCode ?? 502;
      const statusText = incoming.statusMessage ?? "";
      const headers = buildHeaders(incoming.headers);

      if (NULL_BODY_STATUSES.has(status)) {
        incoming.resume();
        resolveResponse(new Response(null, { status, statusText, headers }));
        return;
      }

      const body = Readable.toWeb(incoming) as ReadableStream<Uint8Array>;
      resolveResponse(new Response(body, { status, statusText, headers }));
    }

    req.once("error", (error) => {
      rejectResponse(error);
    });

    req.end();
  });
};

export function withNodeSsrfGuard(options: FetchImageOptions = {}): FetchImageOptions {
  if (options.allowPrivateHosts) {
    return options;
  }

  return {
    ...options,
    resolveHost: options.resolveHost ?? resolveHostDns,
    fetchHop: options.fetchHop ?? pinnedNodeFetchHop,
  };
}
