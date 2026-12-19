import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeGatewayVaultSecret,
  encodeGatewayVaultSecret,
  isCustomGatewayProviderId,
  toCustomGatewayProviderId,
  validateCustomGatewayUrl,
} from "./customGateways.ts";
import {
  applyRemoteCatalogOverlay,
  getMergedDiscoveredModels,
  inferModelCapabilities,
} from "./modelDiscovery.ts";
import {
  clearAllModelCooldowns,
  detectRoutingTask,
  isFailoverRecoverableError,
  isModelOnCooldown,
  pickNextFailoverCandidate,
  recordModelCooldown,
} from "./autoSwitch.ts";

test("validateCustomGatewayUrl accepts valid https and localhost endpoints and blocks unsafe/private URLs", () => {
  assert.equal(validateCustomGatewayUrl("https://api.example.com/v1/").valid, true);
  assert.equal(
    validateCustomGatewayUrl("https://api.example.com/v1/?foo=bar#hash").normalized,
    "https://api.example.com/v1",
  );
  assert.equal(validateCustomGatewayUrl("http://localhost:11434/v1").valid, true);
  assert.equal(validateCustomGatewayUrl("http://127.0.0.1:8080/v1/").normalized, "http://127.0.0.1:8080/v1");

  // Unsafe schemes
  assert.equal(validateCustomGatewayUrl("javascript:alert(1)").valid, false);
  assert.equal(validateCustomGatewayUrl("file:///etc/passwd").valid, false);
  assert.equal(validateCustomGatewayUrl("data:text/plain;base64,SGVsbG8=").valid, false);
  assert.equal(validateCustomGatewayUrl("http://api.example.com/v1").valid, false);

  // Private LAN / metadata IPs
  assert.equal(validateCustomGatewayUrl("https://10.0.0.1/v1").valid, false);
  assert.equal(validateCustomGatewayUrl("https://192.168.1.10/v1").valid, false);
  assert.equal(validateCustomGatewayUrl("https://172.16.5.2/v1").valid, false);
  assert.equal(validateCustomGatewayUrl("https://169.254.169.254/latest/meta-data").valid, false);
  assert.equal(validateCustomGatewayUrl("https://metadata.google.internal").valid, false);
});

test("custom gateway IDs and vault secret header envelope round-trip cleanly", () => {
  assert.equal(toCustomGatewayProviderId("My-GW"), "custom:my-gw");
  assert.equal(isCustomGatewayProviderId("custom:my-gw"), true);
  assert.equal(isCustomGatewayProviderId("openai"), false);

  // Plain API key stays raw
  assert.equal(encodeGatewayVaultSecret("sk-test-123"), "sk-test-123");
  assert.deepEqual(decodeGatewayVaultSecret("sk-test-123"), {
    apiKey: "sk-test-123",
    customHeaders: {},
  });

  // Key + secret custom headers are packed into envelope
  const packed = encodeGatewayVaultSecret("sk-test-456", {
    "X-Title": "YFactory",
    "HTTP-Referer": "https://yfactory.app",
    "Host": "evil.example", // stripped
  });
  const unpacked = decodeGatewayVaultSecret(packed);
  assert.equal(unpacked.apiKey, "sk-test-456");
  assert.deepEqual(unpacked.customHeaders, {
    "X-Title": "YFactory",
    "HTTP-Referer": "https://yfactory.app",
  });
});

test("modelDiscovery infers capabilities, applies catalog overlay, and deduplicates merged models", () => {
  const visionCaps = inferModelCapabilities("gpt-4o-mini");
  assert.equal(visionCaps.supportsVision, true);
  assert.equal(visionCaps.supportsTools, true);

  const reasonCaps = inferModelCapabilities("deepseek-reasoner");
  assert.equal(reasonCaps.supportsReasoning, true);

  const embedCaps = inferModelCapabilities("text-embedding-3-large");
  assert.equal(embedCaps.supportsTools, false);

  const enriched = applyRemoteCatalogOverlay(
    [
      {
        id: "new-flagship-1",
        label: "new-flagship-1",
        providerId: "openrouter",
        supportsVision: false,
        supportsTools: false,
        source: "live",
        discoveredAt: 1,
      },
    ],
    [
      {
        id: "new-flagship-1",
        label: "New Flagship 1 (200K)",
        contextWindow: 200000,
        supportsVision: true,
        supportsTools: true,
        pricingTier: "free",
      },
    ],
  );
  assert.equal(enriched[0]?.label, "New Flagship 1 (200K)");
  assert.equal(enriched[0]?.contextWindow, 200000);
  assert.equal(enriched[0]?.supportsVision, true);
  assert.equal(enriched[0]?.pricingTier, "free");

  const merged = getMergedDiscoveredModels("openrouter", {
    liveModels: enriched,
    manualModelIds: ["NEW-FLAGSHIP-1", "custom-manual-model"],
    catalogEntries: [],
  });
  assert.equal(merged.length, 2);
  assert.equal(merged[0]?.id, "new-flagship-1");
  assert.equal(merged[1]?.id, "custom-manual-model");
  assert.equal(merged[1]?.source, "manual");
});

test("autoSwitch task detection, recoverable errors, cooldowns, and manual lock behave strictly", () => {
  clearAllModelCooldowns();

  assert.equal(
    detectRoutingTask({
      messages: [{ role: "user", content: "Describe this", images: [{ dataUrl: "x" }] }],
    }),
    "vision",
  );
  assert.equal(
    detectRoutingTask({
      messages: [{ role: "user", content: "Research deeply" }],
      isDeepSearch: true,
    }),
    "deep",
  );
  assert.equal(
    detectRoutingTask({
      messages: [{ role: "user", content: "A".repeat(900) }],
    }),
    "deep",
  );
  assert.equal(
    detectRoutingTask({
      messages: [{ role: "user", content: "Hi!" }],
    }),
    "fast",
  );
  assert.equal(
    detectRoutingTask({
      messages: [{ role: "user", content: "Run tool" }],
      hasTools: true,
    }),
    "general",
  );

  // Recoverable vs non-recoverable errors
  assert.equal(isFailoverRecoverableError({ httpStatus: 429 }).recoverable, true);
  assert.equal(isFailoverRecoverableError({ httpStatus: 402 }).recoverable, true);
  assert.equal(isFailoverRecoverableError({ httpStatus: 503 }).recoverable, true);
  assert.equal(isFailoverRecoverableError({ code: "timeout" }).recoverable, true);
  assert.equal(isFailoverRecoverableError({ name: "AbortError", message: "aborted" }).recoverable, false);
  assert.equal(isFailoverRecoverableError({ name: "DirectStreamAbortedError" }).recoverable, false);
  assert.equal(isFailoverRecoverableError({ httpStatus: 401 }).recoverable, false);

  const now = 1_000_000;
  recordModelCooldown("openai", "gpt-4o-mini", "429 limit", 10, now);
  assert.equal(isModelOnCooldown("openai", "gpt-4o-mini", now + 1000), true);

  const baseConfig = {
    mode: "failover_only" as const,
    cooldownMinutes: 10,
    taskRouting: {},
    failoverChain: [
      { providerId: "openai", modelId: "gpt-4o-mini", enabled: true },
      { providerId: "groq", modelId: "llama-3.1-8b-instant", enabled: false },
      { providerId: "openrouter", modelId: "openrouter/free", enabled: true },
    ],
  };

  // Manual lock strictly disables failover candidate selection
  assert.equal(
    pickNextFailoverCandidate({ ...baseConfig, mode: "manual_lock" }, new Set(), now + 1000),
    null,
  );

  // Skips cooled-down openai and disabled groq -> returns openrouter/free
  const next = pickNextFailoverCandidate(baseConfig, new Set(), now + 1000);
  assert.deepEqual(next, { providerId: "openrouter", modelId: "openrouter/free", enabled: true });

  // After cooldown expires, openai is eligible again
  assert.equal(isModelOnCooldown("openai", "gpt-4o-mini", now + 11 * 60_000), false);
  assert.deepEqual(pickNextFailoverCandidate(baseConfig, new Set(), now + 11 * 60_000), {
    providerId: "openai",
    modelId: "gpt-4o-mini",
    enabled: true,
  });

  clearAllModelCooldowns();
});
