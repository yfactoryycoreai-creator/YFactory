import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  LayoutGrid,
  LoaderCircle,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import { isRtlLanguage } from "@/lib/languages";
import {
  callMcpServerToolApi,
  discoverMcpServerApi,
  McpApiError,
} from "@/lib/mcpApi";
import {
  buildServerCustomHeaders,
  MCP_CONNECTOR_CATALOG,
  useMcpConnectors,
  type McpCatalogCategory,
  type McpCatalogItem,
  type StoredMcpServer,
} from "@/lib/mcpStore";
import {
  getLocalizedPresetCopy,
  getMcpPresetByCatalogId,
  getMcpPresetById,
  MCP_CONNECTOR_PRESETS,
  type McpConnectorPreset,
  type McpConnectorPresetId,
  type McpTransportHint,
} from "@/lib/mcp/mcpPresets";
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

type ViewState =
  | { kind: "home" }
  | { kind: "browse" }
  | {
      kind: "detail";
      catalogItem?: McpCatalogItem;
      preset?: McpConnectorPreset;
      serverId?: string;
    }
  | { kind: "custom" };

const CATEGORIES: ReadonlyArray<McpCatalogCategory> = [
  "all",
  "dev",
  "productivity",
  "communication",
  "media",
];

function getCopy(lang: string) {
  if (lang.startsWith("ar")) {
    return {
      titleMain: "الموصّلات",
      titleBrowse: "تصفّح الموصّلات",
      titleCustom: "خادم MCP مخصّص",
      suggTitle: "اقتراحات الموصّلات",
      suggDesc: "سيساعدك YFactory في العثور على الموصّلات الرسمية المتاحة في دليلك.",
      connectAction: "اتصال",
      browseAll: "تصفّح دليل الموصّلات",
      addCustom: "إضافة خادم MCP مخصّص",
      searchPh: "البحث في الموصّلات...",
      interactive: "تفاعلي",
      mcpUrlLbl: "رابط خادم MCP (HTTPS)",
      mcpUrlPh: "https://example.com/mcp",
      nameLbl: "اسم الموصّل",
      namePh: "مثلاً: خادم شركتي أو أداة مخصّصة",
      tokenLbl: "توكن التفويض / API Key (اختياري — يُحفظ على جهازك فقط)",
      tokenPh: "ألصق التوكن إن تطلّبه الخادم...",
      headerNameLbl: "ترويسة إضافية اختيارية (Header)",
      headerValLbl: "قيمة الترويسة",
      connectDiscover: "اتصال واكتشاف الأدوات (MCP)",
      connecting: "جارٍ الاتصال واكتشاف الأدوات...",
      refreshTools: "تحديث الأدوات",
      disconnect: "حذف الموصّل",
      getToken: "الحصول على توكن",
      privacyNote:
        "تُحفظ روابط وتوكنات MCP محلياً على جهازك فقط؛ يتصل المتصفح مباشرةً بخادم MCP عبر البروتوكول الرسمي دون أي خادم وسيط.",
      toolsTitle: (n: number) => `الأدوات المكتشَفة (${n})`,
      testTool: "اختبار",
      connectedOk: (n: number) => `تم الاتصال بنجاح واكتشاف ${n} أداة عبر MCP!`,
      emptySearch: "لا توجد موصّلات مطابقة للبحث.",
      enabledLbl: "تفعيل هذا الموصّل في الدردشة والبرمجة",
      signInReq: "يمكنك اختبار اتصال MCP مباشرةً من متصفحك.",
      categories: {
        all: "الكل",
        dev: "التطوير والبرمجة",
        productivity: "الإنتاجية والملفات",
        communication: "التواصل",
        media: "التصميم والوسائط",
      } as Record<McpCatalogCategory, string>,
    };
  }
  return {
    titleMain: "Connectors",
    titleBrowse: "Browse Connectors",
    titleCustom: "Custom MCP Server",
    suggTitle: "Connector suggestions",
    suggDesc: "YFactory will help you find official connectors available in your catalog.",
    connectAction: "Connect",
    browseAll: "Browse connector catalog",
    addCustom: "Add custom MCP server",
    searchPh: "Search connectors...",
    interactive: "Interactive",
    mcpUrlLbl: "MCP Server URL (HTTPS)",
    mcpUrlPh: "https://example.com/mcp",
    nameLbl: "Connector Name",
    namePh: "e.g. My Workspace MCP",
    tokenLbl: "Authorization Token / API Key (optional — stored on your device only)",
    tokenPh: "Paste Bearer token if required...",
    headerNameLbl: "Optional Custom Header",
    headerValLbl: "Header Value",
    connectDiscover: "Connect & Discover Tools (MCP)",
    connecting: "Connecting & discovering tools...",
    refreshTools: "Refresh Tools",
    disconnect: "Remove Connector",
    getToken: "Get Token",
    privacyNote:
      "Your MCP URLs and tokens stay locally on your device. Connections run directly from your browser to the MCP server with zero YFactory proxy.",
    toolsTitle: (n: number) => `Discovered Tools (${n})`,
    testTool: "Test",
    connectedOk: (n: number) => `Connected via MCP — discovered ${n} tool(s)!`,
    emptySearch: "No connectors match your search.",
    enabledLbl: "Enable this connector in Chat & Code",
    signInReq: "MCP connections run directly from your browser.",
    categories: {
      all: "All",
      dev: "Development",
      productivity: "Productivity",
      communication: "Communication",
      media: "Design & Media",
    } as Record<McpCatalogCategory, string>,
  };
}

export function ConnectorsHubContent({
  locale,
  getIdToken,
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
  const isAr = locale.startsWith("ar");
  const isFr = locale.startsWith("fr");
  const ui = getCopy(locale);
  const {
    state,
    setSuggestionsEnabled,
    upsertServer,
    removeServer,
    toggleServerEnabled,
    toggleServerAutoApprove,
    toggleToolEnabled,
  } = useMcpConnectors();

  const [view, setView] = useState<ViewState>({ kind: "home" });
  const [searchQ, setSearchQ] = useState("");
  const [category, setCategory] = useState<McpCatalogCategory>("all");

  const [formName, setFormName] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formToken, setFormToken] = useState("");
  const [formHeaderName, setFormHeaderName] = useState("");
  const [formHeaderVal, setFormHeaderVal] = useState("");
  const [formTransport, setFormTransport] = useState<McpTransportHint>("auto");
  const [formAskBeforeRun, setFormAskBeforeRun] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testingTool, setTestingTool] = useState<string | null>(null);
  const [testOutput, setTestOutput] = useState("");
  const [testMediaOutput, setTestMediaOutput] = useState<NormalizedMcpMediaOutput | null>(
    null,
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const openDetailForPreset = (preset: McpConnectorPreset) => {
    const existing = state.servers.find(
      (s) => s.presetId === preset.id || s.catalogId === preset.catalogId,
    );
    const localized = getLocalizedPresetCopy(preset, locale);
    setFormName(existing?.name ?? localized.name);
    setFormUrl(existing?.url ?? preset.defaultUrl);
    setFormToken(existing?.authToken ?? "");
    setFormHeaderName(existing?.customHeaderName ?? "");
    setFormHeaderVal(existing?.customHeaderValue ?? "");
    setFormTransport(existing?.transportMode ?? preset.transportHint);
    setFormAskBeforeRun(
      existing ? existing.autoApproveTools !== true && (existing.requiresApprovalByDefault ?? preset.requiresApprovalByDefault) : preset.requiresApprovalByDefault,
    );
    setError("");
    setNotice("");
    setTestOutput("");
    setTestMediaOutput(null);
    setView({ kind: "detail", preset, serverId: existing?.id });
  };

  useEffect(() => {
    if (!initialPresetId) return;
    const preset = getMcpPresetById(initialPresetId);
    if (preset) {
      openDetailForPreset(preset);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPresetId]);

  const openDetailForCatalog = (item: McpCatalogItem) => {
    const preset = getMcpPresetByCatalogId(item.id);
    if (preset) {
      openDetailForPreset(preset);
      return;
    }
    const existing = state.servers.find((s) => s.catalogId === item.id);
    setFormName(existing?.name ?? item.name);
    setFormUrl(existing?.url ?? item.defaultUrl);
    setFormToken(existing?.authToken ?? "");
    setFormHeaderName(existing?.customHeaderName ?? "");
    setFormHeaderVal(existing?.customHeaderValue ?? "");
    setFormTransport(existing?.transportMode ?? "auto");
    setFormAskBeforeRun(
      existing ? existing.autoApproveTools !== true && Boolean(existing.requiresApprovalByDefault) : false,
    );
    setError("");
    setNotice("");
    setTestOutput("");
    setTestMediaOutput(null);
    setView({ kind: "detail", catalogItem: item, serverId: existing?.id });
  };

  const openDetailForServer = (srv: StoredMcpServer) => {
    const catalogItem = srv.catalogId
      ? MCP_CONNECTOR_CATALOG.find((c) => c.id === srv.catalogId)
      : undefined;
    const preset =
      getMcpPresetById(srv.presetId) ?? getMcpPresetByCatalogId(srv.catalogId);
    setFormName(srv.name);
    setFormUrl(srv.url);
    setFormToken(srv.authToken);
    setFormHeaderName(srv.customHeaderName ?? "");
    setFormHeaderVal(srv.customHeaderValue ?? "");
    setFormTransport(srv.transportMode ?? preset?.transportHint ?? "auto");
    setFormAskBeforeRun(
      srv.autoApproveTools !== true &&
        Boolean(srv.requiresApprovalByDefault ?? preset?.requiresApprovalByDefault),
    );
    setError("");
    setNotice("");
    setTestOutput("");
    setTestMediaOutput(null);
    setView({ kind: "detail", catalogItem, preset, serverId: srv.id });
  };

  const openCustomForm = () => {
    setFormName("");
    setFormUrl("");
    setFormToken("");
    setFormHeaderName("");
    setFormHeaderVal("");
    setFormTransport("auto");
    setFormAskBeforeRun(false);
    setError("");
    setNotice("");
    setTestOutput("");
    setTestMediaOutput(null);
    setView({ kind: "custom" });
  };

  const activeServer: StoredMcpServer | null = useMemo(() => {
    if (view.kind !== "detail") return null;
    if (view.serverId) {
      return state.servers.find((s) => s.id === view.serverId) ?? null;
    }
    if (view.preset) {
      return (
        state.servers.find(
          (s) => s.presetId === view.preset!.id || s.catalogId === view.preset!.catalogId,
        ) ?? null
      );
    }
    if (view.catalogItem) {
      return state.servers.find((s) => s.catalogId === view.catalogItem!.id) ?? null;
    }
    return null;
  }, [view, state.servers]);

  const quickSuggestions = useMemo(() => {
    const savedCatalogIds = new Set(
      state.servers.map((s) => s.catalogId).filter(Boolean),
    );
    return MCP_CONNECTOR_CATALOG.filter((c) => !savedCatalogIds.has(c.id)).slice(0, 3);
  }, [state.servers]);

  const filteredCatalog = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return MCP_CONNECTOR_CATALOG.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      const hay = `${item.name} ${item.descriptionEn} ${item.descriptionAr}`.toLowerCase();
      return hay.includes(q);
    });
  }, [category, searchQ]);

  const handleConnectDiscover = async () => {
    if (busy) return;
    const cleanUrl = formUrl.trim();
    const cleanName = formName.trim() || "MCP Server";
    if (!cleanUrl) {
      setError(
        isAr
          ? "أدخل رابط خادم MCP بصيغة HTTPS."
          : isFr
            ? "Entrez une URL de serveur MCP en HTTPS."
            : "Enter an HTTPS MCP server URL.",
      );
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    setTestOutput("");
    setTestMediaOutput(null);
    try {
      const catItem = view.kind === "detail" ? view.catalogItem : undefined;
      const preset = view.kind === "detail" ? view.preset : undefined;
      const id =
        activeServer?.id ??
        (preset
          ? `mcp_${preset.catalogId}`
          : catItem
            ? `mcp_${catItem.id}`
            : `mcp_custom_${Date.now().toString(36)}`);

      // If user left password field blank on reconnect, resolve previously saved vault secret.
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

      // Encrypt any supplied credentials inside YFactory's E2EE browser vault;
      // NEVER write plaintext auth tokens or header values into localStorage.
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
          // If signed out or vault unavailable, refuse to persist plaintext secrets in localStorage.
          hasVaultSecret = false;
        }
      }

      const nextServer: StoredMcpServer = {
        id,
        catalogId: catItem?.id ?? preset?.catalogId ?? activeServer?.catalogId,
        presetId: preset?.id ?? activeServer?.presetId,
        transportMode: formTransport,
        requiresApprovalByDefault:
          preset?.requiresApprovalByDefault ?? activeServer?.requiresApprovalByDefault ?? formAskBeforeRun,
        autoApproveTools: !formAskBeforeRun,
        hasVaultSecret,
        vaultSecretKeyId,
        secretMaskedValue,
        name: cleanName,
        url: cleanUrl,
        // Plaintext secret is intentionally NOT persisted to localStorage.
        authToken: "",
        customHeaderName: formHeaderName.trim() || undefined,
        customHeaderValue: undefined,
        iconBg: preset?.iconBg ?? catItem?.iconBg ?? activeServer?.iconBg ?? "#27272a",
        iconColor:
          preset?.iconColor ?? catItem?.iconColor ?? activeServer?.iconColor ?? "#fde047",
        iconText:
          preset?.iconText ??
          catItem?.iconText ??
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
            ? `${ui.connectedOk(discovery.tools.length)} (سجّل الدخول لحفظ التوكن مشفّراً في الخزنة)`
            : `${ui.connectedOk(discovery.tools.length)} (Sign in to save auth headers encrypted in Vault)`
          : ui.connectedOk(discovery.tools.length),
      );
      setView({ kind: "detail", catalogItem: catItem, preset, serverId: nextServer.id });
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

  const headerTitle =
    view.kind === "home"
      ? ui.titleMain
      : view.kind === "browse"
        ? ui.titleBrowse
        : view.kind === "custom"
          ? ui.titleCustom
          : formName || ui.titleMain;

  const handleBack = () => {
    setError("");
    setNotice("");
    setTestOutput("");
    if (view.kind === "home") onClose?.();
    else setView({ kind: "home" });
  };

  return (
    <div className={embedded ? "ych-embed" : undefined} dir={isRtl ? "rtl" : "ltr"}>


      <header className="ych-topbar">
        <button
          type="button"
          className="ych-icon-btn"
          onClick={handleBack}
          aria-label="Back"
          style={{
            visibility: embedded && view.kind === "home" ? "hidden" : "visible",
          }}
          data-testid="button-connectors-back"
        >
          <ArrowLeft size={20} style={{ transform: isRtl ? "scaleX(-1)" : undefined }} />
        </button>

        <h2>{headerTitle}</h2>

        {view.kind === "home" ? (
          <button
            type="button"
            className="ych-icon-btn"
            onClick={() => setView({ kind: "browse" })}
            aria-label={ui.titleBrowse}
            title={ui.titleBrowse}
            data-testid="button-connectors-browse"
          >
            <Plus size={21} />
          </button>
        ) : view.kind === "browse" ? (
          <button
            type="button"
            className="ych-icon-btn"
            onClick={openCustomForm}
            aria-label={ui.addCustom}
            title={ui.addCustom}
            data-testid="button-connectors-add-custom"
          >
            <Plus size={21} />
          </button>
        ) : (
          <span />
        )}
      </header>

      <div className="ych-body">
        {error && (
          <div className="ych-alert" role="alert">
            <AlertCircle size={14} style={{ verticalAlign: "middle", marginInlineEnd: 6 }} />
            {error}
          </div>
        )}
        {notice && (
          <div className="ych-ok" role="status">
            <CheckCircle2 size={14} style={{ verticalAlign: "middle", marginInlineEnd: 6 }} />
            {notice}
          </div>
        )}

        {view.kind === "home" && (
          <>
            <section
              aria-label={
                isAr
                  ? "قوالب الموصّلات السريعة"
                  : isFr
                    ? "Modèles rapides de connecteurs"
                    : "Quick Connector Presets"
              }
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                marginBottom: 4,
              }}
              data-testid="mcp-quick-presets-strip"
            >
              <strong style={{ fontSize: 12.5, color: "#a1a1aa", paddingInline: 2 }}>
                {isAr
                  ? "إعداد سريع بنقرة واحدة (Remote MCP)"
                  : isFr
                    ? "Configuration rapide MCP distant"
                    : "Quick Connector Presets"}
              </strong>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
                  gap: 8,
                }}
              >
                {MCP_CONNECTOR_PRESETS.map((preset) => {
                  const localized = getLocalizedPresetCopy(preset, locale);
                  const linked = state.servers.find(
                    (s) => s.presetId === preset.id || s.catalogId === preset.catalogId,
                  );
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => openDetailForPreset(preset)}
                      data-testid={`mcp-preset-${preset.id}`}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        gap: 6,
                        padding: "10px 11px",
                        minHeight: 74,
                        borderRadius: 12,
                        border: preset.featured
                          ? "1px solid rgba(96, 165, 250, 0.38)"
                          : "1px solid rgba(255, 255, 255, 0.1)",
                        background: preset.featured ? "#1a2029" : "#1B1B1A",
                        color: "#f4f4f5",
                        textAlign: "start",
                        cursor: "pointer",
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          width: "100%",
                          minWidth: 0,
                        }}
                      >
                        <span
                          className="ych-app-icon"
                          style={{
                            background: preset.iconBg,
                            color: preset.iconColor,
                            width: 30,
                            height: 30,
                            fontSize: 11,
                            flexShrink: 0,
                          }}
                        >
                          {preset.iconText}
                        </span>
                        <span
                          style={{
                            fontSize: 12.5,
                            fontWeight: 650,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            flex: 1,
                            minWidth: 0,
                          }}
                        >
                          {localized.name}
                        </span>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          width: "100%",
                          gap: 6,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 10.5,
                            padding: "2px 7px",
                            borderRadius: 999,
                            border: preset.experimental
                              ? "1px solid rgba(234, 179, 46, 0.4)"
                              : "1px solid rgba(255, 255, 255, 0.14)",
                            color: preset.experimental ? "#fde68a" : "#d4d4d8",
                            background: preset.experimental
                              ? "rgba(234, 179, 46, 0.1)"
                              : "rgba(255, 255, 255, 0.04)",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {localized.badge}
                        </span>
                        {linked?.connected && (
                          <span
                            style={{
                              fontSize: 11,
                              color: "#86efac",
                              fontWeight: 600,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {Math.max(0, linked.tools.length - linked.disabledTools.length)}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="ych-toggle-card">
              <span className="ych-toggle-icon" aria-hidden="true">
                <LayoutGrid size={21} />
              </span>
              <div className="ych-toggle-copy">
                <strong>{ui.suggTitle}</strong>
                <p>{ui.suggDesc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.suggestionsEnabled}
                className={`ych-switch${state.suggestionsEnabled ? " is-on" : ""}`}
                onClick={() => setSuggestionsEnabled(!state.suggestionsEnabled)}
                data-testid="switch-connector-suggestions"
              >
                <span className="ych-switch-knob" />
              </button>
            </div>

            <div className="ych-group">
              {state.servers.map((srv) => {
                const activeTools = Math.max(
                  0,
                  srv.tools.length - srv.disabledTools.length,
                );
                return (
                  <button
                    key={srv.id}
                    type="button"
                    className="ych-row-item"
                    onClick={() => openDetailForServer(srv)}
                    data-testid={`connector-row-${srv.id}`}
                  >
                    <span
                      className="ych-app-icon"
                      style={{ background: srv.iconBg, color: srv.iconColor }}
                    >
                      {srv.iconText}
                    </span>
                    <div className="ych-row-main">
                      <span className="ych-row-title-line">
                        <span className="ych-row-title">{srv.name}</span>
                        {srv.verified && (
                          <BadgeCheck size={14} color="#a1a1aa" aria-hidden="true" />
                        )}
                      </span>
                    </div>
                    {srv.connected ? (
                      <span className="ych-count-pill">{activeTools}</span>
                    ) : (
                      <span className="ych-connect-action">
                        <span>{ui.connectAction}</span>
                        <ExternalLink size={14} />
                      </span>
                    )}
                  </button>
                );
              })}

              {quickSuggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="ych-row-item"
                  onClick={() => openDetailForCatalog(item)}
                  data-testid={`connector-quick-${item.id}`}
                >
                  <span
                    className="ych-app-icon"
                    style={{ background: item.iconBg, color: item.iconColor }}
                  >
                    {item.iconText}
                  </span>
                  <div className="ych-row-main">
                    <span className="ych-row-title">{item.name}</span>
                  </div>
                  <span className="ych-connect-action">
                    <span>{ui.connectAction}</span>
                    <ExternalLink size={14} />
                  </span>
                </button>
              ))}
            </div>

            <div className="ych-row">
              <button
                type="button"
                className="ych-btn is-primary"
                style={{ flex: 1 }}
                onClick={() => setView({ kind: "browse" })}
                data-testid="button-open-catalog"
              >
                <Search size={15} />
                <span>{ui.browseAll}</span>
              </button>
              <button
                type="button"
                className="ych-btn"
                onClick={openCustomForm}
                data-testid="button-open-custom-mcp"
              >
                <Plus size={15} />
                <span>{ui.addCustom}</span>
              </button>
            </div>
          </>
        )}

        {view.kind === "browse" && (
          <>
            <label className="ych-search-box">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                dir="auto"
                placeholder={ui.searchPh}
                value={searchQ}
                onChange={(e) => setSearchQ(e.currentTarget.value)}
                data-testid="input-search-connectors"
              />
            </label>

            <nav className="ych-cat-strip" role="tablist">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={category === cat}
                  className={`ych-cat-pill${category === cat ? " is-active" : ""}`}
                  onClick={() => setCategory(cat)}
                >
                  {ui.categories[cat]}
                </button>
              ))}
            </nav>

            {filteredCatalog.length === 0 ? (
              <div className="ych-note" style={{ textAlign: "center", padding: 20 }}>
                {ui.emptySearch}
              </div>
            ) : (
              <div className="ych-group">
                {filteredCatalog.map((item) => {
                  const linked = state.servers.find((s) => s.catalogId === item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="ych-row-item"
                      onClick={() => openDetailForCatalog(item)}
                      data-testid={`catalog-item-${item.id}`}
                    >
                      <span
                        className="ych-app-icon"
                        style={{ background: item.iconBg, color: item.iconColor }}
                      >
                        {item.iconText}
                      </span>
                      <div className="ych-row-main">
                        <span className="ych-row-title-line">
                          <span className="ych-row-title">{item.name}</span>
                          {item.verified && (
                            <BadgeCheck size={14} color="#a1a1aa" aria-hidden="true" />
                          )}
                          {item.interactive && (
                            <span className="ych-tag">{ui.interactive}</span>
                          )}
                        </span>
                        <span className="ych-row-desc">
                          {isAr ? item.descriptionAr : item.descriptionEn}
                        </span>
                      </div>
                      {linked?.connected ? (
                        <span className="ych-count-pill">
                          {Math.max(0, linked.tools.length - linked.disabledTools.length)}
                        </span>
                      ) : (
                        <ChevronRight
                          size={17}
                          color="#71717a"
                          style={{ transform: isRtl ? "scaleX(-1)" : undefined }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {(view.kind === "detail" || view.kind === "custom") && (
          <>
            {view.kind === "detail" && view.preset && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 12,
                  border: view.preset.experimental
                    ? "1px solid rgba(234, 179, 46, 0.35)"
                    : "1px solid rgba(255, 255, 255, 0.12)",
                  background: view.preset.experimental
                    ? "rgba(234, 179, 46, 0.08)"
                    : "#1B1B1A",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  fontSize: 12,
                  lineHeight: 1.45,
                }}
                data-testid="mcp-preset-banner"
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 13 }}>
                    {getLocalizedPresetCopy(view.preset, locale).name}
                  </strong>
                  <span
                    style={{
                      fontSize: 10.5,
                      padding: "2px 8px",
                      borderRadius: 999,
                      border: view.preset.experimental
                        ? "1px solid rgba(234, 179, 46, 0.45)"
                        : "1px solid rgba(255, 255, 255, 0.16)",
                      color: view.preset.experimental ? "#fde68a" : "#d4d4d8",
                    }}
                  >
                    {getLocalizedPresetCopy(view.preset, locale).badge}
                  </span>
                </div>
                <span style={{ color: "#d4d4d8" }}>
                  {getLocalizedPresetCopy(view.preset, locale).note ??
                    getLocalizedPresetCopy(view.preset, locale).description}
                </span>
              </div>
            )}

            <div className="ych-note">
              <ShieldCheck size={14} style={{ verticalAlign: "middle", marginInlineEnd: 6 }} />
              {ui.privacyNote}
            </div>

            <div className="ych-form-card">
              <div className="ych-field">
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

              <div className="ych-field">
                <label htmlFor="mcp-url">{ui.mcpUrlLbl}</label>
                <input
                  id="mcp-url"
                  className="ych-input"
                  type="url"
                  dir="ltr"
                  placeholder={
                    view.kind === "detail" && view.preset
                      ? view.preset.placeholderUrl
                      : ui.mcpUrlPh
                  }
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.currentTarget.value)}
                  data-testid="input-mcp-url"
                />
              </div>

              <div className="ych-field">
                <label htmlFor="mcp-transport">
                  {isAr ? "بروتوكول النقل (Transport)" : isFr ? "Transport" : "Transport"}
                </label>
                <select
                  id="mcp-transport"
                  className="ych-input"
                  dir="ltr"
                  style={{ minHeight: 40 }}
                  value={formTransport}
                  onChange={(e) => setFormTransport(e.currentTarget.value as McpTransportHint)}
                  data-testid="select-mcp-transport"
                >
                  <option value="auto">Auto (Streamable HTTP → SSE)</option>
                  <option value="streamable-http">Streamable HTTP</option>
                  <option value="sse">SSE</option>
                </select>
              </div>

              <div className="ych-field">
                <label htmlFor="mcp-token">{ui.tokenLbl}</label>
                <input
                  id="mcp-token"
                  className="ych-input"
                  type="password"
                  dir="ltr"
                  placeholder={
                    activeServer?.hasVaultSecret
                      ? isAr
                        ? `محفوظ مشفّراً في الخزنة (${activeServer.secretMaskedValue ?? "•••"})`
                        : `Saved encrypted in Vault (${activeServer.secretMaskedValue ?? "•••"})`
                      : view.kind === "detail" && view.preset
                        ? getLocalizedPresetCopy(view.preset, locale).authHint
                        : view.kind === "detail" && view.catalogItem
                          ? isAr
                            ? view.catalogItem.tokenHintAr
                            : view.catalogItem.tokenHintEn
                          : ui.tokenPh
                  }
                  value={formToken}
                  onChange={(e) => setFormToken(e.currentTarget.value)}
                  data-testid="input-mcp-token"
                />
              </div>

              <div className="ych-row">
                <div className="ych-field" style={{ flex: 1, minWidth: 130 }}>
                  <label htmlFor="mcp-hname">{ui.headerNameLbl}</label>
                  <input
                    id="mcp-hname"
                    className="ych-input"
                    dir="ltr"
                    placeholder={
                      view.kind === "detail" && view.preset?.headerPlaceholder
                        ? view.preset.headerPlaceholder
                        : "X-API-Key"
                    }
                    value={formHeaderName}
                    onChange={(e) => setFormHeaderName(e.currentTarget.value)}
                  />
                </div>
                <div className="ych-field" style={{ flex: 1, minWidth: 130 }}>
                  <label htmlFor="mcp-hval">{ui.headerValLbl}</label>
                  <input
                    id="mcp-hval"
                    className="ych-input"
                    type="password"
                    dir="ltr"
                    placeholder="..."
                    value={formHeaderVal}
                    onChange={(e) => setFormHeaderVal(e.currentTarget.value)}
                  />
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "6px 2px",
                  minHeight: 40,
                }}
              >
                <span style={{ fontSize: 12.5, color: "#d4d4d8" }}>
                  {isAr
                    ? "السؤال قبل تشغيل أدوات التوليد"
                    : isFr
                      ? "Demander avant d'exécuter les outils de génération"
                      : "Ask before running generation tools"}
                </span>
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

              <div className="ych-row">
                <button
                  type="button"
                  className="ych-btn is-primary"
                  style={{ flex: 1 }}
                  disabled={busy || !formUrl.trim()}
                  onClick={() => void handleConnectDiscover()}
                  data-testid="button-mcp-connect"
                >
                  {busy ? (
                    <LoaderCircle className="loading-spinner" size={15} />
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
                        : ui.connectDiscover}
                  </span>
                </button>

                {view.kind === "detail" && view.catalogItem?.docsUrl && (
                  <a
                    className="ych-btn"
                    href={view.catalogItem.docsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>{ui.getToken}</span>
                    <ExternalLink size={13} />
                  </a>
                )}
              </div>
            </div>

            {activeServer && (
              <>
                <div className="ych-toggle-card">
                  <div className="ych-toggle-copy">
                    <strong>{ui.enabledLbl}</strong>
                    {activeServer.serverName && (
                      <p dir="ltr">
                        {activeServer.serverName} · MCP {activeServer.protocolVersion || "2025"}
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

                {activeServer.tools.length > 0 && (() => {
                  const caps = categorizeGoogleFlowTools(activeServer.tools);
                  const chipLabels: Array<{ key: keyof typeof caps.counts; label: string }> = [
                    { key: "video", label: isAr ? "فيديو" : isFr ? "Vidéo" : "Video" },
                    { key: "image", label: isAr ? "صور" : isFr ? "Image" : "Image" },
                    { key: "scene", label: isAr ? "مشاهد" : isFr ? "Scène" : "Scene" },
                    { key: "character", label: isAr ? "شخصيات" : isFr ? "Personnage" : "Character" },
                    { key: "other", label: isAr ? "أخرى" : isFr ? "Autre" : "Other" },
                  ];
                  return (
                    <div
                      style={{ display: "flex", flexWrap: "wrap", gap: 6 }}
                      data-testid="mcp-capability-chips"
                    >
                      {chipLabels
                        .filter((c) => caps.counts[c.key] > 0)
                        .map((c) => (
                          <span
                            key={c.key}
                            style={{
                              fontSize: 11.5,
                              padding: "4px 9px",
                              borderRadius: 999,
                              border: "1px solid rgba(255, 255, 255, 0.14)",
                              background: "#1B1B1A",
                              color: "#e4e4e7",
                            }}
                          >
                            {c.label}: {caps.counts[c.key]}
                          </span>
                        ))}
                    </div>
                  );
                })()}

                {activeServer.tools.length > 0 && (
                  <div className="ych-group">
                    <div
                      className="ych-row-item"
                      style={{ cursor: "default", paddingBlock: 10 }}
                    >
                      <strong style={{ fontSize: 13, color: "#d4d4d8" }}>
                        {ui.toolsTitle(activeServer.tools.length)}
                      </strong>
                    </div>
                    {activeServer.tools.map((tool) => {
                      const isOn = !activeServer.disabledTools.includes(tool.name);
                      return (
                        <div
                          key={tool.name}
                          className="ych-row-item"
                          style={{ cursor: "default" }}
                        >
                          <div className="ych-row-main">
                            <span className="ych-row-title" dir="ltr">
                              {tool.name}
                            </span>
                            {tool.description && (
                              <span className="ych-row-desc" dir="auto">
                                {tool.description}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="ych-btn"
                            style={{ minHeight: 40, padding: "0 11px", fontSize: 12 }}
                            disabled={testingTool !== null}
                            onClick={() => void handleTestTool(activeServer, tool.name)}
                          >
                            {testingTool === tool.name ? (
                              <LoaderCircle className="loading-spinner" size={12} />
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
                            onClick={() => toggleToolEnabled(activeServer.id, tool.name)}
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
                      border: "1px solid rgba(255, 255, 255, 0.1)",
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
                  style={{ minHeight: 42 }}
                  onClick={() => {
                    void deleteMcpServerSecretsFromVault(activeServer.id);
                    removeServer(activeServer.id);
                    setView({ kind: "home" });
                  }}
                >
                  <Trash2 size={14} />
                  <span>{ui.disconnect}</span>
                </button>
              </>
            )}
          </>
        )}
      </div>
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