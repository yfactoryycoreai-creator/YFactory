/**
 * Isolated Local Conversation Research Memory (`yfactory_research_v1`).
 *
 * Strictly isolated from the 4 existing Dexie DBs (`yfactory_memory_v1`,
 * `yfactory_miniapps_v1`, `yfactory_notes_v1`, `yfactory_ymotion_v1`).
 *
 * Capped at the last 25 conversations. Falls back gracefully to a bounded
 * in-memory cache when IndexedDB is unavailable (e.g. Node unit tests or
 * restricted WebViews). Stores verified URLs, extracted dates, and distilled
 * evidence summaries so follow-up turns build progressively deeper context
 * without re-downloading identical pages.
 */

import Dexie, { type Table } from "dexie";
import { normalizeCanonicalUrl } from "./sourceDiscovery";
import type { PriorCachedPage, YSearchResponse } from "./sources";

export const RESEARCH_DB_NAME = "yfactory_research_v1";
export const RESEARCH_MAX_CONVERSATIONS = 25;
const MAX_SOURCES_PER_CONV = 48;
const MAX_PAGES_PER_CONV = 20;
const MAX_EVIDENCE_CHARS_PER_PAGE = 1_800;

export type ResearchMemorySource = {
  url: string;
  canonicalKey: string;
  domain: string;
  title: string;
  publishedDate?: string;
  updatedDate?: string;
  isOfficial?: boolean;
  snippet?: string;
  verifiedAt: number;
};

export type ResearchMemoryPage = {
  url: string;
  canonicalKey: string;
  domain: string;
  title: string;
  evidenceText: string;
  publishedDate?: string;
  updatedDate?: string;
  isOfficial?: boolean;
  verifiedAt: number;
};

export type ConversationResearchRecord = {
  conversationId: string;
  queries: string[];
  sources: ResearchMemorySource[];
  pages: ResearchMemoryPage[];
  summary: string;
  updatedAt: number;
};

class YFactoryResearchDB extends Dexie {
  threads!: Table<ConversationResearchRecord, string>;

  constructor() {
    super(RESEARCH_DB_NAME);
    this.version(1).stores({
      threads: "conversationId, updatedAt",
    });
  }
}

let dbInstance: YFactoryResearchDB | null = null;
const memoryFallback = new Map<string, ConversationResearchRecord>();

function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

function getDb(): YFactoryResearchDB | null {
  if (!hasIndexedDb()) return null;
  if (!dbInstance) {
    try {
      dbInstance = new YFactoryResearchDB();
    } catch {
      return null;
    }
  }
  return dbInstance;
}

function enforceMemoryCap(): void {
  if (memoryFallback.size <= RESEARCH_MAX_CONVERSATIONS) return;
  const sorted = Array.from(memoryFallback.values()).sort((a, b) => a.updatedAt - b.updatedAt);
  const toRemove = sorted.length - RESEARCH_MAX_CONVERSATIONS;
  for (let i = 0; i < toRemove; i += 1) {
    const id = sorted[i]?.conversationId;
    if (id) memoryFallback.delete(id);
  }
}

function distillRecordSummary(
  queries: ReadonlyArray<string>,
  sources: ReadonlyArray<ResearchMemorySource>,
  pages: ReadonlyArray<ResearchMemoryPage>,
): string {
  const recentQueries = queries.slice(-4).map((q) => q.slice(0, 100));
  const officialHosts = Array.from(
    new Set(sources.filter((s) => s.isOfficial).map((s) => s.domain)),
  ).slice(0, 8);
  const lines: string[] = [];
  if (recentQueries.length > 0) {
    lines.push(`Prior research queries: ${recentQueries.join(" | ")}`);
  }
  if (officialHosts.length > 0) {
    lines.push(`Previously verified official domains: ${officialHosts.join(", ")}`);
  }
  if (pages.length > 0) {
    lines.push(`Cached deep-read pages: ${pages.length}`);
  }
  return lines.join("\n").slice(0, 800);
}

/**
 * Loads the persisted research memory record for a single conversation.
 */
export async function loadConversationResearchMemory(
  conversationId: string,
): Promise<ConversationResearchRecord | null> {
  const cleanId = (conversationId || "").trim();
  if (!cleanId) return null;

  const db = getDb();
  if (db) {
    try {
      const rec = await db.threads.get(cleanId);
      if (rec) return rec;
    } catch {
      // Fall through to in-memory cache
    }
  }
  return memoryFallback.get(cleanId) ?? null;
}

/**
 * Merges newly verified sources, dates, and distilled passages from a YSearch turn
 * into the conversation's isolated research memory (`yfactory_research_v1`),
 * automatically pruning records beyond the most recent 25 conversations.
 */
export async function saveConversationResearchMemory(
  conversationId: string,
  response: YSearchResponse,
): Promise<void> {
  const cleanId = (conversationId || "").trim();
  if (!cleanId || (response.results.length === 0 && response.pages.length === 0)) {
    return;
  }

  const now = Date.now();
  const existing = await loadConversationResearchMemory(cleanId);

  const queries = Array.from(
    new Set([...(existing?.queries ?? []), response.query].filter(Boolean)),
  ).slice(-12);

  // Merge sources by canonical URL
  const sourceByKey = new Map<string, ResearchMemorySource>();
  for (const s of existing?.sources ?? []) {
    sourceByKey.set(s.canonicalKey, s);
  }
  for (const r of response.results) {
    const key = normalizeCanonicalUrl(r.url);
    const prev = sourceByKey.get(key);
    sourceByKey.set(key, {
      url: r.url,
      canonicalKey: key,
      domain: r.domain,
      title: r.title || prev?.title || r.domain,
      publishedDate: r.publishedDate || prev?.publishedDate,
      updatedDate: r.updatedDate || prev?.updatedDate,
      isOfficial: Boolean(r.isOfficial || prev?.isOfficial),
      snippet: (r.snippet || prev?.snippet || "").slice(0, 260) || undefined,
      verifiedAt: now,
    });
  }
  const mergedSources = Array.from(sourceByKey.values())
    .sort((a, b) => Number(Boolean(b.isOfficial)) - Number(Boolean(a.isOfficial)) || b.verifiedAt - a.verifiedAt)
    .slice(0, MAX_SOURCES_PER_CONV);

  // Merge deep-read pages by canonical URL (capped per page & per thread)
  const pageByKey = new Map<string, ResearchMemoryPage>();
  for (const p of existing?.pages ?? []) {
    pageByKey.set(p.canonicalKey, p);
  }
  for (const p of response.pages) {
    const text = (p.markdown || "").trim();
    if (text.length < 80) continue;
    const key = normalizeCanonicalUrl(p.url);
    const prev = pageByKey.get(key);
    pageByKey.set(key, {
      url: p.url,
      canonicalKey: key,
      domain: p.domain,
      title: p.title || prev?.title || p.domain,
      evidenceText: text.slice(0, MAX_EVIDENCE_CHARS_PER_PAGE),
      publishedDate: p.publishedDate || prev?.publishedDate,
      updatedDate: p.updatedDate || prev?.updatedDate,
      isOfficial: Boolean(p.isOfficial || prev?.isOfficial),
      verifiedAt: now,
    });
  }
  const mergedPages = Array.from(pageByKey.values())
    .sort((a, b) => Number(Boolean(b.isOfficial)) - Number(Boolean(a.isOfficial)) || b.verifiedAt - a.verifiedAt)
    .slice(0, MAX_PAGES_PER_CONV);

  const record: ConversationResearchRecord = {
    conversationId: cleanId,
    queries,
    sources: mergedSources,
    pages: mergedPages,
    summary: distillRecordSummary(queries, mergedSources, mergedPages),
    updatedAt: now,
  };

  memoryFallback.set(cleanId, record);
  enforceMemoryCap();

  const db = getDb();
  if (db) {
    try {
      await db.threads.put(record);
      const count = await db.threads.count();
      if (count > RESEARCH_MAX_CONVERSATIONS) {
        const oldest = await db.threads
          .orderBy("updatedAt")
          .limit(count - RESEARCH_MAX_CONVERSATIONS)
          .primaryKeys();
        if (oldest.length > 0) {
          await db.threads.bulkDelete(oldest);
        }
      }
    } catch {
      // Non-fatal; in-memory cache still works for current session
    }
  }
}

/**
 * Retrieves relevant cached verified passages from earlier turns in the same thread
 * so follow-up Web/Deep prompts build progressively deeper context without re-fetching
 * identical pages unnecessarily.
 */
export async function buildResearchMemoryBackgroundContext(
  conversationId: string,
  query: string,
  maxChars = 3_200,
): Promise<{
  cachedPages: PriorCachedPage[];
  summaryContext: string;
}> {
  const record = await loadConversationResearchMemory(conversationId);
  if (!record || record.pages.length === 0) {
    return { cachedPages: [], summaryContext: "" };
  }

  const queryTokens = new Set(
    query
      .toLowerCase()
      .split(/[\s,.;:!?()[\]"'/-]+/)
      .filter((t) => t.length >= 3),
  );

  // Score cached pages lightly for overlap with follow-up query
  const scored = record.pages
    .map((p) => {
      const hay = `${p.title} ${p.domain} ${p.evidenceText}`.toLowerCase();
      let hits = 0;
      for (const tok of queryTokens) {
        if (hay.includes(tok)) hits += 1;
      }
      return { page: p, score: hits + (p.isOfficial ? 0.5 : 0) };
    })
    .sort((a, b) => b.score - a.score || b.page.verifiedAt - a.page.verifiedAt);

  const relevant = scored.filter((item) => item.score > 0.5).slice(0, 6);
  const picked = relevant.length > 0 ? relevant.map((r) => r.page) : record.pages.slice(0, 4);

  const cachedPages: PriorCachedPage[] = picked.map((p) => ({
    url: p.url,
    domain: p.domain,
    title: p.title,
    evidenceText: p.evidenceText,
    ...(p.publishedDate ? { publishedDate: p.publishedDate } : {}),
    ...(p.updatedDate ? { updatedDate: p.updatedDate } : {}),
    isOfficial: Boolean(p.isOfficial),
  }));

  const parts: string[] = [
    "[Prior Verified Research Context from Earlier Turns in This Conversation]",
  ];
  if (record.summary) parts.push(record.summary);

  let used = parts.join("\n").length;
  for (let i = 0; i < picked.length; i += 1) {
    const p = picked[i]!;
    const dateTag = p.updatedDate || p.publishedDate ? ` (${p.updatedDate || p.publishedDate})` : "";
    const officialTag = p.isOfficial ? " [Official]" : "";
    const snippet = p.evidenceText.slice(0, 650).trim();
    const block = `- ${p.title}${officialTag}${dateTag} — ${p.url}\n  ${snippet}`;
    if (used + block.length + 2 > maxChars) break;
    parts.push(block);
    used += block.length + 2;
  }

  return {
    cachedPages,
    summaryContext: parts.length > 1 ? parts.join("\n\n") : "",
  };
}

/** Test-only helper to clear the in-memory fallback map. */
export function resetResearchMemoryCache(): void {
  memoryFallback.clear();
}
