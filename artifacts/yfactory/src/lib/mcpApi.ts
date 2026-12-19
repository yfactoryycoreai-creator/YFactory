import {
  callRemoteMcpTool,
  testMcpServer,
} from "@/lib/mcp/remoteMcpClient";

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

export class McpApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "McpApiError";
    this.code = code;
    this.status = status;
  }
}

/**
 * Discovers a Remote MCP server directly from the client browser using
 * `@modelcontextprotocol/sdk` (Streamable HTTP with automatic SSE fallback).
 *
 * The first `_idToken` parameter is accepted purely for backward signature
 * compatibility and is never used or sent over the network.
 */
export async function discoverMcpServerApi(
  _idToken: string | undefined,
  input: {
    url: string;
    authToken?: string;
    customHeaders?: Record<string, string>;
    transportMode?: "auto" | "streamable-http" | "sse";
  },
  signal?: AbortSignal,
): Promise<McpServerDiscoveryResult> {
  return testMcpServer(input, signal);
}

/**
 * Executes a tool on a Remote MCP server directly from the client browser.
 *
 * The first `_idToken` parameter is accepted purely for backward signature
 * compatibility and is never used or sent over the network.
 */
export async function callMcpServerToolApi(
  _idToken: string | undefined,
  input: {
    url: string;
    authToken?: string;
    customHeaders?: Record<string, string>;
    transportMode?: "auto" | "streamable-http" | "sse";
    toolName: string;
    arguments?: Record<string, unknown>;
  },
  signal?: AbortSignal,
): Promise<McpToolCallResult> {
  return callRemoteMcpTool(input, input.toolName, input.arguments, signal);
}