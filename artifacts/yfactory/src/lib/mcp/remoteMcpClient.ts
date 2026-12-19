import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { UnifiedToolDefinition } from "@/lib/ai/toolProtocol";
import {
  McpApiError,
  type McpServerDiscoveryResult,
  type McpToolCallResult,
  type McpToolDefinition,
} from "@/lib/mcpApi";
import {
  buildServerCustomHeaders,
  type StoredMcpServer,
} from "@/lib/mcpStore";

export const MCP_CONNECT_TIMEOUT_MS = 15_000;
export const MCP_TOOL_CALL_TIMEOUT_MS = 30_000;
export const MAX_ENABLED_MCP_TOOLS = 30;

export type RemoteMcpTransportMode = "auto" | "streamable-http" | "sse";

export type RemoteMcpServerConfig = {
  id?: string;
  name?: string;
  url: string;
  authToken?: string;
  customHeaders?: Record<string, string>;
  transportMode?: RemoteMcpTransportMode;
};

export type EnabledMcpToolsBundle = {
  definitions: UnifiedToolDefinition[];
  routeMap: Map<string, { server: StoredMcpServer; originalToolName: string }>;
};

function isLocalhostHost(hostname: string): boolean {
  const clean = hostname.toLowerCase();
  return (
    clean === "localhost" ||
    clean === "127.0.0.1" ||
    clean === "::1" ||
    clean === "[::1]"
  );
}

/**
 * Validates that a user-configured Remote MCP endpoint uses HTTPS,
 * allowing plain HTTP only for loopback development hosts.
 */
export function validateRemoteMcpUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new McpApiError("Enter a valid HTTPS MCP server URL.", "invalid_url", 400);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new McpApiError(
      "Invalid MCP server URL. Use a full https:// endpoint.",
      "invalid_url",
      400,
    );
  }
  if (parsed.protocol === "https:") {
    return parsed;
  }
  if (parsed.protocol === "http:" && isLocalhostHost(parsed.hostname)) {
    return parsed;
  }
  throw new McpApiError(
    "Remote MCP servers must use HTTPS (HTTP is only allowed for localhost).",
    "invalid_url",
    400,
  );
}

/**
 * Builds request headers for a Remote MCP server without logging secret values.
 */
export function buildMcpRequestHeaders(
  config: RemoteMcpServerConfig,
): Record<string, string> {
  const headers: Record<string, string> = {};
  if (config.customHeaders) {
    for (const [key, val] of Object.entries(config.customHeaders)) {
      const k = key.trim();
      const v = val.trim();
      if (k && v) {
        headers[k] = v;
      }
    }
  }
  const hasAuthHeader = Object.keys(headers).some(
    (k) => k.toLowerCase() === "authorization",
  );
  const token = config.authToken?.trim();
  if (token && !hasAuthHeader) {
    headers.Authorization = /^bearer\s+/i.test(token) ? token : `Bearer ${token}`;
  }
  return headers;
}

function getHttpStatusFromError(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const code = (err as { code?: unknown; status?: unknown }).code;
  if (typeof code === "number" && code >= 100 && code < 600) return code;
  const status = (err as { status?: unknown }).status;
  if (typeof status === "number" && status >= 100 && status < 600) return status;
  const msg = err instanceof Error ? err.message : "";
  const match = /\bHTTP\s+(\d{3})\b|\bstatus[:\s]+(\d{3})\b|\b(401|403|404|405)\b/i.exec(msg);
  if (match) {
    const parsed = Number(match[1] ?? match[2] ?? match[3]);
    if (Number.isFinite(parsed) && parsed >= 100 && parsed < 600) return parsed;
  }
  return null;
}

function isAbortOrTimeoutError(err: unknown, timedOut: boolean): boolean {
  if (timedOut) return true;
  if (err instanceof DOMException && err.name === "AbortError") return true;
  if (err instanceof Error && err.name === "AbortError") return true;
  return false;
}

function isLikelyCorsOrNetworkError(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /failed to fetch|networkerror|load failed|cors|preflight|network request failed/i.test(
    msg,
  );
}

function scrubHeaderSecrets(message: string, headers: Record<string, string>): string {
  let out = message;
  for (const val of Object.values(headers)) {
    const trimmed = val.trim();
    if (trimmed.length >= 6) {
      out = out.split(trimmed).join("[redacted]");
    }
    const strippedBearer = trimmed.replace(/^bearer\s+/i, "").trim();
    if (strippedBearer.length >= 6 && strippedBearer !== trimmed) {
      out = out.split(strippedBearer).join("[redacted]");
    }
  }
  return out;
}

function normalizeMcpError(
  err: unknown,
  headers: Record<string, string>,
  timedOut: boolean,
  externalAborted: boolean,
  operationLabel: string,
): McpApiError {
  if (err instanceof McpApiError) return err;

  if (externalAborted) {
    return new McpApiError(
      `MCP ${operationLabel} was cancelled.`,
      "cancelled",
      499,
    );
  }
  if (timedOut || isAbortOrTimeoutError(err, timedOut)) {
    return new McpApiError(
      `MCP ${operationLabel} timed out waiting for the remote server.`,
      "timeout",
      408,
    );
  }

  const status = getHttpStatusFromError(err);
  if (status === 401 || status === 403) {
    return new McpApiError(
      `MCP server rejected credentials (HTTP ${status}). Verify your Bearer token or custom header.`,
      "auth_failed",
      status,
    );
  }

  if (isLikelyCorsOrNetworkError(err)) {
    return new McpApiError(
      "Could not reach the MCP server directly from your browser. The server may block browser preflight requests (CORS) or be offline.",
      "cors_or_network",
      0,
    );
  }

  const rawMsg = err instanceof Error ? err.message : `MCP ${operationLabel} failed.`;
  const cleanMsg = scrubHeaderSecrets(rawMsg, headers).slice(0, 320);
  return new McpApiError(cleanMsg || `MCP ${operationLabel} failed.`, "mcp_error", status ?? 500);
}

function createCombinedAbortSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): {
  signal: AbortSignal;
  didTimeout: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException("MCP request timed out", "AbortError"));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    },
  };
}

function createHeaderAwareFetch(
  baseHeaders: Record<string, string>,
  signal: AbortSignal,
): typeof fetch {
  return async (input, init) => {
    const merged = new Headers(init?.headers);
    for (const [key, val] of Object.entries(baseHeaders)) {
      if (!merged.has(key)) {
        merged.set(key, val);
      }
    }
    return fetch(input, {
      ...init,
      headers: merged,
      signal: init?.signal ?? signal,
    });
  };
}

async function withMcpClient<T>(
  config: RemoteMcpServerConfig,
  timeoutMs: number,
  externalSignal: AbortSignal | undefined,
  operationLabel: string,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const url = validateRemoteMcpUrl(config.url);
  const headers = buildMcpRequestHeaders(config);
  const { signal, didTimeout, cleanup } = createCombinedAbortSignal(
    timeoutMs,
    externalSignal,
  );
  const customFetch = createHeaderAwareFetch(headers, signal);

  const makeClient = () =>
    new Client(
      { name: "yfactory-browser-client", version: "2.0.0" },
      { capabilities: {} },
    );

  let client: Client | null = null;
  let lastConnectError: unknown = null;

  const mode: RemoteMcpTransportMode = config.transportMode ?? "auto";

  try {
    // 1. Primary transport: Streamable HTTP (modern MCP spec)
    if (mode === "auto" || mode === "streamable-http") {
      try {
        const streamableClient = makeClient();
        const transport = new StreamableHTTPClientTransport(url, {
          requestInit: { headers, signal },
          fetch: customFetch,
        });
        await streamableClient.connect(transport, { signal });
        client = streamableClient;
      } catch (err) {
        lastConnectError = err;
        const status = getHttpStatusFromError(err);
        const shouldSkipFallback =
          mode === "streamable-http" ||
          isAbortOrTimeoutError(err, didTimeout()) ||
          Boolean(externalSignal?.aborted) ||
          status === 401 ||
          status === 403;
        if (shouldSkipFallback) {
          throw normalizeMcpError(
            err,
            headers,
            didTimeout(),
            Boolean(externalSignal?.aborted),
            operationLabel,
          );
        }
      }
    }

    // 2. Graceful fallback (or explicit selection): SSE transport
    if (!client && (mode === "auto" || mode === "sse")) {
      try {
        const sseClient = makeClient();
        const sseTransport = new SSEClientTransport(url, {
          requestInit: { headers, signal },
          fetch: customFetch,
        });
        await sseClient.connect(sseTransport, { signal });
        client = sseClient;
      } catch (sseErr) {
        throw normalizeMcpError(
          sseErr ?? lastConnectError,
          headers,
          didTimeout(),
          Boolean(externalSignal?.aborted),
          operationLabel,
        );
      }
    }

    if (!client) {
      throw normalizeMcpError(
        lastConnectError ?? new Error("Could not connect to MCP server."),
        headers,
        didTimeout(),
        Boolean(externalSignal?.aborted),
        operationLabel,
      );
    }

    try {
      return await fn(client);
    } catch (opErr) {
      throw normalizeMcpError(
        opErr,
        headers,
        didTimeout(),
        Boolean(externalSignal?.aborted),
        operationLabel,
      );
    }
  } finally {
    cleanup();
    if (client) {
      await client.close().catch(() => {});
    }
  }
}

function normalizeToolsList(
  tools: Array<{
    name?: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
  }>,
): McpToolDefinition[] {
  return tools
    .filter((t) => typeof t?.name === "string" && t.name.trim().length > 0)
    .map((t) => ({
      name: t.name!.trim(),
      description: typeof t.description === "string" ? t.description : "",
      inputSchema:
        t.inputSchema && typeof t.inputSchema === "object" && !Array.isArray(t.inputSchema)
          ? t.inputSchema
          : { type: "object", properties: {} },
    }));
}

function extractToolContentText(content: Array<Record<string, unknown>>): string {
  const parts: string[] = [];
  for (const item of content) {
    if (item.type === "text" && typeof item.text === "string") {
      parts.push(item.text);
    } else if (item.type === "resource" && item.resource && typeof item.resource === "object") {
      const res = item.resource as { text?: unknown; uri?: unknown };
      if (typeof res.text === "string") parts.push(res.text);
      else if (typeof res.uri === "string") parts.push(`[Resource: ${res.uri}]`);
    } else {
      try {
        parts.push(JSON.stringify(item));
      } catch {
        // ignore unserializable item
      }
    }
  }
  return parts.join("\n").trim();
}

/**
 * Tests connectivity to a Remote MCP server and returns server info + discovered tools.
 */
export async function testMcpServer(
  config: RemoteMcpServerConfig,
  signal?: AbortSignal,
): Promise<McpServerDiscoveryResult> {
  return withMcpClient(
    config,
    MCP_CONNECT_TIMEOUT_MS,
    signal,
    "connection",
    async (client) => {
      const serverVersion = client.getServerVersion();
      const listed = await client.listTools(undefined, {
        timeout: MCP_CONNECT_TIMEOUT_MS,
      });
      return {
        protocolVersion: "2025-03-26",
        serverName: serverVersion?.name || config.name || "Remote MCP Server",
        serverVersion: serverVersion?.version || "unknown",
        tools: normalizeToolsList(listed.tools ?? []),
      };
    },
  );
}

/**
 * Lists all tools advertised by a Remote MCP server.
 */
export async function listRemoteMcpTools(
  config: RemoteMcpServerConfig,
  signal?: AbortSignal,
): Promise<McpToolDefinition[]> {
  const discovery = await testMcpServer(config, signal);
  return discovery.tools;
}

/**
 * Calls a single tool directly on a Remote MCP server from the client.
 */
export async function callRemoteMcpTool(
  config: RemoteMcpServerConfig,
  toolName: string,
  args: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<McpToolCallResult> {
  const cleanToolName = toolName.trim();
  if (!cleanToolName) {
    throw new McpApiError("Tool name is required.", "invalid_tool", 400);
  }
  return withMcpClient(
    config,
    MCP_TOOL_CALL_TIMEOUT_MS,
    signal,
    `tool call (${cleanToolName})`,
    async (client) => {
      const res = await client.callTool(
        { name: cleanToolName, arguments: args },
        undefined,
        { timeout: MCP_TOOL_CALL_TIMEOUT_MS },
      );
      const rawContent = Array.isArray(res.content)
        ? (res.content as Array<Record<string, unknown>>)
        : [];
      return {
        isError: Boolean(res.isError),
        contentText: extractToolContentText(rawContent),
        rawContent,
      };
    },
  );
}

function slugifySegment(raw: string, maxLen: number): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
  return (cleaned || "srv").slice(0, maxLen);
}

/**
 * Creates a safe, collision-resistant tool identifier (`mcp__<serverSlug>__<toolName>`)
 * constrained to `[a-zA-Z0-9_-]` and <= 64 characters for OpenAI/Anthropic/Gemini compatibility.
 */
export function makeMcpNamespacedToolName(
  serverKey: string,
  toolName: string,
): string {
  const serverSlug = slugifySegment(serverKey, 20);
  const toolSlug = slugifySegment(toolName, 36);
  const full = `mcp__${serverSlug}__${toolSlug}`;
  return full.slice(0, 64);
}

/**
 * Converts enabled & connected stored MCP servers into unified native tool definitions
 * with a reverse lookup map so tool calls execute on the originating server.
 */
export function listAllEnabledMcpTools(
  servers: ReadonlyArray<StoredMcpServer>,
): EnabledMcpToolsBundle {
  const definitions: UnifiedToolDefinition[] = [];
  const routeMap = new Map<string, { server: StoredMcpServer; originalToolName: string }>();
  const usedNames = new Set<string>();

  for (const srv of servers) {
    if (!srv.enabled || !srv.connected) continue;
    const disabled = new Set(srv.disabledTools ?? []);
    const serverKey = srv.catalogId || srv.name || srv.id;

    for (const tool of srv.tools ?? []) {
      if (definitions.length >= MAX_ENABLED_MCP_TOOLS) break;
      if (disabled.has(tool.name)) continue;

      let namespaced = makeMcpNamespacedToolName(serverKey, tool.name);
      if (usedNames.has(namespaced)) {
        const suffix = `_${usedNames.size}`;
        namespaced = `${namespaced.slice(0, Math.max(1, 64 - suffix.length))}${suffix}`;
      }
      usedNames.add(namespaced);

      definitions.push({
        name: namespaced,
        description: `[${srv.name}] ${tool.description || tool.name}`.slice(0, 500),
        parameters:
          tool.inputSchema && typeof tool.inputSchema === "object"
            ? tool.inputSchema
            : { type: "object", properties: {} },
        source: "mcp",
        serverId: srv.id,
        serverName: srv.name,
        originalName: tool.name,
      });
      routeMap.set(namespaced, { server: srv, originalToolName: tool.name });
    }
    if (definitions.length >= MAX_ENABLED_MCP_TOOLS) break;
  }

  return { definitions, routeMap };
}

/**
 * Convenience helper to convert a `StoredMcpServer` into a `RemoteMcpServerConfig`.
 */
export function toRemoteMcpConfig(
  server: StoredMcpServer,
  resolvedSecrets?: { authToken?: string; customHeaders?: Record<string, string> },
): RemoteMcpServerConfig {
  return {
    id: server.id,
    name: server.name,
    url: server.url,
    authToken: resolvedSecrets?.authToken ?? (server.authToken || undefined),
    customHeaders: resolvedSecrets?.customHeaders ?? buildServerCustomHeaders(server),
    transportMode: server.transportMode ?? "auto",
  };
}
