import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  LoaderCircle,
  Play,
  Plus,
  Puzzle,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import AppSelect from "@/components/app-select";
import ChatMarkdown from "@/components/chat-markdown";
import { ConnectorsHubContent } from "@/components/connectors-hub-modal";
import {
  fetchCodeAgentModelsApi,
  runCodeAgentTurnApi,
  type CodeAgentMode,
  type CodeAgentModelOption,
  type CodeAgentToolCall,
} from "@/lib/codeAgentApi";
import {
  callMcpServerToolApi,
  createMcpTokenApi,
  listMcpTokensApi,
  revokeMcpTokenApi,
  type McpAccessTokenSummary,
} from "@/lib/mcpApi";
import {
  buildServerCustomHeaders,
  getActiveMcpToolDescriptors,
  getServerById,
  useMcpConnectors,
} from "@/lib/mcpStore";
import { isRtlLanguage } from "@/lib/languages";
import "./code-agent-workspace.css";

type CodeAgentWorkspaceProps = {
  locale: string;
  getIdToken?: () => Promise<string>;
  onOpenProviderCenter: (providerId?: string) => void;
  onOpenChat: () => void;
  onOpenConnectors?: () => void;
};

type CodeSubTab = "agent" | "connectors" | "mcp_server";

type FeedItem = {
  id: string;
  kind: "user" | "assistant" | "tool";
  text: string;
  modelName?: string;
};

const MAX_AGENT_STEPS = 8;

function getCopy(lang: string) {
  if (lang.startsWith("ar")) {
    return {
      tabAgent: "YFactory Code",
      tabConnectors: "الموصّلات",
      tabMcpServer: "خادم MCP",
      heroTitle: "YFactory Code",
      heroSub:
        "مساحة برمجة ذكية متصلة مباشرةً بنماذجك ومهاراتك وموصّلات MCP الرسمية لتنفيذ المهام البرمجية والتحليل والتخطيط بأمان.",
      modelLbl: "نموذج البرمجة",
      noModels: "فعّل نموذجاً من مركز المزودين أولاً",
      openProviders: "مركز المزودين",
      modeAgent: "وضع التنفيذ",
      modePlan: "وضع التخطيط",
      activeToolsBadge: (n: number) => `${n} أداة MCP متصلة`,
      noToolsBadge: "اربط موصّل MCP من تبويب الموصّلات",
      promptPh: "اكتب مهمتك البرمجية أو اطلب تنفيذ عملية عبر موصّلات MCP المتصلة...",
      send: "إرسال",
      thinking: "جارٍ التحليل والتنفيذ...",
      clearSession: "جلسة جديدة",
      approveTool: "موافقة وتنفيذ الأداة",
      rejectTool: "رفض",
      srvTitle: "خادم YFactory MCP الرسمي",
      srvSub:
        "استخدم رابط MCP ومفتاح الوصول الشخصي لربط حسابك في YFactory (النماذج، المهارات، والوكيل) مع أي عميل يدعم معيار MCP.",
      endpointLbl: "رابط الخادم (Streamable HTTP MCP):",
      newKeyLabelPh: "اسم المفتاح (مثلاً: مساحة العمل الرئيسية)",
      createKeyBtn: "إنشاء مفتاح وصول MCP",
      creatingKey: "جارٍ الإنشاء...",
      copyKeyWarn: "انسخ هذا المفتاح الآن — لن يُعرض كاملاً مرة أخرى:",
      configJsonLbl: "إعداد MCP القياسي (JSON):",
      activeKeysTitle: "مفاتيح الوصول النشطة",
      noKeys: "لم تُنشئ أي مفتاح MCP بعد.",
      revoke: "إلغاء",
      copied: "تم النسخ!",
    };
  }
  return {
    tabAgent: "YFactory Code",
    tabConnectors: "Connectors",
    tabMcpServer: "MCP Server",
    heroTitle: "YFactory Code",
    heroSub:
      "Smart engineering workspace connected to your Provider Center models, active Skills, and official MCP connectors.",
    modelLbl: "Coding Model",
    noModels: "Enable a model in Provider Center first",
    openProviders: "Provider Center",
    modeAgent: "Agent Mode",
    modePlan: "Plan Mode",
    activeToolsBadge: (n: number) => `${n} MCP tool(s) active`,
    noToolsBadge: "Connect an MCP server in Connectors",
    promptPh: "Describe your engineering task or ask YFactory Code to use your connected MCP tools...",
    send: "Run",
    thinking: "Thinking...",
    clearSession: "New Session",
    approveTool: "Approve & Run Tool",
    rejectTool: "Reject",
    srvTitle: "Official YFactory MCP Server",
    srvSub:
      "Use your standard MCP endpoint and personal access key to connect YFactory models, Skills, and tools with any MCP-compatible client.",
    endpointLbl: "Server Endpoint (Streamable HTTP MCP):",
    newKeyLabelPh: "Key label (e.g. Main Workspace)",
    createKeyBtn: "Create MCP Access Key",
    creatingKey: "Creating...",
    copyKeyWarn: "Copy this key now — it will not be shown in full again:",
    configJsonLbl: "Standard MCP Config (JSON):",
    activeKeysTitle: "Active Access Keys",
    noKeys: "No MCP access keys created yet.",
    revoke: "Revoke",
    copied: "Copied!",
  };
}

export default function CodeAgentWorkspace({
  locale,
  getIdToken,
  onOpenProviderCenter,
}: CodeAgentWorkspaceProps) {
  const isRtl = isRtlLanguage(locale);
  const ui = getCopy(locale);
  const { connectedCount, activeToolCount } = useMcpConnectors();

  const [subTab, setSubTab] = useState<CodeSubTab>("agent");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [models, setModels] = useState<CodeAgentModelOption[]>([]);
  const [selectedModelKey, setSelectedModelKey] = useState("");

  const [mode, setMode] = useState<CodeAgentMode>("agent");
  const [draft, setDraft] = useState("");
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [running, setRunning] = useState(false);
  const [pendingMcpCall, setPendingMcpCall] = useState<CodeAgentToolCall | null>(null);
  const [execBusy, setExecBusy] = useState(false);

  const [tokens, setTokens] = useState<McpAccessTokenSummary[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(false);
  const [keyLabel, setKeyLabel] = useState("");
  const [creatingKey, setCreatingKey] = useState(false);
  const [freshToken, setFreshToken] = useState<string | null>(null);

  const historyRef = useRef<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const originUrl =
    typeof window !== "undefined" ? window.location.origin : "https://your-yfactory-url";
  const mcpEndpointUrl = `${originUrl}/api/mcp`;

  const mcpConfigJson = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            yfactory: {
              url: mcpEndpointUrl,
              headers: {
                Authorization: `Bearer ${freshToken || "YOUR_YFACTORY_MCP_KEY"}`,
              },
            },
          },
        },
        null,
        2,
      ),
    [mcpEndpointUrl, freshToken],
  );

  const copyText = async (txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setNotice(ui.copied);
      window.setTimeout(() => setNotice(""), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const loadData = useCallback(async () => {
    if (!getIdToken) return;
    setLoadingTokens(true);
    try {
      const tok = await getIdToken();
      const [modList, tokList] = await Promise.all([
        fetchCodeAgentModelsApi(tok).catch(() => [] as CodeAgentModelOption[]),
        listMcpTokensApi(tok).catch(() => [] as McpAccessTokenSummary[]),
      ]);
      setModels(modList);
      setTokens(tokList);
      if (modList.length > 0 && !selectedModelKey) {
        const first = modList[0]!;
        setSelectedModelKey(`${first.provider}|${first.keyId}|${first.modelName}`);
      }
    } finally {
      setLoadingTokens(false);
    }
  }, [getIdToken, selectedModelKey]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [feed.length, pendingMcpCall]);

  const modelSelection = useMemo(() => {
    const [provider, keyId, ...rest] = selectedModelKey.split("|");
    const modelName = rest.join("|");
    if (!provider || !keyId || !modelName) return undefined;
    return { provider, keyId, modelName };
  }, [selectedModelKey]);

  const pushFeed = (kind: FeedItem["kind"], text: string, modelName?: string) => {
    setFeed((prev) => [
      ...prev,
      { id: `cf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, kind, text, modelName },
    ]);
  };

  const runAgentLoop = async (initialPrompt?: string) => {
    if (!getIdToken || running) return;
    setError("");
    setRunning(true);

    if (initialPrompt) {
      historyRef.current.push({ role: "user", content: initialPrompt });
      pushFeed("user", initialPrompt);
    }

    const activeMcpTools = getActiveMcpToolDescriptors();

    try {
      const idToken = await getIdToken();
      for (let step = 0; step < MAX_AGENT_STEPS; step += 1) {
        const turn = await runCodeAgentTurnApi(idToken, {
          messages: historyRef.current.slice(-22),
          workspace: {
            name: "YFactory Code",
            os: "Web / MCP",
            shell: "mcp-tools-only (use mcp_call for connected MCP servers; local fs tools unavailable in web)",
          },
          mode,
          modelSelection,
          mcpTools: activeMcpTools,
          locale,
        });

        if (turn.assistantMessage) {
          pushFeed("assistant", turn.assistantMessage, turn.modelUsed.modelName);
        }

        historyRef.current.push({
          role: "assistant",
          content: JSON.stringify({
            assistantMessage: turn.assistantMessage,
            toolCalls: turn.toolCalls.map((t) => ({ tool: t.tool, args: t.args })),
            done: turn.done,
          }),
        });

        if (turn.done || turn.toolCalls.length === 0) {
          return;
        }

        const firstMcp = turn.toolCalls.find((c) => c.tool === "mcp_call");
        if (firstMcp) {
          setPendingMcpCall(firstMcp);
          return;
        }

        historyRef.current.push({
          role: "user",
          content:
            "Local filesystem/shell tools are unavailable in this web view. Use connected mcp_call tools if available, or answer directly with complete code/instructions and set done=true.",
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "YFactory Code turn failed.");
    } finally {
      setRunning(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || running || pendingMcpCall) return;
    setDraft("");
    void runAgentLoop(text);
  };

  const handleApproveMcpCall = async () => {
    if (!pendingMcpCall || !getIdToken || execBusy) return;
    const args = pendingMcpCall.args;
    const serverId = String(args.serverId ?? "").trim();
    const toolName = String(args.toolName ?? "").trim();
    const toolArgs =
      args.arguments && typeof args.arguments === "object" && !Array.isArray(args.arguments)
        ? (args.arguments as Record<string, unknown>)
        : {};

    const srv = getServerById(serverId);
    if (!srv) {
      setError(`MCP server "${serverId}" is no longer connected.`);
      setPendingMcpCall(null);
      return;
    }

    setExecBusy(true);
    setError("");
    try {
      const tok = await getIdToken();
      const result = await callMcpServerToolApi(tok, {
        url: srv.url,
        authToken: srv.authToken || undefined,
        customHeaders: buildServerCustomHeaders(srv),
        toolName,
        arguments: toolArgs,
      });

      pushFeed(
        "tool",
        `✓ ${srv.name} / ${toolName}: ${result.contentText.slice(0, 260)}`,
      );
      setPendingMcpCall(null);
      historyRef.current.push({
        role: "user",
        content: `TOOL RESULT [mcp_call ${srv.name}/${toolName}]${result.isError ? " (ERROR)" : ""}:\n${result.contentText.slice(0, 8000)}\n\nContinue toward the user's goal.`,
      });
      await runAgentLoop();
    } catch (err) {
      setError(err instanceof Error ? err.message : "MCP tool call failed.");
    } finally {
      setExecBusy(false);
    }
  };

  const handleRejectMcpCall = () => {
    if (!pendingMcpCall) return;
    const tName = String(pendingMcpCall.args.toolName ?? "mcp_call");
    setPendingMcpCall(null);
    pushFeed("tool", `✕ Rejected ${tName}`);
    historyRef.current.push({
      role: "user",
      content: `User rejected MCP tool "${tName}". Ask how they want to proceed or provide an alternative.`,
    });
    void runAgentLoop();
  };

  const handleCreateMcpKey = async () => {
    if (!getIdToken || creatingKey) return;
    setCreatingKey(true);
    setError("");
    try {
      const tok = await getIdToken();
      const res = await createMcpTokenApi(tok, keyLabel.trim() || "MCP Key");
      setFreshToken(res.token);
      setTokens((prev) => [res.summary, ...prev]);
      setKeyLabel("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create MCP key.");
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeMcpKey = async (id: string) => {
    if (!getIdToken) return;
    try {
      const tok = await getIdToken();
      await revokeMcpTokenApi(tok, id);
      setTokens((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke key.");
    }
  };

  return (
    <section
      className="ycw-root"
      dir={isRtl ? "rtl" : "ltr"}
      data-testid="code-agent-workspace"
    >
      <nav className="ycw-subnav" role="tablist">
        {(
          [
            ["agent", ui.tabAgent, <Sparkles size={14} key="ag" />],
            [
              "connectors",
              `${ui.tabConnectors}${connectedCount > 0 ? ` (${connectedCount})` : ""}`,
              <Puzzle size={14} key="conn" />,
            ],
            ["mcp_server", ui.tabMcpServer, <Server size={14} key="srv" />],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subTab === id}
            className={`ycw-subtab${subTab === id ? " is-active" : ""}`}
            onClick={() => setSubTab(id)}
            data-testid={`code-subtab-${id}`}
          >
            {icon}
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {notice && (
        <div className="ysh-ok" role="status">
          <CheckCircle2 size={14} style={{ verticalAlign: "middle", marginInlineEnd: 6 }} />
          {notice}
        </div>
      )}
      {error && (
        <div className="ysh-alert" role="alert">
          <AlertCircle size={14} style={{ verticalAlign: "middle", marginInlineEnd: 6 }} />
          {error}
        </div>
      )}

      {subTab === "agent" && (
        <div className="ycw-panel is-hero">
          <div className="ycw-head-row">
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>{ui.heroTitle}</h2>
              <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--app-secondary)" }}>
                {ui.heroSub}
              </p>
            </div>
            <div className="ych-row">
              {feed.length > 0 && (
                <button
                  type="button"
                  className="ych-btn"
                  onClick={() => {
                    setFeed([]);
                    historyRef.current = [];
                    setPendingMcpCall(null);
                  }}
                >
                  <span>{ui.clearSession}</span>
                </button>
              )}
              <button
                type="button"
                className="ych-btn"
                onClick={() => onOpenProviderCenter()}
              >
                <KeyRound size={14} />
                <span>{ui.openProviders}</span>
              </button>
            </div>
          </div>

          <div className="ycw-grid-2">
            <div className="ycw-field">
              <label>{ui.modelLbl}</label>
              <AppSelect
                title={ui.modelLbl}
                value={selectedModelKey}
                placeholder={ui.noModels}
                searchable={models.length >= 5}
                disabled={models.length === 0}
                dir={isRtl ? "rtl" : "ltr"}
                valueDir="ltr"
                options={models.map((m) => ({
                  value: `${m.provider}|${m.keyId}|${m.modelName}`,
                  label: m.modelName,
                  subtitle: m.providerName,
                  badge: m.recommendedForCode ? "★ Code" : m.providerName,
                }))}
                onChange={setSelectedModelKey}
              />
            </div>

            <div className="ycw-field">
              <label>{ui.tabConnectors}</label>
              <button
                type="button"
                className="ych-btn"
                style={{ justifyContent: "space-between", width: "100%" }}
                onClick={() => setSubTab("connectors")}
              >
                <span className="ych-row">
                  <Puzzle size={14} />
                  <span>
                    {activeToolCount > 0
                      ? ui.activeToolsBadge(activeToolCount)
                      : ui.noToolsBadge}
                  </span>
                </span>
                {activeToolCount > 0 && (
                  <span className="ych-count-pill">{activeToolCount}</span>
                )}
              </button>
            </div>
          </div>

          <div className="ych-row">
            <button
              type="button"
              className={`ych-btn${mode === "agent" ? " is-primary" : ""}`}
              onClick={() => setMode("agent")}
            >
              <Play size={13} />
              <span>{ui.modeAgent}</span>
            </button>
            <button
              type="button"
              className={`ych-btn${mode === "plan" ? " is-primary" : ""}`}
              onClick={() => setMode("plan")}
            >
              <ShieldCheck size={13} />
              <span>{ui.modePlan}</span>
            </button>
          </div>

          {feed.length > 0 && (
            <div className="ycw-thread" aria-live="polite">
              {feed.map((item) => (
                <div key={item.id} className={`ycw-msg is-${item.kind}`}>
                  {item.kind === "assistant" ? (
                    <>
                      {item.modelName && (
                        <small style={{ color: "var(--app-accent-text)" }} dir="ltr">
                          YFactory Code · {item.modelName}
                        </small>
                      )}
                      <ChatMarkdown
                        content={item.text}
                        copyLabel="Copy"
                        copiedLabel="Copied"
                      />
                    </>
                  ) : (
                    <span dir="auto">{item.text}</span>
                  )}
                </div>
              ))}
              {running && (
                <div className="ycw-msg is-tool">
                  <LoaderCircle
                    className="loading-spinner"
                    size={13}
                    style={{ verticalAlign: "middle", marginInlineEnd: 6 }}
                  />
                  {ui.thinking}
                </div>
              )}
              <div ref={threadEndRef} />
            </div>
          )}

          {pendingMcpCall && (
            <div className="ycw-diff-card" data-testid="code-mcp-approval">
              <div className="ycw-head-row">
                <strong style={{ color: "#fde047", fontSize: 13 }} dir="ltr">
                  MCP Tool: {String(pendingMcpCall.args.toolName ?? "")}
                </strong>
                <span className="ych-tag">{pendingMcpCall.reason}</span>
              </div>
              <pre className="ycw-diff-pre" dir="ltr">
                {JSON.stringify(pendingMcpCall.args.arguments ?? {}, null, 2)}
              </pre>
              <div className="ych-row">
                <button
                  type="button"
                  className="ych-btn is-primary"
                  disabled={execBusy}
                  onClick={() => void handleApproveMcpCall()}
                >
                  {execBusy ? (
                    <LoaderCircle className="loading-spinner" size={14} />
                  ) : (
                    <Check size={14} />
                  )}
                  <span>{ui.approveTool}</span>
                </button>
                <button
                  type="button"
                  className="ych-btn is-danger"
                  disabled={execBusy}
                  onClick={handleRejectMcpCall}
                >
                  <X size={14} />
                  <span>{ui.rejectTool}</span>
                </button>
              </div>
            </div>
          )}

          <form className="ycw-composer" onSubmit={handleSubmit}>
            <textarea
              className="ycw-textarea"
              dir="auto"
              placeholder={ui.promptPh}
              value={draft}
              onChange={(e) => setDraft(e.currentTarget.value)}
              disabled={running || Boolean(pendingMcpCall)}
              data-testid="input-code-agent-prompt"
            />
            <button
              type="submit"
              className="ych-btn is-primary"
              style={{ minHeight: 46 }}
              disabled={
                running ||
                Boolean(pendingMcpCall) ||
                !draft.trim() ||
                models.length === 0
              }
              data-testid="button-code-agent-send"
            >
              {running ? (
                <LoaderCircle className="loading-spinner" size={15} />
              ) : (
                <Send size={15} />
              )}
              <span>{ui.send}</span>
            </button>
          </form>
        </div>
      )}

      {subTab === "connectors" && (
        <ConnectorsHubContent
          locale={locale}
          getIdToken={getIdToken}
          embedded
        />
      )}

      {subTab === "mcp_server" && (
        <>
          <div className="ycw-panel is-hero">
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>{ui.srvTitle}</h2>
              <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--app-secondary)" }}>
                {ui.srvSub}
              </p>
            </div>

            <div className="ycw-field">
              <label>{ui.endpointLbl}</label>
              <div className="ycw-code-box" dir="ltr">
                <code>{mcpEndpointUrl}</code>
                <button
                  type="button"
                  className="ych-btn"
                  style={{ minHeight: 30, padding: "0 9px" }}
                  onClick={() => void copyText(mcpEndpointUrl)}
                >
                  <Copy size={13} />
                </button>
              </div>
            </div>

            <div className="ych-row">
              <input
                className="ych-input"
                style={{ flex: 1, minWidth: 160 }}
                dir="auto"
                maxLength={60}
                placeholder={ui.newKeyLabelPh}
                value={keyLabel}
                onChange={(e) => setKeyLabel(e.currentTarget.value)}
              />
              <button
                type="button"
                className="ych-btn is-primary"
                disabled={creatingKey}
                onClick={() => void handleCreateMcpKey()}
                data-testid="button-create-mcp-key"
              >
                {creatingKey ? (
                  <LoaderCircle className="loading-spinner" size={14} />
                ) : (
                  <Plus size={14} />
                )}
                <span>{creatingKey ? ui.creatingKey : ui.createKeyBtn}</span>
              </button>
            </div>

            {freshToken && (
              <div className="ycw-field">
                <label style={{ color: "#fde047" }}>{ui.copyKeyWarn}</label>
                <div className="ycw-code-box" dir="ltr">
                  <code>{freshToken}</code>
                  <button
                    type="button"
                    className="ych-btn is-primary"
                    style={{ minHeight: 30, padding: "0 10px" }}
                    onClick={() => void copyText(freshToken)}
                  >
                    <Copy size={13} />
                  </button>
                </div>
              </div>
            )}

            <div className="ycw-field">
              <label>{ui.configJsonLbl}</label>
              <div className="ycw-code-box" dir="ltr" style={{ alignItems: "flex-start" }}>
                <code style={{ flex: 1 }}>{mcpConfigJson}</code>
                <button
                  type="button"
                  className="ych-btn"
                  style={{ minHeight: 30, padding: "0 9px" }}
                  onClick={() => void copyText(mcpConfigJson)}
                >
                  <Copy size={13} />
                </button>
              </div>
            </div>
          </div>

          <div className="ycw-panel">
            <div className="ycw-head-row">
              <strong style={{ fontSize: 14 }}>
                {ui.activeKeysTitle} ({tokens.length})
              </strong>
              <button
                type="button"
                className="ych-btn"
                disabled={loadingTokens}
                onClick={() => void loadData()}
              >
                <RefreshCw size={13} className={loadingTokens ? "loading-spinner" : ""} />
              </button>
            </div>
            {tokens.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12.5, color: "var(--app-secondary)" }}>
                {ui.noKeys}
              </p>
            ) : (
              tokens.map((tk) => (
                <div key={tk.id} className="ycw-session-row">
                  <div>
                    <strong dir="auto">{tk.label}</strong>
                    <div style={{ fontSize: 11.5, color: "var(--app-secondary)" }} dir="ltr">
                      {tk.prefix}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ych-btn is-danger"
                    onClick={() => void handleRevokeMcpKey(tk.id)}
                  >
                    <Trash2 size={13} />
                    <span>{ui.revoke}</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </section>
  );
}