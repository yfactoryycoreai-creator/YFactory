import assert from "node:assert/strict";
import test from "node:test";
import {
  getModelReadiness,
  isModelReady,
  normalizeKeyStatusWithExpiry,
  resolveActiveKeyForModel,
  type VaultKeyCandidate,
} from "./modelKeyResolver.ts";
import {
  isFailedAssistantTurn,
  sanitizeConversationHistory,
} from "./chatMessageUtils.ts";

function makeKey(overrides: Partial<VaultKeyCandidate> = {}): VaultKeyCandidate {
  return {
    id: overrides.id ?? "key_1",
    provider: overrides.provider ?? "gemini",
    providerName: overrides.providerName ?? "Google Gemini",
    enabled: overrides.enabled ?? true,
    isDefault: overrides.isDefault ?? false,
    createdAt: overrides.createdAt ?? 1_700_000_000_000,
    status: overrides.status ?? "ready",
    cooldownUntil: overrides.cooldownUntil,
    models: overrides.models ?? ["gemini-3.5-flash-lite"],
    customBaseUrl: overrides.customBaseUrl ?? null,
    value: overrides.value ?? "secret_test_key_123",
  };
}

test("resolves gemini-* model configured under a non-gemini provider without falsely inferring gemini", () => {
  const keys: VaultKeyCandidate[] = [
    makeKey({
      id: "or_key_1",
      provider: "openrouter",
      providerName: "OpenRouter",
      models: ["gemini-3.5-flash-lite", "openai/gpt-4o-mini"],
      value: "sk-or-test-key",
    }),
  ];

  // Even if an older conversation saved provider="gemini", resolver finds the true owner ("openrouter")
  const res = resolveActiveKeyForModel(
    keys,
    {
      provider: "gemini",
      keyId: "stale_deleted_gemini_key",
      modelName: "gemini-3.5-flash-lite",
    },
    { requireSecret: true },
  );

  assert.equal(res.readiness, "ready");
  assert.equal(res.resolvedProvider, "openrouter");
  assert.equal(res.activeKeys.length, 1);
  assert.equal(res.activeKeys[0]?.id, "or_key_1");

  // And when bound directly to "google" or "openrouter", it preserves that exact provider
  const directRes = resolveActiveKeyForModel(
    keys,
    {
      provider: "openrouter",
      keyId: "or_key_1",
      modelName: "gemini-3.5-flash-lite",
    },
    { requireSecret: true },
  );
  assert.equal(directRes.readiness, "ready");
  assert.equal(directRes.resolvedProvider, "openrouter");
  assert.equal(directRes.activeKeys[0]?.id, "or_key_1");
});

test("resolves across multiple deduplicated keys and skips cooling-down key when a sibling ready key exists", () => {
  const now = 2_000_000_000_000;
  const keys: VaultKeyCandidate[] = [
    makeKey({
      id: "gem_key_cool",
      provider: "gemini",
      isDefault: true,
      status: "cooldown",
      cooldownUntil: now + 45_000,
      models: ["gemini-3.5-flash-lite"],
      value: "AIza_cooling",
    }),
    makeKey({
      id: "gem_key_ready",
      provider: "gemini",
      isDefault: false,
      status: "ready",
      models: ["gemini-3.5-flash-lite"],
      value: "AIza_ready",
    }),
  ];

  const res = resolveActiveKeyForModel(
    keys,
    {
      provider: "gemini",
      keyId: "gem_key_cool",
      modelName: "gemini-3.5-flash-lite",
    },
    { now, requireSecret: true },
  );

  assert.equal(res.readiness, "ready");
  assert.equal(res.resolvedProvider, "gemini");
  assert.deepEqual(
    res.activeKeys.map((k) => k.id),
    ["gem_key_ready"],
  );
  assert.deepEqual(
    res.cooldownKeys.map((k) => k.id),
    ["gem_key_cool"],
  );
});

test("auto-clears expired cooldowns and distinguishes active cooldown / failing keys from truly missing keys", () => {
  const now = 2_000_000_000_000;

  // 1. Expired cooldown auto-recovers to ready
  const expiredKey = makeKey({
    id: "gem_expired",
    provider: "gemini",
    status: "cooldown",
    cooldownUntil: now - 1_000,
    models: ["gemini-3.5-flash-lite"],
  });
  const normalized = normalizeKeyStatusWithExpiry(expiredKey, now);
  assert.equal(normalized.expiredCooldown, true);
  assert.equal(normalized.key.status, "ready");
  assert.equal(normalized.key.cooldownUntil, undefined);

  const recovered = resolveActiveKeyForModel(
    [expiredKey],
    { provider: "gemini", keyId: "gem_expired", modelName: "gemini-3.5-flash-lite" },
    { now, requireSecret: true },
  );
  assert.equal(recovered.readiness, "ready");
  assert.deepEqual(recovered.expiredCooldownKeyIds, ["gem_expired"]);
  assert.equal(recovered.activeKeys.length, 1);

  // 2. Active cooldown returns accurate cooldown state + retryAfterSec (never "No active API keys")
  const activeCooldownKey = makeKey({
    id: "gem_cooling",
    provider: "gemini",
    status: "cooldown",
    cooldownUntil: now + 24_200,
    models: ["gemini-3.5-flash-lite"],
  });
  const cooling = resolveActiveKeyForModel(
    [activeCooldownKey],
    { provider: "gemini", keyId: "gem_cooling", modelName: "gemini-3.5-flash-lite" },
    { now, requireSecret: true },
  );
  assert.equal(cooling.readiness, "cooldown");
  assert.equal(cooling.retryAfterSec, 25);
  assert.match(cooling.reason ?? "", /temporarily cooling down \(retry in 25s\)/i);
  assert.doesNotMatch(cooling.reason ?? "", /No active API keys configured/i);

  // 2b. Manual retry with allowCooldownFallback permits immediate attempt
  const manualRetry = resolveActiveKeyForModel(
    [activeCooldownKey],
    { provider: "gemini", keyId: "gem_cooling", modelName: "gemini-3.5-flash-lite" },
    { now, requireSecret: true, allowCooldownFallback: true },
  );
  assert.equal(manualRetry.readiness, "ready");
  assert.deepEqual(
    manualRetry.activeKeys.map((k) => k.id),
    ["gem_cooling"],
  );

  // 3. Failing key returns distinct auth/decryption error (never "No active API keys")
  const failingKey = makeKey({
    id: "gem_failing",
    provider: "gemini",
    status: "failing",
    models: ["gemini-3.5-flash-lite"],
  });
  const failing = resolveActiveKeyForModel(
    [failingKey],
    { provider: "gemini", keyId: "gem_failing", modelName: "gemini-3.5-flash-lite" },
    { now, requireSecret: true },
  );
  assert.equal(failing.readiness, "unavailable");
  assert.equal(failing.failingKeys.length, 1);
  assert.match(failing.reason ?? "", /failed authentication or decryption/i);

  // 4. Truly missing keys report missing message
  const missing = resolveActiveKeyForModel(
    [],
    { provider: "gemini", modelName: "gemini-3.5-flash-lite" },
    { now, requireSecret: true },
  );
  assert.equal(missing.readiness, "unavailable");
  assert.equal(missing.failingKeys.length, 0);
  assert.equal(missing.reason, "No active API keys configured for gemini.");
});

test("single-source-of-truth parity between isModelReady(), getModelReadiness(), and resolveActiveKeyForModel()", () => {
  const now = 2_000_000_000_000;
  const scenarios: Array<{
    name: string;
    keys: VaultKeyCandidate[];
    target: { provider: string; keyId?: string; modelName: string };
    expectedReady: boolean;
  }> = [
    {
      name: "ready key on bound provider",
      keys: [makeKey({ id: "k1", provider: "gemini", status: "ready" })],
      target: { provider: "gemini", keyId: "k1", modelName: "gemini-3.5-flash-lite" },
      expectedReady: true,
    },
    {
      name: "only cooling-down key is NOT green Ready",
      keys: [
        makeKey({
          id: "k2",
          provider: "gemini",
          status: "cooldown",
          cooldownUntil: now + 30_000,
        }),
      ],
      target: { provider: "gemini", keyId: "k2", modelName: "gemini-3.5-flash-lite" },
      expectedReady: false,
    },
    {
      name: "expired cooldown IS Ready in both pill and execution",
      keys: [
        makeKey({
          id: "k3",
          provider: "gemini",
          status: "cooldown",
          cooldownUntil: now - 500,
        }),
      ],
      target: { provider: "gemini", keyId: "k3", modelName: "gemini-3.5-flash-lite" },
      expectedReady: true,
    },
    {
      name: "ready key under another provider owning the model IS Ready in both",
      keys: [
        makeKey({
          id: "k4",
          provider: "google",
          status: "ready",
          models: ["gemini-3.5-flash-lite"],
        }),
      ],
      target: { provider: "gemini", modelName: "gemini-3.5-flash-lite" },
      expectedReady: true,
    },
    {
      name: "failing key is NOT Ready",
      keys: [makeKey({ id: "k5", provider: "gemini", status: "failing" })],
      target: { provider: "gemini", keyId: "k5", modelName: "gemini-3.5-flash-lite" },
      expectedReady: false,
    },
  ];

  for (const s of scenarios) {
    const readyFlag = isModelReady(s.keys, s.target, now);
    const pillState = getModelReadiness(s.keys, s.target, now);
    const execState = resolveActiveKeyForModel(s.keys, s.target, {
      now,
      requireSecret: true,
    });

    assert.equal(readyFlag, s.expectedReady, `${s.name}: isModelReady`);
    assert.equal(
      pillState.readiness === "ready",
      execState.readiness === "ready",
      `${s.name}: pill readiness must match execution readiness`,
    );
    assert.equal(
      pillState.resolvedProvider,
      execState.resolvedProvider,
      `${s.name}: resolvedProvider must match`,
    );
  }
});

test("sanitizeConversationHistory excludes failed/empty assistant turns and merges consecutive user turns", () => {
  const sanitized = sanitizeConversationHistory([
    { role: "system", content: "You are YFactory AI." },
    { role: "assistant", content: "Orphaned leading assistant message" },
    { role: "user", content: "First question" },
    {
      role: "assistant",
      content: "",
      progressSteps: [
        { id: "stream", label: "Connecting to model...", status: "failed" },
      ],
    },
    { role: "user", content: "Second attempt after failure" },
    {
      role: "assistant",
      content: "Good answer",
      progressSteps: [
        { id: "stream", label: "Generated response", status: "completed" },
        { id: "save", label: "Could not save conversation", status: "failed" },
      ],
    },
    {
      role: "assistant",
      content: "Partial error turn",
      progressSteps: [
        { id: "stream", label: "Connecting to model...", status: "failed" },
      ],
    },
    { role: "user", content: "Follow-up question" },
  ]);

  assert.deepEqual(sanitized, [
    { role: "system", content: "You are YFactory AI." },
    {
      role: "user",
      content: "First question\n\nSecond attempt after failure",
    },
    { role: "assistant", content: "Good answer" },
    { role: "user", content: "Follow-up question" },
  ]);

  // Verify cloud-sync save failure alone does NOT mark a valid reply as failed
  assert.equal(
    isFailedAssistantTurn({
      role: "assistant",
      content: "Valid reply",
      progressSteps: [
        { id: "stream", label: "Done", status: "completed" },
        { id: "save", label: "Save failed", status: "failed" },
      ],
    }),
    false,
  );
  assert.equal(
    isFailedAssistantTurn({
      role: "assistant",
      content: "",
      progressSteps: [{ id: "stream", label: "Connecting...", status: "failed" }],
    }),
    true,
  );
});
