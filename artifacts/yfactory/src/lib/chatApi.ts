import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit as fsLimit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type DocumentData,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { findCatalogProvider } from "@/lib/browserProviderCatalog";
import {
  clearBrowserKeyFailure,
  listAllBrowserVaultKeysWithSecrets,
  listBrowserVaultKeys,
  recordBrowserKeyFailure,
  requireSignedInUid,
  type BrowserVaultKeyMetadata,
} from "@/lib/e2eeBrowserVault";
import {
  DirectStreamAbortedError,
  DirectTransportError,
  runDirectChatWithFailover,
  type DirectRetryInfo,
  type DirectTransportDiagnostics,
} from "@/lib/directAiTransport";
import {
  resolveActiveKeyForModel,
  type VaultKeyStatus,
} from "@/lib/modelKeyResolver";
import {
  countTextLines,
  loadPastedContentLocally,
  savePastedContentLocally,
  type PastedContentItem,
} from "@/lib/pastedContent";

import {
  type UnifiedToolCall,
  type UnifiedToolDefinition,
} from "@/lib/ai/toolProtocol";
import {
  getCustomGatewayByProviderId,
  isCustomGatewayProviderId,
} from "@/lib/providers/customGateways";
import {
  getCachedDiscoveredModels,
  listManualModelIds,
} from "@/lib/providers/modelDiscovery";
import {
  detectRoutingTask,
  isFailoverRecoverableError,
  isModelOnCooldown,
  loadAutoSwitchConfig,
  MAX_FAILOVER_HOPS,
  pickNextFailoverCandidate,
  recordModelCooldown,
  type AutoSwitchEvent,
} from "@/lib/providers/autoSwitch";
import type { TurnActivityStep } from "@/lib/ysearch/citations";
import { LruCache } from "@/lib/perfCache";
import {
  canonicalModelId,
  isChatCompatibleModelId,
} from "@/lib/providers/modelFilter";

export type { AutoSwitchEvent };

const conversationDetailCache = new LruCache<string, ChatConversationDetail>(10);

export function getCachedChatConversation(
  conversationId: string,
): ChatConversationDetail | null {
  const cached = conversationDetailCache.get(conversationId);
  if (!cached || cached.messages.length === 0) return null;
  return cached;
}

export function clearChatConversationCache(): void {
  conversationDetailCache.clear();
}

export type ChatModelOption = {
  provider: string;
  id: string;
  providerName: string;
  modelName: string;
  keyStatus?: VaultKeyStatus;
  cooldownUntil?: number;
};
export type ChatRole = "system" | "user" | "assistant" | "tool";

export type ChatImageAttachment = {
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  dataUrl: string;
};

export type ChatMessageInput = {
  role: ChatRole;
  content: string;
  images?: ChatImageAttachment[];
  toolCalls?: UnifiedToolCall[];
  toolCallId?: string;
  toolName?: string;
};

export type ChatFailureCode =
  | "missing_key"
  | "rate_limited"
  | "auth_failed"
  | "timeout"
  | "bad_prompt"
  | "model_not_found";

export type StoredChatFeedback = "like" | "dislike" | null;

export type StoredChatAttachmentMeta = {
  id?: string;
  name: string;
  kind: "image" | "file" | "story" | "audio" | "video";
  mimeType?: string;
  sizeBytes?: number;
  url?: string;
  storagePath?: string;
  provider?: string;
  textPreview?: string;
  mediaMeta?: {
    durationSec?: number;
    width?: number;
    height?: number;
    aspectRatio?: string;
    hasAudio?: boolean;
  };
};

export type StoredGeneratedImageRef = {
  url: string;
  provider: string;
};

export type StoredGeneratedFileRef = {
  id: string;
  name: string;
  format: string;
  mimeType: string;
  sizeBytes: number;
  url?: string;
  contentText?: string;
};

export type StoredChatSource = {
  id?: string;
  index?: number;
  title: string;
  url: string;
  domain?: string;
  publisherLabel?: string;
  snippet?: string;
  faviconUrl?: string;
  publishedDate?: string;
  updatedDate?: string;
  isOfficial?: boolean;
  citedInText?: boolean;
};

export type StoredChatProgressStep = {
  id: string;
  label: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  kind?: "think" | "file" | "tool" | "search" | "build" | "review";
  detail?: string;
};

export type StoredPastedContent = PastedContentItem;

export type StoredAgentActionCard = {
  kind: "yapp" | "ymotion";
  id: string;
  title: string;
  subtitle?: string;
};

export type StoredChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  modelName?: string;
  feedback?: StoredChatFeedback;
  bookmarked?: boolean;
  stopped?: boolean;
  attachments?: StoredChatAttachmentMeta[];
  pastedContents?: StoredPastedContent[];
  generatedImages?: StoredGeneratedImageRef[];
  generatedFiles?: StoredGeneratedFileRef[];
  actionCards?: StoredAgentActionCard[];
  sources?: StoredChatSource[];
  progressSteps?: StoredChatProgressStep[];
  activitySteps?: TurnActivityStep[];
  timelineStepsJson?: string;
  followUps?: string[];
  searchMode?: "off" | "web" | "deep";
  searchModeUsed?: "web" | "deep";
  isDeepResearch?: boolean;
  thinkingDurationMs?: number;
  createdAt: number;
};

export type ChatConversationSummary = {
  id: string;
  title: string;
  pinned: boolean;
  projectId: string | null;
  projectName: string | null;
  modelProvider: string | null;
  modelKeyId: string | null;
  modelName: string | null;
  messageCount: number;
  lastMessagePreview: string;
  createdAt: number;
  updatedAt: number;
};

export type ChatConversationDetail = ChatConversationSummary & {
  messages: StoredChatMessage[];
};

export type ChatConversationSearchResult = {
  id: string;
  title: string;
  pinned: boolean;
  projectId: string | null;
  projectName: string | null;
  messageCount: number;
  snippet: string;
  matchedIn: "title" | "message";
  updatedAt: number;
};

function sanitizeErrorDetail(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/\b(sk-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._-]{8,}|gsk_[A-Za-z0-9_-]{8,}|hf_[A-Za-z0-9_-]{8,})\b/gi, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? cleaned.slice(0, 200) : undefined;
}

export class ChatApiError extends Error {
  readonly detail?: string;
  readonly httpStatus?: number | null;
  readonly diagnostics?: DirectTransportDiagnostics;
  constructor(
    readonly code: ChatFailureCode,
    detail?: string,
    httpStatus?: number | null,
    diagnostics?: DirectTransportDiagnostics,
  ) {
    super(detail || code);
    this.name = "ChatApiError";
    this.detail = sanitizeErrorDetail(detail);
    this.httpStatus = httpStatus ?? null;
    this.diagnostics = diagnostics;
  }
}

export class ChatStreamAbortedError extends Error {
  constructor() {
    super("aborted");
    this.name = "ChatStreamAbortedError";
  }
}

function mapDirectError(err: unknown): ChatApiError | ChatStreamAbortedError {
  if (err instanceof ChatApiError || err instanceof ChatStreamAbortedError) return err;
  if (err instanceof DirectStreamAbortedError) return new ChatStreamAbortedError();
  if (err instanceof DirectTransportError) {
    const detail = sanitizeErrorDetail(err.message);
    const diag = err.diagnostics;
    if (err.code === "cors_blocked_no_fallback") {
      return new ChatApiError("missing_key", detail, err.httpStatus, diag);
    }
    if (err.code === "missing_key") {
      return new ChatApiError("missing_key", detail, err.httpStatus, diag);
    }
    if (err.code === "auth_failed") {
      return new ChatApiError("auth_failed", detail, err.httpStatus, diag);
    }
    if (err.code === "rate_limited") {
      return new ChatApiError("rate_limited", detail, err.httpStatus, diag);
    }
    if (err.code === "model_not_found") {
      return new ChatApiError("model_not_found", detail, err.httpStatus, diag);
    }
    if (err.code === "bad_prompt") {
      return new ChatApiError("bad_prompt", detail, err.httpStatus, diag);
    }
    return new ChatApiError("timeout", detail, err.httpStatus, diag);
  }
  const fallbackDetail = err instanceof Error ? sanitizeErrorDetail(err.message) : undefined;
  return new ChatApiError("timeout", fallbackDetail);
}

export function buildChatModelOptionsFromVault(
  keys: ReadonlyArray<BrowserVaultKeyMetadata>,
): ChatModelOption[] {
  const options: ChatModelOption[] = [];
  const seen = new Set<string>();

  for (const key of keys) {
    if (!key.enabled || key.status === "failing" || key.status === "locked") continue;
    const isCustom = isCustomGatewayProviderId(key.provider);
    const customGw = isCustom ? getCustomGatewayByProviderId(key.provider) : null;
    if (customGw && !customGw.enabled) continue;

    const providerName =
      customGw?.name ??
      key.providerName ??
      findCatalogProvider(key.provider)?.name ??
      (isCustom ? key.label : key.provider);

    const candidateModels: string[] = [
      ...key.models,
      ...(customGw?.customModelIds ?? []),
      ...getCachedDiscoveredModels(key.provider).map((m) => m.id),
      ...listManualModelIds(key.provider),
    ];

    for (const rawModel of candidateModels) {
      const modelName = rawModel.trim().replace(/^models\//i, "");
      if (!modelName) continue;
      if (!isChatCompatibleModelId(modelName)) continue;
      const dedupeKey = `${key.provider.trim().toLowerCase()}::${canonicalModelId(modelName)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      options.push({
        provider: key.provider,
        id: key.id,
        providerName,
        modelName,
        keyStatus: key.status,
        ...(key.cooldownUntil ? { cooldownUntil: key.cooldownUntil } : {}),
      });
    }
  }
  return options;
}

export async function loadChatModelsWithVault(
  _idToken: string,
): Promise<{
  models: ChatModelOption[];
  vaultKeys: BrowserVaultKeyMetadata[];
}> {
  const vaultKeys = await listBrowserVaultKeys();
  return {
    models: buildChatModelOptionsFromVault(vaultKeys),
    vaultKeys,
  };
}

export async function loadChatModels(
  _idToken: string,
): Promise<ChatModelOption[]> {
  const { models } = await loadChatModelsWithVault(_idToken);
  return models;
}

async function resolveKeysForChat(
  provider: string,
  preferredKeyId: string,
  modelName: string,
  options: { allowCooldownFallback?: boolean } = {},
) {
  const allVaultKeys = await listAllBrowserVaultKeysWithSecrets();
  const now = Date.now();
  const resolution = resolveActiveKeyForModel(
    allVaultKeys,
    {
      provider,
      keyId: preferredKeyId,
      modelName,
    },
    {
      now,
      requireSecret: true,
      allowCooldownFallback: options.allowCooldownFallback ?? false,
    },
  );

  // Extract OpenRouter fallback keys (for CORS-blocked providers) from the same fresh vault read
  const openRouterResolution =
    resolution.resolvedProvider === "openrouter"
      ? null
      : resolveActiveKeyForModel(
          allVaultKeys,
          {
            provider: "openrouter",
            modelName,
          },
          {
            now,
            requireSecret: true,
            allowCooldownFallback: options.allowCooldownFallback ?? false,
          },
        );

  const openRouterKeys = (openRouterResolution?.activeKeys ?? [])
    .filter((k) => Boolean(k.value))
    .map((k) => ({
      id: k.id,
      apiKey: k.value!,
      customBaseUrl: k.customBaseUrl ?? null,
    }));

  if (resolution.activeKeys.length === 0) {
    if (resolution.readiness === "cooldown") {
      throw new ChatApiError(
        "rate_limited",
        resolution.reason ??
          `Your ${resolution.resolvedProvider || provider} key is temporarily cooling down (retry in ${resolution.retryAfterSec ?? 1}s).`,
        429,
      );
    }
    if (resolution.failingKeys.length > 0) {
      throw new ChatApiError(
        "auth_failed",
        resolution.reason ??
          `Your ${resolution.resolvedProvider || provider} API key failed authentication or decryption. Check or re-save it in Settings -> API Keys.`,
        401,
      );
    }
    // Allow CORS-blocked providers with an active OpenRouter fallback to proceed into resolveDirectProviderRoute
    if (openRouterKeys.length === 0) {
      throw new ChatApiError(
        "missing_key",
        resolution.reason ??
          `No active API keys configured for ${resolution.resolvedProvider || provider}.`,
      );
    }
  }

  return {
    resolvedProvider: resolution.resolvedProvider || provider.trim().toLowerCase(),
    keys: resolution.activeKeys
      .filter((k) => Boolean(k.value))
      .map((k) => ({
        id: k.id,
        apiKey: k.value!,
        customBaseUrl: k.customBaseUrl ?? null,
      })),
    openRouterKeys,
  };
}

type ChatRoutingInput = {
  provider: string;
  keyId: string;
  modelName: string;
  messages: ChatMessageInput[];
  tools?: ReadonlyArray<UnifiedToolDefinition>;
  allowCooldownFallback?: boolean;
  routingContext?: {
    hasImages?: boolean;
    isDeepSearch?: boolean;
  };
};

async function runChatWithAutoSwitch(
  input: ChatRoutingInput,
  options: {
    stream: boolean;
    signal?: AbortSignal;
    onDelta?: (chunk: string) => void;
    onReasoningDelta?: (chunk: string) => void;
    onRetry?: (info: DirectRetryInfo) => void;
    onAutoSwitch?: (event: AutoSwitchEvent) => void;
    firstByteTimeoutMs?: number;
    retryDelaysMs?: readonly number[];
    temperature?: number;
    maxTokens?: number;
    disableAutoSwitch?: boolean;
  },
): Promise<{
  reply: string;
  toolCalls: UnifiedToolCall[];
  toolsUnsupported: boolean;
  effectiveProvider: string;
  effectiveModel: string;
}> {
  const config = loadAutoSwitchConfig();
  let activeProvider = input.provider.trim().toLowerCase();
  let activeKeyId = input.keyId;
  let activeModel = input.modelName.trim();

  const makeTargetKey = (p: string, m: string) => `${p.trim().toLowerCase()}::${m.trim().toLowerCase()}`;

  // Pre-send task-based routing (strictly disabled in manual_lock mode or when caller pins active model)
  if (config.mode === "smart_routing" && !options.disableAutoSwitch) {
    const task = detectRoutingTask({
      messages: options.stream
        ? input.messages.map((m) => ({
            role: m.role,
            content: m.content,
            images: m.images ?? (input.routingContext?.hasImages && m.role === "user" ? [true] : undefined),
          }))
        : input.messages,
      isDeepSearch: input.routingContext?.isDeepSearch,
      hasTools: Boolean(input.tools && input.tools.length > 0),
    });
    const routedTarget = config.taskRouting[task] ?? config.taskRouting.general ?? null;
    if (
      routedTarget &&
      makeTargetKey(routedTarget.providerId, routedTarget.modelId) !== makeTargetKey(activeProvider, activeModel) &&
      !isModelOnCooldown(routedTarget.providerId, routedTarget.modelId)
    ) {
      const canRoute = await resolveKeysForChat(
        routedTarget.providerId,
        "",
        routedTarget.modelId,
        { allowCooldownFallback: false },
      )
        .then((res) => res.keys.length > 0 || res.openRouterKeys.length > 0)
        .catch(() => false);
      if (canRoute) {
        const prev = { providerId: activeProvider, modelId: activeModel };
        activeProvider = routedTarget.providerId.trim().toLowerCase();
        activeKeyId = "";
        activeModel = routedTarget.modelId.trim();
        options.onAutoSwitch?.({
          switchedFrom: prev,
          switchedTo: { providerId: activeProvider, modelId: activeModel },
          reason: task,
          kind: "task_routing",
        });
      }
    }
  }

  const triedKeys = new Set<string>();
  const maxAttempts =
    config.mode === "manual_lock" || options.disableAutoSwitch ? 1 : 1 + MAX_FAILOVER_HOPS;
  let lastError: unknown = null;

  for (let hop = 0; hop < maxAttempts; hop += 1) {
    if (options.signal?.aborted) throw new ChatStreamAbortedError();
    triedKeys.add(makeTargetKey(activeProvider, activeModel));
    let emittedAnyDelta = false;

    try {
      const { resolvedProvider, keys, openRouterKeys } = await resolveKeysForChat(
        activeProvider,
        activeKeyId,
        activeModel,
        { allowCooldownFallback: input.allowCooldownFallback },
      );
      const result = await runDirectChatWithFailover({
        providerId: resolvedProvider,
        model: activeModel,
        messages: input.messages,
        tools: input.tools,
        keys,
        openRouterKeys,
        stream: options.stream,
        signal: options.signal,
        retryDelaysMs: options.retryDelaysMs,
        firstByteTimeoutMs: options.firstByteTimeoutMs,
        temperature: options.temperature,
        maxTokens: options.maxTokens,
        onDelta: (chunk) => {
          if (chunk) emittedAnyDelta = true;
          options.onDelta?.(chunk);
        },
        onReasoningDelta: options.onReasoningDelta,
        onRetry: options.onRetry,
        onKeySuccess: (keyId) => {
          void clearBrowserKeyFailure(keyId);
        },
        onKeyFailure: (keyId, status) => {
          void recordBrowserKeyFailure(keyId, status);
        },
      });
      return {
        reply: result.reply,
        toolCalls: result.toolCalls,
        toolsUnsupported: Boolean(result.toolsUnsupported),
        effectiveProvider: resolvedProvider,
        effectiveModel: activeModel,
      };
    } catch (rawErr) {
      const err = mapDirectError(rawErr);
      if (err instanceof ChatStreamAbortedError) throw err;
      lastError = err;

      if (config.mode === "manual_lock" || emittedAnyDelta || hop + 1 >= maxAttempts) {
        throw err;
      }

      const recovery = isFailoverRecoverableError(rawErr);
      if (!recovery.recoverable) {
        const mappedRecovery = isFailoverRecoverableError(err);
        if (!mappedRecovery.recoverable) throw err;
        recordModelCooldown(activeProvider, activeModel, mappedRecovery.reason, config.cooldownMinutes);
      } else {
        recordModelCooldown(activeProvider, activeModel, recovery.reason, config.cooldownMinutes);
      }

      const reason = recovery.recoverable
        ? recovery.reason
        : isFailoverRecoverableError(err).reason;

      // Pick the next healthy entry in failoverChain that has usable keys in the vault
      let nextCandidate = pickNextFailoverCandidate(config, triedKeys);
      let foundUsable = false;
      while (nextCandidate) {
        const candKey = makeTargetKey(nextCandidate.providerId, nextCandidate.modelId);
        const usable = await resolveKeysForChat(
          nextCandidate.providerId,
          "",
          nextCandidate.modelId,
          { allowCooldownFallback: false },
        )
          .then((res) => res.keys.length > 0 || res.openRouterKeys.length > 0)
          .catch(() => false);
        if (usable) {
          const prev = { providerId: activeProvider, modelId: activeModel };
          activeProvider = nextCandidate.providerId.trim().toLowerCase();
          activeKeyId = "";
          activeModel = nextCandidate.modelId.trim();
          options.onAutoSwitch?.({
            switchedFrom: prev,
            switchedTo: { providerId: activeProvider, modelId: activeModel },
            reason,
            kind: "failover",
          });
          foundUsable = true;
          break;
        }
        triedKeys.add(candKey);
        nextCandidate = pickNextFailoverCandidate(config, triedKeys);
      }

      if (!foundUsable) {
        throw err;
      }
    }
  }

  throw mapDirectError(lastError);
}

export async function sendChatCompletion(
  _idToken: string,
  input: ChatRoutingInput,
  options?: {
    signal?: AbortSignal;
    onAutoSwitch?: (event: AutoSwitchEvent) => void;
    firstByteTimeoutMs?: number;
    retryDelaysMs?: readonly number[];
    temperature?: number;
    maxTokens?: number;
    disableAutoSwitch?: boolean;
  },
): Promise<string> {
  const result = await runChatWithAutoSwitch(input, {
    stream: false,
    signal: options?.signal,
    onAutoSwitch: options?.onAutoSwitch,
    firstByteTimeoutMs: options?.firstByteTimeoutMs,
    retryDelaysMs: options?.retryDelaysMs,
    temperature: options?.temperature,
    maxTokens: options?.maxTokens,
    disableAutoSwitch: options?.disableAutoSwitch,
  });
  return result.reply;
}

export type StreamChatDetailedResult = {
  reply: string;
  toolCalls: UnifiedToolCall[];
  toolsUnsupported: boolean;
  effectiveProvider?: string;
  effectiveModel?: string;
};

export async function streamChatCompletionDetailed(
  _idToken: string,
  input: ChatRoutingInput,
  options: {
    signal?: AbortSignal;
    onDelta: (chunk: string) => void;
    onReasoningDelta?: (chunk: string) => void;
    onRetry?: (info: DirectRetryInfo) => void;
    onAutoSwitch?: (event: AutoSwitchEvent) => void;
  },
): Promise<StreamChatDetailedResult> {
  const result = await runChatWithAutoSwitch(input, {
    stream: true,
    signal: options.signal,
    onDelta: options.onDelta,
    onReasoningDelta: options.onReasoningDelta,
    onRetry: options.onRetry,
    onAutoSwitch: options.onAutoSwitch,
  });
  return {
    reply: result.reply,
    toolCalls: result.toolCalls,
    toolsUnsupported: result.toolsUnsupported,
    effectiveProvider: result.effectiveProvider,
    effectiveModel: result.effectiveModel,
  };
}

export async function streamChatCompletion(
  _idToken: string,
  input: ChatRoutingInput,
  options: {
    signal?: AbortSignal;
    onDelta: (chunk: string) => void;
    onRetry?: (info: DirectRetryInfo) => void;
    onAutoSwitch?: (event: AutoSwitchEvent) => void;
  },
): Promise<string> {
  const result = await streamChatCompletionDetailed(_idToken, input, options);
  return result.reply;
}

/* ==================== DIRECT FIRESTORE CONVERSATIONS SYNC ==================== */

const MAX_CONVERSATIONS_LIST = 200;
const MAX_MESSAGES_PER_CONVERSATION = 200;
const MAX_TITLE_LENGTH = 120;
const MAX_PROJECT_NAME_LENGTH = 80;
/** Safe margin below Firestore's 1 MiB (1,048,576 byte) per-document limit. */
const FIRESTORE_SAFE_DOC_BYTES = 780_000;

function conversationsCollection(uid: string) {
  if (!firestore) {
    throw new ChatApiError("timeout");
  }
  return collection(firestore, "users", uid, "conversations");
}

function toMillis(val: unknown, fallback = Date.now()): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  return fallback;
}

function sanitizeOptionalString(val: unknown, maxLen: number): string | null {
  if (typeof val !== "string") return null;
  const clean = val.trim().slice(0, maxLen);
  return clean || null;
}

function sanitizeTitle(val: unknown, fallback = "New chat"): string {
  if (typeof val !== "string") return fallback;
  const clean = val.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LENGTH);
  return clean || fallback;
}

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function estimateUtf8Bytes(value: unknown): number {
  try {
    const str = JSON.stringify(value);
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(str).length;
    }
    return str.length * 2;
  } catch {
    return 0;
  }
}

function sanitizePastedContents(raw: unknown): StoredPastedContent[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredPastedContent[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== "object") continue;
    const p = item as Record<string, unknown>;
    const id =
      typeof p.id === "string" && p.id.trim()
        ? p.id.trim().slice(0, 128)
        : `paste_${Date.now()}_${out.length}`;
    const content = typeof p.content === "string" ? p.content : "";
    const charCount =
      typeof p.charCount === "number" && Number.isFinite(p.charCount)
        ? p.charCount
        : content.length;
    const lineCount =
      typeof p.lineCount === "number" && Number.isFinite(p.lineCount)
        ? p.lineCount
        : countTextLines(content);
    const entry: StoredPastedContent = {
      id,
      content,
      charCount,
      lineCount,
      createdAt: toMillis(p.createdAt),
    };
    if (p.storedLocally === true) {
      entry.storedLocally = true;
    }
    out.push(entry);
  }
  return out;
}

function sanitizeMessages(raw: unknown): StoredChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredChatMessage[] = [];
  for (const item of raw.slice(-MAX_MESSAGES_PER_CONVERSATION)) {
    if (!item || typeof item !== "object") continue;
    const m = item as Record<string, unknown>;
    const role = m.role === "user" || m.role === "assistant" ? m.role : null;
    if (!role) continue;
    const id =
      typeof m.id === "string" && m.id.trim()
        ? m.id.trim().slice(0, 128)
        : `msg_${Date.now()}_${out.length}`;
    const text = typeof m.text === "string" ? m.text : "";
    const msg: StoredChatMessage = {
      id,
      role,
      text,
      createdAt: toMillis(m.createdAt),
    };
    if (typeof m.modelName === "string" && m.modelName.trim()) {
      msg.modelName = m.modelName.trim().slice(0, 200);
    }
    if (m.feedback === "like" || m.feedback === "dislike" || m.feedback === null) {
      msg.feedback = m.feedback;
    }
    if (typeof m.bookmarked === "boolean") msg.bookmarked = m.bookmarked;
    if (typeof m.stopped === "boolean") msg.stopped = m.stopped;
    if (Array.isArray(m.attachments)) {
      msg.attachments = stripUndefined(m.attachments.slice(0, 10)) as StoredChatAttachmentMeta[];
    }
    if (Array.isArray(m.pastedContents)) {
      const cleanedPastes = sanitizePastedContents(m.pastedContents);
      if (cleanedPastes.length > 0) {
        msg.pastedContents = cleanedPastes;
      }
    }
    if (Array.isArray(m.generatedImages)) {
      msg.generatedImages = stripUndefined(m.generatedImages.slice(0, 12)) as StoredGeneratedImageRef[];
    }
    if (Array.isArray(m.generatedFiles)) {
      msg.generatedFiles = stripUndefined(m.generatedFiles.slice(0, 6)) as StoredGeneratedFileRef[];
    }
    if (Array.isArray(m.sources)) {
      msg.sources = stripUndefined(m.sources.slice(0, 50)) as StoredChatSource[];
    }
    if (Array.isArray(m.followUps)) {
      const cleanedFollowUps = m.followUps
        .map((q) => (typeof q === "string" ? q.replace(/\s+/g, " ").trim().slice(0, 220) : ""))
        .filter((q) => q.length >= 4)
        .slice(0, 3);
      if (cleanedFollowUps.length > 0) {
        msg.followUps = cleanedFollowUps;
      }
    }
    const normSearchMode =
      m.searchMode === "off" || m.searchMode === "web" || m.searchMode === "deep"
        ? m.searchMode
        : undefined;
    const normSearchModeUsed =
      m.searchModeUsed === "web" || m.searchModeUsed === "deep"
        ? m.searchModeUsed
        : normSearchMode === "web" || normSearchMode === "deep"
          ? normSearchMode
          : undefined;
    const isDeep =
      m.isDeepResearch === true ||
      normSearchMode === "deep" ||
      normSearchModeUsed === "deep";
    if (normSearchModeUsed) {
      msg.searchModeUsed = normSearchModeUsed;
    }
    if (normSearchMode) {
      msg.searchMode = normSearchMode;
    } else if (normSearchModeUsed) {
      msg.searchMode = normSearchModeUsed;
    }
    if (isDeep) {
      msg.isDeepResearch = true;
    } else if (m.isDeepResearch === false) {
      msg.isDeepResearch = false;
    }
    if (Array.isArray(m.progressSteps)) {
      msg.progressSteps = stripUndefined(m.progressSteps.slice(0, 24)) as StoredChatProgressStep[];
    }
    if (Array.isArray(m.activitySteps)) {
      const cleaned = m.activitySteps.slice(0, 24).map((step) => {
        if (!step || typeof step !== "object") return null;
        const s = step as Partial<TurnActivityStep>;
        const next: Record<string, unknown> = {
          id: typeof s.id === "string" ? s.id.slice(0, 64) : `act_${Math.random().toString(36).slice(2, 8)}`,
          type:
            s.type === "thinking" ||
            s.type === "web_search" ||
            s.type === "page_read" ||
            s.type === "tool_call" ||
            s.type === "file_created"
              ? s.type
              : "tool_call",
          label: typeof s.label === "string" ? s.label.slice(0, 200) : "",
          status:
            s.status === "running" || s.status === "done" || s.status === "error"
              ? s.status
              : "done",
        };
        if (typeof s.query === "string" && s.query.trim()) next.query = s.query.trim().slice(0, 240);
        if (typeof s.domain === "string" && s.domain.trim()) next.domain = s.domain.trim().slice(0, 120);
        if (typeof s.url === "string" && s.url.trim()) next.url = s.url.trim().slice(0, 1024);
        if (typeof s.detail === "string" && s.detail.trim()) next.detail = s.detail.trim().slice(0, 4000);
        if (typeof s.timestamp === "number" && Number.isFinite(s.timestamp)) next.timestamp = Math.round(s.timestamp);
        if (Array.isArray(s.results) && s.results.length > 0) {
          next.results = s.results.slice(0, 50).map((r) => stripUndefined({
            title: typeof r?.title === "string" ? r.title.slice(0, 200) : "",
            url: typeof r?.url === "string" ? r.url.slice(0, 1024) : "",
            domain: typeof r?.domain === "string" ? r.domain.slice(0, 120) : "",
            snippet: typeof r?.snippet === "string" ? r.snippet.slice(0, 320) : undefined,
            faviconUrl: typeof r?.faviconUrl === "string" ? r.faviconUrl.slice(0, 320) : undefined,
            publishedDate: typeof r?.publishedDate === "string" ? r.publishedDate.slice(0, 24) : undefined,
            updatedDate: typeof r?.updatedDate === "string" ? r.updatedDate.slice(0, 24) : undefined,
            isOfficial: r?.isOfficial === true ? true : undefined,
          }));
        }
        return stripUndefined(next) as TurnActivityStep;
      }).filter((x): x is TurnActivityStep => x !== null && Boolean(x.label));
      if (cleaned.length > 0) {
        msg.activitySteps = cleaned;
      }
    }
    if (typeof m.timelineStepsJson === "string" && m.timelineStepsJson.trim()) {
      msg.timelineStepsJson = m.timelineStepsJson.trim().slice(0, 64_000);
    }
    if (Array.isArray(m.actionCards)) {
      const cleanedCards = m.actionCards
        .slice(0, 8)
        .map((c) => {
          if (!c || typeof c !== "object") return null;
          const card = c as Record<string, unknown>;
          const kind = card.kind === "yapp" || card.kind === "ymotion" ? card.kind : null;
          if (!kind) return null;
          const cardId = typeof card.id === "string" ? card.id.slice(0, 128) : "";
          const title = typeof card.title === "string" ? card.title.slice(0, 160) : "";
          if (!cardId || !title) return null;
          return stripUndefined({
            kind,
            id: cardId,
            title,
            subtitle: typeof card.subtitle === "string" ? card.subtitle.slice(0, 200) : undefined,
          }) as StoredAgentActionCard;
        })
        .filter((x): x is StoredAgentActionCard => x !== null);
      if (cleanedCards.length > 0) {
        msg.actionCards = cleanedCards;
      }
    }
    if (
      typeof m.thinkingDurationMs === "number" &&
      Number.isFinite(m.thinkingDurationMs) &&
      m.thinkingDurationMs >= 0
    ) {
      msg.thinkingDurationMs = Math.round(m.thinkingDurationMs);
    }
    out.push(msg);
  }
  return out;
}

/**
 * Ensures conversation writes never exceed Firestore's 1 MiB document limit.
 * Normal pasted content is stored directly in Firestore; if the total serialized
 * payload approaches the limit, oversized pasted content bodies are saved in
 * IndexedDB and referenced by ID so nothing crashes or loses data.
 */
async function prepareMessagesForFirestore(
  messages: StoredChatMessage[],
): Promise<StoredChatMessage[]> {
  if (estimateUtf8Bytes(messages) <= FIRESTORE_SAFE_DOC_BYTES) {
    return messages;
  }
  const cloned = messages.map((m) => ({
    ...m,
    ...(m.pastedContents
      ? { pastedContents: m.pastedContents.map((p) => ({ ...p })) }
      : {}),
  }));

  for (const msg of cloned) {
    if (!msg.pastedContents) continue;
    for (const paste of msg.pastedContents) {
      if (paste.content.length > 0) {
        await savePastedContentLocally(paste.id, paste.content);
        paste.content = "";
        paste.storedLocally = true;
      }
      if (estimateUtf8Bytes(cloned) <= FIRESTORE_SAFE_DOC_BYTES) {
        return cloned;
      }
    }
  }
  return cloned;
}

async function rehydrateMessagesPastedContents(
  messages: StoredChatMessage[],
): Promise<StoredChatMessage[]> {
  let needsHydration = false;
  for (const m of messages) {
    if (m.pastedContents?.some((p) => p.storedLocally && !p.content)) {
      needsHydration = true;
      break;
    }
  }
  if (!needsHydration) return messages;

  return Promise.all(
    messages.map(async (m) => {
      if (!m.pastedContents) return m;
      const hydrated = await Promise.all(
        m.pastedContents.map(async (p) => {
          if (p.storedLocally && !p.content) {
            const localText = await loadPastedContentLocally(p.id);
            if (localText !== null) {
              return { ...p, content: localText };
            }
          }
          return p;
        }),
      );
      return { ...m, pastedContents: hydrated };
    }),
  );
}

function deriveMessagePreview(msg: StoredChatMessage | undefined): string {
  if (!msg) return "";
  const direct = msg.text.replace(/\s+/g, " ").trim();
  if (direct) return direct.slice(0, 160);
  const firstPaste = msg.pastedContents?.[0]?.content;
  if (firstPaste) {
    return firstPaste.replace(/\s+/g, " ").trim().slice(0, 160);
  }
  return "";
}

function summaryFromData(id: string, data: DocumentData): ChatConversationSummary {
  const messages = sanitizeMessages(data.messages);
  const lastMsg = messages[messages.length - 1];
  const createdAt = toMillis(data.createdAt);
  const updatedAt = toMillis(data.updatedAt, createdAt);
  return {
    id,
    title: sanitizeTitle(data.title, "New chat"),
    pinned: data.pinned === true,
    projectId: sanitizeOptionalString(data.projectId, 128),
    projectName: sanitizeOptionalString(data.projectName, MAX_PROJECT_NAME_LENGTH),
    modelProvider: sanitizeOptionalString(data.modelProvider, 64),
    modelKeyId: sanitizeOptionalString(data.modelKeyId, 128),
    modelName: sanitizeOptionalString(data.modelName, 200),
    messageCount:
      typeof data.messageCount === "number" ? data.messageCount : messages.length,
    lastMessagePreview:
      typeof data.lastMessagePreview === "string"
        ? data.lastMessagePreview
        : deriveMessagePreview(lastMsg),
    createdAt,
    updatedAt,
  };
}

function detailFromData(id: string, data: DocumentData): ChatConversationDetail {
  return {
    ...summaryFromData(id, data),
    messages: sanitizeMessages(data.messages),
  };
}

function extractMatchSnippet(text: string, needleLower: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const idx = clean.toLocaleLowerCase().indexOf(needleLower);
  if (idx < 0) return clean.slice(0, 140);
  const start = Math.max(0, idx - 42);
  const end = Math.min(clean.length, idx + needleLower.length + 88);
  return `${start > 0 ? "…" : ""}${clean.slice(start, end).trim()}${end < clean.length ? "…" : ""}`;
}

export async function listChatConversations(
  _idToken: string,
): Promise<ChatConversationSummary[]> {
  const uid = requireSignedInUid();
  const snap = await getDocs(
    query(
      conversationsCollection(uid),
      orderBy("updatedAt", "desc"),
      fsLimit(MAX_CONVERSATIONS_LIST),
    ),
  );
  const items = snap.docs.map((d) => summaryFromData(d.id, d.data()));
  return items.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
}

export async function searchChatConversationsApi(
  _idToken: string,
  rawQuery: string,
): Promise<ChatConversationSearchResult[]> {
  const uid = requireSignedInUid();
  const needle = rawQuery.trim().slice(0, 120);
  if (!needle) return [];
  const needleLower = needle.toLocaleLowerCase();

  const snap = await getDocs(
    query(
      conversationsCollection(uid),
      orderBy("updatedAt", "desc"),
      fsLimit(MAX_CONVERSATIONS_LIST),
    ),
  );

  const matches: ChatConversationSearchResult[] = [];
  for (const d of snap.docs) {
    if (matches.length >= 40) break;
    const data = d.data();
    const summary = summaryFromData(d.id, data);
    const titleMatch =
      summary.title.toLocaleLowerCase().includes(needleLower) ||
      (summary.projectName ?? "").toLocaleLowerCase().includes(needleLower);

    const messages = sanitizeMessages(data.messages);
    let matchedMessageText: string | null = null;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m && m.text.toLocaleLowerCase().includes(needleLower)) {
        matchedMessageText = m.text;
        break;
      }
    }
    if (!titleMatch && !matchedMessageText) continue;

    matches.push({
      id: summary.id,
      title: summary.title,
      pinned: summary.pinned,
      projectId: summary.projectId,
      projectName: summary.projectName,
      messageCount: summary.messageCount,
      snippet: matchedMessageText
        ? extractMatchSnippet(matchedMessageText, needleLower)
        : summary.lastMessagePreview || summary.title,
      matchedIn: titleMatch ? "title" : "message",
      updatedAt: summary.updatedAt,
    });
  }

  return matches.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
}

export async function getChatConversation(
  _idToken: string,
  conversationId: string,
): Promise<ChatConversationDetail> {
  const uid = requireSignedInUid();
  const snap = await getDoc(doc(conversationsCollection(uid), conversationId));
  if (!snap.exists()) {
    conversationDetailCache.delete(conversationId);
    throw new ChatApiError("bad_prompt");
  }
  const detail = detailFromData(snap.id, snap.data());
  detail.messages = await rehydrateMessagesPastedContents(detail.messages);
  conversationDetailCache.set(conversationId, detail);
  return detail;
}

export async function createChatConversation(
  _idToken: string,
  input: {
    title?: string;
    pinned?: boolean;
    projectId?: string | null;
    projectName?: string | null;
    modelProvider?: string | null;
    modelKeyId?: string | null;
    modelName?: string | null;
    messages?: StoredChatMessage[];
  },
): Promise<ChatConversationDetail> {
  const uid = requireSignedInUid();
  const now = Date.now();
  const rawMessages = sanitizeMessages(input.messages ?? []);
  const firstUser = rawMessages.find((m) => m.role === "user");
  const fallbackTitle = deriveMessagePreview(firstUser).slice(0, 60) || "New chat";
  const title = sanitizeTitle(input.title, fallbackTitle);
  const lastMessage = rawMessages[rawMessages.length - 1];
  const lastMessagePreview = deriveMessagePreview(lastMessage);
  const messages = await prepareMessagesForFirestore(rawMessages);

  const docRef = doc(conversationsCollection(uid));
  const payload: Record<string, unknown> = {
    title,
    pinned: input.pinned === true,
    projectId: sanitizeOptionalString(input.projectId, 128),
    projectName: sanitizeOptionalString(input.projectName, MAX_PROJECT_NAME_LENGTH),
    modelProvider: sanitizeOptionalString(input.modelProvider, 64),
    modelKeyId: sanitizeOptionalString(input.modelKeyId, 128),
    modelName: sanitizeOptionalString(input.modelName, 200),
    messages,
    messageCount: messages.length,
    lastMessagePreview,
    createdAt: now,
    updatedAt: now,
    serverUpdatedAt: serverTimestamp(),
  };

  await setDoc(docRef, payload);
  const detail: ChatConversationDetail = {
    ...detailFromData(docRef.id, payload),
    messages: rawMessages,
  };
  conversationDetailCache.set(detail.id, detail);
  return detail;
}

export async function updateChatConversation(
  _idToken: string,
  conversationId: string,
  patch: {
    title?: string;
    pinned?: boolean;
    projectId?: string | null;
    projectName?: string | null;
    modelProvider?: string | null;
    modelKeyId?: string | null;
    modelName?: string | null;
    messages?: StoredChatMessage[];
  },
): Promise<ChatConversationDetail> {
  const uid = requireSignedInUid();
  const docRef = doc(conversationsCollection(uid), conversationId);
  const existing = await getDoc(docRef);
  if (!existing.exists()) {
    conversationDetailCache.delete(conversationId);
    throw new ChatApiError("bad_prompt");
  }

  const now = Date.now();
  const updates: Record<string, unknown> = {
    updatedAt: now,
    serverUpdatedAt: serverTimestamp(),
  };
  if (patch.title !== undefined) updates.title = sanitizeTitle(patch.title);
  if (patch.pinned !== undefined) updates.pinned = patch.pinned === true;
  if (patch.projectId !== undefined) {
    updates.projectId = sanitizeOptionalString(patch.projectId, 128);
  }
  if (patch.projectName !== undefined) {
    updates.projectName = sanitizeOptionalString(patch.projectName, MAX_PROJECT_NAME_LENGTH);
  }
  if (patch.modelProvider !== undefined) {
    updates.modelProvider = sanitizeOptionalString(patch.modelProvider, 64);
  }
  if (patch.modelKeyId !== undefined) {
    updates.modelKeyId = sanitizeOptionalString(patch.modelKeyId, 128);
  }
  if (patch.modelName !== undefined) {
    updates.modelName = sanitizeOptionalString(patch.modelName, 200);
  }
  let rawMessages: StoredChatMessage[] | null = null;
  if (patch.messages !== undefined) {
    rawMessages = sanitizeMessages(patch.messages);
    const lastMessage = rawMessages[rawMessages.length - 1];
    updates.messages = await prepareMessagesForFirestore(rawMessages);
    updates.messageCount = rawMessages.length;
    updates.lastMessagePreview = deriveMessagePreview(lastMessage);
  }

  await updateDoc(docRef, updates);
  const refreshed = await getDoc(docRef);
  if (!refreshed.exists()) throw new ChatApiError("bad_prompt");
  const detail = detailFromData(refreshed.id, refreshed.data());
  detail.messages = rawMessages ?? (await rehydrateMessagesPastedContents(detail.messages));
  conversationDetailCache.set(detail.id, detail);
  return detail;
}

export async function deleteChatConversation(
  _idToken: string,
  conversationId: string,
): Promise<void> {
  const uid = requireSignedInUid();
  conversationDetailCache.delete(conversationId);
  await deleteDoc(doc(conversationsCollection(uid), conversationId));
}