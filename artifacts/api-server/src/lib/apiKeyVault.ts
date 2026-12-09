import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import {
  FieldValue,
  Timestamp,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase-admin/firestore";
import { API_KEY_PROVIDER_REGISTRY, chatProviderForModel } from "./chatAdapters";
import { findCatalogProvider, getCatalogProviderKeyLimit } from "./providerCatalog";
import { getFirebaseAdmin, requireEncryptionKey } from "./firebaseAdmin";
import {
  KeyPoolHttpError,
  type KeyPoolAttempt,
  type KeyPoolErrorCode,
  type KeyPoolProvider,
  type KeyPoolResult,
} from "./keyPool";

export const BUILT_IN_PROVIDERS = [
  { id: "agnes", name: "Agnes", category: "image", adapter: "agnes", enabled: true, rotationOrder: 0 },
  { id: "glm", name: "GLM", category: "image", adapter: "glm", enabled: true, rotationOrder: 1 },
  { id: "zsky", name: "ZSky", category: "image", adapter: "zsky", enabled: false, rotationOrder: 2 },
  { id: "pollinations", name: "Pollinations", category: "image", adapter: "pollinations", enabled: true, rotationOrder: 3 },
  { id: "cloudinary", name: "Cloudinary", category: "storage", adapter: "cloudinary", enabled: true, rotationOrder: 0 },
] as const;
export type ProviderKey = string;
export type ProviderCategory = "image" | "storage";
export type ProviderAdapter =
  | "agnes"
  | "glm"
  | "zsky"
  | "pollinations"
  | "cloudinary"
  | "openai-compatible";
export type ProviderConfig = {
  id: string;
  name: string;
  category: ProviderCategory;
  adapter: ProviderAdapter;
  enabled: boolean;
  rotationOrder: number;
  baseUrl?: string;
  model?: string;
  builtIn: boolean;
  secretFallback?: string;
};
export type ProviderKeyStatus = "ready" | "failing" | "cooldown";
export type SecretModelType = "images" | "video" | "text";
export type VaultKeyUsage = "chat";

type EncryptedFields = {
  iv: string;
  tag: string;
  ciphertext: string;
};

type StoredKey = DocumentData & {
  provider?: unknown;
  label?: unknown;
  modelType?: unknown;
  modelName?: unknown;
  usage?: unknown;
  description?: unknown;
  models?: unknown;
  enabled?: unknown;
  isDefault?: unknown;
  createdAt?: unknown;
  failureStatus?: unknown;
  cooldownUntil?: unknown;
  iv?: unknown;
  tag?: unknown;
  ciphertext?: unknown;
};

export type VaultKeyMetadata = {
  id: string;
  provider: ProviderKey;
  providerName: string | null;
  label: string;
  modelType: SecretModelType | null;
  modelName: string | null;
  usage: VaultKeyUsage | null;
  chatSupported: boolean;
  description: string | null;
  models: string[];
  maskedValue: string;
  enabled: boolean;
  isDefault: boolean;
  createdAt: number;
  status: ProviderKeyStatus;
  cooldownUntil?: number;
};

export type GenerationKey = {
  id: string;
  value: string;
};

export function providerForSecretName(name: string): "agnes" | "glm" | "gemini" | "custom" {
  const normalizedName = name.trim().toUpperCase();
  if (/^GEMINI_/.test(normalizedName)) return "gemini";
  const match = /^(AGNES|GLM)_API_KEY(?:_([1-9]\d*))?$/.exec(normalizedName);
  if (match?.[1] === "AGNES") return "agnes";
  if (match?.[1] === "GLM") return "glm";
  return "custom";
}

export type ProviderGenerationKeys = Record<
  string,
  { hasVaultKeys: boolean; keys: GenerationKey[] }
>;

const LEGACY_PROVIDERS = ["zsky", "agnes", "glm"] as const;
const legacyFields: Record<(typeof LEGACY_PROVIDERS)[number], string> = {
  zsky: "zsky_keys",
  agnes: "agnes_keys",
  glm: "glm_keys",
};
const rotationOffsets = new Map<string, number>();

function encryptValue(value: string): EncryptedFields {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", requireEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return {
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

function decryptValue(data: StoredKey): string {
  if (
    typeof data.iv !== "string" ||
    typeof data.tag !== "string" ||
    typeof data.ciphertext !== "string"
  ) {
    throw new Error("An encrypted provider key is incomplete.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    requireEncryptionKey(),
    Buffer.from(data.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(data.tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(data.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

function tryDecryptValue(data: StoredKey): string | null {
  try {
    return decryptValue(data);
  } catch {
    return null;
  }
}

export function decryptVaultSecret(data: Record<string, unknown>): string {
  return decryptValue(data as StoredKey);
}

function providerKeysCollection(uid: string, provider: ProviderKey) {
  const { db } = getFirebaseAdmin();
  return db
    .collection("users")
    .doc(uid)
    .collection("providerKeys")
    .doc(provider)
    .collection("keys");
}

function userDocument(uid: string) {
  const { db } = getFirebaseAdmin();
  return db.collection("users").doc(uid);
}

function userProvidersCollection(uid: string) {
  return getFirebaseAdmin().db.collection("users").doc(uid).collection("providers");
}

function userProviderKeysCollection(uid: string, provider: ProviderKey) {
  const { db } = getFirebaseAdmin();
  return db.collection("users").doc(uid).collection("providerKeys")
    .doc(provider).collection("keys");
}

function isProviderId(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
}

export function isValidVaultModelId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= 200 &&
    !/\s/.test(value.trim())
  );
}

function envFallbackFor(_adapter: ProviderAdapter): string | undefined {
  // All provider credentials are user-owned in Provider Center Vault (BYOK).
  return undefined;
}

export async function listProviderConfigs(uid: string): Promise<ProviderConfig[]> {
  const snapshots = await userProvidersCollection(uid).get();
  const savedById = new Map(snapshots.docs.map((snapshot) => [snapshot.id, snapshot.data()]));
  const defaults: ProviderConfig[] = BUILT_IN_PROVIDERS.map((provider) => {
    const saved = savedById.get(provider.id);
    const config = {
      id: provider.id,
      name: typeof saved?.name === "string" ? saved.name : provider.name,
      category: provider.category,
      adapter: (typeof saved?.adapter === "string" ? saved.adapter : provider.adapter) as ProviderAdapter,
      enabled: provider.id === "agnes" || provider.id === "glm"
        ? true
        : typeof saved?.enabled === "boolean" ? saved.enabled : provider.enabled,
      rotationOrder: typeof saved?.rotationOrder === "number" ? saved.rotationOrder : provider.rotationOrder,
      ...(typeof saved?.baseUrl === "string" ? { baseUrl: saved.baseUrl } : {}),
      ...(typeof saved?.model === "string" ? { model: saved.model } : {}),
      builtIn: true,
      ...(envFallbackFor(provider.adapter) ? { secretFallback: envFallbackFor(provider.adapter) } : {}),
    };
    return config;
  });
  const custom: ProviderConfig[] = snapshots.docs.flatMap((snapshot) => {
    if (BUILT_IN_PROVIDERS.some((provider) => provider.id === snapshot.id)) return [];
    const data = snapshot.data();
    if (!isProviderId(snapshot.id) || typeof data.name !== "string" ||
      (data.category !== "image" && data.category !== "storage") ||
      typeof data.adapter !== "string") return [];
    return [{
      id: snapshot.id,
      name: data.name,
      category: data.category,
      adapter: data.adapter as ProviderAdapter,
      enabled: data.enabled === true,
      rotationOrder: Number(data.rotationOrder) || 0,
      ...(typeof data.baseUrl === "string" ? { baseUrl: data.baseUrl } : {}),
      ...(typeof data.model === "string" ? { model: data.model } : {}),
      builtIn: false,
    }];
  });
  return [...defaults, ...custom].sort((a, b) =>
    a.category === b.category
      ? a.rotationOrder - b.rotationOrder || a.name.localeCompare(b.name)
      : a.category.localeCompare(b.category),
  );
}

function createdAtMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return Date.now();
}

function cooldownMillis(value: unknown): number | undefined {
  if (value instanceof Timestamp) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return undefined;
}

function metadataFromSnapshot(
  snapshot: QueryDocumentSnapshot,
  provider: ProviderKey,
  now = Date.now(),
): VaultKeyMetadata {
  const data = snapshot.data() as StoredKey;
  const secret = tryDecryptValue(data);
  const storedProvider = typeof data.provider === "string" ? data.provider : null;
  const cooldownUntil = cooldownMillis(data.cooldownUntil);
  const status: ProviderKeyStatus =
    secret === null || data.failureStatus === "failing"
      ? "failing"
      : cooldownUntil && cooldownUntil > now
        ? "cooldown"
        : "ready";
  return {
    id: snapshot.id,
    provider,
    providerName: storedProvider
      ? API_KEY_PROVIDER_REGISTRY.find((item) => item.id === storedProvider)?.label ??
        findCatalogProvider(storedProvider)?.name ??
        null
      : findCatalogProvider(provider)?.name ?? null,
    label: typeof data.label === "string" ? data.label : "API key",
    modelType: data.modelType === "images" || data.modelType === "video" || data.modelType === "text"
      ? data.modelType
      : null,
    modelName: typeof data.modelName === "string" ? data.modelName : null,
    usage: data.usage === "chat" ? "chat" : null,
    chatSupported: data.usage === "chat" &&
      typeof data.modelName === "string" &&
      chatProviderForModel(data.modelName) !== null,
    description: typeof data.description === "string" && data.description.trim()
      ? data.description
      : null,
    models: Array.isArray(data.models)
      ? [...new Set(data.models.filter(isValidVaultModelId).map((m) => m.trim()))]
      : [],
    maskedValue:
      secret === null
        ? "•••• (re-enter key)"
        : secret.length > 4
          ? `••••••${secret.slice(-4)}`
          : "••••",
    enabled: data.enabled === true,
    isDefault: data.isDefault === true,
    createdAt: createdAtMillis(data.createdAt),
    status,
    ...(status === "cooldown" && cooldownUntil ? { cooldownUntil } : {}),
  };
}

async function migrateLegacyKeys(uid: string): Promise<void> {
  const userRef = userDocument(uid);
  const snapshot = await userRef.get();
  if (!snapshot.exists) return;
  const data = snapshot.data() ?? {};
  const hasLegacyFields = LEGACY_PROVIDERS.some((provider) => legacyFields[provider] in data);
  if (!hasLegacyFields) return;
  const legacy = LEGACY_PROVIDERS.flatMap((provider) => {
    const values = data[legacyFields[provider]];
    return Array.isArray(values)
      ? values
          .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
          .map((value, index) => ({ provider, value: value.trim(), index }))
      : [];
  });
  const { db } = getFirebaseAdmin();
  for (let offset = 0; offset < legacy.length; offset += 400) {
    const batch = db.batch();
    for (const item of legacy.slice(offset, offset + 400)) {
      const keyId = `legacy_${createHash("sha256")
        .update(`${item.provider}\0${item.index}\0${item.value}`)
        .digest("hex")
        .slice(0, 40)}`;
      batch.set(
        providerKeysCollection(uid, item.provider).doc(keyId),
        {
          label: `Imported key ${item.index + 1}`,
          enabled: true,
          createdAt: Timestamp.now(),
          ...encryptValue(item.value),
        },
        { merge: true },
      );
    }
    await batch.commit();
  }

  await userRef.update({
    zsky_keys: FieldValue.delete(),
    agnes_keys: FieldValue.delete(),
    glm_keys: FieldValue.delete(),
  });
}

async function listUserVaultProviderIds(uid: string): Promise<string[]> {
  const { db } = getFirebaseAdmin();
  const baseIds = new Set<string>(["custom", "gemini"]);
  try {
    const providerRefs = await db
      .collection("users")
      .doc(uid)
      .collection("providerKeys")
      .listDocuments();
    for (const ref of providerRefs) {
      if (ref.id) baseIds.add(ref.id);
    }
  } catch {
    // Fallback to configured providers only if listDocuments is unavailable.
    const providers = await listProviderConfigs(uid).catch(() => []);
    for (const provider of providers) {
      baseIds.add(provider.id);
    }
  }
  return [...baseIds];
}

async function readProviderSnapshots(uid: string, provider: ProviderKey) {
  return providerKeysCollection(uid, provider).get();
}

export async function listVaultKeys(uid: string): Promise<VaultKeyMetadata[]> {
  await migrateLegacyKeys(uid);
  const providerIds = await listUserVaultProviderIds(uid);
  const snapshots = await Promise.all(
    providerIds.map((provider) => readProviderSnapshots(uid, provider)),
  );
  return snapshots.flatMap((snapshot, index) => snapshot.docs.map((document) =>
    metadataFromSnapshot(document, providerIds[index] ?? ""),
  ));
}

export async function getGenerationKeys(
  uid: string,
  providers?: ProviderConfig[],
): Promise<ProviderGenerationKeys> {
  await migrateLegacyKeys(uid);
  const imageProviders = (providers ?? await listProviderConfigs(uid))
    .filter((provider) => provider.category === "image" && provider.enabled);
  const snapshots = await Promise.all(imageProviders.map((provider) => readProviderSnapshots(uid, provider.id)));
  const result: ProviderGenerationKeys = {};
  for (let index = 0; index < imageProviders.length; index += 1) {
    const provider = imageProviders[index]?.id;
    const snapshot = snapshots[index];
    if (!provider || !snapshot) continue;
    const allDocs = [...snapshot.docs].sort((left, right) => {
      const leftLabel = String((left.data() as StoredKey).label ?? "");
      const rightLabel = String((right.data() as StoredKey).label ?? "");
      return leftLabel.localeCompare(rightLabel, undefined, { numeric: true }) ||
        left.id.localeCompare(right.id);
    });
    const eligible = allDocs
      .filter((document) => {
        const data = document.data() as StoredKey;
        const cooldownUntil = cooldownMillis(data.cooldownUntil);
        return (
          data.enabled === true &&
          data.failureStatus !== "failing" &&
          (!cooldownUntil || cooldownUntil <= Date.now())
        );
      })
      .flatMap((document) => {
        const value = tryDecryptValue(document.data() as StoredKey);
        return value ? [{ id: document.id, value }] : [];
      });

    const rotationKey = `${uid}:${provider}`;
    const offset = rotationOffsets.get(rotationKey) ?? 0;
    const rotated =
      eligible.length > 0
        ? [...eligible.slice(offset % eligible.length), ...eligible.slice(0, offset % eligible.length)]
        : [];
    if (rotated.length > 0) {
      rotationOffsets.set(rotationKey, (offset + 1) % rotated.length);
    }
    result[provider] = {
      hasVaultKeys: allDocs.some((document) => (document.data() as StoredKey).enabled === true),
      keys: rotated,
    };
  }
  return result;
}

export async function createVaultKey(
  uid: string,
  provider: ProviderKey,
  label: string,
  value: string,
  modelType: SecretModelType | null = null,
  description: string | null = null,
  modelName: string | null = null,
  usage: VaultKeyUsage | null = null,
  providerId: string | null = null,
): Promise<VaultKeyMetadata> {
  const keyRef = userProviderKeysCollection(uid, provider).doc();
  const { db } = getFirebaseAdmin();
  await keyRef.set({
    label: modelName === null ? label.trim() : modelName,
    modelType,
    ...(modelName === null ? {} : { modelName }),
    ...(usage === null ? {} : { usage }),
    ...(providerId === null ? {} : { provider: providerId }),
    description: description?.trim() || null,
    enabled: true,
    createdAt: FieldValue.serverTimestamp(),
    ...encryptValue(value.trim()),
  });
  const saved = await keyRef.get();
  return metadataFromSnapshot(saved as QueryDocumentSnapshot, provider);
}

export async function updateVaultKeyValue(
  uid: string,
  provider: ProviderKey,
  keyId: string,
  value: string,
): Promise<VaultKeyMetadata | null> {
  const keyRef = userProviderKeysCollection(uid, provider).doc(keyId);
  const snapshot = await keyRef.get();
  if (!snapshot.exists) return null;

  await keyRef.update({
    ...encryptValue(value.trim()),
    enabled: true,
    failureStatus: FieldValue.delete(),
    cooldownUntil: FieldValue.delete(),
  });
  const updated = await keyRef.get();
  return metadataFromSnapshot(updated as QueryDocumentSnapshot, provider);
}

export async function updateVaultKey(
  uid: string,
  provider: ProviderKey,
  keyId: string,
  input: {
    label?: string;
    modelType?: SecretModelType | null;
    description?: string | null;
    value?: string | null;
    modelName?: string;
    usage?: VaultKeyUsage | null;
    provider?: string;
    models?: string[];
  },
): Promise<VaultKeyMetadata | null> {
  const keyRef = userProviderKeysCollection(uid, provider).doc(keyId);
  const fields: DocumentData = {
    ...(input.label === undefined ? {} : { label: input.label.trim() }),
    ...(input.modelType === undefined ? {} : { modelType: input.modelType }),
    ...(input.description === undefined
      ? {}
      : { description: input.description?.trim() || null }),
    ...(input.modelName === undefined ? {} : { modelName: input.modelName }),
    ...(input.usage === undefined ? {} : { usage: input.usage }),
    ...(input.models === undefined ? {} : { models: [...new Set(input.models)] }),
    ...(input.value
      ? {
          ...encryptValue(input.value.trim()),
          enabled: true,
          failureStatus: FieldValue.delete(),
          cooldownUntil: FieldValue.delete(),
        }
      : {}),
  };

  if (input.provider && input.provider !== provider) {
    const { db } = getFirebaseAdmin();
    const destinationRef = userProviderKeysCollection(uid, input.provider).doc(keyId);
    const moved = await db.runTransaction(async (transaction) => {
      const [source, destination] = await Promise.all([
        transaction.get(keyRef),
        transaction.get(destinationRef),
      ]);
      if (!source.exists) return false;
      if (destination.exists) throw new Error("The destination API key already exists.");
      const movedData: DocumentData = {
        ...source.data(),
        ...fields,
        provider: input.provider,
      };
      if (input.value) {
        delete movedData.failureStatus;
        delete movedData.cooldownUntil;
      }
      transaction.set(destinationRef, movedData);
      transaction.delete(keyRef);
      return true;
    });
    if (!moved) return null;
    const movedSnapshot = await destinationRef.get();
    return metadataFromSnapshot(movedSnapshot as QueryDocumentSnapshot, input.provider);
  }

  const snapshot = await keyRef.get();
  if (!snapshot.exists) return null;
  await keyRef.update({
    ...fields,
    ...(input.provider === undefined ? {} : { provider: input.provider }),
  });
  const updated = await keyRef.get();
  return metadataFromSnapshot(updated as QueryDocumentSnapshot, input.provider ?? provider);
}

export async function getVaultKeyValue(
  uid: string,
  provider: ProviderKey,
  keyId: string,
): Promise<string | null> {
  const snapshot = await userProviderKeysCollection(uid, provider).doc(keyId).get();
  if (!snapshot.exists) return null;
  return tryDecryptValue(snapshot.data() as StoredKey);
}

export type ChatVaultEntry = {
  id: string;
  provider: ProviderKey;
  modelName: string;
  value: string;
  enabled: boolean;
  failed: boolean;
  cooldownUntil?: number;
};

export async function getChatVaultEntry(
  uid: string,
  provider: ProviderKey,
  keyId: string,
  selectedModelName?: string,
): Promise<ChatVaultEntry | null> {
  const snapshot = await userProviderKeysCollection(uid, provider).doc(keyId).get();
  if (!snapshot.exists) return null;
  const data = snapshot.data() as StoredKey;
  const legacyModelName =
    data.usage === "chat" && typeof data.modelName === "string"
      ? data.modelName
      : null;
  const savedModels = Array.isArray(data.models)
    ? data.models.filter(isValidVaultModelId).map((m) => m.trim())
    : [];
  const modelName = selectedModelName ??
    legacyModelName ??
    (savedModels.length === 1 ? savedModels[0] : null);
  if (
    !modelName ||
    (modelName !== legacyModelName && !savedModels.includes(modelName))
  ) return null;
  const value = tryDecryptValue(data);
  if (!value) return null;
  const cooldownUntil = cooldownMillis(data.cooldownUntil);
  return {
    id: snapshot.id,
    provider,
    modelName,
    value,
    enabled: data.enabled === true,
    failed: data.failureStatus === "failing",
    ...(cooldownUntil ? { cooldownUntil } : {}),
  };
}

export type ChatVaultKeyMetadata = {
  id: string;
  provider: ProviderKey;
  providerName: string;
  modelName: string;
  enabled: boolean;
  failed: boolean;
  cooldownUntil?: number;
};

export async function listChatVaultKeys(uid: string): Promise<ChatVaultKeyMetadata[]> {
  await migrateLegacyKeys(uid);
  const providerIds = await listUserVaultProviderIds(uid);
  const snapshots = await Promise.all(
    providerIds.map((provider) => readProviderSnapshots(uid, provider)),
  );
  return snapshots.flatMap((snapshot, index) => snapshot.docs.flatMap((document) => {
    const data = document.data() as StoredKey;
    const cooldownUntil = cooldownMillis(data.cooldownUntil);
    const provider = providerIds[index] ?? "";
    const legacyModelName =
      data.usage === "chat" && typeof data.modelName === "string"
        ? data.modelName
        : null;
    const models = Array.isArray(data.models)
      ? data.models.filter(isValidVaultModelId).map((m) => m.trim())
      : [];
    const modelNames = [...new Set([
      ...models,
      ...(legacyModelName ? [legacyModelName] : []),
    ])];
    const providerName =
      API_KEY_PROVIDER_REGISTRY.find((option) => option.id === provider)?.label ??
      findCatalogProvider(provider)?.name ??
      provider;
    return modelNames.map((modelName) => ({
      id: document.id,
      provider,
      providerName,
      modelName,
      enabled: data.enabled === true,
      failed: data.failureStatus === "failing",
      ...(cooldownUntil ? { cooldownUntil } : {}),
    }));
  }));
}

export async function deleteVaultKey(
  uid: string,
  provider: ProviderKey,
  keyId: string,
): Promise<boolean> {
  const keyRef = userProviderKeysCollection(uid, provider).doc(keyId);
  const snapshot = await keyRef.get();
  if (!snapshot.exists) return false;
  await keyRef.delete();
  return true;
}

export async function recordProviderKeyFailure(
  uid: string,
  provider: ProviderKey,
  keyId: string,
  status: number | null,
): Promise<void> {
  if (keyId === "environment") return;
  const keyRef = userProviderKeysCollection(uid, provider).doc(keyId);
  if (status === 401 || status === 403) {
    await keyRef.update({ failureStatus: "failing" });
    return;
  }
  if (status === 429) {
    await keyRef.update({
      cooldownUntil: Timestamp.fromMillis(Date.now() + 60_000),
    });
  }
}

export async function clearProviderKeyCooldown(
  uid: string,
  provider: ProviderKey,
  keyId: string,
): Promise<void> {
  if (keyId === "environment") return;
  await userProviderKeysCollection(uid, provider).doc(keyId).update({
    failureStatus: FieldValue.delete(),
    cooldownUntil: FieldValue.delete(),
  });
}

export type GeminiChatKey = { id: string; value: string };
export type GeminiChatKeyPool = {
  keys: GeminiChatKey[];
  hasAny: boolean;
  hasAuthFailed: boolean;
  hasCooldown: boolean;
};

export async function getGeminiChatKeyPool(uid: string): Promise<GeminiChatKeyPool> {
  const snapshot = await userProviderKeysCollection(uid, "gemini").get();
  const now = Date.now();
  const enabled = snapshot.docs.filter((document) => {
    const data = document.data() as StoredKey;
    return data.enabled === true;
  });
  const hasAuthFailed = enabled.length > 0 &&
    enabled.every((document) => {
      const data = document.data() as StoredKey;
      return data.failureStatus === "failing" || tryDecryptValue(data) === null;
    });
  const hasCooldown = enabled.some((document) => {
    const data = document.data() as StoredKey;
    const cooldownUntil = cooldownMillis(data.cooldownUntil);
    return data.failureStatus !== "failing" && Boolean(cooldownUntil && cooldownUntil > now);
  });
  const eligible = enabled
    .filter((document) => {
      const data = document.data() as StoredKey;
      const cooldownUntil = cooldownMillis(data.cooldownUntil);
      return data.failureStatus !== "failing" && (!cooldownUntil || cooldownUntil <= now);
    })
    .sort((left, right) => {
      const leftLabel = String((left.data() as StoredKey).label ?? "");
      const rightLabel = String((right.data() as StoredKey).label ?? "");
      return leftLabel.localeCompare(rightLabel, undefined, { numeric: true }) ||
        left.id.localeCompare(right.id);
    });
  return {
    keys: eligible.flatMap((document) => {
      const value = tryDecryptValue(document.data() as StoredKey);
      return value ? [{ id: document.id, value }] : [];
    }),
    hasAny: enabled.length > 0,
    hasAuthFailed,
    hasCooldown,
  };
}

export async function recordGeminiChatKeyFailure(
  uid: string,
  keyId: string,
  status: number | null,
): Promise<void> {
  await recordChatVaultKeyFailure(uid, "gemini", keyId, status);
}

export async function recordChatVaultKeyFailure(
  uid: string,
  provider: ProviderKey,
  keyId: string,
  status: number | null,
): Promise<void> {
  const keyRef = userProviderKeysCollection(uid, provider).doc(keyId);
  if (status === 401 || status === 403) {
    await keyRef.update({
      failureStatus: "failing",
      cooldownUntil: FieldValue.delete(),
    });
    return;
  }
  if (status === 429) {
    await keyRef.update({ cooldownUntil: Timestamp.fromMillis(Date.now() + 60_000) });
    return;
  }
  if (status === null || status >= 500) {
    await keyRef.update({ cooldownUntil: Timestamp.fromMillis(Date.now() + 30_000) });
  }
}

export async function clearGeminiChatKeyFailure(uid: string, keyId: string): Promise<void> {
  await clearChatVaultKeyFailure(uid, "gemini", keyId);
}

export async function clearChatVaultKeyFailure(
  uid: string,
  provider: ProviderKey,
  keyId: string,
): Promise<void> {
  await userProviderKeysCollection(uid, provider).doc(keyId).update({
    failureStatus: FieldValue.delete(),
    cooldownUntil: FieldValue.delete(),
  });
}

export class ProviderKeyLimitError extends Error {
  readonly code = "provider_key_limit_reached";
  readonly limit: number;
  readonly provider: string;

  constructor(provider: string, limit: number) {
    super(`Maximum ${limit} API keys allowed for ${provider}.`);
    this.provider = provider;
    this.limit = limit;
  }
}

export function getProviderKeyLimit(provider: ProviderKey): number | null {
  return getCatalogProviderKeyLimit(provider);
}

export async function listProviderVaultKeys(
  uid: string,
  provider: ProviderKey,
): Promise<VaultKeyMetadata[]> {
  await migrateLegacyKeys(uid);
  const snapshot = await readProviderSnapshots(uid, provider);
  const items = snapshot.docs.map((document) =>
    metadataFromSnapshot(document, provider),
  );
  return items.sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return a.createdAt - b.createdAt;
  });
}

export async function createProviderVaultKey(
  uid: string,
  provider: ProviderKey,
  input: {
    label?: string;
    value: string;
    makeDefault?: boolean;
    models?: string[];
  },
): Promise<VaultKeyMetadata> {
  const col = userProviderKeysCollection(uid, provider);
  // Scalable subcollection queries: supports unlimited keys per provider
  const [defaultSnap, countSnap] = await Promise.all([
    col.where("isDefault", "==", true).get(),
    col.count().get(),
  ]);
  const existingCount = countSnap.data().count;
  const shouldBeDefault = input.makeDefault === true || existingCount === 0;
  const { db } = getFirebaseAdmin();
  const keyRef = col.doc();
  const catalogProvider = findCatalogProvider(provider);
  const cleanLabel =
    input.label?.trim().slice(0, 80) ||
    `${catalogProvider?.name ?? provider} Key ${existingCount + 1}`;
  const cleanModels = Array.isArray(input.models)
    ? [...new Set(input.models.filter((m) => typeof m === "string" && m.trim().length > 0))]
    : [];

  const batch = db.batch();
  if (shouldBeDefault && !defaultSnap.empty) {
    for (const doc of defaultSnap.docs) {
      batch.update(doc.ref, { isDefault: false });
    }
  }
  batch.set(keyRef, {
    label: cleanLabel,
    provider,
    enabled: true,
    isDefault: shouldBeDefault,
    ...(cleanModels.length > 0 ? { models: cleanModels } : {}),
    createdAt: FieldValue.serverTimestamp(),
    ...encryptValue(input.value.trim()),
  });
  await batch.commit();
  const saved = await keyRef.get();
  return metadataFromSnapshot(saved as QueryDocumentSnapshot, provider);
}

export async function renameVaultKey(
  uid: string,
  provider: ProviderKey,
  keyId: string,
  label: string,
): Promise<VaultKeyMetadata | null> {
  const keyRef = userProviderKeysCollection(uid, provider).doc(keyId);
  const snapshot = await keyRef.get();
  if (!snapshot.exists) return null;
  await keyRef.update({ label: label.trim().slice(0, 80) });
  const updated = await keyRef.get();
  return metadataFromSnapshot(updated as QueryDocumentSnapshot, provider);
}

export async function setDefaultVaultKey(
  uid: string,
  provider: ProviderKey,
  keyId: string,
): Promise<VaultKeyMetadata | null> {
  const col = userProviderKeysCollection(uid, provider);
  const targetRef = col.doc(keyId);
  const [target, prevDefaults] = await Promise.all([
    targetRef.get(),
    col.where("isDefault", "==", true).get(),
  ]);
  if (!target.exists) return null;
  const { db } = getFirebaseAdmin();
  const batch = db.batch();
  for (const doc of prevDefaults.docs) {
    if (doc.id !== keyId) {
      batch.update(doc.ref, { isDefault: false });
    }
  }
  batch.update(targetRef, { isDefault: true });
  await batch.commit();
  const updated = await targetRef.get();
  return metadataFromSnapshot(updated as QueryDocumentSnapshot, provider);
}

export async function deleteProviderVaultKey(
  uid: string,
  provider: ProviderKey,
  keyId: string,
): Promise<boolean> {
  const col = userProviderKeysCollection(uid, provider);
  const targetRef = col.doc(keyId);
  const target = await targetRef.get();
  if (!target.exists) return false;
  const wasDefault = (target.data() as StoredKey).isDefault === true;
  await targetRef.delete();
  if (wasDefault) {
    const nextSnap = await col.limit(1).get();
    const remaining = nextSnap.docs[0];
    if (remaining) {
      await remaining.ref.update({ isDefault: true });
    }
  }
  return true;
}

export async function addProviderKeyModel(
  uid: string,
  provider: ProviderKey,
  keyId: string,
  modelId: string,
): Promise<VaultKeyMetadata | null> {
  const cleanModel = modelId.trim();
  if (!isValidVaultModelId(cleanModel)) return null;
  const keyRef = userProviderKeysCollection(uid, provider).doc(keyId);
  const snapshot = await keyRef.get();
  if (!snapshot.exists) return null;
  const data = snapshot.data() as StoredKey;
  const existing = Array.isArray(data.models)
    ? data.models.filter(isValidVaultModelId).map((m) => m.trim())
    : [];
  const nextModels = [...new Set([...existing, cleanModel])].slice(0, 100);
  await keyRef.update({ models: nextModels });
  const updated = await keyRef.get();
  return metadataFromSnapshot(updated as QueryDocumentSnapshot, provider);
}

export async function removeProviderKeyModel(
  uid: string,
  provider: ProviderKey,
  keyId: string,
  modelId: string,
): Promise<VaultKeyMetadata | null> {
  const cleanModel = modelId.trim();
  const keyRef = userProviderKeysCollection(uid, provider).doc(keyId);
  const snapshot = await keyRef.get();
  if (!snapshot.exists) return null;
  const data = snapshot.data() as StoredKey;
  const existing = Array.isArray(data.models)
    ? data.models.filter(isValidVaultModelId).map((m) => m.trim())
    : [];
  const nextModels = existing.filter((m) => m !== cleanModel);
  await keyRef.update({ models: nextModels });
  const updated = await keyRef.get();
  return metadataFromSnapshot(updated as QueryDocumentSnapshot, provider);
}

export async function getDefaultProviderKeySecret(
  uid: string,
  provider: ProviderKey,
  preferredKeyId?: string,
): Promise<{ id: string; value: string } | null> {
  await migrateLegacyKeys(uid);
  const snapshot = await readProviderSnapshots(uid, provider);
  if (snapshot.empty) return null;
  const docs = snapshot.docs.filter(
    (doc) => (doc.data() as StoredKey).enabled === true,
  );
  if (docs.length === 0) return null;
  const ordered = [
    ...(preferredKeyId ? docs.filter((d) => d.id === preferredKeyId) : []),
    ...docs.filter((d) => (d.data() as StoredKey).isDefault === true),
    ...docs,
  ];
  const seen = new Set<string>();
  for (const candidate of ordered) {
    if (seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    const value = tryDecryptValue(candidate.data() as StoredKey);
    if (value) {
      return { id: candidate.id, value };
    }
  }
  return null;
}


/* ==================== BATCH 28: CREDENTIAL PARSERS, USER VAULT FAILOVER POOL & ENV MIGRATION ==================== */

export type ParsedCloudflareCredential = {
  accountId: string;
  apiToken: string;
};

export function parseCloudflareCredential(
  raw: string | undefined | null,
): ParsedCloudflareCredential | null {
  const clean = String(raw ?? "").trim();
  if (!clean) return null;
  if (clean.startsWith("{")) {
    try {
      const obj = JSON.parse(clean) as Record<string, unknown>;
      const accountId = String(obj.accountId ?? obj.account_id ?? "").trim();
      const apiToken = String(obj.apiToken ?? obj.api_token ?? obj.token ?? "").trim();
      if (accountId && apiToken) return { accountId, apiToken };
    } catch {
      return null;
    }
  }
  const colonIdx = clean.indexOf(":");
  if (colonIdx > 0 && colonIdx < clean.length - 1) {
    const accountId = clean.slice(0, colonIdx).trim();
    const apiToken = clean.slice(colonIdx + 1).trim();
    if (accountId && apiToken) return { accountId, apiToken };
  }
  const pipeIdx = clean.indexOf("|");
  if (pipeIdx > 0 && pipeIdx < clean.length - 1) {
    const accountId = clean.slice(0, pipeIdx).trim();
    const apiToken = clean.slice(pipeIdx + 1).trim();
    if (accountId && apiToken) return { accountId, apiToken };
  }
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 2 && lines[0] && lines[1]) {
    return { accountId: lines[0], apiToken: lines[1] };
  }
  return null;
}

export type ParsedCloudinaryCredential = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
};

export function parseCloudinaryCredential(
  raw: string | undefined | null,
): ParsedCloudinaryCredential | null {
  const clean = String(raw ?? "").trim();
  if (!clean) return null;
  if (clean.startsWith("{")) {
    try {
      const obj = JSON.parse(clean) as Record<string, unknown>;
      const cloudName = String(obj.cloudName ?? obj.cloud_name ?? "").trim();
      const apiKey = String(obj.apiKey ?? obj.api_key ?? "").trim();
      const apiSecret = String(obj.apiSecret ?? obj.api_secret ?? "").trim();
      if (cloudName && apiKey && apiSecret) {
        return { cloudName, apiKey, apiSecret };
      }
    } catch {
      return null;
    }
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === "cloudinary:") {
      const cloudName = parsed.hostname.trim();
      const apiKey = decodeURIComponent(parsed.username).trim();
      const apiSecret = decodeURIComponent(parsed.password).trim();
      if (cloudName && apiKey && apiSecret) {
        return { cloudName, apiKey, apiSecret };
      }
    }
  } catch {
    // fallback to cloudName:apiKey:apiSecret
  }
  const parts = clean.split(":");
  if (parts.length === 3 && parts[0]?.trim() && parts[1]?.trim() && parts[2]?.trim()) {
    return {
      cloudName: parts[0].trim(),
      apiKey: parts[1].trim(),
      apiSecret: parts[2].trim(),
    };
  }
  return null;
}

export type UserProviderSecretEntry = {
  id: string;
  provider: string;
  label: string;
  value: string;
  isDefault: boolean;
  status: ProviderKeyStatus;
  cooldownUntil?: number;
};

export async function listUserDecryptedProviderSecrets(
  uid: string,
  providerIds: ReadonlyArray<string>,
  options: { preferredKeyId?: string; includeCooldown?: boolean } = {},
): Promise<UserProviderSecretEntry[]> {
  await migrateLegacyKeys(uid);
  const now = Date.now();
  const snapshots = await Promise.all(
    providerIds.map(async (pid) => ({
      pid,
      snap: await readProviderSnapshots(uid, pid),
    })),
  );
  const entries: UserProviderSecretEntry[] = [];
  for (const { pid, snap } of snapshots) {
    for (const doc of snap.docs) {
      const data = doc.data() as StoredKey;
      if (data.enabled !== true) continue;
      const cd = cooldownMillis(data.cooldownUntil);
      const status: ProviderKeyStatus =
        data.failureStatus === "failing"
          ? "failing"
          : cd && cd > now
            ? "cooldown"
            : "ready";
      if (status === "failing") continue;
      if (status === "cooldown" && !options.includeCooldown && cd && cd > now) {
        continue;
      }
      try {
        const value = decryptValue(data);
        if (!value.trim()) continue;
        entries.push({
          id: doc.id,
          provider: pid,
          label: String(data.label ?? pid),
          value: value.trim(),
          isDefault: data.isDefault === true,
          status,
          ...(cd ? { cooldownUntil: cd } : {}),
        });
      } catch {
        // skip unreadable record
      }
    }
  }

  return entries.sort((a, b) => {
    if (options.preferredKeyId) {
      if (a.id === options.preferredKeyId && b.id !== options.preferredKeyId) return -1;
      if (b.id === options.preferredKeyId && a.id !== options.preferredKeyId) return 1;
    }
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    if (a.status !== b.status) return a.status === "ready" ? -1 : 1;
    return a.label.localeCompare(b.label, undefined, { numeric: true });
  });
}

export async function getUserChatFailoverKeys(
  uid: string,
  provider: string,
  preferredKeyId: string,
): Promise<GeminiChatKey[]> {
  const secrets = await listUserDecryptedProviderSecrets(uid, [provider], {
    preferredKeyId,
  });
  return secrets.map((s) => ({ id: s.id, value: s.value }));
}

function vaultProviderIdsForImagePool(provider: KeyPoolProvider): string[] {
  if (provider === "glm") return ["z-ai", "zhipu-ai", "glm"];
  if (provider === "agnes") return ["agnes"];
  if (provider === "cloudflare") return ["cloudflare"];
  if (provider === "magic_hour") return ["magic_hour"];
  return [];
}

/**
 * User-scoped BYOK Key Pool compatible with imageGeneration.ts & storyTextGeneration.ts.
 * Reads encrypted keys exclusively from the user's Provider Center Vault, rotates automatically
 * across unlimited keys on 401/403/429/5xx/timeout, and records per-key cooldowns in Firestore.
 */
export function createUserVaultImagePool(uid: string) {
  return {
    async run<T>(
      provider: KeyPoolProvider,
      execute: (
        credential: {
          provider: KeyPoolProvider;
          index: number;
          apiKey?: string;
          accountId?: string;
        },
        signal: AbortSignal,
      ) => Promise<T>,
      options: { totalDeadlineMs?: number; attemptTimeoutMs?: number } = {},
    ): Promise<KeyPoolResult<T>> {
      const totalDeadlineMs = Math.max(10_000, options.totalDeadlineMs ?? 90_000);
      const attemptTimeoutMs = Math.max(8_000, options.attemptTimeoutMs ?? 45_000);
      const deadlineAt = Date.now() + totalDeadlineMs;
      const attempts: KeyPoolAttempt[] = [];

      if (provider === "pollinations") {
        const controller = new AbortController();
        const timer = setTimeout(
          () => controller.abort(),
          Math.min(attemptTimeoutMs, totalDeadlineMs),
        );
        try {
          const value = await execute({ provider: "pollinations", index: 0 }, controller.signal);
          attempts.push({ provider: "pollinations", index: 0, outcome: "ok" });
          return { ok: true, value, attempts };
        } catch (err) {
          const status = err instanceof KeyPoolHttpError ? err.status : 0;
          attempts.push({
            provider: "pollinations",
            index: 0,
            outcome: status === 429 ? "rate_limited" : status === 400 ? "bad_prompt" : "provider_error",
          });
          return {
            ok: false,
            code: status === 400 ? "bad_prompt" : "credentials_exhausted",
            message: err instanceof Error ? err.message : "Pollinations request failed.",
            attempts,
          };
        } finally {
          clearTimeout(timer);
        }
      }

      const targetProviders = vaultProviderIdsForImagePool(provider);
      const secrets = await listUserDecryptedProviderSecrets(uid, targetProviders);
      if (secrets.length === 0) {
        return {
          ok: false,
          code: "no_credentials",
          message: `No enabled ${provider} API keys found in your Provider Center Vault.`,
          attempts,
        };
      }

      const lastCode: KeyPoolErrorCode = "credentials_exhausted";
      let lastMessage = `All ${provider} keys failed.`;

      for (let i = 0; i < secrets.length; i += 1) {
        const remaining = deadlineAt - Date.now();
        if (remaining <= 1000) {
          return {
            ok: false,
            code: "deadline_exceeded",
            message: "Image generation timed out.",
            attempts,
          };
        }

        const entry = secrets[i]!;
        let apiKey = entry.value;
        let accountId: string | undefined;

        if (provider === "cloudflare") {
          const parsedCf = parseCloudflareCredential(entry.value);
          if (!parsedCf) {
            attempts.push({ provider, index: i, outcome: "auth_failed" });
            await recordChatVaultKeyFailure(uid, entry.provider, entry.id, 401).catch(() => undefined);
            continue;
          }
          accountId = parsedCf.accountId;
          apiKey = parsedCf.apiToken;
        }

        const controller = new AbortController();
        const timer = setTimeout(
          () => controller.abort(),
          Math.min(attemptTimeoutMs, remaining),
        );
        try {
          const value = await execute(
            { provider, index: i, apiKey, ...(accountId ? { accountId } : {}) },
            controller.signal,
          );
          attempts.push({ provider, index: i, outcome: "ok" });
          await clearChatVaultKeyFailure(uid, entry.provider, entry.id).catch(() => undefined);
          return { ok: true, value, attempts };
        } catch (err) {
          const status = err instanceof KeyPoolHttpError ? err.status : 0;
          if (status === 400 || status === 422) {
            attempts.push({ provider, index: i, outcome: "bad_prompt" });
            return {
              ok: false,
              code: "bad_prompt",
              message: err instanceof Error ? err.message : "Invalid prompt.",
              attempts,
            };
          }
          if (status === 401 || status === 403) {
            attempts.push({ provider, index: i, outcome: "auth_failed" });
            await recordChatVaultKeyFailure(uid, entry.provider, entry.id, status).catch(() => undefined);
          } else if (status === 429) {
            attempts.push({ provider, index: i, outcome: "rate_limited" });
            await recordChatVaultKeyFailure(uid, entry.provider, entry.id, 429).catch(() => undefined);
          } else if (controller.signal.aborted) {
            attempts.push({ provider, index: i, outcome: "timeout" });
          } else {
            attempts.push({ provider, index: i, outcome: "provider_error" });
          }
          lastMessage = err instanceof Error ? err.message : lastMessage;
        } finally {
          clearTimeout(timer);
        }
      }

      return { ok: false, code: lastCode, message: lastMessage, attempts };
    },
  };
}

export type EnvMigrationProviderSummary = {
  providerId: "cloudinary" | "cloudflare" | "agnes" | "z-ai";
  providerName: string;
  envCount: number;
  alreadyInVaultCount: number;
};

function readLegacyEnvCandidates(): Array<{
  providerId: "cloudinary" | "cloudflare" | "agnes" | "z-ai";
  label: string;
  value: string;
}> {
  const env = process.env;
  const out: Array<{
    providerId: "cloudinary" | "cloudflare" | "agnes" | "z-ai";
    label: string;
    value: string;
  }> = [];

  const clUrl = env.CLOUDINARY_URL?.trim();
  if (clUrl && parseCloudinaryCredential(clUrl)) {
    out.push({ providerId: "cloudinary", label: "Cloudinary (Migrated)", value: clUrl });
  }

  const cfBaseToken = env.CLOUDFLARE_API_TOKEN?.trim();
  const cfBaseAcc = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (cfBaseToken && cfBaseAcc) {
    out.push({
      providerId: "cloudflare",
      label: "Cloudflare Workers AI (Migrated)",
      value: `${cfBaseAcc}:${cfBaseToken}`,
    });
  }
  const cfIndexes = new Set<number>();
  for (const name of Object.keys(env)) {
    const m = name.match(/^CLOUDFLARE_(?:API_TOKEN|ACCOUNT_ID)_([1-9]\d*)$/);
    if (m?.[1]) cfIndexes.add(Number(m[1]));
  }
  for (const idx of [...cfIndexes].sort((a, b) => a - b)) {
    const tok = env[`CLOUDFLARE_API_TOKEN_${idx}`]?.trim();
    const acc = env[`CLOUDFLARE_ACCOUNT_ID_${idx}`]?.trim();
    if (tok && acc) {
      out.push({
        providerId: "cloudflare",
        label: `Cloudflare Workers AI #${idx} (Migrated)`,
        value: `${acc}:${tok}`,
      });
    }
  }

  const agBase = env.AGNES_API_KEY?.trim();
  if (agBase) {
    out.push({ providerId: "agnes", label: "Agnes AI (Migrated)", value: agBase });
  }
  for (const [name, val] of Object.entries(env)) {
    const m = name.match(/^AGNES_API_KEY_([1-9]\d*)$/);
    if (m?.[1] && val?.trim()) {
      out.push({
        providerId: "agnes",
        label: `Agnes AI #${m[1]} (Migrated)`,
        value: val.trim(),
      });
    }
  }

  // Migrate GLM_API_KEY into existing "z-ai" provider (no duplicate GLM provider!)
  const glmBase = env.GLM_API_KEY?.trim();
  if (glmBase) {
    out.push({ providerId: "z-ai", label: "Z.ai GLM (Migrated)", value: glmBase });
  }
  for (const [name, val] of Object.entries(env)) {
    const m = name.match(/^GLM_API_KEY_([1-9]\d*)$/);
    if (m?.[1] && val?.trim()) {
      out.push({
        providerId: "z-ai",
        label: `Z.ai GLM #${m[1]} (Migrated)`,
        value: val.trim(),
      });
    }
  }

  return out;
}

export async function getEnvMigrationSummary(
  uid: string,
): Promise<{
  hasMigratableEnvKeys: boolean;
  providers: EnvMigrationProviderSummary[];
}> {
  const candidates = readLegacyEnvCandidates();
  const names: Record<EnvMigrationProviderSummary["providerId"], string> = {
    cloudinary: "Cloudinary",
    cloudflare: "Cloudflare Workers AI",
    agnes: "Agnes AI",
    "z-ai": "Z.ai (GLM)",
  };
  const order: EnvMigrationProviderSummary["providerId"][] = [
    "cloudinary",
    "cloudflare",
    "agnes",
    "z-ai",
  ];

  const existingCounts = await Promise.all(
    order.map(async (pid) => {
      const checkIds = pid === "z-ai" ? ["z-ai", "zhipu-ai", "glm"] : [pid];
      const secrets = await listUserDecryptedProviderSecrets(uid, checkIds, {
        includeCooldown: true,
      });
      return [pid, secrets.length] as const;
    }),
  );
  const existingMap = new Map(existingCounts);

  const providers: EnvMigrationProviderSummary[] = order.map((pid) => ({
    providerId: pid,
    providerName: names[pid],
    envCount: candidates.filter((c) => c.providerId === pid).length,
    alreadyInVaultCount: existingMap.get(pid) ?? 0,
  }));

  return {
    hasMigratableEnvKeys: candidates.length > 0,
    providers,
  };
}

export async function importEnvSecretsToUserVault(uid: string): Promise<{
  imported: number;
  skippedDuplicates: number;
  byProvider: Record<string, number>;
}> {
  const candidates = readLegacyEnvCandidates();
  let imported = 0;
  let skippedDuplicates = 0;
  const byProvider: Record<string, number> = {};

  const existingHashByProvider = new Map<string, Set<string>>();
  for (const pid of ["cloudinary", "cloudflare", "agnes", "z-ai"] as const) {
    const checkIds = pid === "z-ai" ? ["z-ai", "zhipu-ai", "glm"] : [pid];
    const existing = await listUserDecryptedProviderSecrets(uid, checkIds, {
      includeCooldown: true,
    });
    const set = new Set<string>();
    for (const s of existing) {
      set.add(createHash("sha256").update(s.value, "utf8").digest("hex"));
    }
    existingHashByProvider.set(pid, set);
  }

  for (const item of candidates) {
    const hash = createHash("sha256").update(item.value, "utf8").digest("hex");
    const seen = existingHashByProvider.get(item.providerId) ?? new Set<string>();
    if (seen.has(hash)) {
      skippedDuplicates += 1;
      continue;
    }
    await createProviderVaultKey(uid, item.providerId, {
      label: item.label,
      value: item.value,
      makeDefault: seen.size === 0,
    });
    seen.add(hash);
    existingHashByProvider.set(item.providerId, seen);
    imported += 1;
    byProvider[item.providerId] = (byProvider[item.providerId] ?? 0) + 1;
  }

  return { imported, skippedDuplicates, byProvider };
}