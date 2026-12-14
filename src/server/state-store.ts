import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { LANDING_DEFAULTS, type Landing, patchLanding } from "../core/landing/index.ts";
import {
  BACKGROUND_DEFAULTS,
  DEFAULT_DESIGN,
  DEFAULTS,
  type Design,
  FORMATS,
  formatOf,
  sanitize,
} from "../core/params.ts";
import {
  createStudioState,
  MAX_HISTORY,
  type MediaAsset,
  normalizeMediaAsset,
  type OperationOutput,
  type StudioState,
} from "../core/studio-model.ts";
import { errnoCode, ServerError } from "./errors.ts";

export type StateChangeSource = "api" | "ui" | "reload";

export type StateChangeEvent = {
  readonly state: StudioState;
  readonly note?: string;
  readonly source: StateChangeSource;
};

export type StateListener = (event: StateChangeEvent) => void;

type PersistedStateV1 = {
  readonly version: 1;
  readonly design: Design;
  readonly landing: Landing;
  readonly media: {
    readonly image: MediaAsset | null;
    readonly logo: MediaAsset | null;
  };
  readonly history?: {
    readonly design?: readonly Design[];
    readonly landing?: readonly Landing[];
  };
  readonly revision: number;
};

export function resolveStateFilePath(override?: string): string {
  const explicit = override?.trim();
  if (explicit) {
    return isAbsolute(explicit)
      ? explicit
      : resolve(process.cwd(), explicit.replace(/^~(?=\/)/, homedir()));
  }

  const envPath = process.env["DITHERED_STATE_FILE"]?.trim();
  if (envPath) {
    return isAbsolute(envPath)
      ? envPath
      : resolve(process.cwd(), envPath.replace(/^~(?=\/)/, homedir()));
  }

  const xdgState = process.env["XDG_STATE_HOME"]?.trim();
  const base = xdgState && isAbsolute(xdgState) ? xdgState : join(homedir(), ".local", "state");

  return join(base, "dithered", "state.json");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hydrateDesign(raw: unknown): Design {
  if (!isObject(raw)) {
    return DEFAULT_DESIGN;
  }

  const rawFormat = isObject(raw["format"]) ? raw["format"] : undefined;
  const formatId = typeof rawFormat?.["id"] === "string" ? rawFormat["id"] : undefined;
  const matchedFormat = FORMATS.find((entry) => entry.id === formatId);
  const format = matchedFormat
    ? formatOf(matchedFormat.id, {
        width: typeof rawFormat?.["width"] === "number" ? rawFormat["width"] : matchedFormat.width,
        height:
          typeof rawFormat?.["height"] === "number" ? rawFormat["height"] : matchedFormat.height,
      })
    : DEFAULT_DESIGN.format;

  return {
    mode: raw["mode"] === "background" ? "background" : "avatar",
    avatar: sanitize(isObject(raw["avatar"]) ? raw["avatar"] : {}, DEFAULTS),
    background: sanitize(isObject(raw["background"]) ? raw["background"] : {}, BACKGROUND_DEFAULTS),
    format,
  };
}

function hydrateMediaAsset(raw: unknown): MediaAsset | null {
  if (!isObject(raw)) {
    return null;
  }

  const name = typeof raw["name"] === "string" ? raw["name"] : "image";

  if (typeof raw["dataUrl"] === "string") {
    return normalizeMediaAsset({ dataUrl: raw["dataUrl"], name });
  }

  if (typeof raw["data"] === "string" && typeof raw["mime"] === "string") {
    return normalizeMediaAsset({ data: raw["data"], mime: raw["mime"], name });
  }

  return null;
}

function hydrateState(raw: unknown, filePath: string): StudioState {
  if (!isObject(raw)) {
    throw new ServerError(
      500,
      "invalid-state-file",
      `State file ${filePath} must be a JSON object.`,
    );
  }

  const design = hydrateDesign(raw["design"]);
  const landing = isObject(raw["landing"])
    ? patchLanding(LANDING_DEFAULTS, raw["landing"] as Partial<Landing>)
    : LANDING_DEFAULTS;
  const rawMedia = isObject(raw["media"]) ? raw["media"] : {};
  const media = {
    image: hydrateMediaAsset(rawMedia["image"]),
    logo: hydrateMediaAsset(rawMedia["logo"]),
  };

  const rawHistory = isObject(raw["history"]) ? raw["history"] : {};
  const designHistory = Array.isArray(rawHistory["design"])
    ? rawHistory["design"].slice(-MAX_HISTORY).map(hydrateDesign)
    : [];
  const landingHistory = Array.isArray(rawHistory["landing"])
    ? rawHistory["landing"]
        .slice(-MAX_HISTORY)
        .filter(isObject)
        .map((entry) => patchLanding(LANDING_DEFAULTS, entry as Partial<Landing>))
    : [];

  const revision =
    typeof raw["revision"] === "number" && Number.isInteger(raw["revision"]) && raw["revision"] >= 0
      ? raw["revision"]
      : 0;

  return {
    design,
    landing,
    media,
    history: {
      design: designHistory,
      landing: landingHistory,
    },
    revision,
  };
}

function serializeState(state: StudioState): PersistedStateV1 {
  return {
    version: 1,
    design: state.design,
    landing: state.landing,
    media: state.media,
    history: {
      design: state.history.design.slice(-MAX_HISTORY),
      landing: state.history.landing.slice(-MAX_HISTORY),
    },
    revision: state.revision,
  };
}

async function readStateFile(filePath: string): Promise<StudioState> {
  let raw: string;

  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    if (errnoCode(error) === "ENOENT") {
      return createStudioState();
    }

    throw error;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ServerError(500, "corrupt-state-file", `Could not parse ${filePath}: ${detail}`);
  }

  return hydrateState(parsed, filePath);
}

async function writeStateFileAtomically(filePath: string, state: StudioState): Promise<void> {
  const dir = dirname(filePath);
  await mkdir(dir, { recursive: true });
  const tempPath = join(dir, `.dithered-state.${process.pid}.${randomUUID()}.tmp`);
  const payload = `${JSON.stringify(serializeState(state), null, 2)}\n`;

  try {
    await writeFile(tempPath, payload, "utf8");
    await rename(tempPath, filePath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export class StudioStateStore {
  readonly filePath: string;
  private state: StudioState;
  private readonly listeners = new Set<StateListener>();
  private queue: Promise<void> = Promise.resolve();

  private constructor(filePath: string, initialState: StudioState) {
    this.filePath = filePath;
    this.state = initialState;
  }

  static async open(filePath?: string): Promise<StudioStateStore> {
    const resolved = resolveStateFilePath(filePath);
    const state = await readStateFile(resolved);
    return new StudioStateStore(resolved, state);
  }

  getState(): StudioState {
    return this.state;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: StateChangeEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async reload(): Promise<StudioState> {
    return await this.enqueue(async () => {
      const loaded = await readStateFile(this.filePath);
      this.state = loaded;
      return this.state;
    });
  }

  async mutate<T>(
    updater: (state: StudioState) => Promise<OperationOutput<T>> | OperationOutput<T>,
    meta: { note?: string; source?: StateChangeSource } = {},
  ): Promise<T> {
    return await this.enqueue(async () => {
      const output = await updater(this.state);
      await writeStateFileAtomically(this.filePath, output.state);
      this.state = output.state;
      this.emit({
        state: output.state,
        source: meta.source ?? "api",
        ...(meta.note !== undefined ? { note: meta.note } : {}),
      });
      return output.result;
    });
  }

  async replace(
    nextState: StudioState,
    meta: { note?: string; source?: StateChangeSource } = {},
  ): Promise<StudioState> {
    return await this.enqueue(async () => {
      await writeStateFileAtomically(this.filePath, nextState);
      this.state = nextState;
      this.emit({
        state: nextState,
        source: meta.source ?? "api",
        ...(meta.note !== undefined ? { note: meta.note } : {}),
      });
      return nextState;
    });
  }
}
