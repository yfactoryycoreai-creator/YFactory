import { memo, useMemo, useRef } from "react";
import { ChevronRight } from "lucide-react";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import { SourceFavicon } from "@/components/chat/SourceActionSheet";
import { BACK_PRIORITY } from "@/lib/platform/backStack";
import type { TurnSource } from "@/lib/ysearch/citations";

export type SourcesListSheetProps = {
  open: boolean;
  sources: TurnSource[];
  locale: string;
  dir: "rtl" | "ltr";
  onClose: () => void;
  onSelectSource: (source: TurnSource) => void;
};

const SourceRow = memo(function SourceRow({
  source,
  officialLabel,
  onSelect,
}: {
  source: TurnSource;
  officialLabel: string;
  onSelect: (source: TurnSource) => void;
}) {
  const timerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const dateLabel = source.updatedDate || source.publishedDate || "";

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  return (
    <button
      type="button"
      className="yf-src-list-row"
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        longPressedRef.current = false;
        startPosRef.current = { x: e.clientX, y: e.clientY };
        clearTimer();
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          longPressedRef.current = true;
          onSelect(source);
        }, 380);
      }}
      onPointerMove={(e) => {
        const s = startPosRef.current;
        if (!s || timerRef.current === null) return;
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) {
          clearTimer();
        }
      }}
      onPointerUp={clearTimer}
      onPointerCancel={clearTimer}
      onClick={() => {
        if (longPressedRef.current) {
          longPressedRef.current = false;
          return;
        }
        onSelect(source);
      }}
    >
      <SourceFavicon faviconUrl={source.faviconUrl} domain={source.domain} size={24} />
      <span className="yf-src-list-text">
        <strong dir="auto">{source.title}</strong>
        <span className="yf-src-list-meta-line">
          <small dir="ltr">[{source.index}] · {source.domain}</small>
          {source.isOfficial && (
            <span className="yf-src-official-badge">{officialLabel}</span>
          )}
          {dateLabel && (
            <span className="yf-src-date-badge" dir="ltr">{dateLabel}</span>
          )}
        </span>
      </span>
      <ChevronRight size={16} className="yf-src-list-chevron rtl:rotate-180" aria-hidden="true" />
    </button>
  );
});

export default function SourcesListSheet({
  open,
  sources,
  locale,
  dir,
  onClose,
  onSelectSource,
}: SourcesListSheetProps) {
  const lower = locale.toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  const tr = (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en);
  const officialLabel = isAr ? "رسمي" : isFr ? "Officiel" : "Official";

  const { cited, explored, showSections } = useMemo(() => {
    const citedList: TurnSource[] = [];
    const exploredList: TurnSource[] = [];
    for (const s of sources) {
      if (s.citedInText) citedList.push(s);
      else exploredList.push(s);
    }
    return {
      cited: citedList,
      explored: exploredList,
      showSections: citedList.length > 0 && exploredList.length > 0,
    };
  }, [sources]);

  return (
    <SmoothBottomSheet
      open={open}
      title={tr(
        `المصادر (${sources.length})`,
        `Sources (${sources.length})`,
        `Sources (${sources.length})`,
      )}
      dir={dir}
      locale={locale}
      initialHeight="tall"
      backPriority={BACK_PRIORITY.sheet}
      testId="chat-sources-sheet"
      onClose={onClose}
    >
      {showSections ? (
        <div className="yf-src-list-sections">
          <div className="yf-src-list-group">
            <h3 className="yf-src-list-heading">
              {tr("المصادر المُستشهد بها", "Sources citées", "Cited Sources")}
            </h3>
            <div className="yf-src-list-rows">
              {cited.map((src, idx) => (
                <SourceRow key={`${src.id}_c_${idx}`} source={src} onSelect={onSelectSource} officialLabel={officialLabel} />
              ))}
            </div>
          </div>

          <div className="yf-src-list-group">
            <h3 className="yf-src-list-heading">
              {tr("مصادر أخرى تم استكشافها", "Autres sources explorées", "Other Explored Sources")}
            </h3>
            <div className="yf-src-list-rows">
              {explored.map((src, idx) => (
                <SourceRow key={`${src.id}_e_${idx}`} source={src} onSelect={onSelectSource} officialLabel={officialLabel} />
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="yf-src-list-rows">
          {sources.map((src, idx) => (
            <SourceRow key={`${src.id}_${idx}`} source={src} onSelect={onSelectSource} officialLabel={officialLabel} />
          ))}
        </div>
      )}
    </SmoothBottomSheet>
  );
}
