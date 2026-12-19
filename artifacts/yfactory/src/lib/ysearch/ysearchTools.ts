import type {
  UnifiedToolCall,
  UnifiedToolDefinition,
  UnifiedToolResult,
} from "../ai/toolProtocol.ts";
import { readWebPage } from "./pageReader";
import {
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
      "Search the live web across multiple sources (DuckDuckGo, Wikipedia AR/EN, GitHub, arXiv, and configured BYOK search APIs). Returns compact numbered results with title, URL, domain, source badge, and snippet.",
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
          description: "Maximum number of results to return (1-10, default 6).",
        },
      },
      required: ["query"],
    },
    source: "local",
  },
  {
    name: YSEARCH_READ_PAGE_TOOL_NAME,
    description:
      "Fetch a specific public http/https web page directly from the device, strip ads and boilerplate with Readability, and return clean Markdown text.",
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
      "Perform deep multi-source web research in one step: searches multiple sources AND automatically fetches + cleans the top 3 authoritative pages into concise Markdown with numbered citations.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Research question or topic to investigate deeply.",
        },
        focus: {
          type: "string",
          description: "Optional angle or constraint to guide the search query.",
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

/**
 * Concise system instruction appended ONLY when YSearch is enabled for the turn.
 */
export function buildYSearchSystemPrompt(mode: YSearchComposerMode): string {
  const base = [
    "[YSearch Web Tools]",
    `You have live client-side web search tools: \`${YSEARCH_WEB_TOOL_NAME}\`, \`${YSEARCH_READ_PAGE_TOOL_NAME}\`, and \`${YSEARCH_DEEP_RESEARCH_TOOL_NAME}\`.`,
    "When answering from search results, ALWAYS place inline citation markers like [1], [2], or [1, 2] immediately after supported statements matching the numbered sources returned by the tool. Never invent citation numbers outside the returned list.",
    `Use \`${YSEARCH_DEEP_RESEARCH_TOOL_NAME}\` for complex, multi-part, or current research questions, and \`${YSEARCH_READ_PAGE_TOOL_NAME}\` when inspecting a specific URL.`,
  ];
  if (mode === "deep") {
    base.push(
      "The user explicitly selected Deep Research mode. Prefer calling `ysearch_deep_research` first and synthesize a thorough, well-cited answer.",
    );
  }
  return base.join("\n");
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
 * Formats pre-fetched YSearch results into compact context for non-tool fallback models
 * when the user explicitly toggles Web or Deep ON in the composer.
 */
export function formatYSearchFallbackContext(response: YSearchResponse): string {
  if (response.results.length === 0) return "";
  const sections: string[] = [
    `[YSearch Live Web Context — query: "${response.query}" — mode: ${response.mode}]`,
    "Use the numbered sources below to ground your answer. ALWAYS place inline citation markers like [1], [2], or [1, 2] directly after supported claims matching the numbered list below. Never invent citation numbers. If a source conflicts with older training data, prefer the newer web source.",
    "",
    formatNumberedResults(response.results),
  ];

  if (response.pages.length > 0) {
    sections.push("", "[Extracted Page Content]");
    response.pages.forEach((page) => {
      const matchIdx = response.results.findIndex((r) => r.url === page.url);
      const marker = matchIdx >= 0 ? `[${matchIdx + 1}]` : `[${page.domain}]`;
      sections.push(`\n--- ${marker} ${page.title} (${page.url}) ---\n${page.markdown}`);
    });
  }

  return sections.join("\n");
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
}> {
  try {
    if (call.name === YSEARCH_WEB_TOOL_NAME) {
      const query = typeof call.parsedArgs.query === "string" ? call.parsedArgs.query.trim() : "";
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
          ? Math.max(1, Math.min(10, Math.round(call.parsedArgs.maxResults)))
          : 6;

      const res = await runMultiSourceSearch(query, {
        mode,
        maxResults,
        signal: options?.signal,
        onStatus: options?.onStatus,
      });

      const okSources = res.diagnostics.filter((d) => d.ok).length;
      const text = [
        `Query: ${res.query} (${res.results.length} results from ${okSources}/${res.diagnostics.length} sources in ${res.totalLatencyMs}ms)`,
        "",
        formatNumberedResults(res.results),
      ].join("\n");

      return {
        result: {
          toolCallId: call.id,
          name: call.name,
          outputText: text,
          isError: false,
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
      const query = focus ? `${rawQuery} ${focus}`.trim() : rawQuery;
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
        maxResults: 6,
        signal: options?.signal,
        onStatus: options?.onStatus,
      });

      const parts: string[] = [
        `Deep Research: "${res.query}" (${res.results.length} sources, ${res.pages.length} full pages read, ${res.totalLatencyMs}ms)`,
        "",
        "## Search Citations",
        formatNumberedResults(res.results),
      ];

      if (res.pages.length > 0) {
        parts.push("", "## Extracted Page Markdown");
        res.pages.forEach((p) => {
          const matchIdx = res.results.findIndex((r) => r.url === p.url);
          const marker = matchIdx >= 0 ? `[${matchIdx + 1}]` : `[${p.domain}]`;
          parts.push(`\n### ${marker} ${p.title}\nURL: ${p.url}\n\n${p.markdown}`);
        });
      }

      return {
        result: {
          toolCallId: call.id,
          name: call.name,
          outputText: parts.join("\n"),
          isError: false,
          meta: {
            sourceCount: res.results.length,
            pagesRead: res.pages.length,
            latencyMs: res.totalLatencyMs,
          },
        },
        sources: res.results,
        query: res.query,
        pages: res.pages.map((p) => ({
          title: p.title,
          url: p.url,
          domain: p.domain,
        })),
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
