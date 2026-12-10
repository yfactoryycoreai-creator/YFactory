import { loadChatModels, sendChatCompletion } from "@/lib/chatApi";
import {
  buildSkillsSystemDirective,
  getActiveSkillsForScope,
} from "@/lib/skillsStore";

export type CodeAgentMode = "agent" | "plan";

export type CodeAgentToolName =
  | "list_dir"
  | "find_files"
  | "grep_search"
  | "read_file"
  | "edit_file"
  | "write_file"
  | "delete_file"
  | "run_command"
  | "mcp_call";

export type CodeAgentToolCall = {
  id: string;
  tool: CodeAgentToolName;
  args: Record<string, unknown>;
  mutating: boolean;
  reason: string;
};

export type CodeAgentModelOption = {
  provider: string;
  providerName: string;
  keyId: string;
  modelName: string;
  recommendedForCode: boolean;
};

export type CliSessionSummary = {
  id: string;
  workspaceName: string;
  platform: string;
  createdAt: number;
  lastSeenAt: number;
};

export type CodeAgentTurnResult = {
  thought: string;
  assistantMessage: string;
  toolCalls: CodeAgentToolCall[];
  done: boolean;
  modelUsed: {
    provider: string;
    keyId: string;
    modelName: string;
  };
  activeSkillsCount: number;
};

export class CodeAgentApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "CodeAgentApiError";
    this.code = code;
    this.status = status;
  }
}

function codeRank(modelName: string, provider: string): number {
  const hay = `${provider}:${modelName}`.toLowerCase();
  if (/claude-(?:3\.5|3\.7|4|5|sonnet|opus)/.test(hay)) return 0;
  if (/gemini-(?:2\.5|2\.0|3|4|pro|flash)/.test(hay)) return 1;
  if (/gpt-(?:4\.1|4o|5|6)|o3|o4|codex/.test(hay)) return 2;
  if (/deepseek|qwen.*coder|codestral/.test(hay)) return 3;
  return 4;
}

export async function startCliPairingApi(
  _idToken: string,
): Promise<{ code: string; expiresAt: number }> {
  throw new CodeAgentApiError(
    "CLI relay pairing is disabled in Zero Server AI mode. Run YFactory Code directly in the browser using your Provider Center API keys.",
    "zero_server_mode",
    400,
  );
}

export async function fetchCliSessionsApi(
  _idToken: string,
): Promise<CliSessionSummary[]> {
  // Zero Server AI mode: no persistent server CLI sessions.
  return [];
}

export async function revokeCliSessionApi(
  _idToken: string,
  _sessionId: string,
): Promise<void> {
  return;
}

export async function fetchCodeAgentModelsApi(
  idToken: string,
): Promise<CodeAgentModelOption[]> {
  const models = await loadChatModels(idToken);
  const ranked = [...models].sort(
    (a, b) => codeRank(a.modelName, a.provider) - codeRank(b.modelName, b.provider),
  );
  return ranked.map((m) => ({
    provider: m.provider,
    providerName: m.providerName,
    keyId: m.id,
    modelName: m.modelName,
    recommendedForCode: codeRank(m.modelName, m.provider) <= 3,
  }));
}

function tryParseTurnJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
      } catch {
        return null;
      }
    }
  }
  return null;
}

const VALID_TOOLS = new Set<CodeAgentToolName>([
  "list_dir",
  "find_files",
  "grep_search",
  "read_file",
  "edit_file",
  "write_file",
  "delete_file",
  "run_command",
  "mcp_call",
]);

const MUTATING_TOOLS = new Set<CodeAgentToolName>([
  "edit_file",
  "write_file",
  "delete_file",
  "run_command",
]);

export async function runCodeAgentTurnApi(
  idToken: string,
  input: {
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    workspace?: {
      name?: string;
      os?: string;
      shell?: string;
      gitBranch?: string;
      projectTree?: string;
      yfactoryMd?: string;
    };
    mode?: CodeAgentMode;
    modelSelection?: {
      provider: string;
      keyId: string;
      modelName: string;
    };
    mcpTools?: Array<{
      serverId: string;
      serverName: string;
      name: string;
      description: string;
      inputSchema?: Record<string, unknown>;
    }>;
    locale?: string;
  },
): Promise<CodeAgentTurnResult> {
  const models = await fetchCodeAgentModelsApi(idToken);
  const chosen =
    (input.modelSelection?.keyId && input.modelSelection?.modelName
      ? models.find(
          (m) =>
            m.keyId === input.modelSelection?.keyId &&
            m.modelName === input.modelSelection?.modelName,
        )
      : undefined) ?? models[0];

  if (!chosen) {
    throw new CodeAgentApiError(
      "Add a chat/coding API key in Provider Center to use YFactory Code.",
      "missing_key",
      400,
    );
  }

  const activeSkills = getActiveSkillsForScope("code");
  const skillsDirective = buildSkillsSystemDirective("code");
  const mode = input.mode ?? "agent";
  const ws = input.workspace;

  const systemPrompt = [
    `You are YFactory Code (direct browser coding agent), operating in "${mode}" mode.`,
    ws?.name ? `Workspace: ${ws.name} (OS: ${ws.os ?? "unknown"}, Branch: ${ws.gitBranch ?? "main"})` : "",
    ws?.yfactoryMd ? `Project guidelines (YFACTORY.md):\n${ws.yfactoryMd.slice(0, 3500)}` : "",
    ws?.projectTree ? `Workspace tree:\n${ws.projectTree.slice(0, 4000)}` : "",
    input.mcpTools && input.mcpTools.length > 0
      ? `Available MCP tools:\n${JSON.stringify(input.mcpTools.slice(0, 20))}`
      : "",
    skillsDirective,
    mode === "plan"
      ? "PLAN MODE: Do not request mutating tool calls (edit_file, write_file, delete_file, run_command). Present a clear step-by-step plan."
      : "AGENT MODE: You may return structured toolCalls if needed, or provide complete, ready-to-apply code directly.",
    'Return STRICT JSON ONLY: {"thought":"short internal reasoning","assistantMessage":"clear response to developer","toolCalls":[{"id":"tc_1","tool":"read_file","args":{},"mutating":false,"reason":"..."}],"done":true|false}.',
  ]
    .filter(Boolean)
    .join("\n\n");

  let rawReply: string;
  try {
    rawReply = await sendChatCompletion(idToken, {
      provider: chosen.provider,
      keyId: chosen.keyId,
      modelName: chosen.modelName,
      messages: [
        { role: "system", content: systemPrompt },
        ...input.messages.slice(-20).map((m) => ({
          role: m.role,
          content: m.content,
        })),
      ],
    });
  } catch (err) {
    throw new CodeAgentApiError(
      err instanceof Error ? err.message : "Code Agent provider request failed.",
      "provider_failed",
      503,
    );
  }

  const parsed = tryParseTurnJson(rawReply);
  if (!parsed) {
    return {
      thought: "",
      assistantMessage: rawReply.trim(),
      toolCalls: [],
      done: true,
      modelUsed: {
        provider: chosen.provider,
        keyId: chosen.keyId,
        modelName: chosen.modelName,
      },
      activeSkillsCount: activeSkills.length,
    };
  }

  const rawCalls = Array.isArray(parsed.toolCalls)
    ? (parsed.toolCalls as Array<Record<string, unknown>>)
    : [];

  const toolCalls: CodeAgentToolCall[] = rawCalls
    .map((tc, idx) => {
      const tool = String(tc.tool ?? "") as CodeAgentToolName;
      if (!VALID_TOOLS.has(tool)) return null;
      const mutating = MUTATING_TOOLS.has(tool) || tc.mutating === true;
      if (mode === "plan" && mutating) return null;
      return {
        id: typeof tc.id === "string" && tc.id.trim() ? tc.id : `tc_${Date.now()}_${idx}`,
        tool,
        args:
          tc.args && typeof tc.args === "object"
            ? (tc.args as Record<string, unknown>)
            : {},
        mutating,
        reason: typeof tc.reason === "string" ? tc.reason : "",
      };
    })
    .filter((x): x is CodeAgentToolCall => Boolean(x));

  return {
    thought: typeof parsed.thought === "string" ? parsed.thought.trim() : "",
    assistantMessage:
      typeof parsed.assistantMessage === "string" && parsed.assistantMessage.trim()
        ? parsed.assistantMessage.trim()
        : rawReply.trim(),
    toolCalls,
    done: parsed.done === true || toolCalls.length === 0,
    modelUsed: {
      provider: chosen.provider,
      keyId: chosen.keyId,
      modelName: chosen.modelName,
    },
    activeSkillsCount: activeSkills.length,
  };
}