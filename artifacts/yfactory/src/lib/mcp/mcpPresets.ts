/**
 * Non-secret Remote MCP connector presets for YFactory.
 *
 * Presets pre-fill the Remote MCP setup form without hardcoding any fake
 * credentials or bundling server scripts/CLIs. Every connector runs directly
 * from the user's browser against the user's own Remote MCP endpoint.
 */

export type McpPresetCategory = "media" | "apps" | "web" | "search";

export type McpTransportHint = "auto" | "streamable-http" | "sse";

export type McpConnectorPresetId =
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
