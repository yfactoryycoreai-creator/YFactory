import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  LoaderCircle,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import { useBackEntry } from "@/hooks/use-back-entry";
import { BACK_PRIORITY } from "@/lib/platform/backStack";
import { isRtlLanguage } from "@/lib/languages";
import {
  callMcpServerToolApi,
  discoverMcpServerApi,
  McpApiError,
} from "@/lib/mcpApi";
import {
  buildServerCustomHeaders,
  findCatalogItemForServer,
  findServerForCatalogItem,
  MCP_CONNECTOR_CATALOG,
  useMcpConnectors,
  type McpCatalogCategory,
  type McpCatalogItem,
  type StoredMcpServer,
} from "@/lib/mcpStore";
import {
  AGENT_MCP_ROLES,
  getMcpPresetByCatalogId,
  getMcpPresetById,
  type AgentMcpRole,
  type McpConnectorPreset,
  type McpConnectorPresetId,
  type McpTransportHint,
} from "@/lib/mcp/mcpPresets";
import {
  getAgentMcpRoleLabel,
  isAiAgentMcpServer,
  resolveEffectiveAgentRole,
} from "@/lib/mcp/agentMcpBridge";
import {
  categorizeGoogleFlowTools,
  hasRichMcpMedia,
  isGoogleFlowServer,
  parseMcpMediaResult,
  type NormalizedMcpMediaOutput,
} from "@/lib/mcp/googleFlowAdapter";
import {
  deleteMcpServerSecretsFromVault,
  resolveMcpServerSecrets,
  saveMcpServerSecretsToVault,
} from "@/lib/mcp/mcpVaultSecrets";
import McpMediaPreview from "@/components/mcp/mcp-media-preview";
import "./connectors-hub.css";

type ConnectorsHubModalProps = {
  open: boolean;
  locale: string;
  getIdToken?: () => Promise<string>;
  initialPresetId?: McpConnectorPresetId | null;
  onClose: () => void;
  onOpenCodeTab?: () => void;
};

type FilterTab = McpCatalogCategory | "connected";

type SetupState =
  | {
      kind: "detail";
      catalogItem?: McpCatalogItem;
      preset?: McpConnectorPreset;
      serverId?: string;
    }
  | { kind: "custom"; prefillName?: string };

const CATEGORY_ORDER: ReadonlyArray<McpCatalogCategory> = [
  "all",
  "dev",
  "ai_agent",
  "productivity",
  "media",
  "web",
];

function getLocalizedItemCopy(item: McpCatalogItem, locale: string) {
  const lang = locale.toLowerCase();
  if (lang.startsWith("ar")) {
    return {
      description: item.descriptionAr,
      tokenHint: item.tokenHintAr,
      badge: item.badgeAr,
      note: item.noteAr,
    };
  }
  if (lang.startsWith("fr")) {
    return {
      description: item.descriptionFr,
      tokenHint: item.tokenHintFr,
      badge: item.badgeFr,
      note: item.noteFr,
    };
  }
  return {
    description: item.descriptionEn,
    tokenHint: item.tokenHintEn,
    badge: item.badgeEn,
    note: item.noteEn,
  };
}

function getCopy(lang: string) {
  const lower = lang.toLowerCase();
  if (lower.startsWith("ar")) {
    return {
      titleMain: "الموصّلات",
      titleCustom: "خادم MCP مخصّص",
      customBtn: "مخصّص",
      searchPh: "ابحث عن Vercel أو GitHub أو ChatGPT...",
      clearSearch: "مسح البحث",
      connectedSection: "الموصّلات المتّصلة",
      catalogSection: "كل الموصّلات",
      connectAction: "اتصال",
      connectedLabel: "متصل",
      disabledLabel: "متوقف",
      toolsCount: (n: number) => `${n} أداة`,
      interactive: "تفاعلي",
      experimental: "تجريبي",
      emptySearch: "لا يوجد موصّل مطابق لهذا البحث.",
      addCustomPrefill: "إضافة خادم MCP مخصّص",
      mcpUrlLbl: "رابط الخادم (HTTPS)",
      mcpUrlPh: "https://example.com/mcp",
      nameLbl: "اسم الموصّل",
      namePh: "مثلاً: خادم شركتي",
      tokenLbl: "توكن / مفتاح API (اختياري)",
      tokenPh: "ألصق التوكن إن كان الخادم يتطلبه...",
      tokenDeviceHint: "يُحفظ مشفّراً على جهازك فقط.",
      showToken: "إظهار التوكن",
      hideToken: "إخفاء التوكن",
      advancedToggle: "خيارات متقدمة (النقل، الترويسات، الدور)",
      transportLbl: "بروتوكول النقل",
      headerNameLbl: "ترويسة مخصّصة (Key)",
      headerValLbl: "قيمة الترويسة (Value)",
      agentRoleLbl: "دور الوكيل",
      roleNotePh: "تخصّص اختياري من سطر واحد",
      askBeforeCall: "السؤال قبل استدعاء الأدوات",
      getToken: "الحصول على توكن / التوثيق",
      testConnect: "اختبار واتصال",
      connecting: "جارٍ الاتصال...",
      refreshTools: "تحديث الأدوات",
      disconnect: "فصل وحذف الموصّل",
      saveChanges: "حفظ",
      enabledLbl: "مفعّل في الدردشة والبرمجة",
      toolsTitle: (n: number) => `الأدوات المكتشَفة (${n})`,
      testTool: "اختبار",
      connectedOk: (n: number) => `تم الاتصال بنجاح — تم اكتشاف ${n} أداة.`,
      savedOk: "تم حفظ الإعدادات وتفعيل الموصّل.",
      urlRequired: "أدخل رابط خادم MCP بصيغة HTTPS.",
      close: "إغلاق",
      back: "رجوع",
      categories: {
        all: "الكل",
        connected: "المتّصلة",
        dev: "التطوير والسحابة",
        ai_agent: "وكلاء الذكاء",
        productivity: "الإنتاجية",
        media: "التصميم والوسائط",
        web: "الويب والبحث",
      } as Record<FilterTab, string>,
    };
  }
  if (lower.startsWith("fr")) {
    return {
      titleMain: "Connecteurs",
      titleCustom: "Serveur MCP personnalisé",
      customBtn: "Custom",
      searchPh: "Rechercher Vercel, GitHub, ChatGPT...",
      clearSearch: "Effacer la recherche",
      connectedSection: "Connectés",
      catalogSection: "Tous les connecteurs",
      connectAction: "Connecter",
      connectedLabel: "Connecté",
      disabledLabel: "En pause",
      toolsCount: (n: number) => `${n} outil${n > 1 ? "s" : ""}`,
      interactive: "Interactif",
      experimental: "Expérimental",
      emptySearch: "Aucun connecteur ne correspond à votre recherche.",
      addCustomPrefill: "Ajouter un serveur MCP personnalisé",
      mcpUrlLbl: "URL du serveur (HTTPS)",
      mcpUrlPh: "https://example.com/mcp",
      nameLbl: "Nom du connecteur",
      namePh: "ex. Mon serveur MCP",
      tokenLbl: "Jeton / Clé API (optionnel)",
      tokenPh: "Collez le jeton si requis...",
      tokenDeviceHint: "Stocké chiffré sur votre appareil uniquement.",
      showToken: "Afficher le jeton",
      hideToken: "Masquer le jeton",
      advancedToggle: "Options avancées (Transport, En-têtes, Rôle)",
      transportLbl: "Transport",
      headerNameLbl: "En-tête personnalisé (Clé)",
      headerValLbl: "Valeur de l'en-tête",
      agentRoleLbl: "Rôle de l'agent",
      roleNotePh: "Spécialité optionnelle (1 ligne)",
      askBeforeCall: "Demander avant d'appeler les outils",
      getToken: "Obtenir un jeton / Docs",
      testConnect: "Tester & Connecter",
      connecting: "Connexion...",
      refreshTools: "Actualiser les outils",
      disconnect: "Déconnecter / Supprimer",
      saveChanges: "Enregistrer",
      enabledLbl: "Activé dans Chat & Code",
      toolsTitle: (n: number) => `Outils découverts (${n})`,
      testTool: "Tester",
      connectedOk: (n: number) => `Connecté — ${n} outil(s) découvert(s).`,
      savedOk: "Paramètres enregistrés et activés.",
      urlRequired: "Entrez une URL de serveur MCP en HTTPS.",
      close: "Fermer",
      back: "Retour",
      categories: {
        all: "Tous",
        connected: "Connectés",
        dev: "Dev & Cloud",
        ai_agent: "Agents IA",
        productivity: "Productivité",
        media: "Design & Médias",
        web: "Web & Recherche",
      } as Record<FilterTab, string>,
    };
  }
  return {
    titleMain: "Connectors",
    titleCustom: "Custom MCP Server",
    customBtn: "Custom",
    searchPh: "Search Vercel, GitHub, ChatGPT...",
    clearSearch: "Clear search",
    connectedSection: "Connected",
    catalogSection: "All Connectors",
    connectAction: "Connect",
    connectedLabel: "Connected",
    disabledLabel: "Paused",
    toolsCount: (n: number) => `${n} tool${n === 1 ? "" : "s"}`,
    interactive: "Interactive",
    experimental: "Experimental",
    emptySearch: "No connectors match your search.",
    addCustomPrefill: "Add Custom MCP Server",
    mcpUrlLbl: "Server URL (HTTPS)",
    mcpUrlPh: "https://example.com/mcp",
    nameLbl: "Connector Name",
    namePh: "e.g. My Workspace MCP",
    tokenLbl: "Token / API Key (Optional)",
    tokenPh: "Paste token if required...",
    tokenDeviceHint: "Stored encrypted on this device only.",
    showToken: "Show token",
    hideToken: "Hide token",
    advancedToggle: "Advanced options (Transport, Headers, Agent Role)",
    transportLbl: "Transport",
    headerNameLbl: "Optional Custom Header (Key)",
    headerValLbl: "Header Value",
    agentRoleLbl: "Agent Role",
    roleNotePh: "Optional 1-line specialty (e.g. TypeScript & UX)",
    askBeforeCall: "Ask before calling tools",
    getToken: "Get Token / Docs",
    testConnect: "Test & Connect",
    connecting: "Connecting...",
    refreshTools: "Refresh Tools",
    disconnect: "Disconnect / Remove",
    saveChanges: "Save",
    enabledLbl: "Enabled in Chat & Code",
    toolsTitle: (n: number) => `Discovered Tools (${n})`,
    testTool: "Test",
    connectedOk: (n: number) => `Connected — discovered ${n} tool(s).`,
    savedOk: "Saved & enabled.",
    urlRequired: "Enter an HTTPS MCP server URL.",
    close: "Close",
    back: "Back",
    categories: {
      all: "All",
      connected: "Connected",
      dev: "Dev & Cloud",
      ai_agent: "AI Agents",
      productivity: "Productivity",
      media: "Design & Media",
      web: "Web & Search",
    } as Record<FilterTab, string>,
  };
}

export function ConnectorsHubContent({
  locale,
  initialPresetId,
  onClose,
  embedded = false,
}: {
  locale: string;
  getIdToken?: () => Promise<string>;
  initialPresetId?: McpConnectorPresetId | null;
  onClose?: () => void;
  embedded?: boolean;
}) {
  const isRtl = isRtlLanguage(locale);
  const isAr = locale.toLowerCase().startsWith("ar");
  const isFr = locale.toLowerCase().startsWith("fr");
  const ui = getCopy(locale);

  const {
    state,
    connectedCount,
    upsertServer,
    removeServer,
    toggleServerEnabled,
    toggleServerAutoApprove,
    toggleToolEnabled,
  } = useMcpConnectors();

  const [setup, setSetup] = useState<SetupState | null>(null);
  const [searchQ, setSearchQ] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("all");

  const [formName, setFormName] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formToken, setFormToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [formHeaderName, setFormHeaderName] = useState("");
  const [formHeaderVal, setFormHeaderVal] = useState("");
  const [formTransport, setFormTransport] = useState<McpTransportHint>("auto");
  const [formAskBeforeRun, setFormAskBeforeRun] = useState(false);
  const [formAgentRole, setFormAgentRole] = useState<AgentMcpRole | undefined>(undefined);
  const [formCustomRoleNote, setFormCustomRoleNote] = useState("");

  const [busy, setBusy] = useState(false);
  const [testingTool, setTestingTool] = useState<string | null>(null);
  const [testOutput, setTestOutput] = useState("");
  const [testMediaOutput, setTestMediaOutput] = useState<NormalizedMcpMediaOutput | null>(
    null,
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const isSetupSheetOpen = setup !== null;

  const closeSetupSheet = () => {
    setError("");
    setNotice("");
    setTestOutput("");
    setTestMediaOutput(null);
    setShowToken(false);
    setAdvancedOpen(false);
    setSetup(null);
  };

  useBackEntry(isSetupSheetOpen, closeSetupSheet, {
    priority: BACK_PRIORITY.sheet + 10,
    kind: "sheet",
  });

  const resetFeedback = () => {
    setError("");
    setNotice("");
    setTestOutput("");
    setTestMediaOutput(null);
    setShowToken(false);
    setAdvancedOpen(false);
  };

  const openSetupForCatalog = (item: McpCatalogItem) => {
    const preset =
      getMcpPresetById(item.presetId) ?? getMcpPresetByCatalogId(item.id);
    const existing = findServerForCatalogItem(state.servers, item);
    setFormName(existing?.name ?? item.name);
    setFormUrl(existing?.url ?? item.defaultUrl);
    setFormToken("");
    setFormHeaderName(existing?.customHeaderName ?? "");
    setFormHeaderVal("");
    setFormTransport(existing?.transportMode ?? item.transportHint ?? preset?.transportHint ?? "auto");
    setFormAskBeforeRun(
      existing
        ? existing.autoApproveTools !== true &&
            Boolean(existing.requiresApprovalByDefault ?? item.requiresApprovalByDefault)
        : Boolean(item.requiresApprovalByDefault),
    );
    setFormAgentRole(existing?.agentRole ?? item.defaultRole ?? preset?.defaultRole);
    setFormCustomRoleNote(existing?.customRoleNote ?? "");
    resetFeedback();
    setSetup({ kind: "detail", catalogItem: item, preset, serverId: existing?.id });
  };

  const openSetupForServer = (srv: StoredMcpServer) => {
    const catalogItem = findCatalogItemForServer(srv);
    const preset =
      getMcpPresetById(srv.presetId) ?? getMcpPresetByCatalogId(srv.catalogId);
    setFormName(srv.name);
    setFormUrl(srv.url);
    setFormToken("");
    setFormHeaderName(srv.customHeaderName ?? "");
    setFormHeaderVal("");
    setFormTransport(srv.transportMode ?? preset?.transportHint ?? "auto");
    setFormAskBeforeRun(
      srv.autoApproveTools !== true &&
        Boolean(srv.requiresApprovalByDefault ?? preset?.requiresApprovalByDefault),
    );
    setFormAgentRole(srv.agentRole ?? preset?.defaultRole);
    setFormCustomRoleNote(srv.customRoleNote ?? "");
    resetFeedback();
    setSetup({ kind: "detail", catalogItem, preset, serverId: srv.id });
  };

  const openCustomForm = (prefillName = "") => {
    setFormName(prefillName.trim());
    setFormUrl("");
    setFormToken("");
    setFormHeaderName("");
    setFormHeaderVal("");
    setFormTransport("auto");
    setFormAskBeforeRun(false);
    setFormAgentRole(undefined);
    setFormCustomRoleNote("");
    resetFeedback();
    setSetup({ kind: "custom", prefillName: prefillName.trim() });
  };

  useEffect(() => {
    if (!initialPresetId) return;
    const item = MCP_CONNECTOR_CATALOG.find((c) => c.presetId === initialPresetId);
    if (item) {
      openSetupForCatalog(item);
      return;
    }
    const preset = getMcpPresetById(initialPresetId);
    if (preset) {
      const existing = state.servers.find(
        (s) => s.presetId === preset.id || s.catalogId === preset.catalogId,
      );
      setFormName(existing?.name ?? preset.name);
      setFormUrl(existing?.url ?? preset.defaultUrl);
      setFormToken("");
      setFormHeaderName(existing?.customHeaderName ?? "");
      setFormHeaderVal("");
      setFormTransport(existing?.transportMode ?? preset.transportHint);
      setFormAskBeforeRun(
        existing
          ? existing.autoApproveTools !== true &&
              Boolean(existing.requiresApprovalByDefault ?? preset.requiresApprovalByDefault)
          : preset.requiresApprovalByDefault,
      );
      setFormAgentRole(existing?.agentRole ?? preset.defaultRole);
      setFormCustomRoleNote(existing?.customRoleNote ?? "");
      resetFeedback();
      setSetup({ kind: "detail", preset, serverId: existing?.id });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPresetId]);

  const activeServer: StoredMcpServer | null = useMemo(() => {
    if (!setup || setup.kind !== "detail") return null;
    if (setup.serverId) {
      return state.servers.find((s) => s.id === setup.serverId) ?? null;
    }
    if (setup.catalogItem) {
      return findServerForCatalogItem(state.servers, setup.catalogItem) ?? null;
    }
    if (setup.preset) {
      return (
        state.servers.find(
          (s) =>
            s.presetId === setup.preset!.id || s.catalogId === setup.preset!.catalogId,
        ) ?? null
      );
    }
    return null;
  }, [setup, state.servers]);

  const trimmedQuery = searchQ.trim().toLowerCase();

  const filteredCatalog = useMemo(() => {
    if (activeTab === "connected") {
      return MCP_CONNECTOR_CATALOG.filter((item) => {
        const linked = findServerForCatalogItem(state.servers, item);
        if (!linked) return false;
        if (!trimmedQuery) return true;
        const hay = [
          item.name,
          ui.categories[item.category],
          item.descriptionEn,
          item.descriptionAr,
          item.descriptionFr,
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(trimmedQuery);
      });
    }

    return MCP_CONNECTOR_CATALOG.filter((item) => {
      if (activeTab !== "all" && item.category !== activeTab) return false;
      if (!trimmedQuery) return true;
      const hay = [
        item.name,
        ui.categories[item.category],
        item.descriptionEn,
        item.descriptionAr,
        item.descriptionFr,
        item.badgeEn ?? "",
        item.badgeAr ?? "",
        item.badgeFr ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(trimmedQuery);
    });
  }, [activeTab, state.servers, trimmedQuery, ui.categories]);

  const customConnectedServers = useMemo(() => {
    if (activeTab !== "connected") return [];
    const matchedIds = new Set(
      filteredCatalog
        .map((item) => findServerForCatalogItem(state.servers, item)?.id)
        .filter((id): id is string => Boolean(id)),
    );
    return state.servers.filter((srv) => {
      if (matchedIds.has(srv.id)) return false;
      if (!trimmedQuery) return true;
      return `${srv.name} ${srv.url}`.toLowerCase().includes(trimmedQuery);
    });
  }, [activeTab, filteredCatalog, state.servers, trimmedQuery]);

  const showPinnedConnected =
    state.servers.length > 0 && activeTab === "all" && !trimmedQuery;

  const filterTabs: ReadonlyArray<FilterTab> = useMemo(() => {
    if (state.servers.length > 0) {
      return ["all", "connected", "dev", "ai_agent", "productivity", "media", "web"];
    }
    return CATEGORY_ORDER;
  }, [state.servers.length]);

  const handleConnectDiscover = async () => {
    if (busy || !setup) return;
    const cleanUrl = formUrl.trim();
    const cleanName = formName.trim() || "MCP Server";
    if (!cleanUrl) {
      setError(ui.urlRequired);
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    setTestOutput("");
    setTestMediaOutput(null);

    try {
      const catItem = setup.kind === "detail" ? setup.catalogItem : undefined;
      const preset = setup.kind === "detail" ? setup.preset : undefined;
      const id =
        activeServer?.id ??
        (preset
          ? `mcp_${preset.catalogId}`
          : catItem
            ? `mcp_${catItem.id}`
            : `mcp_custom_${Date.now().toString(36)}`);

      const priorSecrets =
        activeServer && !formToken.trim() && !formHeaderVal.trim()
          ? await resolveMcpServerSecrets(activeServer.id, activeServer)
          : undefined;

      const typedCustomHeaders =
        formHeaderName.trim() && formHeaderVal.trim()
          ? { [formHeaderName.trim()]: formHeaderVal.trim() }
          : undefined;

      const authTokenToUse = formToken.trim() || priorSecrets?.authToken || undefined;
      const customHeadersToUse = typedCustomHeaders ?? priorSecrets?.customHeaders;

      const discovery = await discoverMcpServerApi(undefined, {
        url: cleanUrl,
        authToken: authTokenToUse,
        customHeaders: customHeadersToUse,
        transportMode: formTransport,
      });

      let hasVaultSecret = Boolean(activeServer?.hasVaultSecret);
      let vaultSecretKeyId = activeServer?.vaultSecretKeyId;
      let secretMaskedValue = activeServer?.secretMaskedValue;
      let storedInVault = false;

      if (authTokenToUse || (formHeaderName.trim() && formHeaderVal.trim())) {
        try {
          const savedMeta = await saveMcpServerSecretsToVault(id, cleanName, {
            authToken: authTokenToUse,
            customHeaderName: formHeaderName.trim() || undefined,
            customHeaderValue: formHeaderVal.trim() || undefined,
          });
          if (savedMeta) {
            hasVaultSecret = true;
            vaultSecretKeyId = savedMeta.keyId;
            secretMaskedValue = savedMeta.maskedValue;
            storedInVault = true;
          }
        } catch {
          hasVaultSecret = false;
        }
      }

      const nextServer: StoredMcpServer = {
        id,
        catalogId: catItem?.id ?? preset?.catalogId ?? activeServer?.catalogId,
        presetId: catItem?.presetId ?? preset?.id ?? activeServer?.presetId,
        agentRole:
          formAgentRole ??
          catItem?.defaultRole ??
          preset?.defaultRole ??
          activeServer?.agentRole,
        customRoleNote: formCustomRoleNote.trim().slice(0, 120) || undefined,
        transportMode: formTransport,
        requiresApprovalByDefault:
          catItem?.requiresApprovalByDefault ??
          preset?.requiresApprovalByDefault ??
          activeServer?.requiresApprovalByDefault ??
          formAskBeforeRun,
        autoApproveTools: !formAskBeforeRun,
        hasVaultSecret,
        vaultSecretKeyId,
        secretMaskedValue,
        name: cleanName,
        url: cleanUrl,
        authToken: "",
        customHeaderName: formHeaderName.trim() || undefined,
        customHeaderValue: undefined,
        iconBg:
          catItem?.iconBg ?? preset?.iconBg ?? activeServer?.iconBg ?? "#27272a",
        iconColor:
          catItem?.iconColor ??
          preset?.iconColor ??
          activeServer?.iconColor ??
          "#eab32e",
        iconText:
          catItem?.iconText ??
          preset?.iconText ??
          activeServer?.iconText ??
          cleanName.slice(0, 2).toUpperCase(),
        verified: Boolean(catItem?.verified ?? activeServer?.verified),
        enabled: true,
        connected: true,
        protocolVersion: discovery.protocolVersion,
        serverName: discovery.serverName,
        serverVersion: discovery.serverVersion,
        tools: discovery.tools,
        disabledTools: activeServer?.disabledTools ?? [],
        lastConnectedAt: Date.now(),
      };

      upsertServer(nextServer);
      setFormToken("");
      setFormHeaderVal("");
      setNotice(
        authTokenToUse && !storedInVault
          ? isAr
            ? `${ui.connectedOk(discovery.tools.length)} (سجّل الدخول لحفظ التوكن مشفّراً)`
            : `${ui.connectedOk(discovery.tools.length)} (Sign in to save token encrypted in Vault)`
          : ui.connectedOk(discovery.tools.length),
      );
      setSetup({
        kind: "detail",
        catalogItem: catItem,
        preset,
        serverId: nextServer.id,
      });
    } catch (err) {
      const msg =
        err instanceof McpApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "MCP connection failed.";
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleTestTool = async (srv: StoredMcpServer, toolName: string) => {
    if (testingTool) return;
    setTestingTool(toolName);
    setError("");
    setTestOutput("");
    setTestMediaOutput(null);
    try {
      const resolvedSecrets = await resolveMcpServerSecrets(srv.id, srv);
      const res = await callMcpServerToolApi(undefined, {
        url: srv.url,
        authToken: resolvedSecrets.authToken,
        customHeaders: resolvedSecrets.customHeaders ?? buildServerCustomHeaders(srv),
        transportMode: srv.transportMode ?? "auto",
        toolName,
        arguments: {},
      });
      const media = parseMcpMediaResult(res, {
        provider: isGoogleFlowServer(srv) ? "google_flow_mcp" : srv.id,
        toolName,
      });
      if (hasRichMcpMedia(media)) {
        setTestMediaOutput(media);
      }
      setTestOutput(
        `[${toolName}]${res.isError ? " (error)" : ""}:\n${res.contentText.slice(0, 800)}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tool test failed.");
    } finally {
      setTestingTool(null);
    }
  };

  const setupCatItem = setup?.kind === "detail" ? setup.catalogItem : undefined;
  const setupPreset = setup?.kind === "detail" ? setup.preset : undefined;
  const setupIconBg =
    setupCatItem?.iconBg ?? setupPreset?.iconBg ?? activeServer?.iconBg ?? "#27272a";
  const setupIconColor =
    setupCatItem?.iconColor ??
    setupPreset?.iconColor ??
    activeServer?.iconColor ??
    "#eab32e";
  const setupIconText =
    setupCatItem?.iconText ??
    setupPreset?.iconText ??
    activeServer?.iconText ??
    (formName.trim().slice(0, 2).toUpperCase() || "MC");
  const setupTitle =
    setup?.kind === "custom"
      ? ui.titleCustom
      : formName || setupCatItem?.name || setupPreset?.name || ui.titleMain;
  const setupSubtitle = setupCatItem
    ? getLocalizedItemCopy(setupCatItem, locale).description
    : setupPreset
      ? isAr
        ? setupPreset.descriptionAr
        : isFr
          ? setupPreset.descriptionFr
          : setupPreset.descriptionEn
      : isAr
        ? "اتصال مباشر من جهازك عبر Remote MCP"
        : isFr
          ? "Connexion directe depuis votre appareil via Remote MCP"
          : "Direct browser connection over Remote MCP";
  const isAgentSetup =
    setupCatItem?.category === "ai_agent" ||
    setupPreset?.category === "ai_agent" ||
    isAiAgentMcpServer(activeServer) ||
    Boolean(formAgentRole);
  const showRoleInAdvanced =
    isAgentSetup || setup?.kind === "custom" || !setupCatItem;

  const renderServerRow = (srv: StoredMcpServer) => {
    const activeTools = Math.max(0, srv.tools.length - srv.disabledTools.length);
    const role = isAiAgentMcpServer(srv)
      ? resolveEffectiveAgentRole(srv)
      : srv.agentRole;
    return (
      <div
        key={srv.id}
        className={`ych-row-card${srv.connected && srv.enabled ? " is-connected" : ""}`}
        data-testid={`connector-row-${srv.id}`}
      >
        <button
          type="button"
          className="ych-row-hit"
          onClick={() => openSetupForServer(srv)}
        >
          <span
            className="ych-app-icon"
            style={{ background: srv.iconBg, color: srv.iconColor }}
            aria-hidden="true"
          >
            {srv.iconText}
          </span>
          <div className="ych-row-main">
            <div className="ych-row-title-line">
              <span
                className={`ych-status-dot${srv.connected && srv.enabled ? "" : " is-off"}`}
                aria-hidden="true"
              />
              <span className="ych-row-name">{srv.name}</span>
              {role && (
                <span className="ych-badge is-role">
                  {getAgentMcpRoleLabel(role, locale)}
                </span>
              )}
            </div>
            <p className="ych-row-desc">
              {srv.connected
                ? `${srv.enabled ? ui.connectedLabel : ui.disabledLabel} · ${ui.toolsCount(activeTools)}`
                : srv.url}
            </p>
          </div>
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={srv.enabled}
          aria-label={srv.name}
          className={`ych-switch${srv.enabled ? " is-on" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            toggleServerEnabled(srv.id);
          }}
          data-testid={`switch-connector-${srv.id}`}
        >
          <span className="ych-switch-knob" />
        </button>
      </div>
    );
  };

  const renderCatalogRow = (item: McpCatalogItem) => {
    const linked = findServerForCatalogItem(state.servers, item);
    const activeTools = linked
      ? Math.max(0, linked.tools.length - linked.disabledTools.length)
      : 0;
    const localized = getLocalizedItemCopy(item, locale);
    const roleToShow =
      item.category === "ai_agent"
        ? linked
          ? resolveEffectiveAgentRole(linked)
          : item.defaultRole
        : undefined;

    return (
      <button
        key={item.id}
        type="button"
        className={`ych-row-card${linked?.connected ? " is-connected" : ""}`}
        onClick={() => openSetupForCatalog(item)}
        data-testid={`catalog-item-${item.id}`}
      >
        <span
          className="ych-app-icon"
          style={{ background: item.iconBg, color: item.iconColor }}
          aria-hidden="true"
        >
          {item.iconText}
        </span>

        <div className="ych-row-main">
          <div className="ych-row-title-line">
            <span className="ych-row-name">{item.name}</span>
            {item.experimental && (
              <span className="ych-badge is-experimental">
                {ui.experimental}
              </span>
            )}
            {!item.experimental && item.interactive && (
              <span className="ych-badge is-interactive">
                {ui.interactive}
              </span>
            )}
            {roleToShow && (
              <span className="ych-badge is-role">
                {getAgentMcpRoleLabel(roleToShow, locale)}
              </span>
            )}
            {!item.experimental &&
              !item.interactive &&
              !roleToShow &&
              localized.badge && (
                <span className="ych-badge">{localized.badge}</span>
              )}
          </div>
          <p className="ych-row-desc">{localized.description}</p>
        </div>

        <span
          className={`ych-row-action${linked?.connected ? " is-connected" : ""}`}
        >
          {linked?.connected
            ? `${ui.connectedLabel} · ${activeTools}`
            : ui.connectAction}
        </span>
      </button>
    );
  };

  const hasResults =
    filteredCatalog.length > 0 || customConnectedServers.length > 0;

  return (
    <div
      className={`ych-hub${embedded ? " is-embedded" : ""}`}
      dir={isRtl ? "rtl" : "ltr"}
    >
      {/* Clean Sticky Header */}
      <header className="ych-topbar">
        <button
          type="button"
          className="ych-icon-btn"
          onClick={() => onClose?.()}
          aria-label={ui.back}
          style={{ visibility: embedded ? "hidden" : "visible" }}
          data-testid="button-connectors-back"
        >
          <ArrowLeft
            size={20}
            style={{ transform: isRtl ? "scaleX(-1)" : undefined }}
          />
        </button>

        <div className="ych-topbar-center">
          <h2>{ui.titleMain}</h2>
          {connectedCount > 0 && (
            <span
              className="ych-topbar-count"
              data-testid="connectors-active-count"
            >
              {connectedCount}
            </span>
          )}
        </div>

        <button
          type="button"
          className="ych-custom-trigger"
          onClick={() => openCustomForm("")}
          data-testid="button-connectors-add-custom"
        >
          <Plus size={14} />
          <span>{ui.customBtn}</span>
        </button>
      </header>

      {/* Search Bar & Horizontal Category Pills */}
      <div className="ych-controls">
        <div className="ych-search-box">
          <Search size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
          <input
            type="search"
            className="ych-search-input"
            dir="auto"
            placeholder={ui.searchPh}
            value={searchQ}
            onChange={(e) => setSearchQ(e.currentTarget.value)}
            data-testid="input-search-connectors"
          />
          {searchQ && (
            <button
              type="button"
              className="ych-search-clear"
              onClick={() => setSearchQ("")}
              aria-label={ui.clearSearch}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <nav
          className="ych-cat-strip"
          role="tablist"
          aria-label={ui.titleMain}
        >
          {filterTabs.map((tab) => {
            const label =
              tab === "connected"
                ? `${ui.categories.connected} (${state.servers.length})`
                : ui.categories[tab];
            const selected = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`ych-cat-pill${selected ? " is-active" : ""}`}
                onClick={() => setActiveTab(tab)}
                data-testid={`connector-tab-${tab}`}
              >
                {label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Scrollable Unified Connector List */}
      <div className="ych-list-scroll">
        {showPinnedConnected && (
          <section className="ych-section" data-testid="mcp-connected-section">
            <div className="ych-section-header">
              <h3 className="ych-section-title">{ui.connectedSection}</h3>
              <span className="ych-section-count">{state.servers.length}</span>
            </div>
            <div className="ych-rows">
              {state.servers.map(renderServerRow)}
            </div>
          </section>
        )}

        <section className="ych-section" data-testid="mcp-catalog-section">
          <div className="ych-section-header">
            <h3 className="ych-section-title">
              {activeTab === "all"
                ? ui.catalogSection
                : ui.categories[activeTab]}
            </h3>
            <span className="ych-section-count">
              {filteredCatalog.length + customConnectedServers.length}
            </span>
          </div>

          {!hasResults ? (
            <div className="ych-empty">
              <span>{ui.emptySearch}</span>
              <button
                type="button"
                className="ych-btn is-primary"
                onClick={() => openCustomForm(searchQ)}
                data-testid="button-empty-add-custom"
              >
                <Plus size={15} />
                <span>{ui.addCustomPrefill}</span>
              </button>
            </div>
          ) : (
            <div className="ych-rows">
              {customConnectedServers.map(renderServerRow)}
              {filteredCatalog.map(renderCatalogRow)}
            </div>
          )}
        </section>
      </div>

      {/* Simplified Setup Sheet Portal */}
      {isSetupSheetOpen &&
        setup &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="ych-setup-backdrop"
            dir={isRtl ? "rtl" : "ltr"}
            role="dialog"
            aria-modal="true"
            aria-label={setupTitle}
            data-testid="mcp-setup-sheet"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeSetupSheet();
            }}
          >
            <div
              className="ych-setup-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Compact Header */}
              <div className="ych-setup-header">
                <span
                  className="ych-app-icon"
                  style={{
                    background: setupIconBg,
                    color: setupIconColor,
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    fontSize: 11.5,
                  }}
                  aria-hidden="true"
                >
                  {setupIconText}
                </span>
                <div className="ych-setup-head-copy">
                  <h3>{setupTitle}</h3>
                  <p>{setupSubtitle}</p>
                </div>
                <button
                  type="button"
                  className="ych-icon-btn"
                  onClick={closeSetupSheet}
                  aria-label={ui.close}
                  data-testid="button-mcp-setup-close"
                >
                  <X size={19} />
                </button>
              </div>

              {/* Body */}
              <div className="ych-setup-body">
                {error && (
                  <div className="ych-setup-alert" role="alert">
                    <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{error}</span>
                  </div>
                )}
                {notice && (
                  <div className="ych-setup-ok" role="status">
                    <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{notice}</span>
                  </div>
                )}

                {setupCatItem?.experimental &&
                  getLocalizedItemCopy(setupCatItem, locale).note && (
                    <div className="ych-setup-note" data-testid="mcp-preset-banner">
                      {getLocalizedItemCopy(setupCatItem, locale).note}
                    </div>
                  )}

                {/* Essentials Only */}
                <div className="ych-setup-form">
                  {setup.kind === "custom" && (
                    <div className="ych-setup-field">
                      <label htmlFor="mcp-name">{ui.nameLbl}</label>
                      <input
                        id="mcp-name"
                        className="ych-input"
                        dir="auto"
                        placeholder={ui.namePh}
                        value={formName}
                        onChange={(e) => setFormName(e.currentTarget.value)}
                      />
                    </div>
                  )}

                  <div className="ych-setup-field">
                    <label htmlFor="mcp-url">{ui.mcpUrlLbl}</label>
                    <input
                      id="mcp-url"
                      className="ych-input"
                      type="url"
                      dir="ltr"
                      placeholder={
                        setupCatItem?.placeholderUrl ??
                        setupPreset?.placeholderUrl ??
                        ui.mcpUrlPh
                      }
                      value={formUrl}
                      onChange={(e) => setFormUrl(e.currentTarget.value)}
                      data-testid="input-mcp-url"
                    />
                  </div>

                  <div className="ych-setup-field">
                    <label htmlFor="mcp-token">{ui.tokenLbl}</label>
                    <div className="ych-password-wrap">
                      <input
                        id="mcp-token"
                        className="ych-input"
                        type={showToken ? "text" : "password"}
                        dir="ltr"
                        autoComplete="off"
                        placeholder={
                          activeServer?.hasVaultSecret
                            ? isAr
                              ? `محفوظ مشفّراً (${activeServer.secretMaskedValue ?? "•••"})`
                              : `Saved encrypted (${activeServer.secretMaskedValue ?? "•••"})`
                            : setupCatItem
                              ? getLocalizedItemCopy(setupCatItem, locale).tokenHint
                              : ui.tokenPh
                        }
                        value={formToken}
                        onChange={(e) => setFormToken(e.currentTarget.value)}
                        data-testid="input-mcp-token"
                      />
                      <button
                        type="button"
                        className="ych-eye-btn"
                        onClick={() => setShowToken((prev) => !prev)}
                        aria-label={showToken ? ui.hideToken : ui.showToken}
                      >
                        {showToken ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    <span className="ych-field-hint">
                      <ShieldCheck size={13} style={{ flexShrink: 0 }} />
                      <span>{ui.tokenDeviceHint}</span>
                    </span>
                  </div>
                </div>

                {/* Collapsible Advanced Options (Collapsed by default) */}
                <div className="ych-advanced-card">
                  <button
                    type="button"
                    className="ych-advanced-toggle"
                    aria-expanded={advancedOpen}
                    onClick={() => setAdvancedOpen((prev) => !prev)}
                    data-testid="button-mcp-advanced-toggle"
                  >
                    <span>{ui.advancedToggle}</span>
                    <ChevronDown
                      size={17}
                      style={{
                        flexShrink: 0,
                        transform: advancedOpen ? "rotate(180deg)" : undefined,
                        transition: "transform 160ms ease",
                      }}
                    />
                  </button>

                  {advancedOpen && (
                    <div
                      className="ych-advanced-body"
                      data-testid="mcp-advanced-section"
                    >
                      <div className="ych-setup-field">
                        <label id="mcp-transport-label">{ui.transportLbl}</label>
                        <div
                          role="radiogroup"
                          aria-labelledby="mcp-transport-label"
                          data-testid="select-mcp-transport"
                          className="ych-transport-pills"
                          dir="ltr"
                        >
                          {(
                            [
                              { value: "auto", label: "Auto" },
                              { value: "streamable-http", label: "HTTP" },
                              { value: "sse", label: "SSE" },
                            ] as const
                          ).map((opt) => {
                            const active = formTransport === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => setFormTransport(opt.value)}
                                className={`ych-transport-pill${active ? " is-active" : ""}`}
                                data-testid={`mcp-transport-${opt.value}`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="ych-row">
                        <div
                          className="ych-setup-field"
                          style={{ flex: 1, minWidth: 130 }}
                        >
                          <label htmlFor="mcp-hname">{ui.headerNameLbl}</label>
                          <input
                            id="mcp-hname"
                            className="ych-input"
                            dir="ltr"
                            placeholder={
                              setupCatItem?.headerPlaceholder ??
                              setupPreset?.headerPlaceholder ??
                              "X-API-Key"
                            }
                            value={formHeaderName}
                            onChange={(e) => setFormHeaderName(e.currentTarget.value)}
                          />
                        </div>
                        <div
                          className="ych-setup-field"
                          style={{ flex: 1, minWidth: 130 }}
                        >
                          <label htmlFor="mcp-hval">{ui.headerValLbl}</label>
                          <input
                            id="mcp-hval"
                            className="ych-input"
                            type="password"
                            dir="ltr"
                            autoComplete="off"
                            placeholder="..."
                            value={formHeaderVal}
                            onChange={(e) => setFormHeaderVal(e.currentTarget.value)}
                          />
                        </div>
                      </div>

                      {showRoleInAdvanced && (
                        <div className="ych-setup-field">
                          <label>{ui.agentRoleLbl}</label>
                          <div
                            className="ych-role-grid"
                            data-testid="mcp-agent-role-selector"
                          >
                            {AGENT_MCP_ROLES.map((role) => {
                              const selected = formAgentRole === role.id;
                              const label = isAr
                                ? role.labelAr
                                : isFr
                                  ? role.labelFr
                                  : role.labelEn;
                              return (
                                <button
                                  key={role.id}
                                  type="button"
                                  className={`ych-role-btn${selected ? " is-active" : ""}`}
                                  onClick={() =>
                                    setFormAgentRole(
                                      selected && !isAgentSetup
                                        ? undefined
                                        : role.id,
                                    )
                                  }
                                  data-testid={`mcp-role-${role.id}`}
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                          <input
                            id="mcp-role-note"
                            className="ych-input"
                            dir="auto"
                            maxLength={120}
                            placeholder={ui.roleNotePh}
                            value={formCustomRoleNote}
                            onChange={(e) =>
                              setFormCustomRoleNote(e.currentTarget.value)
                            }
                            data-testid="input-mcp-role-note"
                          />
                        </div>
                      )}

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          minHeight: 40,
                        }}
                      >
                        <span style={{ fontSize: 13 }}>{ui.askBeforeCall}</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={formAskBeforeRun}
                          className={`ych-switch${formAskBeforeRun ? " is-on" : ""}`}
                          onClick={() => {
                            const next = !formAskBeforeRun;
                            setFormAskBeforeRun(next);
                            if (activeServer) {
                              toggleServerAutoApprove(activeServer.id);
                            }
                          }}
                          data-testid="switch-mcp-ask-before-run"
                        >
                          <span className="ych-switch-knob" />
                        </button>
                      </div>

                      {setupCatItem?.docsUrl && (
                        <div>
                          <a
                            className="ych-btn"
                            href={setupCatItem.docsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <span>{ui.getToken}</span>
                            <ExternalLink size={14} />
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Connected Server Controls & Discovered Tools */}
                {activeServer && (
                  <>
                    <div className="ych-setup-form">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ fontSize: 13.5 }}>
                            {ui.enabledLbl}
                          </strong>
                          {activeServer.serverName && (
                            <p
                              dir="ltr"
                              style={{
                                margin: "2px 0 0",
                                fontSize: 11.5,
                                color: "var(--app-secondary, #9a9aa3)",
                              }}
                            >
                              {activeServer.serverName} · MCP{" "}
                              {activeServer.protocolVersion || "2025"}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={activeServer.enabled}
                          className={`ych-switch${activeServer.enabled ? " is-on" : ""}`}
                          onClick={() => toggleServerEnabled(activeServer.id)}
                        >
                          <span className="ych-switch-knob" />
                        </button>
                      </div>
                    </div>

                    {activeServer.tools.length > 0 && (() => {
                      const caps = categorizeGoogleFlowTools(activeServer.tools);
                      const chipLabels: Array<{
                        key: keyof typeof caps.counts;
                        label: string;
                      }> = [
                        { key: "video", label: isAr ? "فيديو" : isFr ? "Vidéo" : "Video" },
                        { key: "image", label: isAr ? "صور" : isFr ? "Image" : "Image" },
                        { key: "scene", label: isAr ? "مشاهد" : isFr ? "Scène" : "Scene" },
                        {
                          key: "character",
                          label: isAr ? "شخصيات" : isFr ? "Personnage" : "Character",
                        },
                        { key: "other", label: isAr ? "أخرى" : isFr ? "Autre" : "Other" },
                      ];
                      const nonZero = chipLabels.filter((c) => caps.counts[c.key] > 0);
                      if (nonZero.length === 0) return null;
                      return (
                        <div
                          style={{ display: "flex", flexWrap: "wrap", gap: 6 }}
                          data-testid="mcp-capability-chips"
                        >
                          {nonZero.map((c) => (
                            <span key={c.key} className="ych-setup-tool-chip">
                              {c.label}: {caps.counts[c.key]}
                            </span>
                          ))}
                        </div>
                      );
                    })()}

                    {activeServer.tools.length > 0 && (
                      <div className="ych-setup-form">
                        <strong style={{ fontSize: 13 }}>
                          {ui.toolsTitle(activeServer.tools.length)}
                        </strong>
                        {activeServer.tools.map((tool) => {
                          const isOn = !activeServer.disabledTools.includes(
                            tool.name,
                          );
                          return (
                            <div
                              key={tool.name}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                                paddingBlock: 7,
                                borderTop:
                                  "1px solid var(--app-separator, rgba(255,255,255,0.08))",
                              }}
                            >
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div
                                  dir="ltr"
                                  style={{
                                    fontSize: 12.5,
                                    fontWeight: 600,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {tool.name}
                                </div>
                                {tool.description && (
                                  <div
                                    dir="auto"
                                    style={{
                                      fontSize: 11.5,
                                      color: "var(--app-secondary, #9a9aa3)",
                                    }}
                                  >
                                    {tool.description}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                className="ych-btn"
                                style={{
                                  minHeight: 36,
                                  padding: "0 10px",
                                  fontSize: 12,
                                }}
                                disabled={testingTool !== null}
                                onClick={() =>
                                  void handleTestTool(activeServer, tool.name)
                                }
                              >
                                {testingTool === tool.name ? (
                                  <LoaderCircle
                                    className="loading-spinner"
                                    size={12}
                                  />
                                ) : (
                                  <Play size={11} />
                                )}
                                <span>{ui.testTool}</span>
                              </button>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={isOn}
                                className={`ych-switch${isOn ? " is-on" : ""}`}
                                onClick={() =>
                                  toggleToolEnabled(activeServer.id, tool.name)
                                }
                              >
                                <span className="ych-switch-knob" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {testMediaOutput && hasRichMcpMedia(testMediaOutput) && (
                      <div
                        style={{
                          borderRadius: 12,
                          border:
                            "1px solid var(--app-separator, rgba(255,255,255,0.1))",
                          overflow: "hidden",
                        }}
                      >
                        <McpMediaPreview output={testMediaOutput} locale={locale} />
                      </div>
                    )}

                    {testOutput && (
                      <pre
                        style={{
                          margin: 0,
                          padding: 12,
                          borderRadius: 12,
                          background: "#0b0c10",
                          color: "#a7f3d0",
                          fontSize: 11.5,
                          overflow: "auto",
                          maxHeight: 200,
                          whiteSpace: "pre-wrap",
                        }}
                        dir="ltr"
                      >
                        {testOutput}
                      </pre>
                    )}

                    <button
                      type="button"
                      className="ych-btn is-danger"
                      style={{ minHeight: 44 }}
                      onClick={() => {
                        void deleteMcpServerSecretsFromVault(activeServer.id);
                        removeServer(activeServer.id);
                        closeSetupSheet();
                      }}
                      data-testid="button-mcp-disconnect"
                    >
                      <Trash2 size={14} />
                      <span>{ui.disconnect}</span>
                    </button>
                  </>
                )}
              </div>

              {/* Sticky Footer */}
              <div className="ych-setup-footer">
                <button
                  type="button"
                  className="ych-btn is-primary"
                  style={{ flex: 1, minHeight: 46 }}
                  disabled={busy || !formUrl.trim()}
                  onClick={() => void handleConnectDiscover()}
                  data-testid="button-mcp-connect"
                >
                  {busy ? (
                    <LoaderCircle className="loading-spinner" size={16} />
                  ) : activeServer?.connected ? (
                    <RefreshCw size={15} />
                  ) : (
                    <Plus size={15} />
                  )}
                  <span>
                    {busy
                      ? ui.connecting
                      : activeServer?.connected
                        ? ui.refreshTools
                        : ui.testConnect}
                  </span>
                </button>
                {activeServer && (
                  <button
                    type="button"
                    className="ych-btn"
                    style={{ minHeight: 46 }}
                    onClick={() => {
                      upsertServer({
                        ...activeServer,
                        name: formName.trim() || activeServer.name,
                        agentRole: formAgentRole,
                        customRoleNote:
                          formCustomRoleNote.trim().slice(0, 120) || undefined,
                        transportMode: formTransport,
                        autoApproveTools: !formAskBeforeRun,
                        enabled: true,
                      });
                      setNotice(ui.savedOk);
                    }}
                    data-testid="button-mcp-save-enable"
                  >
                    <CheckCircle2 size={14} />
                    <span>{ui.saveChanges}</span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export default function ConnectorsHubModal({
  open,
  locale,
  getIdToken,
  initialPresetId,
  onClose,
}: ConnectorsHubModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const isRtl = isRtlLanguage(locale);

  return (
    <SmoothBottomSheet
      open={open}
      title={locale.startsWith("ar") ? "الموصّلات" : "Connectors"}
      dir={isRtl ? "rtl" : "ltr"}
      locale={locale}
      hideHeader
      initialHeight="tall"
      testId="connectors-hub-modal"
      onClose={onClose}
    >
      <ConnectorsHubContent
        locale={locale}
        getIdToken={getIdToken}
        initialPresetId={initialPresetId}
        onClose={onClose}
      />
    </SmoothBottomSheet>
  );
}