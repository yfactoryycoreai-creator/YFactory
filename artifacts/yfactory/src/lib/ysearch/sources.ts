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
  deepReadPages,
  selectDeepReadTargets,
  type DeepReadPageResult,
} from "./deepReader";
import { auditEvidenceDossier, type EvidenceConflict } from "./evidenceAudit";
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
  normalizeCanonicalUrl,
  rankAndDiversifyCandidates,
  WIKIPEDIA_MAX_QUERIES_DEEP,
  type DiscoveryCandidate,
  type DiscoveryDiagnostic,
  type DiscoverySourceId,
} from "./sourceDiscovery";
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
  llmPlanner?: (query: string, entities: string[]) => Promise<string[]>;
  /** Previously verified URLs/passages from earlier turns in the same conversation. */
  priorCachedPages?: ReadonlyArray<PriorCachedPage>;
  priorMemorySummary?: string;
};

export const DEEP_RESEARCH_BUDGET_MS = 90_000;
export const WEB_SEARCH_BUDGET_MS = 15_000;
const DEEP_WAVE1_MAX_SOURCES = 45;
const DEEP_FINAL_MAX_SOURCES = 50;
const DEEP_WAVE2_MAX_PAGES = 12;
const DEEP_WAVE3_MAX_PAGES = 5;
const DEEP_TOTAL_EVIDENCE_BUDGET = 26_000;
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

/**
 * Runs YSearch Deep Research Engine v3 (100% Zero-Key, Zero-Server):
 *   - `web` / `quick`: fast 15s budget multi-source search (up to 8 results)
 *   - `auto` / `academic` / `code`: balanced search (up to 10 results)
 *   - `deep`: generous 90s budget 3-Wave iterative research:
 *       Wave 1: 6–8 multi-angle queries -> 25–45 deduplicated sources
 *       Wave 2: up to 12 deep-read pages in batches of 3 (date extraction + Jina rescue + RAM cleanup)
 *       Wave 3: gap & contradiction audit -> 2–4 verification queries + 3–5 extra pages (up to 12–16 total)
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
    // Stage 0: Smart deterministic query fan-out (6–8 queries in Deep mode)
    const planTier = isDeep ? "deep" : mode === "web" ? "quick" : "balanced";
    const plan = await planQueriesWithOptionalLlm(query, planTier, options.llmPlanner, 4_000);
    const subQueries = plan.subQueries.length > 0 ? plan.subQueries : [query];
    options.onStatus?.(
      isDeep
        ? `Wave 1: Planning ${subQueries.length} investigative queries...`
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
        entities: plan.entities,
        plannedQueries: subQueries,
        round2Triggered: false,
      };
    }

    // ==================== WAVE 1: Broad Multi-Angle Discovery ====================
    const discoveryMode =
      isDeep ? "deep" : mode === "academic" ? "academic" : mode === "code" ? "code" : mode === "web" ? "quick" : "balanced";

    const wave1 = await discoverSources({
      queries: subQueries,
      entities: plan.entities,
      intent: plan.intent,
      mode: discoveryMode,
      maxResults: isDeep ? DEEP_WAVE1_MAX_SOURCES : maxResults,
      enabledFreeSources,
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

    options.onStatus?.(
      isDeep
        ? `Wave 1: Scanned ${combinedCandidates.length} sources...`
        : `Found ${combinedCandidates.length} source${combinedCandidates.length === 1 ? "" : "s"}...`,
    );

    // ==================== WAVE 2: Deep Structured Reading ====================
    if (isDeep && combinedCandidates.length > 0 && !signal.aborted && remainingBudgetMs() > 8_000) {
      const readCount = Math.min(DEEP_WAVE2_MAX_PAGES, combinedCandidates.length);
      const topTargets = selectDeepReadTargets(combinedCandidates, plan.entities, readCount);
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

      if (targetsToFetch.length > 0) {
        options.onStatus?.(
          `Wave 2: Deep-reading ${targetsToFetch.length} page${targetsToFetch.length === 1 ? "" : "s"}${reusedMemoryPages > 0 ? ` (+${reusedMemoryPages} from memory)` : ""}...`,
        );
        const readResults = await deepReadPages(targetsToFetch, query, {
          entities: plan.entities,
          maxPassagesPerPage: 3,
          totalBudgetChars: 20_000,
          timeoutMs: Math.min(PAGE_READ_TIMEOUT_MS, Math.max(4_000, remainingBudgetMs() - 12_000)),
          concurrency: 3,
          waveSpacingMs: DISCOVERY_WAVE_SPACING_MS,
          signal,
        });
        deepPages.push(...readResults);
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

      // ==================== WAVE 3: Multi-Hop Gap & Contradiction Verification ====================
      if (!signal.aborted && remainingBudgetMs() >= WAVE3_MIN_REMAINING_MS) {
        const audit = auditEvidenceDossier(
          plan.entities,
          combinedCandidates,
          deepPages,
          plan.intent,
          { maxQueries: 4, originalQuery: query },
        );
        conflicts = audit.conflicts;

        if (audit.verificationQueries.length > 0) {
          round2Triggered = true;
          wave3QueryCount = audit.verificationQueries.length;
          executedQueries.push(...audit.verificationQueries);
          const wave3BudgetMs = Math.max(6_000, remainingBudgetMs() - 4_000);
          const { controller: w3Ctrl, cleanup: w3Cleanup } = createLinkedAbortController(
            signal,
            wave3BudgetMs,
          );
          try {
            options.onStatus?.(
              `Wave 3: Verifying ${audit.conflicts.length > 0 ? `${audit.conflicts.length} conflict(s) & ` : ""}gaps (${audit.verificationQueries.length} queries)...`,
            );
            const w3Discovery = await discoverSources({
              queries: audit.verificationQueries,
              entities: audit.missingEntities.length > 0 ? audit.missingEntities : plan.entities,
              intent: plan.intent,
              mode: "deep",
              maxResults: 18,
              enabledFreeSources,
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
            combinedCandidates.push(...w3Discovery.results);

            // Deep-read 3–5 additional distinct pages from Wave 3 (total deep reads up to 16!)
            if (!w3Ctrl.signal.aborted && w3Discovery.results.length > 0 && remainingBudgetMs() >= 6_000) {
              const alreadyRead = new Set(deepPages.map((p) => normalizeCanonicalUrl(p.url)));
              const unseenCandidates = w3Discovery.results.filter(
                (c) => !alreadyRead.has(normalizeCanonicalUrl(c.url)) && !cachedByKey.has(normalizeCanonicalUrl(c.url)),
              );
              const w3Targets = selectDeepReadTargets(
                unseenCandidates,
                audit.missingEntities.length > 0 ? audit.missingEntities : plan.entities,
                Math.min(DEEP_WAVE3_MAX_PAGES, unseenCandidates.length),
              );
              if (w3Targets.length > 0) {
                options.onStatus?.(
                  `Wave 3: Verifying gaps & conflicts (${w3Targets.length} page${w3Targets.length === 1 ? "" : "s"})...`,
                );
                const w3Pages = await deepReadPages(w3Targets, query, {
                  entities: plan.entities,
                  maxPassagesPerPage: 2,
                  totalBudgetChars: 8_000,
                  timeoutMs: Math.min(PAGE_READ_TIMEOUT_MS, Math.max(4_000, remainingBudgetMs() - 2_000)),
                  concurrency: 3,
                  waveSpacingMs: DISCOVERY_WAVE_SPACING_MS,
                  signal: w3Ctrl.signal,
                });
                wave3PageCount = w3Pages.length;
                deepPages.push(...w3Pages);

                // Merge newly extracted dates & official flags back
                for (const wp of w3Pages) {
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
              .slice(0, 2)
              .map((ent) => `${ent} ${plan.intent.pricing ? "pricing limits" : "official docs"}`),
          ]
            .map((q) => q.trim())
            .filter(Boolean),
        ),
      ).slice(0, 3);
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

    // Final canonical merge, authority ranking, and diversity cap (up to 50 scanned sources!)
    const finalCandidates = rankAndDiversifyCandidates(combinedCandidates, {
      entities: plan.entities,
      intent: plan.intent,
      maxResults,
      maxPerDomain: isDeep ? 3 : 2,
      dropZeroRelevanceWhenEntitiesPresent: isDeep,
    });
    const finalResults = finalCandidates.map(toYSearchResult);

    // Align deep-read pages cleanly & enforce combined ~26k-28k evidence dossier budget
    const seenPageKeys = new Set<string>();
    const finalPages: YSearchPageContent[] = [];
    let evidenceChars = 0;
    for (const dp of deepPages) {
      const key = normalizeCanonicalUrl(dp.url);
      if (seenPageKeys.has(key)) continue;
      if (evidenceChars >= DEEP_TOTAL_EVIDENCE_BUDGET) break;
      seenPageKeys.add(key);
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
    };

    return {
      query,
      mode,
      results: finalResults,
      pages: finalPages,
      diagnostics,
      totalLatencyMs: Date.now() - startedAt,
      language: plan.language,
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
