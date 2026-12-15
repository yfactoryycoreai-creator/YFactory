import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  Download,
  Film,
  LoaderCircle,
  Pause,
  Play,
  Scissors,
  SlidersHorizontal,
  Type,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { CodeVideoMediaAsset } from "@/lib/codeVideo";
import { isRtlLanguage } from "@/lib/languages";
import { openYFactoryExportSheet } from "@/lib/yfactoryExportBus";
import {
  buildProjectFromAiEditPlan,
  createVideoEditMediaCache,
  disposeVideoEditMediaCache,
  exportVideoEditProject,
  findVideoClipAtTime,
  getVideoEditDimensions,
  parseAiVideoEditPlan,
  preloadVideoEditProjectMedia,
  renderVideoEditFrame,
  seekVideoElement,
  type AiVideoEditPlan,
  type ChatVideoEditMediaSource,
  type VideoEditMediaCache,
  type VideoEditProject,
} from "@/lib/videoEdit";
import { getVideoEditCopy } from "./videoEditCopy";
import "./video-edit-studio.css";

export type VideoEditSummaryCardProps = {
  rawJson: string;
  locale?: string;
  mediaAssets?: CodeVideoMediaAsset[];
  extraSources?: ChatVideoEditMediaSource[];
  onOpenInStudio?: (plan: AiVideoEditPlan, project?: VideoEditProject) => void;
};

function formatTimecode(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${mins}:${rem.toFixed(1).padStart(4, "0")}`;
}

export const VideoEditSummaryCard = memo(function VideoEditSummaryCard({
  rawJson,
  locale = "en",
  mediaAssets = [],
  extraSources = [],
  onOpenInStudio,
}: VideoEditSummaryCardProps) {
  const isRtl = isRtlLanguage(locale);
  const copy = useMemo(() => getVideoEditCopy(locale), [locale]);
  const parsed = useMemo(() => parseAiVideoEditPlan(rawJson), [rawJson]);

  const project = useMemo<VideoEditProject | null>(() => {
    if (!parsed.ok) return null;
    return buildProjectFromAiEditPlan(parsed.plan, mediaAssets, extraSources);
  }, [parsed, mediaAssets, extraSources]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cacheRef = useRef<VideoEditMediaCache | null>(null);
  const rafRef = useRef<number | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const lastFrameTsRef = useRef<number>(0);
  const playheadRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [mediaReadyTick, setMediaReadyTick] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportErr, setExportErr] = useState("");

  const durationSec = useMemo(() => {
    if (!project) return 0;
    if (project.durationSec > 0) return project.durationSec;
    // Allow previewing text overlays even when no media clips were attached yet
    let overlayMax = 0;
    for (const ov of project.tracks.overlayTrack) {
      overlayMax = Math.max(overlayMax, ov.startSec + ov.durationSec);
    }
    return overlayMax > 0 ? overlayMax : 3;
  }, [project]);

  const dims = useMemo(() => {
    if (!project) return { width: 720, height: 1280 };
    return getVideoEditDimensions(project.aspectRatio, "720p");
  }, [project]);

  // Preload media into an isolated cache and clean up on unmount
  useEffect(() => {
    if (!project) return;
    let cancelled = false;
    const cache = createVideoEditMediaCache();
    cacheRef.current = cache;

    void preloadVideoEditProjectMedia(project, cache).then(() => {
      if (!cancelled) {
        setMediaReadyTick((t) => t + 1);
      }
    });

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (exportAbortRef.current) {
        exportAbortRef.current.abort();
        exportAbortRef.current = null;
      }
      disposeVideoEditMediaCache(cache);
      if (cacheRef.current === cache) {
        cacheRef.current = null;
      }
    };
  }, [project]);

  const drawAtTime = useCallback(
    (timeSec: number, syncVideo = false) => {
      const canvas = canvasRef.current;
      const cache = cacheRef.current;
      if (!canvas || !cache || !project) return;

      if (canvas.width !== dims.width || canvas.height !== dims.height) {
        canvas.width = dims.width;
        canvas.height = dims.height;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const active = findVideoClipAtTime(project, timeSec);
      if (syncVideo && active && active.clip.sourceType === "video" && active.clip.url) {
        const video = cache.videos.get(active.clip.url);
        if (video) {
          void seekVideoElement(video, active.localSourceSec).then(() => {
            if (canvasRef.current && cacheRef.current && project) {
              const nextCtx = canvasRef.current.getContext("2d");
              if (nextCtx) {
                renderVideoEditFrame(nextCtx, project, timeSec, {
                  width: dims.width,
                  height: dims.height,
                  cache: cacheRef.current,
                });
              }
            }
          });
        }
      }

      renderVideoEditFrame(ctx, project, timeSec, {
        width: dims.width,
        height: dims.height,
        cache,
      });
    },
    [project, dims.width, dims.height],
  );

  // Draw initial / scrubbed frame whenever media loads or playhead updates while paused
  useEffect(() => {
    if (!project || isPlaying) return;
    drawAtTime(playheadSec, true);
  }, [project, playheadSec, isPlaying, mediaReadyTick, drawAtTime]);

  // Playback loop via requestAnimationFrame
  useEffect(() => {
    if (!isPlaying || !project) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    lastFrameTsRef.current = performance.now();
    playheadRef.current = playheadSec >= durationSec ? 0 : playheadSec;

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastFrameTsRef.current) / 1000));
      lastFrameTsRef.current = now;
      let next = playheadRef.current + dt;
      if (next >= durationSec) {
        next = 0;
        playheadRef.current = 0;
        setPlayheadSec(0);
        setIsPlaying(false);
        drawAtTime(0, true);
        return;
      }
      playheadRef.current = next;
      setPlayheadSec(next);

      const cache = cacheRef.current;
      if (cache && project) {
        const active = findVideoClipAtTime(project, next);
        if (active && active.clip.sourceType === "video" && active.clip.url) {
          const video = cache.videos.get(active.clip.url);
          if (video && Math.abs(video.currentTime - active.localSourceSec) > 0.14) {
            try {
              video.currentTime = active.localSourceSec;
            } catch {
              // ignore seek error during playback
            }
          }
        }
      }

      drawAtTime(next, false);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, project, durationSec, drawAtTime]);

  const handleTogglePlay = () => {
    if (!project) return;
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      if (playheadSec >= durationSec - 0.05) {
        setPlayheadSec(0);
        playheadRef.current = 0;
      }
      setIsPlaying(true);
    }
  };

  const handleScrub = (val: number) => {
    const clamped = Math.max(0, Math.min(durationSec, val));
    setIsPlaying(false);
    playheadRef.current = clamped;
    setPlayheadSec(clamped);
    drawAtTime(clamped, true);
  };

  const handleExport = async () => {
    if (!project || exporting) return;
    setIsPlaying(false);
    setExportErr("");
    setExportPct(0);
    setExporting(true);
    const ctrl = new AbortController();
    exportAbortRef.current = ctrl;

    try {
      const result = await exportVideoEditProject(
        project,
        { quality: "720p" },
        (prog) => {
          setExportPct(Math.round(prog.progress * 100));
        },
        ctrl.signal,
      );
      if (ctrl.signal.aborted) return;

      openYFactoryExportSheet({
        title: project.title || copy.studioTitlePlaceholder,
        baseFilename: project.title || "yfactory-edit",
        extension: result.extension,
        formatBadge: result.extension.toUpperCase(),
        mimeType: result.mimeType,
        prepare: () => ({
          blob: result.file,
          filename: result.filename,
          mimeType: result.mimeType,
          summaryMeta: {
            detailLines: [
              copy.exportDetailDuration(formatTimecode(result.durationSec)),
              copy.exportDetailResolution(result.width, result.height),
            ],
          },
        }),
      });
    } catch (err) {
      if (!ctrl.signal.aborted) {
        setExportErr(err instanceof Error && err.message ? err.message : copy.exportErrorGeneric);
      }
    } finally {
      if (exportAbortRef.current === ctrl) {
        exportAbortRef.current = null;
      }
      setExporting(false);
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
    exportAbortRef.current = null;
    setExporting(false);
  };

  if (!parsed.ok || !project) {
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
            className="yf-ve-summary-secondary-btn"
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
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>{copy.inlineFineTuneBtn}</span>
          </button>
        )}
      </div>
    );
  }

  const { plan } = parsed;
  const hasMediaClips = project.tracks.videoTrack.length > 0;

  // Build concise list of applied AI edits for the collapsible <details> section
  const editSummaryItems: string[] = [];
  if (project.tracks.videoTrack.length > 0) {
    editSummaryItems.push(copy.summaryClipsCount(project.tracks.videoTrack.length));
  }
  for (const clip of plan.clips) {
    if (clip.trimStartSec !== undefined || clip.trimEndSec !== undefined) {
      editSummaryItems.push(
        copy.inlineTrimSummary(
          (clip.trimStartSec ?? 0).toFixed(1),
          (clip.trimEndSec ?? durationSec).toFixed(1),
        ),
      );
    }
    if (clip.splitAtSec !== undefined) {
      editSummaryItems.push(copy.inlineSplitSummary(clip.splitAtSec.toFixed(1)));
    }
  }
  if (plan.globalFilter && plan.globalFilter !== "none") {
    editSummaryItems.push(`${copy.summaryFilterLabel}: ${copy.filters[plan.globalFilter]}`);
  }
  if (plan.globalSpeed && plan.globalSpeed !== 1) {
    editSummaryItems.push(`${copy.summarySpeedLabel}: ${plan.globalSpeed}x`);
  }
  if (plan.audio?.muted) {
    editSummaryItems.push(copy.inlineAudioMuted);
  } else if (typeof plan.audio?.volume === "number" && plan.audio.volume !== 1) {
    editSummaryItems.push(copy.inlineAudioVolume(Math.round(plan.audio.volume * 100)));
  }
  if (plan.textOverlays.length > 0) {
    editSummaryItems.push(copy.summaryOverlaysCount(plan.textOverlays.length));
  }

  const aspectCss =
    project.aspectRatio === "16:9"
      ? "16 / 9"
      : project.aspectRatio === "1:1"
        ? "1 / 1"
        : "9 / 16";

  return (
    <div
      className="yf-ve-summary-card yf-ve-inline-player"
      dir={isRtl ? "rtl" : "ltr"}
      data-testid="video-edit-summary-card"
    >
      <div className="yf-ve-summary-head">
        <span className="yf-ve-summary-badge">
          <Scissors size={13} aria-hidden="true" />
          <span>{copy.inlinePlayerBadge}</span>
        </span>
        <span className="yf-ve-summary-chip" dir="ltr">
          {plan.aspectRatio} · {formatTimecode(durationSec)}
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

      {/* Live Interactive Canvas Preview */}
      <div className="yf-ve-inline-stage">
        <div
          className={`yf-ve-inline-canvas-wrap${project.aspectRatio === "9:16" ? " is-portrait" : ""}`}
          style={{ aspectRatio: aspectCss }}
        >
          <canvas
            ref={canvasRef}
            width={dims.width}
            height={dims.height}
            className="yf-ve-canvas"
            onClick={handleTogglePlay}
          />
        </div>
        {!hasMediaClips && (
          <p className="yf-ve-inline-no-media" dir="auto">
            {copy.inlineNoMediaHint}
          </p>
        )}
      </div>

      {/* Transport Bar: Play/Pause + Scrub Bar + Duration */}
      <div className="yf-ve-inline-transport" dir="ltr">
        <button
          type="button"
          className="yf-ve-play-btn"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? copy.pause : copy.play}
          data-testid="button-inline-video-edit-play"
        >
          {isPlaying ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0.1, durationSec)}
          step={0.05}
          value={Math.min(playheadSec, durationSec)}
          onChange={(e) => handleScrub(Number(e.target.value))}
          className="yf-ve-scrubber"
          aria-label={copy.play}
        />
        <span className="yf-ve-timecode">
          {formatTimecode(playheadSec)} / {formatTimecode(durationSec)}
        </span>
      </div>

      {/* Collapsible Summary of What the AI Edited */}
      {(editSummaryItems.length > 0 || plan.textOverlays.length > 0) && (
        <details className="yf-ve-inline-details">
          <summary className="yf-ve-inline-details-summary">
            <span>{copy.inlineWhatEdited}</span>
            <ChevronDown size={15} className="yf-ve-inline-details-chevron" aria-hidden="true" />
          </summary>
          <div className="yf-ve-inline-details-body">
            <div className="yf-ve-summary-chips">
              {project.tracks.videoTrack.length > 0 && (
                <span className="yf-ve-summary-chip">
                  <Film size={12} style={{ display: "inline", marginInlineEnd: 4 }} aria-hidden="true" />
                  {copy.summaryClipsCount(project.tracks.videoTrack.length)}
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
                  {copy.summaryFilterLabel}: {copy.filters[plan.globalFilter]}
                </span>
              )}
              {plan.globalSpeed && plan.globalSpeed !== 1 && (
                <span className="yf-ve-summary-chip" dir="ltr">
                  {copy.summarySpeedLabel}: {plan.globalSpeed}x
                </span>
              )}
              {plan.audio?.muted && (
                <span className="yf-ve-summary-chip">
                  <VolumeX size={12} style={{ display: "inline", marginInlineEnd: 4 }} aria-hidden="true" />
                  {copy.inlineAudioMuted}
                </span>
              )}
              {!plan.audio?.muted && typeof plan.audio?.volume === "number" && plan.audio.volume !== 1 && (
                <span className="yf-ve-summary-chip">
                  <Volume2 size={12} style={{ display: "inline", marginInlineEnd: 4 }} aria-hidden="true" />
                  {copy.inlineAudioVolume(Math.round(plan.audio.volume * 100))}
                </span>
              )}
            </div>
            {editSummaryItems.length > 0 && (
              <ul className="yf-ve-inline-edit-list">
                {editSummaryItems.map((line, i) => (
                  <li key={i} dir="auto">{line}</li>
                ))}
              </ul>
            )}
            {plan.textOverlays.length > 0 && (
              <div className="yf-ve-summary-overlays">
                {plan.textOverlays.slice(0, 4).map((ov, idx) => (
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
          </div>
        </details>
      )}

      {exportErr && (
        <p className="yf-ve-inline-error" role="alert" dir="auto">
          {exportErr}
        </p>
      )}

      {/* Primary Warm-Gold Export Video + Subtle Secondary Fine-Tune Manually */}
      <div className="yf-ve-inline-actions">
        {exporting ? (
          <div className="yf-ve-inline-export-progress">
            <span className="yf-ve-inline-export-status">
              <LoaderCircle size={15} className="loading-spinner" aria-hidden="true" />
              <span>{copy.renderingLabel(exportPct)}</span>
            </span>
            <button
              type="button"
              className="yf-ve-summary-secondary-btn"
              onClick={handleCancelExport}
              aria-label={copy.cancelExport}
            >
              <X size={15} aria-hidden="true" />
              <span>{copy.cancelExport}</span>
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="yf-ve-summary-open-btn yf-ve-inline-export-btn"
              onClick={() => void handleExport()}
              disabled={!hasMediaClips && plan.textOverlays.length === 0}
              data-testid="button-inline-video-edit-export"
            >
              <Download size={16} aria-hidden="true" />
              <span>{copy.inlineExportBtn}</span>
            </button>
            {onOpenInStudio && (
              <button
                type="button"
                className="yf-ve-summary-secondary-btn"
                onClick={() => onOpenInStudio(plan, project)}
                data-testid="button-open-video-edit-studio"
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                <span>{copy.inlineFineTuneBtn}</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
});
