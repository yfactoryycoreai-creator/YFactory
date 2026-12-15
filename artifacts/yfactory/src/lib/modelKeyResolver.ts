export type VaultKeyStatus = "ready" | "failing" | "cooldown" | "locked";

export type VaultKeyCandidate = {
  id: string;
  provider: string;
  providerName?: string | null;
  enabled: boolean;
  isDefault: boolean;
  createdAt: number;
  status: VaultKeyStatus;
  cooldownUntil?: number;
  models: string[];
  customBaseUrl?: string | null;
  value?: string;
};

export type ModelBindingRef = {
  provider: string;
  keyId?: string | null;
  modelName: string;
};

export type ModelReadinessState = "ready" | "cooldown" | "unavailable";

export type ModelKeyResolutionResult<T extends VaultKeyCandidate = VaultKeyCandidate> = {
  readiness: ModelReadinessState;
  resolvedProvider: string;
  /** Ready keys (or cooldown keys when allowCooldownFallback is true) ordered by priority. */
  activeKeys: T[];
  /** Enabled, usable keys currently in active temporary cooldown (soonest expiry first). */
  cooldownKeys: T[];
  /** Enabled keys currently marked failing. */
  failingKeys: T[];
  /** Seconds remaining until the soonest cooldown expires, when readiness === "cooldown". */
  retryAfterSec?: number;
  /** Key IDs whose cooldownUntil was <= now and was auto-cleared during resolution. */
  expiredCooldownKeyIds: string[];
  /** Clear diagnostic message when readiness !== "ready". */
  reason?: string;
};

function normProvider(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function normModel(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function keyOwnsModel(
  key: Pick<VaultKeyCandidate, "models">,
  modelName: string,
): boolean {
  const needle = normModel(modelName);
  if (!needle || !Array.isArray(key.models)) return false;
  return key.models.some((m) => normModel(m) === needle);
}

/**
 * Normalizes a vault key's status against the current timestamp.
 * If a temporary cooldown has expired (`cooldownUntil <= now`), it is
 * auto-cleared to `"ready"` so expired cooldowns never lock out valid keys.
 */
export function normalizeKeyStatusWithExpiry<T extends VaultKeyCandidate>(
  key: T,
  now = Date.now(),
): { key: T; expiredCooldown: boolean } {
  const hasCooldownTs =
    typeof key.cooldownUntil === "number" && Number.isFinite(key.cooldownUntil);

  if (key.status === "failing" || key.status === "locked") {
    return { key, expiredCooldown: false };
  }

  if (hasCooldownTs && key.cooldownUntil! > now) {
    if (key.status === "cooldown") {
      return { key, expiredCooldown: false };
    }
    return {
      key: { ...key, status: "cooldown" },
      expiredCooldown: false,
    };
  }

  if (key.status === "cooldown" || hasCooldownTs) {
    const cleaned: T = { ...key, status: "ready" };
    delete cleaned.cooldownUntil;
    return { key: cleaned, expiredCooldown: true };
  }

  return { key, expiredCooldown: false };
}

function sortKeysForModel<T extends VaultKeyCandidate>(
  keys: ReadonlyArray<T>,
  target: ModelBindingRef,
): T[] {
  const preferredKeyId = target.keyId?.trim() || "";
  return [...keys].sort((a, b) => {
    if (preferredKeyId) {
      if (a.id === preferredKeyId && b.id !== preferredKeyId) return -1;
      if (b.id === preferredKeyId && a.id !== preferredKeyId) return 1;
    }
    const aOwns = keyOwnsModel(a, target.modelName);
    const bOwns = keyOwnsModel(b, target.modelName);
    if (aOwns !== bOwns) return aOwns ? -1 : 1;
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    if (a.status !== b.status) {
      if (a.status === "ready") return -1;
      if (b.status === "ready") return 1;
    }
    if (a.status === "cooldown" && b.status === "cooldown") {
      return (a.cooldownUntil ?? 0) - (b.cooldownUntil ?? 0);
    }
    return a.createdAt - b.createdAt;
  });
}

function computeRetryAfterSec(
  cooldownKeys: ReadonlyArray<VaultKeyCandidate>,
  now: number,
): number {
  let soonest = Infinity;
  for (const k of cooldownKeys) {
    if (typeof k.cooldownUntil === "number" && k.cooldownUntil > now) {
      if (k.cooldownUntil < soonest) soonest = k.cooldownUntil;
    }
  }
  if (!Number.isFinite(soonest)) return 1;
  return Math.max(1, Math.ceil((soonest - now) / 1000));
}

/**
 * Single source of truth for resolving active API keys for a selected model.
 *
 * Rules:
 * 1. Auto-clears expired cooldowns (`cooldownUntil <= now`) before filtering.
 * 2. Preserves the true `(provider, keyId, modelName)` binding — NEVER infers
 *    `provider = "gemini"` solely from a model ID prefix.
 * 3. Checks keys under the bound `target.provider` first (preferring exact `keyId`
 *    and keys explicitly listing `modelName`).
 * 4. If `target.provider` has no ready keys, falls back cleanly to any other
 *    provider's ready keys in the vault that explicitly own `target.modelName`,
 *    routing through that key's true `provider`.
 * 5. Distinguishes active temporary cooldown (`readiness: "cooldown"`) and
 *    failing keys from truly missing keys so users are never falsely told to
 *    add a key they already configured.
 */
export function resolveActiveKeyForModel<T extends VaultKeyCandidate>(
  allKeys: ReadonlyArray<T>,
  target: ModelBindingRef,
  options: {
    now?: number;
    requireSecret?: boolean;
    allowCooldownFallback?: boolean;
  } = {},
): ModelKeyResolutionResult<T> {
  const now = options.now ?? Date.now();
  const requireSecret = options.requireSecret ?? false;
  const allowCooldownFallback = options.allowCooldownFallback ?? false;
  const boundProvider = normProvider(target.provider);
  const expiredCooldownKeyIds: string[] = [];

  const normalizedKeys: T[] = [];
  for (const raw of allKeys) {
    const { key, expiredCooldown } = normalizeKeyStatusWithExpiry(raw, now);
    if (expiredCooldown) {
      expiredCooldownKeyIds.push(key.id);
    }
    normalizedKeys.push(key);
  }

  const enabledKeys = normalizedKeys.filter((k) => k.enabled !== false);
  const hasSecret = (k: T) =>
    !requireSecret || (typeof k.value === "string" && k.value.trim().length > 0);

  // 1. Keys matching the bound provider
  const boundProviderAll = enabledKeys.filter(
    (k) => boundProvider && normProvider(k.provider) === boundProvider,
  );
  const boundUsable = boundProviderAll.filter(hasSecret);
  const boundReady = sortKeysForModel(
    boundUsable.filter((k) => k.status === "ready"),
    target,
  );
  const boundCooldown = sortKeysForModel(
    boundUsable.filter((k) => k.status === "cooldown"),
    target,
  );
  const boundFailing = boundProviderAll.filter(
    (k) => k.status === "failing" || !hasSecret(k),
  );

  // 2. Keys from OTHER providers that explicitly list target.modelName
  const otherOwnerAll = enabledKeys.filter(
    (k) =>
      normProvider(k.provider) !== boundProvider &&
      keyOwnsModel(k, target.modelName),
  );
  const otherOwnerUsable = otherOwnerAll.filter(hasSecret);
  const otherOwnerReady = sortKeysForModel(
    otherOwnerUsable.filter((k) => k.status === "ready"),
    target,
  );
  const otherOwnerCooldown = sortKeysForModel(
    otherOwnerUsable.filter((k) => k.status === "cooldown"),
    target,
  );
  const otherOwnerFailing = otherOwnerAll.filter(
    (k) => k.status === "failing" || !hasSecret(k),
  );

  // Case A: Bound provider has ready key(s)
  if (boundReady.length > 0) {
    return {
      readiness: "ready",
      resolvedProvider: boundProvider,
      activeKeys: boundReady,
      cooldownKeys: boundCooldown,
      failingKeys: boundFailing,
      expiredCooldownKeyIds,
    };
  }

  // Case B: Another provider explicitly owns this modelName and has ready key(s)
  if (otherOwnerReady.length > 0) {
    const winningProvider = normProvider(otherOwnerReady[0]!.provider);
    const sameProviderKeys = otherOwnerReady.filter(
      (k) => normProvider(k.provider) === winningProvider,
    );
    return {
      readiness: "ready",
      resolvedProvider: winningProvider,
      activeKeys: sameProviderKeys,
      cooldownKeys: otherOwnerCooldown.filter(
        (k) => normProvider(k.provider) === winningProvider,
      ),
      failingKeys: otherOwnerFailing.filter(
        (k) => normProvider(k.provider) === winningProvider,
      ),
      expiredCooldownKeyIds,
    };
  }

  // Case C: Bound provider (or explicit model owner) has key(s) in temporary cooldown
  const cooldownPool =
    boundCooldown.length > 0 ? boundCooldown : otherOwnerCooldown;
  if (cooldownPool.length > 0) {
    const effectiveProvider =
      boundCooldown.length > 0
        ? boundProvider
        : normProvider(cooldownPool[0]!.provider);
    const providerCooldownKeys = cooldownPool.filter(
      (k) => normProvider(k.provider) === effectiveProvider,
    );
    const retryAfterSec = computeRetryAfterSec(providerCooldownKeys, now);

    if (allowCooldownFallback) {
      return {
        readiness: "ready",
        resolvedProvider: effectiveProvider,
        activeKeys: providerCooldownKeys,
        cooldownKeys: providerCooldownKeys,
        failingKeys: boundCooldown.length > 0 ? boundFailing : otherOwnerFailing,
        retryAfterSec,
        expiredCooldownKeyIds,
      };
    }

    return {
      readiness: "cooldown",
      resolvedProvider: effectiveProvider,
      activeKeys: [],
      cooldownKeys: providerCooldownKeys,
      failingKeys: boundCooldown.length > 0 ? boundFailing : otherOwnerFailing,
      retryAfterSec,
      expiredCooldownKeyIds,
      reason: `Your ${effectiveProvider || target.provider} key is temporarily cooling down (retry in ${retryAfterSec}s).`,
    };
  }

  // Case D: Keys exist in vault for this provider/model, but are failing auth/decryption
  const failingPool = boundFailing.length > 0 ? boundFailing : otherOwnerFailing;
  if (failingPool.length > 0) {
    const effectiveProvider =
      boundFailing.length > 0
        ? boundProvider
        : normProvider(failingPool[0]!.provider);
    return {
      readiness: "unavailable",
      resolvedProvider: effectiveProvider,
      activeKeys: [],
      cooldownKeys: [],
      failingKeys: failingPool,
      expiredCooldownKeyIds,
      reason: `Your ${effectiveProvider || target.provider} API key failed authentication or decryption. Check or re-save it in Settings -> API Keys.`,
    };
  }

  // Case E: Truly no keys configured for this provider or model
  return {
    readiness: "unavailable",
    resolvedProvider: boundProvider,
    activeKeys: [],
    cooldownKeys: [],
    failingKeys: [],
    expiredCooldownKeyIds,
    reason: `No active API keys configured for ${boundProvider || target.provider}.`,
  };
}

/**
 * Single source of truth for the top model bar's `• Ready` pill.
 * Uses the exact same `resolveActiveKeyForModel` logic as chat execution.
 */
export function isModelReady(
  allKeys: ReadonlyArray<VaultKeyCandidate>,
  target: ModelBindingRef | null | undefined,
  now = Date.now(),
): boolean {
  if (!target || !target.modelName.trim()) return false;
  return (
    resolveActiveKeyForModel(allKeys, target, {
      now,
      requireSecret: false,
      allowCooldownFallback: false,
    }).readiness === "ready"
  );
}

/**
 * Returns full readiness details (`ready` | `cooldown` | `unavailable`, `retryAfterSec`)
 * for the UI pill and model picker using the exact same resolver as chat execution.
 */
export function getModelReadiness(
  allKeys: ReadonlyArray<VaultKeyCandidate>,
  target: ModelBindingRef | null | undefined,
  now = Date.now(),
): ModelKeyResolutionResult<VaultKeyCandidate> {
  if (!target || !target.modelName.trim()) {
    return {
      readiness: "unavailable",
      resolvedProvider: "",
      activeKeys: [],
      cooldownKeys: [],
      failingKeys: [],
      expiredCooldownKeyIds: [],
      reason: "No model selected.",
    };
  }
  return resolveActiveKeyForModel(allKeys, target, {
    now,
    requireSecret: false,
    allowCooldownFallback: false,
  });
}
