import { extractDomain, sanitizeExternalUrl } from "./httpClient";
import { normalizeUrlForDedup } from "./sources";

export type TurnActivityStepType =
  | "thinking"
  | "web_search"
  | "page_read"
  | "tool_call"
  | "file_created";

export type TurnActivitySearchResult = {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
  faviconUrl?: string;
  publishedDate?: string;
  updatedDate?: string;
  isOfficial?: boolean;
};

export type TurnActivityStep = {
  id: string;
  type: TurnActivityStepType;
  label: string;
  status: "running" | "done" | "error";
  query?: string;
  domain?: string;
  url?: string;
  detail?: string;
  results?: TurnActivitySearchResult[];
  timestamp?: number;
};

export type TurnSource = {
  id: string;
  index: number;
  title: string;
  url: string;
  domain: string;
  publisherLabel: string;
  snippet?: string;
  faviconUrl?: string;
  publishedDate?: string;
  updatedDate?: string;
  isOfficial?: boolean;
  citedInText: boolean;
};

export type MinimalStoredSource = {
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

const VALID_DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;
const LOCALE_SUBDOMAINS = new Set(["en", "ar", "fr", "de", "es", "it", "pt", "ru", "ja", "ko", "zh", "tr", "fa", "ur", "hi", "id", "nl", "pl", "sv"]);
const MULTI_PART_TLDS = new Set(["co.uk", "org.uk", "gov.uk", "ac.uk", "com.au", "net.au", "org.au", "co.jp", "co.in", "com.br", "com.mx", "co.nz", "co.za"]);

/**
 * Derives a short, clean publisher label from a domain (e.g.
 * `en.wikipedia.org` -> `wikipedia`, `www.aitrendsmag.com` -> `aitrendsmag`).
 */
export function derivePublisherLabel(domain: string, fallbackUrl?: string): string {
  let clean = (domain || "").trim().toLowerCase();
  if (!clean && fallbackUrl) {
    clean = extractDomain(fallbackUrl).toLowerCase();
  }
  clean = clean.replace(/^www\./, "").replace(/^m\./, "").replace(/^mobile\./, "");
  if (!clean) return "source";

  const parts = clean.split(".").filter(Boolean);
  if (parts.length === 0) return "source";

  // Strip a single leading locale subdomain like `en.wikipedia.org` or `ar.wikipedia.org`
  if (parts.length >= 3 && LOCALE_SUBDOMAINS.has(parts[0]!)) {
    parts.shift();
  }

  let stem = parts[0]!;
  if (parts.length >= 3) {
    const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
    stem = MULTI_PART_TLDS.has(lastTwo) ? parts[parts.length - 3]! : parts[parts.length - 2]!;
  } else if (parts.length === 2) {
    stem = parts[0]!;
  }

  const trimmed = stem.replace(/[^a-z0-9._-]/gi, "") || clean;
  return trimmed.slice(0, 24);
}

/**
 * Returns a safe favicon URL for a validated domain, or undefined when invalid.
 */
export function buildFaviconUrl(domain: string): string | undefined {
  const clean = (domain || "").trim().toLowerCase().replace(/^www\./, "");
  if (!clean || !VALID_DOMAIN_RE.test(clean)) return undefined;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=64`;
}

/**
 * Extracts deduplicated positive 1-based citation integers from raw bracket
 * clusters such as `[1]`, `[1, 2]`, `[1][2]`, `[1, 3][4]`.
 */
export function parseCitationCluster(rawCluster: string): number[] {
  if (!rawCluster) return [];
  const seen = new Set<number>();
  const out: number[] = [];
  const numRe = /\d{1,3}/g;
  let match: RegExpExecArray | null;
  while ((match = numRe.exec(rawCluster)) !== null) {
    const n = Number.parseInt(match[0], 10);
    if (Number.isFinite(n) && n >= 1 && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

/**
 * Scans assistant markdown (ignoring fenced code blocks and inline code) and
 * returns the set of all 1-based citation marker numbers referenced inline.
 */
export function extractCitedIndicesFromText(markdown: string): Set<number> {
  const out = new Set<number>();
  if (!markdown || !markdown.includes("[")) return out;

  const stripped = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ");

  const clusterRe = /(?:\[\d{1,2}(?:\s*,\s*\d{1,2})*\])+/g;
  let match: RegExpExecArray | null;
  while ((match = clusterRe.exec(stripped)) !== null) {
    // Skip markdown links like `[1](https://...)`
    const after = stripped[clusterRe.lastIndex] ?? "";
    if (after === "(") continue;
    for (const num of parseCitationCluster(match[0])) {
      out.add(num);
    }
  }
  return out;
}

/**
 * Builds structured, deduplicated TurnSource items preserving YSearch's
 * 1-based numbering first, followed by any additional links present in the text.
 * Supports up to 50 scanned sources from Deep Research v3.
 */
export function buildTurnSources(
  ysearchResults: ReadonlyArray<{
    title: string;
    url: string;
    domain?: string;
    snippet?: string;
    publishedDate?: string;
    updatedDate?: string;
    isOfficial?: boolean;
  }>,
  textSources: ReadonlyArray<{
    title: string;
    url: string;
    domain?: string;
  }>,
  assistantText: string,
): TurnSource[] {
  const citedIndices = extractCitedIndicesFromText(assistantText);
  const textUrlKeys = new Set<string>();
  for (const t of textSources) {
    const safe = sanitizeExternalUrl(t.url);
    if (safe) textUrlKeys.add(normalizeUrlForDedup(safe));
  }

  const byKey = new Map<string, TurnSource>();
  const out: TurnSource[] = [];

  const pushSource = (
    raw: {
      title: string;
      url: string;
      domain?: string;
      snippet?: string;
      publishedDate?: string;
      updatedDate?: string;
      isOfficial?: boolean;
    },
    isFromText: boolean,
  ) => {
    const safeUrl = sanitizeExternalUrl(raw.url);
    if (!safeUrl) return;
    const dedupKey = normalizeUrlForDedup(safeUrl);
    const existing = byKey.get(dedupKey);
    if (existing) {
      if (isFromText) existing.citedInText = true;
      if (!existing.snippet && raw.snippet) {
        existing.snippet = raw.snippet.trim().slice(0, 320);
      }
      if (!existing.publishedDate && raw.publishedDate) {
        existing.publishedDate = raw.publishedDate;
      }
      if (!existing.updatedDate && raw.updatedDate) {
        existing.updatedDate = raw.updatedDate;
      }
      if (raw.isOfficial) existing.isOfficial = true;
      return;
    }

    const index = out.length + 1;
    const domain = (raw.domain || extractDomain(safeUrl) || "").replace(/^www\./i, "");
    const title = (raw.title || domain || safeUrl).replace(/\s+/g, " ").trim().slice(0, 200);
    const publisherLabel = derivePublisherLabel(domain, safeUrl);
    const faviconUrl = buildFaviconUrl(domain);
    const snippet = raw.snippet?.replace(/\s+/g, " ").trim().slice(0, 320);
    const citedInText = isFromText || citedIndices.has(index) || textUrlKeys.has(dedupKey);

    const item: TurnSource = {
      id: `src_${index}_${publisherLabel}`,
      index,
      title,
      url: safeUrl,
      domain: domain || publisherLabel,
      publisherLabel,
      ...(snippet ? { snippet } : {}),
      ...(faviconUrl ? { faviconUrl } : {}),
      ...(raw.publishedDate ? { publishedDate: raw.publishedDate } : {}),
      ...(raw.updatedDate ? { updatedDate: raw.updatedDate } : {}),
      ...(raw.isOfficial ? { isOfficial: true } : {}),
      citedInText,
    };
    byKey.set(dedupKey, item);
    out.push(item);
  };

  for (const s of ysearchResults) {
    pushSource(s, false);
  }
  for (const s of textSources) {
    pushSource(s, true);
  }

  return out.slice(0, 50);
}

/**
 * Seamlessly upgrades legacy StoredChatSource arrays into rich TurnSource items.
 */
export function normalizeStoredSources(
  raw: ReadonlyArray<MinimalStoredSource> | undefined,
  assistantText = "",
): TurnSource[] {
  if (!raw || raw.length === 0) return [];
  const citedIndices = extractCitedIndicesFromText(assistantText);
  const out: TurnSource[] = [];
  const seen = new Set<string>();

  for (const s of raw) {
    const safeUrl = sanitizeExternalUrl(s.url);
    if (!safeUrl) continue;
    const key = normalizeUrlForDedup(safeUrl);
    if (seen.has(key)) continue;
    seen.add(key);

    const index = typeof s.index === "number" && s.index >= 1 ? Math.round(s.index) : out.length + 1;
    const domain = (s.domain || extractDomain(safeUrl) || "").replace(/^www\./i, "");
    const publisherLabel = s.publisherLabel || derivePublisherLabel(domain, safeUrl);
    const faviconUrl = s.faviconUrl || buildFaviconUrl(domain);
    const citedInText =
      typeof s.citedInText === "boolean"
        ? s.citedInText || citedIndices.has(index)
        : citedIndices.has(index);

    out.push({
      id: s.id || `src_${index}_${publisherLabel}`,
      index,
      title: (s.title || domain || safeUrl).replace(/\s+/g, " ").trim().slice(0, 200),
      url: safeUrl,
      domain: domain || publisherLabel,
      publisherLabel,
      ...(s.snippet ? { snippet: s.snippet.slice(0, 320) } : {}),
      ...(faviconUrl ? { faviconUrl } : {}),
      ...(s.publishedDate ? { publishedDate: s.publishedDate } : {}),
      ...(s.updatedDate ? { updatedDate: s.updatedDate } : {}),
      ...(s.isOfficial ? { isOfficial: true } : {}),
      citedInText,
    });
  }

  return out.slice(0, 50);
}

/**
 * Formats a concise, Claude-style completed disclosure headline from real TurnActivityStep items.
 */
export function formatActivitySummaryHeadline(
  steps: ReadonlyArray<TurnActivityStep>,
  locale: string,
): string {
  if (steps.length === 0) return "";
  const lower = (locale || "en").toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");

  const searchCount = steps.filter((s) => s.type === "web_search").length;
  const pageCount = steps.filter((s) => s.type === "page_read").length;
  const toolCount = steps.filter((s) => s.type === "tool_call").length;
  const fileCount = steps.filter((s) => s.type === "file_created").length;
  const hasThinking = steps.some((s) => s.type === "thinking");

  const parts: string[] = [];

  if (searchCount > 0) {
    if (isAr) {
      parts.push(
        searchCount === 1
          ? "بحث في استعلام واحد"
          : searchCount === 2
            ? "بحث في استعلامين"
            : `بحث في ${searchCount} استعلامات`,
      );
    } else if (isFr) {
      parts.push(searchCount === 1 ? "1 recherche" : `${searchCount} recherches`);
    } else {
      parts.push(searchCount === 1 ? "Searched 1 query" : `Searched ${searchCount} queries`);
    }
  }

  if (pageCount > 0) {
    if (isAr) {
      parts.push(
        pageCount === 1
          ? "قرأ صفحة واحدة"
          : pageCount === 2
            ? "قرأ صفحتين"
            : `قرأ ${pageCount} صفحات`,
      );
    } else if (isFr) {
      parts.push(pageCount === 1 ? "1 page lue" : `${pageCount} pages lues`);
    } else {
      parts.push(pageCount === 1 ? "Read 1 page" : `Read ${pageCount} pages`);
    }
  }

  if (fileCount > 0) {
    if (isAr) {
      parts.push(
        fileCount === 1 ? "أنشأ ملفاً واحداً" : `أنشأ ${fileCount} ملفات`,
      );
    } else if (isFr) {
      parts.push(fileCount === 1 ? "1 fichier créé" : `${fileCount} fichiers créés`);
    } else {
      parts.push(fileCount === 1 ? "Created 1 file" : `Created ${fileCount} files`);
    }
  }

  if (toolCount > 0 && parts.length < 2) {
    if (steps.length === 1 && steps[0]?.label) {
      return steps[0].label;
    }
    if (isAr) {
      parts.push(toolCount === 1 ? "أداة واحدة" : `${toolCount} أدوات`);
    } else if (isFr) {
      parts.push(toolCount === 1 ? "1 outil" : `${toolCount} outils`);
    } else {
      parts.push(toolCount === 1 ? "Used 1 tool" : `Used ${toolCount} tools`);
    }
  }

  if (parts.length > 0) {
    return parts.join(" · ");
  }

  if (hasThinking) {
    return isAr ? "ملخص التفكير" : isFr ? "Réflexion" : "Thought process";
  }

  return steps[steps.length - 1]?.label || (isAr ? "ملخص النشاط" : isFr ? "Activité" : "Activity");
}
