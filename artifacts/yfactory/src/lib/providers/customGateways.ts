async function loadVault() {
  return import("../e2eeBrowserVault");
}

export type CustomGatewayProtocol = "openai" | "anthropic" | "gemini";

export type CustomGatewayConfig = {
  id: string;
  name: string;
  baseUrl: string;
  protocol: CustomGatewayProtocol;
  enabled: boolean;
  customModelIds: string[];
  defaultModelId?: string;
  headerNames?: string[];
  createdAt: number;
  updatedAt: number;
};

export type SaveCustomGatewayInput = {
  id?: string;
  name: string;
  baseUrl: string;
  protocol: CustomGatewayProtocol;
  enabled?: boolean;
  customModelIds?: string[];
  defaultModelId?: string;
  apiKey?: string;
  customHeaders?: Record<string, string>;
};

export const CUSTOM_GATEWAY_PROVIDER_PREFIX = "custom:";
export const CUSTOM_GATEWAYS_UPDATED_EVENT = "yfactory:custom-gateways-updated";
const CUSTOM_GATEWAYS_STORAGE_KEY = "yfactory.custom_gateways.v1";

const BLOCKED_HOSTNAMES = new Set([
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "0.0.0.0",
  "::1",
  "[::1]",
  "metadata.google.internal",
  "metadata.goog",
]);

function isPrivateOrReservedIpv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;
  const [a, b] = nums as [number, number, number, number];
  if (a === 0 || a === 10) return true;
  if (a === 169 && b === 254) return true; // link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 127) return true;
  return false;
}

function isPrivateOrReservedIpv6(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (clean === "::1" || clean === "::") return true;
  if (clean.startsWith("fe80:") || clean.startsWith("fc") || clean.startsWith("fd")) {
    return true;
  }
  const v4Mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(clean);
  if (v4Mapped?.[1]) {
    return isPrivateOrReservedIpv4(v4Mapped[1]);
  }
  return false;
}

export function toCustomGatewayProviderId(gatewayId: string): string {
  const clean = gatewayId.trim().toLowerCase().replace(/^custom:/, "");
  return `${CUSTOM_GATEWAY_PROVIDER_PREFIX}${clean}`;
}

export function isCustomGatewayProviderId(providerId: string | null | undefined): boolean {
  return (providerId ?? "").trim().toLowerCase().startsWith(CUSTOM_GATEWAY_PROVIDER_PREFIX);
}

/**
 * Validates and normalizes a custom third-party gateway base URL.
 * - Requires `https://`, except explicit `http://localhost` or `http://127.0.0.1` for local gateways.
 * - Blocks `javascript:`, `file:`, `data:`, `vbscript:`, `blob:`, private LAN IPs, link-local, and cloud metadata hosts.
 * - Strips trailing slashes, query strings, and hash fragments.
 */
export function validateCustomGatewayUrl(rawUrl: string): {
  valid: boolean;
  normalized: string | null;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, normalized: null, error: "Base URL is required." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalized: null, error: "Invalid URL format." };
  }

  const protocol = parsed.protocol.toLowerCase();
  const host = parsed.hostname.toLowerCase();
  const isExplicitLocalhost = host === "localhost" || host === "127.0.0.1";

  if (protocol !== "https:" && !(protocol === "http:" && isExplicitLocalhost)) {
    return {
      valid: false,
      normalized: null,
      error: "Only https:// URLs are allowed (or http://localhost for local gateways).",
    };
  }

  if (!host) {
    return { valid: false, normalized: null, error: "URL is missing a hostname." };
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".local") ||
    (host.endsWith(".localhost") && !isExplicitLocalhost)
  ) {
    return {
      valid: false,
      normalized: null,
      error: "Internal or metadata hosts are blocked.",
    };
  }

  if (!isExplicitLocalhost && (isPrivateOrReservedIpv4(host) || isPrivateOrReservedIpv6(host))) {
    return {
      valid: false,
      normalized: null,
      error: "Private LAN or reserved IP addresses are blocked.",
    };
  }

  parsed.search = "";
  parsed.hash = "";
  const normalized = parsed.toString().replace(/\/+$/, "");
  return { valid: true, normalized };
}

function sanitizeHeaderMap(raw?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw)) {
    const cleanKey = k.trim();
    const cleanVal = String(v ?? "").trim();
    if (!cleanKey || !cleanVal) continue;
    if (!/^[A-Za-z0-9-]+$/.test(cleanKey)) continue;
    if (cleanKey.toLowerCase() === "host" || cleanKey.toLowerCase() === "content-length") {
      continue;
    }
    out[cleanKey] = cleanVal.slice(0, 1024);
  }
  return out;
}

/**
 * Packs a custom gateway API key and optional secret custom headers into a single
 * string suitable for encryption inside `e2eeBrowserVault`.
 */
export function encodeGatewayVaultSecret(
  apiKey: string,
  customHeaders?: Record<string, string>,
): string {
  const cleanKey = apiKey.trim();
  const headers = sanitizeHeaderMap(customHeaders);
  if (Object.keys(headers).length === 0) {
    return cleanKey;
  }
  return JSON.stringify({
    __yf_gw_v1: true,
    apiKey: cleanKey,
    headers,
  });
}

/**
 * Unpacks a vault secret saved by `encodeGatewayVaultSecret`.
 * Plain API key strings pass through untouched with an empty headers map.
 */
export function decodeGatewayVaultSecret(rawValue: string | null | undefined): {
  apiKey: string;
  customHeaders: Record<string, string>;
} {
  const raw = (rawValue ?? "").trim();
  if (!raw) return { apiKey: "", customHeaders: {} };
  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as {
        __yf_gw_v1?: boolean;
        apiKey?: unknown;
        headers?: unknown;
      };
      if (parsed && parsed.__yf_gw_v1 === true) {
        const apiKey = typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "";
        const customHeaders = sanitizeHeaderMap(
          parsed.headers && typeof parsed.headers === "object"
            ? (parsed.headers as Record<string, string>)
            : undefined,
        );
        return { apiKey, customHeaders };
      }
    } catch {
      // Not a JSON envelope; treat as raw key.
    }
  }
  return { apiKey: raw, customHeaders: {} };
}

function generateGatewayId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const rand = Math.random().toString(36).slice(2, 8);
  return slug ? `${slug}-${rand}` : `gw-${rand}`;
}

function normalizeModelIdList(raw?: ReadonlyArray<string>): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = typeof item === "string" ? item.trim() : "";
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean.slice(0, 180));
  }
  return out;
}

function canUseStorage(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage !== null;
  } catch {
    return false;
  }
}

function notifyGatewaysUpdated(): void {
  try {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(new CustomEvent(CUSTOM_GATEWAYS_UPDATED_EVENT));
    }
  } catch {
    // non-browser context
  }
}

function sanitizeGatewayConfig(raw: unknown): CustomGatewayConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === "string" ? obj.id.trim().toLowerCase() : "";
  const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 80) : "";
  const protocol: CustomGatewayProtocol =
    obj.protocol === "anthropic" || obj.protocol === "gemini" ? obj.protocol : "openai";
  const urlCheck =
    typeof obj.baseUrl === "string" ? validateCustomGatewayUrl(obj.baseUrl) : null;
  if (!id || !name || !urlCheck?.valid || !urlCheck.normalized) return null;

  const customModelIds = normalizeModelIdList(
    Array.isArray(obj.customModelIds) ? (obj.customModelIds as string[]) : [],
  );
  const headerNames = Array.isArray(obj.headerNames)
    ? [...new Set(obj.headerNames.filter((h): h is string => typeof h === "string" && h.trim().length > 0))]
    : undefined;
  const defaultModelId =
    typeof obj.defaultModelId === "string" && obj.defaultModelId.trim()
      ? obj.defaultModelId.trim().slice(0, 180)
      : undefined;

  return {
    id,
    name,
    baseUrl: urlCheck.normalized,
    protocol,
    enabled: obj.enabled !== false,
    customModelIds,
    ...(defaultModelId ? { defaultModelId } : {}),
    ...(headerNames && headerNames.length > 0 ? { headerNames } : {}),
    createdAt: typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt) ? obj.createdAt : Date.now(),
    updatedAt: typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
  };
}

function writeGatewayList(list: CustomGatewayConfig[]): void {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(CUSTOM_GATEWAYS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

export function listCustomGateways(): CustomGatewayConfig[] {
  if (!canUseStorage()) return [];
  try {
    const raw = localStorage.getItem(CUSTOM_GATEWAYS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeGatewayConfig)
      .filter((item): item is CustomGatewayConfig => item !== null);
  } catch {
    return [];
  }
}

export function getCustomGatewayById(id: string): CustomGatewayConfig | null {
  const needle = id.trim().toLowerCase().replace(/^custom:/, "");
  if (!needle) return null;
  return listCustomGateways().find((gw) => gw.id === needle) ?? null;
}

export function getCustomGatewayByProviderId(providerId: string): CustomGatewayConfig | null {
  if (!isCustomGatewayProviderId(providerId)) return null;
  return getCustomGatewayById(providerId);
}

/**
 * Saves non-secret gateway metadata to localStorage and stores any provided API key
 * or custom headers exclusively inside `e2eeBrowserVault` (AES-256-GCM encrypted).
 */
export async function saveCustomGateway(
  input: SaveCustomGatewayInput,
): Promise<CustomGatewayConfig> {
  const name = input.name.trim().slice(0, 80);
  if (!name) {
    throw new Error("Gateway name is required.");
  }
  const urlCheck = validateCustomGatewayUrl(input.baseUrl);
  if (!urlCheck.valid || !urlCheck.normalized) {
    throw new Error(urlCheck.error || "Invalid gateway Base URL.");
  }

  const list = listCustomGateways();
  const existingId = input.id?.trim().toLowerCase().replace(/^custom:/, "");
  const existingIdx = existingId ? list.findIndex((g) => g.id === existingId) : -1;
  const existing = existingIdx >= 0 ? list[existingIdx]! : null;
  const id = existing?.id || existingId || generateGatewayId(name);
  const now = Date.now();
  const cleanHeaders = sanitizeHeaderMap(input.customHeaders);
  const headerNames =
    input.customHeaders !== undefined
      ? Object.keys(cleanHeaders)
      : existing?.headerNames ?? [];
  const customModelIds =
    input.customModelIds !== undefined
      ? normalizeModelIdList(input.customModelIds)
      : existing?.customModelIds ?? [];
  const defaultModelId =
    input.defaultModelId !== undefined
      ? input.defaultModelId.trim().slice(0, 180) || undefined
      : existing?.defaultModelId;

  const saved: CustomGatewayConfig = {
    id,
    name,
    baseUrl: urlCheck.normalized,
    protocol: input.protocol,
    enabled: input.enabled ?? existing?.enabled ?? true,
    customModelIds,
    ...(defaultModelId ? { defaultModelId } : {}),
    ...(headerNames.length > 0 ? { headerNames } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  const providerId = toCustomGatewayProviderId(id);
  const hasNewSecret = typeof input.apiKey === "string" && input.apiKey.trim().length > 0;
  const vault = await loadVault().catch(() => null);
  const existingKeys = vault
    ? await vault.listBrowserProviderKeys(providerId).catch(() => [])
    : [];

  if (vault && hasNewSecret) {
    const packedSecret = encodeGatewayVaultSecret(input.apiKey!, cleanHeaders);
    if (existingKeys.length > 0) {
      await vault.updateBrowserVaultKey(providerId, existingKeys[0]!.id, {
        label: name,
        value: packedSecret,
        customBaseUrl: urlCheck.normalized,
        isDefault: true,
      });
    } else {
      await vault.addBrowserVaultKey(providerId, {
        label: name,
        value: packedSecret,
        makeDefault: true,
        models: customModelIds,
        customBaseUrl: urlCheck.normalized,
      });
    }
  } else if (vault && existingKeys.length > 0) {
    await vault.updateBrowserVaultKey(providerId, existingKeys[0]!.id, {
      label: name,
      customBaseUrl: urlCheck.normalized,
    });
  }

  const nextList = [...list];
  if (existingIdx >= 0) {
    nextList[existingIdx] = saved;
  } else {
    nextList.push(saved);
  }
  writeGatewayList(nextList);
  notifyGatewaysUpdated();
  return saved;
}

export async function deleteCustomGateway(id: string): Promise<void> {
  const needle = id.trim().toLowerCase().replace(/^custom:/, "");
  if (!needle) return;
  const providerId = toCustomGatewayProviderId(needle);

  const vault = await loadVault().catch(() => null);
  if (vault) {
    const keys = await vault.listBrowserProviderKeys(providerId).catch(() => []);
    for (const key of keys) {
      await vault.deleteBrowserVaultKey(providerId, key.id).catch(() => undefined);
    }
  }

  const nextList = listCustomGateways().filter((gw) => gw.id !== needle);
  writeGatewayList(nextList);
  notifyGatewaysUpdated();
}

export async function addCustomGatewayModel(
  gatewayId: string,
  modelId: string,
): Promise<CustomGatewayConfig | null> {
  const cleanModel = modelId.trim().slice(0, 180);
  if (!cleanModel) return null;
  const list = listCustomGateways();
  const needle = gatewayId.trim().toLowerCase().replace(/^custom:/, "");
  const idx = list.findIndex((g) => g.id === needle);
  if (idx < 0) return null;

  const current = list[idx]!;
  const updatedModels = normalizeModelIdList([...current.customModelIds, cleanModel]);
  const updated: CustomGatewayConfig = {
    ...current,
    customModelIds: updatedModels,
    defaultModelId: current.defaultModelId ?? cleanModel,
    updatedAt: Date.now(),
  };
  list[idx] = updated;
  writeGatewayList(list);

  const providerId = toCustomGatewayProviderId(needle);
  const vault = await loadVault().catch(() => null);
  if (vault) {
    const keys = await vault.listBrowserProviderKeys(providerId).catch(() => []);
    if (keys.length > 0) {
      await vault.addBrowserVaultKeyModel(keys[0]!.id, cleanModel).catch(() => undefined);
    }
  }

  notifyGatewaysUpdated();
  return updated;
}

export async function removeCustomGatewayModel(
  gatewayId: string,
  modelId: string,
): Promise<CustomGatewayConfig | null> {
  const needleModel = modelId.trim().toLowerCase();
  if (!needleModel) return null;
  const list = listCustomGateways();
  const needle = gatewayId.trim().toLowerCase().replace(/^custom:/, "");
  const idx = list.findIndex((g) => g.id === needle);
  if (idx < 0) return null;

  const current = list[idx]!;
  const updatedModels = current.customModelIds.filter(
    (m) => m.trim().toLowerCase() !== needleModel,
  );
  const nextDefault =
    current.defaultModelId?.trim().toLowerCase() === needleModel
      ? updatedModels[0]
      : current.defaultModelId;
  const updated: CustomGatewayConfig = {
    ...current,
    customModelIds: updatedModels,
    ...(nextDefault ? { defaultModelId: nextDefault } : { defaultModelId: undefined }),
    updatedAt: Date.now(),
  };
  list[idx] = updated;
  writeGatewayList(list);

  const providerId = toCustomGatewayProviderId(needle);
  const vault = await loadVault().catch(() => null);
  if (vault) {
    const keys = await vault.listBrowserProviderKeys(providerId).catch(() => []);
    if (keys.length > 0) {
      await vault.removeBrowserVaultKeyModel(keys[0]!.id, modelId.trim()).catch(() => undefined);
    }
  }

  notifyGatewaysUpdated();
  return updated;
}
