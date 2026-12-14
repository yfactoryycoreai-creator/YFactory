import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileAudio,
  FileText,
  FileVideo,
  Image as ImageIcon,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { StoredChatAttachmentMeta } from "@/lib/chatApi";
import {
  extractAttachmentIdFromMeta,
  fetchAttachmentBlob,
  formatFileSize,
  requestAttachmentAccessTicket,
} from "@/lib/chatAttachments";
import { isRtlLanguage } from "@/lib/languages";

export type PreviewableAttachment = StoredChatAttachmentMeta & {
  localObjectUrl?: string;
  localFile?: File;
};

type ChatAttachmentPreviewProps = {
  attachment: PreviewableAttachment | null;
  locale: string;
  getIdToken?: () => Promise<string>;
  onClose: () => void;
};

type PdfJsDocLike = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<{
    getViewport: (opts: { scale: number }) => { width: number; height: number };
    render: (opts: {
      canvasContext: CanvasRenderingContext2D;
      viewport: { width: number; height: number };
    }) => { promise: Promise<void> };
  }>;
  destroy?: () => void;
};

type PdfJsModuleLike = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: { data: ArrayBuffer }) => { promise: Promise<PdfJsDocLike> };
};

let pdfJsPromise: Promise<PdfJsModuleLike | null> | null = null;

function loadPdfJsFromCdn(): Promise<PdfJsModuleLike | null> {
  if (pdfJsPromise) return pdfJsPromise;
  const cdnBase = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build";
  const dynamicImport = new Function("u", "return import(u)") as (
    u: string,
  ) => Promise<unknown>;
  pdfJsPromise = dynamicImport(`${cdnBase}/pdf.min.mjs`)
    .then((mod) => {
      const pdfjs = mod as PdfJsModuleLike;
      if (pdfjs?.GlobalWorkerOptions && typeof pdfjs.getDocument === "function") {
        pdfjs.GlobalWorkerOptions.workerSrc = `${cdnBase}/pdf.worker.min.mjs`;
        return pdfjs;
      }
      return null;
    })
    .catch(() => null);
  return pdfJsPromise;
}

function isPdfAttachment(att: PreviewableAttachment): boolean {
  const mime = (att.mimeType || "").toLowerCase();
  return mime === "application/pdf" || att.name.toLowerCase().endsWith(".pdf");
}

function isTextualAttachment(att: PreviewableAttachment): boolean {
  const mime = (att.mimeType || "").toLowerCase();
  const ext = att.name.split(".").pop()?.toLowerCase() ?? "";
  return (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    [
      "txt",
      "md",
      "csv",
      "tsv",
      "json",
      "xml",
      "yaml",
      "yml",
      "html",
      "css",
      "js",
      "ts",
      "tsx",
      "py",
      "sql",
      "log",
      "docx",
      "xlsx",
      "pptx",
    ].includes(ext)
  );
}

export default function ChatAttachmentPreview({
  attachment,
  locale,
  getIdToken,
  onClose,
}: ChatAttachmentPreviewProps) {
  const isRtl = isRtlLanguage(locale);
  const isAr = locale.toLowerCase().startsWith("ar");
  const isFr = locale.toLowerCase().startsWith("fr");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  // Image / PDF zoom & PDF paging
  const [zoom, setZoom] = useState(1);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);
  const [pdfRenderBusy, setPdfRenderBusy] = useState(false);
  const [pdfCanvasReady, setPdfCanvasReady] = useState(false);

  const pdfDocRef = useRef<PdfJsDocLike | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ownedBlobUrlRef = useRef<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const cleanupResources = useCallback(() => {
    if (ownedBlobUrlRef.current) {
      URL.revokeObjectURL(ownedBlobUrlRef.current);
      ownedBlobUrlRef.current = null;
    }
    if (pdfDocRef.current?.destroy) {
      try {
        pdfDocRef.current.destroy();
      } catch {
        // ignore
      }
    }
    pdfDocRef.current = null;
  }, []);

  useEffect(() => {
    if (!attachment) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attachment, onClose]);

  useEffect(() => {
    if (!attachment) {
      cleanupResources();
      return;
    }

    let cancelled = false;
    cleanupResources();
    setLoading(true);
    setErrorMsg("");
    setMediaUrl(null);
    setDownloadUrl(null);
    setTextContent(attachment.textPreview ?? null);
    setZoom(1);
    setPdfPage(1);
    setPdfTotalPages(0);
    setPdfCanvasReady(false);

    void (async () => {
      try {
        const isPdf = isPdfAttachment(attachment);
        const isAudioOrVideo =
          attachment.kind === "video" || attachment.kind === "audio";
        const attId = extractAttachmentIdFromMeta(attachment);

        // 1. Local unsent File or ObjectURL
        if (attachment.localFile) {
          const objUrl = URL.createObjectURL(attachment.localFile);
          ownedBlobUrlRef.current = objUrl;
          if (cancelled) return;
          setMediaUrl(objUrl);
          setDownloadUrl(objUrl);

          if (isPdf) {
            const pdfjs = await loadPdfJsFromCdn();
            if (pdfjs && !cancelled) {
              const buf = await attachment.localFile.arrayBuffer();
              const doc = await pdfjs.getDocument({ data: buf }).promise;
              if (cancelled) {
                doc.destroy?.();
                return;
              }
              pdfDocRef.current = doc;
              setPdfTotalPages(doc.numPages);
              setPdfCanvasReady(true);
            }
          } else if (isTextualAttachment(attachment) && !attachment.textPreview) {
            const ext = attachment.name.split(".").pop()?.toLowerCase() ?? "";
            if (!["docx", "xlsx", "pptx"].includes(ext) && attachment.localFile.size <= 2 * 1024 * 1024) {
              const txt = await attachment.localFile.text();
              if (!cancelled) setTextContent(txt.slice(0, 50_000));
            }
          }
          if (!cancelled) setLoading(false);
          return;
        }

        if (attachment.localObjectUrl) {
          setMediaUrl(attachment.localObjectUrl);
          setDownloadUrl(attachment.localObjectUrl);
          setLoading(false);
          return;
        }

        // 2. Stored private attachment on server
        if (!attachment.url) {
          if (attachment.textPreview) {
            setTextContent(attachment.textPreview);
            setLoading(false);
            return;
          }
          throw new Error("no_file_url");
        }

        const token = getIdToken ? await getIdToken() : "";

        // Audio / Video stream smoothly via short-lived Range-capable ticket (zero full-file RAM load)
        if (isAudioOrVideo && attId && token) {
          const ticketInfo = await requestAttachmentAccessTicket(token, attId);
          if (cancelled) return;
          setMediaUrl(ticketInfo.streamUrl);
          setDownloadUrl(ticketInfo.downloadUrl);
          setLoading(false);
          return;
        }

        // Direct external https image (e.g. story/generated)
        if (/^https:\/\//i.test(attachment.url)) {
          setMediaUrl(attachment.url);
          setDownloadUrl(attachment.url);
          setLoading(false);
          return;
        }

        if (!token) throw new Error("auth_required");

        // Prepare authenticated download ticket URL in parallel
        if (attId) {
          void requestAttachmentAccessTicket(token, attId)
            .then((t) => {
              if (!cancelled) setDownloadUrl(t.downloadUrl);
            })
            .catch(() => undefined);
        }

        // For text-based / Office files with server-extracted preview, show immediately
        if (
          isTextualAttachment(attachment) &&
          !isPdf &&
          attachment.textPreview &&
          ["docx", "xlsx", "pptx"].includes(
            attachment.name.split(".").pop()?.toLowerCase() ?? "",
          )
        ) {
          setTextContent(attachment.textPreview);
          setLoading(false);
          return;
        }

        // Fetch binary blob cleanly via Bearer token for Images, PDF, and plain text files
        const { blob } = await fetchAttachmentBlob(token, attachment.url);
        if (cancelled) return;
        const objUrl = URL.createObjectURL(blob);
        ownedBlobUrlRef.current = objUrl;
        setMediaUrl(objUrl);
        setDownloadUrl((prev) => prev || objUrl);

        if (isPdf) {
          const pdfjs = await loadPdfJsFromCdn();
          if (pdfjs && !cancelled) {
            const buf = await blob.arrayBuffer();
            const doc = await pdfjs.getDocument({ data: buf }).promise;
            if (cancelled) {
              doc.destroy?.();
              return;
            }
            pdfDocRef.current = doc;
            setPdfTotalPages(doc.numPages);
            setPdfCanvasReady(true);
          }
        } else if (isTextualAttachment(attachment)) {
          const ext = attachment.name.split(".").pop()?.toLowerCase() ?? "";
          if (!["docx", "xlsx", "pptx"].includes(ext) && blob.size <= 2 * 1024 * 1024) {
            const txt = await blob.text();
            if (!cancelled) setTextContent(txt.slice(0, 50_000));
          }
        }
      } catch {
        if (!cancelled) {
          setErrorMsg(
            isAr
              ? "تعذّر عرض المعاينة المباشرة لهذا الملف، لكن يمكنك محاولة التحميل أو إعادة المحاولة."
              : isFr
                ? "Impossible d'afficher l'aperçu direct. Vous pouvez réessayer ou télécharger le fichier."
                : "Direct preview is unavailable for this file. You can retry or download the original.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attachment, getIdToken, cleanupResources, isAr, isFr, reloadNonce]);

  // Render active PDF page onto canvas whenever page or zoom changes
  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = pdfCanvasRef.current;
    if (!pdfCanvasReady || !doc || !canvas || pdfTotalPages <= 0) return;

    let cancelled = false;
    setPdfRenderBusy(true);
    void (async () => {
      try {
        const page = await doc.getPage(Math.max(1, Math.min(pdfPage, pdfTotalPages)));
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: 1.25 * zoom * dpr });
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        canvas.style.width = `${Math.round(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.round(viewport.height / dpr)}px`;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        await page.render({ canvasContext: ctx, viewport }).promise;
      } catch {
        // Non-fatal: fallback note remains available
      } finally {
        if (!cancelled) setPdfRenderBusy(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfCanvasReady, pdfPage, pdfTotalPages, zoom]);

  if (!attachment) return null;

  const isPdf = isPdfAttachment(attachment);
  const isImage = attachment.kind === "image";
  const isVideo = attachment.kind === "video";
  const isAudio = attachment.kind === "audio";

  const handleDownload = async () => {
    try {
      const attName = attachment.name || "attachment";
      const extMatch = /\.([a-z0-9]{1,8})$/i.exec(attName);
      const ext = (extMatch?.[1] || (isImage ? "png" : textContent ? "txt" : "bin")).toLowerCase();
      const base = attName.replace(/\.[^.]+$/, "") || "yfactory-attachment";
      const mime = attachment.mimeType || (isImage ? "image/png" : "application/octet-stream");

      const { openYFactoryExportSheet } = await import("@/lib/yfactoryExportBus");
      openYFactoryExportSheet({
        title: attName,
        baseFilename: base,
        extension: ext,
        formatBadge: ext.toUpperCase().slice(0, 5),
        mimeType: mime,
        prepare: async () => {
          if (attachment.localFile) {
            return {
              blob: attachment.localFile,
              mimeType: attachment.localFile.type || mime,
              ...(textContent ? { textPreview: textContent.slice(0, 12000), copyableText: textContent } : {}),
            };
          }
          let href = downloadUrl || mediaUrl;
          if (!href && attachment.url && getIdToken) {
            const attId = extractAttachmentIdFromMeta(attachment);
            if (attId) {
              const t = await requestAttachmentAccessTicket(await getIdToken(), attId);
              href = t.downloadUrl;
            }
          }
          if (!href) throw new Error("Attachment unavailable");
          const resp = await fetch(href);
          if (!resp.ok) throw new Error("Download failed");
          const blob = await resp.blob();
          return {
            blob,
            mimeType: blob.type || mime,
            ...(textContent ? { textPreview: textContent.slice(0, 12000), copyableText: textContent } : {}),
          };
        },
      });
    } catch {
      // ignore
    }
  };

  const handleCopyText = async () => {
    if (!textContent) return;
    try {
      await navigator.clipboard.writeText(textContent);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="yf-att-preview-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={attachment.name}
      dir={isRtl ? "rtl" : "ltr"}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="chat-attachment-preview-modal"
    >
      <section className="yf-att-preview-dialog">
        <header className="yf-att-preview-header">
          <div className="yf-att-preview-title">
            <span className="yf-att-preview-icon" aria-hidden="true">
              {isImage ? (
                <ImageIcon size={17} />
              ) : isVideo ? (
                <FileVideo size={17} />
              ) : isAudio ? (
                <FileAudio size={17} />
              ) : (
                <FileText size={17} />
              )}
            </span>
            <div className="yf-att-preview-meta">
              <strong dir="auto">{attachment.name}</strong>
              <small dir="ltr">
                {attachment.sizeBytes ? formatFileSize(attachment.sizeBytes) : ""}
                {attachment.mimeType ? ` · ${attachment.mimeType.split(";")[0]}` : ""}
              </small>
            </div>
          </div>

          <div className="yf-att-preview-actions">
            {(isImage || (isPdf && pdfCanvasReady)) && (
              <>
                <button
                  type="button"
                  className="yf-att-tool-btn"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  aria-label={isAr ? "تصغير" : "Zoom out"}
                  title={isAr ? "تصغير" : "Zoom out"}
                >
                  <ZoomOut size={16} />
                </button>
                <span className="yf-att-zoom-pill">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  className="yf-att-tool-btn"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  aria-label={isAr ? "تكبير" : "Zoom in"}
                  title={isAr ? "تكبير" : "Zoom in"}
                >
                  <ZoomIn size={16} />
                </button>
              </>
            )}
            {textContent && !isImage && !isVideo && !isAudio && (
              <button
                type="button"
                className="yf-att-tool-btn"
                onClick={() => void handleCopyText()}
                aria-label={isAr ? "نسخ النص" : "Copy text"}
                title={isAr ? "نسخ النص" : "Copy text"}
              >
                {copiedText ? <Check size={16} /> : <Copy size={16} />}
              </button>
            )}
            {(downloadUrl || mediaUrl || attachment.url) && (
              <button
                type="button"
                className="yf-att-tool-btn is-gold"
                onClick={() => void handleDownload()}
                aria-label={isAr ? "تحميل الأصل" : "Download original"}
                title={isAr ? "تحميل الأصل" : "Download original"}
                data-testid="button-preview-download"
              >
                <Download size={16} />
              </button>
            )}
            <button
              type="button"
              className="yf-att-tool-btn"
              onClick={onClose}
              aria-label={isAr ? "إغلاق" : "Close"}
              data-testid="button-preview-close"
            >
              <X size={17} />
            </button>
          </div>
        </header>

        <div className="yf-att-preview-body">
          {loading ? (
            <div className="yf-att-preview-state" role="status">
              <span className="yf-thinking-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span>{isAr ? "جارٍ تحميل المعاينة..." : "Loading preview..."}</span>
            </div>
          ) : errorMsg ? (
            <div className="yf-att-preview-state" role="alert">
              <AlertCircle size={28} style={{ color: "var(--chat-amber)" }} />
              <p>{errorMsg}</p>
              <div className="yf-att-preview-fallback-btns">
                <button
                  type="button"
                  className="yf-link-action-btn"
                  onClick={() => setReloadNonce((n) => n + 1)}
                >
                  <RotateCcw size={14} />
                  <span>{isAr ? "إعادة المحاولة" : "Retry"}</span>
                </button>
                <button
                  type="button"
                  className="yf-link-action-btn is-primary"
                  onClick={() => void handleDownload()}
                >
                  <Download size={14} />
                  <span>{isAr ? "تحميل الملف الأصلي" : "Download Original"}</span>
                </button>
              </div>
            </div>
          ) : isImage && mediaUrl ? (
            <div className="yf-att-image-stage">
              <img
                src={mediaUrl}
                alt={attachment.name}
                style={{ transform: `scale(${zoom})` }}
                className="yf-att-image-el"
              />
            </div>
          ) : isVideo && mediaUrl ? (
            <div className="yf-att-media-stage">
              <video
                src={mediaUrl}
                controls
                playsInline
                preload="metadata"
                className="yf-att-video-el"
              />
            </div>
          ) : isAudio && mediaUrl ? (
            <div className="yf-att-media-stage">
              <FileAudio size={44} style={{ color: "var(--chat-amber)" }} />
              <strong dir="auto">{attachment.name}</strong>
              <audio src={mediaUrl} controls preload="metadata" className="yf-att-audio-el" />
            </div>
          ) : isPdf && pdfCanvasReady ? (
            <div className="yf-att-pdf-stage">
              <div className="yf-att-pdf-canvas-wrap">
                <canvas ref={pdfCanvasRef} className="yf-att-pdf-canvas" />
                {pdfRenderBusy && (
                  <div className="yf-att-pdf-overlay">
                    <span className="yf-thinking-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : textContent ? (
            <div className="yf-att-text-stage">
              <pre dir="auto">{textContent}</pre>
            </div>
          ) : (
            <div className="yf-att-preview-state">
              <FileText size={36} style={{ color: "var(--chat-amber)" }} />
              <strong dir="auto">{attachment.name}</strong>
              <p>
                {isAr
                  ? "لا تتوفر معاينة مرئية مباشرة لهذا النوع من الملفات. يمكنك تحميل النسخة الأصلية."
                  : "Direct visual preview is not available for this format. Download the original file below."}
              </p>
              <button
                type="button"
                className="yf-link-action-btn is-primary"
                onClick={() => void handleDownload()}
              >
                <Download size={15} />
                <span>{isAr ? "تحميل الملف الأصلي" : "Download Original"}</span>
              </button>
            </div>
          )}
        </div>

        {isPdf && pdfCanvasReady && pdfTotalPages > 0 && (
          <footer className="yf-att-pdf-footer">
            <button
              type="button"
              className="yf-att-tool-btn"
              disabled={pdfPage <= 1}
              onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
              aria-label={isAr ? "الصفحة السابقة" : "Previous page"}
            >
              {isRtl ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
            </button>
            <span className="yf-att-pdf-counter" data-testid="text-pdf-page-counter">
              {isAr
                ? `صفحة ${pdfPage} من ${pdfTotalPages}`
                : `Page ${pdfPage} of ${pdfTotalPages}`}
            </span>
            <button
              type="button"
              className="yf-att-tool-btn"
              disabled={pdfPage >= pdfTotalPages}
              onClick={() => setPdfPage((p) => Math.min(pdfTotalPages, p + 1))}
              aria-label={isAr ? "الصفحة التالية" : "Next page"}
            >
              {isRtl ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}
            </button>
          </footer>
        )}
      </section>
    </div>
  );
}