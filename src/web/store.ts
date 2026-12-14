const DB_NAME = "dithered";

const LEGACY_DB_NAME = "dither-studio";

const STORE_NAME = "kv";

let opened: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return opened;
}

function readEntry<T>(database: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function readLegacyEntry<T>(key: string): Promise<T | undefined> {
  if (typeof indexedDB.databases !== "function") {
    return undefined;
  }

  const databases = await indexedDB.databases();
  if (!databases.some((entry) => entry.name === LEGACY_DB_NAME)) {
    return undefined;
  }

  const legacyDb = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(LEGACY_DB_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  try {
    return legacyDb.objectStoreNames.contains(STORE_NAME)
      ? await readEntry<T>(legacyDb, key)
      : undefined;
  } finally {
    legacyDb.close();
  }
}

export async function getItem<T>(key: string): Promise<T | undefined> {
  const value = await readEntry<T>(await openDatabase(), key);
  if (value !== undefined) {
    return value;
  }

  const migrated = await readLegacyEntry<T>(key);
  if (migrated !== undefined) {
    await setItem(key, migrated);
  }

  return migrated;
}

export async function setItem(key: string, value: unknown): Promise<void> {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const tx = database.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
