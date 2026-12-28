import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  ChevronRight,
  Clapperboard,
  Code2,
  Download,
  Film,
  FolderOpen,
  Layers,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Volume2,
  X,
} from "lucide-react";
import {
  AUDIO_PRESETS,
  buildManimPythonScript,
  createBlankScene,
  createDefaultAudioConfig,
  createDraftProject,
  createYMotionId,
  deleteYMotionProject,
  ensureAnimeEngineLoaded,
  ensureGsapEngineLoaded,
  exportYMotionProjectChunked,
  getStudioDimensions,
  importStoryToYMotionProject,
  indexedDbYMotionLibrary,
  listYMotionProjects,
  parseAndRepairBlueprintBatch,
  planBatchesForDuration,
  playSfxPreview,
  renderMultiEngineFrame,
  saveYMotionProject,
  validateAudioBlueprint,
  YMOTION_TEMPLATES,
  type ChunkedExportProgress,
  type StudioResolution,
  type YMotionAspectRatio,
  type YMotionAudioPresetId,
  type YMotionEngine,
  type YMotionFreeCodeMode,
  type YMotionLanguage,
  type YMotionLibraryItem,
  type YMotionLibraryItemKind,
  type YMotionModelHint,
  type YMotionProject,
  type YMotionScene,
  type YMotionSfxKind,
  type YMotionTemplateId,
} from "@/lib/ymotion";
import ActivitySummarySheet from "@/components/chat/ActivitySummarySheet";
import {
  deduplicateTimelineSteps,
  type TimelineStep,
} from "@/lib/streaming/timelineNormalizer";
import type { TurnActivityStep } from "@/lib/ysearch/citations";
import { BrokenRingLoader } from "@/components/ui/ActivityLoaders";
import { useBackEntry } from "@/hooks/use-back-entry";
import { BACK_PRIORITY } from "@/lib/platform/backStack";
import { firebaseAuth } from "@/lib/firebase";
import {
  subscribeToStories,
  subscribeToStoryImages,
  type StoryImageRecord,
  type StoryRecord,
} from "@/lib/stories";

export type YMotionStudioProps = {
  locale: string;
  refreshSignal?: number;
  activeModelHint?: YMotionModelHint;
  onBack: () => void;
  onProjectsChanged?: (count: number) => void;
  onSendPromptToChat?: (prompt: string) => void;
};

type StudioTab = "studio" | "library";
type InspectorSubTab = "scenes" | "audio" | "code" | "export";

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

function toActivitySteps(steps: ReadonlyArray<TimelineStep>): TurnActivityStep[] {
  return deduplicateTimelineSteps(steps).map((s) => ({
    id: s.id,
    type: s.kind === "thinking" ? "thinking" : s.kind === "search" ? "web_search" : "file_created",
    label: s.title,
    detail: s.outputSummary ?? s.inputSummary,
    status: s.status === "error" ? "error" : s.status === "running" ? "running" : "done",
  }));
}

const ENGINE_OPTIONS: Array<{ id: YMotionEngine; label: string }> = [
  { id: "animejs", label: "Anime.js" },
  { id: "three3d", label: "Three.js 3D" },
  { id: "three_anime", label: "Three.js Anime" },
  { id: "canvas2d", label: "Canvas 2D + GSAP" },
  { id: "lottie", label: "Lottie JSON" },
  { id: "freecode", label: "Free-Code" },
];

const SFX_OPTIONS: YMotionSfxKind[] = ["hit", "anime_impact", "whoosh", "chime", "riser"];
const DURATION_PRESETS = [15, 30, 60, 120, 300, 600];

export default function YMotionStudio({
  locale,
  refreshSignal = 0,
  onBack,
  onProjectsChanged,
}: YMotionStudioProps) {
  const lowerLocale = (locale || "en").toLowerCase();
  const lang: YMotionLanguage = lowerLocale.startsWith("ar")
    ? "ar"
    : lowerLocale.startsWith("fr")
      ? "fr"
      : "en";
  const dir: "rtl" | "ltr" = lang === "ar" ? "rtl" : "ltr";
  const tr = useCallback(
    (ar: string, fr: string, en: string) => (lang === "ar" ? ar : lang === "fr" ? fr : en),
    [lang],
  );

  useBackEntry(true, onBack, { priority: BACK_PRIORITY.subView });

  const [activeTab, setActiveTab] = useState<StudioTab>("studio");
  const [subTab, setSubTab] = useState<InspectorSubTab>("scenes");
  const [projects, setProjects] = useState<YMotionProject[]>([]);
  const [activeProject, setActiveProject] = useState<YMotionProject | null>(null);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);

  // Quick-create state
  const [topicInput, setTopicInput] = useState("");
  const [targetDurationSec, setTargetDurationSec] = useState<number>(60);
  const [aspectRatio, setAspectRatio] = useState<YMotionAspectRatio>("16:9");
  const [selectedEngine, setSelectedEngine] = useState<YMotionEngine>("animejs");
  const [selectedAudioPreset, setSelectedAudioPreset] =
    useState<YMotionAudioPresetId>("modern_tech_ad");

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgVideoMapRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const bgImageMapRef = useRef<Map<string, HTMLImageElement>>(new Map());

  // Export state
  const [exportResolution, setExportResolution] = useState<StudioResolution>("720p");
  const [exportFps, setExportFps] = useState<30 | 60>(30);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ChunkedExportProgress | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  // Unified PR #73 Summary sheet state
  const [summaryOpen, setSummaryOpen] = useState(false);

  // Persistent "My Videos" Library state
  const [libraryItems, setLibraryItems] = useState<YMotionLibraryItem[]>([]);
  const [libraryFilter, setLibraryFilter] = useState<YMotionLibraryItemKind | "all">("all");
  const [playingLibraryItem, setPlayingLibraryItem] = useState<YMotionLibraryItem | null>(null);
  const [playingBlobUrl, setPlayingBlobUrl] = useState<string | null>(null);
  const [renamingItem, setRenamingItem] = useState<YMotionLibraryItem | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [pendingDeleteItem, setPendingDeleteItem] = useState<YMotionLibraryItem | null>(null);

  // My Stories import modal state
  const [storyPickerOpen, setStoryPickerOpen] = useState(false);
  const [stories, setStories] = useState<StoryRecord[]>([]);
  const [importingStoryId, setImportingStoryId] = useState<string | null>(null);

  const [statusToast, setStatusToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => {
      setStatusToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  // Load persisted projects + My Videos library from IndexedDB (NEVER auto-deleted)
  const reloadStore = useCallback(async () => {
    const [loadedProjects, loadedLibrary] = await Promise.all([
      listYMotionProjects(),
      indexedDbYMotionLibrary.list("all"),
    ]);
    setProjects(loadedProjects);
    setLibraryItems(loadedLibrary);
    onProjectsChanged?.(loadedProjects.length);
    setActiveProject((curr) => {
      if (curr) {
        return loadedProjects.find((p) => p.id === curr.id) ?? curr;
      }
      return loadedProjects[0] ?? null;
    });
  }, [onProjectsChanged]);

  useEffect(() => {
    void reloadStore();
  }, [reloadStore, refreshSignal]);

  // Subscribe to My Stories when story picker opens
  useEffect(() => {
    if (!storyPickerOpen) return;
    const uid = firebaseAuth?.currentUser?.uid;
    if (!uid) {
      setStories([]);
      return;
    }
    const unsub = subscribeToStories(
      uid,
      (list) => setStories(list),
      () => {},
      () => {},
    );
    return () => unsub();
  }, [storyPickerOpen]);

  // Manage object URL lifecycle for in-app library player
  useEffect(() => {
    if (!playingLibraryItem?.blob) {
      setPlayingBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(playingLibraryItem.blob);
    setPlayingBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [playingLibraryItem]);

  const persistProject = useCallback(
    async (next: YMotionProject, syncLibraryCard = true) => {
      const saved = await saveYMotionProject(next);
      setActiveProject(saved);
      setProjects((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      if (syncLibraryCard) {
        const totalDur = saved.scenes.reduce((a, s) => a + Math.max(1, s.durationSec), 0);
        await indexedDbYMotionLibrary.save({
          id: `proj_${saved.id}`,
          kind: "project",
          title: saved.title,
          projectId: saved.id,
          durationSec: totalDur,
          aspectRatio: saved.aspectRatio,
          engine: saved.defaultEngine ?? "animejs",
          mimeType: "application/json",
          sizeBytes: new Blob([JSON.stringify(saved)]).size,
          createdAt: saved.createdAt,
          updatedAt: saved.updatedAt,
        });
        const updatedLib = await indexedDbYMotionLibrary.list("all");
        setLibraryItems(updatedLib);
      }
      return saved;
    },
    [],
  );

  const appendTimelineStep = useCallback(
    async (project: YMotionProject, step: TimelineStep): Promise<YMotionProject> => {
      const merged = deduplicateTimelineSteps([...(project.timelineSteps ?? []), step]);
      return persistProject({ ...project, timelineSteps: merged });
    },
    [persistProject],
  );

  // Generate chunked multi-scene blueprint (15s up to 600s / 10 min)
  const handleCreateBlueprintProject = useCallback(async () => {
    const cleanTopic =
      topicInput.trim() ||
      tr("فيديو موشن احترافي", "Vidéo Motion Pro", "Pro Motion Graphics Reel");
    const plan = planBatchesForDuration(targetDurationSec);
    const now = Date.now();

    const draft = createDraftProject({
      topic: cleanTopic,
      title: cleanTopic,
      pipeline: "explainer",
      aspectRatio,
      language: lang,
      targetDurationSec: plan.totalDurationSec,
      defaultEngine: selectedEngine,
      audioPresetId: selectedAudioPreset,
    });

    const allScenes: YMotionScene[] = [];
    const steps: TimelineStep[] = [];

    for (const batch of plan.batches) {
      // Modular batch of 5 scenes with guaranteed schema repair & template diversity
      const syntheticRaw = JSON.stringify(
        Array.from({ length: batch.count }, (_, idx) => {
          const globalIdx = batch.startSceneIndex + idx;
          const tmpl = YMOTION_TEMPLATES[globalIdx % YMOTION_TEMPLATES.length];
          return {
            caption:
              lang === "ar"
                ? `${cleanTopic} · ${tmpl.name.ar} (${globalIdx + 1})`
                : lang === "fr"
                  ? `${cleanTopic} · ${tmpl.name.fr} (${globalIdx + 1})`
                  : `${cleanTopic} · ${tmpl.name.en} (${globalIdx + 1})`,
            narration:
              lang === "ar"
                ? `المشهد ${globalIdx + 1} من ${plan.totalScenes}: ${tmpl.description.ar}`
                : lang === "fr"
                  ? `Scène ${globalIdx + 1}/${plan.totalScenes} : ${tmpl.description.fr}`
                  : `Scene ${globalIdx + 1}/${plan.totalScenes}: ${tmpl.description.en}`,
            durationSec: plan.sceneDurationSec,
            engine: globalIdx === 0 ? selectedEngine : tmpl.engine,
            templateId: tmpl.id,
            accentColor: tmpl.accentColor,
            audioCue: tmpl.defaultSfx,
          };
        }),
      );
      const { scenes } = parseAndRepairBlueprintBatch(syntheticRaw, {
        startSceneIndex: batch.startSceneIndex,
        expectedCount: batch.count,
        defaultDurationSec: plan.sceneDurationSec,
        topic: cleanTopic,
        language: lang,
        defaultEngine: selectedEngine,
      });
      allScenes.push(...scenes);
      steps.push({
        id: createYMotionId("step"),
        kind: "video",
        title: tr(
          `إنشاء دفعة المشاهد ${batch.batchIndex + 1}/${plan.batches.length}`,
          `Lot de scènes ${batch.batchIndex + 1}/${plan.batches.length}`,
          `Generated scene batch ${batch.batchIndex + 1}/${plan.batches.length}`,
        ),
        status: "done",
        toolName: "ymotion_blueprint_batch",
        outputSummary: `${scenes.length} scenes`,
        timestamp: now,
      });
    }

    const audioConf = validateAudioBlueprint(
      {
        ...createDefaultAudioConfig(selectedAudioPreset),
        cues: allScenes.map((s, idx) => ({
          id: createYMotionId("cue"),
          timeSec: allScenes.slice(0, idx).reduce((acc, p) => acc + p.durationSec, 0),
          sfx: s.audioCue ?? "whoosh",
          gain: 0.8,
          sceneId: s.id,
        })),
      },
      plan.totalDurationSec,
    ).repairedConfig;

    steps.push({
      id: createYMotionId("step"),
      kind: "video",
      title: tr(
        `تهيئة الصوت البرمجي 48kHz (${AUDIO_PRESETS[selectedAudioPreset === "custom_code" ? "modern_tech_ad" : selectedAudioPreset].label.ar})`,
        `Audio studio 48kHz (${AUDIO_PRESETS[selectedAudioPreset === "custom_code" ? "modern_tech_ad" : selectedAudioPreset].label.fr})`,
        `Configured 48kHz studio audio (${AUDIO_PRESETS[selectedAudioPreset === "custom_code" ? "modern_tech_ad" : selectedAudioPreset].label.en})`,
      ),
      status: "done",
      toolName: "ymotion_audio_synth",
      outputSummary: `${audioConf.bpm} BPM · ${audioConf.cues.length} SFX cues`,
      timestamp: Date.now(),
    });

    const readyProject: YMotionProject = {
      ...draft,
      stage: "ready",
      scenes: allScenes,
      audioConfig: audioConf,
      timelineSteps: deduplicateTimelineSteps(steps),
    };
    const saved = await persistProject(readyProject);
    setSelectedSceneId(saved.scenes[0]?.id ?? null);
    setPlayheadSec(0);
    setTopicInput("");
    showToast(
      tr(
        `تم بناء ${saved.scenes.length} مشاهد (${formatClock(plan.totalDurationSec)})`,
        `${saved.scenes.length} scènes prêtes (${formatClock(plan.totalDurationSec)})`,
        `Built ${saved.scenes.length} scenes (${formatClock(plan.totalDurationSec)})`,
      ),
    );
  }, [
    aspectRatio,
    lang,
    persistProject,
    selectedAudioPreset,
    selectedEngine,
    showToast,
    targetDurationSec,
    topicInput,
    tr,
  ]);

  // 1-Tap Import from My Stories
  const handleImportStory = useCallback(
    async (story: StoryRecord) => {
      const uid = firebaseAuth?.currentUser?.uid;
      if (!uid) return;
      setImportingStoryId(story.id);
      try {
        const imgs = await new Promise<StoryImageRecord[]>((resolve) => {
          let settled = false;
          const unsub = subscribeToStoryImages(
            uid,
            story.id,
            (records) => {
              if (!settled) {
                settled = true;
                unsub();
                resolve(records);
              }
            },
            () => {
              if (!settled) {
                settled = true;
                resolve([]);
              }
            },
          );
          window.setTimeout(() => {
            if (!settled) {
              settled = true;
              unsub();
              resolve([]);
            }
          }, 2500);
        });
        const imported = importStoryToYMotionProject(story, imgs, {
          language: lang,
          engine: selectedEngine,
          audioPresetId: "emotional_story",
        });
        const saved = await persistProject(imported);
        setSelectedSceneId(saved.scenes[0]?.id ?? null);
        setPlayheadSec(0);
        setStoryPickerOpen(false);
        setActiveTab("studio");
        showToast(
          tr(
            `تم استيراد «${story.storyName}» (${saved.scenes.length} مشاهد)`,
            `« ${story.storyName} » importée (${saved.scenes.length} scènes)`,
            `Imported "${story.storyName}" (${saved.scenes.length} scenes)`,
          ),
        );
      } finally {
        setImportingStoryId(null);
      }
    },
    [lang, persistProject, selectedEngine, showToast, tr],
  );

  // Total project duration & active scene lookup
  const totalDurationSec = useMemo(() => {
    if (!activeProject || activeProject.scenes.length === 0) return 0;
    return activeProject.scenes.reduce((acc, s) => acc + Math.max(1, s.durationSec), 0);
  }, [activeProject]);

  const currentSceneLookup = useMemo(() => {
    if (!activeProject || activeProject.scenes.length === 0) return null;
    let cursor = 0;
    for (const scene of activeProject.scenes) {
      const dur = Math.max(1, scene.durationSec);
      if (playheadSec < cursor + dur) {
        return { scene, localTimeSec: Math.max(0, playheadSec - cursor) };
      }
      cursor += dur;
    }
    const last = activeProject.scenes[activeProject.scenes.length - 1];
    return { scene: last, localTimeSec: Math.max(0, last.durationSec - 0.05) };
  }, [activeProject, playheadSec]);

  const selectedScene = useMemo(() => {
    if (!activeProject) return null;
    return (
      activeProject.scenes.find((s) => s.id === selectedSceneId) ??
      currentSceneLookup?.scene ??
      activeProject.scenes[0] ??
      null
    );
  }, [activeProject, currentSceneLookup, selectedSceneId]);

  // Lazy-load Anime.js & GSAP when studio mounts
  useEffect(() => {
    void ensureAnimeEngineLoaded();
    void ensureGsapEngineLoaded();
  }, []);

  // Live preview render loop (requestAnimationFrame)
  useEffect(() => {
    if (!isPlaying || !activeProject || totalDurationSec <= 0) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setPlayheadSec((prev) => {
        const next = prev + dt;
        return next >= totalDurationSec ? 0 : next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, activeProject, totalDurationSec]);

  // Paint canvas whenever playhead or activeProject changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeProject || !currentSceneLookup) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { width, height } = getStudioDimensions(activeProject.aspectRatio, "720p");
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const { scene, localTimeSec } = currentSceneLookup;

    // Resolve cached background image / video for hybrid layering
    let bgImg: HTMLImageElement | null = null;
    if (scene.mediaUrl) {
      bgImg = bgImageMapRef.current.get(scene.mediaUrl) ?? null;
      if (!bgImg) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = scene.mediaUrl;
        bgImageMapRef.current.set(scene.mediaUrl, img);
        bgImg = img;
      }
    }
    let bgVid: HTMLVideoElement | null = null;
    if (scene.backgroundVideoUrl) {
      bgVid = bgVideoMapRef.current.get(scene.backgroundVideoUrl) ?? null;
      if (!bgVid) {
        const vid = document.createElement("video");
        vid.crossOrigin = "anonymous";
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        vid.src = scene.backgroundVideoUrl;
        bgVideoMapRef.current.set(scene.backgroundVideoUrl, vid);
        bgVid = vid;
      }
      if (bgVid.readyState >= 2 && Number.isFinite(bgVid.duration) && bgVid.duration > 0) {
        const targetT = localTimeSec % bgVid.duration;
        if (Math.abs(bgVid.currentTime - targetT) > 0.25) {
          bgVid.currentTime = targetT;
        }
      }
    }

    void renderMultiEngineFrame({
      ctx,
      width,
      height,
      project: activeProject,
      scene,
      localTimeSec,
      globalTimeSec: playheadSec,
      backgroundImage: bgImg,
      backgroundVideo: bgVid,
    });
  }, [activeProject, currentSceneLookup, playheadSec]);

  // Scene mutation helpers
  const updateScene = useCallback(
    async (sceneId: string, patch: Partial<YMotionScene>) => {
      if (!activeProject) return;
      const nextScenes = activeProject.scenes.map((s) =>
        s.id === sceneId ? { ...s, ...patch } : s,
      );
      await persistProject({ ...activeProject, scenes: nextScenes });
    },
    [activeProject, persistProject],
  );

  const moveScene = useCallback(
    async (sceneId: string, direction: -1 | 1) => {
      if (!activeProject) return;
      const idx = activeProject.scenes.findIndex((s) => s.id === sceneId);
      const target = idx + direction;
      if (idx < 0 || target < 0 || target >= activeProject.scenes.length) return;
      const copy = [...activeProject.scenes];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      const reindexed = copy.map((s, i) => ({ ...s, index: i }));
      await persistProject({ ...activeProject, scenes: reindexed });
    },
    [activeProject, persistProject],
  );

  const addScene = useCallback(async () => {
    if (!activeProject) return;
    const nextScene = createBlankScene(activeProject.scenes.length, {
      language: activeProject.language,
      engine: activeProject.defaultEngine ?? "animejs",
      durationSec: 10,
    });
    const saved = await persistProject({
      ...activeProject,
      scenes: [...activeProject.scenes, nextScene],
    });
    setSelectedSceneId(nextScene.id);
    return saved;
  }, [activeProject, persistProject]);

  const removeScene = useCallback(
    async (sceneId: string) => {
      if (!activeProject || activeProject.scenes.length <= 1) return;
      const filtered = activeProject.scenes
        .filter((s) => s.id !== sceneId)
        .map((s, i) => ({ ...s, index: i }));
      await persistProject({ ...activeProject, scenes: filtered });
      if (selectedSceneId === sceneId) {
        setSelectedSceneId(filtered[0]?.id ?? null);
      }
    },
    [activeProject, persistProject, selectedSceneId],
  );

  // Attach imported background video clip to active scene (Hybrid Video Layering)
  const handleAttachBackgroundVideo = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file || !selectedScene || !activeProject) return;
      const url = URL.createObjectURL(file);
      await updateScene(selectedScene.id, {
        backgroundVideoUrl: url,
        backgroundVideoName: file.name,
        mediaType: "video",
        templateId: "hybrid_video_overlay",
      });
      // Also persist imported clip in My Videos library (NEVER auto-deleted!)
      await indexedDbYMotionLibrary.save({
        id: createYMotionId("imp"),
        kind: "imported",
        title: file.name.replace(/\.[^.]+$/, ""),
        durationSec: selectedScene.durationSec,
        aspectRatio: activeProject.aspectRatio,
        engine: "canvas2d",
        mimeType: file.type || "video/mp4",
        sizeBytes: file.size,
        blob: file,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      setLibraryItems(await indexedDbYMotionLibrary.list("all"));
      showToast(
        tr(
          `تم دمج الفيديو كخلفية وحفظه في مكتبة الفيديوهات`,
          `Vidéo ajoutée en arrière-plan et sauvegardée dans Mes Vidéos`,
          `Video layered & saved to My Videos`,
        ),
      );
    },
    [activeProject, selectedScene, showToast, tr, updateScene],
  );

  // Import standalone video directly into My Videos library
  const handleImportVideoToLibrary = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      await indexedDbYMotionLibrary.save({
        id: createYMotionId("imp"),
        kind: "imported",
        title: file.name.replace(/\.[^.]+$/, ""),
        durationSec: 15,
        aspectRatio: "16:9",
        engine: "canvas2d",
        mimeType: file.type || "video/mp4",
        sizeBytes: file.size,
        blob: file,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      setLibraryItems(await indexedDbYMotionLibrary.list("all"));
      showToast(tr("تم حفظ الفيديو في المكتبة", "Vidéo importée dans la bibliothèque", "Video saved to Library"));
    },
    [showToast, tr],
  );

  // Import user voiceover audio file
  const handleUploadVoiceover = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file || !activeProject) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = typeof reader.result === "string" ? reader.result : undefined;
        const currAudio = activeProject.audioConfig ?? createDefaultAudioConfig();
        await persistProject({
          ...activeProject,
          audioConfig: {
            ...currAudio,
            voiceoverName: file.name,
            voiceoverDataUrl: dataUrl,
          },
        });
        showToast(tr("تم إضافة التعليق الصوتي", "Voix off ajoutée", "Voiceover attached"));
      };
      reader.readAsDataURL(file);
    },
    [activeProject, persistProject, showToast, tr],
  );

  // Chunked Zero-Crash Export (MP4/WebM + 48kHz Stereo Audio -> persisted to My Videos!)
  const handleStartExport = useCallback(async () => {
    if (!activeProject || activeProject.scenes.length === 0 || exporting) return;
    const ac = new AbortController();
    exportAbortRef.current = ac;
    setExporting(true);
    setExportProgress({
      currentScene: 0,
      totalScenes: activeProject.scenes.length,
      percent: 2,
      stage: "audio",
      label: tr("تحضير الصوت 48kHz…", "Synthèse audio 48kHz…", "Preparing 48kHz audio…"),
    });
    const startedAt = Date.now();
    try {
      const result = await exportYMotionProjectChunked(activeProject, {
        resolution: exportResolution,
        fps: exportFps,
        signal: ac.signal,
        onProgress: (p) => setExportProgress(p),
      });

      // Persist exported video durably in IndexedDB My Videos library (NEVER auto-deleted!)
      const libItem: YMotionLibraryItem = {
        id: createYMotionId("vid"),
        kind: "exported",
        title: activeProject.title,
        projectId: activeProject.id,
        durationSec: result.durationSec,
        aspectRatio: activeProject.aspectRatio,
        engine: activeProject.defaultEngine ?? "animejs",
        mimeType: result.mimeType,
        sizeBytes: result.blob.size,
        posterDataUrl: result.posterDataUrl,
        blob: result.blob,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await indexedDbYMotionLibrary.save(libItem);
      setLibraryItems(await indexedDbYMotionLibrary.list("all"));

      await appendTimelineStep(activeProject, {
        id: createYMotionId("step"),
        kind: "video",
        title: tr(
          `تصدير ${result.extension.toUpperCase()} (${exportResolution} · ${exportFps}fps)`,
          `Export ${result.extension.toUpperCase()} (${exportResolution} · ${exportFps}fps)`,
          `Exported ${result.extension.toUpperCase()} (${exportResolution} · ${exportFps}fps)`,
        ),
        status: "done",
        toolName: "ymotion_chunked_export",
        outputSummary: `${formatBytes(result.blob.size)} · ${formatClock(result.durationSec)}`,
        timestamp: startedAt,
      });

      triggerBlobDownload(
        result.blob,
        `${activeProject.title.replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, "_").slice(0, 48)}.${result.extension}`,
      );
      showToast(
        tr(
          "تم التصدير والحفظ الدائم في مكتبة الفيديوهات",
          "Exporté et sauvegardé dans Mes Vidéos",
          "Exported & saved permanently to My Videos",
        ),
      );
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        showToast(tr("تم إلغاء التصدير", "Export annulé", "Export cancelled"));
      } else {
        showToast((err as Error)?.message || "Export error");
      }
    } finally {
      setExporting(false);
      exportAbortRef.current = null;
    }
  }, [activeProject, appendTimelineStep, exportFps, exportResolution, exporting, showToast, tr]);

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  const filteredLibrary = useMemo(() => {
    if (libraryFilter === "all") return libraryItems;
    return libraryItems.filter((item) => item.kind === libraryFilter);
  }, [libraryFilter, libraryItems]);

  const handleShareItem = useCallback(
    async (item: YMotionLibraryItem) => {
      if (!item.blob) return;
      const ext = item.mimeType.includes("mp4") ? "mp4" : "webm";
      const file = new File([item.blob], `${item.title}.${ext}`, { type: item.mimeType });
      if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ title: item.title, files: [file] });
          return;
        } catch {
          // user cancelled or unsupported -> fallback download
        }
      }
      triggerBlobDownload(item.blob, `${item.title}.${ext}`);
    },
    [],
  );

  const handleConfirmDeleteLibraryItem = useCallback(async () => {
    if (!pendingDeleteItem) return;
    await indexedDbYMotionLibrary.remove(pendingDeleteItem.id);
    if (pendingDeleteItem.kind === "project" && pendingDeleteItem.projectId) {
      await deleteYMotionProject(pendingDeleteItem.projectId);
    }
    setPendingDeleteItem(null);
    await reloadStore();
    showToast(tr("تم الحذف نهائياً", "Supprimé définitivement", "Deleted permanently"));
  }, [pendingDeleteItem, reloadStore, showToast, tr]);

  const projectTimelineSteps = activeProject?.timelineSteps ?? [];
  const activitySteps = useMemo(() => toActivitySteps(projectTimelineSteps), [projectTimelineSteps]);

  return (
    <div
      dir={dir}
      className="flex h-full w-full min-w-0 flex-col bg-background text-foreground overflow-hidden"
    >
      {/* Clean Top Bar */}
      <header className="flex items-center justify-between gap-2 border-b border-border/70 bg-card/80 px-3 py-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-border/70 bg-background/80 text-foreground hover:bg-muted/60"
            aria-label={tr("رجوع", "Retour", "Back")}
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold tracking-tight">
              YMotion Studio
            </h1>
            <p className="truncate text-[11px] text-muted-foreground">
              {tr("موشن متعدد المحركات · صوت برمجي 48kHz", "Multi-moteur · Audio studio 48kHz", "Multi-Engine · 48kHz Audio-by-Code")}
            </p>
          </div>
        </div>

        {/* Studio / My Videos Tabs */}
        <div className="flex items-center gap-1 rounded-xl border border-border/70 bg-background/70 p-1">
          <button
            type="button"
            onClick={() => setActiveTab("studio")}
            className={`min-h-9 rounded-lg px-3 text-xs font-medium transition-colors ${
              activeTab === "studio"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tr("الاستوديو", "Studio", "Studio")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("library")}
            className={`min-h-9 rounded-lg px-3 text-xs font-medium transition-colors ${
              activeTab === "library"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tr("مكتبة الفيديوهات", "Mes Vidéos", "My Videos")} ({libraryItems.length})
          </button>
        </div>
      </header>

      {statusToast && (
        <div className="mx-3 mt-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200">
          {statusToast}
        </div>
      )}

      {/* MAIN CONTENT */}
      {activeTab === "library" ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-3 min-w-0">
          {/* Library Filter Pills + Import Video */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: tr("الكل", "Tout", "All") },
                  { id: "exported", label: tr("فيديوهات مصدّرة", "Vidéos exportées", "Exported Videos") },
                  { id: "project", label: tr("المشاريع", "Projets", "Projects") },
                  { id: "imported", label: tr("مستوردة", "Importées", "Imported") },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setLibraryFilter(pill.id)}
                  className={`min-h-10 rounded-full border px-3.5 text-xs font-medium transition-colors ${
                    libraryFilter === pill.id
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border/70 bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border/70 bg-card px-3 text-xs font-medium hover:bg-muted/60">
              <Upload className="h-3.5 w-3.5" />
              <span>{tr("استيراد فيديو", "Importer vidéo", "Import Video")}</span>
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={handleImportVideoToLibrary}
              />
            </label>
          </div>

          {filteredLibrary.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/70 bg-card/50 p-8 text-center space-y-2">
              <Film className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">
                {tr("مكتبة الفيديوهات فارغة حالياً", "Votre bibliothèque est vide", "Your My Videos library is empty")}
              </p>
              <p className="text-xs text-muted-foreground">
                {tr(
                  "كل فيديو تصدّره أو تستورده أو مشروع تنشئه يبقى محفوظاً هنا بشكل دائم.",
                  "Chaque vidéo exportée, importée ou projet reste sauvegardé ici durablement.",
                  "Every exported, imported, or draft motion project stays saved permanently here.",
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredLibrary.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-border/70 bg-card min-w-0"
                >
                  <div className="relative aspect-video w-full bg-zinc-950 flex items-center justify-center overflow-hidden">
                    {item.posterDataUrl ? (
                      <img
                        src={item.posterDataUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Clapperboard className="h-9 w-9 text-zinc-600" />
                    )}
                    <div className="absolute top-2 start-2 flex items-center gap-1">
                      <span className="rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                        {item.aspectRatio}
                      </span>
                      <span className="rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                        {item.engine}
                      </span>
                    </div>
                    <span className="absolute bottom-2 end-2 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-mono text-white">
                      {formatClock(item.durationSec)}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-2 p-3 min-w-0">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold">{item.title}</h3>
                      <p className="text-[11px] text-muted-foreground">
                        {formatBytes(item.sizeBytes)} ·{" "}
                        {new Date(item.updatedAt).toLocaleDateString(lang)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.blob && (
                        <button
                          type="button"
                          onClick={() => setPlayingLibraryItem(item)}
                          className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>{tr("تشغيل", "Lire", "Play")}</span>
                        </button>
                      )}
                      {item.projectId && (
                        <button
                          type="button"
                          onClick={() => {
                            const found = projects.find((p) => p.id === item.projectId);
                            if (found) {
                              setActiveProject(found);
                              setSelectedSceneId(found.scenes[0]?.id ?? null);
                              setActiveTab("studio");
                            }
                          }}
                          className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-border/70 px-2.5 text-xs font-medium hover:bg-muted/60"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          <span>{tr("تعديل", "Éditer", "Edit")}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingItem(item);
                          setRenameDraft(item.title);
                        }}
                        className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border/70 hover:bg-muted/60"
                        aria-label={tr("إعادة تسمية", "Renommer", "Rename")}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {item.blob && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const ext = item.mimeType.includes("mp4") ? "mp4" : "webm";
                              triggerBlobDownload(item.blob!, `${item.title}.${ext}`);
                            }}
                            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border/70 hover:bg-muted/60"
                            aria-label={tr("تنزيل", "Télécharger", "Download")}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleShareItem(item)}
                            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border/70 hover:bg-muted/60"
                            aria-label={tr("مشاركة", "Partager", "Share")}
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setPendingDeleteItem(item)}
                        className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-destructive/40 text-destructive hover:bg-destructive/10"
                        aria-label={tr("حذف", "Supprimer", "Delete")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 space-y-3 min-w-0">
          {/* Quick Creator + 1-Tap Import from My Stories */}
          <section className="rounded-2xl border border-border/70 bg-card p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder={tr(
                  "فكرة الفيديو (حتى 10 دقائق) — مثال: إعلان منتج تقني أو مشهد أنمي…",
                  "Sujet vidéo (jusqu'à 10 min) — ex: Pub tech, scène anime…",
                  "Video topic (up to 10 min) — e.g. Tech ad, anime scene, story reel…",
                )}
                className="min-h-10 flex-1 min-w-[200px] rounded-xl border border-border/70 bg-background px-3 text-base sm:text-sm outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={() => void handleCreateBlueprintProject()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{tr("إنشاء مخطط المشاهد", "Créer le projet", "Build Blueprint")}</span>
              </button>
              <button
                type="button"
                onClick={() => setStoryPickerOpen(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border/70 bg-background px-3 text-xs font-medium hover:bg-muted/60"
              >
                <BookOpen className="h-3.5 w-3.5 text-amber-400" />
                <span>{tr("استيراد من قصصي", "Importer de Mes Histoires", "Import from My Stories")}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {/* Duration up to 600s */}
              <div className="flex flex-wrap items-center gap-1">
                {DURATION_PRESETS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setTargetDurationSec(sec)}
                    className={`min-h-9 rounded-lg border px-2.5 text-xs font-medium ${
                      targetDurationSec === sec
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border/60 bg-background text-muted-foreground"
                    }`}
                  >
                    {sec >= 60 ? `${sec / 60}m` : `${sec}s`}
                  </button>
                ))}
              </div>

              {/* Aspect Ratio */}
              <div className="flex items-center gap-1">
                {(["9:16", "16:9", "1:1"] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setAspectRatio(ratio)}
                    className={`min-h-9 rounded-lg border px-2.5 text-xs font-medium ${
                      aspectRatio === ratio
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border/60 bg-background text-muted-foreground"
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>

              {/* Engine */}
              <select
                value={selectedEngine}
                onChange={(e) => setSelectedEngine(e.target.value as YMotionEngine)}
                className="min-h-9 rounded-lg border border-border/70 bg-background px-2.5 text-xs"
              >
                {ENGINE_OPTIONS.map((eng) => (
                  <option key={eng.id} value={eng.id}>
                    {eng.label}
                  </option>
                ))}
              </select>

              {/* Audio Blueprint */}
              <select
                value={selectedAudioPreset}
                onChange={(e) => setSelectedAudioPreset(e.target.value as YMotionAudioPresetId)}
                className="min-h-9 rounded-lg border border-border/70 bg-background px-2.5 text-xs"
              >
                {Object.values(AUDIO_PRESETS).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label[lang]} ({p.bpm} BPM)
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Unified PR #73 Summary Timeline Trigger Row (hidden when 0 real steps) */}
          {activeProject && activitySteps.length > 0 && (
            <button
              type="button"
              onClick={() => setSummaryOpen(true)}
              className="flex min-h-10 w-full items-center justify-between rounded-xl border border-border/70 bg-card/80 px-3 text-xs hover:bg-muted/40"
            >
              <span className="flex items-center gap-2 min-w-0">
                {exporting ? <BrokenRingLoader size={14} /> : <Layers className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
                <span className="truncate font-medium">
                  {activitySteps[activitySteps.length - 1]?.label}
                </span>
              </span>
              <span className="flex items-center gap-1 text-muted-foreground shrink-0">
                <span>
                  {tr("ملخص", "Résumé", "Summary")} ({activitySteps.length})
                </span>
                <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
              </span>
            </button>
          )}

          {/* Active Project Workspace */}
          {activeProject ? (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 min-w-0">
              {/* Live Preview Stage */}
              <div className="lg:col-span-7 rounded-2xl border border-border/70 bg-card p-3 space-y-2.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold">{activeProject.title}</h2>
                    <p className="text-[11px] text-muted-foreground">
                      {activeProject.scenes.length} {tr("مشاهد", "scènes", "scenes")} ·{" "}
                      {formatClock(totalDurationSec)} · {activeProject.aspectRatio}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsPlaying((p) => !p)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground"
                    >
                      {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span>{isPlaying ? tr("إيقاف", "Pause", "Pause") : tr("تشغيل", "Lire", "Play")}</span>
                    </button>
                  </div>
                </div>

                <div className="relative flex items-center justify-center overflow-hidden rounded-xl bg-zinc-950 border border-border/60 p-2">
                  <canvas
                    ref={canvasRef}
                    className={`max-h-[360px] w-auto max-w-full rounded-lg ${
                      activeProject.aspectRatio === "9:16"
                        ? "aspect-[9/16]"
                        : activeProject.aspectRatio === "1:1"
                          ? "aspect-square"
                          : "aspect-video"
                    }`}
                  />
                </div>

                {/* Timeline Scrubber */}
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-muted-foreground w-10">
                    {formatClock(playheadSec)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, totalDurationSec)}
                    step={0.1}
                    value={Math.min(playheadSec, Math.max(1, totalDurationSec))}
                    onChange={(e) => setPlayheadSec(Number(e.target.value))}
                    className="flex-1 accent-amber-500"
                  />
                  <span className="text-[11px] font-mono text-muted-foreground w-10 text-end">
                    {formatClock(totalDurationSec)}
                  </span>
                </div>
              </div>

              {/* Right Studio Inspector: Scenes | Audio-by-Code | Free-Code | Export */}
              <div className="lg:col-span-5 rounded-2xl border border-border/70 bg-card p-3 space-y-3 min-w-0">
                <div className="flex flex-wrap items-center gap-1 border-b border-border/60 pb-2">
                  {(
                    [
                      { id: "scenes", icon: Layers, label: tr("المشاهد", "Scènes", "Scenes") },
                      { id: "audio", icon: Music, label: tr("الصوت 48kHz", "Audio 48kHz", "Audio 48kHz") },
                      { id: "code", icon: Code2, label: tr("الكود الحر", "Code Libre", "Free-Code") },
                      { id: "export", icon: Download, label: tr("تصدير", "Exporter", "Export") },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSubTab(t.id)}
                        className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium ${
                          subTab === t.id
                            ? "bg-primary/15 text-primary border border-primary/40"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {subTab === "scenes" && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground">
                        {tr("قائمة المشاهد", "Timeline des scènes", "Scene Timeline")}
                      </span>
                      <button
                        type="button"
                        onClick={() => void addScene()}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border/70 px-2.5 text-xs font-medium hover:bg-muted/60"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{tr("مشهد جديد", "Ajouter", "Add Scene")}</span>
                      </button>
                    </div>

                    <div className="max-h-48 overflow-y-auto space-y-1.5 pe-1">
                      {activeProject.scenes.map((sc, idx) => (
                        <div
                          key={sc.id}
                          onClick={() => setSelectedSceneId(sc.id)}
                          className={`flex items-center justify-between gap-2 rounded-xl border p-2 cursor-pointer ${
                            selectedScene?.id === sc.id
                              ? "border-primary bg-primary/10"
                              : "border-border/60 bg-background/60"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold">
                              {idx + 1}. {sc.caption}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {sc.durationSec}s · {sc.engine ?? "canvas2d"} · {sc.audioCue ?? "whoosh"}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                void moveScene(sc.id, -1);
                              }}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/60"
                              aria-label="Move up"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                void moveScene(sc.id, 1);
                              }}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/60"
                              aria-label="Move down"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                void removeScene(sc.id);
                              }}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-destructive/40 text-destructive"
                              aria-label="Remove scene"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {selectedScene && (
                      <div className="rounded-xl border border-border/60 bg-background/60 p-2.5 space-y-2">
                        <input
                          type="text"
                          value={selectedScene.caption}
                          onChange={(e) => void updateScene(selectedScene.id, { caption: e.target.value })}
                          placeholder={tr("عنوان المشهد", "Titre de la scène", "Scene caption")}
                          className="min-h-10 w-full rounded-lg border border-border/70 bg-background px-2.5 text-base sm:text-xs"
                        />
                        <textarea
                          rows={2}
                          value={selectedScene.narration}
                          onChange={(e) => void updateScene(selectedScene.id, { narration: e.target.value })}
                          placeholder={tr("النص أو الترجمة السفلية", "Narration / sous-titre", "Narration / subtitle")}
                          className="w-full rounded-lg border border-border/70 bg-background p-2 text-base sm:text-xs"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={selectedScene.engine ?? "animejs"}
                            onChange={(e) =>
                              void updateScene(selectedScene.id, { engine: e.target.value as YMotionEngine })
                            }
                            className="min-h-10 rounded-lg border border-border/70 bg-background px-2 text-xs"
                          >
                            {ENGINE_OPTIONS.map((eng) => (
                              <option key={eng.id} value={eng.id}>
                                {eng.label}
                              </option>
                            ))}
                          </select>
                          <select
                            value={selectedScene.templateId ?? "rtl_kinetic_hero"}
                            onChange={(e) =>
                              void updateScene(selectedScene.id, {
                                templateId: e.target.value as YMotionTemplateId,
                              })
                            }
                            className="min-h-10 rounded-lg border border-border/70 bg-background px-2 text-xs"
                          >
                            {YMOTION_TEMPLATES.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name[lang]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-1 text-xs">
                            <span>{tr("المدة (ث)", "Durée (s)", "Duration (s)")}:</span>
                            <input
                              type="number"
                              min={4}
                              max={20}
                              value={selectedScene.durationSec}
                              onChange={(e) =>
                                void updateScene(selectedScene.id, {
                                  durationSec: Math.min(20, Math.max(4, Number(e.target.value) || 10)),
                                })
                              }
                              className="min-h-9 w-16 rounded-lg border border-border/70 bg-background px-2 text-xs"
                            />
                          </label>

                          <select
                            value={selectedScene.audioCue ?? "whoosh"}
                            onChange={(e) =>
                              void updateScene(selectedScene.id, {
                                audioCue: e.target.value as YMotionSfxKind,
                              })
                            }
                            className="min-h-9 rounded-lg border border-border/70 bg-background px-2 text-xs"
                          >
                            {SFX_OPTIONS.map((sfx) => (
                              <option key={sfx} value={sfx}>
                                SFX: {sfx}
                              </option>
                            ))}
                          </select>

                          <label className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-border/70 bg-background px-2.5 text-xs hover:bg-muted/60">
                            <Video className="h-3.5 w-3.5 text-amber-400" />
                            <span>
                              {selectedScene.backgroundVideoName
                                ? selectedScene.backgroundVideoName.slice(0, 14)
                                : tr("فيديو خلفية", "Vidéo fond", "BG Video")}
                            </span>
                            <input
                              type="file"
                              accept="video/*"
                              className="hidden"
                              onChange={handleAttachBackgroundVideo}
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {subTab === "audio" && (
                  <div className="space-y-3 text-xs">
                    <div className="space-y-1.5">
                      <label className="font-medium">
                        {tr("نمط الموسيقى البرمجية (Tone.js 48kHz)", "Preset Audio Studio (Tone.js 48kHz)", "Studio Audio Preset (Tone.js 48kHz)")}
                      </label>
                      <select
                        value={activeProject.audioConfig?.presetId ?? "modern_tech_ad"}
                        onChange={(e) => {
                          const presetId = e.target.value as YMotionAudioPresetId;
                          const base = createDefaultAudioConfig(presetId);
                          void persistProject({
                            ...activeProject,
                            audioConfig: { ...(activeProject.audioConfig ?? base), presetId, bpm: base.bpm },
                          });
                        }}
                        className="min-h-10 w-full rounded-lg border border-border/70 bg-background px-2.5 text-xs"
                      >
                        {Object.values(AUDIO_PRESETS).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label[lang]} · {p.bpm} BPM · {p.musicalKey}
                          </option>
                        ))}
                        <option value="custom_code">{tr("كود صوتي مخصص", "Code audio personnalisé", "Custom Audio Code")}</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { key: "musicVolume", label: tr("الموسيقى", "Musique", "Music") },
                          { key: "sfxVolume", label: tr("المؤثرات", "SFX", "SFX") },
                          { key: "voiceoverVolume", label: tr("الصوت", "Voix", "Voice") },
                        ] as const
                      ).map((vol) => (
                        <label key={vol.key} className="space-y-1">
                          <span className="block text-[11px] text-muted-foreground">{vol.label}</span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={activeProject.audioConfig?.[vol.key] ?? 0.8}
                            onChange={(e) => {
                              const curr = activeProject.audioConfig ?? createDefaultAudioConfig();
                              void persistProject({
                                ...activeProject,
                                audioConfig: { ...curr, [vol.key]: Number(e.target.value) },
                              });
                            }}
                            className="w-full accent-amber-500"
                          />
                        </label>
                      ))}
                    </div>

                    {/* ZzFX Procedural SFX Audition */}
                    <div className="space-y-1.5">
                      <span className="font-medium block">
                        {tr("معاينة مؤثرات ZzFX", "Audition SFX ZzFX", "ZzFX Procedural SFX")}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {SFX_OPTIONS.map((sfx) => (
                          <button
                            key={sfx}
                            type="button"
                            onClick={() => void playSfxPreview(sfx)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border/70 bg-background px-2.5 text-xs hover:bg-muted/60"
                          >
                            <Volume2 className="h-3 w-3 text-amber-400" />
                            <span>{sfx}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Voiceover upload */}
                    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-border/70 bg-background px-3 text-xs font-medium hover:bg-muted/60">
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {activeProject.audioConfig?.voiceoverName ||
                          tr("استيراد تعليق صوتي / موسيقى", "Importer voix off / musique", "Import Voiceover / Music")}
                      </span>
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={handleUploadVoiceover}
                      />
                    </label>
                  </div>
                )}

                {subTab === "code" && selectedScene && (
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={selectedScene.freeCodeMode ?? "html"}
                        onChange={(e) =>
                          void updateScene(selectedScene.id, {
                            freeCodeMode: e.target.value as YMotionFreeCodeMode,
                            engine: "freecode",
                          })
                        }
                        className="min-h-10 rounded-lg border border-border/70 bg-background px-2.5 text-xs"
                      >
                        <option value="html">HTML / CSS / JS</option>
                        <option value="svg">SVG Motion</option>
                        <option value="three">Three.js Scene</option>
                        <option value="remotion">React / Remotion Style</option>
                        <option value="manim">Manim Python (.py)</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          const py = buildManimPythonScript(activeProject);
                          triggerBlobDownload(
                            new Blob([py], { type: "text/x-python" }),
                            `${activeProject.title.replace(/\W+/g, "_") || "ymotion"}.py`,
                          );
                        }}
                        className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-border/70 px-3 text-xs font-medium hover:bg-muted/60"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>.py Manim</span>
                      </button>
                    </div>

                    <textarea
                      dir="ltr"
                      rows={8}
                      value={
                        selectedScene.freeCodeMode === "manim"
                          ? selectedScene.freeCode ?? buildManimPythonScript(activeProject)
                          : selectedScene.freeCode ?? ""
                      }
                      onChange={(e) => void updateScene(selectedScene.id, { freeCode: e.target.value })}
                      placeholder="// HTML/CSS/JS, SVG, Three.js, Remotion or Manim Python code..."
                      className="w-full rounded-xl border border-border/70 bg-zinc-950 p-2.5 font-mono text-xs text-zinc-100"
                    />
                  </div>
                )}

                {subTab === "export" && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={exportResolution}
                        onChange={(e) => setExportResolution(e.target.value as StudioResolution)}
                        className="min-h-10 rounded-lg border border-border/70 bg-background px-2.5 text-xs"
                      >
                        <option value="720p">720p HD</option>
                        <option value="1080p">1080p Full HD</option>
                      </select>
                      <select
                        value={exportFps}
                        onChange={(e) => setExportFps(Number(e.target.value) as 30 | 60)}
                        className="min-h-10 rounded-lg border border-border/70 bg-background px-2.5 text-xs"
                      >
                        <option value={30}>30 fps</option>
                        <option value={60}>60 fps</option>
                      </select>
                    </div>

                    {exportProgress && (
                      <div className="space-y-1.5 rounded-xl border border-border/60 bg-background/70 p-2.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium">{exportProgress.label}</span>
                          <span className="font-mono">{exportProgress.percent}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full bg-primary transition-all duration-150"
                            style={{ width: `${exportProgress.percent}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => void handleStartExport()}
                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                      >
                        <Download className="h-4 w-4" />
                        <span>
                          {exporting
                            ? tr("جارٍ التصدير…", "Export en cours…", "Exporting…")
                            : tr("تصدير MP4 / WebM مع صوت 48kHz", "Exporter MP4 / WebM + Audio 48kHz", "Export MP4 / WebM + 48kHz Audio")}
                        </span>
                      </button>
                      {exporting && (
                        <button
                          type="button"
                          onClick={handleCancelExport}
                          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-destructive/50 px-3.5 text-xs font-semibold text-destructive"
                        >
                          {tr("إلغاء", "Annuler", "Cancel")}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border/70 bg-card/50 p-8 text-center space-y-2">
              <Clapperboard className="mx-auto h-8 w-8 text-amber-400" />
              <p className="text-sm font-medium">
                {tr("ابدأ مشروع YMotion Studio جديد أو استورد من قصصي", "Créez un projet YMotion Studio ou importez de Mes Histoires", "Start a new YMotion Studio project or import from My Stories")}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Unified PR #73 Summary Bottom Sheet */}
      <ActivitySummarySheet
        open={summaryOpen}
        steps={activitySteps}
        isStreaming={exporting}
        locale={locale}
        dir={dir}
        onClose={() => setSummaryOpen(false)}
        onSelectSource={() => {}}
      />

      {/* In-App Video Player Modal for My Videos */}
      {playingLibraryItem && playingBlobUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-border bg-card p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="truncate text-sm font-semibold">{playingLibraryItem.title}</h3>
              <button
                type="button"
                onClick={() => setPlayingLibraryItem(null)}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-border/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <video
              src={playingBlobUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[70vh] w-full rounded-xl bg-black"
            />
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renamingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-4 space-y-3">
            <h3 className="text-sm font-semibold">
              {tr("إعادة تسمية الفيديو", "Renommer la vidéo", "Rename Video")}
            </h3>
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              className="min-h-10 w-full rounded-xl border border-border/70 bg-background px-3 text-base sm:text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingItem(null)}
                className="min-h-10 rounded-xl border border-border px-3 text-xs font-medium"
              >
                {tr("إلغاء", "Annuler", "Cancel")}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await indexedDbYMotionLibrary.rename(renamingItem.id, renameDraft);
                  setRenamingItem(null);
                  await reloadStore();
                }}
                className="min-h-10 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                {tr("حفظ", "Enregistrer", "Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Delete Confirmation Dialog (NEVER silently deleted) */}
      {pendingDeleteItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-4 space-y-3">
            <h3 className="text-sm font-semibold text-destructive">
              {tr("تأكيد الحذف", "Confirmer la suppression", "Confirm Deletion")}
            </h3>
            <p className="text-xs text-muted-foreground">
              {tr(
                `هل تريد حذف «${pendingDeleteItem.title}» نهائياً من مكتبة الفيديوهات؟`,
                `Supprimer définitivement « ${pendingDeleteItem.title} » de Mes Vidéos ?`,
                `Permanently delete "${pendingDeleteItem.title}" from My Videos?`,
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteItem(null)}
                className="min-h-10 rounded-xl border border-border px-3 text-xs font-medium"
              >
                {tr("إلغاء", "Annuler", "Cancel")}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteLibraryItem()}
                className="min-h-10 rounded-xl bg-destructive px-4 text-xs font-semibold text-destructive-foreground"
              >
                {tr("حذف نهائي", "Supprimer", "Delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1-Tap Import from My Stories Modal */}
      {storyPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {tr("استيراد من قصصي", "Importer depuis Mes Histoires", "Import from My Stories")}
              </h3>
              <button
                type="button"
                onClick={() => setStoryPickerOpen(false)}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-border/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {stories.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                {tr(
                  "لا توجد قصص محفوظة حالياً في قصصي.",
                  "Aucune histoire disponible dans Mes Histoires.",
                  "No stories found in My Stories yet.",
                )}
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-2">
                {stories.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    disabled={importingStoryId === st.id}
                    onClick={() => void handleImportStory(st)}
                    className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/70 px-3 py-2 text-start hover:bg-muted/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{st.storyName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {st.aspectRatio} · {st.imageCount || st.targetCount} {tr("مشاهد", "scènes", "scenes")}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-primary shrink-0">
                      {importingStoryId === st.id
                        ? tr("جارٍ…", "Import…", "Importing…")
                        : tr("استيراد", "Importer", "Import")}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
