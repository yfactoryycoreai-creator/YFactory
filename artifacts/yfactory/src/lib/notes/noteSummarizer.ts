import {
  runDirectChatWithFailover,
  type DirectKeyCandidate,
} from "../directAiTransport";
import {
  listAllBrowserVaultKeysWithSecrets,
  type BrowserDecryptedKey,
} from "../e2eeBrowserVault";
import { resolveActiveKeyForModel } from "../modelKeyResolver";
import type { VoiceNoteActionItem, VoiceNoteLanguage } from "./db";

export type StructuredNoteSummary = {
  title: string;
  summary: string;
  keyPoints: string[];
  decisions: string[];
  actionItems: VoiceNoteActionItem[];
  tags: string[];
  providerUsed?: string;
};

export type SummarizerModelHint = {
  providerId: string;
  modelName: string;
  keyId?: string;
};

function makeItemId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `act_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function defaultModelForProvider(providerId: string): string {
  const p = providerId.toLowerCase();
  if (p === "gemini" || p === "google") return "gemini-2.5-flash";
  if (p === "groq") return "llama-3.3-70b-versatile";
  if (p === "openai") return "gpt-4o-mini";
  if (p === "anthropic") return "claude-haiku-4-5";
  if (p === "openrouter") return "openrouter/free";
  if (p === "deepseek") return "deepseek-chat";
  if (p === "mistral-ai") return "mistral-small-latest";
  return "";
}

async function resolveSummarizerTarget(hint?: SummarizerModelHint): Promise<{
  providerId: string;
  model: string;
  keys: DirectKeyCandidate[];
  openRouterKeys: DirectKeyCandidate[];
} | null> {
  const allVaultKeys = await listAllBrowserVaultKeysWithSecrets().catch(
    (): BrowserDecryptedKey[] => [],
  );
  const now = Date.now();

  const openRouterResolution = resolveActiveKeyForModel(
    allVaultKeys,
    { provider: "openrouter", modelName: hint?.modelName ?? "" },
    { now, requireSecret: true, allowCooldownFallback: true },
  );
  const openRouterKeys: DirectKeyCandidate[] = openRouterResolution.activeKeys
    .filter((k) => Boolean(k.value))
    .map((k) => ({
      id: k.id,
      apiKey: k.value!,
      customBaseUrl: k.customBaseUrl ?? null,
    }));

  // 1) Try caller's active model/provider hint first.
  if (hint?.providerId && hint.modelName) {
    const res = resolveActiveKeyForModel(
      allVaultKeys,
      {
        provider: hint.providerId,
        keyId: hint.keyId ?? "",
        modelName: hint.modelName,
      },
      { now, requireSecret: true, allowCooldownFallback: true },
    );
    const keys = res.activeKeys
      .filter((k) => Boolean(k.value))
      .map((k) => ({
        id: k.id,
        apiKey: k.value!,
        customBaseUrl: k.customBaseUrl ?? null,
      }));
    if (keys.length > 0 || openRouterKeys.length > 0) {
      return {
        providerId: res.resolvedProvider || hint.providerId,
        model: hint.modelName,
        keys,
        openRouterKeys,
      };
    }
  }

  // 2) Fallback: pick first healthy active key from preferred fast providers.
  const active = allVaultKeys.filter(
    (k) =>
      k.enabled &&
      Boolean(k.value?.trim()) &&
      k.status !== "failing" &&
      k.status !== "locked",
  );
  const preferredOrder = [
    "gemini",
    "google",
    "groq",
    "openai",
    "openrouter",
    "anthropic",
    "deepseek",
    "mistral-ai",
  ];
  const sorted = [...active].sort((a, b) => {
    const ia = preferredOrder.indexOf(a.provider.toLowerCase());
    const ib = preferredOrder.indexOf(b.provider.toLowerCase());
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const best = sorted[0];
  if (!best || !best.value) return null;

  const model =
    (best.models?.[0] ?? "").trim() || defaultModelForProvider(best.provider);
  if (!model) return null;

  return {
    providerId: best.provider.toLowerCase(),
    model,
    keys: [
      {
        id: best.id,
        apiKey: best.value,
        customBaseUrl: best.customBaseUrl ?? null,
      },
    ],
    openRouterKeys,
  };
}

function asStringArray(value: unknown, maxItems = 12): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean)
    .slice(0, maxItems);
}

function asActionItems(value: unknown): VoiceNoteActionItem[] {
  if (!Array.isArray(value)) return [];
  const items: VoiceNoteActionItem[] = [];
  for (const raw of value) {
    if (typeof raw === "string") {
      const text = raw.trim();
      if (text) items.push({ id: makeItemId(), text, done: false });
      continue;
    }
    if (raw && typeof raw === "object") {
      const rec = raw as Record<string, unknown>;
      const text = typeof rec.text === "string" ? rec.text.trim() : "";
      if (!text) continue;
      const dueHint =
        typeof rec.dueHint === "string" && rec.dueHint.trim()
          ? rec.dueHint.trim()
          : undefined;
      items.push({ id: makeItemId(), text, done: false, dueHint });
    }
    if (items.length >= 20) break;
  }
  return items;
}

function fallbackTitleFromTranscript(transcript: string): string {
  const firstLine = transcript
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 56);
  return firstLine ? (firstLine.length === 56 ? `${firstLine}…` : firstLine) : "Untitled Note";
}

/**
 * Defensively parses a structured JSON object from an LLM reply, stripping markdown
 * fences or surrounding prose so malformed outputs never break note creation.
 */
export function parseSummaryJsonDefensive(
  rawReply: string,
  transcript: string,
): StructuredNoteSummary {
  const cleaned = rawReply
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      const title =
        typeof parsed.title === "string" && parsed.title.trim()
          ? parsed.title.trim().slice(0, 120)
          : fallbackTitleFromTranscript(transcript);
      const summary =
        typeof parsed.summary === "string" && parsed.summary.trim()
          ? parsed.summary.trim()
          : cleaned.slice(0, 600);
      return {
        title,
        summary,
        keyPoints: asStringArray(parsed.keyPoints),
        decisions: asStringArray(parsed.decisions),
        actionItems: asActionItems(parsed.actionItems),
        tags: asStringArray(parsed.tags, 8).map((t) =>
          t.replace(/^#+/, "").trim(),
        ),
      };
    } catch {
      // Fall through to graceful plain-text fallback below.
    }
  }

  return {
    title: fallbackTitleFromTranscript(transcript),
    summary: cleaned.slice(0, 800) || transcript.slice(0, 360),
    keyPoints: [],
    decisions: [],
    actionItems: [],
    tags: [],
  };
}

/**
 * Summarizes a transcript (from recorded/imported audio or pasted text) using YFactory's
 * existing direct AI transport (`directAiTransport.ts`), preserving the note's language.
 */
export async function summarizeTranscript(params: {
  transcript: string;
  language?: VoiceNoteLanguage;
  modelHint?: SummarizerModelHint;
  signal?: AbortSignal;
}): Promise<StructuredNoteSummary> {
  const transcript = params.transcript.trim();
  if (!transcript) {
    return {
      title: "Untitled Note",
      summary: "",
      keyPoints: [],
      decisions: [],
      actionItems: [],
      tags: [],
    };
  }

  const target = await resolveSummarizerTarget(params.modelHint);
  if (!target) {
    return {
      title: fallbackTitleFromTranscript(transcript),
      summary: transcript.slice(0, 420),
      keyPoints: [],
      decisions: [],
      actionItems: [],
      tags: [],
    };
  }

  // Cap overly long transcripts so mobile BYOK calls stay fast & cheap.
  const boundedTranscript =
    transcript.length > 24_000
      ? `${transcript.slice(0, 24_000)}\n...[truncated]`
      : transcript;

  const langInstruction =
    params.language === "ar"
      ? "Write ALL fields strictly in clear Arabic."
      : params.language === "en"
        ? "Write ALL fields strictly in clear English."
        : "Respond in the SAME primary language as the transcript (Arabic if Arabic, English if English).";

  const systemPrompt = [
    "You are YNotes, a crisp meeting and voice-note analyst.",
    langInstruction,
    "Return ONLY a single valid JSON object (no markdown fences, no commentary) with this exact schema:",
    `{`,
    `  "title": "concise descriptive title (3-8 words)",`,
    `  "summary": "2-4 sentence executive summary",`,
    `  "keyPoints": ["important point 1", "..."],`,
    `  "decisions": ["decision made 1", "..."],`,
    `  "actionItems": [{ "text": "concrete task", "dueHint": "optional date/timeframe" }],`,
    `  "tags": ["1-4 short lowercase topic tags"]`,
    `}`,
    "If no decisions or action items were mentioned, return empty arrays []. Never invent facts.",
  ].join("\n");

  const result = await runDirectChatWithFailover({
    providerId: target.providerId,
    model: target.model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: boundedTranscript },
    ],
    keys: target.keys,
    openRouterKeys: target.openRouterKeys,
    stream: false,
    signal: params.signal,
    firstByteTimeoutMs: 60_000,
  });

  const parsed = parseSummaryJsonDefensive(result.reply, transcript);
  return {
    ...parsed,
    providerUsed: `${target.providerId} / ${target.model}`,
  };
}
