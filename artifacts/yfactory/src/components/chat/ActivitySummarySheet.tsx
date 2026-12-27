import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Clapperboard,
  FileText,
  Image as ImageIcon,
  Search,
  StickyNote,
  Wrench,
} from "lucide-react";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import { SourceFavicon } from "@/components/chat/SourceActionSheet";
import { BrokenRingLoader, OrbitPairLoader } from "@/components/ui/ActivityLoaders";
import { useBackEntry } from "@/hooks/use-back-entry";
import { BACK_PRIORITY } from "@/lib/platform/backStack";
import {
  derivePublisherLabel,
  type TurnActivityStep,
  type TurnSource,
} from "@/lib/ysearch/citations";
import { extractCleanSearchQuery } from "@/lib/ysearch/queryPlanner";

export type ActivitySummarySheetProps = {
  open: boolean;
  steps: TurnActivityStep[];
  isStreaming: boolean;
  locale: string;
  dir: "rtl" | "ltr";
  onClose: () => void;
  onSelectSource: (source: TurnSource) => void;
};

function inferToolIcon(step: TurnActivityStep) {
  const hint = `${step.type} ${step.label} ${step.detail ?? ""}`.toLowerCase();
  if (step.type === "web_search" || hint.includes("search") || hint.includes("بحث")) {
    return <Search size={14} aria-hidden="true" />;
  }
  if (hint.includes("ymotion") || hint.includes("motion") || hint.includes("higgsfield") || hint.includes("video")) {
    return <Clapperboard size={14} aria-hidden="true" />;
  }
  if (hint.includes("story") || hint.includes("stories") || hint.includes("قصة") || hint.includes("histoire")) {
    return <BookOpen size={14} aria-hidden="true" />;
  }
  if (hint.includes("note") || hint.includes("ynotes") || hint.includes("ملاحظة")) {
    return <StickyNote size={14} aria-hidden="true" />;
  }
  if (hint.includes("image") || hint.includes("صورة")) {
    return <ImageIcon size={14} aria-hidden="true" />;
  }
  if (step.type === "page_read" || step.type === "file_created" || hint.includes("yapp") || hint.includes("mini-app")) {
    return <FileText size={14} aria-hidden="true" />;
  }
  return <Wrench size={14} aria-hidden="true" />;
}

export default function ActivitySummarySheet({
  open,
  steps,
  isStreaming,
  locale,
  dir,
  onClose,
  onSelectSource,
}: ActivitySummarySheetProps) {
  const [activeSearchStepId, setActiveSearchStepId] = useState<string | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) {
      setActiveSearchStepId(null);
      setExpandedSteps({});
    }
  }, [open]);

  const activeSearchStep = activeSearchStepId
    ? steps.find((s) => s.id === activeSearchStepId && s.type === "web_search") ?? null
    : null;

  useBackEntry(
    Boolean(open && activeSearchStep),
    () => setActiveSearchStepId(null),
    { priority: BACK_PRIORITY.sheet + 1 },
  );

  const lower = locale.toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  const tr = (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en);

  const title = activeSearchStep
    ? tr("نتائج البحث", "Résultats de recherche", "Search results")
    : tr("ملخص", "Résumé", "Summary");

  const renderNodeIcon = (step: TurnActivityStep) => {
    const running = step.status === "running" && isStreaming;
    if (step.status === "error") {
      return <AlertCircle size={14} className="yf-act-icon-err" aria-hidden="true" />;
    }
    if (running) {
      return step.type === "thinking" ? (
        <OrbitPairLoader size={14} color="#E5A93B" speed={1.4} />
      ) : (
        <BrokenRingLoader size={14} color="#E5A93B" speed={1.3} />
      );
    }
    if (step.type === "thinking") {
      return <span className="yf-kimi-timeline-dot" aria-hidden="true" />;
    }
    return inferToolIcon(step);
  };

  return (
    <SmoothBottomSheet
      open={open}
      title={title}
      dir={dir}
      locale={locale}
      initialHeight="tall"
      backPriority={BACK_PRIORITY.sheet}
      testId="chat-summary-sheet"
      onClose={onClose}
    >
      {activeSearchStep ? (
        <div className="yf-drill-panel" key={`search-${activeSearchStep.id}`}>
          <div className="yf-act-drill-head">
            <button
              type="button"
              className="yf-act-back-btn"
              onClick={() => setActiveSearchStepId(null)}
              aria-label={tr("رجوع للملخص", "Retour au résumé", "Back to summary")}
            >
              <ArrowLeft size={17} className="rtl:rotate-180" aria-hidden="true" />
            </button>
            <div className="yf-act-drill-query-wrap">
              <strong
                className="text-xs text-muted-foreground line-clamp-2"
                dir="auto"
              >
                {extractCleanSearchQuery(
                  activeSearchStep.query || activeSearchStep.label,
                  undefined,
                  220,
                ) || activeSearchStep.label}
              </strong>
              <small>
                {tr(
                  `${activeSearchStep.results?.length ?? 0} مواقع`,
                  `${activeSearchStep.results?.length ?? 0} sites`,
                  `${activeSearchStep.results?.length ?? 0} results`,
                )}
              </small>
            </div>
          </div>

          <div className="yf-src-list-rows">
            {(activeSearchStep.results ?? []).map((item, idx) => {
              const dateLabel = item.updatedDate || item.publishedDate || "";
              return (
                <button
                  key={`${item.url}_${idx}`}
                  type="button"
                  className="yf-src-list-row"
                  onClick={() =>
                    onSelectSource({
                      id: `drill_${activeSearchStep.id}_${idx}`,
                      index: idx + 1,
                      title: item.title || item.domain,
                      url: item.url,
                      domain: item.domain,
                      publisherLabel: derivePublisherLabel(item.domain, item.url),
                      ...(item.snippet ? { snippet: item.snippet } : {}),
                      ...(item.faviconUrl ? { faviconUrl: item.faviconUrl } : {}),
                      ...(item.publishedDate ? { publishedDate: item.publishedDate } : {}),
                      ...(item.updatedDate ? { updatedDate: item.updatedDate } : {}),
                      ...(item.isOfficial ? { isOfficial: true } : {}),
                      citedInText: false,
                    })
                  }
                >
                  <SourceFavicon faviconUrl={item.faviconUrl} domain={item.domain} size={24} />
                  <span className="yf-src-list-text">
                    <strong dir="auto">{item.title || item.domain}</strong>
                    <span className="yf-src-list-meta-line">
                      <small dir="ltr">{item.domain}</small>
                      {item.isOfficial && (
                        <span className="yf-src-official-badge">
                          {tr("رسمي", "Officiel", "Official")}
                        </span>
                      )}
                      {dateLabel && (
                        <span className="yf-src-date-badge" dir="ltr">{dateLabel}</span>
                      )}
                    </span>
                  </span>
                  <ChevronRight
                    size={15}
                    className="yf-src-list-chevron rtl:rotate-180"
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>
      ) : steps.length === 0 ? (
        <p className="yf-act-empty">
          {tr(
            "لا توجد خطوات إضافية في هذه الرسالة.",
            "Aucune étape supplémentaire pour ce message.",
            "No additional tool or search steps for this turn.",
          )}
        </p>
      ) : (
        <div className="yf-kimi-summary-timeline yf-drill-panel" key="summary-root">
          {steps.map((step) => {
            const hasSearchResults =
              step.type === "web_search" && Boolean(step.results && step.results.length > 0);
            const hasPageLink = step.type === "page_read" && Boolean(step.url);
            const hasExpandableDetail = Boolean(step.detail?.trim());
            const isOpen = Boolean(expandedSteps[step.id]);
            const isInteractive = hasSearchResults || hasPageLink || hasExpandableDetail;

            const inner = (
              <>
                <span
                  className={`yf-kimi-timeline-node${step.type !== "thinking" ? " is-icon" : " is-dot"}`}
                  aria-hidden="true"
                >
                  {renderNodeIcon(step)}
                </span>
                <span className="yf-kimi-timeline-content">
                  <span className="yf-act-row-main">
                    <span
                      className={`yf-kimi-timeline-label${step.type !== "thinking" ? " is-tool-title" : ""}`}
                      dir="auto"
                    >
                      {step.label}
                    </span>
                    {hasSearchResults && (
                      <span className="yf-act-count-badge">
                        {step.results!.length}
                      </span>
                    )}
                    {isInteractive && (
                      <ChevronRight
                        size={15}
                        className={`yf-act-row-chevron rtl:rotate-180${hasExpandableDetail && isOpen ? " is-open" : ""}`}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  {step.domain && step.type === "page_read" && (
                    <span className="yf-act-row-sub" dir="ltr">
                      {step.domain}
                    </span>
                  )}
                  {step.status === "error" && step.detail && !isOpen && (
                    <span className="yf-kimi-timeline-note is-failed" dir="auto">
                      {step.detail.slice(0, 140)}
                    </span>
                  )}
                </span>
              </>
            );

            return (
              <div
                key={step.id}
                className={`yf-kimi-timeline-row is-${step.status === "error" ? "failed" : step.status === "running" && isStreaming ? "running" : "completed"}${step.type !== "thinking" ? " is-action" : " is-status"}`}
              >
                {isInteractive ? (
                  <button
                    type="button"
                    className="yf-kimi-timeline-head is-expandable"
                    aria-expanded={hasExpandableDetail ? isOpen : undefined}
                    onClick={() => {
                      if (hasSearchResults) {
                        setActiveSearchStepId(step.id);
                        return;
                      }
                      if (hasPageLink && step.url) {
                        const dom = step.domain || "";
                        onSelectSource({
                          id: `page_${step.id}`,
                          index: 1,
                          title: step.label,
                          url: step.url,
                          domain: dom,
                          publisherLabel: derivePublisherLabel(dom, step.url),
                          citedInText: false,
                        });
                        return;
                      }
                      if (hasExpandableDetail) {
                        setExpandedSteps((prev) => ({
                          ...prev,
                          [step.id]: !prev[step.id],
                        }));
                      }
                    }}
                  >
                    {inner}
                  </button>
                ) : (
                  <div className="yf-kimi-timeline-head is-static">{inner}</div>
                )}

                {hasExpandableDetail && isOpen && step.detail && (
                  <div className="yf-kimi-timeline-detail" dir="auto">
                    {step.detail}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </SmoothBottomSheet>
  );
}
