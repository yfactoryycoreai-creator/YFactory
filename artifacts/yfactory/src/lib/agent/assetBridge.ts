/**
 * Unified Lightweight Media Asset Bridge for YFactory Agent Pipelines.
 *
 * Canonical lightweight asset references (ZERO raw Base64 in LLM context or localStorage):
 * - `asset:img:<id>`                  -> Image saved in the Image tab / IndexedDB media store
 * - `story:<storyId>:cover`           -> Cover image (or first completed scene) of a My Stories entry
 * - `story:<storyId>:scene:<n>`       -> Specific scene image in My Stories (1-based: scene:1 = first scene)
 * - `chat:attachment:<index>`         -> User-attached image/video in the active chat (0-based)
 *
 * Mobile RAM protection:
 * - Stores newly generated image binary Blobs in IndexedDB (`yfactory_agent_media_v1`)
 *   compressed to WebP/JPEG at bounded dimensions (<= 1280px).
 * - Maintains a small LRU cache (max 12 decoded images) that closes evicted ImageBitmaps
 *   and revokes all temporary `blob:` object URLs cleanly on eviction, player unmount,
 *   or export completion.
 */

import { readGeneratedImageHistory } from "../generationStorage";
import { getStudioImageById } from "../imageStudio/imageStore";
import type { StoryAspectRatio, StoryImageRecord } from "../stories";

/* ==================== CANONICAL REF TYPES & PARSER ==================== */

export type ParsedAssetRef =
  | { kind: "image"; id: string; canonical: string }
  | { kind: "story-cover"; storyId: string; canonical: string }
  | { kind: "story-scene"; storyId: string; sceneNumber: number; canonical: string }
  | { kind: "chat-attachment"; index: number; canonical: string };

const ASSET_IMG_COLON_RE = /^asset:img:([A-Za-z0-9._-]{1,128})$/;
const ASSET_IMG_UNDERSCORE_RE = /^asset:img_([A-Za-z0-9._-]{1,128})$/;
const STORY_COVER_RE = /^story:([A-Za-z0-9._-]{1,128}):cover$/;
const STORY_SCENE_RE = /^story:([A-Za-z0-9._-]{1,128}):scene:(\d+)$/;
const CHAT_ATTACHMENT_RE = /^chat:attachment:(\d+)$/;

export function makeImageAssetRef(id: string): string {
  const clean = id.replace(/^asset:img[:_]/, "").trim();
  return `asset:img:${clean}`;
}

export function makeStoryCoverRef(storyId: string): string {
  return `story:${storyId.trim()}:cover`;
}

/**
 * Builds a canonical 1-based My Stories scene reference (`story:<storyId>:scene:<1..N>`).
 */
export function makeStorySceneRef(storyId: string, sceneNumber: number): string {
  const safeNum = Math.max(1, Math.floor(sceneNumber));
  return `story:${storyId.trim()}:scene:${safeNum}`;
}

export function makeChatAttachmentRef(index: number): string {
  const safeIdx = Math.max(0, Math.floor(index));
  return `chat:attachment:${safeIdx}`;
}

/**
 * Parses a canonical lightweight asset reference string.
 * Scene numbers in `story:<id>:scene:<n>` are strictly 1-based (`n >= 1`).
 */
export function parseAssetRef(raw: string): ParsedAssetRef | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const imgColon = ASSET_IMG_COLON_RE.exec(trimmed);
  if (imgColon && imgColon[1]) {
    const id = imgColon[1];
    return { kind: "image", id, canonical: `asset:img:${id}` };
  }

  const imgUnderscore = ASSET_IMG_UNDERSCORE_RE.exec(trimmed);
  if (imgUnderscore && imgUnderscore[1]) {
    const id = imgUnderscore[1];
    return { kind: "image", id, canonical: `asset:img:${id}` };
  }

  const storyCover = STORY_COVER_RE.exec(trimmed);
  if (storyCover && storyCover[1]) {
    const storyId = storyCover[1];
    return { kind: "story-cover", storyId, canonical: `story:${storyId}:cover` };
  }

  const storyScene = STORY_SCENE_RE.exec(trimmed);
  if (storyScene && storyScene[1] && storyScene[2]) {
    const storyId = storyScene[1];
    const sceneNumber = Number(storyScene[2]);
    if (!Number.isInteger(sceneNumber) || sceneNumber < 1 || sceneNumber > 1000) {
      return null;
    }
    return {
      kind: "story-scene",
      storyId,
      sceneNumber,
      canonical: `story:${storyId}:scene:${sceneNumber}`,
    };
  }

  const chatAtt = CHAT_ATTACHMENT_RE.exec(trimmed);
  if (chatAtt && chatAtt[1] !== undefined) {
    const index = Number(chatAtt[1]);
    if (!Number.isInteger(index) || index < 0 || index > 500) return null;
    return {
      kind: "chat-attachment",
      index,
      canonical: `chat:attachment:${index}`,
    };
  }

  return null;
}

export function isCanonicalAssetRef(raw: string): boolean {
  return parseAssetRef(raw) !== null;
}

/**
 * Validates that a resolved URL uses a safe media protocol (never javascript:/vbscript:/data:text/html).
 */
export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return true;
  if (/^blob:/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Strips any raw base64 data URI from strings intended for LLM context or localStorage.
 */
export function stripBase64DataUris(text: string): string {
  return text.replace(
    /data:(?:image|video|audio)\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]{32,}/g,
    "[media-asset-omitted]",
  );
}

/* ==================== INDEXEDDB MEDIA BLOB STORE ==================== */

export type StoredMediaAssetRecord = {
  id: string;
  ref: string;
  label: string;
  aspectRatio: StoryAspectRatio;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  provider?: string;
  prompt?: string;
  /** Optional remote HTTPS URL (e.g. Cloudinary) when available. */
  remoteUrl?: string;
  /** Binary blob stored in IndexedDB (never serialized to localStorage or LLM). */
  blob?: Blob;
  /** Optional fallback data URL used only in memory when Blob isn't provided. */
  dataUrl?: string;
  createdAt: number;
};

const IDB_NAME = "yfactory_agent_media_v1";
const IDB_VERSION = 1;
const IDB_STORE = "assets";
const MAX_STORED_ASSETS = 80;
export const DEFAULT_MAX_DRAWABLE_EDGE_PX = 1280;
export const DEFAULT_LRU_MAX_ENTRIES = 12;

/** In-memory mirror & fallback for Node/test environments or restricted browsers. */
const memoryAssetStore = new Map<string, StoredMediaAssetRecord>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

function openMediaDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          const store = db.createObjectStore(IDB_STORE, { keyPath: "id" });
          store.createIndex("createdAt", "createdAt", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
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

async function compressBlobForStorage(
  blob: Blob,
  maxEdge = DEFAULT_MAX_DRAWABLE_EDGE_PX,
  quality = 0.84,
): Promise<{ blob: Blob; width?: number; height?: number }> {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return { blob };
  }

  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;
  try {
    let source: CanvasImageSource;
    let srcW: number;
    let srcH: number;

    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(blob);
      source = bitmap;
      srcW = bitmap.width;
      srcH = bitmap.height;
    } else {
      objectUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.src = objectUrl;
      await img.decode();
      source = img;
      srcW = img.naturalWidth;
      srcH = img.naturalHeight;
    }

    if (!srcW || !srcH) return { blob };

    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { blob, width: srcW, height: srcH };

    ctx.drawImage(source, 0, 0, targetW, targetH);

    // Prefer WebP for smaller IndexedDB footprint, fallback to JPEG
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
    return { blob, width: targetW, height: targetH };
  } catch {
    return { blob };
  } finally {
    bitmap?.close();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export type SaveAssetInput = {
  id?: string;
  label?: string;
  aspectRatio?: StoryAspectRatio;
  provider?: string;
  prompt?: string;
  /** Either a Blob, a data:image/* URL, or an https:// URL. */
  source: Blob | string;
};

export function createAssetId(prefix = "img"): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

/**
 * Persists a generated or imported image into the IndexedDB media store
 * (compressed WebP/JPEG Blob) and returns its canonical `asset:img:<id>` handle.
 */
export async function saveMediaAsset(
  input: SaveAssetInput,
): Promise<StoredMediaAssetRecord> {
  const id = (input.id?.trim() || createAssetId("img")).replace(/[^A-Za-z0-9._-]/g, "_");
  const ref = makeImageAssetRef(id);
  const aspectRatio: StoryAspectRatio = input.aspectRatio ?? "9:16";
  const label = input.label?.trim() || id;

  let blob: Blob | undefined;
  let remoteUrl: string | undefined;
  let dataUrl: string | undefined;
  let width: number | undefined;
  let height: number | undefined;

  if (input.source instanceof Blob) {
    const compressed = await compressBlobForStorage(input.source);
    blob = compressed.blob;
    width = compressed.width;
    height = compressed.height;
  } else if (typeof input.source === "string") {
    const trimmed = input.source.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      remoteUrl = trimmed;
    } else if (/^data:image\//i.test(trimmed)) {
      const converted = dataUrlToBlob(trimmed);
      if (converted) {
        const compressed = await compressBlobForStorage(converted);
        blob = compressed.blob;
        width = compressed.width;
        height = compressed.height;
      } else {
        dataUrl = trimmed;
      }
    }
  }

  const record: StoredMediaAssetRecord = {
    id,
    ref,
    label,
    aspectRatio,
    mimeType: blob?.type || "image/jpeg",
    sizeBytes: blob?.size ?? (dataUrl ? dataUrl.length : 0),
    width,
    height,
    provider: input.provider,
    prompt: input.prompt ? stripBase64DataUris(input.prompt).slice(0, 500) : undefined,
    remoteUrl,
    blob,
    dataUrl: blob ? undefined : dataUrl,
    createdAt: Date.now(),
  };

  memoryAssetStore.set(id, record);
  if (memoryAssetStore.size > MAX_STORED_ASSETS) {
    const oldestKey = memoryAssetStore.keys().next().value;
    if (oldestKey) memoryAssetStore.delete(oldestKey);
  }

  const db = await openMediaDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Memory store still holds the asset cleanly
    } finally {
      db.close();
    }
  }

  return record;
}

export async function getMediaAssetRecord(
  idOrRef: string,
): Promise<StoredMediaAssetRecord | null> {
  const parsed = parseAssetRef(idOrRef);
  const id = parsed?.kind === "image" ? parsed.id : idOrRef.trim();
  if (!id) return null;

  const mem = memoryAssetStore.get(id);
  if (mem) return mem;

  const db = await openMediaDb();
  if (db) {
    try {
      const found = await new Promise<StoredMediaAssetRecord | null>((resolve) => {
        const tx = db.transaction(IDB_STORE, "readonly");
        const req = tx.objectStore(IDB_STORE).get(id);
        req.onsuccess = () => resolve((req.result as StoredMediaAssetRecord | undefined) ?? null);
        req.onerror = () => resolve(null);
      });
      if (found) {
        memoryAssetStore.set(id, found);
        return found;
      }
    } catch {
      // fall through to legacy history
    } finally {
      db.close();
    }
  }

  // Check persistent Image Studio IndexedDB store
  try {
    const studioRec = await getStudioImageById(id);
    if (studioRec && (studioRec.blob || (studioRec.remoteUrl && isSafeMediaUrl(studioRec.remoteUrl)))) {
      const normalizedRatio: StoryAspectRatio =
        studioRec.aspectRatio === "16:9" || studioRec.aspectRatio === "9:16"
          ? studioRec.aspectRatio
          : "1:1";
      const mapped: StoredMediaAssetRecord = {
        id: studioRec.id,
        ref: makeImageAssetRef(studioRec.id),
        label: studioRec.prompt.slice(0, 60) || studioRec.id,
        aspectRatio: normalizedRatio,
        mimeType: studioRec.mimeType || "image/webp",
        sizeBytes: studioRec.sizeBytes || studioRec.blob?.size || 0,
        width: studioRec.width,
        height: studioRec.height,
        provider: studioRec.modelId,
        prompt: studioRec.prompt,
        remoteUrl: studioRec.remoteUrl,
        blob: studioRec.blob,
        createdAt: studioRec.createdAt,
      };
      memoryAssetStore.set(id, mapped);
      return mapped;
    }
  } catch {
    // fall through to legacy history
  }

  // Backward compatibility: look up legacy Image tab history by id
  try {
    const legacy = readGeneratedImageHistory();
    const hit = legacy.find((item) => item.id === id);
    if (hit && isSafeMediaUrl(hit.imageData)) {
      const legacyBlob = hit.imageData.startsWith("data:")
        ? dataUrlToBlob(hit.imageData) ?? undefined
        : undefined;
      return {
        id: hit.id,
        ref: makeImageAssetRef(hit.id),
        label: hit.prompt.slice(0, 60) || hit.id,
        aspectRatio: "1:1",
        mimeType: legacyBlob?.type || "image/jpeg",
        sizeBytes: legacyBlob?.size ?? 0,
        provider: hit.provider,
        prompt: hit.prompt,
        remoteUrl: hit.imageData.startsWith("http") ? hit.imageData : undefined,
        blob: legacyBlob,
        dataUrl: legacyBlob ? undefined : hit.imageData,
        createdAt: hit.createdAt,
      };
    }
  } catch {
    // ignore storage errors
  }

  return null;
}

/* ==================== STORY & CHAT RUNTIME REGISTRIES ==================== */

export type StorySceneAssetEntry = {
  sceneNumber: number; // 1-based
  url?: string;
  blob?: Blob;
  status?: StoryImageRecord["status"];
  narration?: string;
  motionPrompt?: string;
  prompt?: string;
};

export type StoryAssetSnapshot = {
  storyId: string;
  storyName?: string;
  coverUrl?: string;
  coverBlob?: Blob;
  scenes: StorySceneAssetEntry[];
};

export type AssetResolveContext = {
  /** Direct chat attachments indexed 0..N. */
  chatAttachments?: Array<{ url?: string; blob?: Blob; label?: string }>;
  /** Optional story snapshots keyed by storyId. */
  storiesById?: Record<string, StoryAssetSnapshot>;
  /** Optional fallback fetcher for Firestore stories when not in memory cache. */
  fetchStorySnapshot?: (storyId: string) => Promise<StoryAssetSnapshot | null>;
};

const runtimeStorySnapshots = new Map<string, StoryAssetSnapshot>();
let globalStoryFetcher: ((storyId: string) => Promise<StoryAssetSnapshot | null>) | null = null;

/**
 * Registers or updates a story's scene URLs/Blobs in memory so Code Video and Video Edit
 * can immediately resolve `story:<id>:scene:<n>` and `story:<id>:cover` without extra network calls.
 */
export function registerStoryAssetSnapshot(snapshot: StoryAssetSnapshot): void {
  runtimeStorySnapshots.set(snapshot.storyId, snapshot);
}

export function registerStoryImagesForBridge(
  storyId: string,
  images: StoryImageRecord[],
  storyName?: string,
): void {
  const ordered = [...images].sort(
    (a, b) => (a.sequence ?? a.index ?? 0) - (b.sequence ?? b.index ?? 0),
  );
  const scenes: StorySceneAssetEntry[] = ordered.map((img, idx) => ({
    sceneNumber: img.sequence ?? img.index ?? idx + 1,
    url: img.imageUrl || img.url || undefined,
    status: img.status,
    narration: img.narration,
    motionPrompt: img.motionPrompt,
    prompt: img.scenePrompt || img.prompt,
  }));
  const firstDone = scenes.find((s) => s.url && s.status !== "failed");
  registerStoryAssetSnapshot({
    storyId,
    storyName,
    coverUrl: firstDone?.url,
    scenes,
  });
}

export function setGlobalStorySnapshotFetcher(
  fetcher: ((storyId: string) => Promise<StoryAssetSnapshot | null>) | null,
): void {
  globalStoryFetcher = fetcher;
}

/* ==================== BOUNDED LRU DRAWABLE CACHE & OBJECT URL SCOPE ==================== */

export type DrawableAsset = {
  ref: string;
  drawable: HTMLImageElement | ImageBitmap;
  width: number;
  height: number;
};

type LruEntry = {
  key: string;
  drawable: HTMLImageElement | ImageBitmap;
  width: number;
  height: number;
  objectUrl?: string;
};

export type AssetBridgeHooks = {
  /** Custom decoder hook (mainly for Node unit tests without DOM Image/createImageBitmap). */
  decodeSource?: (source: {
    ref: string;
    blob?: Blob;
    url?: string;
    maxDimension: number;
  }) => Promise<{ drawable: HTMLImageElement | ImageBitmap; width: number; height: number } | null>;
  createObjectURL?: (blob: Blob) => string;
  revokeObjectURL?: (url: string) => void;
};

let lruMaxEntries = DEFAULT_LRU_MAX_ENTRIES;
const lruCache = new Map<string, LruEntry>();
const activeObjectUrls = new Set<string>();
let bridgeHooks: AssetBridgeHooks = {};

function createObjUrl(blob: Blob): string {
  const fn =
    bridgeHooks.createObjectURL ??
    (typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? (b: Blob) => URL.createObjectURL(b)
      : null);
  if (!fn) return "";
  const url = fn(blob);
  if (url) activeObjectUrls.add(url);
  return url;
}

function revokeObjUrl(url: string | undefined): void {
  if (!url) return;
  activeObjectUrls.delete(url);
  const fn =
    bridgeHooks.revokeObjectURL ??
    (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function"
      ? (u: string) => URL.revokeObjectURL(u)
      : null);
  if (!fn) return;
  try {
    fn(url);
  } catch {
    // ignore revoke errors
  }
}

function disposeLruEntry(entry: LruEntry): void {
  if (
    typeof ImageBitmap !== "undefined" &&
    entry.drawable instanceof ImageBitmap &&
    typeof entry.drawable.close === "function"
  ) {
    try {
      entry.drawable.close();
    } catch {
      // ignore close errors
    }
  } else if (
    entry.drawable &&
    typeof (entry.drawable as { close?: () => void }).close === "function"
  ) {
    try {
      (entry.drawable as { close: () => void }).close();
    } catch {
      // ignore
    }
  }
  if (entry.objectUrl) {
    revokeObjUrl(entry.objectUrl);
  }
}

function touchLru(key: string, entry: LruEntry): void {
  lruCache.delete(key);
  lruCache.set(key, entry);
  while (lruCache.size > lruMaxEntries) {
    const oldestKey = lruCache.keys().next().value;
    if (!oldestKey) break;
    const evicted = lruCache.get(oldestKey);
    lruCache.delete(oldestKey);
    if (evicted) disposeLruEntry(evicted);
  }
}

export function getAssetBridgeStats(): {
  lruSize: number;
  maxLruSize: number;
  activeObjectUrlCount: number;
  memoryAssetCount: number;
} {
  return {
    lruSize: lruCache.size,
    maxLruSize: lruMaxEntries,
    activeObjectUrlCount: activeObjectUrls.size,
    memoryAssetCount: memoryAssetStore.size,
  };
}

/**
 * Evicts all cached drawables and revokes all tracked Blob object URLs.
 */
export function clearAssetDrawableCache(): void {
  for (const entry of lruCache.values()) {
    disposeLruEntry(entry);
  }
  lruCache.clear();
  for (const url of Array.from(activeObjectUrls)) {
    revokeObjUrl(url);
  }
  activeObjectUrls.clear();
}

/**
 * Test & configuration helper for tuning LRU capacity or injecting custom decoders.
 */
export function configureAssetBridge(options: {
  maxLruEntries?: number;
  hooks?: AssetBridgeHooks;
  resetStores?: boolean;
}): void {
  if (typeof options.maxLruEntries === "number" && options.maxLruEntries >= 1) {
    lruMaxEntries = Math.floor(options.maxLruEntries);
  }
  if (options.hooks !== undefined) {
    bridgeHooks = options.hooks;
  }
  if (options.resetStores) {
    clearAssetDrawableCache();
    memoryAssetStore.clear();
    runtimeStorySnapshots.clear();
    globalStoryFetcher = null;
  }
}

/**
 * Tracks temporary object URLs for a single player mount or video export run,
 * guaranteeing clean revocation on unmount or export completion.
 */
export type AssetUrlScope = {
  createUrl: (blob: Blob) => string;
  dispose: () => void;
  size: () => number;
};

export function createAssetUrlScope(): AssetUrlScope {
  const urls = new Set<string>();
  return {
    createUrl(blob: Blob): string {
      const url = createObjUrl(blob);
      if (url) urls.add(url);
      return url;
    },
    dispose(): void {
      for (const url of urls) {
        revokeObjUrl(url);
      }
      urls.clear();
    },
    size(): number {
      return urls.size;
    },
  };
}

/* ==================== RESOLUTION CORE ==================== */

async function resolveRawAssetSource(
  ref: string,
  context?: AssetResolveContext,
): Promise<{ blob?: Blob; url?: string; canonicalKey: string } | null> {
  const parsed = parseAssetRef(ref);
  if (!parsed) {
    if (isSafeMediaUrl(ref)) {
      return { url: ref.trim(), canonicalKey: ref.trim() };
    }
    return null;
  }

  if (parsed.kind === "image") {
    const rec = await getMediaAssetRecord(parsed.id);
    if (!rec) return null;
    if (rec.blob) return { blob: rec.blob, canonicalKey: parsed.canonical };
    if (rec.remoteUrl && isSafeMediaUrl(rec.remoteUrl)) {
      return { url: rec.remoteUrl, canonicalKey: parsed.canonical };
    }
    if (rec.dataUrl && isSafeMediaUrl(rec.dataUrl)) {
      return { url: rec.dataUrl, canonicalKey: parsed.canonical };
    }
    return null;
  }

  if (parsed.kind === "chat-attachment") {
    const att = context?.chatAttachments?.[parsed.index];
    if (!att) return null;
    if (att.blob) return { blob: att.blob, canonicalKey: parsed.canonical };
    if (att.url && isSafeMediaUrl(att.url)) {
      return { url: att.url, canonicalKey: parsed.canonical };
    }
    return null;
  }

  // Story cover or scene
  let snapshot: StoryAssetSnapshot | null =
    context?.storiesById?.[parsed.storyId] ??
    runtimeStorySnapshots.get(parsed.storyId) ??
    null;

  if (!snapshot) {
    const fetcher = context?.fetchStorySnapshot ?? globalStoryFetcher;
    if (fetcher) {
      snapshot = await fetcher(parsed.storyId).catch(() => null);
      if (snapshot) {
        runtimeStorySnapshots.set(parsed.storyId, snapshot);
      }
    }
  }

  if (!snapshot) return null;

  if (parsed.kind === "story-cover") {
    if (snapshot.coverBlob) {
      return { blob: snapshot.coverBlob, canonicalKey: parsed.canonical };
    }
    if (snapshot.coverUrl && isSafeMediaUrl(snapshot.coverUrl)) {
      return { url: snapshot.coverUrl, canonicalKey: parsed.canonical };
    }
    const first = snapshot.scenes.find((s) => s.blob || (s.url && isSafeMediaUrl(s.url)));
    if (!first) return null;
    return {
      blob: first.blob,
      url: first.url,
      canonicalKey: parsed.canonical,
    };
  }

  // story-scene (1-based)
  const hit =
    snapshot.scenes.find((s) => s.sceneNumber === parsed.sceneNumber) ??
    snapshot.scenes[parsed.sceneNumber - 1];
  if (!hit) return null;
  if (hit.blob) return { blob: hit.blob, canonicalKey: parsed.canonical };
  if (hit.url && isSafeMediaUrl(hit.url)) {
    return { url: hit.url, canonicalKey: parsed.canonical };
  }
  return null;
}

function loadHtmlImage(url: string, timeoutMs = 8000): Promise<HTMLImageElement | null> {
  if (typeof Image === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (!url.startsWith("data:") && !url.startsWith("blob:")) {
      img.crossOrigin = "anonymous";
    }
    img.decoding = "async";
    const timer =
      typeof setTimeout === "function"
        ? setTimeout(() => resolve(null), timeoutMs)
        : null;
    img.onload = () => {
      if (timer !== null) clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      if (timer !== null) clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function downscaleToBoundedDrawable(
  source: HTMLImageElement | ImageBitmap,
  srcW: number,
  srcH: number,
  maxDimension: number,
): Promise<{ drawable: HTMLImageElement | ImageBitmap; width: number; height: number }> {
  if (srcW <= maxDimension && srcH <= maxDimension) {
    return { drawable: source, width: srcW, height: srcH };
  }
  const scale = maxDimension / Math.max(srcW, srcH);
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  if (typeof document !== "undefined") {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(source, 0, 0, targetW, targetH);
        if (typeof createImageBitmap === "function") {
          const resized = await createImageBitmap(canvas);
          if (
            typeof ImageBitmap !== "undefined" &&
            source instanceof ImageBitmap &&
            typeof source.close === "function"
          ) {
            source.close();
          }
          return { drawable: resized, width: targetW, height: targetH };
        }
      }
    } catch {
      // Fall back to original source if offscreen resize fails
    }
  }
  return { drawable: source, width: srcW, height: srcH };
}

export type ResolveDrawableOptions = {
  maxDimension?: number;
  context?: AssetResolveContext;
  urlScope?: AssetUrlScope;
  bypassCache?: boolean;
};

/**
 * Resolves any canonical asset reference (`asset:img:<id>`, `story:<id>:scene:<n>`,
 * `story:<id>:cover`, `chat:attachment:<n>`) or safe media URL into a bounded,
 * canvas-ready drawable (`HTMLImageElement | ImageBitmap`) backed by an LRU cache.
 */
export async function resolveAssetToDrawable(
  ref: string,
  options: ResolveDrawableOptions = {},
): Promise<DrawableAsset | null> {
  const maxDimension = Math.max(
    128,
    Math.min(2048, Math.round(options.maxDimension ?? DEFAULT_MAX_DRAWABLE_EDGE_PX)),
  );
  const raw = await resolveRawAssetSource(ref, options.context);
  if (!raw) return null;

  const cacheKey = `${raw.canonicalKey}@${maxDimension}`;
  if (!options.bypassCache) {
    const cached = lruCache.get(cacheKey);
    if (cached) {
      touchLru(cacheKey, cached);
      return {
        ref: raw.canonicalKey,
        drawable: cached.drawable,
        width: cached.width,
        height: cached.height,
      };
    }
  }

  let temporaryObjectUrl: string | undefined;

  if (bridgeHooks.decodeSource) {
    if (raw.blob && !raw.url) {
      temporaryObjectUrl = options.urlScope
        ? options.urlScope.createUrl(raw.blob)
        : createObjUrl(raw.blob);
    }
    const decoded = await bridgeHooks.decodeSource({
      ref: raw.canonicalKey,
      blob: raw.blob,
      url: raw.url ?? temporaryObjectUrl,
      maxDimension,
    });
    if (!decoded) {
      if (temporaryObjectUrl && !options.urlScope) revokeObjUrl(temporaryObjectUrl);
      return null;
    }
    const entry: LruEntry = {
      key: cacheKey,
      drawable: decoded.drawable,
      width: decoded.width,
      height: decoded.height,
      objectUrl: options.urlScope ? undefined : temporaryObjectUrl,
    };
    if (!options.bypassCache) {
      touchLru(cacheKey, entry);
    }
    return {
      ref: raw.canonicalKey,
      drawable: decoded.drawable,
      width: decoded.width,
      height: decoded.height,
    };
  }

  // Browser path: prefer createImageBitmap for Blob (zero temporary object URL needed)
  if (raw.blob) {
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(raw.blob);
        const bounded = await downscaleToBoundedDrawable(
          bitmap,
          bitmap.width,
          bitmap.height,
          maxDimension,
        );
        const entry: LruEntry = {
          key: cacheKey,
          drawable: bounded.drawable,
          width: bounded.width,
          height: bounded.height,
        };
        if (!options.bypassCache) touchLru(cacheKey, entry);
        return {
          ref: raw.canonicalKey,
          drawable: bounded.drawable,
          width: bounded.width,
          height: bounded.height,
        };
      } catch {
        // Fallback to object URL + HTMLImageElement below
      }
    }

    temporaryObjectUrl = options.urlScope
      ? options.urlScope.createUrl(raw.blob)
      : createObjUrl(raw.blob);
    if (!temporaryObjectUrl) return null;
    const img = await loadHtmlImage(temporaryObjectUrl);
    if (!img) {
      if (!options.urlScope) revokeObjUrl(temporaryObjectUrl);
      return null;
    }
    const bounded = await downscaleToBoundedDrawable(
      img,
      img.naturalWidth || img.width || 1,
      img.naturalHeight || img.height || 1,
      maxDimension,
    );
    const entry: LruEntry = {
      key: cacheKey,
      drawable: bounded.drawable,
      width: bounded.width,
      height: bounded.height,
      objectUrl: options.urlScope ? undefined : temporaryObjectUrl,
    };
    if (!options.bypassCache) touchLru(cacheKey, entry);
    return {
      ref: raw.canonicalKey,
      drawable: bounded.drawable,
      width: bounded.width,
      height: bounded.height,
    };
  }

  if (raw.url) {
    const img = await loadHtmlImage(raw.url);
    if (!img) return null;
    const bounded = await downscaleToBoundedDrawable(
      img,
      img.naturalWidth || img.width || 1,
      img.naturalHeight || img.height || 1,
      maxDimension,
    );
    const entry: LruEntry = {
      key: cacheKey,
      drawable: bounded.drawable,
      width: bounded.width,
      height: bounded.height,
    };
    if (!options.bypassCache) touchLru(cacheKey, entry);
    return {
      ref: raw.canonicalKey,
      drawable: bounded.drawable,
      width: bounded.width,
      height: bounded.height,
    };
  }

  return null;
}

/**
 * Resolves an asset ref to a usable URL (creating a scoped Blob object URL if stored as Blob).
 */
export async function resolveAssetToUrl(
  ref: string,
  options: { context?: AssetResolveContext; urlScope?: AssetUrlScope } = {},
): Promise<{ url: string; isObjectUrl: boolean } | null> {
  const raw = await resolveRawAssetSource(ref, options.context);
  if (!raw) return null;
  if (raw.blob) {
    const url = options.urlScope
      ? options.urlScope.createUrl(raw.blob)
      : createObjUrl(raw.blob);
    return url ? { url, isObjectUrl: true } : null;
  }
  if (raw.url) {
    return { url: raw.url, isObjectUrl: false };
  }
  return null;
}
