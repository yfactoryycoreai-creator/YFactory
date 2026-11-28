import dns from "node:dns/promises";
import net from "node:net";

export const MCP_PROTOCOL_VERSION = "2025-03-26";

export type McpToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type McpServerDiscoveryResult = {
  protocolVersion: string;
  serverName: string;
  serverVersion: string;
  tools: McpToolDefinition[];
};

export type McpToolCallResult = {
  isError: boolean;
  contentText: string;
  rawContent: Array<Record<string, unknown>>;
};

export class McpProxyError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const MAX_RESPONSE_BYTES = 512 * 1024;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_TOOLS = 80;

const BLOCKED_HEADER_NAMES = new Set([
  "host",
  "content-length",
  "connection",
  "transfer-encoding",
  "upgrade",
  "cookie",
  "origin",
  "referer",
  "x-forwarded-for",
  "x-real-ip",
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark
  if (a >= 224) return true; // Multicast & Reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (net.isIPv4(clean)) return isPrivateOrReservedIpv4(clean);
  if (net.isIPv6(clean)) {
    if (clean === "::" || clean === "::1") return true;
    if (clean.startsWith("::ffff:")) {
      const mapped = clean.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrReservedIpv4(mapped);
    }
    if (/^(?:fc|fd|fe8|fe9|fea|feb)/i.test(clean)) return true; // ULA & Link-local
    if (clean.startsWith("ff")) return true; // Multicast
    return false;
  }
  return true;
}

async function assertSafeMcpUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new McpProxyError(
      "Enter a valid HTTPS MCP server URL.",
      "invalid_url",
      400,
    );
  }

  if (parsed.protocol !== "https:") {
    throw new McpProxyError(
      "Only secure HTTPS MCP server URLs are supported.",
      "https_required",
      400,
    );
  }

  if (parsed.username || parsed.password) {
    throw new McpProxyError(
      "Credentials in URL are not allowed. Use the Authorization token field instead.",
      "invalid_url",
      400,
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new McpProxyError(
      "Local or private network addresses are blocked for security.",
      "blocked_host",
      403,
    );
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new McpProxyError(
        "Private or reserved IP addresses are blocked.",
        "blocked_ip",
        403,
      );
    }
    return parsed;
  }

  let addresses: Array<{ address: string }>;
  try {
    addresses = await dns.lookup(host, { all: true });
  } catch {
    throw new McpProxyError(
      `Could not resolve MCP server host "${host}".`,
      "dns_failed",
      502,
    );
  }

  if (!addresses.length || addresses.some((a) => isPrivateOrReservedIp(a.address))) {
    throw new McpProxyError(
      "MCP server resolved to a private or non-routable IP address.",
      "blocked_ip",
      403,
    );
  }

  return parsed;
}

function buildSafeHeaders(
  url: URL,
  input: {
    authToken?: string;
    customHeaders?: Record<string, string>;
    sessionId?: string;
  },
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": MCP_PROTOCOL_VERSION,
  };

  const host = url.hostname.toLowerCase();
  if (host.endsWith(".replit.dev") || host.endsWith(".repl.co") || host.endsWith(".replit.app")) {
    headers["X-Requested-With"] = "XMLHttpRequest";
    headers.Origin = url.origin;
    headers.Referer = `${url.origin}/`;
  }

  if (input.sessionId) {
    headers["Mcp-Session-Id"] = input.sessionId;
  }

  if (input.customHeaders && typeof input.customHeaders === "object") {
    let count = 0;
    for (const [k, v] of Object.entries(input.customHeaders)) {
      if (count >= 8) break;
      const key = k.trim();
      const lower = key.toLowerCase();
      if (!key || !/^[A-Za-z0-9-]+$/.test(key) || BLOCKED_HEADER_NAMES.has(lower)) {
        continue;
      }
      const val = String(v ?? "").replace(/[\r\n]+/g, "").trim().slice(0, 600);
      if (val) {
        headers[key] = val;
        count += 1;
      }
    }
  }

  const token = (input.authToken ?? "").replace(/[\r\n]+/g, "").trim();
  if (token && !headers.Authorization && !headers.authorization) {
    headers.Authorization = /^Bearer\s+/i.test(token) ? token : `Bearer ${token}`;
  }

  return headers;
}

async function readBoundedText(resp: Response): Promise<string> {
  const reader = resp.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        throw new McpProxyError(
          "MCP server response exceeded the 512 KB safety limit.",
          "response_too_large",
          502,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder("utf-8").decode(merged);
}

function parseJsonRpcPayload(
  rawText: string,
  contentType: string,
  expectedId?: number,
): Record<string, unknown> {
  const trimmed = rawText.trim();
  if (!trimmed) return {};

  const isSse =
    contentType.toLowerCase().includes("text/event-stream") ||
    trimmed.startsWith("event:") ||
    trimmed.startsWith("data:");

  if (isSse) {
    const events: Array<Record<string, unknown>> = [];
    const blocks = trimmed.split(/\r?\n\r?\n/);
    for (const block of blocks) {
      const dataLines = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim());
      if (dataLines.length === 0) continue;
      const joined = dataLines.join("\n").trim();
      if (!joined || joined === "[DONE]") continue;
      try {
        const parsed = JSON.parse(joined);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          events.push(parsed as Record<string, unknown>);
        }
      } catch {
        // Ignore non-JSON SSE keepalive events
      }
    }
    if (expectedId !== undefined) {
      const exact = events.find((e) => e.id === expectedId);
      if (exact) return exact;
    }
    const withResultOrErr = [...events]
      .reverse()
      .find((e) => "result" in e || "error" in e);
    if (withResultOrErr) return withResultOrErr;
    throw new McpProxyError(
      "MCP server returned an empty or unreadable event stream.",
      "invalid_mcp_response",
      502,
    );
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      const match =
        (expectedId !== undefined
          ? parsed.find((p) => p && typeof p === "object" && p.id === expectedId)
          : null) ?? parsed[0];
      if (match && typeof match === "object") {
        return match as Record<string, unknown>;
      }
    }
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new McpProxyError(
    "MCP server returned non-JSON data. Verify this endpoint supports Streamable HTTP MCP.",
    "invalid_mcp_response",
    502,
  );
}

function describeFetchError(err: unknown): string {
  if (!(err instanceof Error)) return "Could not connect to MCP server.";
  const cause = (err as Error & { cause?: unknown }).cause;
  if (cause && typeof cause === "object") {
    const c = cause as { code?: unknown; message?: unknown };
    const code = typeof c.code === "string" ? c.code : "";
    const msg = typeof c.message === "string" ? c.message : "";
    const detail = [code, msg].filter(Boolean).join(" - ");
    if (detail) return `${err.message} (${detail})`;
  }
  return err.message || "Could not connect to MCP server.";
}

async function fetchWithSafeRedirects(
  initialUrl: URL,
  init: RequestInit,
  maxRedirects = 3,
): Promise<Response> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const resp = await fetch(currentUrl.toString(), {
      ...init,
      redirect: "manual",
    });
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get("location");
      if (!loc) return resp;
      if (hop === maxRedirects) {
        throw new McpProxyError(
          `MCP server redirected too many times (HTTP ${resp.status} -> ${loc.slice(0, 120)}).`,
          "mcp_redirect_loop",
          502,
        );
      }
      const nextRaw = new URL(loc, currentUrl).toString();
      currentUrl = await assertSafeMcpUrl(nextRaw);
      continue;
    }
    return resp;
  }
  throw new McpProxyError("MCP server redirect failed.", "mcp_redirect_loop", 502);
}

async function sendMcpJsonRpc(
  url: URL,
  rpcBody: Record<string, unknown>,
  opts: {
    authToken?: string;
    customHeaders?: Record<string, string>;
    sessionId?: string;
    expectBody?: boolean;
  },
): Promise<{ payload: Record<string, unknown>; sessionId?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const resp = await fetchWithSafeRedirects(url, {
      method: "POST",
      headers: buildSafeHeaders(url, opts),
      body: JSON.stringify(rpcBody),
      signal: controller.signal,
    });

    const nextSessionId =
      resp.headers.get("mcp-session-id")?.trim() || opts.sessionId;

    if (resp.status === 202 && opts.expectBody === false) {
      return { payload: {}, sessionId: nextSessionId };
    }

    const rawText = await readBoundedText(resp);
    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`;
      try {
        const errJson = JSON.parse(rawText) as {
          error?: { message?: string } | string;
          message?: string;
        };
        if (typeof errJson.error === "string") detail = errJson.error;
        else if (errJson.error && typeof errJson.error.message === "string") {
          detail = errJson.error.message;
        } else if (typeof errJson.message === "string") {
          detail = errJson.message;
        }
      } catch {
        if (rawText.trim()) detail = `${detail}: ${rawText.trim().slice(0, 160)}`;
      }
      throw new McpProxyError(
        `MCP server rejected the request (${detail}).`,
        resp.status === 401 || resp.status === 403 ? "mcp_auth_failed" : "mcp_http_error",
        resp.status === 401 || resp.status === 403 ? 401 : 502,
      );
    }

    if (opts.expectBody === false && !rawText.trim()) {
      return { payload: {}, sessionId: nextSessionId };
    }

    const payload = parseJsonRpcPayload(
      rawText,
      resp.headers.get("content-type") ?? "",
      typeof rpcBody.id === "number" ? rpcBody.id : undefined,
    );

    if (payload.error && typeof payload.error === "object") {
      const errObj = payload.error as { message?: string; code?: number };
      throw new McpProxyError(
        errObj.message || `MCP JSON-RPC error (${errObj.code ?? "unknown"}).`,
        "mcp_rpc_error",
        502,
      );
    }

    return { payload, sessionId: nextSessionId };
  } catch (err) {
    if (err instanceof McpProxyError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new McpProxyError(
        "MCP server timed out after 15 seconds.",
        "mcp_timeout",
        504,
      );
    }
    throw new McpProxyError(
      describeFetchError(err),
      "mcp_network_error",
      502,
    );
  } finally {
    clearTimeout(timer);
  }
}

async function performInitialize(
  url: URL,
  opts: { authToken?: string; customHeaders?: Record<string, string> },
): Promise<{
  sessionId?: string;
  protocolVersion: string;
  serverName: string;
  serverVersion: string;
}> {
  const initRes = await sendMcpJsonRpc(
    url,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: {
          name: "YFactory",
          version: "1.0.0",
        },
      },
    },
    { ...opts, expectBody: true },
  );

  const result = (initRes.payload.result ?? {}) as Record<string, unknown>;
  const serverInfo = (result.serverInfo ?? {}) as Record<string, unknown>;

  // Best-effort initialized notification per MCP spec
  await sendMcpJsonRpc(
    url,
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { ...opts, sessionId: initRes.sessionId, expectBody: false },
  ).catch(() => undefined);

  return {
    sessionId: initRes.sessionId,
    protocolVersion:
      typeof result.protocolVersion === "string"
        ? result.protocolVersion
        : MCP_PROTOCOL_VERSION,
    serverName:
      typeof serverInfo.name === "string" && serverInfo.name.trim()
        ? serverInfo.name.trim().slice(0, 100)
        : url.hostname,
    serverVersion:
      typeof serverInfo.version === "string"
        ? serverInfo.version.trim().slice(0, 40)
        : "1.0",
  };
}

export async function discoverMcpServer(input: {
  url: string;
  authToken?: string;
  customHeaders?: Record<string, string>;
}): Promise<McpServerDiscoveryResult> {
  const safeUrl = await assertSafeMcpUrl(input.url);
  const init = await performInitialize(safeUrl, {
    authToken: input.authToken,
    customHeaders: input.customHeaders,
  });

  const toolsRes = await sendMcpJsonRpc(
    safeUrl,
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    },
    {
      authToken: input.authToken,
      customHeaders: input.customHeaders,
      sessionId: init.sessionId,
      expectBody: true,
    },
  );

  const result = (toolsRes.payload.result ?? {}) as Record<string, unknown>;
  const rawTools = Array.isArray(result.tools) ? result.tools : [];
  const tools: McpToolDefinition[] = [];

  for (const item of rawTools.slice(0, MAX_TOOLS)) {
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    const name = typeof t.name === "string" ? t.name.trim().slice(0, 120) : "";
    if (!name) continue;
    tools.push({
      name,
      description:
        typeof t.description === "string"
          ? t.description.trim().slice(0, 600)
          : "",
      inputSchema:
        t.inputSchema && typeof t.inputSchema === "object" && !Array.isArray(t.inputSchema)
          ? (t.inputSchema as Record<string, unknown>)
          : { type: "object", properties: {} },
    });
  }

  return {
    protocolVersion: init.protocolVersion,
    serverName: init.serverName,
    serverVersion: init.serverVersion,
    tools,
  };
}

export async function callMcpServerTool(input: {
  url: string;
  authToken?: string;
  customHeaders?: Record<string, string>;
  toolName: string;
  arguments?: Record<string, unknown>;
}): Promise<McpToolCallResult> {
  const toolName = (input.toolName ?? "").trim();
  if (!toolName || toolName.length > 120) {
    throw new McpProxyError("Valid MCP toolName is required.", "invalid_tool", 400);
  }

  const safeUrl = await assertSafeMcpUrl(input.url);
  const init = await performInitialize(safeUrl, {
    authToken: input.authToken,
    customHeaders: input.customHeaders,
  });

  const callRes = await sendMcpJsonRpc(
    safeUrl,
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: toolName,
        arguments:
          input.arguments &&
          typeof input.arguments === "object" &&
          !Array.isArray(input.arguments)
            ? input.arguments
            : {},
      },
    },
    {
      authToken: input.authToken,
      customHeaders: input.customHeaders,
      sessionId: init.sessionId,
      expectBody: true,
    },
  );

  const result = (callRes.payload.result ?? {}) as Record<string, unknown>;
  const rawContent = Array.isArray(result.content)
    ? (result.content.filter(
        (c): c is Record<string, unknown> => Boolean(c) && typeof c === "object",
      ) as Array<Record<string, unknown>>)
    : [];

  const textParts: string[] = [];
  for (const item of rawContent) {
    if (item.type === "text" && typeof item.text === "string") {
      textParts.push(item.text);
    } else if (item.type === "resource" && item.resource && typeof item.resource === "object") {
      const r = item.resource as Record<string, unknown>;
      if (typeof r.text === "string") textParts.push(r.text);
      else textParts.push(JSON.stringify(r));
    } else {
      textParts.push(JSON.stringify(item));
    }
  }

  const contentText =
    textParts.length > 0
      ? textParts.join("\n").slice(0, 16_000)
      : JSON.stringify(result).slice(0, 16_000);

  return {
    isError: result.isError === true,
    contentText,
    rawContent,
  };
}