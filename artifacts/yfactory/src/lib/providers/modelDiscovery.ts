import {
  decodeGatewayVaultSecret,
  getCustomGatewayByProviderId,
  listCustomGateways,
  toCustomGatewayProviderId,
  type CustomGatewayProtocol,
} from "./customGateways.ts";

export type DiscoveredModelSource = "live" | "catalog" | "manual";

export type DiscoveredModelMetadata = {
  id: string;
  label: string;
  providerId: string;
  supportsVision: boolean;
  supportsTools: boolean;
  supportsReasoning?: boolean;
  pricingTier?: "free" | "paid" | "unknown";
  contextWindow?: number;
  source: DiscoveredModelSource;
  discoveredAt: number;
};

export type ModelSyncResult = {
  providerId: string;
  models: DiscoveredModelMetadata[];
  source: "live" | "cache";
  httpStatus?: number;
  error?: string;
  syncedAt: number;
};

export type RemoteCatalogEntry = {
  id: string;
  label?: string;
  providerId?: string;
  contextWindow?: number;
  supportsVision?: boolean;
  supportsTools?: boolean;
  supportsReasoning?: boolean;
  pricingTier?: "free" | "paid" | "unknown";
};

export const MODELS_DISCOVERY_UPDATED_EVENT = "yfactory:models-discovery-updated";
export const DISCOVERY_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const REMOTE_CATALOG_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const DEFAULT_REMOTE_CATALOG_URL =
  "https://raw.githubusercontent.com/yfactoryycoreai-creator/YFactory/main/artifacts/yfactory/public/models-catalog.json";

const DISCOVERED_MODELS_STORAGE_KEY = "yfactory.discovered_models.v1";
const MANUAL_MODELS_STORAGE_KEY = "yfactory.manual_models.v1";
const REMOTE_CATALOG_URL_KEY = "yfactory.remote_catalog_url.v1";
const REMOTE_CATALOG_CACHE_KEY = "yfactory.remote_catalog_cache.v1";

type CachedProviderModels = {
  syncedAt: number;
  models: DiscoveredModelMetadata[];
};

type CachedRemoteCatalog = {
  fetchedAt: number;
  url: string;
  entries: RemoteCatalogEntry[];
};

function canUseStorage(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage !== null;
  } catch {
    return false;
  }
}

function notifyDiscoveryUpdated(providerId?: string): void {
  try {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(
        new CustomEvent(MODELS_DISCOVERY_UPDATED_EVENT, {
          detail: providerId ? { providerId } : undefined,
        }),
      );
    }
  } catch {
    // non-browser context
  }
}

function readJsonStorage<T>(key: string, fallback: T): T {
  if (!canUseStorage()) return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function isZeroPrice(val: unknown): boolean {
  if (val === 0 || val === "0") return true;
  if (typeof val === "string") {
    const num = Number(val);
    return Number.isFinite(num) && num === 0;
  }
  return false;
}

export function inferModelCapabilities(
  modelId: string,
  rawEntry?: Record<string, unknown>,
): {
  supportsVision: boolean;
  supportsTools: boolean;
  supportsReasoning: boolean;
} {
  const id = modelId.toLowerCase();
  const modalityStr =
    typeof rawEntry?.architecture === "object" && rawEntry.architecture !== null
      ? JSON.stringify(rawEntry.architecture).toLowerCase()
      : "";

  const supportsVision =
    modalityStr.includes("image") ||
    /(?:vision|vl\b|vl-|gpt-4o|gpt-4\.1|gpt-5|claude-3|claude-4|gemini-1\.5|gemini-2|gemini-3|pixtral|llava|qwen.*vl|llama-3\.2-.*-vision|grok-2-vision|grok-4|o4-mini)/.test(
      id,
    );

  const supportsReasoning =
    /(?:reasoner|thinking|\br1\b|\bo1\b|\bo3\b|\bo4\b|deepseek-r|qwq|magistral|gemini-2\.5-pro|gemini-2\.5-flash|claude-3-7|claude-4)/.test(
      id,
    );

  const supportedParams = Array.isArray(rawEntry?.supported_parameters)
    ? (rawEntry.supported_parameters as unknown[]).map((p) => String(p).toLowerCase())
    : [];

  const definitelyNoTools = /(?:embedding|whisper|tts|dall-e|moderation|rerank|babbage|davinci)/.test(id);
  const supportsTools =
    !definitelyNoTools &&
    (supportedParams.includes("tools") ||
      supportedParams.includes("tool_choice") ||
      /(?:gpt-4|gpt-3\.5|gpt-5|o1|o3|o4|claude-|gemini-|mistral|llama-3|llama-4|qwen|deepseek-chat|deepseek-v3|command-r|grok-)/.test(
        id,
      ));

  return { supportsVision, supportsTools, supportsReasoning };
}

async function fetchJsonCorsFree(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 10_000,
): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  // Prefer native CapacitorHttp on Android APK to bypass browser CORS restrictions.
  try {
    const capMod = await import("@capacitor/core");
    if (
      capMod?.Capacitor &&
      typeof capMod.Capacitor.isNativePlatform === "function" &&
      capMod.Capacitor.isNativePlatform() &&
      capMod.CapacitorHttp
    ) {
      const nativeRes = await capMod.CapacitorHttp.request({
        url,
        method: "GET",
        headers,
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
        responseType: "text",
      });
      const status = typeof nativeRes.status === "number" ? nativeRes.status : 0;
      const rawData = nativeRes.data;
      let parsed: unknown = rawData;
      if (typeof rawData === "string") {
        try {
          parsed = JSON.parse(rawData);
        } catch {
          parsed = null;
        }
      }
      return {
        ok: status >= 200 && status < 300,
        status,
        data: parsed,
      };
    }
  } catch {
    // Fall through to standard fetch on web/Node.
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: "GET",
      headers,
      signal: controller.signal,
    });
    const text = await resp.text().catch(() => "");
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    return { ok: resp.ok, status: resp.status, data: parsed };
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === "AbortError";
    return {
      ok: false,
      status: 0,
      data: null,
      error: isTimeout
        ? `Request timed out after ${Math.round(timeoutMs / 1000)}s.`
        : "Network or CORS error while fetching models.",
    };
  } finally {
    clearTimeout(timer);
  }
}

function cleanBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/* ==================== LAYER 2: REMOTE CATALOG OVERLAY ==================== */

export function getRemoteCatalogUrl(): string {
  if (!canUseStorage()) return DEFAULT_REMOTE_CATALOG_URL;
  const saved = localStorage.getItem(REMOTE_CATALOG_URL_KEY)?.trim();
  return saved || DEFAULT_REMOTE_CATALOG_URL;
}

export function setRemoteCatalogUrl(url: string): void {
  if (!canUseStorage()) return;
  const clean = url.trim();
  if (!clean) {
    localStorage.removeItem(REMOTE_CATALOG_URL_KEY);
    return;
  }
  localStorage.setItem(REMOTE_CATALOG_URL_KEY, clean);
}

export function getCachedRemoteCatalog(): RemoteCatalogEntry[] {
  const cached = readJsonStorage<CachedRemoteCatalog | null>(REMOTE_CATALOG_CACHE_KEY, null);
  return Array.isArray(cached?.entries) ? cached.entries : [];
}

/**
 * Fetches optional `models-catalog.json` overlay to enrich model metadata without app updates.
 * Strictly fails silently on offline, 404, or invalid JSON.
 */
export async function fetchRemoteCatalogOverlay(
  options: { url?: string; forceRefresh?: boolean } = {},
): Promise<RemoteCatalogEntry[]> {
  const targetUrl = (options.url || getRemoteCatalogUrl()).trim();
  if (!targetUrl.startsWith("https://")) {
    return getCachedRemoteCatalog();
  }

  if (!options.forceRefresh) {
    const cached = readJsonStorage<CachedRemoteCatalog | null>(REMOTE_CATALOG_CACHE_KEY, null);
    if (
      cached &&
      cached.url === targetUrl &&
      Array.isArray(cached.entries) &&
      Date.now() - cached.fetchedAt < REMOTE_CATALOG_TTL_MS
    ) {
      return cached.entries;
    }
  }

  try {
    const res = await fetchJsonCorsFree(
      targetUrl,
      { Accept: "application/json" },
      8_000,
    );
    if (!res.ok || !res.data) {
      return getCachedRemoteCatalog();
    }
    const rawList = Array.isArray(res.data)
      ? res.data
      : Array.isArray((res.data as { models?: unknown }).models)
        ? ((res.data as { models: unknown[] }).models)
        : [];
    const entries: RemoteCatalogEntry[] = [];
    for (const item of rawList) {
      if (!item || typeof item !== "object") continue;
      const e = item as Record<string, unknown>;
      const id = typeof e.id === "string" ? e.id.trim() : "";
      if (!id) continue;
      entries.push({
        id,
        ...(typeof e.label === "string" && e.label.trim() ? { label: e.label.trim() } : {}),
        ...(typeof e.providerId === "string" && e.providerId.trim()
          ? { providerId: e.providerId.trim().toLowerCase() }
          : {}),
        ...(typeof e.contextWindow === "number" && e.contextWindow > 0
          ? { contextWindow: e.contextWindow }
          : {}),
        ...(typeof e.supportsVision === "boolean" ? { supportsVision: e.supportsVision } : {}),
        ...(typeof e.supportsTools === "boolean" ? { supportsTools: e.supportsTools } : {}),
        ...(typeof e.supportsReasoning === "boolean"
          ? { supportsReasoning: e.supportsReasoning }
          : {}),
        ...(e.pricingTier === "free" || e.pricingTier === "paid" || e.pricingTier === "unknown"
          ? { pricingTier: e.pricingTier }
          : {}),
      });
    }
    writeJsonStorage(REMOTE_CATALOG_CACHE_KEY, {
      fetchedAt: Date.now(),
      url: targetUrl,
      entries,
    } satisfies CachedRemoteCatalog);
    return entries;
  } catch {
    return getCachedRemoteCatalog();
  }
}

export function applyRemoteCatalogOverlay(
  models: ReadonlyArray<DiscoveredModelMetadata>,
  catalogEntries: ReadonlyArray<RemoteCatalogEntry> = getCachedRemoteCatalog(),
): DiscoveredModelMetadata[] {
  if (catalogEntries.length === 0) return [...models];
  const byId = new Map<string, RemoteCatalogEntry>();
  for (const entry of catalogEntries) {
    byId.set(entry.id.trim().toLowerCase(), entry);
    if (entry.providerId) {
      byId.set(`${entry.providerId}::${entry.id.trim().toLowerCase()}`, entry);
    }
  }
  return models.map((m) => {
    const match =
      byId.get(`${m.providerId.toLowerCase()}::${m.id.toLowerCase()}`) ??
      byId.get(m.id.toLowerCase());
    if (!match) return m;
    return {
      ...m,
      label: match.label || m.label,
      contextWindow: match.contextWindow ?? m.contextWindow,
      supportsVision: match.supportsVision ?? m.supportsVision,
      supportsTools: match.supportsTools ?? m.supportsTools,
      supportsReasoning: match.supportsReasoning ?? m.supportsReasoning,
      pricingTier: match.pricingTier ?? m.pricingTier,
    };
  });
}

/* ==================== LAYER 3: MANUAL MODEL ID OVERRIDE ==================== */

function readManualMap(): Record<string, string[]> {
  return readJsonStorage<Record<string, string[]>>(MANUAL_MODELS_STORAGE_KEY, {});
}

export function listManualModelIds(providerId: string): string[] {
  const key = providerId.trim().toLowerCase();
  const map = readManualMap();
  const list = map[key];
  return Array.isArray(list) ? list : [];
}

export function addManualModelId(providerId: string, modelId: string): string[] {
  const key = providerId.trim().toLowerCase();
  const cleanId = modelId.trim().slice(0, 180);
  if (!key || !cleanId) return listManualModelIds(key);
  const map = readManualMap();
  const current = Array.isArray(map[key]) ? map[key]! : [];
  if (!current.some((m) => m.trim().toLowerCase() === cleanId.toLowerCase())) {
    map[key] = [...current, cleanId];
    writeJsonStorage(MANUAL_MODELS_STORAGE_KEY, map);
    notifyDiscoveryUpdated(key);
  }
  return map[key] ?? [];
}

export function removeManualModelId(providerId: string, modelId: string): string[] {
  const key = providerId.trim().toLowerCase();
  const needle = modelId.trim().toLowerCase();
  const map = readManualMap();
  const current = Array.isArray(map[key]) ? map[key]! : [];
  const next = current.filter((m) => m.trim().toLowerCase() !== needle);
  map[key] = next;
  writeJsonStorage(MANUAL_MODELS_STORAGE_KEY, map);
  notifyDiscoveryUpdated(key);
  return next;
}

/* ==================== LAYER 1: LIVE /models SYNC & CACHE ==================== */

function readDiscoveredCacheMap(): Record<string, CachedProviderModels> {
  return readJsonStorage<Record<string, CachedProviderModels>>(DISCOVERED_MODELS_STORAGE_KEY, {});
}

export function getCachedDiscoveredModels(providerId: string): DiscoveredModelMetadata[] {
  const key = providerId.trim().toLowerCase();
  const cached = readDiscoveredCacheMap()[key];
  return Array.isArray(cached?.models) ? cached.models : [];
}

export function getProviderModelsLastSyncedAt(providerId: string): number | null {
  const key = providerId.trim().toLowerCase();
  const ts = readDiscoveredCacheMap()[key]?.syncedAt;
  return typeof ts === "number" && Number.isFinite(ts) ? ts : null;
}

/**
 * Merges live discovered models, remote catalog overlay, and manual overrides
 * with strict deduplication by lowercase model ID.
 */
export function getMergedDiscoveredModels(
  providerId: string,
  options: {
    liveModels?: ReadonlyArray<DiscoveredModelMetadata>;
    catalogEntries?: ReadonlyArray<RemoteCatalogEntry>;
    manualModelIds?: ReadonlyArray<string>;
  } = {},
): DiscoveredModelMetadata[] {
  const normalized = providerId.trim().toLowerCase();
  const live = options.liveModels ?? getCachedDiscoveredModels(normalized);
  const manual = options.manualModelIds ?? listManualModelIds(normalized);
  const catalog = options.catalogEntries ?? getCachedRemoteCatalog();
  const enrichedLive = applyRemoteCatalogOverlay(live, catalog);
  const now = Date.now();

  const seen = new Set<string>();
  const out: DiscoveredModelMetadata[] = [];

  for (const m of enrichedLive) {
    const idKey = m.id.trim().toLowerCase();
    if (!idKey || seen.has(idKey)) continue;
    seen.add(idKey);
    out.push(m);
  }

  for (const id of manual) {
    const clean = id.trim();
    const idKey = clean.toLowerCase();
    if (!idKey || seen.has(idKey)) continue;
    seen.add(idKey);
    const caps = inferModelCapabilities(clean);
    out.push({
      id: clean,
      label: clean,
      providerId: normalized,
      ...caps,
      pricingTier: "unknown",
      source: "manual",
      discoveredAt: now,
    });
  }

  return applyRemoteCatalogOverlay(out, catalog);
}

function buildDiscoveredItem(
  providerId: string,
  id: string,
  label: string,
  rawEntry: Record<string, unknown> | undefined,
  opts: {
    pricingTier?: "free" | "paid" | "unknown";
    contextWindow?: number;
    now: number;
  },
): DiscoveredModelMetadata {
  const caps = inferModelCapabilities(id, rawEntry);
  return {
    id,
    label: label || id,
    providerId,
    supportsVision: caps.supportsVision,
    supportsTools: caps.supportsTools,
    supportsReasoning: caps.supportsReasoning,
    pricingTier: opts.pricingTier ?? "unknown",
    ...(opts.contextWindow && opts.contextWindow > 0 ? { contextWindow: opts.contextWindow } : {}),
    source: "live",
    discoveredAt: opts.now,
  };
}

export async function syncProviderModels(params: {
  providerId: string;
  apiKey: string;
  baseUrl?: string | null;
  protocol?: CustomGatewayProtocol;
  customHeaders?: Record<string, string>;
  forceRefresh?: boolean;
}): Promise<ModelSyncResult> {
  const normalized = params.providerId.trim().toLowerCase();
  const now = Date.now();

  if (!params.forceRefresh) {
    const cached = readDiscoveredCacheMap()[normalized];
    if (
      cached &&
      Array.isArray(cached.models) &&
      cached.models.length > 0 &&
      now - cached.syncedAt < DISCOVERY_CACHE_TTL_MS
    ) {
      return {
        providerId: normalized,
        models: getMergedDiscoveredModels(normalized, { liveModels: cached.models }),
        source: "cache",
        syncedAt: cached.syncedAt,
      };
    }
  }

  const unpacked = decodeGatewayVaultSecret(params.apiKey);
  const effectiveKey = unpacked.apiKey;
  const mergedHeaders: Record<string, string> = {
    Accept: "application/json",
    ...unpacked.customHeaders,
    ...(params.customHeaders ?? {}),
  };

  if (normalized === "cloudflare") {
    const transport = await import("../directAiTransport.ts");
    const res = await transport.fetchLiveModelsDirect(
      "cloudflare",
      effectiveKey,
      params.baseUrl,
    );
    const items: DiscoveredModelMetadata[] = res.models.map((m) =>
      buildDiscoveredItem(normalized, m.modelId, m.modelName, undefined, {
        pricingTier: m.pricingTier,
        contextWindow: m.contextLength,
        now,
      }),
    );
    if (items.length > 0) {
      const cacheMap = readDiscoveredCacheMap();
      cacheMap[normalized] = { syncedAt: now, models: items };
      writeJsonStorage(DISCOVERED_MODELS_STORAGE_KEY, cacheMap);
      notifyDiscoveryUpdated(normalized);
    }
    return {
      providerId: normalized,
      models: getMergedDiscoveredModels(normalized, { liveModels: items }),
      source: "live",
      ...(res.httpStatus ? { httpStatus: res.httpStatus } : {}),
      ...(res.error ? { error: res.error } : {}),
      syncedAt: now,
    };
  }

  let wireFormat: CustomGatewayProtocol = params.protocol ?? "openai";
  let baseUrl = params.baseUrl?.trim() || "";
  let modelsPath = "/models";

  const customGw = getCustomGatewayByProviderId(normalized);
  if (customGw) {
    wireFormat = params.protocol ?? customGw.protocol;
    baseUrl = params.baseUrl?.trim() || customGw.baseUrl;
  } else if (!baseUrl || !params.protocol) {
    try {
      const transport = await import("../directAiTransport.ts");
      const route = transport.DIRECT_PROVIDER_ROUTES[normalized];
      if (route) {
        wireFormat = params.protocol ?? route.wireFormat;
        baseUrl = baseUrl || route.baseUrl;
        modelsPath = route.modelsPath ?? "/models";
      }
    } catch {
      // safe fallback
    }
  }

  if (!baseUrl) {
    return {
      providerId: normalized,
      models: getMergedDiscoveredModels(normalized),
      source: "cache",
      error: "No base URL configured for this provider.",
      syncedAt: now,
    };
  }

  const cleanedBase = cleanBaseUrl(baseUrl);
  let targetUrl: string;
  if (wireFormat === "gemini") {
    const gemRoot = /\/v1beta$/i.test(cleanedBase) || /\/v1$/i.test(cleanedBase)
      ? cleanedBase
      : `${cleanedBase}/v1beta`;
    targetUrl = `${gemRoot}/models?pageSize=200`;
    if (effectiveKey) {
      mergedHeaders["x-goog-api-key"] = effectiveKey;
    }
  } else if (wireFormat === "anthropic") {
    const antRoot = /\/v1$/i.test(cleanedBase) ? cleanedBase : `${cleanedBase}/v1`;
    targetUrl = `${antRoot}/models?limit=100`;
    if (effectiveKey) {
      mergedHeaders["x-api-key"] = effectiveKey;
    }
    mergedHeaders["anthropic-version"] = "2023-06-01";
    mergedHeaders["anthropic-dangerous-direct-browser-access"] = "true";
  } else {
    targetUrl = `${cleanedBase}${modelsPath}`;
    if (effectiveKey) {
      mergedHeaders.Authorization = `Bearer ${effectiveKey}`;
    }
  }

  const res = await fetchJsonCorsFree(targetUrl, mergedHeaders, 10_000);
  if (!res.ok) {
    return {
      providerId: normalized,
      models: getMergedDiscoveredModels(normalized),
      source: "cache",
      ...(res.status > 0 ? { httpStatus: res.status } : {}),
      error:
        res.error ||
        (res.status === 401 || res.status === 403
          ? "API key rejected by endpoint."
          : `Endpoint returned HTTP ${res.status}.`),
      syncedAt: now,
    };
  }

  const items: DiscoveredModelMetadata[] = [];
  const seen = new Set<string>();

  if (wireFormat === "gemini") {
    const payload = res.data as {
      models?: Array<Record<string, unknown>>;
    } | null;
    const rawList = Array.isArray(payload?.models)
      ? payload.models
      : Array.isArray(res.data)
        ? (res.data as Array<Record<string, unknown>>)
        : [];
    for (const m of rawList) {
      const methods = m.supportedGenerationMethods;
      if (Array.isArray(methods) && !methods.includes("generateContent")) continue;
      const rawName = typeof m.name === "string" ? m.name : typeof m.id === "string" ? m.id : "";
      const id = rawName.replace(/^models\//, "").trim();
      if (!id || seen.has(id.toLowerCase())) continue;
      seen.add(id.toLowerCase());
      const label =
        typeof m.displayName === "string" && m.displayName.trim() ? m.displayName.trim() : id;
      const ctx = typeof m.inputTokenLimit === "number" ? m.inputTokenLimit : undefined;
      items.push(
        buildDiscoveredItem(normalized, id, label, m, {
          pricingTier: /flash/i.test(id) ? "free" : "paid",
          contextWindow: ctx,
          now,
        }),
      );
    }
  } else {
    const raw = res.data as
      | { data?: Array<Record<string, unknown>> }
      | Array<Record<string, unknown>>
      | null;
    const rawList = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.data)
        ? raw.data
        : [];

    if (normalized === "openrouter") {
      for (const special of [
        { id: "openrouter/free", label: "OpenRouter Free Models Router", tier: "free" as const },
        { id: "openrouter/auto", label: "OpenRouter Auto Router", tier: "paid" as const },
      ]) {
        seen.add(special.id);
        items.push(
          buildDiscoveredItem(normalized, special.id, special.label, undefined, {
            pricingTier: special.tier,
            now,
          }),
        );
      }
    }

    for (const entry of rawList) {
      const id = typeof entry.id === "string" ? entry.id.trim() : "";
      if (!id || seen.has(id.toLowerCase())) continue;
      if (
        normalized === "openai" &&
        /^(text-embedding|tts-|whisper-|dall-e|babbage|davinci|omni-moderation)/i.test(id)
      ) {
        continue;
      }
      if (normalized === "groq" && /^whisper/i.test(id)) continue;
      seen.add(id.toLowerCase());

      const label =
        typeof entry.display_name === "string" && entry.display_name.trim()
          ? entry.display_name.trim()
          : typeof entry.name === "string" && entry.name.trim()
            ? entry.name.trim()
            : id;

      let pricingTier: "free" | "paid" | "unknown" =
        wireFormat === "anthropic" ? "paid" : "unknown";
      if (normalized === "openrouter") {
        const pricing = entry.pricing as { prompt?: unknown; completion?: unknown } | undefined;
        pricingTier =
          id.endsWith(":free") ||
          (pricing && isZeroPrice(pricing.prompt) && isZeroPrice(pricing.completion))
            ? "free"
            : "paid";
      } else if (normalized === "groq") {
        pricingTier = "free";
      }

      const ctx =
        typeof entry.context_length === "number"
          ? entry.context_length
          : typeof entry.context_window === "number"
            ? entry.context_window
            : undefined;

      items.push(
        buildDiscoveredItem(normalized, id, label, entry, {
          pricingTier,
          contextWindow: ctx,
          now,
        }),
      );
    }
  }

  items.sort((a, b) => {
    if (a.pricingTier !== b.pricingTier) {
      if (a.pricingTier === "free") return -1;
      if (b.pricingTier === "free") return 1;
    }
    return a.id.localeCompare(b.id);
  });

  const sliced = items.slice(0, 350);
  const cacheMap = readDiscoveredCacheMap();
  cacheMap[normalized] = { syncedAt: now, models: sliced };
  writeJsonStorage(DISCOVERED_MODELS_STORAGE_KEY, cacheMap);
  notifyDiscoveryUpdated(normalized);

  // Fire-and-forget remote catalog refresh (Layer 2, fails silently)
  void fetchRemoteCatalogOverlay().catch(() => undefined);

  return {
    providerId: normalized,
    models: getMergedDiscoveredModels(normalized, { liveModels: sliced }),
    source: "live",
    httpStatus: res.status,
    syncedAt: now,
  };
}

/**
 * Syncs models for all configured official providers (with active vault keys)
 * and all enabled custom third-party gateways with bounded concurrency (4).
 */
export async function syncAllConfiguredProviders(
  options: { forceRefresh?: boolean } = {},
): Promise<{
  results: ModelSyncResult[];
  totalModels: number;
  failedCount: number;
}> {
  const vault = await import("../e2eeBrowserVault");
  const keys = await vault.listAllBrowserVaultKeysWithSecrets();
  const tasks: Array<() => Promise<ModelSyncResult>> = [];
  const seenProviders = new Set<string>();

  for (const key of keys) {
    if (!key.enabled || !key.value || key.status === "locked") continue;
    const pid = key.provider.trim().toLowerCase();
    if (seenProviders.has(pid)) continue;
    seenProviders.add(pid);
    const customGw = getCustomGatewayByProviderId(pid);
    if (customGw && !customGw.enabled) continue;
    tasks.push(() =>
      syncProviderModels({
        providerId: pid,
        apiKey: key.value!,
        baseUrl: customGw?.baseUrl ?? key.customBaseUrl ?? null,
        protocol: customGw?.protocol,
        forceRefresh: options.forceRefresh ?? true,
      }),
    );
  }

  // Also include enabled custom gateways without a vault key (e.g., local/keyless gateways)
  for (const gw of listCustomGateways()) {
    if (!gw.enabled) continue;
    const pid = toCustomGatewayProviderId(gw.id);
    if (seenProviders.has(pid)) continue;
    seenProviders.add(pid);
    tasks.push(() =>
      syncProviderModels({
        providerId: pid,
        apiKey: "",
        baseUrl: gw.baseUrl,
        protocol: gw.protocol,
        forceRefresh: options.forceRefresh ?? true,
      }),
    );
  }

  const results: ModelSyncResult[] = [];
  const concurrency = 4;
  for (let i = 0; i < tasks.length; i += concurrency) {
    const batch = tasks.slice(i, i + concurrency).map((fn) => fn());
    const settled = await Promise.all(batch);
    results.push(...settled);
  }

  let totalModels = 0;
  let failedCount = 0;
  for (const r of results) {
    totalModels += r.models.length;
    if (r.error) failedCount += 1;
  }
  return { results, totalModels, failedCount };
}
