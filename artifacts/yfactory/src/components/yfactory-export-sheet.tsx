import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  LoaderCircle,
  RefreshCw,
  Share2,
} from "lucide-react";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import { isRtlLanguage } from "@/lib/languages";
import {
  buildUniqueExportFilename,
  formatExportBytes,
  subscribeYFactoryExportSheet,
  triggerCleanBlobDownload,
  type YFactoryExportRequest,
  type YFactoryPreparedExport,
} from "@/lib/yfactoryExportBus";
import "./yfactory-export-sheet.css";

type ResolvedExportState = {
  blob: Blob;
  filename: string;
  mimeType: string;
  textPreview?: string;
  copyableText?: string;
  summaryMeta?: YFactoryPreparedExport["summaryMeta"];
};

function getExportCopy(locale: string) {
  const isAr = locale.startsWith("ar");
  const isFr = locale.startsWith("fr");
  if (isAr) {
    return {
      sheetTitle: "تصدير YFactory",
      preparing: "جاري تجهيز المستند...",
      preparingSub: "يتم الآن إنشاء الملف وتنسيقه بدقة.",
      ready: "الملف جاهز",
      preview: "معاينة المحتوى",
      summary: "ملخص المستند",
      shareFile: "مشاركة / حفظ الملف",
      saveDevice: "حفظ على الجهاز",
      copyContent: "نسخ المحتوى",
      copied: "تم النسخ إلى الحافظة",
      savedToast: (name: string) => `تم حفظ ${name}`,
      sharedToast: "تمت مشاركة الملف",
      errorTitle: "تعذر تجهيز الملف",
      retry: "إعادة المحاولة",
      messagesCount: (n: number) => `${n} رسالة`,
      pagesCount: (n: number) => `${n} صفحة`,
      wordsCount: (n: number) => `${n} كلمة`,
    };
  }
  if (isFr) {
    return {
      sheetTitle: "Exportation YFactory",
      preparing: "Préparation du document...",
      preparingSub: "Génération et mise en forme du fichier en cours.",
      ready: "Fichier prêt",
      preview: "Aperçu du contenu",
      summary: "Résumé du document",
      shareFile: "Partager / Enregistrer",
      saveDevice: "Enregistrer sur l’appareil",
      copyContent: "Copier le contenu",
      copied: "Copié dans le presse-papiers",
      savedToast: (name: string) => `Enregistré : ${name}`,
      sharedToast: "Fichier partagé",
      errorTitle: "Impossible de préparer le fichier",
      retry: "Réessayer",
      messagesCount: (n: number) => `${n} messages`,
      pagesCount: (n: number) => `${n} pages`,
      wordsCount: (n: number) => `${n} mots`,
    };
  }
  return {
    sheetTitle: "YFactory Export",
    preparing: "Preparing document...",
    preparingSub: "Formatting your file cleanly inside YFactory.",
    ready: "Ready to save",
    preview: "Content preview",
    summary: "Document summary",
    shareFile: "Share / Save File",
    saveDevice: "Save to Device",
    copyContent: "Copy Content",
    copied: "Copied to clipboard",
    savedToast: (name: string) => `Saved ${name}`,
    sharedToast: "File shared",
    errorTitle: "Could not prepare export",
    retry: "Try again",
    messagesCount: (n: number) => `${n} messages`,
    pagesCount: (n: number) => `${n} pages`,
    wordsCount: (n: number) => `${n} words`,
  };
}

export default function YFactoryExportSheetHost() {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language ?? "en";
  const isRtl = isRtlLanguage(locale);
  const copy = useMemo(() => getExportCopy(locale), [locale]);

  const [request, setRequest] = useState<YFactoryExportRequest | null>(null);
  const [status, setStatus] = useState<"idle" | "preparing" | "ready" | "error">("idle");
  const [resolved, setResolved] = useState<ResolvedExportState | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [copiedNow, setCopiedNow] = useState(false);
  const [sharingNow, setSharingNow] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const runIdRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showStatusToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!resolved || !resolved.mimeType.startsWith("image/")) {
      setImagePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(resolved.blob);
    setImagePreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [resolved]);

  useEffect(() => {
    if (!resolved || !resolved.mimeType.startsWith("video/")) {
      setVideoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(resolved.blob);
    setVideoPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [resolved]);

  const executePrepare = useCallback((req: YFactoryExportRequest) => {
    const runId = ++runIdRef.current;
    setRequest(req);
    setStatus("preparing");
    setResolved(null);
    setErrorMsg("");
    setCopiedNow(false);

    // Yield one frame so the branded "Preparing document..." state renders smoothly
    window.requestAnimationFrame(() => {
      void Promise.resolve()
        .then(() => req.prepare())
        .then((prepared) => {
          if (runIdRef.current !== runId) return;
          const filename =
            prepared.filename ||
            buildUniqueExportFilename(req.baseFilename, req.extension);
          const mimeType = prepared.mimeType || prepared.blob.type || req.mimeType;
          setResolved({
            blob: prepared.blob,
            filename,
            mimeType,
            textPreview: prepared.textPreview,
            copyableText: prepared.copyableText,
            summaryMeta: prepared.summaryMeta,
          });
          setStatus("ready");
        })
        .catch((err: unknown) => {
          if (runIdRef.current !== runId) return;
          setErrorMsg(
            err instanceof Error && err.message.trim()
              ? err.message
              : copy.errorTitle,
          );
          setStatus("error");
        });
    });
  }, [copy.errorTitle]);

  useEffect(() => {
    return subscribeYFactoryExportSheet((req) => {
      executePrepare(req);
    });
  }, [executePrepare]);

  const closeSheet = () => {
    runIdRef.current += 1;
    setRequest(null);
    setStatus("idle");
    setResolved(null);
    setErrorMsg("");
    setCopiedNow(false);
  };

  const canNativeShareFile = useMemo(() => {
    if (!resolved) return false;
    if (
      typeof navigator === "undefined" ||
      typeof navigator.share !== "function" ||
      typeof navigator.canShare !== "function"
    ) {
      return false;
    }
    try {
      const testFile = new File([resolved.blob], resolved.filename, {
        type: resolved.mimeType || "application/octet-stream",
      });
      return navigator.canShare({ files: [testFile] });
    } catch {
      return false;
    }
  }, [resolved]);

  const handleShareFile = async () => {
    if (!resolved || !request || sharingNow) return;
    setSharingNow(true);
    try {
      const file = new File([resolved.blob], resolved.filename, {
        type: resolved.mimeType || "application/octet-stream",
      });
      await navigator.share({
        files: [file],
        title: request.title || resolved.filename,
      });
      showStatusToast(copy.sharedToast);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        triggerCleanBlobDownload(resolved.blob, resolved.filename);
        showStatusToast(copy.savedToast(resolved.filename));
      }
    } finally {
      setSharingNow(false);
    }
  };

  const handleSaveToDevice = () => {
    if (!resolved) return;
    triggerCleanBlobDownload(resolved.blob, resolved.filename);
    showStatusToast(copy.savedToast(resolved.filename));
  };

  const handleCopyContent = async () => {
    const text = resolved?.copyableText;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNow(true);
      showStatusToast(copy.copied);
      window.setTimeout(() => setCopiedNow(false), 1800);
    } catch {
      // ignore
    }
  };

  const metaChips: string[] = [];
  if (resolved) {
    metaChips.push(formatExportBytes(resolved.blob.size, locale));
    if (resolved.summaryMeta?.messageCount) {
      metaChips.push(copy.messagesCount(resolved.summaryMeta.messageCount));
    }
    if (resolved.summaryMeta?.pageCount) {
      metaChips.push(copy.pagesCount(resolved.summaryMeta.pageCount));
    }
    if (resolved.summaryMeta?.wordCount) {
      metaChips.push(copy.wordsCount(resolved.summaryMeta.wordCount));
    }
  }

  return (
    <>
      <SmoothBottomSheet
        open={request !== null}
        title={copy.sheetTitle}
        subtitle={request?.title}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        initialHeight="compact"
        testId="yfactory-export-sheet"
        onClose={closeSheet}
      >
        <div className="yf-export-body" dir={isRtl ? "rtl" : "ltr"}>
          {status === "preparing" && request && (
            <div className="yf-export-state-card" role="status" aria-live="polite">
              <LoaderCircle size={28} className="yf-export-spinner" aria-hidden="true" />
              <span className="yf-export-badge">{request.formatBadge}</span>
              <p className="yf-export-state-title">{copy.preparing}</p>
              <p className="yf-export-state-sub">{copy.preparingSub}</p>
            </div>
          )}

          {status === "error" && request && (
            <div className="yf-export-state-card" role="alert">
              <AlertCircle size={28} color="#f87171" aria-hidden="true" />
              <p className="yf-export-state-title">{copy.errorTitle}</p>
              <p className="yf-export-state-sub">{errorMsg}</p>
              <button
                type="button"
                className="yf-export-btn yf-export-btn-primary"
                onClick={() => executePrepare(request)}
                data-testid="button-export-retry"
              >
                <RefreshCw size={16} aria-hidden="true" />
                <span>{copy.retry}</span>
              </button>
            </div>
          )}

          {status === "ready" && request && resolved && (
            <>
              <div className="yf-export-file-card">
                <span className="yf-export-badge">{request.formatBadge}</span>
                <div className="yf-export-file-meta">
                  <span className="yf-export-filename" dir="ltr">
                    {resolved.filename}
                  </span>
                  <div className="yf-export-file-sub">
                    <span>{copy.ready}</span>
                    {metaChips.map((chip) => (
                      <span key={chip}>· {chip}</span>
                    ))}
                  </div>
                </div>
              </div>

              {imagePreviewUrl && (
                <div className="yf-export-preview-box">
                  <span className="yf-export-preview-label">{copy.preview}</span>
                  <div className="yf-export-preview-image-wrap">
                    <img
                      src={imagePreviewUrl}
                      alt={request.title || resolved.filename}
                      className="yf-export-preview-image"
                    />
                  </div>
                </div>
              )}

              {videoPreviewUrl && (
                <div className="yf-export-preview-box">
                  <span className="yf-export-preview-label">{copy.preview}</span>
                  <div className="yf-export-preview-image-wrap">
                    <video
                      src={videoPreviewUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="yf-export-preview-video"
                      data-testid="video-export-preview"
                    />
                  </div>
                </div>
              )}

              {!imagePreviewUrl && !videoPreviewUrl && resolved.textPreview && (
                <div className="yf-export-preview-box">
                  <span className="yf-export-preview-label">{copy.preview}</span>
                  <pre className="yf-export-preview-text" dir="auto">
                    {resolved.textPreview}
                  </pre>
                </div>
              )}

              {!imagePreviewUrl &&
                !resolved.textPreview &&
                resolved.summaryMeta?.detailLines &&
                resolved.summaryMeta.detailLines.length > 0 && (
                  <div className="yf-export-preview-box">
                    <span className="yf-export-preview-label">{copy.summary}</span>
                    <ul className="yf-export-summary-list">
                      {resolved.summaryMeta.detailLines.map((line, index) => (
                        <li
                          key={`${index}-${line.slice(0, 16)}`}
                          className="yf-export-summary-item"
                          dir="auto"
                        >
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              <div className="yf-export-actions">
                {canNativeShareFile && (
                  <button
                    type="button"
                    className="yf-export-btn yf-export-btn-primary"
                    disabled={sharingNow}
                    onClick={() => void handleShareFile()}
                    data-testid="button-export-share"
                  >
                    <Share2 size={17} aria-hidden="true" />
                    <span>{copy.shareFile}</span>
                  </button>
                )}

                <div className="yf-export-actions-row">
                  <button
                    type="button"
                    className={`yf-export-btn ${
                      canNativeShareFile
                        ? "yf-export-btn-secondary"
                        : "yf-export-btn-primary"
                    }`}
                    onClick={handleSaveToDevice}
                    data-testid="button-export-save-device"
                  >
                    <Download size={17} aria-hidden="true" />
                    <span>{copy.saveDevice}</span>
                  </button>

                  {resolved.copyableText && (
                    <button
                      type="button"
                      className="yf-export-btn yf-export-btn-secondary"
                      onClick={() => void handleCopyContent()}
                      data-testid="button-export-copy"
                    >
                      {copiedNow ? (
                        <Check size={17} aria-hidden="true" />
                      ) : (
                        <Copy size={17} aria-hidden="true" />
                      )}
                      <span>{copiedNow ? copy.copied : copy.copyContent}</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </SmoothBottomSheet>

      {toastMsg && (
        <div
          className="yf-export-toast"
          role="status"
          aria-live="polite"
          dir={isRtl ? "rtl" : "ltr"}
          data-testid="yfactory-export-toast"
        >
          <CheckCircle2 size={18} className="yf-export-toast-icon" aria-hidden="true" />
          <span className="yf-export-toast-text">{toastMsg}</span>
        </div>
      )}
    </>
  );
}
