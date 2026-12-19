/**
 * Non-secret Remote MCP connector presets for YFactory.
 *
 * Presets pre-fill the Remote MCP setup form without hardcoding any fake
 * credentials or bundling server scripts/CLIs. Every connector runs directly
 * from the user's browser against the user's own Remote MCP endpoint.
 */

export type McpPresetCategory = "ai_agent" | "media" | "apps" | "web" | "search";

export type McpTransportHint = "auto" | "streamable-http" | "sse";

export type AgentMcpRole =
  | "planner"
  | "writer"
  | "researcher"
  | "coder"
  | "reviewer"
  | "custom";

export const AGENT_MCP_ROLES: ReadonlyArray<{
  id: AgentMcpRole;
  labelEn: string;
  labelAr: string;
  labelFr: string;
  descriptionEn: string;
  descriptionAr: string;
  descriptionFr: string;
}> = [
  {
    id: "planner",
    labelEn: "Planner",
    labelAr: "مخطّط",
    labelFr: "Planificateur",
    descriptionEn: "Task breakdown, architecture & step-by-step plans",
    descriptionAr: "تقسيم المهام والتخطيط المعماري والخطط المرحلية",
    descriptionFr: "Découpage de tâches, architecture et plans d'action",
  },
  {
    id: "writer",
    labelEn: "Writer",
    labelAr: "كاتب",
    labelFr: "Rédacteur",
    descriptionEn: "Drafting, editing, storytelling & localization",
    descriptionAr: "الصياغة والتحرير والقصص والترجمة الاحترافية",
    descriptionFr: "Rédaction, édition, narration et localisation",
  },
  {
    id: "researcher",
    labelEn: "Researcher",
    labelAr: "باحث",
    labelFr: "Chercheur",
    descriptionEn: "Deep analysis, synthesis & fact checking",
    descriptionAr: "التحليل العميق وتلخيص المصادر والتحقق من المعلومات",
    descriptionFr: "Analyse approfondie, synthèse et vérification",
  },
  {
    id: "coder",
    labelEn: "Coder",
    labelAr: "مبرمج",
    labelFr: "Développeur",
    descriptionEn: "Code generation, debugging & refactoring",
    descriptionAr: "كتابة الكود وإصلاح الأخطاء وإعادة الهيكلة",
    descriptionFr: "Génération de code, débogage et refactorisation",
  },
  {
    id: "reviewer",
    labelEn: "Reviewer",
    labelAr: "مراجع",
    labelFr: "Relecteur",
    descriptionEn: "Critique, QA checks & edge-case verification",
    descriptionAr: "المراجعة النقدية وفحص الجودة والحالات الحدّية",
    descriptionFr: "Critique, contrôle qualité et cas limites",
  },
  {
    id: "custom",
    labelEn: "Custom",
    labelAr: "مخصّص",
    labelFr: "Personnalisé",
    descriptionEn: "Define a specialized agent role",
    descriptionAr: "تحديد دور مخصّص لهذا الوكيل",
    descriptionFr: "Définir un rôle spécialisé pour cet agent",
  },
];

export type McpConnectorPresetId =
  | "chatgpt_mcp"
  | "claude_mcp"
  | "gemini_mcp"
  | "deepseek_mcp"
  | "grok_mcp"
  | "kimi_mcp"
  | "google_flow"
  | "composio"
  | "firecrawl"
  | "perplexity";

export type McpConnectorPreset = {
  id: McpConnectorPresetId;
  catalogId: string;
  name: string;
  nameAr: string;
  nameFr: string;
  badge: string;
  badgeAr: string;
  badgeFr: string;
  category: McpPresetCategory;
  defaultRole?: AgentMcpRole;
  featured?: boolean;
  experimental?: boolean;
  transportHint: McpTransportHint;
  requiresApprovalByDefault: boolean;
  defaultUrl: string;
  placeholderUrl: string;
  docsUrl: string;
  descriptionEn: string;
  descriptionAr: string;
  descriptionFr: string;
  authHintEn: string;
  authHintAr: string;
  authHintFr: string;
  headerPlaceholder?: string;
  noteEn?: string;
  noteAr?: string;
  noteFr?: string;
  iconBg: string;
  iconColor: string;
  iconText: string;
};

export const MCP_CONNECTOR_PRESETS: ReadonlyArray<McpConnectorPreset> = [
  {
    id: "chatgpt_mcp",
    catalogId: "chatgpt_mcp",
    name: "ChatGPT (MCP)",
    nameAr: "ChatGPT (MCP)",
    nameFr: "ChatGPT (MCP)",
    badge: "AI Agent",
    badgeAr: "وكيل ذكي",
    badgeFr: "Agent IA",
    category: "ai_agent",
    defaultRole: "writer",
    transportHint: "streamable-http",
    requiresApprovalByDefault: false,
    defaultUrl: "",
    placeholderUrl: "https://your-chatgpt-mcp-endpoint/mcp",
    docsUrl: "https://modelcontextprotocol.io/docs/concepts/transports",
    descriptionEn:
      "Connect your own ChatGPT Remote MCP server for writing, drafting, and collaborative sub-tasks.",
    descriptionAr:
      "اربط خادم ChatGPT Remote MCP الخاص بك للكتابة والصياغة وتنفيذ المهام الفرعية المشتركة.",
    descriptionFr:
      "Connectez votre propre serveur Remote MCP ChatGPT pour la rédaction et les sous-tâches collaboratives.",
    authHintEn: "Optional Bearer token or custom auth header for your ChatGPT MCP endpoint",
    authHintAr: "توكن Bearer أو ترويسة مصادقة اختيارية لخادم ChatGPT MCP الخاص بك",
    authHintFr: "Jeton Bearer ou en-tête optionnel pour votre endpoint ChatGPT MCP",
    headerPlaceholder: "Authorization",
    iconBg: "#122620",
    iconColor: "#34d399",
    iconText: "GPT",
  },
  {
    id: "claude_mcp",
    catalogId: "claude_mcp",
    name: "Claude (MCP)",
    nameAr: "Claude (MCP)",
    nameFr: "Claude (MCP)",
    badge: "AI Agent",
    badgeAr: "وكيل ذكي",
    badgeFr: "Agent IA",
    category: "ai_agent",
    defaultRole: "planner",
    transportHint: "streamable-http",
    requiresApprovalByDefault: false,
    defaultUrl: "",
    placeholderUrl: "https://your-claude-mcp-endpoint/mcp",
    docsUrl: "https://modelcontextprotocol.io/docs/concepts/transports",
    descriptionEn:
      "Connect your own Claude Remote MCP server for planning, reasoning, and multi-step delegation.",
    descriptionAr:
      "اربط خادم Claude Remote MCP الخاص بك للتخطيط والتحليل وتوزيع المهام متعددة الخطوات.",
    descriptionFr:
      "Connectez votre propre serveur Remote MCP Claude pour la planification et la délégation multi-étapes.",
    authHintEn: "Optional Bearer token or custom auth header for your Claude MCP endpoint",
    authHintAr: "توكن Bearer أو ترويسة مصادقة اختيارية لخادم Claude MCP الخاص بك",
    authHintFr: "Jeton Bearer ou en-tête optionnel pour votre endpoint Claude MCP",
    headerPlaceholder: "Authorization",
    iconBg: "#2c1f17",
    iconColor: "#fb923c",
    iconText: "CL",
  },
  {
    id: "gemini_mcp",
    catalogId: "gemini_mcp",
    name: "Gemini (MCP)",
    nameAr: "Gemini (MCP)",
    nameFr: "Gemini (MCP)",
    badge: "AI Agent",
    badgeAr: "وكيل ذكي",
    badgeFr: "Agent IA",
    category: "ai_agent",
    defaultRole: "researcher",
    transportHint: "streamable-http",
    requiresApprovalByDefault: false,
    defaultUrl: "",
    placeholderUrl: "https://your-gemini-mcp-endpoint/mcp",
    docsUrl: "https://modelcontextprotocol.io/docs/concepts/transports",
    descriptionEn:
      "Connect your own Gemini Remote MCP server for deep research, synthesis, and multimodal tasks.",
    descriptionAr:
      "اربط خادم Gemini Remote MCP الخاص بك للبحث العميق والتلخيص والمهام متعددة الوسائط.",
    descriptionFr:
      "Connectez votre propre serveur Remote MCP Gemini pour la recherche approfondie et la synthèse.",
    authHintEn: "Optional Bearer token or custom auth header for your Gemini MCP endpoint",
    authHintAr: "توكن Bearer أو ترويسة مصادقة اختيارية لخادم Gemini MCP الخاص بك",
    authHintFr: "Jeton Bearer ou en-tête optionnel pour votre endpoint Gemini MCP",
    headerPlaceholder: "Authorization",
    iconBg: "#172338",
    iconColor: "#60a5fa",
    iconText: "GM",
  },
  {
    id: "deepseek_mcp",
    catalogId: "deepseek_mcp",
    name: "DeepSeek (MCP)",
    nameAr: "DeepSeek (MCP)",
    nameFr: "DeepSeek (MCP)",
    badge: "AI Agent",
    badgeAr: "وكيل ذكي",
    badgeFr: "Agent IA",
    category: "ai_agent",
    defaultRole: "coder",
    transportHint: "streamable-http",
    requiresApprovalByDefault: false,
    defaultUrl: "",
    placeholderUrl: "https://your-deepseek-mcp-endpoint/mcp",
    docsUrl: "https://modelcontextprotocol.io/docs/concepts/transports",
    descriptionEn:
      "Connect your own DeepSeek Remote MCP server for coding, debugging, and technical analysis.",
    descriptionAr:
      "اربط خادم DeepSeek Remote MCP الخاص بك للبرمجة وإصلاح الأخطاء والتحليل التقني.",
    descriptionFr:
      "Connectez votre propre serveur Remote MCP DeepSeek pour le code, le débogage et l'analyse technique.",
    authHintEn: "Optional Bearer token or custom auth header for your DeepSeek MCP endpoint",
    authHintAr: "توكن Bearer أو ترويسة مصادقة اختيارية لخادم DeepSeek MCP الخاص بك",
    authHintFr: "Jeton Bearer ou en-tête optionnel pour votre endpoint DeepSeek MCP",
    headerPlaceholder: "Authorization",
    iconBg: "#171d36",
    iconColor: "#818cf8",
    iconText: "DS",
  },
  {
    id: "grok_mcp",
    catalogId: "grok_mcp",
    name: "Grok (MCP)",
    nameAr: "Grok (MCP)",
    nameFr: "Grok (MCP)",
    badge: "AI Agent",
    badgeAr: "وكيل ذكي",
    badgeFr: "Agent IA",
    category: "ai_agent",
    defaultRole: "reviewer",
    transportHint: "streamable-http",
    requiresApprovalByDefault: false,
    defaultUrl: "",
    placeholderUrl: "https://your-grok-mcp-endpoint/mcp",
    docsUrl: "https://modelcontextprotocol.io/docs/concepts/transports",
    descriptionEn:
      "Connect your own Grok Remote MCP server for critical review, QA checks, and fresh perspectives.",
    descriptionAr:
      "اربط خادم Grok Remote MCP الخاص بك للمراجعة النقدية وفحص الجودة والمنظور المباشر.",
    descriptionFr:
      "Connectez votre propre serveur Remote MCP Grok pour la relecture critique et le contrôle qualité.",
    authHintEn: "Optional Bearer token or custom auth header for your Grok MCP endpoint",
    authHintAr: "توكن Bearer أو ترويسة مصادقة اختيارية لخادم Grok MCP الخاص بك",
    authHintFr: "Jeton Bearer ou en-tête optionnel pour votre endpoint Grok MCP",
    headerPlaceholder: "Authorization",
    iconBg: "#27272a",
    iconColor: "#f4f4f5",
    iconText: "GK",
  },
  {
    id: "kimi_mcp",
    catalogId: "kimi_mcp",
    name: "Kimi (MCP)",
    nameAr: "Kimi (MCP)",
    nameFr: "Kimi (MCP)",
    badge: "AI Agent",
    badgeAr: "وكيل ذكي",
    badgeFr: "Agent IA",
    category: "ai_agent",
    defaultRole: "researcher",
    transportHint: "streamable-http",
    requiresApprovalByDefault: false,
    defaultUrl: "",
    placeholderUrl: "https://your-kimi-mcp-endpoint/mcp",
    docsUrl: "https://modelcontextprotocol.io/docs/concepts/transports",
    descriptionEn:
      "Connect your own Kimi Remote MCP server for long-context reading, synthesis, and research.",
    descriptionAr:
      "اربط خادم Kimi Remote MCP الخاص بك لقراءة السياقات الطويلة والتلخيص والبحث.",
    descriptionFr:
      "Connectez votre propre serveur Remote MCP Kimi pour l'analyse de longs contextes et la recherche.",
    authHintEn: "Optional Bearer token or custom auth header for your Kimi MCP endpoint",
    authHintAr: "توكن Bearer أو ترويسة مصادقة اختيارية لخادم Kimi MCP الخاص بك",
    authHintFr: "Jeton Bearer ou en-tête optionnel pour votre endpoint Kimi MCP",
    headerPlaceholder: "Authorization",
    iconBg: "#13262e",
    iconColor: "#22d3ee",
    iconText: "KM",
  },
  {
    id: "google_flow",
    catalogId: "google_flow_mcp",
    name: "Google Flow (MCP)",
    nameAr: "Google Flow (MCP)",
    nameFr: "Google Flow (MCP)",
    badge: "Experimental",
    badgeAr: "تجريبي",
    badgeFr: "Expérimental",
    category: "media",
    featured: true,
    experimental: true,
    transportHint: "streamable-http",
    requiresApprovalByDefault: true,
    defaultUrl: "",
    placeholderUrl: "https://your-flow-mcp-endpoint/mcp",
    docsUrl: "https://modelcontextprotocol.io/docs/concepts/transports",
    descriptionEn:
      "Connect your own Remote MCP bridge for Google Flow image, video, character, and scene tools.",
    descriptionAr:
      "اربط جسر Remote MCP الخاص بك لأدوات Google Flow لتوليد الصور والفيديو والشخصيات والمشاهد.",
    descriptionFr:
      "Connectez votre propre passerelle MCP distante pour les outils image, vidéo et scène Google Flow.",
    authHintEn: "Optional Bearer token or custom auth header for your Flow MCP bridge",
    authHintAr: "توكن Bearer أو ترويسة مصادقة اختيارية لجسر Google Flow MCP الخاص بك",
    authHintFr: "Jeton Bearer ou en-tête d'authentification optionnel pour votre passerelle Flow MCP",
    headerPlaceholder: "X-Flow-Token",
    noteEn:
      "Experimental · Optional Remote MCP. Requires your own HTTPS Streamable HTTP or SSE endpoint URL. YFactory never bundles scripts, harvests cookies, or proxies your generation traffic.",
    noteAr:
      "تجريبي · موصّل Remote MCP اختياري. يتطلب رابط خادم HTTPS Streamable HTTP أو SSE الخاص بك. لا يضمّن YFactory أي سكريبتات ولا يجمع ملفات تعريف الارتباط ولا يمرّر طلباتك عبر خوادم وسيطة.",
    noteFr:
      "Expérimental · MCP distant optionnel. Nécessite votre propre URL HTTPS Streamable HTTP ou SSE. YFactory n'intègre aucun script, ne collecte aucun cookie et ne relaie pas vos requêtes.",
    iconBg: "#1b2838",
    iconColor: "#60a5fa",
    iconText: "GF",
  },
  {
    id: "composio",
    catalogId: "composio_mcp",
    name: "Composio",
    nameAr: "Composio",
    nameFr: "Composio",
    badge: "1000+ Apps",
    badgeAr: "+1000 تطبيق",
    badgeFr: "1000+ apps",
    category: "apps",
    transportHint: "streamable-http",
    requiresApprovalByDefault: false,
    defaultUrl: "",
    placeholderUrl: "https://mcp.composio.dev/composio/server/your-endpoint/mcp",
    docsUrl: "https://composio.dev/docs",
    descriptionEn:
      "Connect Gmail, Google Drive, Notion, GitHub, Calendar, and 1000+ apps via your Composio Remote MCP URL.",
    descriptionAr:
      "اربط Gmail وGoogle Drive وNotion وGitHub والتقويم وأكثر من 1000 تطبيق عبر رابط Composio MCP الخاص بك.",
    descriptionFr:
      "Connectez Gmail, Google Drive, Notion, GitHub, Calendar et plus de 1000 apps via votre URL Composio MCP.",
    authHintEn: "Optional Composio API key or custom header (x-api-key)",
    authHintAr: "مفتاح Composio API اختياري أو ترويسة مخصّصة (x-api-key)",
    authHintFr: "Clé API Composio optionnelle ou en-tête personnalisé (x-api-key)",
    headerPlaceholder: "x-api-key",
    iconBg: "#2a1f16",
    iconColor: "#fb923c",
    iconText: "CP",
  },
  {
    id: "firecrawl",
    catalogId: "firecrawl_mcp",
    name: "Firecrawl",
    nameAr: "Firecrawl",
    nameFr: "Firecrawl",
    badge: "Web & Brand",
    badgeAr: "الويب والهوية",
    badgeFr: "Web & Marque",
    category: "web",
    transportHint: "streamable-http",
    requiresApprovalByDefault: false,
    defaultUrl: "",
    placeholderUrl: "https://mcp.firecrawl.dev/v2/mcp",
    docsUrl: "https://docs.firecrawl.dev/mcp-server",
    descriptionEn:
      "JavaScript web scraping, clean Markdown extraction, and site brand/asset discovery via Remote MCP.",
    descriptionAr:
      "استخراج محتوى مواقع الويب الديناميكية (JS) وتحويلها لـ Markdown وتحليل هوية الموقع عبر Remote MCP.",
    descriptionFr:
      "Extraction web JS, Markdown propre et analyse de marque de site via MCP distant.",
    authHintEn: "Firecrawl API Bearer token (fc-...)",
    authHintAr: "توكن Firecrawl API (fc-...)",
    authHintFr: "Jeton Bearer Firecrawl (fc-...)",
    headerPlaceholder: "Authorization",
    iconBg: "#2b1c12",
    iconColor: "#f97316",
    iconText: "FC",
  },
  {
    id: "perplexity",
    catalogId: "perplexity_mcp",
    name: "Perplexity",
    nameAr: "Perplexity",
    nameFr: "Perplexity",
    badge: "Deep Search",
    badgeAr: "بحث عميق",
    badgeFr: "Recherche",
    category: "search",
    transportHint: "streamable-http",
    requiresApprovalByDefault: false,
    defaultUrl: "",
    placeholderUrl: "https://your-perplexity-mcp-endpoint/mcp",
    docsUrl: "https://docs.perplexity.ai",
    descriptionEn:
      "Live cited web search and deep research through your own Perplexity Remote MCP endpoint.",
    descriptionAr:
      "بحث ويب حي مع مصادر موثّقة وبحث عميق عبر خادم Perplexity Remote MCP الخاص بك.",
    descriptionFr:
      "Recherche web en direct avec sources et analyse approfondie via votre endpoint Perplexity MCP.",
    authHintEn: "Perplexity API Bearer token (pplx-...)",
    authHintAr: "توكن Perplexity API (pplx-...)",
    authHintFr: "Jeton Bearer Perplexity (pplx-...)",
    headerPlaceholder: "Authorization",
    iconBg: "#12262b",
    iconColor: "#2dd4bf",
    iconText: "PX",
  },
];

export function getMcpPresetById(
  presetId: string | undefined | null,
): McpConnectorPreset | undefined {
  if (!presetId) return undefined;
  return MCP_CONNECTOR_PRESETS.find((p) => p.id === presetId);
}

export function getMcpPresetByCatalogId(
  catalogId: string | undefined | null,
): McpConnectorPreset | undefined {
  if (!catalogId) return undefined;
  return MCP_CONNECTOR_PRESETS.find((p) => p.catalogId === catalogId);
}

export function getLocalizedPresetCopy(preset: McpConnectorPreset, locale: string) {
  const lang = locale.toLowerCase();
  if (lang.startsWith("ar")) {
    return {
      name: preset.nameAr,
      badge: preset.badgeAr,
      description: preset.descriptionAr,
      authHint: preset.authHintAr,
      note: preset.noteAr,
    };
  }
  if (lang.startsWith("fr")) {
    return {
      name: preset.nameFr,
      badge: preset.badgeFr,
      description: preset.descriptionFr,
      authHint: preset.authHintFr,
      note: preset.noteFr,
    };
  }
  return {
    name: preset.name,
    badge: preset.badge,
    description: preset.descriptionEn,
    authHint: preset.authHintEn,
    note: preset.noteEn,
  };
}
