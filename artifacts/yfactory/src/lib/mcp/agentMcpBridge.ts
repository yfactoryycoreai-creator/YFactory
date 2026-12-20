/**
 * Portable Multi-Agent Remote MCP Delegation Bridge.
 *
 * Pure TypeScript module with ZERO React, DOM, or localStorage imports so the
 * exact logic can be ported cleanly into Driftgrav later.
 */

import {
  AGENT_MCP_ROLES,
  getMcpPresetByCatalogId,
  getMcpPresetById,
  type AgentMcpRole,
} from "./mcpPresets";

export type AgentMcpToolLike = {
  name: string;
  description?: string;
};

export type AgentMcpServerLike = {
  id: string;
  name: string;
  catalogId?: string;
  presetId?: string;
  agentRole?: AgentMcpRole;
  customRoleNote?: string;
  enabled?: boolean;
  connected?: boolean;
  tools?: ReadonlyArray<AgentMcpToolLike>;
  disabledTools?: ReadonlyArray<string>;
};

export const AI_AGENT_PRESET_IDS: ReadonlySet<string> = new Set([
  "chatgpt_mcp",
  "claude_mcp",
  "gemini_mcp",
  "deepseek_mcp",
  "grok_mcp",
  "kimi_mcp",
]);

function slugifySegment(raw: string, maxLen: number): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
  return (cleaned || "srv").slice(0, maxLen);
}

function makeNamespacedToolHint(server: AgentMcpServerLike, toolName: string): string {
  const serverKey = server.catalogId || server.name || server.id;
  const serverSlug = slugifySegment(serverKey, 20);
  const toolSlug = slugifySegment(toolName, 36);
  return `mcp__${serverSlug}__${toolSlug}`.slice(0, 64);
}

/**
 * Returns true when an MCP server represents an external AI Agent Remote MCP
 * connector (either via an `ai_agent` preset or an explicitly assigned role).
 */
export function isAiAgentMcpServer(
  server: AgentMcpServerLike | null | undefined,
): boolean {
  if (!server) return false;
  if (server.presetId && AI_AGENT_PRESET_IDS.has(server.presetId)) return true;
  if (server.catalogId && AI_AGENT_PRESET_IDS.has(server.catalogId)) return true;
  const preset =
    getMcpPresetById(server.presetId) ?? getMcpPresetByCatalogId(server.catalogId);
  if (preset?.category === "ai_agent") return true;
  return Boolean(server.agentRole);
}

/**
 * Returns the localized display label for an AI Agent MCP server's role.
 */
export function getAgentMcpRoleLabel(
  role: AgentMcpRole | undefined | null,
  locale = "en",
): string {
  const target = role ?? "custom";
  const found = AGENT_MCP_ROLES.find((r) => r.id === target) ?? AGENT_MCP_ROLES[5]!;
  const lang = locale.toLowerCase();
  if (lang.startsWith("ar")) return found.labelAr;
  if (lang.startsWith("fr")) return found.labelFr;
  return found.labelEn;
}

/**
 * Resolves the effective role for an AI Agent MCP server (explicit setting or
 * preset default).
 */
export function resolveEffectiveAgentRole(
  server: AgentMcpServerLike | null | undefined,
): AgentMcpRole | undefined {
  if (!server) return undefined;
  if (server.agentRole) return server.agentRole;
  const preset =
    getMcpPresetById(server.presetId) ?? getMcpPresetByCatalogId(server.catalogId);
  return preset?.defaultRole;
}

/**
 * Returns the number of connected, enabled AI Agent MCP servers.
 */
export function countConnectedAiAgentServers(
  servers: ReadonlyArray<AgentMcpServerLike>,
): number {
  let count = 0;
  for (const srv of servers) {
    if (srv.enabled && srv.connected && isAiAgentMcpServer(srv)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Builds a concise, token-efficient system prompt directive describing the
 * connected AI Agent MCP team so the lead model can delegate focused sub-tasks
 * and combine their outputs with YFactory's built-in tools.
 *
 * Returns an empty string when zero AI Agent MCP servers are enabled &
 * connected with discovered tools (zero prompt bloat when unused).
 */
export function buildConnectedAgentTeamPrompt(
  servers: ReadonlyArray<AgentMcpServerLike>,
  discoveredToolsByServer?: Record<string, ReadonlyArray<AgentMcpToolLike>>,
): string {
  const lines: string[] = [];

  for (const srv of servers) {
    if (!srv.enabled || !srv.connected || !isAiAgentMcpServer(srv)) continue;
    const disabled = new Set(srv.disabledTools ?? []);
    const rawTools = discoveredToolsByServer?.[srv.id] ?? srv.tools ?? [];
    const activeTools = rawTools.filter(
      (t) => typeof t?.name === "string" && t.name.trim() && !disabled.has(t.name),
    );
    if (activeTools.length === 0) continue;

    const role = resolveEffectiveAgentRole(srv);
    const roleLabel = role ? getAgentMcpRoleLabel(role, "en") : "Specialist";
    const note = srv.customRoleNote?.trim().slice(0, 120);
    const specialty = note ? `${roleLabel} — ${note}` : roleLabel;

    const toolList = activeTools
      .slice(0, 8)
      .map((t) => `\`${makeNamespacedToolHint(srv, t.name)}\``)
      .join(", ");

    lines.push(
      `- **${srv.name}** (${specialty}): ${toolList}${activeTools.length > 8 ? ` (+${activeTools.length - 8} more)` : ""}`,
    );
  }

  if (lines.length === 0) return "";

  return [
    "CONNECTED AI AGENT MCP TEAM (Multi-Agent Delegation):",
    "You are the lead orchestrator collaborating with these user-connected Remote MCP AI agents:",
    ...lines,
    "When a user request is complex or clearly matches a specialist's role:",
    "1. Split the work into focused sub-tasks and call the matching connected AI MCP agent tool(s).",
    "2. Combine their results seamlessly with YFactory's built-in tools (YSearch, Memory, YApps, My Stories, YMotion, and other MCP connectors).",
    "3. Synthesize one clear, unified final answer without exposing raw tokens, headers, or internal tool boilerplate.",
  ].join("\n");
}

/**
 * Formats a concise, human-readable live activity ticker label when an AI
 * Agent MCP tool executes. Never includes secrets, URLs, or headers.
 */
export function formatAgentMcpActivityLabel(
  server: AgentMcpServerLike | null | undefined,
  toolName: string,
  locale = "en",
): string {
  const safeServer = (server?.name || "AI Agent (MCP)").trim().slice(0, 48);
  const safeTool = (toolName || "").trim().slice(0, 42);
  const lang = locale.toLowerCase();

  if (safeTool) {
    if (lang.startsWith("ar")) {
      return `تفويض إلى ${safeServer} · ${safeTool}`;
    }
    if (lang.startsWith("fr")) {
      return `Délégation à ${safeServer} · ${safeTool}`;
    }
    return `Delegating to ${safeServer} · ${safeTool}`;
  }

  if (lang.startsWith("ar")) {
    return `تعاون مع ${safeServer}`;
  }
  if (lang.startsWith("fr")) {
    return `Collaboration avec ${safeServer}`;
  }
  return `Collaborating with ${safeServer}`;
}
