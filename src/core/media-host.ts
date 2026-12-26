import { MediaError } from "./errors.ts";

export type HostValidationOptions = {
  allowPrivateHosts?: boolean;
};

export const PRIVATE_HOST_ERROR =
  "Image downloads cannot target loopback, private, or link-local hosts.";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata.goog",
  "metadata.google.internal",
  "metadata",
]);

export function unbracketHostname(hostname: string): string {
  const trimmed = hostname.trim();
  return trimmed.startsWith("[") && trimmed.endsWith("]") ? trimmed.slice(1, -1) : trimmed;
}

export function parseIpv4(host: string): [number, number, number, number] | null {
  const parts = host.split(".");
  if (parts.length !== 4) {
    return null;
  }

  const octets: number[] = [];

  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }

    const value = Number(part);
    if (value < 0 || value > 255) {
      return null;
    }

    octets.push(value);
  }

  const [a, b, c, d] = octets;
  if (a === undefined || b === undefined || c === undefined || d === undefined) {
    return null;
  }

  return [a, b, c, d];
}

export function isIpLiteral(hostname: string): boolean {
  const clean = unbracketHostname(hostname);
  return clean.includes(":") || parseIpv4(clean) !== null;
}

function isPrivateIpv4(octets: [number, number, number, number]): boolean {
  const [a, b, c] = octets;

  if (a === 0 || a === 10 || a === 127 || a >= 224) {
    return true;
  }

  if (a === 100 && b >= 64 && b <= 127) {
    return true;
  }

  if (a === 169 && b === 254) {
    return true;
  }

  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }

  if (a === 192 && b === 0 && (c === 0 || c === 2)) {
    return true;
  }

  if (a === 192 && b === 168) {
    return true;
  }

  if (a === 198 && (b === 18 || b === 19)) {
    return true;
  }

  if (a === 198 && b === 51 && c === 100) {
    return true;
  }

  return a === 203 && b === 0 && c === 113;
}

function expandIpv6(raw: string): number[] | null {
  const zoneIndex = raw.indexOf("%");
  const address = zoneIndex === -1 ? raw : raw.slice(0, zoneIndex);
  const doubleColons = address.split("::");

  if (doubleColons.length > 2) {
    return null;
  }

  const parseSegment = (segment: string): number[] | null => {
    if (!segment) {
      return [];
    }

    const items = segment.split(":");
    const groups: number[] = [];

    for (let index = 0; index < items.length; index++) {
      const part = items[index] ?? "";

      if (part.includes(".")) {
        if (index !== items.length - 1) {
          return null;
        }

        const ipv4 = parseIpv4(part);
        if (!ipv4) {
          return null;
        }

        groups.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
        continue;
      }

      if (!/^[0-9a-f]{1,4}$/i.test(part)) {
        return null;
      }

      groups.push(Number.parseInt(part, 16));
    }

    return groups;
  };

  const left = parseSegment(doubleColons[0] ?? "");
  const right = doubleColons.length === 2 ? parseSegment(doubleColons[1] ?? "") : [];

  if (!left || !right) {
    return null;
  }

  if (doubleColons.length === 1) {
    return left.length === 8 ? left : null;
  }

  const missing = 8 - left.length - right.length;
  if (missing < 1) {
    return null;
  }

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isPrivateIpv6(host: string): boolean {
  const groups = expandIpv6(host);
  if (!groups) {
    return true;
  }

  const g0 = groups[0] ?? 0;
  const g1 = groups[1] ?? 0;
  const g2 = groups[2] ?? 0;
  const g3 = groups[3] ?? 0;
  const g4 = groups[4] ?? 0;
  const g5 = groups[5] ?? 0;
  const g6 = groups[6] ?? 0;
  const g7 = groups[7] ?? 0;

  if (groups.every((group) => group === 0)) {
    return true;
  }

  if (groups.slice(0, 7).every((group) => group === 0) && g7 === 1) {
    return true;
  }

  if ((g0 & 0xfe00) === 0xfc00 || (g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) {
    return true;
  }

  if ((g0 & 0xff00) === 0xff00 || (g0 === 0x2001 && g1 === 0x0db8)) {
    return true;
  }

  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) {
    return true;
  }

  const isNat64WellKnown =
    g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;
  const isNat64Local = g0 === 0x0064 && g1 === 0xff9b && g2 === 0x0001;
  if (isNat64WellKnown || isNat64Local) {
    return true;
  }

  const isIpv4Translated =
    g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0xffff && g5 === 0;
  if (isIpv4Translated) {
    return true;
  }

  if (g0 === 0x2002) {
    return isPrivateIpv4([(g1 >> 8) & 255, g1 & 255, (g2 >> 8) & 255, g2 & 255]);
  }

  const isIpv4Mapped = groups.slice(0, 5).every((group) => group === 0) && g5 === 0xffff;
  const isIpv4Compatible = groups.slice(0, 6).every((group) => group === 0);

  if (isIpv4Mapped || isIpv4Compatible) {
    return isPrivateIpv4([(g6 >> 8) & 255, g6 & 255, (g7 >> 8) & 255, g7 & 255]);
  }

  return false;
}

export function isPrivateOrReservedHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!normalized) {
    return true;
  }

  const unbracketed = unbracketHostname(normalized);

  if (
    BLOCKED_HOSTNAMES.has(unbracketed) ||
    unbracketed.endsWith(".localhost") ||
    unbracketed.endsWith(".local") ||
    unbracketed.endsWith(".internal") ||
    unbracketed.endsWith(".arpa")
  ) {
    return true;
  }

  if (unbracketed.includes(":")) {
    return isPrivateIpv6(unbracketed);
  }

  const ipv4 = parseIpv4(unbracketed);
  if (ipv4) {
    return isPrivateIpv4(ipv4);
  }

  return false;
}

export function validateImageUrl(source: string, options: HostValidationOptions = {}): URL {
  let url: URL;

  try {
    url = new URL(source.trim());
  } catch {
    throw new MediaError({ message: "Enter a complete HTTP(S) image URL." });
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new MediaError({ message: "Image downloads require an HTTP(S) URL." });
  }

  if (url.username || url.password) {
    throw new MediaError({ message: "Image URLs cannot include embedded credentials." });
  }

  if (!options.allowPrivateHosts && isPrivateOrReservedHost(url.hostname)) {
    throw new MediaError({ message: PRIVATE_HOST_ERROR });
  }

  return url;
}
