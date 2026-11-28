import { createHash, randomBytes } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { getFirebaseAdmin } from "./firebaseAdmin";
import { MCP_PROTOCOL_VERSION } from "./mcpClientProxy";
import {
  listCodeAgentModels,
  runCodeAgentTurn,
  type CodeAgentMode,
} from "./codeAgentService";
import {
  BUILTIN_SKILL_INSTRUCTIONS,
  getUserSkillsSnapshot,
  type SkillScope,
} from "./skillsService";

export type McpAccessTokenSummary = {
  id: string;
  label: string;
  prefix: string;
  createdAt: number;
  lastUsedAt: number | null;
};

export type JsonRpcRequest = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

export type JsonRpcResponse = {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
  };
};

const MAX_TOKENS_PER_USER = 10;
const TOUCH_THROTTLE_MS = 60_000;
const tokenTouchCache = new Map<string, number>();

function sha256(val: string): string {
  return createHash("sha256").update(val).digest("hex");
}

function mcpTokensIndexCol() {
  return getFirebaseAdmin().db.collection("mcpServerTokens");
}

function userMcpTokensCol(uid: string) {
  return getFirebaseAdmin()
    .db.collection("users")
    .doc(uid)
    .collection("mcpTokens");
}

/* ==================== MCP SERVER ACCESS TOKENS ==================== */

export async function createMcpAccessToken(
  uid: string,
  rawLabel?: string,
): Promise<{ token: string; summary: McpAccessTokenSummary }> {
  const existing = await listMcpAccessTokens(uid);
  if (existing.length >= MAX_TOKENS_PER_USER) {
    throw new Error(
      `Maximum of ${MAX_TOKENS_PER_USER} MCP access keys reached. Revoke an unused key first.`,
    );
  }

  const label = (rawLabel ?? "").trim().slice(0, 60) || "MCP Key";
  const rawToken = `yfmcp_${randomBytes(28).toString("base64url")}`;
  const tokenHash = sha256(rawToken);
  const id = `mcpt_${Date.now()}_${randomBytes(3).toString("hex")}`;
  const prefix = `${rawToken.slice(0, 12)}...${rawToken.slice(-4)}`;
  const now = Date.now();

  await Promise.all([
    mcpTokensIndexCol().doc(tokenHash).set({
      id,
      uid,
      label,
      prefix,
      createdAt: now,
      lastUsedAt: null,
      createdAtTs: Timestamp.fromMillis(now),
    }),
    userMcpTokensCol(uid).doc(id).set({
      id,
      tokenHash,
      label,
      prefix,
      createdAt: now,
      lastUsedAt: null,
    }),
  ]);

  return {
    token: rawToken,
    summary: { id, label, prefix, createdAt: now, lastUsedAt: null },
  };
}

export async function listMcpAccessTokens(
  uid: string,
): Promise<McpAccessTokenSummary[]> {
  const snap = await userMcpTokensCol(uid)
    .orderBy("createdAt", "desc")
    .limit(MAX_TOKENS_PER_USER)
    .get();
  return snap.docs.map((doc) => {
    const d = doc.data() ?? {};
    return {
      id: doc.id,
      label: String(d.label ?? "MCP Key"),
      prefix: String(d.prefix ?? "yfmcp_..."),
      createdAt: typeof d.createdAt === "number" ? d.createdAt : Date.now(),
      lastUsedAt: typeof d.lastUsedAt === "number" ? d.lastUsedAt : null,
    };
  });
}

export async function revokeMcpAccessToken(
  uid: string,
  tokenId: string,
): Promise<boolean> {
  const ref = userMcpTokensCol(uid).doc(tokenId);
  const snap = await ref.get();
  if (!snap.exists) return false;
  const tokenHash = String(snap.data()?.tokenHash ?? "");
  await ref.delete();
  if (tokenHash) {
    await mcpTokensIndexCol()
      .doc(tokenHash)
      .delete()
      .catch(() => undefined);
  }
  tokenTouchCache.delete(tokenId);
  return true;
}

export async function verifyMcpAccessToken(
  rawToken: string,
): Promise<{ uid: string; tokenId: string } | null> {
  if (!rawToken || !rawToken.startsWith("yfmcp_") || rawToken.length < 24) {
    return null;
  }
  const tokenHash = sha256(rawToken);
  const snap = await mcpTokensIndexCol().doc(tokenHash).get();
  if (!snap.exists) return null;
  const d = snap.data() ?? {};
  const uid = String(d.uid ?? "");
  const tokenId = String(d.id ?? "");
  if (!uid || !tokenId) return null;

  const now = Date.now();
  const lastTouch = tokenTouchCache.get(tokenId) ?? 0;
  if (now - lastTouch > TOUCH_THROTTLE_MS) {
    tokenTouchCache.set(tokenId, now);
    void Promise.all([
      mcpTokensIndexCol().doc(tokenHash).update({ lastUsedAt: now }),
      userMcpTokensCol(uid).doc(tokenId).update({ lastUsedAt: now }),
    ]).catch(() => undefined);
  }

  return { uid, tokenId };
}

/* ==================== OFFICIAL YFACTORY MCP TOOLS ==================== */

const YFACTORY_MCP_TOOLS = [
  {
    name: "yfactory_code_assist",
    description:
      "Execute a software engineering request, code review, or architecture plan using the user's YFactory Provider Center models and active Code Skills.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description: "The coding task, bug report, or planning prompt.",
        },
        mode: {
          type: "string",
          enum: ["plan", "agent"],
          description: "Use 'plan' for read-only planning or 'agent' for direct patch proposals.",
        },
        workspaceName: {
          type: "string",
          description: "Optional name of the active project.",
        },
        projectTree: {
          type: "string",
          description: "Optional directory tree context.",
        },
        locale: {
          type: "string",
          description: "Optional response language code (e.g. 'en' or 'ar').",
        },
      },
      required: ["prompt"],
    },
  },
  {
    name: "yfactory_list_skills",
    description:
      "List the user's active YFactory Skills and instructions for a given workspace scope.",
    inputSchema: {
      type: "object",
      properties: {
        scope: {
          type: "string",
          enum: ["all", "image", "chat", "stories", "code", "students"],
          description: "Filter active skills by workspace scope (defaults to 'all').",
        },
      },
    },
  },
  {
    name: "yfactory_list_models",
    description:
      "List enabled AI models currently available in the user's YFactory Provider Center.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "yfactory_list_stories",
    description:
      "List recent stories from the user's YFactory My Stories workspace.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Maximum number of stories to return (1-20).",
        },
      },
    },
  },
];

async function executeYFactoryTool(
  uid: string,
  toolName: string,
  args: Record<string, unknown>,
): Promise<{ content: Array<{ type: "text"; text: string }>; isError?: boolean }> {
  if (toolName === "yfactory_list_models") {
    const models = await listCodeAgentModels(uid);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ count: models.length, models }, null, 2),
        },
      ],
    };
  }

  if (toolName === "yfactory_list_skills") {
    const rawScope = String(args.scope ?? "all") as SkillScope;
    const validScopes: ReadonlyArray<SkillScope> = [
      "all",
      "image",
      "chat",
      "stories",
      "code",
      "students",
    ];
    const scope: SkillScope = validScopes.includes(rawScope) ? rawScope : "all";
    const snap = await getUserSkillsSnapshot(uid);
    const customById = new Map(snap.customSkills.map((s) => [s.id, s]));
    const activeSkills: Array<{
      id: string;
      name: string;
      scopes: SkillScope[];
      instructions: string;
      isBuiltIn: boolean;
    }> = [];

    for (const id of snap.activeIds) {
      const b = BUILTIN_SKILL_INSTRUCTIONS[id];
      if (b && (scope === "all" || b.scopes.includes("all") || b.scopes.includes(scope))) {
        activeSkills.push({
          id,
          name: b.name,
          scopes: b.scopes,
          instructions: b.instructions,
          isBuiltIn: true,
        });
        continue;
      }
      const c = customById.get(id);
      if (c && (scope === "all" || c.scopes.includes("all") || c.scopes.includes(scope))) {
        activeSkills.push({
          id: c.id,
          name: c.name,
          scopes: c.scopes,
          instructions: c.instructions,
          isBuiltIn: false,
        });
      }
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            { scope, count: activeSkills.length, skills: activeSkills },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (toolName === "yfactory_list_stories") {
    const limit = Math.max(1, Math.min(20, Number(args.limit) || 10));
    const snap = await getFirebaseAdmin()
      .db.collection("users")
      .doc(uid)
      .collection("stories")
      .limit(limit)
      .get();
    const stories = snap.docs.map((doc) => {
      const d = doc.data() ?? {};
      return {
        id: doc.id,
        storyName: String(d.storyName ?? "Untitled Story"),
        imageCount: typeof d.imageCount === "number" ? d.imageCount : 0,
        targetCount: typeof d.targetCount === "number" ? d.targetCount : 0,
        aspectRatio: String(d.aspectRatio ?? "16:9"),
        scriptExcerpt: String(d.script ?? "").slice(0, 240),
      };
    });
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ count: stories.length, stories }, null, 2),
        },
      ],
    };
  }

  if (toolName === "yfactory_code_assist") {
    const prompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
    if (!prompt) {
      return {
        isError: true,
        content: [{ type: "text", text: "Missing required argument: prompt" }],
      };
    }
    const mode: CodeAgentMode = args.mode === "agent" ? "agent" : "plan";
    const result = await runCodeAgentTurn(uid, {
      messages: [{ role: "user", content: prompt }],
      workspace: {
        name:
          typeof args.workspaceName === "string"
            ? args.workspaceName.slice(0, 100)
            : "External MCP Workspace",
        projectTree:
          typeof args.projectTree === "string"
            ? args.projectTree.slice(0, 5000)
            : undefined,
      },
      mode,
      locale: typeof args.locale === "string" ? args.locale : "en",
    });

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              model: result.modelUsed.modelName,
              activeSkillsCount: result.activeSkillsCount,
              assistantMessage: result.assistantMessage,
              toolCalls: result.toolCalls,
              done: result.done,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  return {
    isError: true,
    content: [{ type: "text", text: `Unknown tool: ${toolName}` }],
  };
}

export async function handleYFactoryMcpRpc(
  uid: string,
  req: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  const method = typeof req.method === "string" ? req.method.trim() : "";
  const id = req.id !== undefined ? req.id : null;
  const isNotification = req.id === undefined;

  if (!method) {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32600, message: "Invalid JSON-RPC request: missing method." },
    };
  }

  if (method === "notifications/initialized" || method.startsWith("notifications/")) {
    return isNotification ? null : { jsonrpc: "2.0", id, result: {} };
  }

  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: "YFactory",
          version: "1.0.0",
        },
      },
    };
  }

  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: YFACTORY_MCP_TOOLS,
      },
    };
  }

  if (method === "tools/call") {
    const params = (req.params ?? {}) as Record<string, unknown>;
    const toolName = typeof params.name === "string" ? params.name.trim() : "";
    const toolArgs =
      params.arguments &&
      typeof params.arguments === "object" &&
      !Array.isArray(params.arguments)
        ? (params.arguments as Record<string, unknown>)
        : {};
    if (!toolName) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: "Missing params.name for tools/call." },
      };
    }
    try {
      const outcome = await executeYFactoryTool(uid, toolName, toolArgs);
      return { jsonrpc: "2.0", id, result: outcome };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [
            {
              type: "text",
              text: err instanceof Error ? err.message : "Tool execution failed.",
            },
          ],
        },
      };
    }
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}