import { extractDomain, sanitizeExternalUrl, ysearchHttpRequest } from "./httpClient";
import { readWebPage, type YSearchPageContent } from "./pageReader";
import {
  getActiveYSearchByokKeys,
  loadYSearchPreferences,
  type YSearchByokSourceId,
  type YSearchFreeSourceId,
} from "./ysearchConfig";

export type YSearchSourceId = YSearchFreeSourceId | YSearchByokSourceId;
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

export type YSearchSourceDiagnostic = {
  source: YSearchSourceId;
  ok: boolean;
  count: number;
  latencyMs: number;
  error?: string;
};

export type YSearchResponse = {
  query: string;
  mode: YSearchMode;
  results: YSearchResult[];
  pages: YSearchPageContent[];
  diagnostics: YSearchSourceDiagnostic[];
  totalLatencyMs: number;
};

export type RunMultiSourceSearchOptions = {
  mode?: YSearchMode;
  maxResults?: number;
  enabledFreeSources?: ReadonlyArray<YSearchFreeSourceId>;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
};

const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const ACADEMIC_QUERY_RE =
  /\b(paper|study|research|arxiv|journal|theorem|dataset|benchmark|llm|transformer|diffusion|survey|citation|clinical|pubmed|doi|بحث|دراسة|ورقة علمية|خوارزمية)\b/i;
const CODE_QUERY_RE =
  /\b(github|repo|repository|library|sdk|npm|pip|cargo|api|framework|typescript|javascript|python|rust|react|capacitor|android|kotlin|error|exception|bug|code|كود|برمجة|مكتبة|مستودع)\b/i;

function decodeDuckDuckGoUrl(rawHref: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed) return null;
  try {
    const absolute = trimmed.startsWith("//")
      ? `https:${trimmed}`
      : trimmed.startsWith("/")
        ? `https://html.duckduckgo.com${trimmed}`
        : trimmed;
    const parsed = new URL(absolute);
    const uddg = parsed.searchParams.get("uddg");
    if (uddg) {
      return sanitizeExternalUrl(decodeURIComponent(uddg));
    }
    if (parsed.hostname.includes("duckduckgo.com")) {
      return null;
    }
    return sanitizeExternalUrl(parsed.toString());
  } catch {
    return null;
  }
}

export function normalizeUrlForDedup(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.hash = "";
    const trackingParams = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "fbclid",
      "gclid",
      "ref",
    ];
    for (const p of trackingParams) {
      u.searchParams.delete(p);
    }
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    const path = u.pathname.replace(/\/+$/, "") || "";
    const search = u.searchParams.toString();
    return `${host}${path}${search ? `?${search}` : ""}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function cleanSnippet(text: string, maxLen = 360): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen).trimEnd()}…`;
}

/* ==================== FREE BUILT-IN SOURCES ==================== */

async function searchDuckDuckGo(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<YSearchResult[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await ysearchHttpRequest(url, {
    method: "GET",
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": ARABIC_SCRIPT_RE.test(query) ? "ar,en;q=0.8" : "en-US,en;q=0.9",
    },
    timeoutMs: 10_000,
    signal,
  });
  if (!res.ok) throw new Error(`DuckDuckGo HTTP ${res.status}`);

  const doc = new DOMParser().parseFromString(res.text, "text/html");
  const blocks = doc.querySelectorAll(".result, .results_links");
  const out: YSearchResult[] = [];

  blocks.forEach((block) => {
    if (out.length >= maxResults) return;
    const linkEl = block.querySelector("a.result__a, h2.result__title a");
    if (!linkEl) return;
    const rawHref = linkEl.getAttribute("href") ?? "";
    const cleanUrl = decodeDuckDuckGoUrl(rawHref);
    if (!cleanUrl) return;
    const title = (linkEl.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!title) return;
    const snippetEl = block.querySelector(".result__snippet, .result__extras + .result__snippet");
    const snippet = cleanSnippet(snippetEl?.textContent ?? "");

    out.push({
      title,
      url: cleanUrl,
      domain: extractDomain(cleanUrl),
      snippet,
      source: "duckduckgo",
      score: 1.0 - out.length * 0.04,
    });
  });

  return out;
}

async function searchWikipedia(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<YSearchResult[]> {
  const lang = ARABIC_SCRIPT_RE.test(query) ? "ar" : "en";
  const baseHost = `https://${lang}.wikipedia.org`;
  const limit = Math.max(1, Math.min(5, maxResults));
  const openSearchUrl = `${baseHost}/w/api.php?action=opensearch&search=${encodeURIComponent(
    query,
  )}&limit=${limit}&namespace=0&format=json&origin=*`;

  const res = await ysearchHttpRequest(openSearchUrl, {
    method: "GET",
    headers: { Accept: "application/json" },
    timeoutMs: 9_000,
    signal,
  });
  if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);

  const data = JSON.parse(res.text) as [string, string[], string[], string[]];
  const titles = Array.isArray(data[1]) ? data[1] : [];
  const descriptions = Array.isArray(data[2]) ? data[2] : [];
  const urls = Array.isArray(data[3]) ? data[3] : [];

  const results: YSearchResult[] = [];
  for (let i = 0; i < titles.length && results.length < limit; i += 1) {
    const title = String(titles[i] ?? "").trim();
    const rawUrl = String(urls[i] ?? "").trim();
    const safeUrl = sanitizeExternalUrl(rawUrl);
    if (!title || !safeUrl) continue;
    results.push({
      title,
      url: safeUrl,
      domain: `${lang}.wikipedia.org`,
      snippet: cleanSnippet(String(descriptions[i] ?? "")),
      source: "wikipedia",
      score: 0.92 - i * 0.05,
    });
  }

  // Enrich the top hit with REST summary extract for richer context.
  const topTitle = titles[0]?.trim();
  if (topTitle && results[0] && results[0].snippet.length < 180) {
    try {
      const summaryUrl = `${baseHost}/api/rest_v1/page/summary/${encodeURIComponent(
        topTitle.replace(/ /g, "_"),
      )}`;
      const sumRes = await ysearchHttpRequest(summaryUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        timeoutMs: 6_000,
        signal,
      });
      if (sumRes.ok) {
        const sumJson = JSON.parse(sumRes.text) as { extract?: string };
        if (typeof sumJson.extract === "string" && sumJson.extract.trim()) {
          results[0].snippet = cleanSnippet(sumJson.extract, 420);
        }
      }
    } catch {
      // OpenSearch result is already valid.
    }
  }

  return results;
}

async function searchGitHub(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<YSearchResult[]> {
  const limit = Math.max(1, Math.min(6, maxResults));
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(
    query,
  )}&sort=stars&order=desc&per_page=${limit}`;
  const res = await ysearchHttpRequest(url, {
    method: "GET",
    headers: { Accept: "application/vnd.github+json" },
    timeoutMs: 10_000,
    signal,
  });
  if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);

  const json = JSON.parse(res.text) as {
    items?: Array<{
      full_name?: string;
      html_url?: string;
      description?: string | null;
      stargazers_count?: number;
      language?: string | null;
      updated_at?: string;
    }>;
  };
  const items = Array.isArray(json.items) ? json.items : [];
  const out: YSearchResult[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    const safeUrl = sanitizeExternalUrl(String(item.html_url ?? ""));
    if (!safeUrl || !item.full_name) continue;
    const metaParts: string[] = [];
    if (item.language) metaParts.push(item.language);
    if (typeof item.stargazers_count === "number") {
      metaParts.push(`★ ${item.stargazers_count.toLocaleString()}`);
    }
    const desc = item.description ? String(item.description).trim() : "";
    const snippet = cleanSnippet(
      [metaParts.join(" · "), desc].filter(Boolean).join(" — "),
    );
    out.push({
      title: item.full_name,
      url: safeUrl,
      domain: "github.com",
      snippet,
      source: "github",
      publishedAt: item.updated_at,
      score: 0.88 - i * 0.04,
    });
  }
  return out;
}

async function searchArxiv(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<YSearchResult[]> {
  const limit = Math.max(1, Math.min(6, maxResults));
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
    query,
  )}&start=0&max_results=${limit}&sortBy=relevance&sortOrder=descending`;
  const res = await ysearchHttpRequest(url, {
    method: "GET",
    headers: { Accept: "application/atom+xml,application/xml,text/xml" },
    timeoutMs: 11_000,
    signal,
  });
  if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);

  const doc = new DOMParser().parseFromString(res.text, "application/xml");
  const entries = doc.querySelectorAll("entry");
  const out: YSearchResult[] = [];

  entries.forEach((entry) => {
    if (out.length >= limit) return;
    const idRaw = entry.querySelector("id")?.textContent?.trim() ?? "";
    const safeUrl = sanitizeExternalUrl(idRaw.replace(/^http:\/\//i, "https://"));
    const title = (entry.querySelector("title")?.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim();
    if (!title || !safeUrl) return;
    const summary = cleanSnippet(entry.querySelector("summary")?.textContent ?? "", 360);
    const published = entry.querySelector("published")?.textContent?.trim();

    out.push({
      title,
      url: safeUrl,
      domain: "arxiv.org",
      snippet: summary,
      source: "arxiv",
      publishedAt: published,
      score: 0.86 - out.length * 0.04,
    });
  });

  return out;
}

/* ==================== OPTIONAL BYOK PRO SOURCES ==================== */

async function searchTavily(
  query: string,
  apiKey: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<YSearchResult[]> {
  const res = await ysearchHttpRequest("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: Math.max(1, Math.min(10, maxResults)),
      search_depth: "basic",
      include_answer: false,
    }),
    timeoutMs: 12_000,
    signal,
  });
  if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
  const json = JSON.parse(res.text) as {
    results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      score?: number;
      published_date?: string;
    }>;
  };
  return (json.results ?? [])
    .map((r, i) => {
      const safeUrl = sanitizeExternalUrl(String(r.url ?? ""));
      if (!safeUrl || !r.title) return null;
      return {
        title: String(r.title).trim(),
        url: safeUrl,
        domain: extractDomain(safeUrl),
        snippet: cleanSnippet(String(r.content ?? "")),
        source: "tavily" as const,
        publishedAt: r.published_date,
        score: typeof r.score === "number" ? 1.2 + r.score * 0.3 : 1.3 - i * 0.03,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null) as YSearchResult[];
}

async function searchBrave(
  query: string,
  apiKey: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<YSearchResult[]> {
  const count = Math.max(1, Math.min(10, maxResults));
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(
    query,
  )}&count=${count}`;
  const res = await ysearchHttpRequest(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": apiKey,
    },
    timeoutMs: 11_000,
    signal,
  });
  if (!res.ok) throw new Error(`Brave HTTP ${res.status}`);
  const json = JSON.parse(res.text) as {
    web?: {
      results?: Array<{
        title?: string;
        url?: string;
        description?: string;
        age?: string;
      }>;
    };
  };
  return (json.web?.results ?? [])
    .map((r, i) => {
      const safeUrl = sanitizeExternalUrl(String(r.url ?? ""));
      if (!safeUrl || !r.title) return null;
      return {
        title: String(r.title).trim(),
        url: safeUrl,
        domain: extractDomain(safeUrl),
        snippet: cleanSnippet(String(r.description ?? "")),
        source: "brave" as const,
        publishedAt: r.age,
        score: 1.25 - i * 0.03,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null) as YSearchResult[];
}

async function searchSerper(
  query: string,
  apiKey: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<YSearchResult[]> {
  const res = await ysearchHttpRequest("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-API-KEY": apiKey,
    },
    body: JSON.stringify({
      q: query,
      num: Math.max(1, Math.min(10, maxResults)),
    }),
    timeoutMs: 11_000,
    signal,
  });
  if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
  const json = JSON.parse(res.text) as {
    organic?: Array<{
      title?: string;
      link?: string;
      snippet?: string;
      date?: string;
    }>;
  };
  return (json.organic ?? [])
    .map((r, i) => {
      const safeUrl = sanitizeExternalUrl(String(r.link ?? ""));
      if (!safeUrl || !r.title) return null;
      return {
        title: String(r.title).trim(),
        url: safeUrl,
        domain: extractDomain(safeUrl),
        snippet: cleanSnippet(String(r.snippet ?? "")),
        source: "serper" as const,
        publishedAt: r.date,
        score: 1.28 - i * 0.03,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null) as YSearchResult[];
}

async function searchExa(
  query: string,
  apiKey: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<YSearchResult[]> {
  const res = await ysearchHttpRequest("https://api.exa.ai/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      query,
      numResults: Math.max(1, Math.min(10, maxResults)),
      contents: { text: { maxCharacters: 400 } },
    }),
    timeoutMs: 12_000,
    signal,
  });
  if (!res.ok) throw new Error(`Exa HTTP ${res.status}`);
  const json = JSON.parse(res.text) as {
    results?: Array<{
      title?: string;
      url?: string;
      text?: string;
      publishedDate?: string;
      score?: number;
    }>;
  };
  return (json.results ?? [])
    .map((r, i) => {
      const safeUrl = sanitizeExternalUrl(String(r.url ?? ""));
      if (!safeUrl || !r.title) return null;
      return {
        title: String(r.title).trim(),
        url: safeUrl,
        domain: extractDomain(safeUrl),
        snippet: cleanSnippet(String(r.text ?? "")),
        source: "exa" as const,
        publishedAt: r.publishedDate,
        score: typeof r.score === "number" ? 1.22 + r.score * 0.2 : 1.24 - i * 0.03,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null) as YSearchResult[];
}

/* ==================== ORCHESTRATOR ==================== */

function chooseFreeSources(
  query: string,
  mode: YSearchMode,
  enabled: ReadonlySet<YSearchFreeSourceId>,
): YSearchFreeSourceId[] {
  const selected: YSearchFreeSourceId[] = [];
  const pushIfEnabled = (id: YSearchFreeSourceId) => {
    if (enabled.has(id) && !selected.includes(id)) selected.push(id);
  };

  if (mode === "academic") {
    pushIfEnabled("arxiv");
    pushIfEnabled("wikipedia");
    pushIfEnabled("duckduckgo");
    return selected;
  }
  if (mode === "code") {
    pushIfEnabled("github");
    pushIfEnabled("duckduckgo");
    pushIfEnabled("wikipedia");
    return selected;
  }

  // auto, web, deep
  pushIfEnabled("duckduckgo");
  pushIfEnabled("wikipedia");
  if (mode === "deep" || CODE_QUERY_RE.test(query)) {
    pushIfEnabled("github");
  }
  if (mode === "deep" || ACADEMIC_QUERY_RE.test(query)) {
    pushIfEnabled("arxiv");
  }
  return selected;
}

function deduplicateAndRank(results: YSearchResult[], maxResults: number): YSearchResult[] {
  const byKey = new Map<string, YSearchResult>();

  for (const item of results) {
    const key = normalizeUrlForDedup(item.url);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...item });
      continue;
    }
    const existingScore = existing.score ?? 0.5;
    const itemScore = item.score ?? 0.5;
    // Prefer higher-priority source and longer informative snippet.
    if (itemScore > existingScore) {
      const mergedSnippet =
        item.snippet.length >= existing.snippet.length ? item.snippet : existing.snippet;
      byKey.set(key, {
        ...item,
        snippet: mergedSnippet,
        score: itemScore + 0.08, // boost cross-source corroborated results
      });
    } else {
      const mergedSnippet =
        existing.snippet.length >= item.snippet.length ? existing.snippet : item.snippet;
      byKey.set(key, {
        ...existing,
        snippet: mergedSnippet,
        score: existingScore + 0.08,
      });
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, maxResults);
}

/**
 * Runs multi-source client-side web search concurrently using `Promise.allSettled`.
 * Prioritizes configured BYOK sources (Tavily, Brave, Serper, Exa) alongside
 * zero-key built-in sources (DuckDuckGo, Wikipedia AR/EN, GitHub, arXiv).
 * In `deep` mode, automatically fetches and cleans the top 3 unique pages in parallel.
 */
export async function runMultiSourceSearch(
  rawQuery: string,
  options: RunMultiSourceSearchOptions = {},
): Promise<YSearchResponse> {
  const query = rawQuery.trim();
  const mode: YSearchMode = options.mode ?? "auto";
  const maxResults = Math.max(1, Math.min(12, options.maxResults ?? 6));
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
  const enabledFreeSet = new Set<YSearchFreeSourceId>(
    options.enabledFreeSources ?? prefs.enabledFreeSources,
  );
  const byokKeys = await getActiveYSearchByokKeys();

  const tasks: Array<{
    source: YSearchSourceId;
    run: () => Promise<YSearchResult[]>;
  }> = [];

  // Prioritize BYOK Pro sources when configured in the E2EE vault
  if (byokKeys.tavily) {
    const key = byokKeys.tavily;
    tasks.push({
      source: "tavily",
      run: () => searchTavily(query, key, maxResults, options.signal),
    });
  }
  if (byokKeys.brave) {
    const key = byokKeys.brave;
    tasks.push({
      source: "brave",
      run: () => searchBrave(query, key, maxResults, options.signal),
    });
  }
  if (byokKeys.serper) {
    const key = byokKeys.serper;
    tasks.push({
      source: "serper",
      run: () => searchSerper(query, key, maxResults, options.signal),
    });
  }
  if (byokKeys.exa) {
    const key = byokKeys.exa;
    tasks.push({
      source: "exa",
      run: () => searchExa(query, key, maxResults, options.signal),
    });
  }

  const freeSources = chooseFreeSources(query, mode, enabledFreeSet);
  for (const src of freeSources) {
    if (src === "duckduckgo") {
      tasks.push({
        source: "duckduckgo",
        run: () => searchDuckDuckGo(query, maxResults, options.signal),
      });
    } else if (src === "wikipedia") {
      tasks.push({
        source: "wikipedia",
        run: () => searchWikipedia(query, Math.min(4, maxResults), options.signal),
      });
    } else if (src === "github") {
      tasks.push({
        source: "github",
        run: () => searchGitHub(query, Math.min(4, maxResults), options.signal),
      });
    } else if (src === "arxiv") {
      tasks.push({
        source: "arxiv",
        run: () => searchArxiv(query, Math.min(4, maxResults), options.signal),
      });
    }
  }

  options.onStatus?.(`Searching ${tasks.length} web source${tasks.length === 1 ? "" : "s"}…`);

  const settled = await Promise.allSettled(
    tasks.map(async (task) => {
      const t0 = Date.now();
      try {
        const items = await task.run();
        return {
          diag: {
            source: task.source,
            ok: true,
            count: items.length,
            latencyMs: Date.now() - t0,
          } satisfies YSearchSourceDiagnostic,
          items,
        };
      } catch (err) {
        return {
          diag: {
            source: task.source,
            ok: false,
            count: 0,
            latencyMs: Date.now() - t0,
            error: err instanceof Error ? err.message : "Source request failed",
          } satisfies YSearchSourceDiagnostic,
          items: [] as YSearchResult[],
        };
      }
    }),
  );

  const diagnostics: YSearchSourceDiagnostic[] = [];
  const allItems: YSearchResult[] = [];
  for (const entry of settled) {
    if (entry.status === "fulfilled") {
      diagnostics.push(entry.value.diag);
      allItems.push(...entry.value.items);
    }
  }

  const results = deduplicateAndRank(allItems, maxResults);
  const pages: YSearchPageContent[] = [];

  if (mode === "deep" && results.length > 0 && !options.signal?.aborted) {
    const topTargets = results.slice(0, 3);
    options.onStatus?.(`Reading ${topTargets.length} page${topTargets.length === 1 ? "" : "s"}…`);
    const pageSettled = await Promise.allSettled(
      topTargets.map((item) =>
        readWebPage(item.url, { maxChars: 2500, timeoutMs: 10_000, signal: options.signal }),
      ),
    );
    for (const p of pageSettled) {
      if (p.status === "fulfilled" && p.value.markdown) {
        pages.push(p.value);
      }
    }
  }

  return {
    query,
    mode,
    results,
    pages,
    diagnostics,
    totalLatencyMs: Date.now() - startedAt,
  };
}
