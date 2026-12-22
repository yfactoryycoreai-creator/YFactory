/**
 * Parallel Deep Page Reader + Zero-Dependency Structured HTML Extractor + Local BM25 Ranker.
 *
 * Pure TypeScript, zero external dependencies — runs identically on Android WebView,
 * desktop browsers, and Node.js. Preserves tables, headings, numbers, and Arabic/Latin
 * terms so lightweight models (e.g. Gemini 3.5 Flash Lite) receive ultra-dense evidence.
 */

import {
  extractSearchDomain,
  NATIVE_PAGE_READ_TIMEOUT_MS,
  nativeSearchGet,
} from "./nativeSearchFetch";
import {
  isOfficialSourceUrl,
  mapWithStaggeredWaves,
  matchEntitiesInCandidate,
  normalizeCanonicalUrl,
  normalizeShortIsoDate,
  type DiscoveryCandidate,
} from "./sourceDiscovery";

export const DEEP_READ_MAX_HTML_BYTES = 500_000;
export const DEEP_READ_CHUNK_SIZE = 1_200;
export const DEEP_READ_CHUNK_OVERLAP = 150;
export const DEEP_READ_TOTAL_EVIDENCE_BUDGET = 34_000;
export const DEEP_READ_PRIMARY_MAX_CHARS = 4_800;
export const DEEP_READ_SECONDARY_MAX_CHARS = 2_300;
export const DEEP_READ_MIN_SUCCESS_CHARS = 300;

export type RankedPassage = {
  text: string;
  score: number;
  index: number;
  band?: "top" | "middle" | "bottom";
};

export type DeepReadPageResult = {
  url: string;
  domain: string;
  title: string;
  passages: RankedPassage[];
  evidenceText: string;
  rawCharCount: number;
  fetchedAt: number;
  transport: "capacitor-http" | "web-fetch" | "jina-fallback";
  publishedDate?: string;
  updatedDate?: string;
  isOfficial?: boolean;
  /** Up to 2 same-origin internal companion URLs (pricing/billing/limits/specs/docs/faq) discovered while parsing primary pages. */
  discoveredLinks?: string[];
};

const PRICING_OR_LIMITS_QUERY_RE =
  /\b(pricing|price|prices|cost|costs|free tier|free plan|rate limit|rate limits|token|tokens|quota|quotas|limits?)\b|سعر|تسعير|أسعار|اسعار|مجانية|مجاني|حدود|حد/i;

const CONCRETE_METRIC_TOKEN_RE =
  /\$|€|\b(?:USD|RPM|RPD|TPM|million|GB|MB)\b|\/mo\b|شهر/gi;

const NUMERIC_PRICING_FIGURE_RE =
  /\$\s*\d+(?:[.,]\d+)?|€\s*\d+(?:[.,]\d+)?|\b\d+(?:[.,]\d+)?\s*(?:USD|EUR|\/1M|\/M|per\s+1M|per\s+million|RPM|RPD|TPM|GB|MB|\/mo)\b/gi;

const SPA_OR_CHALLENGE_RE =
  /enable\s+javascript|just\s+a\s+moment|checking\s+your\s+browser|<div[^>]+id=["'](?:root|app|__next)["'][^>]*>\s*<\/div>/i;

const NEXT_DATA_RE = /__NEXT_DATA__/i;

export const JINA_FALLBACK_TIMEOUT_MS = 12_000;

export function isPricingOrLimitsQuery(query: string): boolean {
  return PRICING_OR_LIMITS_QUERY_RE.test(query);
}

export function countConcreteMetricTokens(text: string): number {
  if (!text) return 0;
  const matches = text.match(CONCRETE_METRIC_TOKEN_RE);
  return matches ? matches.length : 0;
}

export function countNumericPricingEvidence(text: string): number {
  if (!text) return 0;
  const matches = text.match(NUMERIC_PRICING_FIGURE_RE);
  return matches ? matches.length : 0;
}

/**
 * Strips Jina Reader boilerplate headers (`Title:`, `URL Source:`, `Published Time:`, `Markdown Content:`).
 * Captures `Published Time:` so deep-read metadata retains publication dates.
 */
export function stripJinaBoilerplate(raw: string): {
  title?: string;
  publishedDate?: string;
  content: string;
} {
  if (!raw) return { content: "" };
  let title: string | undefined;
  let publishedDate: string | undefined;
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  let idx = 0;

  while (idx < Math.min(lines.length, 15)) {
    const line = (lines[idx] ?? "").trim();
    if (!line) {
      idx += 1;
      continue;
    }
    if (/^Title:\s*/i.test(line)) {
      const parsed = line.replace(/^Title:\s*/i, "").trim();
      if (parsed) title = parsed.slice(0, 180);
      idx += 1;
      continue;
    }
    if (/^Published Time:\s*/i.test(line)) {
      const parsed = line.replace(/^Published Time:\s*/i, "").trim();
      publishedDate = normalizeShortIsoDate(parsed);
      idx += 1;
      continue;
    }
    if (/^(?:URL Source|Warning|Target URL):\s*/i.test(line)) {
      idx += 1;
      continue;
    }
    if (/^Markdown Content:\s*$/i.test(line)) {
      idx += 1;
      break;
    }
    if (/^Markdown Content:\s*/i.test(line)) {
      lines[idx] = line.replace(/^Markdown Content:\s*/i, "");
      break;
    }
    break;
  }

  return {
    ...(title ? { title } : {}),
    ...(publishedDate ? { publishedDate } : {}),
    content: lines.slice(idx).join("\n").trim(),
  };
}

/**
 * Extracts `publishedDate` and `updatedDate` (YYYY-MM-DD) from raw HTML using
 * OpenGraph/meta tags, JSON-LD `datePublished`/`dateModified`, `<time datetime>`,
 * and visible header/update labels. Pure TS, bounded scan for mobile RAM safety.
 */
export function extractDatesFromHtml(
  rawHtml: string,
  visibleText = "",
): { publishedDate?: string; updatedDate?: string } {
  const sample = rawHtml.slice(0, 140_000);
  let publishedDate: string | undefined;
  let updatedDate: string | undefined;

  const pickMeta = (attrPattern: string): string | undefined => {
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name|itemprop)=["'](?:${attrPattern})["'][^>]+content=["']([^"']+)["'][^>]*>`,
      "i",
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name|itemprop)=["'](?:${attrPattern})["'][^>]*>`,
      "i",
    );
    const m = re1.exec(sample) || re2.exec(sample);
    return m?.[1] ? normalizeShortIsoDate(m[1]) : undefined;
  };

  publishedDate = pickMeta(
    "article:published_time|og:published_time|pubdate|publishdate|date|DC\\.date\\.issued|datePublished",
  );
  updatedDate = pickMeta(
    "article:modified_time|og:updated_time|last-modified|revised|DC\\.date\\.modified|dateModified",
  );

  // JSON-LD datePublished / dateModified
  if (!publishedDate) {
    const ldPub = /"datePublished"\s*:\s*"([^"]+)"/i.exec(sample);
    if (ldPub?.[1]) publishedDate = normalizeShortIsoDate(ldPub[1]);
  }
  if (!updatedDate) {
    const ldMod = /"dateModified"\s*:\s*"([^"]+)"/i.exec(sample);
    if (ldMod?.[1]) updatedDate = normalizeShortIsoDate(ldMod[1]);
  }

  // <time datetime="...">
  if (!publishedDate && !updatedDate) {
    const timeMatch = /<time\b[^>]*datetime=["']([^"']+)["'][^>]*>/i.exec(sample);
    if (timeMatch?.[1]) {
      publishedDate = normalizeShortIsoDate(timeMatch[1]);
    }
  }

  // Visible header/lead text patterns ("Last updated: March 2026", "Updated 2026-04-02")
  const textSample = (visibleText || "").slice(0, 2_000);
  if (!updatedDate && textSample) {
    const updMatch =
      /(?:last\s+updated|updated(?:\s+on)?|mis\s+[aà]\s+jour(?:\s+le)?|آخر\s+تحديث)[:\s]+([A-Za-z0-9,.\-/ ]{6,28})/i.exec(
        textSample,
      );
    if (updMatch?.[1]) {
      updatedDate = normalizeShortIsoDate(updMatch[1].trim());
    }
  }
  if (!publishedDate && textSample) {
    const pubMatch =
      /(?:published(?:\s+on)?|posted(?:\s+on)?|publi[eé](?:\s+le)?|نُشر(?:\s+في)?)[:\s]+([A-Za-z0-9,.\-/ ]{6,28})/i.exec(
        textSample,
      );
    if (pubMatch?.[1]) {
      publishedDate = normalizeShortIsoDate(pubMatch[1].trim());
    }
  }

  return {
    ...(publishedDate ? { publishedDate } : {}),
    ...(updatedDate ? { updatedDate } : {}),
  };
}

/**
 * Detects JS-rendered SPA shells, bot challenges, or pricing pages missing concrete metric figures
 * so deepReader can automatically rescue them via `https://r.jina.ai/<url>`.
 */
export function shouldTriggerJinaSpaFallback(
  rawHtml: string,
  extractedText: string,
  query: string,
): boolean {
  const cleanLen = extractedText.trim().length;
  if (cleanLen < 900) return true;
  if (SPA_OR_CHALLENGE_RE.test(rawHtml)) return true;
  if (NEXT_DATA_RE.test(rawHtml) && cleanLen < 2_200) return true;
  if (isPricingOrLimitsQuery(query) && countConcreteMetricTokens(extractedText) < 2) {
    return true;
  }
  return false;
}

const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ARABIC_TATWEEL_RE = /\u0640/g;
const ALEF_VARIANTS_RE = /[أإآٱ]/g;
const TEH_MARBUTA_RE = /ة/g;
const ALEF_MAKSURA_RE = /ى/g;

const BM25_STOPWORDS = new Set([
  // English
  "the", "and", "for", "with", "from", "that", "this", "are", "was", "were", "will", "would",
  "could", "should", "have", "has", "had", "not", "but", "you", "your", "our", "their", "they",
  "them", "its", "can", "all", "any", "into", "more", "most", "also", "about", "when", "what",
  "where", "which", "who", "how", "why", "than", "then", "there", "here", "been", "being", "over",
  // French
  "les", "des", "une", "est", "sont", "pour", "avec", "dans", "sur", "par", "plus", "pas", "que",
  "qui", "quoi", "dont", "mais", "cette", "ces", "nous", "vous", "leurs", "aux", "tout", "comme",
  // Arabic (normalized)
  "في", "من", "الي", "على", "علي", "عن", "مع", "هذا", "هذه", "ذلك", "تلك", "التي", "الذي",
  "الذين", "ما", "هو", "هي", "هم", "كان", "كانت", "يكون", "او", "ان", "إن", "أن", "لا", "لم",
  "لن", "قد", "كل", "بين", "بعد", "قبل", "حتي", "حتى", "مثل", "غير", "فقط", "تم", "عند",
]);

const HTML_ENTITIES: Record<string, string> = {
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
  "&copy;": "©",
  "&euro;": "€",
  "&pound;": "£",
  "&yen;": "¥",
  "&times;": "×",
  "&minus;": "-",
};

function decodeHtmlEntities(input: string): string {
  if (!input) return "";
  return input
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|ndash|mdash|hellip|copy|euro|pound|yen|times|minus|#39|#x27);/gi, (m) => {
      return HTML_ENTITIES[m.toLowerCase()] ?? m;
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

function cleanCellText(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, " "))
    .replace(/\|/g, "/")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTitleFromHtml(html: string, fallback: string): string {
  try {
    const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (m && m[1]) {
      const cleaned = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, " "))
        .replace(/\s+/g, " ")
        .trim();
      if (cleaned) return cleaned.slice(0, 180);
    }
    const ogMatch =
      /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["'][^>]*>/i.exec(html) ||
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["'][^>]*>/i.exec(html);
    if (ogMatch && ogMatch[1]) {
      const cleaned = decodeHtmlEntities(ogMatch[1]).replace(/\s+/g, " ").trim();
      if (cleaned) return cleaned.slice(0, 180);
    }
  } catch {
    // Ignore title parse issues
  }
  return fallback;
}

/**
 * Strips boilerplate and converts HTML into clean, compact structured text.
 * Preserves tables as pipe-delimited rows, headings (`#`–`####`), list bullets, and numbers.
 * Never throws on malformed or truncated HTML; caps scan at ~350KB for mobile RAM safety.
 */
export function extractStructuredTextFromHtml(
  rawHtml: string,
  fallbackTitle = "",
): { title: string; text: string } {
  const safeInput = typeof rawHtml === "string" ? rawHtml : String(rawHtml ?? "");
  if (!safeInput.trim()) {
    return { title: fallbackTitle, text: "" };
  }

  // Cap raw HTML size before regex extraction so low-spec Android WebView RAM never spikes
  const html =
    safeInput.length > DEEP_READ_MAX_HTML_BYTES
      ? safeInput.slice(0, DEEP_READ_MAX_HTML_BYTES)
      : safeInput;

  const title = extractTitleFromHtml(html, fallbackTitle);

  let work = html;
  try {
    // 1. Remove HTML comments and heavy non-content tags
    work = work.replace(/<!--[\s\S]*?-->/g, " ");
    work = work.replace(
      /<(script|style|noscript|iframe|svg|canvas|object|embed|template|math|head)\b[^>]*>[\s\S]*?<\/\1>/gi,
      " ",
    );
    // Remove self-closing leftovers if markup was malformed/truncated
    work = work.replace(/<(script|style|noscript|iframe|svg)\b[^>]*>/gi, " ");

    // 2. Remove chrome/boilerplate sections (nav, footer, header, aside, form)
    work = work.replace(
      /<(nav|footer|header|aside|form)\b[^>]*>[\s\S]*?<\/\1>/gi,
      "\n",
    );

    // 3. Remove common cookie/consent/banner containers safely (single-pass bounded pattern)
    work = work.replace(
      /<(?:div|section)\b[^>]*(?:id|class)=["'][^"']*(?:cookie-banner|cookie-consent|onetrust|gdpr-banner|newsletter-popup|site-footer|site-header)[^"']*["'][^>]*>[\s\S]{0,4000}?<\/(?:div|section)>/gi,
      "\n",
    );

    // 4. Convert HTML tables to compact pipe-delimited Markdown rows so pricing & limits stay intact
    work = work.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_, tableInner: string) => {
      const rows: string[] = [];
      const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
      let trMatch: RegExpExecArray | null;
      while ((trMatch = trRe.exec(tableInner)) !== null && rows.length < 80) {
        const rowHtml = trMatch[1] ?? "";
        const cells: string[] = [];
        const cellRe = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
        let cm: RegExpExecArray | null;
        while ((cm = cellRe.exec(rowHtml)) !== null && cells.length < 12) {
          const cellText = cleanCellText(cm[2] ?? "");
          cells.push(cellText);
        }
        if (cells.some((c) => c.length > 0)) {
          rows.push(`| ${cells.join(" | ")} |`);
        }
      }
      return rows.length > 0 ? `\n\n${rows.join("\n")}\n\n` : "\n";
    });

    // 5. Preserve headings h1-h4
    work = work.replace(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl: string, inner: string) => {
      const heading = cleanCellText(inner);
      if (!heading) return "\n";
      const hashes = "#".repeat(Math.max(1, Math.min(4, Number(lvl) || 2)));
      return `\n\n${hashes} ${heading}\n`;
    });

    // 6. Preserve list items
    work = work.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner: string) => {
      const itemText = cleanCellText(inner);
      return itemText ? `\n- ${itemText}` : "\n";
    });

    // 7. Insert structural line breaks on block elements and <br>
    work = work.replace(/<br\s*\/?>/gi, "\n");
    work = work.replace(/<\/?(?:p|div|section|article|main|blockquote|pre|tr|dt|dd|hr)\b[^>]*>/gi, "\n");

    // 8. Strip remaining tags and decode entities
    work = work.replace(/<[^>]+>/g, " ");
    work = decodeHtmlEntities(work);
  } catch {
    // Ultra-safe last-resort strip if malformed markup ever triggered an unexpected issue
    work = decodeHtmlEntities(html.replace(/<[^>]+>/g, " "));
  }

  // 9. Clean whitespace while preserving structured lines (tables, headings, bullets)
  const lines = work
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\u00A0]+/g, " ").trim())
    .filter((line) => line.length > 0);

  // Drop exact consecutive duplicate lines (common in sticky mobile headers/tabs)
  const dedupedLines: string[] = [];
  for (const line of lines) {
    if (dedupedLines[dedupedLines.length - 1] === line) continue;
    dedupedLines.push(line);
  }

  return {
    title,
    text: dedupedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
  };
}

/* ==================== ARABIC + ENGLISH BM25 PASSAGE SCORER ==================== */

export function normalizeBm25Text(input: string): string {
  if (!input) return "";
  return input
    .toLowerCase()
    .replace(ARABIC_DIACRITICS_RE, "")
    .replace(ARABIC_TATWEEL_RE, "")
    .replace(ALEF_VARIANTS_RE, "ا")
    .replace(TEH_MARBUTA_RE, "ه")
    .replace(ALEF_MAKSURA_RE, "ي");
}

/**
 * Multilingual tokenizer preserving Arabic words (normalized), Latin/English words,
 * currency/pricing tokens (`$5`, `$20`), years (`2025`, `2026`), and units (`GB`, `ms`, `RPM`, `MAU`).
 */
export function tokenizeBm25(input: string): string[] {
  const norm = normalizeBm25Text(input);
  if (!norm) return [];
  const rawTokens = norm.match(/[\p{L}\p{N}$€%._+-]+/gu) ?? [];
  const out: string[] = [];

  for (const tok of rawTokens) {
    const cleaned = tok.replace(/^[._+-]+|[._+-]+$/g, "");
    if (!cleaned) continue;
    // Keep short meaningful technical tokens & units ($, gb, mb, ms, kb, ai, v2)
    const isNumberOrUnit =
      /\d/.test(cleaned) ||
      cleaned.includes("$") ||
      cleaned.includes("€") ||
      cleaned.includes("%") ||
      cleaned === "gb" ||
      cleaned === "mb" ||
      cleaned === "ms" ||
      cleaned === "kb" ||
      cleaned === "tb" ||
      cleaned === "rpm" ||
      cleaned === "rpd" ||
      cleaned === "tpm" ||
      cleaned === "mau" ||
      cleaned === "api" ||
      cleaned === "cpu" ||
      cleaned === "ram" ||
      cleaned === "sla";

    if (!isNumberOrUnit && cleaned.length < 2) continue;
    if (BM25_STOPWORDS.has(cleaned)) continue;
    out.push(cleaned);
  }

  return out;
}

const COMPANION_LINK_INTENT_RE =
  /\b(pricing|price|prices|billing|limits?|quotas?|plans?|specs?|specifications?|changelog|docs?|documentation|faq|tiers?|fees?|rates?|usage|overage|add[- ]?ons?|enterprise|compare|comparison|tarif|facturation)\b/i;

const BINARY_OR_NON_HTML_EXT_RE =
  /\.(pdf|zip|gz|tar|png|jpe?g|gif|webp|svg|ico|mp4|mp3|wav|woff2?|ttf|css|js|json|xml|exe|apk)(\?|#|$)/i;

/**
 * Passively extracts up to `maxLinks` (default 2) same-origin internal companion links
 * whose URL path or anchor text matches high-value missing-intent sections
 * (pricing, billing, limits, quotas, plans, specs, changelog, docs, faq).
 * 100% generic, bounded scan for mobile RAM safety.
 */
export function extractCompanionInternalLinks(
  rawSource: string,
  pageUrl: string,
  options: { maxLinks?: number; isMarkdown?: boolean } = {},
): string[] {
  const maxLinks = Math.max(0, Math.min(4, options.maxLinks ?? 2));
  if (!rawSource || !pageUrl || maxLinks === 0) return [];

  let base: URL;
  try {
    base = new URL(pageUrl);
    if (base.protocol !== "https:" && base.protocol !== "http:") return [];
  } catch {
    return [];
  }

  const selfKey = normalizeCanonicalUrl(base.href);
  const sample = rawSource.slice(0, 250_000);
  const scored = new Map<string, { url: string; score: number }>();

  const consider = (rawHref: string, anchorText: string) => {
    const href = (rawHref || "").trim();
    if (!href || href.startsWith("#") || /^(mailto|tel|javascript|data):/i.test(href)) {
      return;
    }
    let resolved: URL;
    try {
      resolved = new URL(href, base);
    } catch {
      return;
    }
    if (resolved.protocol !== "https:" && resolved.protocol !== "http:") return;
    if (resolved.origin !== base.origin) return;
    resolved.hash = "";
    const normalizedHref = resolved.href;
    if (BINARY_OR_NON_HTML_EXT_RE.test(normalizedHref)) return;
    const key = normalizeCanonicalUrl(normalizedHref);
    if (!key || key === selfKey) return;

    const pathAndQuery = `${resolved.pathname}${resolved.search}`;
    const cleanAnchor = anchorText.replace(/\s+/g, " ").trim().slice(0, 100);
    let score = 0;

    if (/\/(pricing|price|billing|limits?|quotas?|plans?|overage|usage|specs?|specifications?|tiers?|add[- ]?ons?)(\/|$|\?)/i.test(pathAndQuery)) {
      score += 4;
    } else if (COMPANION_LINK_INTENT_RE.test(pathAndQuery)) {
      score += 2.5;
    }
    if (COMPANION_LINK_INTENT_RE.test(cleanAnchor)) {
      score += 2;
    }
    if (/\b(pricing|billing|limits?|quotas?|plans?|overage|specs?|changelog)\b/i.test(cleanAnchor)) {
      score += 1;
    }
    // Slight bonus for concise documentation/pricing paths over deeply nested articles
    const depth = resolved.pathname.split("/").filter(Boolean).length;
    if (score > 0 && depth >= 1 && depth <= 4) {
      score += 0.5;
    }

    if (score <= 0) return;
    const existing = scored.get(key);
    if (!existing || score > existing.score) {
      scored.set(key, { url: normalizedHref, score });
    }
  };

  if (options.isMarkdown) {
    const mdLinkRe = /\[([^\]]{1,100})\]\(([^)\s]+)\)/g;
    let m: RegExpExecArray | null;
    let seen = 0;
    while ((m = mdLinkRe.exec(sample)) !== null && seen < 400) {
      seen += 1;
      consider(m[2] ?? "", m[1] ?? "");
    }
  } else {
    const htmlLinkRe = /<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi;
    let m: RegExpExecArray | null;
    let seen = 0;
    while ((m = htmlLinkRe.exec(sample)) !== null && seen < 400) {
      seen += 1;
      const anchor = decodeHtmlEntities((m[2] ?? "").replace(/<[^>]+>/g, " "));
      consider(m[1] ?? "", anchor);
    }
  }

  return Array.from(scored.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, maxLinks)
    .map((x) => x.url);
}

function isTableLine(line: string): boolean {
  const t = line.trim();
  return t.startsWith("|") && t.includes("|", 1);
}

/**
 * Splits structured text into ~1,200-char overlapping chunks (~150-char overlap),
 * keeping Markdown/HTML table blocks and multi-tier card sections intact instead of
 * slicing mid-table whenever possible.
 */
export function chunkStructuredText(
  text: string,
  chunkSize = DEEP_READ_CHUNK_SIZE,
  overlap = DEEP_READ_CHUNK_OVERLAP,
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const maxChunkWithTable = Math.round(chunkSize * 1.35);
  const maxChunks = 200;
  const chunks: string[] = [];
  let start = 0;

  while (start < clean.length && chunks.length < maxChunks) {
    let end = Math.min(clean.length, start + chunkSize);
    if (end < clean.length) {
      // Check if slicing at `end` would cut right through a pipe-delimited table block
      const lineStartAtEnd = clean.lastIndexOf("\n", end);
      const lineEndAtEnd = clean.indexOf("\n", end);
      const currentLine = clean.slice(
        lineStartAtEnd >= 0 ? lineStartAtEnd + 1 : 0,
        lineEndAtEnd >= 0 ? lineEndAtEnd : clean.length,
      );

      if (isTableLine(currentLine)) {
        // Extend forward to include the complete table block up to maxChunkWithTable
        let scanPos = lineEndAtEnd >= 0 ? lineEndAtEnd + 1 : clean.length;
        let tableEnd = lineEndAtEnd >= 0 ? lineEndAtEnd : clean.length;
        while (scanPos < clean.length && scanPos - start <= maxChunkWithTable) {
          const nextNl = clean.indexOf("\n", scanPos);
          const nextLine = clean.slice(scanPos, nextNl >= 0 ? nextNl : clean.length);
          if (!isTableLine(nextLine)) break;
          tableEnd = nextNl >= 0 ? nextNl : clean.length;
          if (nextNl < 0) break;
          scanPos = nextNl + 1;
        }
        if (tableEnd > start && tableEnd - start <= maxChunkWithTable) {
          end = tableEnd;
        } else if (lineStartAtEnd > start + chunkSize * 0.4) {
          // Table too tall: break cleanly on row newline boundary instead of mid-row
          end = lineStartAtEnd;
        }
      } else {
        const slice = clean.slice(start, end);
        const lastDoubleNl = slice.lastIndexOf("\n\n");
        const lastNewline = slice.lastIndexOf("\n");
        const lastSpace = slice.lastIndexOf(" ");
        if (lastDoubleNl > chunkSize * 0.5) {
          end = start + lastDoubleNl;
        } else if (lastNewline > chunkSize * 0.55) {
          end = start + lastNewline;
        } else if (lastSpace > chunkSize * 0.7) {
          end = start + lastSpace;
        }
      }
    }

    const piece = clean.slice(start, end).trim();
    if (piece.length >= 40 || chunks.length === 0) {
      chunks.push(piece);
    }

    if (end >= clean.length) break;
    let nextStart = Math.max(start + 1, end - overlap);
    // Align overlap start to a newline if one is nearby so table rows start cleanly
    const overlapNl = clean.indexOf("\n", nextStart);
    if (overlapNl >= nextStart && overlapNl < end - 20) {
      nextStart = overlapNl + 1;
    }
    start = nextStart;
  }

  return chunks;
}

const SECONDARY_TIER_HEADING_RE =
  /\b(pro|paid|starter|developer|team|business|scale|enterprise|overage|add[- ]?on|add[- ]?ons|usage|limits?|quotas?|specs?|specifications?|pricing|billing|fees?|rates?|base\s+fee|per\s+additional|beyond|exceed|tier|plan|plans|tarif|facturation|limites|forfait)\b|دفع|باقة|باقات|حدود|تكلفة|إضافي|اشتراك|تسعير/i;

const UNIT_METRIC_RICHNESS_RE =
  /\b\d+(?:[.,]\d+)?\s*(?:gb|mb|kb|tb|ms|sec|s|min|hr|h|rpm|rpd|tpm|mau|req|requests|calls|million|billion|%|k|m)\b|\$\s*\d+(?:[.,]\d+)?|€\s*\d+(?:[.,]\d+)?|£\s*\d+(?:[.,]\d+)?|\/(?:mo|month|yr|year|hr|hour|day|1m|m|gb|tb|req)\b/gi;

function computeEvidenceRichnessBoost(chunk: string): number {
  let boost = 0;
  // Numbers, currencies & units ($5, €10, 100k, 500MB, 2TB, 10ms, 50%, /mo, /year, million, billion)
  const numericHits = chunk.match(UNIT_METRIC_RICHNESS_RE);
  if (numericHits) {
    boost += Math.min(2.6, numericHits.length * 0.22);
  }
  // Fresh years boost
  if (/\b(2025|2026|2027)\b/.test(chunk)) {
    boost += 0.55;
  }
  // Pipe-delimited table rows carry high structured value
  const pipeLines = chunk.split("\n").filter((l) => isTableLine(l)).length;
  if (pipeLines >= 2) {
    boost += Math.min(2.4, pipeLines * 0.35);
  } else if (pipeLines === 1) {
    boost += 0.4;
  }
  // Secondary-tier, overage, add-on, billing, limits, and spec vocabulary
  if (SECONDARY_TIER_HEADING_RE.test(chunk)) {
    boost += 1.05;
  }
  if (/\b(free tier|free plan|cold start|timeout|egress|bandwidth|deprecated|included|per month|per year)\b/i.test(chunk)) {
    boost += 0.45;
  }
  return boost;
}

function getBandName(index: number, total: number): "top" | "middle" | "bottom" {
  const firstEnd = Math.ceil(total / 3);
  const secondEnd = Math.ceil((2 * total) / 3);
  if (index < firstEnd) return "top";
  if (index < secondEnd) return "middle";
  return "bottom";
}

function hasHighOverlap(candidateText: string, selectedTexts: ReadonlyArray<string>): boolean {
  const candNorm = normalizeBm25Text(candidateText).slice(0, 600);
  if (candNorm.length < 40) return false;
  const candTokens = new Set(tokenizeBm25(candNorm));
  if (candTokens.size < 4) return false;

  for (const prev of selectedTexts) {
    const prevNorm = normalizeBm25Text(prev).slice(0, 600);
    if (prevNorm === candNorm) return true;
    const prevTokens = new Set(tokenizeBm25(prevNorm));
    let inter = 0;
    for (const t of candTokens) {
      if (prevTokens.has(t)) inter += 1;
    }
    const ratio = inter / Math.max(1, Math.min(candTokens.size, prevTokens.size));
    if (ratio >= 0.82) return true;
  }
  return false;
}

/**
 * Ranks text chunks via Okapi BM25 + strong structured table/metric/tier-heading boost.
 * For primary/official pages or long pages (> 4,000 clean chars), uses stratified
 * Top / Middle / Bottom positional band selection so paid tiers, overage rates, and
 * bottom-of-page specification tables are never clipped out.
 */
export function rankPassagesWithBm25(
  text: string,
  query: string,
  options: {
    maxPassages?: number;
    maxCharsPerPage?: number;
    extraTerms?: ReadonlyArray<string>;
    isPrimaryOfficial?: boolean;
  } = {},
): RankedPassage[] {
  const isLongPage = text.trim().length > 4_000;
  const useStratified = Boolean(options.isPrimaryOfficial || isLongPage);
  const maxPassages = options.maxPassages ?? (options.isPrimaryOfficial ? 5 : 3);
  const maxCharsPerPage =
    options.maxCharsPerPage ??
    (options.isPrimaryOfficial ? DEEP_READ_PRIMARY_MAX_CHARS : DEEP_READ_SECONDARY_MAX_CHARS);

  const chunks = chunkStructuredText(text);
  if (chunks.length === 0) return [];

  const queryTermsRaw = [query, ...(options.extraTerms ?? [])].join(" ");
  const queryTerms = Array.from(new Set(tokenizeBm25(queryTermsRaw)));

  const tokenizedDocs = chunks.map((chunk) => {
    const tokens = tokenizeBm25(chunk);
    const tf = new Map<string, number>();
    for (const t of tokens) {
      tf.set(t, (tf.get(t) ?? 0) + 1);
    }
    return { tokens, tf, length: Math.max(1, tokens.length) };
  });

  const N = tokenizedDocs.length;
  const avgDl =
    tokenizedDocs.reduce((sum, d) => sum + d.length, 0) / Math.max(1, N);
  const k1 = 1.5;
  const b = 0.75;

  // Document frequency for each query term
  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const doc of tokenizedDocs) {
      if ((doc.tf.get(term) ?? 0) > 0) count += 1;
    }
    df.set(term, count);
  }

  const scored: RankedPassage[] = tokenizedDocs.map((doc, index) => {
    let bm25 = 0;
    for (const term of queryTerms) {
      const f = doc.tf.get(term) ?? 0;
      if (f === 0) continue;
      const n = df.get(term) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      const denom = f + k1 * (1 - b + b * (doc.length / Math.max(1, avgDl)));
      bm25 += idf * ((f * (k1 + 1)) / Math.max(1e-6, denom));
    }
    const richness = computeEvidenceRichnessBoost(chunks[index]!);
    const leadBoost = index === 0 ? 0.12 : index === 1 ? 0.06 : 0;
    return {
      text: chunks[index]!,
      score: bm25 + richness + leadBoost,
      index,
      band: getBandName(index, N),
    };
  });

  const selected: RankedPassage[] = [];
  const selectedIndices = new Set<number>();
  const selectedTexts: string[] = [];

  const trySelect = (p: RankedPassage | undefined): boolean => {
    if (!p || selectedIndices.has(p.index) || selected.length >= maxPassages) return false;
    if (hasHighOverlap(p.text, selectedTexts)) return false;
    selected.push(p);
    selectedIndices.add(p.index);
    selectedTexts.push(p.text);
    return true;
  };

  if (useStratified && N >= 6 && maxPassages >= 3) {
    // Stratified Top / Middle / Bottom band guarantee so mid/bottom tables aren't clipped
    const byBand: Record<"top" | "middle" | "bottom", RankedPassage[]> = {
      top: [],
      middle: [],
      bottom: [],
    };
    for (const s of scored) {
      byBand[s.band ?? "top"].push(s);
    }
    byBand.top.sort((a, bItem) => bItem.score - a.score);
    byBand.middle.sort((a, bItem) => bItem.score - a.score);
    byBand.bottom.sort((a, bItem) => bItem.score - a.score);

    // 1. Always reserve the strongest Top chunk
    trySelect(byBand.top[0]);
    // 2. Guarantee strongest Middle chunk when it has meaningful metrics/tables/score
    const bestMid = byBand.middle[0];
    if (bestMid && (bestMid.score >= 0.8 || isTableLine(bestMid.text) || UNIT_METRIC_RICHNESS_RE.test(bestMid.text))) {
      UNIT_METRIC_RICHNESS_RE.lastIndex = 0;
      trySelect(bestMid);
    }
    // 3. Guarantee strongest Bottom chunk when it has meaningful metrics/tables/score
    const bestBot = byBand.bottom[0];
    if (bestBot && (bestBot.score >= 0.8 || isTableLine(bestBot.text) || UNIT_METRIC_RICHNESS_RE.test(bestBot.text))) {
      UNIT_METRIC_RICHNESS_RE.lastIndex = 0;
      trySelect(bestBot);
    }
    UNIT_METRIC_RICHNESS_RE.lastIndex = 0;

    // 4. Fill remaining slots with highest-scoring chunks globally (preferring mid/bottom on close scores)
    const remainingPool = [...scored].sort((a, bItem) => bItem.score - a.score);
    for (const cand of remainingPool) {
      if (selected.length >= maxPassages) break;
      trySelect(cand);
    }
  } else {
    const sorted = [...scored].sort((a, bItem) => bItem.score - a.score);
    for (const cand of sorted) {
      if (selected.length >= maxPassages) break;
      trySelect(cand);
    }
    // Fallback if overlap filter skipped everything
    if (selected.length === 0 && sorted[0]) {
      selected.push(sorted[0]);
    }
  }

  // Enforce per-page character cap in priority order FIRST so low-scoring early chunks
  // can never starve high-scoring middle/bottom tables, then restore reading order.
  const kept: RankedPassage[] = [];
  let usedChars = 0;
  for (const p of selected) {
    if (usedChars >= maxCharsPerPage) break;
    const remaining = maxCharsPerPage - usedChars;
    if (remaining < 160 && kept.length > 0) break;
    const textSlice =
      p.text.length <= remaining ? p.text : `${p.text.slice(0, remaining).trimEnd()}…`;
    kept.push({ ...p, text: textSlice });
    usedChars += textSlice.length;
  }

  return kept.sort((a, bItem) => a.index - bItem.index);
}

/* ==================== TARGET SELECTION & PARALLEL READER ==================== */

function candidateHasStructuredPricingSignal(c: DiscoveryCandidate): boolean {
  const hay = `${c.title} ${c.url} ${c.snippet}`;
  return /\$|€|\b(?:2025|2026|pricing|changelog|per\s+million|rpm|rpd|tpm|free tier)\b/i.test(hay);
}

function isDirectOfficialPricingOrLimitsUrl(c: DiscoveryCandidate): boolean {
  const urlLower = c.url.toLowerCase();
  return Boolean(c.isOfficial) && /\/(pricing|price|plans|limits|quotas|rate-?limits|billing)(\/|$|\?|#)/i.test(urlLower);
}

/**
 * Picks up to `maxPages` (default 12) highest-authority URLs across distinct entities/domains:
 * - Strictly disqualifies URLs matching ZERO detected entities (or retail homonyms) when `entities.length > 0`.
 * - Strict equal round-robin slot reservation: guarantees EVERY entity gets equal deep-read slots,
 *   prioritizing direct official `/pricing` & `/limits` pages FIRST before general articles.
 */
export function selectDeepReadTargets(
  candidates: ReadonlyArray<DiscoveryCandidate>,
  entities: ReadonlyArray<string>,
  maxPages = 12,
  domainContext?: string,
): DiscoveryCandidate[] {
  // Pre-read entity relevance filter: kill off-topic noise & retail homonyms when entities are known
  const hasEntities = entities.length > 0;
  const eligible = hasEntities
    ? candidates.filter((c) => matchEntitiesInCandidate(c, entities, domainContext).length > 0)
    : [...candidates];

  const picked: DiscoveryCandidate[] = [];
  const seenUrl = new Set<string>();
  const seenDomain = new Set<string>();

  const tryAdd = (c: DiscoveryCandidate, allowSameDomain = false): boolean => {
    const key = normalizeCanonicalUrl(c.url);
    if (seenUrl.has(key)) return false;
    const host = (c.domain || extractSearchDomain(c.url)).toLowerCase();
    // Skip binary/non-readable file extensions
    if (/\.(pdf|zip|png|jpe?g|gif|webp|mp4|mp3|exe|apk)(\?|#|$)/i.test(c.url)) return false;
    if (!allowSameDomain && seenDomain.has(host)) return false;
    seenUrl.add(key);
    seenDomain.add(host);
    picked.push(c);
    return true;
  };

  if (hasEntities) {
    // Strict equal round-robin passes: e.g. 4 entities & 12 pages => 3 pages per entity!
    const equalPasses = Math.max(2, Math.floor(maxPages / entities.length));
    for (let pass = 0; pass < equalPasses && picked.length < maxPages; pass += 1) {
      for (const entity of entities) {
        if (picked.length >= maxPages) break;
        const matchesForEntity = eligible.filter(
          (c) =>
            !seenUrl.has(normalizeCanonicalUrl(c.url)) &&
            matchEntitiesInCandidate(c, [entity], domainContext).length > 0,
        );
        if (matchesForEntity.length === 0) continue;

        // Pass 0 strictly prefers official /pricing & /limits pages first (even same domain for /pricing + /limits pairs)
        const preferred =
          matchesForEntity.find((c) => isDirectOfficialPricingOrLimitsUrl(c)) ??
          matchesForEntity.find(
            (c) =>
              Boolean(c.isOfficial) &&
              !seenDomain.has((c.domain || extractSearchDomain(c.url)).toLowerCase()),
          ) ??
          matchesForEntity.find(
            (c) =>
              candidateHasStructuredPricingSignal(c) &&
              !seenDomain.has((c.domain || extractSearchDomain(c.url)).toLowerCase()),
          ) ??
          matchesForEntity.find(
            (c) => !seenDomain.has((c.domain || extractSearchDomain(c.url)).toLowerCase()),
          ) ??
          matchesForEntity.find((c) => candidateHasStructuredPricingSignal(c)) ??
          matchesForEntity[0];

        if (preferred) {
          const allowSame = isDirectOfficialPricingOrLimitsUrl(preferred);
          tryAdd(preferred, allowSame) || tryAdd(preferred, true);
        }
      }
    }
  }

  // Fill remaining slots with highest-authority distinct domains from eligible pool only
  for (const c of eligible) {
    if (picked.length >= maxPages) break;
    tryAdd(c, false);
  }

  // Relax domain uniqueness within eligible pool if slots remain
  if (picked.length < maxPages) {
    for (const c of eligible) {
      if (picked.length >= maxPages) break;
      tryAdd(c, true);
    }
  }

  return picked;
}

function isJinaExtractionBetter(
  jinaText: string,
  directText: string,
  query: string,
): boolean {
  const jinaClean = jinaText.trim();
  const directClean = directText.trim();
  if (jinaClean.length < 150) return false;
  if (directClean.length < 150) return true;

  const jinaMetrics = countConcreteMetricTokens(jinaClean);
  const directMetrics = countConcreteMetricTokens(directClean);
  if (isPricingOrLimitsQuery(query) && jinaMetrics > directMetrics) return true;
  if (jinaMetrics >= directMetrics + 2) return true;

  const jinaHasTable = jinaClean.includes("|") && /\|[-:\s]+\|/.test(jinaClean);
  const directHasTable = directClean.includes("|");
  if (jinaHasTable && !directHasTable) return true;

  return jinaClean.length > directClean.length * 1.15;
}

/**
 * Deep-reads target pages in calm staggered batches (concurrency = 3, spacing = 350ms)
 * to protect mobile RAM and avoid IP rate-limits. Rescues sparse/SPA/price-missing HTML
 * automatically via `https://r.jina.ai/<url>`, extracts publication/update dates, runs
 * local BM25 passage extraction, and discards raw HTML strings immediately.
 */
export async function deepReadPages(
  targets: ReadonlyArray<DiscoveryCandidate>,
  query: string,
  options: {
    entities?: ReadonlyArray<string>;
    maxPassagesPerPage?: number;
    primaryMaxPassages?: number;
    primaryMaxCharsPerPage?: number;
    secondaryMaxPassages?: number;
    secondaryMaxCharsPerPage?: number;
    minCleanChars?: number;
    totalBudgetChars?: number;
    timeoutMs?: number;
    concurrency?: number;
    waveSpacingMs?: number;
    signal?: AbortSignal;
  } = {},
): Promise<DeepReadPageResult[]> {
  if (targets.length === 0 || options.signal?.aborted) return [];

  const timeoutMs = options.timeoutMs ?? NATIVE_PAGE_READ_TIMEOUT_MS;
  const totalBudget = options.totalBudgetChars ?? DEEP_READ_TOTAL_EVIDENCE_BUDGET;
  const minCleanChars = options.minCleanChars ?? DEEP_READ_MIN_SUCCESS_CHARS;
  const primaryMaxPassages = options.primaryMaxPassages ?? Math.max(4, Math.min(6, options.maxPassagesPerPage ?? 5));
  const secondaryMaxPassages = options.secondaryMaxPassages ?? Math.max(2, Math.min(3, options.maxPassagesPerPage ?? 3));
  const primaryMaxChars = options.primaryMaxCharsPerPage ?? DEEP_READ_PRIMARY_MAX_CHARS;
  const secondaryMaxChars = options.secondaryMaxCharsPerPage ?? DEEP_READ_SECONDARY_MAX_CHARS;
  const extraTerms = [
    ...(options.entities ?? []),
    "pricing",
    "free",
    "paid",
    "pro",
    "overage",
    "billing",
    "limit",
    "limits",
    "quota",
    "specs",
    "2025",
    "2026",
  ];

  const settled = await mapWithStaggeredWaves(
    targets,
    options.concurrency ?? 3,
    options.waveSpacingMs ?? 350,
    async (target) => {
      const domain = extractSearchDomain(target.url) || target.domain;
      const isOfficial =
        typeof target.isOfficial === "boolean"
          ? target.isOfficial
          : isOfficialSourceUrl(target.url, domain, options.entities ?? []);

      const res = await nativeSearchGet(target.url, {
        timeoutMs,
        maxBytes: DEEP_READ_MAX_HTML_BYTES + 50_000,
        signal: options.signal,
        allowJinaFallback: true,
      });

      const contentType = (res.contentType || "").toLowerCase();
      let finalTransport: DeepReadPageResult["transport"] = res.transport;
      let resolvedTitle = target.title || target.domain;
      let resolvedText = "";
      let rawHtml = "";
      let discoveredLinks: string[] = [];
      let publishedDate = target.publishedDate || normalizeShortIsoDate(target.publishedAt);
      let updatedDate = target.updatedDate;

      if (res.ok && res.text.trim()) {
        if (res.transport === "jina-fallback") {
          const cleaned = stripJinaBoilerplate(res.text);
          resolvedTitle = cleaned.title || resolvedTitle;
          if (!publishedDate && cleaned.publishedDate) publishedDate = cleaned.publishedDate;
          resolvedText = cleaned.content.slice(0, DEEP_READ_MAX_HTML_BYTES);
          if (isOfficial) {
            discoveredLinks = extractCompanionInternalLinks(resolvedText, target.url, {
              maxLinks: 2,
              isMarkdown: true,
            });
          }
        } else if (
          contentType.includes("text/plain") ||
          contentType.includes("text/markdown") ||
          contentType.includes("application/json")
        ) {
          resolvedText = res.text.slice(0, DEEP_READ_MAX_HTML_BYTES);
        } else {
          rawHtml = res.text;
          const extracted = extractStructuredTextFromHtml(rawHtml, resolvedTitle);
          resolvedTitle = extracted.title || resolvedTitle;
          resolvedText = extracted.text;
          const htmlDates = extractDatesFromHtml(rawHtml, resolvedText);
          if (!publishedDate && htmlDates.publishedDate) publishedDate = htmlDates.publishedDate;
          if (!updatedDate && htmlDates.updatedDate) updatedDate = htmlDates.updatedDate;
          if (isOfficial) {
            discoveredLinks = extractCompanionInternalLinks(rawHtml, target.url, {
              maxLinks: 2,
              isMarkdown: false,
            });
          }
        }
      }

      // Automatic Jina Reader Rescue for JS-rendered SPA shells, bot walls, or price-missing pages
      const needsJinaRescue =
        finalTransport !== "jina-fallback" &&
        !options.signal?.aborted &&
        (!res.ok || shouldTriggerJinaSpaFallback(rawHtml, resolvedText, query));

      // Release raw HTML reference immediately after extraction & link discovery to protect mobile RAM
      rawHtml = "";

      if (needsJinaRescue) {
        try {
          const jinaUrl = `https://r.jina.ai/${target.url}`;
          const jinaRes = await nativeSearchGet(jinaUrl, {
            headers: { Accept: "text/plain" },
            timeoutMs: Math.min(timeoutMs, JINA_FALLBACK_TIMEOUT_MS),
            maxBytes: DEEP_READ_MAX_HTML_BYTES + 50_000,
            signal: options.signal,
            allowJinaFallback: false,
          });
          if (jinaRes.ok && jinaRes.text.trim()) {
            const jinaCleaned = stripJinaBoilerplate(jinaRes.text);
            if (!publishedDate && jinaCleaned.publishedDate) {
              publishedDate = jinaCleaned.publishedDate;
            }
            if (isJinaExtractionBetter(jinaCleaned.content, resolvedText, query)) {
              resolvedText = jinaCleaned.content.slice(0, DEEP_READ_MAX_HTML_BYTES);
              if (jinaCleaned.title && (!resolvedTitle || resolvedTitle === target.domain)) {
                resolvedTitle = jinaCleaned.title;
              }
              finalTransport = "jina-fallback";
              if (isOfficial && discoveredLinks.length < 2) {
                const mdLinks = extractCompanionInternalLinks(resolvedText, target.url, {
                  maxLinks: 2,
                  isMarkdown: true,
                });
                const seen = new Set(discoveredLinks.map((u) => normalizeCanonicalUrl(u)));
                for (const u of mdLinks) {
                  if (discoveredLinks.length >= 2) break;
                  const k = normalizeCanonicalUrl(u);
                  if (!seen.has(k)) {
                    seen.add(k);
                    discoveredLinks.push(u);
                  }
                }
              }
            }
          }
        } catch {
          // Silent fallback to direct HTML extraction / snippet — never fail the read
        }
      }

      if (!resolvedText || resolvedText.trim().length < minCleanChars) {
        throw new Error(`HTTP ${res.status} extracted content too short (${resolvedText.trim().length} chars)`);
      }

      // One last pass for visible update dates if Jina rescued the text
      if (!updatedDate && !publishedDate) {
        const textDates = extractDatesFromHtml("", resolvedText);
        if (textDates.publishedDate) publishedDate = textDates.publishedDate;
        if (textDates.updatedDate) updatedDate = textDates.updatedDate;
      }

      const rawCharCount = resolvedText.length;
      const pageMaxPassages = isOfficial ? primaryMaxPassages : secondaryMaxPassages;
      const pageMaxChars = isOfficial ? primaryMaxChars : secondaryMaxChars;
      const passages = rankPassagesWithBm25(resolvedText, query, {
        maxPassages: pageMaxPassages,
        maxCharsPerPage: pageMaxChars,
        extraTerms,
        isPrimaryOfficial: isOfficial,
      });

      // Mobile RAM safety: discard full extracted text immediately after BM25 passage extraction
      resolvedText = "";

      const evidenceText = passages.map((p) => p.text).join("\n\n[...]\n\n");

      return {
        url: target.url,
        domain,
        title: resolvedTitle || target.title || domain,
        passages,
        evidenceText,
        rawCharCount,
        fetchedAt: Date.now(),
        transport: finalTransport,
        ...(publishedDate ? { publishedDate } : {}),
        ...(updatedDate ? { updatedDate } : {}),
        isOfficial,
        ...(discoveredLinks.length > 0 ? { discoveredLinks } : {}),
      } satisfies DeepReadPageResult;
    },
    options.signal,
  );

  // Enforce total evidence budget cleanly
  const out: DeepReadPageResult[] = [];
  let runningChars = 0;
  for (const item of settled) {
    if (item.status !== "fulfilled") continue;
    if (runningChars >= totalBudget) break;
    const page = item.value;
    if (!page.evidenceText.trim()) continue;
    const remaining = totalBudget - runningChars;
    if (page.evidenceText.length <= remaining) {
      out.push(page);
      runningChars += page.evidenceText.length;
    } else if (remaining >= 500) {
      out.push({
        ...page,
        evidenceText: `${page.evidenceText.slice(0, remaining).trimEnd()}…`,
      });
      runningChars += remaining;
    }
  }

  return out;
}

/**
 * Selects unread fallback candidate URLs for entities whose targeted deep-read slots failed
 * (HTTP 403/404/5xx, timeout, bot-block, or sparse < 300 chars content).
 * Caps backfill attempts at `maxPerEntity` (default 2) per entity so no single vendor stalls the budget.
 */
export function selectBackfillTargets(
  candidates: ReadonlyArray<DiscoveryCandidate>,
  failedTargets: ReadonlyArray<DiscoveryCandidate>,
  alreadyAttemptedKeys: ReadonlySet<string>,
  entities: ReadonlyArray<string>,
  options: {
    domainContext?: string;
    maxPerEntity?: number;
    maxTotal?: number;
  } = {},
): DiscoveryCandidate[] {
  if (failedTargets.length === 0 || candidates.length === 0) return [];
  const maxPerEntity = Math.max(1, options.maxPerEntity ?? 2);
  const maxTotal = Math.max(1, options.maxTotal ?? failedTargets.length);

  // Count failed slots per entity (fallback to "__general__" when no entity matches)
  const neededByEntity = new Map<string, number>();
  for (const ft of failedTargets) {
    const matched =
      entities.length > 0
        ? matchEntitiesInCandidate(ft, entities, options.domainContext)
        : [];
    if (matched.length > 0) {
      const ent = matched[0]!;
      neededByEntity.set(ent, Math.min(maxPerEntity, (neededByEntity.get(ent) ?? 0) + 1));
    } else {
      neededByEntity.set("__general__", Math.min(maxPerEntity, (neededByEntity.get("__general__") ?? 0) + 1));
    }
  }

  const picked: DiscoveryCandidate[] = [];
  const pickedKeys = new Set<string>();

  const tryPick = (c: DiscoveryCandidate): boolean => {
    if (picked.length >= maxTotal) return false;
    const key = normalizeCanonicalUrl(c.url);
    if (!key || alreadyAttemptedKeys.has(key) || pickedKeys.has(key)) return false;
    if (BINARY_OR_NON_HTML_EXT_RE.test(c.url)) return false;
    pickedKeys.add(key);
    picked.push(c);
    return true;
  };

  for (const [ent, need] of neededByEntity.entries()) {
    if (picked.length >= maxTotal) break;
    let filled = 0;
    const matching =
      ent === "__general__"
        ? candidates
        : candidates.filter((c) => matchEntitiesInCandidate(c, [ent], options.domainContext).length > 0);

    // Prefer official pricing/limits/specs first, then any official, then highest-ranked unread URL
    const ordered = [...matching].sort((a, b) => {
      const aDirect = isDirectOfficialPricingOrLimitsUrl(a) ? 2 : a.isOfficial ? 1 : 0;
      const bDirect = isDirectOfficialPricingOrLimitsUrl(b) ? 2 : b.isOfficial ? 1 : 0;
      if (aDirect !== bDirect) return bDirect - aDirect;
      return (b.score ?? 0) - (a.score ?? 0);
    });

    for (const c of ordered) {
      if (filled >= need || picked.length >= maxTotal) break;
      if (tryPick(c)) filled += 1;
    }
  }

  return picked;
}

/**
 * Extracts a compact, domain-agnostic Fact Inventory preview from an entity's extracted passages:
 * concrete numeric/currency/date snippets plus simple flags indicating whether free vs paid/secondary
 * tiers, overage/add-on terms, and structured tables were actually captured.
 */
export function extractCompactFactPreview(
  passagesText: string,
  maxChars = 420,
): {
  preview: string;
  hasTable: boolean;
  hasFreeTierTerms: boolean;
  hasPaidOrTierTerms: boolean;
  hasOverageOrAddonTerms: boolean;
  hasBaseFeeOrSubscription: boolean;
  metricSamples: string[];
  dateSamples: string[];
} {
  const clean = (passagesText || "").trim();
  if (!clean) {
    return {
      preview: "",
      hasTable: false,
      hasFreeTierTerms: false,
      hasPaidOrTierTerms: false,
      hasOverageOrAddonTerms: false,
      hasBaseFeeOrSubscription: false,
      metricSamples: [],
      dateSamples: [],
    };
  }

  const lines = clean
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && l !== "[...]");

  const hasTable = lines.some((l) => isTableLine(l));
  const hasFreeTierTerms = /\b(free tier|free plan|no cost|\$0|€0|0\/mo|free forever|hobby)\b|مجاني|مجانية/i.test(clean);
  const hasPaidOrTierTerms = /\b(pro|paid|starter|developer|team|business|scale|enterprise|plus|premium|standard)\b|مدفوع|مدفوعة|احترافي/i.test(clean);
  const hasOverageOrAddonTerms = /\b(overage|add[- ]?on|additional|beyond|exceed|extra|per\s+extra|usage[- ]based|pay[- ]as[- ]you[- ]go)\b|إضافي|تجاوز/i.test(clean);
  const hasBaseFeeOrSubscription = /\b(base fee|monthly fee|per month|\/mo\b|\/month|annual|per year|\/yr\b|subscription|starting at|starts at)\b|شهري|اشتراك|سنوي/i.test(clean);

  const metricMatches = clean.match(UNIT_METRIC_RICHNESS_RE) ?? [];
  const metricSamples = Array.from(
    new Set(metricMatches.map((m) => m.replace(/\s+/g, " ").trim())),
  ).slice(0, 12);

  const dateMatches = clean.match(/\b(?:2024|2025|2026|2027)(?:-\d{2}-\d{2})?\b/g) ?? [];
  const dateSamples = Array.from(new Set(dateMatches)).slice(0, 5);

  // Pick lines with the highest density of numbers/units/tables so preview is ultra-informative
  const rankedLines = lines
    .map((line) => {
      const mCount = (line.match(UNIT_METRIC_RICHNESS_RE) ?? []).length;
      const tBonus = isTableLine(line) ? 2 : 0;
      const kBonus = SECONDARY_TIER_HEADING_RE.test(line) ? 1.5 : 0;
      return { line, score: mCount + tBonus + kBonus };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const pickedLines: string[] = [];
  let used = 0;
  for (const item of rankedLines) {
    const truncated = item.line.length > 140 ? `${item.line.slice(0, 140).trimEnd()}…` : item.line;
    if (used + truncated.length + 3 > maxChars && pickedLines.length > 0) break;
    pickedLines.push(truncated);
    used += truncated.length + 3;
    if (used >= maxChars) break;
  }

  const preview =
    pickedLines.length > 0
      ? pickedLines.join(" | ").slice(0, maxChars)
      : clean.slice(0, maxChars);

  return {
    preview,
    hasTable,
    hasFreeTierTerms,
    hasPaidOrTierTerms,
    hasOverageOrAddonTerms,
    hasBaseFeeOrSubscription,
    metricSamples,
    dateSamples,
  };
}

