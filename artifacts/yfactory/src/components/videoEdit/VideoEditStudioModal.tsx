import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  Film,
  Gauge,
  Image as ImageIcon,
  LoaderCircle,
  Music,
  Pause,
  Play,
  Plus,
  Redo2,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import { useModalHistory } from "@/hooks/use-modal-history";
import { isRtlLanguage } from "@/lib/languages";
import {
  createAudioClip,
  createEmptyVideoEditProject,
  createInitialVideoEditState,
  createVideoClipFromCodeVideo,
  createVideoClipFromMedia,
  createVideoEditMediaCache,
  disposeVideoEditMediaCache,
  exportVideoEditProject,
  findVideoClipAtTime,
  getVideoEditDimensions,
  preloadVideoEditProjectMedia,
  renderVideoEditFrame,
  seekVideoElement,
  VIDEO_EDIT_FILTERS,
  VIDEO_EDIT_SPEEDS,
  videoEditReducer,
  type TextOverlayAnimation,
  type TextOverlayBgStyle,
  type VideoEditAspectRatio,
  type VideoEditQuality,
  type VideoEditStudioSeed,
} from "@/lib/videoEdit";
import { openYFactoryExportSheet } from "@/lib/yfactoryExportBus";
import { getVideoEditCopy } from "./videoEditCopy";
import "./video-edit-studio.css";

export type VideoEditStudioModalProps = {
  open: boolean;
  locale?: string;
  seed?: VideoEditStudioSeed | null;
  onClose: () => void;
};

type ActiveSheet =
  | null
  | "trim"
  | "speed"
  | "text"
  | "filter"
  | "audio"
  | "export"
  | "unsaved";

const ASPECT_CYCLE: VideoEditAspectRatio[] = ["9:16", "16:9", "1:1"];
const TEXT_COLORS = ["#f4f4f5", "#efb14a", "#ffd584", "#38bdf8", "#f87171", "#141416"];
const BG_STYLES: TextOverlayBgStyle[] = ["none", "pill", "box"];
const TEXT_ANIMS: TextOverlayAnimation[] = ["none", "fade", "pop", "slide-up"];

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}

function probeMediaDuration(file: File, kind: "video" | "audio"): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(kind);
    el.preload = "metadata";
    let settled = false;
    const done = (val: number) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(val) && val > 0.2 ? val : 5);
    };
    const timer = window.setTimeout(() => done(5), 4000);
    el.onloadedmetadata = () => done(el.duration);
    el.onerror = () => done(5);
    el.src = url;
  });
}

function buildSeedProject(seed?: VideoEditStudioSeed | null) {
  if (seed?.initialProject) {
    return seed.initialProject;
  }
  const base = createEmptyVideoEditProject({
    title: seed?.title || seed?.codeVideoClip?.title || "Untitled Edit",
    aspectRatio: seed?.aspectRatio || seed?.codeVideoClip?.aspectRatio || "9:16",
  });
  if (seed?.codeVideoClip) {
    const cvClip = createVideoClipFromCodeVideo(
      seed.codeVideoClip,
      seed.codeVideoMediaAssets,
    );
    return {
      ...base,
      durationSec: cvClip.durationSec,
      tracks: {
        ...base.tracks,
        videoTrack: [cvClip],
      },
    };
  }
  return base;
}

export default function VideoEditStudioModal({
  open,
  locale = "en",
  seed,
  onClose,
}: VideoEditStudioModalProps) {
  const isRtl = isRtlLanguage(locale);
  const copy = useMemo(() => getVideoEditCopy(locale), [locale]);

  const [state, dispatch] = useReducer(
    videoEditReducer,
    undefined,
    () => createInitialVideoEditState(buildSeedProject(seed)),
  );

  const [playing, setPlaying] = useState(false);
  const [pxPerSec, setPxPerSec] = useState(48);
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Text overlay form state
  const [editingOverlayId, setEditingOverlayId] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState("");
  const [textBg, setTextBg] = useState<TextOverlayBgStyle>("pill");
  const [textAnim, setTextAnim] = useState<TextOverlayAnimation>("fade");
  const [textColor, setTextColor] = useState("#f4f4f5");
  const [textPosY, setTextPosY] = useState(0.8);
  const [textFontSize, setTextFontSize] = useState(44);
  const [textDur, setTextDur] = useState(3);

  // Export state
  const [exportQuality, setExportQuality] = useState<VideoEditQuality>("720p");
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

  const mediaCacheRef = useRef(createVideoEditMediaCache());
  const previewAudioMapRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const createdObjectUrlsRef = useRef<Set<string>>(new Set());
  const exportAbortRef = useRef<AbortController | null>(null);
  const playheadRef = useRef(0);
  const playingRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  playheadRef.current = state.playheadSec;
  playingRef.current = playing;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  const stopPreviewAudio = useCallback(() => {
    for (const audio of previewAudioMapRef.current.values()) {
      try {
        audio.pause();
      } catch {
        // ignore
      }
    }
    for (const video of mediaCacheRef.current.videos.values()) {
      try {
        video.pause();
      } catch {
        // ignore
      }
    }
  }, []);

  const cleanupResources = useCallback(() => {
    setPlaying(false);
    exportAbortRef.current?.abort();
    exportAbortRef.current = null;
    stopPreviewAudio();
    for (const audio of previewAudioMapRef.current.values()) {
      try {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      } catch {
        // ignore
      }
    }
    previewAudioMapRef.current.clear();
    disposeVideoEditMediaCache(mediaCacheRef.current);
    for (const url of createdObjectUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    createdObjectUrlsRef.current.clear();
  }, [stopPreviewAudio]);

  // Reload project when studio opens with a new seed
  useEffect(() => {
    if (!open) return;
    setPlaying(false);
    setActiveSheet(null);
    setExportError(null);
    setExporting(false);
    dispatch({
      type: "LOAD_PROJECT",
      project: buildSeedProject(seed),
      markClean: true,
    });
  }, [open, seed]);

  // Dispose resources when closed or unmounted
  useEffect(() => {
    if (!open) {
      cleanupResources();
    }
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [open, cleanupResources]);

  useEffect(() => () => cleanupResources(), [cleanupResources]);

  const handleRequestClose = useCallback(() => {
    if (exporting) {
      exportAbortRef.current?.abort();
      setExporting(false);
      return;
    }
    if (activeSheet) {
      setActiveSheet(null);
      return;
    }
    if (state.dirty) {
      setActiveSheet("unsaved");
      return;
    }
    cleanupResources();
    onClose();
  }, [exporting, activeSheet, state.dirty, cleanupResources, onClose]);

  useModalHistory(open, handleRequestClose);

  // Preload media whenever tracks change while studio is open
  const [mediaVersion, setMediaVersion] = useState(0);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void preloadVideoEditProjectMedia(state.project, mediaCacheRef.current).then(
      () => {
        if (!cancelled) {
          setMediaVersion((v) => v + 1);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, state.project]);

  // Compute preview canvas resolution (capped for smooth mobile 60fps)
  const previewSize = useMemo(() => {
    const full = getVideoEditDimensions(state.project.aspectRatio, "720p");
    const scale = 0.65;
    return {
      width: Math.round(full.width * scale),
      height: Math.round(full.height * scale),
    };
  }, [state.project.aspectRatio]);

  // Render current playhead frame when paused or scrubbed
  useEffect(() => {
    if (!open || playing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelled = false;
    const drawNow = async () => {
      const active = findVideoClipAtTime(state.project, state.playheadSec);
      if (active?.clip.sourceType === "video" && active.clip.url) {
        const video = mediaCacheRef.current.videos.get(active.clip.url);
        if (video) {
          await seekVideoElement(video, active.localSourceSec);
        }
      }
      if (cancelled) return;
      renderVideoEditFrame(ctx, state.project, state.playheadSec, {
        width: previewSize.width,
        height: previewSize.height,
        cache: mediaCacheRef.current,
      });
    };

    void drawNow();
    return () => {
      cancelled = true;
    };
  }, [open, playing, state.project, state.playheadSec, previewSize, mediaVersion]);

  // Real-time playback loop synced with video + audio elements
  useEffect(() => {
    if (!open || !playing) {
      stopPreviewAudio();
      return;
    }

    const totalDur = state.project.durationSec;
    if (totalDur <= 0.05) {
      setPlaying(false);
      return;
    }

    let rafId: number | null = null;
    let lastTs = performance.now();
    let currentT = playheadRef.current >= totalDur - 0.05 ? 0 : playheadRef.current;
    let activeVideoId: string | null = null;

    // Prepare audio track elements
    for (const clip of state.project.tracks.audioTrack) {
      if (!clip.url) continue;
      if (!previewAudioMapRef.current.has(clip.id)) {
        const audio = new Audio(clip.url);
        audio.preload = "auto";
        previewAudioMapRef.current.set(clip.id, audio);
      }
    }

    const tick = (now: number) => {
      if (!playingRef.current) return;
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      currentT = Math.min(totalDur, currentT + dt);

      // Sync active video element
      const active = findVideoClipAtTime(state.project, currentT);
      if (active?.clip.sourceType === "video" && active.clip.url) {
        const vid = mediaCacheRef.current.videos.get(active.clip.url);
        if (vid) {
          vid.muted = active.clip.muted;
          vid.volume = active.clip.muted ? 0 : active.clip.volume;
          vid.playbackRate = active.clip.speed;
          if (activeVideoId !== active.clip.id) {
            for (const other of mediaCacheRef.current.videos.values()) {
              if (other !== vid) other.pause();
            }
            activeVideoId = active.clip.id;
            try {
              vid.currentTime = active.localSourceSec;
            } catch {
              // ignore
            }
            void vid.play().catch(() => undefined);
          } else if (Math.abs(vid.currentTime - active.localSourceSec) > 0.35) {
            try {
              vid.currentTime = active.localSourceSec;
            } catch {
              // ignore
            }
          }
        }
      } else if (activeVideoId !== null) {
        activeVideoId = null;
        for (const vid of mediaCacheRef.current.videos.values()) {
          vid.pause();
        }
      }

      // Sync audioTrack clips
      for (const clip of state.project.tracks.audioTrack) {
        const audio = previewAudioMapRef.current.get(clip.id);
        if (!audio) continue;
        const inRange =
          !clip.muted &&
          clip.volume > 0 &&
          currentT >= clip.startSec &&
          currentT < clip.startSec + clip.durationSec;
        if (inRange) {
          audio.volume = clip.volume;
          const target = clip.trimStartSec + (currentT - clip.startSec);
          if (audio.paused) {
            try {
              audio.currentTime = target;
            } catch {
              // ignore
            }
            void audio.play().catch(() => undefined);
          } else if (Math.abs(audio.currentTime - target) > 0.35) {
            try {
              audio.currentTime = target;
            } catch {
              // ignore
            }
          }
        } else if (!audio.paused) {
          audio.pause();
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (ctx) {
        renderVideoEditFrame(ctx, state.project, currentT, {
          width: previewSize.width,
          height: previewSize.height,
          cache: mediaCacheRef.current,
        });
      }

      dispatch({ type: "SET_PLAYHEAD", timeSec: currentT });

      if (currentT >= totalDur) {
        setPlaying(false);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      stopPreviewAudio();
    };
  }, [open, playing, state.project, previewSize, stopPreviewAudio]);

  // Selected clip helpers
  const selectedVideoClip = useMemo(() => {
    if (state.selection?.track === "video") {
      return state.project.tracks.videoTrack.find((c) => c.id === state.selection?.id) ?? null;
    }
    return null;
  }, [state.selection, state.project.tracks.videoTrack]);

  const selectedOverlayClip = useMemo(() => {
    if (state.selection?.track === "overlay") {
      return state.project.tracks.overlayTrack.find((c) => c.id === state.selection?.id) ?? null;
    }
    return null;
  }, [state.selection, state.project.tracks.overlayTrack]);

  const selectedAudioClip = useMemo(() => {
    if (state.selection?.track === "audio") {
      return state.project.tracks.audioTrack.find((c) => c.id === state.selection?.id) ?? null;
    }
    return null;
  }, [state.selection, state.project.tracks.audioTrack]);

  const selectedVideoIndex = useMemo(() => {
    if (!selectedVideoClip) return -1;
    return state.project.tracks.videoTrack.findIndex((c) => c.id === selectedVideoClip.id);
  }, [selectedVideoClip, state.project.tracks.videoTrack]);

  // Handlers for adding local media / audio
  const handleAddMediaFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    for (const file of files) {
      const isVideo = file.type.startsWith("video/");
      const isImage = file.type.startsWith("image/");
      if (!isVideo && !isImage) continue;

      const url = URL.createObjectURL(file);
      createdObjectUrlsRef.current.add(url);
      const durationSec = isVideo
        ? await probeMediaDuration(file, "video")
        : 3.5;

      const clip = createVideoClipFromMedia({
        sourceType: isVideo ? "video" : "image",
        name: file.name.replace(/\.[^.]+$/, "") || (isVideo ? "Video" : "Photo"),
        url,
        durationSec,
      });
      dispatch({ type: "ADD_VIDEO_CLIP", clip });
    }
  };

  const handleAddAudioFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const url = URL.createObjectURL(file);
    createdObjectUrlsRef.current.add(url);
    const durationSec = await probeMediaDuration(file, "audio");
    const clip = createAudioClip({
      sourceType: "local",
      name: file.name.replace(/\.[^.]+$/, "") || "Audio",
      url,
      durationSec,
      startSec: state.playheadSec,
    });
    dispatch({ type: "ADD_AUDIO_CLIP", clip });
  };

  const handleSplitAtPlayhead = () => {
    if (selectedVideoClip) {
      const beforeCount = state.project.tracks.videoTrack.length;
      dispatch({ type: "SPLIT_AT_PLAYHEAD", track: "video", id: selectedVideoClip.id });
      const offset = state.playheadSec - selectedVideoClip.startSec;
      if (offset < 0.25 || selectedVideoClip.durationSec - offset < 0.25) {
        showToast(copy.splitHint);
      } else if (beforeCount > 0) {
        setPlaying(false);
      }
      return;
    }
    if (selectedAudioClip) {
      const offset = state.playheadSec - selectedAudioClip.startSec;
      if (offset < 0.25 || selectedAudioClip.durationSec - offset < 0.25) {
        showToast(copy.splitHint);
        return;
      }
      dispatch({ type: "SPLIT_AT_PLAYHEAD", track: "audio", id: selectedAudioClip.id });
    }
  };

  const openTextSheet = () => {
    if (selectedOverlayClip) {
      setEditingOverlayId(selectedOverlayClip.id);
      setTextDraft(selectedOverlayClip.text);
      setTextBg(selectedOverlayClip.bgStyle);
      setTextAnim(selectedOverlayClip.animation);
      setTextColor(selectedOverlayClip.color);
      setTextPosY(selectedOverlayClip.y);
      setTextFontSize(selectedOverlayClip.fontSize);
      setTextDur(selectedOverlayClip.durationSec);
    } else {
      setEditingOverlayId(null);
      setTextDraft("");
      setTextBg("pill");
      setTextAnim("fade");
      setTextColor("#f4f4f5");
      setTextPosY(0.8);
      setTextFontSize(44);
      setTextDur(3);
    }
    setActiveSheet("text");
  };

  const handleSaveTextOverlay = () => {
    const cleaned = textDraft.trim();
    if (!cleaned) return;
    if (editingOverlayId) {
      dispatch({
        type: "UPDATE_TEXT_OVERLAY",
        id: editingOverlayId,
        patch: {
          text: cleaned,
          bgStyle: textBg,
          animation: textAnim,
          color: textColor,
          y: textPosY,
          fontSize: textFontSize,
          durationSec: textDur,
        },
      });
    } else {
      dispatch({
        type: "ADD_TEXT_OVERLAY",
        overlay: {
          text: cleaned,
          startSec: state.playheadSec,
          durationSec: textDur,
          x: 0.5,
          y: textPosY,
          fontSize: textFontSize,
          color: textColor,
          bgStyle: textBg,
          animation: textAnim,
        },
      });
    }
    setActiveSheet(null);
  };

  const handleStartExport = async () => {
    setActiveSheet(null);
    setPlaying(false);
    setExportError(null);
    setExportPct(0);
    setExporting(true);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportVideoEditProject(
        state.project,
        { quality: exportQuality },
        ({ progress }) => {
          setExportPct(Math.round(progress * 100));
        },
        controller.signal,
      );

      setExporting(false);
      exportAbortRef.current = null;

      openYFactoryExportSheet({
        title: state.project.title || copy.studioTitlePlaceholder,
        baseFilename: state.project.title || "yfactory-edit",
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
      setExporting(false);
      exportAbortRef.current = null;
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setExportError(err instanceof Error ? err.message : copy.exportErrorGeneric);
    }
  };

  // Timeline ruler scrubbing
  const handleRulerPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left);
    const sec = Math.max(0, Math.min(state.project.durationSec, x / pxPerSec));
    setPlaying(false);
    dispatch({ type: "SET_PLAYHEAD", timeSec: sec });
  };

  const timelineTotalSec = Math.max(10, Math.ceil(state.project.durationSec + 2));
  const timelineWidthPx = Math.max(300, Math.round(timelineTotalSec * pxPerSec));
  const tickStepSec = pxPerSec >= 72 ? 1 : pxPerSec >= 40 ? 2 : 5;
  const rulerTicks: number[] = [];
  for (let s = 0; s <= timelineTotalSec; s += tickStepSec) {
    rulerTicks.push(s);
  }

  const stageAspectStyle = useMemo(() => {
    if (state.project.aspectRatio === "16:9") {
      return { aspectRatio: "16 / 9", width: "100%", maxHeight: "100%" };
    }
    if (state.project.aspectRatio === "1:1") {
      return { aspectRatio: "1 / 1", height: "100%", maxWidth: "100%" };
    }
    return { aspectRatio: "9 / 16", height: "100%", maxWidth: "100%" };
  }, [state.project.aspectRatio]);

  if (!open) return null;

  const hasContent =
    state.project.tracks.videoTrack.length > 0 ||
    state.project.tracks.overlayTrack.length > 0;

  return (
    <div
      className="yf-ve-overlay"
      dir={isRtl ? "rtl" : "ltr"}
      role="dialog"
      aria-modal="true"
      aria-label={state.project.title || copy.studioTitlePlaceholder}
      data-testid="video-edit-studio-modal"
    >
      {/* Hidden file inputs */}
      <input
        ref={mediaInputRef}
        type="file"
        accept="video/*,image/*"
        multiple
        className="yf-ve-hidden-input"
        onChange={(e) => void handleAddMediaFiles(e)}
        data-testid="input-video-edit-media"
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        className="yf-ve-hidden-input"
        onChange={(e) => void handleAddAudioFile(e)}
        data-testid="input-video-edit-audio"
      />

      {/* 1. Compact Single-Row Top Studio Header */}
      <header className="yf-ve-header">
        <button
          type="button"
          className="yf-ve-icon-btn"
          onClick={handleRequestClose}
          aria-label={copy.close}
          data-testid="button-video-edit-close"
        >
          <ArrowLeft size={18} className="rtl:rotate-180" aria-hidden="true" />
        </button>

        <input
          type="text"
          className="yf-ve-title-input"
          dir="auto"
          value={state.project.title}
          placeholder={copy.studioTitlePlaceholder}
          onChange={(e) => dispatch({ type: "SET_TITLE", title: e.target.value })}
          aria-label={copy.studioTitlePlaceholder}
          data-testid="input-video-edit-title"
        />

        <button
          type="button"
          className="yf-ve-icon-btn"
          disabled={state.past.length === 0}
          onClick={() => dispatch({ type: "UNDO" })}
          aria-label={copy.undo}
          title={copy.undo}
          data-testid="button-video-edit-undo"
        >
          <Undo2 size={17} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="yf-ve-icon-btn"
          disabled={state.future.length === 0}
          onClick={() => dispatch({ type: "REDO" })}
          aria-label={copy.redo}
          title={copy.redo}
          data-testid="button-video-edit-redo"
        >
          <Redo2 size={17} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="yf-ve-ar-pill"
          dir="ltr"
          onClick={() => {
            const idx = ASPECT_CYCLE.indexOf(state.project.aspectRatio);
            const nextAr = ASPECT_CYCLE[(idx + 1) % ASPECT_CYCLE.length]!;
            dispatch({ type: "SET_ASPECT_RATIO", aspectRatio: nextAr });
          }}
          data-testid="button-video-edit-aspect"
        >
          {state.project.aspectRatio}
        </button>

        <button
          type="button"
          className="yf-ve-export-btn"
          disabled={!hasContent || exporting}
          onClick={() => setActiveSheet("export")}
          data-testid="button-video-edit-export"
        >
          <Download size={16} aria-hidden="true" />
          <span>{copy.exportBtn}</span>
        </button>
      </header>

      {toastMsg && (
        <div className="yf-ve-toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}

      {/* 2. Composite Live Preview Stage */}
      <div className="yf-ve-stage">
        {hasContent ? (
          <div className="yf-ve-canvas-frame" style={stageAspectStyle}>
            <canvas
              ref={canvasRef}
              width={previewSize.width}
              height={previewSize.height}
              className="yf-ve-canvas"
              data-testid="canvas-video-edit-preview"
            />
          </div>
        ) : (
          <div className="yf-ve-empty-stage">
            <Film size={32} color="#efb14a" aria-hidden="true" />
            <h2>{copy.emptyStageTitle}</h2>
            <p>{copy.emptyStageSub}</p>
            <button
              type="button"
              className="yf-ve-export-btn"
              onClick={() => mediaInputRef.current?.click()}
              data-testid="button-video-edit-empty-add"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{copy.addMediaFirst}</span>
            </button>
          </div>
        )}

        {exportError && (
          <div className="yf-ve-toast" role="alert" style={{ top: "auto", bottom: 10 }}>
            <AlertCircle size={14} style={{ display: "inline", marginInlineEnd: 6 }} />
            {exportError}
          </div>
        )}
      </div>

      {/* Transport Bar */}
      <div className="yf-ve-transport">
        <button
          type="button"
          className="yf-ve-play-btn"
          disabled={!hasContent}
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? copy.pause : copy.play}
          data-testid="button-video-edit-play"
        >
          {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        </button>

        <span className="yf-ve-timecode" dir="ltr" data-testid="text-video-edit-timecode">
          {formatTimecode(state.playheadSec)} / {formatTimecode(state.project.durationSec)}
        </span>

        <input
          type="range"
          min={0}
          max={Math.max(0.1, state.project.durationSec)}
          step={0.05}
          value={Math.min(state.playheadSec, Math.max(0.1, state.project.durationSec))}
          disabled={!hasContent}
          onChange={(e) => {
            setPlaying(false);
            dispatch({ type: "SET_PLAYHEAD", timeSec: Number(e.target.value) });
          }}
          className="yf-ve-scrubber"
          aria-label="Timeline scrubber"
          data-testid="input-video-edit-scrubber"
        />

        <div className="yf-ve-zoom-group">
          <button
            type="button"
            className="yf-ve-zoom-btn"
            onClick={() => setPxPerSec((z) => Math.max(24, z - 12))}
            aria-label={copy.zoomOut}
            data-testid="button-video-edit-zoom-out"
          >
            <ZoomOut size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="yf-ve-zoom-btn"
            onClick={() => setPxPerSec((z) => Math.min(120, z + 12))}
            aria-label={copy.zoomIn}
            data-testid="button-video-edit-zoom-in"
          >
            <ZoomIn size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 3. Touch-Friendly 3-Track Visual Timeline (always LTR time axis) */}
      <div className="yf-ve-timeline-wrap">
        <div className="yf-ve-lane-labels">
          <div className="yf-ve-lane-label">{copy.trackVideo}</div>
          <div className="yf-ve-lane-label">{copy.trackText}</div>
          <div className="yf-ve-lane-label">{copy.trackAudio}</div>
        </div>

        <div
          ref={timelineScrollRef}
          className="yf-ve-timeline-scroll"
          dir="ltr"
          data-testid="video-edit-timeline-scroll"
        >
          <div
            className="yf-ve-timeline-canvas"
            style={{ width: `${timelineWidthPx}px` }}
          >
            {/* Ruler */}
            <div
              className="yf-ve-ruler"
              onPointerDown={handleRulerPointer}
              onPointerMove={(e) => {
                if (e.buttons === 1) handleRulerPointer(e);
              }}
            >
              {rulerTicks.map((s) => (
                <span
                  key={s}
                  className="yf-ve-ruler-tick"
                  style={{ left: `${Math.round(s * pxPerSec)}px` }}
                >
                  {s}s
                </span>
              ))}
            </div>

            {/* Lane 1: Video / Visual */}
            <div className="yf-ve-lane" data-testid="timeline-lane-video">
              {state.project.tracks.videoTrack.map((clip) => {
                const isSelected =
                  state.selection?.track === "video" && state.selection.id === clip.id;
                const leftPx = Math.round(clip.startSec * pxPerSec);
                const widthPx = Math.max(44, Math.round(clip.durationSec * pxPerSec) - 2);
                return (
                  <button
                    key={clip.id}
                    type="button"
                    className={`yf-ve-clip ${
                      clip.sourceType === "code-video" ? "is-code-video" : "is-video"
                    } ${isSelected ? "is-selected" : ""}`}
                    style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                    onClick={() =>
                      dispatch({ type: "SELECT", selection: { track: "video", id: clip.id } })
                    }
                    data-testid={`timeline-clip-video-${clip.id}`}
                  >
                    {clip.sourceType === "image" ? (
                      <ImageIcon size={12} aria-hidden="true" />
                    ) : (
                      <Film size={12} aria-hidden="true" />
                    )}
                    <span className="yf-ve-clip-name" dir="auto">
                      {clip.name}
                    </span>
                    <span className="yf-ve-clip-dur">{clip.durationSec.toFixed(1)}s</span>
                  </button>
                );
              })}
            </div>

            {/* Lane 2: Text Overlays */}
            <div className="yf-ve-lane" data-testid="timeline-lane-overlay">
              {state.project.tracks.overlayTrack.map((ov) => {
                const isSelected =
                  state.selection?.track === "overlay" && state.selection.id === ov.id;
                const leftPx = Math.round(ov.startSec * pxPerSec);
                const widthPx = Math.max(48, Math.round(ov.durationSec * pxPerSec) - 2);
                return (
                  <button
                    key={ov.id}
                    type="button"
                    className={`yf-ve-clip is-overlay ${isSelected ? "is-selected" : ""}`}
                    style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                    onClick={() =>
                      dispatch({ type: "SELECT", selection: { track: "overlay", id: ov.id } })
                    }
                    data-testid={`timeline-clip-overlay-${ov.id}`}
                  >
                    <Type size={12} aria-hidden="true" />
                    <span className="yf-ve-clip-name" dir="auto">
                      {ov.text}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Lane 3: Audio / SFX */}
            <div className="yf-ve-lane" data-testid="timeline-lane-audio">
              {state.project.tracks.audioTrack.map((au) => {
                const isSelected =
                  state.selection?.track === "audio" && state.selection.id === au.id;
                const leftPx = Math.round(au.startSec * pxPerSec);
                const widthPx = Math.max(48, Math.round(au.durationSec * pxPerSec) - 2);
                return (
                  <button
                    key={au.id}
                    type="button"
                    className={`yf-ve-clip is-audio ${isSelected ? "is-selected" : ""}`}
                    style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                    onClick={() =>
                      dispatch({ type: "SELECT", selection: { track: "audio", id: au.id } })
                    }
                    data-testid={`timeline-clip-audio-${au.id}`}
                  >
                    <Music size={12} aria-hidden="true" />
                    <span className="yf-ve-clip-name" dir="auto">
                      {au.name}
                    </span>
                    <span className="yf-ve-clip-dur">{au.durationSec.toFixed(1)}s</span>
                  </button>
                );
              })}
            </div>

            {/* Golden Playhead Needle */}
            <div
              className="yf-ve-playhead"
              style={{ left: `${Math.round(state.playheadSec * pxPerSec)}px` }}
            />
          </div>
        </div>
      </div>

      {/* 4. Bottom Contextual Tool Dock */}
      <nav className="yf-ve-dock" aria-label="Video Edit Tools">
        <button
          type="button"
          className="yf-ve-tool-btn is-primary"
          onClick={() => mediaInputRef.current?.click()}
          data-testid="button-ve-tool-add-media"
        >
          <Plus size={18} aria-hidden="true" />
          <span>{copy.toolAddMedia}</span>
        </button>

        <button
          type="button"
          className="yf-ve-tool-btn"
          disabled={!selectedVideoClip && !selectedAudioClip}
          onClick={handleSplitAtPlayhead}
          data-testid="button-ve-tool-split"
        >
          <Scissors size={18} aria-hidden="true" />
          <span>{copy.toolSplit}</span>
        </button>

        <button
          type="button"
          className="yf-ve-tool-btn"
          disabled={!selectedVideoClip && !selectedAudioClip}
          onClick={() => setActiveSheet("trim")}
          data-testid="button-ve-tool-trim"
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
          <span>{copy.toolTrim}</span>
        </button>

        <button
          type="button"
          className="yf-ve-tool-btn"
          disabled={!selectedVideoClip}
          onClick={() => setActiveSheet("speed")}
          data-testid="button-ve-tool-speed"
        >
          <Gauge size={18} aria-hidden="true" />
          <span>{copy.toolSpeed}</span>
        </button>

        <button
          type="button"
          className="yf-ve-tool-btn"
          onClick={openTextSheet}
          data-testid="button-ve-tool-text"
        >
          <Type size={18} aria-hidden="true" />
          <span>{copy.toolText}</span>
        </button>

        <button
          type="button"
          className="yf-ve-tool-btn"
          disabled={!selectedVideoClip}
          onClick={() => setActiveSheet("filter")}
          data-testid="button-ve-tool-filter"
        >
          <Sparkles size={18} aria-hidden="true" />
          <span>{copy.toolFilter}</span>
        </button>

        <button
          type="button"
          className="yf-ve-tool-btn"
          onClick={() => setActiveSheet("audio")}
          data-testid="button-ve-tool-audio"
        >
          <Music size={18} aria-hidden="true" />
          <span>{copy.toolAudio}</span>
        </button>

        <button
          type="button"
          className="yf-ve-tool-btn"
          disabled={!selectedVideoClip || selectedVideoIndex <= 0}
          onClick={() =>
            selectedVideoClip &&
            dispatch({
              type: "REORDER_VIDEO_CLIP",
              id: selectedVideoClip.id,
              direction: "left",
            })
          }
          data-testid="button-ve-tool-move-left"
        >
          <ArrowLeft size={18} className="rtl:rotate-180" aria-hidden="true" />
          <span>{copy.toolMoveLeft}</span>
        </button>

        <button
          type="button"
          className="yf-ve-tool-btn"
          disabled={
            !selectedVideoClip ||
            selectedVideoIndex < 0 ||
            selectedVideoIndex >= state.project.tracks.videoTrack.length - 1
          }
          onClick={() =>
            selectedVideoClip &&
            dispatch({
              type: "REORDER_VIDEO_CLIP",
              id: selectedVideoClip.id,
              direction: "right",
            })
          }
          data-testid="button-ve-tool-move-right"
        >
          <ArrowRight size={18} className="rtl:rotate-180" aria-hidden="true" />
          <span>{copy.toolMoveRight}</span>
        </button>

        <button
          type="button"
          className="yf-ve-tool-btn"
          disabled={!state.selection}
          onClick={() =>
            state.selection &&
            dispatch({
              type: "DUPLICATE_CLIP",
              track: state.selection.track,
              id: state.selection.id,
            })
          }
          data-testid="button-ve-tool-duplicate"
        >
          <Copy size={18} aria-hidden="true" />
          <span>{copy.toolDuplicate}</span>
        </button>

        <button
          type="button"
          className="yf-ve-tool-btn is-danger"
          disabled={!state.selection}
          onClick={() =>
            state.selection &&
            dispatch({
              type: "DELETE_CLIP",
              track: state.selection.track,
              id: state.selection.id,
            })
          }
          data-testid="button-ve-tool-delete"
        >
          <Trash2 size={18} aria-hidden="true" />
          <span>{copy.toolDelete}</span>
        </button>
      </nav>

      {/* Export Progress Overlay */}
      {exporting && (
        <div
          className="yf-ve-export-backdrop"
          role="status"
          aria-live="polite"
          data-testid="video-edit-export-progress"
        >
          <div className="yf-ve-export-card">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <LoaderCircle size={20} className="animate-spin" color="#efb14a" />
              <strong>{copy.renderingLabel(exportPct)}</strong>
            </div>
            <div className="yf-ve-export-bar">
              <div
                className="yf-ve-export-bar-fill"
                style={{ width: `${Math.max(4, exportPct)}%` }}
              />
            </div>
            <button
              type="button"
              className="yf-ve-sheet-btn"
              onClick={() => exportAbortRef.current?.abort()}
              data-testid="button-video-edit-cancel-export"
            >
              <X size={16} aria-hidden="true" />
              <span>{copy.cancelExport}</span>
            </button>
          </div>
        </div>
      )}

      {/* SmoothBottomSheet: Trim */}
      <SmoothBottomSheet
        open={activeSheet === "trim" && Boolean(selectedVideoClip || selectedAudioClip)}
        title={copy.trimSheetTitle}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        onClose={() => setActiveSheet(null)}
      >
        {selectedVideoClip && (
          <div className="yf-ve-sheet-stack">
            <div className="yf-ve-field">
              <label>
                <span>{copy.trimStartLabel}</span>
                <span dir="ltr">{selectedVideoClip.trimStartSec.toFixed(2)}s</span>
              </label>
              <input
                type="range"
                className="yf-ve-range"
                min={0}
                max={Math.max(0, selectedVideoClip.trimEndSec - 0.25)}
                step={0.05}
                value={selectedVideoClip.trimStartSec}
                onChange={(e) =>
                  dispatch({
                    type: "TRIM_CLIP",
                    track: "video",
                    id: selectedVideoClip.id,
                    trimStartSec: Number(e.target.value),
                    trimEndSec: selectedVideoClip.trimEndSec,
                  })
                }
              />
            </div>

            <div className="yf-ve-field">
              <label>
                <span>{copy.trimEndLabel}</span>
                <span dir="ltr">{selectedVideoClip.trimEndSec.toFixed(2)}s</span>
              </label>
              <input
                type="range"
                className="yf-ve-range"
                min={selectedVideoClip.trimStartSec + 0.25}
                max={selectedVideoClip.naturalDurationSec}
                step={0.05}
                value={selectedVideoClip.trimEndSec}
                onChange={(e) =>
                  dispatch({
                    type: "TRIM_CLIP",
                    track: "video",
                    id: selectedVideoClip.id,
                    trimStartSec: selectedVideoClip.trimStartSec,
                    trimEndSec: Number(e.target.value),
                  })
                }
              />
            </div>

            <p className="yf-ve-sheet-hint">
              {copy.trimDurationLabel(selectedVideoClip.durationSec.toFixed(2))}
            </p>
          </div>
        )}

        {selectedAudioClip && !selectedVideoClip && (
          <div className="yf-ve-sheet-stack">
            <div className="yf-ve-field">
              <label>
                <span>{copy.trimStartLabel}</span>
                <span dir="ltr">{selectedAudioClip.trimStartSec.toFixed(2)}s</span>
              </label>
              <input
                type="range"
                className="yf-ve-range"
                min={0}
                max={Math.max(0, selectedAudioClip.naturalDurationSec - 0.25)}
                step={0.05}
                value={selectedAudioClip.trimStartSec}
                onChange={(e) =>
                  dispatch({
                    type: "TRIM_CLIP",
                    track: "audio",
                    id: selectedAudioClip.id,
                    trimStartSec: Number(e.target.value),
                    trimEndSec: selectedAudioClip.trimStartSec + selectedAudioClip.durationSec,
                  })
                }
              />
            </div>
            <div className="yf-ve-field">
              <label>
                <span>{copy.trimEndLabel}</span>
                <span dir="ltr">
                  {(selectedAudioClip.trimStartSec + selectedAudioClip.durationSec).toFixed(2)}s
                </span>
              </label>
              <input
                type="range"
                className="yf-ve-range"
                min={selectedAudioClip.trimStartSec + 0.25}
                max={selectedAudioClip.naturalDurationSec}
                step={0.05}
                value={selectedAudioClip.trimStartSec + selectedAudioClip.durationSec}
                onChange={(e) =>
                  dispatch({
                    type: "TRIM_CLIP",
                    track: "audio",
                    id: selectedAudioClip.id,
                    trimStartSec: selectedAudioClip.trimStartSec,
                    trimEndSec: Number(e.target.value),
                  })
                }
              />
            </div>
          </div>
        )}
      </SmoothBottomSheet>

      {/* SmoothBottomSheet: Speed */}
      <SmoothBottomSheet
        open={activeSheet === "speed" && Boolean(selectedVideoClip)}
        title={copy.speedSheetTitle}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        onClose={() => setActiveSheet(null)}
      >
        {selectedVideoClip && (
          <div className="yf-ve-sheet-stack">
            <div className="yf-ve-pill-grid">
              {VIDEO_EDIT_SPEEDS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  dir="ltr"
                  className={`yf-ve-option-pill ${
                    selectedVideoClip.speed === spd ? "is-active" : ""
                  }`}
                  onClick={() =>
                    dispatch({
                      type: "SET_CLIP_SPEED",
                      id: selectedVideoClip.id,
                      speed: spd,
                    })
                  }
                >
                  {spd}x
                </button>
              ))}
            </div>
            <p className="yf-ve-sheet-hint">{copy.speedNote}</p>
          </div>
        )}
      </SmoothBottomSheet>

      {/* SmoothBottomSheet: Text Overlay */}
      <SmoothBottomSheet
        open={activeSheet === "text"}
        title={editingOverlayId ? copy.textSheetTitleEdit : copy.textSheetTitleAdd}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        initialHeight="tall"
        onClose={() => setActiveSheet(null)}
      >
        <div className="yf-ve-sheet-stack">
          <div className="yf-ve-field">
            <input
              type="text"
              dir="auto"
              className="yf-ve-text-input"
              value={textDraft}
              placeholder={copy.textPlaceholder}
              onChange={(e) => setTextDraft(e.target.value)}
              data-testid="input-ve-text-overlay"
            />
          </div>

          <div className="yf-ve-field">
            <label>{copy.textBgStyle}</label>
            <div className="yf-ve-pill-grid">
              {BG_STYLES.map((bg) => (
                <button
                  key={bg}
                  type="button"
                  className={`yf-ve-option-pill ${textBg === bg ? "is-active" : ""}`}
                  onClick={() => setTextBg(bg)}
                >
                  {copy.bgStyles[bg]}
                </button>
              ))}
            </div>
          </div>

          <div className="yf-ve-field">
            <label>{copy.textAnimation}</label>
            <div className="yf-ve-pill-grid">
              {TEXT_ANIMS.map((anim) => (
                <button
                  key={anim}
                  type="button"
                  className={`yf-ve-option-pill ${textAnim === anim ? "is-active" : ""}`}
                  onClick={() => setTextAnim(anim)}
                >
                  {copy.animations[anim]}
                </button>
              ))}
            </div>
          </div>

          <div className="yf-ve-field">
            <label>{copy.textColor}</label>
            <div className="yf-ve-swatch-row">
              {TEXT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`yf-ve-swatch ${textColor === hex ? "is-active" : ""}`}
                  style={{ background: hex }}
                  aria-label={hex}
                  onClick={() => setTextColor(hex)}
                />
              ))}
            </div>
          </div>

          <div className="yf-ve-field">
            <label>
              <span>{copy.textPositionY}</span>
              <span dir="ltr">{Math.round(textPosY * 100)}%</span>
            </label>
            <input
              type="range"
              className="yf-ve-range"
              min={0.12}
              max={0.88}
              step={0.02}
              value={textPosY}
              onChange={(e) => setTextPosY(Number(e.target.value))}
            />
          </div>

          <div className="yf-ve-field">
            <label>
              <span>{copy.textSize}</span>
              <span dir="ltr">{textFontSize}px</span>
            </label>
            <input
              type="range"
              className="yf-ve-range"
              min={22}
              max={76}
              step={2}
              value={textFontSize}
              onChange={(e) => setTextFontSize(Number(e.target.value))}
            />
          </div>

          <div className="yf-ve-field">
            <label>
              <span>{copy.textDuration}</span>
              <span dir="ltr">{textDur.toFixed(1)}s</span>
            </label>
            <input
              type="range"
              className="yf-ve-range"
              min={0.5}
              max={12}
              step={0.5}
              value={textDur}
              onChange={(e) => setTextDur(Number(e.target.value))}
            />
          </div>

          <button
            type="button"
            className="yf-ve-sheet-btn is-primary"
            disabled={!textDraft.trim()}
            onClick={handleSaveTextOverlay}
            data-testid="button-ve-save-text"
          >
            <span>{editingOverlayId ? copy.textSaveBtn : copy.textAddBtn}</span>
          </button>
        </div>
      </SmoothBottomSheet>

      {/* SmoothBottomSheet: Filter & Framing */}
      <SmoothBottomSheet
        open={activeSheet === "filter" && Boolean(selectedVideoClip)}
        title={copy.filterSheetTitle}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        onClose={() => setActiveSheet(null)}
      >
        {selectedVideoClip && (
          <div className="yf-ve-sheet-stack">
            <div className="yf-ve-pill-grid">
              {VIDEO_EDIT_FILTERS.map((flt) => (
                <button
                  key={flt}
                  type="button"
                  className={`yf-ve-option-pill ${
                    selectedVideoClip.filter === flt ? "is-active" : ""
                  }`}
                  onClick={() =>
                    dispatch({
                      type: "SET_CLIP_FILTER",
                      id: selectedVideoClip.id,
                      filter: flt,
                    })
                  }
                >
                  {copy.filters[flt]}
                </button>
              ))}
            </div>

            <div className="yf-ve-field">
              <label>{copy.fitModeLabel}</label>
              <div className="yf-ve-pill-grid">
                <button
                  type="button"
                  className={`yf-ve-option-pill ${
                    selectedVideoClip.fitMode === "cover" ? "is-active" : ""
                  }`}
                  onClick={() =>
                    dispatch({
                      type: "SET_CLIP_FIT_MODE",
                      id: selectedVideoClip.id,
                      fitMode: "cover",
                    })
                  }
                >
                  {copy.fitCover}
                </button>
                <button
                  type="button"
                  className={`yf-ve-option-pill ${
                    selectedVideoClip.fitMode === "contain" ? "is-active" : ""
                  }`}
                  onClick={() =>
                    dispatch({
                      type: "SET_CLIP_FIT_MODE",
                      id: selectedVideoClip.id,
                      fitMode: "contain",
                    })
                  }
                >
                  {copy.fitContain}
                </button>
              </div>
            </div>
          </div>
        )}
      </SmoothBottomSheet>

      {/* SmoothBottomSheet: Audio & SFX */}
      <SmoothBottomSheet
        open={activeSheet === "audio"}
        title={copy.audioSheetTitle}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        onClose={() => setActiveSheet(null)}
      >
        <div className="yf-ve-sheet-stack">
          <button
            type="button"
            className="yf-ve-sheet-btn is-primary"
            onClick={() => audioInputRef.current?.click()}
            data-testid="button-ve-import-audio"
          >
            <Music size={16} aria-hidden="true" />
            <span>{copy.audioImportBtn}</span>
          </button>

          <button
            type="button"
            className="yf-ve-sheet-btn is-muted"
            disabled
            data-testid="button-ve-sfx-soon"
          >
            <Sparkles size={15} aria-hidden="true" />
            <span>{copy.audioSfxSoonBtn}</span>
          </button>
          <p className="yf-ve-sheet-hint">{copy.audioSfxSoonHint}</p>

          {(selectedAudioClip || selectedVideoClip) ? (
            <>
              <div className="yf-ve-field">
                <label>
                  <span>{copy.audioClipVolume}</span>
                  <span dir="ltr">
                    {Math.round(
                      (selectedAudioClip
                        ? selectedAudioClip.volume
                        : selectedVideoClip!.volume) * 100,
                    )}
                    %
                  </span>
                </label>
                <input
                  type="range"
                  className="yf-ve-range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={
                    selectedAudioClip
                      ? selectedAudioClip.volume
                      : selectedVideoClip!.volume
                  }
                  onChange={(e) => {
                    const vol = Number(e.target.value);
                    if (selectedAudioClip) {
                      dispatch({
                        type: "UPDATE_CLIP_AUDIO",
                        track: "audio",
                        id: selectedAudioClip.id,
                        patch: { volume: vol, muted: vol === 0 },
                      });
                    } else if (selectedVideoClip) {
                      dispatch({
                        type: "UPDATE_CLIP_AUDIO",
                        track: "video",
                        id: selectedVideoClip.id,
                        patch: { volume: vol, muted: vol === 0 },
                      });
                    }
                  }}
                />
              </div>

              <button
                type="button"
                className="yf-ve-sheet-btn"
                onClick={() => {
                  if (selectedAudioClip) {
                    dispatch({
                      type: "UPDATE_CLIP_AUDIO",
                      track: "audio",
                      id: selectedAudioClip.id,
                      patch: { muted: !selectedAudioClip.muted },
                    });
                  } else if (selectedVideoClip) {
                    dispatch({
                      type: "UPDATE_CLIP_AUDIO",
                      track: "video",
                      id: selectedVideoClip.id,
                      patch: { muted: !selectedVideoClip.muted },
                    });
                  }
                }}
              >
                {(selectedAudioClip ? selectedAudioClip.muted : selectedVideoClip!.muted) ? (
                  <>
                    <Volume2 size={16} aria-hidden="true" />
                    <span>{copy.audioUnmute}</span>
                  </>
                ) : (
                  <>
                    <VolumeX size={16} aria-hidden="true" />
                    <span>{copy.audioMute}</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <p className="yf-ve-sheet-hint">{copy.audioNoSelection}</p>
          )}
        </div>
      </SmoothBottomSheet>

      {/* SmoothBottomSheet: Export Quality Picker */}
      <SmoothBottomSheet
        open={activeSheet === "export"}
        title={copy.exportSheetTitle}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        onClose={() => setActiveSheet(null)}
      >
        <div className="yf-ve-sheet-stack">
          <div className="yf-ve-pill-grid">
            <button
              type="button"
              className={`yf-ve-option-pill ${exportQuality === "720p" ? "is-active" : ""}`}
              onClick={() => setExportQuality("720p")}
              data-testid="button-ve-export-720"
            >
              {copy.exportQuality720}
            </button>
            <button
              type="button"
              className={`yf-ve-option-pill ${exportQuality === "1080p" ? "is-active" : ""}`}
              onClick={() => setExportQuality("1080p")}
              data-testid="button-ve-export-1080"
            >
              {copy.exportQuality1080}
            </button>
          </div>

          <button
            type="button"
            className="yf-ve-sheet-btn is-primary"
            onClick={() => void handleStartExport()}
            data-testid="button-ve-start-export"
          >
            <Download size={16} aria-hidden="true" />
            <span>{copy.exportStartBtn}</span>
          </button>
        </div>
      </SmoothBottomSheet>

      {/* SmoothBottomSheet: Unsaved Changes Guard */}
      <SmoothBottomSheet
        open={activeSheet === "unsaved"}
        title={copy.unsavedTitle}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        onClose={() => setActiveSheet(null)}
      >
        <div className="yf-ve-sheet-stack">
          <p className="yf-ve-sheet-hint">{copy.unsavedBody}</p>
          <button
            type="button"
            className="yf-ve-sheet-btn is-primary"
            onClick={() => setActiveSheet(null)}
          >
            <span>{copy.unsavedKeepEditing}</span>
          </button>
          <button
            type="button"
            className="yf-ve-sheet-btn"
            style={{ color: "#fca5a5" }}
            onClick={() => {
              setActiveSheet(null);
              cleanupResources();
              onClose();
            }}
            data-testid="button-ve-discard-close"
          >
            <span>{copy.unsavedDiscard}</span>
          </button>
        </div>
      </SmoothBottomSheet>
    </div>
  );
}
