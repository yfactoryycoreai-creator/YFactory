import { collection, getDocs } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import {
  getModelsForProvider,
  PROVIDER_CATALOG,
} from "@/lib/browserProviderCatalog";
import {
  addBrowserVaultKey,
  addBrowserVaultKeyModel,
  deleteBrowserVaultKey,
  getDecryptedBrowserKeyById,
  listBrowserVaultKeys,
  maskApiKey,
  removeBrowserVaultKeyModel,
  requireSignedInUid,
  updateBrowserVaultKey,
  type BrowserVaultKeyMetadata,
} from "@/lib/e2eeBrowserVault";

export type ProviderKey = string;
export type ProviderKeyStatus = "ready" | "failing" | "cooldown" | "locked";
export type SecretModelType = "images" | "video" | "text";
export type SecretUsage = "chat";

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
  category: "image" | "storage";
  adapter: ProviderAdapter;
  enabled: boolean;
  rotationOrder: number;
  baseUrl?: string;
  model?: string;
  builtIn: boolean;
  secretFallback?: string;
};

export type StorageUsage = {
  configured: boolean;
  usedBytes: number | null;
  limitBytes: number | null;
};

export type VaultKey = {
  id: string;
  provider: ProviderKey;
  providerName: string | null;
  label: string;
  modelType: SecretModelType | null;
  modelName: string | null;
  usage: SecretUsage | null;
  chatSupported: boolean;
  description: string | null;
  models: string[];
  maskedValue: string;
  enabled: boolean;
  createdAt: number;
  status: ProviderKeyStatus;
  cooldownUntil?: number;
};

export type VaultProviderOption = {
  id: ProviderKey;
  label: string;
  adapterStatus: "available";
};

export type KeyPoolCredentialState = "ready" | "cooldown" | "disabled";

export type KeyPoolProviderStatus = {
  provider: "agnes" | "cloudflare" | "glm" | "magic_hour";
  credentialCount: number;
  credentials: Array<{
    index: number;
    state: KeyPoolCredentialState;
    until?: number;
  }>;
};

const ESTIMATED_STORAGE_LIMIT_BYTES = 20 * 1024 * 1024 * 1024; // 20 GB estimate

function toVaultKey(meta: BrowserVaultKeyMetadata): VaultKey {
  return {
    id: meta.id,
    provider: meta.provider,
    providerName: meta.providerName,
    label: meta.label,
    modelType: null,
    modelName: meta.models[0] ?? null,
    usage: meta.models.length > 0 ? "chat" : null,
    chatSupported: meta.models.length > 0,
    description: meta.customBaseUrl ? `Relay: ${meta.customBaseUrl}` : null,
    models: meta.models,
    maskedValue: meta.maskedValue,
    enabled: meta.enabled,
    createdAt: meta.createdAt,
    status: meta.status,
    ...(meta.cooldownUntil ? { cooldownUntil: meta.cooldownUntil } : {}),
  };
}

export async function loadVaultKeys(_idToken: string): Promise<VaultKey[]> {
  const keys = await listBrowserVaultKeys();
  return keys.map(toVaultKey);
}

export async function loadVaultProviders(
  _idToken: string,
): Promise<VaultProviderOption[]> {
  return PROVIDER_CATALOG.filter((p) => p.role !== "no_public_api").map((p) => ({
    id: p.id,
    label: p.name,
    adapterStatus: "available" as const,
  }));
}

export async function loadProviders(_idToken: string): Promise<ProviderConfig[]> {
  return [
    {
      id: "agnes",
      name: "Agnes",
      category: "image",
      adapter: "agnes",
      enabled: true,
      rotationOrder: 0,
      builtIn: true,
    },
    {
      id: "glm",
      name: "GLM",
      category: "image",
      adapter: "glm",
      enabled: true,
      rotationOrder: 1,
      builtIn: true,
    },
    {
      id: "pollinations",
      name: "Pollinations",
      category: "image",
      adapter: "pollinations",
      enabled: true,
      rotationOrder: 2,
      builtIn: true,
    },
    {
      id: "cloudinary",
      name: "Cloudinary",
      category: "storage",
      adapter: "cloudinary",
      enabled: true,
      rotationOrder: 0,
      builtIn: true,
    },
  ];
}

export async function loadStorageUsage(_idToken: string): Promise<StorageUsage> {
  const uid = requireSignedInUid();
  const keys = await listBrowserVaultKeys();
  const hasCloudinary = keys.some(
    (k) =>
      k.provider === "cloudinary" &&
      k.enabled &&
      k.status !== "failing" &&
      k.status !== "locked",
  );

  let usedBytes = 0;
  if (firestore) {
    try {
      const storiesSnap = await getDocs(
        collection(firestore, "users", uid, "stories"),
      );
      for (const d of storiesSnap.docs) {
        const bytes = (d.data() as { storageBytes?: unknown }).storageBytes;
        if (typeof bytes === "number" && Number.isFinite(bytes) && bytes > 0) {
          usedBytes += bytes;
        }
      }
    } catch {
      // Keep estimate at 0 if stories cannot be read yet.
    }
  }

  return {
    configured: hasCloudinary,
    usedBytes,
    limitBytes: ESTIMATED_STORAGE_LIMIT_BYTES,
  };
}

export async function loadKeyPoolStatus(
  _idToken: string,
): Promise<KeyPoolProviderStatus[]> {
  const keys = await listBrowserVaultKeys();
  const buckets: Array<{
    provider: KeyPoolProviderStatus["provider"];
    matchIds: string[];
  }> = [
    { provider: "agnes", matchIds: ["agnes"] },
    { provider: "cloudflare", matchIds: ["cloudflare"] },
    { provider: "glm", matchIds: ["z-ai", "zhipu-ai", "glm"] },
    { provider: "magic_hour", matchIds: ["magic_hour"] },
  ];

  return buckets.map(({ provider, matchIds }) => {
    const matched = keys.filter((k) => matchIds.includes(k.provider));
    return {
      provider,
      credentialCount: matched.length,
      credentials: matched.map((k, index) => ({
        index,
        state:
          !k.enabled || k.status === "failing" || k.status === "locked"
            ? "disabled"
            : k.status === "cooldown"
              ? "cooldown"
              : "ready",
        ...(k.cooldownUntil ? { until: k.cooldownUntil } : {}),
      })),
    };
  });
}

export async function createVaultKey(
  _idToken: string,
  input: {
    provider: ProviderKey;
    value: string;
  },
): Promise<VaultKey> {
  const defaultModels = getModelsForProvider(input.provider, false)
    .filter((m) => m.category === "text_chat" && m.availability === "active")
    .map((m) => m.modelId);
  const created = await addBrowserVaultKey(input.provider, {
    value: input.value,
    models: defaultModels,
  });
  return toVaultKey(created);
}

export async function updateVaultKeyMetadata(
  _idToken: string,
  key: Pick<VaultKey, "provider" | "id">,
  input: {
    value: string | null;
    provider?: ProviderKey;
  },
): Promise<VaultKey> {
  const updated = await updateBrowserVaultKey(key.provider, key.id, {
    ...(input.value ? { value: input.value } : {}),
    ...(input.provider ? { provider: input.provider } : {}),
  });
  if (!updated) throw new Error("API key not found.");
  return toVaultKey(updated);
}

export async function addVaultKeyModel(
  _idToken: string,
  key: Pick<VaultKey, "provider" | "id">,
  modelId: string,
): Promise<VaultKey> {
  const updated = await addBrowserVaultKeyModel(key.id, modelId);
  if (!updated) throw new Error("Could not add model to API key.");
  return toVaultKey(updated);
}

export async function removeVaultKeyModel(
  _idToken: string,
  key: Pick<VaultKey, "provider" | "id">,
  modelId: string,
): Promise<VaultKey> {
  const updated = await removeBrowserVaultKeyModel(key.id, modelId);
  if (!updated) throw new Error("Could not remove model from API key.");
  return toVaultKey(updated);
}

export async function revealVaultKeyValue(
  _idToken: string,
  key: Pick<VaultKey, "provider" | "id">,
): Promise<string> {
  const decrypted = await getDecryptedBrowserKeyById(key.id);
  if (!decrypted) {
    throw new Error("API key could not be decrypted on this device.");
  }
  return decrypted.value;
}

export async function deleteVaultKey(
  _idToken: string,
  key: Pick<VaultKey, "provider" | "id">,
): Promise<void> {
  const deleted = await deleteBrowserVaultKey(key.provider, key.id);
  if (!deleted) throw new Error("The API key could not be deleted.");
}

export function maskNewKey(value: string): string {
  return maskApiKey(value);
}