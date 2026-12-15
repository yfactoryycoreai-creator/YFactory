import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Check,
  Code2,
  Cpu,
  Film,
  GraduationCap,
  Image,
  LoaderCircle,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import type { ChatAgentCommand } from "@/lib/chatAgent";

export type ChatAgentCardState = {
  command: ChatAgentCommand;
  status: "running" | "done" | "error";
  stageLabel?: string;
  taskId?: string;
  storyId?: string;
  savedImageId?: string;
  providerId?: string;
  resultSummary?: string;
  errorMessage?: string;
  failedSceneNumbers?: number[];
  generatedAssetCount?: number;
};

type ChatAgentCardProps = {
  state: ChatAgentCardState;
  locale: string;
  onOpenImagePage?: (imageId?: string) => void;
  onOpenStoryPage?: (storyId?: string) => void;
  onOpenCodePage?: () => void;
  onOpenStudentsPage?: () => void;
  onOpenProviderCenter?: (providerId?: string) => void;
  onRetryMissing?: (storyId: string) => void;
};

function getCopy(lang: string) {
  const lower = lang.toLowerCase();
  if (lower.startsWith("ar")) {
    return {
      imgAgent: "استوديو الصور",
      imgReady: "الصورة جاهزة في استوديو الصور",
      imgBatchAgent: "سلسلة الصور ← الفيديو",
      storyPipelineAgent: "مسار قصصي ← الفيديو",
      storyAgent: "قصصي",
      codeAgent: "وكيل البرمجة (IDE)",
      studentsAgent: "منصة الطلاب",
      providerAgent: "مركز المزودين",
      running: "جارٍ التنفيذ...",
      done: "تم التنفيذ",
      failed: "تعذّر التنفيذ",
      openImg: "فتح في الصور",
      openStory: "فتح في قصصي",
      openCode: "فتح Code",
      openStudents: "فتح الطلاب",
      openProvider: "فتح مركز المزودين",
      retryMissing: "إعادة توليد الناقص",
      imgUnit: "صور",
      sceneUnit: "مشهد",
      genStarted: "مع بدء توليد المشاهد",
      videoLinked: "فيديو جاهز",
    };
  }
  if (lower.startsWith("fr")) {
    return {
      imgAgent: "Studio Image",
      imgReady: "Image prête dans Studio Image",
      imgBatchAgent: "Visuels → Vidéo",
      storyPipelineAgent: "Mes Histoires → Vidéo",
      storyAgent: "Mes Histoires",
      codeAgent: "YFactory Code (IDE)",
      studentsAgent: "Agent Étudiants",
      providerAgent: "Centre Fournisseurs",
      running: "Exécution...",
      done: "Terminé",
      failed: "Échec",
      openImg: "Ouvrir dans Image",
      openStory: "Ouvrir dans Mes Histoires",
      openCode: "Ouvrir Code",
      openStudents: "Ouvrir Étudiants",
      openProvider: "Ouvrir Fournisseurs",
      retryMissing: "Réessayer les manquants",
      imgUnit: "img",
      sceneUnit: "scènes",
      genStarted: "Rendu démarré",
      videoLinked: "Vidéo prête",
    };
  }
  return {
    imgAgent: "Image Studio",
    imgReady: "Image ready in Image Studio",
    imgBatchAgent: "Visuals → Video",
    storyPipelineAgent: "My Stories → Video",
    storyAgent: "My Stories",
    codeAgent: "YFactory Code (IDE)",
    studentsAgent: "Students Agent",
    providerAgent: "Provider Center",
    running: "Executing...",
    done: "Completed",
    failed: "Action failed",
    openImg: "Open in Image",
    openStory: "Open in My Stories",
    openCode: "Open Code",
    openStudents: "Open Students",
    openProvider: "Open Provider Center",
    retryMissing: "Retry missing",
    imgUnit: "img",
    sceneUnit: "scenes",
    genStarted: "Rendering started",
    videoLinked: "Video ready",
  };
}

export default function ChatAgentCard({
  state,
  locale,
  onOpenImagePage,
  onOpenStoryPage,
  onOpenCodePage,
  onOpenStudentsPage,
  onOpenProviderCenter,
  onRetryMissing,
}: ChatAgentCardProps) {
  const copy = getCopy(locale);
  const { command, status } = state;

  const meta = (() => {
    switch (command.type) {
      case "generate_image":
        return {
          icon: <Image size={16} aria-hidden="true" />,
          label: copy.imgAgent,
          openLabel: copy.openImg,
          onOpen: onOpenImagePage
            ? () => onOpenImagePage(state.savedImageId)
            : undefined,
          body: (
            <>
              <p className="chat-agent-prompt" dir="auto">
                {status === "done" ? copy.imgReady : command.prompt}
              </p>
              <div className="chat-agent-meta">
                <span className="chat-agent-chip">
                  {command.count} {copy.imgUnit}
                </span>
              </div>
            </>
          ),
        };
      case "generate_images_batch":
        return {
          icon:
            command.handoffTo !== "none" ? (
              <Film size={16} aria-hidden="true" />
            ) : (
              <Image size={16} aria-hidden="true" />
            ),
          label: command.handoffTo !== "none" ? copy.imgBatchAgent : copy.imgAgent,
          openLabel: copy.openImg,
          onOpen: onOpenImagePage
            ? () => onOpenImagePage(state.savedImageId)
            : undefined,
          body: (
            <>
              <p className="chat-agent-prompt" dir="auto">
                {command.title}
              </p>
              <div className="chat-agent-meta">
                <span className="chat-agent-chip">
                  {state.generatedAssetCount ?? command.prompts.length} {copy.imgUnit}
                </span>
                <span className="chat-agent-chip">{command.aspectRatio}</span>
                {command.handoffTo !== "none" && status === "done" && (
                  <span className="chat-agent-chip is-highlight">{copy.videoLinked}</span>
                )}
              </div>
            </>
          ),
        };
      case "story_pipeline":
        return {
          icon:
            command.handoffTo !== "none" ? (
              <Film size={16} aria-hidden="true" />
            ) : (
              <BookOpen size={16} aria-hidden="true" />
            ),
          label:
            command.handoffTo !== "none"
              ? copy.storyPipelineAgent
              : copy.storyAgent,
          openLabel: copy.openStory,
          onOpen: onOpenStoryPage
            ? () => onOpenStoryPage(state.storyId ?? command.storyId ?? undefined)
            : undefined,
          body: (
            <>
              {command.title && (
                <p className="chat-agent-prompt" dir="auto">
                  {command.title}
                </p>
              )}
              <div className="chat-agent-meta">
                {command.scenes && command.scenes.length > 0 && (
                  <span className="chat-agent-chip">
                    {command.scenes.length} {copy.sceneUnit}
                  </span>
                )}
                <span className="chat-agent-chip">{command.aspectRatio}</span>
                {command.handoffTo !== "none" && status === "done" && (
                  <span className="chat-agent-chip is-highlight">{copy.videoLinked}</span>
                )}
              </div>
            </>
          ),
        };
      case "story_setup":
        return {
          icon: <BookOpen size={16} aria-hidden="true" />,
          label: copy.storyAgent,
          openLabel: copy.openStory,
          onOpen: onOpenStoryPage
            ? () => onOpenStoryPage(state.storyId ?? command.storyId ?? undefined)
            : undefined,
          body: (
            <>
              <p className="chat-agent-prompt" dir="auto">
                {command.storyName}
              </p>
              <div className="chat-agent-meta">
                <span className="chat-agent-chip">
                  {command.targetCount} {copy.sceneUnit}
                </span>
                <span className="chat-agent-chip">{command.aspectRatio}</span>
                {command.startGeneration && (
                  <span className="chat-agent-chip is-highlight">
                    <Sparkles size={11} aria-hidden="true" />
                    {copy.genStarted}
                  </span>
                )}
              </div>
              {command.characterTraits.length > 0 && (
                <div className="chat-agent-traits">
                  {command.characterTraits.map((trait, idx) => (
                    <span className="chat-agent-trait" key={idx} dir="auto">
                      {trait}
                    </span>
                  ))}
                </div>
              )}
            </>
          ),
        };
      case "code_workspace_task":
        return {
          icon: <Code2 size={16} aria-hidden="true" />,
          label: copy.codeAgent,
          openLabel: copy.openCode,
          onOpen: onOpenCodePage,
          body: (
            <p className="chat-agent-prompt" dir="auto">
              {command.prompt}
            </p>
          ),
        };
      case "student_study_assist":
        return {
          icon: <GraduationCap size={16} aria-hidden="true" />,
          label: copy.studentsAgent,
          openLabel: copy.openStudents,
          onOpen: onOpenStudentsPage,
          body: (
            <>
              <p className="chat-agent-prompt" dir="auto">
                {command.topic}
              </p>
              <div className="chat-agent-meta">
                <span className="chat-agent-chip">{command.subject}</span>
                <span className="chat-agent-chip">{command.goal}</span>
              </div>
            </>
          ),
        };
      case "provider_recommend":
        return {
          icon: <Cpu size={16} aria-hidden="true" />,
          label: copy.providerAgent,
          openLabel: copy.openProvider,
          onOpen: onOpenProviderCenter
            ? () => onOpenProviderCenter(state.providerId)
            : undefined,
          body: (
            <div className="chat-agent-meta">
              <span className="chat-agent-chip">{command.task}</span>
              <span className="chat-agent-chip">{command.priority}</span>
            </div>
          ),
        };
    }
  })();

  const statusText =
    status === "running"
      ? state.stageLabel || copy.running
      : status === "done"
        ? copy.done
        : copy.failed;

  const hasRetryMissing =
    Boolean(onRetryMissing) &&
    Boolean(state.storyId) &&
    Array.isArray(state.failedSceneNumbers) &&
    state.failedSceneNumbers.length > 0 &&
    status !== "running";

  return (
    <div
      className={`chat-agent-card is-${status}`}
      data-testid={`chat-agent-card-${command.type}`}
    >
      <div className="chat-agent-card-head">
        <span className="chat-agent-card-icon">{meta.icon}</span>
        <div className="chat-agent-card-titles">
          <strong>{meta.label}</strong>
          <span className={`chat-agent-status is-${status}`}>
            {status === "running" && (
              <LoaderCircle className="loading-spinner" size={12} aria-hidden="true" />
            )}
            {status === "done" && <Check size={12} aria-hidden="true" />}
            {status === "error" && <AlertCircle size={12} aria-hidden="true" />}
            <span>{statusText}</span>
          </span>
        </div>
      </div>

      <div className="chat-agent-card-body">
        {meta.body}
        {state.resultSummary && (
          <p
            style={{
              margin: "6px 0 0",
              fontSize: 12,
              lineHeight: 1.45,
              color: "var(--chat-muted, var(--app-secondary))",
            }}
            dir="auto"
          >
            {state.resultSummary}
          </p>
        )}
      </div>

      {status === "error" && state.errorMessage && (
        <p className="chat-agent-error" dir="auto">
          {state.errorMessage}
        </p>
      )}

      {(meta.onOpen || hasRetryMissing) && (
        <div
          className="chat-agent-card-footer"
          style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
        >
          {meta.onOpen && (
            <button
              type="button"
              className="chat-agent-open-btn"
              onClick={meta.onOpen}
              data-testid={`button-agent-open-${command.type}`}
            >
              <span>{meta.openLabel}</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </button>
          )}
          {hasRetryMissing && state.storyId && (
            <button
              type="button"
              className="chat-agent-open-btn"
              onClick={() => onRetryMissing?.(state.storyId!)}
              data-testid="button-agent-retry-missing"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>
                {copy.retryMissing} ({state.failedSceneNumbers!.length})
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}