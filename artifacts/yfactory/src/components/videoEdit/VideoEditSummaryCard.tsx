import { memo, useMemo } from "react";
import { AlertCircle, Film, Scissors, SlidersHorizontal, Type } from "lucide-react";
import { isRtlLanguage } from "@/lib/languages";
import {
  parseAiVideoEditPlan,
  type AiVideoEditPlan,
} from "@/lib/videoEdit";
import { getVideoEditCopy } from "./videoEditCopy";
import "./video-edit-studio.css";

export type VideoEditSummaryCardProps = {
  rawJson: string;
  locale?: string;
  onOpenInStudio?: (plan: AiVideoEditPlan) => void;
};

export const VideoEditSummaryCard = memo(function VideoEditSummaryCard({
  rawJson,
  locale = "en",
  onOpenInStudio,
}: VideoEditSummaryCardProps) {
  const isRtl = isRtlLanguage(locale);
  const copy = useMemo(() => getVideoEditCopy(locale), [locale]);
  const parsed = useMemo(() => parseAiVideoEditPlan(rawJson), [rawJson]);

  if (!parsed.ok) {
    return (
      <div
        className="yf-ve-summary-card"
        dir={isRtl ? "rtl" : "ltr"}
        data-testid="video-edit-summary-error"
      >
        <div className="yf-ve-summary-head">
          <span className="yf-ve-summary-badge">
            <AlertCircle size={13} aria-hidden="true" />
            <span>{copy.summaryInvalidTitle}</span>
          </span>
        </div>
        <p className="yf-ve-summary-desc">{copy.summaryInvalidSub}</p>
        {onOpenInStudio && (
          <button
            type="button"
            className="yf-ve-summary-open-btn"
            onClick={() =>
              onOpenInStudio({
                title: copy.studioTitlePlaceholder,
                aspectRatio: "9:16",
                clips: [],
                textOverlays: [],
              })
            }
            data-testid="button-open-video-edit-studio-fallback"
          >
            <Scissors size={16} aria-hidden="true" />
            <span>{copy.summaryCardOpenBtn}</span>
          </button>
        )}
      </div>
    );
  }

  const { plan } = parsed;

  return (
    <div
      className="yf-ve-summary-card"
      dir={isRtl ? "rtl" : "ltr"}
      data-testid="video-edit-summary-card"
    >
      <div className="yf-ve-summary-head">
        <span className="yf-ve-summary-badge">
          <Scissors size={13} aria-hidden="true" />
          <span>{copy.summaryCardBadge}</span>
        </span>
        <span className="yf-ve-summary-chip" dir="ltr">
          {plan.aspectRatio}
        </span>
      </div>

      <h4 className="yf-ve-summary-title" dir="auto">
        {plan.title}
      </h4>

      {plan.summary && (
        <p className="yf-ve-summary-desc" dir="auto">
          {plan.summary}
        </p>
      )}

      <div className="yf-ve-summary-chips">
        {plan.clips.length > 0 && (
          <span className="yf-ve-summary-chip">
            <Film size={12} style={{ display: "inline", marginInlineEnd: 4 }} aria-hidden="true" />
            {copy.summaryClipsCount(plan.clips.length)}
          </span>
        )}
        {plan.textOverlays.length > 0 && (
          <span className="yf-ve-summary-chip">
            <Type size={12} style={{ display: "inline", marginInlineEnd: 4 }} aria-hidden="true" />
            {copy.summaryOverlaysCount(plan.textOverlays.length)}
          </span>
        )}
        {plan.globalFilter && plan.globalFilter !== "none" && (
          <span className="yf-ve-summary-chip">
            <SlidersHorizontal size={12} style={{ display: "inline", marginInlineEnd: 4 }} aria-hidden="true" />
            {copy.summaryFilterLabel}: {copy.filters[plan.globalFilter]}
          </span>
        )}
        {plan.globalSpeed && plan.globalSpeed !== 1 && (
          <span className="yf-ve-summary-chip" dir="ltr">
            {copy.summarySpeedLabel}: {plan.globalSpeed}x
          </span>
        )}
      </div>

      {plan.textOverlays.length > 0 && (
        <div className="yf-ve-summary-overlays">
          {plan.textOverlays.slice(0, 3).map((ov, idx) => (
            <div key={idx} className="yf-ve-summary-overlay-row">
              <span dir="auto" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                “{ov.text}”
              </span>
              <span dir="ltr" style={{ opacity: 0.72, flexShrink: 0 }}>
                {(ov.startSec ?? 0).toFixed(1)}s · {(ov.durationSec ?? 3).toFixed(1)}s
              </span>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        className="yf-ve-summary-open-btn"
        onClick={() => onOpenInStudio?.(plan)}
        disabled={!onOpenInStudio}
        data-testid="button-open-video-edit-studio"
      >
        <Scissors size={16} aria-hidden="true" />
        <span>{copy.summaryCardOpenBtn}</span>
      </button>
    </div>
  );
});
