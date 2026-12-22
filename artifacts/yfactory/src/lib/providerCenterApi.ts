import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit as fsLimit,
  orderBy,
  query,
  setDoc,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import {
  findCatalogProvider,
  getCatalogAuditSummary,
  getCatalogProviderKeyLimit,
  getModelsForProvider,
  MODEL_REGISTRY,
  PROVIDER_CATALOG,
  queryModelRegistry,
  type CatalogAuditSummary,
  type ModelAccessType,
  type ModelAvailability,
  type ModelCategory,
  type ProviderCapability,
  type ProviderConnectionDetails,
  type ProviderOfficialLinks,
  type ProviderRole,
} from "@/lib/browserProviderCatalog";
import {
  addBrowserVaultKey,
  addBrowserVaultKeyModel,
  clearBrowserKeyFailure,
  deleteBrowserVaultKey,
  getDefaultBrowserKeySecret,
  listBrowserProviderKeys,
  listBrowserVaultKeys,
  recordBrowserKeyFailure,
  removeBrowserVaultKeyModel,
  requireSignedInUid,
  setDefaultBrowserVaultKey,
  updateBrowserVaultKey,
  type BrowserVaultKeyMetadata,
} from "@/lib/e2eeBrowserVault";
import {
  fetchLiveModelsDirect,
  isProviderCorsBlocked,
  parseCloudflareCredential,
  testProviderConnectionDirect,
  type LiveDiscoveredModelDirect,
} from "@/lib/directAiTransport";

export type {
  ProviderCapability,
  ProviderRole,
  ModelAccessType,
  ModelAvailability,
  ProviderOfficialLinks,
  ProviderConnectionDetails,
  CatalogAuditSummary,
};

export type ProviderConnectionStatus =
  | "connected"
  | "failing"
  | "cooldown"
  | "locked"
  | "not_configured"
  | "unavailable";

export type ProviderSummaryItem = {
  id: string;
  name: string;
  shortDescription: string;
  role: ProviderRole;
  capabilities: ProviderCapability[];
  accessTypes: ModelAccessType[];
  maxKeys: number | null;
  chatAdapterReady: boolean;
  officialLinks: ProviderOfficialLinks;
  connectionDetails: ProviderConnectionDetails;
  pricingSummary: string;
  usageLimitsNote: string;
  modelCount: number;
  activeModelCount: number;
  keyCount: number;
  connectionStatus: ProviderConnectionStatus;
  defaultKeyId: string | null;
  modelNamesPreview: string[];
};

export type ProviderModelItem = {
  id: string;
  providerId: string;
  creatorName: string;
  apiHosts: string[];
  modelName: string;
  modelId: string;
  category: "text_chat" | "image_generation" | "video_generation" | "media_storage";
  capabilities: ProviderCapability[];
  accessType: ModelAccessType;
  rawAccessType: string;
  availability: ModelAvailability;
  docsUrl: string;
  notes: string;
  lastVerifiedAt: string;
};

export type ProviderKeyItem = {
  id: string;
  provider: string;
  providerName: string | null;
  label: string;
  maskedValue: string;
  enabled: boolean;
  isDefault: boolean;
  createdAt: number;
  status: "ready" | "failing" | "cooldown" | "locked";
  cooldownUntil?: number;
  models: string[];
  customBaseUrl?: string | null;
};

export type ProviderDetailResponse = {
  provider: ProviderSummaryItem;
  keys: ProviderKeyItem[];
  models: ProviderModelItem[];
  inactiveModels: ProviderModelItem[];
};

export class ProviderCenterApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "ProviderCenterApiError";
    this.code = code;
    this.status = status;
  }
}

export type LiveDiscoveredModel = LiveDiscoveredModelDirect;

export type LiveModelsResponse = {
  providerId: string;
  keyId: string;
  supported: boolean;
  models: LiveDiscoveredModel[];
  httpStatus?: number;
  error?: string;
};

export type ConnectionTestOutcome =
  | "auth_successful"
  | "connection_tested"
  | "connection_failed"
  | "provider_unavailable";

export type ProviderConnectionTestRecord = {
  id: string;
  providerId: string;
  providerName: string;
  endpointUrl: string | null;
  authMethod: string | null;
  endpointVerificationStatus:
    | "verified_official"
    | "pending_verification"
    | "no_public_api";
  outcome: ConnectionTestOutcome;
  authenticated: boolean;
  httpStatus: number | null;
  networkLatencyMs: number | null;
  apiResponseTimeMs: number | null;
  modelGenerationTimeMs: number | null;
  generationTested: boolean;
  generationModel: string | null;
  passesThroughBackend: boolean;
  externalProxy: string | null;
  errorMessage: string | null;
  testedAt: number;
};

export type RecommendationTask =
  | "chat"
  | "code"
  | "image_generation"
  | "video_generation";

export type RecommendationPriority = "balanced" | "speed" | "cost";

export type ProviderRecommendationItem = {
  providerId: string;
  providerName: string;
  score: number;
  connectionStatus: "connected" | "cooldown" | "failing" | "locked" | "not_configured";
  hasReadyKey: boolean;
  hasFreeTier: boolean;
  chatAdapterReady: boolean;
  verifiedOfficial: boolean;
  measuredNetworkMs: number | null;
  measuredApiMs: number | null;
  measuredGenerationMs: number | null;
  lastTestedAt: number | null;
  suggestedModels: Array<{
    modelId: string;
    modelName: string;
    accessType: string;
  }>;
  reasons: string[];
};

export type EnvMigrationProviderSummary = {
  providerId: "cloudinary" | "cloudflare" | "agnes" | "z-ai";
  providerName: string;
  envCount: number;
  alreadyInVaultCount: number;
};

export type EnvMigrationStatus = {
  hasMigratableEnvKeys: boolean;
  providers: EnvMigrationProviderSummary[];
};

export type EnvMigrationResult = {
  imported: number;
  skippedDuplicates: number;
  byProvider: Record<string, number>;
  summary: EnvMigrationStatus;
};

const VIDEO_CAPABILITIES: ReadonlySet<ProviderCapability> = new Set([
  "video_generation",
  "image_to_video",
]);

const HIDDEN_VIDEO_PROVIDER_IDS: ReadonlySet<string> = new Set([
  "luma-ai",
  "runway",
  "runway-dev",
  "pika",
  "kuaishou",
  "higgsfield",
  "hailuo",
]);

export function isVideoOnlyProvider(provider: {
  id: string;
  capabilities: ReadonlyArray<ProviderCapability>;
}): boolean {
  const normalizedId = provider.id.trim().toLowerCase();
  if (HIDDEN_VIDEO_PROVIDER_IDS.has(normalizedId)) return true;
  if (provider.capabilities.length === 0) return false;
  return provider.capabilities.every((cap) => VIDEO_CAPABILITIES.has(cap));
}

function stripVideoCapabilities(
  capabilities: ReadonlyArray<ProviderCapability>,
): ProviderCapability[] {
  return capabilities.filter((cap) => !VIDEO_CAPABILITIES.has(cap));
}

function computeConnectionStatus(
  keys: BrowserVaultKeyMetadata[],
  hasPublicApi: boolean,
): ProviderConnectionStatus {
  if (!hasPublicApi) return "unavailable";
  if (keys.length === 0) return "not_configured";
  const enabled = keys.filter((k) => k.enabled);
  if (enabled.length === 0) return "not_configured";
  if (enabled.some((k) => k.status === "ready")) return "connected";
  if (enabled.some((k) => k.status === "cooldown")) return "cooldown";
  if (enabled.some((k) => k.status === "locked")) return "locked";
  return "failing";
}

function toProviderKeyItem(meta: BrowserVaultKeyMetadata): ProviderKeyItem {
  return {
    id: meta.id,
    provider: meta.provider,
    providerName: meta.providerName,
    label: meta.label,
    maskedValue: meta.maskedValue,
    enabled: meta.enabled,
    isDefault: meta.isDefault,
    createdAt: meta.createdAt,
    status: meta.status,
    ...(meta.cooldownUntil ? { cooldownUntil: meta.cooldownUntil } : {}),
    models: meta.models,
    ...(meta.customBaseUrl ? { customBaseUrl: meta.customBaseUrl } : {}),
  };
}

function diagnosticsCollection(uid: string) {
  if (!firestore) {
    throw new ProviderCenterApiError(
      "Firebase Firestore is not configured.",
      "firestore_unavailable",
      500,
    );
  }
  return collection(firestore, "users", uid, "providerDiagnostics");
}

function parseDiagDoc(id: string, data: DocumentData): ProviderConnectionTestRecord {
  const outcome =
    data.outcome === "auth_successful" ||
    data.outcome === "connection_tested" ||
    data.outcome === "connection_failed" ||
    data.outcome === "provider_unavailable"
      ? data.outcome
      : "connection_failed";
  const verificationStatus =
    data.endpointVerificationStatus === "verified_official" ||
    data.endpointVerificationStatus === "pending_verification" ||
    data.endpointVerificationStatus === "no_public_api"
      ? data.endpointVerificationStatus
      : "pending_verification";

  return {
    id,
    providerId: typeof data.providerId === "string" ? data.providerId : "",
    providerName: typeof data.providerName === "string" ? data.providerName : "",
    endpointUrl: typeof data.endpointUrl === "string" ? data.endpointUrl : null,
    authMethod: typeof data.authMethod === "string" ? data.authMethod : null,
    endpointVerificationStatus: verificationStatus,
    outcome,
    authenticated: data.authenticated === true,
    httpStatus: typeof data.httpStatus === "number" ? data.httpStatus : null,
    networkLatencyMs:
      typeof data.networkLatencyMs === "number" ? data.networkLatencyMs : null,
    apiResponseTimeMs:
      typeof data.apiResponseTimeMs === "number" ? data.apiResponseTimeMs : null,
    modelGenerationTimeMs:
      typeof data.modelGenerationTimeMs === "number"
        ? data.modelGenerationTimeMs
        : null,
    generationTested: data.generationTested === true,
    generationModel:
      typeof data.generationModel === "string" ? data.generationModel : null,
    passesThroughBackend: false,
    externalProxy: typeof data.externalProxy === "string" ? data.externalProxy : null,
    errorMessage: typeof data.errorMessage === "string" ? data.errorMessage : null,
    testedAt: typeof data.testedAt === "number" ? data.testedAt : Date.now(),
  };
}

let cachedProviderCatalog: {
  providers: ProviderSummaryItem[];
  auditSummary: CatalogAuditSummary;
  cachedAt: number;
} | null = null;

export function getCachedProviderCatalog(): {
  providers: ProviderSummaryItem[];
  auditSummary: CatalogAuditSummary;
} | null {
  return cachedProviderCatalog;
}

export function clearProviderCatalogCache(): void {
  cachedProviderCatalog = null;
}

export async function fetchProviderCatalog(
  _idToken: string,
): Promise<{
  providers: ProviderSummaryItem[];
  auditSummary: CatalogAuditSummary;
}> {
  const userKeys = await listBrowserVaultKeys();
  const keysByProvider = new Map<string, BrowserVaultKeyMetadata[]>();
  for (const key of userKeys) {
    const list = keysByProvider.get(key.provider) ?? [];
    list.push(key);
    keysByProvider.set(key.provider, list);
  }

  const providers: ProviderSummaryItem[] = PROVIDER_CATALOG.filter(
    (provider) => !isVideoOnlyProvider(provider),
  ).map((provider) => {
    const pKeys = keysByProvider.get(provider.id) ?? [];
    const pModels = getModelsForProvider(provider.id, false).filter(
      (m) => m.category !== "video_generation",
    );
    const cleanedCapabilities = stripVideoCapabilities(provider.capabilities);
    const connectionStatus = computeConnectionStatus(
      pKeys,
      provider.role !== "no_public_api",
    );
    const corsNote = isProviderCorsBlocked(provider.id)
      ? " Direct browser access is blocked by provider CORS; use OpenRouter fallback or a personal custom relay URL."
      : "";
    return {
      ...provider,
      capabilities: cleanedCapabilities,
      usageLimitsNote: `${provider.usageLimitsNote}${corsNote}`.trim(),
      modelCount: pModels.length,
      activeModelCount: pModels.filter((m) => m.availability === "active").length,
      keyCount: pKeys.length,
      connectionStatus,
      defaultKeyId: pKeys.find((k) => k.isDefault)?.id ?? pKeys[0]?.id ?? null,
      modelNamesPreview: [
        ...new Set(
          pModels.slice(0, 12).flatMap((m) => [m.modelName, m.modelId]),
        ),
      ],
    };
  });

  const result = {
    providers,
    auditSummary: getCatalogAuditSummary(),
  };
  cachedProviderCatalog = { ...result, cachedAt: Date.now() };
  return result;
}

export async function fetchProviderDetails(
  _idToken: string,
  providerId: string,
): Promise<ProviderDetailResponse> {
  const normalized = providerId.trim().toLowerCase();
  const provider = findCatalogProvider(normalized);
  if (!provider) {
    throw new ProviderCenterApiError("Provider not found.", "provider_not_found", 404);
  }

  const keys = await listBrowserProviderKeys(provider.id);
  const allModels = getModelsForProvider(provider.id, true).filter(
    (m) => m.category !== "video_generation",
  );
  const cleanedCapabilities = stripVideoCapabilities(provider.capabilities);
  const activeModels = allModels.filter(
    (m) =>
      m.availability === "active" ||
      m.availability === "pending_verification" ||
      m.availability === "dynamic_host",
  );
  const inactiveModels = allModels.filter(
    (m) =>
      m.availability === "shut_down" ||
      m.availability === "legacy" ||
      m.availability === "unavailable",
  );
  const connectionStatus = computeConnectionStatus(
    keys,
    provider.role !== "no_public_api",
  );

  return {
    provider: {
      ...provider,
      capabilities: cleanedCapabilities,
      maxKeys: getCatalogProviderKeyLimit(provider.id),
      keyCount: keys.length,
      modelCount: activeModels.length,
      activeModelCount: activeModels.filter((m) => m.availability === "active").length,
      connectionStatus,
      defaultKeyId: keys.find((k) => k.isDefault)?.id ?? keys[0]?.id ?? null,
      modelNamesPreview: [
        ...new Set(
          activeModels.slice(0, 12).flatMap((m) => [m.modelName, m.modelId]),
        ),
      ],
    },
    keys: keys.map(toProviderKeyItem),
    models: activeModels,
    inactiveModels,
  };
}

export async function fetchModelRegistry(
  _idToken: string,
  params: {
    provider?: string;
    category?: string;
    capability?: string;
    access?: string;
    q?: string;
    includeInactive?: boolean;
  } = {},
): Promise<{ models: ProviderModelItem[]; totalRegistrySize: number }> {
  const models = queryModelRegistry({
    providerId: params.provider,
    category: params.category as ModelCategory | undefined,
    capability: params.capability as ProviderCapability | undefined,
    accessType: params.access as ModelAccessType | undefined,
    query: params.q,
    includeInactive: params.includeInactive,
  });
  return {
    models,
    totalRegistrySize: MODEL_REGISTRY.length,
  };
}

export async function addProviderKey(
  _idToken: string,
  providerId: string,
  input: {
    label?: string;
    value: string;
    makeDefault?: boolean;
    customBaseUrl?: string | null;
  },
): Promise<ProviderKeyItem> {
  const normalized = providerId.trim().toLowerCase();
  const provider = findCatalogProvider(normalized);
  if (!provider) {
    throw new ProviderCenterApiError("Provider not found.", "provider_not_found", 404);
  }
  if (provider.role === "no_public_api") {
    throw new ProviderCenterApiError(
      "This provider does not offer an official public API.",
      "no_public_api",
      400,
    );
  }
  const rawValue = input.value.trim();
  if (!rawValue || rawValue.length > 4096) {
    throw new ProviderCenterApiError(
      "Enter a valid API key value.",
      "invalid_key_value",
      400,
    );
  }
  if (provider.id === "cloudflare" && !parseCloudflareCredential(rawValue)) {
    throw new ProviderCenterApiError(
      "Invalid Cloudflare key format. Save your credential as accountId:apiToken.",
      "invalid_key_value",
      400,
    );
  }

  const defaultModels = getModelsForProvider(provider.id, false)
    .filter((m) => m.category === "text_chat" && m.availability === "active")
    .map((m) => m.modelId);

  const created = await addBrowserVaultKey(provider.id, {
    label: input.label,
    value: rawValue,
    makeDefault: input.makeDefault,
    models: defaultModels,
    customBaseUrl: input.customBaseUrl ?? null,
  });
  return toProviderKeyItem(created);
}

export async function updateProviderKey(
  _idToken: string,
  providerId: string,
  keyId: string,
  input: {
    label?: string;
    value?: string;
    isDefault?: boolean;
    customBaseUrl?: string | null;
  },
): Promise<ProviderKeyItem> {
  if (
    providerId.trim().toLowerCase() === "cloudflare" &&
    input.value !== undefined &&
    !parseCloudflareCredential(input.value)
  ) {
    throw new ProviderCenterApiError(
      "Invalid Cloudflare key format. Save your credential as accountId:apiToken.",
      "invalid_key_value",
      400,
    );
  }
  const updated = await updateBrowserVaultKey(providerId, keyId, input);
  if (!updated) {
    throw new ProviderCenterApiError("API key not found.", "key_not_found", 404);
  }
  return toProviderKeyItem(updated);
}

export async function setDefaultProviderKey(
  _idToken: string,
  providerId: string,
  keyId: string,
): Promise<ProviderKeyItem> {
  const updated = await setDefaultBrowserVaultKey(providerId, keyId);
  if (!updated) {
    throw new ProviderCenterApiError("API key not found.", "key_not_found", 404);
  }
  return toProviderKeyItem(updated);
}

export async function deleteProviderKey(
  _idToken: string,
  providerId: string,
  keyId: string,
): Promise<void> {
  const deleted = await deleteBrowserVaultKey(providerId, keyId);
  if (!deleted) {
    throw new ProviderCenterApiError("API key not found.", "key_not_found", 404);
  }
}

export async function fetchProviderLiveModels(
  _idToken: string,
  providerId: string,
  keyId?: string,
): Promise<LiveModelsResponse> {
  const normalized = providerId.trim().toLowerCase();
  const secret = await getDefaultBrowserKeySecret(normalized, keyId);
  if (!secret) {
    throw new ProviderCenterApiError(
      "Add an API key for this provider first.",
      "missing_key",
      404,
    );
  }
  const result = await fetchLiveModelsDirect(
    normalized,
    secret.value,
    secret.customBaseUrl,
  );
  return {
    providerId: normalized,
    keyId: secret.id,
    supported: result.supported,
    models: result.models,
    ...(result.httpStatus ? { httpStatus: result.httpStatus } : {}),
    ...(result.error ? { error: result.error } : {}),
  };
}

export async function addProviderKeyModel(
  _idToken: string,
  _providerId: string,
  keyId: string,
  modelId: string,
): Promise<ProviderKeyItem> {
  const updated = await addBrowserVaultKeyModel(keyId, modelId);
  if (!updated) {
    throw new ProviderCenterApiError("Could not save model.", "model_save_failed", 400);
  }
  return toProviderKeyItem(updated);
}

export async function removeProviderKeyModel(
  _idToken: string,
  _providerId: string,
  keyId: string,
  modelId: string,
): Promise<ProviderKeyItem> {
  const updated = await removeBrowserVaultKeyModel(keyId, modelId);
  if (!updated) {
    throw new ProviderCenterApiError(
      "Could not remove model.",
      "model_remove_failed",
      400,
    );
  }
  return toProviderKeyItem(updated);
}

export async function testOfficialProviderConnection(
  _idToken: string,
  providerId: string,
  options: {
    keyId?: string;
    includeGenerationTest?: boolean;
    modelId?: string;
  } = {},
): Promise<ProviderConnectionTestRecord> {
  const uid = requireSignedInUid();
  const normalized = providerId.trim().toLowerCase();
  const provider = findCatalogProvider(normalized);
  if (!provider) {
    throw new ProviderCenterApiError("Provider not found.", "provider_not_found", 404);
  }

  const secret = await getDefaultBrowserKeySecret(normalized, options.keyId);
  const direct = await testProviderConnectionDirect({
    providerId: normalized,
    apiKey: secret?.value ?? null,
    customBaseUrl: secret?.customBaseUrl ?? null,
    includeGenerationTest: options.includeGenerationTest,
    modelId: options.modelId,
  });

  if (secret) {
    if (direct.authenticated) {
      await clearBrowserKeyFailure(secret.id);
    } else if (direct.httpStatus === 401 || direct.httpStatus === 403) {
      await recordBrowserKeyFailure(secret.id, direct.httpStatus);
    } else if (direct.httpStatus === 429) {
      await recordBrowserKeyFailure(secret.id, 429);
    }
  }

  const col = diagnosticsCollection(uid);
  const recordRef = doc(col);
  const testedAt = Date.now();
  const record: ProviderConnectionTestRecord = {
    id: recordRef.id,
    providerId: provider.id,
    providerName: provider.name,
    endpointUrl: direct.endpointUrl ?? provider.connectionDetails.apiBaseUrl,
    authMethod: provider.connectionDetails.authMethod,
    endpointVerificationStatus: provider.connectionDetails.verificationStatus,
    outcome: direct.outcome,
    authenticated: direct.authenticated,
    httpStatus: direct.httpStatus,
    networkLatencyMs: direct.networkLatencyMs,
    apiResponseTimeMs: direct.apiResponseTimeMs,
    modelGenerationTimeMs: direct.modelGenerationTimeMs,
    generationTested: direct.generationTested,
    generationModel: direct.generationModel,
    passesThroughBackend: false,
    externalProxy: secret?.customBaseUrl ?? null,
    errorMessage: direct.errorMessage,
    testedAt,
  };

  await setDoc(recordRef, record).catch(() => undefined);
  return record;
}

export async function fetchProviderDiagnosticsHistory(
  _idToken: string,
  limitCount = 40,
): Promise<{
  history: ProviderConnectionTestRecord[];
  latestByProvider: ProviderConnectionTestRecord[];
}> {
  const uid = requireSignedInUid();
  const col = diagnosticsCollection(uid);
  const snap = await getDocs(
    query(col, orderBy("testedAt", "desc"), fsLimit(Math.min(100, Math.max(1, limitCount)))),
  );
  const history = snap.docs.map((d) => parseDiagDoc(d.id, d.data()));
  const latestMap = new Map<string, ProviderConnectionTestRecord>();
  for (const item of history) {
    if (!latestMap.has(item.providerId)) {
      latestMap.set(item.providerId, item);
    }
  }
  return {
    history,
    latestByProvider: [...latestMap.values()],
  };
}

export async function clearProviderDiagnosticsHistory(
  _idToken: string,
): Promise<{ cleared: number }> {
  const uid = requireSignedInUid();
  if (!firestore) return { cleared: 0 };
  const col = diagnosticsCollection(uid);
  const snap = await getDocs(col);
  let cleared = 0;
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(firestore);
    for (const d of snap.docs.slice(i, i + 400)) {
      batch.delete(d.ref);
      cleared += 1;
    }
    await batch.commit();
  }
  return { cleared };
}

export async function fetchSmartProviderRecommendations(
  idToken: string,
  task: RecommendationTask,
  priority: RecommendationPriority = "balanced",
): Promise<{
  task: RecommendationTask;
  priority: RecommendationPriority;
  recommendations: ProviderRecommendationItem[];
}> {
  const [keys, diag] = await Promise.all([
    listBrowserVaultKeys(),
    fetchProviderDiagnosticsHistory(idToken, 60).catch(() => ({
      history: [],
      latestByProvider: [],
    })),
  ]);

  const keysByProvider = new Map<string, BrowserVaultKeyMetadata[]>();
  for (const k of keys) {
    const arr = keysByProvider.get(k.provider) ?? [];
    arr.push(k);
    keysByProvider.set(k.provider, arr);
  }
  const latestDiag = new Map(diag.latestByProvider.map((r) => [r.providerId, r]));

  const items: ProviderRecommendationItem[] = [];
  if (task === "video_generation") {
    return { task, priority, recommendations: [] };
  }
  for (const provider of PROVIDER_CATALOG) {
    if (provider.role === "no_public_api") continue;
    if (isVideoOnlyProvider(provider)) continue;
    if (!provider.capabilities.includes(task)) continue;

    const pKeys = keysByProvider.get(provider.id) ?? [];
    const rawStatus = computeConnectionStatus(pKeys, true);
    const connectionStatus: ProviderRecommendationItem["connectionStatus"] =
      rawStatus === "unavailable" ? "not_configured" : rawStatus;
    const hasReadyKey = connectionStatus === "connected";
    const hasFreeTier =
      provider.accessTypes.includes("free") ||
      provider.accessTypes.includes("free_tier");
    const verifiedOfficial =
      provider.connectionDetails.verificationStatus === "verified_official";
    const corsBlocked = isProviderCorsBlocked(provider.id);
    const d = latestDiag.get(provider.id);

    let score = 40;
    const reasons: string[] = [];

    if (hasReadyKey) {
      score += 30;
      reasons.push("Connected in your encrypted browser Vault.");
    }
    if (!corsBlocked) {
      score += 12;
      reasons.push("Direct browser connection supported (Zero Server AI).");
    } else {
      score -= 10;
      reasons.push("CORS-restricted in browsers; works via OpenRouter or custom relay.");
    }
    if (verifiedOfficial) score += 8;
    if (provider.chatAdapterReady && (task === "chat" || task === "code")) score += 8;

    if (priority === "cost" && hasFreeTier) {
      score += 18;
      reasons.push("Offers free tier / low-cost models.");
    } else if (hasFreeTier) {
      score += 6;
    }

    const latency = d?.apiResponseTimeMs ?? d?.networkLatencyMs ?? null;
    if (priority === "speed" && latency !== null) {
      if (latency < 500) {
        score += 16;
        reasons.push(`Fast measured direct latency (${latency} ms).`);
      } else if (latency < 1200) {
        score += 8;
      }
    }

    const suggestedModels = getModelsForProvider(provider.id, false)
      .filter((m) => m.capabilities.includes(task))
      .slice(0, 4)
      .map((m) => ({
        modelId: m.modelId,
        modelName: m.modelName,
        accessType: m.accessType,
      }));

    items.push({
      providerId: provider.id,
      providerName: provider.name,
      score: Math.max(0, Math.min(100, Math.round(score))),
      connectionStatus,
      hasReadyKey,
      hasFreeTier,
      chatAdapterReady: provider.chatAdapterReady,
      verifiedOfficial,
      measuredNetworkMs: d?.networkLatencyMs ?? null,
      measuredApiMs: d?.apiResponseTimeMs ?? null,
      measuredGenerationMs: d?.modelGenerationTimeMs ?? null,
      lastTestedAt: d?.testedAt ?? null,
      suggestedModels,
      reasons,
    });
  }

  items.sort((a, b) => b.score - a.score || a.providerName.localeCompare(b.providerName));

  return {
    task,
    priority,
    recommendations: items.slice(0, 18),
  };
}

export async function fetchEnvMigrationStatus(
  _idToken: string,
): Promise<EnvMigrationStatus> {
  // Zero Server AI Architecture: server environment secrets are no longer used.
  return {
    hasMigratableEnvKeys: false,
    providers: [
      { providerId: "cloudinary", providerName: "Cloudinary", envCount: 0, alreadyInVaultCount: 0 },
      { providerId: "cloudflare", providerName: "Cloudflare Workers AI", envCount: 0, alreadyInVaultCount: 0 },
      { providerId: "agnes", providerName: "Agnes AI", envCount: 0, alreadyInVaultCount: 0 },
      { providerId: "z-ai", providerName: "Z.ai (GLM)", envCount: 0, alreadyInVaultCount: 0 },
    ],
  };
}

export async function migrateEnvSecretsToVault(
  idToken: string,
): Promise<EnvMigrationResult> {
  const summary = await fetchEnvMigrationStatus(idToken);
  return {
    imported: 0,
    skippedDuplicates: 0,
    byProvider: {},
    summary,
  };
}