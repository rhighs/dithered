import { PLACEMENTS, type Placement } from "../core/embed.ts";
import type { Mode } from "../core/params.ts";
import type { VideoFormat } from "../core/protocol.ts";
import type { DitheredBackend } from "../server/backend.ts";
import { LANDING_DEVICES, type LandingDevice } from "../server/engine.ts";
import {
  CliError,
  type CliFlags,
  CliOutput,
  EXIT_USAGE,
  parseEnumFlag,
  parseIntFlag,
  parseNumberFlag,
  stringFlag,
  writeBinaryOutput,
  writeTextOutput,
} from "./config.ts";

const MODES = ["avatar", "background"] as const;

const VIDEO_FORMATS = ["mp4", "webm"] as const;

const DEVICES = Object.keys(LANDING_DEVICES) as readonly LandingDevice[];

const PLACEMENT_IDS = PLACEMENTS.map((entry) => entry.id) as readonly Placement[];

function requireOutFlag(flags: CliFlags, usage: string): string {
  const out = stringFlag(flags, "out");
  if (!out || out.trim().length === 0) {
    throw new CliError(
      EXIT_USAGE,
      "missing-out",
      `Required flag --out is missing. Usage: ${usage}`,
    );
  }

  return out;
}

export async function handleRenderCommand(
  sub: string | undefined,
  flags: CliFlags,
  backend: DitheredBackend,
): Promise<CliOutput> {
  if (sub === "image") {
    const out = requireOutFlag(
      flags,
      "dithered render image [--mode avatar|background] [--width N] [--height N] [--scale N] --out <file.png>",
    );
    const mode = parseEnumFlag<Mode>(flags, "mode", MODES);
    const width = parseIntFlag(flags, "width", { min: 8, max: 4096 });
    const height = parseIntFlag(flags, "height", { min: 8, max: 4096 });
    const scale = parseNumberFlag(flags, "scale", { positive: true, max: 4 });

    const file = await backend.renderImage({
      ...(mode !== undefined ? { mode } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
      ...(scale !== undefined ? { scale } : {}),
    });

    const savedPath = await writeBinaryOutput(out, Buffer.from(file.data, "base64"));
    const payload = {
      out: savedPath,
      mime: file.mime,
      width: file.width,
      height: file.height,
      bytes: file.bytes,
    };

    return new CliOutput(
      payload,
      `Saved ${file.width}x${file.height} PNG (${(file.bytes / 1024).toFixed(1)} KB) to ${savedPath}`,
    );
  }

  if (sub === "video") {
    const out = requireOutFlag(
      flags,
      "dithered render video [--mode avatar|background] [--width N] [--height N] [--format mp4|webm] [--seconds N] [--fps N] [--cycles N] --out <file>",
    );
    const mode = parseEnumFlag<Mode>(flags, "mode", MODES);
    const width = parseIntFlag(flags, "width", { min: 8, max: 4096 });
    const height = parseIntFlag(flags, "height", { min: 8, max: 4096 });
    const format = parseEnumFlag<VideoFormat>(flags, "format", VIDEO_FORMATS);
    const seconds = parseNumberFlag(flags, "seconds", { min: 1, max: 60 });
    const fps = parseIntFlag(flags, "fps", { min: 12, max: 60 });
    const cycles = parseIntFlag(flags, "cycles", { min: 1, max: 16 });
    const note = stringFlag(flags, "note");

    const file = await backend.renderVideo({
      ...(mode !== undefined ? { mode } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
      ...(format !== undefined ? { format } : {}),
      ...(seconds !== undefined ? { seconds } : {}),
      ...(fps !== undefined ? { fps } : {}),
      ...(cycles !== undefined ? { cycles } : {}),
      ...(note !== undefined ? { note } : {}),
    });

    const savedPath = await writeBinaryOutput(out, Buffer.from(file.data, "base64"));
    const payload = {
      out: savedPath,
      mime: file.mime,
      width: file.width,
      height: file.height,
      bytes: file.bytes,
    };

    return new CliOutput(
      payload,
      `Saved ${file.width}x${file.height} ${file.mime} (${(file.bytes / 1024).toFixed(1)} KB) to ${savedPath}`,
    );
  }

  if (sub === "landing") {
    const out = requireOutFlag(
      flags,
      "dithered render landing [--device desktop|laptop|mobile] [--width N] [--height N] [--scale N] [--section <id>] [--full-page|--viewport] --out <file.png>",
    );

    if (flags["full-page"] === true && flags["viewport"] === true) {
      throw new CliError(
        EXIT_USAGE,
        "conflicting-flags",
        "Cannot pass both --full-page and --viewport.",
      );
    }

    const device = parseEnumFlag<LandingDevice>(flags, "device", DEVICES);
    const width = parseIntFlag(flags, "width", { min: 8, max: 4096 });
    const height = parseIntFlag(flags, "height", { min: 8, max: 4096 });
    const scale = parseNumberFlag(flags, "scale", { positive: true, max: 4 });
    const section = stringFlag(flags, "section");
    const fullPage =
      flags["full-page"] === true ? true : flags["viewport"] === true ? false : undefined;

    const images = await backend.renderLanding({
      ...(device !== undefined ? { device } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
      ...(scale !== undefined ? { scale } : {}),
      ...(section !== undefined ? { section } : {}),
      ...(fullPage !== undefined ? { fullPage } : {}),
    });

    const first = images[0];
    if (!first) {
      throw new CliError(EXIT_USAGE, "empty-render", "Landing render produced no images.");
    }

    const savedPath = await writeBinaryOutput(out, Buffer.from(first.data, "base64"));
    const payload = {
      out: savedPath,
      ...(first.device !== undefined ? { device: first.device } : {}),
      width: first.width,
      height: first.height,
      scale: first.scale,
      fullPage: first.fullPage,
      ...(first.section !== undefined ? { section: first.section } : {}),
      bytes: first.bytes,
    };

    return new CliOutput(
      payload,
      `Saved ${first.width}x${first.height} landing PNG (${(first.bytes / 1024).toFixed(1)} KB) to ${savedPath}`,
    );
  }

  throw new CliError(
    EXIT_USAGE,
    "unknown-subcommand",
    `Unknown render subcommand "${sub ?? ""}". Expected image, video, or landing.`,
  );
}

export async function handleExportCommand(
  sub: string | undefined,
  flags: CliFlags,
  backend: DitheredBackend,
): Promise<CliOutput> {
  if (sub === "html") {
    const mode = parseEnumFlag<Mode>(flags, "mode", MODES);
    const placement = parseEnumFlag<Placement>(flags, "placement", PLACEMENT_IDS);
    const page = flags["page"] === true ? true : undefined;
    const width = parseIntFlag(flags, "width", { min: 8, max: 4096 });
    const height = parseIntFlag(flags, "height", { min: 8, max: 4096 });
    const out = stringFlag(flags, "out");

    const result = await backend.exportHtml({
      ...(mode !== undefined ? { mode } : {}),
      ...(placement !== undefined ? { placement } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
    });

    if (out !== undefined) {
      const savedPath = await writeTextOutput(out, result.html);
      const bytes = Buffer.byteLength(result.html, "utf8");
      return new CliOutput(
        {
          out: savedPath,
          placement: result.placement,
          width: result.width,
          height: result.height,
          bytes,
        },
        `Saved ${result.placement} HTML (${(bytes / 1024).toFixed(1)} KB) to ${savedPath}`,
      );
    }

    return new CliOutput(result, result.html);
  }

  if (sub === "landing") {
    const out = stringFlag(flags, "out");
    const result = await backend.exportLanding();

    if (out !== undefined) {
      const savedPath = await writeTextOutput(out, result.html);
      const bytes = Buffer.byteLength(result.html, "utf8");
      return new CliOutput(
        {
          out: savedPath,
          bytes,
          background: result.background,
        },
        `Saved landing HTML (${(bytes / 1024).toFixed(1)} KB) to ${savedPath}`,
      );
    }

    return new CliOutput(result, result.html);
  }

  throw new CliError(
    EXIT_USAGE,
    "unknown-subcommand",
    `Unknown export subcommand "${sub ?? ""}". Expected html or landing.`,
  );
}
