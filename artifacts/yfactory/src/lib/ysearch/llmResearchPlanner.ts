/**
 * Batch 14.1: 2-Stage LLM-Guided Deep Research Planner & Wave-3 Gap Auditor.
 *
 * Uses the user's OWN active chat model via tiny, non-streaming, JSON-only calls
 * (100% Zero-Key search, ZERO backend server, strict 12s timeout + AbortSignal).
 *
 *   - Wave-0 (`planResearchWithLlm`): extracts `domainContext`, complete `entities`,
 *     strictly balanced per-entity `wave1Queries`, and direct `officialUrls` (`/pricing`, `/limits`).
 *   - Wave-3 (`auditEvidenceWithLlm`): inspects per-entity Wave-2 evidence coverage and
 *     emits surgical `followUpQueries` + missing `officialUrlsToRead` to close gaps.
 *
 * Every network/timeout/JSON failure silently falls back to the fixed deterministic planner
 * and deterministic `auditEvidenceDossier` so Deep Research never stalls or drops entities.
 */

import { sanitizePublicSearchUrl } from "./nativeSearchFetch";
import {
  buildDeterministicQueryPlan,
  type QueryIntent,
  type QueryLanguage,
  type QueryPlan,
} from "./queryPlanner";
import type { EvidenceConflict, EvidenceGap } from "./evidenceAudit";

export const LLM_PLANNER_TIMEOUT_MS = 12_000;
export const LLM_PLANNER_TEMPERATURE = 0.1;
export const LLM_PLANNER_MAX_TOKENS = 700;
export const LLM_AUDITOR_MAX_TOKENS = 600;

export type LlmPlannedQuery = {
  entity: string;
  query: string;
  angle?: string;
};

export type LlmOfficialUrl = {
  entity: string;
  url: string;
};

export type LlmResearchPlan = {
  domainContext: string;
  entities: string[];
  wave1Queries: LlmPlannedQuery[];
  officialUrls: LlmOfficialUrl[];
  usedLlm: boolean;
};

export type LlmGapAuditInputEntitySummary = {
  entity: string;
  candidateCount: number;
  deepReadCount: number;
  numericFigureCount: number;
  hasFreshDate: boolean;
  readUrls: string[];
  excerptSample: string;
  /** Batch 14.2: compact sub-dimension Fact Inventory metadata (all optional for backwards compatibility). */
  factPreview?: string;
  hasTable?: boolean;
  hasFreeTierTerms?: boolean;
  hasPaidOrTierTerms?: boolean;
  hasOverageOrAddonTerms?: boolean;
  hasBaseFeeOrSubscription?: boolean;
  metricSamples?: string[];
  dateSamples?: string[];
  discoveredLinks?: string[];
};

export type LlmGapAuditResult = {
  missingFacts: Array<{ entity: string; gap: string }>;
  followUpQueries: Array<{ entity: string; query: string }>;
  officialUrlsToRead: LlmOfficialUrl[];
  usedLlm: boolean;
};

export type LlmJsonCallParams = {
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
};

export type LlmJsonCaller = (params: LlmJsonCallParams) => Promise<string>;

const THINK_BLOCK_RE = /<think\b[^>]*>[\s\S]*?<\/think>/gi;
const CODE_FENCE_RE = /```(?:json)?\s*([\s\S]*?)```/i;

/**
 * Safely strips `<think>` blocks and markdown code fences and extracts the outermost JSON object.
 * Returns `null` if parsing fails. Never throws.
 */
export function extractJsonObjectFromText(raw: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== "string") return null;
  let cleaned = raw.replace(THINK_BLOCK_RE, " ").trim();
  const fenced = CODE_FENCE_RE.exec(cleaned);
  if (fenced?.[1]) {
    cleaned = fenced[1].trim();
  }

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryParse(cleaned.slice(firstBrace, lastBrace + 1));
  }
  return null;
}

function normalizeLabel(raw: unknown, maxLen = 80): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function dedupeStringsCaseInsensitive(items: ReadonlyArray<string>, maxCount: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

function sanitizeOfficialUrls(
  rawList: unknown,
  fallbackEntities: ReadonlyArray<string>,
  maxTotal = 12,
): LlmOfficialUrl[] {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set<string>();
  const out: LlmOfficialUrl[] = [];
  for (const item of rawList) {
    if (out.length >= maxTotal) break;
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawUrl = typeof rec.url === "string" ? rec.url.trim() : "";
    const safeUrl = sanitizePublicSearchUrl(rawUrl);
    if (!safeUrl) continue;
    // Never accept search engines or social login walls as "official" URLs
    if (/(duckduckgo|bing|google)\.com\/search|news\.google\.com|r\.jina\.ai/i.test(safeUrl)) {
      continue;
    }
    const dedupKey = safeUrl.replace(/\/+$/, "").toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const entity =
      normalizeLabel(rec.entity, 64) || fallbackEntities[0] || "";
    out.push({ entity, url: safeUrl });
  }
  return out;
}

function normalizeWave1Queries(
  rawList: unknown,
  entities: ReadonlyArray<string>,
  intent: Partial<QueryIntent>,
  maxPerEntity: number,
  maxTotal: number,
): LlmPlannedQuery[] {
  const out: LlmPlannedQuery[] = [];
  const seenQuery = new Set<string>();
  const perEntityCount = new Map<string, number>();

  const pushEntry = (entity: string, query: string, angle?: string) => {
    const cleanQ = query.replace(/\s+/g, " ").trim().slice(0, 140);
    if (!cleanQ) return;
    const qKey = cleanQ.toLowerCase();
    if (seenQuery.has(qKey) || out.length >= maxTotal) return;
    const entKey = entity.trim().toLowerCase();
    if (entKey) {
      const count = perEntityCount.get(entKey) ?? 0;
      if (count >= maxPerEntity) return;
      perEntityCount.set(entKey, count + 1);
    }
    seenQuery.add(qKey);
    out.push({
      entity: entity.trim(),
      query: cleanQ,
      ...(angle ? { angle: angle.slice(0, 32) } : {}),
    });
  };

  if (Array.isArray(rawList)) {
    for (const item of rawList) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const q = normalizeLabel(rec.query, 140);
      if (!q) continue;
      const ent = normalizeLabel(rec.entity, 64);
      const angle = normalizeLabel(rec.angle, 32) || undefined;
      pushEntry(ent, q, angle);
    }
  }

  // Strictly guarantee equal minimum coverage for EVERY entity (never drop Entity #3 or #4!)
  const focus = intent.pricing && intent.limits
    ? "official pricing free tier limits 2026"
    : intent.pricing
      ? "official pricing plans free tier 2026"
      : intent.limits
        ? "official quotas limits free tier 2026"
        : "official documentation specs limits 2026";
  const secondAngle = intent.freshness || intent.pricing
    ? "pricing changes updates deprecation 2025 2026"
    : "hidden limits caveats complaints 2026";

  for (const entity of entities) {
    const entKey = entity.trim().toLowerCase();
    const existing = perEntityCount.get(entKey) ?? 0;
    if (existing < 1) {
      pushEntry(entity, `${entity} ${focus}`, "pricing");
    }
    if ((perEntityCount.get(entKey) ?? 0) < 2 && out.length < maxTotal) {
      pushEntry(entity, `${entity} ${secondAngle}`, "changes");
    }
  }

  return out;
}

/**
 * Curated high-confidence official pricing/limits URLs used purely as a deterministic
 * fallback when the Wave-0 LLM planner is unavailable/times out.
 */
const DETERMINISTIC_OFFICIAL_URL_HINTS: ReadonlyArray<{
  match: RegExp;
  urls: ReadonlyArray<string>;
}> = [
  { match: /^neon\b/i, urls: ["https://neon.com/pricing", "https://neon.com/docs/introduction/plans"] },
  { match: /^supabase\b/i, urls: ["https://supabase.com/pricing", "https://supabase.com/docs/guides/platform/billing-on-supabase"] },
  { match: /^turso\b/i, urls: ["https://turso.tech/pricing", "https://docs.turso.tech/features"] },
  { match: /^cloudflare d1\b/i, urls: ["https://developers.cloudflare.com/d1/platform/pricing/", "https://developers.cloudflare.com/d1/platform/limits/"] },
  { match: /^cloudflare workers\b|^cloudflare$/i, urls: ["https://developers.cloudflare.com/workers/platform/pricing/", "https://developers.cloudflare.com/workers/platform/limits/"] },
  { match: /^vercel\b/i, urls: ["https://vercel.com/pricing", "https://vercel.com/docs/limits/overview"] },
  { match: /^render\b/i, urls: ["https://render.com/pricing", "https://render.com/docs/free"] },
  { match: /^firebase\b/i, urls: ["https://firebase.google.com/pricing"] },
  { match: /^railway\b/i, urls: ["https://railway.com/pricing"] },
  { match: /^planetscale\b/i, urls: ["https://planetscale.com/pricing"] },
  { match: /^convex\b/i, urls: ["https://www.convex.dev/pricing"] },
  { match: /^appwrite\b/i, urls: ["https://appwrite.io/pricing"] },
  { match: /^fly\.io\b/i, urls: ["https://fly.io/docs/about/pricing/"] },
  { match: /^netlify\b/i, urls: ["https://www.netlify.com/pricing/"] },
  { match: /^openai\b/i, urls: ["https://openai.com/api/pricing/"] },
  { match: /^anthropic\b/i, urls: ["https://www.anthropic.com/pricing"] },
  { match: /^gemini\b/i, urls: ["https://ai.google.dev/gemini-api/docs/pricing"] },
  { match: /^deepseek\b/i, urls: ["https://api-docs.deepseek.com/quick_start/pricing"] },
  { match: /^groq\b/i, urls: ["https://groq.com/pricing/"] },
  { match: /^upstash\b|^redis\b/i, urls: ["https://upstash.com/pricing"] },
];

export function getDeterministicOfficialUrls(
  entities: ReadonlyArray<string>,
  intent?: Partial<QueryIntent>,
): LlmOfficialUrl[] {
  if (!entities.length) return [];
  const wantsPricingOrLimits = Boolean(intent?.pricing || intent?.limits || intent?.comparison || intent?.api);
  if (!wantsPricingOrLimits) return [];
  const out: LlmOfficialUrl[] = [];
  const seen = new Set<string>();
  for (const entity of entities) {
    const hint = DETERMINISTIC_OFFICIAL_URL_HINTS.find((h) => h.match.test(entity.trim()));
    if (!hint) continue;
    for (const url of hint.urls) {
      const safe = sanitizePublicSearchUrl(url);
      if (!safe) continue;
      const key = safe.replace(/\/+$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ entity, url: safe });
    }
  }
  return out;
}

function buildWave0SystemPrompt(): string {
  return [
    "You are a precision web research planner for a zero-key deep research engine.",
    "Given a user prompt in ANY language (Arabic, French, or English), extract EVERY single product/service/entity mentioned — NEVER drop item #3, #4, or #5 in a numbered list.",
    "Output STRICT JSON ONLY (no prose, no markdown fences, no commentary) matching this exact schema:",
    '{',
    '  "domainContext": "short 2-5 word technical/topic domain to disambiguate homonyms (e.g. serverless cloud databases)",',
    '  "entities": ["Exact Vendor/Product Name 1", "Exact Vendor/Product Name 2"],',
    '  "wave1Queries": [',
    '    { "entity": "Exact Vendor/Product Name 1", "query": "concise English search query with official pricing/limits/2026 terms", "angle": "pricing" },',
    '    { "entity": "Exact Vendor/Product Name 1", "query": "concise English query for recent changes/acquisitions/deprecations/limits 2025 2026", "angle": "changes" }',
    '  ],',
    '  "officialUrls": [',
    '    { "entity": "Exact Vendor/Product Name 1", "url": "https://vendor.com/pricing" }',
    '  ]',
    '}',
    "Rules:",
    "1. Give EVERY entity EXACTLY 2 distinct English search queries (pricing/limits + changes/gotchas) so quotas are 100% equal.",
    "2. Include up to 2 direct canonical official https:// URLs per entity (prioritize /pricing, /limits, /docs/plans). ONLY include URLs you are confident are real vendor domains.",
    "3. Keep queries crisp (5-11 words), English-anchored, and include the domain noun for ambiguous single-word brands (e.g. 'Neon Postgres', NOT bare 'Neon').",
    "4. Maximum 6 entities, maximum 12 wave1Queries, maximum 10 officialUrls.",
  ].join("\n");
}

const DIMENSION_PATTERNS: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: "free tier / free plan quotas", re: /\b(free tier|free plan|free quota|gratis|gratuit)\b|مجاني|مجانية/i },
  { label: "paid tier pricing & base monthly fee", re: /\b(pricing|price|paid|pro plan|base fee|subscription|monthly|tarif|abonnement|payant|prix|co[uû]t)\b|سعر|تسعير|أسعار|اسعار|مدفوع|اشتراك|شهري/i },
  { label: "overage / usage-based / add-on unit rates", re: /\b(overage|per\s+million|per\s+1m|per\s+gb|usage[- ]based|add[- ]?on|extra|d[eé]passement)\b|إضافي|تكلفة|مليون|تجاوز/i },
  { label: "limits / quotas / throughput / storage", re: /\b(limit|limits|quota|quotas|rate limit|storage|bandwidth|rows|read|write|memory|ram|cpu|max|cap|limites?|stockage)\b|حدود|حد|تخزين|قراءة|كتابة|صف|نقل/i },
  { label: "recent changes / dates / updates / acquisitions", re: /\b(recent|latest|update|updates|change|changes|changelog|deprecat|acquisition|acquisitions|2025|2026|2027|nouveau|mise\s+[aà]\s+jour)\b|تحديث|تحديثات|تغيير|تغييرات|استحواذ|مؤخراً|أحدث|2025|2026/i },
  { label: "technical specs / architecture / performance", re: /\b(spec|specs|specification|benchmark|latency|performance|architecture|feature|features|caracteristique)\b|مواصفات|أداء|ميزة|ميزات|تقني|سرعة/i },
  { label: "caveats / traps / hidden costs / downsides", re: /\b(trap|traps|hidden|caveat|gotcha|downside|drawback|cons|pitfall|pause|sleep|inactivity|pi[eè]ge)\b|فخ|فخاخ|مخفي|مخفية|عيوب|إيقاف|قيود/i },
];

/**
 * Generically extracts requested comparison/research dimensions from any user prompt
 * in English, French, or Arabic (100% domain-agnostic, zero brand names).
 */
export function extractRequestedDimensions(query: string): string[] {
  const clean = (query || "").trim();
  if (!clean) return [];
  const matched: string[] = [];
  for (const d of DIMENSION_PATTERNS) {
    if (d.re.test(clean)) {
      matched.push(d.label);
    }
  }
  return matched;
}

function buildWave3AuditorSystemPrompt(): string {
  return [
    "You are a surgical Wave-3 sub-dimension research gap auditor.",
    "Do NOT assume an entity is complete just because 2+ pages were read!",
    "Inspect each entity's compact factInventory (concrete numbers/dates/tables/tier flags) against requestedDimensions.",
    "For example, if free-tier figures were captured while paid/Pro tier pricing, overage unit rates, base subscription fees, maximum limits, or recent dates are absent, treat those exact sub-dimensions as MISSING.",
    "Output STRICT JSON ONLY (no prose, no markdown fences):",
    "{",
    '  "missingFacts": [{ "entity": "Name", "gap": "exact missing sub-dimension (e.g. paid tier monthly fee, overage rate, max limit, recent update date)" }],',
    '  "followUpQueries": [{ "entity": "Name", "query": "laser-focused English search query (5-10 words)" }],',
    '  "officialUrlsToRead": [{ "entity": "Name", "url": "https://vendor.com/docs/limits" }]',
    "}",
    "Rules:",
    "1. Prioritize missing concrete sub-dimensions inside already-read entities AND entities with the lowest numericFigureCount.",
    "2. Emit up to 5 laser-focused English followUpQueries targeting the exact missing numbers/tiers/dates (include words like pricing, overage, billing, limits, specs, or changelog as needed).",
    "3. Prefer high-value unread URLs from discoveredCompanionLinks if they directly answer the gap; include up to 5 officialUrlsToRead NOT already in alreadyReadUrls.",
    "4. Keep brand names context-safe (include domainContext noun for ambiguous single-word names).",
  ].join("\n");
}

async function runWithTimeoutAndAbort<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    throw new Error("Aborted");
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    const entries: Promise<T>[] = [
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("LLM planner timeout")), timeoutMs);
      }),
    ];
    if (signal) {
      entries.push(
        new Promise<T>((_, reject) => {
          onAbort = () => reject(new Error("Aborted"));
          signal.addEventListener("abort", onAbort, { once: true });
        }),
      );
    }
    return await Promise.race(entries);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
}

export function buildFallbackResearchPlan(basePlan: QueryPlan): LlmResearchPlan {
  const entities = basePlan.entities;
  const wave1Queries: LlmPlannedQuery[] = [];
  const used = new Set<string>();

  if (entities.length >= 2) {
    const perEntity = 2;
    const maxTotal = Math.max(8, entities.length * perEntity + 2);
    // Round-robin assignment so Entity #1, #2, #3, #4 all get equal queries first
    for (const q of basePlan.subQueries) {
      const matched = entities.find((e) => q.toLowerCase().includes(e.toLowerCase().split(/\s+/)[0] ?? e.toLowerCase())) ?? "";
      const key = q.toLowerCase();
      if (!used.has(key)) {
        used.add(key);
        wave1Queries.push({ entity: matched, query: q });
      }
    }
    return {
      domainContext: "",
      entities,
      wave1Queries: normalizeWave1Queries(wave1Queries, entities, basePlan.intent, perEntity, maxTotal),
      officialUrls: getDeterministicOfficialUrls(entities, basePlan.intent),
      usedLlm: false,
    };
  }

  for (const q of basePlan.subQueries) {
    const key = q.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      wave1Queries.push({ entity: entities[0] ?? "", query: q });
    }
  }
  return {
    domainContext: "",
    entities,
    wave1Queries,
    officialUrls: getDeterministicOfficialUrls(entities, basePlan.intent),
    usedLlm: false,
  };
}

/**
 * Wave-0 LLM Research Planner with strict 12s timeout + AbortSignal and
 * bulletproof deterministic fallback.
 */
export async function planResearchWithLlm(
  rawUserPrompt: string,
  caller: LlmJsonCaller | undefined,
  options: {
    tier?: "quick" | "balanced" | "deep";
    timeoutMs?: number;
    signal?: AbortSignal;
    onLanguage?: (lang: QueryLanguage) => void;
  } = {},
): Promise<LlmResearchPlan & { basePlan: QueryPlan }> {
  const tier = options.tier ?? "deep";
  const basePlan = buildDeterministicQueryPlan(rawUserPrompt, tier);
  options.onLanguage?.(basePlan.language);

  const fallback = buildFallbackResearchPlan(basePlan);
  if (tier !== "deep" || !caller || !rawUserPrompt.trim() || options.signal?.aborted) {
    return { ...fallback, basePlan };
  }

  const timeoutMs = Math.max(1_000, options.timeoutMs ?? LLM_PLANNER_TIMEOUT_MS);
  const promptSnippet = rawUserPrompt.trim().slice(0, 1_800);
  const userPrompt = [
    `Current year: ${new Date().getUTCFullYear()}.`,
    basePlan.entities.length > 0
      ? `Regex hint entities (verify & add any missed ones!): ${basePlan.entities.join(", ")}`
      : "",
    `User research prompt:\n${promptSnippet}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const rawReply = await runWithTimeoutAndAbort(
      caller({
        systemPrompt: buildWave0SystemPrompt(),
        userPrompt,
        temperature: LLM_PLANNER_TEMPERATURE,
        maxTokens: LLM_PLANNER_MAX_TOKENS,
        timeoutMs,
        signal: controller.signal,
      }),
      timeoutMs,
      options.signal,
    );

    const parsed = extractJsonObjectFromText(rawReply);
    if (!parsed) {
      return { ...fallback, basePlan };
    }

    const domainContext = normalizeLabel(parsed.domainContext, 90);
    const rawEntities = Array.isArray(parsed.entities)
      ? parsed.entities.map((e) => normalizeLabel(e, 64)).filter(Boolean)
      : [];
    // Merge LLM entities with regex hints only when LLM returned none
    const entities =
      rawEntities.length > 0
        ? dedupeStringsCaseInsensitive(rawEntities, 6)
        : fallback.entities;

    const maxPerEntity = entities.length >= 4 ? 2 : 3;
    const maxTotalQueries = Math.max(8, Math.min(12, Math.max(entities.length, 1) * maxPerEntity));
    const wave1Queries = normalizeWave1Queries(
      parsed.wave1Queries,
      entities,
      basePlan.intent,
      maxPerEntity,
      maxTotalQueries,
    );

    // Combine LLM official URLs first with deterministic hints (never lose known /pricing pages)
    const llmUrls = sanitizeOfficialUrls(parsed.officialUrls, entities, 10);
    const hintUrls = getDeterministicOfficialUrls(entities, basePlan.intent);
    const seenUrls = new Set(llmUrls.map((u) => u.url.replace(/\/+$/, "").toLowerCase()));
    const officialUrls: LlmOfficialUrl[] = [...llmUrls];
    for (const h of hintUrls) {
      const k = h.url.replace(/\/+$/, "").toLowerCase();
      if (!seenUrls.has(k) && officialUrls.length < 12) {
        seenUrls.add(k);
        officialUrls.push(h);
      }
    }

    if (wave1Queries.length === 0) {
      return { ...fallback, basePlan };
    }

    return {
      domainContext,
      entities,
      wave1Queries,
      officialUrls,
      usedLlm: true,
      basePlan: {
        ...basePlan,
        entities: entities.length > 0 ? entities : basePlan.entities,
        subQueries: wave1Queries.map((w) => w.query),
        plannerUsedLlm: true,
      },
    };
  } catch {
    return { ...fallback, basePlan };
  } finally {
    controller.abort();
    options.signal?.removeEventListener("abort", onParentAbort);
  }
}

/**
 * Wave-3 LLM Gap Auditor: inspects per-entity evidence summaries after Wave 2
 * and proposes surgical verification queries + unread official URLs.
 * Silently degrades to `{ usedLlm: false }` on any timeout, abort, or JSON error.
 */
export async function auditEvidenceWithLlm(params: {
  originalQuery: string;
  domainContext: string;
  entitySummaries: ReadonlyArray<LlmGapAuditInputEntitySummary>;
  deterministicGaps: ReadonlyArray<EvidenceGap>;
  deterministicConflicts: ReadonlyArray<EvidenceConflict>;
  alreadyReadUrls: ReadonlyArray<string>;
  requestedDimensions?: ReadonlyArray<string>;
  discoveredCompanionLinks?: ReadonlyArray<LlmOfficialUrl>;
  caller?: LlmJsonCaller;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<LlmGapAuditResult> {
  const empty: LlmGapAuditResult = {
    missingFacts: [],
    followUpQueries: [],
    officialUrlsToRead: [],
    usedLlm: false,
  };
  if (!params.caller || params.signal?.aborted || params.entitySummaries.length === 0) {
    return empty;
  }

  const timeoutMs = Math.max(1_000, params.timeoutMs ?? LLM_PLANNER_TIMEOUT_MS);
  const readSet = new Set(params.alreadyReadUrls.map((u) => u.replace(/\/+$/, "").toLowerCase()));
  const requestedDimensions =
    params.requestedDimensions && params.requestedDimensions.length > 0
      ? [...params.requestedDimensions]
      : extractRequestedDimensions(params.originalQuery);

  const perEntityPreviewCap = Math.max(
    180,
    Math.min(360, Math.floor(1_400 / Math.max(1, params.entitySummaries.length))),
  );

  const companionLinks = (params.discoveredCompanionLinks ?? [])
    .filter((l) => !readSet.has(l.url.replace(/\/+$/, "").toLowerCase()))
    .slice(0, 6);

  const digestPayload = {
    prompt: params.originalQuery.slice(0, 500),
    domainContext: params.domainContext || undefined,
    requestedDimensions: requestedDimensions.length > 0 ? requestedDimensions : undefined,
    factInventory: params.entitySummaries.map((s) => {
      const preview = (s.factPreview || s.excerptSample || "").slice(0, perEntityPreviewCap);
      const signals: string[] = [];
      if (typeof s.hasTable === "boolean") signals.push(s.hasTable ? "table:yes" : "table:no");
      if (typeof s.hasFreeTierTerms === "boolean") signals.push(s.hasFreeTierTerms ? "free:yes" : "free:no");
      if (typeof s.hasPaidOrTierTerms === "boolean") signals.push(s.hasPaidOrTierTerms ? "paid/pro:yes" : "paid/pro:no");
      if (typeof s.hasOverageOrAddonTerms === "boolean") signals.push(s.hasOverageOrAddonTerms ? "overage:yes" : "overage:no");
      if (typeof s.hasBaseFeeOrSubscription === "boolean") signals.push(s.hasBaseFeeOrSubscription ? "baseFee:yes" : "baseFee:no");
      return {
        entity: s.entity,
        sources: s.candidateCount,
        deepRead: s.deepReadCount,
        numericFigures: s.numericFigureCount,
        hasFreshDate: s.hasFreshDate,
        ...(signals.length > 0 ? { flags: signals.join(",") } : {}),
        ...(s.metricSamples && s.metricSamples.length > 0 ? { metrics: s.metricSamples.slice(0, 8) } : {}),
        ...(s.dateSamples && s.dateSamples.length > 0 ? { dates: s.dateSamples.slice(0, 4) } : {}),
        ...(preview ? { sample: preview } : {}),
      };
    }),
    ...(companionLinks.length > 0 ? { discoveredCompanionLinks: companionLinks } : {}),
    detectedGaps: params.deterministicGaps.slice(0, 8),
    detectedConflicts: params.deterministicConflicts.slice(0, 6).map((c) => ({
      entity: c.entity,
      type: c.metricType,
      summary: c.summary,
    })),
    alreadyReadUrls: params.alreadyReadUrls.slice(0, 20),
  };

  let serializedDigest = JSON.stringify(digestPayload);
  // Keep compact (~2,200–2,800 chars soft cap) so lightweight models respond fast within timeout
  if (serializedDigest.length > 2_800) {
    serializedDigest = JSON.stringify({
      ...digestPayload,
      factInventory: digestPayload.factInventory.map((item) => ({
        ...item,
        sample: item.sample ? item.sample.slice(0, 140) : undefined,
      })),
      alreadyReadUrls: params.alreadyReadUrls.slice(0, 12),
    });
  }

  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  params.signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const rawReply = await runWithTimeoutAndAbort(
      params.caller({
        systemPrompt: buildWave3AuditorSystemPrompt(),
        userPrompt: serializedDigest,
        temperature: LLM_PLANNER_TEMPERATURE,
        maxTokens: LLM_AUDITOR_MAX_TOKENS,
        timeoutMs,
        signal: controller.signal,
      }),
      timeoutMs,
      params.signal,
    );

    const parsed = extractJsonObjectFromText(rawReply);
    if (!parsed) return empty;

    const missingFacts: Array<{ entity: string; gap: string }> = [];
    if (Array.isArray(parsed.missingFacts)) {
      for (const item of parsed.missingFacts.slice(0, 8)) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        const entity = normalizeLabel(rec.entity, 64);
        const gap = normalizeLabel(rec.gap, 160);
        if (gap) missingFacts.push({ entity, gap });
      }
    }

    const followUpQueries: Array<{ entity: string; query: string }> = [];
    const seenQ = new Set<string>();
    if (Array.isArray(parsed.followUpQueries)) {
      for (const item of parsed.followUpQueries) {
        if (followUpQueries.length >= 5) break;
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        const entity = normalizeLabel(rec.entity, 64);
        const query = normalizeLabel(rec.query, 140);
        if (!query) continue;
        const key = query.toLowerCase();
        if (seenQ.has(key)) continue;
        seenQ.add(key);
        followUpQueries.push({ entity, query });
      }
    }

    const candidateUrls = sanitizeOfficialUrls(
      parsed.officialUrlsToRead,
      params.entitySummaries.map((s) => s.entity),
      8,
    ).filter((u) => !readSet.has(u.url.replace(/\/+$/, "").toLowerCase()));

    if (followUpQueries.length === 0 && candidateUrls.length === 0) {
      return empty;
    }

    return {
      missingFacts,
      followUpQueries,
      officialUrlsToRead: candidateUrls.slice(0, 5),
      usedLlm: true,
    };
  } catch {
    return empty;
  } finally {
    controller.abort();
    params.signal?.removeEventListener("abort", onParentAbort);
  }
}
