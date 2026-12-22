import { Readability } from "@mozilla/readability";
import TurndownService from "turndown";
import { extractDomain, sanitizeExternalUrl, ysearchHttpRequest } from "./httpClient";

export type YSearchPageContent = {
  url: string;
  domain: string;
  title: string;
  byline: string | null;
  excerpt: string;
  markdown: string;
  charCount: number;
  fetchedAt: number;
  publishedDate?: string;
  updatedDate?: string;
  isOfficial?: boolean;
};

export type ReadWebPageOptions = {
  maxChars?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
};

let sharedTurndown: TurndownService | null = null;

function getTurndown(): TurndownService {
  if (!sharedTurndown) {
    const service = new TurndownService({
      headingStyle: "atx",
      bulletListMarker: "-",
      codeBlockStyle: "fenced",
      emDelimiter: "*",
      strongDelimiter: "**",
    });
    service.remove(["script", "style", "iframe", "noscript", "svg", "canvas", "object", "embed"]);
    sharedTurndown = service;
  }
  return sharedTurndown;
}

function resolveRelativeUrls(doc: Document, baseUrl: string): void {
  const anchors = doc.querySelectorAll("a[href]");
  anchors.forEach((el) => {
    const raw = el.getAttribute("href");
    if (!raw || raw.startsWith("#")) return;
    try {
      const resolved = new URL(raw, baseUrl).toString();
      const safe = sanitizeExternalUrl(resolved);
      if (safe) {
        el.setAttribute("href", safe);
      } else {
        el.removeAttribute("href");
      }
    } catch {
      el.removeAttribute("href");
    }
  });

  const images = doc.querySelectorAll("img[src]");
  images.forEach((el) => {
    const raw = el.getAttribute("src");
    if (!raw) return;
    try {
      const resolved = new URL(raw, baseUrl).toString();
      const safe = sanitizeExternalUrl(resolved);
      if (safe) {
        el.setAttribute("src", safe);
      } else {
        el.removeAttribute("src");
      }
    } catch {
      el.removeAttribute("src");
    }
  });
}

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function trimCleanly(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const slice = text.slice(0, maxChars);
  const lastParagraph = slice.lastIndexOf("\n\n");
  const lastSpace = slice.lastIndexOf(" ");
  const cutAt =
    lastParagraph > maxChars * 0.7
      ? lastParagraph
      : lastSpace > maxChars * 0.8
        ? lastSpace
        : maxChars;
  return `${slice.slice(0, cutAt).trimEnd()}\n\n…`;
}

/**
 * Fetches a web page via `httpClient.ts`, strips boilerplate with `@mozilla/readability`
 * using the native `DOMParser`, and converts the cleaned article to lightweight Markdown.
 */
export async function readWebPage(
  url: string,
  options: ReadWebPageOptions = {},
): Promise<YSearchPageContent> {
  const maxChars = Math.max(400, Math.min(20_000, options.maxChars ?? 6000));
  const res = await ysearchHttpRequest(url, {
    method: "GET",
    timeoutMs: options.timeoutMs ?? 9_000,
    signal: options.signal,
    allowJinaFallback: true,
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while fetching page.`);
  }

  const finalUrl = res.url || url;
  const domain = extractDomain(finalUrl);
  const contentType = res.contentType.toLowerCase();

  // Handle plain text or JSON endpoints gracefully without running Readability.
  if (
    contentType.includes("text/plain") ||
    contentType.includes("application/json") ||
    contentType.includes("text/markdown")
  ) {
    const clean = trimCleanly(normalizeWhitespace(res.text), maxChars);
    return {
      url: finalUrl,
      domain,
      title: domain || finalUrl,
      byline: null,
      excerpt: clean.slice(0, 220),
      markdown: clean,
      charCount: clean.length,
      fetchedAt: Date.now(),
    };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(res.text, "text/html");
  resolveRelativeUrls(doc, finalUrl);

  const fallbackTitle = (doc.title || domain || finalUrl).trim();
  const reader = new Readability(doc);
  const article = reader.parse();

  let markdown = "";
  let title = fallbackTitle;
  let byline: string | null = null;
  let excerpt = "";

  if (article && article.content) {
    title = (article.title || fallbackTitle).trim();
    byline = article.byline ? article.byline.trim() : null;
    excerpt = (article.excerpt || article.textContent || "").trim().slice(0, 260);
    const mdRaw = getTurndown().turndown(article.content);
    markdown = normalizeWhitespace(mdRaw);
  }

  // Safe fallback if Readability returned null or empty content
  if (!markdown) {
    doc
      .querySelectorAll("script, style, noscript, iframe, svg, nav, footer, header")
      .forEach((el) => el.remove());
    const bodyText = doc.body?.innerText || doc.body?.textContent || "";
    markdown = normalizeWhitespace(bodyText);
    if (!excerpt) {
      excerpt = markdown.slice(0, 260);
    }
  }

  const trimmed = trimCleanly(markdown, maxChars);

  return {
    url: finalUrl,
    domain,
    title,
    byline,
    excerpt,
    markdown: trimmed,
    charCount: trimmed.length,
    fetchedAt: Date.now(),
  };
}
