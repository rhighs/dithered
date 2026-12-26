import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { errorMessage, FileError } from "../core/errors.ts";
import { errnoCode } from "./errors.ts";

async function attempt<T>(action: string, path: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (cause) {
    throw new FileError({
      message: `Could not ${action} ${path}: ${errorMessage(cause)}`,
      code: errnoCode(cause),
      cause,
    });
  }
}

export async function fileSize(path: string): Promise<number> {
  return await attempt("read", path, async () => (await stat(path)).size);
}

export async function readBytes(path: string): Promise<Buffer> {
  return await attempt("read", path, () => readFile(path));
}

export async function saveFile(path: string, content: string | Uint8Array): Promise<void> {
  await attempt("write", path, async () => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  });
}

export async function replaceFile(path: string, content: string): Promise<void> {
  const dir = dirname(path);
  const tmp = join(dir, `.dithered.${process.pid}.${randomUUID()}.tmp`);

  await attempt("write", path, async () => {
    await mkdir(dir, { recursive: true });

    try {
      await writeFile(tmp, content, "utf8");
      await rename(tmp, path);
    } catch (error) {
      await rm(tmp, { force: true }).catch(() => undefined);
      throw error;
    }
  });
}
