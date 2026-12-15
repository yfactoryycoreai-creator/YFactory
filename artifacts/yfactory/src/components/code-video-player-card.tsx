import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  Download,
  Film,
  LoaderCircle,
  Maximize2,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Scissors,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useModalHistory } from "@/hooks/use-modal-history";
import {
  buildCodeVideoClipDescriptor,
  exportCodeVideoToBlob,
  getCodeVideoDimensions,
  getCodeVideoTotalDuration,
  inspectStreamingCodeVideo,
  parseCodeVideoSpec,
  preloadCodeVideoMedia,
  renderCodeVideoFrame,
  type CodeVideoAspectRatio,
  type CodeVideoAudioMode,
  type CodeVideoClipDescriptor,
  type CodeVideoMediaAsset,
  type CodeVideoQuality,
  type CodeVideoSpec,
  type CompiledProceduralScript,
  type LoadedMediaMap,
} from "@/lib/codeVideo";
import { createAssetUrlScope } from "@/lib/agent/assetBridge";
import { isRtlLanguage } from "@/lib/languages";
import { openYFactoryExportSheet } from "@/lib/yfactoryExportBus";
import "./code-video-player-card.css";

type CodeVideoCopy = {
  buildingTitle: string;
  buildingScenes: (count: number) => string;
  buildingSub: string;
  previewTab: string;
  codeTab: string;
  play: string;
  pause: string;
  loop: string;
  fullscreen: string;
  closeFullscreen: string;
  quality720: string;
  quality1080: string;
  exportVideo: string;
  renderingVideo: (pct: number) => string;
  cancelExport: string;
  exportError: string;
  copyJson: string;
  copiedJson: string;
  applyJson: string;
  resetJson: string;
  appliedBadge: string;
  invalidTitle: string;
  invalidSub: string;
  fixJsonBtn: string;
  audioSilent: string;
  audioAmbient: string;
  audioCustom: string;
  audioClear: string;
  videoEditHook: string;
  scenesCount: (n: number) => string;
  exportDetailDuration: (s: string) => string;
  exportDetailResolution: (w: number, h: number) => string;
};

function getCodeVideoCopy(locale: string): CodeVideoCopy {
  const lower = locale.toLowerCase();
  if (lower.startsWith("ar")) {
    return {
      buildingTitle: "جارٍ بناء مشاهد الفيديو...",
      buildingScenes: (n) => (n > 0 ? `${n} مشاهد تم إعدادها` : "تجهيز المخطط الزمني..."),
      buildingSub: "محرك الفيديو بالكود يجهّز المشاهد محلياً داخل المتصفح.",
      previewTab: "معاينة",
      codeTab: "الكود / JSON",
      play: "تشغيل",
      pause: "إيقاف مؤقت",
      loop: "تكرار",
      fullscreen: "ملء الشاشة",
      closeFullscreen: "إغلاق ملء الشاشة",
      quality720: "720p سريع",
      quality1080: "1080p HD",
      exportVideo: "تصدير الفيديو",
      renderingVideo: (pct) => `جارٍ تصدير الفيديو... ${pct}%`,
      cancelExport: "إلغاء",
      exportError: "تعذر تصدير الفيديو على هذا المتصفح.",
      copyJson: "نسخ JSON",
      copiedJson: "تم النسخ",
      applyJson: "تطبيق التعديلات",
      resetJson: "استعادة",
      appliedBadge: "تم التحديث",
      invalidTitle: "تعذر قراءة مخطط الفيديو",
      invalidSub: "يوجد خطأ بسيط في تنسيق JSON. يمكنك تعديله وتطبيقه مباشرة.",
      fixJsonBtn: "تعديل JSON",
      audioSilent: "صامت",
      audioAmbient: "خلفية هادئة",
      audioCustom: "ملف صوتي",
      audioClear: "إزالة الصوت",
      videoEditHook: "تحرير في الاستوديو",
      scenesCount: (n) => `${n} مشاهد`,
      exportDetailDuration: (s) => `المدة: ${s}`,
      exportDetailResolution: (w, h) => `الدقة: ${w}×${h}`,
    };
  }
  if (lower.startsWith("fr")) {
    return {
      buildingTitle: "Construction des scènes vidéo...",
      buildingScenes: (n) =>
        n > 0 ? `${n} scène${n > 1 ? "s" : ""} préparée${n > 1 ? "s" : ""}` : "Préparation de la timeline...",
      buildingSub: "Le moteur Code Video assemble votre aperçu localement.",
      previewTab: "Aperçu",
      codeTab: "Code / JSON",
      play: "Lire",
      pause: "Pause",
      loop: "Boucle",
      fullscreen: "Plein écran",
      closeFullscreen: "Quitter le plein écran",
      quality720: "720p Rapide",
      quality1080: "1080p HD",
      exportVideo: "Exporter la vidéo",
      renderingVideo: (pct) => `Rendu vidéo... ${pct}%`,
      cancelExport: "Annuler",
      exportError: "Impossible d’exporter la vidéo sur ce navigateur.",
      copyJson: "Copier JSON",
      copiedJson: "Copié",
      applyJson: "Appliquer",
      resetJson: "Réinitialiser",
      appliedBadge: "Mis à jour",
      invalidTitle: "Composition vidéo invalide",
      invalidSub: "Le JSON contient une erreur de syntaxe. Modifiez-le pour prévisualiser.",
      fixJsonBtn: "Corriger JSON",
      audioSilent: "Muet",
      audioAmbient: "Ambiance",
      audioCustom: "Audio local",
      audioClear: "Retirer l’audio",
      videoEditHook: "Éditer en studio",
      scenesCount: (n) => `${n} scènes`,
      exportDetailDuration: (s) => `Durée : ${s}`,
      exportDetailResolution: (w, h) => `Résolution : ${w}×${h}`,
    };
  }
  return {
    buildingTitle: "Building video scenes...",
    buildingScenes: (n) =>
      n > 0 ? `${n} scene${n === 1 ? "" : "s"} composed` : "Composing timeline...",
    buildingSub: "Browser Code Video engine is assembling your preview locally.",
    previewTab: "Preview",
    codeTab: "Code / JSON",
    play: "Play",
    pause: "Pause",
    loop: "Loop",
    fullscreen: "Fullscreen",
    closeFullscreen: "Close fullscreen",
    quality720: "720p Fast",
    quality1080: "1080p HD",
    exportVideo: "Export Video",
    renderingVideo: (pct) => `Rendering video... ${pct}%`,
    cancelExport: "Cancel",
    exportError: "Could not export video in this browser.",
    copyJson: "Copy JSON",
    copiedJson: "Copied",
    applyJson: "Apply",
    resetJson: "Reset",
    appliedBadge: "Updated",
    invalidTitle: "Could not parse video composition",
    invalidSub: "There is a formatting issue in the JSON. You can inspect and fix it below.",
    fixJsonBtn: "Inspect / Fix JSON",
    audioSilent: "Silent",
    audioAmbient: "Ambient",
    audioCustom: "Audio File",
    audioClear: "Remove audio",
    videoEditHook: "Edit in Studio",
    scenesCount: (n) => `${n} scenes`,
    exportDetailDuration: (s) => `Duration: ${s}`,
    exportDetailResolution: (w, h) => `Resolution: ${w}×${h}`,
  };
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const CodeVideoStreamingCard = memo(function CodeVideoStreamingCard({
  rawPartial,
  locale = "en",
}: {
  rawPartial: string;
  locale?: string;
}) {
  const isRtl = isRtlLanguage(locale);
  const copy = useMemo(() => getCodeVideoCopy(locale), [locale]);
  const info = useMemo(() => inspectStreamingCodeVideo(rawPartial), [rawPartial]);

  return (
    <div
      className="yf-cv-stream-card"
      dir={isRtl ? "rtl" : "ltr"}
      role="status"
      aria-live="polite"
      data-testid="code-video-streaming-card"
    >
      <div className="yf-cv-stream-head">
        <span className="yf-cv-stream-icon" aria-hidden="true">
          <LoaderCircle size={18} className="yf-cv-spin" />
        </span>
        <div className="yf-cv-stream-meta">
          <strong className="yf-cv-stream-title" dir="auto">
            {info.title || copy.buildingTitle}
          </strong>
          <span className="yf-cv-stream-sub">{copy.buildingScenes(info.sceneCount)}</span>
        </div>
        {info.aspectRatio && (
          <span className="yf-cv-badge" dir="ltr">
            {info.aspectRatio}
          </span>
        )}
      </div>
      <div className="yf-cv-stream-bar" aria-hidden="true">
        <div
          className="yf-cv-stream-bar-fill"
          style={{ width: `${info.estimatedProgress}%` }}
        />
      </div>
      <p className="yf-cv-stream-note">{copy.buildingSub}</p>
    </div>
  );
});

export type CodeVideoPlayerCardProps = {
  rawJson: string;
  locale?: string;
  mediaAssets?: CodeVideoMediaAsset[];
  onSendToVideoEdit?: (clip: CodeVideoClipDescriptor) => void;
};

const ASPECT_OPTIONS: CodeVideoAspectRatio[] = ["9:16", "16:9", "1:1"];

export const CodeVideoPlayerCard = memo(function CodeVideoPlayerCard({
  rawJson,
  locale = "en",
  mediaAssets = [],
  onSendToVideoEdit,
}: CodeVideoPlayerCardProps) {
  const isRtl = isRtlLanguage(locale);
  const copy = useMemo(() => getCodeVideoCopy(locale), [locale]);

  const initialParse = useMemo(() => parseCodeVideoSpec(rawJson), [rawJson]);

  const [activeSpec, setActiveSpec] = useState<CodeVideoSpec | null>(() =>
    initialParse.ok ? initialParse.spec : null,
  );
  const [parseError, setParseError] = useState<string | null>(() =>
    initialParse.ok ? null : initialParse.error,
  );
  const [editorText, setEditorText] = useState<string>(() =>
    initialParse.ok ? initialParse.normalizedJson : rawJson,
  );
  const [editorError, setEditorError] = useState<string | null>(null);
  const [appliedFlash, setAppliedFlash] = useState(false);

  const [tab, setTab] = useState<"preview" | "code">(() =>
    initialParse.ok ? "preview" : "code",
  );
  const [aspectRatio, setAspectRatio] = useState<CodeVideoAspectRatio>(() =>
    initialParse.ok ? initialParse.spec.aspectRatio : "9:16",
  );
  const [quality, setQuality] = useState<CodeVideoQuality>("720p");
  const [audioMode, setAudioMode] = useState<CodeVideoAudioMode>(() =>
    initialParse.ok ? initialParse.spec.audio?.mode ?? "none" : "none",
  );
  const [audioFile, setAudioFile] = useState<File | null>(null);

  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  const inlineCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const mediaMapRef = useRef<LoadedMediaMap>(new Map());
  const scriptCacheRef = useRef<Map<string, CompiledProceduralScript>>(new Map());
  const exportAbortRef = useRef<AbortController | null>(null);
  const currentTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  // Sync if upstream rawJson changes (e.g. parent re-renders a different message)
  useEffect(() => {
    const parsed = parseCodeVideoSpec(rawJson);
    if (parsed.ok) {
      setActiveSpec(parsed.spec);
      setParseError(null);
      setEditorText(parsed.normalizedJson);
      setAspectRatio(parsed.spec.aspectRatio);
      setAudioMode(parsed.spec.audio?.mode ?? "none");
    } else {
      setActiveSpec(null);
      setParseError(parsed.error);
      setEditorText(rawJson);
    }
  }, [rawJson]);

  const effectiveSpec = useMemo<CodeVideoSpec | null>(() => {
    if (!activeSpec) return null;
    if (activeSpec.aspectRatio === aspectRatio) return activeSpec;
    return { ...activeSpec, aspectRatio };
  }, [activeSpec, aspectRatio]);

  const totalDuration = useMemo(
    () => (effectiveSpec ? getCodeVideoTotalDuration(effectiveSpec) : 0),
    [effectiveSpec],
  );

  // Preview resolution stays crisp yet lightweight on mobile Android GPUs
  const previewDims = useMemo(() => {
    const base = getCodeVideoDimensions(aspectRatio, "720p");
    // Scale to ~540px short edge for ultra-smooth 30fps mobile preview
    const scale = 0.75;
    return {
      width: Math.round(base.width * scale),
      height: Math.round(base.height * scale),
    };
  }, [aspectRatio]);

  // Draw helper that renders to whichever canvas is currently active
  const drawFrameAt = useCallback(
    (timeSec: number) => {
      if (!effectiveSpec) return;
      const targets = [inlineCanvasRef.current, fullCanvasRef.current];
      for (const canvas of targets) {
        if (!canvas) continue;
        if (canvas.width !== previewDims.width || canvas.height !== previewDims.height) {
          canvas.width = previewDims.width;
          canvas.height = previewDims.height;
        }
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        renderCodeVideoFrame(ctx, effectiveSpec, timeSec, {
          width: previewDims.width,
          height: previewDims.height,
          mediaMap: mediaMapRef.current,
          scriptCache: scriptCacheRef.current,
        });
      }
    },
    [effectiveSpec, previewDims.height, previewDims.width],
  );

  // Preload media assets referenced in the spec with bounded mobile RAM & URL cleanup
  useEffect(() => {
    if (!effectiveSpec) return;
    let cancelled = false;
    const urlScope = createAssetUrlScope();
    scriptCacheRef.current.clear();
    void preloadCodeVideoMedia(effectiveSpec, mediaAssets, { urlScope }).then((map) => {
      if (cancelled) {
        urlScope.dispose();
        return;
      }
      mediaMapRef.current = map;
      drawFrameAt(currentTimeRef.current);
    });
    return () => {
      cancelled = true;
      urlScope.dispose();
    };
  }, [effectiveSpec, mediaAssets, drawFrameAt]);

  // Render static frame when paused or when spec/aspect/tab/fullscreen changes
  useEffect(() => {
    if (!effectiveSpec) return;
    if (tab === "preview" || fullscreenOpen) {
      drawFrameAt(currentTimeRef.current);
    }
  }, [effectiveSpec, tab, fullscreenOpen, drawFrameAt]);

  // Playback loop with clean rAF teardown
  useEffect(() => {
    if (!playing || !effectiveSpec || totalDuration <= 0) return;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      let nextTime = currentTimeRef.current + dt;
      if (nextTime >= totalDuration) {
        if (loop) {
          nextTime = nextTime % totalDuration;
        } else {
          nextTime = totalDuration;
          currentTimeRef.current = nextTime;
          setCurrentTime(nextTime);
          drawFrameAt(nextTime);
          setPlaying(false);
          rafRef.current = null;
          return;
        }
      }
      currentTimeRef.current = nextTime;
      setCurrentTime(nextTime);
      drawFrameAt(nextTime);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [playing, effectiveSpec, totalDuration, loop, drawFrameAt]);

  // Abort any in-flight export on unmount
  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
    };
  }, []);

  // Android back-swipe / browser Back closes fullscreen modal cleanly
  const closeFullscreen = useCallback(() => setFullscreenOpen(false), []);
  useModalHistory(fullscreenOpen, closeFullscreen);

  useEffect(() => {
    if (!fullscreenOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFullscreenOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreenOpen]);

  const handleTogglePlay = () => {
    if (!effectiveSpec) return;
    if (!playing && currentTimeRef.current >= totalDuration - 0.05) {
      currentTimeRef.current = 0;
      setCurrentTime(0);
    }
    setPlaying((prev) => !prev);
  };

  const handleScrub = (e: ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (!Number.isFinite(val)) return;
    currentTimeRef.current = val;
    setCurrentTime(val);
    drawFrameAt(val);
  };

  const handleApplyJson = () => {
    const parsed = parseCodeVideoSpec(editorText);
    if (!parsed.ok) {
      setEditorError(parsed.error);
      return;
    }
    setEditorError(null);
    setParseError(null);
    setActiveSpec(parsed.spec);
    setAspectRatio(parsed.spec.aspectRatio);
    setEditorText(parsed.normalizedJson);
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setAppliedFlash(true);
    setTab("preview");
    window.setTimeout(() => setAppliedFlash(false), 1800);
  };

  const handleResetJson = () => {
    const parsed = parseCodeVideoSpec(rawJson);
    if (parsed.ok) {
      setActiveSpec(parsed.spec);
      setAspectRatio(parsed.spec.aspectRatio);
      setEditorText(parsed.normalizedJson);
      setEditorError(null);
      setParseError(null);
    } else {
      setEditorText(rawJson);
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(editorText);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleAudioFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setAudioFile(file);
    if (file) {
      setAudioMode("none");
    }
    e.target.value = "";
  };

  const handleExportVideo = async () => {
    if (!effectiveSpec || exporting) return;
    setExportError(null);
    setExporting(true);
    setExportProgress(0);
    setPlaying(false);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportCodeVideoToBlob(
        effectiveSpec,
        {
          quality,
          mediaAssets,
          audioMode: audioFile ? "none" : audioMode,
          audioFile,
          signal: controller.signal,
        },
        ({ progress }) => {
          setExportProgress(Math.round(progress * 100));
        },
      );

      openYFactoryExportSheet({
        title: effectiveSpec.title,
        baseFilename: "yfactory-video",
        extension: result.extension,
        formatBadge: result.extension.toUpperCase(),
        mimeType: result.mimeType,
        prepare: () => ({
          blob: result.blob,
          filename: result.filename,
          mimeType: result.mimeType,
          summaryMeta: {
            detailLines: [
              copy.exportDetailDuration(formatTimecode(result.durationSec)),
              copy.exportDetailResolution(result.width, result.height),
              copy.scenesCount(effectiveSpec.scenes.length),
            ],
          },
        }),
      });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setExportError(
          err instanceof Error && err.message.trim()
            ? err.message
            : copy.exportError,
        );
      }
    } finally {
      exportAbortRef.current = null;
      setExporting(false);
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const aspectClass =
    aspectRatio === "16:9"
      ? "is-landscape"
      : aspectRatio === "1:1"
        ? "is-square"
        : "is-portrait";

  // Malformed JSON recovery UI
  if (!effectiveSpec && tab === "preview") {
    return (
      <div
        className="yf-cv-card yf-cv-error-card"
        dir={isRtl ? "rtl" : "ltr"}
        data-testid="code-video-error-card"
      >
        <div className="yf-cv-error-head">
          <AlertCircle size={18} color="#f87171" aria-hidden="true" />
          <strong>{copy.invalidTitle}</strong>
        </div>
        <p className="yf-cv-error-sub">{parseError || copy.invalidSub}</p>
        <button
          type="button"
          className="yf-cv-btn yf-cv-btn-secondary"
          onClick={() => setTab("code")}
        >
          <Code2 size={15} aria-hidden="true" />
          <span>{copy.fixJsonBtn}</span>
        </button>
      </div>
    );
  }

  return (
    <>
      <div
        className="yf-cv-card"
        dir={isRtl ? "rtl" : "ltr"}
        data-testid="code-video-player-card"
        data-code-video-clip-ready={effectiveSpec ? "true" : "false"}
      >
        {/* Header */}
        <div className="yf-cv-header">
          <div className="yf-cv-title-group">
            <span className="yf-cv-title-icon" aria-hidden="true">
              <Film size={15} />
            </span>
            <div className="yf-cv-title-text">
              <strong dir="auto">{effectiveSpec?.title || "Code Video"}</strong>
              <div className="yf-cv-meta-row">
                <span className="yf-cv-badge" dir="ltr">
                  {aspectRatio}
                </span>
                {effectiveSpec && (
                  <>
                    <span className="yf-cv-meta-chip" dir="ltr">
                      {formatTimecode(totalDuration)}
                    </span>
                    <span className="yf-cv-meta-chip">
                      {copy.scenesCount(effectiveSpec.scenes.length)}
                    </span>
                  </>
                )}
                {appliedFlash && (
                  <span className="yf-cv-applied-chip">{copy.appliedBadge}</span>
                )}
              </div>
            </div>
          </div>

          <div className="yf-cv-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "preview"}
              className={`yf-cv-tab ${tab === "preview" ? "is-active" : ""}`}
              onClick={() => setTab("preview")}
              disabled={!effectiveSpec}
              data-testid="button-code-video-tab-preview"
            >
              <Play size={14} aria-hidden="true" />
              <span>{copy.previewTab}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "code"}
              className={`yf-cv-tab ${tab === "code" ? "is-active" : ""}`}
              onClick={() => setTab("code")}
              data-testid="button-code-video-tab-code"
            >
              <Code2 size={14} aria-hidden="true" />
              <span>{copy.codeTab}</span>
            </button>
          </div>
        </div>

        {/* Preview Stage */}
        {tab === "preview" && effectiveSpec && (
          <div className="yf-cv-preview-body">
            <div className={`yf-cv-stage ${aspectClass}`}>
              <canvas
                ref={inlineCanvasRef}
                className="yf-cv-canvas"
                onClick={handleTogglePlay}
              />
              {!playing && !exporting && (
                <button
                  type="button"
                  className="yf-cv-center-play"
                  onClick={handleTogglePlay}
                  aria-label={copy.play}
                  data-testid="button-code-video-center-play"
                >
                  <Play size={24} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Playback controls */}
            <div className="yf-cv-controls">
              <button
                type="button"
                className="yf-cv-icon-btn yf-cv-play-btn"
                onClick={handleTogglePlay}
                aria-label={playing ? copy.pause : copy.play}
                data-testid="button-code-video-play"
              >
                {playing ? (
                  <Pause size={17} aria-hidden="true" />
                ) : (
                  <Play size={17} aria-hidden="true" />
                )}
              </button>

              <div className="yf-cv-scrubber-wrap" dir="ltr">
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, totalDuration)}
                  step={0.03}
                  value={Math.min(totalDuration, currentTime)}
                  onChange={handleScrub}
                  className="yf-cv-scrubber"
                  aria-label="Timeline"
                  data-testid="input-code-video-scrubber"
                />
                <span className="yf-cv-timecode">
                  {formatTimecode(currentTime)} / {formatTimecode(totalDuration)}
                </span>
              </div>

              <button
                type="button"
                className={`yf-cv-icon-btn ${loop ? "is-active" : ""}`}
                onClick={() => setLoop((v) => !v)}
                aria-pressed={loop}
                aria-label={copy.loop}
                title={copy.loop}
                data-testid="button-code-video-loop"
              >
                <Repeat size={16} aria-hidden="true" />
              </button>

              <button
                type="button"
                className="yf-cv-icon-btn"
                onClick={() => setFullscreenOpen(true)}
                aria-label={copy.fullscreen}
                title={copy.fullscreen}
                data-testid="button-code-video-fullscreen"
              >
                <Maximize2 size={16} aria-hidden="true" />
              </button>
            </div>

            {/* Aspect Ratio, Quality & Optional Audio bar */}
            <div className="yf-cv-options-bar">
              <div className="yf-cv-segmented" role="group" aria-label="Aspect ratio">
                {ASPECT_OPTIONS.map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    className={`yf-cv-seg-btn ${aspectRatio === ar ? "is-active" : ""}`}
                    onClick={() => setAspectRatio(ar)}
                    dir="ltr"
                    data-testid={`button-code-video-ar-${ar.replace(":", "x")}`}
                  >
                    {ar}
                  </button>
                ))}
              </div>

              <div className="yf-cv-segmented" role="group" aria-label="Export quality">
                <button
                  type="button"
                  className={`yf-cv-seg-btn ${quality === "720p" ? "is-active" : ""}`}
                  onClick={() => setQuality("720p")}
                  data-testid="button-code-video-q-720"
                >
                  {copy.quality720}
                </button>
                <button
                  type="button"
                  className={`yf-cv-seg-btn ${quality === "1080p" ? "is-active" : ""}`}
                  onClick={() => setQuality("1080p")}
                  data-testid="button-code-video-q-1080"
                >
                  {copy.quality1080}
                </button>
              </div>

              <div className="yf-cv-audio-group">
                <button
                  type="button"
                  className={`yf-cv-chip-btn ${
                    !audioFile && audioMode === "ambient" ? "is-active" : ""
                  }`}
                  onClick={() => {
                    setAudioFile(null);
                    setAudioMode((m) => (m === "ambient" ? "none" : "ambient"));
                  }}
                  title={audioMode === "ambient" ? copy.audioAmbient : copy.audioSilent}
                >
                  {audioMode === "ambient" && !audioFile ? (
                    <Volume2 size={14} aria-hidden="true" />
                  ) : (
                    <VolumeX size={14} aria-hidden="true" />
                  )}
                  <span>
                    {audioMode === "ambient" && !audioFile
                      ? copy.audioAmbient
                      : copy.audioSilent}
                  </span>
                </button>

                <button
                  type="button"
                  className={`yf-cv-chip-btn ${audioFile ? "is-active" : ""}`}
                  onClick={() => {
                    if (audioFile) {
                      setAudioFile(null);
                    } else {
                      audioInputRef.current?.click();
                    }
                  }}
                  title={audioFile ? copy.audioClear : copy.audioCustom}
                >
                  <Music size={14} aria-hidden="true" />
                  <span className="yf-cv-audio-name">
                    {audioFile ? audioFile.name.slice(0, 14) : copy.audioCustom}
                  </span>
                </button>
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*"
                  className="yf-cv-hidden-input"
                  onChange={handleAudioFileChange}
                />
              </div>
            </div>

            {/* Export Progress or Action Row */}
            {exporting ? (
              <div className="yf-cv-export-progress" role="status" aria-live="polite">
                <div className="yf-cv-export-progress-head">
                  <span className="yf-cv-export-progress-label">
                    <LoaderCircle size={15} className="yf-cv-spin" aria-hidden="true" />
                    <span>{copy.renderingVideo(exportProgress)}</span>
                  </span>
                  <button
                    type="button"
                    className="yf-cv-cancel-btn"
                    onClick={handleCancelExport}
                    data-testid="button-code-video-cancel-export"
                  >
                    <X size={14} aria-hidden="true" />
                    <span>{copy.cancelExport}</span>
                  </button>
                </div>
                <div className="yf-cv-stream-bar" aria-hidden="true">
                  <div
                    className="yf-cv-stream-bar-fill"
                    style={{ width: `${Math.max(4, exportProgress)}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="yf-cv-footer-actions">
                <button
                  type="button"
                  className="yf-cv-btn yf-cv-btn-primary"
                  onClick={() => void handleExportVideo()}
                  data-testid="button-code-video-export"
                >
                  <Download size={16} aria-hidden="true" />
                  <span>{copy.exportVideo}</span>
                </button>

                <button
                  type="button"
                  className={`yf-cv-btn ${onSendToVideoEdit ? "yf-cv-btn-secondary" : "yf-cv-btn-muted"}`}
                  disabled={!onSendToVideoEdit}
                  onClick={() => {
                    if (onSendToVideoEdit && effectiveSpec) {
                      onSendToVideoEdit(buildCodeVideoClipDescriptor(effectiveSpec));
                    }
                  }}
                  title={copy.videoEditHook}
                  data-testid="button-code-video-edit-hook"
                >
                  <Scissors size={15} aria-hidden="true" />
                  <span>{copy.videoEditHook}</span>
                </button>
              </div>
            )}

            {exportError && (
              <div className="yf-cv-inline-error" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{exportError}</span>
              </div>
            )}
          </div>
        )}

        {/* Code / JSON Inspector Tab */}
        {tab === "code" && (
          <div className="yf-cv-code-body">
            <textarea
              className="yf-cv-code-editor"
              dir="ltr"
              spellCheck={false}
              value={editorText}
              onChange={(e) => {
                setEditorText(e.target.value);
                if (editorError) setEditorError(null);
              }}
              aria-label="Code Video JSON"
              data-testid="textarea-code-video-json"
            />
            {(editorError || parseError) && (
              <div className="yf-cv-inline-error" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span dir="ltr">{editorError || parseError}</span>
              </div>
            )}
            <div className="yf-cv-code-actions">
              <button
                type="button"
                className="yf-cv-btn yf-cv-btn-primary"
                onClick={handleApplyJson}
                data-testid="button-code-video-apply-json"
              >
                <Sparkles size={15} aria-hidden="true" />
                <span>{copy.applyJson}</span>
              </button>
              <button
                type="button"
                className="yf-cv-btn yf-cv-btn-secondary"
                onClick={() => void handleCopyJson()}
                data-testid="button-code-video-copy-json"
              >
                {copiedJson ? (
                  <Check size={15} aria-hidden="true" />
                ) : (
                  <Copy size={15} aria-hidden="true" />
                )}
                <span>{copiedJson ? copy.copiedJson : copy.copyJson}</span>
              </button>
              <button
                type="button"
                className="yf-cv-btn yf-cv-btn-secondary"
                onClick={handleResetJson}
                data-testid="button-code-video-reset-json"
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>{copy.resetJson}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen Preview Modal (useModalHistory enabled for Android back-swipe) */}
      {fullscreenOpen && effectiveSpec && (
        <div
          className="yf-cv-fs-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={effectiveSpec.title}
          dir={isRtl ? "rtl" : "ltr"}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeFullscreen();
          }}
          data-testid="code-video-fullscreen-modal"
        >
          <div className="yf-cv-fs-shell">
            <div className="yf-cv-fs-head">
              <strong className="yf-cv-fs-title" dir="auto">
                {effectiveSpec.title}
              </strong>
              <button
                type="button"
                className="yf-cv-icon-btn"
                onClick={closeFullscreen}
                aria-label={copy.closeFullscreen}
                data-testid="button-code-video-fs-close"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className={`yf-cv-fs-stage ${aspectClass}`}>
              <canvas
                ref={fullCanvasRef}
                className="yf-cv-canvas"
                onClick={handleTogglePlay}
              />
            </div>

            <div className="yf-cv-controls yf-cv-fs-controls">
              <button
                type="button"
                className="yf-cv-icon-btn yf-cv-play-btn"
                onClick={handleTogglePlay}
                aria-label={playing ? copy.pause : copy.play}
              >
                {playing ? (
                  <Pause size={18} aria-hidden="true" />
                ) : (
                  <Play size={18} aria-hidden="true" />
                )}
              </button>

              <div className="yf-cv-scrubber-wrap" dir="ltr">
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, totalDuration)}
                  step={0.03}
                  value={Math.min(totalDuration, currentTime)}
                  onChange={handleScrub}
                  className="yf-cv-scrubber"
                  aria-label="Fullscreen timeline"
                />
                <span className="yf-cv-timecode">
                  {formatTimecode(currentTime)} / {formatTimecode(totalDuration)}
                </span>
              </div>

              <button
                type="button"
                className={`yf-cv-icon-btn ${loop ? "is-active" : ""}`}
                onClick={() => setLoop((v) => !v)}
                aria-pressed={loop}
                aria-label={copy.loop}
              >
                <Repeat size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
});
