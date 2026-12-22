/**
 * Lightweight in-memory performance caches, persistent search mode storage,
 * and session-only active conversation tracking (resets cleanly on cold boot).
 */

export type PersistedSearchMode = "off" | "web" | "deep";

export const SEARCH_MODE_STORAGE_KEY = "yfactory_search_mode:v1";

const lsReadCache = new Map<string, string | null>();
let cachedSearchMode: PersistedSearchMode | null = null;
let sessionActiveConvId: string | null = null;

function isValidSearchMode(value: unknown): value is PersistedSearchMode {
  return value === "off" || value === "web" || value === "deep";
}

export function readLocalStorageCached(key: string): string | null {
  if (lsReadCache.has(key)) {
    return lsReadCache.get(key) ?? null;
  }
  try {
    const val = window.localStorage.getItem(key);
    lsReadCache.set(key, val);
    return val;
  } catch {
    return null;
  }
}

export function writeLocalStorageCached(key: string, value: string): void {
  lsReadCache.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Keep value in memory cache when storage is unavailable or full.
  }
}

export function removeLocalStorageCached(key: string): void {
  lsReadCache.set(key, null);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

export function loadPersistedSearchMode(
  fallback: PersistedSearchMode = "off",
): PersistedSearchMode {
  if (cachedSearchMode !== null) return cachedSearchMode;
  try {
    const raw = window.localStorage.getItem(SEARCH_MODE_STORAGE_KEY);
    if (isValidSearchMode(raw)) {
      cachedSearchMode = raw;
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  cachedSearchMode = isValidSearchMode(fallback) ? fallback : "off";
  return cachedSearchMode;
}

export function savePersistedSearchMode(mode: PersistedSearchMode): void {
  if (!isValidSearchMode(mode)) return;
  cachedSearchMode = mode;
  writeLocalStorageCached(SEARCH_MODE_STORAGE_KEY, mode);
}

/**
 * Tracks the currently open conversation purely in JS memory so returning from
 * sub-routes (e.g. /settings, Skills, Provider Center) restores the exact chat,
 * while a cold app launch starts cleanly on a fresh New Chat.
 */
export function getSessionActiveConvId(): string | null {
  return sessionActiveConvId;
}

export function setSessionActiveConvId(convId: string | null): void {
  sessionActiveConvId = convId && convId.trim() ? convId : null;
}

export class LruCache<K, V> {
  private readonly maxSize: number;
  private readonly map = new Map<K, V>();

  constructor(maxSize = 10) {
    this.maxSize = Math.max(1, maxSize);
  }

  get(key: K): V | undefined {
    const entry = this.map.get(key);
    if (entry === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, entry);
    return entry;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxSize) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, value);
  }

  delete(key: K): void {
    this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }
}

export function scheduleIdleWork(task: () => void, timeoutMs = 1500): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof win.requestIdleCallback === "function") {
    const id = win.requestIdleCallback(task, { timeout: timeoutMs });
    return () => win.cancelIdleCallback?.(id);
  }
  const timer = window.setTimeout(task, Math.min(250, timeoutMs));
  return () => window.clearTimeout(timer);
}
