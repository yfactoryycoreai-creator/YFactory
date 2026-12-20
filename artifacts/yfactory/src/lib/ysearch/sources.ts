/**
 * YSearch Deep Research Engine v2 Orchestrator.
 *
 * Connects:
 *   1. `queryPlanner.ts`     — deterministic <5ms query fan-out & entity extraction
 *   2. `sourceDiscovery.ts`  — parallel multi-engine discovery + authority ranking
 *   3. `deepReader.ts`       — parallel top 5–6 deep reads + Arabic/English BM25 ranker
 *   4. Round-2 gap-check     — automatic rescue search for under-covered entities (8s cap)
 */

import {
  countNumericPricingEvidence,
  deepReadPages,
  selectDeepReadTargets,
  type DeepReadPageResult,
} from "./deepReader";
import { ysearchHttpRequest } from "./httpClient";
import type { YSearchPageContent } from "./pageReader";
import {
  buildRescueQueries,
  extractCleanSearchQuery,
  planQueriesWithOptionalLlm,
  type QueryLanguage,
} from "./queryPlanner";
import {
  detectMissingEntities,
  discoverSources,
  matchEntitiesInCandidate,
  normalizeCanonicalUrl,
  rankAndDiversifyCandidates,
  type ByokPostHandler,
  type DiscoveryCandidate,
  type DiscoveryDiagnostic,
  type DiscoverySourceId,
} from "./sourceDiscovery";
import {
  getActiveYSearchByokKeys,
  loadYSearchPreferences,
  type YSearchByokSourceId,
  type YSearchFreeSourceId,
} from "./ysearchConfig";

export type YSearchSourceId = DiscoverySourceId | YSearchFreeSourceId | YSearchByokSourceId;
export type YSearchMode = "auto" | "web" | "deep" | "academic" | "code";

export type YSearchResult = {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: YSearchSourceId;
  publishedAt?: string;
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
};

export type RunMultiSourceSearchOptions = {
  mode?: YSearchMode;
  maxResults?: number;
  enabledFreeSources?: ReadonlyArray<YSearchFreeSourceId>;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
  llmPlanner?: (query: string, entities: string[]) => Promise<string[]>;
};

const ROUND_2_TIMEOUT_MS = 8_000;

export function normalizeUrlForDedup(rawUrl: string): string {
  return normalizeCanonicalUrl(rawUrl);
}

const byokPostAdapter: ByokPostHandler = async (url, headers, body, timeoutMs, signal) => {
  const res = await ysearchHttpRequest(url, {
    method: "POST",
    headers,
    body,
    timeoutMs,
    signal,
  });
  return { ok: res.ok, status: res.status, text: res.text };
};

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
    ...(typeof c.score === "number" ? { score: c.score } : {}),
  };
}

function createLinkedAbortController(
  parent: AbortSignal | undefined,
  timeoutMs: number,
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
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
 * Runs YSearch Deep Research Engine v2:
 *   - `quick` / `web`: fast 1-query multi-source search (up to 6 results)
 *   - `auto` / `academic` / `code`: balanced 1–2 query search (up to 8 results)
 *   - `deep`: 4–6 planned sub-queries, 12–18 authority-ranked diverse sources,
 *     parallel top 5–6 deep page reads with local Arabic/English BM25 passage scoring,
 *     plus automatic Round-2 gap-check rescue search (capped at 8s) for missing entities.
 */
export async function runMultiSourceSearch(
  rawQuery: string,
  options: RunMultiSourceSearchOptions = {},
): Promise<YSearchResponse> {
  const query = extractCleanSearchQuery(rawQuery);
  const mode: YSearchMode = options.mode ?? "auto";
  const isDeep = mode === "deep";
  const defaultMax = isDeep ? 18 : 6;
  const maxResults = Math.max(1, Math.min(18, options.maxResults ?? defaultMax));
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
  const byokKeys = await getActiveYSearchByokKeys();

  // Stage 1: Smart query fan-out & entity extraction
  const planTier = isDeep ? "deep" : mode === "web" ? "quick" : "balanced";
  const plan = await planQueriesWithOptionalLlm(query, planTier, options.llmPlanner, 4_000);
  const subQueries = plan.subQueries.length > 0 ? plan.subQueries : [query];
  options.onStatus?.(
    `Planning ${subQueries.length} search quer${subQueries.length === 1 ? "y" : "ies"}...`,
  );

  if (options.signal?.aborted) {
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

  // Stage 2: Parallel multi-engine discovery (concurrency = 4)
  const discoveryMode =
    isDeep ? "deep" : mode === "academic" ? "academic" : mode === "code" ? "code" : mode === "web" ? "quick" : "balanced";

  const round1 = await discoverSources({
    queries: subQueries,
    entities: plan.entities,
    intent: plan.intent,
    mode: discoveryMode,
    maxResults,
    enabledFreeSources,
    byokKeys,
    byokPost: byokPostAdapter,
    concurrency: 4,
    signal: options.signal,
  });

  let combinedCandidates: DiscoveryCandidate[] = [...round1.results];
  const diagnostics: YSearchSourceDiagnostic[] = [...round1.diagnostics];
  const deepPages: DeepReadPageResult[] = [];
  const executedQueries: string[] = [...subQueries];
  let round2Triggered = false;

  options.onStatus?.(
    `Searching ${combinedCandidates.length} source${combinedCandidates.length === 1 ? "" : "s"} across web & official docs...`,
  );

  // Stage 3: Deep Research — parallel top 8 page reads + local BM25 passage extraction
  if (isDeep && combinedCandidates.length > 0 && !options.signal?.aborted) {
    const readCount = Math.min(8, combinedCandidates.length);
    const topTargets = selectDeepReadTargets(combinedCandidates, plan.entities, readCount);

    if (topTargets.length > 0) {
      options.onStatus?.(
        `Deep-reading ${topTargets.length} official page${topTargets.length === 1 ? "" : "s"}...`,
      );
      const readResults = await deepReadPages(topTargets, query, {
        entities: plan.entities,
        maxPassagesPerPage: 3,
        totalBudgetChars: 20_000,
        timeoutMs: 9_000,
        concurrency: 4,
        signal: options.signal,
      });
      deepPages.push(...readResults);
    }

    // Stage 4: Automatic Round-2 gap-check & numeric-evidence rescue for under-covered entities
    if (!options.signal?.aborted && plan.entities.length > 0) {
      const readUrlSet = new Set(deepPages.map((p) => p.url));
      const missingCoverage = detectMissingEntities(
        plan.entities,
        combinedCandidates,
        readUrlSet,
        2,
      );

      // Numeric-evidence gap check: on pricing/limits queries, rescue any entity with < 2 concrete figures
      const missingNumeric: string[] = [];
      if (plan.intent.pricing || plan.intent.limits) {
        for (const entity of plan.entities) {
          const entityPages = deepPages.filter(
            (p) =>
              matchEntitiesInCandidate(
                { title: p.title, url: p.url, domain: p.domain, snippet: p.evidenceText },
                [entity],
              ).length > 0,
          );
          const totalFigures = entityPages.reduce(
            (sum, p) => sum + countNumericPricingEvidence(p.evidenceText),
            0,
          );
          if (totalFigures < 2) {
            missingNumeric.push(entity);
          }
        }
      }

      const missingEntities = Array.from(new Set([...missingCoverage, ...missingNumeric]));

      if (missingEntities.length > 0) {
        const rescueQueries = buildRescueQueries(missingEntities, plan.intent);
        if (rescueQueries.length > 0) {
          round2Triggered = true;
          executedQueries.push(...rescueQueries);
          options.onStatus?.("Verifying missing pricing & limits (Round 2)...");
          const { controller: r2Ctrl, cleanup: r2Cleanup } = createLinkedAbortController(
            options.signal,
            ROUND_2_TIMEOUT_MS,
          );
          try {
            const r2Discovery = await discoverSources({
              queries: rescueQueries,
              entities: missingEntities,
              intent: plan.intent,
              mode: "deep",
              maxResults: 8,
              enabledFreeSources,
              byokKeys,
              byokPost: byokPostAdapter,
              concurrency: 4,
              signal: r2Ctrl.signal,
            });
            diagnostics.push(...r2Discovery.diagnostics);
            combinedCandidates.push(...r2Discovery.results);

            // Deep-read the #1 static-HTML/table hit for each rescued entity
            if (!r2Ctrl.signal.aborted && r2Discovery.results.length > 0) {
              const alreadyRead = new Set(deepPages.map((p) => normalizeCanonicalUrl(p.url)));
              const r2Targets = selectDeepReadTargets(
                r2Discovery.results.filter((c) => !alreadyRead.has(normalizeCanonicalUrl(c.url))),
                missingEntities,
                Math.min(4, missingEntities.length),
              );
              if (r2Targets.length > 0) {
                const r2Pages = await deepReadPages(r2Targets, query, {
                  entities: missingEntities,
                  maxPassagesPerPage: 2,
                  totalBudgetChars: 6_000,
                  timeoutMs: 6_000,
                  concurrency: 4,
                  signal: r2Ctrl.signal,
                });
                deepPages.push(...r2Pages);
              }
            }
          } catch {
            // Round 2 is strictly best-effort; never fail the search turn
          } finally {
            r2Cleanup();
          }
        }
      }
    }
  }

  // Stage 5: Guaranteed non-zero safety net — if Deep fan-out ended with < 4 sources,
  // run the proven Web/quick discovery path on the cleaned main query + top 2 entity queries and merge.
  if (isDeep && combinedCandidates.length < 4 && !options.signal?.aborted) {
    const safetyQueries = Array.from(
      new Set(
        [query, ...plan.entities.slice(0, 2).map((ent) => `${ent} ${plan.intent.pricing ? "pricing limits" : "official docs"}`)]
          .map((q) => q.trim())
          .filter(Boolean),
      ),
    ).slice(0, 3);
    if (safetyQueries.length > 0) {
      executedQueries.push(...safetyQueries);
      options.onStatus?.("Running web search fallback...");
      const { controller: fbCtrl, cleanup: fbCleanup } = createLinkedAbortController(
        options.signal,
        ROUND_2_TIMEOUT_MS,
      );
      try {
        const fallbackBatches = await Promise.allSettled(
          safetyQueries.map((fq) =>
            discoverSources({
              queries: [fq],
              entities: plan.entities,
              intent: plan.intent,
              mode: "quick",
              maxResults: 8,
              enabledFreeSources,
              byokKeys,
              byokPost: byokPostAdapter,
              concurrency: 3,
              signal: fbCtrl.signal,
            }),
          ),
        );
        for (const batch of fallbackBatches) {
          if (batch.status === "fulfilled") {
            diagnostics.push(...batch.value.diagnostics);
            combinedCandidates.push(...batch.value.results);
          }
        }
      } catch {
        // Best-effort safety net
      } finally {
        fbCleanup();
      }
    }
  }

  // Final merge, canonical dedup, authority re-rank, and entity-balanced diversity cap (1..N)
  const finalCandidates = rankAndDiversifyCandidates(combinedCandidates, {
    entities: plan.entities,
    intent: plan.intent,
    maxResults,
    maxPerDomain: 2,
  });
  const finalResults = finalCandidates.map(toYSearchResult);

  // Align deep-read pages cleanly with final result URLs (deduped)
  const seenPageKeys = new Set<string>();
  const finalPages: YSearchPageContent[] = [];
  for (const dp of deepPages) {
    const key = normalizeCanonicalUrl(dp.url);
    if (seenPageKeys.has(key)) continue;
    seenPageKeys.add(key);
    finalPages.push(toPageContent(dp));
  }

  if (isDeep && finalResults.length > 0 && !options.signal?.aborted) {
    options.onStatus?.(`Writing cited report from ${finalResults.length} sources...`);
  }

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
  };
}
