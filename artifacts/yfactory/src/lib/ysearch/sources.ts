/**
 * YSearch Deep Research Engine v3 — 3-Wave Iterative Orchestrator.
 *
 * 100% Zero-Key, Zero-Server, generous 90s Deep budget (15s snappy Web mode):
 *   - Wave 1 — Broad Multi-Angle Discovery (6–8 queries, staggered waves, up to 45–50 deduplicated sources)
 *   - Wave 2 — Deep Structured Reading (up to 12 pages in batches of 3, date extraction, Jina SPA rescue, immediate HTML discard)
 *   - Wave 3 — Deterministic Gap & Contradiction Audit + Multi-Hop Verification (+2–4 queries, +3–5 pages)
 *
 * Respects `AbortSignal` (Stop button) cleanly through every wave and supports
 * conversation-scoped Research Memory so follow-up turns skip redundant downloads.
 */

import {
  countNumericPricingEvidence,
  DEEP_READ_MIN_SUCCESS_CHARS,
  deepReadPages,
  extractCompactFactPreview,
  selectBackfillTargets,
  selectDeepReadTargets,
  type DeepReadPageResult,
} from "./deepReader";
import { auditEvidenceDossier, type EvidenceConflict } from "./evidenceAudit";
import {
  auditEvidenceWithLlm,
  extractRequestedDimensions,
  LLM_PLANNER_TIMEOUT_MS,
  planResearchWithLlm,
  type LlmGapAuditInputEntitySummary,
  type LlmJsonCaller,
  type LlmOfficialUrl,
} from "./llmResearchPlanner";
import type { YSearchPageContent } from "./pageReader";
import {
  extractCleanSearchQuery,
  planQueriesWithOptionalLlm,
  type QueryLanguage,
} from "./queryPlanner";
import {
  DISCOVERY_WAVE_CONCURRENCY,
  DISCOVERY_WAVE_SPACING_MS,
  discoverSources,
  matchEntitiesInCandidate,
  normalizeCanonicalUrl,
  rankAndDiversifyCandidates,
  WIKIPEDIA_MAX_QUERIES_DEEP,
  type DiscoveryCandidate,
  type DiscoveryDiagnostic,
  type DiscoverySourceId,
} from "./sourceDiscovery";
import { extractSearchDomain, sanitizePublicSearchUrl } from "./nativeSearchFetch";
import {
  loadYSearchPreferences,
  type YSearchByokSourceId,
  type YSearchFreeSourceId,
} from "./ysearchConfig";

export type YSearchSourceId = DiscoverySourceId | YSearchFreeSourceId | YSearchByokSourceId;
export type YSearchMode = "auto" | "web" | "deep" | "academic" | "code";

export type YSearchWaveStats = {
  wave1Sources: number;
  wave2Pages: number;
  wave3Queries: number;
  wave3Pages: number;
  conflictsFound: number;
  totalScannedSources: number;
  totalDeepReadPages: number;
  reusedMemoryPages: number;
  plannerUsedLlm?: boolean;
  auditorUsedLlm?: boolean;
  officialUrlsSeeded?: number;
};

export type YSearchResult = {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: YSearchSourceId;
  publishedAt?: string;
  publishedDate?: string;
  updatedDate?: string;
  isOfficial?: boolean;
  score?: number;
};

export type YSearchSourceDiagnostic = DiscoveryDiagnostic;

export type YSearchResponse = {
  query: string;
  mode: YSearchMode;
  results: YSearchResult[];
  pages: YSearchPageContent[];
  diagnostics: YSearchSourceDiagnostic[];
  totalLatencyMs: number;
  language?: QueryLanguage;
  domainContext?: string;
  entities?: string[];
  plannedQueries?: string[];
  round2Triggered?: boolean;
  totalScannedSources?: number;
  conflicts?: EvidenceConflict[];
  waveStats?: YSearchWaveStats;
  priorMemorySummary?: string;
};

export type PriorCachedPage = {
  url: string;
  domain: string;
  title: string;
  evidenceText: string;
  publishedDate?: string;
  updatedDate?: string;
  isOfficial?: boolean;
};

export type RunMultiSourceSearchOptions = {
  mode?: YSearchMode;
  maxResults?: number;
  enabledFreeSources?: ReadonlyArray<YSearchFreeSourceId>;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
  /** Legacy optional query-only LLM hook. */
  llmPlanner?: (query: string, entities: string[]) => Promise<string[]>;
  /** Batch 14.1: compact non-streaming JSON caller powered by the user's active chat model. */
  llmJsonCaller?: LlmJsonCaller;
  /** Previously verified URLs/passages from earlier turns in the same conversation. */
  priorCachedPages?: ReadonlyArray<PriorCachedPage>;
  priorMemorySummary?: string;
};

export const DEEP_RESEARCH_BUDGET_MS = 120_000;
export const WEB_SEARCH_BUDGET_MS = 15_000;
const DEEP_WAVE1_MAX_SOURCES = 48;
const DEEP_FINAL_MAX_SOURCES = 50;
const DEEP_WAVE2_MAX_PAGES = 16;
const DEEP_WAVE3_MAX_PAGES = 6;
const DEEP_TOTAL_EVIDENCE_BUDGET = 34_000;
const DEEP_WAVE2_BUDGET_CHARS = 26_000;
const DEEP_WAVE3_BUDGET_CHARS = 14_000;
const DEEP_BACKFILL_MAX_PER_ENTITY = 2;
const WAVE3_MIN_REMAINING_MS = 10_000;
const PAGE_READ_TIMEOUT_MS = 12_000;

export function normalizeUrlForDedup(rawUrl: string): string {
  return normalizeCanonicalUrl(rawUrl);
}

function toPageContent(p: DeepReadPageResult): YSearchPageContent {
  return {
    url: p.url,
    domain: p.domain,
    title: p.title,
    byline: null,
    excerpt: p.passages[0]?.text.slice(0, 260) ?? "",
    markdown: p.evidenceText,
    charCount: p.evidenceText.length,
    fetchedAt: p.fetchedAt,
    ...(p.publishedDate ? { publishedDate: p.publishedDate } : {}),
    ...(p.updatedDate ? { updatedDate: p.updatedDate } : {}),
    isOfficial: Boolean(p.isOfficial),
  };
}

function toYSearchResult(c: DiscoveryCandidate): YSearchResult {
  return {
    title: c.title,
    url: c.url,
    domain: c.domain,
    snippet: c.snippet,
    source: c.source,
    ...(c.publishedAt ? { publishedAt: c.publishedAt } : {}),
    ...(c.publishedDate ? { publishedDate: c.publishedDate } : {}),
    ...(c.updatedDate ? { updatedDate: c.updatedDate } : {}),
    isOfficial: Boolean(c.isOfficial),
    ...(typeof c.score === "number" ? { score: c.score } : {}),
  };
}

function createLinkedAbortController(
  parent: AbortSignal | undefined,
  timeoutMs: number,
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const safeTimeout = Math.max(500, timeoutMs);
  const timer = setTimeout(() => controller.abort(), safeTimeout);
  const onParentAbort = () => controller.abort();
  if (parent) {
    if (parent.aborted) {
      controller.abort();
    } else {
      parent.addEventListener("abort", onParentAbort, { once: true });
    }
  }
  return {
    controller,
    cleanup: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", onParentAbort);
    },
  };
}

function officialUrlsToCandidates(
  officialUrls: ReadonlyArray<LlmOfficialUrl>,
): DiscoveryCandidate[] {
  const out: DiscoveryCandidate[] = [];
  const seen = new Set<string>();
  for (const entry of officialUrls) {
    const safeUrl = sanitizePublicSearchUrl(entry.url);
    if (!safeUrl) continue;
    const key = normalizeCanonicalUrl(safeUrl);
    if (seen.has(key)) continue;
    seen.add(key);
    const domain = extractSearchDomain(safeUrl);
    const label = entry.entity || domain;
    const isPricingOrLimits = /\/(pricing|price|plans|limits|quotas|rate-?limits|billing)(\/|$|\?|#)/i.test(safeUrl);
    out.push({
      title: `${label}${isPricingOrLimits ? " — Official Pricing & Limits" : " — Official Documentation"}`,
      url: safeUrl,
      domain,
      snippet: `Direct official vendor page for ${label}.`,
      source: "duckduckgo",
      isOfficial: true,
      score: isPricingOrLimits ? 1.95 : 1.75,
      matchedEntities: entry.entity ? [entry.entity] : [],
    });
  }
  return out;
}

function mergeSeededOfficialCandidates(
  target: DiscoveryCandidate[],
  seeded: ReadonlyArray<DiscoveryCandidate>,
): number {
  const existingIdxByKey = new Map<string, number>();
  target.forEach((c, i) => existingIdxByKey.set(normalizeCanonicalUrl(c.url), i));
  let addedOrPromoted = 0;
  for (const s of seeded) {
    const key = normalizeCanonicalUrl(s.url);
    const idx = existingIdxByKey.get(key);
    if (idx !== undefined) {
      const prev = target[idx]!;
      target[idx] = {
        ...prev,
        isOfficial: true,
        score: Math.max(prev.score ?? 0, s.score ?? 1.75),
        matchedEntities: Array.from(
          new Set([...(prev.matchedEntities ?? []), ...(s.matchedEntities ?? [])]),
        ),
      };
      addedOrPromoted += 1;
    } else {
      target.unshift(s);
      existingIdxByKey.set(key, 0);
      addedOrPromoted += 1;
    }
  }
  return addedOrPromoted;
}

/**
 * Runs YSearch Deep Research Engine v4 (Batch 14.1 — 100% Zero-Key, Zero-Server):
 *   - `web` / `quick`: fast 15s budget multi-source search (up to 8 results)
 *   - `auto` / `academic` / `code`: balanced search (up to 10 results)
 *   - `deep`: generous 120s budget 2-Stage LLM-Guided Deep Research Loop:
 *       Wave 0: LLM Research Planner (domainContext, full entities, balanced queries, official /pricing URLs)
 *       Wave 1: 6–12 equal per-entity queries -> up to 48 deduplicated, anti-homonym filtered sources
 *       Wave 2: Direct official /pricing & /limits + up to 16 deep-read pages (equal round-robin per entity)
 *       Wave 3: LLM Gap Auditor + deterministic conflict ledger -> surgical follow-up queries & missing official pages
 */
export async function runMultiSourceSearch(
  rawQuery: string,
  options: RunMultiSourceSearchOptions = {},
): Promise<YSearchResponse> {
  const query = extractCleanSearchQuery(rawQuery);
  const mode: YSearchMode = options.mode ?? "auto";
  const isDeep = mode === "deep";
  const overallBudgetMs = isDeep ? DEEP_RESEARCH_BUDGET_MS : WEB_SEARCH_BUDGET_MS;
  const defaultMax = isDeep ? DEEP_FINAL_MAX_SOURCES : 8;
  const maxResults = Math.max(1, Math.min(isDeep ? DEEP_FINAL_MAX_SOURCES : 18, options.maxResults ?? defaultMax));
  const startedAt = Date.now();

  if (!query) {
    return {
      query: "",
      mode,
      results: [],
      pages: [],
      diagnostics: [],
      totalLatencyMs: 0,
    };
  }

  const prefs = loadYSearchPreferences();
  const enabledFreeSources = options.enabledFreeSources ?? prefs.enabledFreeSources;
  const { controller: budgetCtrl, cleanup: budgetCleanup } = createLinkedAbortController(
    options.signal,
    overallBudgetMs,
  );
  const signal = budgetCtrl.signal;
  const remainingBudgetMs = () => Math.max(0, overallBudgetMs - (Date.now() - startedAt));

  // Build lookup of verified prior-turn pages to avoid redundant downloads on follow-ups
  const cachedByKey = new Map<string, PriorCachedPage>();
  for (const cp of options.priorCachedPages ?? []) {
    if (cp?.url && cp.evidenceText) {
      cachedByKey.set(normalizeCanonicalUrl(cp.url), cp);
    }
  }

  try {
    // ==================== WAVE 0: LLM Research Planner (+ Bulletproof Fallback) ====================
    const planTier = isDeep ? "deep" : mode === "web" ? "quick" : "balanced";
    let domainContext = "";
    let seededOfficialUrls: LlmOfficialUrl[] = [];
    let plannerUsedLlm = false;
    let auditorUsedLlm = false;
    let officialUrlsSeeded = 0;

    if (isDeep) {
      options.onStatus?.("Wave 0: Planning balanced per-entity queries & official pricing URLs...");
    }
    const llmPlanned = isDeep
      ? await planResearchWithLlm(query, options.llmJsonCaller, {
          tier: "deep",
          timeoutMs: Math.min(LLM_PLANNER_TIMEOUT_MS, Math.max(3_000, remainingBudgetMs() - 20_000)),
          signal,
        })
      : null;

    const plan = llmPlanned
      ? llmPlanned.basePlan
      : await planQueriesWithOptionalLlm(query, planTier, options.llmPlanner, 4_000);

    if (llmPlanned) {
      domainContext = llmPlanned.domainContext;
      seededOfficialUrls = llmPlanned.officialUrls;
      plannerUsedLlm = llmPlanned.usedLlm;
    }

    const subQueries =
      llmPlanned && llmPlanned.wave1Queries.length > 0
        ? llmPlanned.wave1Queries.map((q) => q.query)
        : plan.subQueries.length > 0
          ? plan.subQueries
          : [query];

    options.onStatus?.(
      isDeep
        ? `Wave 1: Planning ${subQueries.length} balanced queries across ${plan.entities.length || 1} topic(s)${plannerUsedLlm ? " (LLM)" : ""}...`
        : `Planning ${subQueries.length} search quer${subQueries.length === 1 ? "y" : "ies"}...`,
    );

    if (signal.aborted) {
      return {
        query,
        mode,
        results: [],
        pages: [],
        diagnostics: [],
        totalLatencyMs: Date.now() - startedAt,
        language: plan.language,
        ...(domainContext ? { domainContext } : {}),
        entities: plan.entities,
        plannedQueries: subQueries,
        round2Triggered: false,
      };
    }

    // ==================== WAVE 1: Broad Equal-Quota Multi-Angle Discovery ====================
    const discoveryMode =
      isDeep ? "deep" : mode === "academic" ? "academic" : mode === "code" ? "code" : mode === "web" ? "quick" : "balanced";

    const wave1 = await discoverSources({
      queries: subQueries,
      entities: plan.entities,
      intent: plan.intent,
      mode: discoveryMode,
      maxResults: isDeep ? DEEP_WAVE1_MAX_SOURCES : maxResults,
      enabledFreeSources,
      domainContext,
      // 100% Zero-Key: never inject external/paid search API keys
      concurrency: DISCOVERY_WAVE_CONCURRENCY,
      waveSpacingMs: DISCOVERY_WAVE_SPACING_MS,
      maxPerDomain: isDeep ? 3 : 2,
      wikipediaQueryBudget: isDeep ? WIKIPEDIA_MAX_QUERIES_DEEP : 1,
      signal,
    });

    const combinedCandidates: DiscoveryCandidate[] = [...wave1.results];
    const diagnostics: YSearchSourceDiagnostic[] = [...wave1.diagnostics];
    const deepPages: DeepReadPageResult[] = [];
    const executedQueries: string[] = [...subQueries];
    let wikiQueriesRemaining = Math.max(0, WIKIPEDIA_MAX_QUERIES_DEEP - wave1.wikipediaQueriesUsed);
    let round2Triggered = false;
    let wave2Count = 0;
    let wave3QueryCount = 0;
    let wave3PageCount = 0;
    let reusedMemoryPages = 0;
    let conflicts: EvidenceConflict[] = [];

    // Seed direct official /pricing & /limits URLs directly into candidate pool before Wave 2!
    if (isDeep && seededOfficialUrls.length > 0) {
      const seededCandidates = officialUrlsToCandidates(seededOfficialUrls);
      officialUrlsSeeded = mergeSeededOfficialCandidates(combinedCandidates, seededCandidates);
    }

    options.onStatus?.(
      isDeep
        ? `Wave 1: Scanned ${combinedCandidates.length} sources${officialUrlsSeeded > 0 ? ` (+${officialUrlsSeeded} official /pricing pages)` : ""}...`
        : `Found ${combinedCandidates.length} source${combinedCandidates.length === 1 ? "" : "s"}...`,
    );

    // ==================== WAVE 2: Deep Structured Reading (Equal Per-Entity Quotas) ====================
    if (isDeep && combinedCandidates.length > 0 && !signal.aborted && remainingBudgetMs() > 8_000) {
      const readCount = Math.min(DEEP_WAVE2_MAX_PAGES, combinedCandidates.length);
      const topTargets = selectDeepReadTargets(
        combinedCandidates,
        plan.entities,
        readCount,
        domainContext,
      );
      const targetsToFetch: DiscoveryCandidate[] = [];

      // Reuse verified pages cached in conversation Research Memory when fresh & relevant
      for (const target of topTargets) {
        const key = normalizeCanonicalUrl(target.url);
        const cached = cachedByKey.get(key);
        if (cached && cached.evidenceText.length >= 120) {
          reusedMemoryPages += 1;
          deepPages.push({
            url: target.url,
            domain: target.domain,
            title: cached.title || target.title,
            passages: [{ text: cached.evidenceText, score: 1, index: 0 }],
            evidenceText: cached.evidenceText,
            rawCharCount: cached.evidenceText.length,
            fetchedAt: Date.now(),
            transport: "web-fetch",
            ...(cached.publishedDate || target.publishedDate
              ? { publishedDate: cached.publishedDate || target.publishedDate }
              : {}),
            ...(cached.updatedDate || target.updatedDate
              ? { updatedDate: cached.updatedDate || target.updatedDate }
              : {}),
            isOfficial: Boolean(cached.isOfficial ?? target.isOfficial),
          });
        } else {
          targetsToFetch.push(target);
        }
      }

      const attemptedKeys = new Set<string>(
        deepPages.map((p) => normalizeCanonicalUrl(p.url)),
      );
      if (targetsToFetch.length > 0) {
        options.onStatus?.(
          `Wave 2: Deep-reading ${targetsToFetch.length} official & top page${targetsToFetch.length === 1 ? "" : "s"}${reusedMemoryPages > 0 ? ` (+${reusedMemoryPages} from memory)` : ""}...`,
        );
        for (const t of targetsToFetch) {
          attemptedKeys.add(normalizeCanonicalUrl(t.url));
        }
        const readResults = await deepReadPages(targetsToFetch, query, {
          entities: plan.entities,
          primaryMaxPassages: 5,
          secondaryMaxPassages: 3,
          minCleanChars: DEEP_READ_MIN_SUCCESS_CHARS,
          totalBudgetChars: DEEP_WAVE2_BUDGET_CHARS,
          timeoutMs: Math.min(PAGE_READ_TIMEOUT_MS, Math.max(4_000, remainingBudgetMs() - 18_000)),
          concurrency: 3,
          waveSpacingMs: DISCOVERY_WAVE_SPACING_MS,
          signal,
        });
        deepPages.push(...readResults);

        // Automatic Failed-Read Backfill: replace failed/403/timeout/sparse slots with next best URL for the SAME entity
        const succeededKeys = new Set(readResults.map((p) => normalizeCanonicalUrl(p.url)));
        const failedTargets = targetsToFetch.filter(
          (t) => !succeededKeys.has(normalizeCanonicalUrl(t.url)),
        );
        if (failedTargets.length > 0 && !signal.aborted && remainingBudgetMs() > 18_000) {
          const backfillTargets = selectBackfillTargets(
            combinedCandidates,
            failedTargets,
            attemptedKeys,
            plan.entities,
            {
              domainContext,
              maxPerEntity: DEEP_BACKFILL_MAX_PER_ENTITY,
              maxTotal: Math.min(failedTargets.length, Math.max(2, DEEP_WAVE2_MAX_PAGES - deepPages.length)),
            },
          );
          if (backfillTargets.length > 0) {
            options.onStatus?.(
              `Wave 2: Backfilling ${backfillTargets.length} failed read slot${backfillTargets.length === 1 ? "" : "s"} from alternate sources...`,
            );
            for (const bt of backfillTargets) {
              attemptedKeys.add(normalizeCanonicalUrl(bt.url));
            }
            const usedW2Chars = deepPages.reduce((sum, p) => sum + p.evidenceText.length, 0);
            const backfillBudget = Math.max(3_000, DEEP_WAVE2_BUDGET_CHARS - usedW2Chars);
            const backfillResults = await deepReadPages(backfillTargets, query, {
              entities: plan.entities,
              primaryMaxPassages: 5,
              secondaryMaxPassages: 3,
              minCleanChars: DEEP_READ_MIN_SUCCESS_CHARS,
              totalBudgetChars: backfillBudget,
              timeoutMs: Math.min(PAGE_READ_TIMEOUT_MS, Math.max(4_000, remainingBudgetMs() - 16_000)),
              concurrency: 3,
              waveSpacingMs: DISCOVERY_WAVE_SPACING_MS,
              signal,
            });
            deepPages.push(...backfillResults);
          }
        }
      }
      wave2Count = deepPages.length;

      // Backfill extracted publication/update dates & official badges onto candidate objects
      const pageMetaByKey = new Map<string, DeepReadPageResult>();
      for (const p of deepPages) {
        pageMetaByKey.set(normalizeCanonicalUrl(p.url), p);
      }
      for (let i = 0; i < combinedCandidates.length; i += 1) {
        const c = combinedCandidates[i]!;
        const pm = pageMetaByKey.get(normalizeCanonicalUrl(c.url));
        if (pm) {
          combinedCandidates[i] = {
            ...c,
            ...(pm.publishedDate && !c.publishedDate ? { publishedDate: pm.publishedDate } : {}),
            ...(pm.updatedDate && !c.updatedDate ? { updatedDate: pm.updatedDate } : {}),
            isOfficial: Boolean(c.isOfficial || pm.isOfficial),
          };
        }
      }

      // ==================== WAVE 3: Sub-Dimension LLM Gap Auditor + Multi-Hop Verification ====================
      if (!signal.aborted && remainingBudgetMs() >= WAVE3_MIN_REMAINING_MS) {
        const audit = auditEvidenceDossier(
          plan.entities,
          combinedCandidates,
          deepPages,
          plan.intent,
          { maxQueries: 4, originalQuery: query },
        );
        conflicts = audit.conflicts;

        const requestedDimensions = extractRequestedDimensions(query);
        const discoveredCompanionLinks: LlmOfficialUrl[] = [];
        const seenCompanionKeys = new Set<string>();

        // Build compact per-entity Fact Inventory for the Wave-3 LLM Gap Auditor
        const entitySummaries: LlmGapAuditInputEntitySummary[] = plan.entities.map((entity) => {
          const entityCands = combinedCandidates.filter(
            (c) => matchEntitiesInCandidate(c, [entity], domainContext).length > 0,
          );
          const entityPages = deepPages.filter(
            (p) =>
              matchEntitiesInCandidate(
                { title: p.title, url: p.url, domain: p.domain, snippet: p.evidenceText },
                [entity],
                domainContext,
              ).length > 0,
          );
          const numericFigureCount = entityPages.reduce(
            (sum, p) => sum + countNumericPricingEvidence(p.evidenceText),
            0,
          );
          const hasFreshDate = entityPages.some((p) =>
            /\b(2025|2026|2027)\b/.test(`${p.updatedDate ?? ""} ${p.publishedDate ?? ""} ${p.evidenceText}`),
          );
          const combinedEntityText = entityPages.map((p) => p.evidenceText).join("\n\n");
          const fact = extractCompactFactPreview(combinedEntityText, 380);
          const entityDiscoveredLinks: string[] = [];
          for (const p of entityPages) {
            for (const link of p.discoveredLinks ?? []) {
              const lk = normalizeCanonicalUrl(link);
              if (!lk || attemptedKeys.has(lk) || seenCompanionKeys.has(lk)) continue;
              seenCompanionKeys.add(lk);
              entityDiscoveredLinks.push(link);
              if (discoveredCompanionLinks.length < 6) {
                discoveredCompanionLinks.push({ entity, url: link });
              }
            }
          }

          return {
            entity,
            candidateCount: entityCands.length,
            deepReadCount: entityPages.length,
            numericFigureCount,
            hasFreshDate,
            readUrls: entityPages.map((p) => p.url).slice(0, 6),
            excerptSample: entityPages[0]?.evidenceText.slice(0, 220) ?? "",
            factPreview: fact.preview,
            hasTable: fact.hasTable,
            hasFreeTierTerms: fact.hasFreeTierTerms,
            hasPaidOrTierTerms: fact.hasPaidOrTierTerms,
            hasOverageOrAddonTerms: fact.hasOverageOrAddonTerms,
            hasBaseFeeOrSubscription: fact.hasBaseFeeOrSubscription,
            metricSamples: fact.metricSamples,
            dateSamples: fact.dateSamples,
            ...(entityDiscoveredLinks.length > 0 ? { discoveredLinks: entityDiscoveredLinks.slice(0, 2) } : {}),
          };
        });

        let llmAuditQueries: string[] = [];
        let llmAuditOfficialUrls: LlmOfficialUrl[] = [];
        if (options.llmJsonCaller && entitySummaries.length > 0 && remainingBudgetMs() >= 18_000) {
          options.onStatus?.("Wave 3: Auditing per-entity sub-dimension gaps (LLM)...");
          const llmAudit = await auditEvidenceWithLlm({
            originalQuery: query,
            domainContext,
            entitySummaries,
            deterministicGaps: audit.gaps,
            deterministicConflicts: audit.conflicts,
            alreadyReadUrls: deepPages.map((p) => p.url),
            requestedDimensions,
            discoveredCompanionLinks,
            caller: options.llmJsonCaller,
            timeoutMs: Math.min(LLM_PLANNER_TIMEOUT_MS, Math.max(4_000, remainingBudgetMs() - 12_000)),
            signal,
          });
          if (llmAudit.usedLlm) {
            auditorUsedLlm = true;
            llmAuditQueries = llmAudit.followUpQueries.map((q) => q.query);
            llmAuditOfficialUrls = llmAudit.officialUrlsToRead;
          }
        }

        // Fallback: also promote up to 2 high-value unread companion links discovered in Step 1 if still unread
        const w3OfficialUrls: LlmOfficialUrl[] = [...llmAuditOfficialUrls];
        const w3OfficialSeen = new Set(w3OfficialUrls.map((u) => normalizeCanonicalUrl(u.url)));
        for (const cl of discoveredCompanionLinks.slice(0, 2)) {
          const clk = normalizeCanonicalUrl(cl.url);
          if (!w3OfficialSeen.has(clk) && !attemptedKeys.has(clk)) {
            w3OfficialSeen.add(clk);
            w3OfficialUrls.push(cl);
          }
        }

        // Merge LLM surgical queries first (up to 5), then deterministic fallback queries (up to 6 total)
        const mergedWave3Queries: string[] = [];
        const seenW3Q = new Set<string>();
        for (const q of [...llmAuditQueries.slice(0, 5), ...audit.verificationQueries]) {
          const clean = q.replace(/\s+/g, " ").trim();
          if (!clean) continue;
          const k = clean.toLowerCase();
          if (seenW3Q.has(k) || mergedWave3Queries.length >= 6) continue;
          seenW3Q.add(k);
          mergedWave3Queries.push(clean);
        }

        if (mergedWave3Queries.length > 0 || w3OfficialUrls.length > 0) {
          round2Triggered = true;
          wave3QueryCount = mergedWave3Queries.length;
          executedQueries.push(...mergedWave3Queries);
          const wave3BudgetMs = Math.max(6_000, remainingBudgetMs() - 4_000);
          const { controller: w3Ctrl, cleanup: w3Cleanup } = createLinkedAbortController(
            signal,
            wave3BudgetMs,
          );
          try {
            let w3Results: DiscoveryCandidate[] = [];
            if (mergedWave3Queries.length > 0) {
              options.onStatus?.(
                `Wave 3: Closing ${audit.conflicts.length > 0 ? `${audit.conflicts.length} conflict(s) & ` : ""}sub-dimension gaps (${mergedWave3Queries.length} queries${auditorUsedLlm ? ", LLM" : ""})...`,
              );
              const w3Discovery = await discoverSources({
                queries: mergedWave3Queries,
                entities: audit.missingEntities.length > 0 ? audit.missingEntities : plan.entities,
                intent: plan.intent,
                mode: "deep",
                maxResults: 20,
                enabledFreeSources,
                domainContext,
                // Zero-Key strictly; never re-hit Wikipedia if budget spent
                skipWikipedia: wikiQueriesRemaining <= 0,
                wikipediaQueryBudget: wikiQueriesRemaining,
                concurrency: DISCOVERY_WAVE_CONCURRENCY,
                waveSpacingMs: DISCOVERY_WAVE_SPACING_MS,
                maxPerDomain: 3,
                signal: w3Ctrl.signal,
              });
              wikiQueriesRemaining = Math.max(0, wikiQueriesRemaining - w3Discovery.wikipediaQueriesUsed);
              diagnostics.push(...w3Discovery.diagnostics);
              w3Results = [...w3Discovery.results];
              combinedCandidates.push(...w3Discovery.results);
            }

            // Seed any unread official URLs proposed by the Wave-3 LLM Gap Auditor or Step-1 discoveredLinks
            if (w3OfficialUrls.length > 0) {
              const seededW3 = officialUrlsToCandidates(w3OfficialUrls);
              officialUrlsSeeded += mergeSeededOfficialCandidates(combinedCandidates, seededW3);
              w3Results = [...seededW3, ...w3Results];
            }

            // Deep-read up to 6 additional distinct pages from Wave 3 (with automatic failed-read backfill!)
            if (!w3Ctrl.signal.aborted && w3Results.length > 0 && remainingBudgetMs() >= 6_000) {
              const alreadyRead = new Set(deepPages.map((p) => normalizeCanonicalUrl(p.url)));
              const unseenCandidates = w3Results.filter(
                (c) =>
                  !alreadyRead.has(normalizeCanonicalUrl(c.url)) &&
                  !cachedByKey.has(normalizeCanonicalUrl(c.url)),
              );
              const w3TargetCount = Math.min(
                DEEP_WAVE3_MAX_PAGES,
                Math.max(4, 16 - deepPages.length),
                unseenCandidates.length,
              );
              const w3Targets = selectDeepReadTargets(
                unseenCandidates,
                audit.missingEntities.length > 0 ? audit.missingEntities : plan.entities,
                w3TargetCount,
                domainContext,
              );
              if (w3Targets.length > 0) {
                options.onStatus?.(
                  `Wave 3: Deep-reading ${w3Targets.length} gap-closing page${w3Targets.length === 1 ? "" : "s"}...`,
                );
                for (const t of w3Targets) {
                  attemptedKeys.add(normalizeCanonicalUrl(t.url));
                }
                const w3Pages = await deepReadPages(w3Targets, query, {
                  entities: plan.entities,
                  primaryMaxPassages: 4,
                  secondaryMaxPassages: 3,
                  minCleanChars: DEEP_READ_MIN_SUCCESS_CHARS,
                  totalBudgetChars: DEEP_WAVE3_BUDGET_CHARS,
                  timeoutMs: Math.min(PAGE_READ_TIMEOUT_MS, Math.max(4_000, remainingBudgetMs() - 2_000)),
                  concurrency: 3,
                  waveSpacingMs: DISCOVERY_WAVE_SPACING_MS,
                  signal: w3Ctrl.signal,
                });
                const w3All: DeepReadPageResult[] = [...w3Pages];

                // Backfill failed Wave-3 reads if budget allows
                const w3Succeeded = new Set(w3Pages.map((p) => normalizeCanonicalUrl(p.url)));
                const w3Failed = w3Targets.filter(
                  (t) => !w3Succeeded.has(normalizeCanonicalUrl(t.url)),
                );
                if (w3Failed.length > 0 && !w3Ctrl.signal.aborted && remainingBudgetMs() >= 6_000) {
                  const w3Backfill = selectBackfillTargets(
                    combinedCandidates,
                    w3Failed,
                    attemptedKeys,
                    plan.entities,
                    {
                      domainContext,
                      maxPerEntity: 1,
                      maxTotal: Math.min(w3Failed.length, 3),
                    },
                  );
                  if (w3Backfill.length > 0) {
                    const usedW3 = w3All.reduce((sum, p) => sum + p.evidenceText.length, 0);
                    const bfPages = await deepReadPages(w3Backfill, query, {
                      entities: plan.entities,
                      primaryMaxPassages: 4,
                      secondaryMaxPassages: 3,
                      minCleanChars: DEEP_READ_MIN_SUCCESS_CHARS,
                      totalBudgetChars: Math.max(2_500, DEEP_WAVE3_BUDGET_CHARS - usedW3),
                      timeoutMs: Math.min(PAGE_READ_TIMEOUT_MS, Math.max(4_000, remainingBudgetMs() - 2_000)),
                      concurrency: 3,
                      waveSpacingMs: DISCOVERY_WAVE_SPACING_MS,
                      signal: w3Ctrl.signal,
                    });
                    w3All.push(...bfPages);
                  }
                }

                wave3PageCount = w3All.length;
                deepPages.push(...w3All);

                // Merge newly extracted dates & official flags back
                for (const wp of w3All) {
                  const wpKey = normalizeCanonicalUrl(wp.url);
                  const idx = combinedCandidates.findIndex((c) => normalizeCanonicalUrl(c.url) === wpKey);
                  if (idx >= 0) {
                    const prev = combinedCandidates[idx]!;
                    combinedCandidates[idx] = {
                      ...prev,
                      ...(wp.publishedDate && !prev.publishedDate ? { publishedDate: wp.publishedDate } : {}),
                      ...(wp.updatedDate && !prev.updatedDate ? { updatedDate: wp.updatedDate } : {}),
                      isOfficial: Boolean(prev.isOfficial || wp.isOfficial),
                    };
                  }
                }
              }
            }

            // Re-run contradiction detection on combined Wave 2 + Wave 3 evidence
            if (deepPages.length >= 2) {
              const finalAudit = auditEvidenceDossier(
                plan.entities,
                combinedCandidates,
                deepPages,
                plan.intent,
                { maxQueries: 2, originalQuery: query },
              );
              conflicts = finalAudit.conflicts;
            }
          } catch {
            // Wave 3 is best-effort; preserve all Wave 1 & Wave 2 evidence cleanly
          } finally {
            w3Cleanup();
          }
        }
      }
    }

    // Safety net: if Deep fan-out returned < 4 sources, run quick discovery fallback
    if (isDeep && combinedCandidates.length < 4 && !signal.aborted && remainingBudgetMs() >= 6_000) {
      const safetyQueries = Array.from(
        new Set(
          [
            query,
            ...plan.entities
              .slice(0, 4)
              .map((ent) => `${ent} ${plan.intent.pricing ? "pricing limits" : "official docs"}`),
          ]
            .map((q) => q.trim())
            .filter(Boolean),
        ),
      ).slice(0, 4);
      if (safetyQueries.length > 0) {
        executedQueries.push(...safetyQueries);
        options.onStatus?.("Running web search fallback...");
        const { controller: fbCtrl, cleanup: fbCleanup } = createLinkedAbortController(
          signal,
          Math.min(10_000, remainingBudgetMs()),
        );
        try {
          const fallbackRes = await discoverSources({
            queries: safetyQueries,
            entities: plan.entities,
            intent: plan.intent,
            mode: "quick",
            maxResults: 12,
            enabledFreeSources,
            domainContext,
            skipWikipedia: wikiQueriesRemaining <= 0,
            concurrency: DISCOVERY_WAVE_CONCURRENCY,
            waveSpacingMs: DISCOVERY_WAVE_SPACING_MS,
            signal: fbCtrl.signal,
          });
          diagnostics.push(...fallbackRes.diagnostics);
          combinedCandidates.push(...fallbackRes.results);
        } catch {
          // Best-effort safety net
        } finally {
          fbCleanup();
        }
      }
    }

    // Final canonical merge, authority ranking, anti-homonym filter, and STRICT equal per-entity quota
    const finalCandidates = rankAndDiversifyCandidates(combinedCandidates, {
      entities: plan.entities,
      intent: plan.intent,
      maxResults,
      maxPerDomain: isDeep ? 3 : 2,
      dropZeroRelevanceWhenEntitiesPresent: isDeep,
      domainContext,
    });
    const finalResults = finalCandidates.map(toYSearchResult);

    // Align deep-read pages cleanly with equal per-entity balance (~34k evidence dossier budget),
    // prioritizing official pages and high-numeric/date-density passages that close sub-dimension gaps.
    const seenPageKeys = new Set<string>();
    const uniqueDeepPages: DeepReadPageResult[] = [];
    for (const dp of deepPages) {
      const key = normalizeCanonicalUrl(dp.url);
      if (seenPageKeys.has(key)) continue;
      seenPageKeys.add(key);
      uniqueDeepPages.push(dp);
    }

    const scorePagePriority = (p: DeepReadPageResult): number => {
      const nums = countNumericPricingEvidence(p.evidenceText);
      const hasFresh = /\b(2025|2026|2027)\b/.test(`${p.updatedDate ?? ""} ${p.publishedDate ?? ""} ${p.evidenceText}`);
      const hasTable = p.evidenceText.includes("|");
      return (p.isOfficial ? 10 : 0) + Math.min(8, nums * 0.6) + (hasFresh ? 2 : 0) + (hasTable ? 3 : 0);
    };

    const orderedDeepPages: DeepReadPageResult[] = [];
    if (plan.entities.length >= 2) {
      const pickedUrls = new Set<string>();
      const buckets = plan.entities.map((entity) =>
        uniqueDeepPages
          .filter(
            (p) =>
              matchEntitiesInCandidate(
                { title: p.title, url: p.url, domain: p.domain, snippet: p.evidenceText },
                [entity],
                domainContext,
              ).length > 0,
          )
          .sort((a, b) => scorePagePriority(b) - scorePagePriority(a)),
      );
      const maxLen = Math.max(0, ...buckets.map((b) => b.length));
      for (let round = 0; round < maxLen; round += 1) {
        for (const bucket of buckets) {
          const cand = bucket[round];
          if (!cand) continue;
          const k = normalizeCanonicalUrl(cand.url);
          if (pickedUrls.has(k)) continue;
          pickedUrls.add(k);
          orderedDeepPages.push(cand);
        }
      }
      for (const p of uniqueDeepPages) {
        const k = normalizeCanonicalUrl(p.url);
        if (!pickedUrls.has(k)) orderedDeepPages.push(p);
      }
    } else {
      orderedDeepPages.push(
        ...uniqueDeepPages.sort((a, b) => scorePagePriority(b) - scorePagePriority(a)),
      );
    }

    const finalPages: YSearchPageContent[] = [];
    let evidenceChars = 0;
    for (const dp of orderedDeepPages) {
      if (evidenceChars >= DEEP_TOTAL_EVIDENCE_BUDGET) break;
      const pc = toPageContent(dp);
      const remaining = DEEP_TOTAL_EVIDENCE_BUDGET - evidenceChars;
      if (pc.markdown.length > remaining && remaining >= 400) {
        pc.markdown = `${pc.markdown.slice(0, remaining).trimEnd()}…`;
        pc.charCount = pc.markdown.length;
      }
      if (pc.markdown.length <= remaining) {
        finalPages.push(pc);
        evidenceChars += pc.markdown.length;
      }
    }

    if (isDeep && finalResults.length > 0 && !signal.aborted) {
      options.onStatus?.(
        `Writing cited report from ${finalResults.length} sources (${finalPages.length} deep-read)...`,
      );
    }

    const waveStats: YSearchWaveStats = {
      wave1Sources: wave1.results.length,
      wave2Pages: wave2Count,
      wave3Queries: wave3QueryCount,
      wave3Pages: wave3PageCount,
      conflictsFound: conflicts.length,
      totalScannedSources: finalResults.length,
      totalDeepReadPages: finalPages.length,
      reusedMemoryPages,
      plannerUsedLlm,
      auditorUsedLlm,
      officialUrlsSeeded,
    };

    return {
      query,
      mode,
      results: finalResults,
      pages: finalPages,
      diagnostics,
      totalLatencyMs: Date.now() - startedAt,
      language: plan.language,
      ...(domainContext ? { domainContext } : {}),
      entities: plan.entities,
      plannedQueries: Array.from(new Set(executedQueries)),
      round2Triggered,
      totalScannedSources: finalResults.length,
      conflicts,
      waveStats,
      ...(options.priorMemorySummary ? { priorMemorySummary: options.priorMemorySummary } : {}),
    };
  } finally {
    budgetCleanup();
  }
}
