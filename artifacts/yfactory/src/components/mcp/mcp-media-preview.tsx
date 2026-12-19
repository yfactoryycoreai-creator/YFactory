import { useState } from "react";
import {
  BookOpen,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  X,
} from "lucide-react";
import {
  sanitizeMediaUrl,
  type NormalizedMcpMediaOutput,
} from "@/lib/mcp/googleFlowAdapter";

export type McpMediaPreviewProps = {
  output: NormalizedMcpMediaOutput;
  locale: string;
  onCopy?: (url: string) => void;
  onSaveToStories?: (mediaUrl: string) => void;
};

function getCopy(locale: string) {
  const lang = locale.toLowerCase();
  if (lang.startsWith("ar")) {
    return {
      copyUrl: "نسخ الرابط",
      copied: "تم النسخ",
      saveToStories: "حفظ في قصصي",
      open: "فتح",
      download: "تنزيل",
      close: "إغلاق",
      jobQueued: "المهمة قيد الانتظار · متابَعة في الذاكرة المحلية",
      jobPrefix: "معرّف المهمة",
    };
  }
  if (lang.startsWith("fr")) {
    return {
      copyUrl: "Copier l'URL",
      copied: "Copié",
      saveToStories: "Enregistrer dans Mes histoires",
      open: "Ouvrir",
      download: "Télécharger",
      close: "Fermer",
      jobQueued: "Tâche en file d'attente · Suivie en mémoire locale",
      jobPrefix: "ID tâche",
    };
  }
  return {
    copyUrl: "Copy URL",
    copied: "Copied",
    saveToStories: "Save to My Stories",
    open: "Open",
    download: "Download",
    close: "Close",
    jobQueued: "Job queued · Tracked in Local Memory",
    jobPrefix: "Job ID",
  };
}

export default function McpMediaPreview({
  output,
  locale,
  onCopy,
  onSaveToStories,
}: McpMediaPreviewProps) {
  const ui = getCopy(locale);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [expandedImage, setExpandedImage] = useState<string | null>(null);

  const safeImages = output.images
    .map((u) => sanitizeMediaUrl(u, { allowDataImage: true }))
    .filter((u): u is string => Boolean(u));
  const safeVideos = output.videos
    .map((u) => sanitizeMediaUrl(u))
    .filter((u): u is string => Boolean(u));
  const safeLinks = output.links
    .map((link) => {
      const url = sanitizeMediaUrl(link.url);
      return url ? { label: link.label, url } : null;
    })
    .filter((l): l is { label: string; url: string } => Boolean(l));

  if (
    safeImages.length === 0 &&
    safeVideos.length === 0 &&
    safeLinks.length === 0 &&
    !output.pendingJobId
  ) {
    return null;
  }

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      onCopy?.(url);
      window.setTimeout(() => {
        setCopiedUrl((cur) => (cur === url ? null : cur));
      }, 1800);
    } catch {
      // Ignore clipboard failures in restricted webviews.
    }
  };

  return (
    <div
      data-testid="mcp-media-preview-strip"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        padding: 10,
        borderTop: "1px solid rgba(255, 255, 255, 0.08)",
        background: "#1B1B1A",
        maxWidth: "100%",
        minWidth: 0,
      }}
    >
      {output.pendingJobId && (
        <div
          data-testid="mcp-media-job-chip"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "6px 10px",
            borderRadius: 999,
            border: "1px solid rgba(234, 179, 46, 0.35)",
            background: "rgba(234, 179, 46, 0.1)",
            color: "#fde68a",
            fontSize: 12,
            maxWidth: "100%",
            minWidth: 0,
          }}
        >
          <Clock size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {ui.jobQueued}
          </span>
          <span
            dir="ltr"
            style={{
              opacity: 0.75,
              fontSize: 11,
              flexShrink: 0,
            }}
          >
            ({ui.jobPrefix}: {output.pendingJobId.slice(0, 14)})
          </span>
        </div>
      )}

      {safeImages.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              safeImages.length === 1
                ? "minmax(0, 1fr)"
                : "repeat(auto-fill, minmax(120px, 1fr))",
            gap: 8,
            maxWidth: "100%",
          }}
        >
          {safeImages.map((src, idx) => (
            <div
              key={`${src.slice(0, 48)}_${idx}`}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                borderRadius: 10,
                border: "1px solid rgba(255, 255, 255, 0.1)",
                background: "#141413",
                overflow: "hidden",
                minWidth: 0,
              }}
            >
              <button
                type="button"
                onClick={() => setExpandedImage(src)}
                style={{
                  border: 0,
                  padding: 0,
                  background: "transparent",
                  cursor: "pointer",
                  width: "100%",
                  display: "block",
                  minHeight: 40,
                }}
                aria-label={ui.open}
              >
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  style={{
                    width: "100%",
                    maxHeight: 240,
                    objectFit: "cover",
                    display: "block",
                  }}
                />
              </button>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  padding: "0 8px 8px",
                }}
              >
                <button
                  type="button"
                  onClick={() => void handleCopy(src)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 5,
                    minHeight: 40,
                    padding: "0 10px",
                    borderRadius: 8,
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    background: "rgba(255, 255, 255, 0.05)",
                    color: "#e4e4e7",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {copiedUrl === src ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedUrl === src ? ui.copied : ui.copyUrl}</span>
                </button>
                {onSaveToStories && (
                  <button
                    type="button"
                    onClick={() => onSaveToStories(src)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                      minHeight: 40,
                      padding: "0 10px",
                      borderRadius: 8,
                      border: "1px solid rgba(96, 165, 250, 0.35)",
                      background: "rgba(96, 165, 250, 0.12)",
                      color: "#bfdbfe",
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    <BookOpen size={13} />
                    <span>{ui.saveToStories}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {safeVideos.length > 0 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            maxWidth: "100%",
          }}
        >
          {safeVideos.map((src, idx) => (
            <div
              key={`${src.slice(0, 48)}_v_${idx}`}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                borderRadius: 10,
                border: "1px solid rgba(255, 255, 255, 0.1)",
                background: "#141413",
                overflow: "hidden",
                minWidth: 0,
              }}
            >
              <video
                src={src}
                controls
                playsInline
                preload="metadata"
                style={{
                  width: "100%",
                  maxHeight: 280,
                  background: "#000",
                  display: "block",
                }}
              />
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  padding: "0 8px 8px",
                }}
              >
                <button
                  type="button"
                  onClick={() => void handleCopy(src)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 5,
                    minHeight: 40,
                    padding: "0 10px",
                    borderRadius: 8,
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    background: "rgba(255, 255, 255, 0.05)",
                    color: "#e4e4e7",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {copiedUrl === src ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedUrl === src ? ui.copied : ui.copyUrl}</span>
                </button>
                <a
                  href={src}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 5,
                    minHeight: 40,
                    padding: "0 10px",
                    borderRadius: 8,
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    background: "rgba(255, 255, 255, 0.05)",
                    color: "#e4e4e7",
                    fontSize: 12,
                    textDecoration: "none",
                  }}
                >
                  <ExternalLink size={13} />
                  <span>{ui.open}</span>
                </a>
                {onSaveToStories && (
                  <button
                    type="button"
                    onClick={() => onSaveToStories(src)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                      minHeight: 40,
                      padding: "0 10px",
                      borderRadius: 8,
                      border: "1px solid rgba(96, 165, 250, 0.35)",
                      background: "rgba(96, 165, 250, 0.12)",
                      color: "#bfdbfe",
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    <BookOpen size={13} />
                    <span>{ui.saveToStories}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {safeLinks.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {safeLinks.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                minHeight: 40,
                padding: "0 11px",
                borderRadius: 8,
                border: "1px solid rgba(255, 255, 255, 0.12)",
                background: "rgba(255, 255, 255, 0.04)",
                color: "#d4d4d8",
                fontSize: 12,
                textDecoration: "none",
                maxWidth: "100%",
                minWidth: 0,
              }}
            >
              <ExternalLink size={13} style={{ flexShrink: 0 }} />
              <span
                style={{
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {link.label}
              </span>
            </a>
          ))}
        </div>
      )}

      {expandedImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setExpandedImage(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 400,
            background: "rgba(0, 0, 0, 0.88)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            gap: 12,
          }}
        >
          <img
            src={expandedImage}
            alt=""
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: "100%",
              maxHeight: "76dvh",
              borderRadius: 12,
              objectFit: "contain",
            }}
          />
          <div
            style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
            onClick={(e) => e.stopPropagation()}
          >
            <a
              href={expandedImage}
              download="mcp-media.png"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                minHeight: 42,
                padding: "0 14px",
                borderRadius: 10,
                border: "1px solid rgba(255, 255, 255, 0.16)",
                background: "#262624",
                color: "#f4f4f5",
                fontSize: 13,
                textDecoration: "none",
              }}
            >
              <Download size={15} />
              <span>{ui.download}</span>
            </a>
            <button
              type="button"
              onClick={() => setExpandedImage(null)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                minHeight: 42,
                padding: "0 14px",
                borderRadius: 10,
                border: "1px solid rgba(255, 255, 255, 0.16)",
                background: "#1B1B1A",
                color: "#f4f4f5",
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              <X size={15} />
              <span>{ui.close}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
