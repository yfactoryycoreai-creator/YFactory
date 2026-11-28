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
import "./connectors-hub.css";

type ConnectorsHubModalProps = {
  open: boolean;
  locale: string;
  getIdToken?: () => Promise<string>;
  onClose: () => void;
  onOpenCodeTab?: () => void;
};

type ViewState =
  | { kind: "home" }
  | { kind: "browse" }
  | { kind: "detail"; catalogItem?: McpCatalogItem; serverId?: string }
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
        "تُحفظ روابط وتوكنات MCP محلياً على جهازك فقط؛ يقوم خادم YFactory بتمرير طلبات JSON-RPC لحظياً دون تخزين أي مفاتيح.",
      toolsTitle: (n: number) => `الأدوات المكتشَفة (${n})`,
      testTool: "اختبار",
      connectedOk: (n: number) => `تم الاتصال بنجاح واكتشاف ${n} أداة عبر MCP!`,
      emptySearch: "لا توجد موصّلات مطابقة للبحث.",
      enabledLbl: "تفعيل هذا الموصّل في الدردشة والبرمجة",
      signInReq: "يرجى تسجيل الدخول لاختبار اتصال MCP.",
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
      "Your MCP URLs and tokens stay locally on your device. YFactory proxies JSON-RPC calls statelessly without storing any credentials.",
    toolsTitle: (n: number) => `Discovered Tools (${n})`,
    testTool: "Test",
    connectedOk: (n: number) => `Connected via MCP — discovered ${n} tool(s)!`,
    emptySearch: "No connectors match your search.",
    enabledLbl: "Enable this connector in Chat & Code",
    signInReq: "Sign in to test MCP connections.",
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
  onClose,
  embedded = false,
}: {
  locale: string;
  getIdToken?: () => Promise<string>;
  onClose?: () => void;
  embedded?: boolean;
}) {
  const isRtl = isRtlLanguage(locale);
  const isAr = locale.startsWith("ar");
  const ui = getCopy(locale);
  const {
    state,
    setSuggestionsEnabled,
    upsertServer,
    removeServer,
    toggleServerEnabled,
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
  const [busy, setBusy] = useState(false);
  const [testingTool, setTestingTool] = useState<string | null>(null);
  const [testOutput, setTestOutput] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const openDetailForCatalog = (item: McpCatalogItem) => {
    const existing = state.servers.find((s) => s.catalogId === item.id);
    setFormName(existing?.name ?? item.name);
    setFormUrl(existing?.url ?? item.defaultUrl);
    setFormToken(existing?.authToken ?? "");
    setFormHeaderName(existing?.customHeaderName ?? "");
    setFormHeaderVal(existing?.customHeaderValue ?? "");
    setError("");
    setNotice("");
    setTestOutput("");
    setView({ kind: "detail", catalogItem: item, serverId: existing?.id });
  };

  const openDetailForServer = (srv: StoredMcpServer) => {
    const catalogItem = srv.catalogId
      ? MCP_CONNECTOR_CATALOG.find((c) => c.id === srv.catalogId)
      : undefined;
    setFormName(srv.name);
    setFormUrl(srv.url);
    setFormToken(srv.authToken);
    setFormHeaderName(srv.customHeaderName ?? "");
    setFormHeaderVal(srv.customHeaderValue ?? "");
    setError("");
    setNotice("");
    setTestOutput("");
    setView({ kind: "detail", catalogItem, serverId: srv.id });
  };

  const openCustomForm = () => {
    setFormName("");
    setFormUrl("");
    setFormToken("");
    setFormHeaderName("");
    setFormHeaderVal("");
    setError("");
    setNotice("");
    setTestOutput("");
    setView({ kind: "custom" });
  };

  const activeServer: StoredMcpServer | null = useMemo(() => {
    if (view.kind !== "detail") return null;
    if (view.serverId) {
      return state.servers.find((s) => s.id === view.serverId) ?? null;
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
    if (!getIdToken) {
      setError(ui.signInReq);
      return;
    }
    const cleanUrl = formUrl.trim();
    const cleanName = formName.trim() || "MCP Server";
    if (!cleanUrl) {
      setError(isAr ? "أدخل رابط خادم MCP بصيغة HTTPS." : "Enter an HTTPS MCP server URL.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    setTestOutput("");
    try {
      const tok = await getIdToken();
      const customHeaders =
        formHeaderName.trim() && formHeaderVal.trim()
          ? { [formHeaderName.trim()]: formHeaderVal.trim() }
          : undefined;

      const discovery = await discoverMcpServerApi(tok, {
        url: cleanUrl,
        authToken: formToken.trim() || undefined,
        customHeaders,
      });

      const catItem = view.kind === "detail" ? view.catalogItem : undefined;
      const id =
        activeServer?.id ??
        (catItem ? `mcp_${catItem.id}` : `mcp_custom_${Date.now().toString(36)}`);

      const nextServer: StoredMcpServer = {
        id,
        catalogId: catItem?.id ?? activeServer?.catalogId,
        name: cleanName,
        url: cleanUrl,
        authToken: formToken.trim(),
        customHeaderName: formHeaderName.trim() || undefined,
        customHeaderValue: formHeaderVal.trim() || undefined,
        iconBg: catItem?.iconBg ?? activeServer?.iconBg ?? "#27272a",
        iconColor: catItem?.iconColor ?? activeServer?.iconColor ?? "#fde047",
        iconText:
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
      setNotice(ui.connectedOk(discovery.tools.length));
      setView({ kind: "detail", catalogItem: catItem, serverId: nextServer.id });
    } catch (err) {
      setError(
        err instanceof McpApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "MCP connection failed.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTestTool = async (srv: StoredMcpServer, toolName: string) => {
    if (!getIdToken || testingTool) return;
    setTestingTool(toolName);
    setError("");
    setTestOutput("");
    try {
      const tok = await getIdToken();
      const res = await callMcpServerToolApi(tok, {
        url: srv.url,
        authToken: srv.authToken || undefined,
        customHeaders: buildServerCustomHeaders(srv),
        toolName,
        arguments: {},
      });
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
      {!embedded && <div className="ych-grabber" aria-hidden="true" />}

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
                  placeholder={ui.mcpUrlPh}
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.currentTarget.value)}
                  data-testid="input-mcp-url"
                />
              </div>

              <div className="ych-field">
                <label htmlFor="mcp-token">{ui.tokenLbl}</label>
                <input
                  id="mcp-token"
                  className="ych-input"
                  type="password"
                  dir="ltr"
                  placeholder={
                    view.kind === "detail" && view.catalogItem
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
                    placeholder="X-API-Key"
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
                            style={{ minHeight: 30, padding: "0 9px", fontSize: 11.5 }}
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
                  onClick={() => {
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

  if (!open) return null;

  return (
    <div
      className="ych-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Connectors"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="connectors-hub-modal"
    >
      <section className="ych-sheet">
        <ConnectorsHubContent
          locale={locale}
          getIdToken={getIdToken}
          onClose={onClose}
        />
      </section>
    </div>
  );
}