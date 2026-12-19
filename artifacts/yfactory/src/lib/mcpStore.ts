import { useEffect, useState } from "react";
import type { McpToolDefinition } from "@/lib/mcpApi";
import type { AgentMcpRole } from "@/lib/mcp/mcpPresets";

export type McpCatalogCategory =
  | "all"
  | "dev"
  | "productivity"
  | "communication"
  | "media";

export type McpCatalogItem = {
  id: string;
  name: string;
  category: Exclude<McpCatalogCategory, "all">;
  descriptionEn: string;
  descriptionAr: string;
  defaultUrl: string;
  docsUrl: string;
  tokenHintEn: string;
  tokenHintAr: string;
  verified: boolean;
  interactive?: boolean;
  iconBg: string;
  iconColor: string;
  iconText: string;
};

export type StoredMcpServer = {
  id: string;
  catalogId?: string;
  presetId?: string;
  agentRole?: AgentMcpRole;
  customRoleNote?: string;
  transportMode?: "auto" | "streamable-http" | "sse";
  requiresApprovalByDefault?: boolean;
  autoApproveTools?: boolean;
  hasVaultSecret?: boolean;
  vaultSecretKeyId?: string;
  secretMaskedValue?: string;
  name: string;
  url: string;
  authToken: string;
  customHeaderName?: string;
  customHeaderValue?: string;
  iconBg: string;
  iconColor: string;
  iconText: string;
  verified: boolean;
  enabled: boolean;
  connected: boolean;
  protocolVersion?: string;
  serverName?: string;
  serverVersion?: string;
  tools: McpToolDefinition[];
  disabledTools: string[];
  lastConnectedAt: number | null;
};

export type McpStoreState = {
  suggestionsEnabled: boolean;
  servers: StoredMcpServer[];
};

export type ActiveMcpToolDescriptor = {
  serverId: string;
  serverName: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type ParsedMcpCallRequest = {
  serverId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  reason: string;
};

export const MCP_CONNECTOR_CATALOG: ReadonlyArray<McpCatalogItem> = [
  {
    id: "github_mcp",
    name: "GitHub",
    category: "dev",
    descriptionEn: "Browse repositories, issues, pull requests, and code via official MCP.",
    descriptionAr: "تصفّح المستودعات والمشكلات وطلبات الدمج والكود عبر خادم MCP الرسمي.",
    defaultUrl: "https://api.githubcopilot.com/mcp/",
    docsUrl: "https://github.com/settings/tokens",
    tokenHintEn: "GitHub Personal Access Token (Bearer)",
    tokenHintAr: "توكن GitHub الشخصي (Bearer)",
    verified: true,
    iconBg: "#18181b",
    iconColor: "#ffffff",
    iconText: "GH",
  },
  {
    id: "supabase_mcp",
    name: "Supabase",
    category: "dev",
    descriptionEn: "Query tables, inspect schemas, and manage database projects via MCP.",
    descriptionAr: "استعلم عن الجداول وافحص المخططات وأدِر مشاريع قواعد البيانات عبر MCP.",
    defaultUrl: "https://mcp.supabase.com/mcp",
    docsUrl: "https://supabase.com/dashboard/account/tokens",
    tokenHintEn: "Supabase Access Token",
    tokenHintAr: "توكن الوصول من لوحة Supabase",
    verified: true,
    iconBg: "#0f2e22",
    iconColor: "#3ecf8e",
    iconText: "SB",
  },
  {
    id: "vercel_mcp",
    name: "Vercel",
    category: "dev",
    descriptionEn: "Inspect deployments, build logs, domains, and projects via MCP.",
    descriptionAr: "افحص عمليات النشر وسجلات البناء والنطاقات والمشاريع عبر MCP.",
    defaultUrl: "https://mcp.vercel.com",
    docsUrl: "https://vercel.com/account/tokens",
    tokenHintEn: "Vercel API Bearer Token",
    tokenHintAr: "مفتاح Vercel API",
    verified: true,
    iconBg: "#111111",
    iconColor: "#ffffff",
    iconText: "▲",
  },
  {
    id: "cloudflare_mcp",
    name: "Cloudflare",
    category: "dev",
    descriptionEn: "Access Workers, Pages, DNS, and observability tools over MCP.",
    descriptionAr: "إدارة Workers وPages والـ DNS وأدوات المراقبة عبر MCP.",
    defaultUrl: "https://observability.mcp.cloudflare.com/mcp",
    docsUrl: "https://dash.cloudflare.com/profile/api-tokens",
    tokenHintEn: "Cloudflare API Token",
    tokenHintAr: "توكن Cloudflare API",
    verified: true,
    iconBg: "#2b1a0c",
    iconColor: "#f6821f",
    iconText: "CF",
  },
  {
    id: "context7_mcp",
    name: "Context7 Docs",
    category: "dev",
    descriptionEn: "Fetch up-to-date library documentation and code examples live.",
    descriptionAr: "جلب أحدث توثيقات المكتبات البرمجية وأمثلة الكود الحقيقية لحظياً.",
    defaultUrl: "https://mcp.context7.com/mcp",
    docsUrl: "https://context7.com",
    tokenHintEn: "Optional API key (leave empty for public tier)",
    tokenHintAr: "مفتاح اختياري (يمكن تركه فارغاً للوصول العام)",
    verified: true,
    iconBg: "#10203a",
    iconColor: "#60a5fa",
    iconText: "C7",
  },
  {
    id: "sentry_mcp",
    name: "Sentry",
    category: "dev",
    descriptionEn: "Investigate live production errors, stack traces, and releases.",
    descriptionAr: "تتبّع أخطاء الإنتاج وتفاصيل الأعطال والإصدارات مباشرةً.",
    defaultUrl: "https://mcp.sentry.dev/mcp",
    docsUrl: "https://sentry.io/settings/account/api/auth-tokens/",
    tokenHintEn: "Sentry Auth Token",
    tokenHintAr: "توكن مصادقة Sentry",
    verified: true,
    iconBg: "#241634",
    iconColor: "#c084fc",
    iconText: "SE",
  },
  {
    id: "notion_mcp",
    name: "Notion",
    category: "productivity",
    descriptionEn: "Search pages, read wikis, and organize workspace notes via MCP.",
    descriptionAr: "ابحث في الصفحات واقرأ الملاحظات ونظّم مساحة عملك عبر MCP.",
    defaultUrl: "https://mcp.notion.com/mcp",
    docsUrl: "https://www.notion.so/profile/integrations",
    tokenHintEn: "Notion Integration Token",
    tokenHintAr: "توكن تكامل Notion",
    verified: true,
    iconBg: "#f4f4f5",
    iconColor: "#111318",
    iconText: "N",
  },
  {
    id: "linear_mcp",
    name: "Linear",
    category: "productivity",
    descriptionEn: "Search issues, track sprints, and create project tasks.",
    descriptionAr: "ابحث في المهام وتابع دورات العمل وأنشئ تذاكر المشروع.",
    defaultUrl: "https://mcp.linear.app/mcp",
    docsUrl: "https://linear.app/settings/api",
    tokenHintEn: "Linear Personal API Key",
    tokenHintAr: "مفتاح Linear API",
    verified: true,
    iconBg: "#1c2040",
    iconColor: "#818cf8",
    iconText: "LN",
  },
  {
    id: "stripe_mcp",
    name: "Stripe",
    category: "productivity",
    descriptionEn: "Inspect products, invoices, payment links, and docs via MCP.",
    descriptionAr: "فحص المنتجات والفواتير وروابط الدفع وتوثيق Stripe عبر MCP.",
    defaultUrl: "https://mcp.stripe.com",
    docsUrl: "https://dashboard.stripe.com/apikeys",
    tokenHintEn: "Stripe Restricted API Key",
    tokenHintAr: "مفتاح Stripe API المقيّد",
    verified: true,
    iconBg: "#1d1b4b",
    iconColor: "#a5b4fc",
    iconText: "S",
  },
  {
    id: "drive_mcp",
    name: "Google Drive",
    category: "productivity",
    descriptionEn: "Search, read, and organize files through your Drive MCP server.",
    descriptionAr: "ابحث واقرأ ونظّم ملفاتك عبر خادم Google Drive MCP.",
    defaultUrl: "",
    docsUrl: "https://modelcontextprotocol.io",
    tokenHintEn: "Your hosted Drive MCP HTTPS endpoint & Bearer token",
    tokenHintAr: "رابط خادم Drive MCP الخاص بك وتوكن التفويض",
    verified: true,
    iconBg: "#ffffff",
    iconColor: "#16a34a",
    iconText: "GD",
  },
  {
    id: "gmail_mcp",
    name: "Gmail",
    category: "communication",
    descriptionEn: "Draft replies, summarize threads, and search your inbox via MCP.",
    descriptionAr: "اكتب مسودات الردود ولخّص الرسائل وابحث في بريدك عبر خادم MCP.",
    defaultUrl: "",
    docsUrl: "https://modelcontextprotocol.io",
    tokenHintEn: "Your hosted Gmail MCP HTTPS endpoint & Bearer token",
    tokenHintAr: "رابط خادم Gmail MCP الخاص بك وتوكن التفويض",
    verified: true,
    iconBg: "#ffffff",
    iconColor: "#ea4335",
    iconText: "M",
  },
  {
    id: "slack_mcp",
    name: "Slack",
    category: "communication",
    descriptionEn: "Search channels, summarize threads, and draft team messages.",
    descriptionAr: "ابحث في القنوات ولخّص المحادثات واكتب مسودات رسائل الفريق.",
    defaultUrl: "",
    docsUrl: "https://api.slack.com/apps",
    tokenHintEn: "Your remote Slack MCP endpoint & token",
    tokenHintAr: "رابط خادم Slack MCP الخاص بك وتوكن الوصول",
    verified: true,
    iconBg: "#2c1428",
    iconColor: "#f472b6",
    iconText: "#",
  },
  {
    id: "canva_mcp",
    name: "Canva",
    category: "media",
    descriptionEn: "Browse designs, templates, and brand assets over MCP.",
    descriptionAr: "تصفّح التصاميم والقوالب وأصول الهوية البصرية عبر MCP.",
    defaultUrl: "https://mcp.canva.com/mcp",
    docsUrl: "https://www.canva.dev",
    tokenHintEn: "Canva MCP Bearer Token",
    tokenHintAr: "توكن مصادقة Canva MCP",
    verified: true,
    interactive: true,
    iconBg: "#0d2b38",
    iconColor: "#22d3ee",
    iconText: "Cv",
  },
  {
    id: "figma_mcp",
    name: "Figma",
    category: "media",
    descriptionEn: "Read design frames, tokens, and component specs directly in code.",
    descriptionAr: "قراءة الشاشات والألوان ومواصفات التصميم مباشرةً أثناء البرمجة.",
    defaultUrl: "https://mcp.figma.com/mcp",
    docsUrl: "https://www.figma.com/developers/api",
    tokenHintEn: "Figma Personal Access Token",
    tokenHintAr: "توكن Figma الشخصي",
    verified: true,
    interactive: true,
    iconBg: "#25142b",
    iconColor: "#fb7185",
    iconText: "Fg",
  },
  {
    id: "higgsfield_mcp",
    name: "Higgsfield AI",
    category: "media",
    descriptionEn: "Connect your Higgsfield MCP endpoint for cinematic motion workflows.",
    descriptionAr: "ربط خادم Higgsfield MCP الخاص بك لأدوات التحريك السينمائي.",
    defaultUrl: "",
    docsUrl: "https://cloud.higgsfield.ai",
    tokenHintEn: "Your Higgsfield MCP URL & API Key",
    tokenHintAr: "رابط خادم Higgsfield MCP ومفتاح حسابك",
    verified: true,
    interactive: true,
    iconBg: "#d9f99d",
    iconColor: "#111827",
    iconText: "HF",
  },
];

const STORAGE_KEY = "yfactory.mcp.connectors.v1";
const CHANGE_EVENT = "yfactory:mcp-connectors-changed";
let memState: McpStoreState | null = null;

function defaultState(): McpStoreState {
  return { suggestionsEnabled: true, servers: [] };
}

export function readMcpStore(): McpStoreState {
  if (memState) return memState;
  if (typeof window === "undefined") {
    memState = defaultState();
    return memState;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      memState = defaultState();
      return memState;
    }
    const parsed = JSON.parse(raw) as Partial<McpStoreState>;
    memState = {
      suggestionsEnabled: parsed.suggestionsEnabled !== false,
      servers: Array.isArray(parsed.servers)
        ? parsed.servers.filter(
            (s): s is StoredMcpServer =>
              Boolean(s) && typeof s.id === "string" && typeof s.name === "string",
          )
        : [],
    };
    return memState;
  } catch {
    memState = defaultState();
    return memState;
  }
}

function writeMcpStore(next: McpStoreState): void {
  memState = next;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function updateMcpStore(
  updater: (cur: McpStoreState) => McpStoreState,
): McpStoreState {
  const next = updater(readMcpStore());
  writeMcpStore(next);
  return next;
}

export function setMcpSuggestionsEnabled(enabled: boolean): void {
  updateMcpStore((cur) => ({ ...cur, suggestionsEnabled: enabled }));
}

export function upsertStoredMcpServer(server: StoredMcpServer): void {
  updateMcpStore((cur) => {
    const exists = cur.servers.some((s) => s.id === server.id);
    const nextServers = exists
      ? cur.servers.map((s) => (s.id === server.id ? server : s))
      : [server, ...cur.servers];
    return { ...cur, servers: nextServers };
  });
}

export function removeStoredMcpServer(serverId: string): void {
  updateMcpStore((cur) => ({
    ...cur,
    servers: cur.servers.filter((s) => s.id !== serverId),
  }));
}

export function toggleStoredMcpServerEnabled(serverId: string): void {
  updateMcpStore((cur) => ({
    ...cur,
    servers: cur.servers.map((s) =>
      s.id === serverId ? { ...s, enabled: !s.enabled } : s,
    ),
  }));
}

export function toggleStoredMcpAutoApprove(serverId: string): void {
  updateMcpStore((cur) => ({
    ...cur,
    servers: cur.servers.map((s) =>
      s.id === serverId ? { ...s, autoApproveTools: !s.autoApproveTools } : s,
    ),
  }));
}

/**
 * Returns true when tool calls targeting this MCP server should pause
 * for explicit inline user approval before execution.
 */
export function shouldRequireMcpToolApproval(
  server: Pick<StoredMcpServer, "requiresApprovalByDefault" | "autoApproveTools" | "presetId" | "catalogId"> | null | undefined,
): boolean {
  if (!server) return false;
  if (server.autoApproveTools === true) return false;
  return (
    server.requiresApprovalByDefault === true ||
    server.presetId === "google_flow" ||
    server.catalogId === "google_flow_mcp"
  );
}

export function toggleStoredMcpToolEnabled(
  serverId: string,
  toolName: string,
): void {
  updateMcpStore((cur) => ({
    ...cur,
    servers: cur.servers.map((s) => {
      if (s.id !== serverId) return s;
      const isDisabled = s.disabledTools.includes(toolName);
      return {
        ...s,
        disabledTools: isDisabled
          ? s.disabledTools.filter((t) => t !== toolName)
          : [...s.disabledTools, toolName],
      };
    }),
  }));
}

export function getActiveMcpToolDescriptors(): ActiveMcpToolDescriptor[] {
  const st = readMcpStore();
  const out: ActiveMcpToolDescriptor[] = [];
  for (const srv of st.servers) {
    if (!srv.enabled || !srv.connected) continue;
    const disabled = new Set(srv.disabledTools);
    for (const t of srv.tools) {
      if (disabled.has(t.name)) continue;
      out.push({
        serverId: srv.id,
        serverName: srv.name,
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      });
    }
  }
  return out.slice(0, 30);
}

export function getServerById(serverId: string): StoredMcpServer | null {
  return readMcpStore().servers.find((s) => s.id === serverId) ?? null;
}

export function buildServerCustomHeaders(
  srv: StoredMcpServer,
): Record<string, string> | undefined {
  const key = (srv.customHeaderName ?? "").trim();
  const val = (srv.customHeaderValue ?? "").trim();
  if (!key || !val) return undefined;
  return { [key]: val };
}

export function buildMcpChatSystemContext(): string {
  const st = readMcpStore();
  const activeTools = getActiveMcpToolDescriptors();
  const lines: string[] = [];

  if (activeTools.length > 0) {
    lines.push(
      `CONNECTED OFFICIAL MCP TOOLS (Model Context Protocol — client-owned):`,
      ...activeTools.map(
        (t) =>
          `- serverId="${t.serverId}" (${t.serverName}) | toolName="${t.name}": ${t.description.slice(0, 180)} | schema=${JSON.stringify(t.inputSchema).slice(0, 220)}`,
      ),
      `When the user's request clearly benefits from calling one of these MCP tools, briefly explain why and emit EXACTLY ONE tag at the end of your reply (the user will review and approve before execution):`,
      `<yfactory_mcp_call>{"serverId":"...","toolName":"...","arguments":{},"reason":"short reason"}</yfactory_mcp_call>`,
    );
  }

  if (st.suggestionsEnabled) {
    const unconnectedNames = MCP_CONNECTOR_CATALOG.filter(
      (c) => !st.servers.some((s) => s.catalogId === c.id && s.connected),
    )
      .slice(0, 10)
      .map((c) => c.name);
    if (unconnectedNames.length > 0) {
      lines.push(
        `CONNECTOR SUGGESTIONS ENABLED: If the user asks to work with an external service listed in their YFactory MCP catalog (${unconnectedNames.join(", ")}), briefly suggest connecting it from the Connectors menu.`,
      );
    }
  }

  return lines.join("\n");
}

export function extractMcpCallFromText(rawText: string): {
  cleanText: string;
  call: ParsedMcpCallRequest | null;
} {
  const match = /<yfactory_mcp_call>\s*([\s\S]*?)\s*<\/yfactory_mcp_call>/i.exec(
    rawText,
  );
  if (!match) return { cleanText: rawText, call: null };
  const cleanText = rawText.replace(match[0], "").trim();
  try {
    const parsed = JSON.parse(match[1]!.trim()) as Record<string, unknown>;
    const serverId =
      typeof parsed.serverId === "string" ? parsed.serverId.trim() : "";
    const toolName =
      typeof parsed.toolName === "string" ? parsed.toolName.trim() : "";
    if (!serverId || !toolName) return { cleanText, call: null };
    const args =
      parsed.arguments &&
      typeof parsed.arguments === "object" &&
      !Array.isArray(parsed.arguments)
        ? (parsed.arguments as Record<string, unknown>)
        : {};
    const reason =
      typeof parsed.reason === "string" && parsed.reason.trim()
        ? parsed.reason.trim().slice(0, 220)
        : toolName;
    return {
      cleanText,
      call: { serverId, toolName, arguments: args, reason },
    };
  } catch {
    return { cleanText, call: null };
  }
}

export function useMcpConnectors() {
  const [state, setState] = useState<McpStoreState>(() => readMcpStore());

  useEffect(() => {
    const onChange = () => setState(readMcpStore());
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, []);

  const connectedServers = state.servers.filter((s) => s.connected && s.enabled);
  const activeToolCount = connectedServers.reduce(
    (sum, s) => sum + Math.max(0, s.tools.length - s.disabledTools.length),
    0,
  );

  return {
    state,
    connectedCount: connectedServers.length,
    activeToolCount,
    setSuggestionsEnabled: setMcpSuggestionsEnabled,
    upsertServer: upsertStoredMcpServer,
    removeServer: removeStoredMcpServer,
    toggleServerEnabled: toggleStoredMcpServerEnabled,
    toggleServerAutoApprove: toggleStoredMcpAutoApprove,
    toggleToolEnabled: toggleStoredMcpToolEnabled,
  };
}