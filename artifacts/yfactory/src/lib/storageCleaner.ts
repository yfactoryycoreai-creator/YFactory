/**
 * Protected In-App Storage Cleaner for YFactory.
 *
 * Clears heavy local media caches (Image Studio history, temporary media/video/asset
 * bridge caches, and pasted-content overflow caches) while strictly guaranteeing
 * that the E2EE Vault Keystore (`yfactory_e2ee_keystore_v1`), Firebase Auth persistence,
 * and Firestore user data are NEVER touched or overwritten.
 */

export const PROTECTED_IDB_DATABASES: ReadonlySet<string> = new Set([
  "yfactory_e2ee_keystore_v1",
  // Local-first memory, resumable checkpoints, async BYOK job tracking, style sheets & video projects (Dexie).
  // Must never be wiped during media/temp cache cleanup.
  "yfactory_memory_v1",
  // Personal offline micro-apps & their scoped key-value data (Dexie).
  // Must never be wiped during media/temp cache cleanup.
  "yfactory_miniapps_v1",
  // Offline voice notes, transcripts, summaries & action items (Dexie).
  // Must never be wiped during media/temp cache cleanup.
  "yfactory_notes_v1",
  // YMotion video studio projects, scripts, scene metadata & activity logs (Dexie).
  // Must never be wiped during media/temp cache cleanup.
  "yfactory_ymotion_v1",
  "firebaseLocalStorageDb",
  "firebase-heartbeat-database",
  "firebase-installations-database",
]);

export const IMAGE_STUDIO_IDB_NAME = "yfactory_image_studio_v1";
export const IMAGE_STUDIO_IDB_STORE = "images";
export const LEGACY_IMAGE_HISTORY_LS_KEY = "yfactory.image-history.v1";

export const TEMP_MEDIA_IDB_TARGETS: ReadonlyArray<{
  dbName: string;
  storeName: string;
}> = [
  { dbName: "yfactory_agent_media_v1", storeName: "assets" },
  { dbName: "yfactory_pasted_content_v1", storeName: "pastes" },
];

export type StoreBucketStats = {
  count: number;
  bytes: number;
};

export type BrowserStorageSummary = {
  estimateSupported: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  imageStudio: StoreBucketStats;
  tempMedia: StoreBucketStats;
};

export interface StorageCleanerAdapter {
  estimateStorage(): Promise<{
    supported: boolean;
    usageBytes: number | null;
    quotaBytes: number | null;
  }>;
  inspectIdbStore(dbName: string, storeName: string): Promise<StoreBucketStats>;
  clearIdbStore(dbName: string, storeName: string): Promise<number>;
  getLocalStorageItem(key: string): string | null;
  removeLocalStorageItem(key: string): void;
  notifyImageStudioCleared(): void;
}

export function assertUnprotectedDatabase(dbName: string): void {
  if (PROTECTED_IDB_DATABASES.has(dbName)) {
    throw new Error(
      `Refused to clear protected database "${dbName}". E2EE vault and Firebase Auth stores are strictly protected.`,
    );
  }
}

function estimateRecordBytes(record: unknown): number {
  if (!record || typeof record !== "object") return 0;
  const obj = record as Record<string, unknown>;
  let bytes = 0;

  if (typeof obj.sizeBytes === "number" && Number.isFinite(obj.sizeBytes) && obj.sizeBytes > 0) {
    bytes += obj.sizeBytes;
  } else if (typeof Blob !== "undefined" && obj.blob instanceof Blob) {
    bytes += obj.blob.size;
  } else if (typeof obj.content === "string") {
    bytes += obj.content.length * 2;
  } else if (typeof obj.dataUrl === "string") {
    bytes += obj.dataUrl.length;
  }

  if (bytes === 0) {
    try {
      bytes = JSON.stringify(obj).length * 2;
    } catch {
      bytes = 256;
    }
  }
  return bytes;
}

function openExistingIdb(dbName: string): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined" || indexedDB === null) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(dbName);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function defaultInspectIdbStore(
  dbName: string,
  storeName: string,
): Promise<StoreBucketStats> {
  const db = await openExistingIdb(dbName);
  if (!db) return { count: 0, bytes: 0 };
  try {
    if (!db.objectStoreNames.contains(storeName)) {
      return { count: 0, bytes: 0 };
    }
    return await new Promise<StoreBucketStats>((resolve) => {
      try {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? req.result : [];
          let bytes = 0;
          for (const row of rows) {
            bytes += estimateRecordBytes(row);
          }
          resolve({ count: rows.length, bytes });
        };
        req.onerror = () => resolve({ count: 0, bytes: 0 });
      } catch {
        resolve({ count: 0, bytes: 0 });
      }
    });
  } finally {
    db.close();
  }
}

async function defaultClearIdbStore(
  dbName: string,
  storeName: string,
): Promise<number> {
  assertUnprotectedDatabase(dbName);
  const db = await openExistingIdb(dbName);
  if (!db) return 0;
  try {
    if (!db.objectStoreNames.contains(storeName)) {
      return 0;
    }
    const existingCount = await new Promise<number>((resolve) => {
      try {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).count();
        req.onsuccess = () => resolve(typeof req.result === "number" ? req.result : 0);
        req.onerror = () => resolve(0);
      } catch {
        resolve(0);
      }
    });

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not clear store."));
    });
    return existingCount;
  } finally {
    db.close();
  }
}

export const defaultStorageCleanerAdapter: StorageCleanerAdapter = {
  async estimateStorage() {
    if (
      typeof navigator === "undefined" ||
      !navigator.storage ||
      typeof navigator.storage.estimate !== "function"
    ) {
      return { supported: false, usageBytes: null, quotaBytes: null };
    }
    try {
      const est = await navigator.storage.estimate();
      return {
        supported: true,
        usageBytes:
          typeof est.usage === "number" && Number.isFinite(est.usage)
            ? est.usage
            : null,
        quotaBytes:
          typeof est.quota === "number" && Number.isFinite(est.quota)
            ? est.quota
            : null,
      };
    } catch {
      return { supported: false, usageBytes: null, quotaBytes: null };
    }
  },
  inspectIdbStore: defaultInspectIdbStore,
  clearIdbStore: defaultClearIdbStore,
  getLocalStorageItem(key: string): string | null {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  removeLocalStorageItem(key: string): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
  },
  notifyImageStudioCleared(): void {
    if (typeof window === "undefined") return;
    try {
      window.dispatchEvent(
        new CustomEvent("yfactory:image-studio-updated", {
          detail: { action: "delete" },
        }),
      );
    } catch {
      // ignore
    }
  },
};

export async function getBrowserStorageSummary(
  adapter: StorageCleanerAdapter = defaultStorageCleanerAdapter,
): Promise<BrowserStorageSummary> {
  const [estimate, imageIdbStats, ...tempStatsList] = await Promise.all([
    adapter.estimateStorage(),
    adapter.inspectIdbStore(IMAGE_STUDIO_IDB_NAME, IMAGE_STUDIO_IDB_STORE),
    ...TEMP_MEDIA_IDB_TARGETS.map((t) =>
      adapter.inspectIdbStore(t.dbName, t.storeName),
    ),
  ]);

  let legacyImageCount = 0;
  let legacyImageBytes = 0;
  const legacyRaw = adapter.getLocalStorageItem(LEGACY_IMAGE_HISTORY_LS_KEY);
  if (legacyRaw) {
    legacyImageBytes = legacyRaw.length * 2;
    try {
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed)) legacyImageCount = parsed.length;
    } catch {
      // ignore malformed legacy value
    }
  }

  const tempMedia: StoreBucketStats = tempStatsList.reduce(
    (acc, cur) => ({
      count: acc.count + cur.count,
      bytes: acc.bytes + cur.bytes,
    }),
    { count: 0, bytes: 0 },
  );

  return {
    estimateSupported: estimate.supported,
    usageBytes: estimate.usageBytes,
    quotaBytes: estimate.quotaBytes,
    imageStudio: {
      count: imageIdbStats.count + legacyImageCount,
      bytes: imageIdbStats.bytes + legacyImageBytes,
    },
    tempMedia,
  };
}

export async function clearImageStudioHistory(
  adapter: StorageCleanerAdapter = defaultStorageCleanerAdapter,
): Promise<{ clearedCount: number }> {
  assertUnprotectedDatabase(IMAGE_STUDIO_IDB_NAME);
  const idbCleared = await adapter.clearIdbStore(
    IMAGE_STUDIO_IDB_NAME,
    IMAGE_STUDIO_IDB_STORE,
  );
  let legacyCleared = 0;
  const legacyRaw = adapter.getLocalStorageItem(LEGACY_IMAGE_HISTORY_LS_KEY);
  if (legacyRaw) {
    try {
      const parsed = JSON.parse(legacyRaw);
      legacyCleared = Array.isArray(parsed) ? parsed.length : 1;
    } catch {
      legacyCleared = 1;
    }
    adapter.removeLocalStorageItem(LEGACY_IMAGE_HISTORY_LS_KEY);
  }
  adapter.notifyImageStudioCleared();
  return { clearedCount: idbCleared + legacyCleared };
}

export async function clearTemporaryMediaCache(
  adapter: StorageCleanerAdapter = defaultStorageCleanerAdapter,
): Promise<{ clearedCount: number }> {
  let clearedCount = 0;
  for (const target of TEMP_MEDIA_IDB_TARGETS) {
    assertUnprotectedDatabase(target.dbName);
    clearedCount += await adapter.clearIdbStore(target.dbName, target.storeName);
  }
  return { clearedCount };
}
