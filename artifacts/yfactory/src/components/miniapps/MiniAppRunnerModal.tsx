import { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Eraser,
  Pin,
  Sparkles,
  X,
} from "lucide-react";
import { useModalHistory } from "@/hooks/use-modal-history";
import { BACK_PRIORITY } from "@/lib/platform/backStack";
import {
  buildSandboxedHtml,
  clearMiniAppData,
  deleteAppDataValue,
  exportMiniAppHtml,
  generateBridgeNonce,
  getAppDataValue,
  listAppDataKeys,
  setAppDataValue,
  togglePinMiniApp,
  triggerHtmlDownload,
  YAPP_BRIDGE_REPLY_TYPE,
  YAPP_BRIDGE_TYPE,
  type MiniAppRecord,
} from "@/lib/miniapps";

export type MiniAppRunnerModalProps = {
  app: MiniAppRecord | null;
  locale: string;
  onClose: () => void;
  onAppUpdated?: (updated: MiniAppRecord) => void;
  onEditWithAi: (app: MiniAppRecord) => void;
  onToast?: (message: string) => void;
};

export default function MiniAppRunnerModal({
  app,
  locale,
  onClose,
  onAppUpdated,
  onEditWithAi,
  onToast,
}: MiniAppRunnerModalProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [localToast, setLocalToast] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const lower = locale.toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  const dir = isAr ? "rtl" : "ltr";

  const tr = (ar: string, fr: string, en: string) =>
    isAr ? ar : isFr ? fr : en;

  useModalHistory(Boolean(app), onClose, { priority: BACK_PRIORITY.sheet });

  const showNotice = (msg: string) => {
    const clean = msg.trim().slice(0, 220);
    if (!clean) return;
    setLocalToast(clean);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setLocalToast(null);
    }, 2600);
    onToast?.(clean);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setConfirmClear(false);
    setLocalToast(null);
  }, [app?.id, app?.version]);

  // Unique per-instance nonce + strictly isolated srcDoc
  const sandboxPayload = useMemo(() => {
    if (!app) return null;
    const nonce = generateBridgeNonce();
    return buildSandboxedHtml(app.id, app.htmlCode, nonce);
  }, [app?.id, app?.htmlCode, app?.version]);

  // Secure postMessage bridge verifying BOTH event.source AND per-instance nonce
  useEffect(() => {
    if (!app || !sandboxPayload) return;
    const currentAppId = app.id;
    const expectedNonce = sandboxPayload.nonce;

    const handleMessage = async (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || event.source !== iframeWin) return;

      const data = event.data as {
        type?: unknown;
        appId?: unknown;
        nonce?: unknown;
        reqId?: unknown;
        action?: unknown;
        payload?: Record<string, unknown>;
      } | null;

      if (
        !data ||
        data.type !== YAPP_BRIDGE_TYPE ||
        data.nonce !== expectedNonce ||
        data.appId !== currentAppId ||
        typeof data.reqId !== "string" ||
        typeof data.action !== "string"
      ) {
        return;
      }

      const reply = (result?: unknown, error?: string) => {
        try {
          iframeWin.postMessage(
            {
              type: YAPP_BRIDGE_REPLY_TYPE,
              nonce: expectedNonce,
              reqId: data.reqId,
              ...(error ? { error } : { result }),
            },
            "*",
          );
        } catch {
          // Iframe may have been closed before reply completed.
        }
      };

      const payload = data.payload && typeof data.payload === "object" ? data.payload : {};

      try {
        switch (data.action) {
          case "get": {
            const key = typeof payload.key === "string" ? payload.key : "";
            const val = await getAppDataValue(currentAppId, key);
            reply(val);
            break;
          }
          case "set": {
            const key = typeof payload.key === "string" ? payload.key : "";
            await setAppDataValue(currentAppId, key, payload.value);
            reply({ ok: true });
            break;
          }
          case "remove": {
            const key = typeof payload.key === "string" ? payload.key : "";
            await deleteAppDataValue(currentAppId, key);
            reply({ ok: true });
            break;
          }
          case "keys": {
            const keys = await listAppDataKeys(currentAppId);
            reply(keys);
            break;
          }
          case "toast": {
            const message = typeof payload.message === "string" ? payload.message : "";
            showNotice(message);
            reply({ ok: true });
            break;
          }
          default:
            reply(undefined, `Unsupported action: ${data.action}`);
        }
      } catch (err) {
        reply(
          undefined,
          err instanceof Error ? err.message : "YApp bridge error",
        );
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
    };
  }, [app, sandboxPayload]);

  if (!app || !sandboxPayload) return null;

  const handleTogglePin = async () => {
    if (pinBusy) return;
    setPinBusy(true);
    try {
      const updated = await togglePinMiniApp(app.id);
      onAppUpdated?.(updated);
      showNotice(
        updated.pinned === 1
          ? tr("تم تثبيت التطبيق", "Application épinglée", "App pinned")
          : tr("تم إلغاء التثبيت", "Application désépinglée", "App unpinned"),
      );
    } catch {
      showNotice(tr("تعذّر تحديث التثبيت", "Échec de la mise à jour", "Could not update pin"));
    } finally {
      setPinBusy(false);
    }
  };

  const handleExport = async () => {
    try {
      const { filename, content } = await exportMiniAppHtml(app.id);
      triggerHtmlDownload(filename, content);
      showNotice(tr("تم تصدير ملف HTML", "Fichier HTML exporté", "HTML exported"));
    } catch {
      showNotice(tr("تعذّر التصدير", "Échec de l’export", "Export failed"));
    }
  };

  const handleClearData = async () => {
    if (clearBusy) return;
    setClearBusy(true);
    try {
      await clearMiniAppData(app.id);
      setConfirmClear(false);
      // Reload iframe so in-memory mini-app UI resets cleanly to empty state.
      if (iframeRef.current) {
        iframeRef.current.srcdoc = sandboxPayload.srcDoc;
      }
      showNotice(
        tr(
          "تم مسح بيانات هذا التطبيق",
          "Données de l’application effacées",
          "App data cleared",
        ),
      );
    } catch {
      showNotice(tr("تعذّر مسح البيانات", "Échec de l’effacement", "Could not clear data"));
    } finally {
      setClearBusy(false);
    }
  };

  const iconBtnStyle: React.CSSProperties = {
    minWidth: 40,
    minHeight: 40,
    borderRadius: 10,
    border: "1px solid rgba(255, 255, 255, 0.1)",
    background: "rgba(255, 255, 255, 0.04)",
    color: "#f4f4f5",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    touchAction: "manipulation",
    flexShrink: 0,
    padding: 0,
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={app.title}
      dir={dir}
      data-testid="miniapp-runner-modal"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        display: "flex",
        flexDirection: "column",
        background: "#1B1B1A",
        color: "#f4f4f5",
        maxWidth: "100vw",
        overflow: "hidden",
      }}
    >
      {/* Compact Top Bar */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 10px",
          paddingTop: "calc(8px + var(--yf-safe-top, env(safe-area-inset-top, 0px)))",
          borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
          background: "#1B1B1A",
          minHeight: 56,
          flexShrink: 0,
          overflowX: "auto",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            minWidth: 0,
            flex: 1,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              fontSize: 20,
              lineHeight: 1,
              flexShrink: 0,
            }}
          >
            {app.icon || "🧩"}
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              dir="auto"
              style={{
                fontSize: 14,
                fontWeight: 600,
                lineHeight: 1.2,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {app.title}
            </div>
            <div
              style={{
                fontSize: 11,
                color: "rgba(255, 255, 255, 0.55)",
                lineHeight: 1.2,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              v{app.version} · {tr("أوفلاين معزول", "Hors ligne isolé", "Sandboxed offline")}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleTogglePin()}
          disabled={pinBusy}
          aria-label={
            app.pinned === 1
              ? tr("إلغاء التثبيت", "Désépingler", "Unpin")
              : tr("تثبيت", "Épingler", "Pin")
          }
          title={
            app.pinned === 1
              ? tr("إلغاء التثبيت", "Désépingler", "Unpin")
              : tr("تثبيت", "Épingler", "Pin")
          }
          data-testid="miniapp-runner-pin"
          style={{
            ...iconBtnStyle,
            color: app.pinned === 1 ? "#eab32e" : "#e4e4e7",
            borderColor:
              app.pinned === 1
                ? "rgba(234, 179, 46, 0.5)"
                : "rgba(255, 255, 255, 0.1)",
          }}
        >
          <Pin size={16} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onEditWithAi(app)}
          aria-label={tr("تعديل بالذكاء", "Modifier avec l’IA", "Edit with AI")}
          title={tr("تعديل بالذكاء", "Modifier avec l’IA", "Edit with AI")}
          data-testid="miniapp-runner-edit"
          style={{
            ...iconBtnStyle,
            width: "auto",
            paddingInline: 10,
            gap: 5,
            fontSize: 12,
            fontWeight: 500,
          }}
        >
          <Sparkles size={15} aria-hidden="true" />
          <span style={{ whiteSpace: "nowrap" }}>
            {tr("تعديل", "Modifier", "Edit")}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleExport()}
          aria-label={tr("تصدير HTML", "Exporter HTML", "Export HTML")}
          title={tr("تصدير HTML", "Exporter HTML", "Export HTML")}
          data-testid="miniapp-runner-export"
          style={iconBtnStyle}
        >
          <Download size={16} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setConfirmClear(true)}
          aria-label={tr("مسح بيانات التطبيق", "Effacer les données", "Clear app data")}
          title={tr("مسح بيانات التطبيق", "Effacer les données", "Clear app data")}
          data-testid="miniapp-runner-clear"
          style={iconBtnStyle}
        >
          <Eraser size={16} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label={tr("إغلاق", "Fermer", "Close")}
          title={tr("إغلاق", "Fermer", "Close")}
          data-testid="miniapp-runner-close"
          style={iconBtnStyle}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      {/* Inline Clear-Data Confirmation Strip */}
      {confirmClear && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "8px 12px",
            background: "rgba(239, 68, 68, 0.14)",
            borderBottom: "1px solid rgba(239, 68, 68, 0.35)",
            fontSize: 13,
          }}
        >
          <span style={{ minWidth: 0, flex: "1 1 180px" }}>
            {tr(
              "هل تريد مسح جميع البيانات المحفوظة داخل هذا التطبيق فقط؟",
              "Effacer toutes les données enregistrées dans cette mini-application ?",
              "Clear all saved offline data inside this mini-app?",
            )}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              style={{
                minHeight: 40,
                paddingInline: 12,
                borderRadius: 8,
                border: "1px solid rgba(255, 255, 255, 0.16)",
                background: "transparent",
                color: "#f4f4f5",
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              {tr("إلغاء", "Annuler", "Cancel")}
            </button>
            <button
              type="button"
              onClick={() => void handleClearData()}
              disabled={clearBusy}
              data-testid="miniapp-runner-confirm-clear"
              style={{
                minHeight: 40,
                paddingInline: 12,
                borderRadius: 8,
                border: 0,
                background: "#dc2626",
                color: "#ffffff",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {clearBusy
                ? tr("جارٍ المسح...", "Suppression…", "Clearing…")
                : tr("مسح البيانات", "Effacer", "Clear Data")}
            </button>
          </div>
        </div>
      )}

      {/* Sandboxed Iframe — STRICTLY WITHOUT allow-same-origin */}
      <div
        style={{
          position: "relative",
          flex: 1,
          minHeight: 0,
          width: "100%",
          background: "#1B1B1A",
        }}
      >
        <iframe
          ref={iframeRef}
          title={app.title}
          sandbox="allow-scripts allow-forms allow-modals"
          srcDoc={sandboxPayload.srcDoc}
          referrerPolicy="no-referrer"
          data-testid="miniapp-runner-iframe"
          style={{
            width: "100%",
            height: "100%",
            border: 0,
            display: "block",
            background: "#1B1B1A",
          }}
        />

        {localToast && (
          <div
            role="status"
            aria-live="polite"
            style={{
              position: "absolute",
              insetInline: 16,
              bottom: "max(16px, env(safe-area-inset-bottom))",
              marginInline: "auto",
              maxWidth: 360,
              padding: "10px 14px",
              borderRadius: 12,
              background: "rgba(27, 27, 26, 0.96)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              color: "#f4f4f5",
              fontSize: 13,
              textAlign: "center",
              pointerEvents: "none",
              boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
            }}
          >
            {localToast}
          </div>
        )}
      </div>
    </div>
  );
}
