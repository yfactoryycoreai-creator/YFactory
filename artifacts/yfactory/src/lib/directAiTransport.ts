import { sanitizeConversationHistory } from "./chatMessageUtils.ts";
import {
  createAnthropicToolCallAccumulator,
  createOpenAiToolCallAccumulator,
  extractAnthropicToolCallsFromJson,
  extractGeminiToolCalls,
  extractOpenAiToolCallsFromJson,
  isModelToolsUnsupported,
  isToolsUnsupportedHttpError,
  markModelToolsUnsupported,
  toAnthropicTools,
  toGeminiTools,
  toOpenAiTools,
  type UnifiedToolCall,
  type UnifiedToolDefinition,
} from "./ai/toolProtocol.ts";
import {
  decodeGatewayVaultSecret,
  getCustomGatewayByProviderId,
  isCustomGatewayProviderId,
} from "./providers/customGateways.ts";
import { ThinkTagStreamParser } from "./streaming/timelineNormalizer.ts";

async function loadNativeCapacitorHttp(): Promise<{
  request: (opts: {
    url: string;
    method: string;
    headers?: Record<string, string>;
    data?: unknown;
    connectTimeout?: number;
    readTimeout?: number;
    responseType?: "text" | "json";
  }) => Promise<{ status: number; data: unknown; headers?: Record<string, string> }>;
} | null> {
  try {
    const cap = await import("@capacitor/core");
    if (
      cap?.Capacitor &&
      typeof cap.Capacitor.isNativePlatform === "function" &&
      cap.Capacitor.isNativePlatform() &&
      cap.CapacitorHttp
    ) {
      return cap.CapacitorHttp;
    }
  } catch {
    // Web or Node environment without native Capacitor bridge
  }
  return null;
}

export type DirectWireFormat = "openai" | "gemini" | "anthropic";

export type DirectImageAttachment = {
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  dataUrl: string;
};

export type DirectChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  images?: DirectImageAttachment[];
  toolCalls?: UnifiedToolCall[];
  toolCallId?: string;
  toolName?: string;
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

export type DirectTransportErrorKind =
  | "http"
  | "timeout"
  | "network_cors"
  | "empty_response"
  | "config";

export type DirectTransportDiagnostics = {
  providerId: string;
  modelId: string;
  httpStatus: number | null;
  errorKind: DirectTransportErrorKind;
  elapsedMs: number;
  upstreamMessage?: string;
  attempts?: number;
};

export type DirectRetryInfo = {
  attempt: number;
  maxRetries: number;
  status: number | null;
  delayMs: number;
  providerId: string;
};

export class DirectTransportError extends Error {
  readonly code: DirectTransportErrorCode;
  readonly httpStatus: number | null;
  readonly providerId: string;
  readonly diagnostics?: DirectTransportDiagnostics;

  constructor(
    providerId: string,
    code: DirectTransportErrorCode,
    message: string,
    httpStatus: number | null = null,
    diagnostics?: DirectTransportDiagnostics,
  ) {
    super(message);
    this.name = "DirectTransportError";
    this.providerId = providerId;
    this.code = code;
    this.httpStatus = httpStatus;
    this.diagnostics = diagnostics;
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
    chatPath: "/ai/v1/chat/completions",
    corsBlocked: true,
    defaultTestModel: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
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

export type ParsedCloudflareCredential = {
  accountId: string;
  apiToken: string;
};

export function parseCloudflareCredential(
  raw: string | undefined | null,
): ParsedCloudflareCredential | null {
  const clean = String(raw ?? "").trim();
  if (!clean) return null;

  const finalize = (
    accountIdRaw: string,
    apiTokenRaw: string,
  ): ParsedCloudflareCredential | null => {
    const accountId = accountIdRaw.trim();
    const apiToken = apiTokenRaw.trim().replace(/^Bearer\s+/i, "").trim();
    if (!accountId || !apiToken) return null;
    if (/^https?$/i.test(accountId) || /[\s/?#]/.test(accountId)) return null;
    return { accountId, apiToken };
  };

  if (clean.startsWith("{")) {
    try {
      const obj = JSON.parse(clean) as Record<string, unknown>;
      return finalize(
        String(obj.accountId ?? obj.account_id ?? ""),
        String(obj.apiToken ?? obj.api_token ?? obj.token ?? ""),
      );
    } catch {
      return null;
    }
  }

  const sep = clean.includes(":") ? ":" : clean.includes("|") ? "|" : null;
  if (sep) {
    const idx = clean.indexOf(sep);
    return finalize(clean.slice(0, idx), clean.slice(idx + 1));
  }

  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 2 && lines[0] && lines[1]) {
    return finalize(lines[0], lines[1]);
  }

  return null;
}

export function isProviderCorsBlocked(providerId: string): boolean {
  return DIRECT_PROVIDER_ROUTES[providerId.trim().toLowerCase()]?.corsBlocked === true;
}

function cleanBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function isCloudflareAiGatewayUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.toLowerCase() === "gateway.ai.cloudflare.com";
  } catch {
    return false;
  }
}

export function normalizeCloudflareBaseUrl(rawBaseUrl: string): string {
  const cleaned = cleanBaseUrl(rawBaseUrl);
  if (!cleaned) return DIRECT_PROVIDER_ROUTES.cloudflare!.baseUrl;
  try {
    const parsed = new URL(cleaned);
    let pathname = parsed.pathname.replace(/\/+$/, "");
    // Collapse any duplicate /client/v4 segments
    pathname = pathname.replace(/(?:\/client\/v4){2,}/gi, "/client/v4");
    const host = parsed.hostname.toLowerCase();
    if (host === "api.cloudflare.com" && (!pathname || pathname === "/")) {
      pathname = "/client/v4";
    }
    // Strip account-scoped Workers AI suffixes on direct/relay roots (never AI Gateway)
    // so /accounts/{accountId}/ai/... paths are never duplicated.
    if (host !== "gateway.ai.cloudflare.com") {
      pathname = pathname.replace(/\/accounts\/[^/]+\/ai(?:\/v1)?$/i, "");
      pathname = pathname.replace(/\/accounts\/[^/]+$/i, "");
    }
    parsed.pathname = pathname || "/";
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return cleaned.replace(/(?:\/client\/v4){2,}/gi, "/client/v4");
  }
}

export function stripTrailingClientV4ForRelay(baseUrl: string): string | null {
  try {
    const parsed = new URL(baseUrl);
    if (parsed.hostname.toLowerCase() === "api.cloudflare.com") return null;
    const pathname = parsed.pathname.replace(/\/+$/, "");
    if (!/\/client\/v4$/i.test(pathname)) return null;
    const stripped = pathname.replace(/\/client\/v4$/i, "");
    parsed.pathname = stripped || "/";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function buildCloudflareEndpoints(
  rawBaseUrl: string,
  accountId: string,
): {
  rootBase: string;
  pingUrl: string;
  redactedPingUrl: string;
  modelsUrl: string;
  chatUrl: string;
  imageUrl: (modelId?: string) => string;
} {
  const rootBase = normalizeCloudflareBaseUrl(rawBaseUrl);
  const encodedAccountId = encodeURIComponent(accountId.trim());

  if (isCloudflareAiGatewayUrl(rootBase)) {
    const gatewayRoot = rootBase.replace(/\/v1$/i, "");
    const chatBase = /\/v1$/i.test(rootBase) ? rootBase : `${rootBase}/v1`;
    return {
      rootBase,
      pingUrl: `${gatewayRoot}/models`,
      redactedPingUrl: `${gatewayRoot}/models`,
      modelsUrl: `${gatewayRoot}/models`,
      chatUrl: `${chatBase}/chat/completions`,
      imageUrl: (modelId = "@cf/black-forest-labs/flux-1-schnell") =>
        `${gatewayRoot}/${modelId.replace(/^\/+/, "")}`,
    };
  }

  return {
    rootBase,
    pingUrl: `${rootBase}/accounts/${encodedAccountId}/ai/models/search?per_page=1`,
    redactedPingUrl: `${rootBase}/accounts/{accountId}/ai/models/search?per_page=1`,
    modelsUrl: `${rootBase}/accounts/${encodedAccountId}/ai/models/search?per_page=100&task=Text%20Generation`,
    chatUrl: `${rootBase}/accounts/${encodedAccountId}/ai/v1/chat/completions`,
    imageUrl: (modelId = "@cf/black-forest-labs/flux-1-schnell") =>
      `${rootBase}/accounts/${encodedAccountId}/ai/run/${modelId.replace(/^\/+/, "")}`,
  };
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

export const FIRST_BYTE_TIMEOUT_MS = 120_000;
export const STREAM_STALL_TIMEOUT_MS = 90_000;
export const DEFAULT_TRANSIENT_RETRY_DELAYS_MS: readonly number[] = [1500, 3000];

const SECRET_REDACTION_RE =
  /\b(sk-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._-]{8,}|gsk_[A-Za-z0-9_-]{8,}|hf_[A-Za-z0-9_-]{8,}|x-goog-api-key[:=]\s*\S+|api[_-]?key[:=]\s*\S+)\b/gi;

export function sanitizeDiagnosticSnippet(
  raw: string | undefined | null,
  maxLen = 220,
): string | undefined {
  if (!raw) return undefined;
  let extracted = raw.trim();
  if (!extracted) return undefined;

  if (extracted.startsWith("{") || extracted.startsWith("[")) {
    try {
      const parsed = JSON.parse(extracted) as unknown;
      const obj = Array.isArray(parsed)
        ? (parsed[0] as Record<string, unknown> | undefined)
        : (parsed as Record<string, unknown> | undefined);
      const errObj =
        obj && typeof obj.error === "object" && obj.error !== null
          ? (obj.error as Record<string, unknown>)
          : obj;
      const msgParts: string[] = [];
      if (typeof errObj?.status === "string" && errObj.status.trim()) {
        msgParts.push(errObj.status.trim());
      }
      if (typeof errObj?.message === "string" && errObj.message.trim()) {
        msgParts.push(errObj.message.trim());
      } else if (typeof obj?.message === "string" && obj.message.trim()) {
        msgParts.push(obj.message.trim());
      } else if (typeof obj?.detail === "string" && obj.detail.trim()) {
        msgParts.push(obj.detail.trim());
      }
      if (msgParts.length > 0) {
        extracted = msgParts.join(": ");
      }
    } catch {
      // Fall back to raw text sanitization
    }
  }

  const cleaned = extracted
    .replace(SECRET_REDACTION_RE, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? cleaned.slice(0, maxLen) : undefined;
}

export function formatDirectTransportDiagnostics(
  diag: DirectTransportDiagnostics,
  locale = "en",
): string {
  const lower = (locale || "en").toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  const elapsedSec = (Math.max(100, diag.elapsedMs) / 1000).toFixed(1);

  const statusText =
    diag.httpStatus !== null
      ? `HTTP ${diag.httpStatus}`
      : diag.errorKind === "timeout"
        ? isAr
          ? "انتهاء المهلة (Timeout)"
          : isFr
            ? "Délai dépassé (Timeout)"
            : "Timeout"
        : diag.errorKind === "network_cors"
          ? isAr
            ? "خطأ شبكة / CORS"
            : isFr
              ? "Erreur réseau / CORS"
              : "Network/CORS error"
          : diag.errorKind === "empty_response"
            ? isAr
              ? "استجابة فارغة"
              : isFr
                ? "Réponse vide"
                : "Empty response"
            : isAr
              ? "خطأ إعداد"
              : isFr
                ? "Erreur de configuration"
                : "Configuration error";

  const providerLine = isAr
    ? `المزوّد: ${diag.providerId} · النموذج: ${diag.modelId}`
    : isFr
      ? `Fournisseur : ${diag.providerId} · Modèle : ${diag.modelId}`
      : `Provider: ${diag.providerId} · Model: ${diag.modelId}`;

  const statusLine = isAr
    ? `الحالة: ${statusText} · المدة: ${elapsedSec}ث${diag.attempts && diag.attempts > 1 ? ` · المحاولات: ${diag.attempts}` : ""}`
    : isFr
      ? `Statut : ${statusText} · Durée : ${elapsedSec}s${diag.attempts && diag.attempts > 1 ? ` · Tentatives : ${diag.attempts}` : ""}`
      : `Status: ${statusText} · Elapsed: ${elapsedSec}s${diag.attempts && diag.attempts > 1 ? ` · Attempts: ${diag.attempts}` : ""}`;

  const upstream = sanitizeDiagnosticSnippet(diag.upstreamMessage, 220);
  if (!upstream) {
    return `${providerLine}\n${statusLine}`;
  }
  const detailLine = isAr
    ? `رسالة المزوّد: ${upstream}`
    : isFr
      ? `Réponse du fournisseur : ${upstream}`
      : `Upstream: ${upstream}`;
  return `${providerLine}\n${statusLine}\n${detailLine}`;
}

function createLinkedSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): {
  controller: AbortController;
  cleanup: () => void;
  didTimeout: () => boolean;
  disarmTimeout: () => void;
  resetTimeout: (nextMs: number) => void;
} {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onAbort, { once: true });
    }
  }

  const disarmTimeout = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const resetTimeout = (nextMs: number) => {
    disarmTimeout();
    if (!controller.signal.aborted) {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, nextMs);
    }
  };

  return {
    controller,
    didTimeout: () => timedOut,
    disarmTimeout,
    resetTimeout,
    cleanup: () => {
      disarmTimeout();
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onAbort);
      }
    },
  };
}

export function toOpenAiMessages(messages: DirectChatMessage[]) {
  const out: Array<Record<string, unknown>> = [];
  for (const msg of messages) {
    if (msg.role === "tool") {
      if (!msg.toolCallId) continue;
      out.push({
        role: "tool",
        tool_call_id: msg.toolCallId,
        content: typeof msg.content === "string" ? msg.content : "",
      });
      continue;
    }

    const cleanText = typeof msg.content === "string" ? msg.content.trim() : "";
    if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      out.push({
        role: "assistant",
        content: cleanText || null,
        tool_calls: msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function",
          function: {
            name: tc.name,
            arguments: tc.argumentsJson || JSON.stringify(tc.parsedArgs ?? {}),
          },
        })),
      });
      continue;
    }

    const hasImages = Boolean(msg.images && msg.images.length > 0 && msg.role === "user");
    if (!hasImages) {
      if (!cleanText) continue;
      out.push({ role: msg.role, content: cleanText });
      continue;
    }
    const parts: Array<Record<string, unknown>> = [];
    if (cleanText) {
      parts.push({ type: "text", text: cleanText });
    }
    for (const img of msg.images!) {
      parts.push({
        type: "image_url",
        image_url: { url: img.dataUrl },
      });
    }
    if (parts.length > 0) {
      out.push({ role: msg.role, content: parts });
    }
  }
  return out;
}

export function toAnthropicMessages(messages: DirectChatMessage[]) {
  const out: Array<{ role: "user" | "assistant"; content: string | Array<Record<string, unknown>> }> = [];

  const appendToRole = (
    role: "user" | "assistant",
    blocks: Array<Record<string, unknown>>,
    plainText?: string,
  ) => {
    const prev = out[out.length - 1];
    if (prev && prev.role === role) {
      if (typeof prev.content === "string" && plainText !== undefined) {
        prev.content = `${prev.content}\n\n${plainText}`;
      } else {
        const prevBlocks =
          typeof prev.content === "string"
            ? [{ type: "text", text: prev.content }]
            : prev.content;
        prev.content = [...prevBlocks, ...blocks];
      }
      return;
    }
    out.push({
      role,
      content: plainText !== undefined ? plainText : blocks,
    });
  };

  for (const msg of messages) {
    if (msg.role === "system") continue;

    if (msg.role === "tool") {
      if (!msg.toolCallId) continue;
      appendToRole("user", [
        {
          type: "tool_result",
          tool_use_id: msg.toolCallId,
          content: typeof msg.content === "string" ? msg.content : "",
        },
      ]);
      continue;
    }

    const role: "user" | "assistant" = msg.role === "assistant" ? "assistant" : "user";
    const cleanText = typeof msg.content === "string" ? msg.content.trim() : "";

    if (role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
      const blocks: Array<Record<string, unknown>> = [];
      if (cleanText) blocks.push({ type: "text", text: cleanText });
      for (const tc of msg.toolCalls) {
        blocks.push({
          type: "tool_use",
          id: tc.id,
          name: tc.name,
          input: tc.parsedArgs ?? {},
        });
      }
      appendToRole("assistant", blocks);
      continue;
    }

    const hasImages = Boolean(msg.images && msg.images.length > 0 && role === "user");
    const blocks: Array<Record<string, unknown>> = [];
    if (hasImages) {
      for (const img of msg.images!) {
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
      if (cleanText) {
        blocks.push({ type: "text", text: cleanText });
      }
    }
    if (!hasImages && !cleanText) continue;
    if (hasImages && blocks.length === 0) continue;

    appendToRole(
      role,
      hasImages ? blocks : [{ type: "text", text: cleanText }],
      hasImages ? undefined : cleanText,
    );
  }
  return out;
}

export function toGeminiPayload(messages: DirectChatMessage[]) {
  const systemText = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content.trim())
    .filter(Boolean)
    .join("\n\n")
    .trim();

  const contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> = [];

  const appendGeminiTurn = (role: "user" | "model", parts: Array<Record<string, unknown>>) => {
    if (parts.length === 0) return;
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      const lastPrevPart = prev.parts[prev.parts.length - 1];
      if (
        parts.length === 1 &&
        typeof parts[0]?.text === "string" &&
        lastPrevPart &&
        typeof lastPrevPart.text === "string" &&
        Object.keys(lastPrevPart).length === 1
      ) {
        lastPrevPart.text = `${lastPrevPart.text}\n\n${parts[0].text}`;
      } else {
        prev.parts.push(...parts);
      }
    } else {
      contents.push({ role, parts });
    }
  };

  for (const msg of messages) {
    if (msg.role === "system") continue;

    if (msg.role === "tool") {
      const fnName = msg.toolName || msg.toolCallId;
      if (!fnName) continue;
      let parsedResp: Record<string, unknown>;
      try {
        const maybe = JSON.parse(msg.content);
        parsedResp =
          maybe && typeof maybe === "object" && !Array.isArray(maybe)
            ? (maybe as Record<string, unknown>)
            : { result: msg.content };
      } catch {
        parsedResp = { result: msg.content };
      }
      appendGeminiTurn("user", [
        {
          functionResponse: {
            name: fnName,
            response: parsedResp,
          },
        },
      ]);
      continue;
    }

    const role: "user" | "model" = msg.role === "assistant" ? "model" : "user";
    const cleanText = typeof msg.content === "string" ? msg.content.trim() : "";
    const parts: Array<Record<string, unknown>> = [];
    if (msg.images && msg.images.length > 0 && role === "user") {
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
    if (cleanText) {
      parts.push({ text: cleanText });
    }
    if (role === "model" && msg.toolCalls && msg.toolCalls.length > 0) {
      for (const tc of msg.toolCalls) {
        parts.push({
          functionCall: {
            name: tc.name,
            args: tc.parsedArgs ?? {},
          },
        });
      }
    }
    appendGeminiTurn(role, parts);
  }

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

  if (isCustomGatewayProviderId(normalized)) {
    const gw = getCustomGatewayByProviderId(normalized);
    const wireFormat: DirectWireFormat = gw?.protocol ?? "openai";
    const resolvedBase = cleanBaseUrl(
      gw?.baseUrl || params.keys.find((k) => Boolean(k.customBaseUrl?.trim()))?.customBaseUrl || "",
    );
    if (!resolvedBase) {
      throw new DirectTransportError(
        normalized,
        "missing_key",
        `Custom gateway "${params.providerId}" is missing a valid Base URL.`,
      );
    }
    if (params.keys.length === 0) {
      throw new DirectTransportError(
        normalized,
        "missing_key",
        `No active API key configured for custom gateway "${gw?.name ?? params.providerId}".`,
      );
    }
    const chatPath =
      wireFormat === "anthropic"
        ? "/messages"
        : wireFormat === "gemini"
          ? ""
          : "/chat/completions";
    return {
      effectiveProviderId: normalized,
      wireFormat,
      baseUrl: resolvedBase,
      chatPath,
      effectiveModel: cleanModel,
      keysToUse: params.keys,
      usedFallback: "user_relay",
    };
  }

  const relayKeys = params.keys.filter((k) => Boolean(k.customBaseUrl?.trim()));
  if (relayKeys.length > 0) {
    const rawRelayBase = relayKeys[0]!.customBaseUrl!;
    return {
      effectiveProviderId: normalized,
      wireFormat: route?.wireFormat ?? "openai",
      baseUrl:
        normalized === "cloudflare"
          ? normalizeCloudflareBaseUrl(rawRelayBase)
          : cleanBaseUrl(rawRelayBase),
      chatPath: route?.chatPath ?? "/chat/completions",
      effectiveModel: cleanModel,
      keysToUse: relayKeys,
      usedFallback: "user_relay",
    };
  }

  if (route?.corsBlocked) {
    if (
      route.openRouterModelPrefix &&
      params.openRouterKeys &&
      params.openRouterKeys.length > 0
    ) {
      const mappedModel = cleanModel.includes("/")
        ? cleanModel
        : `${route.openRouterModelPrefix}${cleanModel}`;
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
      route.openRouterModelPrefix
        ? `${params.providerId} blocks direct browser requests (CORS). Add an OpenRouter key as fallback or set a custom relay URL on this key.`
        : `${params.providerId} blocks direct browser requests (CORS). Configure your own personal Custom Relay URL on this key.`,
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

function classifyRawHttpError(
  providerId: string,
  modelId: string,
  status: number,
  bodyText: string,
  elapsedMs: number,
): DirectTransportError {
  const upstreamMessage = sanitizeDiagnosticSnippet(bodyText, 220);
  const diagnostics: DirectTransportDiagnostics = {
    providerId,
    modelId,
    httpStatus: status,
    errorKind: "http",
    elapsedMs: Math.max(1, elapsedMs),
    ...(upstreamMessage ? { upstreamMessage } : {}),
  };

  if (status === 401 || status === 403) {
    return new DirectTransportError(
      providerId,
      "auth_failed",
      upstreamMessage
        ? `API key rejected by ${providerId} (HTTP ${status}): ${upstreamMessage}`
        : `API key rejected by ${providerId} (HTTP ${status}).`,
      status,
      diagnostics,
    );
  }
  if (status === 429 || status === 402) {
    return new DirectTransportError(
      providerId,
      "rate_limited",
      upstreamMessage
        ? `Rate limit or quota reached on ${providerId} (HTTP ${status}): ${upstreamMessage}`
        : `Rate limit or quota reached on ${providerId} (HTTP ${status}).`,
      status,
      diagnostics,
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
      upstreamMessage
        ? `Model not found on ${providerId} (HTTP ${status}): ${upstreamMessage}`
        : `Model not found on ${providerId} (HTTP ${status}).`,
      status,
      diagnostics,
    );
  }
  if (status >= 500) {
    return new DirectTransportError(
      providerId,
      "timeout",
      upstreamMessage
        ? `Provider server error (HTTP ${status}): ${upstreamMessage}`
        : `Provider server error (HTTP ${status}).`,
      status,
      diagnostics,
    );
  }
  return new DirectTransportError(
    providerId,
    "bad_prompt",
    upstreamMessage || `Provider rejected request (HTTP ${status}).`,
    status,
    diagnostics,
  );
}

async function classifyHttpError(
  providerId: string,
  modelId: string,
  response: Response,
  elapsedMs: number,
): Promise<DirectTransportError> {
  const status = response.status;
  const bodyText = await response.clone().text().catch(() => "");
  return classifyRawHttpError(providerId, modelId, status, bodyText, elapsedMs);
}

function buildHeaders(
  providerId: string,
  wireFormat: DirectWireFormat,
  apiKey: string,
  stream: boolean,
  customHeaders?: Record<string, string>,
): Record<string, string> {
  let headers: Record<string, string>;
  if (wireFormat === "gemini") {
    headers = {
      "Content-Type": "application/json",
      ...(apiKey ? { "x-goog-api-key": apiKey } : {}),
      ...(stream ? { Accept: "text/event-stream" } : {}),
    };
  } else if (wireFormat === "anthropic") {
    headers = {
      "Content-Type": "application/json",
      ...(apiKey ? { "x-api-key": apiKey } : {}),
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
      ...(stream ? { Accept: "text/event-stream" } : {}),
    };
  } else {
    headers = {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      ...(stream ? { Accept: "text/event-stream" } : {}),
    };
    if (providerId === "openrouter" && typeof window !== "undefined") {
      headers["HTTP-Referer"] = window.location.origin;
      headers["X-Title"] = "YFactory AI";
    }
  }
  if (customHeaders) {
    for (const [k, v] of Object.entries(customHeaders)) {
      const cleanKey = k.trim();
      const cleanVal = String(v ?? "").trim();
      if (cleanKey && cleanVal) {
        headers[cleanKey] = cleanVal;
      }
    }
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

function extractOpenAiChunkReasoning(parsed: Record<string, unknown>): string {
  const choices = parsed.choices as
    | Array<{
        delta?: {
          reasoning_content?: unknown;
          reasoning?: unknown;
          thinking?: unknown;
          reasoning_details?: unknown;
        };
        message?: {
          reasoning_content?: unknown;
          reasoning?: unknown;
          thinking?: unknown;
          reasoning_details?: unknown;
        };
      }>
    | undefined;
  const source = choices?.[0]?.delta ?? choices?.[0]?.message;
  if (!source) return "";
  if (typeof source.reasoning_content === "string" && source.reasoning_content) {
    return source.reasoning_content;
  }
  if (typeof source.reasoning === "string" && source.reasoning) {
    return source.reasoning;
  }
  if (typeof source.thinking === "string" && source.thinking) {
    return source.thinking;
  }
  if (Array.isArray(source.reasoning_details)) {
    let acc = "";
    for (const entry of source.reasoning_details) {
      if (!entry || typeof entry !== "object") continue;
      const obj = entry as { text?: unknown; summary?: unknown };
      if (typeof obj.text === "string" && obj.text) acc += obj.text;
      else if (typeof obj.summary === "string" && obj.summary) acc += obj.summary;
    }
    if (acc) return acc;
  }
  return "";
}

function extractGeminiText(parsed: Record<string, unknown>): string {
  const candidates = parsed.candidates as
    | Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>
    | undefined;
  return (candidates?.[0]?.content?.parts ?? [])
    .filter((p) => p?.thought !== true)
    .map((p) => (typeof p?.text === "string" ? p.text : ""))
    .join("");
}

function extractGeminiThought(parsed: Record<string, unknown>): string {
  const candidates = parsed.candidates as
    | Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>
    | undefined;
  return (candidates?.[0]?.content?.parts ?? [])
    .filter((p) => p?.thought === true)
    .map((p) => (typeof p?.text === "string" ? p.text : ""))
    .join("");
}

function isTransientRetryableError(err: unknown): boolean {
  if (!(err instanceof DirectTransportError)) return false;
  if (err.httpStatus === 502 || err.httpStatus === 503 || err.httpStatus === 504) {
    return true;
  }
  if (err.httpStatus === null && err.diagnostics?.errorKind === "network_cors") {
    return true;
  }
  return false;
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DirectStreamAbortedError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DirectStreamAbortedError());
    };
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

async function executeSingleAttempt(params: {
  providerId: string;
  wireFormat: DirectWireFormat;
  baseUrl: string;
  chatPath: string;
  apiKey: string;
  model: string;
  messages: DirectChatMessage[];
  tools?: ReadonlyArray<UnifiedToolDefinition>;
  stream: boolean;
  signal?: AbortSignal;
  onDelta?: (chunk: string) => void;
  onReasoningDelta?: (chunk: string) => void;
  firstByteTimeoutMs?: number;
  temperature?: number;
  maxTokens?: number;
}): Promise<{ text: string; toolCalls: UnifiedToolCall[] }> {
  const attemptStartedAt = Date.now();
  const hasTools = Boolean(params.tools && params.tools.length > 0);
  const { controller, cleanup, didTimeout, resetTimeout } = createLinkedSignal(
    params.firstByteTimeoutMs ?? FIRST_BYTE_TIMEOUT_MS,
    params.signal,
  );

  try {
    let url: string;
    let bodyObj: Record<string, unknown>;
    const unpackedSecret = decodeGatewayVaultSecret(params.apiKey);
    let effectiveApiKey = unpackedSecret.apiKey;
    const customHeaders = unpackedSecret.customHeaders;
    let cloudflareRetryUrl: string | null = null;
    const hasTemp = typeof params.temperature === "number" && Number.isFinite(params.temperature);
    const hasMaxTokens = typeof params.maxTokens === "number" && Number.isFinite(params.maxTokens) && params.maxTokens > 0;
    const safeMaxTokens = hasMaxTokens ? Math.round(params.maxTokens!) : undefined;

    if (params.providerId === "cloudflare") {
      const cfCred = parseCloudflareCredential(effectiveApiKey);
      if (!cfCred) {
        throw new DirectTransportError(
          "cloudflare",
          "auth_failed",
          "Invalid Cloudflare key format. Save your key as accountId:apiToken.",
          400,
          {
            providerId: "cloudflare",
            modelId: params.model,
            httpStatus: 400,
            errorKind: "config",
            elapsedMs: Math.max(1, Date.now() - attemptStartedAt),
            upstreamMessage: "Invalid Cloudflare key format (expected accountId:apiToken).",
          },
        );
      }
      const cfEndpoints = buildCloudflareEndpoints(params.baseUrl, cfCred.accountId);
      url = cfEndpoints.chatUrl;
      effectiveApiKey = cfCred.apiToken;
      const strippedBase = stripTrailingClientV4ForRelay(cfEndpoints.rootBase);
      if (strippedBase) {
        cloudflareRetryUrl = buildCloudflareEndpoints(strippedBase, cfCred.accountId).chatUrl;
      }
      bodyObj = {
        model: params.model,
        messages: toOpenAiMessages(params.messages),
        ...(hasTools ? { tools: toOpenAiTools(params.tools!) } : {}),
        ...(hasTemp ? { temperature: params.temperature } : {}),
        ...(safeMaxTokens ? { max_tokens: safeMaxTokens } : {}),
        ...(params.stream ? { stream: true } : {}),
      };
    } else if (params.wireFormat === "gemini") {
      const action = params.stream ? "streamGenerateContent?alt=sse" : "generateContent";
      url = `${params.baseUrl}/models/${encodeURIComponent(params.model)}:${action}`;
      const baseGemini = toGeminiPayload(params.messages) as Record<string, unknown>;
      const existingGenCfg =
        baseGemini.generationConfig && typeof baseGemini.generationConfig === "object"
          ? (baseGemini.generationConfig as Record<string, unknown>)
          : undefined;
      bodyObj = {
        ...baseGemini,
        ...(hasTemp || safeMaxTokens
          ? {
              generationConfig: {
                ...(existingGenCfg ?? {}),
                ...(hasTemp ? { temperature: params.temperature } : {}),
                ...(safeMaxTokens ? { maxOutputTokens: safeMaxTokens } : {}),
              },
            }
          : {}),
        ...(hasTools ? { tools: toGeminiTools(params.tools!) } : {}),
      };
    } else if (params.wireFormat === "anthropic") {
      const systemText = params.messages
        .filter((m) => m.role === "system")
        .map((m) => m.content.trim())
        .filter(Boolean)
        .join("\n\n")
        .trim();
      url = `${params.baseUrl}/messages`;
      bodyObj = {
        model: params.model,
        max_tokens: safeMaxTokens ?? 4096,
        ...(hasTemp ? { temperature: params.temperature } : {}),
        ...(systemText ? { system: systemText } : {}),
        messages: toAnthropicMessages(params.messages),
        ...(hasTools ? { tools: toAnthropicTools(params.tools!) } : {}),
        ...(params.stream ? { stream: true } : {}),
      };
    } else {
      url = `${params.baseUrl}${params.chatPath}`;
      bodyObj = {
        model: params.model,
        messages: toOpenAiMessages(params.messages),
        ...(hasTools ? { tools: toOpenAiTools(params.tools!) } : {}),
        ...(hasTemp ? { temperature: params.temperature } : {}),
        ...(safeMaxTokens ? { max_tokens: safeMaxTokens } : {}),
        ...(params.stream ? { stream: true } : {}),
      };
    }

    const requestHeaders = buildHeaders(
      params.providerId,
      params.wireFormat,
      effectiveApiKey,
      params.stream,
      customHeaders,
    );
    const requestBody = JSON.stringify(bodyObj);

    const parseJsonChatResult = (json: Record<string, unknown>) => {
      let text = "";
      let toolCalls: UnifiedToolCall[] = [];
      if (params.wireFormat === "gemini") {
        text = extractGeminiText(json);
        toolCalls = extractGeminiToolCalls(json);
      } else if (params.wireFormat === "anthropic") {
        const blocks = Array.isArray(json.content)
          ? (json.content as Array<{ text?: unknown }>)
          : [];
        text = blocks
          .map((b) => (typeof b?.text === "string" ? b.text : ""))
          .join("");
        toolCalls = extractAnthropicToolCallsFromJson(json);
      } else {
        text = extractOpenAiChunkText(json);
        toolCalls = extractOpenAiToolCallsFromJson(json);
        if (!text && params.providerId === "cloudflare") {
          const cfResult = json.result as { response?: unknown } | undefined;
          if (typeof cfResult?.response === "string") {
            text = cfResult.response;
          }
        }
      }
      return { text, toolCalls };
    };

    const runNativeCapacitorPost = async (): Promise<{ text: string; toolCalls: UnifiedToolCall[] } | null> => {
      const capHttp = await loadNativeCapacitorHttp();
      if (!capHttp) return null;
      if (params.signal?.aborted) throw new DirectStreamAbortedError();

      const nativeBodyObj: Record<string, unknown> =
        params.wireFormat === "gemini" ? { ...bodyObj } : { ...bodyObj, stream: false };
      const nativeUrl =
        params.wireFormat === "gemini"
          ? `${params.baseUrl}/models/${encodeURIComponent(params.model)}:generateContent`
          : url;
      const nativeHeaders = buildHeaders(
        params.providerId,
        params.wireFormat,
        effectiveApiKey,
        false,
        customHeaders,
      );
      const timeoutMs = Math.min(params.firstByteTimeoutMs ?? FIRST_BYTE_TIMEOUT_MS, 90_000);
      const nativeRes = await capHttp.request({
        url: nativeUrl,
        method: "POST",
        headers: nativeHeaders,
        data: JSON.stringify(nativeBodyObj),
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
        responseType: "text",
      });
      if (params.signal?.aborted) throw new DirectStreamAbortedError();
      const status = typeof nativeRes.status === "number" ? nativeRes.status : 0;
      const rawText =
        typeof nativeRes.data === "string"
          ? nativeRes.data
          : nativeRes.data !== undefined && nativeRes.data !== null
            ? JSON.stringify(nativeRes.data)
            : "";
      if (status < 200 || status >= 300) {
        throw classifyRawHttpError(
          params.providerId,
          params.model,
          status || 502,
          rawText,
          Date.now() - attemptStartedAt,
        );
      }
      let json: Record<string, unknown> | null = null;
      try {
        json = (typeof nativeRes.data === "object" && nativeRes.data !== null
          ? nativeRes.data
          : JSON.parse(rawText)) as Record<string, unknown>;
      } catch {
        json = null;
      }
      if (!json) {
        throw new DirectTransportError(
          params.providerId,
          "timeout",
          "Empty provider response.",
          null,
          {
            providerId: params.providerId,
            modelId: params.model,
            httpStatus: status,
            errorKind: "empty_response",
            elapsedMs: Math.max(1, Date.now() - attemptStartedAt),
            upstreamMessage: "Provider returned an empty or non-JSON body.",
          },
        );
      }
      const parsed = parseJsonChatResult(json);
      if (!parsed.text.trim() && parsed.toolCalls.length === 0) {
        throw new DirectTransportError(
          params.providerId,
          "timeout",
          "Provider returned empty text.",
          null,
          {
            providerId: params.providerId,
            modelId: params.model,
            httpStatus: status,
            errorKind: "empty_response",
            elapsedMs: Math.max(1, Date.now() - attemptStartedAt),
            upstreamMessage: "Provider completed with zero text tokens.",
          },
        );
      }
      if (parsed.text) params.onDelta?.(parsed.text);
      return parsed;
    };

    // On native Android APK, route custom third-party gateways directly through CapacitorHttp
    // so hosts lacking browser CORS headers work seamlessly.
    if (isCustomGatewayProviderId(params.providerId)) {
      const nativeResult = await runNativeCapacitorPost();
      if (nativeResult) return nativeResult;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: requestHeaders,
        body: requestBody,
        signal: controller.signal,
      });
      if (response.status === 404 && cloudflareRetryUrl) {
        response = await fetch(cloudflareRetryUrl, {
          method: "POST",
          headers: requestHeaders,
          body: requestBody,
          signal: controller.signal,
        });
      }
    } catch (err) {
      if (
        params.signal?.aborted ||
        (err instanceof DOMException && err.name === "AbortError" && params.signal?.aborted)
      ) {
        throw new DirectStreamAbortedError();
      }
      if (!didTimeout()) {
        const nativeFallback = await runNativeCapacitorPost();
        if (nativeFallback) return nativeFallback;
      }
      const elapsedMs = Math.max(1, Date.now() - attemptStartedAt);
      if (didTimeout()) {
        throw new DirectTransportError(
          params.providerId,
          "timeout",
          `Request timed out waiting for ${params.providerId} after ${Math.round(elapsedMs / 1000)}s.`,
          null,
          {
            providerId: params.providerId,
            modelId: params.model,
            httpStatus: null,
            errorKind: "timeout",
            elapsedMs,
            upstreamMessage: `No first byte received within ${Math.round((params.firstByteTimeoutMs ?? FIRST_BYTE_TIMEOUT_MS) / 1000)}s.`,
          },
        );
      }
      const rawMsg = err instanceof Error ? sanitizeDiagnosticSnippet(err.message, 180) : undefined;
      throw new DirectTransportError(
        params.providerId,
        "timeout",
        `Direct browser request to ${params.providerId} failed (network or CORS restriction).`,
        null,
        {
          providerId: params.providerId,
          modelId: params.model,
          httpStatus: null,
          errorKind: "network_cors",
          elapsedMs,
          upstreamMessage: rawMsg || "Browser fetch failed (network error or CORS restriction).",
        },
      );
    }

    if (!response.ok) {
      throw await classifyHttpError(
        params.providerId,
        params.model,
        response,
        Date.now() - attemptStartedAt,
      );
    }

    // Headers received — switch from first-byte timeout to per-chunk stall timeout.
    resetTimeout(STREAM_STALL_TIMEOUT_MS);

    const contentType = response.headers.get("content-type") ?? "";
    if (!params.stream || contentType.includes("application/json") || !response.body) {
      const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (!json) {
        throw new DirectTransportError(
          params.providerId,
          "timeout",
          "Empty provider response.",
          null,
          {
            providerId: params.providerId,
            modelId: params.model,
            httpStatus: response.status,
            errorKind: "empty_response",
            elapsedMs: Math.max(1, Date.now() - attemptStartedAt),
            upstreamMessage: "Provider returned an empty or non-JSON body.",
          },
        );
      }
      let text = "";
      let toolCalls: UnifiedToolCall[] = [];
      if (params.wireFormat === "gemini") {
        text = extractGeminiText(json);
        toolCalls = extractGeminiToolCalls(json);
      } else if (params.wireFormat === "anthropic") {
        const blocks = Array.isArray(json.content)
          ? (json.content as Array<{ text?: unknown }>)
          : [];
        text = blocks
          .map((b) => (typeof b?.text === "string" ? b.text : ""))
          .join("");
        toolCalls = extractAnthropicToolCallsFromJson(json);
      } else {
        text = extractOpenAiChunkText(json);
        toolCalls = extractOpenAiToolCallsFromJson(json);
        if (!text && params.providerId === "cloudflare") {
          const cfResult = json.result as { response?: unknown } | undefined;
          if (typeof cfResult?.response === "string") {
            text = cfResult.response;
          }
        }
      }
      if (!text.trim() && toolCalls.length === 0) {
        throw new DirectTransportError(
          params.providerId,
          "timeout",
          "Provider returned empty text.",
          null,
          {
            providerId: params.providerId,
            modelId: params.model,
            httpStatus: response.status,
            errorKind: "empty_response",
            elapsedMs: Math.max(1, Date.now() - attemptStartedAt),
            upstreamMessage: "Provider completed with zero text tokens.",
          },
        );
      }
      if (text) params.onDelta?.(text);
      return { text, toolCalls };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let fullText = "";
    const openAiAcc = createOpenAiToolCallAccumulator();
    const anthropicAcc = createAnthropicToolCallAccumulator();
    const geminiCalls: UnifiedToolCall[] = [];
    const thinkParser = new ThinkTagStreamParser();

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
      let reasoningDelta = "";
      if (params.wireFormat === "gemini") {
        delta = extractGeminiText(parsed);
        reasoningDelta = extractGeminiThought(parsed);
        const found = extractGeminiToolCalls(parsed, geminiCalls.length);
        if (found.length > 0) geminiCalls.push(...found);
      } else if (params.wireFormat === "anthropic") {
        anthropicAcc.ingestEvent(parsed);
        if (parsed.type === "content_block_delta") {
          const d = parsed.delta as
            | { type?: unknown; text?: unknown; thinking?: unknown }
            | undefined;
          if (d?.type === "text_delta" && typeof d.text === "string") {
            delta = d.text;
          } else if (d?.type === "thinking_delta" && typeof d.thinking === "string") {
            reasoningDelta = d.thinking;
          }
        }
      } else {
        openAiAcc.ingestDelta(parsed);
        delta = extractOpenAiChunkText(parsed);
        reasoningDelta = extractOpenAiChunkReasoning(parsed);
      }
      if (reasoningDelta) {
        params.onReasoningDelta?.(reasoningDelta);
      }
      if (delta) {
        const events = thinkParser.push(delta);
        for (const ev of events) {
          if (ev.type === "ThinkingDelta") {
            params.onReasoningDelta?.(ev.text);
          } else if (ev.type === "AnswerDelta") {
            fullText += ev.text;
            params.onDelta?.(ev.text);
          }
        }
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (params.signal?.aborted) throw new DirectStreamAbortedError();
        if (done) break;
        resetTimeout(STREAM_STALL_TIMEOUT_MS);
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) handleSseLine(line);
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const line of buffer.split(/\r?\n/)) handleSseLine(line);
      }
      for (const ev of thinkParser.flush()) {
        if (ev.type === "ThinkingDelta") {
          params.onReasoningDelta?.(ev.text);
        } else if (ev.type === "AnswerDelta") {
          fullText += ev.text;
          params.onDelta?.(ev.text);
        }
      }
    } catch (err) {
      if (params.signal?.aborted) throw new DirectStreamAbortedError();
      const partialCalls =
        params.wireFormat === "gemini"
          ? geminiCalls
          : params.wireFormat === "anthropic"
            ? anthropicAcc.finalize()
            : openAiAcc.finalize();
      if (fullText.trim() || partialCalls.length > 0) {
        return { text: fullText, toolCalls: partialCalls };
      }
      const elapsedMs = Math.max(1, Date.now() - attemptStartedAt);
      throw new DirectTransportError(
        params.providerId,
        "timeout",
        didTimeout() ? "Stream timed out waiting for next chunk." : "Stream interrupted.",
        null,
        {
          providerId: params.providerId,
          modelId: params.model,
          httpStatus: null,
          errorKind: didTimeout() ? "timeout" : "network_cors",
          elapsedMs,
          upstreamMessage:
            err instanceof Error
              ? sanitizeDiagnosticSnippet(err.message, 180)
              : "SSE stream closed before completion.",
        },
      );
    } finally {
      reader.releaseLock();
    }

    if (params.signal?.aborted) throw new DirectStreamAbortedError();
    const toolCalls =
      params.wireFormat === "gemini"
        ? geminiCalls
        : params.wireFormat === "anthropic"
          ? anthropicAcc.finalize()
          : openAiAcc.finalize();
    if (!fullText.trim() && toolCalls.length === 0) {
      throw new DirectTransportError(
        params.providerId,
        "timeout",
        "Empty stream output.",
        null,
        {
          providerId: params.providerId,
          modelId: params.model,
          httpStatus: response.status,
          errorKind: "empty_response",
          elapsedMs: Math.max(1, Date.now() - attemptStartedAt),
          upstreamMessage: "SSE stream completed with zero text tokens.",
        },
      );
    }
    return { text: fullText, toolCalls };
  } finally {
    cleanup();
  }
}

export async function runDirectChatWithFailover(params: {
  providerId: string;
  model: string;
  messages: DirectChatMessage[];
  tools?: ReadonlyArray<UnifiedToolDefinition>;
  keys: DirectKeyCandidate[];
  openRouterKeys?: DirectKeyCandidate[];
  stream: boolean;
  signal?: AbortSignal;
  onDelta?: (chunk: string) => void;
  onReasoningDelta?: (chunk: string) => void;
  onRetry?: (info: DirectRetryInfo) => void;
  onKeySuccess?: (keyId: string) => void;
  onKeyFailure?: (keyId: string, status: number | null) => void;
  /** Backoff delays in ms for transient 502/503/504/network retries (defaults to [1500, 3000]). */
  retryDelaysMs?: readonly number[];
  /** Override first-byte timeout in ms (defaults to 120_000). */
  firstByteTimeoutMs?: number;
  /** Optional sampling temperature override (used by compact non-streaming planner/auditor calls). */
  temperature?: number;
  /** Optional max output tokens override (used by compact non-streaming planner/auditor calls). */
  maxTokens?: number;
}): Promise<{
  reply: string;
  toolCalls: UnifiedToolCall[];
  keyIdUsed: string;
  usedFallback: "none" | "user_relay" | "openrouter";
  toolsUnsupported?: boolean;
}> {
  const overallStartedAt = Date.now();
  const resolved = resolveDirectProviderRoute({
    providerId: params.providerId,
    model: params.model,
    keys: params.keys,
    openRouterKeys: params.openRouterKeys,
  });

  const sanitizedMessages = sanitizeConversationHistory(params.messages);
  const outgoingMessages =
    sanitizedMessages.length > 0 ? sanitizedMessages : params.messages;

  const hasRequestedTools = Boolean(params.tools && params.tools.length > 0);
  let toolsUnsupported =
    hasRequestedTools &&
    isModelToolsUnsupported(resolved.effectiveProviderId, resolved.effectiveModel);
  let activeTools: ReadonlyArray<UnifiedToolDefinition> | undefined =
    hasRequestedTools && !toolsUnsupported ? params.tools : undefined;

  const retryDelays = params.retryDelaysMs ?? DEFAULT_TRANSIENT_RETRY_DELAYS_MS;
  const maxTransientRetries = retryDelays.length;
  const hasMultipleKeys = resolved.keysToUse.length > 1;
  let transientRetriesUsed = 0;
  let totalAttempts = 0;
  let lastError: unknown = null;
  let retriedWithoutTools = false;

  // Track keys that hard-failed (401/403/429) so we don't spin on them during transient retries.
  const excludedKeyIds = new Set<string>();
  let keyCursor = 0;

  while (true) {
    const remainingKeys = resolved.keysToUse.filter((k) => !excludedKeyIds.has(k.id));
    if (remainingKeys.length === 0) break;

    const candidate = remainingKeys[keyCursor % remainingKeys.length]!;
    keyCursor += 1;
    totalAttempts += 1;

    let emittedAnyDelta = false;
    const hasCustomBaseUrl = Boolean(candidate.customBaseUrl?.trim());
    const baseUrl = hasCustomBaseUrl
      ? resolved.effectiveProviderId === "cloudflare"
        ? normalizeCloudflareBaseUrl(candidate.customBaseUrl!)
        : cleanBaseUrl(candidate.customBaseUrl!)
      : resolved.baseUrl;

    const runAttempt = (
      useStream: boolean,
      toolsToSend: ReadonlyArray<UnifiedToolDefinition> | undefined,
    ) =>
      executeSingleAttempt({
        providerId: resolved.effectiveProviderId,
        wireFormat: resolved.wireFormat,
        baseUrl,
        chatPath: resolved.chatPath,
        apiKey: candidate.apiKey,
        model: resolved.effectiveModel,
        messages: outgoingMessages,
        tools: toolsToSend,
        stream: useStream,
        signal: params.signal,
        firstByteTimeoutMs: params.firstByteTimeoutMs,
        temperature: params.temperature,
        maxTokens: params.maxTokens,
        onDelta: (chunk) => {
          if (chunk) emittedAnyDelta = true;
          params.onDelta?.(chunk);
        },
        onReasoningDelta: params.onReasoningDelta,
      });

    try {
      const result = await runAttempt(params.stream, activeTools);
      params.onKeySuccess?.(candidate.id);
      return {
        reply: result.text,
        toolCalls: result.toolCalls,
        keyIdUsed: candidate.id,
        usedFallback: resolved.usedFallback,
        ...(toolsUnsupported ? { toolsUnsupported: true } : {}),
      };
    } catch (err) {
      if (err instanceof DirectStreamAbortedError) throw err;

      // Graceful downgrade: if a provider/model rejects native `tools` with 400/422,
      // cache that capability flag for this session and retry ONCE without `tools`.
      if (
        activeTools &&
        !retriedWithoutTools &&
        !emittedAnyDelta &&
        err instanceof DirectTransportError &&
        isToolsUnsupportedHttpError(
          err.httpStatus,
          `${err.message} ${err.diagnostics?.upstreamMessage ?? ""}`,
          {
            isThirdPartyEndpoint:
              hasCustomBaseUrl ||
              isCustomGatewayProviderId(resolved.effectiveProviderId) ||
              resolved.effectiveProviderId === "custom" ||
              resolved.effectiveProviderId === "cloudflare",
          },
        )
      ) {
        retriedWithoutTools = true;
        toolsUnsupported = true;
        activeTools = undefined;
        markModelToolsUnsupported(resolved.effectiveProviderId, resolved.effectiveModel);
        keyCursor = Math.max(0, keyCursor - 1);
        continue;
      }

      // If SSE returned empty output / interrupted before any text arrived, retry once non-streaming on the same key.
      if (
        params.stream &&
        !emittedAnyDelta &&
        err instanceof DirectTransportError &&
        err.code === "timeout" &&
        err.diagnostics?.errorKind === "empty_response"
      ) {
        try {
          totalAttempts += 1;
          const fallbackResult = await runAttempt(false, activeTools);
          params.onKeySuccess?.(candidate.id);
          return {
            reply: fallbackResult.text,
            toolCalls: fallbackResult.toolCalls,
            keyIdUsed: candidate.id,
            usedFallback: resolved.usedFallback,
            ...(toolsUnsupported ? { toolsUnsupported: true } : {}),
          };
        } catch (fallbackErr) {
          if (fallbackErr instanceof DirectStreamAbortedError) throw fallbackErr;
          err = fallbackErr;
        }
      }

      lastError = err;

      if (err instanceof DirectTransportError) {
        if (err.code === "auth_failed" || err.code === "rate_limited") {
          excludedKeyIds.add(candidate.id);
          params.onKeyFailure?.(candidate.id, err.httpStatus);
          continue;
        }

        // Transient 502/503/504 or temporary network hiccup -> automatic backoff retry + key rotation.
        if (isTransientRetryableError(err) && transientRetriesUsed < maxTransientRetries) {
          const delayMs = retryDelays[transientRetriesUsed] ?? 1500;
          transientRetriesUsed += 1;
          params.onRetry?.({
            attempt: transientRetriesUsed,
            maxRetries: maxTransientRetries,
            status: err.httpStatus,
            delayMs,
            providerId: resolved.effectiveProviderId,
          });
          await sleepWithAbort(delayMs, params.signal);
          continue;
        }

        // Only record cooldown on 5xx/network failure when the user has multiple keys to rotate away from;
        // NEVER lock the user's only key into a blocking cooldown on a single 503.
        if (err.code === "timeout" && (err.httpStatus === null || err.httpStatus >= 500)) {
          excludedKeyIds.add(candidate.id);
          if (hasMultipleKeys) {
            params.onKeyFailure?.(candidate.id, err.httpStatus);
          }
          if (remainingKeys.length > 1) {
            continue;
          }
        }
      }

      break;
    }
  }

  if (lastError instanceof DirectTransportError) {
    const mergedDiag: DirectTransportDiagnostics = {
      providerId: lastError.diagnostics?.providerId ?? resolved.effectiveProviderId,
      modelId: lastError.diagnostics?.modelId ?? resolved.effectiveModel,
      httpStatus: lastError.httpStatus,
      errorKind:
        lastError.diagnostics?.errorKind ??
        (lastError.httpStatus !== null ? "http" : "timeout"),
      elapsedMs: Math.max(1, Date.now() - overallStartedAt),
      upstreamMessage: lastError.diagnostics?.upstreamMessage,
      attempts: Math.max(1, totalAttempts),
    };
    throw new DirectTransportError(
      lastError.providerId,
      lastError.code,
      lastError.message,
      lastError.httpStatus,
      mergedDiag,
    );
  }
  if (lastError instanceof Error) throw lastError;
  throw new DirectTransportError(
    params.providerId,
    "missing_key",
    `All API keys failed for ${params.providerId}.`,
    null,
    {
      providerId: resolved.effectiveProviderId,
      modelId: resolved.effectiveModel,
      httpStatus: null,
      errorKind: "config",
      elapsedMs: Math.max(1, Date.now() - overallStartedAt),
      attempts: Math.max(1, totalAttempts),
    },
  );
}

/* ==================== OPENAI /v1/responses FOUNDATION ==================== */

export type OpenAiBackgroundResponseStatus =
  | "queued"
  | "in_progress"
  | "completed"
  | "failed"
  | "cancelled"
  | "incomplete"
  | string;

function mapResponseStatusToJobStatus(
  status: string,
): "queued" | "processing" | "succeeded" | "failed" {
  const lower = status.toLowerCase();
  if (lower === "queued") return "queued";
  if (lower === "in_progress" || lower === "processing") return "processing";
  if (lower === "completed" || lower === "succeeded") return "succeeded";
  return "failed";
}

function extractOpenAiResponseOutputText(json: Record<string, unknown>): string {
  if (typeof json.output_text === "string" && json.output_text.trim()) {
    return json.output_text;
  }
  const output = json.output;
  if (!Array.isArray(output)) return "";
  const chunks: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (!part || typeof part !== "object") continue;
      const text = (part as { text?: unknown }).text;
      if (typeof text === "string") chunks.push(text);
    }
  }
  return chunks.join("").trim();
}

/**
 * Starts an async background request against OpenAI's `/v1/responses` API
 * (`background: true`) and records it in `memoryDb.remoteJobs` (`jobType: "response"`).
 * Standard `/v1/chat/completions` remains the default for gateways that do not support `/v1/responses`.
 */
export async function createOpenAiBackgroundResponse(params: {
  apiKey: string;
  model: string;
  input: string | Array<Record<string, unknown>>;
  instructions?: string;
  previousResponseId?: string;
  baseUrl?: string;
  signal?: AbortSignal;
}): Promise<{
  responseId: string;
  status: OpenAiBackgroundResponseStatus;
  jobId: string | null;
  raw: Record<string, unknown>;
}> {
  const base = cleanBaseUrl(params.baseUrl?.trim() || "https://api.openai.com/v1");
  const url = `${base}/responses`;
  const payload: Record<string, unknown> = {
    model: params.model,
    input: params.input,
    background: true,
    ...(params.instructions?.trim() ? { instructions: params.instructions.trim() } : {}),
    ...(params.previousResponseId?.trim()
      ? { previous_response_id: params.previousResponseId.trim() }
      : {}),
  };

  const startedAt = Date.now();
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: params.signal,
  });

  if (!response.ok) {
    throw await classifyHttpError("openai", params.model, response, Date.now() - startedAt);
  }

  const raw = (await response.json()) as Record<string, unknown>;
  const responseId = typeof raw.id === "string" ? raw.id : "";
  const status = typeof raw.status === "string" ? raw.status : "queued";

  let jobId: string | null = null;
  if (responseId) {
    try {
      const { upsertRemoteJob } = await import("./memory/memoryService.ts");
      const jobRecord = await upsertRemoteJob({
        provider: "openai",
        jobType: "response",
        externalJobId: responseId,
        status: mapResponseStatusToJobStatus(status),
        payloadJson: JSON.stringify({
          model: params.model,
          previousResponseId: params.previousResponseId ?? null,
        }),
      });
      jobId = jobRecord.id;
    } catch {
      // Never fail the provider call if local IndexedDB job tracking is unavailable.
    }
  }

  return { responseId, status, jobId, raw };
}

/**
 * Polls an existing OpenAI `/v1/responses/{responseId}` job and syncs its status
 * back into `memoryDb.remoteJobs` when `jobId` is provided.
 */
export async function pollOpenAiResponse(params: {
  apiKey: string;
  responseId: string;
  jobId?: string;
  baseUrl?: string;
  signal?: AbortSignal;
}): Promise<{
  responseId: string;
  status: OpenAiBackgroundResponseStatus;
  outputText: string;
  raw: Record<string, unknown>;
}> {
  const base = cleanBaseUrl(params.baseUrl?.trim() || "https://api.openai.com/v1");
  const url = `${base}/responses/${encodeURIComponent(params.responseId)}`;
  const startedAt = Date.now();
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
    },
    signal: params.signal,
  });

  if (!response.ok) {
    throw await classifyHttpError("openai", "responses", response, Date.now() - startedAt);
  }

  const raw = (await response.json()) as Record<string, unknown>;
  const responseId = typeof raw.id === "string" ? raw.id : params.responseId;
  const status = typeof raw.status === "string" ? raw.status : "unknown";
  const outputText = extractOpenAiResponseOutputText(raw);

  if (params.jobId) {
    try {
      const { updateRemoteJobStatus } = await import("./memory/memoryService.ts");
      const mapped = mapResponseStatusToJobStatus(status);
      const errObj = raw.error as { message?: unknown } | undefined;
      const errMsg =
        mapped === "failed" && typeof errObj?.message === "string"
          ? sanitizeDiagnosticSnippet(errObj.message, 240)
          : undefined;
      await updateRemoteJobStatus(
        params.jobId,
        mapped,
        mapped === "succeeded" ? JSON.stringify({ outputText }) : undefined,
        errMsg,
      );
    } catch {
      // Safe no-op if IndexedDB is unavailable.
    }
  }

  return { responseId, status, outputText, raw };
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
      error: route.openRouterModelPrefix
        ? `${providerId} blocks direct browser requests (CORS). Add a custom relay URL or use OpenRouter.`
        : `${providerId} blocks direct browser requests (CORS). Configure a personal Custom Relay URL on this key.`,
    };
  }

  const baseUrl = cleanBaseUrl(customBaseUrl?.trim() || route!.baseUrl);
  const { controller, cleanup } = createLinkedSignal(14_000);
  try {
    if (normalized === "cloudflare") {
      const cfCred = parseCloudflareCredential(apiKey);
      if (!cfCred) {
        return {
          supported: true,
          models: [],
          httpStatus: 400,
          error:
            "Invalid Cloudflare key format. Save your key as accountId:apiToken (both Cloudflare Account ID and API Token are required).",
        };
      }
      let cfEndpoints = buildCloudflareEndpoints(baseUrl, cfCred.accountId);
      const cfHeaders = {
        Authorization: `Bearer ${cfCred.apiToken}`,
        Accept: "application/json",
      };
      let resp = await fetch(cfEndpoints.modelsUrl, {
        headers: cfHeaders,
        signal: controller.signal,
      });
      if (resp.status === 404) {
        const strippedBase = stripTrailingClientV4ForRelay(cfEndpoints.rootBase);
        if (strippedBase) {
          cfEndpoints = buildCloudflareEndpoints(strippedBase, cfCred.accountId);
          resp = await fetch(cfEndpoints.modelsUrl, {
            headers: cfHeaders,
            signal: controller.signal,
          });
        }
      }
      if (!resp.ok) {
        return {
          supported: true,
          models: [],
          httpStatus: resp.status,
          error:
            resp.status === 401 || resp.status === 403
              ? "Cloudflare rejected the API token or it lacks Workers AI permissions for this Account ID."
              : resp.status === 404
                ? "Cloudflare endpoint not found (HTTP 404). Verify your Account ID and Custom Relay URL (avoid duplicate /client/v4 paths)."
                : `Provider returned HTTP ${resp.status}.`,
        };
      }

      const payload = (await resp.json().catch(() => null)) as
        | {
            success?: boolean;
            result?: Array<Record<string, unknown>>;
            data?: Array<Record<string, unknown>>;
          }
        | null;
      if (payload?.success === false) {
        return {
          supported: true,
          models: [],
          httpStatus: resp.status,
          error:
            "Cloudflare API reported an unsuccessful response. Verify your Account ID and API Token.",
        };
      }

      const rawList = Array.isArray(payload?.result)
        ? payload.result
        : Array.isArray(payload?.data)
          ? payload.data
          : [];
      const items: LiveDiscoveredModelDirect[] = [];
      const seen = new Set<string>();

      for (const entry of rawList) {
        const taskObj =
          entry.task && typeof entry.task === "object"
            ? (entry.task as { name?: unknown })
            : undefined;
        const taskName = typeof taskObj?.name === "string" ? taskObj.name.trim() : "";
        if (taskName && !/text generation/i.test(taskName)) {
          continue;
        }
        const modelId =
          typeof entry.name === "string" && entry.name.trim()
            ? entry.name.trim()
            : typeof entry.id === "string"
              ? entry.id.trim()
              : "";
        if (!modelId || seen.has(modelId)) continue;
        seen.add(modelId);

        let contextLength: number | undefined;
        if (Array.isArray(entry.properties)) {
          for (const prop of entry.properties as Array<Record<string, unknown>>) {
            if (prop?.property_id === "context_window") {
              const parsedCtx = Number(prop.value);
              if (Number.isFinite(parsedCtx) && parsedCtx > 0) {
                contextLength = parsedCtx;
              }
            }
          }
        }

        items.push({
          modelId,
          modelName: modelId,
          pricingTier: "free",
          ...(contextLength ? { contextLength } : {}),
          source: "live_api",
        });
      }

      items.sort((a, b) => a.modelName.localeCompare(b.modelName));
      return { supported: true, models: items.slice(0, 350), httpStatus: resp.status };
    }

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
      error: customBaseUrl?.trim()
        ? "Could not reach your Custom Relay URL from browser. Check that the relay is online and ALLOWED_ORIGIN matches this site's origin."
        : "Could not reach provider API directly from browser (network or CORS restriction).",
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
      errorMessage: route.openRouterModelPrefix
        ? "Blocked by provider CORS policy in browsers. Use OpenRouter fallback or configure your own custom relay URL."
        : "Blocked by provider CORS policy in browsers. Configure your own personal Custom Relay URL on this key.",
    };
  }

  if (normalized === "cloudflare") {
    const cfRoot = normalizeCloudflareBaseUrl(params.customBaseUrl?.trim() || route!.baseUrl);
    if (!params.apiKey) {
      const probeUrl = `${cfRoot}/user/tokens/verify`;
      const started = performance.now();
      const { controller, cleanup } = createLinkedSignal(14_000);
      try {
        const resp = await fetch(probeUrl, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        const elapsed = Math.max(1, Math.round(performance.now() - started));
        return {
          endpointUrl: probeUrl,
          outcome: resp.status > 0 ? "connection_tested" : "connection_failed",
          authenticated: false,
          httpStatus: resp.status,
          networkLatencyMs: elapsed,
          apiResponseTimeMs: elapsed,
          modelGenerationTimeMs: null,
          generationTested: false,
          generationModel: null,
          errorMessage:
            "Endpoint reachable from browser. Add a Cloudflare key (accountId:apiToken) to authenticate.",
        };
      } catch {
        return {
          endpointUrl: probeUrl,
          outcome: "connection_failed",
          authenticated: false,
          httpStatus: null,
          networkLatencyMs: null,
          apiResponseTimeMs: null,
          modelGenerationTimeMs: null,
          generationTested: false,
          generationModel: null,
          errorMessage:
            "Could not reach your Custom Relay URL from browser. Check that the relay is online and ALLOWED_ORIGIN matches this site's origin.",
        };
      } finally {
        cleanup();
      }
    }

    const cfCred = parseCloudflareCredential(params.apiKey);
    if (!cfCred) {
      return {
        endpointUrl: `${cfRoot}/accounts/{accountId}/ai/models/search?per_page=1`,
        outcome: "connection_failed",
        authenticated: false,
        httpStatus: 400,
        networkLatencyMs: null,
        apiResponseTimeMs: null,
        modelGenerationTimeMs: null,
        generationTested: false,
        generationModel: null,
        errorMessage:
          "Invalid Cloudflare key format. Save your key as accountId:apiToken (both Cloudflare Account ID and API Token are required).",
      };
    }

    let cfEndpoints = buildCloudflareEndpoints(cfRoot, cfCred.accountId);
    const cfHeaders = {
      Authorization: `Bearer ${cfCred.apiToken}`,
      Accept: "application/json",
    };

    const started = performance.now();
    const { controller, cleanup } = createLinkedSignal(14_000);
    try {
      let resp = await fetch(cfEndpoints.pingUrl, {
        headers: cfHeaders,
        signal: controller.signal,
      });
      if (resp.status === 404) {
        const strippedBase = stripTrailingClientV4ForRelay(cfEndpoints.rootBase);
        if (strippedBase) {
          cfEndpoints = buildCloudflareEndpoints(strippedBase, cfCred.accountId);
          resp = await fetch(cfEndpoints.pingUrl, {
            headers: cfHeaders,
            signal: controller.signal,
          });
        }
      }
      const elapsed = Math.max(1, Math.round(performance.now() - started));
      const payload = (await resp.json().catch(() => null)) as { success?: boolean } | null;
      const cfOk = resp.ok && payload?.success !== false;

      if (cfOk) {
        let genMs: number | null = null;
        let genTested = false;
        const targetModel = params.modelId?.trim() || route?.defaultTestModel || null;

        if (params.includeGenerationTest && targetModel) {
          const genStart = performance.now();
          try {
            await executeSingleAttempt({
              providerId: "cloudflare",
              wireFormat: "openai",
              baseUrl: cfEndpoints.rootBase,
              chatPath: route?.chatPath ?? "/ai/v1/chat/completions",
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
          endpointUrl: cfEndpoints.redactedPingUrl,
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

      return {
        endpointUrl: cfEndpoints.redactedPingUrl,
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
            ? "Cloudflare rejected the API token or it lacks Workers AI permissions for this Account ID."
            : resp.status === 404
              ? "Cloudflare endpoint not found (HTTP 404). Verify your Account ID and Custom Relay URL (avoid duplicate /client/v4 paths)."
              : resp.status === 400
                ? "Cloudflare rejected the request (HTTP 400). Verify your Account ID and API Token (accountId:apiToken)."
                : resp.ok && payload?.success === false
                  ? "Cloudflare API reported an unsuccessful response. Verify your Account ID and API Token."
                  : `Provider returned HTTP ${resp.status}.`,
      };
    } catch {
      return {
        endpointUrl: cfEndpoints.redactedPingUrl,
        outcome: "connection_failed",
        authenticated: false,
        httpStatus: null,
        networkLatencyMs: null,
        apiResponseTimeMs: null,
        modelGenerationTimeMs: null,
        generationTested: false,
        generationModel: null,
        errorMessage:
          "Could not reach your Custom Relay URL from browser. Check that the relay is online and ALLOWED_ORIGIN matches this site's origin.",
      };
    } finally {
      cleanup();
    }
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
      errorMessage: params.customBaseUrl?.trim()
        ? "Could not reach your Custom Relay URL from browser. Check that the relay is online and ALLOWED_ORIGIN matches this site's origin."
        : "Could not reach endpoint directly from browser (network or CORS restriction).",
    };
  } finally {
    cleanup();
  }
}