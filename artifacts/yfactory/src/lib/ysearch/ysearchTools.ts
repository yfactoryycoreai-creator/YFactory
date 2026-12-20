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
      "Search the live web across multiple sources (DuckDuckGo HTML/Lite, Wikipedia AR/EN, GitHub, HackerNews, arXiv, and configured BYOK search APIs). Returns compact numbered results with title, URL, domain, source badge, and snippet.",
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
          description: "Maximum number of results to return (1-12, default 6).",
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
      "Run YSearch Deep Research Engine v2: fans out 4-6 targeted queries, discovers 12-18 authority-ranked diverse sources, deep-reads the top 8 official pages (with automatic JS/SPA Jina rescue and BM25 passage extraction), and automatically performs a Round-2 numeric-evidence gap-check search for under-covered entities.",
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

const STRICT_DEEP_GROUNDING_RULES = [
  "[Strict Evidence-Grounding Rules — Deep Research v2]",
  "1. Rely FIRST AND FOREMOST on the fetched numbered evidence dossier [1]..[N].",
  "2. Attach inline citations like [n] or [1][2] IMMEDIATELY after every concrete number, price, limit, quota, date, or technical claim.",
  "3. NEVER invent citation numbers outside [1]..[N], and NEVER fill missing prices, dates, or limits from stale pretraining memory.",
  '4. If a requested specific figure, price, limit, or date does NOT appear anywhere in [1]..[N], explicitly label it: "غير مؤكد من مصدر حديث" (Arabic) / "Unverified from recent sources" (English) / "Non confirmé par une source récente" (French).',
  "5. Fulfill EVERY requested section, entity, and exact item count from the user prompt (for example, if asked for 3 traps per 4 platforms, deliver all 12 items clearly).",
  "6. When calculating token or usage costs, explicitly convert units step-by-step before multiplying (e.g., 4,500,000,000 tokens = 4,500 million tokens — NEVER multiply raw billions directly by per-million-token prices), and double-check every subtotal before stating the final monthly cost.",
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
  }
  return base.join("\n");
}

function buildEvidenceDossier(response: YSearchResponse): string {
  if (response.results.length === 0) return "No results found.";

  const pageByCanonicalUrl = new Map<string, string>();
  for (const p of response.pages) {
    if (p.markdown.trim()) {
      pageByCanonicalUrl.set(normalizeUrlForDedup(p.url), p.markdown.trim());
    }
  }

  return response.results
    .map((r, i) => {
      const idx = i + 1;
      const date = r.publishedAt ? ` | Date: ${r.publishedAt}` : "";
      const deepPassages = pageByCanonicalUrl.get(normalizeUrlForDedup(r.url));
      if (deepPassages) {
        return [
          `[${idx}] ${r.title}`,
          `Domain: ${r.domain} | URL: ${r.url} | Source: ${r.source}${date}`,
          `Deep-Read BM25 Passages:\n${deepPassages}`,
        ].join("\n");
      }
      return [
        `[${idx}] ${r.title}`,
        `Domain: ${r.domain} | URL: ${r.url} | Source: ${r.source}${date}`,
        `Verified Snippet: ${r.snippet || "(no snippet)"}`,
      ].join("\n");
    })
    .join("\n\n---\n\n");
}

function formatNumberedResults(results: ReadonlyArray<YSearchResult>): string {
  if (results.length === 0) return "No results found.";
  return results
    .map((r, i) => {
      const idx = i + 1;
      const date = r.publishedAt ? ` (${r.publishedAt})` : "";
      return `[${idx}] ${r.title}\nURL: ${r.url}\nDomain: ${r.domain} | Source: ${r.source}${date}\nSnippet: ${r.snippet || "(no snippet)"}`;
    })
    .join("\n\n");
}

/**
 * Formats pre-fetched YSearch results into a strict, numbered evidence dossier
 * for non-tool fallback models (or direct synthesis) when Web/Deep is toggled ON.
 */
export function formatYSearchFallbackContext(response: YSearchResponse): string {
  if (response.results.length === 0) return "";
  const isDeep = response.mode === "deep";
  const roundNote = response.round2Triggered ? " | Round-2 gap-check completed" : "";
  const header = `[YSearch ${isDeep ? "Deep Research v2 Evidence Dossier" : "Live Web Context"} — query: "${response.query}" — ${response.results.length} sources, ${response.pages.length} deep-read pages${roundNote}]`;

  const instructions = isDeep
    ? STRICT_DEEP_GROUNDING_RULES
    : "Use the numbered sources below to ground your answer. Place inline citation markers like [1], [2], or [1][2] directly after supported claims matching the numbered list below. Never invent citation numbers. Prefer newer web sources over older training memory.";

  return [header, instructions, "", buildEvidenceDossier(response)].join("\n\n");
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
  },
): Promise<{
  result: UnifiedToolResult;
  sources: YSearchResult[];
  query?: string;
  pages?: Array<{ title: string; url: string; domain: string }>;
  plannedQueries?: string[];
  round2Triggered?: boolean;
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
          : 6;

      const res = await runMultiSourceSearch(query, {
        mode,
        maxResults,
        signal: options?.signal,
        onStatus: options?.onStatus,
      });

      const okSources = res.diagnostics.filter((d) => d.ok).length;
      const text =
        res.results.length === 0
          ? formatYSearchZeroSourcesWarning(res.query)
          : [
              `Query: ${res.query} (${res.results.length} results from ${okSources}/${res.diagnostics.length} calls in ${res.totalLatencyMs}ms)`,
              "",
              formatNumberedResults(res.results),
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
        maxResults: 18,
        signal: options?.signal,
        onStatus: options?.onStatus,
      });

      const entitySummary =
        res.entities && res.entities.length > 0 ? ` | Entities: ${res.entities.join(", ")}` : "";
      const r2Summary = res.round2Triggered ? " | Round-2 gap-check executed" : "";
      const text =
        res.results.length === 0
          ? formatYSearchZeroSourcesWarning(res.query)
          : [
              `Deep Research v2: "${res.query}" (${res.results.length} sources, ${res.pages.length} official pages deep-read, ${res.totalLatencyMs}ms${entitySummary}${r2Summary})`,
              "",
              STRICT_DEEP_GROUNDING_RULES,
              "",
              "## Numbered Evidence Dossier",
              buildEvidenceDossier(res),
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
          },
        },
        sources: res.results,
        query: res.query,
        pages: res.pages.map((p) => ({
          title: p.title,
          url: p.url,
          domain: p.domain,
        })),
        plannedQueries: res.plannedQueries,
        round2Triggered: res.round2Triggered,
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
