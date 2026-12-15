import test from "node:test";
import assert from "node:assert/strict";
import type { BrowserVaultKeyMetadata } from "../e2eeBrowserVault";
import {
  buildImageStudioModelOptions,
  formatImageModelSelection,
  isImageCapableModelId,
  parseImageModelSelection,
  resolveSelectedImageModelValue,
} from "./imageProviderModels";

function makeKey(
  overrides: Partial<BrowserVaultKeyMetadata> & { id: string; provider: string },
): BrowserVaultKeyMetadata {
  return {
    providerName: null,
    label: "Key",
    maskedValue: "••••1234",
    enabled: true,
    isDefault: false,
    createdAt: 1000,
    status: "ready",
    models: [],
    customBaseUrl: null,
    cryptoMode: "device_idb",
    ...overrides,
  };
}

test("buildImageStudioModelOptions dynamically lists Provider Center image models with Auto first and no duplicates", () => {
  const now = 10_000;
  const keys: BrowserVaultKeyMetadata[] = [
    makeKey({
      id: "k_openai_1",
      provider: "openai",
      providerName: "OpenAI",
      isDefault: true,
      models: ["gpt-4o", "gpt-image-1", "dall-e-3"],
    }),
    makeKey({
      id: "k_openai_2",
      provider: "openai",
      providerName: "OpenAI",
      models: ["gpt-image-1"], // duplicate model should be deduped
    }),
    makeKey({
      id: "k_gemini_1",
      provider: "gemini",
      providerName: "Gemini",
      models: ["gemini-2.5-flash", "gemini-2.5-flash-image", "imagen-3.0-generate-002"],
    }),
    makeKey({
      id: "k_agnes_1",
      provider: "agnes",
      providerName: "Agnes AI",
      models: [], // should expose default Agnes image model
    }),
    makeKey({
      id: "k_cf_blocked",
      provider: "cloudflare",
      providerName: "Cloudflare",
      customBaseUrl: null, // CORS-blocked without custom relay -> excluded
    }),
    makeKey({
      id: "k_cf_relay",
      provider: "cloudflare",
      providerName: "Cloudflare",
      customBaseUrl: "https://my-relay.workers.dev", // CORS-blocked WITH custom relay -> included
    }),
    makeKey({
      id: "k_disabled",
      provider: "xai",
      enabled: false,
      models: ["grok-2-image"],
    }),
    makeKey({
      id: "k_failing",
      provider: "together-ai",
      status: "failing",
      models: ["black-forest-labs/FLUX.1-schnell"],
    }),
    makeKey({
      id: "k_expired_cd",
      provider: "xai",
      providerName: "xAI",
      status: "cooldown",
      cooldownUntil: now - 500, // expired cooldown should auto-recover to ready
      models: ["grok-2-image"],
    }),
  ];

  const createOpts = buildImageStudioModelOptions(keys, {
    autoLabel: "Auto (Best Ready)",
    mode: "create",
    now,
  });

  // Auto is always first
  assert.equal(createOpts[0]?.value, "auto");
  assert.equal(createOpts[0]?.label, "Auto (Best Ready)");

  // Pollinations free fallback is always last in Create mode
  assert.equal(createOpts[createOpts.length - 1]?.value, "pollinations");

  // No chat-only models (gpt-4o, gemini-2.5-flash) leaked into Image Studio
  assert.equal(
    createOpts.some((o) => o.modelId === "gpt-4o" || o.modelId === "gemini-2.5-flash"),
    false,
  );

  // Deduplicated OpenAI gpt-image-1 (prefers default key k_openai_1)
  const gptImageEntries = createOpts.filter(
    (o) => o.providerId === "openai" && o.modelId === "gpt-image-1",
  );
  assert.equal(gptImageEntries.length, 1);
  assert.equal(gptImageEntries[0]?.keyId, "k_openai_1");

  // Gemini image + Imagen models both present in Create mode
  assert.ok(createOpts.some((o) => o.providerId === "gemini" && o.modelId === "gemini-2.5-flash-image"));
  assert.ok(createOpts.some((o) => o.providerId === "gemini" && o.modelId === "imagen-3.0-generate-002"));

  // Agnes default model exposed even when key.models is empty
  assert.ok(createOpts.some((o) => o.providerId === "agnes" && o.modelId === "agnes-image-2.5-flash"));

  // Cloudflare included only via relay key
  const cfEntries = createOpts.filter((o) => o.providerId === "cloudflare");
  assert.equal(cfEntries.length, 1);
  assert.equal(cfEntries[0]?.keyId, "k_cf_relay");

  // Failing Together AI key excluded; expired cooldown xAI key recovered to ready
  assert.equal(createOpts.some((o) => o.providerId === "together-ai"), false);
  const xaiEntry = createOpts.find((o) => o.providerId === "xai");
  assert.ok(xaiEntry);
  assert.equal(xaiEntry.status, "ready");
});

test("buildImageStudioModelOptions filters Edit mode to edit-capable providers and skips Imagen-only models", () => {
  const keys: BrowserVaultKeyMetadata[] = [
    makeKey({
      id: "k_gemini",
      provider: "gemini",
      models: ["gemini-2.5-flash-image", "imagen-3.0-generate-002"],
    }),
    makeKey({
      id: "k_openai",
      provider: "openai",
      models: ["gpt-image-1"],
    }),
    makeKey({
      id: "k_agnes",
      provider: "agnes",
      models: [],
    }),
  ];

  const editOpts = buildImageStudioModelOptions(keys, { mode: "edit" });
  assert.equal(editOpts[0]?.value, "auto");
  assert.equal(editOpts.some((o) => o.value === "pollinations"), false);
  assert.equal(editOpts.some((o) => o.modelId === "imagen-3.0-generate-002"), false);
  assert.ok(editOpts.some((o) => o.providerId === "gemini" && o.modelId === "gemini-2.5-flash-image"));
  assert.ok(editOpts.some((o) => o.providerId === "openai" && o.modelId === "gpt-image-1"));
  assert.ok(editOpts.some((o) => o.providerId === "agnes" && o.modelId === "agnes-image-2.0-flash"));
});

test("parseImageModelSelection and resolveSelectedImageModelValue preserve legacy selections and fall back cleanly", () => {
  const encoded = formatImageModelSelection("openai", "key_1", "gpt-image-1");
  assert.deepEqual(parseImageModelSelection(encoded), {
    isAuto: false,
    providerId: "openai",
    keyId: "key_1",
    modelId: "gpt-image-1",
  });
  assert.deepEqual(parseImageModelSelection("auto"), {
    isAuto: true,
    providerId: "auto",
  });

  const opts = buildImageStudioModelOptions([
    makeKey({ id: "key_1", provider: "openai", models: ["gpt-image-1"] }),
  ]);

  // Legacy saved "openai" resolves to the live Provider Center OpenAI option
  assert.equal(resolveSelectedImageModelValue("openai", opts), encoded);
  // Missing / deleted provider falls back cleanly to "auto"
  assert.equal(resolveSelectedImageModelValue("pc:agnes::old_key::agnes-image-2.5-flash", opts), "auto");
  // Image-capable model classifier
  assert.equal(isImageCapableModelId("gpt-image-1", "openai"), true);
  assert.equal(isImageCapableModelId("whisper-1", "openai"), false);
});
