export type DirectWireFormat = "openai" | "gemini" | "anthropic";

export type DirectImageAttachment = {
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  dataUrl: string;
};

export type DirectChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
  images?: DirectImageAttachment[];
};

export type DirectKeyCandidate = {
  id: string;
  apiKey: string;
  customBaseUrl?: string | null;
};

export type ProviderRouteConfig = {
  providerId: string;
  wireFormat: DirectWireFormat;
  baseUrl: string;
  chatPath?: string;
  modelsPath?: string;
  corsBlocked?: boolean;
  openRouterModelPrefix?: string;
  defaultTestModel?: string;
};

export type DirectTransportErrorCode =
  | "missing_key"
  | "cors_blocked_no_fallback"
  | "auth_failed"
  | "rate_limited"
  | "model_not_found"
  | "bad_prompt"
  | "timeout";

export class DirectTransportError extends Error {
  readonly code: DirectTransportErrorCode;
  readonly httpStatus: number | null;
  readonly providerId: string;

  constructor(
    providerId: string,
    code: DirectTransportErrorCode,
    message: string,
    httpStatus: number | null = null,
  ) {
    super(message);
    this.name = "DirectTransportError";
    this.providerId = providerId;
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export class DirectStreamAbortedError extends Error {
  constructor() {
    super("aborted");
    this.name = "DirectStreamAbortedError";
  }
}

export type LiveDiscoveredModelDirect = {
  modelId: string;
  modelName: string;
  pricingTier: "free" | "paid" | "unknown";
  contextLength?: number;
  source: "live_api";
};

export const DIRECT_PROVIDER_ROUTES: Record<string, ProviderRouteConfig> = {
  gemini: {
    providerId: "gemini",
    wireFormat: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultTestModel: "gemini-2.5-flash",
  },
  google: {
    providerId: "google",
    wireFormat: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultTestModel: "gemini-2.5-flash",
  },
  openrouter: {
    providerId: "openrouter",
    wireFormat: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultTestModel: "openrouter/free",
  },
  openai: {
    providerId: "openai",
    wireFormat: "openai",
    baseUrl: "https://api.openai.com/v1",
    defaultTestModel: "gpt-4o-mini",
  },
  anthropic: {
    providerId: "anthropic",
    wireFormat: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    defaultTestModel: "claude-haiku-4-5",
  },
  groq: {
    providerId: "groq",
    wireFormat: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultTestModel: "llama-3.1-8b-instant",
  },
  deepseek: {
    providerId: "deepseek",
    wireFormat: "openai",
    baseUrl: "https://api.deepseek.com",
    chatPath: "/chat/completions",
    modelsPath: "/models",
    defaultTestModel: "deepseek-chat",
  },
  xai: {
    providerId: "xai",
    wireFormat: "openai",
    baseUrl: "https://api.x.ai/v1",
  },
  "mistral-ai": {
    providerId: "mistral-ai",
    wireFormat: "openai",
    baseUrl: "https://api.mistral.ai/v1",
    defaultTestModel: "mistral-small-latest",
  },
  meta: {
    providerId: "meta",
    wireFormat: "openai",
    baseUrl: "https://api.llama.com/compat/v1",
  },
  cohere: {
    providerId: "cohere",
    wireFormat: "openai",
    baseUrl: "https://api.cohere.com/compatibility/v1",
  },
  "ai21-labs": {
    providerId: "ai21-labs",
    wireFormat: "openai",
    baseUrl: "https://api.ai21.com/studio/v1",
  },
  minimax: {
    providerId: "minimax",
    wireFormat: "openai",
    baseUrl: "https://api.minimax.io/v1",
    chatPath: "/text/chatcompletion_v2",
  },
  "moonshot-ai": {
    providerId: "moonshot-ai",
    wireFormat: "openai",
    baseUrl: "https://api.moonshot.ai/v1",
  },
  "01-ai": {
    providerId: "01-ai",
    wireFormat: "openai",
    baseUrl: "https://api.01.ai/v1",
  },
  alibaba: {
    providerId: "alibaba",
    wireFormat: "openai",
    baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
  },
  "together-ai": {
    providerId: "together-ai",
    wireFormat: "openai",
    baseUrl: "https://api.together.xyz/v1",
  },
  "fireworks-ai": {
    providerId: "fireworks-ai",
    wireFormat: "openai",
    baseUrl: "https://api.fireworks.ai/inference/v1",
  },
  perplexity: {
    providerId: "perplexity",
    wireFormat: "openai",
    baseUrl: "https://api.perplexity.ai",
    chatPath: "/chat/completions",
  },
  "sarvam-ai": {
    providerId: "sarvam-ai",
    wireFormat: "openai",
    baseUrl: "https://api.sarvam.ai/v1",
  },
  agnes: {
    providerId: "agnes",
    wireFormat: "openai",
    baseUrl: "https://apihub.agnes-ai.com/v1",
  },
  // 6 CORS-blocked providers: require user-owned customBaseUrl relay or OpenRouter fallback
  "z-ai": {
    providerId: "z-ai",
    wireFormat: "openai",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    corsBlocked: true,
    openRouterModelPrefix: "z-ai/",
  },
  "zhipu-ai": {
    providerId: "zhipu-ai",
    wireFormat: "openai",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    corsBlocked: true,
    openRouterModelPrefix: "z-ai/",
  },
  cloudflare: {
    providerId: "cloudflare",
    wireFormat: "openai",
    baseUrl: "https://api.cloudflare.com/client/v4",
    corsBlocked: true,
  },
  nvidia: {
    providerId: "nvidia",
    wireFormat: "openai",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    corsBlocked: true,
    openRouterModelPrefix: "nvidia/",
  },
  bytedance: {
    providerId: "bytedance",
    wireFormat: "openai",
    baseUrl: "https://ark.ap-southeast.bytepluses.com/api/v3",
    corsBlocked: true,
    openRouterModelPrefix: "bytedance/",
  },
  krutrim: {
    providerId: "krutrim",
    wireFormat: "openai",
    baseUrl: "https://cloud.olakrutrim.com/v1",
    corsBlocked: true,
  },
};

export function isProviderCorsBlocked(providerId: string): boolean {
  return DIRECT_PROVIDER_ROUTES[providerId.trim().toLowerCase()]?.corsBlocked === true;
}

function cleanBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function stripProviderPrefix(model: string): string {
  const colonIdx = model.indexOf(":");
  if (colonIdx <= 0) return model;
  const candidate = model.slice(0, colonIdx).trim().toLowerCase();
  return candidate in DIRECT_PROVIDER_ROUTES ? model.slice(colonIdx + 1) : model;
}

function isZeroPrice(val: unknown): boolean {
  if (val === 0 || val === "0") return true;
  if (typeof val === "string") {
    const num = Number(val);
    return Number.isFinite(num) && num === 0;
  }
  return false;
}

function createLinkedSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onAbort, { once: true });
    }
  }
  return {
    controller,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onAbort);
      }
    },
  };
}

function toOpenAiMessages(messages: DirectChatMessage[]) {
  return messages.map((msg) => {
    if (!msg.images || msg.images.length === 0 || msg.role !== "user") {
      return { role: msg.role, content: msg.content };
    }
    return {
      role: msg.role,
      content: [
        { type: "text", text: msg.content },
        ...msg.images.map((img) => ({
          type: "image_url",
          image_url: { url: img.dataUrl },
        })),
      ],
    };
  });
}

function toAnthropicMessages(messages: DirectChatMessage[]) {
  return messages
    .filter((m) => m.role !== "system")
    .map((msg) => {
      if (!msg.images || msg.images.length === 0 || msg.role !== "user") {
        return { role: msg.role, content: msg.content };
      }
      const blocks: Array<Record<string, unknown>> = [];
      for (const img of msg.images) {
        const commaIdx = img.dataUrl.indexOf(",");
        const base64Data = commaIdx > 0 ? img.dataUrl.slice(commaIdx + 1) : "";
        if (base64Data) {
          blocks.push({
            type: "image",
            source: {
              type: "base64",
              media_type: img.mimeType,
              data: base64Data,
            },
          });
        }
      }
      blocks.push({ type: "text", text: msg.content });
      return { role: msg.role, content: blocks };
    });
}

function toGeminiPayload(messages: DirectChatMessage[]) {
  const systemText = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n")
    .trim();

  const contents = messages
    .filter((m) => m.role !== "system")
    .map((msg) => {
      const parts: Array<Record<string, unknown>> = [];
      if (msg.images && msg.images.length > 0 && msg.role === "user") {
        for (const img of msg.images) {
          const commaIdx = img.dataUrl.indexOf(",");
          const base64Data = commaIdx > 0 ? img.dataUrl.slice(commaIdx + 1) : "";
          if (base64Data) {
            parts.push({
              inlineData: {
                mimeType: img.mimeType,
                data: base64Data,
              },
            });
          }
        }
      }
      parts.push({ text: msg.content });
      return {
        role: msg.role === "assistant" ? "model" : "user",
        parts,
      };
    });

  return {
    ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
    contents,
  };
}

export function resolveDirectProviderRoute(params: {
  providerId: string;
  model: string;
  keys: DirectKeyCandidate[];
  openRouterKeys?: DirectKeyCandidate[];
}): {
  effectiveProviderId: string;
  wireFormat: DirectWireFormat;
  baseUrl: string;
  chatPath: string;
  effectiveModel: string;
  keysToUse: DirectKeyCandidate[];
  usedFallback: "none" | "user_relay" | "openrouter";
} {
  const normalized = params.providerId.trim().toLowerCase();
  const route = DIRECT_PROVIDER_ROUTES[normalized];
  const cleanModel = stripProviderPrefix(params.model.trim());

  const relayKeys = params.keys.filter((k) => Boolean(k.customBaseUrl?.trim()));
  if (relayKeys.length > 0) {
    return {
      effectiveProviderId: normalized,
      wireFormat: route?.wireFormat ?? "openai",
      baseUrl: cleanBaseUrl(relayKeys[0]!.customBaseUrl!),
      chatPath: route?.chatPath ?? "/chat/completions",
      effectiveModel: cleanModel,
      keysToUse: relayKeys,
      usedFallback: "user_relay",
    };
  }

  if (route?.corsBlocked) {
    if (params.openRouterKeys && params.openRouterKeys.length > 0) {
      const mappedModel = cleanModel.includes("/")
        ? cleanModel
        : route.openRouterModelPrefix
          ? `${route.openRouterModelPrefix}${cleanModel}`
          : cleanModel;
      return {
        effectiveProviderId: "openrouter",
        wireFormat: "openai",
        baseUrl: DIRECT_PROVIDER_ROUTES.openrouter!.baseUrl,
        chatPath: "/chat/completions",
        effectiveModel: mappedModel,
        keysToUse: params.openRouterKeys,
        usedFallback: "openrouter",
      };
    }
    throw new DirectTransportError(
      normalized,
      "cors_blocked_no_fallback",
      `${params.providerId} blocks direct browser requests (CORS). Add an OpenRouter key as fallback or set a custom relay URL on this key.`,
    );
  }

  if (!route) {
    throw new DirectTransportError(
      normalized,
      "model_not_found",
      `Provider "${params.providerId}" does not have a direct browser chat endpoint configured.`,
    );
  }

  if (params.keys.length === 0) {
    throw new DirectTransportError(
      normalized,
      "missing_key",
      `No active API keys configured for ${params.providerId}.`,
    );
  }

  return {
    effectiveProviderId: normalized,
    wireFormat: route.wireFormat,
    baseUrl: cleanBaseUrl(route.baseUrl),
    chatPath: route.chatPath ?? "/chat/completions",
    effectiveModel: cleanModel,
    keysToUse: params.keys,
    usedFallback: "none",
  };
}

async function classifyHttpError(
  providerId: string,
  response: Response,
): Promise<DirectTransportError> {
  const status = response.status;
  const bodyText = await response.clone().text().catch(() => "");
  if (status === 401 || status === 403) {
    return new DirectTransportError(
      providerId,
      "auth_failed",
      `API key rejected by ${providerId} (HTTP ${status}).`,
      status,
    );
  }
  if (status === 429) {
    return new DirectTransportError(
      providerId,
      "rate_limited",
      `Rate limit reached on ${providerId} (HTTP 429).`,
      status,
    );
  }
  const isUnknownModel =
    status === 404 ||
    (status === 400 &&
      /model.{0,100}(?:not found|not supported|unknown|does not exist)|(?:not found|not supported|unknown|does not exist).{0,100}model/i.test(
        bodyText,
      ));
  if (isUnknownModel) {
    return new DirectTransportError(
      providerId,
      "model_not_found",
      `Model not found on ${providerId} (HTTP ${status}).`,
      status,
    );
  }
  if (status >= 500) {
    return new DirectTransportError(
      providerId,
      "timeout",
      `Provider server error (HTTP ${status}).`,
      status,
    );
  }
  return new DirectTransportError(
    providerId,
    "bad_prompt",
    bodyText.slice(0, 240) || `Provider rejected request (HTTP ${status}).`,
    status,
  );
}

function buildHeaders(
  providerId: string,
  wireFormat: DirectWireFormat,
  apiKey: string,
  stream: boolean,
): Record<string, string> {
  if (wireFormat === "gemini") {
    return {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
      ...(stream ? { Accept: "text/event-stream" } : {}),
    };
  }
  if (wireFormat === "anthropic") {
    return {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
      ...(stream ? { Accept: "text/event-stream" } : {}),
    };
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
    ...(stream ? { Accept: "text/event-stream" } : {}),
  };
  if (providerId === "openrouter" && typeof window !== "undefined") {
    headers["HTTP-Referer"] = window.location.origin;
    headers["X-Title"] = "YFactory AI";
  }
  return headers;
}

function extractOpenAiChunkText(parsed: Record<string, unknown>): string {
  const choices = parsed.choices as
    | Array<{ delta?: { content?: unknown }; message?: { content?: unknown } }>
    | undefined;
  const first = choices?.[0];
  const raw = first?.delta?.content ?? first?.message?.content;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
          return (part as { text: string }).text;
        }
        return "";
      })
      .join("");
  }
  return "";
}

function extractGeminiText(parsed: Record<string, unknown>): string {
  const candidates = parsed.candidates as
    | Array<{ content?: { parts?: Array<{ text?: string }> } }>
    | undefined;
  return (candidates?.[0]?.content?.parts ?? [])
    .map((p) => (typeof p?.text === "string" ? p.text : ""))
    .join("");
}

async function executeSingleAttempt(params: {
  providerId: string;
  wireFormat: DirectWireFormat;
  baseUrl: string;
  chatPath: string;
  apiKey: string;
  model: string;
  messages: DirectChatMessage[];
  stream: boolean;
  signal?: AbortSignal;
  onDelta?: (chunk: string) => void;
}): Promise<string> {
  const { controller, cleanup } = createLinkedSignal(
    params.stream ? 90_000 : 60_000,
    params.signal,
  );

  try {
    let url: string;
    let bodyObj: Record<string, unknown>;

    if (params.wireFormat === "gemini") {
      const action = params.stream ? "streamGenerateContent?alt=sse" : "generateContent";
      url = `${params.baseUrl}/models/${encodeURIComponent(params.model)}:${action}`;
      bodyObj = toGeminiPayload(params.messages);
    } else if (params.wireFormat === "anthropic") {
      const systemText = params.messages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n\n")
        .trim();
      url = `${params.baseUrl}/messages`;
      bodyObj = {
        model: params.model,
        max_tokens: 4096,
        ...(systemText ? { system: systemText } : {}),
        messages: toAnthropicMessages(params.messages),
        ...(params.stream ? { stream: true } : {}),
      };
    } else {
      url = `${params.baseUrl}${params.chatPath}`;
      bodyObj = {
        model: params.model,
        messages: toOpenAiMessages(params.messages),
        ...(params.stream ? { stream: true } : {}),
      };
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: buildHeaders(
          params.providerId,
          params.wireFormat,
          params.apiKey,
          params.stream,
        ),
        body: JSON.stringify(bodyObj),
        signal: controller.signal,
      });
    } catch (err) {
      if (
        params.signal?.aborted ||
        (err instanceof DOMException && err.name === "AbortError" && params.signal?.aborted)
      ) {
        throw new DirectStreamAbortedError();
      }
      throw new DirectTransportError(
        params.providerId,
        "timeout",
        `Direct browser request to ${params.providerId} failed (network or CORS restriction).`,
      );
    }

    if (!response.ok) {
      throw await classifyHttpError(params.providerId, response);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!params.stream || contentType.includes("application/json") || !response.body) {
      const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (!json) {
        throw new DirectTransportError(params.providerId, "timeout", "Empty provider response.");
      }
      let text = "";
      if (params.wireFormat === "gemini") {
        text = extractGeminiText(json);
      } else if (params.wireFormat === "anthropic") {
        const blocks = Array.isArray(json.content)
          ? (json.content as Array<{ text?: unknown }>)
          : [];
        text = blocks
          .map((b) => (typeof b?.text === "string" ? b.text : ""))
          .join("");
      } else {
        text = extractOpenAiChunkText(json);
      }
      if (!text.trim()) {
        throw new DirectTransportError(params.providerId, "timeout", "Provider returned empty text.");
      }
      params.onDelta?.(text);
      return text;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let fullText = "";

    const handleSseLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) return;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === "[DONE]") return;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(dataStr) as Record<string, unknown>;
      } catch {
        return;
      }
      let delta = "";
      if (params.wireFormat === "gemini") {
        delta = extractGeminiText(parsed);
      } else if (params.wireFormat === "anthropic") {
        if (parsed.type === "content_block_delta") {
          const d = parsed.delta as { type?: unknown; text?: unknown } | undefined;
          if (d?.type === "text_delta" && typeof d.text === "string") {
            delta = d.text;
          }
        }
      } else {
        delta = extractOpenAiChunkText(parsed);
      }
      if (delta) {
        fullText += delta;
        params.onDelta?.(delta);
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) handleSseLine(line);
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const line of buffer.split(/\r?\n/)) handleSseLine(line);
      }
    } catch (err) {
      if (params.signal?.aborted) throw new DirectStreamAbortedError();
      if (fullText.trim()) return fullText;
      throw new DirectTransportError(params.providerId, "timeout", "Stream interrupted.");
    } finally {
      reader.releaseLock();
    }

    if (params.signal?.aborted) throw new DirectStreamAbortedError();
    if (!fullText.trim()) {
      throw new DirectTransportError(params.providerId, "timeout", "Empty stream output.");
    }
    return fullText;
  } finally {
    cleanup();
  }
}

export async function runDirectChatWithFailover(params: {
  providerId: string;
  model: string;
  messages: DirectChatMessage[];
  keys: DirectKeyCandidate[];
  openRouterKeys?: DirectKeyCandidate[];
  stream: boolean;
  signal?: AbortSignal;
  onDelta?: (chunk: string) => void;
  onKeySuccess?: (keyId: string) => void;
  onKeyFailure?: (keyId: string, status: number | null) => void;
}): Promise<{
  reply: string;
  keyIdUsed: string;
  usedFallback: "none" | "user_relay" | "openrouter";
}> {
  const resolved = resolveDirectProviderRoute({
    providerId: params.providerId,
    model: params.model,
    keys: params.keys,
    openRouterKeys: params.openRouterKeys,
  });

  let lastError: unknown = null;
  for (const candidate of resolved.keysToUse) {
    try {
      const baseUrl = candidate.customBaseUrl?.trim()
        ? cleanBaseUrl(candidate.customBaseUrl)
        : resolved.baseUrl;
      const reply = await executeSingleAttempt({
        providerId: resolved.effectiveProviderId,
        wireFormat: resolved.wireFormat,
        baseUrl,
        chatPath: resolved.chatPath,
        apiKey: candidate.apiKey,
        model: resolved.effectiveModel,
        messages: params.messages,
        stream: params.stream,
        signal: params.signal,
        onDelta: params.onDelta,
      });
      params.onKeySuccess?.(candidate.id);
      return {
        reply,
        keyIdUsed: candidate.id,
        usedFallback: resolved.usedFallback,
      };
    } catch (err) {
      if (err instanceof DirectStreamAbortedError) throw err;
      lastError = err;
      if (err instanceof DirectTransportError) {
        if (err.code === "auth_failed" || err.code === "rate_limited") {
          params.onKeyFailure?.(candidate.id, err.httpStatus);
          continue;
        }
        if (err.code === "timeout" && (err.httpStatus === null || err.httpStatus >= 500)) {
          params.onKeyFailure?.(candidate.id, err.httpStatus);
          continue;
        }
      }
      throw err;
    }
  }

  if (lastError instanceof Error) throw lastError;
  throw new DirectTransportError(
    params.providerId,
    "missing_key",
    `All API keys failed for ${params.providerId}.`,
  );
}

export async function fetchLiveModelsDirect(
  providerId: string,
  apiKey: string,
  customBaseUrl?: string | null,
): Promise<{
  supported: boolean;
  models: LiveDiscoveredModelDirect[];
  httpStatus?: number;
  error?: string;
}> {
  const normalized = providerId.trim().toLowerCase();
  const route = DIRECT_PROVIDER_ROUTES[normalized];
  if (!route && !customBaseUrl?.trim()) {
    return { supported: false, models: [] };
  }
  if (route?.corsBlocked && !customBaseUrl?.trim()) {
    return {
      supported: true,
      models: [],
      error: `${providerId} blocks direct browser requests (CORS). Add a custom relay URL or use OpenRouter.`,
    };
  }

  const baseUrl = cleanBaseUrl(customBaseUrl?.trim() || route!.baseUrl);
  const { controller, cleanup } = createLinkedSignal(14_000);
  try {
    if (route?.wireFormat === "gemini") {
      const resp = await fetch(`${baseUrl}/models?pageSize=200`, {
        headers: { "x-goog-api-key": apiKey },
        signal: controller.signal,
      });
      if (!resp.ok) {
        return {
          supported: true,
          models: [],
          httpStatus: resp.status,
          error:
            resp.status === 401 || resp.status === 403
              ? "API key rejected by Google Gemini API."
              : `Provider returned HTTP ${resp.status}.`,
        };
      }
      const data = (await resp.json().catch(() => ({}))) as {
        models?: Array<{
          name?: string;
          displayName?: string;
          supportedGenerationMethods?: string[];
          inputTokenLimit?: number;
        }>;
      };
      const items = (data.models ?? [])
        .filter(
          (m) =>
            typeof m.name === "string" &&
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes("generateContent"),
        )
        .map((m) => {
          const id = (m.name ?? "").replace(/^models\//, "");
          const isFlash = /flash/i.test(id);
          return {
            modelId: id,
            modelName: m.displayName?.trim() || id,
            pricingTier: isFlash ? ("free" as const) : ("paid" as const),
            ...(typeof m.inputTokenLimit === "number"
              ? { contextLength: m.inputTokenLimit }
              : {}),
            source: "live_api" as const,
          };
        })
        .sort((a, b) => a.modelId.localeCompare(b.modelId));
      return { supported: true, models: items, httpStatus: resp.status };
    }

    if (route?.wireFormat === "anthropic") {
      const resp = await fetch(`${baseUrl}/models?limit=100`, {
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        signal: controller.signal,
      });
      if (!resp.ok) {
        return {
          supported: true,
          models: [],
          httpStatus: resp.status,
          error:
            resp.status === 401 || resp.status === 403
              ? "API key rejected by Anthropic."
              : `Provider returned HTTP ${resp.status}.`,
        };
      }
      const data = (await resp.json().catch(() => ({}))) as {
        data?: Array<{ id?: string; display_name?: string }>;
      };
      const items = (data.data ?? [])
        .filter((m) => typeof m.id === "string" && m.id.trim().length > 0)
        .map((m) => ({
          modelId: m.id!.trim(),
          modelName: m.display_name?.trim() || m.id!.trim(),
          pricingTier: "paid" as const,
          source: "live_api" as const,
        }));
      return { supported: true, models: items, httpStatus: resp.status };
    }

    const modelsUrl = `${baseUrl}${route?.modelsPath ?? "/models"}`;
    const resp = await fetch(modelsUrl, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    if (!resp.ok) {
      if (normalized === "agnes" && (resp.status === 404 || resp.status === 405)) {
        return { supported: false, models: [] };
      }
      return {
        supported: true,
        models: [],
        httpStatus: resp.status,
        error:
          resp.status === 401 || resp.status === 403
            ? "API key rejected by provider."
            : `Provider returned HTTP ${resp.status}.`,
      };
    }

    const raw = (await resp.json().catch(() => null)) as
      | { data?: Array<Record<string, unknown>> }
      | Array<Record<string, unknown>>
      | null;
    const rawList = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.data)
        ? raw.data
        : [];

    const items: LiveDiscoveredModelDirect[] = [];
    const seen = new Set<string>();

    if (normalized === "openrouter") {
      items.push({
        modelId: "openrouter/free",
        modelName: "OpenRouter Free Models Router",
        pricingTier: "free",
        source: "live_api",
      });
      items.push({
        modelId: "openrouter/auto",
        modelName: "OpenRouter Auto Router",
        pricingTier: "paid",
        source: "live_api",
      });
      seen.add("openrouter/free");
      seen.add("openrouter/auto");
    }

    for (const entry of rawList) {
      const id = typeof entry.id === "string" ? entry.id.trim() : "";
      if (!id || seen.has(id)) continue;
      if (
        normalized === "openai" &&
        /^(text-embedding|tts-|whisper-|dall-e|babbage|davinci|omni-moderation)/i.test(id)
      ) {
        continue;
      }
      if (normalized === "groq" && /^whisper/i.test(id)) continue;
      seen.add(id);

      const displayName =
        typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : id;
      let pricingTier: "free" | "paid" | "unknown" = "paid";
      if (normalized === "openrouter") {
        const pricing = entry.pricing as
          | { prompt?: unknown; completion?: unknown }
          | undefined;
        if (
          id.endsWith(":free") ||
          (pricing && isZeroPrice(pricing.prompt) && isZeroPrice(pricing.completion))
        ) {
          pricingTier = "free";
        }
      } else if (normalized === "groq") {
        pricingTier = "free";
      }

      const ctx =
        typeof entry.context_length === "number"
          ? entry.context_length
          : typeof entry.context_window === "number"
            ? entry.context_window
            : undefined;

      items.push({
        modelId: id,
        modelName: displayName,
        pricingTier,
        ...(ctx ? { contextLength: ctx } : {}),
        source: "live_api",
      });
    }

    items.sort((a, b) => {
      if (a.pricingTier !== b.pricingTier) {
        if (a.pricingTier === "free") return -1;
        if (b.pricingTier === "free") return 1;
      }
      return a.modelName.localeCompare(b.modelName);
    });

    return { supported: true, models: items.slice(0, 350), httpStatus: resp.status };
  } catch {
    return {
      supported: true,
      models: [],
      error: "Could not reach provider API directly from browser (network or CORS restriction).",
    };
  } finally {
    cleanup();
  }
}

export async function testProviderConnectionDirect(params: {
  providerId: string;
  apiKey: string | null;
  customBaseUrl?: string | null;
  includeGenerationTest?: boolean;
  modelId?: string;
}): Promise<{
  endpointUrl: string | null;
  outcome:
    | "auth_successful"
    | "connection_tested"
    | "connection_failed"
    | "provider_unavailable";
  authenticated: boolean;
  httpStatus: number | null;
  networkLatencyMs: number | null;
  apiResponseTimeMs: number | null;
  modelGenerationTimeMs: number | null;
  generationTested: boolean;
  generationModel: string | null;
  errorMessage: string | null;
}> {
  const normalized = params.providerId.trim().toLowerCase();
  const route = DIRECT_PROVIDER_ROUTES[normalized];

  if (!route && !params.customBaseUrl?.trim()) {
    return {
      endpointUrl: null,
      outcome: "provider_unavailable",
      authenticated: false,
      httpStatus: null,
      networkLatencyMs: null,
      apiResponseTimeMs: null,
      modelGenerationTimeMs: null,
      generationTested: false,
      generationModel: null,
      errorMessage: "No direct browser endpoint configured for this provider.",
    };
  }

  if (route?.corsBlocked && !params.customBaseUrl?.trim()) {
    return {
      endpointUrl: route.baseUrl,
      outcome: "connection_failed",
      authenticated: false,
      httpStatus: null,
      networkLatencyMs: null,
      apiResponseTimeMs: null,
      modelGenerationTimeMs: null,
      generationTested: false,
      generationModel: null,
      errorMessage:
        "Blocked by provider CORS policy in browsers. Use OpenRouter fallback or configure your own custom relay URL.",
    };
  }

  const baseUrl = cleanBaseUrl(params.customBaseUrl?.trim() || route!.baseUrl);
  const wireFormat = route?.wireFormat ?? "openai";
  const endpointUrl =
    wireFormat === "gemini"
      ? `${baseUrl}/models?pageSize=5`
      : wireFormat === "anthropic"
        ? `${baseUrl}/models?limit=5`
        : `${baseUrl}${route?.modelsPath ?? "/models"}`;

  const headers: Record<string, string> = { Accept: "application/json" };
  if (params.apiKey) {
    if (wireFormat === "gemini") {
      headers["x-goog-api-key"] = params.apiKey;
    } else if (wireFormat === "anthropic") {
      headers["x-api-key"] = params.apiKey;
      headers["anthropic-version"] = "2023-06-01";
      headers["anthropic-dangerous-direct-browser-access"] = "true";
    } else {
      headers.Authorization = `Bearer ${params.apiKey}`;
    }
  }

  const started = performance.now();
  const { controller, cleanup } = createLinkedSignal(14_000);
  try {
    const resp = await fetch(endpointUrl, { headers, signal: controller.signal });
    const elapsed = Math.max(1, Math.round(performance.now() - started));
    const hasKey = Boolean(params.apiKey);

    if (resp.ok && hasKey) {
      let genMs: number | null = null;
      let genTested = false;
      const targetModel = params.modelId?.trim() || route?.defaultTestModel || null;

      if (params.includeGenerationTest && targetModel && params.apiKey) {
        const genStart = performance.now();
        try {
          await executeSingleAttempt({
            providerId: normalized,
            wireFormat,
            baseUrl,
            chatPath: route?.chatPath ?? "/chat/completions",
            apiKey: params.apiKey,
            model: targetModel,
            messages: [{ role: "user", content: "Reply with OK" }],
            stream: false,
          });
          genMs = Math.max(1, Math.round(performance.now() - genStart));
          genTested = true;
        } catch {
          genMs = null;
          genTested = false;
        }
      }

      return {
        endpointUrl,
        outcome: "auth_successful",
        authenticated: true,
        httpStatus: resp.status,
        networkLatencyMs: elapsed,
        apiResponseTimeMs: elapsed,
        modelGenerationTimeMs: genMs,
        generationTested: genTested,
        generationModel: genTested ? targetModel : null,
        errorMessage: null,
      };
    }

    if (!hasKey && resp.status > 0) {
      return {
        endpointUrl,
        outcome: "connection_tested",
        authenticated: false,
        httpStatus: resp.status,
        networkLatencyMs: elapsed,
        apiResponseTimeMs: elapsed,
        modelGenerationTimeMs: null,
        generationTested: false,
        generationModel: null,
        errorMessage: "Endpoint reachable directly from browser. Add an API key to authenticate.",
      };
    }

    return {
      endpointUrl,
      outcome: "connection_failed",
      authenticated: false,
      httpStatus: resp.status,
      networkLatencyMs: elapsed,
      apiResponseTimeMs: elapsed,
      modelGenerationTimeMs: null,
      generationTested: false,
      generationModel: null,
      errorMessage:
        resp.status === 401 || resp.status === 403
          ? "API key rejected by provider."
          : `Provider returned HTTP ${resp.status}.`,
    };
  } catch {
    return {
      endpointUrl,
      outcome: "connection_failed",
      authenticated: false,
      httpStatus: null,
      networkLatencyMs: null,
      apiResponseTimeMs: null,
      modelGenerationTimeMs: null,
      generationTested: false,
      generationModel: null,
      errorMessage: "Could not reach endpoint directly from browser (network or CORS restriction).",
    };
  } finally {
    cleanup();
  }
}