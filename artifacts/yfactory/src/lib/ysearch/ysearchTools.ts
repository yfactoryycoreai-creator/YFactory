import type {
  UnifiedToolCall,
  UnifiedToolDefinition,
  UnifiedToolResult,
} from "../ai/toolProtocol.ts";
import { readWebPage } from "./pageReader";
import { extractCleanSearchQuery } from "./queryPlanner";
import {
  normalizeUrlForDedup,
  runMultiSourceSearch,
  type PriorCachedPage,
  type YSearchMode,
  type YSearchResponse,
  type YSearchResult,
} from "./sources";
import type { YSearchComposerMode } from "./ysearchConfig";

export const YSEARCH_WEB_TOOL_NAME = "ysearch_web";
export const YSEARCH_READ_PAGE_TOOL_NAME = "ysearch_read_page";
export const YSEARCH_DEEP_RESEARCH_TOOL_NAME = "ysearch_deep_research";

export const YSEARCH_TOOLS: ReadonlyArray<UnifiedToolDefinition> = [
  {
    name: YSEARCH_WEB_TOOL_NAME,
    description:
      "Search the live web using free zero-key sources (Bing RSS, DuckDuckGo HTML/Lite, Google News RSS, HackerNews Algolia, rate-limited Wikipedia AR/EN, and intent-gated GitHub/arXiv). Returns compact numbered results with title, URL, domain, date, official flag, and snippet.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search query in Arabic, English, or French.",
        },
        mode: {
          type: "string",
          enum: ["auto", "web", "academic", "code"],
          description: "Optional search focus. Default is 'auto'.",
        },
        maxResults: {
          type: "integer",
          description: "Maximum number of results to return (1-12, default 8).",
        },
      },
      required: ["query"],
    },
    source: "local",
  },
  {
    name: YSEARCH_READ_PAGE_TOOL_NAME,
    description:
      "Fetch a specific public http/https web page directly from the device, strip ads and boilerplate, and return clean structured Markdown text.",
    parameters: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Public http:// or https:// URL to fetch and read.",
        },
        maxChars: {
          type: "integer",
          description: "Maximum Markdown characters to return (400-12000, default 6000).",
        },
      },
      required: ["url"],
    },
    source: "local",
  },
  {
    name: YSEARCH_DEEP_RESEARCH_TOOL_NAME,
    description:
      "Run YSearch Deep Research Engine v3 (3-Wave Iterative, 100% Zero-Key): Wave 1 fans out 6-8 multi-angle queries across 30-50 deduplicated sources; Wave 2 deep-reads up to 12 official pages (with Jina SPA rescue & date extraction); Wave 3 audits evidence gaps & contradictions and runs 2-4 surgical verification queries plus 3-5 extra deep-read pages.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Research question or comparison prompt to investigate deeply.",
        },
        focus: {
          type: "string",
          description: "Optional angle or constraint (e.g. pricing limits 2026).",
        },
      },
      required: ["query"],
    },
    source: "local",
  },
];

export function isYSearchTool(toolName: string): boolean {
  return (
    toolName === YSEARCH_WEB_TOOL_NAME ||
    toolName === YSEARCH_READ_PAGE_TOOL_NAME ||
    toolName === YSEARCH_DEEP_RESEARCH_TOOL_NAME
  );
}

const FOLLOWUP_SUGGESTIONS_INSTRUCTION = [
  "[Follow-Up Suggestions Requirement]",
  "At the VERY END of your response (after all conclusions and tables), append EXACTLY 3 sharp, context-aware follow-up questions in the SAME language as the user, wrapped strictly inside this marker block (with valid JSON array of 3 strings):",
  "<!--YSEARCH_FOLLOWUPS",
  '["Question 1?", "Question 2?", "Question 3?"]',
  "YSEARCH_FOLLOWUPS-->",
].join("\n");

const STRICT_DEEP_GROUNDING_RULES = [
  "[Strict Evidence-Grounding & Executive Report Rules — Deep Research v3]",
  "1. **Direct Executive Verdict First:** Open every Deep report with a crisp 2–4 line **Executive Summary** answering the core question immediately before tables or deep dives.",
  "2. Rely FIRST AND FOREMOST on the fetched numbered evidence dossier [1]..[N] (prioritizing Official vendor docs and newer 2025/2026 dates).",
  "3. Attach inline citations like [n] or [1][2] IMMEDIATELY after every concrete number, price, limit, quota, date, or technical claim. NEVER invent citation numbers outside [1]..[N].",
  "4. **Explicit Conflict Reporting:** Whenever two sources report different prices, limits, or dates (or when a conflict is flagged in the Conflict Ledger below), explicitly state the discrepancy with BOTH dates and inline citations (e.g., older 2025 blog vs newer 2026 official doc) instead of hiding or averaging them.",
  '5. If a requested specific figure, price, limit, or date does NOT appear anywhere in [1]..[N], explicitly label it: "غير مؤكد من مصدر حديث" (Arabic) / "Unverified from recent sources" (English) / "Non confirmé par une source récente" (French).',
  "6. Fulfill EVERY requested section, entity, and exact item count from the user prompt (for example, if asked for 3 traps per 4 platforms, deliver all 12 items clearly).",
  "7. **Step-by-Step Unit Conversion & Math Guardrail:** When calculating token, storage, or usage costs, explicitly convert units step-by-step before multiplying (e.g., `4.5B tokens = 4,500M tokens` — NEVER multiply raw billions directly by per-million-token prices), and double-check every subtotal before stating the final monthly cost.",
  "8. **File + Live Web Cross-Reference:** If the user also attached a file/PDF/TXT document, cross-reference its claims against the live [1]..[N] web sources and highlight matches, updates, or contradictions clearly.",
  FOLLOWUP_SUGGESTIONS_INSTRUCTION,
].join("\n");

/**
 * Concise system instruction appended ONLY when YSearch is enabled for the turn.
 */
export function buildYSearchSystemPrompt(mode: YSearchComposerMode): string {
  const base = [
    "[YSearch Web Tools]",
    `You have live client-side web search tools: \`${YSEARCH_WEB_TOOL_NAME}\`, \`${YSEARCH_READ_PAGE_TOOL_NAME}\`, and \`${YSEARCH_DEEP_RESEARCH_TOOL_NAME}\`.`,
    "When answering from search results, ALWAYS place inline citation markers like [1], [2], or [1][2] immediately after supported statements matching the numbered sources returned by the tool. Never invent citation numbers outside the returned list.",
    `Use \`${YSEARCH_DEEP_RESEARCH_TOOL_NAME}\` for complex, multi-part, comparison, pricing, or current research questions, and \`${YSEARCH_READ_PAGE_TOOL_NAME}\` when inspecting a specific URL.`,
  ];
  if (mode === "deep") {
    base.push(
      "The user explicitly selected Deep Research mode. Call `ysearch_deep_research` first and synthesize a thorough, verified report.",
      STRICT_DEEP_GROUNDING_RULES,
    );
  } else if (mode === "web") {
    base.push(FOLLOWUP_SUGGESTIONS_INSTRUCTION);
  }
  return base.join("\n\n");
}

function buildConflictLedgerBlock(response: YSearchResponse): string {
  const conflicts = response.conflicts ?? [];
  if (conflicts.length === 0) return "";
  const indexByUrl = new Map<string, number>();
  response.results.forEach((r, i) => {
    indexByUrl.set(normalizeUrlForDedup(r.url), i + 1);
  });

  const lines = [
    "## Detected Cross-Source Discrepancies (MUST Explicitly Report with Dates & Citations)",
  ];
  for (const c of conflicts) {
    const refs = c.sources
      .map((s) => {
        const idx = indexByUrl.get(normalizeUrlForDedup(s.url));
        const tag = idx ? `[${idx}]` : s.domain;
        const date = s.date ? ` (${s.date})` : "";
        return `${s.value} per ${tag}${date}`;
      })
      .join(" vs ");
    lines.push(`- **${c.entity} (${c.metricType}):** ${refs}`);
  }
  return lines.join("\n");
}

function buildEvidenceDossier(response: YSearchResponse, maxChars = 28_000): string {
  if (response.results.length === 0) return "No results found.";

  const pageByCanonicalUrl = new Map<string, string>();
  const pageMetaByUrl = new Map<string, { publishedDate?: string; updatedDate?: string; isOfficial?: boolean }>();
  for (const p of response.pages) {
    const key = normalizeUrlForDedup(p.url);
    if (p.markdown.trim()) {
      pageByCanonicalUrl.set(key, p.markdown.trim());
    }
    pageMetaByUrl.set(key, {
      publishedDate: p.publishedDate,
      updatedDate: p.updatedDate,
      isOfficial: p.isOfficial,
    });
  }

  const blocks: string[] = [];
  let usedChars = 0;

  for (let i = 0; i < response.results.length; i += 1) {
    const r = response.results[i]!;
    const idx = i + 1;
    const key = normalizeUrlForDedup(r.url);
    const pm = pageMetaByUrl.get(key);
    const pubDate = pm?.publishedDate || r.publishedDate;
    const updDate = pm?.updatedDate || r.updatedDate;
    const isOfficial = Boolean(pm?.isOfficial || r.isOfficial);

    const metaParts = [
      `Domain: ${r.domain}`,
      `URL: ${r.url}`,
      `Source: ${r.source}`,
    ];
    if (isOfficial) metaParts.push("Official: YES");
    if (updDate) metaParts.push(`Updated: ${updDate}`);
    else if (pubDate) metaParts.push(`Published: ${pubDate}`);
    else if (r.publishedAt) metaParts.push(`Date: ${r.publishedAt}`);

    const deepPassages = pageByCanonicalUrl.get(key);
    const entry = deepPassages
      ? [
          `[${idx}] ${r.title}${isOfficial ? " [OFFICIAL]" : ""}`,
          metaParts.join(" | "),
          `Deep-Read BM25 Passages:\n${deepPassages}`,
        ].join("\n")
      : [
          `[${idx}] ${r.title}${isOfficial ? " [OFFICIAL]" : ""}`,
          metaParts.join(" | "),
          `Verified Snippet: ${r.snippet || "(no snippet)"}`,
        ].join("\n");

    if (usedChars + entry.length > maxChars && i >= 10) {
      // Compact tail line so the model still knows total [1]..[N] URLs/titles without blowing context
      const compact = `[${idx}] ${r.title}${isOfficial ? " [OFFICIAL]" : ""} — ${r.url}${updDate || pubDate ? ` (${updDate || pubDate})` : ""}`;
      blocks.push(compact);
      usedChars += compact.length + 7;
    } else {
      blocks.push(entry);
      usedChars += entry.length + 7;
    }
  }

  return blocks.join("\n\n---\n\n");
}

function formatNumberedResults(results: ReadonlyArray<YSearchResult>): string {
  if (results.length === 0) return "No results found.";
  return results
    .map((r, i) => {
      const idx = i + 1;
      const date = r.updatedDate || r.publishedDate || r.publishedAt;
      const dateTag = date ? ` (${date})` : "";
      const officialTag = r.isOfficial ? " [OFFICIAL]" : "";
      return `[${idx}] ${r.title}${officialTag}\nURL: ${r.url}\nDomain: ${r.domain} | Source: ${r.source}${dateTag}\nSnippet: ${r.snippet || "(no snippet)"}`;
    })
    .join("\n\n");
}

/**
 * Formats pre-fetched YSearch results into a strict, numbered, date-tagged,
 * conflict-aware evidence dossier (~24k–28k char budget) for direct synthesis.
 */
export function formatYSearchFallbackContext(response: YSearchResponse): string {
  if (response.results.length === 0) return "";
  const isDeep = response.mode === "deep";
  const ws = response.waveStats;
  const waveNote = ws
    ? ` | Wave1: ${ws.wave1Sources} sources${ws.officialUrlsSeeded ? ` (+${ws.officialUrlsSeeded} official)` : ""}, Wave2: ${ws.wave2Pages} pages, Wave3: ${ws.wave3Queries}q/${ws.wave3Pages}p${ws.plannerUsedLlm ? ", Planner: LLM" : ""}${ws.auditorUsedLlm ? ", Auditor: LLM" : ""}${ws.conflictsFound > 0 ? `, Conflicts: ${ws.conflictsFound}` : ""}`
    : response.round2Triggered
      ? " | Wave-3 verification completed"
      : "";
  const domainNote = response.domainContext ? ` | Domain: ${response.domainContext}` : "";
  const header = `[YSearch ${isDeep ? "Deep Research Evidence Dossier" : "Live Web Context"} — query: "${response.query}" — ${response.results.length} sources, ${response.pages.length} deep-read pages${domainNote}${waveNote}]`;

  const instructions = isDeep
    ? STRICT_DEEP_GROUNDING_RULES
    : [
        "Use the numbered sources below to ground your answer. Place inline citation markers like [1], [2], or [1][2] directly after supported claims matching the numbered list below. Never invent citation numbers. Prefer newer official web sources over older training memory. If the user also attached a file/document, cross-reference it cleanly with the live web results.",
        FOLLOWUP_SUGGESTIONS_INSTRUCTION,
      ].join("\n\n");

  const sections = [header, instructions];
  if (response.priorMemorySummary) {
    sections.push(response.priorMemorySummary);
  }
  const conflictBlock = buildConflictLedgerBlock(response);
  if (conflictBlock) {
    sections.push(conflictBlock);
  }
  sections.push(buildEvidenceDossier(response, isDeep ? 34_000 : 12_000));

  return sections.join("\n\n");
}

/**
 * Explicit system warning injected when live web search returns 0 sources
 * so the model NEVER hallucinates fake `[1]..[4]` citations or claims it checked 2026 docs.
 */
export function formatYSearchZeroSourcesWarning(query: string): string {
  const cleanQuery = extractCleanSearchQuery(query, undefined, 160);
  return [
    `[YSearch Live Web Search Notice — 0 live sources returned${cleanQuery ? ` for "${cleanQuery}"` : ""}]`,
    "Live web search returned 0 sources (network issue, rate limit, or no live matches).",
    "CRITICAL RULES:",
    "1. Do NOT fabricate numbered citations like [1], [2], [3], or [4].",
    "2. Do NOT claim you checked live 2025/2026 official documentation or recent web pages.",
    "3. Clearly disclose to the user that live web search returned 0 sources right now (suggest checking connection) and mark any current pricing/limit/changelog figures from memory as unverified.",
  ].join("\n");
}

export async function executeYSearchTool(
  call: UnifiedToolCall,
  options?: {
    signal?: AbortSignal;
    onStatus?: (message: string) => void;
    priorCachedPages?: ReadonlyArray<PriorCachedPage>;
    priorMemorySummary?: string;
    onResponse?: (response: YSearchResponse) => void;
  },
): Promise<{
  result: UnifiedToolResult;
  sources: YSearchResult[];
  query?: string;
  pages?: Array<{
    title: string;
    url: string;
    domain: string;
    publishedDate?: string;
    updatedDate?: string;
    isOfficial?: boolean;
  }>;
  plannedQueries?: string[];
  round2Triggered?: boolean;
  response?: YSearchResponse;
}> {
  try {
    if (call.name === YSEARCH_WEB_TOOL_NAME) {
      const rawArgQuery = typeof call.parsedArgs.query === "string" ? call.parsedArgs.query : "";
      const query = extractCleanSearchQuery(rawArgQuery);
      if (!query) {
        return {
          result: {
            toolCallId: call.id,
            name: call.name,
            outputText: JSON.stringify({ ok: false, error: "Missing search query." }),
            isError: true,
          },
          sources: [],
        };
      }
      const rawMode = call.parsedArgs.mode;
      const mode: YSearchMode =
        rawMode === "web" || rawMode === "academic" || rawMode === "code" ? rawMode : "auto";
      const maxResults =
        typeof call.parsedArgs.maxResults === "number"
          ? Math.max(1, Math.min(12, Math.round(call.parsedArgs.maxResults)))
          : 8;

      const res = await runMultiSourceSearch(query, {
        mode,
        maxResults,
        signal: options?.signal,
        onStatus: options?.onStatus,
        priorCachedPages: options?.priorCachedPages,
        priorMemorySummary: options?.priorMemorySummary,
      });
      options?.onResponse?.(res);

      const okSources = res.diagnostics.filter((d) => d.ok).length;
      const text =
        res.results.length === 0
          ? formatYSearchZeroSourcesWarning(res.query)
          : [
              `Query: ${res.query} (${res.results.length} results from ${okSources}/${res.diagnostics.length} calls in ${res.totalLatencyMs}ms)`,
              "",
              formatNumberedResults(res.results),
              "",
              FOLLOWUP_SUGGESTIONS_INSTRUCTION,
            ].join("\n");

      return {
        result: {
          toolCallId: call.id,
          name: call.name,
          outputText: text,
          isError: res.results.length === 0,
          meta: { sourceCount: res.results.length, latencyMs: res.totalLatencyMs },
        },
        sources: res.results,
        query: res.query,
        response: res,
      };
    }

    if (call.name === YSEARCH_READ_PAGE_TOOL_NAME) {
      const url = typeof call.parsedArgs.url === "string" ? call.parsedArgs.url.trim() : "";
      if (!url) {
        return {
          result: {
            toolCallId: call.id,
            name: call.name,
            outputText: JSON.stringify({ ok: false, error: "Missing URL." }),
            isError: true,
          },
          sources: [],
        };
      }
      const maxChars =
        typeof call.parsedArgs.maxChars === "number"
          ? Math.max(400, Math.min(12_000, Math.round(call.parsedArgs.maxChars)))
          : 6000;

      options?.onStatus?.("Reading page…");
      const page = await readWebPage(url, { maxChars, signal: options?.signal });
      const text = [
        `Title: ${page.title}`,
        `URL: ${page.url}`,
        page.byline ? `Byline: ${page.byline}` : null,
        `Characters: ${page.charCount}`,
        "",
        page.markdown,
      ]
        .filter((line) => line !== null)
        .join("\n");

      const sourceItem: YSearchResult = {
        title: page.title,
        url: page.url,
        domain: page.domain,
        snippet: page.excerpt,
        source: "duckduckgo",
      };

      return {
        result: {
          toolCallId: call.id,
          name: call.name,
          outputText: text,
          isError: false,
          meta: { url: page.url, charCount: page.charCount },
        },
        sources: [sourceItem],
        pages: [{ title: page.title, url: page.url, domain: page.domain }],
      };
    }

    if (call.name === YSEARCH_DEEP_RESEARCH_TOOL_NAME) {
      const rawQuery =
        typeof call.parsedArgs.query === "string" ? call.parsedArgs.query.trim() : "";
      const focus =
        typeof call.parsedArgs.focus === "string" ? call.parsedArgs.focus.trim() : "";
      const query = extractCleanSearchQuery(focus ? `${rawQuery} ${focus}` : rawQuery);
      if (!query) {
        return {
          result: {
            toolCallId: call.id,
            name: call.name,
            outputText: JSON.stringify({ ok: false, error: "Missing research query." }),
            isError: true,
          },
          sources: [],
        };
      }

      const res = await runMultiSourceSearch(query, {
        mode: "deep",
        maxResults: 50,
        signal: options?.signal,
        onStatus: options?.onStatus,
        priorCachedPages: options?.priorCachedPages,
        priorMemorySummary: options?.priorMemorySummary,
      });
      options?.onResponse?.(res);

      const entitySummary =
        res.entities && res.entities.length > 0 ? ` | Entities: ${res.entities.join(", ")}` : "";
      const conflictBlock = buildConflictLedgerBlock(res);
      const ws = res.waveStats;
      const waveNote = ws
        ? ` | Wave1: ${ws.wave1Sources}, Wave2: ${ws.wave2Pages}p, Wave3: ${ws.wave3Queries}q/${ws.wave3Pages}p`
        : "";
      const text =
        res.results.length === 0
          ? formatYSearchZeroSourcesWarning(res.query)
          : [
              `Deep Research v3: "${res.query}" (${res.results.length} sources scanned, ${res.pages.length} pages deep-read, ${res.totalLatencyMs}ms${entitySummary}${waveNote})`,
              "",
              STRICT_DEEP_GROUNDING_RULES,
              ...(res.priorMemorySummary ? ["", res.priorMemorySummary] : []),
              ...(conflictBlock ? ["", conflictBlock] : []),
              "",
              "## Numbered Evidence Dossier",
              buildEvidenceDossier(res, 34_000),
            ].join("\n");

      return {
        result: {
          toolCallId: call.id,
          name: call.name,
          outputText: text,
          isError: res.results.length === 0,
          meta: {
            sourceCount: res.results.length,
            pagesRead: res.pages.length,
            latencyMs: res.totalLatencyMs,
            round2Triggered: Boolean(res.round2Triggered),
            conflictsFound: res.conflicts?.length ?? 0,
          },
        },
        sources: res.results,
        query: res.query,
        pages: res.pages.map((p) => ({
          title: p.title,
          url: p.url,
          domain: p.domain,
          ...(p.publishedDate ? { publishedDate: p.publishedDate } : {}),
          ...(p.updatedDate ? { updatedDate: p.updatedDate } : {}),
          isOfficial: Boolean(p.isOfficial),
        })),
        plannedQueries: res.plannedQueries,
        round2Triggered: res.round2Triggered,
        response: res,
      };
    }

    return {
      result: {
        toolCallId: call.id,
        name: call.name,
        outputText: JSON.stringify({ ok: false, error: `Unknown YSearch tool: ${call.name}` }),
        isError: true,
      },
      sources: [],
    };
  } catch (err) {
    return {
      result: {
        toolCallId: call.id,
        name: call.name,
        outputText: JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : "YSearch tool execution failed.",
        }),
        isError: true,
      },
      sources: [],
    };
  }
}
