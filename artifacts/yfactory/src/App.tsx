import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { deleteUser } from 'firebase/auth';
import {
  Bell,
  BellOff,
  BookMarked,
  BookOpen,
  Clapperboard,
  Globe2,
  Image as ImageIcon,
  LogOut,
  MessageCircle,
  Settings,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ErrorBoundary,
  type ErrorFallbackProps,
} from '@/components/error-boundary';
import { UserAvatar, resolveUserPhotoUrl } from '@/components/user-avatar';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { toast } from '@/hooks/use-toast';
import {
  completeOpenRouterOAuth,
  hasPendingOpenRouterOAuth,
  OPENROUTER_OAUTH_UPDATED_EVENT,
} from '@/lib/providers/openrouterOAuth';
import {
  QuickConnectGateway,
  checkActiveProviderState,
  isQuickConnectDismissed,
  setQuickConnectDismissed,
  type ActiveProviderCheckState,
} from '@/components/providers/QuickConnectGateway';
import { E2EE_VAULT_UPDATED_EVENT } from '@/lib/e2eeBrowserVault';
import { CUSTOM_GATEWAYS_UPDATED_EVENT } from '@/lib/providers/customGateways';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import LoginPage from '@/pages/login';
import SettingsPage from '@/pages/settings';
import NotFound from '@/pages/not-found';
import ChatScreen from '@/components/chat-screen';
import YFactoryExportSheetHost from '@/components/yfactory-export-sheet';
import SplashAnimation from '@/components/SplashAnimation';
import { AppUpdateBanner } from '@/components/app-update-banner';
import { notifyOtaAppReady } from '@/lib/platform/appUpdater';
import { BACK_EXIT_TOAST_EVENT } from '@/lib/navigation/backStack';
import { openYFactoryExportSheet } from '@/lib/yfactoryExportBus';
import LanguagePickerDialog from '@/components/language-picker-dialog';
import InAppCameraModal from '@/components/in-app-camera-modal';
import ConnectorsHubModal from '@/components/connectors-hub-modal';
import { useModalHistory } from '@/hooks/use-modal-history';
import { useBackEntry } from '@/hooks/use-back-entry';
import { BACK_PRIORITY } from '@/lib/platform/backStack';
import type { SettingsSubview } from '@/pages/settings';
import {
  applySkillsToImagePrompt,
  useYFactorySkills,
  type SkillScope,
} from '@/lib/skillsStore';
import {
  disableYFactoryNotifications,
  getNotificationUiState,
  registerYFactoryServiceWorker,
  requestYFactoryNotifications,
  sendYFactoryNotification,
  type NotificationUiState,
} from '@/lib/yfactoryNotifications';
import { SaveRecoveryKeySheet } from '@/components/vault-recovery-sheets';
import {
  applyDocumentLanguage,
  changeAppLanguage,
  findLanguageOption,
  isRtlLanguage,
} from '@/lib/languages';
import {
  DEFAULT_SECTION_CHANGE_EVENT,
  PROFILE_NAME_CHANGE_EVENT,
  hasCompletedDisplayNamePrompt,
  markDisplayNamePromptCompleted,
  normalizeAppSection,
  readDefaultAppSection,
  readSavedDisplayName,
  sanitizeDisplayName,
  writeSavedDisplayName,
  type DefaultAppSection,
} from '@/lib/appPreferences';
import {
  type ChatAgentRunResult,
  type ImageAgentCommand,
  type StoryAgentCommand,
} from '@/lib/chatAgent';
import {
  deleteUserDocument,
  restoreUserDocument,
} from '@/lib/userApiKeys';
import {
  generateImages,
  editImageFromReference,
  prepareImageReference,
  ImageEditError,
  ImageGenerationError,
  MAX_IMAGE_REFERENCE_FILE_BYTES,
} from '@/lib/imageApi';
import {
  readGeneratorSettings,
  writeGeneratorSettings,
  type GeneratedImageHistoryItem,
  type GeneratorSettings,
} from '@/lib/generationStorage';
import ImageStudioPanel from '@/components/imageStudio/ImageStudioPanel';
import {
  saveStudioImage,
  type ImageStudioRecord,
} from '@/lib/imageStudio/imageStore';
import {
  createStory,
  MAX_STORY_IMAGES,
  StoryLimitReachedError,
  startStorySceneGeneration,
  subscribeToStories,
  updateStoryScript,
  updateStorySettings,
  updateStoryTargetCount,
  type StoryImageRecord,
  type StoryRecord,
} from '@/lib/stories';
import {
  firebaseIsConfigured,
  firebaseConfigurationIssues,
  missingFirebaseFields,
  signInWithGoogle,
  signOutFromFirebase,
  updateFirebaseDisplayName,
} from '@/lib/firebase';
import {
  Route,
  Switch,
  useLocation,
  Router as WouterRouter,
} from 'wouter';

const queryClient = new QueryClient();

type AppSection = DefaultAppSection;

const StoryFactory = lazy(() => import('@/components/story-factory'));
const BookPublisher = lazy(() => import('@/components/book-publisher'));
const HiggsfieldConnector = lazy(() => import('@/components/higgsfield-connector'));

function StoryTabFallback({ resetError }: ErrorFallbackProps) {
  const { t } = useTranslation();
  return (
    <div className="factory-error story-tab-error" role="alert">
      <span>{t('stories.tabFailed')}</span>
      <button className="factory-quiet-button" type="button" onClick={resetError}>
        {t('stories.retryTab')}
      </button>
    </div>
  );
}

function MediaTabFallback({ resetError }: ErrorFallbackProps) {
  const { t } = useTranslation();
  return (
    <div className="notice notice-error app-tab-error" role="alert">
      <span>{t('status.tabFailed')}</span>
      <button className="factory-quiet-button" type="button" onClick={resetError}>
        {t('status.retryTab')}
      </button>
    </div>
  );
}

function StoryTabLoading() {
  const { t } = useTranslation();
  return <div className="factory-empty" role="status" aria-busy="true">{t('stories.loading')}</div>;
}

function Home() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [prompt, setPrompt] = useState('');
  const [generatorSettings, setGeneratorSettings] =
    useState<GeneratorSettings>(readGeneratorSettings);
  const [noticeKey, setNoticeKey] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false);
  const [imageEditCameraOpen, setImageEditCameraOpen] = useState(false);
  const [connectorsOpen, setConnectorsOpen] = useState(false);
  const [activeProviderState, setActiveProviderState] =
    useState<ActiveProviderCheckState>('unknown');
  const [quickConnectOpen, setQuickConnectOpen] = useState(false);
  const autoPromptedQuickConnectRef = useRef(false);
  const [notifState, setNotifState] = useState<NotificationUiState>(getNotificationUiState);
  const storyCountsRef = useRef<Map<string, number> | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [activeSection, setActiveSection] = useState<AppSection>(() => {
    if (
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('share_target') === '1'
    ) {
      return 'chat';
    }
    return readDefaultAppSection();
  });
  const lastNonChatSectionRef = useRef<Exclude<AppSection, 'chat'>>(
    (() => {
      const def = readDefaultAppSection();
      return def === 'chat' ? 'image' : def;
    })(),
  );
  const [customDisplayName, setCustomDisplayName] = useState<string>(() =>
    user?.uid ? readSavedDisplayName(user.uid) : '',
  );
  const [namePromptOpen, setNamePromptOpen] = useState(false);
  useModalHistory(imageEditCameraOpen, () => setImageEditCameraOpen(false));
  useModalHistory(namePromptOpen, () => setNamePromptOpen(false));
  const [namePromptDraft, setNamePromptDraft] = useState('');
  const [namePromptSaving, setNamePromptSaving] = useState(false);
  const tabButtonRefs = useRef<Partial<Record<AppSection, HTMLButtonElement | null>>>({});
  const chatOpen = activeSection === 'chat';
  const storiesOpen = activeSection === 'stories';
  const [storiesMode, setStoriesMode] = useState<'factory' | 'book' | 'higgsfield'>('factory');
  // Keep-alive: a tab stays mounted (hidden) after its first visit so switching
  // back is instant and never re-shows "Loading…" placeholders.
  const [visitedSections, setVisitedSections] = useState<ReadonlySet<AppSection>>(
    () => new Set<AppSection>([activeSection]),
  );
  const [visitedStoryModes, setVisitedStoryModes] = useState<
    ReadonlySet<'factory' | 'book' | 'higgsfield'>
  >(() => new Set(['factory']));
  useEffect(() => {
    setVisitedSections((prev) =>
      prev.has(activeSection) ? prev : new Set(prev).add(activeSection),
    );
  }, [activeSection]);
  useEffect(() => {
    setVisitedStoryModes((prev) =>
      prev.has(storiesMode) ? prev : new Set(prev).add(storiesMode),
    );
  }, [storiesMode]);
  const rootSectionRef = useRef<AppSection>(activeSection);
  const [activeStory, setActiveStory] = useState<StoryRecord | null>(null);
  const [pendingStorySave, setPendingStorySave] =
    useState<GeneratedImageHistoryItem | null>(null);
  const [connectorsInitialPreset, setConnectorsInitialPreset] =
    useState<'google_flow' | null>(null);
  const [chatPromptSeed, setChatPromptSeed] =
    useState<{ id: string; text: string } | null>(null);
  const [highlightedImageId, setHighlightedImageId] = useState<string | null>(null);
  const [isImageGenerating, setIsImageGenerating] = useState(false);
  const [imageEditFile, setImageEditFile] = useState<File | null>(null);
  const [imageEditPreviewUrl, setImageEditPreviewUrl] = useState('');
  const [imageEditPrompt, setImageEditPrompt] = useState('');
  const [isImageEditing, setIsImageEditing] = useState(false);
  const [imageEditError, setImageEditError] = useState('');
  const [imageError, setImageError] = useState('');
  const [downloadingRecordId, setDownloadingRecordId] = useState<string | null>(null);
  const imageGenerationAbortRef = useRef<AbortController | null>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const isRtl = isRtlLanguage(locale);
  const currentLanguage = findLanguageOption(locale);
  const statusMessage = noticeKey ? t(noticeKey) : '';

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem('yfactory.locale', locale);
    } catch {
      // Keep the current language active even if browser storage is unavailable.
    }
  }, [locale, isRtl]);

  useEffect(() => {
    try {
      writeGeneratorSettings(generatorSettings);
    } catch {
      // Settings remain usable for this session if local storage is unavailable.
    }
  }, [generatorSettings]);

  useEffect(() => {
    if (!imageEditFile) {
      setImageEditPreviewUrl('');
      return;
    }
    const previewUrl = URL.createObjectURL(imageEditFile);
    setImageEditPreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [imageEditFile]);

  useEffect(() => {
    if (!profileOpen) return;
    const closeOnPointerDown = (event: PointerEvent) => {
      if (!profileMenuRef.current?.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    const closeOnKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('pointerdown', closeOnPointerDown);
    window.addEventListener('keydown', closeOnKeyDown);
    return () => {
      document.removeEventListener('pointerdown', closeOnPointerDown);
      window.removeEventListener('keydown', closeOnKeyDown);
    };
  }, [profileOpen]);

  useEffect(
    () => () => {
      imageGenerationAbortRef.current?.abort();
    },
    [],
  );

  useEffect(() => {
    void registerYFactoryServiceWorker();
    setNotifState(getNotificationUiState());
    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; section?: string } | null;
      if (data?.type === 'yfactory:navigate' && data.section) {
        setActiveSection(normalizeAppSection(data.section));
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, []);

  useEffect(() => {
    if (!user?.uid) {
      storyCountsRef.current = null;
      return;
    }
    const unsub = subscribeToStories(
      user.uid,
      (stories) => {
        const prev = storyCountsRef.current;
        const nextMap = new Map<string, number>();
        for (const st of stories) {
          nextMap.set(st.id, st.imageCount);
          if (
            prev !== null &&
            st.targetCount > 0 &&
            st.imageCount >= st.targetCount
          ) {
            const prevCount = prev.get(st.id) ?? 0;
            if (prevCount < st.targetCount) {
              void sendYFactoryNotification(
                locale.startsWith('ar')
                  ? 'اكتمل توليد قصتك!'
                  : 'Story Generation Complete!',
                locale.startsWith('ar')
                  ? `قصة «${st.storyName}» جاهزة الآن (${st.imageCount}/${st.targetCount} مشهد).`
                  : `"${st.storyName}" is ready (${st.imageCount}/${st.targetCount} scenes).`,
                { section: 'stories', tag: `story-done-${st.id}` },
              );
            }
          }
        }
        storyCountsRef.current = nextMap;
      },
      () => undefined,
      () => undefined,
    );
    return () => unsub();
  }, [user?.uid, locale]);

  // First-login optional display name step (with Skip) & live profile name sync
  useEffect(() => {
    if (!user?.uid) return;
    const saved = readSavedDisplayName(user.uid);
    if (saved) {
      setCustomDisplayName(saved);
    } else if (user.displayName?.trim()) {
      setCustomDisplayName(user.displayName.trim());
      markDisplayNamePromptCompleted(user.uid);
    } else if (!hasCompletedDisplayNamePrompt(user.uid)) {
      setNamePromptDraft('');
      setNamePromptOpen(true);
    }

    const onNameChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ uid: string; displayName: string }>).detail;
      if (detail?.uid === user.uid) {
        setCustomDisplayName(detail.displayName);
      }
    };
    const onDefaultSec = (ev: Event) => {
      const next = (ev as CustomEvent<DefaultAppSection>).detail;
      if (next && next !== 'chat') {
        lastNonChatSectionRef.current = next;
      }
    };
    window.addEventListener(PROFILE_NAME_CHANGE_EVENT, onNameChange);
    window.addEventListener(DEFAULT_SECTION_CHANGE_EVENT, onDefaultSec);
    return () => {
      window.removeEventListener(PROFILE_NAME_CHANGE_EVENT, onNameChange);
      window.removeEventListener(DEFAULT_SECTION_CHANGE_EVENT, onDefaultSec);
    };
  }, [user?.uid, user?.displayName]);

  // Auto-show QuickConnectGateway only when zero active providers exist and user has not skipped it.
  useEffect(() => {
    if (!user?.uid) {
      autoPromptedQuickConnectRef.current = false;
      setActiveProviderState('unknown');
      return;
    }

    let cancelled = false;
    const evaluate = async () => {
      const nextState = await checkActiveProviderState();
      if (cancelled) return;
      setActiveProviderState(nextState);
      if (
        nextState === 'none' &&
        !isQuickConnectDismissed() &&
        !autoPromptedQuickConnectRef.current
      ) {
        autoPromptedQuickConnectRef.current = true;
        setQuickConnectOpen(true);
      }
    };

    void evaluate();

    const onProviderChange = () => {
      void evaluate();
    };
    window.addEventListener(E2EE_VAULT_UPDATED_EVENT, onProviderChange);
    window.addEventListener(CUSTOM_GATEWAYS_UPDATED_EVENT, onProviderChange);
    window.addEventListener(OPENROUTER_OAUTH_UPDATED_EVENT, onProviderChange);
    return () => {
      cancelled = true;
      window.removeEventListener(E2EE_VAULT_UPDATED_EVENT, onProviderChange);
      window.removeEventListener(CUSTOM_GATEWAYS_UPDATED_EVENT, onProviderChange);
      window.removeEventListener(OPENROUTER_OAUTH_UPDATED_EVENT, onProviderChange);
    };
  }, [user?.uid]);

  const handleConfirmFirstLoginName = async () => {
    if (!user?.uid || namePromptSaving) return;
    const clean = sanitizeDisplayName(namePromptDraft);
    if (!clean) {
      markDisplayNamePromptCompleted(user.uid);
      setNamePromptOpen(false);
      return;
    }
    setNamePromptSaving(true);
    try {
      await updateFirebaseDisplayName(clean).catch(() => undefined);
      writeSavedDisplayName(user.uid, clean);
      markDisplayNamePromptCompleted(user.uid);
      setCustomDisplayName(clean);
      setNamePromptOpen(false);
    } finally {
      setNamePromptSaving(false);
    }
  };

  const handleSkipFirstLoginName = () => {
    if (user?.uid) {
      markDisplayNamePromptCompleted(user.uid);
    }
    setNamePromptOpen(false);
  };

  const handleToggleNotifications = useCallback(async () => {
    if (notifState.enabled) {
      setNotifState(disableYFactoryNotifications());
      return;
    }
    const updated = await requestYFactoryNotifications(locale);
    setNotifState(updated);
  }, [notifState.enabled, locale]);

  // Back stack: non-root tab (10) and Stories sub-views (20).
  useBackEntry(
    activeSection !== rootSectionRef.current,
    () => selectSection(rootSectionRef.current),
    { priority: BACK_PRIORITY.tab },
  );
  useBackEntry(
    storiesOpen && storiesMode !== 'factory',
    () => setStoriesMode('factory'),
    { priority: BACK_PRIORITY.subView, kind: 'view' },
  );

  const selectSection = useCallback((section: AppSection) => {
    if (section !== 'chat') {
      lastNonChatSectionRef.current = section;
    }
    setActiveSection(section);
    setNoticeKey('');
    setImageError('');
    requestAnimationFrame(() => {
      tabButtonRefs.current[section]?.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    });
  }, []);

  const chooseImageTab = () => {
    selectSection('image');
  };

  const openProviderCenterFromHub = useCallback(
    (providerId?: string) => {
      if (providerId) {
        setLocation(
          `/settings?view=api-keys&modelsProvider=${encodeURIComponent(providerId)}`,
        );
      } else {
        setLocation('/settings?view=api-keys');
      }
    },
    [setLocation],
  );

  const handleStorySelected = useCallback((story: StoryRecord | null) => {
    setActiveStory(story);
  }, []);

  const getUserIdToken = useCallback(async () => {
    if (!user) throw new Error(t('status.authRequiredForAction'));
    return user.getIdToken();
  }, [t, user]);

  // Keep Skills synced silently in the background for Image/Chat/Stories/Code/Students
  useYFactorySkills(user ? getUserIdToken : undefined);

  const handleCancelPendingSave = useCallback(() => {
    setPendingStorySave(null);
  }, []);

  const handleTemporaryImageSaved = useCallback((
    _image: GeneratedImageHistoryItem,
    story: StoryRecord,
    savedImage: StoryImageRecord,
  ) => {
    setPendingStorySave(null);
    setActiveStory({
      ...story,
      imageCount: Math.min(MAX_STORY_IMAGES, story.imageCount + 1),
      storageBytes: story.storageBytes + savedImage.sizeBytes,
    });
    selectSection('stories');
  }, [selectSection]);

  const handleImageEditFile = (file: File | undefined) => {
    setImageEditError('');
    if (!file) {
      setImageEditFile(null);
      return;
    }
    const extension = file.name.split('.').pop()?.toLowerCase();
    const acceptedType = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      (!file.type && ['jpg', 'jpeg', 'png', 'webp'].includes(extension ?? ''));
    if (!acceptedType) {
      setImageEditFile(null);
      setImageEditError(t('imageEdit.invalidType'));
      return;
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_REFERENCE_FILE_BYTES) {
      setImageEditFile(null);
      setImageEditError(t('imageEdit.tooLarge'));
      return;
    }
    setImageEditFile(file);
  };

  const executeChatImageAgent = useCallback(
    async (
      cmd: ImageAgentCommand,
      autoNavigate: boolean,
      chatMeta?: { chatId?: string; chatTitle?: string },
    ): Promise<ChatAgentRunResult> => {
      if (!user) {
        return {
          ok: false,
          target: 'image',
          navigated: false,
          errorMessage: t('status.authRequired'),
        };
      }
      const promptToGenerate = cmd.prompt.trim();
      if (!promptToGenerate) {
        return {
          ok: false,
          target: 'image',
          navigated: false,
          errorMessage: t('status.imagePromptRequired'),
        };
      }

      setActiveStory(null);
      setPrompt(promptToGenerate);
      setGeneratorSettings((current) => ({
        ...current,
        imageCount: cmd.count,
      }));
      setNoticeKey('');
      setImageError('');

      if (autoNavigate) {
        selectSection('image');
      }

      const requestedImages = Number(cmd.count);
      setIsImageGenerating(true);
      imageGenerationAbortRef.current?.abort();
      const controller = new AbortController();
      imageGenerationAbortRef.current = controller;

      try {
        const idToken = await user.getIdToken();
        const effectivePrompt = applySkillsToImagePrompt(promptToGenerate);
        const result = await generateImages(
          idToken,
          null,
          effectivePrompt,
          requestedImages,
          controller.signal,
          {
            aspectRatio: generatorSettings.aspectRatio,
            preferredProvider: generatorSettings.modelId,
          },
        );

        const savedIds: string[] = [];
        for (const image of result.images) {
          const saved = await saveStudioImage({
            prompt: promptToGenerate,
            modelId: image.provider || generatorSettings.modelId || 'auto',
            aspectRatio: generatorSettings.aspectRatio,
            mode: 'create',
            source: 'chat-agent',
            sourceChatId: chatMeta?.chatId,
            sourceChatTitle: chatMeta?.chatTitle,
            savedToFactory: Boolean(image.savedToFactory),
            imageSource: image.imageData,
          });
          savedIds.push(saved.id);
        }

        if (savedIds[0] && autoNavigate) {
          setHighlightedImageId(savedIds[0]);
        }

        if (result.failedCount > 0 || result.skippedCount > 0) {
          setImageError(
            t('status.partialImageFailure', {
              failed: result.failedCount + result.skippedCount,
              total: requestedImages,
            }),
          );
        } else {
          setNoticeKey('status.imageBatchReady');
          void sendYFactoryNotification(
            'YFactory AI',
            t('status.imageBatchReady'),
            { section: 'image', tag: 'yfactory-image-ready' },
          );
        }
        return {
          ok: true,
          target: 'image',
          navigated: autoNavigate,
          savedImageIds: savedIds,
        };
      } catch (err) {
        const msg =
          err instanceof ImageGenerationError
            ? err.message
            : t('status.imageGenerateFailed');
        if (!controller.signal.aborted) {
          setImageError(msg);
        }
        return {
          ok: false,
          target: 'image',
          navigated: autoNavigate,
          errorMessage: msg,
        };
      } finally {
        if (imageGenerationAbortRef.current === controller) {
          imageGenerationAbortRef.current = null;
        }
        setIsImageGenerating(false);
      }
    },
    [generatorSettings.aspectRatio, generatorSettings.modelId, selectSection, t, user],
  );

  const executeChatStoryAgent = useCallback(
    async (
      cmd: StoryAgentCommand,
      autoNavigate: boolean,
    ): Promise<ChatAgentRunResult> => {
      if (!user) {
        return {
          ok: false,
          target: 'story',
          navigated: false,
          errorMessage: t('status.authRequired'),
        };
      }
      try {
        const idToken = await user.getIdToken();
        const storyId = cmd.storyId
          ? cmd.storyId
          : await createStory(user.uid, cmd.storyName);

        if (cmd.script.trim()) {
          await updateStoryScript(user.uid, storyId, cmd.script);
        }
        await updateStoryTargetCount(storyId, cmd.targetCount, idToken);
        await updateStorySettings(
          storyId,
          {
            aspectRatio: cmd.aspectRatio,
            characterTraits: cmd.characterTraits,
            keepOneProvider: cmd.keepOneProvider,
          },
          idToken,
        );

        const nextStory: StoryRecord = {
          id: storyId,
          storyName: cmd.storyName,
          script: cmd.script,
          createdAt: new Date(),
          imageCount: 0,
          storageBytes: 0,
          targetCount: cmd.targetCount,
          aspectRatio: cmd.aspectRatio,
          characterTraits: cmd.characterTraits,
          keepOneProvider: cmd.keepOneProvider,
          providerSwitchPending: false,
        };
        setActiveStory(nextStory);

        if (autoNavigate) {
          selectSection('stories');
        }

        if (cmd.startGeneration && cmd.script.trim()) {
          await startStorySceneGeneration(
            storyId,
            cmd.script,
            cmd.targetCount,
            idToken,
          );
        }

        return {
          ok: true,
          target: 'story',
          navigated: autoNavigate,
          storyId,
          storyName: cmd.storyName,
        };
      } catch (err) {
        return {
          ok: false,
          target: 'story',
          navigated: autoNavigate,
          errorMessage:
            err instanceof Error ? err.message : t('stories.saveFailed'),
        };
      }
    },
    [selectSection, t, user],
  );

  const openImageWorkspaceFromChat = useCallback((imageId?: string) => {
    if (imageId) {
      setHighlightedImageId(imageId);
    }
    selectSection('image');
  }, [selectSection]);

  const openChatFromImageStudio = useCallback((chatId: string) => {
    selectSection('chat');
    window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent('yfactory:open-chat-conversation', { detail: { chatId } }),
      );
    }, 60);
  }, [selectSection]);

  const openStoryWorkspaceFromChat = useCallback((storyId?: string) => {
    if (storyId) {
      setActiveStory((cur) =>
        cur && cur.id === storyId
          ? cur
          : {
              id: storyId,
              storyName: '',
              script: '',
              createdAt: new Date(),
              imageCount: 0,
              storageBytes: 0,
              targetCount: 10,
              aspectRatio: '16:9',
              characterTraits: [],
              keepOneProvider: true,
              providerSwitchPending: false,
            },
      );
    }
    selectSection('stories');
  }, [selectSection]);

  const handleGenerate = async () => {
    setNoticeKey('');
    setImageError('');
    const promptToGenerate = prompt.trim();
    if (!promptToGenerate) {
      setImageError(t('status.imagePromptRequired'));
      return;
    }
    if (!user) {
      setImageError(t('status.authRequired'));
      return;
    }

    if (activeStory && activeStory.imageCount >= MAX_STORY_IMAGES) {
      setImageError(t('stories.limitReached'));
      return;
    }
    const requestedImages = Number(generatorSettings.imageCount);
    const totalImages = activeStory
      ? Math.min(
          requestedImages,
          MAX_STORY_IMAGES - activeStory.imageCount,
        )
      : requestedImages;
    setIsImageGenerating(true);
    imageGenerationAbortRef.current?.abort();
    const controller = new AbortController();
    imageGenerationAbortRef.current = controller;
    try {
      const idToken = await user.getIdToken();
      if (activeStory) {
        const started = await startStorySceneGeneration(
          activeStory.id,
          promptToGenerate,
          totalImages,
          idToken,
          controller.signal,
        );
        if (started.skippedCount > 0) {
          setImageError(
            t('status.partialImageFailure', {
              failed: started.skippedCount,
              total: requestedImages,
            }),
          );
        }
        selectSection('stories');
        return;
      }
      const effectivePrompt = applySkillsToImagePrompt(promptToGenerate);
      const result = await generateImages(
        idToken,
        null,
        effectivePrompt,
        totalImages,
        controller.signal,
        {
          aspectRatio: generatorSettings.aspectRatio,
          preferredProvider: generatorSettings.modelId,
        },
      );

      for (const image of result.images) {
        await saveStudioImage({
          prompt: promptToGenerate,
          modelId: image.provider || generatorSettings.modelId || 'auto',
          aspectRatio: generatorSettings.aspectRatio,
          mode: 'create',
          source: 'studio',
          savedToFactory: Boolean(image.savedToFactory),
          imageSource: image.imageData,
        });
      }

      if (result.failedCount > 0 || result.skippedCount > 0) {
        setImageError(
          t('status.partialImageFailure', {
            failed: result.failedCount + result.skippedCount,
            total: requestedImages,
          }),
        );
      } else {
        setNoticeKey('status.imageBatchReady');
        void sendYFactoryNotification(
          'YFactory AI',
          t('status.imageBatchReady'),
          { section: 'image', tag: 'yfactory-image-ready' },
        );
      }
    } catch (generationError) {
      if (!controller.signal.aborted) {
        setImageError(
          generationError instanceof StoryLimitReachedError ||
            (generationError instanceof ImageGenerationError &&
              generationError.code === 'story_limit')
            ? t('stories.limitReached')
            : t('status.imageGenerateFailed'),
        );
      }
    } finally {
      if (imageGenerationAbortRef.current === controller) {
        imageGenerationAbortRef.current = null;
      }
      setIsImageGenerating(false);
    }
  };

  const handleImageEdit = async () => {
    setImageEditError('');
    const promptToEdit = imageEditPrompt.trim();
    if (!imageEditFile) {
      setImageEditError(t('imageEdit.referenceRequired'));
      return;
    }
    if (!promptToEdit) {
      setImageEditError(t('imageEdit.promptRequired'));
      return;
    }
    if (!user) {
      setImageEditError(t('status.authRequired'));
      return;
    }
    setIsImageEditing(true);
    try {
      const referenceImage = await prepareImageReference(imageEditFile);
      const effectiveEditPrompt = applySkillsToImagePrompt(promptToEdit);
      const edited = await editImageFromReference(
        await user.getIdToken(),
        effectiveEditPrompt,
        referenceImage,
        { preferredProvider: generatorSettings.modelId },
      );
      const saved = await saveStudioImage({
        prompt: promptToEdit,
        modelId: edited.provider || generatorSettings.modelId || 'auto',
        aspectRatio: '1:1',
        mode: 'edit',
        source: 'studio',
        savedToFactory: false,
        imageSource: edited.imageData,
      });
      setHighlightedImageId(saved.id);
      void sendYFactoryNotification(
        locale.startsWith('ar') ? 'اكتمل تعديل الصورة' : 'Image Edit Ready',
        promptToEdit.slice(0, 90),
        { section: 'image', tag: 'yfactory-image-edit-ready' },
      );
    } catch (error) {
      const code = error instanceof ImageEditError ? error.code : '';
      setImageEditError(
        code === 'image_edit_provider_missing' || code === 'missing_key'
          ? t('imageEdit.providerKeyMissing')
          : code === 'unsupported_image_input'
            ? t('imageEdit.unsupported')
            : code === 'invalid_reference'
              ? t('imageEdit.invalidReference')
              : code === 'reference_too_large'
                ? t('imageEdit.tooLarge')
                : t('imageEdit.failed'),
      );
    } finally {
      setIsImageEditing(false);
    }
  };

  const handleDownloadStudioRecord = async (
    record: ImageStudioRecord,
    previewUrl: string,
  ) => {
    setDownloadingRecordId(record.id);
    setImageError('');
    try {
      const shortId = record.id.slice(0, 8);
      openYFactoryExportSheet({
        title: `YFactory Image ${shortId}`,
        baseFilename: `yfactory-image-${shortId}`,
        extension: 'png',
        formatBadge: 'PNG',
        mimeType: record.mimeType || 'image/png',
        prepare: async () => {
          let imageBlob = record.blob;
          if (!imageBlob) {
            const response = await fetch(previewUrl);
            if (!response.ok) {
              throw new Error(`Image download failed with status ${response.status}.`);
            }
            imageBlob = await response.blob();
          }
          const extension =
            imageBlob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
          const { buildUniqueExportFilename } = await import('@/lib/yfactoryExportBus');
          return {
            blob: imageBlob,
            filename: buildUniqueExportFilename(`yfactory-image-${shortId}`, extension),
            mimeType: imageBlob.type || 'image/png',
          };
        },
      });
    } catch {
      setImageError(t('status.imageDownloadFailed'));
    } finally {
      setDownloadingRecordId(null);
    }
  };

  const handleLogout = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setPrompt('');
    setActiveStory(null);
    setPendingStorySave(null);
    try {
      await signOutFromFirebase();
      queryClient.clear();
      setProfileOpen(false);
      setLocation('/login');
    } catch {
      setImageError(t('status.signOutError'));
      setIsSigningOut(false);
    }
  };

  const profileName = customDisplayName || user?.displayName || user?.email || t('settings.creator');

  return (
    <div className={`workspace${isRtl ? ' rtl' : ''}${chatOpen ? ' chat-open' : ''}`} dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="topbar">
        <div className="brand" data-testid="brand-yfactory" aria-label="YFactory">
          <span className="brand-mark" aria-hidden="true">Y</span><span>YFactory</span>
        </div>
        <div className="header-tools">
          {notifState.supported && (
            <button
              type="button"
              style={{
                width: 40,
                height: 40,
                padding: 0,
                borderRadius: '50%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                cursor: 'pointer',
                background: notifState.enabled
                  ? 'rgba(234, 179, 46, 0.16)'
                  : 'var(--app-raised, rgba(255, 255, 255, 0.06))',
                border: notifState.enabled
                  ? '1px solid #eab32e'
                  : '1px solid var(--app-separator, rgba(255, 255, 255, 0.14))',
                color: notifState.enabled
                  ? '#eab32e'
                  : 'var(--app-secondary, #a1a1aa)',
              }}
              aria-label={
                notifState.enabled
                  ? locale.startsWith('ar')
                    ? 'إيقاف الإشعارات'
                    : 'Disable notifications'
                  : locale.startsWith('ar')
                    ? 'تفعيل الإشعارات'
                    : 'Enable notifications'
              }
              title={
                notifState.permission === 'denied'
                  ? locale.startsWith('ar')
                    ? 'الإشعارات محظورة من المتصفح — فعّلها من إعدادات الموقع'
                    : 'Notifications blocked in browser settings'
                  : notifState.enabled
                    ? locale.startsWith('ar')
                      ? 'الإشعارات مفعّلة (اضغط للإيقاف)'
                      : 'Notifications ON (tap to disable)'
                    : locale.startsWith('ar')
                      ? 'اضغط لتفعيل إشعارات التطبيق'
                      : 'Tap to enable system notifications'
              }
              data-testid="button-toggle-notifications"
              onClick={() => void handleToggleNotifications()}
            >
              {notifState.enabled ? (
                <Bell size={16} aria-hidden="true" />
              ) : (
                <BellOff size={16} aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            className="locale-trigger"
            aria-label={t('labels.language')}
            aria-haspopup="dialog"
            data-testid="select-language"
            onClick={() => setLanguagePickerOpen(true)}
          >
            <Globe2 size={16} aria-hidden="true" />
            <span>{currentLanguage.nativeName}</span>
          </button>
          <div className="profile-menu-wrap" ref={profileMenuRef}>
            <button
              className="profile-button"
              type="button"
              aria-label={t('labels.profile')}
              aria-haspopup="menu"
              aria-expanded={profileOpen}
              data-testid="button-profile"
              onClick={() => setProfileOpen((open) => !open)}
            >
              <UserAvatar
                user={user}
                displayName={customDisplayName || user?.displayName}
                imgClassName="profile-avatar-image"
                fallbackClassName="profile-avatar-initials"
              />
            </button>
            {profileOpen && (
              <div className="profile-menu" role="menu" aria-label={t('labels.profile')}>
                <div className="profile-menu-user">
                  <span className="profile-menu-name">{profileName}</span>
                  {user?.email && <span className="profile-menu-email">{user.email}</span>}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    setLocation('/settings');
                  }}
                  data-testid="button-profile-settings"
                >
                  <Settings size={16} />
                  <span>{t('labels.settings')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    setLocation('/settings?view=skills');
                  }}
                  data-testid="button-profile-skills"
                >
                  <Sparkles size={16} />
                  <span>{locale.startsWith('ar') ? 'مركز المهارات (Skills)' : 'Skills Center'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleLogout()}
                  disabled={isSigningOut}
                  data-testid="button-profile-logout"
                >
                  <LogOut size={16} />
                  <span>{isSigningOut ? t('auth.signingOut') : t('auth.logout')}</span>
                </button>
              </div>
            )}
          </div>
          <button
            className="settings-button"
            type="button"
            aria-label={t('labels.settings')}
            data-testid="button-settings"
            onClick={() => setLocation('/settings')}
          >
            <Settings size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="main">
        <nav
          className="tabs tabs-three"
          role="tablist"
          aria-label={t('labels.tabs')}
          data-testid="media-tabs"
        >
          <button
            ref={(el) => { tabButtonRefs.current.image = el; }}
            type="button"
            role="tab"
            aria-selected={activeSection === 'image'}
            className={`tab${activeSection === 'image' ? ' active' : ''}`}
            onClick={chooseImageTab}
            data-testid="tab-image"
          >
            <ImageIcon size={20} />
            <span>{t('tabs.image')}</span>
          </button>
          <button
            ref={(el) => { tabButtonRefs.current.chat = el; }}
            type="button"
            role="tab"
            aria-selected={activeSection === 'chat'}
            className={`tab${activeSection === 'chat' ? ' active' : ''}`}
            onClick={() => selectSection('chat')}
            data-testid="tab-chat"
          >
            <MessageCircle size={19} />
            <span>{t('tabs.chat')}</span>
          </button>
          <button
            ref={(el) => { tabButtonRefs.current.stories = el; }}
            type="button"
            role="tab"
            aria-selected={activeSection === 'stories'}
            className={`tab${activeSection === 'stories' ? ' active' : ''}`}
            onClick={() => selectSection('stories')}
            data-testid="tab-stories"
          >
            <BookOpen size={19} />
            <span>{t('tabs.stories')}</span>
          </button>
        </nav>

        {(chatOpen || visitedSections.has('chat')) && (
          <div className="yf-tab-pane" hidden={!chatOpen}>
          <ChatScreen
            onBack={() => selectSection(lastNonChatSectionRef.current)}
            getIdToken={getUserIdToken}
            onOpenSecrets={() => {
              selectSection(lastNonChatSectionRef.current);
              setLocation('/settings?view=api-keys');
            }}
            onOpenModels={(key) => {
              selectSection(lastNonChatSectionRef.current);
              setLocation(
                `/settings?view=api-keys&modelsProvider=${encodeURIComponent(key.provider)}&modelsKeyId=${encodeURIComponent(key.id)}`,
              );
            }}
            onExecuteImageAgent={executeChatImageAgent}
            onExecuteStoryAgent={executeChatStoryAgent}
            onOpenImagePage={openImageWorkspaceFromChat}
            onOpenStoryPage={openStoryWorkspaceFromChat}
            onOpenProviderCenter={(providerId) => openProviderCenterFromHub(providerId)}
            onOpenConnectors={() => {
              setConnectorsInitialPreset(null);
              setConnectorsOpen(true);
            }}
            hasNoActiveProvider={activeProviderState === 'none'}
            onOpenQuickConnect={() => setQuickConnectOpen(true)}
            initialPromptSeed={chatPromptSeed}
            onConsumePromptSeed={() => setChatPromptSeed(null)}
          />
          </div>
        )}

        {(storiesOpen || visitedSections.has('stories')) && user && (
          <div className="yf-tab-pane" hidden={!storiesOpen}>
          <ErrorBoundary FallbackComponent={StoryTabFallback}>
            <div className="stories-subnav" role="tablist" aria-label={t('tabs.stories')}>
              <button
                type="button"
                role="tab"
                aria-selected={storiesMode === 'factory'}
                className={`stories-subnav-btn${storiesMode === 'factory' ? ' is-active' : ''}`}
                onClick={() => setStoriesMode('factory')}
                data-testid="stories-subtab-factory"
              >
                <BookOpen size={15} aria-hidden="true" />
                <span>{t('tabs.stories')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={storiesMode === 'book'}
                className={`stories-subnav-btn${storiesMode === 'book' ? ' is-active' : ''}`}
                onClick={() => setStoriesMode('book')}
                data-testid="stories-subtab-book"
              >
                <BookMarked size={15} aria-hidden="true" />
                <span>{locale.startsWith('ar') ? 'ناشر كتب PDF' : 'PDF Book Publisher'}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={storiesMode === 'higgsfield'}
                className={`stories-subnav-btn${storiesMode === 'higgsfield' ? ' is-active' : ''}`}
                onClick={() => setStoriesMode('higgsfield')}
                data-testid="stories-subtab-higgsfield"
              >
                <Clapperboard size={15} aria-hidden="true" />
                <span>{locale.startsWith('ar') ? 'موصّل Higgsfield' : 'Higgsfield'}</span>
              </button>
            </div>
            <Suspense fallback={<StoryTabLoading />}>
              {visitedStoryModes.has('book') && (
                <div className="yf-tab-pane" hidden={storiesMode !== 'book'} data-pb-surface="view">
                  <BookPublisher
                    key={activeStory?.id ?? 'no-story'}
                    uid={user.uid}
                    locale={locale}
                    authorDefaultName={profileName}
                    initialStory={activeStory}
                    getIdToken={getUserIdToken}
                  />
                </div>
              )}
              {visitedStoryModes.has('higgsfield') && (
                <div className="yf-tab-pane" hidden={storiesMode !== 'higgsfield'} data-pb-surface="view">
                  <HiggsfieldConnector
                    key={activeStory?.id ?? 'no-story'}
                    uid={user.uid}
                    locale={locale}
                    initialStory={activeStory}
                    getIdToken={getUserIdToken}
                    onOpenGoogleFlowMcp={() => {
                      setConnectorsInitialPreset('google_flow');
                      setConnectorsOpen(true);
                    }}
                    onGenerateWithGoogleFlowMcp={(promptText) => {
                      setChatPromptSeed({
                        id: `gf_${Date.now()}`,
                        text: promptText,
                      });
                      selectSection('chat');
                    }}
                  />
                </div>
              )}
              <StoryFactory
                uid={user.uid}
                getIdToken={getUserIdToken}
                visible={storiesOpen && storiesMode === 'factory'}
                selectedStoryId={activeStory?.id ?? null}
                pendingImage={pendingStorySave}
                onStorySelected={handleStorySelected}
                onTemporaryImageSaved={handleTemporaryImageSaved}
                onCancelPendingSave={handleCancelPendingSave}
              />
            </Suspense>
          </ErrorBoundary>
          </div>
        )}

        {(activeSection === 'image' || visitedSections.has('image')) && (
          <div className="yf-tab-pane" hidden={activeSection !== 'image'}>
          <ErrorBoundary FallbackComponent={MediaTabFallback}>
            <ImageStudioPanel
              locale={locale}
              isRtl={isRtl}
              prompt={prompt}
              onPromptChange={(value) => {
                setPrompt(value);
                setNoticeKey('');
                setImageError('');
              }}
              generatorSettings={generatorSettings}
              onSettingsChange={setGeneratorSettings}
              isImageGenerating={isImageGenerating}
              onGenerate={() => void handleGenerate()}
              imageError={imageError}
              statusMessage={statusMessage}
              imageEditFile={imageEditFile}
              imageEditPreviewUrl={imageEditPreviewUrl}
              imageEditPrompt={imageEditPrompt}
              onImageEditPromptChange={(value) => {
                setImageEditPrompt(value);
                setImageEditError('');
              }}
              onSelectEditFile={handleImageEditFile}
              onOpenCamera={() => setImageEditCameraOpen(true)}
              isImageEditing={isImageEditing}
              onGenerateEdit={() => void handleImageEdit()}
              imageEditError={imageEditError}
              onDownloadRecord={(rec, url) => void handleDownloadStudioRecord(rec, url)}
              downloadingRecordId={downloadingRecordId}
              highlightedImageId={highlightedImageId}
              onClearHighlightedImage={() => setHighlightedImageId(null)}
              onOpenChat={openChatFromImageStudio}
            />
          </ErrorBoundary>
          </div>
        )}
      </main>
      <LanguagePickerDialog
        open={languagePickerOpen}
        currentCode={currentLanguage.code}
        onClose={() => setLanguagePickerOpen(false)}
        onSelect={(lang) => {
          changeAppLanguage(lang.code);
          setNoticeKey('');
        }}
      />
      <InAppCameraModal
        open={imageEditCameraOpen}
        locale={locale}
        mode="photo"
        onClose={() => setImageEditCameraOpen(false)}
        onCapture={(file) => handleImageEditFile(file)}
      />
      <ConnectorsHubModal
        open={connectorsOpen}
        locale={locale}
        getIdToken={user ? getUserIdToken : undefined}
        initialPresetId={connectorsInitialPreset}
        onClose={() => {
          setConnectorsOpen(false);
          setConnectorsInitialPreset(null);
        }}
      />
      {namePromptOpen && (
        <div
          className="lang-picker-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={locale.startsWith('ar') ? 'اختر اسم العرض' : 'Choose your display name'}
          dir={isRtl ? 'rtl' : 'ltr'}
          data-testid="first-login-name-dialog"
        >
          <section className="yf-onboard-name-card">
            <div className="yf-onboard-name-head">
              <UserRound size={22} style={{ color: 'var(--app-accent)' }} aria-hidden="true" />
              <h2>{locale.startsWith('ar') ? 'مرحباً بك في YFactory AI' : 'Welcome to YFactory AI'}</h2>
            </div>
            <p>
              {locale.startsWith('ar')
                ? 'يمكنك اختيار اسم العرض الذي يظهر في حسابك وكتبك (خطوة اختيارية يمكنك تخطيها وتعديلها لاحقاً من الإعدادات).'
                : 'Choose an optional display name for your profile and books. You can skip this or change it anytime in Settings.'}
            </p>
            <input
              type="text"
              inputMode="text"
              autoComplete="name"
              maxLength={60}
              dir="auto"
              className="yf-settings-text-input"
              value={namePromptDraft}
              onChange={(e) => setNamePromptDraft(e.target.value)}
              placeholder={locale.startsWith('ar') ? 'اكتب اسمك (اختياري)...' : 'Your name (optional)...'}
              data-testid="input-first-login-name"
            />
            <div className="yf-onboard-name-actions">
              <button
                type="button"
                className="lang-picker-cancel-btn"
                disabled={namePromptSaving}
                onClick={handleSkipFirstLoginName}
                data-testid="button-skip-first-login-name"
              >
                {locale.startsWith('ar') ? 'تخطي' : 'Skip'}
              </button>
              <button
                type="button"
                className="lang-picker-confirm-btn"
                disabled={namePromptSaving}
                onClick={() => void handleConfirmFirstLoginName()}
                data-testid="button-save-first-login-name"
              >
                {namePromptSaving
                  ? locale.startsWith('ar')
                    ? 'جارٍ الحفظ...'
                    : 'Saving...'
                  : locale.startsWith('ar')
                    ? 'حفظ والمتابعة'
                    : 'Save & Continue'}
              </button>
            </div>
          </section>
        </div>
      )}
      {quickConnectOpen && (
        <QuickConnectGateway
          locale={locale}
          onSkip={() => setQuickConnectOpen(false)}
          onOpenProviderCenter={() => {
            setQuickConnectOpen(false);
            setLocation('/settings?view=api-keys');
          }}
          onConnected={() => {
            setQuickConnectOpen(false);
            setActiveProviderState('active');
            selectSection('chat');
          }}
        />
      )}
    </div>
  );
}

function LoginRoute() {
  const { user, loading } = useAuth();
  const [, setLocation] = useLocation();
  const [signInLoading, setSignInLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) setLocation('/');
  }, [loading, setLocation, user]);

  const handleGoogleSignIn = async () => {
    setError(null);
    setErrorMessage(null);
    if (!firebaseIsConfigured) {
      setError('firebase-config');
      const configProblems = [
        ...missingFirebaseFields.map((field) => `Missing Firebase environment variable: ${field}.`),
        ...firebaseConfigurationIssues,
      ];
      setErrorMessage(configProblems.join(' '));
      return;
    }
    setSignInLoading(true);
    try {
      await signInWithGoogle();
      setLocation('/');
    } catch (signInError) {
      const errorDetails =
        typeof signInError === 'object' &&
        signInError !== null
          ? (signInError as { code?: unknown; message?: unknown })
          : {};
      const code =
        typeof errorDetails.code === 'string' ? errorDetails.code : 'unknown';
      const message =
        typeof errorDetails.message === 'string'
          ? errorDetails.message
          : signInError instanceof Error
            ? signInError.message
            : String(signInError);
      setError(code);
      setErrorMessage(message);
    } finally {
      setSignInLoading(false);
    }
  };

  return (
    <LoginPage
      loading={signInLoading}
      error={error}
      errorMessage={errorMessage}
      onGoogleSignIn={() => void handleGoogleSignIn()}
    />
  );
}

function AuthResolutionSkeleton() {
  return (
    <main className="auth-resolution-skeleton" role="status" aria-busy="true">
      <span />
      <div>
        <span />
        <span />
      </div>
      <section>
        <span />
        <span />
        <span />
      </section>
    </main>
  );
}

function ProtectedHome() {
  const { user, loading } = useAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!loading && !user) setLocation('/login');
  }, [loading, setLocation, user]);

  if (loading) return <AuthResolutionSkeleton />;
  if (!user) return null;
  return <Home />;
}

function ProtectedSettings() {
  const { t } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const [, setLocation] = useLocation();

  const initialSubview: SettingsSubview = (() => {
    const view = new URLSearchParams(window.location.search).get('view');
    if (
      view === 'api-keys' ||
      view === 'vault-security' ||
      view === 'storage-about' ||
      view === 'skills' ||
      view === 'profile'
    ) {
      return view;
    }
    return null;
  })();

  const initialSkillScope = (() => {
    const s = new URLSearchParams(window.location.search).get('scope');
    if (
      s === 'image' ||
      s === 'chat' ||
      s === 'stories' ||
      s === 'code' ||
      s === 'students'
    ) {
      return s as SkillScope;
    }
    return 'all' as SkillScope;
  })();

  const getIdToken = useCallback(async () => {
    if (!user) throw new Error(t('status.authRequiredForAction'));
    return user.getIdToken();
  }, [t, user]);

  const { activeIds: activeSkillIds } = useYFactorySkills(
    user ? getIdToken : undefined,
  );

  useEffect(() => {
    if (!authLoading && !user) setLocation('/login');
  }, [authLoading, setLocation, user]);

  if (authLoading) return <AuthResolutionSkeleton />;
  if (!user) return null;

  const handleLogout = async () => {
    await signOutFromFirebase();
    queryClient.clear();
    setLocation('/login');
  };

  const handleDeleteAccount = async () => {
    if (!user) return;
    const uid = user.uid;
    const idToken = await user.getIdToken(true);
    const resp = await fetch('/api/account', {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      cache: 'no-store',
    });

    if (!resp.ok && resp.status !== 204) {
      // Fallback to client-side deletion only if server route is unavailable
      const previousDocument = await deleteUserDocument(uid).catch(() => null);
      try {
        await deleteUser(user);
      } catch (deleteAuthError) {
        if (previousDocument) {
          await restoreUserDocument(uid, previousDocument).catch(() => undefined);
        }
        throw deleteAuthError;
      }
    }

    try {
      window.localStorage.removeItem(`yfactory.profile.displayName.${uid}`);
      window.localStorage.removeItem(`yfactory.profile.namePromptDone.${uid}`);
      window.localStorage.removeItem(`yfactory.connector.higgsfield.v1.${uid}`);
      window.localStorage.removeItem('yfactory.chat.activeConversationId');
    } catch {
      // ignore storage cleanup errors
    }
    queryClient.clear();
    await signOutFromFirebase().catch(() => undefined);
    setLocation('/login');
  };

  return (
    <SettingsPage
      user={{
        uid: user?.uid ?? null,
        displayName: user?.displayName ?? null,
        email: user?.email ?? null,
        photoURL: resolveUserPhotoUrl(user),
        providerData: user?.providerData ?? null,
      }}
      getIdToken={getIdToken}
      initialSubview={initialSubview}
      initialSkillScope={initialSkillScope}
      activeSkillCount={activeSkillIds.length}
      initialModelTarget={(() => {
        const params = new URLSearchParams(window.location.search);
        const provider = params.get('modelsProvider');
        const id = params.get('modelsKeyId');
        return provider && id ? { provider, id } : null;
      })()}
      onBack={() => setLocation('/')}
      onLogout={handleLogout}
      onDeleteAccount={handleDeleteAccount}
    />
  );
}

function VaultBootstrapHost() {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [promptRecoveryKey, setPromptRecoveryKey] = useState<string | null>(null);
  const bootstrappedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!user?.uid) {
      bootstrappedUidRef.current = null;
      setPromptRecoveryKey(null);
      return;
    }
    if (bootstrappedUidRef.current === user.uid) return;
    bootstrappedUidRef.current = user.uid;

    let active = true;
    void (async () => {
      try {
        const { ensureBrowserVaultInitialized } = await import('@/lib/e2eeBrowserVault');
        const init = await ensureBrowserVaultInitialized();
        if (active && init.shouldPromptBackup && init.recoveryKey) {
          setPromptRecoveryKey(init.recoveryKey);
        }
      } catch {
        // Non-blocking: vault can still be initialized or unlocked from Settings / Provider Center
      }
    })();

    return () => {
      active = false;
    };
  }, [user?.uid]);

  useEffect(() => {
    const onPromptBackup = (event: Event) => {
      const detail = (event as CustomEvent<{ recoveryKey?: string }>).detail;
      if (detail?.recoveryKey) {
        setPromptRecoveryKey(detail.recoveryKey);
      }
    };
    window.addEventListener('yfactory:e2ee-vault-prompt-backup', onPromptBackup);
    return () => {
      window.removeEventListener('yfactory:e2ee-vault-prompt-backup', onPromptBackup);
    };
  }, []);

  if (!user || !promptRecoveryKey) return null;

  return (
    <SaveRecoveryKeySheet
      open={Boolean(promptRecoveryKey)}
      recoveryKey={promptRecoveryKey}
      accountIdentifier={user.email || user.uid}
      locale={locale}
      onClose={() => setPromptRecoveryKey(null)}
    />
  );
}

function OpenRouterOAuthCallbackHost() {
  const { i18n } = useTranslation();
  const [, setLocation] = useLocation();
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current || typeof window === 'undefined') return;
    const { pathname, search } = window.location;
    const params = new URLSearchParams(search);
    const code = params.get('code')?.trim() ?? '';
    const isOAuthCallbackPath = pathname.includes('/oauth/openrouter');
    const isCodeForPending = Boolean(code) && hasPendingOpenRouterOAuth();

    if (!isOAuthCallbackPath && !isCodeForPending) return;
    handledRef.current = true;

    // Immediately strip ?code=... (and callback path) so refreshes never re-submit a used code.
    try {
      window.history.replaceState({}, '', '/');
    } catch {
      // Ignore history errors
    }
    setLocation('/');

    if (!code) return;

    const isAr = (i18n.resolvedLanguage ?? i18n.language).startsWith('ar');
    void completeOpenRouterOAuth(code).then((res) => {
      if (res.ok) {
        setQuickConnectDismissed(false);
        const count = res.syncedModelsCount;
        toast({
          title: isAr
            ? 'تم ربط حساب OpenRouter · تمت مزامنة النماذج'
            : 'OpenRouter account connected · Models synced',
          description:
            typeof count === 'number' && count > 0
              ? isAr
                ? `${count} نموذج جاهز للاستخدام في كل أدوات YFactory.`
                : `${count} models ready across all YFactory tools.`
              : undefined,
        });
      } else {
        toast({
          variant: 'destructive',
          title: isAr ? 'تعذّر ربط حساب OpenRouter' : 'OpenRouter connection failed',
          description: res.error,
        });
      }
    });
  }, [i18n, setLocation]);

  return null;
}

function Router() {
  return (
    // Keep a shared shell (sidebar, navbar) outside the boundary so it
    // survives a page crash.
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/login" component={LoginRoute} />
        <Route path="/settings" component={ProtectedSettings} />
        <Route path="/" component={ProtectedHome} />
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  const [showSplash, setShowSplash] = useState(true);
  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  useEffect(() => {
    // Confirm the active OTA bundle booted cleanly so the native watchdog
    // clears pendingBuild and removes stale older bundle directories.
    void notifyOtaAppReady();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <LocaleDirectionSync />
          <AuthProvider>
            <Router />
            <VaultBootstrapHost />
            <OpenRouterOAuthCallbackHost />
          </AuthProvider>
        </WouterRouter>
        <Toaster />
        <AppUpdateBanner />
        <YFactoryExportSheetHost />
        <RootExitToastHost />
        {showSplash && <SplashAnimation onComplete={handleSplashComplete} />}
      </TooltipProvider>
    </QueryClientProvider>
  );
}

function RootExitToastHost() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let timer: number | null = null;
    const onToast = (ev: Event) => {
      const detail = (ev as CustomEvent<{ message?: string }>).detail;
      const text = detail?.message?.trim();
      if (!text) return;
      setMessage(text);
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setMessage(null);
        timer = null;
      }, 1800);
    };
    window.addEventListener(BACK_EXIT_TOAST_EVENT, onToast);
    return () => {
      window.removeEventListener(BACK_EXIT_TOAST_EVENT, onToast);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  if (!message) return null;
  return (
    <div
      className="yf-exit-toast"
      role="status"
      aria-live="polite"
      data-testid="app-exit-toast"
    >
      {message}
    </div>
  );
}

function LocaleDirectionSync() {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;

  useEffect(() => {
    applyDocumentLanguage(locale);
  }, [locale]);

  return null;
}

export default App;