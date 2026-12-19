import { Capacitor, CapacitorHttp } from "@capacitor/core";
import {
  addBrowserVaultKey,
  deleteBrowserVaultKey,
  getDefaultBrowserKeySecret,
  listBrowserProviderKeys,
  updateBrowserVaultKey,
} from "@/lib/e2eeBrowserVault";
import { validateExternalUrl, ysearchHttpRequest } from "@/lib/ysearch/httpClient";
import type { YMotionMediaCandidate } from "./db";

export type YMotionStockByokProvider = "pexels" | "unsplash";

export type YMotionStockKeySummary = {
  provider: YMotionStockByokProvider;
  configured: boolean;
  keyId: string | null;
  maskedValue: string | null;
};

const STOCK_BYOK_META: Record<
  YMotionStockByokProvider,
  { label: string; vaultProviderId: string }
> = {
  pexels: {
    label: "Pexels",
    vaultProviderId: "ymotion-pexels",
  },
  unsplash: {
    label: "Unsplash",
    vaultProviderId: "ymotion-unsplash",
  },
};

const ALL_STOCK_BYOK_PROVIDERS: ReadonlyArray<YMotionStockByokProvider> = [
  "pexels",
  "unsplash",
];

const BLOCKED_MEDIA_EXTENSIONS = [
  ".svg",
  ".svgz",
  ".tif",
  ".tiff",
  ".pdf",
  ".djvu",
  ".ogv",
  ".webm",
  ".mp4",
  ".mov",
  ".avi",
  ".mkv",
];

const ALLOWED_DATA_IMAGE_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

const MAX_IMAGE_DATA_URL_BYTES = 4_500_000; // Guard low-RAM Android WebViews

/**
 * Strictly validates a remote media URL for YMotion.
 * Enforces `https:` only, blocks loopback/private/LAN IPs via `validateExternalUrl`,
 * and rejects vector/document/video file extensions.
 */
export function validateStrictHttpsMediaUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = validateExternalUrl(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol.toLowerCase() !== "https:") {
    return null;
  }

  const lowerPath = parsed.pathname.toLowerCase();
  if (BLOCKED_MEDIA_EXTENSIONS.some((ext) => lowerPath.endsWith(ext))) {
    return null;
  }

  return parsed.toString();
}

/**
 * Validates any image source before feeding it to HTML5 `<canvas>` or `<img>`.
 * Allows strictly validated `https:` URLs or safe raster `data:image/...;base64,` payloads.
 */
export function isSafeCanvasImageSource(src: string | undefined | null): boolean {
  if (!src || typeof src !== "string") return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (ALLOWED_DATA_IMAGE_RE.test(trimmed)) return true;
  return validateStrictHttpsMediaUrl(trimmed) !== null;
}

function stripHtmlTags(raw: string | undefined | null): string {
  if (!raw || typeof raw !== "string") return "";
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDedupUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = "";
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    return `${host}${parsed.pathname}${parsed.search}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function isNativeCapacitor(): boolean {
  try {
    return typeof Capacitor?.isNativePlatform === "function" && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/* ==================== OPTIONAL E2EE VAULT STOCK KEYS ==================== */

export async function listYMotionStockKeySummaries(): Promise<YMotionStockKeySummary[]> {
  const out: YMotionStockKeySummary[] = [];
  for (const provider of ALL_STOCK_BYOK_PROVIDERS) {
    const meta = STOCK_BYOK_META[provider];
    try {
      const keys = await listBrowserProviderKeys(meta.vaultProviderId);
      const primary = keys[0];
      out.push({
        provider,
        configured: Boolean(primary),
        keyId: primary?.id ?? null,
        maskedValue: primary?.maskedValue ?? null,
      });
    } catch {
      out.push({
        provider,
        configured: false,
        keyId: null,
        maskedValue: null,
      });
    }
  }
  return out;
}

export async function saveYMotionStockKey(
  provider: YMotionStockByokProvider,
  rawKey: string,
): Promise<{ keyId: string; maskedValue: string }> {
  const clean = rawKey.trim();
  if (!clean) {
    throw new Error("Enter a valid API key.");
  }
  const meta = STOCK_BYOK_META[provider];
  const existing = await listBrowserProviderKeys(meta.vaultProviderId);
  if (existing[0]) {
    const updated = await updateBrowserVaultKey(meta.vaultProviderId, existing[0].id, {
      value: clean,
      label: `YMotion ${meta.label}`,
      isDefault: true,
    });
    if (!updated) {
      throw new Error("Could not update existing vault key.");
    }
    return { keyId: updated.id, maskedValue: updated.maskedValue };
  }
  const created = await addBrowserVaultKey(meta.vaultProviderId, {
    label: `YMotion ${meta.label}`,
    value: clean,
    makeDefault: true,
  });
  return { keyId: created.id, maskedValue: created.maskedValue };
}

export async function clearYMotionStockKey(
  provider: YMotionStockByokProvider,
): Promise<void> {
  const meta = STOCK_BYOK_META[provider];
  const existing = await listBrowserProviderKeys(meta.vaultProviderId);
  for (const key of existing) {
    await deleteBrowserVaultKey(meta.vaultProviderId, key.id);
  }
}

export async function getActiveYMotionStockKeys(): Promise<
  Partial<Record<YMotionStockByokProvider, string>>
> {
  const result: Partial<Record<YMotionStockByokProvider, string>> = {};
  await Promise.all(
    ALL_STOCK_BYOK_PROVIDERS.map(async (provider) => {
      try {
        const secret = await getDefaultBrowserKeySecret(
          STOCK_BYOK_META[provider].vaultProviderId,
        );
        if (secret?.value) {
          result[provider] = secret.value;
        }
      } catch {
        // Locked vault or unauthenticated — free archive sources still work.
      }
    }),
  );
  return result;
}

/* ==================== FREE ZERO-KEY ARCHIVE SOURCES ==================== */

async function searchWikimediaCommons(
  query: string,
  limit: number,
  signal?: AbortSignal,
): Promise<YMotionMediaCandidate[]> {
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
    `&gsrnamespace=6&gsrlimit=${Math.max(4, limit * 2)}` +
    `&gsrsearch=${encodeURIComponent(query)}` +
    `&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=1280&format=json&origin=*`;

  const res = await ysearchHttpRequest(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    timeoutMs: 11_000,
    signal,
  });
  if (!res.ok) throw new Error(`Wikimedia HTTP ${res.status}`);

  const json = JSON.parse(res.text) as {
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          index?: number;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            mime?: string;
            extmetadata?: {
              Artist?: { value?: string };
              LicenseShortName?: { value?: string };
            };
          }>;
        }
      >;
    };
  };

  const pages = Object.values(json.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 999) - (b.index ?? 999),
  );
  const out: YMotionMediaCandidate[] = [];

  for (const page of pages) {
    if (out.length >= limit) break;
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const mime = (info.mime ?? "").toLowerCase();
    if (mime && mime !== "image/jpeg" && mime !== "image/png" && mime !== "image/webp") {
      continue;
    }

    const fullUrl = validateStrictHttpsMediaUrl(info.thumburl || info.url || "");
    const thumbUrl = validateStrictHttpsMediaUrl(info.thumburl || info.url || "");
    if (!fullUrl || !thumbUrl) continue;

    const rawTitle = (page.title ?? "").replace(/^File:/i, "").replace(/\.[^.]+$/, "").trim();
    const artist = stripHtmlTags(info.extmetadata?.Artist?.value);
    const license = stripHtmlTags(info.extmetadata?.LicenseShortName?.value);
    const creditParts = ["Wikimedia Commons"];
    if (artist) creditParts.push(artist.slice(0, 48));
    if (license) creditParts.push(license);

    out.push({
      url: fullUrl,
      thumbUrl,
      title: rawTitle.slice(0, 90) || query,
      source: "wikimedia",
      credit: creditParts.join(" · "),
    });
  }

  return out;
}

async function searchNasaImages(
  query: string,
  limit: number,
  signal?: AbortSignal,
): Promise<YMotionMediaCandidate[]> {
  const url =
    `https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}` +
    `&media_type=image&page_size=${Math.max(4, limit)}`;

  const res = await ysearchHttpRequest(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    timeoutMs: 11_000,
    signal,
  });
  if (!res.ok) throw new Error(`NASA HTTP ${res.status}`);

  const json = JSON.parse(res.text) as {
    collection?: {
      items?: Array<{
        data?: Array<{
          title?: string;
          center?: string;
          photographer?: string;
          nasa_id?: string;
        }>;
        links?: Array<{
          href?: string;
          rel?: string;
          render?: string;
        }>;
      }>;
    };
  };

  const out: YMotionMediaCandidate[] = [];
  for (const item of json.collection?.items ?? []) {
    if (out.length >= limit) break;
    const imgLink = item.links?.find(
      (l) => l.href && (l.render === "image" || l.rel === "preview"),
    );
    if (!imgLink?.href) continue;

    const upgraded = imgLink.href.trim().replace(/^http:\/\//i, "https://");
    const safeUrl = validateStrictHttpsMediaUrl(upgraded);
    if (!safeUrl) continue;

    const meta = item.data?.[0];
    const title = (meta?.title ?? "").trim().slice(0, 90) || query;
    const creditParts = ["NASA"];
    if (meta?.center) creditParts.push(meta.center);
    if (meta?.photographer) creditParts.push(meta.photographer.slice(0, 48));

    out.push({
      url: safeUrl,
      thumbUrl: safeUrl,
      title,
      source: "nasa",
      credit: creditParts.join(" · "),
    });
  }

  return out;
}

async function searchInternetArchive(
  query: string,
  limit: number,
  signal?: AbortSignal,
): Promise<YMotionMediaCandidate[]> {
  const safeQuery = query.replace(/[()"]/g, " ").trim();
  if (!safeQuery) return [];
  const url =
    `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`(${safeQuery}) AND mediatype:image`)}` +
    `&fl[]=identifier&fl[]=title&fl[]=creator&rows=${Math.max(4, limit)}&page=1&output=json`;

  const res = await ysearchHttpRequest(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    timeoutMs: 11_000,
    signal,
  });
  if (!res.ok) throw new Error(`Internet Archive HTTP ${res.status}`);

  const json = JSON.parse(res.text) as {
    response?: {
      docs?: Array<{
        identifier?: string;
        title?: string | string[];
        creator?: string | string[];
      }>;
    };
  };

  const out: YMotionMediaCandidate[] = [];
  for (const doc of json.response?.docs ?? []) {
    if (out.length >= limit) break;
    const id = typeof doc.identifier === "string" ? doc.identifier.trim() : "";
    if (!id) continue;
    const imgUrl = validateStrictHttpsMediaUrl(
      `https://archive.org/services/img/${encodeURIComponent(id)}`,
    );
    if (!imgUrl) continue;

    const rawTitle = Array.isArray(doc.title) ? doc.title[0] : doc.title;
    const rawCreator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
    const creditParts = ["Internet Archive"];
    if (typeof rawCreator === "string" && rawCreator.trim()) {
      creditParts.push(rawCreator.trim().slice(0, 48));
    }

    out.push({
      url: imgUrl,
      thumbUrl: imgUrl,
      title: (typeof rawTitle === "string" ? rawTitle.trim() : id).slice(0, 90),
      source: "archive",
      credit: creditParts.join(" · "),
    });
  }

  return out;
}

/* ==================== OPTIONAL BYOK STOCK SOURCES ==================== */

async function searchPexels(
  query: string,
  apiKey: string,
  limit: number,
  signal?: AbortSignal,
): Promise<YMotionMediaCandidate[]> {
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${Math.max(4, limit)}`;
  const res = await ysearchHttpRequest(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: apiKey,
    },
    timeoutMs: 11_000,
    signal,
  });
  if (!res.ok) throw new Error(`Pexels HTTP ${res.status}`);

  const json = JSON.parse(res.text) as {
    photos?: Array<{
      alt?: string;
      photographer?: string;
      src?: {
        large?: string;
        large2x?: string;
        medium?: string;
      };
    }>;
  };

  const out: YMotionMediaCandidate[] = [];
  for (const photo of json.photos ?? []) {
    if (out.length >= limit) break;
    const fullUrl = validateStrictHttpsMediaUrl(photo.src?.large2x || photo.src?.large || "");
    const thumbUrl = validateStrictHttpsMediaUrl(photo.src?.medium || photo.src?.large || "");
    if (!fullUrl || !thumbUrl) continue;
    out.push({
      url: fullUrl,
      thumbUrl,
      title: (photo.alt || query).slice(0, 90),
      source: "pexels",
      credit: photo.photographer ? `Pexels · ${photo.photographer}` : "Pexels",
    });
  }
  return out;
}

async function searchUnsplash(
  query: string,
  apiKey: string,
  limit: number,
  signal?: AbortSignal,
): Promise<YMotionMediaCandidate[]> {
  const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=${Math.max(4, limit)}`;
  const res = await ysearchHttpRequest(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Client-ID ${apiKey}`,
    },
    timeoutMs: 11_000,
    signal,
  });
  if (!res.ok) throw new Error(`Unsplash HTTP ${res.status}`);

  const json = JSON.parse(res.text) as {
    results?: Array<{
      alt_description?: string | null;
      description?: string | null;
      urls?: { regular?: string; small?: string };
      user?: { name?: string };
    }>;
  };

  const out: YMotionMediaCandidate[] = [];
  for (const item of json.results ?? []) {
    if (out.length >= limit) break;
    const fullUrl = validateStrictHttpsMediaUrl(item.urls?.regular || "");
    const thumbUrl = validateStrictHttpsMediaUrl(item.urls?.small || item.urls?.regular || "");
    if (!fullUrl || !thumbUrl) continue;
    out.push({
      url: fullUrl,
      thumbUrl,
      title: (item.alt_description || item.description || query).slice(0, 90),
      source: "unsplash",
      credit: item.user?.name ? `Unsplash · ${item.user.name}` : "Unsplash",
    });
  }
  return out;
}

/* ==================== PUBLIC SEARCH & SAFE DATA-URL LOADER ==================== */

export async function searchFreeSceneMedia(
  rawQuery: string,
  options?: {
    maxResults?: number;
    signal?: AbortSignal;
    includeByok?: boolean;
  },
): Promise<YMotionMediaCandidate[]> {
  const query = rawQuery.trim();
  if (!query) return [];
  const maxResults = Math.max(1, Math.min(12, options?.maxResults ?? 6));
  const perSource = Math.min(5, Math.max(3, Math.ceil(maxResults / 2)));

  const tasks: Array<Promise<YMotionMediaCandidate[]>> = [
    searchWikimediaCommons(query, perSource, options?.signal),
    searchNasaImages(query, perSource, options?.signal),
    searchInternetArchive(query, perSource, options?.signal),
  ];

  if (options?.includeByok !== false) {
    const keys = await getActiveYMotionStockKeys();
    if (keys.pexels) {
      tasks.unshift(searchPexels(query, keys.pexels, perSource, options?.signal));
    }
    if (keys.unsplash) {
      tasks.unshift(searchUnsplash(query, keys.unsplash, perSource, options?.signal));
    }
  }

  const settled = await Promise.allSettled(tasks);
  const buckets: YMotionMediaCandidate[][] = [];
  for (const entry of settled) {
    if (entry.status === "fulfilled" && entry.value.length > 0) {
      buckets.push(entry.value);
    }
  }

  // Round-robin interleave sources for visual variety and deduplicate URLs.
  const seen = new Set<string>();
  const combined: YMotionMediaCandidate[] = [];
  let round = 0;
  while (combined.length < maxResults) {
    let addedInRound = false;
    for (const bucket of buckets) {
      const candidate = bucket[round];
      if (!candidate) continue;
      addedInRound = true;
      const key = normalizeDedupUrl(candidate.url);
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(candidate);
      if (combined.length >= maxResults) break;
    }
    if (!addedInRound) break;
    round += 1;
  }

  return combined;
}

function getHeader(
  headers: Record<string, string> | undefined,
  target: string,
): string {
  if (!headers) return "";
  const lower = target.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return String(v ?? "");
  }
  return "";
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === "string" ? reader.result : null;
        if (res && ALLOWED_DATA_IMAGE_RE.test(res)) {
          resolve(res);
        } else {
          resolve(null);
        }
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Fetches an external HTTPS image as a base64 `data:image/...` URL so HTML5 Canvas
 * exports never fail with tainted-canvas SecurityErrors on Android WebView.
 */
export async function fetchImageAsDataUrl(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<string | null> {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (ALLOWED_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed;
  }

  const safeUrl = validateStrictHttpsMediaUrl(trimmed);
  if (!safeUrl || signal?.aborted) return null;

  if (isNativeCapacitor()) {
    try {
      const res = await CapacitorHttp.get({
        url: safeUrl,
        responseType: "blob",
        connectTimeout: 12_000,
        readTimeout: 15_000,
      });
      if (res.status < 200 || res.status >= 300 || typeof res.data !== "string") {
        return null;
      }
      const rawData = res.data.trim();
      if (ALLOWED_DATA_IMAGE_RE.test(rawData)) {
        return rawData.length <= MAX_IMAGE_DATA_URL_BYTES ? rawData : null;
      }
      const cleanMimeHeader = getHeader(res.headers, "content-type")
        .split(";")[0]
        .trim()
        .toLowerCase();
      const mime =
        cleanMimeHeader === "image/png" ||
        cleanMimeHeader === "image/jpeg" ||
        cleanMimeHeader === "image/jpg" ||
        cleanMimeHeader === "image/webp" ||
        cleanMimeHeader === "image/gif"
          ? cleanMimeHeader === "image/jpg"
            ? "image/jpeg"
            : cleanMimeHeader
          : "image/jpeg";
      const dataUrl = `data:${mime};base64,${rawData.replace(/\s+/g, "")}`;
      if (!ALLOWED_DATA_IMAGE_RE.test(dataUrl) || dataUrl.length > MAX_IMAGE_DATA_URL_BYTES) {
        return null;
      }
      return dataUrl;
    } catch {
      return null;
    }
  }

  // Web preview fallback via CORS fetch
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const res = await fetch(safeUrl, {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (blob.size <= 0 || blob.size > MAX_IMAGE_DATA_URL_BYTES) return null;
    return await blobToDataUrl(blob);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
