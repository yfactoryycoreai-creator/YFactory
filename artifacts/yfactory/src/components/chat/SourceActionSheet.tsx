import { useEffect, useState } from "react";
import { Copy, ExternalLink, Share2 } from "lucide-react";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import { isSafeExternalUrl } from "@/lib/chatMessageUtils";
import { BACK_PRIORITY } from "@/lib/platform/backStack";
import { isNativePlatform } from "@/lib/platform/isNative";
import type { TurnSource } from "@/lib/ysearch/citations";

export type SourceActionSheetProps = {
  sources: TurnSource[] | null;
  locale: string;
  dir: "rtl" | "ltr";
  onClose: () => void;
  onCopied: (url: string) => void;
};

export function SourceFavicon({
  faviconUrl,
  domain,
  size = 22,
}: {
  faviconUrl?: string;
  domain: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const initial = (domain.replace(/^www\./i, "").charAt(0) || "W").toUpperCase();

  if (!faviconUrl || failed) {
    return (
      <span
        className="yf-src-favicon-fallback"
        style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.48)) }}
        aria-hidden="true"
      >
        {initial}
      </span>
    );
  }

  return (
    <img
      src={faviconUrl}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className="yf-src-favicon"
      style={{ width: size, height: size }}
      onError={() => setFailed(true)}
    />
  );
}

export default function SourceActionSheet({
  sources,
  locale,
  dir,
  onClose,
  onCopied,
}: SourceActionSheetProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [sources]);

  const lower = locale.toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  const tr = (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en);

  const list = sources ?? [];
  const active = list[activeIndex] ?? list[0] ?? null;

  const handleCopy = async () => {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(active.url);
      onCopied(active.url);
    } catch {
      // Ignore clipboard failures
    }
    onClose();
  };

  const handleShare = async () => {
    if (!active) return;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: active.title, url: active.url });
        onClose();
        return;
      }
      if (isNativePlatform()) {
        const { Share } = await import("@capacitor/share");
        await Share.share({ title: active.title, url: active.url });
        onClose();
        return;
      }
    } catch {
      // User dismissed share or API unavailable; fall through to copy only if unsupported
    }
    try {
      await navigator.clipboard.writeText(active.url);
      onCopied(active.url);
    } catch {
      // ignore
    }
    onClose();
  };

  const handleOpen = () => {
    if (!active || !isSafeExternalUrl(active.url)) {
      onClose();
      return;
    }
    window.open(active.url, "_blank", "noopener,noreferrer");
    onClose();
  };

  return (
    <SmoothBottomSheet
      open={Boolean(active)}
      title={active ? active.publisherLabel : tr("المصدر", "Source", "Source")}
      dir={dir}
      locale={locale}
      initialHeight="compact"
      backPriority={BACK_PRIORITY.sheet + 2}
      testId="chat-source-action-sheet"
      onClose={onClose}
    >
      {active && (
        <div className="yf-src-action-body">
          {list.length > 1 && (
            <div className="yf-src-cluster-strip" role="tablist" aria-label={tr("المصادر", "Sources", "Sources")}>
              {list.map((src, idx) => (
                <button
                  key={`${src.id}_${idx}`}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeIndex}
                  className={`yf-src-cluster-pill${idx === activeIndex ? " is-active" : ""}`}
                  onClick={() => setActiveIndex(idx)}
                >
                  <SourceFavicon faviconUrl={src.faviconUrl} domain={src.domain} size={15} />
                  <span dir="ltr">{src.publisherLabel}</span>
                </button>
              ))}
            </div>
          )}

          <div className="yf-src-action-card">
            <div className="yf-src-action-meta-row">
              <SourceFavicon faviconUrl={active.faviconUrl} domain={active.domain} size={28} />
              <div className="yf-src-action-meta-text">
                <strong dir="auto">{active.title}</strong>
                <span className="yf-src-list-meta-line">
                  <span dir="ltr">{active.domain}</span>
                  {active.isOfficial && (
                    <span className="yf-src-official-badge">
                      {tr("رسمي", "Officiel", "Official")}
                    </span>
                  )}
                  {(active.updatedDate || active.publishedDate) && (
                    <span className="yf-src-date-badge" dir="ltr">
                      {active.updatedDate || active.publishedDate}
                    </span>
                  )}
                </span>
              </div>
            </div>
            {active.snippet && (
              <p className="yf-src-action-snippet" dir="auto">
                {active.snippet}
              </p>
            )}
          </div>

          <div className="yf-src-action-buttons">
            <button
              type="button"
              className="yf-src-action-btn"
              onClick={() => void handleCopy()}
              data-testid="button-source-copy"
            >
              <Copy size={17} aria-hidden="true" />
              <span>{tr("نسخ الرابط", "Copier le lien", "Copy link")}</span>
            </button>
            <button
              type="button"
              className="yf-src-action-btn"
              onClick={() => void handleShare()}
              data-testid="button-source-share"
            >
              <Share2 size={17} aria-hidden="true" />
              <span>{tr("مشاركة", "Partager", "Share")}</span>
            </button>
            <button
              type="button"
              className="yf-src-action-btn is-primary"
              onClick={handleOpen}
              data-testid="button-source-open"
            >
              <ExternalLink size={17} aria-hidden="true" />
              <span>{tr("فتح الرابط", "Ouvrir le lien", "Open link")}</span>
            </button>
          </div>
        </div>
      )}
    </SmoothBottomSheet>
  );
}
