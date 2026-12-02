import { promises as fs } from "node:fs";
import path from "node:path";
import { Router, type IRouter } from "express";
import {
  CreateVaultKeyBody,
  CreateVaultKeyResponse,
  DeleteVaultKeyParams,
  AddVaultKeyModelBody,
  AddVaultKeyModelParams,
  ListVaultKeyProvidersResponse,
  ListVaultKeysResponse,
  RemoveVaultKeyModelParams,
  RevealVaultKeyValueParams,
  RevealVaultKeyValueResponse,
  UpdateVaultKeyBody,
  UpdateVaultKeyParams,
  UpdateVaultKeyResponse,
} from "@workspace/api-zod";
import {
  createVaultKey,
  deleteVaultKey,
  getVaultKeyValue,
  listVaultKeys,
  listProviderConfigs,
  updateVaultKey,
  updateVaultKeyValue,
  providerForSecretName,
  type ProviderKey,
} from "../lib/apiKeyVault";
import { keyPool } from "../lib/keyPool";
import { getFirebaseAdmin, verifyFirebaseIdToken } from "../lib/firebaseAdmin";
import { API_KEY_PROVIDER_REGISTRY, chatProviderForModel } from "../lib/chatAdapters";

const KEY_STATUS_PROVIDERS = ["agnes", "cloudflare", "glm", "magic_hour"] as const;
type VaultRouterDependencies = {
  verifyIdToken: typeof verifyFirebaseIdToken;
  listProviders: typeof listProviderConfigs;
  listKeys: typeof listVaultKeys;
  createKey: typeof createVaultKey;
  updateKey: typeof updateVaultKey;
  updateValue: typeof updateVaultKeyValue;
  revealValue: typeof getVaultKeyValue;
  deleteKey: typeof deleteVaultKey;
  readKeyPoolStatus: typeof keyPool.readStatus;
  deleteAccount: (uid: string) => Promise<void>;
};

async function deleteUserAccountCompletely(uid: string): Promise<void> {
  const { auth, db } = getFirebaseAdmin();
  const userDocRef = db.collection("users").doc(uid);

  // 1. Recursively remove ALL Firestore documents & subcollections (keys, conversations, stories, books, etc.)
  if (typeof db.recursiveDelete === "function") {
    await db.recursiveDelete(userDocRef);
  } else {
    await userDocRef.delete().catch(() => undefined);
  }

  // 2. Remove local disk chat attachments folder strictly scoped to this user
  const safeUid = uid.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 128);
  if (safeUid) {
    const customDir = process.env.CHAT_ATTACHMENTS_DIR?.trim();
    const root = customDir
      ? path.resolve(customDir)
      : path.resolve(process.cwd(), "data", "chat-attachments");
    const userDir = path.resolve(root, safeUid);
    const rel = path.relative(root, userDir);
    if (rel && !rel.startsWith("..") && !path.isAbsolute(rel) && !rel.includes(path.sep)) {
      await fs.rm(userDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  // 3. Delete Firebase Auth identity via Admin SDK (immune to client recent-login expiry)
  try {
    await auth.deleteUser(uid);
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (code !== "auth/user-not-found") {
      throw err;
    }
  }
}

export function createVaultRouter(
  overrides: Partial<VaultRouterDependencies> = {},
): IRouter {
  const dependencies: VaultRouterDependencies = {
    verifyIdToken: verifyFirebaseIdToken,
    listProviders: listProviderConfigs,
    listKeys: listVaultKeys,
    createKey: createVaultKey,
    updateKey: updateVaultKey,
    updateValue: updateVaultKeyValue,
    revealValue: getVaultKeyValue,
    deleteKey: deleteVaultKey,
    readKeyPoolStatus: () => keyPool.readStatus(),
    deleteAccount: deleteUserAccountCompletely,
    ...overrides,
  };
  const router: IRouter = Router();

router.get("/providers", async (req, res): Promise<void> => {
  const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
  if (!uid) return;
  try {
    res.json({ providers: await dependencies.listProviders(uid) });
  } catch (error) {
    req.log.error({ reason: error instanceof Error ? error.message : "unknown" }, "Could not load providers.");
    res.status(503).json({ error: "Providers could not be loaded.", code: "providers_unavailable" });
  }
});

router.get("/vault/providers", async (req, res): Promise<void> => {
  const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
  if (!uid) return;
  res.json(ListVaultKeyProvidersResponse.parse({
    providers: API_KEY_PROVIDER_REGISTRY.filter(
      (provider) => provider.adapterStatus === "available",
    ),
  }));
});

router.get("/vault/key-pool-status", async (req, res): Promise<void> => {
  const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
  if (!uid) return;
  try {
    const status = await dependencies.readKeyPoolStatus();
    res.json({
      providers: KEY_STATUS_PROVIDERS.map((provider) => {
        const current = status.providers.find((item) => item.provider === provider);
        return {
          provider,
          credentialCount: current?.credentialCount ?? 0,
          credentials: (current?.credentials ?? []).map((credential) => ({
            index: credential.index,
            state: credential.state,
            ...(credential.state === "ready" ? {} : { until: credential.until }),
          })),
        };
      }),
    });
  } catch (error) {
    req.log.warn(
      { reason: error instanceof Error ? error.name : "unknown" },
      "Could not load provider key status.",
    );
    res.status(503).json({ error: "Provider key status is unavailable.", code: "key_status_unavailable" });
  }
});

async function authenticatedUid(
  req: Parameters<Parameters<IRouter["get"]>[1]>[0],
  res: Parameters<Parameters<IRouter["get"]>[1]>[1],
  verifyIdToken: typeof verifyFirebaseIdToken = verifyFirebaseIdToken,
): Promise<string | null> {
  const authorization = req.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    res.status(401).json({ error: "Sign in before managing API keys.", code: "unauthorized" });
    return null;
  }
  try {
    const uid = await verifyIdToken(token);
    if (!uid) {
      res.status(401).json({ error: "Sign in again before managing API keys.", code: "unauthorized" });
      return null;
    }
    return uid;
  } catch (error) {
    req.log.error(
      { reason: error instanceof Error ? error.message : "Firebase Admin configuration error" },
      "Could not verify Firebase ID token.",
    );
    res.status(503).json({
      error: "The API key vault is not configured.",
      code: "server_configuration",
    });
    return null;
  }
}

const REVEAL_WINDOW_MS = 60_000;
const REVEAL_LIMIT = 12;

function createRevealRateLimiter() {
  const requestsByUser = new Map<string, number[]>();
  return (uid: string, now = Date.now()): boolean => {
    const recent = (requestsByUser.get(uid) ?? []).filter(
      (timestamp) => now - timestamp < REVEAL_WINDOW_MS,
    );
    if (recent.length >= REVEAL_LIMIT) {
      requestsByUser.set(uid, recent);
      return false;
    }
    recent.push(now);
    requestsByUser.set(uid, recent);
    return true;
  };
}

router.get("/vault/keys", async (req, res): Promise<void> => {
  const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
  if (!uid) return;
  try {
    const response = ListVaultKeysResponse.parse({ keys: await dependencies.listKeys(uid) });
    res.json(response);
  } catch (error) {
    req.log.error(
      { reason: error instanceof Error ? error.message : "unknown" },
      "Could not load encrypted API key metadata.",
    );
    res.status(503).json({
      error: "The API key vault could not be loaded.",
      code: "vault_unavailable",
    });
  }
});

router.post("/vault/keys", async (req, res): Promise<void> => {
  const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
  if (!uid) return;
  const parsed = CreateVaultKeyBody.safeParse(req.body);
  const isModelEntry = parsed.success && typeof parsed.data.modelName === "string";
  const modelName = isModelEntry ? parsed.data.modelName : undefined;
  const providerOption = parsed.success && parsed.data.provider !== undefined
    ? API_KEY_PROVIDER_REGISTRY.find((provider) => provider.id === parsed.data.provider)
    : undefined;
  const label = parsed.success
    ? (modelName ?? providerOption?.label ?? parsed.data.label ?? "")
    : "";
  if (parsed.success && parsed.data.provider !== undefined && !providerOption) {
    res.status(400).json({
      error: "This API key provider is not supported yet.",
      code: "provider_not_supported",
    });
    return;
  }
  if (
    !parsed.success ||
    !label.trim() ||
    label.length > (modelName === undefined ? 100 : 200) ||
    /[\u0000-\u001f\u007f]/.test(label) ||
    !parsed.data.value.trim() ||
    parsed.data.value.trim().length > 4096 ||
    (parsed.data.modelType !== undefined &&
      !["images", "video", "text"].includes(parsed.data.modelType)) ||
    (modelName !== undefined && parsed.data.usage !== "chat") ||
    (modelName === undefined && parsed.data.usage !== undefined) ||
    (parsed.data.description !== undefined && parsed.data.description.length > 500)
  ) {
    res.status(400).json({ error: "Provide a valid name, model type, and API key.", code: "invalid_request" });
    return;
  }
  const secretProvider = providerOption?.id ?? (isModelEntry ? "custom" : providerForSecretName(label));
  const providerConfig = providerOption || isModelEntry || secretProvider === "custom" || secretProvider === "gemini"
    ? undefined
    : (await dependencies.listProviders(uid)).find((provider) => provider.id === secretProvider);
  if (!providerOption && !isModelEntry && secretProvider !== "custom" && secretProvider !== "gemini" && !providerConfig) {
    res.status(400).json({ error: "Add this provider before saving a key.", code: "provider_not_found" });
    return;
  }
  try {
    const existingKeys = await dependencies.listKeys(uid);
    if (!providerOption && existingKeys.some((key) =>
      (key.modelName ?? key.label).trim().toLocaleLowerCase() === label.trim().toLocaleLowerCase()
    )) {
      res.status(409).json({ error: "A secret with this name already exists.", code: "duplicate_secret_name" });
      return;
    }
    if (existingKeys.length >= 100) {
      res.status(409).json({ error: "The secret limit has been reached.", code: "secret_limit" });
      return;
    }
    const key = await dependencies.createKey(
      uid,
      secretProvider as ProviderKey,
      label,
      parsed.data.value,
      parsed.data.modelType ?? null,
      parsed.data.description?.trim() || null,
      modelName ?? null,
      parsed.data.usage ?? null,
      providerOption?.id ?? null,
    );
    res.status(201).json(CreateVaultKeyResponse.parse(key));
  } catch (error) {
    req.log.error(
      { reason: error instanceof Error ? error.message : "unknown" },
      "Could not save encrypted API key.",
    );
    res.status(503).json({
      error: "The API key could not be saved.",
      code: "vault_unavailable",
    });
  }
});

router.patch("/vault/keys/:provider/:keyId", async (req, res): Promise<void> => {
  const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
  if (!uid) return;
  const params = UpdateVaultKeyParams.safeParse(req.params);
  const parsed = UpdateVaultKeyBody.safeParse(req.body);
  const label = parsed.success ? parsed.data.label?.trim() ?? "" : "";
  const modelName = parsed.success ? parsed.data.modelName : undefined;
  const value = parsed.success ? parsed.data.value : undefined;
  const targetProvider = parsed.success ? parsed.data.provider : undefined;
  if (
    !params.success ||
    !parsed.success ||
    (!label && modelName === undefined && targetProvider === undefined &&
      parsed.data.modelType === undefined &&
      parsed.data.description === undefined && parsed.data.usage === undefined &&
      parsed.data.value === undefined) ||
    (parsed.success && parsed.data.label !== undefined &&
      (!label || label.length > 100 || /[\u0000-\u001f\u007f]/.test(parsed.data.label))) ||
    (modelName !== undefined &&
      (!modelName.trim() || modelName.length > 200 || /[\u0000-\u001f\u007f]/.test(modelName))) ||
    (parsed.success && parsed.data.usage !== undefined &&
      parsed.data.usage !== null && parsed.data.usage !== "chat") ||
    (parsed.success && parsed.data.modelType !== undefined &&
      parsed.data.modelType !== null &&
      !["images", "video", "text"].includes(parsed.data.modelType)) ||
    (value !== undefined && value !== null && (!value.trim() || value.trim().length > 4096)) ||
    (parsed.success && parsed.data.description !== undefined &&
      parsed.data.description !== null && parsed.data.description.length > 500)
  ) {
    res.status(400).json({ error: "Provide valid secret details.", code: "invalid_request" });
    return;
  }
  const targetProviderOption = targetProvider
    ? API_KEY_PROVIDER_REGISTRY.find((provider) => provider.id === targetProvider)
    : undefined;
  if (targetProvider !== undefined && !targetProviderOption) {
    res.status(400).json({
      error: "This API key provider is not supported yet.",
      code: "provider_not_supported",
    });
    return;
  }
  try {
    const existingKeys = await dependencies.listKeys(uid);
    const currentKey = existingKeys.find((key) =>
      key.provider === params.data.provider && key.id === params.data.keyId
    );
    if (!currentKey) {
      res.status(404).json({ error: "API key not found.", code: "key_not_found" });
      return;
    }
    if (
      targetProviderOption &&
      currentKey.providerName !== null &&
      targetProvider !== currentKey.provider
    ) {
      res.status(400).json({
        error: "An assigned provider cannot be changed.",
        code: "provider_read_only",
      });
      return;
    }
    if (existingKeys.some((key) =>
      (key.modelName ?? key.label).trim().toLocaleLowerCase() ===
        (modelName ?? label).trim().toLocaleLowerCase() &&
      (key.provider !== params.data.provider || key.id !== params.data.keyId)
    )) {
      res.status(409).json({ error: "A secret with this name already exists.", code: "duplicate_secret_name" });
      return;
    }
    const updated = await dependencies.updateKey(
      uid,
      params.data.provider as ProviderKey,
      params.data.keyId,
      {
        ...(parsed.data.label === undefined ? {} : { label }),
        ...(parsed.data.modelType === undefined ? {} : { modelType: parsed.data.modelType }),
        ...(parsed.data.description === undefined ? {} : { description: parsed.data.description }),
        ...(parsed.data.value === undefined ? {} : { value: value?.trim() || null }),
        ...(modelName === undefined ? {} : { modelName }),
        ...(parsed.data.usage === undefined ? {} : { usage: parsed.data.usage }),
        ...(targetProvider === undefined ? {} : { provider: targetProvider }),
      },
    );
    if (!updated) {
      res.status(404).json({ error: "API key not found.", code: "key_not_found" });
      return;
    }
    res.json(UpdateVaultKeyResponse.parse(updated));
  } catch (error) {
    req.log.error(
      { reason: error instanceof Error ? error.name : "unknown" },
      "Could not update encrypted API key metadata.",
    );
    res.status(503).json({
      error: "The API key could not be updated.",
      code: "vault_unavailable",
    });
  }
});

router.post(
  "/vault/keys/:provider/:keyId/models",
  async (req, res): Promise<void> => {
    const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
    if (!uid) return;
    const params = AddVaultKeyModelParams.safeParse(req.params);
    const parsed = AddVaultKeyModelBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Provide a valid model ID.", code: "invalid_request" });
      return;
    }
    const provider = params.data.provider;
    const modelId = parsed.data.modelId.trim();
    if (
      !API_KEY_PROVIDER_REGISTRY.some((item) => item.id === provider) ||
      chatProviderForModel(modelId) !== provider
    ) {
      res.status(400).json({
        error: "This model is not supported by the selected provider.",
        code: "model_not_supported",
      });
      return;
    }
    try {
      const current = (await dependencies.listKeys(uid)).find((key) =>
        key.provider === provider && key.id === params.data.keyId
      );
      if (!current || !current.providerName) {
        res.status(404).json({ error: "API key not found.", code: "key_not_found" });
        return;
      }
      const updated = await dependencies.updateKey(
        uid,
        provider,
        params.data.keyId,
        { models: [...new Set([...current.models, modelId])] },
      );
      if (!updated) {
        res.status(404).json({ error: "API key not found.", code: "key_not_found" });
        return;
      }
      res.json(UpdateVaultKeyResponse.parse(updated));
    } catch (error) {
      req.log.error(
        { reason: error instanceof Error ? error.name : "unknown" },
        "Could not add a Chat model to the API key.",
      );
      res.status(503).json({ error: "The model could not be saved.", code: "vault_unavailable" });
    }
  },
);

router.delete(
  "/vault/keys/:provider/:keyId/models/:modelId",
  async (req, res): Promise<void> => {
    const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
    if (!uid) return;
    const params = RemoveVaultKeyModelParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "The model reference is invalid.", code: "invalid_request" });
      return;
    }
    const { provider, keyId, modelId } = params.data;
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(modelId)) {
      res.status(400).json({ error: "The model reference is invalid.", code: "invalid_request" });
      return;
    }
    try {
      const current = (await dependencies.listKeys(uid)).find((key) =>
        key.provider === provider && key.id === keyId
      );
      if (!current || !current.providerName) {
        res.status(404).json({ error: "API key not found.", code: "key_not_found" });
        return;
      }
      if (!current.models.includes(modelId)) {
        res.status(404).json({ error: "The saved model was not found.", code: "model_not_found" });
        return;
      }
      const updated = await dependencies.updateKey(
        uid,
        provider,
        keyId,
        { models: current.models.filter((model) => model !== modelId) },
      );
      if (!updated) {
        res.status(404).json({ error: "API key not found.", code: "key_not_found" });
        return;
      }
      res.json(UpdateVaultKeyResponse.parse(updated));
    } catch (error) {
      req.log.error(
        { reason: error instanceof Error ? error.name : "unknown" },
        "Could not remove a Chat model from the API key.",
      );
      res.status(503).json({ error: "The model could not be removed.", code: "vault_unavailable" });
    }
  },
);

const allowReveal = createRevealRateLimiter();

router.get(
  ["/vault/keys/:provider/:keyId/reveal", "/vault/keys/:provider/:keyId/value"],
  async (req, res): Promise<void> => {
  res.set("Cache-Control", "no-store, private").set("Pragma", "no-cache").set("Expires", "0");
  const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
  if (!uid) return;
  if (!allowReveal(uid)) {
    res.status(429).json({ error: "Please wait before revealing another API key.", code: "rate_limited" });
    return;
  }
  const params = RevealVaultKeyValueParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "The API key reference is invalid.", code: "invalid_request" });
    return;
  }
  try {
    const value = await dependencies.revealValue(
      uid,
      params.data.provider as ProviderKey,
      params.data.keyId,
    );
    if (value === null) {
      res.status(404).json({ error: "API key not found.", code: "key_not_found" });
      return;
    }
    res.json(RevealVaultKeyValueResponse.parse({ value }));
  } catch (error) {
    req.log.error(
      { reason: error instanceof Error ? error.name : "unknown" },
      "Could not reveal encrypted API key.",
    );
    res.status(503).json({
      error: "The API key could not be revealed.",
      code: "vault_unavailable",
    });
  }
  },
);

router.put("/vault/keys/:provider/:keyId/value", async (req, res): Promise<void> => {
  const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
  if (!uid) return;
  const provider = String(req.params.provider ?? "");
  const keyId = String(req.params.keyId ?? "");
  const value = typeof req.body?.value === "string" ? req.body.value.trim() : "";
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(provider) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(keyId) ||
      !value || value.length > 4096) {
    res.status(400).json({ error: "Provide a valid API key value.", code: "invalid_request" });
    return;
  }
  try {
    const key = await dependencies.updateValue(
      uid,
      provider as ProviderKey,
      keyId,
      value,
    );
    if (!key) {
      res.status(404).json({ error: "API key not found.", code: "key_not_found" });
      return;
    }
    res.json(CreateVaultKeyResponse.parse(key));
  } catch (error) {
    req.log.error(
      { reason: error instanceof Error ? error.message : "unknown" },
      "Could not replace encrypted API key value.",
    );
    res.status(503).json({
      error: "The API key could not be updated.",
      code: "vault_unavailable",
    });
  }
});

router.delete("/vault/keys/:provider/:keyId", async (req, res): Promise<void> => {
  const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
  if (!uid) return;
  const params = DeleteVaultKeyParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "The API key reference is invalid.", code: "invalid_request" });
    return;
  }
  try {
    const deleted = await dependencies.deleteKey(
      uid,
      params.data.provider as ProviderKey,
      params.data.keyId,
    );
    if (!deleted) {
      res.status(404).json({ error: "API key not found.", code: "key_not_found" });
      return;
    }
    res.sendStatus(204);
  } catch (error) {
    req.log.error(
      { reason: error instanceof Error ? error.message : "unknown" },
      "Could not delete encrypted API key.",
    );
    res.status(503).json({
      error: "The API key could not be deleted.",
      code: "vault_unavailable",
    });
  }
});

router.delete("/account", async (req, res): Promise<void> => {
  res.set("Cache-Control", "no-store, private");
  const uid = await authenticatedUid(req, res, dependencies.verifyIdToken);
  if (!uid) return;
  try {
    await dependencies.deleteAccount(uid);
    res.sendStatus(204);
  } catch (error) {
    req.log.error(
      { reason: error instanceof Error ? error.message : "unknown" },
      "Could not delete user account.",
    );
    res.status(503).json({
      error: "Account could not be deleted right now. Please try again.",
      code: "account_delete_failed",
    });
  }
});

  return router;
}

const router = createVaultRouter();
export default router;