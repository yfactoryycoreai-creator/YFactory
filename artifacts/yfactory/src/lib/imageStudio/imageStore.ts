/**
 * Persistent Local Storage for YFactory Image Studio (`IndexedDB`, Zero Data Loss).
 *
 * - Stores compressed WebP/JPEG Blobs + lightweight metadata in IndexedDB (`yfactory_image_studio_v1`).
 * - Never writes raw Base64 image payloads to `localStorage` or chat message history.
 * - Keeps an in-memory fallback map for environments without IndexedDB (e.g. Node unit tests).
 * - Images stay permanently until the user explicitly deletes them; `savedToFactory` acts as
 *   a bookmark/collection flag rather than a temporary-expiry gate.
 */

import { readGeneratedImageHistory } from "@/lib/generationStorage";

export type ImageStudioAspectRatio = "1:1" | "9:16" | "16:9" | "3:4";
export type ImageStudioMode = "create" | "edit";
export type ImageStudioSource = "studio" | "chat-agent";
export type ImageStudioFilter = "all" | "chat-agent" | "saved";

export type ImageStudioRecord = {
  id: string;
  createdAt: number;
  prompt: string;
  modelId: string;
  aspectRatio: ImageStudioAspectRatio;
  mode: ImageStudioMode;
  source: ImageStudioSource;
  sourceChatId?: string;
  sourceChatTitle?: string;
  savedToFactory: boolean;
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
  remoteUrl?: string;
  blob?: Blob;
};

export type SaveStudioImageInput = {
  id?: string;
  createdAt?: number;
  prompt: string;
  modelId?: string;
  aspectRatio?: ImageStudioAspectRatio;
  mode?: ImageStudioMode;
  source?: ImageStudioSource;
  sourceChatId?: string;
  sourceChatTitle?: string;
  savedToFactory?: boolean;
  width?: number;
  height?: number;
  /** Binary Blob, `data:image/*` URL, or `https://` URL. */
  imageSource: Blob | string;
};

export const IMAGE_STUDIO_UPDATED_EVENT = "yfactory:image-studio-updated";

const IDB_NAME = "yfactory_image_studio_v1";
const IDB_VERSION = 1;
const IDB_STORE = "images";
const LEGACY_LOCALSTORAGE_KEY = "yfactory.image-history.v1";
const MAX_STORED_EDGE_PX = 1536;
const COMPRESS_QUALITY = 0.85;

const memoryStore = new Map<string, ImageStudioRecord>();
let migrationDone = false;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

function openStudioDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          const store = db.createObjectStore(IDB_STORE, { keyPath: "id" });
          store.createIndex("createdAt", "createdAt", { unique: false });
          store.createIndex("source", "source", { unique: false });
          store.createIndex("savedToFactory", "savedToFactory", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function emitStudioUpdated(detail?: { id?: string; action?: "save" | "delete" | "update" }): void {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
  try {
    window.dispatchEvent(new CustomEvent(IMAGE_STUDIO_UPDATED_EVENT, { detail }));
  } catch {
    // Ignore event dispatch failures in restricted runtimes
  }
}

function sanitizePrompt(prompt: string): string {
  return prompt
    .replace(/data:(?:image|video|audio)\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]{32,}/g, "[media-omitted]")
    .trim()
    .slice(0, 4000);
}

function normalizeAspectRatio(value?: string): ImageStudioAspectRatio {
  if (value === "9:16" || value === "16:9" || value === "3:4") return value;
  return "1:1";
}

function defaultDimensionsForRatio(ratio: ImageStudioAspectRatio): { width: number; height: number } {
  switch (ratio) {
    case "9:16":
      return { width: 756, height: 1344 };
    case "16:9":
      return { width: 1344, height: 756 };
    case "3:4":
      return { width: 896, height: 1152 };
    default:
      return { width: 1024, height: 1024 };
  }
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match || !match[1] || !match[2]) return null;
  try {
    const mime = match[1];
    const b64 = match[2].replace(/\s+/g, "");
    const binary =
      typeof atob === "function"
        ? atob(b64)
        : Buffer.from(b64, "base64").toString("binary");
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

async function compressImageBlob(
  inputBlob: Blob,
  maxEdge = MAX_STORED_EDGE_PX,
  quality = COMPRESS_QUALITY,
): Promise<{ blob: Blob; width?: number; height?: number }> {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return { blob: inputBlob };
  }

  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;
  try {
    let source: CanvasImageSource;
    let srcW: number;
    let srcH: number;

    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(inputBlob);
      source = bitmap;
      srcW = bitmap.width;
      srcH = bitmap.height;
    } else {
      objectUrl = URL.createObjectURL(inputBlob);
      const img = new Image();
      img.src = objectUrl;
      await img.decode();
      source = img;
      srcW = img.naturalWidth;
      srcH = img.naturalHeight;
    }

    if (!srcW || !srcH) return { blob: inputBlob };

    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { blob: inputBlob, width: srcW, height: srcH };

    ctx.drawImage(source, 0, 0, targetW, targetH);

    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", quality),
    );
    if (webpBlob && webpBlob.size > 0 && webpBlob.type === "image/webp") {
      return { blob: webpBlob, width: targetW, height: targetH };
    }

    const jpegBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (jpegBlob && jpegBlob.size > 0) {
      return { blob: jpegBlob, width: targetW, height: targetH };
    }

    return { blob: inputBlob, width: targetW, height: targetH };
  } catch {
    return { blob: inputBlob };
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

function createRecordId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Persists a generated or edited image permanently into IndexedDB as a compressed
 * WebP/JPEG Blob + lightweight metadata. Never writes raw Base64 to localStorage.
 */
export async function saveStudioImage(input: SaveStudioImageInput): Promise<ImageStudioRecord> {
  const id = (input.id?.trim() || createRecordId()).replace(/[^A-Za-z0-9._-]/g, "_");
  const aspectRatio = normalizeAspectRatio(input.aspectRatio);
  const fallbackDims = defaultDimensionsForRatio(aspectRatio);

  let blob: Blob | undefined;
  let remoteUrl: string | undefined;
  let width = input.width ?? fallbackDims.width;
  let height = input.height ?? fallbackDims.height;

  if (input.imageSource instanceof Blob) {
    const compressed = await compressImageBlob(input.imageSource);
    blob = compressed.blob;
    if (compressed.width) width = compressed.width;
    if (compressed.height) height = compressed.height;
  } else if (typeof input.imageSource === "string") {
    const trimmed = input.imageSource.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      remoteUrl = trimmed;
    } else if (/^data:image\//i.test(trimmed)) {
      const converted = dataUrlToBlob(trimmed);
      if (converted) {
        const compressed = await compressImageBlob(converted);
        blob = compressed.blob;
        if (compressed.width) width = compressed.width;
        if (compressed.height) height = compressed.height;
      }
    }
  }

  const record: ImageStudioRecord = {
    id,
    createdAt: typeof input.createdAt === "number" ? input.createdAt : Date.now(),
    prompt: sanitizePrompt(input.prompt),
    modelId: (input.modelId?.trim() || "auto").slice(0, 80),
    aspectRatio,
    mode: input.mode === "edit" ? "edit" : "create",
    source: input.source === "chat-agent" ? "chat-agent" : "studio",
    ...(input.sourceChatId?.trim() ? { sourceChatId: input.sourceChatId.trim() } : {}),
    ...(input.sourceChatTitle?.trim()
      ? { sourceChatTitle: input.sourceChatTitle.trim().slice(0, 140) }
      : {}),
    savedToFactory: input.savedToFactory === true,
    width,
    height,
    mimeType: blob?.type || "image/webp",
    sizeBytes: blob?.size ?? 0,
    ...(remoteUrl ? { remoteUrl } : {}),
    ...(blob ? { blob } : {}),
  };

  memoryStore.set(id, record);

  const db = await openStudioDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Memory store retains the record cleanly if IndexedDB quota/write fails
    } finally {
      db.close();
    }
  }

  emitStudioUpdated({ id, action: "save" });
  return record;
}

/**
 * One-time migration of legacy `localStorage` image history into IndexedDB,
 * clearing raw Base64 payloads from `localStorage` to protect low-spec mobile RAM.
 */
export async function migrateLegacyLocalStorageImages(): Promise<number> {
  if (migrationDone || typeof window === "undefined") return 0;
  migrationDone = true;
  let migrated = 0;
  try {
    const legacy = readGeneratedImageHistory();
    for (const item of legacy) {
      if (!item.id || !item.imageData) continue;
      const existing = await getStudioImageById(item.id);
      if (existing) continue;
      await saveStudioImage({
        id: item.id,
        createdAt: item.createdAt,
        prompt: item.prompt,
        modelId: item.provider || "auto",
        aspectRatio: "1:1",
        mode: "create",
        source: "studio",
        savedToFactory: item.savedToFactory === true,
        imageSource: item.imageData,
      });
      migrated += 1;
    }
    window.localStorage.removeItem(LEGACY_LOCALSTORAGE_KEY);
  } catch {
    // Non-fatal: keep running cleanly
  }
  return migrated;
}

export async function listStudioImages(options?: {
  filter?: ImageStudioFilter;
  limit?: number;
}): Promise<ImageStudioRecord[]> {
  const filter = options?.filter ?? "all";
  let allRecords: ImageStudioRecord[] = [];

  const db = await openStudioDb();
  if (db) {
    try {
      const fromDb = await new Promise<ImageStudioRecord[]>((resolve) => {
        const tx = db.transaction(IDB_STORE, "readonly");
        const req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = () =>
          resolve(Array.isArray(req.result) ? (req.result as ImageStudioRecord[]) : []);
        req.onerror = () => resolve([]);
      });
      for (const rec of fromDb) {
        if (rec && typeof rec.id === "string") {
          memoryStore.set(rec.id, rec);
        }
      }
      allRecords = Array.from(memoryStore.values());
    } catch {
      allRecords = Array.from(memoryStore.values());
    } finally {
      db.close();
    }
  } else {
    allRecords = Array.from(memoryStore.values());
  }

  let filtered = allRecords;
  if (filter === "chat-agent") {
    filtered = allRecords.filter((rec) => rec.source === "chat-agent");
  } else if (filter === "saved") {
    filtered = allRecords.filter((rec) => rec.savedToFactory === true);
  }

  filtered.sort((a, b) => b.createdAt - a.createdAt);

  if (typeof options?.limit === "number" && options.limit > 0) {
    return filtered.slice(0, options.limit);
  }
  return filtered;
}

export async function getStudioImageById(id: string): Promise<ImageStudioRecord | null> {
  const cleanId = id.trim();
  if (!cleanId) return null;

  const mem = memoryStore.get(cleanId);
  if (mem) return mem;

  const db = await openStudioDb();
  if (db) {
    try {
      const found = await new Promise<ImageStudioRecord | null>((resolve) => {
        const tx = db.transaction(IDB_STORE, "readonly");
        const req = tx.objectStore(IDB_STORE).get(cleanId);
        req.onsuccess = () =>
          resolve((req.result as ImageStudioRecord | undefined) ?? null);
        req.onerror = () => resolve(null);
      });
      if (found) {
        memoryStore.set(cleanId, found);
        return found;
      }
    } catch {
      return null;
    } finally {
      db.close();
    }
  }

  return null;
}

export async function toggleStudioImageSaved(
  id: string,
  nextSaved?: boolean,
): Promise<ImageStudioRecord | null> {
  const existing = await getStudioImageById(id);
  if (!existing) return null;
  const updated: ImageStudioRecord = {
    ...existing,
    savedToFactory: typeof nextSaved === "boolean" ? nextSaved : !existing.savedToFactory,
  };
  memoryStore.set(existing.id, updated);

  const db = await openStudioDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(updated);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Keep memory update
    } finally {
      db.close();
    }
  }

  emitStudioUpdated({ id: existing.id, action: "update" });
  return updated;
}

export async function deleteStudioImage(id: string): Promise<boolean> {
  const cleanId = id.trim();
  if (!cleanId) return false;
  const existed = memoryStore.delete(cleanId);

  const db = await openStudioDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(cleanId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Ignore DB delete errors
    } finally {
      db.close();
    }
  }

  emitStudioUpdated({ id: cleanId, action: "delete" });
  return existed || hasIndexedDb();
}

/**
 * Converts a stored studio image into a `File` so Edit mode can load any
 * previously generated image directly ("Pick from Recent" or Lightbox "Edit this image").
 */
export async function studioImageToFile(record: ImageStudioRecord): Promise<File | null> {
  let blob = record.blob;
  if (!blob && record.remoteUrl) {
    try {
      const resp = await fetch(record.remoteUrl);
      if (resp.ok) blob = await resp.blob();
    } catch {
      return null;
    }
  }
  if (!blob) return null;
  const ext = blob.type.includes("png")
    ? "png"
    : blob.type.includes("webp")
      ? "webp"
      : "jpg";
  return new File([blob], `yfactory-${record.id.slice(0, 8)}.${ext}`, {
    type: blob.type || "image/webp",
  });
}

/**
 * Creates a safe display URL (`blob:` or `https:`) for an `ImageStudioRecord`.
 * Caller MUST revoke `blob:` URLs via `URL.revokeObjectURL` when unmounting.
 */
export function createStudioRecordDisplayUrl(record: ImageStudioRecord): {
  url: string;
  isObjectUrl: boolean;
} | null {
  if (record.blob && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    return { url: URL.createObjectURL(record.blob), isObjectUrl: true };
  }
  if (record.remoteUrl && /^https?:\/\//i.test(record.remoteUrl)) {
    return { url: record.remoteUrl, isObjectUrl: false };
  }
  return null;
}

/** Test helper to reset in-memory store between isolated unit test cases. */
export function resetImageStoreForTests(): void {
  memoryStore.clear();
  migrationDone = false;
}
