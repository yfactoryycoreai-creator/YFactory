import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ChevronRight,
  Download,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  YMOTION_TOOLS,
  createYMotionId,
  deleteYMotionProject,
  generateYMotionHtmlWithAi,
  indexedDbYMotionLibrary,
  listYMotionProjects,
  toggleYMotionTool,
  type YMotionAspectRatio,
  type YMotionLanguage,
  type YMotionLibraryItem,
  type YMotionModelHint,
  type YMotionToolId,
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

export type YMotionStudioProps = {
  locale: string;
  refreshSignal?: number;
  activeModelHint?: YMotionModelHint;
  onBack: () => void;
  onProjectsChanged?: (count: number) => void;
  onSendPromptToChat?: (prompt: string) => void;
};

type StudioTab = "studio" | "library";

const ASPECT_RATIOS: readonly YMotionAspectRatio[] = ["9:16", "16:9", "1:1"];

function toActivitySteps(steps: ReadonlyArray<TimelineStep>): TurnActivityStep[] {
  return deduplicateTimelineSteps(steps).map((s) => ({
    id: s.id,
    type: s.kind === "thinking" ? "thinking" : s.kind === "search" ? "web_search" : "file_created",
    label: s.title,
    detail: s.outputSummary ?? s.inputSummary,
    status: s.status === "error" ? "error" : s.status === "running" ? "running" : "done",
  }));
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function triggerHtmlDownload(html: string, title: string): void {
  const safeName =
    title
      .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "ymotion_animation";
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeName}.html`;
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4_000);
}

function triggerBlobDownload(blob: Blob, title: string, mimeType: string): void {
  const safeName =
    title
      .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "ymotion_video";
  const ext = mimeType.includes("webm") ? "webm" : mimeType.includes("html") ? "html" : "mp4";
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeName}.${ext}`;
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4_000);
}

function aspectClass(ratio: YMotionAspectRatio): string {
  if (ratio === "9:16") return "aspect-[9/16] max-h-[60vh] mx-auto";
  if (ratio === "1:1") return "aspect-square max-h-[56vh] mx-auto";
  return "aspect-video w-full";
}

export default function YMotionStudio({
  locale,
  refreshSignal = 0,
  activeModelHint,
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

  // Creation state
  const [promptInput, setPromptInput] = useState("");
  const [selectedTools, setSelectedTools] = useState<YMotionToolId[]>(["auto"]);
  const [aspectRatio, setAspectRatio] = useState<YMotionAspectRatio>("16:9");

  // Generation + real Summary timeline state
  const [isGenerating, setIsGenerating] = useState(false);
  const [timelineSteps, setTimelineSteps] = useState<TimelineStep[]>([]);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Active live stage state
  const [activeItem, setActiveItem] = useState<YMotionLibraryItem | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const stageIframeRef = useRef<HTMLIFrameElement | null>(null);
  const fullScreenIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Legacy binary video blob player state
  const [activeBlobUrl, setActiveBlobUrl] = useState<string | null>(null);

  // Persistent "My Videos" library (IndexedDB)
  const [libraryItems, setLibraryItems] = useState<YMotionLibraryItem[]>([]);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<YMotionLibraryItem | null>(null);

  const reloadLibrary = useCallback(async () => {
    const [items, legacyProjects] = await Promise.all([
      indexedDbYMotionLibrary.list("all"),
      listYMotionProjects(),
    ]);

    // Surface any legacy projects that don't yet have a library entry so users can view or delete them cleanly
    const existingProjectIds = new Set(
      items.map((item) => item.projectId).filter((id): id is string => Boolean(id)),
    );
    const merged: YMotionLibraryItem[] = [...items];
    for (const prj of legacyProjects) {
      if (!existingProjectIds.has(prj.id)) {
        merged.push({
          id: `proj_${prj.id}`,
          kind: "project",
          title: prj.title || prj.topic || "YMotion Video",
          prompt: prj.topic,
          projectId: prj.id,
          durationSec: prj.targetDurationSec ?? 15,
          aspectRatio: prj.aspectRatio ?? "16:9",
          engine: prj.defaultEngine ?? "canvas2d",
          selectedTools: prj.selectedTools,
          generatedHtml: prj.generatedHtml,
          timelineSteps: prj.timelineSteps,
          mimeType: prj.generatedHtml ? "text/html" : "application/json",
          sizeBytes: prj.generatedHtml ? new Blob([prj.generatedHtml]).size : 0,
          createdAt: prj.createdAt,
          updatedAt: prj.updatedAt,
        });
      }
    }
    merged.sort((a, b) => b.updatedAt - a.updatedAt);
    setLibraryItems(merged);
    onProjectsChanged?.(merged.length);
  }, [onProjectsChanged]);

  useEffect(() => {
    void reloadLibrary();
  }, [reloadLibrary, refreshSignal]);

  // Manage object URL for legacy binary videos
  useEffect(() => {
    if (!activeItem?.blob) {
      setActiveBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(activeItem.blob);
    setActiveBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [activeItem]);

  const postStageControl = useCallback((action: "play" | "pause" | "restart") => {
    const msg = { type: "ymotion:control", action };
    stageIframeRef.current?.contentWindow?.postMessage(msg, "*");
    fullScreenIframeRef.current?.contentWindow?.postMessage(msg, "*");
  }, []);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      postStageControl(next ? "play" : "pause");
      return next;
    });
  }, [postStageControl]);

  const handleRestart = useCallback(() => {
    setIsPlaying(true);
    postStageControl("restart");
    setIframeKey((k) => k + 1);
  }, [postStageControl]);

  const handleExportActive = useCallback(() => {
    if (!activeItem) return;
    if (activeItem.generatedHtml) {
      triggerHtmlDownload(activeItem.generatedHtml, activeItem.title);
    } else if (activeItem.blob) {
      triggerBlobDownload(activeItem.blob, activeItem.title, activeItem.mimeType);
    }
  }, [activeItem]);

  const handleGenerate = useCallback(async () => {
    const cleanPrompt = promptInput.trim();
    if (!cleanPrompt || isGenerating) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsGenerating(true);
    setErrorMessage(null);
    setTimelineSteps([]);

    try {
      const result = await generateYMotionHtmlWithAi({
        prompt: cleanPrompt,
        aspectRatio,
        tools: selectedTools,
        language: lang,
        modelHint: activeModelHint,
        signal: controller.signal,
        onTimelineUpdate: (nextSteps) => {
          setTimelineSteps(nextSteps);
        },
      });

      const now = Date.now();
      const itemId = createYMotionId("ym");
      const newItem: YMotionLibraryItem = {
        id: itemId,
        kind: "exported",
        title: cleanPrompt.slice(0, 80),
        prompt: cleanPrompt,
        durationSec: 15,
        aspectRatio,
        engine: selectedTools.includes("three3d") ? "three3d" : "canvas2d",
        selectedTools: [...selectedTools],
        generatedHtml: result.html,
        timelineSteps: result.steps,
        mimeType: "text/html",
        sizeBytes: new Blob([result.html]).size,
        createdAt: now,
        updatedAt: now,
      };

      await indexedDbYMotionLibrary.save(newItem);
      setActiveItem(newItem);
      setIsPlaying(true);
      setIframeKey((k) => k + 1);
      setTimelineSteps(result.steps);
      await reloadLibrary();
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") {
        setErrorMessage(tr("تم إلغاء التوليد.", "Génération annulée.", "Generation cancelled."));
      } else {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : tr("تعذّر توليد الحركة.", "Échec de la génération.", "Motion generation failed."),
        );
      }
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
    }
  }, [activeModelHint, aspectRatio, isGenerating, lang, promptInput, reloadLibrary, selectedTools, tr]);

  const handleCancelGenerate = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const handleSelectLibraryItem = useCallback((item: YMotionLibraryItem) => {
    setActiveItem(item);
    setAspectRatio(item.aspectRatio);
    setTimelineSteps(item.timelineSteps ?? []);
    setIsPlaying(true);
    setIframeKey((k) => k + 1);
    setErrorMessage(null);
    setActiveTab("studio");
  }, []);

  const handleConfirmDelete = useCallback(async () => {
    const target = pendingDeleteItem;
    if (!target) return;
    setPendingDeleteItem(null);

    await indexedDbYMotionLibrary.remove(target.id);
    if (target.projectId) {
      await deleteYMotionProject(target.projectId);
    }
    // Also clean up legacy project ID if the card ID was prefixed with `proj_`
    if (target.id.startsWith("proj_")) {
      await deleteYMotionProject(target.id.slice(5));
    }

    setLibraryItems((prev) => {
      const next = prev.filter((item) => item.id !== target.id);
      onProjectsChanged?.(next.length);
      return next;
    });

    setActiveItem((curr) => (curr?.id === target.id ? null : curr));
  }, [onProjectsChanged, pendingDeleteItem]);

  const activitySteps = useMemo(() => toActivitySteps(timelineSteps), [timelineSteps]);
  const hasPlayableHtml = Boolean(activeItem?.generatedHtml);
  const hasPlayableBlob = Boolean(activeBlobUrl);

  return (
    <div
      dir={dir}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#090A0F] text-[#F2F3F7]"
    >
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#0F1118] px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label={tr("رجوع", "Retour", "Back")}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#171A24] text-[#F2F3F7] transition hover:border-[#D9941E]/50"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-[#F2F3F7] sm:text-base">
              YMotion
            </h1>
            <p className="truncate text-xs text-[#8E95A9]">
              {activeModelHint?.modelName
                ? `${activeModelHint.providerId} · ${activeModelHint.modelName}`
                : tr("مولّد موشن بالذكاء الاصطناعي", "Générateur Motion IA", "AI Motion Graphics")}
            </p>
          </div>
        </div>

        {/* Studio / My Videos Segmented Tabs */}
        <div
          role="tablist"
          className="flex shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-[#151822] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "studio"}
            onClick={() => setActiveTab("studio")}
            className={`min-h-10 rounded-lg px-3 text-xs font-semibold transition ${
              activeTab === "studio"
                ? "bg-[#D9941E] text-[#090A0F]"
                : "text-[#A7AEBE] hover:text-[#F2F3F7]"
            }`}
          >
            {tr("الاستوديو", "Studio", "Studio")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "library"}
            onClick={() => setActiveTab("library")}
            className={`min-h-10 rounded-lg px-3 text-xs font-semibold transition ${
              activeTab === "library"
                ? "bg-[#D9941E] text-[#090A0F]"
                : "text-[#A7AEBE] hover:text-[#F2F3F7]"
            }`}
          >
            {tr("فيديوهاتي", "Mes Vidéos", "My Videos")} ({libraryItems.length})
          </button>
        </div>
      </header>

      {/* Main Content */}
      {activeTab === "studio" ? (
        <main className="flex-1 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4">
          <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
            {/* TOP: Live Preview Stage */}
            <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#11141E]">
              {hasPlayableHtml || hasPlayableBlob ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#F2F3F7]">
                        {activeItem?.title}
                      </p>
                      <p className="truncate text-xs text-[#8E95A9]">
                        {activeItem?.aspectRatio}
                        {activeItem?.selectedTools?.length
                          ? ` · ${activeItem.selectedTools.join(", ")}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {hasPlayableHtml && (
                        <>
                          <button
                            type="button"
                            onClick={handleTogglePlay}
                            className="flex min-h-10 items-center gap-1.5 rounded-xl bg-[#D9941E] px-3 text-xs font-semibold text-[#090A0F] transition hover:brightness-110"
                          >
                            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                            <span>
                              {isPlaying
                                ? tr("إيقاف", "Pause", "Pause")
                                : tr("تشغيل", "Lire", "Play")}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRestart}
                            aria-label={tr("إعادة التشغيل", "Redémarrer", "Restart")}
                            className="flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1E2B] px-3 text-xs font-medium text-[#F2F3F7] transition hover:border-white/25"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">
                              {tr("إعادة", "Redémarrer", "Restart")}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsFullScreen(true)}
                            aria-label={tr("ملء الشاشة", "Plein écran", "Full Screen")}
                            className="flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1E2B] px-3 text-xs font-medium text-[#F2F3F7] transition hover:border-white/25"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">
                              {tr("ملء الشاشة", "Plein écran", "Full Screen")}
                            </span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={handleExportActive}
                        aria-label={tr("تصدير", "Exporter", "Export")}
                        className="flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1E2B] px-3 text-xs font-medium text-[#F2F3F7] transition hover:border-[#D9941E]/50"
                      >
                        <Download className="h-3.5 w-3.5 text-[#D9941E]" />
                        <span>{tr("تصدير", "Exporter", "Export")}</span>
                      </button>
                    </div>
                  </div>

                  <div className="bg-[#090A0F] p-2 sm:p-3">
                    {hasPlayableHtml && activeItem?.generatedHtml ? (
                      <div
                        className={`relative overflow-hidden rounded-xl border border-white/10 bg-[#090A0F] ${aspectClass(activeItem.aspectRatio)}`}
                      >
                        <iframe
                          key={`${activeItem.id}-${iframeKey}`}
                          ref={stageIframeRef}
                          title={activeItem.title}
                          sandbox="allow-scripts"
                          srcDoc={activeItem.generatedHtml}
                          className="h-full w-full border-0 bg-[#090A0F]"
                        />
                      </div>
                    ) : hasPlayableBlob && activeBlobUrl ? (
                      <video
                        src={activeBlobUrl}
                        controls
                        autoPlay
                        className={`rounded-xl bg-black object-contain ${aspectClass(activeItem?.aspectRatio ?? "16:9")}`}
                      />
                    ) : null}
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[#171B26] text-[#D9941E]">
                    <Film className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-medium text-[#F2F3F7]">
                    {tr(
                      "صف مشهد الموشن بالأسفل واضغط «توليد»",
                      "Décrivez votre animation ci-dessous et cliquez sur Générer",
                      "Describe your motion animation below and click Generate",
                    )}
                  </p>
                  <p className="max-w-md text-xs text-[#8E95A9]">
                    {tr(
                      "يستخدم YMotion مزوّد الذكاء الاصطناعي الحقيقي الخاص بك لتوليد رسوم متحركة HTML5 تفاعلية بسرعة 60fps.",
                      "YMotion utilise votre vrai modèle IA pour générer une animation HTML5 interactive à 60fps.",
                      "YMotion calls your configured AI provider to build a live 60fps HTML5 animation for your exact prompt.",
                    )}
                  </p>
                </div>
              )}
            </section>

            {/* Real Summary Timeline Trigger Row (when generating or after generation) */}
            {(isGenerating || activitySteps.length > 0) && (
              <button
                type="button"
                onClick={() => setSummaryOpen(true)}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#121520] px-3.5 py-2 text-start transition hover:border-[#D9941E]/40"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {isGenerating ? (
                    <BrokenRingLoader size={16} />
                  ) : (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                  )}
                  <span className="truncate text-xs font-medium text-[#E5E7EB]">
                    {isGenerating
                      ? tr("جارٍ التوليد عبر مزوّد AI…", "Génération IA en cours…", "Generating with AI provider…")
                      : tr(
                          `ملخص التوليد (${activitySteps.length})`,
                          `Résumé (${activitySteps.length})`,
                          `Summary (${activitySteps.length})`,
                        )}
                  </span>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#8E95A9] rtl:rotate-180" />
              </button>
            )}

            {/* Error Banner */}
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start justify-between gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
              >
                <span className="min-w-0 break-words">{errorMessage}</span>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  aria-label={tr("إغلاق", "Fermer", "Dismiss")}
                  className="shrink-0 p-1 text-red-200 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* MIDDLE: Clean Prompt Box + Multi-Select Tool Pills + Aspect Ratio Pills + Generate */}
            <section className="flex flex-col gap-3.5 rounded-2xl border border-white/10 bg-[#11141E] p-3.5 sm:p-4">
              <textarea
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                rows={3}
                placeholder={tr(
                  "مثال: قتال أنمي ملحمي بين ناروتو وسايتاما مع طاقة وصدمات ومؤثرات صوتية…",
                  "Ex. : Combat anime épique Naruto vs Saitama avec lignes de vitesse et effets audio…",
                  "e.g. Naruto vs Saitama anime fight with aura clashes, speed lines, and kinetic titles…",
                )}
                className="w-full resize-none rounded-xl border border-white/10 bg-[#0B0D14] px-3.5 py-3 text-base text-[#F2F3F7] placeholder:text-[#6E768A] focus:border-[#D9941E] focus:outline-none sm:text-sm"
              />

              {/* Multi-Select Tool Pills */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[#9CA3B8]">
                  {tr("الأدوات (يمكنك دمج أكثر من أداة)", "Outils (multi-sélection)", "Tools (combine any)")}
                </span>
                <div className="flex flex-wrap gap-2">
                  {YMOTION_TOOLS.map((tool) => {
                    const active = selectedTools.includes(tool.id);
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setSelectedTools((prev) => toggleYMotionTool(prev, tool.id))
                        }
                        className={`min-h-10 rounded-full border px-3.5 text-xs font-medium transition ${
                          active
                            ? "border-[#D9941E] bg-[#D9941E]/18 text-[#F5B94C]"
                            : "border-white/10 bg-[#171B26] text-[#B2B8C8] hover:border-white/25 hover:text-white"
                        }`}
                      >
                        {tool.label[lang]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Aspect Ratio Pills + Primary Generate CTA */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div
                  role="group"
                  aria-label={tr("نسبة الأبعاد", "Format", "Aspect Ratio")}
                  className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0B0D14] p-1"
                >
                  {ASPECT_RATIOS.map((ratio) => {
                    const active = aspectRatio === ratio;
                    return (
                      <button
                        key={ratio}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setAspectRatio(ratio)}
                        className={`min-h-10 rounded-lg px-3 text-xs font-semibold transition ${
                          active
                            ? "bg-[#D9941E] text-[#090A0F]"
                            : "text-[#A7AEBE] hover:text-white"
                        }`}
                      >
                        {ratio}
                      </button>
                    );
                  })}
                </div>

                {isGenerating ? (
                  <button
                    type="button"
                    onClick={handleCancelGenerate}
                    className="flex min-h-11 items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-5 text-sm font-semibold text-red-200 transition hover:bg-red-500/25"
                  >
                    <X className="h-4 w-4" />
                    <span>{tr("إلغاء", "Annuler", "Cancel")}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!promptInput.trim()}
                    onClick={() => void handleGenerate()}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-[#D9941E] px-5 text-sm font-semibold text-[#090A0F] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>{tr("توليد", "Générer", "Generate")}</span>
                  </button>
                )}
              </div>
            </section>
          </div>
        </main>
      ) : (
        /* MY VIDEOS LIBRARY TAB */
        <main className="flex-1 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4">
          <div className="mx-auto flex w-full max-w-4xl flex-col gap-3">
            {libraryItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#11141E] px-6 py-12 text-center">
                <Film className="h-7 w-7 text-[#8E95A9]" />
                <p className="text-sm font-medium text-[#F2F3F7]">
                  {tr("لا توجد فيديوهات محفوظة بعد", "Aucune vidéo enregistrée", "No saved videos yet")}
                </p>
                <p className="text-xs text-[#8E95A9]">
                  {tr(
                    "كل فيديو تقوم بتوليده يُحفظ تلقائياً هنا في مكتبة فيديوهاتي.",
                    "Chaque animation générée est sauvegardée ici dans Mes Vidéos.",
                    "Every motion video you generate is saved permanently here.",
                  )}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {libraryItems.map((item) => (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-[#11141E] p-3.5 transition hover:border-white/20"
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectLibraryItem(item)}
                      className="flex min-w-0 items-start gap-3 text-start"
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1A1E2B] text-[#D9941E]">
                        <Film className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold text-[#F2F3F7]">
                          {item.title}
                        </h3>
                        <p className="mt-0.5 truncate text-xs text-[#8E95A9]">
                          {item.aspectRatio}
                          {item.sizeBytes > 0 ? ` · ${formatBytes(item.sizeBytes)}` : ""}
                          {" · "}
                          {new Date(item.updatedAt).toLocaleDateString(locale || "en")}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectLibraryItem(item)}
                        className="flex min-h-10 items-center gap-1.5 rounded-xl bg-[#D9941E] px-3.5 text-xs font-semibold text-[#090A0F] transition hover:brightness-110"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>{tr("تشغيل", "Lire", "Play")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteItem(item)}
                        className="flex min-h-10 items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/12 px-3.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{tr("حذف", "Supprimer", "Delete")}</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </main>
      )}

      {/* Full-Screen Live Preview Modal */}
      {isFullScreen && activeItem?.generatedHtml && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#090A0F]">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0F1118] px-4 py-2.5">
            <span className="truncate text-sm font-semibold text-[#F2F3F7]">
              {activeItem.title}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="flex min-h-10 items-center gap-1.5 rounded-xl bg-[#D9941E] px-3 text-xs font-semibold text-[#090A0F]"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? tr("إيقاف", "Pause", "Pause") : tr("تشغيل", "Lire", "Play")}</span>
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1E2B] px-3 text-xs font-medium text-[#F2F3F7]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{tr("إعادة", "Redémarrer", "Restart")}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsFullScreen(false)}
                aria-label={tr("خروج من ملء الشاشة", "Quitter plein écran", "Exit Full Screen")}
                className="flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1E2B] px-3 text-xs font-medium text-[#F2F3F7]"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                <span>{tr("إغلاق", "Fermer", "Close")}</span>
              </button>
            </div>
          </div>
          <iframe
            key={`fs-${activeItem.id}-${iframeKey}`}
            ref={fullScreenIframeRef}
            title={activeItem.title}
            sandbox="allow-scripts"
            srcDoc={activeItem.generatedHtml}
            className="h-full w-full flex-1 border-0 bg-[#090A0F]"
          />
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {pendingDeleteItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#141722] p-5 shadow-2xl">
            <h2 className="text-base font-semibold text-[#F2F3F7]">
              {tr("حذف الفيديو؟", "Supprimer la vidéo ?", "Delete video?")}
            </h2>
            <p className="mt-2 break-words text-sm text-[#A7AEBE]">
              {tr(
                `سيتم حذف «${pendingDeleteItem.title}» نهائياً من مكتبة فيديوهاتي.`,
                `« ${pendingDeleteItem.title} » sera supprimée définitivement de Mes Vidéos.`,
                `"${pendingDeleteItem.title}" will be permanently removed from My Videos.`,
              )}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteItem(null)}
                className="min-h-10 rounded-xl border border-white/10 bg-[#1D2230] px-4 text-xs font-semibold text-[#E5E7EB] hover:bg-[#252B3C]"
              >
                {tr("إلغاء", "Annuler", "Cancel")}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="min-h-10 rounded-xl bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500"
              >
                {tr("حذف", "Supprimer", "Delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real Summary Timeline Sheet */}
      <ActivitySummarySheet
        open={summaryOpen}
        steps={activitySteps}
        isStreaming={isGenerating}
        locale={locale}
        dir={dir}
        onClose={() => setSummaryOpen(false)}
        onSelectSource={() => {}}
      />
    </div>
  );
}
