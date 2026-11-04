/* A small key-value store in IndexedDB, for what outgrows localStorage: a
   deck with photos and screen recordings in it. Values are stored as they
   are (structured clone), so no JSON round trip of big strings. */

const DB = "dithered";
// The name before the rename: what's saved there moves over the first time it's asked for.
const OLD_DB = "dither-studio";
const STORE = "kv";

let opened: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return opened;
}

function read<T>(d: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const req = d.transaction(STORE, "readonly").objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function fromOldDb<T>(key: string): Promise<T | undefined> {
  if (!(await indexedDB.databases()).some((x) => x.name === OLD_DB)) return undefined;
  const old = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(OLD_DB);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return old.objectStoreNames.contains(STORE) ? await read<T>(old, key) : undefined;
  } finally {
    old.close();
  }
}

export async function getItem<T>(key: string): Promise<T | undefined> {
  const value = await read<T>(await db(), key);
  if (value !== undefined) return value;
  const moved = await fromOldDb<T>(key);
  if (moved !== undefined) await setItem(key, moved);
  return moved;
}

export async function setItem(key: string, value: unknown): Promise<void> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
