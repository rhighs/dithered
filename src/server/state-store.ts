import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import * as Schema from "effect/Schema";
import { decodeOrNull, tolerant } from "../core/decode.ts";
import { errorMessage } from "../core/errors.ts";
import { type Design, designFrom } from "../core/params.ts";
import { bestEffort } from "../core/safety.ts";
import {
  createStudioState,
  MAX_HISTORY,
  type MediaAsset,
  normalizeMediaAsset,
  type OperationOutput,
  type StudioState,
} from "../core/studio-model.ts";
import { errnoCode, ServerError } from "./errors.ts";
import { readBytes, replaceFile } from "./files.ts";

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
  readonly media: {
    readonly image: MediaAsset | null;
    readonly logo: MediaAsset | null;
  };
  readonly history?: {
    readonly design?: readonly Design[];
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

const name = tolerant(Schema.String);

const SavedAsset = Schema.Union([
  Schema.Struct({ dataUrl: Schema.String, name }),
  Schema.Struct({ data: Schema.String, mime: Schema.String, name }),
]);

const StateFile = Schema.Struct({
  design: Schema.optionalKey(Schema.Unknown),
  media: tolerant(Schema.Struct({ image: tolerant(SavedAsset), logo: tolerant(SavedAsset) })),
  history: tolerant(Schema.Struct({ design: tolerant(Schema.Array(Schema.Unknown)) })),
  revision: tolerant(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
});

function hydrateAsset(saved: typeof SavedAsset.Type | undefined): MediaAsset | null {
  const asset =
    saved &&
    bestEffort("a saved image may be malformed", () =>
      normalizeMediaAsset({ ...saved, name: saved.name ?? "image" }),
    );
  return asset ?? null;
}

function hydrateState(raw: unknown, filePath: string): StudioState {
  const saved = decodeOrNull(StateFile, raw);
  if (!saved) {
    throw new ServerError(
      500,
      "invalid-state-file",
      `State file ${filePath} must be a JSON object.`,
    );
  }

  return {
    design: designFrom(saved.design),
    media: {
      image: hydrateAsset(saved.media?.image),
      logo: hydrateAsset(saved.media?.logo),
    },
    history: {
      design: (saved.history?.design ?? []).slice(-MAX_HISTORY).map((entry) => designFrom(entry)),
    },
    revision: saved.revision ?? 0,
  };
}

function serializeState(state: StudioState): PersistedStateV1 {
  return {
    version: 1,
    design: state.design,
    media: state.media,
    history: { design: state.history.design.slice(-MAX_HISTORY) },
    revision: state.revision,
  };
}

async function readStateFile(filePath: string): Promise<StudioState> {
  let raw: string;

  try {
    raw = (await readBytes(filePath)).toString("utf8");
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
    throw new ServerError(
      500,
      "corrupt-state-file",
      `Could not parse ${filePath}: ${errorMessage(error)}`,
      error,
    );
  }

  return hydrateState(parsed, filePath);
}

async function writeStateFile(filePath: string, state: StudioState): Promise<void> {
  await replaceFile(filePath, `${JSON.stringify(serializeState(state), null, 2)}\n`);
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
      await writeStateFile(this.filePath, output.state);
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
      await writeStateFile(this.filePath, nextState);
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
