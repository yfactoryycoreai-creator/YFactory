/**
 * Multi-Engine Discovery + Official-Docs Authority Ranking (Pure TS).
 *
 * Parallel fan-out with concurrency cap = 4 across:
 *   - Optional BYOK APIs (Tavily, Brave, Serper, Exa, Firecrawl) when configured
 *   - Free zero-key engines via `nativeSearchGet`:
 *       • DuckDuckGo HTML with automatic Lite fallback (+ safe `/l/?uddg=...` unwrapping)
 *       • Wikipedia API (Arabic & English)
 *       • GitHub Search API (dev/open-source queries)
 *       • HackerNews Algolia API (real developer complaints & hidden traps)
 *       • arXiv API (academic / AI research queries)
 *
 * Enforces canonical URL deduplication, authority scoring, domain diversity (max 2/host),
 * and balanced entity representation (12–18 sources in Deep mode).
 */

import {
  extractSearchDomain,
  NATIVE_SEARCH_TIMEOUT_MS,
  nativeSearchGet,
  sanitizePublicSearchUrl,
  WIKIPEDIA_USER_AGENT,
} from "./nativeSearchFetch";
import type { QueryIntent } from "./queryPlanner";

export const DISCOVERY_WAVE_CONCURRENCY = 3;
export const DISCOVERY_WAVE_SPACING_MS = 350;
export const WIKIPEDIA_MIN_SPACING_MS = 500;
export const WIKIPEDIA_MAX_QUERIES_DEEP = 2;

export type DiscoverySourceId =
  | "duckduckgo"
  | "bing_rss"
  | "google_news_rss"
  | "wikipedia"
  | "github"
  | "arxiv"
  | "hackernews"
  | "tavily"
  | "brave"
  | "serper"
  | "exa"
  | "firecrawl";

export type DiscoveryCandidate = {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: DiscoverySourceId;
  publishedAt?: string;
  publishedDate?: string;
  updatedDate?: string;
  isOfficial?: boolean;
  score?: number;
  matchedEntities?: string[];
};

export type DiscoveryDiagnostic = {
  source: DiscoverySourceId;
  ok: boolean;
  count: number;
  latencyMs: number;
  error?: string;
  silent?: boolean;
};

export type DiscoveryByokKeys = {
  tavily?: string;
  brave?: string;
  serper?: string;
  exa?: string;
  firecrawl?: string;
};

export type ByokPostHandler = (
  url: string,
  headers: Record<string, string>,
  body: string,
  timeoutMs: number,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; text: string }>;

export type DiscoveryOptions = {
  queries: ReadonlyArray<string>;
  entities?: ReadonlyArray<string>;
  intent?: Partial<QueryIntent>;
  mode: "quick" | "balanced" | "deep" | "academic" | "code";
  maxResults: number;
  enabledFreeSources?: ReadonlyArray<"duckduckgo" | "wikipedia" | "github" | "arxiv" | "hackernews">;
  byokKeys?: DiscoveryByokKeys;
  byokPost?: ByokPostHandler;
  concurrency?: number;
  waveSpacingMs?: number;
  maxPerDomain?: number;
  skipWikipedia?: boolean;
  wikipediaQueryBudget?: number;
  domainContext?: string;
  signal?: AbortSignal;
};

const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const FRESH_YEAR_RE = /\b(2025|2026|2027)\b/;
const OLD_YEAR_RE = /\b(2016|2017|2018|2019|2020|2021)\b/;

const LOW_QUALITY_DOMAIN_RE =
  /(^|\.)(pinterest\.|facebook\.com|instagram\.com|tiktok\.com|twitter\.com|x\.com|linkedin\.com\/login|quora\.com|brainly\.|chegg\.com|answers\.com|ehow\.com|wikihow\.com|softonic\.|cnet\.com\/download|apkpure\.|uptodown\.)/i;

const SEO_FARM_DOMAIN_RE =
  /(^|\.)(w3schools\.com|tutorialspoint\.com|javatpoint\.com|programiz\.com|geeksforgeeks\.org|simplilearn\.com|educba\.com|interviewbit\.com|guru99\.com|makeuseof\.com|howtogeek\.com)$/i;

const OFFICIAL_SUBDOMAIN_RE = /^(docs|developers|developer|api|support|help|learn|status|blog|changelog)\./i;
const OFFICIAL_PATH_RE =
  /\/(docs|documentation|pricing|price|plans|limits|quotas|rate-?limits|changelog|release-?notes|releases|blog|guides|reference|specs|faq|billing)(\/|$|\?|#)/i;

const HTML_ENTITY_MAP: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&ndash;": "–",
  "&mdash;": "—",
  "&hellip;": "…",
};

function decodeBasicEntities(input: string): string {
  if (!input) return "";
  return input
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|ndash|mdash|hellip|#39|#x27);/gi, (m) => {
      return HTML_ENTITY_MAP[m.toLowerCase()] ?? m;
    })
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    });
}

function stripInlineTags(html: string): string {
  return decodeBasicEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function cleanSnippet(text: string, maxLen = 380): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen).trimEnd()}…`;
}

/**
 * Decodes DuckDuckGo HTML/Lite redirect links (`/l/?uddg=...`) into clean public target URLs.
 * Rejects internal DuckDuckGo links and non-http(s) / private network URLs.
 */
export function decodeDuckDuckGoUrl(rawHref: string): string | null {
  const trimmed = decodeBasicEntities(String(rawHref ?? "")).trim();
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
      let decoded = uddg;
      try {
        decoded = decodeURIComponent(uddg);
      } catch {
        // Keep raw uddg if already decoded
      }
      return sanitizePublicSearchUrl(decoded);
    }
    if (parsed.hostname.toLowerCase().includes("duckduckgo.com")) {
      return null;
    }
    return sanitizePublicSearchUrl(parsed.toString());
  } catch {
    return null;
  }
}

/**
 * Canonical URL normalizer used for strict deduplication across engines and citations.
 */
export function normalizeCanonicalUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.hash = "";
    const trackingParams = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "utm_id",
      "fbclid",
      "gclid",
      "mc_cid",
      "mc_eid",
      "ref",
      "ref_src",
      "source",
    ];
    for (const p of trackingParams) {
      u.searchParams.delete(p);
    }
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    const path = u.pathname.replace(/\/+$/, "") || "";
    const search = u.searchParams.toString();
    return `${host}${path}${search ? `?${search}` : ""}`;
  } catch {
    return String(rawUrl ?? "").trim().toLowerCase();
  }
}

/**
 * Parses DuckDuckGo HTML (`/html/`) results safely using DOMParser when available,
 * with a pure regex fallback for headless/Node runtimes or malformed HTML.
 */
export function parseDuckDuckGoHtml(html: string, maxResults: number): DiscoveryCandidate[] {
  if (!html) return [];
  const out: DiscoveryCandidate[] = [];

  if (typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const blocks = doc.querySelectorAll(".result, .results_links");
      blocks.forEach((block) => {
        if (out.length >= maxResults) return;
        const linkEl = block.querySelector("a.result__a, h2.result__title a");
        if (!linkEl) return;
        const cleanUrl = decodeDuckDuckGoUrl(linkEl.getAttribute("href") ?? "");
        if (!cleanUrl) return;
        const title = (linkEl.textContent ?? "").replace(/\s+/g, " ").trim();
        if (!title) return;
        const snippetEl = block.querySelector(
          ".result__snippet, .result__extras + .result__snippet",
        );
        out.push({
          title,
          url: cleanUrl,
          domain: extractSearchDomain(cleanUrl),
          snippet: cleanSnippet(snippetEl?.textContent ?? ""),
          source: "duckduckgo",
          score: 1.0 - out.length * 0.03,
        });
      });
      if (out.length > 0) return out;
    } catch {
      // Fall through to regex parser below
    }
  }

  // Regex fallback (portable across Node tests and strict WebViews)
  const linkRe =
    /<a[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const matches: Array<{ href: string; title: string; index: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) !== null && matches.length < maxResults * 2) {
    matches.push({ href: m[1] ?? "", title: stripInlineTags(m[2] ?? ""), index: m.index });
  }

  for (let i = 0; i < matches.length && out.length < maxResults; i += 1) {
    const cur = matches[i]!;
    const cleanUrl = decodeDuckDuckGoUrl(cur.href);
    if (!cleanUrl || !cur.title) continue;
    const nextIdx = matches[i + 1]?.index ?? Math.min(html.length, cur.index + 2400);
    const chunk = html.slice(cur.index, nextIdx);
    const snipMatch =
      /<(?:a|div|span)[^>]*class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|span)>/i.exec(
        chunk,
      );
    const snippet = snipMatch ? cleanSnippet(stripInlineTags(snipMatch[1] ?? "")) : "";
    out.push({
      title: cur.title,
      url: cleanUrl,
      domain: extractSearchDomain(cleanUrl),
      snippet,
      source: "duckduckgo",
      score: 1.0 - out.length * 0.03,
    });
  }

  return out;
}

/**
 * Parses DuckDuckGo Lite (`/lite/`) fallback HTML results safely (zero dependencies).
 */
export function parseDuckDuckGoLite(html: string, maxResults: number): DiscoveryCandidate[] {
  if (!html) return [];
  const out: DiscoveryCandidate[] = [];

  if (typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const anchors = doc.querySelectorAll("a.result-link");
      anchors.forEach((a) => {
        if (out.length >= maxResults) return;
        const cleanUrl = decodeDuckDuckGoUrl(a.getAttribute("href") ?? "");
        const title = (a.textContent ?? "").replace(/\s+/g, " ").trim();
        if (!cleanUrl || !title) return;
        let snippet = "";
        const row = a.closest("tr");
        const nextRow = row?.nextElementSibling;
        const snipEl = nextRow?.querySelector(".result-snippet");
        if (snipEl) {
          snippet = cleanSnippet(snipEl.textContent ?? "");
        }
        out.push({
          title,
          url: cleanUrl,
          domain: extractSearchDomain(cleanUrl),
          snippet,
          source: "duckduckgo",
          score: 0.96 - out.length * 0.03,
        });
      });
      if (out.length > 0) return out;
    } catch {
      // Fall through to regex parser
    }
  }

  const linkRe =
    /<a[^>]*class=["'][^"']*result-link[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const links: Array<{ href: string; title: string; index: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) !== null && links.length < maxResults * 2) {
    links.push({ href: m[1] ?? "", title: stripInlineTags(m[2] ?? ""), index: m.index });
  }

  for (let i = 0; i < links.length && out.length < maxResults; i += 1) {
    const cur = links[i]!;
    const cleanUrl = decodeDuckDuckGoUrl(cur.href);
    if (!cleanUrl || !cur.title) continue;
    const end = links[i + 1]?.index ?? Math.min(html.length, cur.index + 1600);
    const chunk = html.slice(cur.index, end);
    const snipMatch =
      /<td[^>]*class=["'][^"']*result-snippet[^"']*["'][^>]*>([\s\S]*?)<\/td>/i.exec(chunk);
    const snippet = snipMatch ? cleanSnippet(stripInlineTags(snipMatch[1] ?? "")) : "";
    out.push({
      title: cur.title,
      url: cleanUrl,
      domain: extractSearchDomain(cleanUrl),
      snippet,
      source: "duckduckgo",
      score: 0.96 - out.length * 0.03,
    });
  }

  return out;
}

/* ==================== CONCURRENCY LIMITER ==================== */

export async function mapWithConcurrency<T, R>(
  items: ReadonlyArray<T>,
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const safeLimit = Math.max(1, Math.min(8, Math.floor(limit) || 1));
  const results = new Array<PromiseSettledResult<R>>(items.length);
  let cursor = 0;

  const runNext = async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      try {
        const value = await worker(items[idx]!, idx);
        results[idx] = { status: "fulfilled", value };
      } catch (reason) {
        results[idx] = { status: "rejected", reason };
      }
    }
  };

  const workers = Array.from({ length: Math.min(safeLimit, items.length) }, () => runNext());
  await Promise.all(workers);
  return results;
}

export async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  if (signal?.aborted) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      if (signal && onAbort) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Executes tasks in calm staggered waves (`concurrency` per wave, `waveSpacingMs` gap
 * between wave starts) to prevent IP rate-limits on free search engines while halting
 * immediately when `signal` aborts.
 */
export async function mapWithStaggeredWaves<T, R>(
  items: ReadonlyArray<T>,
  concurrency: number,
  waveSpacingMs: number,
  worker: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal,
): Promise<PromiseSettledResult<R>[]> {
  if (items.length === 0) return [];
  const safeLimit = Math.max(1, Math.min(8, Math.floor(concurrency) || DISCOVERY_WAVE_CONCURRENCY));
  const safeSpacing = Math.max(0, Math.floor(waveSpacingMs) || 0);
  const results = new Array<PromiseSettledResult<R>>(items.length);

  for (let start = 0; start < items.length; start += safeLimit) {
    if (signal?.aborted) break;
    if (start > 0 && safeSpacing > 0) {
      await sleepWithAbort(safeSpacing, signal);
      if (signal?.aborted) break;
    }
    const end = Math.min(items.length, start + safeLimit);
    const wavePromises: Promise<void>[] = [];
    for (let idx = start; idx < end; idx += 1) {
      wavePromises.push(
        (async () => {
          try {
            const value = await worker(items[idx]!, idx);
            results[idx] = { status: "fulfilled", value };
          } catch (reason) {
            results[idx] = { status: "rejected", reason };
          }
        })(),
      );
    }
    await Promise.all(wavePromises);
  }

  // Fill any unstarted slots cleanly if aborted mid-run
  for (let i = 0; i < results.length; i += 1) {
    if (!results[i]) {
      results[i] = { status: "rejected", reason: new Error("Aborted") };
    }
  }
  return results;
}

/* ==================== FREE ZERO-KEY SEARCH ENGINES ==================== */

async function searchDuckDuckGoWithFallback(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const langHeader = ARABIC_SCRIPT_RE.test(query) ? "ar,en;q=0.8" : "en-US,en;q=0.9";
  let htmlError: string | null = null;

  try {
    const htmlUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await nativeSearchGet(htmlUrl, {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": langHeader,
      },
      timeoutMs: NATIVE_SEARCH_TIMEOUT_MS,
      signal,
    });
    if (res.ok && res.text) {
      const parsed = parseDuckDuckGoHtml(res.text, maxResults);
      if (parsed.length > 0) return parsed;
    } else {
      htmlError = `DDG HTML HTTP ${res.status}`;
    }
  } catch (err) {
    htmlError = err instanceof Error ? err.message : "DDG HTML failed";
  }

  if (signal?.aborted) throw new Error("Aborted");

  // Automatic safe fallback to DuckDuckGo Lite
  const liteUrl = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;
  const liteRes = await nativeSearchGet(liteUrl, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": langHeader,
    },
    timeoutMs: NATIVE_SEARCH_TIMEOUT_MS,
    signal,
  });
  if (!liteRes.ok) {
    throw new Error(htmlError ? `${htmlError}; DDG Lite HTTP ${liteRes.status}` : `DDG Lite HTTP ${liteRes.status}`);
  }
  const liteParsed = parseDuckDuckGoLite(liteRes.text, maxResults);
  if (liteParsed.length === 0 && htmlError) {
    throw new Error(htmlError);
  }
  return liteParsed;
}

function unwrapCdata(raw: string): string {
  return String(raw ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
    .trim();
}

function extractXmlTagText(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = re.exec(block);
  if (!match || !match[1]) return "";
  return decodeBasicEntities(unwrapCdata(match[1])).trim();
}

export function normalizeShortIsoDate(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    if (year >= 2000 && year <= 2035) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
  }
  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    const d = new Date(parsed);
    const year = d.getUTCFullYear();
    if (year >= 2000 && year <= 2035) {
      const m = String(d.getUTCMonth() + 1).padStart(2, "0");
      const day = String(d.getUTCDate()).padStart(2, "0");
      return `${year}-${m}-${day}`;
    }
  }
  return undefined;
}

/**
 * Parses Bing Search RSS (`https://www.bing.com/search?format=rss&q=...`) XML items.
 * Zero-JS, zero-CAPTCHA, portable across Android WebView, browsers, and Node tests.
 */
export function parseBingRss(xml: string, maxResults: number): DiscoveryCandidate[] {
  if (!xml) return [];
  const out: DiscoveryCandidate[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null && out.length < maxResults) {
    const body = m[1] ?? "";
    const title = stripInlineTags(extractXmlTagText(body, "title"));
    const rawLink = extractXmlTagText(body, "link");
    const safeUrl = sanitizePublicSearchUrl(rawLink);
    if (!title || !safeUrl) continue;
    const rawDesc = extractXmlTagText(body, "description");
    const snippet = cleanSnippet(stripInlineTags(rawDesc));
    const pubDate = extractXmlTagText(body, "pubDate") || undefined;
    const publishedDate = normalizeShortIsoDate(pubDate);
    out.push({
      title,
      url: safeUrl,
      domain: extractSearchDomain(safeUrl),
      snippet,
      source: "bing_rss",
      ...(pubDate ? { publishedAt: pubDate } : {}),
      ...(publishedDate ? { publishedDate } : {}),
      score: 1.05 - out.length * 0.03,
    });
  }
  return out;
}

/**
 * Parses Google News RSS (`https://news.google.com/rss/search?q=...`) XML items.
 * Ideal for 2025/2026 updates, pricing changes, and changelogs.
 */
export function parseGoogleNewsRss(xml: string, maxResults: number): DiscoveryCandidate[] {
  if (!xml) return [];
  const out: DiscoveryCandidate[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null && out.length < maxResults) {
    const body = m[1] ?? "";
    const title = stripInlineTags(extractXmlTagText(body, "title"));
    const rawLink = extractXmlTagText(body, "link");
    const safeUrl = sanitizePublicSearchUrl(rawLink);
    if (!title || !safeUrl) continue;
    const rawDesc = extractXmlTagText(body, "description");
    const sourceUrlMatch = /<source\b[^>]*url=["']([^"']+)["'][^>]*>([\s\S]*?)<\/source>/i.exec(body);
    const sourceDomain = sourceUrlMatch?.[1] ? extractSearchDomain(sourceUrlMatch[1]) : "";
    const sourceLabel = sourceUrlMatch?.[2] ? stripInlineTags(unwrapCdata(sourceUrlMatch[2])) : "";
    const rawSnippet = stripInlineTags(rawDesc);
    const snippet = cleanSnippet(
      sourceLabel && rawSnippet && !rawSnippet.includes(sourceLabel)
        ? `${sourceLabel} — ${rawSnippet}`
        : rawSnippet || sourceLabel,
    );
    const pubDate = extractXmlTagText(body, "pubDate") || undefined;
    const publishedDate = normalizeShortIsoDate(pubDate);
    out.push({
      title,
      url: safeUrl,
      domain: sourceDomain || extractSearchDomain(safeUrl),
      snippet,
      source: "google_news_rss",
      ...(pubDate ? { publishedAt: pubDate } : {}),
      ...(publishedDate ? { publishedDate } : {}),
      score: 0.96 - out.length * 0.03,
    });
  }
  return out;
}

async function searchBingRss(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const url = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`;
  const res = await nativeSearchGet(url, {
    headers: {
      Accept: "application/rss+xml, application/xml, text/xml, */*;q=0.8",
      "Accept-Language": ARABIC_SCRIPT_RE.test(query) ? "ar,en;q=0.8" : "en-US,en;q=0.9",
    },
    timeoutMs: NATIVE_SEARCH_TIMEOUT_MS,
    signal,
    allowJinaFallback: false,
  });
  if (!res.ok) throw new Error(`Bing RSS HTTP ${res.status}`);
  return parseBingRss(res.text, maxResults);
}

async function searchGoogleNewsRss(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const res = await nativeSearchGet(url, {
    headers: {
      Accept: "application/rss+xml, application/xml, text/xml, */*;q=0.8",
    },
    timeoutMs: NATIVE_SEARCH_TIMEOUT_MS,
    signal,
    allowJinaFallback: false,
  });
  if (!res.ok) throw new Error(`Google News RSS HTTP ${res.status}`);
  return parseGoogleNewsRss(res.text, maxResults);
}

// Serialized Wikipedia rate limiter: max 1 concurrent call, min 500ms spacing between calls.
let wikipediaQueueTail: Promise<unknown> = Promise.resolve();
let wikipediaLastCallEndAt = 0;

function runSerializedWikipedia<T>(
  fn: () => Promise<T>,
  signal?: AbortSignal,
  minSpacingMs = WIKIPEDIA_MIN_SPACING_MS,
): Promise<T> {
  const task = wikipediaQueueTail
    .catch(() => undefined)
    .then(async () => {
      if (signal?.aborted) throw new Error("Aborted");
      const elapsed = Date.now() - wikipediaLastCallEndAt;
      const waitMs = Math.max(0, minSpacingMs - elapsed);
      if (waitMs > 0) {
        await sleepWithAbort(waitMs, signal);
        if (signal?.aborted) throw new Error("Aborted");
      }
      try {
        return await fn();
      } finally {
        wikipediaLastCallEndAt = Date.now();
      }
    });
  wikipediaQueueTail = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

class WikipediaRateLimitError extends Error {
  constructor() {
    super("Wikipedia HTTP 429");
    this.name = "WikipediaRateLimitError";
  }
}

async function searchWikipedia(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const lang = ARABIC_SCRIPT_RE.test(query) ? "ar" : "en";
  const baseHost = `https://${lang}.wikipedia.org`;
  const limit = Math.max(1, Math.min(5, maxResults));
  const openSearchUrl = `${baseHost}/w/api.php?action=opensearch&search=${encodeURIComponent(
    query,
  )}&limit=${limit}&namespace=0&format=json&origin=*`;

  const wikiHeaders: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": WIKIPEDIA_USER_AGENT,
    "Api-User-Agent": WIKIPEDIA_USER_AGENT,
  };

  let res;
  try {
    res = await runSerializedWikipedia(
      () =>
        nativeSearchGet(openSearchUrl, {
          headers: wikiHeaders,
          timeoutMs: NATIVE_SEARCH_TIMEOUT_MS,
          signal,
          allowJinaFallback: false,
        }),
      signal,
    );
  } catch (err) {
    if (signal?.aborted) throw err;
    console.debug("[YSearch] Wikipedia lookup degraded silently:", err instanceof Error ? err.message : err);
    return [];
  }

  if (res.status === 429) {
    console.debug("[YSearch] Wikipedia HTTP 429 — degrading silently without surfacing error.");
    throw new WikipediaRateLimitError();
  }
  if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);

  const data = JSON.parse(res.text) as [string, string[], string[], string[]];
  const titles = Array.isArray(data[1]) ? data[1] : [];
  const descriptions = Array.isArray(data[2]) ? data[2] : [];
  const urls = Array.isArray(data[3]) ? data[3] : [];

  const results: DiscoveryCandidate[] = [];
  for (let i = 0; i < titles.length && results.length < limit; i += 1) {
    const title = String(titles[i] ?? "").trim();
    const safeUrl = sanitizePublicSearchUrl(String(urls[i] ?? "").trim());
    if (!title || !safeUrl) continue;
    results.push({
      title,
      url: safeUrl,
      domain: `${lang}.wikipedia.org`,
      snippet: cleanSnippet(String(descriptions[i] ?? "")),
      source: "wikipedia",
      score: 0.9 - i * 0.04,
    });
  }

  const topTitle = titles[0]?.trim();
  if (topTitle && results[0] && results[0].snippet.length < 180 && !signal?.aborted) {
    try {
      const summaryUrl = `${baseHost}/api/rest_v1/page/summary/${encodeURIComponent(
        topTitle.replace(/ /g, "_"),
      )}`;
      const sumRes = await runSerializedWikipedia(
        () =>
          nativeSearchGet(summaryUrl, {
            headers: wikiHeaders,
            timeoutMs: 6_000,
            signal,
            allowJinaFallback: false,
          }),
        signal,
      );
      if (sumRes.ok) {
        const sumJson = JSON.parse(sumRes.text) as { extract?: string; timestamp?: string };
        if (typeof sumJson.extract === "string" && sumJson.extract.trim()) {
          results[0].snippet = cleanSnippet(sumJson.extract, 420);
        }
        const shortDate = normalizeShortIsoDate(sumJson.timestamp);
        if (shortDate) {
          results[0].updatedDate = shortDate;
          results[0].publishedAt = sumJson.timestamp;
        }
      } else if (sumRes.status === 429) {
        console.debug("[YSearch] Wikipedia summary HTTP 429 — keeping OpenSearch snippet silently.");
      }
    } catch {
      // OpenSearch item already valid; degrade silently
    }
  }

  return results;
}

async function searchGitHubRepos(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const limit = Math.max(1, Math.min(6, maxResults));
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(
    query,
  )}&sort=stars&order=desc&per_page=${limit}`;
  const res = await nativeSearchGet(url, {
    headers: { Accept: "application/vnd.github+json" },
    timeoutMs: NATIVE_SEARCH_TIMEOUT_MS,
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
  const out: DiscoveryCandidate[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    const safeUrl = sanitizePublicSearchUrl(String(item.html_url ?? ""));
    if (!safeUrl || !item.full_name) continue;
    const metaParts: string[] = [];
    if (item.language) metaParts.push(item.language);
    if (typeof item.stargazers_count === "number") {
      metaParts.push(`★ ${item.stargazers_count.toLocaleString()}`);
    }
    const desc = item.description ? String(item.description).trim() : "";
    out.push({
      title: item.full_name,
      url: safeUrl,
      domain: "github.com",
      snippet: cleanSnippet([metaParts.join(" · "), desc].filter(Boolean).join(" — ")),
      source: "github",
      publishedAt: item.updated_at,
      score: 0.88 - i * 0.04,
    });
  }
  return out;
}

async function searchHackerNews(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const limit = Math.max(1, Math.min(6, maxResults));
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
    query,
  )}&tags=story&hitsPerPage=${limit}`;
  const res = await nativeSearchGet(url, {
    headers: { Accept: "application/json" },
    timeoutMs: NATIVE_SEARCH_TIMEOUT_MS,
    signal,
  });
  if (!res.ok) throw new Error(`HackerNews HTTP ${res.status}`);

  const json = JSON.parse(res.text) as {
    hits?: Array<{
      objectID?: string;
      title?: string;
      url?: string | null;
      story_text?: string | null;
      points?: number | null;
      num_comments?: number | null;
      created_at?: string;
    }>;
  };
  const hits = Array.isArray(json.hits) ? json.hits : [];
  const out: DiscoveryCandidate[] = [];
  for (let i = 0; i < hits.length; i += 1) {
    const h = hits[i]!;
    const fallbackHnUrl = h.objectID
      ? `https://news.ycombinator.com/item?id=${encodeURIComponent(h.objectID)}`
      : "";
    const safeUrl = sanitizePublicSearchUrl(String(h.url || fallbackHnUrl));
    const title = String(h.title ?? "").trim();
    if (!safeUrl || !title) continue;

    const metaParts: string[] = [];
    if (typeof h.points === "number" && h.points > 0) metaParts.push(`${h.points} pts`);
    if (typeof h.num_comments === "number" && h.num_comments > 0) {
      metaParts.push(`${h.num_comments} comments`);
    }
    const textBody = h.story_text ? stripInlineTags(String(h.story_text)) : "";
    const snippet = cleanSnippet(
      [metaParts.length > 0 ? `HN (${metaParts.join(", ")})` : "HN discussion", textBody]
        .filter(Boolean)
        .join(" — "),
    );
    out.push({
      title,
      url: safeUrl,
      domain: extractSearchDomain(safeUrl),
      snippet,
      source: "hackernews",
      publishedAt: h.created_at,
      score: 0.86 - i * 0.03,
    });
  }
  return out;
}

async function searchArxiv(
  query: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const limit = Math.max(1, Math.min(6, maxResults));
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
    query,
  )}&start=0&max_results=${limit}&sortBy=relevance&sortOrder=descending`;
  const res = await nativeSearchGet(url, {
    headers: { Accept: "application/atom+xml,application/xml,text/xml" },
    timeoutMs: NATIVE_SEARCH_TIMEOUT_MS,
    signal,
  });
  if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);

  const out: DiscoveryCandidate[] = [];
  if (typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(res.text, "application/xml");
      const entries = doc.querySelectorAll("entry");
      entries.forEach((entry) => {
        if (out.length >= limit) return;
        const idRaw = entry.querySelector("id")?.textContent?.trim() ?? "";
        const safeUrl = sanitizePublicSearchUrl(idRaw.replace(/^http:\/\//i, "https://"));
        const title = (entry.querySelector("title")?.textContent ?? "")
          .replace(/\s+/g, " ")
          .trim();
        if (!title || !safeUrl) return;
        out.push({
          title,
          url: safeUrl,
          domain: "arxiv.org",
          snippet: cleanSnippet(entry.querySelector("summary")?.textContent ?? "", 360),
          source: "arxiv",
          publishedAt: entry.querySelector("published")?.textContent?.trim(),
          score: 0.85 - out.length * 0.03,
        });
      });
      if (out.length > 0) return out;
    } catch {
      // Fallback to regex below
    }
  }

  const entryRe = /<entry>([\s\S]*?)<\/entry>/gi;
  let em: RegExpExecArray | null;
  while ((em = entryRe.exec(res.text)) !== null && out.length < limit) {
    const body = em[1] ?? "";
    const idRaw = /<id>([\s\S]*?)<\/id>/i.exec(body)?.[1]?.trim() ?? "";
    const title = stripInlineTags(/<title>([\s\S]*?)<\/title>/i.exec(body)?.[1] ?? "");
    const summary = cleanSnippet(stripInlineTags(/<summary>([\s\S]*?)<\/summary>/i.exec(body)?.[1] ?? ""));
    const published = /<published>([\s\S]*?)<\/published>/i.exec(body)?.[1]?.trim();
    const safeUrl = sanitizePublicSearchUrl(idRaw.replace(/^http:\/\//i, "https://"));
    if (!title || !safeUrl) continue;
    out.push({
      title,
      url: safeUrl,
      domain: "arxiv.org",
      snippet: summary,
      source: "arxiv",
      publishedAt: published,
      score: 0.85 - out.length * 0.03,
    });
  }
  return out;
}

/* ==================== OPTIONAL BYOK PRO PROVIDERS ==================== */

async function searchTavilyByok(
  query: string,
  apiKey: string,
  maxResults: number,
  byokPost: ByokPostHandler,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const res = await byokPost(
    "https://api.tavily.com/search",
    { "Content-Type": "application/json", Accept: "application/json" },
    JSON.stringify({
      api_key: apiKey,
      query,
      max_results: Math.max(1, Math.min(10, maxResults)),
      search_depth: "basic",
      include_answer: false,
    }),
    10_000,
    signal,
  );
  if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
  const json = JSON.parse(res.text) as {
    results?: Array<{ title?: string; url?: string; content?: string; score?: number; published_date?: string }>;
  };
  return (json.results ?? [])
    .map((r, i) => {
      const safeUrl = sanitizePublicSearchUrl(String(r.url ?? ""));
      if (!safeUrl || !r.title) return null;
      return {
        title: String(r.title).trim(),
        url: safeUrl,
        domain: extractSearchDomain(safeUrl),
        snippet: cleanSnippet(String(r.content ?? "")),
        source: "tavily" as const,
        publishedAt: r.published_date,
        score: typeof r.score === "number" ? 1.2 + r.score * 0.3 : 1.3 - i * 0.03,
      } as DiscoveryCandidate;
    })
    .filter((x): x is DiscoveryCandidate => x !== null);
}

async function searchBraveByok(
  query: string,
  apiKey: string,
  maxResults: number,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const count = Math.max(1, Math.min(10, maxResults));
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`;
  const res = await nativeSearchGet(url, {
    headers: { Accept: "application/json", "X-Subscription-Token": apiKey },
    timeoutMs: 10_000,
    signal,
  });
  if (!res.ok) throw new Error(`Brave HTTP ${res.status}`);
  const json = JSON.parse(res.text) as {
    web?: { results?: Array<{ title?: string; url?: string; description?: string; age?: string }> };
  };
  return (json.web?.results ?? [])
    .map((r, i) => {
      const safeUrl = sanitizePublicSearchUrl(String(r.url ?? ""));
      if (!safeUrl || !r.title) return null;
      return {
        title: String(r.title).trim(),
        url: safeUrl,
        domain: extractSearchDomain(safeUrl),
        snippet: cleanSnippet(String(r.description ?? "")),
        source: "brave" as const,
        publishedAt: r.age,
        score: 1.25 - i * 0.03,
      } as DiscoveryCandidate;
    })
    .filter((x): x is DiscoveryCandidate => x !== null);
}

async function searchSerperByok(
  query: string,
  apiKey: string,
  maxResults: number,
  byokPost: ByokPostHandler,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const res = await byokPost(
    "https://google.serper.dev/search",
    { "Content-Type": "application/json", Accept: "application/json", "X-API-KEY": apiKey },
    JSON.stringify({ q: query, num: Math.max(1, Math.min(10, maxResults)) }),
    10_000,
    signal,
  );
  if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
  const json = JSON.parse(res.text) as {
    organic?: Array<{ title?: string; link?: string; snippet?: string; date?: string }>;
  };
  return (json.organic ?? [])
    .map((r, i) => {
      const safeUrl = sanitizePublicSearchUrl(String(r.link ?? ""));
      if (!safeUrl || !r.title) return null;
      return {
        title: String(r.title).trim(),
        url: safeUrl,
        domain: extractSearchDomain(safeUrl),
        snippet: cleanSnippet(String(r.snippet ?? "")),
        source: "serper" as const,
        publishedAt: r.date,
        score: 1.28 - i * 0.03,
      } as DiscoveryCandidate;
    })
    .filter((x): x is DiscoveryCandidate => x !== null);
}

async function searchExaByok(
  query: string,
  apiKey: string,
  maxResults: number,
  byokPost: ByokPostHandler,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const res = await byokPost(
    "https://api.exa.ai/search",
    { "Content-Type": "application/json", Accept: "application/json", "x-api-key": apiKey },
    JSON.stringify({
      query,
      numResults: Math.max(1, Math.min(10, maxResults)),
      contents: { text: { maxCharacters: 420 } },
    }),
    10_000,
    signal,
  );
  if (!res.ok) throw new Error(`Exa HTTP ${res.status}`);
  const json = JSON.parse(res.text) as {
    results?: Array<{ title?: string; url?: string; text?: string; publishedDate?: string; score?: number }>;
  };
  return (json.results ?? [])
    .map((r, i) => {
      const safeUrl = sanitizePublicSearchUrl(String(r.url ?? ""));
      if (!safeUrl || !r.title) return null;
      return {
        title: String(r.title).trim(),
        url: safeUrl,
        domain: extractSearchDomain(safeUrl),
        snippet: cleanSnippet(String(r.text ?? "")),
        source: "exa" as const,
        publishedAt: r.publishedDate,
        score: typeof r.score === "number" ? 1.22 + r.score * 0.2 : 1.24 - i * 0.03,
      } as DiscoveryCandidate;
    })
    .filter((x): x is DiscoveryCandidate => x !== null);
}

async function searchFirecrawlByok(
  query: string,
  apiKey: string,
  maxResults: number,
  byokPost: ByokPostHandler,
  signal?: AbortSignal,
): Promise<DiscoveryCandidate[]> {
  const res = await byokPost(
    "https://api.firecrawl.dev/v1/search",
    {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    JSON.stringify({ query, limit: Math.max(1, Math.min(10, maxResults)) }),
    10_000,
    signal,
  );
  if (!res.ok) throw new Error(`Firecrawl HTTP ${res.status}`);
  const json = JSON.parse(res.text) as {
    data?: Array<{ title?: string; url?: string; description?: string }>;
  };
  return (json.data ?? [])
    .map((r, i) => {
      const safeUrl = sanitizePublicSearchUrl(String(r.url ?? ""));
      if (!safeUrl || !r.title) return null;
      return {
        title: String(r.title).trim(),
        url: safeUrl,
        domain: extractSearchDomain(safeUrl),
        snippet: cleanSnippet(String(r.description ?? "")),
        source: "firecrawl" as const,
        score: 1.26 - i * 0.03,
      } as DiscoveryCandidate;
    })
    .filter((x): x is DiscoveryCandidate => x !== null);
}

/* ==================== AUTHORITY RANKING & DIVERSITY ==================== */

const TECH_DOMAIN_RE =
  /\b(database|db|sql|postgres|sqlite|libsql|serverless|cloud|api|sdk|hosting|deploy|llm|ai|model|framework|runtime|developer|saas|infra|infrastructure|backend|platform|compute|storage|cdn|edge|vector|auth|billing|tokens?)\b/i;

const RETAIL_HOMONYM_NOISE_RE =
  /\b(sneakers?|shoes?|footwear|apparel|clothing|hoodie|t-?shirt|jacket|jeans|boots|sandals|dress|jewelry|necklace|earrings?|boutique|add to cart|free shipping|size chart|checkout|myshopify|menswear|womenswear|streetwear|fashion|cosmetics?|lipstick|perfume|tattoo|signage|neon sign|led sign|neon lights?|neon tube|bar sign|cocktail|nightclub|casino|aquarium|fish|tetra)\b/i;

const RETAIL_DOMAIN_RE =
  /(shopify|etsy|ebay|poshmark|depop|stockx|goat\.com|grailed|farfetch|ssense|zalando|asos|nike|adidas|footlocker|neon\.ca|shopneon|shoes|apparel|fashion|sneaker|boutique|clothing)/i;

/**
 * Detects retail/fashion/lighting/fish homonym pages (e.g., a Canadian sneaker store
 * named "NEON" selling $96.99 shoes) when researching software/cloud/database/AI topics.
 */
export function isLikelyOffTopicHomonym(
  candidate: Pick<DiscoveryCandidate, "title" | "url" | "domain" | "snippet">,
  domainContext?: string,
): boolean {
  const ctx = (domainContext ?? "").trim();
  const isTechContext = ctx ? TECH_DOMAIN_RE.test(ctx) : false;
  // Also auto-detect obvious tech homonym traps even when domainContext wasn't provided
  const hay = `${candidate.domain} ${candidate.url} ${candidate.title} ${candidate.snippet}`.toLowerCase();
  const urlLower = candidate.url.toLowerCase();
  const domainLower = (candidate.domain || "").toLowerCase();
  const looksRetail =
    RETAIL_DOMAIN_RE.test(domainLower) ||
    RETAIL_DOMAIN_RE.test(urlLower) ||
    RETAIL_HOMONYM_NOISE_RE.test(hay);
  if (!looksRetail) return false;
  // If user is explicitly researching fashion/retail/signs, never filter them out
  if (ctx && RETAIL_HOMONYM_NOISE_RE.test(ctx)) return false;
  // If tech context is active (or snippet has zero tech words), reject retail noise
  if (isTechContext) return true;
  return !TECH_DOMAIN_RE.test(hay);
}

const ENTITY_GENERIC_QUALIFIERS = new Set([
  "serverless", "cloud", "database", "db", "platform", "api", "service", "inc", "ai", "app", "hq",
]);

function escapeRegexLiteral(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWordBoundaryMatch(haystack: string, token: string): boolean {
  const clean = token.trim().toLowerCase();
  if (!clean || clean.length < 2) return false;
  // Use word boundaries for alphanumeric tokens so "d1" doesn't match "pd10" and "neon" stays clean
  const pattern = `(?:^|[^a-z0-9])${escapeRegexLiteral(clean)}(?:$|[^a-z0-9])`;
  return new RegExp(pattern, "i").test(haystack);
}

export function matchEntitiesInCandidate(
  candidate: Pick<DiscoveryCandidate, "title" | "url" | "domain" | "snippet">,
  entities: ReadonlyArray<string>,
  domainContext?: string,
): string[] {
  if (!entities || entities.length === 0) return [];
  if (isLikelyOffTopicHomonym(candidate, domainContext)) return [];

  const haystack = `${candidate.domain} ${candidate.url} ${candidate.title} ${candidate.snippet}`.toLowerCase();
  const domainLower = (candidate.domain || "").toLowerCase();
  const matched: string[] = [];

  for (const entity of entities) {
    const clean = entity.trim().toLowerCase();
    if (!clean) continue;

    // 1. Direct full-phrase match (e.g. "cloudflare d1", "neon serverless postgres", "turso libsql")
    if (haystack.includes(clean)) {
      matched.push(entity);
      continue;
    }

    // 2. Dotted domain brand match (e.g. "fly.io" -> "fly")
    if (clean.includes(".")) {
      const root = clean.split(".")[0] ?? "";
      if (root.length >= 2 && hasWordBoundaryMatch(haystack, root)) {
        matched.push(entity);
        continue;
      }
    }

    // 3. Multi-word entity support (critical for LLM-extracted names like "Neon Serverless Postgres",
    //    "Turso libSQL", "Cloudflare D1"):
    const rawTokens = clean.split(/[^a-z0-9]+/i).filter(Boolean);
    if (rawTokens.length >= 2) {
      const brand = rawTokens[0]!;
      const specificTokens = rawTokens.slice(1).filter((t) => !ENTITY_GENERIC_QUALIFIERS.has(t));
      // Special case for "Cloudflare D1/R2/KV" — require BOTH "cloudflare" and the product code ("d1")
      if (brand === "cloudflare" && specificTokens.length > 0) {
        if (
          hasWordBoundaryMatch(haystack, "cloudflare") &&
          specificTokens.every((t) => hasWordBoundaryMatch(haystack, t))
        ) {
          matched.push(entity);
          continue;
        }
        continue;
      }
      // Match if official vendor domain hits brand (e.g. neon.com / neon.tech / turso.tech)
      if (brand.length >= 3 && hasWordBoundaryMatch(domainLower, brand)) {
        matched.push(entity);
        continue;
      }
      // Match if brand + at least one specific qualifier token appear (e.g. "turso" + "libsql", "neon" + "postgres")
      if (
        brand.length >= 3 &&
        hasWordBoundaryMatch(haystack, brand) &&
        (specificTokens.some((t) => hasWordBoundaryMatch(haystack, t)) ||
          TECH_DOMAIN_RE.test(haystack))
      ) {
        matched.push(entity);
        continue;
      }
    } else if (hasWordBoundaryMatch(haystack, clean)) {
      // Single-word entity: require word-boundary match (and for ambiguous "neon", require tech signal)
      if (clean === "neon" && !domainLower.includes("neon.com") && !domainLower.includes("neon.tech") && !TECH_DOMAIN_RE.test(haystack)) {
        continue;
      }
      matched.push(entity);
    }
  }
  return matched;
}

const DIRECT_VENDOR_PRICING_DOMAIN_RE =
  /(^|\.)(openai\.com|anthropic\.com|claude\.com|ai\.google\.dev|aistudio\.google\.com|deepseek\.com)$/i;

const INDIRECT_RESELLER_MIRROR_RE =
  /cloud\.google\.com\/vertex-ai|aws\.amazon\.com\/bedrock|azure\.microsoft\.com\/.*(?:openai|ai-foundry)|\/vertex-ai\//i;

const STRICT_ACADEMIC_QUERY_RE =
  /\b(arxiv|paper|study|research paper|algorithm|dataset|benchmark paper)\b|ورقة بحثية|دراسة علمية|بحث أكاديمي/i;

const STRICT_CODE_QUERY_RE =
  /\b(github|open[- ]?source|repo|repository|library|sdk|framework|npm|pip|cargo)\b|مفتوح المصدر|مستودع|مكتبة/i;

/**
 * Exports pure intent-gate helpers so tests can verify provider gating without network calls.
 */
export function shouldRunArxivProvider(
  query: string,
  mode: DiscoveryOptions["mode"],
  intent?: Partial<QueryIntent>,
): boolean {
  return mode === "academic" || Boolean(intent?.academic) || STRICT_ACADEMIC_QUERY_RE.test(query);
}

export function shouldRunGitHubProvider(
  query: string,
  mode: DiscoveryOptions["mode"],
  intent?: Partial<QueryIntent>,
): boolean {
  return mode === "code" || Boolean(intent?.code) || STRICT_CODE_QUERY_RE.test(query);
}

/**
 * Scores a candidate URL for authority, freshness, official-docs signals,
 * and entity relevance while penalizing SEO farms, login walls, stubs, and
 * (on direct pricing queries) indirect cloud reseller mirrors.
 */
export function scoreCandidateAuthority(
  candidate: DiscoveryCandidate,
  entities: ReadonlyArray<string> = [],
  intent?: Partial<QueryIntent>,
  domainContext?: string,
): number {
  let score = candidate.score ?? 0.65;
  const domain = (candidate.domain || extractSearchDomain(candidate.url)).toLowerCase();
  const urlLower = candidate.url.toLowerCase();
  let path = "";
  try {
    path = new URL(candidate.url).pathname.toLowerCase();
  } catch {
    path = urlLower;
  }
  const textCombined = `${candidate.title} ${candidate.snippet} ${candidate.publishedAt ?? ""}`;

  // Hard anti-homonym rejection (e.g. sneaker store "NEON" on a database query)
  if (isLikelyOffTopicHomonym(candidate, domainContext)) {
    return score - 2.0;
  }

  // Strong official-docs / primary-source boosts
  if (OFFICIAL_SUBDOMAIN_RE.test(domain)) score += 0.34;
  if (OFFICIAL_PATH_RE.test(path)) score += 0.24;
  if (domain === "github.com" || domain.endsWith(".github.com")) score += 0.22;
  if (domain === "arxiv.org" || domain.endsWith(".arxiv.org")) score += 0.24;
  if (domain.endsWith(".gov") || domain.endsWith(".edu")) score += 0.28;
  if (candidate.source === "wikipedia") score += 0.05;
  if (candidate.source === "hackernews") score += 0.1;

  // Freshness signals (2025/2026)
  if (FRESH_YEAR_RE.test(urlLower) || FRESH_YEAR_RE.test(textCombined)) {
    score += 0.2;
  } else if (OLD_YEAR_RE.test(textCombined) && !FRESH_YEAR_RE.test(textCombined)) {
    score -= 0.15;
  }

  // Entity relevance boost (especially official domain matching the entity brand token!)
  const matched = matchEntitiesInCandidate(candidate, entities, domainContext);
  if (matched.length > 0) {
    score += Math.min(0.28, matched.length * 0.14);
    for (const ent of matched) {
      const brandSlug = (ent.toLowerCase().split(/[^a-z0-9]+/)[0] ?? "").replace(/[^a-z0-9]/g, "");
      if (brandSlug.length >= 3 && domain.replace(/[^a-z0-9]/g, "").includes(brandSlug)) {
        score += 0.36; // Official vendor domain hit!
        break;
      }
    }
  }

  // For direct API/product pricing queries, boost direct vendor pricing/docs pages
  // and mildly penalize indirect cloud reseller mirrors (Vertex AI / Bedrock quotas)
  if (intent?.pricing || intent?.api) {
    if (DIRECT_VENDOR_PRICING_DOMAIN_RE.test(domain)) {
      score += 0.32;
    } else if (INDIRECT_RESELLER_MIRROR_RE.test(urlLower)) {
      const wantsReseller = entities.some((e) => /google cloud|aws|azure|vertex|bedrock/i.test(e));
      if (!wantsReseller) {
        score -= 0.24;
      }
    }
  }

  // Concrete numerical / pricing / limit density bonus
  if (/\$|\bfree tier\b|\bper month\b|\bper million\b|\brpm\b|\brpd\b|\btpm\b|\bmau\b|\b\d+\s*(gb|mb|ms|req|requests)\b/i.test(candidate.snippet)) {
    score += 0.12;
  }

  // Penalties for SEO farms, social login walls, and stubs
  if (LOW_QUALITY_DOMAIN_RE.test(urlLower)) score -= 0.65;
  if (SEO_FARM_DOMAIN_RE.test(domain)) score -= 0.25;
  if ((candidate.snippet || "").trim().length < 28) score -= 0.12;

  return score;
}

/**
 * Determines whether a source URL represents primary/official vendor documentation,
 * government/academic authority, or direct vendor pricing/spec pages.
 */
export function isOfficialSourceUrl(
  rawUrl: string,
  domain?: string,
  entities: ReadonlyArray<string> = [],
): boolean {
  const host = (domain || extractSearchDomain(rawUrl)).toLowerCase();
  if (!host) return false;
  if (host.endsWith(".gov") || host.endsWith(".edu")) return true;
  if (DIRECT_VENDOR_PRICING_DOMAIN_RE.test(host)) return true;

  let path = "";
  try {
    path = new URL(rawUrl).pathname.toLowerCase();
  } catch {
    path = rawUrl.toLowerCase();
  }

  const hostCompact = host.replace(/[^a-z0-9]/g, "");
  if (RETAIL_DOMAIN_RE.test(host)) return false;
  for (const ent of entities) {
    const slug = ent.toLowerCase().replace(/[^a-z0-9]/g, "");
    const brandSlug = (ent.toLowerCase().split(/[^a-z0-9]+/)[0] ?? "").replace(/[^a-z0-9]/g, "");
    const candidatesToCheck = brandSlug && brandSlug !== slug ? [slug, brandSlug] : [slug];
    for (const s of candidatesToCheck) {
      if (s.length >= 3 && hostCompact.includes(s)) {
        if (OFFICIAL_SUBDOMAIN_RE.test(host) || OFFICIAL_PATH_RE.test(path)) return true;
        // Direct root vendor domain (e.g. supabase.com, neon.com, turso.tech, vercel.com, render.com)
        const labels = host.split(".").filter(Boolean);
        const primaryLabel = labels.length >= 2 ? labels[labels.length - 2] ?? "" : labels[0] ?? "";
        if (primaryLabel.replace(/[^a-z0-9]/g, "") === s) return true;
      }
    }
  }

  if (OFFICIAL_SUBDOMAIN_RE.test(host) && OFFICIAL_PATH_RE.test(path)) return true;
  return false;
}

/**
 * Deduplicates canonically, ranks by authority, enforces domain diversity (max 2 per hostname),
 * filters zero-relevance off-topic items when sufficient entity-matched hits exist,
 * and ensures every extracted entity receives fair representation when multiple entities exist.
 */
export function rankAndDiversifyCandidates(
  rawCandidates: ReadonlyArray<DiscoveryCandidate>,
  options: {
    entities?: ReadonlyArray<string>;
    intent?: Partial<QueryIntent>;
    maxResults: number;
    maxPerDomain?: number;
    dropZeroRelevanceWhenEntitiesPresent?: boolean;
    domainContext?: string;
  },
): DiscoveryCandidate[] {
  const entities = options.entities ?? [];
  const domainContext = options.domainContext;
  const maxResults = Math.max(1, options.maxResults);
  const maxPerDomain = Math.max(1, options.maxPerDomain ?? 2);

  // Check if all candidates naturally point to a single queried entity
  const singleSiteMode = entities.length === 1 && maxPerDomain > 2;
  const effectivePerDomain = singleSiteMode ? maxPerDomain : Math.min(2, maxPerDomain);

  // 1. Canonical deduplication + cross-source corroboration boost
  const byKey = new Map<string, DiscoveryCandidate & { hitCount: number }>();
  for (const item of rawCandidates) {
    const safeUrl = sanitizePublicSearchUrl(item.url);
    if (!safeUrl || !item.title) continue;
    const key = normalizeCanonicalUrl(safeUrl);
    const domain = (item.domain || extractSearchDomain(safeUrl)).toLowerCase();
    // Drop obvious retail/fashion homonyms early when researching software/tech
    if (isLikelyOffTopicHomonym({ title: item.title, url: safeUrl, domain, snippet: item.snippet }, domainContext)) {
      continue;
    }
    const matchedEntities = matchEntitiesInCandidate(
      { title: item.title, url: safeUrl, domain, snippet: item.snippet },
      entities,
      domainContext,
    );
    const computedScore = scoreCandidateAuthority(
      { ...item, url: safeUrl, domain },
      entities,
      options.intent,
      domainContext,
    );
    const publishedDate = item.publishedDate || normalizeShortIsoDate(item.publishedAt);
    const updatedDate = item.updatedDate;
    const isOfficial =
      typeof item.isOfficial === "boolean"
        ? item.isOfficial
        : isOfficialSourceUrl(safeUrl, domain, entities);

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        ...item,
        url: safeUrl,
        domain,
        ...(publishedDate ? { publishedDate } : {}),
        ...(updatedDate ? { updatedDate } : {}),
        isOfficial,
        score: computedScore,
        matchedEntities,
        hitCount: 1,
      });
      continue;
    }

    const bestSnippet =
      item.snippet.length >= existing.snippet.length ? item.snippet : existing.snippet;
    const bestTitle =
      item.title.length >= existing.title.length ? item.title : existing.title;
    const mergedEntities = Array.from(
      new Set([...(existing.matchedEntities ?? []), ...matchedEntities]),
    );
    const baseBest = Math.max(existing.score ?? 0, computedScore);
    const bestPublishedDate = publishedDate || existing.publishedDate;
    const bestUpdatedDate = updatedDate || existing.updatedDate;
    byKey.set(key, {
      ...(computedScore > (existing.score ?? 0) ? item : existing),
      url: safeUrl,
      domain,
      title: bestTitle,
      snippet: bestSnippet,
      ...(bestPublishedDate ? { publishedDate: bestPublishedDate } : {}),
      ...(bestUpdatedDate ? { updatedDate: bestUpdatedDate } : {}),
      isOfficial: Boolean(existing.isOfficial || isOfficial),
      matchedEntities: mergedEntities,
      hitCount: existing.hitCount + 1,
      score: baseBest + 0.08, // corroboration bonus
    });
  }

  let pool = Array.from(byKey.values()).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  // Filter out clearly low-quality or zero-relevance off-topic domains when we have entity matches
  if (entities.length > 0 && options.dropZeroRelevanceWhenEntitiesPresent) {
    const relevant = pool.filter(
      (c) => (c.matchedEntities ?? []).length > 0 && !LOW_QUALITY_DOMAIN_RE.test(c.url.toLowerCase()),
    );
    if (relevant.length >= Math.min(8, maxResults)) {
      pool = relevant;
    }
  }

  const selected: DiscoveryCandidate[] = [];
  const selectedKeys = new Set<string>();
  const domainCounts = new Map<string, number>();

  const tryPick = (cand: DiscoveryCandidate): boolean => {
    const key = normalizeCanonicalUrl(cand.url);
    if (selectedKeys.has(key)) return false;
    const host = cand.domain || extractSearchDomain(cand.url);
    const count = domainCounts.get(host) ?? 0;
    if (count >= effectivePerDomain) return false;
    selected.push({
      title: cand.title,
      url: cand.url,
      domain: host,
      snippet: cand.snippet,
      source: cand.source,
      ...(cand.publishedAt ? { publishedAt: cand.publishedAt } : {}),
      ...(cand.publishedDate ? { publishedDate: cand.publishedDate } : {}),
      ...(cand.updatedDate ? { updatedDate: cand.updatedDate } : {}),
      isOfficial: Boolean(cand.isOfficial),
      score: cand.score,
      matchedEntities: cand.matchedEntities,
    });
    selectedKeys.add(key);
    domainCounts.set(host, count + 1);
    return true;
  };

  // 2. STRICT EQUAL per-entity reservation: round-robin up to floor(maxResults / entities.length)
  //    (minimum 2-3 slots even on small limits) so Entities #3 & #4 NEVER get starved!
  if (entities.length >= 2) {
    const equalQuota =
      maxResults >= 24
        ? Math.max(3, Math.floor(maxResults / entities.length))
        : Math.max(2, Math.floor(maxResults / entities.length));
    for (let slot = 0; slot < equalQuota; slot += 1) {
      for (const entity of entities) {
        if (selected.length >= maxResults) break;
        const match = pool.find(
          (c) =>
            !selectedKeys.has(normalizeCanonicalUrl(c.url)) &&
            (c.matchedEntities ?? []).includes(entity) &&
            (domainCounts.get(c.domain) ?? 0) < effectivePerDomain,
        );
        if (match) tryPick(match);
      }
    }
  }

  // 3. Fill remaining slots by authority score respecting domain diversity
  for (const cand of pool) {
    if (selected.length >= maxResults) break;
    tryPick(cand);
  }

  return selected;
}

/**
 * Checks which target entities have fewer than `minSources` results OR zero deep-read pages.
 */
export function detectMissingEntities(
  entities: ReadonlyArray<string>,
  results: ReadonlyArray<DiscoveryCandidate>,
  readUrls: ReadonlySet<string>,
  minSources = 2,
): string[] {
  if (!entities || entities.length === 0) return [];
  const normalizedRead = new Set(Array.from(readUrls).map((u) => normalizeCanonicalUrl(u)));
  const missing: string[] = [];

  for (const entity of entities) {
    const matched = results.filter((r) =>
      matchEntitiesInCandidate(r, [entity]).length > 0,
    );
    const hasReadPage = matched.some((r) => normalizedRead.has(normalizeCanonicalUrl(r.url)));
    if (matched.length < minSources || !hasReadPage) {
      missing.push(entity);
    }
  }

  return missing;
}

/* ==================== STAGGERED MULTI-ENGINE ORCHESTRATOR ==================== */

type SearchTask = {
  source: DiscoverySourceId;
  query: string;
  run: () => Promise<DiscoveryCandidate[]>;
};

export async function discoverSources(
  options: DiscoveryOptions,
): Promise<{
  results: DiscoveryCandidate[];
  diagnostics: DiscoveryDiagnostic[];
  wikipediaQueriesUsed: number;
}> {
  const queries = options.queries.map((q) => q.trim()).filter(Boolean);
  if (queries.length === 0) {
    return { results: [], diagnostics: [], wikipediaQueriesUsed: 0 };
  }

  const entities = options.entities ?? [];
  const freeSet = new Set(
    options.enabledFreeSources ?? ["duckduckgo", "wikipedia", "github", "arxiv", "hackernews"],
  );
  // Always keep hackernews active in Deep mode as zero-key developer reality-check signal
  const allowHn = freeSet.has("hackernews") || options.mode === "deep";
  const perQueryLimit = options.mode === "deep" ? 10 : Math.max(4, Math.min(8, options.maxResults));
  const primaryQuery = queries[0]!;
  const byok = options.byokKeys ?? {};
  const tasks: SearchTask[] = [];
  let wikipediaQueriesUsed = 0;

  // 1. Optional legacy BYOK hooks (NOT passed by Deep Research v3 — strictly zero-key!)
  for (const q of queries.slice(0, options.mode === "deep" ? 3 : 1)) {
    if (byok.tavily && options.byokPost) {
      const k = byok.tavily;
      const post = options.byokPost;
      tasks.push({
        source: "tavily",
        query: q,
        run: () => searchTavilyByok(q, k, perQueryLimit, post, options.signal),
      });
    }
    if (byok.brave) {
      const k = byok.brave;
      tasks.push({
        source: "brave",
        query: q,
        run: () => searchBraveByok(q, k, perQueryLimit, options.signal),
      });
    }
    if (byok.serper && options.byokPost) {
      const k = byok.serper;
      const post = options.byokPost;
      tasks.push({
        source: "serper",
        query: q,
        run: () => searchSerperByok(q, k, perQueryLimit, post, options.signal),
      });
    }
    if (byok.exa && options.byokPost) {
      const k = byok.exa;
      const post = options.byokPost;
      tasks.push({
        source: "exa",
        query: q,
        run: () => searchExaByok(q, k, perQueryLimit, post, options.signal),
      });
    }
    if (byok.firecrawl && options.byokPost) {
      const k = byok.firecrawl;
      const post = options.byokPost;
      tasks.push({
        source: "firecrawl",
        query: q,
        run: () => searchFirecrawlByok(q, k, perQueryLimit, post, options.signal),
      });
    }
  }

  // 2. Zero-key DuckDuckGo HTML (with Lite fallback) across ALL planned sub-queries
  if (freeSet.has("duckduckgo")) {
    for (const q of queries) {
      tasks.push({
        source: "duckduckgo",
        query: q,
        run: () => searchDuckDuckGoWithFallback(q, perQueryLimit, options.signal),
      });
    }
  }

  // 2b. Zero-CAPTCHA Bing Search RSS across planned sub-queries (always active alongside DDG)
  for (const q of options.mode === "deep" ? queries : queries.slice(0, 1)) {
    tasks.push({
      source: "bing_rss",
      query: q,
      run: () => searchBingRss(q, perQueryLimit, options.signal),
    });
  }

  // 2c. Google News RSS for freshness, 2025/2026 updates, changelogs, and deep research
  if (options.mode === "deep" || options.intent?.freshness || options.intent?.comparison) {
    const newsQueries =
      options.mode === "deep"
        ? entities.length >= 2
          ? [
              `${entities.slice(0, 2).join(" ")} 2025 2026`,
              entities.length >= 4
                ? `${entities.slice(2, 4).join(" ")} 2025 2026`
                : primaryQuery,
            ]
          : [primaryQuery]
        : [primaryQuery];
    for (const nq of newsQueries) {
      tasks.push({
        source: "google_news_rss",
        query: nq,
        run: () => searchGoogleNewsRss(nq, options.mode === "deep" ? 8 : 4, options.signal),
      });
    }
  }

  // 3. Companion zero-key authority APIs
  // Wikipedia: strictly rate-limited (max 1 concurrent, >=500ms spacing, <=2 queries per Deep run)
  const wikiBudget =
    options.skipWikipedia
      ? 0
      : typeof options.wikipediaQueryBudget === "number"
        ? Math.max(0, options.wikipediaQueryBudget)
        : options.mode === "deep"
          ? WIKIPEDIA_MAX_QUERIES_DEEP
          : 1;

  if (freeSet.has("wikipedia") && wikiBudget > 0) {
    if (options.mode === "deep" && entities.length > 0) {
      for (const ent of entities.slice(0, Math.min(WIKIPEDIA_MAX_QUERIES_DEEP, wikiBudget))) {
        wikipediaQueriesUsed += 1;
        tasks.push({
          source: "wikipedia",
          query: ent,
          run: () => searchWikipedia(ent, 2, options.signal),
        });
      }
    } else {
      wikipediaQueriesUsed += 1;
      tasks.push({
        source: "wikipedia",
        query: primaryQuery,
        run: () => searchWikipedia(primaryQuery, options.mode === "deep" ? 3 : 3, options.signal),
      });
    }
  }

  if (freeSet.has("github") && shouldRunGitHubProvider(primaryQuery, options.mode, options.intent)) {
    const ghQuery = entities.length >= 2 ? entities[0]! : primaryQuery;
    tasks.push({
      source: "github",
      query: ghQuery,
      run: () => searchGitHubRepos(ghQuery, 4, options.signal),
    });
  }

  if (allowHn && (options.mode === "deep" || options.intent?.traps || options.intent?.limits || options.intent?.pricing)) {
    const hnQuery = entities.length >= 2 ? `${entities[0]} ${entities[1]} limits pricing` : primaryQuery;
    tasks.push({
      source: "hackernews",
      query: hnQuery,
      run: () => searchHackerNews(hnQuery, options.mode === "deep" ? 6 : 3, options.signal),
    });
    if (options.mode === "deep" && entities.length >= 3) {
      tasks.push({
        source: "hackernews",
        query: `${entities[2]} ${entities[3] ?? ""} limits pricing`.trim(),
        run: () => searchHackerNews(`${entities[2]} ${entities[3] ?? ""} limits pricing`.trim(), 5, options.signal),
      });
    }
  }

  if (freeSet.has("arxiv") && shouldRunArxivProvider(primaryQuery, options.mode, options.intent)) {
    tasks.push({
      source: "arxiv",
      query: primaryQuery,
      run: () => searchArxiv(primaryQuery, 4, options.signal),
    });
  }

  // Fallback: ensure at least one free engine runs even if user toggled off DDG
  if (tasks.length === 0) {
    if (!options.skipWikipedia) {
      wikipediaQueriesUsed += 1;
      tasks.push({
        source: "wikipedia",
        query: primaryQuery,
        run: () => searchWikipedia(primaryQuery, 4, options.signal),
      });
    }
    tasks.push({
      source: "hackernews",
      query: primaryQuery,
      run: () => searchHackerNews(primaryQuery, 4, options.signal),
    });
  }

  const concurrency = options.concurrency ?? DISCOVERY_WAVE_CONCURRENCY;
  const waveSpacingMs = options.waveSpacingMs ?? DISCOVERY_WAVE_SPACING_MS;
  const settled = await mapWithStaggeredWaves(
    tasks,
    concurrency,
    waveSpacingMs,
    async (task) => {
      const t0 = Date.now();
      try {
        const items = await task.run();
        return {
          diag: {
            source: task.source,
            ok: true,
            count: items.length,
            latencyMs: Date.now() - t0,
          } satisfies DiscoveryDiagnostic,
          items,
        };
      } catch (err) {
        if (err instanceof WikipediaRateLimitError) {
          // Silent degradation: never expose scary Wikipedia 429 banner to users.
          return {
            diag: {
              source: task.source,
              ok: false,
              count: 0,
              latencyMs: Date.now() - t0,
              silent: true,
            } satisfies DiscoveryDiagnostic,
            items: [] as DiscoveryCandidate[],
          };
        }
        return {
          diag: {
            source: task.source,
            ok: false,
            count: 0,
            latencyMs: Date.now() - t0,
            error: err instanceof Error ? err.message : "Source request failed",
          } satisfies DiscoveryDiagnostic,
          items: [] as DiscoveryCandidate[],
        };
      }
    },
    options.signal,
  );

  const diagnostics: DiscoveryDiagnostic[] = [];
  const allItems: DiscoveryCandidate[] = [];
  for (const entry of settled) {
    if (entry.status === "fulfilled") {
      diagnostics.push(entry.value.diag);
      allItems.push(...entry.value.items);
    }
  }

  const results = rankAndDiversifyCandidates(allItems, {
    entities,
    intent: options.intent,
    maxResults: options.maxResults,
    maxPerDomain: options.maxPerDomain ?? (options.mode === "deep" ? 3 : 2),
    dropZeroRelevanceWhenEntitiesPresent: options.mode === "deep",
    domainContext: options.domainContext,
  });

  return { results, diagnostics, wikipediaQueriesUsed };
}
