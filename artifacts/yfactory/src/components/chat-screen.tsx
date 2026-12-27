import {
  lazy,
  memo,
  startTransition,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent as ReactClipboardEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Play,
  AudioLines,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Brain,
  Camera,
  Check,
  CheckCircle2,
  ExternalLink,
  Link2,
  XCircle,
  ChevronDown,
  Clapperboard,
  ClipboardPaste,
  Clock,
  Code2,
  Copy,
  Download,
  Eye,
  FileAudio,
  FileCode2,
  ChevronRight,
  FileText,
  Globe,
  FolderOpen,
  Lightbulb,
  Terminal,
  Wrench,
  FileVideo,
  Video,
  Folder,
  FolderKanban,
  FolderPlus,
  History,
  Image,
  Layers,
  ListChecks,
  LoaderCircle,
  Menu,
  MessageSquare,
  LayoutGrid,
  Mic,
  MicOff,
  MoreVertical,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Printer,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  SquarePen,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from "lucide-react";
import "./chat-screen.css";
import { useAuth } from "@/auth/AuthProvider";
import ChatAgentCard, {
  type ChatAgentCardState,
} from "@/components/chat-agent-card";
import ChatMarkdown from "@/components/chat-markdown";
import {
  normalizeCodeVideoFences,
  type CodeVideoClipDescriptor,
  type CodeVideoMediaAsset,
} from "@/lib/codeVideo";
import { VideoEditStudioModal } from "@/components/videoEdit";
import {
  buildAutoMemorySystemPrompt,
  buildMemoryContextForPrompt,
  deleteMemory,
  executeLocalMemoryTool,
  extractAndExecuteFallbackMemoryOps,
  getAutoLearnMemoryEnabled,
  getAutoMemoryEnabled,
  isLocalMemoryTool,
  LOCAL_MEMORY_TOOLS,
  markCheckpointStatus,
  restoreMemoryRecord,
  saveCheckpoint,
  type MemoryToolEvent,
} from "@/lib/memory";
import {
  isModelToolsUnsupported,
  type UnifiedToolDefinition,
} from "@/lib/ai/toolProtocol";
import {
  callRemoteMcpTool,
  listAllEnabledMcpTools,
  toRemoteMcpConfig,
} from "@/lib/mcp/remoteMcpClient";
import {
  hasRichMcpMedia,
  isGoogleFlowServer,
  parseMcpMediaResult,
  type NormalizedMcpMediaOutput,
} from "@/lib/mcp/googleFlowAdapter";
import { resolveMcpServerSecrets } from "@/lib/mcp/mcpVaultSecrets";
import {
  buildConnectedAgentTeamPrompt,
  formatAgentMcpActivityLabel,
  isAiAgentMcpServer,
} from "@/lib/mcp/agentMcpBridge";
import McpMediaPreview from "@/components/mcp/mcp-media-preview";
import {
  buildFaviconUrl,
  buildResearchMemoryBackgroundContext,
  buildTurnSources,
  buildYSearchSystemPrompt,
  downloadResearchReportMarkdown,
  executeYSearchTool,
  extractCleanSearchQuery,
  extractFollowUpsAndCleanText,
  formatActivitySummaryHeadline,
  formatYSearchFallbackContext,
  formatYSearchZeroSourcesWarning,
  isYSearchTool,
  loadYSearchPreferences,
  normalizeStoredSources,
  openPrintableResearchReport,
  runMultiSourceSearch,
  sanitizeExternalUrl,
  saveConversationResearchMemory,
  YSEARCH_TOOLS,
  type PriorCachedPage,
  type TurnActivitySearchResult,
  type TurnActivityStep,
  type TurnSource,
  type YSearchComposerMode,
  type YSearchResponse,
  type YSearchResult,
} from "@/lib/ysearch";
import {
  buildMiniAppsSystemPrompt,
  createMiniApp,
  executeLocalMiniAppTool,
  extractHtmlTitle,
  getMiniApp,
  isLocalMiniAppTool,
  listMiniApps,
  LOCAL_MINIAPP_TOOLS,
  type MiniAppRecord,
  type MiniAppToolEvent,
} from "@/lib/miniapps";
const MiniAppsShelf = lazy(() =>
  import("@/components/miniapps").then((m) => ({ default: m.MiniAppsShelf })),
);
const MiniAppRunnerModal = lazy(() =>
  import("@/components/miniapps").then((m) => ({ default: m.MiniAppRunnerModal })),
);
import {
  createVoiceNote,
  formatNoteContextForChat,
  listVoiceNotes,
  searchVoiceNotes,
  type VoiceNoteRecord,
} from "@/lib/notes";
const VoiceNotesStudio = lazy(() =>
  import("@/components/notes").then((m) => ({ default: m.VoiceNotesStudio })),
);
import {
  createBlankScene,
  createDraftProject,
  listYMotionProjects,
  saveYMotionProject,
} from "@/lib/ymotion";
import {
  NATIVE_AGENT_TOOL_DEFINITIONS,
  buildMobileYFactoryAgentSystemPrompt,
  executeNativeAgentTool,
  isNativeAgentTool,
  type AgentActionCard,
  type NativeAgentToolHandlers,
} from "@/lib/agent/nativeAgentTools";
import {
  TimelineAccumulator,
  deserializeTimelineSteps,
  serializeTimelineSteps,
  type TimelineStep,
} from "@/lib/streaming/timelineNormalizer";
import {
  canonicalModelId,
  inferChatCapabilityBadges,
  isChatCompatibleModelId,
} from "@/lib/providers/modelFilter";
import {
  readChatComposerToggles,
  readSelectedChatModelKey,
  writeChatComposerToggles,
  writeConversationScrollPosition,
  writeLastActiveConversationId,
  writeSelectedChatModelKey,
} from "@/lib/appPreferences";
import { updateMiniApp } from "@/lib/miniapps";
import type { StoredAgentActionCard } from "@/lib/chatApi";
const YMotionStudio = lazy(() =>
  import("@/components/ymotion").then((m) => ({ default: m.YMotionStudio })),
);
import {
  buildAttachedMediaMetadataContext,
  buildProjectFromAiEditPlan,
  extractCodeVideoSpecsFromMessages,
  inspectLocalMediaFile,
  toChatVideoEditSources,
  type AiVideoEditPlan,
  type InspectedMediaMetadata,
  type VideoEditProject,
  type VideoEditStudioSeed,
} from "@/lib/videoEdit";
import { formatDirectTransportDiagnostics } from "@/lib/directAiTransport";
import ChatAttachmentPreview, {
  type PreviewableAttachment,
} from "@/components/chat-attachment-preview";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import ActivitySummarySheet from "@/components/chat/ActivitySummarySheet";
import SourceActionSheet, { SourceFavicon } from "@/components/chat/SourceActionSheet";
import SourcesListSheet from "@/components/chat/SourcesListSheet";
import { BrokenRingLoader, OrbitPairLoader } from "@/components/ui/ActivityLoaders";
import ChatNavDrawer, { type ChatNavView } from "@/components/chat-nav-drawer";
import { resolveUserPhotoUrl } from "@/components/user-avatar";
const ProjectsWorkspace = lazy(() => import("@/components/projects-workspace"));
import ProjectPickerSheet from "@/components/project-picker-sheet";
import {
  buildProjectSystemContext,
  createProject as createProjectRecord,
  deleteProject as deleteProjectRecord,
  listProjects,
  readLocalProjects,
  updateProject as updateProjectRecord,
  type ProjectRecord,
} from "@/lib/projectsStore";
import { useModalHistory } from "@/hooks/use-modal-history";
import { useBackEntry } from "@/hooks/use-back-entry";
import { BACK_PRIORITY } from "@/lib/platform/backStack";
import PastedContentModal from "@/components/pasted-content-modal";
const ChatVoiceOverlay = lazy(() => import("@/components/chat-voice-overlay"));
import {
  createAndPersistChatFile,
  triggerFileDownload,
} from "@/lib/chatFileCreator";
import { consumeSharedTargetPayload } from "@/lib/shareTarget";
import ChatStoryPicker from "@/components/chat-story-picker";
const AgentTaskDrawer = lazy(() => import("@/components/agent-task-drawer"));
const InAppCameraModal = lazy(() => import("@/components/in-app-camera-modal"));
const ConnectorsHubModal = lazy(() => import("@/components/connectors-hub-modal"));
import { callMcpServerToolApi } from "@/lib/mcpApi";
import {
  buildMcpChatSystemContext,
  buildServerCustomHeaders,
  extractMcpCallFromText,
  getServerById,
  readMcpStore,
  shouldRequireMcpToolApproval,
  useMcpConnectors,
  type ParsedMcpCallRequest,
} from "@/lib/mcpStore";
import {
  buildSkillsSystemDirective,
  type SkillScope,
} from "@/lib/skillsStore";
import { sendYFactoryNotification } from "@/lib/yfactoryNotifications";
import {
  cancelAgentTaskApi,
  clearFinishedAgentTasksApi,
  createClientAgentTask,
  deleteAgentTaskApi,
  executeServerAgentToolApi,
  fetchAgentTasks,
  patchClientAgentTask,
  retryAgentTaskApi,
  type AgentSectionTarget,
  type AgentTaskItem,
} from "@/lib/agentTasksApi";
import {
  buildCodeVideoSpecFromAssets,
  buildVideoEditPlanFromAssets,
  createAndImportStory,
  generateImagesBatch,
  generateStoryImages,
  getStory,
  initFirestoreStoryAssetBridge,
  listStories,
  registerStoryImagesForBridge,
  type MediaPipelineProgressEvent,
} from "@/lib/agent";
import {
  buildCodeVideoActiveOverridePrompt,
  buildCombinedVideoToolsDisambiguationPrompt,
  buildPermissionAwareSystemPrompt,
  buildVideoEditActiveOverridePrompt,
  DEFAULT_CHAT_PERMISSIONS,
  extractAgentCommand,
  extractAiFileCreationRequests,
  isCommandPermitted,
  modelSupportsVideoInput,
  readChatAutoNavigate,
  resolveEffectivePermissions,
  type ChatAgentCommand,
  type ChatAgentRunResult,
  type ChatPermissionKey,
  type ChatPermissions,
  type EffectiveChatPermissions,
  type ImageAgentCommand,
  type StoryAgentCommand,
} from "@/lib/chatAgent";
import {
  ChatApiError,
  ChatStreamAbortedError,
  createChatConversation,
  deleteChatConversation,
  getCachedChatConversation,
  getChatConversation,
  listChatConversations,
  loadChatModelsWithVault,
  searchChatConversationsApi,
  streamChatCompletion,
  sendChatCompletion,
  streamChatCompletionDetailed,
  updateChatConversation,
  type ChatConversationSearchResult,
  type ChatConversationSummary,
  type ChatFailureCode,
  type ChatImageAttachment,
  type ChatMessageInput,
  type ChatModelOption,
  type StoredChatAttachmentMeta,
  type StoredChatFeedback,
  type StoredChatMessage,
  type StoredChatSource,
  type StoredGeneratedFileRef,
  type StoredGeneratedImageRef,
} from "@/lib/chatApi";
import {
  getSessionActiveConvId,
  loadPersistedSearchMode,
  savePersistedSearchMode,
  setSessionActiveConvId,
} from "@/lib/perfCache";
import {
  E2EE_VAULT_UPDATED_EVENT,
  getBrowserVaultStatus,
  type VaultStatusSnapshot,
} from "@/lib/e2eeBrowserVault";
import { CUSTOM_GATEWAYS_UPDATED_EVENT } from "@/lib/providers/customGateways";
import { MODELS_DISCOVERY_UPDATED_EVENT } from "@/lib/providers/modelDiscovery";
import { auth } from "@/lib/firebase";
import {
  SaveRecoveryKeySheet,
  UnlockVaultSheet,
  VaultLockedBanner,
} from "@/components/vault-recovery-sheets";
import {
  applyLiveStepEvent,
  extractRealSourcesFromText,
  isLegacyBoilerplateStep,
  isSafeExternalUrl,
  sanitizeConversationHistory,
  stripStreamingActionBlocks,
  summarizeExecutionSteps,
  type ChatProgressStep,
} from "@/lib/chatMessageUtils";
import type { BrowserVaultKeyMetadata } from "@/lib/e2eeBrowserVault";
import { getModelReadiness } from "@/lib/modelKeyResolver";
import {
  buildFullUserMessageForModel,
  createPastedContentItem,
  extractLargeInsertedPaste,
  formatPastedCardMeta,
  shouldConvertToPastedCard,
  type PastedContentItem,
} from "@/lib/pastedContent";
import {
  applyChatFontSize,
  CHAT_FONT_SIZE_CHANGE_EVENT,
  findPreferredSpeechVoice,
  isSpeechSynthesisSupported,
  readChatFontSize,
} from "@/lib/appPreferences";
import {
  buildFileContextSuffix,
  buildStorySystemPrompt,
  cancelServerUploadSession,
  detectAttachmentKind,
  formatFileSize,
  isVoiceInputSupported,
  makeAttachmentId,
  MAX_PENDING_ATTACHMENTS,
  processFileAttachment,
  processImageAttachment,
  resolveSpeechLocale,
  startVoiceRecognition,
  uploadChatAttachmentChunked,
  type PendingAttachment,
  type PendingAttachmentKind,
} from "@/lib/chatAttachments";
import {
  buildConversationPlainText,
  exportAsDocx,
  exportAsMarkdown,
  exportAsPdf,
  resolveExportMessageText,
  type ExportMessageItem,
} from "@/lib/chatExport";

import { getChatUiStrings, type ChatUiStrings } from "@/lib/chatUiStrings";
import { isRtlLanguage } from "@/lib/languages";
import { loadVaultKeys, type VaultKey } from "@/lib/apiKeyVault";
import { SmoothStreamPacer } from "@/lib/streaming/smoothStreamPacer";
import {
  subscribeToStoryImages,
  type StoryImageRecord,
  type StoryRecord,
} from "@/lib/stories";

type ChatScreenProps = {
  onBack: () => void;
  getIdToken?: () => Promise<string>;
  onOpenSettings?: () => void;
  onOpenSkills?: () => void;
  onOpenSecrets: () => void;
  onOpenModels: (key: Pick<VaultKey, "provider" | "id">) => void;
  onExecuteImageAgent?: (
    cmd: ImageAgentCommand,
    autoNavigate: boolean,
    chatMeta?: { chatId?: string; chatTitle?: string },
  ) => Promise<ChatAgentRunResult>;
  onExecuteStoryAgent?: (
    cmd: StoryAgentCommand,
    autoNavigate: boolean,
  ) => Promise<ChatAgentRunResult>;
  onOpenImagePage?: (imageId?: string) => void;
  onOpenStoryPage?: (storyId?: string) => void;
  onOpenCodePage?: () => void;
  onOpenStudentsPage?: () => void;
  onOpenProviderCenter?: (providerId?: string) => void;
  onOpenConnectors?: () => void;
  hasNoActiveProvider?: boolean;
  initialPromptSeed?: { id: string; text: string } | null;
  onConsumePromptSeed?: () => void;
};

type ChatToolExecutionChip = {
  id: string;
  serverName: string;
  toolName: string;
  status: "running" | "done" | "error";
  outputPreview?: string;
  mediaOutput?: NormalizedMcpMediaOutput;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  modelName?: string;
  feedback?: StoredChatFeedback;
  bookmarked?: boolean;
  stopped?: boolean;
  attachments?: StoredChatAttachmentMeta[];
  pastedContents?: PastedContentItem[];
  previewImages?: string[];
  generatedImages?: StoredGeneratedImageRef[];
  generatedFiles?: StoredGeneratedFileRef[];
  actionCards?: StoredAgentActionCard[];
  sources?: StoredChatSource[];
  progressSteps?: ChatProgressStep[];
  activitySteps?: TurnActivityStep[];
  timelineStepsJson?: string;
  followUps?: string[];
  searchMode?: "off" | "web" | "deep";
  searchModeUsed?: "web" | "deep";
  isDeepResearch?: boolean;
  thinkingDurationMs?: number;
  agentAction?: ChatAgentCardState;
  memoryEvents?: MemoryToolEvent[];
  miniAppEvents?: MiniAppToolEvent[];
  toolExecutions?: ChatToolExecutionChip[];
  createdAt: number;
};

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type MenuAnchorRect = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

type FloatingMenuState =
  | { kind: "user"; messageId: string; top: number; left: number; anchorRect?: MenuAnchorRect }
  | { kind: "assistant"; messageId: string; top: number; left: number; anchorRect?: MenuAnchorRect }
  | { kind: "header"; top: number; left: number; anchorRect?: MenuAnchorRect }
  | { kind: "conv"; convId: string; top: number; left: number; anchorRect?: MenuAnchorRect }
  | null;

type ConfirmDeleteState =
  | { kind: "message"; messageId: string }
  | { kind: "conv"; convId: string; title: string }
  | null;

type TextModalState =
  | { kind: "rename"; convId: string; value: string }
  | { kind: "project"; convId: string; value: string }
  | null;

const MODEL_STORE_KEY = "yfactory.chat.selectedModel";
const MODEL_NAME_STORE_KEY = "yfactory.chat.selectedModelName";
const CONV_STORE_KEY = "yfactory.chat.activeConversationId";
const MAX_CTX = 40;

type MemoConversationRowProps = {
  conv: ChatConversationSummary;
  isActive: boolean;
  timeLabel: string;
  moreOptsLabel: string;
  onOpen: (convId: string) => void;
  onOpenMenu: (e: ReactMouseEvent<HTMLButtonElement>, convId: string) => void;
};

const MemoConversationRow = memo(function MemoConversationRow({
  conv,
  isActive,
  timeLabel,
  moreOptsLabel,
  onOpen,
  onOpenMenu,
}: MemoConversationRowProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      className={`chat-conv-row ${isActive ? "is-active" : ""}`}
      onClick={() => onOpen(conv.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(conv.id);
        }
      }}
    >
      <span className="chat-conv-icon" aria-hidden="true">
        <MessageSquare size={16} />
      </span>
      <div className="chat-conv-info">
        <strong dir="auto">{conv.title}</strong>
        {conv.projectName && (
          <span className="chat-conv-project">{conv.projectName}</span>
        )}
      </div>
      <span className="chat-conv-time">{timeLabel}</span>
      <button
        type="button"
        className="chat-conv-more"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onOpenMenu(e, conv.id);
        }}
        aria-label={moreOptsLabel}
      >
        <MoreVertical size={17} aria-hidden="true" />
      </button>
    </div>
  );
});

type MemoMessageRowProps = {
  msg: ChatMessage;
  isStreaming: boolean;
  isEditing: boolean;
  editText: string;
  isCopied: boolean;
  isSpeaking: boolean;
  sending: boolean;
  locale: string;
  genCacheSize: number;
  renderRef: MutableRefObject<
    (msg: ChatMessage, isStr: boolean, isEd: boolean) => ReactNode
  >;
};

const MemoMessageRow = memo(function MemoMessageRow({
  msg,
  isStreaming,
  isEditing,
  renderRef,
}: MemoMessageRowProps) {
  return <>{renderRef.current(msg, isStreaming, isEditing)}</>;
});

type ModelPickerItemProps = {
  entry: ChatModelOption;
  keyCount: number;
  selected: boolean;
  keysLabel: string;
  onSelect: (entry: ChatModelOption) => void;
};

const ModelPickerItem = memo(function ModelPickerItem({
  entry,
  keyCount,
  selected,
  keysLabel,
  onSelect,
}: ModelPickerItemProps) {
  const badges = useMemo(
    () => inferChatCapabilityBadges(entry.modelName),
    [entry.modelName],
  );
  return (
    <button
      type="button"
      className={`chat-model-option-row ${selected ? "is-selected" : ""}`}
      onClick={() => onSelect(entry)}
      role="radio"
      aria-checked={selected}
    >
      <span className="chat-model-option-main">
        <span className="chat-model-option-title-row">
          <span className="chat-model-option-name" dir="ltr">
            {entry.modelName}
          </span>
          {keyCount > 1 && (
            <span className="chat-model-keys-pill">{keysLabel}</span>
          )}
        </span>
        {badges.length > 0 && (
          <span className="chat-model-cap-row" dir="ltr">
            {badges.map((badge) => (
              <span
                key={badge}
                className={`chat-model-cap-tag is-${badge.toLowerCase()}`}
              >
                {badge}
              </span>
            ))}
          </span>
        )}
      </span>
      <span
        className={`chat-model-radio ${selected ? "is-selected" : ""}`}
        aria-hidden="true"
      >
        <span />
      </span>
    </button>
  );
});

function modelKey(entry: ChatModelOption): string {
  return `${entry.provider}:${entry.id}:${entry.modelName}`;
}

function makeMsgId(): string {
  return `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function collectConversationCodeVideoAssets(
  list: ChatMessage[],
  storyImages: StoryImageRecord[] = [],
): CodeVideoMediaAsset[] {
  const assets: CodeVideoMediaAsset[] = [];
  let attIdx = 0;
  let genIdx = 0;

  for (const msg of list) {
    if (msg.previewImages && msg.previewImages.length > 0) {
      for (const url of msg.previewImages) {
        if (!url) continue;
        assets.push({
          id: `attachment:${attIdx}`,
          url,
          source: "attachment",
        });
        attIdx += 1;
      }
    }
    if (msg.generatedImages && msg.generatedImages.length > 0) {
      for (const img of msg.generatedImages) {
        if (!img.url) continue;
        assets.push({
          id: `generated:${genIdx}`,
          url: img.url,
          label: img.provider,
          source: "generated",
        });
        genIdx += 1;
      }
    }
  }

  if (storyImages.length > 0) {
    let storyIdx = 0;
    for (const scene of storyImages) {
      const url = scene.imageUrl || scene.url;
      if (!url) continue;
      assets.push({
        id: `story:${storyIdx}`,
        url,
        label: `Scene ${(scene.sequence ?? scene.index ?? storyIdx) + 1}`,
        source: "story",
      });
      storyIdx += 1;
    }
  }

  return assets;
}

function collectConversationInspectedMedia(
  list: ChatMessage[],
  storyImages: StoryImageRecord[] = [],
): InspectedMediaMetadata[] {
  const items: InspectedMediaMetadata[] = [];
  let videoIdx = 0;
  let attImgIdx = 0;
  let genImgIdx = 0;

  for (const msg of list) {
    if (msg.attachments && msg.attachments.length > 0) {
      let previewCursor = 0;
      for (const att of msg.attachments) {
        if (att.kind === "video") {
          items.push({
            refId: `video:${videoIdx}`,
            kind: "video",
            name: att.name || `Video ${videoIdx + 1}`,
            url: att.url,
            durationSec: att.mediaMeta?.durationSec,
            width: att.mediaMeta?.width,
            height: att.mediaMeta?.height,
            aspectRatio: att.mediaMeta?.aspectRatio,
            hasAudio: att.mediaMeta?.hasAudio,
          });
          videoIdx += 1;
        } else if (att.kind === "image") {
          const url = att.url || msg.previewImages?.[previewCursor];
          previewCursor += 1;
          items.push({
            refId: `attachment:${attImgIdx}`,
            kind: "image",
            name: att.name || `Image ${attImgIdx + 1}`,
            url,
            width: att.mediaMeta?.width,
            height: att.mediaMeta?.height,
            aspectRatio: att.mediaMeta?.aspectRatio,
          });
          attImgIdx += 1;
        }
      }
    } else if (msg.previewImages && msg.previewImages.length > 0) {
      for (const url of msg.previewImages) {
        if (!url) continue;
        items.push({
          refId: `attachment:${attImgIdx}`,
          kind: "image",
          name: `Image ${attImgIdx + 1}`,
          url,
        });
        attImgIdx += 1;
      }
    }

    if (msg.generatedImages && msg.generatedImages.length > 0) {
      for (const img of msg.generatedImages) {
        if (!img.url) continue;
        items.push({
          refId: `generated:${genImgIdx}`,
          kind: "image",
          name: img.provider ? `Generated (${img.provider})` : `Generated ${genImgIdx + 1}`,
          url: img.url,
        });
        genImgIdx += 1;
      }
    }
  }

  const codeVideos = extractCodeVideoSpecsFromMessages(list);
  for (const cv of codeVideos) {
    items.push({
      refId: cv.refId,
      kind: "code-video",
      name: cv.title,
      durationSec: cv.totalDurationSec,
      aspectRatio: cv.spec.aspectRatio,
      codeVideoSpec: cv.spec,
      sceneSummary: cv.sceneSummary,
    });
  }

  if (storyImages.length > 0) {
    let storyIdx = 0;
    for (const scene of storyImages) {
      const url = scene.imageUrl || scene.url;
      if (!url) continue;
      items.push({
        refId: `story:${storyIdx}`,
        kind: "image",
        name: `Scene ${(scene.sequence ?? scene.index ?? storyIdx) + 1}`,
        url,
      });
      storyIdx += 1;
    }
  }

  return items;
}

function buildCtx(
  list: ChatMessage[],
  story: StoryRecord | null,
  permissions: ChatPermissions,
  lastImages?: ChatImageAttachment[],
  lastFileSuffix?: string,
  activeProject?: ProjectRecord | null,
  storyImages?: StoryImageRecord[],
): ChatMessageInput[] {
  const effective = resolveEffectivePermissions(permissions);
  const projectCtx = buildProjectSystemContext(activeProject ?? null);

  const rawTurns = list
    .map((m) => ({
      role: m.role,
      content:
        m.role === "user"
          ? buildFullUserMessageForModel(m.text, m.pastedContents)
          : m.text,
      progressSteps: m.progressSteps,
    }))
    .slice(-MAX_CTX * 2);

  const base: ChatMessageInput[] = sanitizeConversationHistory(rawTurns).slice(
    -MAX_CTX,
  );

  if (base.length > 0) {
    const last = base[base.length - 1]!;
    if (last.role === "user") {
      if (lastFileSuffix) {
        last.content = `${last.content}${lastFileSuffix}`;
      }
      const mergedImages = [
        ...(lastImages ?? []),
        ...projectCtx.referenceImages,
      ].slice(0, 4);
      if (mergedImages.length > 0) {
        last.images = mergedImages;
      }
    }
  }

  const activeStory = effective.canStories ? story : null;
  const baseSys = buildPermissionAwareSystemPrompt(permissions, activeStory);
  const storySuffix = activeStory ? buildStorySystemPrompt(activeStory) : "";

  let codeVideoMediaHint = "";
  let attachedMediaMetaBlock = "";
  if (effective.canCodeVideo || effective.canVideoEdit) {
    const assets = collectConversationCodeVideoAssets(list, storyImages);
    const totalCount = assets.length + (lastImages?.length ?? 0);
    if (totalCount > 0) {
      const refs = assets.slice(0, 12).map((a, idx) => `image:${idx} (${a.id})`);
      const targetBlocks = [
        effective.canCodeVideo ? "```yfactory-video" : "",
        effective.canVideoEdit ? "```yfactory-edit" : "",
      ]
        .filter(Boolean)
        .join(" / ");
      codeVideoMediaHint = `Available media assets for ${targetBlocks}: ${refs.join(", ")}. Reference them using "src" or "source": "image:0", "attachment:0", "generated:0", or "story:0".`;
    }
  }
  if (effective.canVideoEdit) {
    const inspected = collectConversationInspectedMedia(list, storyImages);
    attachedMediaMetaBlock = buildAttachedMediaMetadataContext(inspected);
  }

  const extraScopes: SkillScope[] = [];
  if (effective.canImage) extraScopes.push("image");
  if (effective.canStories) extraScopes.push("stories");
  const primaryScope: SkillScope = effective.fullAgent ? "all" : "chat";
  const directive = buildSkillsSystemDirective(primaryScope, extraScopes);
  const connCtx = effective.canConnectors ? buildMcpChatSystemContext() : "";
  const agentTeamCtx = effective.canConnectors
    ? buildConnectedAgentTeamPrompt(readMcpStore().servers)
    : "";

  const trailingBlocks = [
    projectCtx.systemBlock,
    storySuffix,
    directive,
    connCtx,
    agentTeamCtx,
  ].filter(Boolean);

  const systemContent = [
    baseSys,
    ...trailingBlocks,
    codeVideoMediaHint,
    attachedMediaMetaBlock,
    effective.canVideoEdit && trailingBlocks.length > 0
      ? buildVideoEditActiveOverridePrompt()
      : "",
    effective.canCodeVideo && trailingBlocks.length > 0
      ? buildCodeVideoActiveOverridePrompt()
      : "",
    effective.canVideoEdit && effective.canCodeVideo && trailingBlocks.length > 0
      ? buildCombinedVideoToolsDisambiguationPrompt()
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return [{ role: "system", content: systemContent }, ...base];
}

function speechLang(text: string, fallback: string): string {
  return resolveSpeechLocale(fallback, text);
}

function relTime(ts: number, ui: ChatUiStrings): string {
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return ui.justNow;
  const min = Math.floor(sec / 60);
  if (min < 60) return ui.minsAgo(min);
  const hr = Math.floor(min / 60);
  if (hr < 24) return ui.hrsAgo(hr);
  return ui.daysAgo(Math.floor(hr / 24));
}

function clampMenuToViewport(
  anchor: MenuAnchorRect,
  w: number,
  h: number,
  rtl: boolean,
): { top: number; left: number } {
  const margin = 10;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const prefLeft = rtl ? anchor.left : anchor.right - w;
  const left = Math.max(margin, Math.min(prefLeft, Math.max(margin, vw - w - margin)));
  const fitsBelow = vh - anchor.bottom >= h + 12;
  const rawTop = fitsBelow ? anchor.bottom + 6 : anchor.top - h - 6;
  const top = Math.max(margin, Math.min(rawTop, Math.max(margin, vh - h - margin)));
  return { top, left };
}

function calcMenuPos(
  el: HTMLElement,
  w: number,
  h: number,
  rtl: boolean,
): { top: number; left: number; anchorRect: MenuAnchorRect } {
  const r = el.getBoundingClientRect();
  const anchorRect: MenuAnchorRect = {
    top: r.top,
    bottom: r.bottom,
    left: r.left,
    right: r.right,
  };
  const { top, left } = clampMenuToViewport(anchorRect, w, h, rtl);
  return { top, left, anchorRect };
}

function toStored(list: ChatMessage[]): StoredChatMessage[] {
  return list.map((m) => ({
    id: m.id,
    role: m.role,
    text: m.text,
    ...(m.modelName ? { modelName: m.modelName } : {}),
    feedback: m.feedback ?? null,
    ...(m.bookmarked ? { bookmarked: true } : {}),
    ...(m.stopped ? { stopped: true } : {}),
    ...(m.attachments && m.attachments.length > 0
      ? { attachments: m.attachments }
      : {}),
    ...(m.pastedContents && m.pastedContents.length > 0
      ? { pastedContents: m.pastedContents }
      : {}),
    ...(m.generatedImages && m.generatedImages.length > 0
      ? {
          generatedImages: m.generatedImages.filter(
            (g) => g.url.startsWith("https://") || g.url.startsWith("/api/"),
          ),
        }
      : {}),
    ...(m.generatedFiles && m.generatedFiles.length > 0
      ? { generatedFiles: m.generatedFiles }
      : {}),
    ...(m.actionCards && m.actionCards.length > 0
      ? { actionCards: m.actionCards }
      : {}),
    ...(m.sources && m.sources.length > 0 ? { sources: m.sources } : {}),
    ...(m.followUps && m.followUps.length > 0 ? { followUps: m.followUps.slice(0, 3) } : {}),
    ...(m.searchMode ? { searchMode: m.searchMode } : m.searchModeUsed ? { searchMode: m.searchModeUsed } : {}),
    ...(m.searchModeUsed ? { searchModeUsed: m.searchModeUsed } : {}),
    ...(typeof m.isDeepResearch === "boolean"
      ? { isDeepResearch: m.isDeepResearch }
      : m.searchModeUsed === "deep" || m.searchMode === "deep"
        ? { isDeepResearch: true }
        : {}),
    ...(m.progressSteps && m.progressSteps.length > 0
      ? { progressSteps: m.progressSteps }
      : {}),
    ...(m.activitySteps && m.activitySteps.length > 0
      ? { activitySteps: m.activitySteps }
      : {}),
    ...(m.timelineStepsJson ? { timelineStepsJson: m.timelineStepsJson } : {}),
    ...(typeof m.thinkingDurationMs === "number" && Number.isFinite(m.thinkingDurationMs)
      ? { thinkingDurationMs: m.thinkingDurationMs }
      : {}),
    createdAt: m.createdAt,
  }));
}

function sortConvs(
  items: ChatConversationSummary[],
): ChatConversationSummary[] {
  return [...items].sort((a, b) =>
    a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : b.updatedAt - a.updatedAt,
  );
}

function attachmentErrLabel(code: string | undefined, ui: ChatUiStrings, isAr = false): string {
  if (code === "image_too_large" || code === "file_too_large") {
    return isAr ? "الحجم يتجاوز الحد المسموح (100 MB)" : "Exceeds 100 MB limit";
  }
  if (code === "unsafe_file_type") {
    return isAr ? "نوع ملف غير آمن وغير مسموح" : "Unsafe executable file blocked";
  }
  if (code === "unsupported_file_type") return ui.attUnsupported;
  if (code === "empty_file") return ui.attEmpty;
  if (code === "upload_session_expired") {
    return isAr ? "انتهت جلسة الرفع — أعد المحاولة" : "Upload expired — tap retry";
  }
  if (code === "network_error") {
    return isAr ? "انقطع الاتصال — أعد المحاولة" : "Network dropped — tap retry";
  }
  return ui.attReadErr;
}

function renderStepKindIcon(kind: ChatProgressStep["kind"], size = 16) {
  if (kind === "file") return <FileText size={size} aria-hidden="true" />;
  if (kind === "tool") return <Wrench size={size} aria-hidden="true" />;
  if (kind === "search") return <Search size={size} aria-hidden="true" />;
  if (kind === "build") return <Terminal size={size} aria-hidden="true" />;
  if (kind === "review") return <CheckCircle2 size={size} aria-hidden="true" />;
  return <Lightbulb size={size} aria-hidden="true" />;
}

function isActionStepKind(kind: ChatProgressStep["kind"]): boolean {
  return kind === "file" || kind === "build" || kind === "tool" || kind === "search";
}

function formatMinimalStepCount(count: number, locale: string): string {
  const safeCount = Math.max(1, Math.floor(count));
  const lower = (locale || "en").toLowerCase();
  if (lower.startsWith("ar")) {
    if (safeCount === 1) return "خطوة واحدة";
    if (safeCount === 2) return "خطوتان";
    if (safeCount <= 10) return `${safeCount} خطوات`;
    return `${safeCount} خطوة`;
  }
  if (lower.startsWith("fr")) {
    return safeCount === 1 ? "1 étape" : `${safeCount} étapes`;
  }
  return safeCount === 1 ? "1 step" : `${safeCount} steps`;
}

function formatThoughtDurationLabel(
  durationMs: number | undefined,
  totalSteps: number,
  locale: string,
): string {
  const lower = (locale || "en").toLowerCase();
  const hasDuration = typeof durationMs === "number" && Number.isFinite(durationMs) && durationMs > 0;
  const seconds = hasDuration ? Math.max(1, Math.round(durationMs / 1000)) : null;

  if (seconds !== null) {
    const base = lower.startsWith("ar")
      ? `فكّر لمدة ${seconds} ث`
      : lower.startsWith("fr")
        ? `Réflexion pendant ${seconds} s`
        : `Thought for ${seconds}s`;
    if (totalSteps > 1) {
      return `${base} · ${formatMinimalStepCount(totalSteps, locale)}`;
    }
    return base;
  }

  return formatMinimalStepCount(totalSteps, locale);
}

let didInitialColdBoot = false;

export default function ChatScreen({
  onBack,
  getIdToken,
  onOpenSettings,
  onOpenSkills,
  onOpenSecrets,
  onOpenModels,
  onExecuteImageAgent,
  onExecuteStoryAgent,
  onOpenImagePage,
  onOpenStoryPage,
  onOpenCodePage,
  onOpenStudentsPage,
  onOpenProviderCenter,
  onOpenConnectors,
  hasNoActiveProvider = false,
  initialPromptSeed,
  onConsumePromptSeed,
}: ChatScreenProps) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const isRtl = isRtlLanguage(locale);
  const ui = getChatUiStrings(locale);

  const [draft, setDraft] = useState("");
  const [cachedModelName, setCachedModelName] = useState<string>(() => {
    try {
      return window.localStorage.getItem(MODEL_NAME_STORE_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [clipboardBusy, setClipboardBusy] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [storyPickerOpen, setStoryPickerOpen] = useState(false);
  const [convsOpen, setConvsOpen] = useState(false);
  const [convSearch, setConvSearch] = useState("");
  const [searchResults, setSearchResults] = useState<ChatConversationSearchResult[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [sourcesSheet, setSourcesSheet] = useState<{
    messageId: string;
    sources: TurnSource[];
  } | null>(null);
  const [sourceActionSources, setSourceActionSources] = useState<TurnSource[] | null>(null);
  const [summarySheet, setSummarySheet] = useState<{
    messageId: string;
    title: string;
    steps: ChatProgressStep[];
    activitySteps?: TurnActivityStep[];
  } | null>(null);
  const [expandedSummaryStep, setExpandedSummaryStep] = useState<Record<string, boolean>>({});
  const [allFilesSheetOpen, setAllFilesSheetOpen] = useState(false);
  const [genFileCache, setGenFileCache] = useState<
    Record<string, { file: File; localUrl: string }>
  >({});
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkInputUrl, setLinkInputUrl] = useState("");
  const [linkInputErr, setLinkInputErr] = useState("");

  const [convs, setConvs] = useState<ChatConversationSummary[]>([]);
  const [convsBusy, setConvsBusy] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [convTitle, setConvTitle] = useState("");
  const [convPinned, setConvPinned] = useState(false);
  const [convProjectId, setConvProjectId] = useState<string | null>(null);
  const [convProject, setConvProject] = useState<string | null>(null);
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [chatView, setChatView] = useState<ChatNavView>("chat");
  const [activeMiniApp, setActiveMiniApp] = useState<MiniAppRecord | null>(null);
  const [editingMiniApp, setEditingMiniApp] = useState<MiniAppRecord | null>(null);
  const [miniAppsCount, setMiniAppsCount] = useState(0);
  const [miniAppsRefreshSeq, setMiniAppsRefreshSeq] = useState(0);
  const refreshMiniAppsCount = useCallback(async () => {
    try {
      const rows = await listMiniApps();
      setMiniAppsCount(rows.length);
    } catch {
      // ignore if IndexedDB is unavailable
    }
  }, []);
  useEffect(() => {
    void refreshMiniAppsCount();
  }, [refreshMiniAppsCount, miniAppsRefreshSeq]);
  const [notesCount, setNotesCount] = useState(0);
  const [notesRefreshSeq, setNotesRefreshSeq] = useState(0);
  const refreshNotesCount = useCallback(async () => {
    try {
      const rows = await listVoiceNotes();
      setNotesCount(rows.length);
    } catch {
      // ignore if IndexedDB is unavailable
    }
  }, []);
  useEffect(() => {
    void refreshNotesCount();
  }, [refreshNotesCount, notesRefreshSeq]);
  const [ymotionCount, setYMotionCount] = useState(0);
  const [ymotionRefreshSeq, setYMotionRefreshSeq] = useState(0);
  const refreshYMotionCount = useCallback(async () => {
    try {
      const rows = await listYMotionProjects();
      setYMotionCount(rows.length);
    } catch {
      // ignore if IndexedDB is unavailable
    }
  }, []);
  useEffect(() => {
    void refreshYMotionCount();
  }, [refreshYMotionCount, ymotionRefreshSeq]);
  const [activeProjectHubId, setActiveProjectHubId] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>(() =>
    readLocalProjects(user?.uid),
  );
  const [projectPickerTarget, setProjectPickerTarget] = useState<{
    convId: string | null;
    currentProjectId: string | null;
  } | null>(null);
  const convProjectIdRef = useRef<string | null>(null);
  convProjectIdRef.current = convProjectId;
  const convProjectRef = useRef<string | null>(null);
  convProjectRef.current = convProject;
  const edgeSwipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
  } | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [models, setModels] = useState<ChatModelOption[]>([]);
  const [vaultKeys, setVaultKeys] = useState<BrowserVaultKeyMetadata[]>([]);
  const [readinessTick, setReadinessTick] = useState(0);
  const [selModelKey, setSelModelKey] = useState(() => readSelectedChatModelKey() ?? "");
  const [modelPickerSearch, setModelPickerSearch] = useState("");
  const [modelPickerProvider, setModelPickerProvider] = useState<string>("all");
  const deferredModelPickerSearch = useDeferredValue(modelPickerSearch);
  const [setupKey, setSetupKey] = useState<
    Pick<VaultKey, "provider" | "id"> | null
  >(null);
  const [modelsBusy, setModelsBusy] = useState(true);
  const [sending, setSending] = useState(false);
  const [streamId, setStreamId] = useState<string | null>(null);
  const [failCode, setFailCode] = useState<ChatFailureCode | "">("");
  const [customErr, setCustomErr] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakId, setSpeakId] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [showDown, setShowDown] = useState(false);

  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [pastedCards, setPastedCards] = useState<PastedContentItem[]>([]);
  const [previewPastedItem, setPreviewPastedItem] = useState<PastedContentItem | null>(null);
  const [voiceOverlayOpen, setVoiceOverlayOpen] = useState(false);
  const lastPasteHandledAtRef = useRef<number>(0);

  const [attachedStory, setAttachedStory] = useState<StoryRecord | null>(null);
  const [attachedStoryImages, setAttachedStoryImages] = useState<StoryImageRecord[]>([]);
  useEffect(() => {
    initFirestoreStoryAssetBridge();
  }, []);

  useEffect(() => {
    if (!user?.uid || !attachedStory?.id) {
      setAttachedStoryImages([]);
      return;
    }
    return subscribeToStoryImages(
      user.uid,
      attachedStory.id,
      (imgs) => {
        setAttachedStoryImages(imgs);
        registerStoryImagesForBridge(attachedStory.id, imgs, attachedStory.storyName);
      },
      () => setAttachedStoryImages([]),
    );
  }, [user?.uid, attachedStory?.id, attachedStory?.storyName]);
  const conversationCodeVideoAssets = useMemo(
    () => collectConversationCodeVideoAssets(messages, attachedStoryImages),
    [messages, attachedStoryImages],
  );
  const conversationVideoEditSources = useMemo(
    () =>
      toChatVideoEditSources(
        collectConversationInspectedMedia(messages, attachedStoryImages),
      ),
    [messages, attachedStoryImages],
  );
  const [videoEditStudioOpen, setVideoEditStudioOpen] = useState(false);
  const [videoEditStudioSeed, setVideoEditStudioSeed] =
    useState<VideoEditStudioSeed | null>(null);

  const handleSendCodeVideoToEdit = useCallback(
    (clip: CodeVideoClipDescriptor) => {
      setVideoEditStudioSeed({
        title: clip.title,
        aspectRatio: clip.aspectRatio,
        codeVideoClip: clip,
        codeVideoMediaAssets: conversationCodeVideoAssets,
      });
      setVideoEditStudioOpen(true);
    },
    [conversationCodeVideoAssets],
  );

  const handleOpenVideoEditPlan = useCallback(
    (plan: AiVideoEditPlan, prebuiltProject?: VideoEditProject) => {
      const initialProject =
        prebuiltProject ??
        buildProjectFromAiEditPlan(
          plan,
          conversationCodeVideoAssets,
          conversationVideoEditSources,
        );
      setVideoEditStudioSeed({ initialProject });
      setVideoEditStudioOpen(true);
    },
    [conversationCodeVideoAssets, conversationVideoEditSources],
  );
  const [permissions, setPermissions] = useState<ChatPermissions>(() => {
    const saved = readChatComposerToggles();
    return {
      ...DEFAULT_CHAT_PERMISSIONS,
      agent: saved.agentFullAccess,
      image: saved.canGenerateImages,
      stories: saved.canAccessStories,
      connectors: saved.canUseConnectors,
      videoEdit: false,
      codeVideo: false,
    };
  });
  const effectivePermissions = resolveEffectivePermissions(permissions);
  const togglePermission = useCallback((key: ChatPermissionKey) => {
    setPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);
  const imgGenMode = effectivePermissions.canImage;
  const storyAgentMode = effectivePermissions.canStories;
  const [agentTasks, setAgentTasks] = useState<AgentTaskItem[]>([]);
  const [tasksDrawerOpen, setTasksDrawerOpen] = useState(false);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [taskBusyId, setTaskBusyId] = useState<string | null>(null);

  const activeAgentTaskCount = agentTasks.filter(
    (t) => t.status === "queued" || t.status === "running",
  ).length;

  const refreshAgentTasks = useCallback(async () => {
    if (!getIdToken) return;
    setTasksLoading(true);
    try {
      const tok = await getIdToken();
      const list = await fetchAgentTasks(tok);
      setAgentTasks(list);
    } catch {
      // Keep last known tasks on transient error.
    } finally {
      setTasksLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void refreshAgentTasks();
  }, [refreshAgentTasks]);

  useEffect(() => {
    if (activeAgentTaskCount === 0 || !getIdToken) return;
    const timer = window.setInterval(() => {
      void refreshAgentTasks();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [activeAgentTaskCount, getIdToken, refreshAgentTasks]);

  const handleCancelAgentTask = async (taskId: string) => {
    if (!getIdToken) return;
    setTaskBusyId(taskId);
    try {
      const tok = await getIdToken();
      const up = await cancelAgentTaskApi(tok, taskId);
      setAgentTasks((prev) => prev.map((t) => (t.id === up.id ? up : t)));
    } finally {
      setTaskBusyId(null);
    }
  };

  const handleRetryAgentTask = async (task: AgentTaskItem) => {
    if (!getIdToken) return;
    setTaskBusyId(task.id);
    try {
      const tok = await getIdToken();
      await retryAgentTaskApi(tok, task.id);
      await refreshAgentTasks();
    } finally {
      setTaskBusyId(null);
    }
  };

  const handleDeleteAgentTask = async (taskId: string) => {
    if (!getIdToken) return;
    setTaskBusyId(taskId);
    try {
      const tok = await getIdToken();
      await deleteAgentTaskApi(tok, taskId);
      setAgentTasks((prev) => prev.filter((t) => t.id !== taskId));
    } finally {
      setTaskBusyId(null);
    }
  };

  const handleClearFinishedTasks = async () => {
    if (!getIdToken) return;
    setTasksLoading(true);
    try {
      const tok = await getIdToken();
      await clearFinishedAgentTasksApi(tok);
      await refreshAgentTasks();
    } finally {
      setTasksLoading(false);
    }
  };

  const handleOpenTaskSection = (
    section: AgentSectionTarget,
    ref?: AgentTaskItem["targetRef"],
  ) => {
    if (section === "image") onOpenImagePage?.();
    else if (section === "stories") onOpenStoryPage?.(ref?.storyId);
    else if (section === "code") onOpenCodePage?.();
    else if (section === "students") onOpenStudentsPage?.();
    else if (section === "provider_center") {
      if (onOpenProviderCenter) onOpenProviderCenter(ref?.providerId);
      else onOpenSecrets();
    }
  };
  const [listening, setListening] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] =
    useState<PreviewableAttachment | null>(null);

  const [menu, setMenu] = useState<FloatingMenuState>(null);
  const [lingerMenu, setLingerMenu] = useState<FloatingMenuState>(null);
  useEffect(() => {
    if (menu) {
      setLingerMenu(menu);
      return;
    }
    const timer = window.setTimeout(() => setLingerMenu(null), 180);
    return () => window.clearTimeout(timer);
  }, [menu]);
  // Popovers sit on top of the back stack (priority 50).
  useBackEntry(menu !== null, () => setMenu(null), {
    priority: BACK_PRIORITY.popover,
    kind: "popover",
  });
  const [delConfirm, setDelConfirm] = useState<ConfirmDeleteState>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [textModal, setTextModal] = useState<TextModalState>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [homeModal, setHomeModal] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const pacerRef = useRef<SmoothStreamPacer | null>(null);
  const stopVoiceRef = useRef<(() => void) | null>(null);
  const attCtrlRef = useRef(new Map<string, AbortController>());
  const installRef = useRef<BeforeInstallPromptEvent | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [cameraMode, setCameraMode] = useState<"photo" | "video" | null>(null);
  const [localConnectorsOpen, setLocalConnectorsOpen] = useState(false);
  const { connectedCount: connectedDevCount } = useMcpConnectors();
  const [pendingChatMcp, setPendingChatMcp] = useState<ParsedMcpCallRequest | null>(null);
  const [chatMcpBusy, setChatMcpBusy] = useState(false);
  const [pendingNativeMcpApproval, setPendingNativeMcpApproval] = useState<{
    serverName: string;
    toolName: string;
    arguments: Record<string, unknown>;
    isGoogleFlow: boolean;
  } | null>(null);
  const nativeMcpApprovalResolverRef = useRef<((approved: boolean) => void) | null>(null);
  const consumedSeedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!initialPromptSeed || !initialPromptSeed.text.trim()) return;
    if (consumedSeedIdRef.current === initialPromptSeed.id) return;
    consumedSeedIdRef.current = initialPromptSeed.id;
    setDraft(initialPromptSeed.text);
    onConsumePromptSeed?.();
    window.setTimeout(() => inputRef.current?.focus(), 80);
  }, [initialPromptSeed, onConsumePromptSeed]);

  const requestNativeMcpApproval = useCallback(
    (req: {
      serverName: string;
      toolName: string;
      arguments: Record<string, unknown>;
      isGoogleFlow: boolean;
    }): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        if (nativeMcpApprovalResolverRef.current) {
          nativeMcpApprovalResolverRef.current(false);
        }
        nativeMcpApprovalResolverRef.current = (approved: boolean) => {
          nativeMcpApprovalResolverRef.current = null;
          setPendingNativeMcpApproval(null);
          resolve(approved);
        };
        setPendingNativeMcpApproval(req);
      });
    },
    [],
  );

  const settleNativeMcpApproval = useCallback((approved: boolean) => {
    const resolver = nativeMcpApprovalResolverRef.current;
    if (resolver) {
      resolver(approved);
    } else {
      setPendingNativeMcpApproval(null);
    }
  }, []);
  const [expandedMemoryPillIds, setExpandedMemoryPillIds] = useState<Record<string, boolean>>({});
  const [expandedToolChipIds, setExpandedToolChipIds] = useState<Record<string, boolean>>({});
  const photoRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const threadRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<HTMLElement | null>(null);
  const autoScrollRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const programmaticScrollRef = useRef(false);
  const toastRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeConvId;
  const convSessionRef = useRef(0);
  const activeRunIdRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastRef.current) clearTimeout(toastRef.current);
    toastRef.current = setTimeout(() => {
      setToast("");
      toastRef.current = null;
    }, 1600);
  }, []);

  useEffect(() => {
    const onInstall = (e: Event) => {
      e.preventDefault();
      installRef.current = e as BeforeInstallPromptEvent;
    };
    window.addEventListener("beforeinstallprompt", onInstall);
    return () =>
      window.removeEventListener("beforeinstallprompt", onInstall);
  }, []);

  // Ensure live Chat Text Size setting and real Speech voices stay synced immediately
  useEffect(() => {
    applyChatFontSize(readChatFontSize());
    if (isSpeechSynthesisSupported()) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // ignore
      }
    }
    const onFontChange = () => applyChatFontSize(readChatFontSize());
    window.addEventListener(CHAT_FONT_SIZE_CHANGE_EVENT, onFontChange);
    return () => {
      window.removeEventListener(CHAT_FONT_SIZE_CHANGE_EVENT, onFontChange);
    };
  }, []);

  useEffect(() => () => {
    convSessionRef.current += 1;
    activeRunIdRef.current = null;
    pacerRef.current?.stop();
    pacerRef.current = null;
    abortRef.current?.abort();
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
    stopVoiceRef.current?.();
    attCtrlRef.current.forEach((ctrl) => ctrl.abort());
    attCtrlRef.current.clear();
    if (toastRef.current) clearTimeout(toastRef.current);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const refreshConvs = useCallback(async (tok?: string) => {
    if (!getIdToken && !tok) return [];
    setConvsBusy(true);
    try {
      const auth = tok ?? (await getIdToken!());
      const list = await listChatConversations(auth);
      setConvs(list);
      return list;
    } catch {
      return [];
    } finally {
      setConvsBusy(false);
    }
  }, [getIdToken]);

  const openConv = useCallback(
    async (
      convId: string,
      availModels: ChatModelOption[],
      tokOverride?: string,
    ) => {
      if (!getIdToken && !tokOverride) return;
      convSessionRef.current += 1;
      const openSession = convSessionRef.current;
      activeRunIdRef.current = null;
      pacerRef.current?.stop();
      pacerRef.current = null;
      abortRef.current?.abort();
      setSending(false);
      setStreamId(null);
      setSummarySheet(null);
      setExpandedSummaryStep({});
      setMenu(null);
      setEditId(null);
      setFailCode("");
      setCustomErr("");

      const applyConvDetail = (d: Awaited<ReturnType<typeof getChatConversation>>) => {
        setActiveConvId(d.id);
        activeIdRef.current = d.id;
        setSessionActiveConvId(d.id);
        setConvTitle(d.title);
        setConvPinned(d.pinned);
        setConvProjectId(d.projectId ?? null);
        setConvProject(d.projectName);
        setChatView("chat");
        setConvsOpen(false);
        setMessages(
          d.messages.map((m) => ({
            id: m.id,
            role: m.role,
            text: m.text,
            modelName: m.modelName,
            feedback: m.feedback ?? null,
            bookmarked: m.bookmarked === true,
            stopped: m.stopped,
            attachments: m.attachments,
            pastedContents: m.pastedContents,
            generatedImages: m.generatedImages,
            generatedFiles: m.generatedFiles,
            actionCards: m.actionCards,
            sources: m.sources,
            ...(m.followUps && m.followUps.length > 0 ? { followUps: m.followUps.slice(0, 3) } : {}),
            ...(m.searchMode ? { searchMode: m.searchMode } : m.searchModeUsed ? { searchMode: m.searchModeUsed } : {}),
            ...(m.searchModeUsed ? { searchModeUsed: m.searchModeUsed } : {}),
            ...(typeof m.isDeepResearch === "boolean"
              ? { isDeepResearch: m.isDeepResearch }
              : m.searchModeUsed === "deep" || m.searchMode === "deep"
                ? { isDeepResearch: true }
                : {}),
            progressSteps: m.progressSteps
              ? m.progressSteps.filter((s) => !isLegacyBoilerplateStep(s))
              : undefined,
            activitySteps:
              m.activitySteps && m.activitySteps.length > 0
                ? m.activitySteps
                : m.timelineStepsJson
                  ? deserializeTimelineSteps(m.timelineStepsJson).map((ts) => ({
                      id: ts.id,
                      type:
                        ts.kind === "thinking"
                          ? ("thinking" as const)
                          : ts.kind === "search"
                            ? ("web_search" as const)
                            : ts.kind === "file"
                              ? ("file_created" as const)
                              : ("tool_call" as const),
                      label: ts.title,
                      status: ts.status,
                      detail: [ts.inputSummary, ts.outputSummary].filter(Boolean).join("\n\n") || undefined,
                      timestamp: ts.timestamp,
                    }))
                  : undefined,
            timelineStepsJson: m.timelineStepsJson,
            thinkingDurationMs: m.thinkingDurationMs,
            createdAt: m.createdAt,
          })),
        );
        if (d.modelName) {
          const normProv = (d.modelProvider ?? "").trim().toLowerCase();
          const normName = d.modelName.trim().toLowerCase();
          const exactSk =
            d.modelProvider && d.modelKeyId
              ? `${d.modelProvider}:${d.modelKeyId}:${d.modelName}`
              : "";
          const exactMatch = exactSk
            ? availModels.find((x) => modelKey(x) === exactSk)
            : undefined;
          const sameProviderMatch =
            exactMatch ??
            (normProv
              ? availModels.find(
                  (x) =>
                    x.provider.trim().toLowerCase() === normProv &&
                    x.modelName.trim().toLowerCase() === normName &&
                    x.keyStatus === "ready",
                ) ??
                availModels.find(
                  (x) =>
                    x.provider.trim().toLowerCase() === normProv &&
                    x.modelName.trim().toLowerCase() === normName,
                )
              : undefined);
          const anyOwnerMatch =
            sameProviderMatch ??
            availModels.find(
              (x) =>
                x.modelName.trim().toLowerCase() === normName &&
                x.keyStatus === "ready",
            ) ??
            availModels.find((x) => x.modelName.trim().toLowerCase() === normName);
          if (anyOwnerMatch) {
            setSelModelKey(modelKey(anyOwnerMatch));
          }
        }
        writeLastActiveConversationId(d.id);
        try {
          window.localStorage.setItem(CONV_STORE_KEY, d.id);
        } catch {
          // ignore
        }
        setConvsOpen(false);
        autoScrollRef.current = true;
        requestAnimationFrame(() => {
          if (threadRef.current) {
            threadRef.current.scrollTop = threadRef.current.scrollHeight;
            setShowDown(false);
          }
        });
      };

      const cached = getCachedChatConversation(convId);
      const hasValidCache = Boolean(cached && cached.messages.length > 0);
      if (hasValidCache && cached) {
        applyConvDetail(cached);
        setSwitching(false);
      } else {
        setActiveConvId(convId);
        activeIdRef.current = convId;
        setSessionActiveConvId(convId);
        setChatView("chat");
        setConvsOpen(false);
        setSwitching(true);
      }

      try {
        const auth = tokOverride ?? (await getIdToken!());
        const d = await getChatConversation(auth, convId);
        if (convSessionRef.current !== openSession) return;
        applyConvDetail(d);
      } catch {
        if (!hasValidCache && convSessionRef.current === openSession) {
          showToast(ui.saveErr);
        }
      } finally {
        if (convSessionRef.current === openSession) {
          setSwitching(false);
        }
      }
    },
    [getIdToken, showToast, ui.saveErr],
  );
  const openConvRef = useRef(openConv);
  openConvRef.current = openConv;

  useEffect(() => {
    const onOpenChatConv = (event: Event) => {
      const detail = (event as CustomEvent<{ chatId?: string }>).detail;
      if (detail?.chatId) {
        void openConv(detail.chatId, modelsRef.current);
      }
    };
    window.addEventListener("yfactory:open-chat-conversation", onOpenChatConv);
    return () => {
      window.removeEventListener("yfactory:open-chat-conversation", onOpenChatConv);
    };
  }, [openConv]);

  const [vaultStatus, setVaultStatus] = useState<VaultStatusSnapshot | null>(null);
  const [ysearchMode, setYsearchMode] = useState<YSearchComposerMode>(() => {
    const savedToggles = readChatComposerToggles();
    if (savedToggles.searchMode === "web" || savedToggles.searchMode === "deep") {
      return savedToggles.searchMode;
    }
    const def = loadYSearchPreferences().defaultMode;
    const prefFallback: YSearchComposerMode =
      def === "deep" ? "deep" : def === "web" ? "web" : "off";
    return loadPersistedSearchMode(prefFallback);
  });
  const ysearchModeRef = useRef<YSearchComposerMode>(ysearchMode);
  useEffect(() => {
    ysearchModeRef.current = ysearchMode;
  }, [ysearchMode]);
  useEffect(() => {
    writeChatComposerToggles({
      agentFullAccess: permissions.agent,
      canGenerateImages: permissions.image,
      canAccessStories: permissions.stories,
      canUseConnectors: permissions.connectors,
      searchMode: ysearchMode,
    });
  }, [
    permissions.agent,
    permissions.image,
    permissions.stories,
    permissions.connectors,
    ysearchMode,
  ]);
  useEffect(() => {
    if (activeConvId) {
      setSessionActiveConvId(activeConvId);
      writeLastActiveConversationId(activeConvId);
    }
  }, [activeConvId]);
  const [expandedSourcesMsgIds, setExpandedSourcesMsgIds] = useState<Record<string, boolean>>({});
  const [unlockSheetOpen, setUnlockSheetOpen] = useState(false);
  const [saveSheetKey, setSaveSheetKey] = useState<string | null>(null);
  const vaultAccountIdentifier =
    auth?.currentUser?.email || auth?.currentUser?.uid || "yfactory-account";

  const refreshVaultReadiness = useCallback(async () => {
    if (!getIdToken) return;
    try {
      const tok = await getIdToken();
      const [{ models: nextModels, vaultKeys: nextVaultKeys }, nextVaultStatus] =
        await Promise.all([
          loadChatModelsWithVault(tok),
          getBrowserVaultStatus().catch(() => null),
        ]);
      setModels(nextModels);
      setVaultKeys(nextVaultKeys);
      if (nextVaultStatus) setVaultStatus(nextVaultStatus);
      setSelModelKey((cur) => {
        if (cur && nextModels.some((m) => modelKey(m) === cur)) {
          return cur;
        }
        const fallback =
          nextModels.find((x) => x.keyStatus === "ready") ??
          nextModels[0] ??
          null;
        return fallback ? modelKey(fallback) : "";
      });
      setReadinessTick((t) => t + 1);
    } catch {
      // keep existing snapshot on transient read failure
    }
  }, [getIdToken]);

  useEffect(() => {
    void getBrowserVaultStatus()
      .then((st) => setVaultStatus(st))
      .catch(() => undefined);
    const onVaultChange = () => {
      void refreshVaultReadiness();
    };
    window.addEventListener(E2EE_VAULT_UPDATED_EVENT, onVaultChange);
    window.addEventListener(CUSTOM_GATEWAYS_UPDATED_EVENT, onVaultChange);
    window.addEventListener(MODELS_DISCOVERY_UPDATED_EVENT, onVaultChange);
    return () => {
      window.removeEventListener(E2EE_VAULT_UPDATED_EVENT, onVaultChange);
      window.removeEventListener(CUSTOM_GATEWAYS_UPDATED_EVENT, onVaultChange);
      window.removeEventListener(MODELS_DISCOVERY_UPDATED_EVENT, onVaultChange);
    };
  }, [refreshVaultReadiness]);

  useEffect(() => {
    let active = true;
    void (async () => {
      setModelsBusy(true);
      try {
        if (!getIdToken) throw new ChatApiError("auth_failed");
        const tok = await getIdToken();
        const [modelBundle, savedConvs] = await Promise.all([
          loadChatModelsWithVault(tok),
          listChatConversations(tok).catch(
            () => [] as ChatConversationSummary[],
          ),
        ]);
        const nextModels = modelBundle.models;
        const nextVaultKeys = modelBundle.vaultKeys;
        const sk =
          nextModels.length === 0
            ? (await loadVaultKeys(tok)).find((k) =>
                Boolean(k.providerName),
              ) ?? null
            : null;
        if (!active) return;

        setModels(nextModels);
        setVaultKeys(nextVaultKeys);
        setConvs(savedConvs);

        let savedM = "";
        try {
          savedM = window.localStorage.getItem(MODEL_STORE_KEY) ?? "";
          if (!didInitialColdBoot) {
            didInitialColdBoot = true;
            if (!getSessionActiveConvId()) {
              // Cold app boot: open cleanly on a fresh New Chat; previous chats stay safe in History.
              window.localStorage.removeItem(CONV_STORE_KEY);
            }
          }
        } catch {
          savedM = "";
        }
        const matched = nextModels.find((x) => modelKey(x) === savedM);
        const chosen =
          matched ??
          nextModels.find((x) => x.keyStatus === "ready") ??
          nextModels[0];
        setSelModelKey(chosen ? modelKey(chosen) : "");
        if (chosen?.modelName) {
          setCachedModelName(chosen.modelName);
          try {
            window.localStorage.setItem(MODEL_NAME_STORE_KEY, chosen.modelName);
          } catch {
            // ignore
          }
        }
        setSetupKey(sk ? { provider: sk.provider, id: sk.id } : null);
        setFailCode("");
        const sessionConvId = getSessionActiveConvId();
        if (sessionConvId && active && activeIdRef.current !== sessionConvId) {
          void openConvRef.current(sessionConvId, nextModels, tok);
        }
      } catch (err) {
        if (active) {
          setModels([]);
          setVaultKeys([]);
          setSelModelKey("");
          setSetupKey(null);
          setFailCode(err instanceof ChatApiError ? err.code : "timeout");
        }
      } finally {
        if (active) setModelsBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [getIdToken]);

  // Lock --app-vh to visualViewport.height so the composer stays pinned above the mobile keyboard
  useEffect(() => {
    if (typeof window === "undefined") return;
    const root = document.documentElement;
    const syncViewportHeight = () => {
      const vv = window.visualViewport;
      const nextHeight = Math.round(vv ? vv.height : window.innerHeight);
      if (nextHeight > 120) {
        root.style.setProperty("--app-vh", `${nextHeight}px`);
      }
      const imeOpen = Boolean(vv && window.innerHeight - vv.height > 140);
      if (imeOpen) {
        root.dataset.imeOpen = "1";
      } else {
        delete root.dataset.imeOpen;
      }
      if (vv && vv.offsetTop > 0) {
        window.scrollTo(0, 0);
      }
    };
    syncViewportHeight();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", syncViewportHeight);
    vv?.addEventListener("scroll", syncViewportHeight);
    window.addEventListener("resize", syncViewportHeight);
    return () => {
      vv?.removeEventListener("resize", syncViewportHeight);
      vv?.removeEventListener("scroll", syncViewportHeight);
      window.removeEventListener("resize", syncViewportHeight);
      root.style.removeProperty("--app-vh");
      delete root.dataset.imeOpen;
    };
  }, []);

  // Sync projects from localStorage + Firestore
  useEffect(() => {
    let cancelled = false;
    setProjects(readLocalProjects(user?.uid));
    void listProjects(user?.uid).then((list) => {
      if (!cancelled) setProjects(list);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  const activeChatProject = useMemo(() => {
    if (convProjectId) {
      return projects.find((p) => p.id === convProjectId) ?? null;
    }
    if (convProject) {
      const needle = convProject.trim().toLocaleLowerCase();
      return projects.find((p) => p.name.trim().toLocaleLowerCase() === needle) ?? null;
    }
    return null;
  }, [projects, convProjectId, convProject]);

  // Sync non-sheet chat overlays with browser history for Android edge back-swipe
  useModalHistory(convsOpen, () => setConvsOpen(false));
  useModalHistory(chatView === "projects", () => {
    setActiveProjectHubId(null);
    setChatView("chat");
  });
  useModalHistory(chatView === "yapps", () => setChatView("chat"));
  useModalHistory(chatView === "ynotes", () => setChatView("chat"));
  useModalHistory(chatView === "ymotion", () => setChatView("chat"));
  useModalHistory(
    chatView === "projects" && activeProjectHubId !== null,
    () => setActiveProjectHubId(null),
  );
  useModalHistory(linkModalOpen, () => setLinkModalOpen(false));
  useModalHistory(Boolean(lightboxUrl), () => setLightboxUrl(null));
  useModalHistory(Boolean(previewAttachment), () => setPreviewAttachment(null));
  useModalHistory(Boolean(previewPastedItem), () => setPreviewPastedItem(null));
  useModalHistory(storyPickerOpen, () => setStoryPickerOpen(false));
  useModalHistory(voiceOverlayOpen, () => setVoiceOverlayOpen(false));
  useModalHistory(Boolean(textModal), () => setTextModal(null));
  useModalHistory(Boolean(delConfirm), () => setDelConfirm(null));

  const selModel = useMemo(
    () => models.find((x) => modelKey(x) === selModelKey),
    [models, selModelKey],
  );
  const selModelReadiness = useMemo(() => {
    void readinessTick;
    if (!selModel) return getModelReadiness(vaultKeys, null);
    return getModelReadiness(vaultKeys, {
      provider: selModel.provider,
      keyId: selModel.id,
      modelName: selModel.modelName,
    });
  }, [vaultKeys, selModel, readinessTick]);

  useEffect(() => {
    if (
      selModelReadiness.readiness !== "cooldown" ||
      !selModelReadiness.retryAfterSec
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      setReadinessTick((t) => t + 1);
    }, selModelReadiness.retryAfterSec * 1000 + 150);
    return () => window.clearTimeout(timer);
  }, [selModelReadiness.readiness, selModelReadiness.retryAfterSec]);

  const pickerProviders = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of models) {
      if (!isChatCompatibleModelId(entry.modelName)) continue;
      if (!map.has(entry.provider)) {
        map.set(entry.provider, entry.providerName || entry.provider);
      }
    }
    return [...map.entries()];
  }, [models]);

  const byProvider = useMemo(() => {
    const q = deferredModelPickerSearch.trim().toLowerCase();
    const providerMap = new Map<
      string,
      Map<string, { entry: ChatModelOption; keyCount: number }>
    >();
    for (const entry of models) {
      if (!isChatCompatibleModelId(entry.modelName)) continue;
      if (modelPickerProvider !== "all" && entry.provider !== modelPickerProvider) continue;
      if (q) {
        const matchModel = entry.modelName.toLowerCase().includes(q);
        const matchProvider = entry.providerName.toLowerCase().includes(q);
        const matchId = entry.provider.toLowerCase().includes(q);
        if (!matchModel && !matchProvider && !matchId) continue;
      }
      let modelMap = providerMap.get(entry.provider);
      if (!modelMap) {
        modelMap = new Map();
        providerMap.set(entry.provider, modelMap);
      }
      const dedupeId = canonicalModelId(entry.modelName);
      const existing = modelMap.get(dedupeId);
      if (existing) {
        existing.keyCount += 1;
        const entryIsSelected = modelKey(entry) === selModelKey;
        const entryIsReady = entry.keyStatus === "ready";
        const existingIsReady = existing.entry.keyStatus === "ready";
        if (
          (entryIsReady && !existingIsReady) ||
          (entryIsSelected && (entryIsReady || !existingIsReady))
        ) {
          existing.entry = entry;
        }
      } else {
        modelMap.set(dedupeId, { entry, keyCount: 1 });
      }
    }
    return [...providerMap.entries()].map(
      ([prov, modelMap]) => [prov, [...modelMap.values()]] as const,
    );
  }, [models, deferredModelPickerSearch, selModelKey, modelPickerProvider]);

  const persistMsgs = useCallback(
    async (
      nextMsgs: ChatMessage[],
      modelOver?: ChatModelOption | null,
      opts?: {
        targetConvId?: string | null;
        adoptCreated?: boolean;
      },
    ): Promise<{ id: string | null; ok: boolean }> => {
      const cid =
        opts && "targetConvId" in opts
          ? opts.targetConvId ?? null
          : activeIdRef.current;
      const adoptCreated = opts?.adoptCreated ?? true;
      if (!getIdToken) return { id: cid, ok: false };
      const m = modelOver ?? selModel ?? null;
      try {
        const tok = await getIdToken();
        if (!cid) {
          const firstU = nextMsgs.find((x) => x.role === "user");
          const title = firstU
            ? firstU.text.replace(/\s+/g, " ").trim().slice(0, 60)
            : ui.untitled;
          const created = await createChatConversation(tok, {
            title: title || ui.untitled,
            projectId: convProjectIdRef.current,
            projectName: convProjectRef.current,
            modelProvider: m?.provider ?? null,
            modelKeyId: m?.id ?? null,
            modelName: m?.modelName ?? null,
            messages: toStored(nextMsgs),
          });
          if (adoptCreated) {
            setActiveConvId(created.id);
            activeIdRef.current = created.id;
            setConvTitle(created.title);
            setConvPinned(created.pinned);
            setConvProjectId(created.projectId ?? null);
            setConvProject(created.projectName);
            try {
              window.localStorage.setItem(CONV_STORE_KEY, created.id);
            } catch {
              // ignore
            }
          }
          setConvs((prev) =>
            sortConvs([created, ...prev.filter((x) => x.id !== created.id)]),
          );
          return { id: created.id, ok: true };
        }
        const upd = await updateChatConversation(tok, cid, {
          modelProvider: m?.provider ?? null,
          modelKeyId: m?.id ?? null,
          modelName: m?.modelName ?? null,
          messages: toStored(nextMsgs),
        });
        setConvs((prev) =>
          sortConvs([upd, ...prev.filter((x) => x.id !== upd.id)]),
        );
        return { id: upd.id, ok: true };
      } catch {
        return { id: cid, ok: false };
      }
    },
    [getIdToken, selModel, ui.untitled],
  );

  const runAttachmentTask = useCallback(
    async (item: PendingAttachment) => {
      const ctrl = new AbortController();
      attCtrlRef.current.set(item.id, ctrl);
      try {
        let visionImage: ChatImageAttachment | undefined;
        let localPreviewUrl: string | undefined;
        let mediaMeta: PendingAttachment["mediaMeta"];

        if (item.kind === "image") {
          try {
            const [res, inspected] = await Promise.all([
              processImageAttachment(item.file, ctrl.signal),
              inspectLocalMediaFile(item.file, "image"),
            ]);
            visionImage = res.image;
            localPreviewUrl = res.previewUrl;
            if (inspected.width || inspected.height) {
              mediaMeta = inspected;
            }
          } catch {
            // Very large raw image: still upload full original for preview & download
          }
        } else if (item.kind === "video") {
          try {
            localPreviewUrl = URL.createObjectURL(item.file);
            const inspected = await inspectLocalMediaFile(item.file, "video");
            if (inspected.durationSec || inspected.width || inspected.height) {
              mediaMeta = inspected;
            }
          } catch {
            // Continue gracefully if video metadata inspection is unavailable
          }
        }
        if (ctrl.signal.aborted) return;

        if (getIdToken) {
          setAttachments((prev) =>
            prev.map((a) =>
              a.id === item.id
                ? {
                    ...a,
                    status: "uploading",
                    progress: 2,
                    ...(localPreviewUrl ? { previewUrl: localPreviewUrl } : {}),
                    ...(mediaMeta ? { mediaMeta } : {}),
                  }
                : a,
            ),
          );

          const uploaded = await uploadChatAttachmentChunked({
            file: item.file,
            getIdToken,
            conversationId: activeIdRef.current,
            signal: ctrl.signal,
            onSessionCreated: (uploadId) => {
              setAttachments((prev) =>
                prev.map((a) => (a.id === item.id ? { ...a, uploadId } : a)),
              );
            },
            onProgress: (pct, uploadedBytes) => {
              setAttachments((prev) =>
                prev.map((a) =>
                  a.id === item.id
                    ? { ...a, status: "uploading", progress: pct, uploadedBytes }
                    : a,
                ),
              );
            },
          });
          if (ctrl.signal.aborted) return;

          setAttachments((prev) =>
            prev.map((a) =>
              a.id === item.id
                ? {
                    ...a,
                    kind: uploaded.kind,
                    name: uploaded.name,
                    mimeType: uploaded.mimeType,
                    sizeBytes: uploaded.sizeBytes,
                    status: "ready",
                    progress: 100,
                    uploadedBytes: uploaded.sizeBytes,
                    attachmentId: uploaded.id,
                    remoteUrl: uploaded.url,
                    image: visionImage,
                    previewUrl: localPreviewUrl,
                    ...(mediaMeta ? { mediaMeta } : {}),
                    textContent: uploaded.extractedText ?? undefined,
                    textPreview: uploaded.textPreview ?? undefined,
                    modelReadable: uploaded.modelReadable,
                    error: undefined,
                  }
                : a,
            ),
          );
          return;
        }

        // Local fallback when auth token callback is absent
        if (item.kind === "image" && visionImage) {
          setAttachments((prev) =>
            prev.map((a) =>
              a.id === item.id
                ? {
                    ...a,
                    status: "ready",
                    progress: 100,
                    uploadedBytes: item.file.size,
                    image: visionImage,
                    previewUrl: localPreviewUrl,
                    ...(mediaMeta ? { mediaMeta } : {}),
                    modelReadable: true,
                    error: undefined,
                  }
                : a,
            ),
          );
        } else if (item.kind === "video" && localPreviewUrl) {
          setAttachments((prev) =>
            prev.map((a) =>
              a.id === item.id
                ? {
                    ...a,
                    status: "ready",
                    progress: 100,
                    uploadedBytes: item.file.size,
                    previewUrl: localPreviewUrl,
                    ...(mediaMeta ? { mediaMeta } : {}),
                    modelReadable: true,
                    error: undefined,
                  }
                : a,
            ),
          );
        } else {
          const content = await processFileAttachment(item.file, ctrl.signal);
          if (ctrl.signal.aborted) return;
          setAttachments((prev) =>
            prev.map((a) =>
              a.id === item.id
                ? {
                    ...a,
                    status: "ready",
                    progress: 100,
                    uploadedBytes: item.file.size,
                    textContent: content,
                    textPreview: content.slice(0, 1200),
                    modelReadable: true,
                    error: undefined,
                  }
                : a,
            ),
          );
        }
      } catch (err) {
        if (ctrl.signal.aborted) return;
        const code = err instanceof Error ? err.message : "read_failed";
        setAttachments((prev) =>
          prev.map((a) =>
            a.id === item.id ? { ...a, status: "error", error: code } : a,
          ),
        );
      } finally {
        attCtrlRef.current.delete(item.id);
      }
    },
    [getIdToken],
  );

  const enqueueFiles = (
    fileList: FileList | File[] | null,
    forcedKind?: PendingAttachmentKind,
  ) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.isArray(fileList) ? fileList : Array.from(fileList);
    const available = MAX_PENDING_ATTACHMENTS - attachments.length;
    if (available <= 0) {
      showToast(ui.attLimit);
      return;
    }
    const picked = files.slice(0, available);
    if (files.length > available) showToast(ui.attLimit);

    const newItems: PendingAttachment[] = picked.map((file) => ({
      id: makeAttachmentId(),
      kind: detectAttachmentKind(file, forcedKind),
      name: file.name || "attachment",
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      status: "processing",
      progress: 0,
      uploadedBytes: 0,
      file,
    }));
    setAttachments((prev) => [...prev, ...newItems]);
    for (const item of newItems) {
      void runAttachmentTask(item);
    }
  };

  const onFileInputChange = (
    e: ChangeEvent<HTMLInputElement>,
    forcedKind?: PendingAttachmentKind,
  ) => {
    enqueueFiles(e.currentTarget.files, forcedKind);
    e.target.value = "";
  };

  useEffect(() => {
    let active = true;
    void consumeSharedTargetPayload().then((payload) => {
      if (!active || !payload) return;
      if (payload.files.length > 0) {
        enqueueFiles(payload.files);
      }
      const sharedTextParts = [payload.title, payload.text, payload.url]
        .map((part) => part.trim())
        .filter(Boolean);
      const uniqueParts = Array.from(new Set(sharedTextParts));
      const combinedText = uniqueParts.join("\n").trim();
      if (combinedText) {
        if (shouldConvertToPastedCard(combinedText)) {
          setPastedCards((prev) => [...prev, createPastedContentItem(combinedText)]);
        } else {
          setDraft((prev) =>
            prev.trim() ? `${prev.trim()}\n${combinedText}` : combinedText,
          );
        }
      }
      showToast(
        locale.startsWith("ar")
          ? "تمت إضافة المحتوى المشارك إلى المحادثة"
          : locale.startsWith("fr")
            ? "Contenu partagé ajouté à la conversation"
            : "Shared content attached to chat",
      );
      requestAnimationFrame(() => inputRef.current?.focus());
    });
    return () => {
      active = false;
    };
  }, []);

  const removeAttachment = (id: string) => {
    const target = attachments.find((a) => a.id === id);
    const ctrl = attCtrlRef.current.get(id);
    if (ctrl) {
      ctrl.abort();
      attCtrlRef.current.delete(id);
    }
    if (target?.uploadId && target.status !== "ready" && getIdToken) {
      void getIdToken()
        .then((tok) => cancelServerUploadSession(tok, target.uploadId!))
        .catch(() => undefined);
    }
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const retryAttachment = (id: string) => {
    const target = attachments.find((a) => a.id === id);
    if (!target) return;
    const reset: PendingAttachment = {
      ...target,
      status: "processing",
      progress: 0,
      uploadedBytes: 0,
      error: undefined,
    };
    setAttachments((prev) => prev.map((a) => (a.id === id ? reset : a)));
    void runAttachmentTask(reset);
  };

  const toggleVoiceInput = () => {
    if (listening) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListening(false);
      return;
    }
    if (!isVoiceInputSupported()) {
      showToast(ui.voiceUnsupported);
      return;
    }
    const baseDraft = draft.trim();
    setListening(true);
    const stopFn = startVoiceRecognition({
      lang: locale,
      onTranscript: (spoken, isFinal) => {
        const merged = baseDraft ? `${baseDraft} ${spoken}` : spoken;
        setDraft(merged);
        if (isFinal) {
          requestAnimationFrame(() => inputRef.current?.focus());
        }
      },
      onError: () => {
        setListening(false);
        stopVoiceRef.current = null;
        showToast(ui.voiceError);
      },
      onEnd: () => {
        setListening(false);
        stopVoiceRef.current = null;
      },
    });
    if (!stopFn) {
      setListening(false);
      showToast(ui.voiceUnsupported);
      return;
    }
    stopVoiceRef.current = stopFn;
  };

  const handleModelSelect = (entry: ChatModelOption) => {
    const k = modelKey(entry);
    setSelModelKey(k);
    setCachedModelName(entry.modelName);
    setPickerOpen(false);
    void refreshVaultReadiness();
    writeSelectedChatModelKey(k);
    try {
      window.localStorage.setItem(MODEL_STORE_KEY, k);
      window.localStorage.setItem(MODEL_NAME_STORE_KEY, entry.modelName);
    } catch {
      // ignore
    }
    if (activeIdRef.current && getIdToken) {
      const cid = activeIdRef.current;
      void (async () => {
        try {
          const tok = await getIdToken();
          const upd = await updateChatConversation(tok, cid, {
            modelProvider: entry.provider,
            modelKeyId: entry.id,
            modelName: entry.modelName,
          });
          setConvs((prev) =>
            sortConvs([upd, ...prev.filter((x) => x.id !== upd.id)]),
          );
        } catch {
          // ignore
        }
      })();
    }
  };
  const startNewChat = (projectOverride?: ProjectRecord | null) => {
    convSessionRef.current += 1;
    activeRunIdRef.current = null;
    pacerRef.current?.stop();
    pacerRef.current = null;
    abortRef.current?.abort();
    setSending(false);
    setStreamId(null);
    setSummarySheet(null);
    setExpandedSummaryStep({});
    stopVoiceRef.current?.();
    setListening(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setSpeakId(null);
    }
    setActiveConvId(null);
    activeIdRef.current = null;
    setSessionActiveConvId(null);
    setConvTitle("");
    setConvPinned(false);
    const nextProjId = projectOverride?.id ?? null;
    const nextProjName = projectOverride?.name ?? null;
    setConvProjectId(nextProjId);
    setConvProject(nextProjName);
    convProjectIdRef.current = nextProjId;
    convProjectRef.current = nextProjName;
    setMessages([]);
    setDraft("");
    setAttachments([]);
    setPastedCards([]);
    setPreviewPastedItem(null);
    setVoiceOverlayOpen(false);
    setFailCode("");
    setCustomErr("");
    setEditId(null);
    setMenu(null);
    setConvsOpen(false);
    setChatView("chat");
    setShowDown(false);
    try {
      window.localStorage.removeItem(CONV_STORE_KEY);
    } catch {
      // ignore
    }
  };

  const handleCreateProject = useCallback(
    async (input: { name: string; description: string }) => {
      const created = await createProjectRecord(user?.uid, input);
      setProjects((prev) =>
        [created, ...prev.filter((p) => p.id !== created.id)].sort(
          (a, b) => b.updatedAt - a.updatedAt,
        ),
      );
      return created;
    },
    [user?.uid],
  );

  const handleUpdateProject = useCallback(
    async (
      projectId: string,
      patch: Partial<Pick<ProjectRecord, "name" | "description" | "instructions" | "files">>,
    ) => {
      const updated = await updateProjectRecord(user?.uid, projectId, patch);
      setProjects((prev) =>
        [updated, ...prev.filter((p) => p.id !== updated.id)].sort(
          (a, b) => b.updatedAt - a.updatedAt,
        ),
      );
      if (convProjectIdRef.current === projectId) {
        setConvProject(updated.name);
        convProjectRef.current = updated.name;
      }
      return updated;
    },
    [user?.uid],
  );

  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      await deleteProjectRecord(user?.uid, projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (convProjectIdRef.current === projectId) {
        setConvProjectId(null);
        setConvProject(null);
        convProjectIdRef.current = null;
        convProjectRef.current = null;
      }
      // Detach any locally loaded conversations linked to this project
      setConvs((prev) =>
        prev.map((c) =>
          c.projectId === projectId
            ? { ...c, projectId: null, projectName: null }
            : c,
        ),
      );
    },
    [user?.uid],
  );

  const handleAssignProject = useCallback(
    async (convId: string | null, project: ProjectRecord | null) => {
      const nextProjectId = project?.id ?? null;
      const nextProjectName = project?.name ?? null;

      if (!convId) {
        setConvProjectId(nextProjectId);
        setConvProject(nextProjectName);
        convProjectIdRef.current = nextProjectId;
        convProjectRef.current = nextProjectName;
        return;
      }
      if (!getIdToken) return;
      try {
        const upd = await updateChatConversation(await getIdToken(), convId, {
          projectId: nextProjectId,
          projectName: nextProjectName,
        });
        setConvs((prev) =>
          sortConvs([upd, ...prev.filter((x) => x.id !== upd.id)]),
        );
        if (activeIdRef.current === convId) {
          setConvProjectId(upd.projectId ?? null);
          setConvProject(upd.projectName);
          convProjectIdRef.current = upd.projectId ?? null;
          convProjectRef.current = upd.projectName;
        }
      } catch {
        showToast(ui.saveErr);
      }
    },
    [getIdToken, showToast, ui.saveErr],
  );

  useEffect(() => {
    const el = threadRef.current;
    if (!el || !autoScrollRef.current) return;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const target = threadRef.current;
      if (!target || !autoScrollRef.current) return;
      const dist = target.scrollHeight - target.scrollTop - target.clientHeight;
      if (dist > 1) {
        programmaticScrollRef.current = true;
        target.scrollTop = target.scrollHeight;
        lastScrollTopRef.current = target.scrollTop;
      }
    });
  }, [messages, sending]);

  useEffect(() => {
    const q = convSearch.trim();
    if (!convsOpen || !q) {
      setSearchResults(null);
      setSearchLoading(false);
      setSearchError(false);
      return;
    }
    if (!getIdToken) return;
    let cancelled = false;
    setSearchLoading(true);
    setSearchError(false);
    const timer = window.setTimeout(async () => {
      try {
        const tok = await getIdToken();
        const found = await searchChatConversationsApi(tok, q);
        if (!cancelled) {
          setSearchResults(found);
          setSearchError(false);
        }
      } catch {
        if (!cancelled) {
          setSearchResults([]);
          setSearchError(true);
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 240);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [convSearch, convsOpen, getIdToken]);

  useEffect(() => {
    const ta = inputRef.current;
    if (!ta) return;
    if (typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content")) {
      ta.style.height = "";
      ta.style.overflowY = "";
      return;
    }
    ta.style.height = "auto";
    const nextHeight = Math.min(ta.scrollHeight, 152);
    ta.style.height = `${nextHeight}px`;
    ta.style.overflowY = ta.scrollHeight > 152 ? "auto" : "hidden";
  }, [draft]);

  useLayoutEffect(() => {
    if (!menu?.anchorRect || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const next = clampMenuToViewport(
      menu.anchorRect,
      rect.width,
      rect.height,
      isRtl,
    );
    if (
      Math.abs(next.top - menu.top) > 1 ||
      Math.abs(next.left - menu.left) > 1
    ) {
      setMenu((prev) =>
        prev ? { ...prev, top: next.top, left: next.left } : prev,
      );
    }
  }, [menu, isRtl]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) {
        return;
      }
      setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setMenu(null);
      }
    };
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) {
        return;
      }
      setMenu(null);
    };
    const onResize = () => setMenu(null);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onResize);
    };
  }, [menu]);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  const onThreadScroll = () => {
    const el = threadRef.current;
    if (!el) return;
    const currentTop = el.scrollTop;
    const dist = el.scrollHeight - currentTop - el.clientHeight;
    const movedUp = currentTop < lastScrollTopRef.current - 3;
    lastScrollTopRef.current = currentTop;

    if (programmaticScrollRef.current) {
      programmaticScrollRef.current = false;
      return;
    }

    if (movedUp && dist > 16) {
      autoScrollRef.current = false;
    } else if (dist <= 28) {
      autoScrollRef.current = true;
    }

    if (activeIdRef.current) {
      writeConversationScrollPosition(activeIdRef.current, currentTop);
    }

    setShowDown(dist > 64 && !autoScrollRef.current);
  };

  const scrollBottom = () => {
    const el = threadRef.current;
    if (!el) return;
    autoScrollRef.current = true;
    setShowDown(false);
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };


  const openSheet = (target: HTMLElement) => {
    focusRef.current = target;
    setMenu(null);
    setSheetOpen(true);
  };

  const triggerSheetOption = (opt: string) => {
    setSheetOpen(false);
    if (opt === "camera") {
      setCameraMode("photo");
    } else if (opt === "recordVideo") {
      // Keep video recording always accessible; honest notice shown if model cannot analyze video frames
      setCameraMode("video");
    } else if (opt === "photos") {
      photoRef.current?.click();
    } else if (opt === "pasteClipboard") {
      void handlePasteFromClipboard();
    } else if (opt === "files") {
      fileRef.current?.click();
    } else if (opt === "addLink") {
      setLinkInputUrl("");
      setLinkInputErr("");
      setLinkModalOpen(true);
    } else if (opt === "addProject") {
      setProjectPickerTarget({
        convId: activeConvId,
        currentProjectId: convProjectId,
      });
    } else if (opt === "myStories") {
      setStoryPickerOpen(true);
    } else if (opt === "connectors") {
      openChatConnectorsHub();
    }
  };

  const handleInsertLink = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const raw = linkInputUrl.trim();
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (!isSafeExternalUrl(candidate)) {
      setLinkInputErr(
        locale.startsWith("ar")
          ? "أدخل رابطاً صحيحاً يبدأ بـ https://"
          : "Enter a valid http(s) link.",
      );
      return;
    }
    setDraft((prev) => (prev.trim() ? `${prev.trim()}
${candidate}` : candidate));
    setLinkModalOpen(false);
    setLinkInputUrl("");
    setLinkInputErr("");
  };

  // Files are created autonomously by the AI via yfactory-file blocks inside runStream

  const handleDownloadGeneratedFile = async (gf: StoredGeneratedFileRef) => {
    const cached = genFileCache[gf.id];
    if (cached) {
      triggerFileDownload(cached.file, cached.localUrl);
      return;
    }
    if (gf.url && getIdToken) {
      try {
        const tok = await getIdToken();
        const resp = await fetch(gf.url, {
          headers: { Authorization: `Bearer ${tok}` },
        });
        if (resp.ok) {
          const blob = await resp.blob();
          const f = new File([blob], gf.name, { type: gf.mimeType });
          triggerFileDownload(f);
          return;
        }
      } catch {
        // Fallback to inline text below
      }
    }
    if (gf.contentText) {
      const f = new File([gf.contentText], gf.name, {
        type: gf.mimeType || "text/plain;charset=utf-8",
      });
      triggerFileDownload(f);
      return;
    }
    showToast(
      locale.startsWith("ar")
        ? "الملف غير متاح للتحميل حالياً."
        : "File is currently unavailable for download.",
    );
  };

  const handleShareGeneratedFile = async (gf: StoredGeneratedFileRef) => {
    const cached = genFileCache[gf.id];
    if (
      cached &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [cached.file] })
    ) {
      try {
        await navigator.share({ title: gf.name, files: [cached.file] });
        return;
      } catch {
        // Fall back to text share
      }
    }
    if (gf.contentText) {
      await shareText(gf.contentText, gf.name);
      return;
    }
    await handleDownloadGeneratedFile(gf);
  };

  const stopGen = () => {
    pacerRef.current?.stop();
    abortRef.current?.abort();
  };

  const formatPipelineStageLabel = useCallback(
    (ev: MediaPipelineProgressEvent): string => {
      const lower = locale.toLowerCase();
      const isAr = lower.startsWith("ar");
      const isFr = lower.startsWith("fr");
      const cur = ev.current ?? 1;
      const tot = ev.total ?? 1;
      switch (ev.stage) {
        case "creating_story":
          return isAr
            ? "جارٍ إنشاء القصة في قصصي..."
            : isFr
              ? "Création de l’histoire dans Mes Histoires..."
              : "Creating story in My Stories...";
        case "loading_story":
          return isAr
            ? "جارٍ قراءة مشاهد قصصي..."
            : isFr
              ? "Lecture des scènes de Mes Histoires..."
              : "Loading My Stories scenes...";
        case "generating_image":
          return isAr
            ? `جارٍ توليد المشهد البصري ${cur}/${tot}...`
            : isFr
              ? `Génération du visuel ${cur}/${tot}...`
              : `Generating visual ${cur}/${tot}...`;
        case "generating_scene":
          return isAr
            ? `جارٍ توليد مشهد القصة ${cur}/${tot}...`
            : isFr
              ? `Génération de la scène ${cur}/${tot}...`
              : `Generating story scene ${cur}/${tot}...`;
        case "composing_video":
          return isAr
            ? "جارٍ تجميع مشاهد الفيديو..."
            : isFr
              ? "Composition des scènes vidéo..."
              : "Composing video scenes...";
        case "done":
        default:
          return isAr ? "اكتمل التنفيذ" : isFr ? "Terminé" : "Completed";
      }
    },
    [locale],
  );

  const executeAgentCommand = async (
    msgId: string,
    cmd: ChatAgentCommand,
    baseMsgs: ChatMessage[],
    effective: EffectiveChatPermissions,
  ) => {
    if (!isCommandPermitted(cmd, effective)) return;
    const autoNav = readChatAutoNavigate();
    const tok = getIdToken ? await getIdToken().catch(() => null) : null;

    if (cmd.type === "generate_images_batch") {
      const pipelineAbort = new AbortController();
      abortRef.current = pipelineAbort;

      const updateStage = (stageLabel: string) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  agentAction: {
                    command: cmd,
                    status: "running" as const,
                    stageLabel,
                  },
                }
              : m,
          ),
        );
      };

      updateStage(
        formatPipelineStageLabel({
          stage: "generating_image",
          current: 1,
          total: cmd.prompts.length,
        }),
      );

      const batchRes = await generateImagesBatch({
        prompts: cmd.prompts.map((p) => ({ prompt: p.prompt, label: p.label })),
        visualBible: cmd.visualBible,
        aspectRatio: cmd.aspectRatio,
        referenceAssetRef: cmd.referenceAssetRef,
        sourceChatId: activeConvId ?? undefined,
        sourceChatTitle: convTitle || undefined,
        signal: pipelineAbort.signal,
        onProgress: (ev) => updateStage(formatPipelineStageLabel(ev)),
      });

      let appendedBlock = "";
      if (batchRes.assets.length > 0 && cmd.handoffTo !== "none") {
        updateStage(formatPipelineStageLabel({ stage: "composing_video" }));
        const videoItems = batchRes.assets.map((asset, idx) => {
          const orig = cmd.prompts[idx];
          return {
            ref: asset.ref,
            headline: orig?.headline ?? orig?.label ?? asset.label,
            subtitle: orig?.subtitle,
            durationSec: orig?.durationSec ?? 4,
          };
        });

        if (cmd.handoffTo === "code_video" && effective.canCodeVideo) {
          const spec = buildCodeVideoSpecFromAssets({
            title: cmd.title,
            aspectRatio: cmd.aspectRatio,
            items: videoItems,
          });
          appendedBlock = `\n\n\`\`\`yfactory-video\n${JSON.stringify(spec)}\n\`\`\``;
        } else if (cmd.handoffTo === "video_edit" && effective.canVideoEdit) {
          const plan = buildVideoEditPlanFromAssets({
            title: cmd.title,
            aspectRatio: cmd.aspectRatio,
            filter: cmd.filter,
            items: videoItems,
          });
          appendedBlock = `\n\n\`\`\`yfactory-edit\n${JSON.stringify(plan)}\n\`\`\``;
        }
      }

      const summary = batchRes.ok
        ? locale.toLowerCase().startsWith("ar")
          ? `تم توليد ${batchRes.assets.length} صور${appendedBlock ? " وتجميع الفيديو جاهزاً للتشغيل." : " وحفظها في استوديو الصور."}`
          : locale.toLowerCase().startsWith("fr")
            ? `${batchRes.assets.length} visuels générés${appendedBlock ? " et vidéo assemblée." : " dans Studio Image."}`
            : `Generated ${batchRes.assets.length} visual(s)${appendedBlock ? " and composed the playable video." : " in Image Studio."}`
        : undefined;

      const updated = baseMsgs.map((m) =>
        m.id === msgId
          ? {
              ...m,
              text: appendedBlock ? `${m.text.trim()}${appendedBlock}` : m.text,
              agentAction: {
                command: cmd,
                status: batchRes.assets.length > 0 ? ("done" as const) : ("error" as const),
                generatedAssetCount: batchRes.assets.length,
                ...(batchRes.assets[0]?.id ? { savedImageId: batchRes.assets[0].id } : {}),
                ...(summary ? { resultSummary: summary } : {}),
                ...(batchRes.failed.length > 0 && batchRes.assets.length === 0
                  ? { errorMessage: batchRes.failed[0]?.error }
                  : {}),
              },
            }
          : m,
      );
      setMessages(updated);
      await persistMsgs(updated, selModel);
      return;
    }

    if (cmd.type === "story_pipeline") {
      const pipelineAbort = new AbortController();
      abortRef.current = pipelineAbort;

      const updateStage = (stageLabel: string, storyId?: string) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  agentAction: {
                    command: cmd,
                    status: "running" as const,
                    stageLabel,
                    ...(storyId ? { storyId } : {}),
                  },
                }
              : m,
          ),
        );
      };

      try {
        if (cmd.action === "list") {
          updateStage(formatPipelineStageLabel({ stage: "loading_story" }));
          const list = await listStories();
          const lines = list
            .slice(0, 12)
            .map((s) => `- **${s.storyName}** (${s.imageCount}/${s.targetCount}, ${s.aspectRatio})`);
          const summaryText =
            lines.length > 0
              ? `\n\n${lines.join("\n")}`
              : "";
          const updated = baseMsgs.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: summaryText ? `${m.text.trim()}${summaryText}` : m.text,
                  agentAction: {
                    command: cmd,
                    status: "done" as const,
                    resultSummary: `${list.length} stories`,
                  },
                }
              : m,
          );
          setMessages(updated);
          await persistMsgs(updated, selModel);
          return;
        }

        if (cmd.action === "get" && cmd.storyId) {
          updateStage(formatPipelineStageLabel({ stage: "loading_story" }), cmd.storyId);
          const detail = await getStory({ storyId: cmd.storyId });
          if (!detail) throw new Error("Story not found.");
          let appendedBlock = "";
          if (cmd.handoffTo !== "none") {
            updateStage(formatPipelineStageLabel({ stage: "composing_video" }), detail.storyId);
            const items = detail.scenes.map((sc) => ({
              ref: sc.ref,
              headline: detail.storyName,
              subtitle: sc.narration || sc.prompt.slice(0, 110),
              durationSec: 4,
            }));
            if (cmd.handoffTo === "code_video" && effective.canCodeVideo) {
              appendedBlock = `\n\n\`\`\`yfactory-video\n${JSON.stringify(
                buildCodeVideoSpecFromAssets({
                  title: detail.storyName,
                  aspectRatio: detail.aspectRatio,
                  items,
                }),
              )}\n\`\`\``;
            } else if (cmd.handoffTo === "video_edit" && effective.canVideoEdit) {
              appendedBlock = `\n\n\`\`\`yfactory-edit\n${JSON.stringify(
                buildVideoEditPlanFromAssets({
                  title: detail.storyName,
                  aspectRatio: detail.aspectRatio,
                  filter: cmd.filter,
                  items,
                }),
              )}\n\`\`\``;
            }
          }
          const updated = baseMsgs.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: appendedBlock ? `${m.text.trim()}${appendedBlock}` : m.text,
                  agentAction: {
                    command: cmd,
                    status: "done" as const,
                    storyId: detail.storyId,
                    resultSummary: `${detail.storyName} (${detail.scenes.length})`,
                  },
                }
              : m,
          );
          setMessages(updated);
          await persistMsgs(updated, selModel);
          return;
        }

        let targetStoryId = cmd.storyId ?? attachedStory?.id ?? null;
        let targetTitle = cmd.title ?? attachedStory?.storyName ?? "YFactory Story";
        let targetAspect = cmd.aspectRatio;

        if (cmd.action === "create_and_import") {
          updateStage(formatPipelineStageLabel({ stage: "creating_story" }));
          const created = await createAndImportStory({
            title: targetTitle,
            language: cmd.language,
            visualBible: cmd.visualBible,
            aspectRatio: cmd.aspectRatio,
            characterTraits: cmd.characterTraits,
            scenes:
              cmd.scenes && cmd.scenes.length > 0
                ? cmd.scenes
                : [{ prompt: targetTitle, narration: targetTitle }],
            onProgress: (ev) => updateStage(formatPipelineStageLabel(ev)),
          });
          targetStoryId = created.storyId;
          targetTitle = created.storyName;
          targetAspect = created.aspectRatio;
          setAttachedStory({
            id: created.storyId,
            storyName: created.storyName,
            script: created.scenes.map((s) => s.narration || s.prompt).join("\n\n"),
            createdAt: new Date(),
            imageCount: 0,
            storageBytes: 0,
            targetCount: created.scenes.length,
            aspectRatio: created.aspectRatio,
            characterTraits: cmd.characterTraits ?? [],
            keepOneProvider: true,
            providerSwitchPending: false,
          });
        }

        if (!targetStoryId) {
          throw new Error("No story selected. Create or select a story in My Stories first.");
        }

        const genRes = await generateStoryImages({
          storyId: targetStoryId,
          mode: cmd.mode ?? (cmd.action === "create_and_import" ? "all" : "missing_only"),
          sceneNumbers: cmd.sceneNumbers,
          customPromptOverride: cmd.customPromptOverride,
          aspectRatio: targetAspect,
          visualBible: cmd.visualBible,
          signal: pipelineAbort.signal,
          onProgress: (ev) => updateStage(formatPipelineStageLabel(ev), targetStoryId!),
        });

        let appendedBlock = "";
        if (genRes.scenes.length > 0 && cmd.handoffTo !== "none") {
          updateStage(formatPipelineStageLabel({ stage: "composing_video" }), genRes.storyId);
          const videoItems = genRes.scenes.map((sc) => ({
            ref: sc.ref,
            headline: sc.sceneNumber === 1 ? genRes.storyName : undefined,
            subtitle: sc.narration || sc.prompt.slice(0, 120),
            durationSec: 4,
          }));
          if (cmd.handoffTo === "code_video" && effective.canCodeVideo) {
            appendedBlock = `\n\n\`\`\`yfactory-video\n${JSON.stringify(
              buildCodeVideoSpecFromAssets({
                title: genRes.storyName,
                aspectRatio: genRes.aspectRatio,
                items: videoItems,
              }),
            )}\n\`\`\``;
          } else if (cmd.handoffTo === "video_edit" && effective.canVideoEdit) {
            appendedBlock = `\n\n\`\`\`yfactory-edit\n${JSON.stringify(
              buildVideoEditPlanFromAssets({
                title: genRes.storyName,
                aspectRatio: genRes.aspectRatio,
                filter: cmd.filter,
                items: videoItems,
              }),
            )}\n\`\`\``;
          }
        }

        const doneCount = genRes.scenes.filter((s) => s.status === "done").length;
        const summary = locale.toLowerCase().startsWith("ar")
          ? `تم حفظ "${genRes.storyName}" (${doneCount}/${genRes.scenes.length} مشاهد)${appendedBlock ? " وتجميع الفيديو جاهزاً." : "."}`
          : locale.toLowerCase().startsWith("fr")
            ? `« ${genRes.storyName} » enregistrée (${doneCount}/${genRes.scenes.length} scènes)${appendedBlock ? " et vidéo prête." : "."}`
            : `Saved "${genRes.storyName}" (${doneCount}/${genRes.scenes.length} scenes)${appendedBlock ? " and assembled playable video." : "."}`;

        const updated = baseMsgs.map((m) =>
          m.id === msgId
            ? {
                ...m,
                text: appendedBlock ? `${m.text.trim()}${appendedBlock}` : m.text,
                agentAction: {
                  command: cmd,
                  status: doneCount > 0 || genRes.ok ? ("done" as const) : ("error" as const),
                  storyId: genRes.storyId,
                  resultSummary: summary,
                  ...(genRes.failedSceneNumbers.length > 0
                    ? { failedSceneNumbers: genRes.failedSceneNumbers }
                    : {}),
                },
              }
            : m,
        );
        setMessages(updated);
        await persistMsgs(updated, selModel);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : "Story pipeline failed.";
        const updated = baseMsgs.map((m) =>
          m.id === msgId
            ? {
                ...m,
                agentAction: {
                  command: cmd,
                  status: "error" as const,
                  errorMessage: errMsg,
                },
              }
            : m,
        );
        setMessages(updated);
        await persistMsgs(updated, selModel);
      }
      return;
    }

    if (cmd.type === "generate_image") {
      if (!onExecuteImageAgent) return;
      let persistedId: string | undefined;
      if (tok) {
        const created = await createClientAgentTask(tok, {
          toolName: "generate_image",
          section: "image",
          title: `Image (${cmd.count}): ${cmd.prompt.slice(0, 65)}`,
          status: "running",
          progress: 20,
          stepLabel: `Generating ${cmd.count} image(s)...`,
          payload: { prompt: cmd.prompt, count: cmd.count },
        }).catch(() => null);
        persistedId = created?.id;
        if (created) setAgentTasks((prev) => [created, ...prev]);
      }

      const res = await onExecuteImageAgent(cmd, autoNav, {
        chatId: activeConvId ?? undefined,
        chatTitle: convTitle || undefined,
      });
      if (tok && persistedId) {
        const patched = await patchClientAgentTask(tok, persistedId, {
          status: res.ok ? "completed" : "failed",
          progress: res.ok ? 100 : 0,
          stepLabel: res.ok ? "Images ready" : "Generation failed",
          resultSummary: res.ok
            ? `Saved ${res.savedImageIds?.length ?? cmd.count} image(s) to Image Studio.`
            : null,
          errorMessage: res.errorMessage ?? null,
        }).catch(() => null);
        if (patched) {
          setAgentTasks((prev) => prev.map((t) => (t.id === patched.id ? patched : t)));
        }
      }

      const updated = baseMsgs.map((m) =>
        m.id === msgId
          ? {
              ...m,
              agentAction: {
                command: cmd,
                status: res.ok ? ("done" as const) : ("error" as const),
                ...(res.savedImageIds?.[0] ? { savedImageId: res.savedImageIds[0] } : {}),
                ...(persistedId ? { taskId: persistedId } : {}),
                ...(res.errorMessage ? { errorMessage: res.errorMessage } : {}),
              },
            }
          : m,
      );
      setMessages(updated);
      await persistMsgs(updated, selModel);
      return;
    }

    if (cmd.type === "story_setup") {
      if (!onExecuteStoryAgent) return;
      let persistedId: string | undefined;
      if (tok) {
        const created = await createClientAgentTask(tok, {
          toolName: "story_setup",
          section: "stories",
          title: `Story (${cmd.targetCount} scenes): ${cmd.storyName}`,
          status: "running",
          progress: 25,
          stepLabel: cmd.startGeneration
            ? `Preparing & starting ${cmd.targetCount} scene renders...`
            : `Saving story script (${cmd.targetCount} scenes)...`,
          payload: {
            storyName: cmd.storyName,
            targetCount: cmd.targetCount,
            aspectRatio: cmd.aspectRatio,
            startGeneration: cmd.startGeneration,
          },
        }).catch(() => null);
        persistedId = created?.id;
        if (created) setAgentTasks((prev) => [created, ...prev]);
      }

      const res = await onExecuteStoryAgent(cmd, autoNav);
      if (res.ok && res.storyId) {
        setAttachedStory({
          id: res.storyId,
          storyName: cmd.storyName,
          script: cmd.script,
          createdAt: new Date(),
          imageCount: attachedStory?.id === res.storyId ? attachedStory.imageCount : 0,
          storageBytes: attachedStory?.id === res.storyId ? attachedStory.storageBytes : 0,
          targetCount: cmd.targetCount,
          aspectRatio: cmd.aspectRatio,
          characterTraits: cmd.characterTraits,
          keepOneProvider: cmd.keepOneProvider,
          providerSwitchPending: false,
        });
      }
      if (tok && persistedId) {
        const patched = await patchClientAgentTask(tok, persistedId, {
          status: res.ok ? "completed" : "failed",
          progress: res.ok ? 100 : 0,
          stepLabel: res.ok
            ? cmd.startGeneration
              ? `Scene rendering started (${cmd.targetCount} scenes)`
              : "Story saved in My Stories"
            : "Story action failed",
          resultSummary: res.ok
            ? `Story "${cmd.storyName}" (${cmd.targetCount} scenes) is ready in My Stories.`
            : null,
          targetRef: res.storyId ? { storyId: res.storyId } : null,
          errorMessage: res.errorMessage ?? null,
        }).catch(() => null);
        if (patched) {
          setAgentTasks((prev) => prev.map((t) => (t.id === patched.id ? patched : t)));
        }
      }

      const updated = baseMsgs.map((m) =>
        m.id === msgId
          ? {
              ...m,
              agentAction: {
                command: cmd,
                status: res.ok ? ("done" as const) : ("error" as const),
                ...(persistedId ? { taskId: persistedId } : {}),
                ...(res.storyId ? { storyId: res.storyId } : {}),
                ...(res.errorMessage ? { errorMessage: res.errorMessage } : {}),
              },
            }
          : m,
      );
      setMessages(updated);
      await persistMsgs(updated, selModel);
      return;
    }

    // Server-orchestrated tools: code_workspace_task, student_study_assist, provider_recommend
    if (!tok) return;
    try {
      const execRes = await executeServerAgentToolApi(
        tok,
        cmd.type,
        cmd as unknown as Record<string, unknown>,
      );
      const task = execRes.task;
      setAgentTasks((prev) => [task, ...prev.filter((t) => t.id !== task.id)]);
      const isOk = execRes.data.ok !== false && task.status !== "failed";

      const updated = baseMsgs.map((m) =>
        m.id === msgId
          ? {
              ...m,
              agentAction: {
                command: cmd,
                status: isOk ? ("done" as const) : ("error" as const),
                taskId: task.id,
                ...(task.targetRef?.providerId ? { providerId: task.targetRef.providerId } : {}),
                ...(task.resultSummary ? { resultSummary: task.resultSummary } : {}),
                ...(task.errorMessage ? { errorMessage: task.errorMessage } : {}),
              },
            }
          : m,
      );
      setMessages(updated);
      await persistMsgs(updated, selModel);

      if (isOk) {
        void sendYFactoryNotification(
          locale.startsWith("ar") ? "اكتملت مهمة الوكيل" : "Agent Task Complete",
          task.resultSummary || task.title,
          {
            section:
              task.section === "provider_center" ? "chat" : task.section,
            tag: `agent-${task.id}`,
          },
        );
      }
      if (isOk && autoNav) {
        if (cmd.type === "student_study_assist") onOpenStudentsPage?.();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Agent action failed.";
      const updated = baseMsgs.map((m) =>
        m.id === msgId
          ? {
              ...m,
              agentAction: {
                command: cmd,
                status: "error" as const,
                errorMessage: msg,
              },
            }
          : m,
      );
      setMessages(updated);
      await persistMsgs(updated, selModel);
    }
  };

  const runStream = async (
    hist: ChatMessage[],
    imgs?: ChatImageAttachment[],
    fileSuffix?: string,
    projectOverride?: ProjectRecord | null,
    opts?: { allowCooldownFallback?: boolean; ysearchModeOverride?: YSearchComposerMode },
  ): Promise<string | null> => {
    if (sending) return null;
    if (models.length === 0 || !selModel) {
      setFailCode("missing_key");
      return null;
    }
    if (!getIdToken) {
      setFailCode("auth_failed");
      return null;
    }
    const permissionsAtSend: ChatPermissions = { ...permissions };
    const effectiveAtSend = resolveEffectivePermissions(permissionsAtSend);
    const storyAtSend = effectiveAtSend.canStories ? attachedStory : null;
    const projectAtSend =
      projectOverride !== undefined ? projectOverride : activeChatProject;
    const reqMsgs = buildCtx(
      hist,
      storyAtSend,
      permissionsAtSend,
      imgs,
      fileSuffix,
      projectAtSend,
      attachedStoryImages,
    );
    if (
      reqMsgs.length === 0 ||
      reqMsgs[reqMsgs.length - 1]?.role !== "user"
    ) {
      return null;
    }

    const lastUserMsg = [...hist].reverse().find((m) => m.role === "user");
    const lastUserText = lastUserMsg
      ? buildFullUserMessageForModel(lastUserMsg.text, lastUserMsg.pastedContents)
      : "";
    const attNames = (lastUserMsg?.attachments ?? []).map((a) => a.name);

    const aid = makeMsgId();
    const ats = Date.now();
    const ctrl = new AbortController();
    const sessionAtStart = convSessionRef.current;
    const pinnedConvId = activeIdRef.current;
    const isStillActiveSession = () => convSessionRef.current === sessionAtStart;
    abortRef.current = ctrl;
    activeRunIdRef.current = aid;
    autoScrollRef.current = true;
    setFailCode("");
    setCustomErr("");
    setSending(true);
    setStreamId(aid);

    const isAr = locale.toLowerCase().startsWith("ar");
    const isFr = locale.toLowerCase().startsWith("fr");
    const tr = (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en);
    const modelLabel = selModel.modelName;
    void attNames;

    let liveSteps: ChatProgressStep[] = [];
    let liveActivity: TurnActivityStep[] = [];
    const timelineAcc = new TimelineAccumulator();
    const collectedActionCards: StoredAgentActionCard[] = [];
    const collectedGeneratedImages: StoredGeneratedImageRef[] = [];
    const collectedYSearchSources: YSearchResult[] = [];
    const collectedYSearchResponses: YSearchResponse[] = [];
    let activeSearchModeUsed: "web" | "deep" | undefined = undefined;
    let priorResearchPages: PriorCachedPage[] = [];
    let priorResearchSummary = "";
    let liveReasoningText = "";
    let activityFlushRaf: number | null = null;
    let lastActivityFlushAt = 0;

    const flushActivityToUi = () => {
      activityFlushRaf = null;
      lastActivityFlushAt = Date.now();
      if (!isStillActiveSession()) return;
      const snap = liveActivity;
      const cardsSnap = collectedActionCards.length > 0 ? [...collectedActionCards] : undefined;
      const imgsSnap = collectedGeneratedImages.length > 0 ? [...collectedGeneratedImages] : undefined;
      setMessages((cur) =>
        cur.map((m) =>
          m.id === aid
            ? {
                ...m,
                ...(snap.length > 0 ? { activitySteps: snap } : {}),
                ...(cardsSnap ? { actionCards: cardsSnap } : {}),
                ...(imgsSnap ? { generatedImages: imgsSnap } : {}),
              }
            : m,
        ),
      );
    };

    const scheduleActivityUiSync = (immediate = false) => {
      if (!isStillActiveSession()) return;
      if (immediate) {
        if (activityFlushRaf !== null && typeof window !== "undefined") {
          window.cancelAnimationFrame(activityFlushRaf);
          activityFlushRaf = null;
        }
        flushActivityToUi();
        return;
      }
      if (activityFlushRaf !== null) return;
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        activityFlushRaf = window.requestAnimationFrame(() => {
          if (Date.now() - lastActivityFlushAt < 16) {
            activityFlushRaf = window.requestAnimationFrame(flushActivityToUi);
            return;
          }
          flushActivityToUi();
        });
      } else {
        flushActivityToUi();
      }
    };

    const commitLiveSteps = (
      event: Parameters<typeof applyLiveStepEvent>[1],
      syncUi = true,
    ) => {
      const nextSteps = applyLiveStepEvent(liveSteps, event);
      if (nextSteps === liveSteps) return;
      liveSteps = nextSteps;
      if (syncUi && isStillActiveSession()) {
        const stepsSnap = liveSteps;
        setMessages((cur) =>
          cur.map((m) => (m.id === aid ? { ...m, progressSteps: stepsSnap } : m)),
        );
      }
    };

    const upsertActivity = (step: TurnActivityStep, syncUi = true) => {
      const idx = liveActivity.findIndex((s) => s.id === step.id);
      if (idx >= 0) {
        liveActivity = liveActivity.slice();
        liveActivity[idx] = { ...liveActivity[idx]!, ...step };
      } else if (liveActivity.length < 32) {
        liveActivity = [...liveActivity, { ...step, timestamp: step.timestamp ?? Date.now() }];
      } else {
        return;
      }
      if (syncUi) {
        scheduleActivityUiSync(false);
      }
    };

    const buildPersistedTimelineJson = (): string | undefined => {
      timelineAcc.finalizeAll();
      const accSteps = timelineAcc.snapshot();
      const merged: TimelineStep[] = [...accSteps];
      const existingIds = new Set(merged.map((s) => s.id));
      for (const act of liveActivity) {
        if (existingIds.has(act.id)) continue;
        merged.push({
          id: act.id,
          kind:
            act.type === "thinking"
              ? "thinking"
              : act.type === "web_search" || act.type === "page_read"
                ? "search"
                : act.type === "file_created"
                  ? "file"
                  : "tool",
          title: act.label,
          status: act.status,
          ...(act.query ? { inputSummary: act.query } : {}),
          ...(act.detail ? { outputSummary: act.detail } : {}),
          timestamp: act.timestamp ?? Date.now(),
        });
      }
      return merged.length > 0 ? serializeTimelineSteps(merged) : undefined;
    };

    setMessages([
      ...hist,
      {
        id: aid,
        role: "assistant",
        text: "",
        modelName: modelLabel,
        feedback: null,
        createdAt: ats,
      },
    ]);

    let acc = "";
    let hasReceivedDelta = false;
    let sawFileBlock = false;
    let finalMsgs: ChatMessage[] = hist;
    let hasAssistantInFinal = false;
    let parsedCmd: ChatAgentCommand | null = null;
    const streamStartedAt = Date.now();
    let firstTokenAt: number | null = null;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const pacer = new SmoothStreamPacer({
      reducedMotion: prefersReducedMotion,
      onUpdate: (displayedText) => {
        if (!isStillActiveSession()) return;
        const actSnap = liveActivity;
        setMessages((cur) =>
          cur.map((m) =>
            m.id === aid
              ? {
                  ...m,
                  text: displayedText,
                  ...(actSnap.length > 0 ? { activitySteps: actSnap } : {}),
                }
              : m,
          ),
        );
      },
    });
    pacerRef.current = pacer;

    let agentCheckpointId: string | null = null;
    try {
      const tok = await getIdToken();
      if (ctrl.signal.aborted) throw new ChatStreamAbortedError();

      let finalReqMsgs: ChatMessageInput[] = reqMsgs;
      const autoInjectEnabled = getAutoMemoryEnabled();
      const autoLearnEnabled = getAutoLearnMemoryEnabled();

      if (autoInjectEnabled) {
        try {
          const memCtx = await buildMemoryContextForPrompt(lastUserText, {
            maxChars: 900,
          });
          if (memCtx) {
            finalReqMsgs =
              finalReqMsgs[0]?.role === "system"
                ? [
                    { ...finalReqMsgs[0], content: `${memCtx}\n\n${finalReqMsgs[0].content}` },
                    ...finalReqMsgs.slice(1),
                  ]
                : [{ role: "system", content: memCtx }, ...finalReqMsgs];
          }
        } catch {
          // Never block or fail chat if local memory lookup errors.
        }
      }

      const mcpBundle = effectiveAtSend.canConnectors
        ? listAllEnabledMcpTools(readMcpStore().servers)
        : { definitions: [] as UnifiedToolDefinition[], routeMap: new Map() };

      const activeYSearchMode: YSearchComposerMode =
        opts?.ysearchModeOverride ?? ysearchModeRef.current;
      activeSearchModeUsed =
        activeYSearchMode === "web" || activeYSearchMode === "deep"
          ? activeYSearchMode
          : undefined;
      const modelNoTools = isModelToolsUnsupported(selModel.provider, selModel.modelName);
      const shouldPrefetchYSearch =
        activeYSearchMode === "deep" || (activeYSearchMode === "web" && modelNoTools);

      // Load isolated local conversation Research Memory for smart follow-up continuity
      if (activeYSearchMode !== "off" && pinnedConvId) {
        try {
          const mem = await buildResearchMemoryBackgroundContext(
            pinnedConvId,
            lastUserText || "",
            3_200,
          );
          priorResearchPages = mem.cachedPages;
          priorResearchSummary = mem.summaryContext;
        } catch {
          // Never block search if local research memory lookup errors
        }
      }

      const mergedToolsMap = new Map<string, UnifiedToolDefinition>();
      const registerTools = (defs: readonly UnifiedToolDefinition[]) => {
        for (const def of defs) {
          if (!mergedToolsMap.has(def.name)) {
            mergedToolsMap.set(def.name, def);
          }
        }
      };
      if (permissionsAtSend.agent) {
        registerTools(NATIVE_AGENT_TOOL_DEFINITIONS);
      }
      if (autoLearnEnabled) registerTools(LOCAL_MEMORY_TOOLS);
      if (activeYSearchMode !== "off" && !shouldPrefetchYSearch) registerTools(YSEARCH_TOOLS);
      registerTools(LOCAL_MINIAPP_TOOLS);
      registerTools(mcpBundle.definitions);
      const activeTools: UnifiedToolDefinition[] = [...mergedToolsMap.values()];

      if (permissionsAtSend.agent) {
        const mobileAgentDirective = buildMobileYFactoryAgentSystemPrompt(locale);
        finalReqMsgs =
          finalReqMsgs[0]?.role === "system"
            ? [
                {
                  ...finalReqMsgs[0],
                  content: `${finalReqMsgs[0].content}\n\n${mobileAgentDirective}`,
                },
                ...finalReqMsgs.slice(1),
              ]
            : [{ role: "system", content: mobileAgentDirective }, ...finalReqMsgs];
      }

      {
        const yappsDirective = buildMiniAppsSystemPrompt(editingMiniApp);
        finalReqMsgs =
          finalReqMsgs[0]?.role === "system"
            ? [
                { ...finalReqMsgs[0], content: `${finalReqMsgs[0].content}\n\n${yappsDirective}` },
                ...finalReqMsgs.slice(1),
              ]
            : [{ role: "system", content: yappsDirective }, ...finalReqMsgs];
      }

      if (autoLearnEnabled) {
        const memDirective = buildAutoMemorySystemPrompt(modelNoTools);
        finalReqMsgs =
          finalReqMsgs[0]?.role === "system"
            ? [
                { ...finalReqMsgs[0], content: `${finalReqMsgs[0].content}\n\n${memDirective}` },
                ...finalReqMsgs.slice(1),
              ]
            : [{ role: "system", content: memDirective }, ...finalReqMsgs];
      }

      if (activeYSearchMode !== "off") {
        if (shouldPrefetchYSearch) {
          const isDeepMode = activeYSearchMode === "deep";
          const cleanSearchQuery = lastUserMsg
            ? extractCleanSearchQuery(lastUserMsg.text, lastUserMsg.pastedContents)
            : extractCleanSearchQuery(lastUserText);
          const cleanQuery = cleanSearchQuery.slice(0, 140);
          upsertActivity({
            id: "ysearch_prefetch",
            type: "web_search",
            status: "running",
            query: cleanQuery,
            label: isDeepMode
              ? tr(
                  `بحث عميق (3 موجات) عن «${cleanQuery.slice(0, 50)}»`,
                  `Recherche approfondie (3 vagues) « ${cleanQuery.slice(0, 50)} »`,
                  `Deep research (3 waves) «${cleanQuery.slice(0, 50)}»`,
                )
              : tr(
                  `البحث عن «${cleanQuery.slice(0, 60)}»`,
                  `Recherche « ${cleanQuery.slice(0, 60)} »`,
                  `Searching «${cleanQuery.slice(0, 60)}»`,
                ),
          });
          try {
            const prefetched = await runMultiSourceSearch(cleanSearchQuery, {
              mode: isDeepMode ? "deep" : "auto",
              maxResults: isDeepMode ? 50 : 8,
              priorCachedPages: priorResearchPages,
              priorMemorySummary: priorResearchSummary,
              signal: ctrl.signal,
              ...(isDeepMode
                ? {
                    llmJsonCaller: async (params) =>
                      sendChatCompletion(
                        tok,
                        {
                          provider: selModel.provider,
                          keyId: selModel.id,
                          modelName: selModel.modelName,
                          messages: [
                            { role: "system", content: params.systemPrompt },
                            { role: "user", content: params.userPrompt },
                          ],
                          allowCooldownFallback: false,
                        },
                        {
                          signal: params.signal ?? ctrl.signal,
                          firstByteTimeoutMs: params.timeoutMs,
                          retryDelaysMs: [],
                          temperature: params.temperature,
                          maxTokens: params.maxTokens,
                          disableAutoSwitch: true,
                        },
                      ),
                  }
                : {}),
              onStatus: (statusLabel) => {
                upsertActivity({
                  id: "ysearch_prefetch",
                  type: "web_search",
                  status: "running",
                  query: cleanQuery,
                  label: statusLabel,
                });
              },
            });
            collectedYSearchSources.push(...prefetched.results);
            if (prefetched.results.length > 0 || prefetched.pages.length > 0) {
              collectedYSearchResponses.push(prefetched);
            }
            const mappedResults: TurnActivitySearchResult[] = prefetched.results
              .map((r) => {
                const safe = sanitizeExternalUrl(r.url);
                if (!safe) return null;
                return {
                  title: r.title,
                  url: safe,
                  domain: r.domain,
                  ...(r.snippet ? { snippet: r.snippet.slice(0, 260) } : {}),
                  ...(buildFaviconUrl(r.domain) ? { faviconUrl: buildFaviconUrl(r.domain) } : {}),
                  ...(r.publishedDate ? { publishedDate: r.publishedDate } : {}),
                  ...(r.updatedDate ? { updatedDate: r.updatedDate } : {}),
                  ...(r.isOfficial ? { isOfficial: true } : {}),
                } as TurnActivitySearchResult;
              })
              .filter((x): x is TurnActivitySearchResult => x !== null);
            const resolvedLabelQuery = extractCleanSearchQuery(
              prefetched.query || cleanQuery,
              undefined,
              140,
            );
            if (prefetched.results.length === 0) {
              const diagReason = prefetched.diagnostics
                .filter((d) => !d.ok && !d.silent && d.error)
                .map((d) => `${d.source}: ${d.error}`)
                .slice(0, 2)
                .join("; ")
                .slice(0, 120);
              const shortReason = diagReason || "no matching live results";
              upsertActivity({
                id: "ysearch_prefetch",
                type: "web_search",
                status: "error",
                query: resolvedLabelQuery || cleanQuery,
                label: isDeepMode
                  ? tr(
                      `أعاد YSearch Deep 0 مصادر: ${shortReason}`,
                      `YSearch Deep a retourné 0 source : ${shortReason}`,
                      `YSearch Deep returned 0 sources: ${shortReason}`,
                    )
                  : tr(
                      `أعاد البحث في الويب 0 مصادر: ${shortReason}`,
                      `La recherche web a retourné 0 source : ${shortReason}`,
                      `Web search returned 0 sources: ${shortReason}`,
                    ),
                results: [],
              });
            } else {
              upsertActivity({
                id: "ysearch_prefetch",
                type: "web_search",
                status: "done",
                query: resolvedLabelQuery || cleanQuery,
                label: isDeepMode
                  ? tr(
                      `بحث عميق «${(resolvedLabelQuery || cleanQuery).slice(0, 50)}» (${mappedResults.length})`,
                      `Recherche approfondie « ${(resolvedLabelQuery || cleanQuery).slice(0, 50)} » (${mappedResults.length})`,
                      `Deep searched «${(resolvedLabelQuery || cleanQuery).slice(0, 50)}» (${mappedResults.length})`,
                    )
                  : tr(
                      `البحث عن «${(resolvedLabelQuery || cleanQuery).slice(0, 60)}»`,
                      `Recherche « ${(resolvedLabelQuery || cleanQuery).slice(0, 60)} »`,
                      `Searched «${(resolvedLabelQuery || cleanQuery).slice(0, 60)}»`,
                    ),
                results: mappedResults,
              });
              const executedList = prefetched.plannedQueries ?? [];
              if (executedList.length > 1) {
                executedList.slice(1).forEach((subQ, qIdx) => {
                  const cleanSubQ = extractCleanSearchQuery(subQ, undefined, 120);
                  if (!cleanSubQ) return;
                  upsertActivity({
                    id: `ysearch_prefetch_q_${qIdx + 1}`,
                    type: "web_search",
                    status: "done",
                    query: cleanSubQ,
                    label: cleanSubQ.slice(0, 80),
                  });
                });
              }
            }
            prefetched.pages.forEach((p, idx) => {
              upsertActivity({
                id: `ysearch_prefetch_page_${idx}`,
                type: "page_read",
                status: "done",
                label: p.title || p.domain,
                domain: p.domain,
                url: sanitizeExternalUrl(p.url) || undefined,
              });
            });
            if (isDeepMode && prefetched.results.length > 0) {
              const conflictCount = prefetched.conflicts?.length ?? 0;
              upsertActivity({
                id: "ysearch_writing",
                type: "thinking",
                status: "running",
                label: conflictCount > 0
                  ? `Writing cited report (${prefetched.results.length} sources, ${prefetched.pages.length} pages, ${conflictCount} conflict${conflictCount === 1 ? "" : "s"})...`
                  : `Writing cited report from ${prefetched.results.length} sources (${prefetched.pages.length} deep-read)...`,
              });
            }
            const fallbackCtx =
              prefetched.results.length > 0
                ? formatYSearchFallbackContext(prefetched)
                : formatYSearchZeroSourcesWarning(cleanSearchQuery);
            if (fallbackCtx) {
              finalReqMsgs =
                finalReqMsgs[0]?.role === "system"
                  ? [
                      { ...finalReqMsgs[0], content: `${finalReqMsgs[0].content}\n\n${fallbackCtx}` },
                      ...finalReqMsgs.slice(1),
                    ]
                  : [{ role: "system", content: fallbackCtx }, ...finalReqMsgs];
            }
          } catch (searchErr) {
            const errReason = (
              searchErr instanceof Error ? searchErr.message : "network error"
            )
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 120);
            upsertActivity({
              id: "ysearch_prefetch",
              type: "web_search",
              status: "error",
              query: cleanQuery,
              label: isDeepMode
                ? tr(
                    `أعاد YSearch Deep 0 مصادر: ${errReason || "network error"}`,
                    `YSearch Deep a retourné 0 source : ${errReason || "network error"}`,
                    `YSearch Deep returned 0 sources: ${errReason || "network error"}`,
                  )
                : tr(
                    `أعاد البحث في الويب 0 مصادر: ${errReason || "network error"}`,
                    `La recherche web a retourné 0 source : ${errReason || "network error"}`,
                    `Web search returned 0 sources: ${errReason || "network error"}`,
                  ),
            });
            const zeroWarn = formatYSearchZeroSourcesWarning(cleanSearchQuery);
            finalReqMsgs =
              finalReqMsgs[0]?.role === "system"
                ? [
                    { ...finalReqMsgs[0], content: `${finalReqMsgs[0].content}\n\n${zeroWarn}` },
                    ...finalReqMsgs.slice(1),
                  ]
                : [{ role: "system", content: zeroWarn }, ...finalReqMsgs];
          }
        } else {
          const ysearchDirective = [
            buildYSearchSystemPrompt(activeYSearchMode),
            ...(priorResearchSummary ? [priorResearchSummary] : []),
          ].join("\n\n");
          finalReqMsgs =
            finalReqMsgs[0]?.role === "system"
              ? [
                  { ...finalReqMsgs[0], content: `${finalReqMsgs[0].content}\n\n${ysearchDirective}` },
                  ...finalReqMsgs.slice(1),
                ]
              : [{ role: "system", content: ysearchDirective }, ...finalReqMsgs];
        }
      }

      const MAX_TOOL_ROUNDS = 5;
      const collectedMemoryEvents: MemoryToolEvent[] = [];
      const collectedMiniAppEvents: MiniAppToolEvent[] = [];
      const collectedToolChips: ChatToolExecutionChip[] = [];
      let loopMessages: ChatMessageInput[] = finalReqMsgs;
      let round = 0;

      const syncTurnMetaToUi = () => {
        if (!isStillActiveSession()) return;
        const memSnap = collectedMemoryEvents.slice();
        const miniAppSnap = collectedMiniAppEvents.slice();
        const chipSnap = collectedToolChips.slice();
        setMessages((cur) =>
          cur.map((m) =>
            m.id === aid
              ? {
                  ...m,
                  ...(memSnap.length > 0 ? { memoryEvents: memSnap } : {}),
                  ...(miniAppSnap.length > 0 ? { miniAppEvents: miniAppSnap } : {}),
                  ...(chipSnap.length > 0 ? { toolExecutions: chipSnap } : {}),
                }
              : m,
          ),
        );
      };

      while (round < MAX_TOOL_ROUNDS) {
        if (ctrl.signal.aborted) throw new ChatStreamAbortedError();

        const roundResult = await streamChatCompletionDetailed(
          tok,
          {
            provider: selModel.provider,
            keyId: selModel.id,
            modelName: selModel.modelName,
            messages: loopMessages,
            ...(activeTools.length > 0 ? { tools: activeTools } : {}),
            allowCooldownFallback: opts?.allowCooldownFallback,
            routingContext: {
              hasImages: loopMessages.some(
                (m) => m.role === "user" && Boolean(m.images && m.images.length > 0),
              ),
              isDeepSearch: activeYSearchMode === "deep",
            },
          },
          {
            signal: ctrl.signal,
            onAutoSwitch: (ev) => {
              if (ctrl.signal.aborted || !isStillActiveSession()) return;
              const notice =
                ev.kind === "task_routing"
                  ? tr(
                      `⚡ توجيه تلقائي إلى ${ev.switchedTo.modelId} (${ev.reason})`,
                      `⚡ Routage auto vers ${ev.switchedTo.modelId} (${ev.reason})`,
                      `⚡ Auto-routed to ${ev.switchedTo.modelId} (${ev.reason})`,
                    )
                  : tr(
                      `⚡ تبديل تلقائي إلى ${ev.switchedTo.modelId} (${ev.reason})`,
                      `⚡ Bascule auto vers ${ev.switchedTo.modelId} (${ev.reason})`,
                      `⚡ Auto-switched to ${ev.switchedTo.modelId} (${ev.reason})`,
                    );
              showToast(notice);
            },
            onRetry: ({ attempt, maxRetries, status }) => {
              if (ctrl.signal.aborted || !isStillActiveSession()) return;
              const retryLabel = tr(
                `المزوّد مشغول، إعادة المحاولة (${attempt}/${maxRetries})...`,
                `Fournisseur occupé, tentative (${attempt}/${maxRetries})...`,
                `Provider busy, retrying (${attempt}/${maxRetries})...`,
              );
              upsertActivity({
                id: "retry",
                type: "tool_call",
                status: "running",
                label: retryLabel,
                ...(status ? { detail: `HTTP ${status}` } : {}),
              });
            },
            onReasoningDelta: (chunk) => {
              if (ctrl.signal.aborted || pacer.isStopped()) return;
              if (liveReasoningText.length < 4000) {
                liveReasoningText = (liveReasoningText + chunk).slice(0, 4000);
              }
              timelineAcc.ingest({ type: "ThinkingDelta", text: chunk });
              const thinkSteps = timelineAcc.snapshot().filter((s) => s.kind === "thinking");
              const latestThink = thinkSteps[thinkSteps.length - 1];
              upsertActivity({
                id: latestThink?.id ?? "thinking",
                type: "thinking",
                status: "running",
                label: latestThink?.title ?? tr("جارٍ التفكير...", "Réflexion...", "Thinking..."),
                detail: liveReasoningText.trim(),
              });
            },
            onDelta: (chunk) => {
              if (ctrl.signal.aborted || pacer.isStopped()) return;
              acc += chunk;
              const visibleSnap = stripStreamingActionBlocks(acc);

              if (!hasReceivedDelta) {
                hasReceivedDelta = true;
                firstTokenAt = Date.now();
                timelineAcc.ingest({ type: "AnswerDelta", text: chunk });
                if (liveReasoningText.trim()) {
                  liveActivity = liveActivity.map((s) =>
                    s.type === "thinking" && s.status === "running"
                      ? { ...s, status: "done" as const }
                      : s,
                  );
                  scheduleActivityUiSync(false);
                }
                if (liveActivity.some((s) => s.id === "retry" && s.status === "running")) {
                  upsertActivity({
                    id: "retry",
                    type: "tool_call",
                    status: "done",
                    label: tr("تمت إعادة الاتصال", "Reconnecté", "Reconnected"),
                  });
                }
              }

              if (!sawFileBlock && /```yfactory-file\b/i.test(acc)) {
                sawFileBlock = true;
                upsertActivity({
                  id: "create_files",
                  type: "file_created",
                  status: "running",
                  label: tr("تجهيز الملف...", "Préparation du fichier...", "Preparing file..."),
                });
              }

              pacer.setTarget(visibleSnap);
            },
          },
        );

        const toolCalls = roundResult.toolCalls ?? [];
        if (toolCalls.length === 0 || round >= MAX_TOOL_ROUNDS - 1) {
          break;
        }

        round += 1;

        // Persist lightweight checkpoint progress on multi-round agent tool turns.
        try {
          const chk = await saveCheckpoint({
            id: agentCheckpointId ?? undefined,
            threadId: activeIdRef.current ?? "ephemeral",
            taskType: "agent",
            status: "running",
            stepIndex: round,
            summary: toolCalls.map((tc) => tc.name).join(", "),
            stateJson: JSON.stringify({
              round,
              toolNames: toolCalls.map((tc) => tc.name),
            }),
          });
          agentCheckpointId = chk.id;
        } catch {
          // Non-fatal if IndexedDB checkpoints are unavailable.
        }

        const nativeAgentHandlers: NativeAgentToolHandlers = {
          webSearch: async (query, deep) => {
            const res = await runMultiSourceSearch(query, {
              mode: deep ? "deep" : "auto",
              maxResults: deep ? 25 : 8,
              priorCachedPages: priorResearchPages,
              priorMemorySummary: priorResearchSummary,
              signal: ctrl.signal,
            });
            if (res.results.length > 0) {
              collectedYSearchSources.push(...res.results);
              activeSearchModeUsed = deep ? "deep" : activeSearchModeUsed ?? "web";
            }
            if (res.results.length > 0 || res.pages.length > 0) {
              collectedYSearchResponses.push(res);
            }
            const lines = res.results.slice(0, 8).map(
              (r, idx) => `[${idx + 1}] ${r.title} (${r.domain}) — ${r.url}\n${(r.snippet ?? "").slice(0, 220)}`,
            );
            return {
              sourceCount: res.results.length,
              summary:
                lines.length > 0
                  ? lines.join("\n\n")
                  : `Search for "${query}" returned 0 live web sources.`,
            };
          },
          createOrUpdateYApp: async (args) => {
            if (args.appId) {
              const updated = await updateMiniApp({
                appId: args.appId,
                title: args.title,
                description: args.description,
                htmlCode: args.html,
              });
              setMiniAppsRefreshSeq((n) => n + 1);
              return { id: updated.id, title: updated.title, op: "updated" };
            }
            const created = await createMiniApp({
              title: args.title,
              description: args.description ?? "",
              htmlCode: args.html,
              category: "other",
            });
            setMiniAppsRefreshSeq((n) => n + 1);
            return { id: created.id, title: created.title, op: "created" };
          },
          createMotionProject: async (args) => {
            const pipeline =
              args.track === "documentary"
                ? "documentary"
                : args.track === "storyboard"
                  ? "cinematic"
                  : "explainer";
            const lang = args.language?.toLowerCase().startsWith("ar")
              ? "ar"
              : isAr
                ? "ar"
                : "en";
            const draftProj = createDraftProject({
              topic: args.topic || args.title,
              title: args.title,
              pipeline,
              aspectRatio: args.aspectRatio === "16:9" ? "16:9" : "9:16",
              language: lang,
            });
            const scenesInput =
              args.scenes && args.scenes.length > 0
                ? args.scenes
                : [
                    {
                      title: args.title,
                      narration: args.topic || args.title,
                      visualQuery: args.topic || args.title,
                      durationSec: 6,
                    },
                  ];
            draftProj.scenes = scenesInput.map((sc, idx) => {
              const blank = createBlankScene(idx, { pipeline, language: lang });
              return {
                ...blank,
                caption: sc.title || blank.caption,
                narration: sc.narration || "",
                visualQuery: sc.visualQuery || sc.title || args.topic,
                visualPrompt: sc.cameraPrompt || sc.visualQuery || sc.narration || "",
                durationSec:
                  typeof sc.durationSec === "number" && sc.durationSec >= 2 && sc.durationSec <= 20
                    ? sc.durationSec
                    : 6,
              };
            });
            if (args.scriptCode) {
              draftProj.storyBible = {
                ...draftProj.storyBible,
                styleNotes: `${draftProj.storyBible.styleNotes}\n\n${args.scriptCode.slice(0, 4000)}`,
              };
            }
            draftProj.stage = "script_review";
            const saved = await saveYMotionProject(draftProj);
            setYMotionRefreshSeq((n) => n + 1);
            return { id: saved.id, title: saved.title, sceneCount: saved.scenes.length };
          },
          manageYNotes: async (args) => {
            if (args.action === "create") {
              const content = (args.content ?? "").trim();
              const created = await createVoiceNote({
                title: (args.title ?? "").trim() || content.slice(0, 60) || "YFactory Note",
                sourceType: "pasted",
                language: isAr ? "ar" : "en",
                transcript: content,
                summary: content.slice(0, 320),
                tags: ["agent"],
              });
              setNotesRefreshSeq((n) => n + 1);
              return { id: created.id, summary: `Saved note "${created.title}" (id: ${created.id}) in YNotes.` };
            }
            if (args.action === "search" && args.query) {
              const hits = await searchVoiceNotes(args.query, { limit: 8 });
              return {
                summary:
                  hits.length > 0
                    ? hits.map((n) => `- ${n.title}: ${(n.summary || n.transcript).slice(0, 180)}`).join("\n")
                    : `No YNotes matched "${args.query}".`,
              };
            }
            const notes = await listVoiceNotes();
            return {
              summary:
                notes.length > 0
                  ? notes.slice(0, 10).map((n) => `- ${n.title}: ${(n.summary || n.transcript).slice(0, 160)}`).join("\n")
                  : "YNotes is currently empty.",
            };
          },
          manageMyStories: async (args) => {
            if (!user?.uid) {
              return { summary: "Sign in to access My Stories." };
            }
            if (args.action === "list") {
              const stories = await listStories();
              return {
                summary:
                  stories.length > 0
                    ? stories.slice(0, 10).map((s) => `- ${s.storyName} (id: ${s.storyId})`).join("\n")
                    : "No stories found in My Stories.",
              };
            }
            const title = (args.title ?? args.sceneTitle ?? "New Story").trim();
            const promptText = (args.imagePrompt || args.topic || args.narration || title).trim();
            const res = await createAndImportStory({
              title,
              language: isAr ? "ar" : isFr ? "fr" : "en",
              scenes: [
                {
                  prompt: promptText,
                  narration: args.narration || args.topic || title,
                  ...(args.motionPrompt ? { motionPrompt: args.motionPrompt } : {}),
                },
              ],
            });
            return {
              id: res.storyId,
              title: res.storyName,
              summary: `Saved story "${res.storyName}" (id: ${res.storyId}) in My Stories.`,
            };
          },
          generateImage: async (args) => {
            const safeRatio =
              args.aspectRatio === "16:9" ||
              args.aspectRatio === "9:16" ||
              args.aspectRatio === "1:1"
                ? args.aspectRatio
                : "1:1";
            const batch = await generateImagesBatch({
              prompts: [{ prompt: args.prompt, label: args.style || "Agent visual" }],
              aspectRatio: safeRatio,
              signal: ctrl.signal,
            });
            const first = batch.assets[0];
            if (first) {
              return {
                provider: first.provider || "image",
                summary: `Generated image "${first.label}" (${first.ref}) using ${first.provider || "configured provider"}.`,
              };
            }
            return {
              summary:
                batch.failed.length > 0
                  ? `Image generation failed (${batch.failed[0]?.error ?? "check image API key in Settings"}).`
                  : "No image returned by provider.",
            };
          },
          callMcpTool: async (args) => {
            const matchedRoute =
              mcpBundle.routeMap.get(args.toolName) ??
              [...mcpBundle.routeMap.values()].find(
                (r) =>
                  r.originalToolName.toLowerCase() === args.toolName.toLowerCase() &&
                  (!args.serverName ||
                    r.server.name.toLowerCase().includes(args.serverName.toLowerCase())),
              );
            if (!matchedRoute) {
              return {
                output: `No connected MCP tool named "${args.toolName}" found.`,
                isError: true,
              };
            }
            const resolvedSecrets = await resolveMcpServerSecrets(
              matchedRoute.server.id,
              matchedRoute.server,
            );
            const res = await callRemoteMcpTool(
              toRemoteMcpConfig(matchedRoute.server, resolvedSecrets),
              matchedRoute.originalToolName,
              args.arguments ?? {},
              ctrl.signal,
            );
            return {
              output: res.contentText.slice(0, 4500) || (res.isError ? "MCP error" : "OK"),
              isError: Boolean(res.isError),
            };
          },
        };

        const toolResultMessages: ChatMessageInput[] = [];
        for (const tc of toolCalls) {
          if (ctrl.signal.aborted) {
            if (agentCheckpointId) {
              void markCheckpointStatus(agentCheckpointId, "failed").catch(() => {});
            }
            throw new ChatStreamAbortedError();
          }

          if (isNativeAgentTool(tc.name)) {
            const toolRes = await executeNativeAgentTool(tc, nativeAgentHandlers, {
              locale,
              onTimelineEvent: (ev) => {
                timelineAcc.ingest(ev);
                if (ev.type === "ToolStart") {
                  upsertActivity({
                    id: ev.id,
                    type:
                      ev.category === "search"
                        ? "web_search"
                        : ev.category === "file"
                          ? "file_created"
                          : "tool_call",
                    status: "running",
                    label: ev.title,
                    ...(ev.inputSummary ? { detail: ev.inputSummary } : {}),
                  });
                } else if (ev.type === "ToolEnd") {
                  upsertActivity({
                    id: ev.id,
                    type:
                      ev.category === "search"
                        ? "web_search"
                        : ev.category === "file"
                          ? "file_created"
                          : "tool_call",
                    status: ev.isError ? "error" : "done",
                    label: ev.title || ev.toolName,
                    ...(ev.outputSummary ? { detail: ev.outputSummary } : {}),
                  });
                }
              },
              onActionCard: (card: AgentActionCard) => {
                if (card.kind === "yapp" || card.kind === "ymotion") {
                  collectedActionCards.push({
                    kind: card.kind,
                    id: card.targetId,
                    title: card.title,
                    ...(card.subtitle ? { subtitle: card.subtitle } : {}),
                  });
                  scheduleActivityUiSync(false);
                }
              },
            });
            toolResultMessages.push({
              role: "tool",
              toolCallId: tc.id,
              toolName: tc.name,
              content: toolRes.outputText.slice(0, 9000),
            });
            continue;
          }

          if (isLocalMemoryTool(tc.name)) {
            const { result, event } = await executeLocalMemoryTool(tc);
            if (event) {
              collectedMemoryEvents.push(event);
              upsertActivity({
                id: `mem_${tc.id}_${round}`,
                type: "tool_call",
                status: "done",
                label: tr(
                  "تحديث الذاكرة المحلية",
                  "Mémoire locale mise à jour",
                  "Updated local memory",
                ),
              });
              syncTurnMetaToUi();
            }
            toolResultMessages.push({
              role: "tool",
              toolCallId: tc.id,
              toolName: tc.name,
              content: result.outputText,
            });
            continue;
          }

          if (isLocalMiniAppTool(tc.name)) {
            const { result, event } = await executeLocalMiniAppTool(tc);
            if (event) {
              collectedMiniAppEvents.push(event);
              setMiniAppsRefreshSeq((n) => n + 1);
              upsertActivity({
                id: `yapp_${tc.id}_${round}`,
                type: "tool_call",
                status: "done",
                label:
                  event.op === "updated"
                    ? tr(
                        `تحديث تطبيق مصغّر: ${event.title}`,
                        `Mini-app mise à jour : ${event.title}`,
                        `Updated mini-app: ${event.title}`,
                      )
                    : tr(
                        `إنشاء تطبيق مصغّر: ${event.title}`,
                        `Mini-app créée : ${event.title}`,
                        `Created mini-app: ${event.title}`,
                      ),
              });
              if (event.op === "updated" && editingMiniApp?.id === event.appId) {
                setEditingMiniApp(null);
              }
              syncTurnMetaToUi();
            }
            toolResultMessages.push({
              role: "tool",
              toolCallId: tc.id,
              toolName: tc.name,
              content: result.outputText,
            });
            continue;
          }

          if (isYSearchTool(tc.name)) {
            const chipId = `${tc.id}_${round}`;
            const rawQuery = extractCleanSearchQuery(
              typeof tc.parsedArgs.query === "string" ? tc.parsedArgs.query : "",
              undefined,
              140,
            );
            const rawUrl =
              typeof tc.parsedArgs.url === "string" ? tc.parsedArgs.url.trim() : "";
            const displayTool =
              tc.name === "ysearch_deep_research"
                ? tr("بحث عميق", "Recherche approfondie", "Deep Research")
                : tc.name === "ysearch_read_page"
                  ? tr("قراءة صفحة", "Lecture de page", "Read Page")
                  : tr("بحث الويب", "Recherche Web", "Web Search");
            const chip: ChatToolExecutionChip = {
              id: chipId,
              serverName: "YSearch",
              toolName: displayTool,
              status: "running",
            };
            collectedToolChips.push(chip);
            syncTurnMetaToUi();

            const actId = `ysearch_${tc.id}_${round}`;
            if (tc.name === "ysearch_read_page") {
              let urlDomain = "";
              try {
                urlDomain = new URL(rawUrl).hostname.replace(/^www\./i, "");
              } catch {
                urlDomain = "";
              }
              upsertActivity({
                id: actId,
                type: "page_read",
                status: "running",
                label: urlDomain || tr("قراءة الصفحة...", "Lecture de la page...", "Reading page..."),
                domain: urlDomain || undefined,
                url: sanitizeExternalUrl(rawUrl) || undefined,
              });
            } else {
              upsertActivity({
                id: actId,
                type: "web_search",
                status: "running",
                query: rawQuery,
                label: rawQuery
                  ? tr(
                      `البحث عن «${rawQuery.slice(0, 60)}»`,
                      `Recherche « ${rawQuery.slice(0, 60)} »`,
                      `Searching «${rawQuery.slice(0, 60)}»`,
                    )
                  : tr("جارٍ البحث في الويب...", "Recherche web...", "Searching web..."),
              });
            }

            const { result, sources, query: resolvedQuery, pages, plannedQueries } = await executeYSearchTool(tc, {
              signal: ctrl.signal,
              priorCachedPages: priorResearchPages,
              priorMemorySummary: priorResearchSummary,
              onResponse: (yRes) => {
                if (yRes.results.length > 0 || yRes.pages.length > 0) {
                  collectedYSearchResponses.push(yRes);
                }
              },
              onStatus: (statusLabel) => {
                upsertActivity({
                  id: actId,
                  type: tc.name === "ysearch_read_page" ? "page_read" : "web_search",
                  status: "running",
                  query: rawQuery || undefined,
                  label: statusLabel,
                });
              },
            });

            if (sources.length > 0) {
              collectedYSearchSources.push(...sources);
            }
            chip.status = result.isError ? "error" : "done";
            chip.outputPreview = result.outputText.slice(0, 1200);
            syncTurnMetaToUi();

            if (tc.name === "ysearch_read_page") {
              const firstPage = pages?.[0];
              upsertActivity({
                id: actId,
                type: "page_read",
                status: result.isError ? "error" : "done",
                label: firstPage?.title || firstPage?.domain || displayTool,
                domain: firstPage?.domain,
                url: firstPage?.url ? sanitizeExternalUrl(firstPage.url) || undefined : undefined,
              });
            } else {
              const cleanResolvedQuery = extractCleanSearchQuery(
                resolvedQuery || rawQuery,
                undefined,
                140,
              );
              const qLabel = cleanResolvedQuery.slice(0, 60);
              const mappedResults: TurnActivitySearchResult[] = sources
                .map((r) => {
                  const safe = sanitizeExternalUrl(r.url);
                  if (!safe) return null;
                  return {
                    title: r.title,
                    url: safe,
                    domain: r.domain,
                    ...(r.snippet ? { snippet: r.snippet.slice(0, 260) } : {}),
                    ...(buildFaviconUrl(r.domain) ? { faviconUrl: buildFaviconUrl(r.domain) } : {}),
                    ...(r.publishedDate ? { publishedDate: r.publishedDate } : {}),
                    ...(r.updatedDate ? { updatedDate: r.updatedDate } : {}),
                    ...(r.isOfficial ? { isOfficial: true } : {}),
                  } as TurnActivitySearchResult;
                })
                .filter((x): x is TurnActivitySearchResult => x !== null);
              upsertActivity({
                id: actId,
                type: "web_search",
                status: result.isError || mappedResults.length === 0 ? "error" : "done",
                query: cleanResolvedQuery || rawQuery,
                label:
                  mappedResults.length === 0
                    ? tr(
                        "أعاد البحث في الويب 0 مصادر حية — تحقّق من الاتصال",
                        "La recherche web a retourné 0 source en direct — vérifiez la connexion",
                        "Web search returned 0 live sources — check connection",
                      )
                    : qLabel
                      ? tr(
                          `البحث عن «${qLabel}»`,
                          `Recherche « ${qLabel} »`,
                          `Searched «${qLabel}»`,
                        )
                      : displayTool,
                results: mappedResults,
              });
              if (plannedQueries && plannedQueries.length > 1 && mappedResults.length > 0) {
                plannedQueries.slice(1).forEach((subQ, qIdx) => {
                  const cleanSubQ = extractCleanSearchQuery(subQ, undefined, 120);
                  if (!cleanSubQ) return;
                  upsertActivity({
                    id: `${actId}_q_${qIdx + 1}`,
                    type: "web_search",
                    status: "done",
                    query: cleanSubQ,
                    label: cleanSubQ.slice(0, 80),
                  });
                });
              }
              if (pages && pages.length > 0) {
                pages.forEach((p, idx) => {
                  upsertActivity({
                    id: `${actId}_page_${idx}`,
                    type: "page_read",
                    status: "done",
                    label: p.title || p.domain,
                    domain: p.domain,
                    url: sanitizeExternalUrl(p.url) || undefined,
                  });
                });
              }
            }

            toolResultMessages.push({
              role: "tool",
              toolCallId: tc.id,
              toolName: tc.name,
              content: result.outputText.slice(0, 9000),
            });
            continue;
          }

          const route = mcpBundle.routeMap.get(tc.name);
          const chipId = `${tc.id}_${round}`;
          const displayTool = route?.originalToolName ?? tc.name;
          const displayServer = route?.server.name ?? "MCP";
          const chip: ChatToolExecutionChip = {
            id: chipId,
            serverName: displayServer,
            toolName: displayTool,
            status: "running",
          };
          collectedToolChips.push(chip);
          syncTurnMetaToUi();

          const isAgentMcp = isAiAgentMcpServer(route?.server);
          const mcpActId = `tool_${tc.id}_${round}`;
          const mcpRunningLabel = isAgentMcp
            ? tr(
                formatAgentMcpActivityLabel(route?.server, displayTool, "ar"),
                formatAgentMcpActivityLabel(route?.server, displayTool, "fr"),
                formatAgentMcpActivityLabel(route?.server, displayTool, "en"),
              )
            : tr(
                `تشغيل أداة: ${displayTool}`,
                `Exécution : ${displayTool}`,
                `Running MCP tool: ${displayTool}`,
              );
          const mcpDoneLabel = isAgentMcp
            ? tr(
                formatAgentMcpActivityLabel(route?.server, displayTool, "ar"),
                formatAgentMcpActivityLabel(route?.server, displayTool, "fr"),
                formatAgentMcpActivityLabel(route?.server, displayTool, "en"),
              )
            : `${displayServer} · ${displayTool}`;
          upsertActivity({
            id: mcpActId,
            type: "tool_call",
            status: "running",
            label: mcpRunningLabel,
            detail: displayServer,
          });

          try {
            if (!route) {
              throw new Error(`Tool "${tc.name}" is not available or disabled.`);
            }
            if (shouldRequireMcpToolApproval(route.server)) {
              const approved = await requestNativeMcpApproval({
                serverName: route.server.name,
                toolName: route.originalToolName,
                arguments: tc.parsedArgs,
                isGoogleFlow: isGoogleFlowServer(route.server),
              });
              if (!approved) {
                chip.status = "done";
                chip.outputPreview = tr(
                  "تم إلغاء تشغيل الأداة بناءً على طلب المستخدم.",
                  "Exécution de l'outil annulée par l'utilisateur.",
                  "Tool call cancelled by user.",
                );
                syncTurnMetaToUi();
                upsertActivity({
                  id: mcpActId,
                  type: "tool_call",
                  status: "done",
                  label: tr(
                    `تم إلغاء: ${displayTool}`,
                    `Annulé : ${displayTool}`,
                    `Cancelled tool: ${displayTool}`,
                  ),
                });
                toolResultMessages.push({
                  role: "tool",
                  toolCallId: tc.id,
                  toolName: tc.name,
                  content: JSON.stringify({
                    declined: true,
                    message: "User declined running this MCP tool call.",
                  }),
                });
                continue;
              }
            }
            const resolvedSecrets = await resolveMcpServerSecrets(
              route.server.id,
              route.server,
            );
            const res = await callRemoteMcpTool(
              toRemoteMcpConfig(route.server, resolvedSecrets),
              route.originalToolName,
              tc.parsedArgs,
              ctrl.signal,
            );
            const mediaOutput = parseMcpMediaResult(res, {
              provider: isGoogleFlowServer(route.server)
                ? "google_flow_mcp"
                : route.server.id,
              toolName: route.originalToolName,
            });
            const clipped = res.contentText.slice(0, 4500);
            chip.status = res.isError ? "error" : "done";
            chip.outputPreview = clipped.slice(0, 1200);
            if (hasRichMcpMedia(mediaOutput)) {
              chip.mediaOutput = mediaOutput;
            }
            syncTurnMetaToUi();
            upsertActivity({
              id: mcpActId,
              type: "tool_call",
              status: res.isError ? "error" : "done",
              label: mcpDoneLabel,
            });
            toolResultMessages.push({
              role: "tool",
              toolCallId: tc.id,
              toolName: tc.name,
              content: clipped || (res.isError ? "Tool returned an error." : "OK"),
            });
          } catch (toolErr) {
            if (ctrl.signal.aborted) {
              if (agentCheckpointId) {
                void markCheckpointStatus(agentCheckpointId, "failed").catch(() => {});
              }
              throw new ChatStreamAbortedError();
            }
            const errMsg =
              toolErr instanceof Error ? toolErr.message : "MCP tool call failed.";
            chip.status = "error";
            chip.outputPreview = errMsg;
            syncTurnMetaToUi();
            upsertActivity({
              id: mcpActId,
              type: "tool_call",
              status: "error",
              label: mcpDoneLabel,
              detail: errMsg,
            });
            toolResultMessages.push({
              role: "tool",
              toolCallId: tc.id,
              toolName: tc.name,
              content: JSON.stringify({ isError: true, error: errMsg }),
            });
          }
        }

        loopMessages = [
          ...loopMessages,
          {
            role: "assistant",
            content: roundResult.reply || "",
            toolCalls,
          },
          ...toolResultMessages,
        ];
      }

      if (agentCheckpointId) {
        void markCheckpointStatus(agentCheckpointId, "completed").catch(() => {});
      }

      // Smoothly drain any remaining buffered words (including single-shot
      // non-streaming provider responses) before finalizing.
      await pacer.markComplete();
      if (ctrl.signal.aborted || pacer.isStopped()) {
        throw new ChatStreamAbortedError();
      }

      let postMemoryText = acc;
      if (autoLearnEnabled && /<yfactory_memory_op\b/i.test(acc)) {
        try {
          const fallbackRes = await extractAndExecuteFallbackMemoryOps(acc);
          postMemoryText = fallbackRes.cleanText;
          if (fallbackRes.events.length > 0) {
            collectedMemoryEvents.push(...fallbackRes.events);
          }
        } catch {
          postMemoryText = acc.replace(
            /<yfactory_memory_op\b[^>]*>[\s\S]*?<\/yfactory_memory_op>/gi,
            "",
          ).trim();
        }
      }

      const mcpParsed = extractMcpCallFromText(postMemoryText);
      if (
        mcpParsed.call &&
        effectiveAtSend.canConnectors &&
        isStillActiveSession()
      ) {
        setPendingChatMcp(mcpParsed.call);
      }
      const fileExtracted = extractAiFileCreationRequests(mcpParsed.cleanText);
      const extracted = extractAgentCommand(
        fileExtracted.cleanText,
        effectiveAtSend,
        lastUserText,
        storyAtSend,
      );
      parsedCmd = extracted.command;

      // Build REAL dedicated files requested by the AI (single pass, no duplicates)
      const builtFileRefs: StoredGeneratedFileRef[] = [];
      const failedFileTitles: string[] = [];
      let fileCreationCancelled = false;

      if (fileExtracted.files.length > 0) {
        const totalFiles = fileExtracted.files.length;
        for (let i = 0; i < totalFiles; i += 1) {
          if (ctrl.signal.aborted || !isStillActiveSession()) {
            fileCreationCancelled = true;
            break;
          }
          const spec = fileExtracted.files[i]!;
          const buildingLabel =
            totalFiles > 1
              ? tr(
                  `إنشاء وحفظ الملفات (${i + 1}/${totalFiles})`,
                  `Création des fichiers (${i + 1}/${totalFiles})`,
                  `Creating & saving files (${i + 1}/${totalFiles})`,
                )
              : tr(
                  "إنشاء وحفظ الملف",
                  "Création et enregistrement du fichier",
                  "Creating & saving file",
                );

          upsertActivity({
            id: "create_files",
            type: "file_created",
            status: "running",
            label: buildingLabel,
            detail: `${spec.title}.${spec.format}`,
          });
          if (isStillActiveSession()) {
            const actSnap = liveActivity;
            setMessages((cur) =>
              cur.map((m) =>
                m.id === aid
                  ? {
                      ...m,
                      text: extracted.cleanText,
                      ...(actSnap.length > 0 ? { activitySteps: actSnap } : {}),
                    }
                  : m,
              ),
            );
          }

          try {
            const built = await createAndPersistChatFile({
              title: spec.title,
              content: spec.content,
              format: spec.format,
              conversationId: pinnedConvId,
              getIdToken,
            });
            if (isStillActiveSession()) {
              setGenFileCache((prev) => ({
                ...prev,
                [built.meta.id]: { file: built.file, localUrl: built.localUrl },
              }));
            }
            builtFileRefs.push(built.meta);
          } catch {
            failedFileTitles.push(`${spec.title}.${spec.format}`);
          }

          if (ctrl.signal.aborted || !isStillActiveSession()) {
            if (i + 1 < totalFiles) fileCreationCancelled = true;
            break;
          }
        }

        if (fileCreationCancelled) {
          upsertActivity({
            id: "create_files",
            type: "file_created",
            status: "error",
            label: tr("توقف إنشاء الملف", "Création interrompue", "File creation stopped"),
          });
        } else if (builtFileRefs.length > 0 && failedFileTitles.length === 0) {
          const namesSummary = builtFileRefs.map((f) => f.name).join(isAr ? "، " : ", ");
          upsertActivity({
            id: "create_files",
            type: "file_created",
            status: "done",
            label:
              builtFileRefs.length === 1
                ? tr(`تم إنشاء الملف: ${namesSummary}`, `Fichier créé : ${namesSummary}`, `Created file: ${namesSummary}`)
                : tr(
                    `تم إنشاء ${builtFileRefs.length} ملفات`,
                    `${builtFileRefs.length} fichiers créés`,
                    `Created ${builtFileRefs.length} files`,
                  ),
            detail: namesSummary,
          });
        } else if (builtFileRefs.length === 0 && failedFileTitles.length > 0) {
          upsertActivity({
            id: "create_files",
            type: "file_created",
            status: "error",
            label: tr(
              `تعذّر إنشاء الملف: ${failedFileTitles.join("، ")}`,
              `Échec : ${failedFileTitles.join(", ")}`,
              `Could not create: ${failedFileTitles.join(", ")}`,
            ),
          });
        } else if (builtFileRefs.length > 0) {
          upsertActivity({
            id: "create_files",
            type: "file_created",
            status: "done",
            label: tr(
              `تم إنشاء ${builtFileRefs.length} من ${totalFiles} ملفات`,
              `${builtFileRefs.length}/${totalFiles} fichiers créés`,
              `Created ${builtFileRefs.length} of ${totalFiles} files`,
            ),
          });
        }
      } else if (sawFileBlock) {
        upsertActivity({
          id: "create_files",
          type: "file_created",
          status: "error",
          label: tr(
            "تعذّر قراءة بيانات الملف",
            "Impossible de lire le fichier",
            "Could not parse file block",
          ),
        });
      }

      const rawVisibleText =
        extracted.cleanText.trim() ||
        (builtFileRefs.length > 0
          ? tr(
              `تم إنشاء ${builtFileRefs.length === 1 ? "الملف المطلوب" : `${builtFileRefs.length} ملفات`} بنجاح. يمكنك المعاينة أو التنزيل مباشرةً أدناه.`,
              `${builtFileRefs.length} fichier(s) créé(s) avec succès. Vous pouvez prévisualiser ou télécharger ci-dessous.`,
              `Created ${builtFileRefs.length} file(s) as requested. You can preview or download below.`,
            )
          : "");
      const rawCodeNormalizedText =
        effectiveAtSend.canCodeVideo && rawVisibleText
          ? normalizeCodeVideoFences(rawVisibleText)
          : rawVisibleText;
      const { cleanText: finalVisibleText, followUps: parsedFollowUps } =
        extractFollowUpsAndCleanText(rawCodeNormalizedText);

      const thinkingDurationMs = Math.max(
        1000,
        (firstTokenAt ?? Date.now()) - streamStartedAt,
      );
      const textSources = extractRealSourcesFromText(finalVisibleText);
      const realSources: StoredChatSource[] = buildTurnSources(
        collectedYSearchSources,
        textSources,
        finalVisibleText,
      );
      const researchThreadId = pinnedConvId || activeIdRef.current;
      if (researchThreadId && collectedYSearchResponses.length > 0) {
        for (const yRes of collectedYSearchResponses) {
          void saveConversationResearchMemory(researchThreadId, yRes).catch(() => {});
        }
      }
      // Settle any lingering running activity entries cleanly
      if (activityFlushRaf !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(activityFlushRaf);
        activityFlushRaf = null;
      }
      liveActivity = liveActivity.map((s) =>
        s.status === "running" ? { ...s, status: "done" as const } : s,
      );
      const persistedTimelineJson = buildPersistedTimelineJson();
      if (fileCreationCancelled) parsedCmd = null;
      finalMsgs = [
        ...hist,
        {
          id: aid,
          role: "assistant",
          text: finalVisibleText,
          modelName: modelLabel,
          ...(realSources.length > 0 ? { sources: realSources } : {}),
          ...(parsedFollowUps.length > 0 ? { followUps: parsedFollowUps } : {}),
          ...(activeSearchModeUsed
            ? {
                searchMode: activeSearchModeUsed,
                searchModeUsed: activeSearchModeUsed,
                isDeepResearch: activeSearchModeUsed === "deep",
              }
            : {
                searchMode: "off" as const,
                isDeepResearch: false,
              }),
          ...(collectedGeneratedImages.length > 0
            ? { generatedImages: collectedGeneratedImages }
            : {}),
          ...(builtFileRefs.length > 0 ? { generatedFiles: builtFileRefs } : {}),
          ...(collectedActionCards.length > 0 ? { actionCards: collectedActionCards } : {}),
          ...(collectedMemoryEvents.length > 0
            ? { memoryEvents: collectedMemoryEvents }
            : {}),
          ...(collectedMiniAppEvents.length > 0
            ? { miniAppEvents: collectedMiniAppEvents }
            : {}),
          ...(collectedToolChips.length > 0
            ? { toolExecutions: collectedToolChips }
            : {}),
          ...(liveSteps.length > 0 ? { progressSteps: liveSteps } : {}),
          ...(liveActivity.length > 0 ? { activitySteps: liveActivity } : {}),
          ...(persistedTimelineJson ? { timelineStepsJson: persistedTimelineJson } : {}),
          thinkingDurationMs,
          ...(fileCreationCancelled ? { stopped: true } : {}),
          ...(parsedCmd
            ? { agentAction: { command: parsedCmd, status: "running" as const } }
            : {}),
          feedback: null,
          createdAt: ats,
        },
      ];
      hasAssistantInFinal = true;
      if (isStillActiveSession()) setMessages(finalMsgs);
    } catch (err) {
      if (activityFlushRaf !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(activityFlushRaf);
        activityFlushRaf = null;
      }
      if (agentCheckpointId) {
        void markCheckpointStatus(agentCheckpointId, "failed").catch(() => {});
      }
      const aborted =
        err instanceof ChatStreamAbortedError ||
        ctrl.signal.aborted ||
        pacer.isStopped();
      const frozenDisplayed = pacer.stop();
      const thinkingDurationMs = Math.max(
        1000,
        (firstTokenAt ?? Date.now()) - streamStartedAt,
      );
      const code: ChatFailureCode =
        err instanceof ChatApiError ? err.code : "timeout";
      const extraDetail =
        err instanceof ChatApiError && err.detail ? err.detail : "";
      const diagBlock =
        err instanceof ChatApiError && err.diagnostics
          ? formatDirectTransportDiagnostics(err.diagnostics, locale)
          : "";
      const baseErrLabel = t(`chat:${code}`);
      const failDetail = aborted
        ? tr("أوقف المستخدم التوليد", "Génération arrêtée par l'utilisateur", "Stopped by user")
        : diagBlock
          ? `${baseErrLabel}\n${diagBlock}`
          : extraDetail && extraDetail !== baseErrLabel
            ? `${baseErrLabel} — ${extraDetail}`
            : baseErrLabel;

      if (!aborted) {
        liveSteps = applyLiveStepEvent(liveSteps, {
          type: "fail",
          id: "request",
          label: baseErrLabel,
          detail: failDetail,
        });
      }
      liveActivity = liveActivity.map((s) =>
        s.status === "running"
          ? { ...s, status: aborted ? ("done" as const) : ("error" as const) }
          : s,
      );
      const partialTimelineJson = buildPersistedTimelineJson();

      const cleanPartial = aborted
        ? frozenDisplayed.trim() || stripStreamingActionBlocks(acc)
        : stripStreamingActionBlocks(acc);
      const partialText = cleanPartial || (aborted ? frozenDisplayed.trim() : acc.trim());

      if (partialText) {
        const partialSources = buildTurnSources(
          collectedYSearchSources,
          extractRealSourcesFromText(partialText),
          partialText,
        );
        finalMsgs = [
          ...hist,
          {
            id: aid,
            role: "assistant",
            text: partialText,
            modelName: modelLabel,
            feedback: null,
            ...(partialSources.length > 0 ? { sources: partialSources } : {}),
            ...(collectedActionCards.length > 0 ? { actionCards: collectedActionCards } : {}),
            ...(activeSearchModeUsed
              ? {
                  searchMode: activeSearchModeUsed,
                  searchModeUsed: activeSearchModeUsed,
                  isDeepResearch: activeSearchModeUsed === "deep",
                }
              : {}),
            ...(liveSteps.length > 0 ? { progressSteps: liveSteps } : {}),
            ...(liveActivity.length > 0 ? { activitySteps: liveActivity } : {}),
            ...(partialTimelineJson ? { timelineStepsJson: partialTimelineJson } : {}),
            thinkingDurationMs,
            ...(aborted ? { stopped: true } : {}),
            createdAt: ats,
          },
        ];
        hasAssistantInFinal = true;
        if (isStillActiveSession()) setMessages(finalMsgs);
      } else {
        finalMsgs = hist;
        hasAssistantInFinal = false;
        if (isStillActiveSession()) {
          setMessages([
            ...hist,
            {
              id: aid,
              role: "assistant",
              text: "",
              modelName: modelLabel,
              feedback: null,
              ...(liveSteps.length > 0 ? { progressSteps: liveSteps } : {}),
              ...(liveActivity.length > 0 ? { activitySteps: liveActivity } : {}),
              thinkingDurationMs,
              ...(aborted ? { stopped: true } : {}),
              createdAt: ats,
            },
          ]);
        }
      }

      if (!aborted && isStillActiveSession()) setFailCode(code);
    } finally {
      if (pacerRef.current === pacer) pacerRef.current = null;
      if (abortRef.current === ctrl) abortRef.current = null;

      if (hasAssistantInFinal) {
        const saveRes = await persistMsgs(finalMsgs, selModel, {
          targetConvId: pinnedConvId,
          adoptCreated: isStillActiveSession(),
        });
        if (!saveRes.ok && isStillActiveSession()) {
          showToast(ui.saveErr);
        }
      } else if (finalMsgs.length > 0 && (pinnedConvId || isStillActiveSession())) {
        await persistMsgs(finalMsgs, selModel, {
          targetConvId: pinnedConvId,
          adoptCreated: isStillActiveSession(),
        });
      }

      if (activeRunIdRef.current === aid) {
        activeRunIdRef.current = null;
        setSending(false);
        setStreamId(null);
      }
      void refreshVaultReadiness();
      if (parsedCmd && isStillActiveSession()) {
        await executeAgentCommand(aid, parsedCmd, finalMsgs, effectiveAtSend);
      }
    }

    const assistantEntry = finalMsgs.find((m) => m.id === aid);
    return assistantEntry?.text?.trim() ? assistantEntry.text : null;
  };

  const hasProcessingAtt = attachments.some(
    (a) => a.status === "processing" || a.status === "uploading",
  );
  const readyAttachments = attachments.filter((a) => a.status === "ready");

  const handleApproveChatMcp = async () => {
    if (!pendingChatMcp || chatMcpBusy) return;
    if (!effectivePermissions.canConnectors) {
      setPendingChatMcp(null);
      return;
    }
    const srv = getServerById(pendingChatMcp.serverId);
    if (!srv) {
      showToast(locale.startsWith("ar") ? "خادم MCP غير متصل." : "MCP server disconnected.");
      setPendingChatMcp(null);
      return;
    }
    setChatMcpBusy(true);
    try {
      const resolvedSecrets = await resolveMcpServerSecrets(srv.id, srv);
      const res = await callMcpServerToolApi(undefined, {
        url: srv.url,
        authToken: resolvedSecrets.authToken,
        customHeaders: resolvedSecrets.customHeaders ?? buildServerCustomHeaders(srv),
        transportMode: srv.transportMode ?? "auto",
        toolName: pendingChatMcp.toolName,
        arguments: pendingChatMcp.arguments,
      });
      const mediaOutput = parseMcpMediaResult(res, {
        provider: isGoogleFlowServer(srv) ? "google_flow_mcp" : srv.id,
        toolName: pendingChatMcp.toolName,
      });
      const summaryMsg: ChatMessage = {
        id: makeMsgId(),
        role: "user",
        text: `[MCP ${srv.name} / ${pendingChatMcp.toolName}]${res.isError ? " (error)" : ""}:\n${res.contentText.slice(0, 4500)}`,
        toolExecutions: hasRichMcpMedia(mediaOutput)
          ? [
              {
                id: makeMsgId(),
                serverName: srv.name,
                toolName: pendingChatMcp.toolName,
                status: res.isError ? "error" : "done",
                outputPreview: res.contentText.slice(0, 1200),
                mediaOutput,
              },
            ]
          : undefined,
        createdAt: Date.now(),
      };
      setPendingChatMcp(null);
      await runStream([...messages, summaryMsg]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "MCP call failed.");
    } finally {
      setChatMcpBusy(false);
    }
  };

  const handleRejectChatMcp = () => {
    setPendingChatMcp(null);
    showToast(locale.startsWith("ar") ? "تم رفض تنفيذ الأداة." : "MCP tool rejected.");
  };

  const handleOpenMiniAppById = useCallback(
    async (appId: string) => {
      try {
        const record = await getMiniApp(appId);
        if (record) {
          setActiveMiniApp(record);
        } else {
          showToast(
            locale.toLowerCase().startsWith("ar")
              ? "تعذّر العثور على هذا التطبيق."
              : "Mini-app not found.",
          );
        }
      } catch {
        showToast(
          locale.toLowerCase().startsWith("ar")
            ? "تعذّر فتح التطبيق."
            : "Could not open mini-app.",
        );
      }
    },
    [locale],
  );

  const handleEditMiniAppWithAi = useCallback(
    (app: MiniAppRecord) => {
      setActiveMiniApp(null);
      setEditingMiniApp(app);
      setChatView("chat");
      setConvsOpen(false);
      const isArLoc = locale.toLowerCase().startsWith("ar");
      const isFrLoc = locale.toLowerCase().startsWith("fr");
      const prefill = isArLoc
        ? `عدّل تطبيقي المصغّر «${app.title}» (appId: ${app.id}) باستخدام update_mini_app مع الحفاظ على البيانات المحفوظة: `
        : isFrLoc
          ? `Modifie ma mini-app « ${app.title} » (appId: ${app.id}) avec update_mini_app en conservant les données : `
          : `Update my mini-app "${app.title}" (appId: ${app.id}) using update_mini_app while keeping saved data: `;
      setDraft(prefill);
    },
    [locale],
  );

  const handleStartMiniAppFromPrompt = useCallback((promptText: string) => {
    setEditingMiniApp(null);
    setChatView("chat");
    setConvsOpen(false);
    setDraft(promptText);
  }, []);

  const handleAskAiWithNote = useCallback(
    (note: VoiceNoteRecord) => {
      setChatView("chat");
      setConvsOpen(false);
      const isArLoc = locale.toLowerCase().startsWith("ar");
      const isFrLoc = locale.toLowerCase().startsWith("fr");
      const lead = isArLoc
        ? "استخدم سياق الملاحظة الصوتية التالية للإجابة عن سؤالي:\n\n"
        : isFrLoc
          ? "Utilise le contexte de cette note vocale pour répondre :\n\n"
          : "Use the following voice note context to help me:\n\n";
      setDraft(`${lead}${formatNoteContextForChat(note)}\n\n`);
    },
    [locale],
  );

  const handleSaveCodeBlockAsMiniApp = useCallback(
    async (htmlCode: string) => {
      const isArLoc = locale.toLowerCase().startsWith("ar");
      const isFrLoc = locale.toLowerCase().startsWith("fr");
      try {
        const title = extractHtmlTitle(
          htmlCode,
          isArLoc ? "تطبيق مصغّر" : isFrLoc ? "Mini-App" : "My Mini-App",
        );
        const saved = await createMiniApp({
          title,
          description: isArLoc
            ? "تم الحفظ من المحادثة"
            : isFrLoc
              ? "Enregistré depuis le chat"
              : "Saved from chat code block",
          icon: "🧩",
          category: "utility",
          htmlCode,
        });
        setMiniAppsRefreshSeq((n) => n + 1);
        setActiveMiniApp(saved);
        showToast(
          isArLoc
            ? `تم حفظ «${saved.title}» في تطبيقاتي.`
            : isFrLoc
              ? `« ${saved.title} » enregistré dans YApps.`
              : `Saved "${saved.title}" to My Mini-Apps.`,
        );
      } catch {
        showToast(
          isArLoc
            ? "تعذّر حفظ التطبيق."
            : "Could not save mini-app.",
        );
      }
    },
    [locale],
  );

  const handleUndoMemoryEvent = async (messageId: string, event: MemoryToolEvent) => {
    if (event.undone) return;
    const lowerLoc = locale.toLowerCase();
    const isArLoc = lowerLoc.startsWith("ar");
    const isFrLoc = lowerLoc.startsWith("fr");
    const trLocal = (ar: string, fr: string, en: string) =>
      isArLoc ? ar : isFrLoc ? fr : en;
    try {
      if (event.op === "created") {
        await deleteMemory(event.recordId);
      } else if (event.op === "updated" && event.previousRecord) {
        await restoreMemoryRecord(event.previousRecord);
      } else if (event.op === "deleted" && event.deletedRecord) {
        await restoreMemoryRecord(event.deletedRecord);
      }
      setMessages((cur) =>
        cur.map((m) =>
          m.id === messageId
            ? {
                ...m,
                memoryEvents: (m.memoryEvents ?? []).map((ev) =>
                  ev.id === event.id ? { ...ev, undone: true } : ev,
                ),
              }
            : m,
        ),
      );
      showToast(
        trLocal("تم التراجع عن تعديل الذاكرة.", "Modification de mémoire annulée.", "Memory change undone."),
      );
    } catch {
      showToast(
        trLocal("تعذّر التراجع عن تعديل الذاكرة.", "Impossible d’annuler.", "Could not undo memory change."),
      );
    }
  };

  const removePastedCard = (id: string) => {
    setPastedCards((prev) => prev.filter((item) => item.id !== id));
    setPreviewPastedItem((cur) => (cur?.id === id ? null : cur));
  };

  const buildNamedImageFile = (blob: Blob, index: number, existingName?: string): File => {
    const cleanExisting = existingName?.trim();
    if (cleanExisting && cleanExisting.toLowerCase() !== "image.png" && cleanExisting.toLowerCase() !== "blob") {
      return blob instanceof File
        ? blob
        : new File([blob], cleanExisting, {
            type: blob.type || "image/png",
            lastModified: Date.now(),
          });
    }
    const rawExt = (blob.type.split("/")[1] || "png").toLowerCase().replace("jpeg", "jpg");
    const safeExt = /^[a-z0-9]+$/.test(rawExt) ? rawExt : "png";
    const suffix = index > 0 ? `-${index + 1}` : "";
    return new File([blob], `pasted-image-${Date.now()}${suffix}.${safeExt}`, {
      type: blob.type || "image/png",
      lastModified: Date.now(),
    });
  };

  const onComposerPaste = (e: ReactClipboardEvent<HTMLTextAreaElement>) => {
    const dt = e.clipboardData;
    if (dt) {
      const imageFiles: File[] = [];
      if (dt.items && dt.items.length > 0) {
        for (let i = 0; i < dt.items.length; i += 1) {
          const item = dt.items[i];
          if (item && item.kind === "file" && item.type.startsWith("image/")) {
            const rawFile = item.getAsFile();
            if (rawFile) {
              imageFiles.push(buildNamedImageFile(rawFile, imageFiles.length, rawFile.name));
            }
          }
        }
      }
      if (imageFiles.length === 0 && dt.files && dt.files.length > 0) {
        for (let i = 0; i < dt.files.length; i += 1) {
          const rawFile = dt.files[i];
          if (rawFile && rawFile.type.startsWith("image/")) {
            imageFiles.push(buildNamedImageFile(rawFile, imageFiles.length, rawFile.name));
          }
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        lastPasteHandledAtRef.current = Date.now();
        enqueueFiles(imageFiles, "image");
        return;
      }
    }

    const pastedText = dt?.getData("text/plain") ?? "";
    if (!pastedText || !shouldConvertToPastedCard(pastedText)) return;
    e.preventDefault();
    lastPasteHandledAtRef.current = Date.now();
    const card = createPastedContentItem(pastedText);
    setPastedCards((prev) => [...prev, card]);
  };

  const handlePasteFromClipboard = async () => {
    if (clipboardBusy || sending) return;
    const isAr = locale.startsWith("ar");
    const isFr = locale.startsWith("fr");

    if (typeof navigator === "undefined" || !navigator.clipboard) {
      showToast(
        isAr
          ? "الوصول إلى الحافظة غير مدعوم في هذا المتصفح."
          : isFr
            ? "L’accès au presse-papiers n’est pas pris en charge sur ce navigateur."
            : "Clipboard access is not supported in this browser.",
      );
      return;
    }

    setClipboardBusy(true);
    try {
      const imageFiles: File[] = [];
      let clipboardText = "";

      if (typeof navigator.clipboard.read === "function") {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find((type) => type.startsWith("image/"));
          if (imgType) {
            const blob = await item.getType(imgType);
            imageFiles.push(buildNamedImageFile(blob, imageFiles.length));
            continue;
          }
          if (!clipboardText && item.types.includes("text/plain")) {
            const textBlob = await item.getType("text/plain");
            clipboardText = (await textBlob.text()).trim();
          }
        }
      } else if (typeof navigator.clipboard.readText === "function") {
        clipboardText = (await navigator.clipboard.readText()).trim();
      }

      if (imageFiles.length > 0) {
        lastPasteHandledAtRef.current = Date.now();
        enqueueFiles(imageFiles, "image");
        showToast(
          isAr
            ? "تم لصق الصورة من الحافظة"
            : isFr
              ? "Image collée depuis le presse-papiers"
              : "Image pasted from clipboard",
        );
        return;
      }

      if (clipboardText) {
        lastPasteHandledAtRef.current = Date.now();
        if (shouldConvertToPastedCard(clipboardText)) {
          const card = createPastedContentItem(clipboardText);
          setPastedCards((prev) => [...prev, card]);
          showToast(
            isAr
              ? "تم لصق النص كبطاقة محتوى"
              : isFr
                ? "Texte collé en carte de contenu"
                : "Text pasted as content card",
          );
        } else {
          setDraft((prev) =>
            prev.trim() ? `${prev.trim()}\n${clipboardText}` : clipboardText,
          );
          requestAnimationFrame(() => inputRef.current?.focus());
        }
        return;
      }

      showToast(
        isAr
          ? "الحافظة فارغة"
          : isFr
            ? "Le presse-papiers est vide"
            : "Clipboard is empty",
      );
    } catch {
      showToast(
        isAr
          ? "تعذر قراءة الحافظة. تأكد من منح الإذن أو الصق مباشرة."
          : isFr
            ? "Impossible de lire le presse-papiers. Vérifiez l’autorisation."
            : "Could not read clipboard. Check permission or paste directly.",
      );
    } finally {
      setClipboardBusy(false);
    }
  };

  const onComposerChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = e.target.value;
    // Android mobile keyboards sometimes insert clipboard chips directly via onChange
    // without populating clipboardData on onPaste. Catch large single-step insertions.
    if (Date.now() - lastPasteHandledAtRef.current > 150) {
      const extracted = extractLargeInsertedPaste(draft, nextValue);
      if (extracted) {
        const card = createPastedContentItem(extracted.pastedText);
        setPastedCards((prev) => [...prev, card]);
        setDraft(extracted.remainingText);
        return;
      }
    }
    setDraft(nextValue);
  };

  const handleSendVoicePrompt = async (spokenText: string): Promise<string | null> => {
    const clean = spokenText.trim();
    if (!clean || sending) return null;
    if (models.length === 0 || !selModel) {
      setFailCode("missing_key");
      return null;
    }
    const uMsg: ChatMessage = {
      id: makeMsgId(),
      role: "user",
      text: clean,
      createdAt: Date.now(),
    };
    setEditId(null);
    setMenu(null);
    return await runStream([...messages, uMsg]);
  };

  const handleStartProjectConversation = (
    project: ProjectRecord,
    promptText: string,
  ) => {
    const clean = promptText.trim();
    if (!clean) return;
    startNewChat(project);
    if (models.length === 0 || !selModel) {
      setDraft(clean);
      setFailCode("missing_key");
      return;
    }
    const uMsg: ChatMessage = {
      id: makeMsgId(),
      role: "user",
      text: clean,
      createdAt: Date.now(),
    };
    void runStream([uMsg], undefined, undefined, project);
  };

  const handleScreenPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (navDrawerOpen || sheetOpen || pickerOpen || projectPickerTarget) return;
    if (e.pointerType !== "touch") return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, pre, code, table, [data-no-drawer-swipe]")) {
      return;
    }
    // Leave 0..24px for Android system edge back-swipe; accept 24px..84px from logical start edge
    const distFromStart = isRtl ? window.innerWidth - e.clientX : e.clientX;
    if (distFromStart >= 24 && distFromStart <= 84) {
      edgeSwipeRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
      };
    } else {
      edgeSwipeRef.current = null;
    }
  };

  const handleScreenPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const gesture = edgeSwipeRef.current;
    edgeSwipeRef.current = null;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    const dx = e.clientX - gesture.startX;
    const dy = Math.abs(e.clientY - gesture.startY);
    const inwardDelta = isRtl ? -dx : dx;
    if (inwardDelta >= 56 && inwardDelta > dy * 1.6) {
      setMenu(null);
      setNavDrawerOpen(true);
      void refreshConvs();
    }
  };

  const submitDraft = async () => {
    if (sending || hasProcessingAtt) return;
    const rawText = draft.trim();
    const pendingPastes = pastedCards;

    if (!rawText && readyAttachments.length === 0 && pendingPastes.length === 0) return;
    if (models.length === 0 || !selModel) {
      setFailCode("missing_key");
      return;
    }

    const displayText =
      rawText || (pendingPastes.length > 0 ? "" : ui.imgOnlyPrompt);
    const readyImgs = readyAttachments
      .filter((a) => a.kind === "image" && a.image)
      .map((a) => a.image!);
    const previewImgs = readyAttachments
      .filter((a) => a.kind === "image" && a.previewUrl)
      .map((a) => a.previewUrl!);
    const fileSuffix = buildFileContextSuffix(readyAttachments);

    const attMeta: StoredChatAttachmentMeta[] = [
      ...readyAttachments.map((a) => ({
        ...(a.attachmentId ? { id: a.attachmentId } : {}),
        kind: a.kind,
        name: a.name,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        ...(a.remoteUrl
          ? { url: a.remoteUrl }
          : a.kind === "video" && a.previewUrl
            ? { url: a.previewUrl }
            : {}),
        ...(a.textPreview ? { textPreview: a.textPreview } : {}),
        ...(a.mediaMeta ? { mediaMeta: a.mediaMeta } : {}),
      })),
      ...(effectivePermissions.canStories && attachedStory
        ? [
            {
              kind: "story" as const,
              name: attachedStory.storyName || ui.storyAttached,
            },
          ]
        : []),
    ];

    const uMsg: ChatMessage = {
      id: makeMsgId(),
      role: "user",
      text: displayText,
      ...(attMeta.length > 0 ? { attachments: attMeta } : {}),
      ...(pendingPastes.length > 0 ? { pastedContents: pendingPastes } : {}),
      ...(previewImgs.length > 0 ? { previewImages: previewImgs } : {}),
      createdAt: Date.now(),
    };
    setDraft("");
    setAttachments([]);
    setPastedCards([]);
    setEditId(null);
    setMenu(null);
    await runStream([...messages, uMsg], readyImgs, fileSuffix);
  };

  const onSubmitForm = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void submitDraft();
  };

  const onComposerKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      e.preventDefault();
      void submitDraft();
    }
  };

  const copyText = async (text: string, iconId?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (iconId) {
        setCopiedId(iconId);
        window.setTimeout(() => {
          setCopiedId((c) => (c === iconId ? null : c));
        }, 1800);
      } else {
        showToast(ui.copied);
      }
    } catch {
      // ignore
    }
  };

  const shareText = async (text: string, title?: string) => {
    try {
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function"
      ) {
        await navigator.share({ ...(title ? { title } : {}), text });
        return;
      }
      await navigator.clipboard.writeText(text);
      showToast(ui.shared);
    } catch {
      // ignore
    }
  };

  const downloadGenImage = (url: string, idx: number) => {
    void import("@/lib/yfactoryExportBus").then(
      ({ buildUniqueExportFilename, openYFactoryExportSheet }) => {
        openYFactoryExportSheet({
          title: `YFactory Image ${idx + 1}`,
          baseFilename: `yfactory-image-${idx + 1}`,
          extension: "png",
          formatBadge: "PNG",
          mimeType: "image/png",
          prepare: async () => {
            const resp = await fetch(url);
            if (!resp.ok) throw new Error("Could not load image");
            const blob = await resp.blob();
            const ext =
              blob.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
            return {
              blob,
              filename: buildUniqueExportFilename(`yfactory-image-${idx + 1}`, ext),
              mimeType: blob.type || "image/png",
            };
          },
        });
      },
    );
  };

  const speechSupported = isSpeechSynthesisSupported();

  const readAloud = (msg: ChatMessage) => {
    if (!isSpeechSynthesisSupported()) {
      return;
    }
    const synth = window.speechSynthesis;
    if (speakId === msg.id) {
      synth.cancel();
      setSpeakId(null);
      return;
    }
    synth.cancel();
    const utt = new SpeechSynthesisUtterance(msg.text);
    const detectedLang = speechLang(msg.text, locale);
    const preferredVoice = findPreferredSpeechVoice(detectedLang);
    if (preferredVoice) {
      utt.voice = preferredVoice;
      utt.lang = preferredVoice.lang || detectedLang;
    } else {
      utt.lang = detectedLang;
    }
    utt.onend = () => setSpeakId((c) => (c === msg.id ? null : c));
    utt.onerror = () => setSpeakId((c) => (c === msg.id ? null : c));
    setSpeakId(msg.id);
    synth.speak(utt);
  };

  const setFeedback = (id: string, val: "like" | "dislike") => {
    const next = messages.map((m) =>
      m.id === id ? { ...m, feedback: m.feedback === val ? null : val } : m,
    );
    setMessages(next);
    if (activeIdRef.current) void persistMsgs(next);
  };

  const toggleBookmark = (id: string) => {
    let savedNow = false;
    const next = messages.map((m) => {
      if (m.id !== id) return m;
      savedNow = !m.bookmarked;
      return { ...m, bookmarked: savedNow };
    });
    setMessages(next);
    if (activeIdRef.current) void persistMsgs(next);
    showToast(
      savedNow
        ? locale.startsWith("ar")
          ? "تم حفظ الإجابة في المفضلة."
          : "Saved reply to favorites."
        : locale.startsWith("ar")
          ? "تمت إزالة الإجابة من المفضلة."
          : "Removed from favorites.",
    );
  };

  const regenerateMsg = async (aid: string) => {
    if (sending) return;
    setMenu(null);
    const idx = messages.findIndex((m) => m.id === aid);
    if (idx <= 0) return;
    const target = messages[idx];
    let userIdx = -1;
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === "user") {
        userIdx = i;
        break;
      }
    }
    if (userIdx < 0) return;
    const base = messages.slice(0, userIdx + 1);
    const prevUser = base[base.length - 1];
    if (!prevUser || prevUser.role !== "user") return;
    await runStream(base, undefined, undefined, undefined, {
      allowCooldownFallback: true,
    });
  };

  const handleDeepenFromMessage = async (aid: string) => {
    if (sending) return;
    const idx = messages.findIndex((m) => m.id === aid);
    if (idx <= 0) return;
    let userIdx = -1;
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === "user") {
        userIdx = i;
        break;
      }
    }
    if (userIdx < 0) return;
    const base = messages.slice(0, userIdx + 1);
    const prevUser = base[base.length - 1];
    if (!prevUser || prevUser.role !== "user") return;
    await runStream(base, undefined, undefined, undefined, {
      allowCooldownFallback: true,
      ysearchModeOverride: "deep",
    });
  };

  const handleSendFollowUp = async (question: string) => {
    const clean = question.trim();
    if (!clean || sending) return;
    if (models.length === 0 || !selModel) {
      setFailCode("missing_key");
      return;
    }
    const uMsg: ChatMessage = {
      id: makeMsgId(),
      role: "user",
      text: clean,
      createdAt: Date.now(),
    };
    setEditId(null);
    setMenu(null);
    await runStream([...messages, uMsg]);
  };

  const retryLast = async () => {
    if (sending) return;
    let idx = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === "user") {
        idx = i;
        break;
      }
    }
    if (idx < 0) return;
    const base = messages.slice(0, idx + 1);
    await runStream(base, undefined, undefined, undefined, {
      allowCooldownFallback: true,
    });
  };

  const startEdit = (msg: ChatMessage) => {
    if (sending) return;
    setMenu(null);
    setEditId(msg.id);
    setEditText(msg.text);
  };

  const saveEdit = async (id: string) => {
    const trimmed = editText.trim();
    if (!trimmed || sending) return;
    const idx = messages.findIndex((m) => m.id === id);
    if (idx < 0) return;
    const next: ChatMessage[] = [
      ...messages.slice(0, idx),
      { ...messages[idx]!, text: trimmed },
    ];
    setEditId(null);
    setEditText("");
    await runStream(next);
  };

  const confirmDeleteAction = async () => {
    if (!delConfirm || delBusy) return;
    setDelBusy(true);
    try {
      if (delConfirm.kind === "message") {
        const mid = delConfirm.messageId;
        if (
          speakId === mid &&
          typeof window !== "undefined" &&
          "speechSynthesis" in window
        ) {
          window.speechSynthesis.cancel();
          setSpeakId(null);
        }
        const next = messages.filter((m) => m.id !== mid);
        setMessages(next);
        if (activeIdRef.current) await persistMsgs(next);
        setDelConfirm(null);
        return;
      }
      const cid = delConfirm.convId;
      if (getIdToken) {
        await deleteChatConversation(await getIdToken(), cid);
      }
      setConvs((prev) => prev.filter((c) => c.id !== cid));
      if (activeIdRef.current === cid) startNewChat();
      setDelConfirm(null);
    } catch {
      showToast(ui.saveErr);
    } finally {
      setDelBusy(false);
    }
  };

  const expLabels = {
    user: t("chat:userLabel"),
    assistant: t("chat:assistantLabel"),
  };

  const runExport = (
    fmt: "pdf" | "markdown" | "docx",
    title: string,
    items: ExportMessageItem[],
  ) => {
    const hasContent = items.some(
      (item) => resolveExportMessageText(item).length > 0,
    );
    if (!hasContent) {
      showToast(
        locale.startsWith("ar")
          ? "لا يوجد محتوى لتصديره في هذه المحادثة."
          : locale.startsWith("fr")
            ? "Aucun contenu à exporter dans cette conversation."
            : "No content to export in this conversation.",
      );
      return;
    }
    if (fmt === "markdown") exportAsMarkdown(title, items, expLabels);
    else if (fmt === "docx") exportAsDocx(title, items, expLabels);
    else exportAsPdf(title, items, expLabels);
  };

  const exportConv = async (
    cid: string,
    fmt: "pdf" | "markdown" | "docx",
  ) => {
    setMenu(null);
    setNavDrawerOpen(false);
    if (cid === activeIdRef.current) {
      runExport(fmt, convTitle || ui.untitled, messages);
      return;
    }
    if (!getIdToken) return;
    try {
      const d = await getChatConversation(await getIdToken(), cid);
      runExport(fmt, d.title, d.messages);
    } catch {
      showToast(ui.saveErr);
    }
  };

  const shareConv = async (cid: string | null) => {
    setMenu(null);
    if (!cid || cid === activeIdRef.current) {
      if (messages.length === 0) return;
      const txt = buildConversationPlainText(
        convTitle || ui.untitled,
        messages,
        expLabels,
      );
      await shareText(txt, convTitle || ui.untitled);
      return;
    }
    if (!getIdToken) return;
    try {
      const d = await getChatConversation(await getIdToken(), cid);
      const txt = buildConversationPlainText(d.title, d.messages, expLabels);
      await shareText(txt, d.title);
    } catch {
      showToast(ui.saveErr);
    }
  };

  const togglePin = async (cid: string, pinned: boolean) => {
    setMenu(null);
    if (!getIdToken) return;
    try {
      const upd = await updateChatConversation(await getIdToken(), cid, {
        pinned: !pinned,
      });
      setConvs((prev) =>
        sortConvs([upd, ...prev.filter((x) => x.id !== upd.id)]),
      );
      if (activeIdRef.current === cid) setConvPinned(upd.pinned);
    } catch {
      showToast(ui.saveErr);
    }
  };

  const submitModal = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!textModal || modalBusy || !getIdToken) return;
    const val = textModal.value.trim();
    if (textModal.kind === "rename" && !val) return;
    setModalBusy(true);
    try {
      const patch =
        textModal.kind === "rename"
          ? { title: val }
          : { projectName: val || null };
      const upd = await updateChatConversation(
        await getIdToken(),
        textModal.convId,
        patch,
      );
      setConvs((prev) =>
        sortConvs([upd, ...prev.filter((x) => x.id !== upd.id)]),
      );
      if (activeIdRef.current === textModal.convId) {
        setConvTitle(upd.title);
        setConvProject(upd.projectName);
      }
      setTextModal(null);
    } catch {
      showToast(ui.saveErr);
    } finally {
      setModalBusy(false);
    }
  };

  const addHomeScreen = async () => {
    setMenu(null);
    const ev = installRef.current;
    if (ev) {
      try {
        await ev.prompt();
        await ev.userChoice;
        installRef.current = null;
        return;
      } catch {
        // fallback
      }
    }
    setHomeModal(true);
  };

  const openUserMenu = (e: ReactMouseEvent<HTMLElement>, m: ChatMessage) => {
    if (sending) return;
    const p = calcMenuPos(e.currentTarget, 196, 152, isRtl);
    setMenu({
      kind: "user",
      messageId: m.id,
      top: p.top,
      left: p.left,
      anchorRect: p.anchorRect,
    });
  };

  const openAsstMenu = (
    e: ReactMouseEvent<HTMLButtonElement>,
    m: ChatMessage,
  ) => {
    const p = calcMenuPos(e.currentTarget, 212, 276, isRtl);
    setMenu({
      kind: "assistant",
      messageId: m.id,
      top: p.top,
      left: p.left,
      anchorRect: p.anchorRect,
    });
  };

  const openHeadMenu = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const p = calcMenuPos(e.currentTarget, 224, 396, isRtl);
    setMenu({
      kind: "header",
      top: p.top,
      left: p.left,
      anchorRect: p.anchorRect,
    });
  };

  const openConvMenu = (
    e: ReactMouseEvent<HTMLButtonElement>,
    cid: string,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const p = calcMenuPos(e.currentTarget, 216, 360, isRtl);
    setMenu((prev) =>
      prev?.kind === "conv" && prev.convId === cid
        ? null
        : {
            kind: "conv",
            convId: cid,
            top: p.top,
            left: p.left,
            anchorRect: p.anchorRect,
          },
    );
  };

  const isArChat = locale.startsWith("ar");
  const isFrChat = locale.startsWith("fr");

  const videoSupported = modelSupportsVideoInput(selModel);

  const pastedContentLabel = isArChat
    ? "محتوى ملصوق"
    : isFrChat
      ? "Contenu collé"
      : "Pasted content";

  const optionLabel = (key: string) => {
    if (key === "pasteClipboard") {
      return isArChat
        ? "لصق من الحافظة"
        : isFrChat
          ? "Coller du presse-papiers"
          : "Paste from clipboard";
    }
    if (key === "recordVideo") {
      return isArChat
        ? "تسجيل فيديو"
        : isFrChat
          ? "Enregistrer une vidéo"
          : "Record video";
    }
    if (key === "addLink") {
      return isArChat
        ? "إضافة رابط"
        : isFrChat
          ? "Ajouter un lien"
          : "Add link";
    }
    return t(`chat:options.${key}`);
  };

  const openChatConnectorsHub = () => {
    if (onOpenConnectors) onOpenConnectors();
    else setLocalConnectorsOpen(true);
  };

  // Working tools ONLY — "More" view and non-working "Coming soon" items removed cleanly
  const addSheetOptions = [
    { key: "pasteClipboard", icon: <ClipboardPaste size={20} aria-hidden="true" /> },
    { key: "files", icon: <Folder size={20} aria-hidden="true" /> },
    { key: "photos", icon: <Image size={20} aria-hidden="true" /> },
    { key: "camera", icon: <Camera size={20} aria-hidden="true" /> },
    { key: "recordVideo", icon: <Video size={20} aria-hidden="true" /> },
    { key: "addLink", icon: <Link2 size={20} aria-hidden="true" /> },
    { key: "myStories", icon: <BookOpen size={20} aria-hidden="true" /> },
    { key: "connectors", icon: <Puzzle size={20} aria-hidden="true" /> },
  ] as const;

  const hasComposerContent =
    draft.trim().length > 0 ||
    readyAttachments.length > 0 ||
    pastedCards.length > 0;

  const canRetry = Boolean(
    (customErr || (failCode && failCode !== "missing_key")) &&
      (imgGenMode || models.length > 0) &&
      messages.some((m) => m.role === "user"),
  );
  const canSendNow =
    !hasProcessingAtt &&
    (imgGenMode
      ? draft.trim().length > 0 || pastedCards.length > 0
      : hasComposerContent && models.length > 0 && Boolean(selModel));

  const statusCls = modelsBusy
    ? "is-loading"
    : !selModel
      ? "is-unavailable"
      : selModelReadiness.readiness === "ready"
        ? "is-ready"
        : selModelReadiness.readiness === "cooldown"
          ? "is-cooldown"
          : "is-unavailable";
  const statusLbl = modelsBusy
    ? ui.modelLoading
    : !selModel
      ? ui.modelOff
      : selModelReadiness.readiness === "ready"
        ? ui.modelReady
        : selModelReadiness.readiness === "cooldown"
          ? isArChat
            ? `تهدئة (${selModelReadiness.retryAfterSec ?? 1}ث)`
            : isFrChat
              ? `Pause (${selModelReadiness.retryAfterSec ?? 1}s)`
              : `Cooldown (${selModelReadiness.retryAfterSec ?? 1}s)`
          : ui.modelOff;

  const filteredConvs = convs.filter((c) => {
    const q = convSearch.trim().toLocaleLowerCase();
    if (!q) return true;
    return (
      c.title.toLocaleLowerCase().includes(q) ||
      c.lastMessagePreview.toLocaleLowerCase().includes(q) ||
      (c.projectName ?? "").toLocaleLowerCase().includes(q)
    );
  });
  const pinnedList = filteredConvs.filter((c) => c.pinned);
  const recentList = filteredConvs.filter((c) => !c.pinned);

  // Keep the popover mounted for its exit transition (GPU-only fade/scale).
  const renderMenu = menu ?? lingerMenu;
  const menuClosing = !menu && lingerMenu !== null;
  const menuMsg =
    renderMenu && (renderMenu.kind === "user" || renderMenu.kind === "assistant")
      ? messages.find((m) => m.id === renderMenu.messageId) ?? null
      : null;
  const menuConv =
    renderMenu && renderMenu.kind === "conv"
      ? convs.find((c) => c.id === renderMenu.convId) ?? null
      : null;

  const headerTitle = activeConvId
    ? convTitle || ui.untitled
    : t("chat:title");

  const modelsRef = useRef(models);
  modelsRef.current = models;
  const openConvMenuRef = useRef(openConvMenu);
  openConvMenuRef.current = openConvMenu;

  const handleOpenConvById = useCallback(
    (convId: string) => {
      void openConv(convId, modelsRef.current);
    },
    [openConv],
  );

  const handleOpenConvMenuStable = useCallback(
    (e: ReactMouseEvent<HTMLButtonElement>, convId: string) => {
      openConvMenuRef.current(e, convId);
    },
    [],
  );

  const renderConvRow = (conv: ChatConversationSummary) => (
    <MemoConversationRow
      key={conv.id}
      conv={conv}
      isActive={conv.id === activeConvId}
      timeLabel={relTime(conv.updatedAt, ui)}
      moreOptsLabel={ui.moreOpts}
      onOpen={handleOpenConvById}
      onOpenMenu={handleOpenConvMenuStable}
    />
  );

  const renderMessageRowRef = useRef<
    (msg: ChatMessage, isStr: boolean, isEd: boolean) => ReactNode
  >(() => null);
  const genFileCacheSize = Object.keys(genFileCache).length;

  return (
    <section
      className="chat-screen"
      dir={isRtl ? "rtl" : "ltr"}
      aria-label={t("chat:title")}
      data-testid="chat-screen"
      onPointerDown={handleScreenPointerDown}
      onPointerUp={handleScreenPointerUp}
    >
      {/* Hidden native inputs for Photos and Text/Code Files (Camera uses InAppCameraModal) */}
      <input
        ref={photoRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        className="chat-hidden-input"
        onChange={(e) => onFileInputChange(e, "image")}
      />
      <input
        ref={fileRef}
        type="file"
        accept={[
          ".pdf",
          ".docx",
          ".xlsx",
          ".pptx",
          ".txt",
          ".md",
          ".csv",
          ".tsv",
          ".json",
          ".xml",
          ".yaml",
          ".yml",
          ".html",
          ".css",
          ".js",
          ".ts",
          ".tsx",
          ".py",
          ".sql",
          ".log",
          ".mp3",
          ".wav",
          ".m4a",
          ".ogg",
          ".mp4",
          ".webm",
          ".mov",
          "application/pdf",
          "text/*",
          "image/*",
          "audio/*",
          "video/*",
        ].join(",")}
        multiple
        className="chat-hidden-input"
        onChange={(e) => onFileInputChange(e)}
      />

      {chatView === "yapps" ? (
        <Suspense fallback={<div className="factory-empty" role="status" aria-busy="true" />}>
          <MiniAppsShelf
            locale={locale}
            refreshSignal={miniAppsRefreshSeq}
            onBack={() => setChatView("chat")}
            onLaunchApp={(app) => setActiveMiniApp(app)}
            onEditAppWithAi={handleEditMiniAppWithAi}
            onCreateWithPrompt={handleStartMiniAppFromPrompt}
          />
        </Suspense>
      ) : chatView === "ynotes" ? (
        <Suspense fallback={<div className="factory-empty" role="status" aria-busy="true" />}>
          <VoiceNotesStudio
            locale={locale}
            refreshSignal={notesRefreshSeq}
            activeModelHint={
              selModel
                ? {
                    providerId: selModel.provider,
                    modelName: selModel.modelName,
                    keyId: selModel.id,
                  }
                : undefined
            }
            onBack={() => setChatView("chat")}
            onAskAiWithNote={handleAskAiWithNote}
            onOpenProviderCenter={
              onOpenProviderCenter ? () => onOpenProviderCenter() : undefined
            }
            onNotesChanged={(count) => setNotesCount(count)}
          />
        </Suspense>
      ) : chatView === "ymotion" ? (
        <Suspense fallback={<div className="factory-empty" role="status" aria-busy="true" />}>
          <YMotionStudio
            locale={locale}
            refreshSignal={ymotionRefreshSeq}
            activeModelHint={
              selModel
                ? {
                    providerId: selModel.provider,
                    modelName: selModel.modelName,
                    keyId: selModel.id,
                  }
                : undefined
            }
            onBack={() => setChatView("chat")}
            onProjectsChanged={(count) => setYMotionCount(count)}
            onSendPromptToChat={(prompt) => {
              setChatView("chat");
              setDraft(prompt);
            }}
          />
        </Suspense>
      ) : chatView === "projects" ? (
        <Suspense fallback={<div className="factory-empty" role="status" aria-busy="true" />}>
          <ProjectsWorkspace
            dir={isRtl ? "rtl" : "ltr"}
            locale={locale}
            projects={projects}
            activeProjectId={activeProjectHubId}
            conversations={convs}
            selectedModel={selModel ?? null}
            formatRelTime={(ts) => relTime(ts, ui)}
            onOpenDrawer={() => {
              setMenu(null);
              setNavDrawerOpen(true);
              void refreshConvs();
            }}
            onSelectProject={(projectId) => setActiveProjectHubId(projectId)}
            onCreateProject={handleCreateProject}
            onUpdateProject={handleUpdateProject}
            onDeleteProject={handleDeleteProject}
            onOpenConversation={(convId) => {
              setChatView("chat");
              void openConv(convId, modelsRef.current);
            }}
            onOpenConvMenu={handleOpenConvMenuStable}
            moreOptsLabel={ui.moreOpts}
            onStartProjectConversation={handleStartProjectConversation}
            onOpenModelPicker={() => setPickerOpen(true)}
          />
        </Suspense>
      ) : (
        <>
      <header className="chat-header is-compact-single-row">
        <div className="chat-header-top">
          {convsOpen ? (
            <button
              type="button"
              className="chat-icon-button chat-back"
              onClick={() => setConvsOpen(false)}
              aria-label={t("chat:back")}
              data-testid="button-chat-back"
            >
              <ArrowLeft aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="chat-icon-button chat-drawer-trigger"
              onClick={() => {
                setMenu(null);
                setNavDrawerOpen(true);
                void refreshConvs();
              }}
              aria-label={t("chat:history")}
              title={ui.convsTitle}
              data-testid="button-chat-history"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
          )}

          {convsOpen ? (
            <div className="chat-header-title-wrap">
              <h1 className="yf-title-fade" data-testid="text-chat-title">
                {ui.convsTitle}
              </h1>
            </div>
          ) : (
            <button
              type="button"
              className="chat-header-model-pill"
              onClick={() => {
                setMenu(null);
                setPickerOpen(true);
              }}
              disabled={sending}
              aria-haspopup="dialog"
              aria-expanded={pickerOpen}
              data-testid="button-chat-model-picker"
            >
              {modelsBusy && !selModel ? (
                <OrbitPairLoader size={12} color="#f5c451" speed={1.4} />
              ) : (
                <span
                  className={`chat-header-model-dot ${statusCls}`}
                  aria-hidden="true"
                />
              )}
              <span className="chat-header-model-name" dir="ltr">
                {selModel
                  ? selModel.modelName
                  : modelsBusy
                    ? cachedModelName ||
                      (isArChat
                        ? "تحميل..."
                        : isFrChat
                          ? "Modèle..."
                          : "Model...")
                    : t("chat:noUsableModel")}
              </span>
              <ChevronDown size={14} className="chat-header-model-chevron" aria-hidden="true" />
            </button>
          )}

          {!convsOpen && (
            <div className="chat-header-actions">
              <button
                type="button"
                className="chat-icon-button"
                onClick={() => startNewChat()}
                aria-label={ui.newChat}
                title={ui.newChat}
                data-testid="button-chat-new"
              >
                <SquarePen size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="chat-icon-button chat-overflow"
                style={{ position: "relative" }}
                onClick={openHeadMenu}
                aria-label={t("chat:menu")}
                aria-haspopup="menu"
                aria-expanded={menu?.kind === "header"}
                data-testid="button-chat-menu"
              >
                <MoreVertical size={18} aria-hidden="true" />
                {activeAgentTaskCount > 0 && (
                  <span className="chat-header-dot-badge" aria-hidden="true" />
                )}
              </button>
            </div>
          )}
        </div>
      </header>

      {convsOpen ? (
        <section
          className="chat-conversations-view"
          data-testid="chat-conversations-view"
        >
          <div className="chat-conversations-toolbar">
            <div className="chat-conversations-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={convSearch}
                onChange={(e) => setConvSearch(e.target.value)}
                placeholder={ui.searchConvs}
                aria-label={ui.searchConvs}
                data-testid="input-conversations-search"
              />
              {convSearch && (
                <button
                  type="button"
                  className="yf-select-search-clear"
                  onClick={() => setConvSearch("")}
                  aria-label={ui.cancel}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="button"
              className="chat-new-chat-cta"
              onClick={() => startNewChat()}
              data-testid="button-conversations-new-chat"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{ui.newChat}</span>
            </button>
          </div>

          <div className="chat-conversations-scroll">
            {convSearch.trim() ? (
              searchLoading ? (
                <div className="chat-conversations-empty" role="status">
                  <BrokenRingLoader size={20} color="#f5c451" speed={1.3} />
                  <span>
                    {isArChat ? "جارٍ البحث في المحادثات..." : "Searching conversations..."}
                  </span>
                </div>
              ) : searchError ? (
                <div className="chat-conversations-empty" role="alert">
                  <AlertCircle size={20} aria-hidden="true" />
                  <span>
                    {isArChat
                      ? "تعذّر البحث في المحادثات حالياً."
                      : "Could not search conversations right now."}
                  </span>
                </div>
              ) : (searchResults ?? []).length === 0 ? (
                <div className="chat-conversations-empty">
                  <MessageSquare size={22} aria-hidden="true" />
                  <span>{ui.noResults}</span>
                </div>
              ) : (
                <div className="chat-conv-list" data-testid="chat-search-results">
                  {(searchResults ?? []).map((hit) => (
                    <div
                      key={hit.id}
                      role="button"
                      tabIndex={0}
                      className={`chat-conv-row ${hit.id === activeConvId ? "is-active" : ""}`}
                      onClick={() => void openConv(hit.id, models)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          void openConv(hit.id, models);
                        }
                      }}
                    >
                      <span className="chat-conv-icon" aria-hidden="true">
                        <Search size={15} />
                      </span>
                      <div className="chat-conv-info">
                        <strong dir="auto">{hit.title}</strong>
                        <p className="chat-search-snippet" dir="auto">
                          {hit.snippet}
                        </p>
                      </div>
                      <span className="chat-conv-time">
                        {relTime(hit.updatedAt, ui)}
                      </span>
                    </div>
                  ))}
                </div>
              )
            ) : convsBusy && convs.length === 0 ? (
              <div className="chat-conversations-empty" role="status">
                <BrokenRingLoader size={22} color="#f5c451" speed={1.3} />
                <span>{ui.loadingConvs}</span>
              </div>
            ) : filteredConvs.length === 0 ? (
              <div className="chat-conversations-empty">
                <MessageSquare size={22} aria-hidden="true" />
                <span>{ui.noConvs}</span>
              </div>
            ) : (
              <>
                {pinnedList.length > 0 && (
                  <div className="chat-conv-group">
                    <h2 className="chat-conv-group-title">
                      <Pin size={14} aria-hidden="true" />
                      <span>{ui.pinned}</span>
                    </h2>
                    <div className="chat-conv-list">
                      {pinnedList.map(renderConvRow)}
                    </div>
                  </div>
                )}
                {recentList.length > 0 && (
                  <div className="chat-conv-group">
                    <h2 className="chat-conv-group-title">
                      <Clock size={14} aria-hidden="true" />
                      <span>{ui.recent}</span>
                    </h2>
                    <div className="chat-conv-list">
                      {recentList.map(renderConvRow)}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      ) : (
        <>
          <section
            ref={threadRef}
            onScroll={onThreadScroll}
            onWheel={(e) => {
              if (e.deltaY < 0) {
                autoScrollRef.current = false;
              }
            }}
            className="chat-thread"
            aria-live="polite"
            data-testid="chat-thread"
          >
            {((!modelsBusy && models.length === 0) ||
              failCode === "missing_key") &&
              !imgGenMode &&
              !(messages.length === 0 && hasNoActiveProvider) && (
                <div className="chat-key-setup" role="status">
                  {failCode && failCode !== "missing_key" ? (
                    <p>{t(`chat:${failCode}`)}</p>
                  ) : (
                    <p>
                      {setupKey
                        ? t("chat:noChatModels")
                        : t("chat:missing_key")}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setupKey ? onOpenModels(setupKey) : onOpenSecrets()
                    }
                    data-testid="button-chat-open-api-keys"
                  >
                    {setupKey ? t("chat:openModels") : t("chat:openSecrets")}
                  </button>
                </div>
              )}

            {switching ? (
              <div className="chat-conversations-empty" role="status">
                <BrokenRingLoader size={22} color="#f5c451" speed={1.3} />
                <span>{ui.openingConv}</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="chat-empty chat-clean-empty" data-testid="chat-clean-empty">
                <div className="chat-greeting">
                  <div className="yf-brand-hero-mark" aria-hidden="true">
                    <img
                      src="/icon-192.png?v=5"
                      alt=""
                      width={64}
                      height={64}
                      className="yf-brand-hero-img"
                    />
                  </div>
                  <h2 className="chat-hello">{t("chat:hello")}</h2>
                  <div
                    className="mt-5 flex flex-wrap items-center justify-center gap-2.5"
                    data-testid="chat-studio-quick-links"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setConvsOpen(false);
                        setActiveProjectHubId(null);
                        setChatView("yapps");
                        setMiniAppsRefreshSeq((n) => n + 1);
                      }}
                      data-testid="quick-open-yapps"
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/10 bg-[#13151B] px-4 text-sm font-medium text-zinc-100 transition hover:border-white/20 hover:bg-[#191C24]"
                      style={{ touchAction: "manipulation" }}
                    >
                      <LayoutGrid size={16} className="text-amber-400" aria-hidden="true" />
                      <span>
                        {isArChat ? "تطبيقاتي (YApps)" : "YApps"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConvsOpen(false);
                        setActiveProjectHubId(null);
                        setChatView("ymotion");
                        setYMotionRefreshSeq((n) => n + 1);
                      }}
                      data-testid="quick-open-ymotion"
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-amber-400/35 bg-[#16181F] px-4 text-sm font-medium text-zinc-50 transition hover:border-amber-400/55 hover:bg-[#1C1F28]"
                      style={{ touchAction: "manipulation" }}
                    >
                      <Clapperboard size={16} className="text-amber-400" aria-hidden="true" />
                      <span>
                        {isArChat ? "الفيديو (YMotion)" : "YMotion"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConvsOpen(false);
                        setActiveProjectHubId(null);
                        setChatView("ynotes");
                        setNotesRefreshSeq((n) => n + 1);
                      }}
                      data-testid="quick-open-ynotes"
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/10 bg-[#13151B] px-4 text-sm font-medium text-zinc-100 transition hover:border-white/20 hover:bg-[#191C24]"
                      style={{ touchAction: "manipulation" }}
                    >
                      <Mic size={16} className="text-amber-400" aria-hidden="true" />
                      <span>
                        {isArChat ? "الملاحظات (YNotes)" : "YNotes"}
                      </span>
                    </button>
                  </div>
                  {hasNoActiveProvider && (
                    <div
                      data-testid="chat-disconnected-provider-banner"
                      className="mx-auto mt-5 flex w-full max-w-md flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#d9941e]/30 bg-[#1b1b1a]/90 px-3.5 py-2.5 text-xs text-zinc-200"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-zinc-100">
                        <Link2 size={14} className="shrink-0 text-[#d9941e]" aria-hidden="true" />
                        <span>
                          {isArChat
                            ? "لا يوجد مزوّد ذكاء اصطناعي متصل"
                            : isFrChat
                              ? "Aucun fournisseur IA connecté"
                              : "No AI provider connected"}
                        </span>
                      </span>
                      <span className="hidden text-zinc-500 sm:inline" aria-hidden="true">·</span>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {onOpenProviderCenter && (
                          <button
                            type="button"
                            onClick={() => onOpenProviderCenter()}
                            data-testid="button-chat-banner-provider-center"
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-zinc-100 transition hover:bg-white/10"
                            style={{ touchAction: "manipulation" }}
                          >
                            <span>
                              {isArChat
                                ? "إدارة مفاتيح API والنماذج"
                                : isFrChat
                                  ? "Gérer les clés API et modèles"
                                  : "Manage API Keys & Models"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="chat-messages">
                {(() => {
                  renderMessageRowRef.current = (msg, isStr, isEd) => {
                    if (msg.role === "user") {
                    return (
                      <article
                        className="chat-message chat-user-message"
                        key={msg.id}
                        data-testid={`chat-message-${msg.id}`}
                      >
                        {isEd ? (
                          <div className="chat-inline-edit">
                            <textarea
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              rows={3}
                              dir="auto"
                            />
                            <div className="chat-inline-edit-actions">
                              <button
                                type="button"
                                className="chat-edit-cancel"
                                onClick={() => {
                                  setEditId(null);
                                  setEditText("");
                                }}
                              >
                                {ui.cancel}
                              </button>
                              <button
                                type="button"
                                className="chat-edit-save"
                                disabled={!editText.trim() || sending}
                                onClick={() => void saveEdit(msg.id)}
                              >
                                {ui.saveSend}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {msg.previewImages &&
                              msg.previewImages.length > 0 && (
                                <div className="chat-user-img-grid">
                                  {msg.previewImages.map((src, i) => {
                                    const matchingImgAtt = (msg.attachments ?? []).filter(
                                      (a) => a.kind === "image",
                                    )[i];
                                    return (
                                      <button
                                        type="button"
                                        key={i}
                                        className="chat-user-img-thumb"
                                        onClick={() =>
                                          setPreviewAttachment({
                                            ...(matchingImgAtt ?? {
                                              kind: "image",
                                              name: `image-${i + 1}.jpg`,
                                              mimeType: "image/jpeg",
                                            }),
                                            localObjectUrl: src,
                                          })
                                        }
                                      >
                                        <img src={src} alt="" loading="lazy" />
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            {msg.pastedContents &&
                              msg.pastedContents.length > 0 && (
                                <div
                                  className="chat-user-pasted-cards"
                                  data-testid="chat-message-pasted-cards"
                                >
                                  {msg.pastedContents.map((paste, idx) => (
                                    <button
                                      type="button"
                                      key={paste.id || `paste-${idx}`}
                                      className="yf-pasted-card is-sent"
                                      onClick={() => setPreviewPastedItem(paste)}
                                      data-testid={`button-msg-pasted-${idx}`}
                                    >
                                      <span className="yf-pasted-card-head">
                                        <span className="yf-pasted-badge">TXT</span>
                                        <Eye
                                          size={14}
                                          className="yf-pasted-card-eye"
                                          aria-hidden="true"
                                        />
                                      </span>
                                      <strong className="yf-pasted-card-title">
                                        {pastedContentLabel}
                                      </strong>
                                      <small className="yf-pasted-card-meta">
                                        {formatPastedCardMeta(paste, locale)}
                                      </small>
                                    </button>
                                  ))}
                                </div>
                              )}
                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className="chat-user-att-cards" data-testid="chat-message-attachments">
                                {msg.attachments.map((att, i) => {
                                  const isStoryRef = att.kind === "story";
                                  return (
                                    <button
                                      type="button"
                                      className="yf-msg-att-card"
                                      key={`${att.id || att.name}-${i}`}
                                      disabled={isStoryRef}
                                      onClick={() => {
                                        if (!isStoryRef) {
                                          setPreviewAttachment(att);
                                        }
                                      }}
                                      data-testid={`button-msg-att-${i}`}
                                    >
                                      <span className="yf-msg-att-icon" aria-hidden="true">
                                        {att.kind === "story" ? (
                                          <BookOpen size={15} />
                                        ) : att.kind === "image" ? (
                                          <Image size={15} />
                                        ) : att.kind === "video" ? (
                                          <FileVideo size={15} />
                                        ) : att.kind === "audio" ? (
                                          <FileAudio size={15} />
                                        ) : (
                                          <FileText size={15} />
                                        )}
                                      </span>
                                      <span className="yf-msg-att-copy">
                                        <strong dir="auto">{att.name}</strong>
                                        <small dir="ltr">
                                          {att.sizeBytes
                                            ? formatFileSize(att.sizeBytes)
                                            : att.kind.toUpperCase()}
                                          {!isStoryRef
                                            ? isArChat
                                              ? " · اضغط للمعاينة"
                                              : " · Tap to preview"
                                            : ""}
                                        </small>
                                      </span>
                                      {!isStoryRef && (
                                        <Eye
                                          size={14}
                                          className="yf-msg-att-eye"
                                          aria-hidden="true"
                                        />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                            <div className="chat-user-row-wrap">
                              {msg.text.trim().length > 0 && (
                                <div className="chat-user-bubble chat-msg-bubble">
                                  <p className="chat-msg-body" dir="auto">
                                    {msg.text}
                                  </p>
                                </div>
                              )}
                              <button
                                type="button"
                                className="chat-user-menu-trigger"
                                onClick={(e) => openUserMenu(e, msg)}
                                aria-haspopup="menu"
                                aria-label={ui.moreOpts}
                                title={ui.moreOpts}
                              >
                                <MoreVertical size={15} aria-hidden="true" />
                              </button>
                            </div>
                          </>
                        )}
                      </article>
                    );
                  }

                  return (
                    <article
                      className="chat-message chat-assistant-message"
                      key={msg.id}
                      data-testid={`chat-message-${msg.id}`}
                    >
                      <div className="chat-assistant-head">
                        <span
                          className="chat-assistant-avatar"
                          aria-hidden="true"
                        >
                          <Sparkles size={15} />
                        </span>
                        <span className="chat-assistant-meta">
                          <strong>{t("chat:assistantLabel")}</strong>
                          {msg.modelName && (
                            <code dir="ltr">{msg.modelName}</code>
                          )}
                        </span>
                      </div>
                      <div className="chat-assistant-body chat-msg-bubble">
                        {(() => {
                          const realSteps = msg.activitySteps ?? [];
                          const activeReal = isStr
                            ? [...realSteps].reverse().find((s) => s.status === "running") ?? null
                            : null;
                          const hasLegacyFail =
                            !isStr &&
                            !msg.stopped &&
                            Boolean(msg.progressSteps?.some((s) => s.status === "failed"));

                          if (isStr) {
                            if (activeReal) {
                              const useOrbit = activeReal.type === "thinking";
                              return (
                                <button
                                  type="button"
                                  className="yf-kimi-step-trigger is-running"
                                  onClick={() => {
                                    setExpandedSummaryStep({});
                                    setSummarySheet({
                                      messageId: msg.id,
                                      title: isArChat
                                        ? "ملخص النشاط"
                                        : isFrChat
                                          ? "Résumé"
                                          : "Summary",
                                      steps: [],
                                      activitySteps: realSteps,
                                    });
                                  }}
                                  data-testid="chat-progress-steps"
                                >
                                  <span className="yf-kimi-step-left">
                                    {useOrbit ? (
                                      <OrbitPairLoader size={16} color="#f5c451" speed={1.4} />
                                    ) : (
                                      <BrokenRingLoader size={16} color="#f5c451" speed={1.3} />
                                    )}
                                    <span className="yf-kimi-step-text" dir="auto">
                                      {activeReal.label}
                                    </span>
                                  </span>
                                  <ChevronRight
                                    size={14}
                                    className="yf-kimi-step-arrow"
                                    aria-hidden="true"
                                  />
                                </button>
                              );
                            }
                            if (!msg.text) {
                              return (
                                <div
                                  className="yf-kimi-step-trigger is-running"
                                  role="status"
                                  data-testid="chat-thinking-indicator"
                                >
                                  <span className="yf-kimi-step-left">
                                    <OrbitPairLoader size={16} color="#f5c451" speed={1.4} />
                                    <span className="yf-kimi-step-text" dir="auto">
                                      {msg.modelName === "Image Generator"
                                        ? ui.generatingImg
                                        : isArChat
                                          ? "جارٍ التفكير..."
                                          : isFrChat
                                            ? "Réflexion..."
                                            : "Thinking..."}
                                    </span>
                                  </span>
                                </div>
                              );
                            }
                            return null;
                          }

                          if (realSteps.length > 0) {
                            const hasErr = realSteps.some((s) => s.status === "error") || hasLegacyFail;
                            const headline = formatActivitySummaryHeadline(realSteps, locale);
                            const triggerBtn = (
                              <button
                                type="button"
                                className={`yf-kimi-step-trigger is-${hasErr ? "failed" : "completed"}`}
                                onClick={() => {
                                  setExpandedSummaryStep({});
                                  setSummarySheet({
                                    messageId: msg.id,
                                    title: isArChat
                                      ? "ملخص النشاط"
                                      : isFrChat
                                        ? "Résumé"
                                        : "Summary",
                                    steps: [],
                                    activitySteps: realSteps,
                                  });
                                }}
                                data-testid="chat-progress-steps"
                              >
                                <span className="yf-kimi-step-left">
                                  {hasErr ? (
                                    <XCircle size={13} className="is-fail" aria-hidden="true" />
                                  ) : (
                                    <Clock size={13} className="is-ok" aria-hidden="true" />
                                  )}
                                  <span className="yf-kimi-step-text" dir="auto">
                                    {headline}
                                  </span>
                                </span>
                                <ChevronRight
                                  size={14}
                                  className="yf-kimi-step-arrow"
                                  aria-hidden="true"
                                />
                              </button>
                            );
                            if (hasErr && !msg.stopped) {
                              return (
                                <div className="yf-step-trigger-row">
                                  {triggerBtn}
                                  <button
                                    type="button"
                                    className="yf-failed-retry-btn"
                                    disabled={sending}
                                    onClick={() => void regenerateMsg(msg.id)}
                                    data-testid={`button-retry-failed-${msg.id}`}
                                  >
                                    <RotateCcw size={13} aria-hidden="true" />
                                    <span>{ui.retry}</span>
                                  </button>
                                </div>
                              );
                            }
                            return triggerBtn;
                          }

                          if (hasLegacyFail) {
                            const failStep = msg.progressSteps?.find((s) => s.status === "failed");
                            return (
                              <div className="yf-step-trigger-row">
                                <span className="yf-kimi-step-trigger is-failed" style={{ cursor: "default" }}>
                                  <span className="yf-kimi-step-left">
                                    <XCircle size={13} className="is-fail" aria-hidden="true" />
                                    <span className="yf-kimi-step-text" dir="auto">
                                      {failStep?.label || (isArChat ? "تعذّر إكمال الطلب" : "Request failed")}
                                    </span>
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  className="yf-failed-retry-btn"
                                  disabled={sending}
                                  onClick={() => void regenerateMsg(msg.id)}
                                  data-testid={`button-retry-failed-${msg.id}`}
                                >
                                  <RotateCcw size={13} aria-hidden="true" />
                                  <span>{ui.retry}</span>
                                </button>
                              </div>
                            );
                          }

                          return null;
                        })()}

                        {msg.actionCards && msg.actionCards.length > 0 && (
                          <div className="yf-agent-action-cards" data-testid="chat-agent-action-cards">
                            {msg.actionCards.map((card) => {
                              const isYApp = card.kind === "yapp";
                              const ctaLabel = isArChat
                                ? isYApp
                                  ? "فتح في YApps"
                                  : "فتح في YMotion"
                                : isFrChat
                                  ? isYApp
                                    ? "Ouvrir dans YApps"
                                    : "Ouvrir dans YMotion"
                                  : isYApp
                                    ? "Open in YApps"
                                    : "Open in YMotion";
                              return (
                                <button
                                  key={`${card.kind}_${card.id}`}
                                  type="button"
                                  className="yf-agent-action-card"
                                  data-testid={`agent-card-${card.kind}-${card.id}`}
                                  onClick={() => {
                                    setConvsOpen(false);
                                    setActiveProjectHubId(null);
                                    if (isYApp) {
                                      setChatView("yapps");
                                      setMiniAppsRefreshSeq((n) => n + 1);
                                    } else {
                                      setChatView("ymotion");
                                      setYMotionRefreshSeq((n) => n + 1);
                                    }
                                  }}
                                >
                                  <span className="yf-agent-action-card-icon" aria-hidden="true">
                                    {isYApp ? <LayoutGrid size={16} /> : <Clapperboard size={16} />}
                                  </span>
                                  <span className="yf-agent-action-card-body">
                                    <span className="yf-agent-action-card-title" dir="auto">
                                      {card.title}
                                    </span>
                                    <span className="yf-agent-action-card-cta">
                                      {ctaLabel}
                                    </span>
                                  </span>
                                  <ChevronRight size={16} className="yf-agent-action-card-arrow" aria-hidden="true" />
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {(msg.text.trim().length > 0 ||
                          (msg.generatedFiles && msg.generatedFiles.length > 0) ||
                          (msg.toolExecutions && msg.toolExecutions.length > 0) ||
                          (msg.memoryEvents && msg.memoryEvents.length > 0) ||
                          (msg.miniAppEvents && msg.miniAppEvents.length > 0) ||
                          Boolean(msg.agentAction)) && (
                          <>
                            {msg.toolExecutions && msg.toolExecutions.length > 0 && (
                              <div
                                data-testid="chat-mcp-tool-chips"
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 6,
                                  marginBottom: 8,
                                  maxWidth: "100%",
                                  minWidth: 0,
                                }}
                              >
                                {msg.toolExecutions.map((chip) => {
                                  const isExpanded = Boolean(expandedToolChipIds[chip.id]);
                                  const isRunning = chip.status === "running";
                                  const isErr = chip.status === "error";
                                  return (
                                    <div
                                      key={chip.id}
                                      style={{
                                        borderRadius: 10,
                                        border: isErr
                                          ? "1px solid rgba(239, 68, 68, 0.35)"
                                          : "1px solid rgba(255, 255, 255, 0.1)",
                                        background: "rgba(255, 255, 255, 0.03)",
                                        maxWidth: "100%",
                                        minWidth: 0,
                                        overflow: "hidden",
                                      }}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!chip.outputPreview) return;
                                          setExpandedToolChipIds((prev) => ({
                                            ...prev,
                                            [chip.id]: !prev[chip.id],
                                          }));
                                        }}
                                        aria-expanded={chip.outputPreview ? isExpanded : undefined}
                                        style={{
                                          width: "100%",
                                          minHeight: 40,
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 8,
                                          padding: "6px 10px",
                                          background: "transparent",
                                          border: 0,
                                          color: "inherit",
                                          fontSize: 12.5,
                                          textAlign: "start",
                                          cursor: chip.outputPreview ? "pointer" : "default",
                                          touchAction: "manipulation",
                                        }}
                                      >
                                        {isRunning ? (
                                          <div className="inline-flex animate-spin" aria-hidden="true" style={{ flexShrink: 0 }}>
                                            <LoaderCircle size={14} />
                                          </div>
                                        ) : isErr ? (
                                          <AlertCircle
                                            size={14}
                                            aria-hidden="true"
                                            style={{ flexShrink: 0, color: "#f87171" }}
                                          />
                                        ) : (
                                          <Wrench
                                            size={14}
                                            aria-hidden="true"
                                            style={{ flexShrink: 0, opacity: 0.8 }}
                                          />
                                        )}
                                        <span
                                          style={{
                                            minWidth: 0,
                                            flex: 1,
                                            overflow: "hidden",
                                            textOverflow: "ellipsis",
                                            whiteSpace: "nowrap",
                                          }}
                                        >
                                          {isRunning
                                            ? locale.toLowerCase().startsWith("ar")
                                              ? `تشغيل ${chip.toolName}...`
                                              : locale.toLowerCase().startsWith("fr")
                                                ? `Exécution de ${chip.toolName}...`
                                                : `Running ${chip.toolName}...`
                                            : `${chip.serverName} · ${chip.toolName}`}
                                        </span>
                                        {chip.outputPreview && (
                                          <ChevronDown
                                            size={14}
                                            aria-hidden="true"
                                            style={{
                                              flexShrink: 0,
                                              opacity: 0.65,
                                              transform: isExpanded ? "rotate(180deg)" : undefined,
                                              transition: "transform 150ms ease",
                                            }}
                                          />
                                        )}
                                      </button>
                                      {isExpanded && chip.outputPreview && (
                                        <pre
                                          dir="ltr"
                                          style={{
                                            margin: 0,
                                            padding: "8px 10px",
                                            borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                                            fontSize: 11.5,
                                            lineHeight: 1.45,
                                            overflowX: "auto",
                                            maxWidth: "100%",
                                            maxHeight: 200,
                                            whiteSpace: "pre-wrap",
                                            wordBreak: "break-word",
                                            opacity: 0.85,
                                          }}
                                        >
                                          {chip.outputPreview}
                                        </pre>
                                      )}
                                      {chip.mediaOutput && hasRichMcpMedia(chip.mediaOutput) && (
                                        <McpMediaPreview
                                          output={chip.mediaOutput}
                                          locale={locale}
                                          onCopy={() => showToast(ui.copied)}
                                          onSaveToStories={
                                            onOpenStoryPage
                                              ? (mediaUrl) => {
                                                  void navigator.clipboard
                                                    ?.writeText(mediaUrl)
                                                    .catch(() => {});
                                                  showToast(
                                                    isArChat
                                                      ? "تم نسخ رابط الوسائط وفتح قصصي"
                                                      : isFrChat
                                                        ? "URL copiée et Mes histoires ouvert"
                                                        : "Media URL copied — opening My Stories",
                                                  );
                                                  onOpenStoryPage();
                                                }
                                              : undefined
                                          }
                                        />
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                            {msg.text.trim().length > 0 && (
                              <ChatMarkdown
                                content={msg.text}
                                copyLabel={ui.copy}
                                copiedLabel={ui.copied}
                                streaming={isStr}
                                locale={locale}
                                sources={normalizeStoredSources(
                                  msg.sources && msg.sources.length > 0
                                    ? msg.sources
                                    : undefined,
                                  msg.text,
                                )}
                                onSelectCitation={(srcs) => setSourceActionSources(srcs)}
                                codeVideoAssets={conversationCodeVideoAssets}
                                videoEditSources={conversationVideoEditSources}
                                allowCodeVideoJsonFallback={effectivePermissions.canCodeVideo}
                                onSendCodeVideoToEdit={handleSendCodeVideoToEdit}
                                onOpenVideoEditPlan={handleOpenVideoEditPlan}
                                onSaveMiniApp={handleSaveCodeBlockAsMiniApp}
                              />
                            )}
                            {msg.miniAppEvents && msg.miniAppEvents.length > 0 && (
                              <div
                                data-testid="chat-miniapp-launch-cards"
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 8,
                                  marginTop: 10,
                                  maxWidth: "100%",
                                  minWidth: 0,
                                }}
                              >
                                {msg.miniAppEvents.map((ev) => {
                                  const lowerLoc = locale.toLowerCase();
                                  const isArLoc = lowerLoc.startsWith("ar");
                                  const isFrLoc = lowerLoc.startsWith("fr");
                                  const trLocal = (ar: string, fr: string, en: string) =>
                                    isArLoc ? ar : isFrLoc ? fr : en;
                                  return (
                                    <div
                                      key={ev.id}
                                      data-testid="miniapp-launch-card"
                                      style={{
                                        borderRadius: 14,
                                        border: "1px solid rgba(234, 179, 46, 0.35)",
                                        background: "rgba(234, 179, 46, 0.06)",
                                        padding: "12px",
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: 10,
                                        maxWidth: "100%",
                                        minWidth: 0,
                                      }}
                                    >
                                      <div
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 10,
                                          minWidth: 0,
                                        }}
                                      >
                                        <span
                                          aria-hidden="true"
                                          style={{
                                            width: 40,
                                            height: 40,
                                            borderRadius: 10,
                                            background: "rgba(255, 255, 255, 0.06)",
                                            display: "inline-flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            fontSize: 20,
                                            flexShrink: 0,
                                          }}
                                        >
                                          {ev.icon || "🧩"}
                                        </span>
                                        <div style={{ minWidth: 0, flex: 1 }}>
                                          <div
                                            dir="auto"
                                            style={{
                                              fontSize: 14,
                                              fontWeight: 600,
                                              whiteSpace: "nowrap",
                                              overflow: "hidden",
                                              textOverflow: "ellipsis",
                                            }}
                                          >
                                            {ev.title}
                                          </div>
                                          <div
                                            style={{
                                              fontSize: 11.5,
                                              opacity: 0.72,
                                            }}
                                          >
                                            {ev.op === "updated"
                                              ? trLocal(
                                                  `تم التحديث · v${ev.version} · محفوظ في تطبيقاتي`,
                                                  `Mis à jour · v${ev.version} · Enregistré`,
                                                  `Updated · v${ev.version} · Saved to My Apps`,
                                                )
                                              : trLocal(
                                                  "تم الحفظ في تطبيقاتي (أوفلاين)",
                                                  "Enregistré dans Mes mini-apps",
                                                  "Saved to My Apps (Offline)",
                                                )}
                                          </div>
                                        </div>
                                      </div>
                                      <div
                                        style={{
                                          display: "flex",
                                          flexWrap: "wrap",
                                          gap: 8,
                                        }}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => void handleOpenMiniAppById(ev.appId)}
                                          data-testid="button-launch-miniapp-card"
                                          style={{
                                            flex: "1 1 130px",
                                            minHeight: 40,
                                            borderRadius: 10,
                                            border: 0,
                                            background: "#eab32e",
                                            color: "#1B1B1A",
                                            fontSize: 13,
                                            fontWeight: 600,
                                            display: "inline-flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            gap: 6,
                                            cursor: "pointer",
                                            touchAction: "manipulation",
                                          }}
                                        >
                                          <Play size={14} aria-hidden="true" />
                                          <span>
                                            {trLocal("تشغيل التطبيق", "Ouvrir l’app", "Open App")}
                                          </span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            void getMiniApp(ev.appId).then((rec) => {
                                              if (rec) handleEditMiniAppWithAi(rec);
                                            });
                                          }}
                                          data-testid="button-edit-miniapp-card"
                                          style={{
                                            minHeight: 40,
                                            paddingInline: 14,
                                            borderRadius: 10,
                                            border: "1px solid rgba(255, 255, 255, 0.16)",
                                            background: "rgba(255, 255, 255, 0.04)",
                                            color: "inherit",
                                            fontSize: 13,
                                            cursor: "pointer",
                                            touchAction: "manipulation",
                                          }}
                                        >
                                          {trLocal("تعديل", "Modifier", "Edit")}
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                            {msg.memoryEvents && msg.memoryEvents.length > 0 && (
                              <div
                                data-testid="chat-memory-updated-pills"
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 6,
                                  marginTop: 8,
                                  maxWidth: "100%",
                                  minWidth: 0,
                                }}
                              >
                                {msg.memoryEvents.map((ev) => {
                                  const isExpanded = Boolean(expandedMemoryPillIds[ev.id]);
                                  const lowerLoc = locale.toLowerCase();
                                  const isArLoc = lowerLoc.startsWith("ar");
                                  const isFrLoc = lowerLoc.startsWith("fr");
                                  const label = ev.undone
                                    ? isArLoc
                                      ? "تم التراجع عن الذاكرة"
                                      : isFrLoc
                                        ? "Modification annulée"
                                        : "Memory change undone"
                                    : ev.op === "deleted"
                                      ? isArLoc
                                        ? `تمت إزالة ذاكرة · ${ev.title}`
                                        : isFrLoc
                                          ? `Mémoire supprimée · ${ev.title}`
                                          : `Memory removed · ${ev.title}`
                                      : isArLoc
                                        ? `تم تحديث الذاكرة · ${ev.title}`
                                        : isFrLoc
                                          ? `Mémoire mise à jour · ${ev.title}`
                                          : `Memory updated · ${ev.title}`;
                                  const undoLbl = isArLoc
                                    ? "تراجع"
                                    : isFrLoc
                                      ? "Annuler"
                                      : "Undo";
                                  return (
                                    <div
                                      key={ev.id}
                                      data-testid="memory-updated-pill"
                                      style={{
                                        borderRadius: 10,
                                        border: "1px solid rgba(255, 255, 255, 0.1)",
                                        background: "rgba(255, 255, 255, 0.03)",
                                        maxWidth: "100%",
                                        minWidth: 0,
                                        overflow: "hidden",
                                      }}
                                    >
                                      <div
                                        style={{
                                          display: "flex",
                                          flexWrap: "wrap",
                                          alignItems: "center",
                                          gap: 6,
                                          paddingInline: 8,
                                          paddingBlock: 2,
                                        }}
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedMemoryPillIds((prev) => ({
                                              ...prev,
                                              [ev.id]: !prev[ev.id],
                                            }))
                                          }
                                          aria-expanded={isExpanded}
                                          style={{
                                            minHeight: 40,
                                            flex: "1 1 160px",
                                            minWidth: 0,
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 6,
                                            padding: "4px 2px",
                                            background: "transparent",
                                            border: 0,
                                            color: ev.undone ? "var(--app-tertiary)" : "inherit",
                                            fontSize: 12.5,
                                            textAlign: "start",
                                            cursor: "pointer",
                                            touchAction: "manipulation",
                                          }}
                                        >
                                          <Brain
                                            size={14}
                                            aria-hidden="true"
                                            style={{
                                              flexShrink: 0,
                                              opacity: ev.undone ? 0.5 : 0.85,
                                            }}
                                          />
                                          <span
                                            style={{
                                              minWidth: 0,
                                              overflow: "hidden",
                                              textOverflow: "ellipsis",
                                              whiteSpace: "nowrap",
                                              textDecoration: ev.undone ? "line-through" : undefined,
                                            }}
                                          >
                                            {label}
                                          </span>
                                        </button>
                                        {!ev.undone && (
                                          <button
                                            type="button"
                                            data-testid="button-undo-memory-event"
                                            onClick={() => void handleUndoMemoryEvent(msg.id, ev)}
                                            style={{
                                              minHeight: 40,
                                              paddingInline: 10,
                                              borderRadius: 8,
                                              border: "1px solid rgba(255, 255, 255, 0.14)",
                                              background: "rgba(255, 255, 255, 0.05)",
                                              color: "inherit",
                                              fontSize: 12,
                                              fontWeight: 600,
                                              cursor: "pointer",
                                              flexShrink: 0,
                                              touchAction: "manipulation",
                                            }}
                                          >
                                            {undoLbl}
                                          </button>
                                        )}
                                      </div>
                                      {isExpanded && (
                                        <div
                                          style={{
                                            padding: "8px 10px",
                                            borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                                            fontSize: 12,
                                            opacity: 0.85,
                                            whiteSpace: "pre-wrap",
                                            overflowWrap: "anywhere",
                                          }}
                                        >
                                          {ev.content}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                            {msg.generatedFiles &&
                              msg.generatedFiles.length > 0 && (
                                <div
                                  className="yf-kimi-files-stack"
                                  data-testid="chat-generated-files"
                                >
                                  {msg.generatedFiles.map((gf) => {
                                    const cached = genFileCache[gf.id];
                                    return (
                                      <div
                                        key={gf.id}
                                        className="yf-kimi-file-card"
                                        data-testid={`gen-file-card-${gf.id}`}
                                      >
                                        <span className="yf-kimi-file-icon" aria-hidden="true">
                                          <FileText size={20} />
                                          <em dir="ltr">{gf.format.toUpperCase()}</em>
                                        </span>
                                        <div className="yf-kimi-file-meta">
                                          <strong dir="auto">{gf.name}</strong>
                                          <small>
                                            {isArChat ? "معاينة" : isFrChat ? "Aperçu" : "Preview"} · {formatFileSize(gf.sizeBytes)}
                                          </small>
                                        </div>
                                        <button
                                          type="button"
                                          className="yf-kimi-pill-btn"
                                          onClick={() =>
                                            setPreviewAttachment({
                                              id: gf.id,
                                              kind: "file",
                                              name: gf.name,
                                              mimeType: gf.mimeType,
                                              sizeBytes: gf.sizeBytes,
                                              url: gf.url,
                                              textPreview: gf.contentText,
                                              localFile: cached?.file,
                                              localObjectUrl: cached?.localUrl,
                                            })
                                          }
                                        >
                                          {isArChat ? "معاينة" : isFrChat ? "Aperçu" : "Preview"}
                                        </button>
                                      </div>
                                    );
                                  })}
                                  <div className="yf-kimi-file-card is-folder">
                                    <span className="yf-kimi-file-icon" aria-hidden="true">
                                      <FolderOpen size={21} />
                                    </span>
                                    <div className="yf-kimi-file-meta">
                                      <strong>
                                        {isArChat
                                          ? "كل الملفات"
                                          : isFrChat
                                            ? "Tous les fichiers"
                                            : "All files"}
                                      </strong>
                                      <small>
                                        {isArChat
                                          ? "معاينة وتنزيل جميع ملفات المحادثة"
                                          : isFrChat
                                            ? "Prévisualiser et télécharger"
                                            : "Preview and download all"}
                                      </small>
                                    </div>
                                    <button
                                      type="button"
                                      className="yf-kimi-pill-btn"
                                      onClick={() => setAllFilesSheetOpen(true)}
                                      data-testid="button-open-all-files"
                                    >
                                      {isArChat ? "فتح" : isFrChat ? "Ouvrir" : "Open"}
                                    </button>
                                  </div>
                                </div>
                              )}
                            {msg.agentAction && (
                              <ChatAgentCard
                                state={msg.agentAction}
                                locale={locale}
                                onOpenImagePage={onOpenImagePage}
                                onOpenStoryPage={onOpenStoryPage}
                                onOpenCodePage={onOpenCodePage}
                                onOpenStudentsPage={onOpenStudentsPage}
                                onOpenProviderCenter={(pid) => {
                                  if (onOpenProviderCenter) onOpenProviderCenter(pid);
                                  else onOpenSecrets();
                                }}
                                onRetryMissing={(retryStoryId) => {
                                  const existingCmd = msg.agentAction?.command;
                                  const handoff =
                                    existingCmd && existingCmd.type === "story_pipeline"
                                      ? existingCmd.handoffTo
                                      : "none";
                                  const retryCmd: ChatAgentCommand = {
                                    type: "story_pipeline",
                                    action: "generate_images",
                                    storyId: retryStoryId,
                                    aspectRatio:
                                      existingCmd && existingCmd.type === "story_pipeline"
                                        ? existingCmd.aspectRatio
                                        : attachedStory?.aspectRatio ?? "9:16",
                                    mode: "missing_only",
                                    handoffTo: handoff,
                                  };
                                  void executeAgentCommand(
                                    msg.id,
                                    retryCmd,
                                    messages,
                                    effectivePermissions,
                                  );
                                }}
                              />
                            )}
                          </>
                        )}
                        {msg.stopped && !isStr && (
                          <div
                            className="yf-interrupted-card"
                            role="status"
                            data-testid="chat-interrupted-card"
                          >
                            <div className="yf-interrupted-copy">
                              <AlertCircle size={15} aria-hidden="true" />
                              <span>
                                {isArChat
                                  ? "تم إيقاف الرد قبل اكتماله"
                                  : isFrChat
                                    ? "La réponse a été interrompue"
                                    : "Response was interrupted"}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="yf-interrupted-retry-btn"
                              disabled={sending}
                              onClick={() => void regenerateMsg(msg.id)}
                              data-testid={`button-retry-interrupted-${msg.id}`}
                            >
                              <RotateCcw size={14} aria-hidden="true" />
                              <span>{ui.retry}</span>
                            </button>
                          </div>
                        )}
                      </div>
                      {!isStr && msg.text.trim().length > 0 && (() => {
                        const rawMsgSources =
                          msg.sources && msg.sources.length > 0
                            ? msg.sources
                            : extractRealSourcesFromText(msg.text);
                        const turnSources = normalizeStoredSources(rawMsgSources, msg.text);
                        void expandedSourcesMsgIds;
                        void setExpandedSourcesMsgIds;
                        return (
                          <>
                            {turnSources.length > 0 && (
                              <div className="yf-sources-pill-row">
                                <button
                                  type="button"
                                  className="yf-sources-favicon-pill"
                                  onClick={() =>
                                    setSourcesSheet({
                                      messageId: msg.id,
                                      sources: turnSources,
                                    })
                                  }
                                  data-testid={`button-chat-sources-${msg.id}`}
                                >
                                  <span className="yf-sources-favicon-stack" aria-hidden="true">
                                    {turnSources.slice(0, 3).map((src, idx) => (
                                      <span
                                        className="yf-sources-favicon-ring"
                                        key={`${src.id}_${idx}`}
                                      >
                                        <SourceFavicon
                                          faviconUrl={src.faviconUrl}
                                          domain={src.domain}
                                          size={16}
                                        />
                                      </span>
                                    ))}
                                  </span>
                                  <span>
                                    {isArChat
                                      ? turnSources.length === 1
                                        ? "مصدر واحد"
                                        : turnSources.length === 2
                                          ? "مصدران"
                                          : turnSources.length <= 10
                                            ? `${turnSources.length} مصادر`
                                            : `${turnSources.length} مصدراً`
                                      : isFrChat
                                        ? turnSources.length === 1
                                          ? "1 source"
                                          : `${turnSources.length} sources`
                                        : turnSources.length === 1
                                          ? "1 source"
                                          : `${turnSources.length} sources`}
                                  </span>
                                </button>
                              </div>
                            )}
                            <div
                              className="chat-assistant-actions"
                              role="toolbar"
                            >
                            <button
                              type="button"
                              className="chat-msg-action-btn"
                              onClick={() => void copyText(msg.text, msg.id)}
                              aria-label={ui.copy}
                              title={ui.copy}
                            >
                              {copiedId === msg.id ? (
                                <Check size={15} />
                              ) : (
                                <Copy size={15} />
                              )}
                            </button>
                            <button
                              type="button"
                              className="chat-msg-action-btn"
                              onClick={() => void shareText(msg.text)}
                              aria-label={ui.share}
                              title={ui.share}
                            >
                              <Share2 size={15} />
                            </button>
                            {speechSupported && (
                              <button
                                type="button"
                                className={`chat-msg-action-btn ${
                                  speakId === msg.id ? "is-active" : ""
                                }`}
                                onClick={() => readAloud(msg)}
                                aria-label={ui.readAloud}
                                title={ui.readAloud}
                              >
                                {speakId === msg.id ? (
                                  <VolumeX size={15} />
                                ) : (
                                  <Volume2 size={15} />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              className={`chat-msg-action-btn ${
                                msg.bookmarked ? "is-active" : ""
                              }`}
                              onClick={() => toggleBookmark(msg.id)}
                              aria-label={isArChat ? "حفظ في المفضلة" : "Save reply"}
                              title={isArChat ? "حفظ في المفضلة" : "Save reply"}
                              data-testid={`button-chat-bookmark-${msg.id}`}
                            >
                              {msg.bookmarked ? (
                                <BookmarkCheck size={15} />
                              ) : (
                                <Bookmark size={15} />
                              )}
                            </button>
                            <button
                              type="button"
                              className={`chat-msg-action-btn ${
                                msg.feedback === "like" ? "is-active" : ""
                              }`}
                              onClick={() => setFeedback(msg.id, "like")}
                              aria-label={ui.like}
                              title={ui.like}
                            >
                              <ThumbsUp size={15} />
                            </button>
                            <button
                              type="button"
                              className={`chat-msg-action-btn ${
                                msg.feedback === "dislike" ? "is-negative" : ""
                              }`}
                              onClick={() => setFeedback(msg.id, "dislike")}
                              aria-label={ui.dislike}
                              title={ui.dislike}
                            >
                              <ThumbsDown size={15} />
                            </button>

                              <button
                                type="button"
                                className="chat-msg-action-btn"
                                disabled={sending}
                                onClick={() => void regenerateMsg(msg.id)}
                                aria-label={ui.regenerate}
                                title={ui.regenerate}
                              >
                                <RefreshCw size={15} />
                              </button>
                              {(msg.searchModeUsed === "deep" ||
                                msg.searchMode === "deep" ||
                                msg.isDeepResearch === true) && (
                                <>
                                  <button
                                    type="button"
                                    className="chat-msg-action-btn"
                                    onClick={() => {
                                      const titleHint =
                                        msg.text.split("\n").find((l) => l.trim().length > 4)?.replace(/^#+\s*/, "").slice(0, 60) ||
                                        "YSearch Deep Research Report";
                                      void downloadResearchReportMarkdown(msg.text, turnSources, titleHint)
                                        .then(() =>
                                          showToast(
                                            isArChat
                                              ? "تم تصدير التقرير بصيغة Markdown"
                                              : isFrChat
                                                ? "Rapport exporté en Markdown"
                                                : "Report exported as Markdown",
                                          ),
                                        )
                                        .catch(() => {});
                                    }}
                                    aria-label={isArChat ? "تصدير Markdown" : isFrChat ? "Exporter en Markdown" : "Export Markdown"}
                                    title={isArChat ? "تصدير Markdown" : isFrChat ? "Exporter en Markdown" : "Export Markdown"}
                                    data-testid={`button-export-md-${msg.id}`}
                                  >
                                    <Download size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    className="chat-msg-action-btn"
                                    onClick={() => {
                                      const titleHint =
                                        msg.text.split("\n").find((l) => l.trim().length > 4)?.replace(/^#+\s*/, "").slice(0, 60) ||
                                        "YSearch Deep Research Report";
                                      void openPrintableResearchReport(
                                        msg.text,
                                        turnSources,
                                        titleHint,
                                        isArChat ? "rtl" : "ltr",
                                      ).catch(() => {});
                                    }}
                                    aria-label={isArChat ? "طباعة / حفظ كـ PDF" : isFrChat ? "Imprimer / Enregistrer PDF" : "Print / Save as PDF"}
                                    title={isArChat ? "طباعة / حفظ كـ PDF" : isFrChat ? "Imprimer / Enregistrer PDF" : "Print / Save as PDF"}
                                    data-testid={`button-export-pdf-${msg.id}`}
                                  >
                                    <Printer size={15} />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                className="chat-msg-action-btn"
                                disabled={sending}
                                onClick={(e) => openAsstMenu(e, msg)}
                                aria-haspopup="menu"
                                aria-label={ui.moreOpts}
                                title={ui.moreOpts}
                              >
                                <MoreVertical size={15} />
                              </button>
                            </div>
                            {(msg.searchModeUsed === "web" || msg.searchMode === "web") &&
                              msg.isDeepResearch !== true && (
                              <div className="yf-deepen-row">
                                <button
                                  type="button"
                                  className="yf-deepen-btn"
                                  disabled={sending}
                                  onClick={() => void handleDeepenFromMessage(msg.id)}
                                  data-testid={`button-deepen-${msg.id}`}
                                >
                                  <Search size={13} aria-hidden="true" />
                                  <span>
                                    {isArChat
                                      ? "بحث أعمق"
                                      : isFrChat
                                        ? "Approfondir"
                                        : "Deepen"}
                                  </span>
                                </button>
                              </div>
                            )}
                            {msg.followUps && msg.followUps.length > 0 && (
                              <div
                                className="yf-followup-chips"
                                role="group"
                                aria-label={
                                  isArChat
                                    ? "أسئلة متابعة مقترحة"
                                    : isFrChat
                                      ? "Questions de suivi suggérées"
                                      : "Suggested follow-up questions"
                                }
                                data-testid={`followup-chips-${msg.id}`}
                              >
                                {msg.followUps.slice(0, 3).map((q, qIdx) => (
                                  <button
                                    key={`${msg.id}_fu_${qIdx}`}
                                    type="button"
                                    className="yf-followup-chip"
                                    disabled={sending}
                                    onClick={() => void handleSendFollowUp(q)}
                                    dir="auto"
                                  >
                                    <span className="yf-followup-chip-text">{q}</span>
                                    <ChevronRight
                                      size={14}
                                      className="yf-followup-chip-icon rtl:rotate-180"
                                      aria-hidden="true"
                                    />
                                  </button>
                                ))}
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </article>
                  );
                  };
                  return messages.map((msg) => {
                    const isStr = sending && streamId === msg.id;
                    const isEd = editId === msg.id;
                    return (
                      <MemoMessageRow
                        key={msg.id}
                        msg={msg}
                        isStreaming={isStr}
                        isEditing={isEd}
                        editText={isEd ? editText : ""}
                        isCopied={copiedId === msg.id}
                        isSpeaking={speakId === msg.id}
                        sending={sending}
                        locale={locale}
                        genCacheSize={genFileCacheSize}
                        renderRef={renderMessageRowRef}
                      />
                    );
                  });
                })()}
              </div>
            )}
          </section>

          {showDown && messages.length > 0 && (
            <button
              type="button"
              className="chat-scroll-bottom-btn"
              onClick={scrollBottom}
              aria-label={ui.scrollDown}
              title={ui.scrollDown}
            >
              <ArrowDown size={17} aria-hidden="true" />
            </button>
          )}

          <footer className="chat-compose-area">
            {listening && (
              <div className="chat-voice-banner" role="status">
                <span className="chat-voice-dot" aria-hidden="true" />
                <span>{ui.voiceListening}</span>
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  aria-label={ui.stopReading}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            )}

            {(attachments.length > 0 ||
              permissions.agent ||
              (effectivePermissions.canStories && attachedStory)) && (
              <div className="chat-pending-strip">
                {permissions.agent && (
                  <span
                    className="chat-pending-pill is-master"
                    data-testid="badge-full-agent-access"
                  >
                    <ShieldCheck size={13} aria-hidden="true" />
                    <span>
                      {isArChat
                        ? "صلاحية كاملة للوكيل"
                        : isFrChat
                          ? "Accès complet à l’agent"
                          : "Full agent access"}
                    </span>
                    <button
                      type="button"
                      onClick={() => togglePermission("agent")}
                      aria-label={ui.cancel}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </span>
                )}
                {effectivePermissions.canStories && attachedStory && (
                  <span className="chat-pending-pill is-story">
                    <BookOpen size={13} aria-hidden="true" />
                    <span dir="auto">
                      {attachedStory.storyName || ui.storyAttached}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachedStory(null)}
                      aria-label={ui.cancel}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </span>
                )}
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className={`chat-att-card is-${att.status}`}
                    data-testid={`pending-att-${att.id}`}
                  >
                    <button
                      type="button"
                      className="yf-att-preview-trigger"
                      disabled={att.status === "error"}
                      onClick={() =>
                        setPreviewAttachment({
                          id: att.attachmentId,
                          kind: att.kind,
                          name: att.name,
                          mimeType: att.mimeType,
                          sizeBytes: att.sizeBytes,
                          url: att.remoteUrl,
                          textPreview: att.textPreview,
                          localFile: att.file,
                          localObjectUrl: att.previewUrl,
                        })
                      }
                      aria-label={att.name}
                    >
                      {att.kind === "image" && att.previewUrl ? (
                        <img
                          className="chat-att-thumb"
                          src={att.previewUrl}
                          alt={att.name}
                        />
                      ) : (
                        <span className="chat-att-icon" aria-hidden="true">
                          {att.status === "processing" || att.status === "uploading" ? (
                            <BrokenRingLoader size={14} color="#f5c451" speed={1.3} />
                          ) : att.status === "error" ? (
                            <AlertCircle size={15} />
                          ) : att.kind === "video" ? (
                            <FileVideo size={15} />
                          ) : att.kind === "audio" ? (
                            <FileAudio size={15} />
                          ) : (
                            <FileText size={15} />
                          )}
                        </span>
                      )}
                      <div className="chat-att-meta">
                        <strong dir="auto">{att.name}</strong>
                        <small>
                          {att.status === "uploading"
                            ? `${att.progress}% · ${formatFileSize(att.uploadedBytes)} / ${formatFileSize(att.sizeBytes)}`
                            : att.status === "processing"
                              ? ui.attProcessing
                              : att.status === "error"
                                ? attachmentErrLabel(att.error, ui, isArChat)
                                : formatFileSize(att.sizeBytes)}
                        </small>
                        {(att.status === "uploading" || att.status === "processing") && (
                          <span className="yf-att-progress-track" aria-hidden="true">
                            <span
                              className="yf-att-progress-fill"
                              style={{ width: `${Math.max(6, att.progress)}%` }}
                            />
                          </span>
                        )}
                      </div>
                    </button>
                    {att.status === "error" && (
                      <button
                        type="button"
                        className="chat-att-btn"
                        onClick={() => retryAttachment(att.id)}
                        aria-label={ui.retry}
                        title={ui.retry}
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="chat-att-btn"
                      onClick={() => removeAttachment(att.id)}
                      aria-label={ui.cancel}
                      title={ui.cancel}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {pendingNativeMcpApproval && (
              <div
                style={{
                  margin: "0 0 8px",
                  padding: "11px 12px",
                  borderRadius: 14,
                  border: "1px solid rgba(96, 165, 250, 0.45)",
                  background: "#1B1B1A",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  maxWidth: "100%",
                  minWidth: 0,
                }}
                data-testid="chat-native-mcp-approval-card"
              >
                <strong style={{ fontSize: 13, color: "#bfdbfe" }} dir="ltr">
                  {pendingNativeMcpApproval.isGoogleFlow
                    ? `Run Google Flow tool: ${pendingNativeMcpApproval.toolName}`
                    : `Run ${pendingNativeMcpApproval.serverName} tool: ${pendingNativeMcpApproval.toolName}`}
                </strong>
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    borderRadius: 9,
                    background: "#111110",
                    fontSize: 11.5,
                    maxHeight: 120,
                    overflow: "auto",
                    maxWidth: "100%",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                  dir="ltr"
                >
                  {JSON.stringify(pendingNativeMcpApproval.arguments, null, 2)}
                </pre>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="ych-btn is-primary"
                    style={{ minHeight: 40 }}
                    onClick={() => settleNativeMcpApproval(true)}
                    data-testid="button-native-mcp-approve"
                  >
                    <Check size={14} />
                    <span>
                      {isArChat
                        ? "موافقة وتشغيل"
                        : isFrChat
                          ? "Approuver et exécuter"
                          : "Approve & Run"}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="ych-btn is-danger"
                    style={{ minHeight: 40 }}
                    onClick={() => settleNativeMcpApproval(false)}
                    data-testid="button-native-mcp-cancel"
                  >
                    <X size={14} />
                    <span>{isArChat ? "إلغاء" : isFrChat ? "Annuler" : "Cancel"}</span>
                  </button>
                </div>
              </div>
            )}

            {pendingChatMcp && effectivePermissions.canConnectors && (
              <div
                style={{
                  margin: "0 0 8px",
                  padding: "11px 12px",
                  borderRadius: 14,
                  border: "1px solid var(--app-accent, #eab32e)",
                  background: "var(--app-surface, #15161c)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
                data-testid="chat-mcp-approval-card"
              >
                <strong style={{ fontSize: 13, color: "#fde047" }} dir="ltr">
                  MCP: {getServerById(pendingChatMcp.serverId)?.name ?? pendingChatMcp.serverId} / {pendingChatMcp.toolName}
                </strong>
                <small style={{ fontSize: 12, color: "var(--app-secondary)" }}>
                  {pendingChatMcp.reason}
                </small>
                <pre
                  style={{
                    margin: 0,
                    padding: 8,
                    borderRadius: 9,
                    background: "#0a0b0f",
                    fontSize: 11.5,
                    maxHeight: 120,
                    overflow: "auto",
                  }}
                  dir="ltr"
                >
                  {JSON.stringify(pendingChatMcp.arguments, null, 2)}
                </pre>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="ych-btn is-primary"
                    disabled={chatMcpBusy}
                    onClick={() => void handleApproveChatMcp()}
                  >
                    {chatMcpBusy ? (
                      <div className="inline-flex animate-spin" aria-hidden="true">
                        <LoaderCircle size={14} />
                      </div>
                    ) : (
                      <Check size={14} />
                    )}
                    <span>{isArChat ? "موافقة وتنفيذ" : isFrChat ? "Approuver et exécuter" : "Approve & Run"}</span>
                  </button>
                  <button
                    type="button"
                    className="ych-btn is-danger"
                    disabled={chatMcpBusy}
                    onClick={handleRejectChatMcp}
                  >
                    <X size={14} />
                    <span>{isArChat ? "رفض" : isFrChat ? "Refuser" : "Reject"}</span>
                  </button>
                </div>
              </div>
            )}

            <div
              className="chat-mode-pills is-single-compact-row"
              role="group"
              aria-label={
                isArChat
                  ? "صلاحيات الأدوات"
                  : isFrChat
                    ? "Permissions des outils"
                    : "Tool permissions"
              }
            >
              <div
                className={`chat-ysearch-segmented${ysearchMode !== "off" ? " is-active" : ""}`}
                role="group"
                aria-label="YSearch"
                data-testid="ysearch-composer-toggle"
              >
                {(
                  [
                    { id: "off", label: isArChat ? "إيقاف" : "Off" },
                    { id: "web", label: isArChat ? "ويب" : "Web" },
                    { id: "deep", label: isArChat ? "عميق" : "Deep" },
                  ] as ReadonlyArray<{ id: YSearchComposerMode; label: string }>
                ).map((opt) => {
                  const active = ysearchMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`chat-ysearch-seg-btn${active ? " is-active" : ""}${opt.id === "off" ? " is-off" : ""}`}
                      onClick={() => {
                        ysearchModeRef.current = opt.id;
                        savePersistedSearchMode(opt.id);
                        setYsearchMode(opt.id);
                      }}
                      aria-pressed={active}
                      data-testid={`button-composer-ysearch-${opt.id}`}
                    >
                      {opt.id === "web" && <Globe size={11} aria-hidden="true" />}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className={`chat-mode-pill is-master-pill ${permissions.agent ? "is-active" : ""}`}
                aria-pressed={permissions.agent}
                onClick={() => {
                  togglePermission("agent");
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                disabled={sending}
                data-testid="button-chat-pill-agent"
              >
                <Wand2 size={14} aria-hidden="true" />
                <span>
                  {isArChat ? "الوكيل الشامل" : isFrChat ? "Agent IA" : "AI Agent"}
                </span>
              </button>
              <button
                type="button"
                className={`chat-mode-pill ${
                  permissions.image
                    ? "is-active"
                    : permissions.agent
                      ? "is-inherited"
                      : ""
                }`}
                aria-pressed={effectivePermissions.canImage}
                onClick={() => {
                  togglePermission("image");
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                disabled={sending}
                data-testid="button-chat-pill-image"
              >
                <Image size={14} aria-hidden="true" />
                <span>{t("tabs.image")}</span>
              </button>
              <button
                type="button"
                className={`chat-mode-pill ${
                  permissions.stories
                    ? "is-active"
                    : permissions.agent
                      ? "is-inherited"
                      : ""
                }`}
                aria-pressed={effectivePermissions.canStories}
                onClick={() => {
                  togglePermission("stories");
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                disabled={sending}
                data-testid="button-chat-pill-stories"
              >
                <BookOpen size={14} aria-hidden="true" />
                <span>{t("chat:options.myStories")}</span>
              </button>
              <button
                type="button"
                className={`chat-mode-pill ${
                  permissions.connectors
                    ? "is-active"
                    : permissions.agent
                      ? "is-inherited"
                      : ""
                }`}
                aria-pressed={effectivePermissions.canConnectors}
                onClick={() => {
                  togglePermission("connectors");
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                disabled={sending}
                data-testid="button-chat-pill-connectors"
              >
                <Puzzle size={14} aria-hidden="true" />
                <span>
                  {isArChat ? "الموصّلات" : isFrChat ? "Connecteurs" : "Connectors"}
                  {connectedDevCount > 0 ? ` (${connectedDevCount})` : ""}
                </span>
              </button>
              {effectivePermissions.canStories && (
                <button
                  type="button"
                  className={`chat-mode-pill ${
                    attachedStory ? "is-active" : ""
                  }`}
                  onClick={() => setStoryPickerOpen(true)}
                  disabled={sending}
                  data-testid="button-chat-link-story"
                >
                  <Folder size={13} aria-hidden="true" />
                  <span>{ui.linkStoryBtn}</span>
                </button>
              )}
            </div>

            <form
              className={`chat-composer ${
                pastedCards.length > 0 ? "has-pasted-cards" : ""
              }`}
              onSubmit={onSubmitForm}
              data-testid="form-chat-composer"
            >
              {pastedCards.length > 0 && (
                <div
                  className="chat-composer-pasted-strip"
                  data-testid="composer-pasted-cards"
                >
                  {pastedCards.map((paste, idx) => (
                    <div
                      key={paste.id}
                      className="yf-pasted-card is-composer"
                      data-testid={`composer-pasted-card-${idx}`}
                    >
                      <button
                        type="button"
                        className="yf-pasted-card-trigger"
                        onClick={() => setPreviewPastedItem(paste)}
                        aria-label={`${pastedContentLabel} (${formatPastedCardMeta(paste, locale)})`}
                      >
                        <span className="yf-pasted-card-head">
                          <span className="yf-pasted-badge">TXT</span>
                        </span>
                        <strong className="yf-pasted-card-title">
                          {pastedContentLabel}
                        </strong>
                        <small className="yf-pasted-card-meta">
                          {formatPastedCardMeta(paste, locale)}
                        </small>
                      </button>
                      <button
                        type="button"
                        className="yf-pasted-card-remove"
                        onClick={(e) => {
                          e.stopPropagation();
                          removePastedCard(paste.id);
                        }}
                        aria-label={ui.cancel}
                        title={ui.cancel}
                        data-testid={`button-remove-pasted-${idx}`}
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="chat-composer-row">
                <button
                  type="button"
                  className="chat-composer-tool chat-plus"
                  onClick={(e) => openSheet(e.currentTarget)}
                  aria-label={t("chat:addToConversation")}
                  aria-haspopup="dialog"
                  data-testid="button-chat-add"
                >
                  <Plus aria-hidden="true" />
                </button>

                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={onComposerChange}
                  onPaste={onComposerPaste}
                  onKeyDown={onComposerKey}
                  enterKeyHint="enter"
                  placeholder={
                    permissions.agent
                      ? isArChat
                        ? "اطلب أي مهمة بالصلاحية الكاملة للوكيل..."
                        : isFrChat
                          ? "Demandez n’importe quelle tâche à l’Agent IA…"
                          : "Ask YFactory AI Agent to run any task..."
                      : permissions.image && !permissions.stories
                        ? ui.imgModePlaceholder
                        : permissions.stories && !permissions.image
                          ? ui.storyModePlaceholder
                          : t("chat:composerPlaceholder")
                  }
                  rows={1}
                  dir="auto"
                  aria-label={t("chat:composerPlaceholder")}
                  data-testid="input-chat-message"
                />

                <div className="chat-composer-trailing">
                  <button
                    type="button"
                    className={`chat-composer-tool chat-mic-tool ${
                      listening ? "is-recording" : ""
                    }`}
                    disabled={sending}
                    onClick={toggleVoiceInput}
                    title={t("chat:mic")}
                    aria-label={t("chat:mic")}
                    data-testid="button-chat-mic"
                  >
                    {listening ? (
                      <MicOff aria-hidden="true" />
                    ) : (
                      <Mic aria-hidden="true" />
                    )}
                  </button>

                  {sending ? (
                    <button
                      type="button"
                      className="chat-send-button chat-stop-button"
                      onClick={stopGen}
                      aria-label={ui.stopGen}
                      title={ui.stopGen}
                      data-testid="button-chat-stop"
                    >
                      <Square size={16} aria-hidden="true" />
                    </button>
                  ) : hasComposerContent ? (
                    <button
                      type="submit"
                      className="chat-send-button"
                      disabled={!canSendNow}
                      aria-label={t("chat:send")}
                      title={t("chat:send")}
                      data-testid="button-chat-send"
                    >
                      <ArrowUp size={20} aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="chat-send-button chat-voice-conv-button"
                      onClick={() => {
                        if (listening) toggleVoiceInput();
                        setVoiceOverlayOpen(true);
                      }}
                      aria-label={
                        isArChat
                          ? "محادثة صوتية"
                          : isFrChat
                            ? "Conversation vocale"
                            : "Voice conversation"
                      }
                      title={
                        isArChat
                          ? "محادثة صوتية"
                          : isFrChat
                            ? "Conversation vocale"
                            : "Voice conversation"
                      }
                      data-testid="button-chat-voice-conversation"
                    >
                      <AudioLines size={19} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </form>
            {(customErr ||
              (failCode && failCode !== "missing_key" && models.length > 0)) && (
              <div
                className="chat-failure-row"
                role="alert"
                data-testid="chat-failure-code"
              >
                <p className="chat-failure-message">
                  {customErr || t(`chat:${failCode}`)}
                </p>
                {canRetry && (
                  <button
                    type="button"
                    className="chat-retry-button"
                    disabled={sending}
                    onClick={() => void retryLast()}
                    data-testid="button-chat-retry"
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    <span>{ui.retry}</span>
                  </button>
                )}
              </div>
            )}
            {effectivePermissions.canStories && (
              <p className="chat-footer-note" data-testid="status-chat-connected">
                <BookOpen aria-hidden="true" />
                <span>
                  {attachedStory
                    ? `${ui.storyAttached}: ${attachedStory.storyName}`
                    : t("chat:footerConnected")}
                </span>
              </p>
            )}
          </footer>
        </>
      )}
        </>
      )}

      <ChatStoryPicker
        open={storyPickerOpen}
        uid={user?.uid ?? null}
        selectedStoryId={attachedStory?.id ?? null}
        locale={locale}
        onClose={() => setStoryPickerOpen(false)}
        onSelect={(story) => {
          setAttachedStory(story);
          setPermissions((prev) => ({ ...prev, stories: true }));
          requestAnimationFrame(() => inputRef.current?.focus());
        }}
        onClear={() => setAttachedStory(null)}
      />

      <ChatAttachmentPreview
        attachment={previewAttachment}
        locale={locale}
        getIdToken={getIdToken}
        onClose={() => setPreviewAttachment(null)}
      />

      <VideoEditStudioModal
        open={videoEditStudioOpen}
        locale={locale}
        seed={videoEditStudioSeed}
        onClose={() => setVideoEditStudioOpen(false)}
      />

      <PastedContentModal
        item={previewPastedItem}
        locale={locale}
        onClose={() => setPreviewPastedItem(null)}
      />

      {voiceOverlayOpen && (
        <Suspense fallback={null}>
          <ChatVoiceOverlay
            open={voiceOverlayOpen}
            locale={locale}
            modelName={selModel?.modelName ?? null}
            hasModel={Boolean(selModel) && models.length > 0}
            onClose={() => setVoiceOverlayOpen(false)}
            onStopGeneration={stopGen}
            onSendVoicePrompt={handleSendVoicePrompt}
          />
        </Suspense>
      )}

      {lightboxUrl && (
        <div
          className="chat-modal-backdrop chat-lightbox-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setLightboxUrl(null);
          }}
        >
          <div className="chat-lightbox-box">
            <button
              type="button"
              className="chat-icon-button chat-lightbox-close"
              onClick={() => setLightboxUrl(null)}
              aria-label={t("chat:close")}
            >
              <X aria-hidden="true" />
            </button>
            <img src={lightboxUrl} alt="" />
          </div>
        </div>
      )}

      <SmoothBottomSheet
        open={pickerOpen}
        title={ui.chooseModel}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        testId="chat-model-picker-dialog"
        onClose={() => setPickerOpen(false)}
        footer={
          <button
            type="button"
            className="chat-model-manage-btn"
            onClick={() => {
              setPickerOpen(false);
              if (setupKey) onOpenModels(setupKey);
              else onOpenSecrets();
            }}
          >
            <Layers size={15} aria-hidden="true" />
            <span>{ui.manageKeys}</span>
          </button>
        }
      >
        <div className="chat-model-sheet-body">
          {models.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <input
                type="search"
                value={modelPickerSearch}
                onChange={(e) => setModelPickerSearch(e.currentTarget.value)}
                placeholder={
                  isArChat
                    ? "ابحث عن نموذج أو مزود..."
                    : isFrChat
                      ? "Rechercher un modèle ou fournisseur…"
                      : "Filter models or providers…"
                }
                aria-label={
                  isArChat
                    ? "بحث في النماذج"
                    : isFrChat
                      ? "Filtrer les modèles"
                      : "Filter models"
                }
                dir="auto"
                data-testid="input-chat-model-search"
                className="chat-model-search-input"
              />
              {pickerProviders.length > 1 && (
                <div
                  className="chat-model-provider-tabs"
                  role="tablist"
                  aria-label={isArChat ? "المزوّدون" : isFrChat ? "Fournisseurs" : "Providers"}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={modelPickerProvider === "all"}
                    className={`chat-model-provider-tab ${modelPickerProvider === "all" ? "is-active" : ""}`}
                    onClick={() => setModelPickerProvider("all")}
                  >
                    {isArChat ? "الكل" : isFrChat ? "Tous" : "All"}
                  </button>
                  {pickerProviders.map(([provId, provLabel]) => (
                    <button
                      key={provId}
                      type="button"
                      role="tab"
                      aria-selected={modelPickerProvider === provId}
                      className={`chat-model-provider-tab ${modelPickerProvider === provId ? "is-active" : ""}`}
                      onClick={() => setModelPickerProvider(provId)}
                      dir="ltr"
                    >
                      {provLabel}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {(vaultStatus?.state === "locked" ||
            vaultKeys.some((k) => k.status === "locked")) && (
            <VaultLockedBanner
              locale={locale}
              lockedKeyCount={
                vaultStatus?.lockedKeyCount ??
                vaultKeys.filter((k) => k.status === "locked").length
              }
              isLegacyLocked={vaultStatus?.isLegacyLocked === true}
              onUnlockClick={() => {
                setPickerOpen(false);
                setUnlockSheetOpen(true);
              }}
            />
          )}
          {byProvider.length === 0 ? (
            vaultStatus?.state === "locked" ||
            vaultKeys.some((k) => k.status === "locked") ? null : (
              <div className="yf-model-openrouter-banner" data-testid="model-picker-empty-notice">
                <p>
                  {isArChat
                    ? "لا يوجد مزوّد شات متصل بعد. أضف مفتاح API من مركز المزوّدين لتفعيل النماذج."
                    : isFrChat
                      ? "Aucun fournisseur de chat connecté. Ajoutez une clé API dans le Centre de fournisseurs pour activer les modèles."
                      : "No chat AI provider connected yet. Add an API key in Provider Center to enable models."}
                </p>
                {onOpenProviderCenter && (
                  <button
                    type="button"
                    className="yf-model-openrouter-btn"
                    onClick={() => {
                      setPickerOpen(false);
                      onOpenProviderCenter();
                    }}
                    data-testid="button-model-picker-provider-center"
                  >
                    <Link2 size={16} aria-hidden="true" />
                    <span>
                      {isArChat
                        ? "إدارة مفاتيح API والنماذج"
                        : isFrChat
                          ? "Gérer les clés API et modèles"
                          : "Manage API Keys & Models"}
                    </span>
                  </button>
                )}
              </div>
            )
          ) : (
            byProvider.map(([prov, entries]) => (
              <div className="chat-model-provider-group" key={prov}>
                <h3 className="chat-model-provider-title" dir="ltr">
                  {entries[0]?.entry.providerName ?? prov}
                </h3>
                <div className="chat-model-option-list">
                  {entries.map(({ entry, keyCount }) => {
                    const dedupeKey = `${entry.provider}:${entry.modelName.trim().toLowerCase()}`;
                    const on = Boolean(
                      selModel &&
                        selModel.provider === entry.provider &&
                        selModel.modelName.trim().toLowerCase() ===
                          entry.modelName.trim().toLowerCase(),
                    );
                    return (
                      <ModelPickerItem
                        key={dedupeKey}
                        entry={entry}
                        keyCount={keyCount}
                        selected={on}
                        keysLabel={
                          isArChat
                            ? `${keyCount} مفاتيح`
                            : isFrChat
                              ? `${keyCount} clés`
                              : `${keyCount} keys`
                        }
                        onSelect={handleModelSelect}
                      />
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </SmoothBottomSheet>

      {renderMenu &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            className={`chat-floating-menu${menuClosing ? " is-closing" : ""}`}
            data-pb-surface="popover"
            role="menu"
            dir={isRtl ? "rtl" : "ltr"}
            data-testid="chat-floating-menu"
            style={{ top: renderMenu.top, left: renderMenu.left }}
          >
          {renderMenu.kind === "user" && menuMsg && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  void copyText(menuMsg.text, menuMsg.id);
                }}
              >
                <Copy size={16} aria-hidden="true" />
                <span>{ui.copy}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => startEdit(menuMsg)}
              >
                <Pencil size={16} aria-hidden="true" />
                <span>{ui.editRequest}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="is-danger"
                onClick={() => {
                  setMenu(null);
                  setDelConfirm({ kind: "message", messageId: menuMsg.id });
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>{ui.del}</span>
              </button>
            </>
          )}

          {renderMenu.kind === "assistant" && menuMsg && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  void copyText(menuMsg.text, menuMsg.id);
                }}
              >
                <Copy size={16} aria-hidden="true" />
                <span>{ui.copy}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void regenerateMsg(menuMsg.id)}
              >
                <RefreshCw size={16} aria-hidden="true" />
                <span>{ui.regenerate}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  runExport("pdf", convTitle || ui.untitled, [menuMsg]);
                }}
              >
                <FileText size={16} aria-hidden="true" />
                <span>{ui.expPdf}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  runExport("markdown", convTitle || ui.untitled, [menuMsg]);
                }}
              >
                <Code2 size={16} aria-hidden="true" />
                <span>{ui.expMd}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  runExport("docx", convTitle || ui.untitled, [menuMsg]);
                }}
              >
                <FileCode2 size={16} aria-hidden="true" />
                <span>{ui.expDocx}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="is-danger"
                onClick={() => {
                  setMenu(null);
                  setDelConfirm({ kind: "message", messageId: menuMsg.id });
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>{ui.del}</span>
              </button>
            </>
          )}

          {renderMenu.kind === "header" && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  setTasksDrawerOpen(true);
                  void refreshAgentTasks();
                }}
                data-testid="button-chat-tasks"
              >
                <ListChecks size={16} aria-hidden="true" />
                <span>
                  {isArChat
                    ? "مهام الوكيل"
                    : isFrChat
                      ? "Tâches de l’agent"
                      : "Agent Tasks"}
                  {activeAgentTaskCount > 0 ? ` (${activeAgentTaskCount})` : ""}
                </span>
              </button>
              {activeConvId && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void togglePin(activeConvId, convPinned)}
                >
                  {convPinned ? (
                    <PinOff size={16} aria-hidden="true" />
                  ) : (
                    <Pin size={16} aria-hidden="true" />
                  )}
                  <span>{convPinned ? ui.unpin : ui.pin}</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                disabled={messages.length === 0}
                onClick={() => void shareConv(activeConvId)}
              >
                <Share2 size={16} aria-hidden="true" />
                <span>{ui.share}</span>
              </button>
              {activeConvId && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(null);
                    setTextModal({
                      kind: "rename",
                      convId: activeConvId,
                      value: convTitle || ui.untitled,
                    });
                  }}
                >
                  <Pencil size={16} aria-hidden="true" />
                  <span>{ui.rename}</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  setProjectPickerTarget({
                    convId: activeConvId,
                    currentProjectId: convProjectId,
                  });
                }}
              >
                <FolderPlus size={16} aria-hidden="true" />
                <span>{ui.addProject}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  setConvsOpen(false);
                  setActiveProjectHubId(null);
                  setChatView("yapps");
                  setMiniAppsRefreshSeq((n) => n + 1);
                }}
              >
                <LayoutGrid size={16} aria-hidden="true" />
                <span>
                  {isArChat
                    ? "تطبيقاتي (YApps)"
                    : isFrChat
                      ? "Mes mini-apps (YApps)"
                      : "My Mini-Apps (YApps)"}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  setConvsOpen(false);
                  setActiveProjectHubId(null);
                  setChatView("ynotes");
                  setNotesRefreshSeq((n) => n + 1);
                }}
              >
                <Mic size={16} aria-hidden="true" />
                <span>
                  {isArChat
                    ? "الملاحظات الصوتية (YNotes)"
                    : isFrChat
                      ? "Notes vocales (YNotes)"
                      : "Voice & Notes (YNotes)"}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  setConvsOpen(false);
                  setActiveProjectHubId(null);
                  setChatView("ymotion");
                  setYMotionRefreshSeq((n) => n + 1);
                }}
              >
                <Clapperboard size={16} aria-hidden="true" />
                <span>
                  {isArChat
                    ? "استوديو الفيديو (YMotion)"
                    : isFrChat
                      ? "Studio vidéo (YMotion)"
                      : "Video Studio (YMotion)"}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void addHomeScreen()}
              >
                <Smartphone size={16} aria-hidden="true" />
                <span>{ui.addHome}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={messages.length === 0}
                onClick={() => {
                  setMenu(null);
                  runExport("pdf", convTitle || ui.untitled, messages);
                }}
              >
                <FileText size={16} aria-hidden="true" />
                <span>{ui.expPdf}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={messages.length === 0}
                onClick={() => {
                  setMenu(null);
                  runExport("markdown", convTitle || ui.untitled, messages);
                }}
              >
                <Code2 size={16} aria-hidden="true" />
                <span>{ui.expMd}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={messages.length === 0}
                onClick={() => {
                  setMenu(null);
                  runExport("docx", convTitle || ui.untitled, messages);
                }}
              >
                <FileCode2 size={16} aria-hidden="true" />
                <span>{ui.expDocx}</span>
              </button>
              {activeConvId && (
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() => {
                    setMenu(null);
                    setDelConfirm({
                      kind: "conv",
                      convId: activeConvId,
                      title: convTitle || ui.untitled,
                    });
                  }}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  <span>{ui.del}</span>
                </button>
              )}
            </>
          )}

          {renderMenu.kind === "conv" && menuConv && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => void togglePin(menuConv.id, menuConv.pinned)}
              >
                {menuConv.pinned ? (
                  <PinOff size={16} aria-hidden="true" />
                ) : (
                  <Pin size={16} aria-hidden="true" />
                )}
                <span>{menuConv.pinned ? ui.unpin : ui.pin}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void shareConv(menuConv.id)}
              >
                <Share2 size={16} aria-hidden="true" />
                <span>{ui.share}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  setNavDrawerOpen(false);
                  setTextModal({
                    kind: "rename",
                    convId: menuConv.id,
                    value: menuConv.title,
                  });
                }}
              >
                <Pencil size={16} aria-hidden="true" />
                <span>{ui.rename}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  setNavDrawerOpen(false);
                  setProjectPickerTarget({
                    convId: menuConv.id,
                    currentProjectId: menuConv.projectId ?? null,
                  });
                }}
              >
                <FolderPlus size={16} aria-hidden="true" />
                <span>{ui.addProject}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void exportConv(menuConv.id, "pdf")}
              >
                <FileText size={16} aria-hidden="true" />
                <span>{ui.expPdf}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void exportConv(menuConv.id, "markdown")}
              >
                <Code2 size={16} aria-hidden="true" />
                <span>{ui.expMd}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void exportConv(menuConv.id, "docx")}
              >
                <FileCode2 size={16} aria-hidden="true" />
                <span>{ui.expDocx}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="is-danger"
                onClick={() => {
                  setMenu(null);
                  setNavDrawerOpen(false);
                  setDelConfirm({
                    kind: "conv",
                    convId: menuConv.id,
                    title: menuConv.title,
                  });
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>{ui.del}</span>
              </button>
            </>
          )}
        </div>,
          document.body,
        )}

      {delConfirm && (
        <div
          className="chat-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !delBusy) {
              setDelConfirm(null);
            }
          }}
        >
          <section
            className="chat-dialog-card"
            role="alertdialog"
            aria-modal="true"
          >
            <h2>
              {delConfirm.kind === "message"
                ? ui.delMsgTitle
                : ui.delConvTitle}
            </h2>
            <p>
              {delConfirm.kind === "message"
                ? ui.delMsgDesc
                : `${ui.delConvDesc} (${delConfirm.title})`}
            </p>
            <div className="chat-dialog-actions">
              <button
                type="button"
                className="chat-edit-cancel"
                disabled={delBusy}
                onClick={() => setDelConfirm(null)}
              >
                {ui.cancel}
              </button>
              <button
                type="button"
                className="chat-dialog-danger-btn"
                disabled={delBusy}
                onClick={() => void confirmDeleteAction()}
              >
                {delBusy && (
                  <div className="inline-flex animate-spin" aria-hidden="true">
                    <LoaderCircle size={14} />
                  </div>
                )}
                <span>{ui.confirmDel}</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {textModal && (
        <div
          className="chat-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !modalBusy) {
              setTextModal(null);
            }
          }}
        >
          <form
            className="chat-dialog-card"
            onSubmit={(e) => void submitModal(e)}
          >
            <h2>
              {textModal.kind === "rename"
                ? ui.renameTitle
                : ui.projectTitle}
            </h2>
            <input
              type="text"
              className="chat-dialog-input"
              value={textModal.value}
              maxLength={textModal.kind === "rename" ? 120 : 80}
              placeholder={
                textModal.kind === "rename" ? ui.renameHint : ui.projectHint
              }
              onChange={(e) =>
                setTextModal({ ...textModal, value: e.target.value })
              }
              dir="auto"
            />
            <div className="chat-dialog-actions">
              {textModal.kind === "project" && textModal.value.trim() && (
                <button
                  type="button"
                  className="chat-edit-cancel"
                  disabled={modalBusy}
                  onClick={() => setTextModal({ ...textModal, value: "" })}
                >
                  {ui.clearProject}
                </button>
              )}
              <button
                type="button"
                className="chat-edit-cancel"
                disabled={modalBusy}
                onClick={() => setTextModal(null)}
              >
                {ui.cancel}
              </button>
              <button
                type="submit"
                className="chat-edit-save"
                disabled={
                  modalBusy ||
                  (textModal.kind === "rename" && !textModal.value.trim())
                }
              >
                {ui.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {homeModal && (
        <div
          className="chat-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setHomeModal(false);
          }}
        >
          <section
            className="chat-dialog-card"
            role="dialog"
            aria-modal="true"
          >
            <h2>{ui.homeTitle}</h2>
            <p>{ui.homeSteps}</p>
            <div className="chat-dialog-actions">
              <button
                type="button"
                className="chat-edit-save"
                onClick={() => setHomeModal(false)}
              >
                {ui.homeDone}
              </button>
            </div>
          </section>
        </div>
      )}

      <SmoothBottomSheet
        open={sheetOpen}
        title={t("chat:addToConversation")}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        testId="chat-add-sheet"
        onClose={() => setSheetOpen(false)}
      >
        <div className="yf-add-sheet-claude" ref={sheetRef}>
          {/* Top row: 3 equal rounded tiles (Camera, Photos, Files) */}
          <div className="yf-add-sheet-grid">
            {(
              [
                { key: "camera", icon: <Camera size={22} aria-hidden="true" /> },
                { key: "photos", icon: <Image size={22} aria-hidden="true" /> },
                { key: "files", icon: <Folder size={22} aria-hidden="true" /> },
              ] as const
            ).map(({ key, icon }) => (
              <button
                type="button"
                className="yf-add-sheet-tile"
                key={key}
                onClick={() => triggerSheetOption(key)}
                data-testid={`button-chat-option-${key}`}
              >
                <span className="yf-add-sheet-icon">{icon}</span>
                <span className="yf-add-sheet-label">{optionLabel(key)}</span>
              </button>
            ))}
          </div>

          {/* Clean vertical list rows below */}
          <div className="yf-add-sheet-list">
            <button
              type="button"
              className="yf-add-sheet-row"
              onClick={() => triggerSheetOption("pasteClipboard")}
              data-testid="button-chat-option-pasteClipboard"
            >
              <span className="yf-add-sheet-row-icon" aria-hidden="true">
                <ClipboardPaste size={19} />
              </span>
              <span className="yf-add-sheet-row-label">
                {optionLabel("pasteClipboard")}
              </span>
              <ChevronRight size={16} className="yf-add-sheet-row-chev rtl:rotate-180" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="yf-add-sheet-row"
              onClick={() => triggerSheetOption("recordVideo")}
              data-testid="button-chat-option-recordVideo"
            >
              <span className="yf-add-sheet-row-icon" aria-hidden="true">
                <Video size={19} />
              </span>
              <span className="yf-add-sheet-row-label">
                {optionLabel("recordVideo")}
              </span>
              <ChevronRight size={16} className="yf-add-sheet-row-chev rtl:rotate-180" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="yf-add-sheet-row"
              onClick={() => triggerSheetOption("addProject")}
              data-testid="button-chat-option-addProject"
            >
              <span className="yf-add-sheet-row-icon" aria-hidden="true">
                <FolderKanban size={19} />
              </span>
              <span className="yf-add-sheet-row-label">{ui.addProject}</span>
              <span
                className={`yf-add-sheet-row-value ${convProject ? "is-active" : ""}`}
                dir="auto"
              >
                {convProject ||
                  (isArChat ? "بدون" : isFrChat ? "Aucun" : "None")}
              </span>
              <ChevronRight size={16} className="yf-add-sheet-row-chev rtl:rotate-180" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="yf-add-sheet-row"
              onClick={() => triggerSheetOption("myStories")}
              data-testid="button-chat-option-myStories"
            >
              <span className="yf-add-sheet-row-icon" aria-hidden="true">
                <BookOpen size={19} />
              </span>
              <span className="yf-add-sheet-row-label">
                {optionLabel("myStories")}
              </span>
              {attachedStory && (
                <span className="yf-add-sheet-row-value is-active" dir="auto">
                  {attachedStory.storyName}
                </span>
              )}
              <ChevronRight size={16} className="yf-add-sheet-row-chev rtl:rotate-180" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="yf-add-sheet-row"
              onClick={() => triggerSheetOption("connectors")}
              data-testid="button-chat-option-connectors"
            >
              <span className="yf-add-sheet-row-icon" aria-hidden="true">
                <Puzzle size={19} />
              </span>
              <span className="yf-add-sheet-row-label">
                {optionLabel("connectors")}
              </span>
              {connectedDevCount > 0 && (
                <span className="yf-add-sheet-row-value is-active">
                  {connectedDevCount}
                </span>
              )}
              <ChevronRight size={16} className="yf-add-sheet-row-chev rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>
        </div>
      </SmoothBottomSheet>

      {linkModalOpen && (
        <div
          className="chat-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setLinkModalOpen(false);
          }}
          data-testid="chat-add-link-modal"
        >
          <form
            className="chat-dialog-card"
            dir={isRtl ? "rtl" : "ltr"}
            onSubmit={handleInsertLink}
          >
            <h2>{isArChat ? "إضافة رابط إلى المحادثة" : "Add link to conversation"}</h2>
            <input
              type="url"
              inputMode="url"
              autoComplete="url"
              dir="ltr"
              className="chat-dialog-input"
              placeholder="https://example.com"
              value={linkInputUrl}
              onChange={(e) => {
                setLinkInputUrl(e.target.value);
                setLinkInputErr("");
              }}
              data-testid="input-add-link-url"
            />
            {linkInputErr && (
              <p className="chat-failure-message" role="alert">
                {linkInputErr}
              </p>
            )}
            <div className="chat-dialog-actions">
              <button
                type="button"
                className="chat-edit-cancel"
                onClick={() => setLinkModalOpen(false)}
              >
                {ui.cancel}
              </button>
              <button
                type="submit"
                className="chat-edit-save"
                disabled={!linkInputUrl.trim()}
                data-testid="button-confirm-add-link"
              >
                {isArChat ? "إضافة الرابط" : "Insert Link"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Claude-Style Real Activity Summary & Search Query Drill-Down Sheet */}
      {(() => {
        const liveSummaryMsg = summarySheet
          ? messages.find((m) => m.id === summarySheet.messageId)
          : undefined;
        const liveStepsForSheet =
          liveSummaryMsg?.activitySteps ?? summarySheet?.activitySteps ?? [];
        const sheetIsStreaming = Boolean(
          liveSummaryMsg && sending && streamId === liveSummaryMsg.id,
        );
        return (
          <ActivitySummarySheet
            open={summarySheet !== null}
            steps={liveStepsForSheet}
            isStreaming={sheetIsStreaming}
            locale={locale}
            dir={isRtl ? "rtl" : "ltr"}
            onClose={() => setSummarySheet(null)}
            onSelectSource={(src) => setSourceActionSources([src])}
          />
        );
      })()}

      {/* Kimi-Style "All Files / كل الملفات" Draggable Bottom Sheet */}
      <SmoothBottomSheet
        open={allFilesSheetOpen}
        title={isArChat ? "كل ملفات المحادثة" : isFrChat ? "Tous les fichiers" : "All Conversation Files"}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        testId="chat-all-files-sheet"
        onClose={() => setAllFilesSheetOpen(false)}
      >
        {(() => {
          const allGenFiles = messages.flatMap((m) => m.generatedFiles ?? []);
          const allAttFiles = messages.flatMap((m) =>
            (m.attachments ?? []).filter((a) => a.kind !== "story"),
          );
          if (allGenFiles.length === 0 && allAttFiles.length === 0) {
            return (
              <p className="yf-all-files-empty">
                {isArChat ? "لا توجد ملفات في هذه المحادثة بعد." : "No files in this conversation yet."}
              </p>
            );
          }
          return (
            <div className="yf-all-files-list">
              {allGenFiles.map((gf) => {
                const cached = genFileCache[gf.id];
                return (
                  <div key={gf.id} className="yf-all-file-row">
                    <div className="yf-kimi-file-meta">
                      <strong dir="auto">{gf.name}</strong>
                      <small dir="ltr">
                        {gf.format.toUpperCase()} · {formatFileSize(gf.sizeBytes)}
                      </small>
                    </div>
                    <div className="yf-all-file-btns">
                      <button
                        type="button"
                        className="yf-kimi-pill-btn"
                        onClick={() => {
                          setAllFilesSheetOpen(false);
                          setPreviewAttachment({
                            id: gf.id,
                            kind: "file",
                            name: gf.name,
                            mimeType: gf.mimeType,
                            sizeBytes: gf.sizeBytes,
                            url: gf.url,
                            textPreview: gf.contentText,
                            localFile: cached?.file,
                            localObjectUrl: cached?.localUrl,
                          });
                        }}
                      >
                        <Eye size={13} aria-hidden="true" />
                        <span>{isArChat ? "معاينة" : "Preview"}</span>
                      </button>
                      <button
                        type="button"
                        className="yf-kimi-pill-btn is-gold"
                        onClick={() => void handleDownloadGeneratedFile(gf)}
                      >
                        <Download size={13} aria-hidden="true" />
                        <span>{isArChat ? "تحميل" : "Download"}</span>
                      </button>
                      <button
                        type="button"
                        className="yf-kimi-pill-btn"
                        onClick={() => void handleShareGeneratedFile(gf)}
                        aria-label={ui.share}
                      >
                        <Share2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {allAttFiles.map((att, idx) => (
                <div key={`${att.id || att.name}-${idx}`} className="yf-all-file-row">
                  <div className="yf-kimi-file-meta">
                    <strong dir="auto">{att.name}</strong>
                    <small dir="ltr">
                      {att.kind.toUpperCase()}
                      {att.sizeBytes ? ` · ${formatFileSize(att.sizeBytes)}` : ""}
                    </small>
                  </div>
                  <div className="yf-all-file-btns">
                    <button
                      type="button"
                      className="yf-kimi-pill-btn"
                      onClick={() => {
                        setAllFilesSheetOpen(false);
                        setPreviewAttachment(att);
                      }}
                    >
                      <Eye size={13} aria-hidden="true" />
                      <span>{isArChat ? "معاينة" : "Preview"}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </SmoothBottomSheet>

      <SourcesListSheet
        open={sourcesSheet !== null}
        sources={sourcesSheet?.sources ?? []}
        locale={locale}
        dir={isRtl ? "rtl" : "ltr"}
        onClose={() => setSourcesSheet(null)}
        onSelectSource={(src) => setSourceActionSources([src])}
      />

      <SourceActionSheet
        sources={sourceActionSources}
        locale={locale}
        dir={isRtl ? "rtl" : "ltr"}
        onClose={() => setSourceActionSources(null)}
        onCopied={() => showToast(ui.copied)}
      />

      {toast && (
        <div className="chat-status-toast is-floating" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      {tasksDrawerOpen && (
        <Suspense fallback={null}>
          <AgentTaskDrawer
            open={tasksDrawerOpen}
            locale={locale}
            tasks={agentTasks}
            loading={tasksLoading}
            busyTaskId={taskBusyId}
            onClose={() => setTasksDrawerOpen(false)}
            onRefresh={() => void refreshAgentTasks()}
            onCancelTask={(id) => void handleCancelAgentTask(id)}
            onRetryTask={(task) => void handleRetryAgentTask(task)}
            onDeleteTask={(id) => void handleDeleteAgentTask(id)}
            onClearFinished={() => void handleClearFinishedTasks()}
            onOpenSection={handleOpenTaskSection}
          />
        </Suspense>
      )}
      {cameraMode !== null && (
        <Suspense fallback={null}>
          <InAppCameraModal
            open={cameraMode !== null}
            locale={locale}
            mode={cameraMode ?? "photo"}
            onClose={() => setCameraMode(null)}
            onCapture={(file) => enqueueFiles([file], "image")}
            onCaptureVideoFrames={(files, durationSec, recordedVideoFile) => {
              if (videoSupported && files.length > 0) {
                const bundle = recordedVideoFile
                  ? [recordedVideoFile, ...files.slice(0, 3)]
                  : files;
                enqueueFiles(bundle);
                setDraft((cur) =>
                  cur.trim()
                    ? cur
                    : locale.startsWith("ar")
                      ? `حلّل هذا الفيديو المسجّل (${durationSec} ثانية) واشرح ما يظهر فيه:`
                      : `Analyze this recorded video (${durationSec}s) and explain what happens:`,
                );
              } else if (recordedVideoFile) {
                enqueueFiles([recordedVideoFile], "video");
                showToast(
                  locale.startsWith("ar")
                    ? "تم إرفاق الفيديو للمعاينة. النموذج الحالي نصي فقط ولا يحلّل الفيديو مباشرة."
                    : "Video clip attached for preview. The selected model is text-only and cannot analyze video directly.",
                );
              } else if (files.length > 0) {
                enqueueFiles(files, "image");
              }
            }}
          />
        </Suspense>
      )}

      {!onOpenConnectors && localConnectorsOpen && (
        <Suspense fallback={null}>
          <ConnectorsHubModal
            open={localConnectorsOpen}
            locale={locale}
            getIdToken={getIdToken}
            onClose={() => setLocalConnectorsOpen(false)}
            onOpenCodeTab={onOpenCodePage}
          />
        </Suspense>
      )}

      <ChatNavDrawer
        open={navDrawerOpen}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        activeView={chatView}
        projectsCount={projects.length}
        miniAppsCount={miniAppsCount}
        notesCount={notesCount}
        ymotionCount={ymotionCount}
        conversations={convs}
        loadingConvs={convsBusy}
        activeConvId={activeConvId}
        ui={ui}
        userDisplayName={user?.displayName ?? ""}
        userEmail={user?.email ?? ""}
        userPhotoUrl={resolveUserPhotoUrl(user)}
        formatRelTime={(ts) => relTime(ts, ui)}
        onOpenSettings={onOpenSettings}
        onOpenApiKeys={onOpenSecrets}
        onOpenSkills={onOpenSkills}
        onClose={() => setNavDrawerOpen(false)}
        onSelectConversations={() => {
          setChatView("chat");
          setConvsOpen(false);
        }}
        onSelectProjects={() => {
          setConvsOpen(false);
          setActiveProjectHubId(null);
          setChatView("projects");
        }}
        onSelectYApps={() => {
          setConvsOpen(false);
          setActiveProjectHubId(null);
          setChatView("yapps");
          setMiniAppsRefreshSeq((n) => n + 1);
        }}
        onSelectYNotes={() => {
          setConvsOpen(false);
          setActiveProjectHubId(null);
          setChatView("ynotes");
          setNotesRefreshSeq((n) => n + 1);
        }}
        onSelectYMotion={() => {
          setConvsOpen(false);
          setActiveProjectHubId(null);
          setChatView("ymotion");
          setYMotionRefreshSeq((n) => n + 1);
        }}
        onSelectConversation={(convId) => {
          setChatView("chat");
          setConvsOpen(false);
          void openConv(convId, modelsRef.current);
        }}
        onOpenConvMenu={handleOpenConvMenuStable}
        onNewConversation={() => startNewChat()}
      />

      <ProjectPickerSheet
        open={projectPickerTarget !== null}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        projects={projects}
        currentProjectId={projectPickerTarget?.currentProjectId ?? null}
        onClose={() => setProjectPickerTarget(null)}
        onSelect={(project) => {
          if (!projectPickerTarget) return;
          void handleAssignProject(projectPickerTarget.convId, project);
        }}
        onCreateNew={() => {
          setActiveProjectHubId(null);
          setChatView("projects");
        }}
      />

      <UnlockVaultSheet
        open={unlockSheetOpen}
        accountIdentifier={vaultAccountIdentifier}
        locale={locale}
        isLegacyLocked={vaultStatus?.isLegacyLocked === true}
        onClose={() => setUnlockSheetOpen(false)}
        onUnlocked={() => {
          void refreshVaultReadiness();
        }}
        onResetComplete={(newKey) => {
          setSaveSheetKey(newKey);
          void refreshVaultReadiness();
        }}
      />

      <SaveRecoveryKeySheet
        open={Boolean(saveSheetKey)}
        recoveryKey={saveSheetKey ?? ""}
        accountIdentifier={vaultAccountIdentifier}
        locale={locale}
        onClose={() => setSaveSheetKey(null)}
      />

      {activeMiniApp && (
        <Suspense fallback={null}>
          <MiniAppRunnerModal
            app={activeMiniApp}
            locale={locale}
            onClose={() => setActiveMiniApp(null)}
            onAppUpdated={(updated) => {
              setActiveMiniApp(updated);
              setMiniAppsRefreshSeq((n) => n + 1);
            }}
            onEditWithAi={handleEditMiniAppWithAi}
            onToast={(msg) => showToast(msg)}
          />
        </Suspense>
      )}
    </section>
  );
}