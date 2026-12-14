import { networkInterfaces } from "node:os";

export type RequestGuard = {
  readonly allowedHosts: readonly string[];
  readonly allowedOrigins: readonly string[];
  isAllowedHost: (hostHeader: string | string[] | undefined) => boolean;
  isAllowedOrigin: (originHeader: string | string[] | undefined) => boolean;
};

export function isLoopbackHost(host: string): boolean {
  const normalized = normalizeHost(host);
  return normalized === "127.0.0.1" || normalized === "localhost" || normalized === "::1";
}

function normalizeHost(host: string): string {
  const trimmed = host.trim().toLowerCase();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

function formatHostForAuthority(host: string): string {
  const clean = normalizeHost(host).split("%", 1)[0] ?? "";
  return clean.includes(":") ? `[${clean}]` : clean;
}

function collectAllowedHostnames(boundHost: string): string[] {
  const normalized = normalizeHost(boundHost);

  if (isLoopbackHost(normalized)) {
    return ["127.0.0.1", "localhost", "[::1]"];
  }

  if (normalized === "0.0.0.0" || normalized === "::") {
    const names = new Set<string>(["127.0.0.1", "localhost", "[::1]"]);
    const interfaces = networkInterfaces();

    for (const entries of Object.values(interfaces)) {
      if (!entries) {
        continue;
      }

      for (const entry of entries) {
        const formatted = formatHostForAuthority(entry.address);
        if (formatted) {
          names.add(formatted);
        }
      }
    }

    return [...names];
  }

  const formatted = formatHostForAuthority(normalized);
  return formatted ? [formatted] : [];
}

export function createRequestGuard(boundHost: string, boundPort: number): RequestGuard {
  const hostnames = collectAllowedHostnames(boundHost);
  const allowedHostSet = new Set<string>();
  const allowedOriginSet = new Set<string>();

  for (const hostname of hostnames) {
    const withPort = `${hostname}:${boundPort}`;
    allowedHostSet.add(withPort);
    allowedOriginSet.add(`http://${withPort}`);

    if (boundPort === 80) {
      allowedHostSet.add(hostname);
      allowedOriginSet.add(`http://${hostname}`);
    }
  }

  const isAllowedHost = (hostHeader: string | string[] | undefined): boolean => {
    if (typeof hostHeader !== "string" || hostHeader.length === 0 || /\s/.test(hostHeader)) {
      return false;
    }

    return allowedHostSet.has(hostHeader.toLowerCase());
  };

  const isAllowedOrigin = (originHeader: string | string[] | undefined): boolean => {
    if (originHeader === undefined) {
      return true;
    }

    if (
      typeof originHeader !== "string" ||
      originHeader.length === 0 ||
      originHeader === "null" ||
      /\s/.test(originHeader)
    ) {
      return false;
    }

    return allowedOriginSet.has(originHeader.toLowerCase());
  };

  return {
    allowedHosts: [...allowedHostSet],
    allowedOrigins: [...allowedOriginSet],
    isAllowedHost,
    isAllowedOrigin,
  };
}
