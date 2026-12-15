import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCloudflareEndpoints,
  DirectTransportError,
  fetchLiveModelsDirect,
  formatDirectTransportDiagnostics,
  normalizeCloudflareBaseUrl,
  parseCloudflareCredential,
  resolveDirectProviderRoute,
  runDirectChatWithFailover,
  sanitizeDiagnosticSnippet,
  stripTrailingClientV4ForRelay,
  testProviderConnectionDirect,
  toAnthropicMessages,
  toGeminiPayload,
  toOpenAiMessages,
} from "./directAiTransport.ts";
import { buildFullUserMessageForModel, createPastedContentItem } from "./pastedContent.ts";
import { resolveActiveKeyForModel } from "./modelKeyResolver.ts";

test("parseCloudflareCredential parses valid formats and rejects missing accountId or URLs", () => {
  assert.deepEqual(parseCloudflareCredential("acc123:tok_secret_456"), {
    accountId: "acc123",
    apiToken: "tok_secret_456",
  });
  assert.deepEqual(parseCloudflareCredential(" acc123 : Bearer tok_secret_456 "), {
    accountId: "acc123",
    apiToken: "tok_secret_456",
  });
  assert.deepEqual(parseCloudflareCredential("acc123|tok_pipe"), {
    accountId: "acc123",
    apiToken: "tok_pipe",
  });
  assert.deepEqual(
    parseCloudflareCredential(JSON.stringify({ account_id: "acc_json", api_token: "tok_json" })),
    { accountId: "acc_json", apiToken: "tok_json" },
  );
  assert.deepEqual(parseCloudflareCredential("acc_line\ntok_line"), {
    accountId: "acc_line",
    apiToken: "tok_line",
  });

  // Invalid inputs
  assert.equal(parseCloudflareCredential("bare_token_without_account"), null);
  assert.equal(parseCloudflareCredential("https://cf-relay.example.workers.dev"), null);
  assert.equal(parseCloudflareCredential("acc with space:tok"), null);
  assert.equal(parseCloudflareCredential("acc/slash:tok"), null);
  assert.equal(parseCloudflareCredential(":only_token"), null);
  assert.equal(parseCloudflareCredential("only_account:"), null);
});

test("Cloudflare URL normalization and endpoint building prevent /models and duplicate /client/v4", () => {
  const relayEndpoints = buildCloudflareEndpoints(
    "https://cf-relay.yh629928.workers.dev/",
    "acc123",
  );
  assert.equal(relayEndpoints.rootBase, "https://cf-relay.yh629928.workers.dev");
  assert.equal(
    relayEndpoints.pingUrl,
    "https://cf-relay.yh629928.workers.dev/accounts/acc123/ai/models/search?per_page=1",
  );
  assert.equal(
    relayEndpoints.redactedPingUrl,
    "https://cf-relay.yh629928.workers.dev/accounts/{accountId}/ai/models/search?per_page=1",
  );
  assert.equal(
    relayEndpoints.modelsUrl,
    "https://cf-relay.yh629928.workers.dev/accounts/acc123/ai/models/search?per_page=100&task=Text%20Generation",
  );
  assert.equal(
    relayEndpoints.chatUrl,
    "https://cf-relay.yh629928.workers.dev/accounts/acc123/ai/v1/chat/completions",
  );
  assert.equal(
    relayEndpoints.imageUrl(),
    "https://cf-relay.yh629928.workers.dev/accounts/acc123/ai/run/@cf/black-forest-labs/flux-1-schnell",
  );

  // Official API root auto-adds /client/v4 and collapses duplicate /client/v4
  assert.equal(
    normalizeCloudflareBaseUrl("https://api.cloudflare.com"),
    "https://api.cloudflare.com/client/v4",
  );
  assert.equal(
    normalizeCloudflareBaseUrl("https://api.cloudflare.com/client/v4/client/v4/"),
    "https://api.cloudflare.com/client/v4",
  );
  // Strips accidentally pasted /accounts/{id}/ai/v1 suffix on relay root
  assert.equal(
    normalizeCloudflareBaseUrl("https://cf-relay.yh629928.workers.dev/accounts/acc123/ai/v1"),
    "https://cf-relay.yh629928.workers.dev",
  );
  // Relay trailing /client/v4 fallback stripper ignores api.cloudflare.com
  assert.equal(
    stripTrailingClientV4ForRelay("https://cf-relay.yh629928.workers.dev/client/v4"),
    "https://cf-relay.yh629928.workers.dev",
  );
  assert.equal(
    stripTrailingClientV4ForRelay("https://api.cloudflare.com/client/v4"),
    null,
  );

  // AI Gateway URLs preserve their gateway path
  const gwEndpoints = buildCloudflareEndpoints(
    "https://gateway.ai.cloudflare.com/v1/acc123/my-gw/workers-ai/v1",
    "acc123",
  );
  assert.equal(
    gwEndpoints.chatUrl,
    "https://gateway.ai.cloudflare.com/v1/acc123/my-gw/workers-ai/v1/chat/completions",
  );
});

test("testProviderConnectionDirect pings Cloudflare relay with parsed Bearer token and redacted endpoint", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; auth: string | null }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({ url, auth: headers.get("Authorization") });
    return new Response(
      JSON.stringify({
        success: true,
        result: [{ id: "uuid-1", name: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const res = await testProviderConnectionDirect({
      providerId: "cloudflare",
      apiKey: "acc123:secret_tok_999",
      customBaseUrl: "https://cf-relay.yh629928.workers.dev",
    });

    assert.equal(res.outcome, "auth_successful");
    assert.equal(res.authenticated, true);
    assert.equal(res.httpStatus, 200);
    assert.equal(
      res.endpointUrl,
      "https://cf-relay.yh629928.workers.dev/accounts/{accountId}/ai/models/search?per_page=1",
    );
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0]!.url,
      "https://cf-relay.yh629928.workers.dev/accounts/acc123/ai/models/search?per_page=1",
    );
    assert.equal(calls[0]!.auth, "Bearer secret_tok_999");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("testProviderConnectionDirect retries without trailing /client/v4 on relay 404 and rejects missing accountId", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.includes("/client/v4/")) {
      return new Response(JSON.stringify({ success: false }), { status: 404 });
    }
    return new Response(JSON.stringify({ success: true, result: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const retryRes = await testProviderConnectionDirect({
      providerId: "cloudflare",
      apiKey: "acc123:secret_tok_999",
      customBaseUrl: "https://cf-relay.yh629928.workers.dev/client/v4",
    });

    assert.equal(retryRes.outcome, "auth_successful");
    assert.equal(retryRes.authenticated, true);
    assert.deepEqual(requestedUrls, [
      "https://cf-relay.yh629928.workers.dev/client/v4/accounts/acc123/ai/models/search?per_page=1",
      "https://cf-relay.yh629928.workers.dev/accounts/acc123/ai/models/search?per_page=1",
    ]);

    const badFormatRes = await testProviderConnectionDirect({
      providerId: "cloudflare",
      apiKey: "bare_token_only",
      customBaseUrl: "https://cf-relay.yh629928.workers.dev",
    });
    assert.equal(badFormatRes.outcome, "connection_failed");
    assert.equal(badFormatRes.httpStatus, 400);
    assert.match(badFormatRes.errorMessage ?? "", /accountId:apiToken/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchLiveModelsDirect parses Cloudflare Workers AI result[].name and filters to Text Generation", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedAuth: string | null = null;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedAuth = new Headers(init?.headers).get("Authorization");
    return new Response(
      JSON.stringify({
        success: true,
        result: [
          {
            id: "uuid-llama",
            name: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
            task: { name: "Text Generation" },
            properties: [{ property_id: "context_window", value: "24000" }],
          },
          {
            id: "uuid-flux",
            name: "@cf/black-forest-labs/flux-1-schnell",
            task: { name: "Text-to-Image" },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const res = await fetchLiveModelsDirect(
      "cloudflare",
      "acc123:tok_live_777",
      "https://cf-relay.yh629928.workers.dev",
    );
    assert.equal(
      capturedUrl,
      "https://cf-relay.yh629928.workers.dev/accounts/acc123/ai/models/search?per_page=100&task=Text%20Generation",
    );
    assert.equal(capturedAuth, "Bearer tok_live_777");
    assert.equal(res.supported, true);
    assert.equal(res.error, undefined);
    assert.equal(res.models.length, 1);
    assert.equal(res.models[0]!.modelId, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
    assert.equal(res.models[0]!.contextLength, 24000);
    assert.equal(res.models[0]!.pricingTier, "free");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("runDirectChatWithFailover routes Cloudflare chat to /accounts/{accountId}/ai/v1/chat/completions and blocks OpenRouter fallback without relay", async () => {
  assert.throws(
    () =>
      resolveDirectProviderRoute({
        providerId: "cloudflare",
        model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        keys: [{ id: "k1", apiKey: "acc123:tok" }],
        openRouterKeys: [{ id: "or1", apiKey: "sk-or-123" }],
      }),
    (err: unknown) =>
      err instanceof DirectTransportError && err.code === "cors_blocked_no_fallback",
  );

  const originalFetch = globalThis.fetch;
  let chatUrl = "";
  let chatAuth: string | null = null;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    chatUrl = String(input);
    chatAuth = new Headers(init?.headers).get("Authorization");
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: "OK from Cloudflare" } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const out = await runDirectChatWithFailover({
      providerId: "cloudflare",
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      messages: [{ role: "user", content: "hi" }],
      keys: [
        {
          id: "k1",
          apiKey: "acc123:tok_chat_888",
          customBaseUrl: "https://cf-relay.yh629928.workers.dev",
        },
      ],
      stream: false,
    });
    assert.equal(
      chatUrl,
      "https://cf-relay.yh629928.workers.dev/accounts/acc123/ai/v1/chat/completions",
    );
    assert.equal(chatAuth, "Bearer tok_chat_888");
    assert.equal(out.reply, "OK from Cloudflare");
    assert.equal(out.usedFallback, "user_relay");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Pasted content-only messages serialize into single clean non-empty parts across Gemini, OpenAI, and Anthropic", () => {
  const longPaste = createPastedContentItem("A".repeat(5200));
  const combined = buildFullUserMessageForModel("", [longPaste]);
  assert.ok(combined.includes("--- Pasted content ---"));
  assert.ok(combined.includes("A".repeat(5200)));

  const messages = [
    { role: "system" as const, content: "You are helpful." },
    { role: "user" as const, content: "" },
    { role: "user" as const, content: combined },
  ];

  const gemini = toGeminiPayload(messages);
  assert.equal(gemini.contents.length, 1);
  assert.equal(gemini.contents[0]!.role, "user");
  assert.equal(gemini.contents[0]!.parts.length, 1);
  assert.equal(gemini.contents[0]!.parts[0]!.text, combined);

  const openai = toOpenAiMessages(messages);
  assert.equal(openai.length, 2);
  assert.equal(openai[1]!.content, combined);

  const anthropic = toAnthropicMessages(messages);
  assert.equal(anthropic.length, 1);
  assert.equal(anthropic[0]!.content, combined);
});

test("Transient HTTP 503 triggers automatic retry with key rotation, does NOT lock single key into cooldown, and surfaces sanitized diagnostics", async () => {
  const originalFetch = globalThis.fetch;

  // 1. Auto-retry succeeds on attempt 2 and rotates keys when 2 keys are configured
  const seenKeys: string[] = [];
  const retryEvents: Array<{ attempt: number; maxRetries: number; status: number | null }> = [];
  let callCount = 0;

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    callCount += 1;
    seenKeys.push(new Headers(init?.headers).get("x-goog-api-key") ?? "");
    if (callCount === 1) {
      return new Response(
        JSON.stringify({
          error: {
            code: 503,
            status: "UNAVAILABLE",
            message: "This model is currently experiencing high demand.",
          },
        }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: "Recovered after 503!" }] } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const out = await runDirectChatWithFailover({
      providerId: "gemini",
      model: "gemini-2.5-flash",
      messages: [{ role: "user", content: "Hello" }],
      keys: [
        { id: "k1", apiKey: "AIzaKeyOne1234567890" },
        { id: "k2", apiKey: "AIzaKeyTwo0987654321" },
      ],
      stream: false,
      retryDelaysMs: [1, 1],
      onRetry: (info) =>
        retryEvents.push({
          attempt: info.attempt,
          maxRetries: info.maxRetries,
          status: info.status,
        }),
    });
    assert.equal(out.reply, "Recovered after 503!");
    assert.equal(out.keyIdUsed, "k2");
    assert.deepEqual(seenKeys, ["AIzaKeyOne1234567890", "AIzaKeyTwo0987654321"]);
    assert.deepEqual(retryEvents, [{ attempt: 1, maxRetries: 2, status: 503 }]);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // 2. Single-key 503 retries twice, does NOT lock the user's only key, and redacts secrets in diagnostics
  let singleKeyFailures = 0;
  let singleKeyAttempts = 0;

  globalThis.fetch = (async () => {
    singleKeyAttempts += 1;
    return new Response(
      JSON.stringify({
        error: {
          code: 503,
          status: "UNAVAILABLE",
          message: "Overloaded for key AIzaSySecretKeyLeak999999999",
        },
      }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    await assert.rejects(
      () =>
        runDirectChatWithFailover({
          providerId: "gemini",
          model: "gemini-2.5-flash",
          messages: [{ role: "user", content: "Long prompt" }],
          keys: [{ id: "only_key", apiKey: "AIzaSySecretKeyLeak999999999" }],
          stream: false,
          retryDelaysMs: [1, 1],
          onKeyFailure: () => {
            singleKeyFailures += 1;
          },
        }),
      (err: unknown) => {
        assert.ok(err instanceof DirectTransportError);
        assert.equal(err.httpStatus, 503);
        assert.ok(err.diagnostics);
        assert.equal(err.diagnostics!.providerId, "gemini");
        assert.equal(err.diagnostics!.modelId, "gemini-2.5-flash");
        assert.equal(err.diagnostics!.httpStatus, 503);
        assert.equal(err.diagnostics!.attempts, 3);
        assert.ok(err.diagnostics!.upstreamMessage?.includes("UNAVAILABLE"));
        assert.ok(!err.diagnostics!.upstreamMessage?.includes("AIzaSySecretKeyLeak999999999"));
        const formattedEn = formatDirectTransportDiagnostics(err.diagnostics!, "en");
        const formattedAr = formatDirectTransportDiagnostics(err.diagnostics!, "ar");
        assert.ok(formattedEn.includes("HTTP 503"));
        assert.ok(formattedEn.includes("gemini-2.5-flash"));
        assert.ok(formattedEn.includes("[redacted]"));
        assert.ok(formattedAr.includes("HTTP 503"));
        return true;
      },
    );
    assert.equal(singleKeyAttempts, 3);
    assert.equal(singleKeyFailures, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // 3. Manual Retry bypasses soft cooldown immediately via allowCooldownFallback
  const now = 1_700_000_000_000;
  const softCooldownKey = {
    id: "k_cool",
    provider: "gemini",
    enabled: true,
    isDefault: true,
    createdAt: 1000,
    status: "cooldown" as const,
    cooldownUntil: now + 24_000,
    models: ["gemini-2.5-flash"],
    value: "AIzaValidKey1234567890",
  };
  const bypassed = resolveActiveKeyForModel(
    [softCooldownKey],
    { provider: "gemini", keyId: "k_cool", modelName: "gemini-2.5-flash" },
    { now, requireSecret: true, allowCooldownFallback: true },
  );
  assert.equal(bypassed.readiness, "ready");
  assert.equal(bypassed.activeKeys.length, 1);
  assert.equal(sanitizeDiagnosticSnippet("Bearer sk-secret-1234567890"), "[redacted]");
});
