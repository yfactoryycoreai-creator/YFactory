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

export type McpAccessTokenSummary = {
  id: string;
  label: string;
  prefix: string;
  createdAt: number;
  lastUsedAt: number | null;
};

export class McpApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function mcpFetch<T>(
  path: string,
  idToken: string,
  init: RequestInit = {},
): Promise<T> {
  const resp = await fetch(path, {
    ...init,
    headers: {
      Authorization: `Bearer ${idToken}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    throw new McpApiError(
      typeof data.error === "string"
        ? data.error
        : `MCP request failed (HTTP ${resp.status})`,
      typeof data.code === "string" ? data.code : `http_${resp.status}`,
      resp.status,
    );
  }
  return data as T;
}

export async function discoverMcpServerApi(
  idToken: string,
  input: {
    url: string;
    authToken?: string;
    customHeaders?: Record<string, string>;
  },
): Promise<McpServerDiscoveryResult> {
  return mcpFetch("/api/mcp/client/discover", idToken, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function callMcpServerToolApi(
  idToken: string,
  input: {
    url: string;
    authToken?: string;
    customHeaders?: Record<string, string>;
    toolName: string;
    arguments?: Record<string, unknown>;
  },
): Promise<McpToolCallResult> {
  return mcpFetch("/api/mcp/client/call", idToken, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function listMcpTokensApi(
  idToken: string,
): Promise<McpAccessTokenSummary[]> {
  const res = await mcpFetch<{ tokens: McpAccessTokenSummary[] }>(
    "/api/mcp/tokens",
    idToken,
  );
  return res.tokens;
}

export async function createMcpTokenApi(
  idToken: string,
  label: string,
): Promise<{ token: string; summary: McpAccessTokenSummary }> {
  return mcpFetch("/api/mcp/tokens", idToken, {
    method: "POST",
    body: JSON.stringify({ label }),
  });
}

export async function revokeMcpTokenApi(
  idToken: string,
  tokenId: string,
): Promise<void> {
  await mcpFetch(`/api/mcp/tokens/${encodeURIComponent(tokenId)}`, idToken, {
    method: "DELETE",
  });
}