import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { MobileSelect } from "@/components/ui/MobileSelect";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  Film,
  FileCode2,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  buildSceneExternalPrompt,
  canExportCanvasVideo,
  clearYMotionStockKey,
  createActivityEntry,
  createBlankScene,
  createDraftProject,
  deleteYMotionProject,
  duplicateYMotionProject,
  exportProjectVideo,
  exportStandaloneHtmlVideo,
  getProjectDimensions,
  getProjectTotalDuration,
  getSceneAtTime,
  isSafeCanvasImageSource,
  listYMotionProjects,
  listYMotionStockKeySummaries,
  preloadProjectImages,
  renderProjectFrame,
  runProducerStage,
  runResearchStage,
  runWriterStage,
  saveYMotionProject,
  saveYMotionStockKey,
  searchFreeSceneMedia,
  type YMotionAspectRatio,
  type YMotionLanguage,
  type YMotionModelHint,
  type YMotionMotionStyle,
  type YMotionPipeline,
  type YMotionProject,
  type YMotionRole,
  type YMotionScene,
  type YMotionStockByokProvider,
  type YMotionStockKeySummary,
} from "@/lib/ymotion";
import { BrokenRingLoader, OrbitPairLoader } from "@/components/ui/ActivityLoaders";
import { useBackEntry } from "@/hooks/use-back-entry";
import { BACK_PRIORITY } from "@/lib/platform/backStack";

export type YMotionStudioProps = {
  locale: string;
  refreshSignal?: number;
  activeModelHint?: YMotionModelHint;
  onBack: () => void;
  onProjectsChanged?: (count: number) => void;
  onSendPromptToChat?: (prompt: string) => void;
};

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4_000);
}

const ROLE_BADGE_COLORS: Record<YMotionRole, string> = {
  researcher: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  writer: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  producer: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  editor: "bg-zinc-500/20 text-zinc-200 border-zinc-400/30",
};

const MAX_UPLOAD_BYTES = 3_500_000;

export default function YMotionStudio({
  locale,
  refreshSignal = 0,
  activeModelHint,
  onBack,
  onProjectsChanged,
  onSendPromptToChat,
}: YMotionStudioProps) {
  const normLocale = locale.toLowerCase();
  const isAr = normLocale.startsWith("ar");
  const isFr = normLocale.startsWith("fr");
  const dir: "rtl" | "ltr" = isAr ? "rtl" : "ltr";
  const tr = useCallback(
    (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en),
    [isAr, isFr],
  );

  // Project list & active workspace state
  const [projects, setProjects] = useState<YMotionProject[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeProject, setActiveProject] = useState<YMotionProject | null>(null);

  // New project form state
  const [pipeline, setPipeline] = useState<YMotionPipeline>("documentary");
  const [topic, setTopic] = useState("");
  const [aspectRatio, setAspectRatio] = useState<YMotionAspectRatio>("9:16");
  const [scriptLang, setScriptLang] = useState<YMotionLanguage>(isAr ? "ar" : "en");

  // Optional stock BYOK keys drawer
  const [keysOpen, setKeysOpen] = useState(false);
  const [stockKeySummaries, setStockKeySummaries] = useState<YMotionStockKeySummary[]>([]);
  const [pexelsInput, setPexelsInput] = useState("");
  const [unsplashInput, setUnsplashInput] = useState("");
  const [savingKey, setSavingKey] = useState<YMotionStockByokProvider | null>(null);

  // Workflow execution & status
  const [busyStage, setBusyStage] = useState<"scripting" | "producing" | "exporting" | null>(
    null,
  );
  const [producerProgress, setProducerProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [exportProgress, setExportProgress] = useState<{ pct: number; phase: string } | null>(
    null,
  );
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [activityOpen, setActivityOpen] = useState(true);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Preview player state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [imagesVersion, setImagesVersion] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playTime, setPlayTime] = useState(0);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const lastSpokenSceneIdRef = useRef<string | null>(null);
  const playTimeRef = useRef(0);
  playTimeRef.current = playTime;

  // Visual swapper modal / sheet state
  const [swapSceneId, setSwapSceneId] = useState<string | null>(null);
  const [swapQuery, setSwapQuery] = useState("");
  const [swapSearching, setSwapSearching] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useBackEntry(swapSceneId !== null, () => setSwapSceneId(null), {
    priority: BACK_PRIORITY.sheet + 1,
    kind: "sheet",
  });
  useBackEntry(keysOpen, () => setKeysOpen(false), {
    priority: BACK_PRIORITY.sheet,
    kind: "sheet",
  });
  useBackEntry(
    activeProject !== null,
    () => {
      abortRef.current?.abort();
      setIsPlaying(false);
      if (typeof window !== "undefined") {
        try {
          window.speechSynthesis?.cancel();
        } catch {
          // ignore
        }
      }
      setActiveProject(null);
    },
    {
      priority: BACK_PRIORITY.subView + 1,
      kind: "view",
    },
  );

  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => {
      setStatusToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const refreshProjects = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await listYMotionProjects();
      setProjects(list);
      onProjectsChanged?.(list.length);
    } finally {
      setLoadingList(false);
    }
  }, [onProjectsChanged]);

  const refreshStockKeys = useCallback(async () => {
    try {
      const list = await listYMotionStockKeySummaries();
      setStockKeySummaries(list);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects, refreshSignal]);

  useEffect(() => {
    if (keysOpen) void refreshStockKeys();
  }, [keysOpen, refreshStockKeys]);

  // Cancel any in-flight work or speech on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const stopSpeech = useCallback(() => {
    lastSpokenSceneIdRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  // Preload scene images into Canvas cache whenever the ready project or scene URLs change
  const sceneImageSig = useMemo(() => {
    if (!activeProject) return "";
    return activeProject.scenes
      .map((s) => `${s.id}:${s.mediaType}:${s.mediaUrl ?? ""}`)
      .join("|");
  }, [activeProject]);

  useEffect(() => {
    if (!activeProject || activeProject.stage !== "ready") return;
    let cancelled = false;
    const controller = new AbortController();
    void preloadProjectImages(activeProject, controller.signal).then((cache) => {
      if (!cancelled) {
        imageCacheRef.current = cache;
        setImagesVersion((v) => v + 1);
      }
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeProject?.id, activeProject?.stage, sceneImageSig]);

  // Redraw canvas frame whenever time, project, or preloaded images change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeProject || activeProject.stage !== "ready") return;
    const { width, height } = getProjectDimensions(activeProject);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderProjectFrame(ctx, activeProject, playTime, imageCacheRef.current);
  }, [activeProject, playTime, imagesVersion]);

  // Playback animation loop
  useEffect(() => {
    if (!isPlaying || !activeProject || activeProject.stage !== "ready") return;
    const total = getProjectTotalDuration(activeProject);
    let rafId = 0;
    let lastTs = 0;

    const tick = (now: number) => {
      if (!lastTs) lastTs = now;
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      const nextTime = playTimeRef.current + dt;
      if (nextTime >= total) {
        setPlayTime(0);
        setIsPlaying(false);
        stopSpeech();
        return;
      }
      setPlayTime(nextTime);

      if (ttsEnabled && typeof window !== "undefined" && "speechSynthesis" in window) {
        const hit = getSceneAtTime(activeProject, nextTime);
        if (hit && hit.scene.id !== lastSpokenSceneIdRef.current) {
          lastSpokenSceneIdRef.current = hit.scene.id;
          try {
            window.speechSynthesis.cancel();
            const text = (hit.scene.narration || hit.scene.caption).trim();
            if (text) {
              const utter = new SpeechSynthesisUtterance(text);
              utter.lang = activeProject.language === "ar" ? "ar-SA" : "en-US";
              window.speechSynthesis.speak(utter);
            }
          } catch {
            // ignore TTS errors in restricted WebViews
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, activeProject, ttsEnabled, stopSpeech]);

  const handleSaveStockKey = async (provider: YMotionStockByokProvider) => {
    const raw = provider === "pexels" ? pexelsInput : unsplashInput;
    if (!raw.trim()) return;
    setSavingKey(provider);
    setErrorBanner(null);
    try {
      await saveYMotionStockKey(provider, raw);
      if (provider === "pexels") setPexelsInput("");
      else setUnsplashInput("");
      await refreshStockKeys();
      showToast(
        tr(
          `تم حفظ مفتاح ${provider} بأمان في الخزنة المشفرة.`,
          `Clé ${provider} enregistrée dans le coffre chiffré.`,
          `${provider} key saved securely to E2EE vault.`,
        ),
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Could not save key.");
    } finally {
      setSavingKey(null);
    }
  };

  const handleClearStockKey = async (provider: YMotionStockByokProvider) => {
    setSavingKey(provider);
    try {
      await clearYMotionStockKey(provider);
      await refreshStockKeys();
      showToast(
        tr(`تم حذف مفتاح ${provider}.`, `Clé ${provider} supprimée.`, `${provider} key removed.`),
      );
    } finally {
      setSavingKey(null);
    }
  };

  const handleStartNewProject = async () => {
    const cleanTopic = topic.trim();
    if (!cleanTopic) {
      setErrorBanner(
        tr("أدخل موضوع الفيديو أولًا.", "Saisissez un sujet vidéo d'abord.", "Enter a video topic first."),
      );
      return;
    }

    setErrorBanner(null);
    setIsPlaying(false);
    stopSpeech();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBusyStage("scripting");
    try {
      let project = createDraftProject({
        topic: cleanTopic,
        pipeline,
        aspectRatio,
        language: scriptLang,
      });
      project = await saveYMotionProject(project);
      setActiveProject(project);
      setPlayTime(0);

      project = await runResearchStage(project, {
        signal: controller.signal,
        onUpdate: (p) => setActiveProject(p),
      });
      if (controller.signal.aborted) return;

      project = await runWriterStage(project, {
        modelHint: activeModelHint,
        signal: controller.signal,
        onUpdate: (p) => setActiveProject(p),
      });
      if (controller.signal.aborted) return;

      setActiveProject(project);
      setTopic("");
      await refreshProjects();
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorBanner(err instanceof Error ? err.message : "Pipeline failed.");
      }
    } finally {
      setBusyStage(null);
    }
  };

  const handleRegenerateScript = async () => {
    if (!activeProject) return;
    setErrorBanner(null);
    setIsPlaying(false);
    stopSpeech();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBusyStage("scripting");
    try {
      const updated = await runWriterStage(activeProject, {
        modelHint: activeModelHint,
        signal: controller.signal,
        onUpdate: (p) => setActiveProject(p),
      });
      if (!controller.signal.aborted) {
        setActiveProject(updated);
        await refreshProjects();
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorBanner(err instanceof Error ? err.message : "Script regeneration failed.");
      }
    } finally {
      setBusyStage(null);
    }
  };

  const persistProjectPatch = async (updated: YMotionProject) => {
    setActiveProject(updated);
    const saved = await saveYMotionProject(updated);
    setActiveProject(saved);
    void refreshProjects();
  };

  const handleUpdateScene = (sceneId: string, patch: Partial<YMotionScene>) => {
    if (!activeProject) return;
    const nextScenes = activeProject.scenes.map((s) =>
      s.id === sceneId ? { ...s, ...patch } : s,
    );
    void persistProjectPatch({ ...activeProject, scenes: nextScenes });
  };

  const handleMoveScene = (idx: number, delta: -1 | 1) => {
    if (!activeProject) return;
    const target = idx + delta;
    if (target < 0 || target >= activeProject.scenes.length) return;
    const next = [...activeProject.scenes];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved!);
    const reindexed = next.map((s, i) => ({ ...s, index: i }));
    void persistProjectPatch({ ...activeProject, scenes: reindexed });
  };

  const handleAddScene = () => {
    if (!activeProject) return;
    const newScene = createBlankScene(activeProject.scenes.length, {
      pipeline: activeProject.pipeline,
      language: activeProject.language,
    });
    void persistProjectPatch({
      ...activeProject,
      scenes: [...activeProject.scenes, newScene],
    });
  };

  const handleRemoveScene = (sceneId: string) => {
    if (!activeProject || activeProject.scenes.length <= 1) return;
    const next = activeProject.scenes
      .filter((s) => s.id !== sceneId)
      .map((s, i) => ({ ...s, index: i }));
    void persistProjectPatch({ ...activeProject, scenes: next });
  };

  const handleApproveAndProduce = async () => {
    if (!activeProject || activeProject.scenes.length === 0) return;
    setErrorBanner(null);
    setIsPlaying(false);
    stopSpeech();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBusyStage("producing");
    setProducerProgress({ done: 0, total: activeProject.scenes.length });
    try {
      const finished = await runProducerStage(
        activeProject,
        (updated, done, total) => {
          setActiveProject(updated);
          setProducerProgress({ done, total });
        },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setActiveProject(finished);
        setPlayTime(0);
        await refreshProjects();
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorBanner(err instanceof Error ? err.message : "Producer stage failed.");
      }
    } finally {
      setBusyStage(null);
      setProducerProgress(null);
    }
  };

  const handleOpenSwapper = (scene: YMotionScene) => {
    setSwapSceneId(scene.id);
    setSwapQuery(scene.visualQuery || activeProject?.topic || "");
  };

  const handleSearchSwapCandidates = async () => {
    if (!activeProject || !swapSceneId || !swapQuery.trim()) return;
    setSwapSearching(true);
    try {
      const candidates = await searchFreeSceneMedia(swapQuery.trim(), { maxResults: 6 });
      const nextScenes = activeProject.scenes.map((s) =>
        s.id === swapSceneId
          ? {
              ...s,
              visualQuery: swapQuery.trim(),
              mediaCandidates: candidates,
            }
          : s,
      );
      await persistProjectPatch({ ...activeProject, scenes: nextScenes });
    } finally {
      setSwapSearching(false);
    }
  };

  const handleSelectCandidate = async (url: string, credit?: string) => {
    if (!activeProject || !swapSceneId || !isSafeCanvasImageSource(url)) return;
    const nextScenes = activeProject.scenes.map((s) =>
      s.id === swapSceneId
        ? {
            ...s,
            mediaType: "image" as const,
            mediaUrl: url,
            mediaCredit: credit || "Archive",
            status: "ready" as const,
          }
        : s,
    );
    await persistProjectPatch({ ...activeProject, scenes: nextScenes });
    setSwapSceneId(null);
    showToast(tr("تم تبديل صورة المشهد.", "Visuel de scène remplacé.", "Scene visual updated."));
  };

  const handleUploadGalleryImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeProject || !swapSceneId) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorBanner(
        tr(
          "حجم الصورة كبير (الحد الأقصى 3.5 ميجابايت لحماية ذاكرة الهاتف).",
          "Image trop lourde (max 3,5 Mo pour la mémoire mobile).",
          "Image too large (max 3.5 MB to protect mobile RAM).",
        ),
      );
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      if (isSafeCanvasImageSource(res)) {
        void handleSelectCandidate(res, tr("صورة محلية", "Image locale", "Local image"));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportVideo = async () => {
    if (!activeProject) return;
    setErrorBanner(null);
    setIsPlaying(false);
    stopSpeech();

    if (!canExportCanvasVideo()) {
      const htmlRes = exportStandaloneHtmlVideo(activeProject);
      triggerBlobDownload(htmlRes.blob, htmlRes.filename);
      showToast(
        tr(
          "المتصفح لا يدعم تسجيل الفيديو — تم تصدير مشغل HTML تفاعلي بدلًا منه.",
          "Enregistrement non pris en charge — lecteur HTML interactif exporté.",
          "MediaRecorder unavailable — exported interactive HTML player instead.",
        ),
      );
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusyStage("exporting");
    setExportProgress({ pct: 5, phase: "Preparing…" });
    try {
      const result = await exportProjectVideo(
        activeProject,
        (pct, phase) => setExportProgress({ pct, phase }),
        controller.signal,
      );
      triggerBlobDownload(result.blob, result.filename);
      const updated = {
        ...activeProject,
        activityLog: [
          ...activeProject.activityLog,
          createActivityEntry(
            "editor",
            tr(
              `تم تصدير الفيديو محليًا: ${result.filename}`,
              `Vidéo exportée localement : ${result.filename}`,
              `Exported video locally: ${result.filename}`,
            ),
            "$0.00",
          ),
        ].slice(-80),
      };
      await persistProjectPatch(updated);
      showToast(
        tr("اكتمل تصدير الفيديو.", "Export vidéo terminé.", "Video export complete."),
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorBanner(
          err instanceof Error
            ? `${err.message} — ${tr("جرّب تصدير HTML التفاعلي.", "Essayez l'export HTML interactif.", "Try Interactive HTML export.")}`
            : "Export failed.",
        );
      }
    } finally {
      setBusyStage(null);
      setExportProgress(null);
    }
  };

  const handleExportHtml = () => {
    if (!activeProject) return;
    const htmlRes = exportStandaloneHtmlVideo(activeProject);
    triggerBlobDownload(htmlRes.blob, htmlRes.filename);
    showToast(
      tr(
        "تم تصدير مشغل HTML تفاعلي قابل للمشاركة.",
        "Lecteur HTML interactif exporté.",
        "Interactive HTML player exported.",
      ),
    );
  };

  const handleCopyScript = async () => {
    if (!activeProject) return;
    const credits = Array.from(
      new Set(activeProject.scenes.map((s) => s.mediaCredit).filter(Boolean)),
    );
    const lines = [
      `# ${activeProject.title}`,
      `Pipeline: ${activeProject.pipeline} · ${activeProject.aspectRatio}`,
      "",
      ...activeProject.scenes.map(
        (s, i) => `S${i + 1} (${s.durationSec}s): ${s.narration}\nCaption: ${s.caption}`,
      ),
    ];
    if (credits.length > 0) {
      lines.push("", "Credits:", ...credits.map((c) => `- ${c}`));
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showToast(
        tr("تم نسخ السيناريو والاعتمادات.", "Script et crédits copiés.", "Script & credits copied."),
      );
    } catch {
      setErrorBanner(tr("تعذر النسخ إلى الحافظة.", "Échec de copie.", "Could not copy."));
    }
  };

  const handleSendToExternalTool = async (scene: YMotionScene) => {
    if (!activeProject) return;
    const bridgePrompt = [
      "Generate a cinematic storyboard visual using Google Flow MCP or Higgsfield if connected:",
      buildSceneExternalPrompt(activeProject, scene),
    ].join("\n\n");
    if (onSendPromptToChat) {
      onSendPromptToChat(bridgePrompt);
      return;
    }
    try {
      await navigator.clipboard.writeText(bridgePrompt);
      showToast(
        tr(
          "تم نسخ برومبت المشهد لإرساله إلى Google Flow MCP / Higgsfield.",
          "Prompt copié pour Google Flow MCP / Higgsfield.",
          "Scene prompt copied for Google Flow MCP / Higgsfield.",
        ),
      );
    } catch {
      // ignore
    }
  };

  const jumpToScene = (sceneIndex: number) => {
    if (!activeProject) return;
    let offset = 0;
    for (let i = 0; i < sceneIndex && i < activeProject.scenes.length; i += 1) {
      offset += Math.max(1, activeProject.scenes[i]!.durationSec || 5);
    }
    stopSpeech();
    setPlayTime(offset);
  };

  const activeSwapScene = useMemo(
    () => activeProject?.scenes.find((s) => s.id === swapSceneId) ?? null,
    [activeProject, swapSceneId],
  );

  const totalDuration = activeProject ? getProjectTotalDuration(activeProject) : 0;

  return (
    <div
      dir={dir}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#141413] text-zinc-100"
      data-testid="ymotion-studio"
    >
      {/* Top Bar */}
      <header
        className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#1b1b1a] px-3 pb-2.5"
        style={{ paddingTop: "calc(10px + var(--yf-safe-top, env(safe-area-inset-top, 0px)))" }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (activeProject) {
                abortRef.current?.abort();
                setIsPlaying(false);
                stopSpeech();
                setActiveProject(null);
              } else {
                onBack();
              }
            }}
            className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-200 transition hover:bg-white/10"
            style={{ touchAction: "manipulation" }}
            aria-label={tr("رجوع", "Retour", "Back")}
            data-testid="ymotion-back-btn"
          >
            <ArrowLeft size={18} className="rtl:rotate-180" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Clapperboard size={16} className="shrink-0 text-[#d9941e]" aria-hidden="true" />
              <h1 className="truncate text-sm font-semibold text-zinc-100">
                {activeProject ? activeProject.title : "YMotion"}
              </h1>
            </div>
            <p className="truncate text-[11px] text-zinc-400">
              {activeProject
                ? `${activeProject.pipeline} · ${activeProject.aspectRatio} · ${activeProject.stage.replace("_", " ")}`
                : tr(
                    "استوديو المونتاج الرباعي · بدون خادم",
                    "Studio montage 4 rôles · Zéro serveur",
                    "4-Agent Video Studio · Zero Server",
                  )}
            </p>
          </div>
        </div>

        {activeProject && (
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              stopSpeech();
              setActiveProject(null);
            }}
            className="inline-flex min-h-10 shrink-0 items-center rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 hover:bg-white/10"
            style={{ touchAction: "manipulation" }}
          >
            {tr("المشاريع", "Projets", "Projects")}
          </button>
        )}
      </header>

      {/* Main Scroll Area */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
          {statusToast && (
            <div
              role="status"
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-200"
            >
              {statusToast}
            </div>
          )}

          {errorBanner && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
            >
              <span className="min-w-0 break-words">{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-white/10"
                aria-label={tr("إغلاق", "Fermer", "Dismiss")}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}

          {/* ==================== VIEW 1: PROJECT HUB ==================== */}
          {!activeProject && (
            <>
              <section className="rounded-2xl border border-white/10 bg-[#1b1b1a] p-4">
                <h2 className="mb-3 text-sm font-semibold text-zinc-100">
                  {tr("اختر مسار الإنتاج", "Choisir un pipeline", "Choose Pipeline")}
                </h2>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(
                    [
                      {
                        id: "documentary" as const,
                        icon: Film,
                        title: tr("مونتاج وثائقي", "Documentaire", "Documentary Montage"),
                        badge: tr("مجاني · $0", "Gratuit · 0$", "Free · $0"),
                        desc: tr(
                          "صور أرشيفية حقيقية من Wikimedia وNASA وArchive.org مع حركة Ken Burns.",
                          "Archives réelles Wikimedia, NASA et Archive.org avec Ken Burns.",
                          "Real archival visuals from Wikimedia, NASA & Archive.org with Ken Burns.",
                        ),
                      },
                      {
                        id: "explainer" as const,
                        icon: Layers,
                        title: tr("شرح متحرك", "Explicatif animé", "Animated Explainer"),
                        badge: tr("كود موشن · $0", "Motion code · 0$", "Code Motion · $0"),
                        desc: tr(
                          "بطاقات موشن جرافيك حادة ومتحركة مبرمجة محليًا بدون جلب صور.",
                          "Cartes motion-graphics nettes rendues localement.",
                          "Crisp kinetic motion-graphics cards rendered directly on-device.",
                        ),
                      },
                      {
                        id: "cinematic" as const,
                        icon: Clapperboard,
                        title: tr("ستوري بورد سينمائي", "Storyboard ciné", "Cinematic Storyboard"),
                        badge: "Story Bible",
                        desc: tr(
                          "تناسق بصري للشخصيات والأسلوب مع جسر إرسال إلى Google Flow MCP.",
                          "Bible visuelle cohérente avec pont Google Flow MCP / Higgsfield.",
                          "Story-Bible consistent prompts + Google Flow MCP / Higgsfield bridge.",
                        ),
                      },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const selected = pipeline === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setPipeline(item.id)}
                        data-testid={`ymotion-pipeline-${item.id}`}
                        className={`flex min-h-10 min-w-0 flex-col gap-1.5 rounded-xl border p-3 text-start transition ${
                          selected
                            ? "border-[#d9941e] bg-[#d9941e]/10"
                            : "border-white/10 bg-[#141413] hover:border-white/25"
                        }`}
                        style={{ touchAction: "manipulation" }}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <Icon
                            size={16}
                            className={selected ? "text-[#d9941e]" : "text-zinc-400"}
                            aria-hidden="true"
                          />
                          <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                            {item.badge}
                          </span>
                        </div>
                        <span className="text-sm font-semibold text-zinc-100">{item.title}</span>
                        <span className="text-xs leading-relaxed text-zinc-400">{item.desc}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Topic Input & Options */}
                <div className="mt-4 flex flex-col gap-3">
                  <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-300">
                    <span>
                      {tr("موضوع الفيديو أو الفكرة", "Sujet ou idée de la vidéo", "Video Topic or Idea")}
                    </span>
                    <textarea
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      rows={3}
                      placeholder={tr(
                        "مثال: كيف غيّر تلسكوب جيمس ويب فهمنا للكون المبكر",
                        "Ex. : Comment le télescope James Webb a transformé notre vision de l'univers",
                        "e.g. How the James Webb telescope reshaped our view of the early universe",
                      )}
                      className="w-full min-w-0 resize-none rounded-xl border border-white/15 bg-[#141413] px-3.5 py-2.5 text-base text-zinc-100 placeholder:text-zinc-500 focus:border-[#d9941e] focus:outline-none"
                      data-testid="ymotion-topic-input"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-xl border border-white/10 bg-[#141413] p-1">
                      {(["9:16", "16:9"] as const).map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => setAspectRatio(ratio)}
                          className={`min-h-10 rounded-lg px-3 text-xs font-medium transition ${
                            aspectRatio === ratio
                              ? "bg-[#d9941e] text-[#141413]"
                              : "text-zinc-300 hover:bg-white/5"
                          }`}
                          style={{ touchAction: "manipulation" }}
                        >
                          {ratio === "9:16"
                            ? tr("9:16 ريلز", "9:16 Reels", "9:16 Reels")
                            : tr("16:9 يوتيوب", "16:9 YouTube", "16:9 YouTube")}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex rounded-xl border border-white/10 bg-[#141413] p-1">
                      {(
                        [
                          { id: "ar" as const, label: "العربية" },
                          { id: "en" as const, label: "English" },
                        ] as const
                      ).map((lg) => (
                        <button
                          key={lg.id}
                          type="button"
                          onClick={() => setScriptLang(lg.id)}
                          className={`min-h-10 rounded-lg px-3 text-xs font-medium transition ${
                            scriptLang === lg.id
                              ? "bg-white/15 text-zinc-100"
                              : "text-zinc-400 hover:bg-white/5"
                          }`}
                          style={{ touchAction: "manipulation" }}
                        >
                          {lg.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyStage !== null || !topic.trim()}
                    onClick={() => void handleStartNewProject()}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#d9941e] px-4 text-sm font-semibold text-[#141413] transition hover:bg-[#e5a22b] disabled:opacity-50"
                    style={{ touchAction: "manipulation" }}
                    data-testid="ymotion-start-btn"
                  >
                    {busyStage === "scripting" ? (
                      <OrbitPairLoader size={16} />
                    ) : (
                      <Search size={16} aria-hidden="true" />
                    )}
                    <span>
                      {tr(
                        "ابدأ البحث وكتابة السيناريو",
                        "Lancer recherche & script",
                        "Start Research & Script",
                      )}
                    </span>
                  </button>
                </div>
              </section>

              {/* Optional Stock Keys (E2EE Vault) */}
              <section className="rounded-2xl border border-white/10 bg-[#1b1b1a]">
                <button
                  type="button"
                  onClick={() => setKeysOpen((v) => !v)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-2.5 text-start text-xs font-medium text-zinc-300 hover:bg-white/[0.03]"
                  style={{ touchAction: "manipulation" }}
                  aria-expanded={keysOpen}
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <KeyRound size={15} className="shrink-0 text-[#d9941e]" aria-hidden="true" />
                    <span className="truncate">
                      {tr(
                        "مفاتيح الصور الاختيارية (Pexels / Unsplash) — اختياري",
                        "Clés stock optionnelles (Pexels / Unsplash)",
                        "Optional Stock Keys (Pexels / Unsplash)",
                      )}
                    </span>
                  </span>
                  {keysOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {keysOpen && (
                  <div className="flex flex-col gap-3 border-t border-white/10 p-4 text-xs">
                    <p className="text-zinc-400">
                      {tr(
                        "Wikimedia Commons وNASA وInternet Archive تعمل مجانًا دون أي مفاتيح. تُحفظ مفاتيحك الاختيارية داخل خزنة YFactory المشفّرة (E2EE).",
                        "Wikimedia, NASA et Internet Archive fonctionnent gratuitement sans clé. Les clés optionnelles sont chiffrées dans le coffre E2EE.",
                        "Wikimedia Commons, NASA, and Internet Archive work free with zero keys. Optional keys are stored exclusively in YFactory's E2EE vault.",
                      )}
                    </p>
                    {(["pexels", "unsplash"] as const).map((provider) => {
                      const summary = stockKeySummaries.find((s) => s.provider === provider);
                      const val = provider === "pexels" ? pexelsInput : unsplashInput;
                      return (
                        <div
                          key={provider}
                          className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#141413] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold capitalize text-zinc-200">{provider}</span>
                            {summary?.configured && (
                              <span dir="ltr" className="text-[11px] text-emerald-300">
                                {summary.maskedValue}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="password"
                              dir="ltr"
                              value={val}
                              onChange={(e) =>
                                provider === "pexels"
                                  ? setPexelsInput(e.target.value)
                                  : setUnsplashInput(e.target.value)
                              }
                              placeholder={`${provider} API key`}
                              className="min-h-10 min-w-0 flex-1 rounded-lg border border-white/15 bg-[#1b1b1a] px-3 text-base text-zinc-100 placeholder:text-zinc-500"
                            />
                            <button
                              type="button"
                              disabled={savingKey !== null || !val.trim()}
                              onClick={() => void handleSaveStockKey(provider)}
                              className="min-h-10 rounded-lg bg-[#d9941e] px-3 text-xs font-semibold text-[#141413] disabled:opacity-40"
                              style={{ touchAction: "manipulation" }}
                            >
                              {tr("حفظ", "Enregistrer", "Save")}
                            </button>
                            {summary?.configured && (
                              <button
                                type="button"
                                disabled={savingKey !== null}
                                onClick={() => void handleClearStockKey(provider)}
                                className="min-h-10 rounded-lg border border-red-500/30 px-3 text-xs text-red-300 hover:bg-red-500/10"
                                style={{ touchAction: "manipulation" }}
                              >
                                {tr("حذف", "Supprimer", "Remove")}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Saved Projects */}
              <section className="flex flex-col gap-2.5">
                <h2 className="px-1 text-sm font-semibold text-zinc-200">
                  {tr("المشاريع المحفوظة", "Projets enregistrés", "Saved Projects")}
                  <span className="ms-2 text-xs font-normal text-zinc-500">
                    {projects.length}
                  </span>
                </h2>
                {loadingList ? (
                  <div className="rounded-2xl border border-white/10 bg-[#1b1b1a] p-6 text-center text-xs text-zinc-400">
                    {tr("جاري التحميل…", "Chargement…", "Loading…")}
                  </div>
                ) : projects.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 bg-[#1b1b1a]/60 p-6 text-center text-xs text-zinc-400">
                    {tr(
                      "لا توجد مشاريع بعد. ابدأ بكتابة موضوع أعلاه.",
                      "Aucun projet pour l'instant. Saisissez un sujet ci-dessus.",
                      "No projects yet. Enter a topic above to start.",
                    )}
                  </div>
                ) : (
                  projects.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#1b1b1a] p-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveProject(p);
                          setPlayTime(0);
                          setIsPlaying(false);
                        }}
                        className="flex min-h-10 min-w-0 flex-1 flex-col items-start text-start"
                        style={{ touchAction: "manipulation" }}
                      >
                        <span className="w-full truncate text-sm font-semibold text-zinc-100">
                          {p.title}
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {p.pipeline} · {p.aspectRatio} · {p.scenes.length}{" "}
                          {tr("مشاهد", "scènes", "scenes")} · {p.stage.replace("_", " ")}
                        </span>
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await duplicateYMotionProject(p.id);
                            await refreshProjects();
                            showToast(tr("تم نسخ المشروع.", "Projet dupliqué.", "Duplicated."));
                          }}
                          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-white/10 text-zinc-300 hover:bg-white/10"
                          aria-label={tr("نسخ", "Dupliquer", "Duplicate")}
                        >
                          <Copy size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteYMotionProject(p.id);
                            await refreshProjects();
                          }}
                          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-white/10 text-red-300 hover:bg-red-500/10"
                          aria-label={tr("حذف", "Supprimer", "Delete")}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>
            </>
          )}

          {/* ==================== ACTIVE PROJECT VIEWS ==================== */}
          {activeProject && (
            <>
              {/* Collapsible 4-Role Activity Log */}
              <section className="rounded-2xl border border-white/10 bg-[#1b1b1a]">
                <button
                  type="button"
                  onClick={() => setActivityOpen((v) => !v)}
                  className="flex min-h-10 w-full items-center justify-between gap-2 px-4 py-2 text-start text-xs font-medium text-zinc-300"
                  aria-expanded={activityOpen}
                >
                  <span className="inline-flex items-center gap-2">
                    {busyStage &&
                      (busyStage === "scripting" ? (
                        <OrbitPairLoader size={14} color="#d9941e" />
                      ) : (
                        <BrokenRingLoader size={14} color="#d9941e" />
                      ))}
                    <span>
                      {tr("سجل الوكلاء الأربعة", "Journal des 4 agents", "Agent Activity Log")}
                    </span>
                    <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-zinc-400">
                      {activeProject.activityLog.length}
                    </span>
                  </span>
                  {activityOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {activityOpen && (
                  <div className="flex max-h-44 flex-col gap-1.5 overflow-y-auto border-t border-white/10 px-3 py-2.5">
                    {activeProject.activityLog.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center gap-2 text-[11px] leading-snug"
                      >
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${ROLE_BADGE_COLORS[entry.role]}`}
                        >
                          {entry.role}
                        </span>
                        <span className="min-w-0 flex-1 break-words text-zinc-300">
                          {entry.message}
                        </span>
                        {entry.costEstimate && (
                          <span dir="ltr" className="shrink-0 font-mono text-[10px] text-zinc-500">
                            {entry.costEstimate}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* STAGE 2: SCRIPT APPROVAL GATE */}
              {(activeProject.stage === "script_review" ||
                activeProject.stage === "researching" ||
                activeProject.stage === "draft") && (
                <section className="flex flex-col gap-3 rounded-2xl border border-[#d9941e]/35 bg-[#1b1b1a] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2 size={18} className="shrink-0 text-[#d9941e]" aria-hidden="true" />
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-zinc-100">
                          {tr(
                            "بوابة الموافقة على السيناريو",
                            "Validation obligatoire du script",
                            "Script Approval Gate",
                          )}
                        </h2>
                        <p className="text-xs text-zinc-400">
                          {tr(
                            "عدّل المشاهد ثم اضغط اعتماد قبل بدء جلب الوسائط.",
                            "Modifiez les scènes puis validez avant le chargement des médias.",
                            "Edit scenes before approving — no media fetching runs until you approve.",
                          )}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyStage !== null}
                      onClick={() => void handleRegenerateScript()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
                      style={{ touchAction: "manipulation" }}
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                      <span>{tr("إعادة كتابة", "Régénérer", "Regenerate")}</span>
                    </button>
                  </div>

                  {/* Research Sources Drawer */}
                  {activeProject.researchSources.length > 0 && (
                    <div className="rounded-xl border border-white/10 bg-[#141413]">
                      <button
                        type="button"
                        onClick={() => setSourcesOpen((v) => !v)}
                        className="flex min-h-10 w-full items-center justify-between px-3 text-xs text-zinc-300"
                      >
                        <span>
                          {tr(
                            `مصادر البحث (${activeProject.researchSources.length})`,
                            `Sources vérifiées (${activeProject.researchSources.length})`,
                            `Research Sources (${activeProject.researchSources.length})`,
                          )}
                        </span>
                        {sourcesOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                      {sourcesOpen && (
                        <ul className="flex flex-col gap-1.5 border-t border-white/10 px-3 py-2">
                          {activeProject.researchSources.map((src, idx) => (
                            <li key={`${src.url}-${idx}`} className="min-w-0">
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex max-w-full items-center gap-1 text-xs text-sky-300 hover:underline"
                              >
                                <ExternalLink size={12} className="shrink-0" aria-hidden="true" />
                                <span className="truncate">{src.title}</span>
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Story Bible Notes */}
                  <label className="flex flex-col gap-1 text-xs text-zinc-400">
                    <span>{tr("توجيه الأسلوب (Story Bible)", "Bible visuelle", "Story Bible Style Notes")}</span>
                    <textarea
                      value={activeProject.storyBible.styleNotes}
                      onChange={(e) =>
                        void persistProjectPatch({
                          ...activeProject,
                          storyBible: {
                            ...activeProject.storyBible,
                            styleNotes: e.target.value,
                          },
                        })
                      }
                      rows={2}
                      dir="auto"
                      className="w-full rounded-xl border border-white/10 bg-[#141413] px-3 py-2 text-base text-zinc-200 focus:border-[#d9941e] focus:outline-none"
                    />
                  </label>

                  {/* Scene Editor Cards */}
                  <div className="flex flex-col gap-3">
                    {activeProject.scenes.map((scene, idx) => (
                      <div
                        key={scene.id}
                        className="flex flex-col gap-2.5 rounded-xl border border-white/10 bg-[#141413] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-lg bg-[#d9941e]/20 px-2 py-0.5 text-xs font-bold text-[#d9941e]">
                              S{idx + 1}
                            </span>
                            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                              <span>{scene.durationSec}s</span>
                              <input
                                type="range"
                                min={3}
                                max={12}
                                value={scene.durationSec}
                                onChange={(e) =>
                                  handleUpdateScene(scene.id, {
                                    durationSec: Number(e.target.value),
                                  })
                                }
                                className="w-20 accent-[#d9941e]"
                              />
                            </label>
                          </div>
                          <div className="flex items-center gap-1">
                            <MobileSelect
                              value={scene.motionStyle}
                              onChange={(val) =>
                                handleUpdateScene(scene.id, {
                                  motionStyle: val as YMotionMotionStyle,
                                })
                              }
                              aria-label="Motion style"
                              title="Motion style"
                              compact
                              className="w-auto min-w-[116px]"
                              options={[
                                { value: "zoom_in", label: "Zoom In" },
                                { value: "zoom_out", label: "Zoom Out" },
                                { value: "pan_left", label: "Pan Left" },
                                { value: "pan_right", label: "Pan Right" },
                                { value: "kinetic_text", label: "Kinetic Card" },
                              ]}
                            />
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveScene(idx, -1)}
                              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-white/10 text-zinc-300 disabled:opacity-30"
                              aria-label="Move up"
                            >
                              <ArrowUp size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeProject.scenes.length - 1}
                              onClick={() => handleMoveScene(idx, 1)}
                              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-white/10 text-zinc-300 disabled:opacity-30"
                              aria-label="Move down"
                            >
                              <ArrowDown size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={activeProject.scenes.length <= 1}
                              onClick={() => handleRemoveScene(scene.id)}
                              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-white/10 text-red-300 disabled:opacity-30"
                              aria-label="Remove scene"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <input
                          type="text"
                          dir={activeProject.language === "ar" ? "rtl" : "ltr"}
                          value={scene.caption}
                          onChange={(e) => handleUpdateScene(scene.id, { caption: e.target.value })}
                          placeholder={tr("العنوان على الشاشة", "Titre à l'écran", "On-screen caption")}
                          className="min-h-10 w-full rounded-lg border border-white/10 bg-[#1b1b1a] px-3 text-base font-medium text-zinc-100"
                        />
                        <textarea
                          dir={activeProject.language === "ar" ? "rtl" : "ltr"}
                          rows={2}
                          value={scene.narration}
                          onChange={(e) =>
                            handleUpdateScene(scene.id, { narration: e.target.value })
                          }
                          placeholder={tr("نص التعليق الصوتي", "Narration vocale", "Voiceover narration")}
                          className="w-full rounded-lg border border-white/10 bg-[#1b1b1a] px-3 py-2 text-base text-zinc-200"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          value={scene.visualQuery}
                          onChange={(e) =>
                            handleUpdateScene(scene.id, { visualQuery: e.target.value })
                          }
                          placeholder="Visual search keywords (English)"
                          className="min-h-10 w-full rounded-lg border border-white/10 bg-[#1b1b1a] px-3 text-sm text-zinc-300"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleAddScene}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                      style={{ touchAction: "manipulation" }}
                    >
                      <Plus size={15} aria-hidden="true" />
                      <span>{tr("إضافة مشهد", "Ajouter scène", "Add Scene")}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyStage !== null || activeProject.scenes.length === 0}
                      onClick={() => void handleApproveAndProduce()}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#d9941e] px-4 text-sm font-semibold text-[#141413] hover:bg-[#e5a22b] disabled:opacity-50"
                      style={{ touchAction: "manipulation" }}
                      data-testid="ymotion-approve-btn"
                    >
                      {busyStage === "producing" ? (
                        <BrokenRingLoader size={16} />
                      ) : (
                        <CheckCircle2 size={16} aria-hidden="true" />
                      )}
                      <span>
                        {tr(
                          "اعتماد السيناريو وبدء الإنتاج",
                          "Valider & lancer le producteur",
                          "Approve Script & Run Producer",
                        )}
                      </span>
                    </button>
                  </div>
                </section>
              )}

              {/* STAGE 3: PRODUCING PROGRESS */}
              {activeProject.stage === "producing" && (
                <section className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#1b1b1a] p-6 text-center">
                  <BrokenRingLoader size={28} color="#d9941e" />
                  <p className="text-sm font-semibold text-zinc-100">
                    {tr("المنتج يجهّز المشاهد…", "Production des scènes…", "Producer preparing scenes…")}
                  </p>
                  {producerProgress && (
                    <p className="text-xs text-zinc-400">
                      {producerProgress.done} / {producerProgress.total}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="min-h-10 rounded-xl border border-white/15 px-4 text-xs text-zinc-300"
                  >
                    {tr("إلغاء", "Annuler", "Cancel")}
                  </button>
                </section>
              )}

              {/* STAGE 4: EDITOR PREVIEW, VISUAL SWAPPER & EXPORT */}
              {activeProject.stage === "ready" && (
                <>
                  {/* Canvas Preview Player */}
                  <section className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#1b1b1a] p-3.5">
                    <div className="mx-auto w-full overflow-hidden rounded-xl border border-white/10 bg-[#141413]" style={{ maxWidth: activeProject.aspectRatio === "9:16" ? 300 : 680 }}>
                      <canvas
                        ref={canvasRef}
                        className="block h-auto w-full"
                        data-testid="ymotion-preview-canvas"
                      />
                    </div>

                    {/* Transport controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (isPlaying) {
                            setIsPlaying(false);
                            stopSpeech();
                          } else {
                            setIsPlaying(true);
                          }
                        }}
                        className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl bg-[#d9941e] px-3 text-xs font-semibold text-[#141413]"
                        style={{ touchAction: "manipulation" }}
                        data-testid="ymotion-play-toggle"
                      >
                        {isPlaying ? <Pause size={16} /> : <Play size={16} />}
                      </button>

                      <input
                        type="range"
                        min={0}
                        max={totalDuration}
                        step={0.05}
                        value={playTime}
                        onChange={(e) => {
                          stopSpeech();
                          setPlayTime(Number(e.target.value));
                        }}
                        className="min-w-[120px] flex-1 accent-[#d9941e]"
                        aria-label="Timeline scrubber"
                      />

                      <span dir="ltr" className="font-mono text-xs text-zinc-400">
                        {formatClock(playTime)} / {formatClock(totalDuration)}
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          setTtsEnabled((v) => {
                            if (v) stopSpeech();
                            return !v;
                          });
                        }}
                        className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border text-xs ${
                          ttsEnabled
                            ? "border-[#d9941e] bg-[#d9941e]/15 text-[#d9941e]"
                            : "border-white/10 text-zinc-400 hover:bg-white/5"
                        }`}
                        title={tr("معاينة النطق الصوتي", "Aperçu vocal TTS", "Voiceover TTS preview")}
                        aria-label="Toggle TTS narration preview"
                      >
                        {ttsEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
                      </button>
                    </div>

                    {/* Scene Jump Chips */}
                    <div className="flex flex-wrap gap-1.5">
                      {activeProject.scenes.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => jumpToScene(idx)}
                          className="min-h-10 rounded-lg border border-white/10 bg-[#141413] px-3 text-xs font-medium text-zinc-300 hover:border-[#d9941e]/60"
                          style={{ touchAction: "manipulation" }}
                        >
                          S{idx + 1} · {s.durationSec}s
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          stopSpeech();
                          void persistProjectPatch({ ...activeProject, stage: "script_review" });
                        }}
                        className="min-h-10 rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs text-zinc-200 hover:bg-white/10"
                      >
                        {tr("تعديل السيناريو", "Éditer le script", "Edit Script")}
                      </button>
                    </div>
                  </section>

                  {/* Export Actions */}
                  <section className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-[#1b1b1a] p-4">
                    <h2 className="text-sm font-semibold text-zinc-100">
                      {tr("التصدير المحلي (بدون خادم)", "Export local (zéro serveur)", "Local Export")}
                    </h2>
                    {busyStage === "exporting" && exportProgress && (
                      <div className="flex flex-col gap-1.5">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full bg-[#d9941e] transition-all"
                            style={{ width: `${exportProgress.pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs text-zinc-400">
                          <span>{exportProgress.phase}</span>
                          <span>{exportProgress.pct}%</span>
                        </div>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {busyStage === "exporting" ? (
                        <button
                          type="button"
                          onClick={() => abortRef.current?.abort()}
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-4 text-sm font-semibold text-red-200"
                        >
                          <X size={16} aria-hidden="true" />
                          <span>{tr("إلغاء التصدير", "Annuler l'export", "Cancel Export")}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleExportVideo()}
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#d9941e] px-4 text-sm font-semibold text-[#141413] hover:bg-[#e5a22b]"
                          style={{ touchAction: "manipulation" }}
                          data-testid="ymotion-export-video-btn"
                        >
                          <Download size={16} aria-hidden="true" />
                          <span>
                            {tr(
                              "تصدير فيديو (.webm/.mp4)",
                              "Exporter vidéo (.webm/.mp4)",
                              "Export Video (.webm/.mp4)",
                            )}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleExportHtml}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/10"
                        style={{ touchAction: "manipulation" }}
                        data-testid="ymotion-export-html-btn"
                      >
                        <FileCode2 size={15} aria-hidden="true" />
                        <span>
                          {tr("تصدير HTML تفاعلي", "Exporter HTML", "Interactive HTML")}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyScript()}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/10"
                        style={{ touchAction: "manipulation" }}
                      >
                        <Copy size={15} aria-hidden="true" />
                        <span>{tr("نسخ السيناريو", "Copier le script", "Copy Script")}</span>
                      </button>
                    </div>
                  </section>

                  {/* Scene Strip & 1-Tap Visual Swapper */}
                  <section className="flex flex-col gap-2.5">
                    <h2 className="px-1 text-sm font-semibold text-zinc-200">
                      {tr("المشاهد وتبديل اللقطات", "Scènes & médias", "Scenes & 1-Tap Visual Swapper")}
                    </h2>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {activeProject.scenes.map((scene, idx) => (
                        <div
                          key={scene.id}
                          className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-[#1b1b1a] p-3"
                        >
                          <div className="flex items-start gap-2.5">
                            <button
                              type="button"
                              onClick={() => handleOpenSwapper(scene)}
                              className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#141413]"
                              style={{ touchAction: "manipulation" }}
                              aria-label={tr("تبديل الصورة", "Changer l'image", "Swap visual")}
                            >
                              {scene.mediaType === "image" &&
                              scene.mediaUrl &&
                              isSafeCanvasImageSource(scene.mediaUrl) ? (
                                <img
                                  src={scene.mediaUrl}
                                  alt={scene.caption}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <ImageIcon size={20} className="text-zinc-500" aria-hidden="true" />
                              )}
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-[#d9941e]">S{idx + 1}</span>
                                <span className="text-[11px] text-zinc-500">
                                  {scene.durationSec}s · {scene.mediaType}
                                </span>
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-xs font-medium text-zinc-100">
                                {scene.caption}
                              </p>
                              {scene.mediaCredit && (
                                <p className="mt-0.5 truncate text-[10px] text-zinc-400">
                                  {scene.mediaCredit}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenSwapper(scene)}
                              className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs text-zinc-200 hover:bg-white/10"
                            >
                              <Search size={13} aria-hidden="true" />
                              <span>{tr("تبديل اللقطة", "Changer", "Swap Visual")}</span>
                            </button>
                            {activeProject.pipeline === "cinematic" && (
                              <button
                                type="button"
                                onClick={() => void handleSendToExternalTool(scene)}
                                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#d9941e]/40 bg-[#d9941e]/10 px-2.5 text-xs text-[#f2be61]"
                              >
                                <Send size={13} aria-hidden="true" />
                                <span>Flow MCP</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Hidden Gallery Upload Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleUploadGalleryImage(e)}
      />

      {/* 1-Tap Visual Swapper Modal */}
      {activeSwapScene && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSwapSceneId(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-white/15 bg-[#1b1b1a] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <h3 className="text-sm font-semibold text-zinc-100">
                {tr(
                  `اختيار صورة للمشهد S${activeSwapScene.index + 1}`,
                  `Choisir visuel S${activeSwapScene.index + 1}`,
                  `Swap Visual · S${activeSwapScene.index + 1}`,
                )}
              </h3>
              <button
                type="button"
                onClick={() => setSwapSceneId(null)}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg hover:bg-white/10"
                aria-label="Close"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="flex flex-col gap-3 overflow-y-auto p-4">
              <div className="flex gap-2">
                <input
                  type="search"
                  dir="ltr"
                  value={swapQuery}
                  onChange={(e) => setSwapQuery(e.target.value)}
                  placeholder="English search keywords..."
                  className="min-h-10 min-w-0 flex-1 rounded-xl border border-white/15 bg-[#141413] px-3 text-base text-zinc-100"
                />
                <button
                  type="button"
                  disabled={swapSearching || !swapQuery.trim()}
                  onClick={() => void handleSearchSwapCandidates()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#d9941e] px-3.5 text-xs font-semibold text-[#141413]"
                >
                  {swapSearching ? (
                    <BrokenRingLoader size={14} />
                  ) : (
                    <Search size={14} />
                  )}
                  <span>{tr("بحث", "Chercher", "Search")}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-white/[0.03] text-xs font-medium text-zinc-200 hover:bg-white/10"
              >
                <Upload size={14} aria-hidden="true" />
                <span>
                  {tr(
                    "رفع صورة من معرض الهاتف",
                    "Importer depuis la galerie",
                    "Upload Custom Image from Gallery",
                  )}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                {(activeSwapScene.mediaCandidates ?? []).map((cand, i) => (
                  <button
                    key={`${cand.url}-${i}`}
                    type="button"
                    onClick={() => void handleSelectCandidate(cand.url, cand.credit || cand.source)}
                    className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#141413] text-start hover:border-[#d9941e]"
                  >
                    <div className="aspect-video w-full overflow-hidden bg-black/40">
                      {isSafeCanvasImageSource(cand.thumbUrl) && (
                        <img
                          src={cand.thumbUrl}
                          alt={cand.title}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      )}
                    </div>
                    <div className="p-2">
                      <p className="truncate text-[11px] font-medium text-zinc-100">{cand.title}</p>
                      <p className="truncate text-[10px] text-zinc-400">{cand.source}</p>
                    </div>
                  </button>
                ))}
              </div>
              {(activeSwapScene.mediaCandidates ?? []).length === 0 && (
                <p className="py-4 text-center text-xs text-zinc-400">
                  {tr(
                    "ابحث بكلمات إنجليزية لجلب صور مجانية من Wikimedia وNASA وArchive.org.",
                    "Cherchez en anglais pour trouver des archives gratuites.",
                    "Search with English keywords to fetch free Wikimedia, NASA & Archive.org visuals.",
                  )}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
