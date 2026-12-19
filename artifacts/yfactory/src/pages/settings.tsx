import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBackEntry } from '@/hooks/use-back-entry';
import { BACK_PRIORITY } from '@/lib/platform/backStack';
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe2,
  HardDrive,
  Home,
  Image as ImageIcon,
  Info,
  KeyRound,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Monitor,
  Moon,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import ConfirmActionDialog, {
  type ConfirmActionDialogHandle,
} from '@/components/confirm-action-dialog';
import { UserAvatar } from '@/components/user-avatar';
import ProviderCenter from '@/components/provider-center';
import { SkillsSettingsPanel } from '@/components/skills-hub-modal';
import { LocalMemoryPanel } from '@/components/LocalMemoryPanel';
import { YSearchSettingsPanel } from '@/components/YSearchSettingsPanel';
import {
  SaveRecoveryKeySheet,
  UnlockVaultSheet,
  VaultLockedBanner,
  triggerRecoveryKeyDownload,
} from '@/components/vault-recovery-sheets';
import {
  loadKeyPoolStatus,
  loadProviders,
  loadStorageUsage,
  type KeyPoolProviderStatus,
} from '@/lib/apiKeyVault';
import {
  CHAT_FONT_SIZE_SPECS,
  getNotificationAvailability,
  isSpeechSynthesisSupported,
  listRealSpeechVoices,
  markDisplayNamePromptCompleted,
  readAppThemeMode,
  readChatFontSize,
  readDefaultAppSection,
  readNotificationsEnabled,
  readPreferredVoiceUri,
  readSavedDisplayName,
  resolveAppTheme,
  sanitizeDisplayName,
  stopSpeechPreview,
  subscribeSystemThemeChange,
  toggleAppNotifications,
  writeAppThemeMode,
  writeChatFontSize,
  writeDefaultAppSection,
  writePreferredVoiceUri,
  writeSavedDisplayName,
  type AppTheme,
  type AppThemeMode,
  type ChatFontSizeLevel,
  type DefaultAppSection,
  type NotificationAvailability,
  type RealSpeechVoiceOption,
} from '@/lib/appPreferences';
import { readChatAutoNavigate, writeChatAutoNavigate } from '@/lib/chatAgent';
import {
  E2EE_VAULT_UPDATED_EVENT,
  ensureBrowserVaultInitialized,
  getBrowserVaultStatus,
  getLocalRecoveryKeyForDisplay,
  rotateBrowserVaultRecoveryKey,
  type VaultStatusSnapshot,
} from '@/lib/e2eeBrowserVault';
import { updateFirebaseDisplayName } from '@/lib/firebase';
import {
  SYSTEM_LANGUAGE_CODE,
  changeAppLanguage,
  detectSystemLanguageCode,
  findLanguageOption,
  getAvailableLanguages,
  getStoredLanguageChoice,
  isRtlLanguage,
} from '@/lib/languages';
import type { SkillScope } from '@/lib/skillsStore';
import { formatOtaBytes, useAppUpdater } from '@/lib/platform/appUpdater';
import {
  clearImageStudioHistory,
  clearTemporaryMediaCache,
  getBrowserStorageSummary,
  type BrowserStorageSummary,
} from '@/lib/storageCleaner';
import { maskRecoveryKey } from '@/lib/vaultRecoveryCrypto';
import { getVaultUiStrings } from '@/lib/vaultUiStrings';
import './auth-pages.css';

export type SettingsUser = {
  uid: string | null;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  providerData?: ReadonlyArray<{ photoURL?: string | null } | null> | null;
};

export type SettingsSubview =
  | null
  | 'profile'
  | 'skills'
  | 'api-keys'
  | 'vault-security'
  | 'language'
  | 'font-size'
  | 'default-screen'
  | 'voice'
  | 'preferences'
  | 'storage-about';

export type SettingsPageProps = {
  user: SettingsUser;
  getIdToken?: () => Promise<string>;
  initialSubview?: SettingsSubview;
  initialSkillScope?: SkillScope;
  activeSkillCount?: number;
  initialModelTarget?: { provider: string; id: string } | null;
  onBack: () => void;
  onLogout: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
};

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function getSectionMeta(
  section: DefaultAppSection,
  isAr: boolean,
  isFr: boolean,
): { label: string; desc: string } {
  if (section === 'chat') {
    return {
      label: isAr ? 'الوكيل (Agent)' : 'Agent',
      desc: isAr
        ? 'ابدأ مباشرةً بمحادثة جديدة ونظيفة مع الوكيل عند فتح التطبيق'
        : isFr
          ? 'Ouvrir directement une nouvelle session Agent au lancement'
          : 'Open directly into a clean new AI Agent workspace on launch',
    };
  }
  if (section === 'image') {
    return {
      label: isAr ? 'استوديو الصور (Images)' : isFr ? 'Images' : 'Image Studio',
      desc: isAr
        ? 'افتح توليد وتعديل الصور كواجهة رئيسية'
        : 'Launch straight into image generation and editing',
    };
  }
  return {
    label: isAr ? 'قصصي (My Stories)' : isFr ? 'Mes histoires' : 'My Stories',
    desc: isAr
      ? 'افتح مصنع القصص المصوّرة وناشر كتب PDF مباشرةً'
      : 'Launch into Story Factory & PDF Book Publisher',
  };
}

const VAULT_UI_STATE_KEY = 'yfactory_vault_ui_state';
type CachedVaultUiState = 'locked' | 'unlocked' | 'uninitialized';

function readCachedVaultUiState(): CachedVaultUiState | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(VAULT_UI_STATE_KEY);
    if (val === 'locked' || val === 'unlocked' || val === 'uninitialized') {
      return val;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeCachedVaultUiState(state: CachedVaultUiState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VAULT_UI_STATE_KEY, state);
  } catch {
    // Ignore storage write errors
  }
}

export default function SettingsPage({
  user,
  getIdToken,
  initialSubview = null,
  initialSkillScope = 'all',
  activeSkillCount = 0,
  initialModelTarget = null,
  onBack,
  onLogout,
  onDeleteAccount,
}: SettingsPageProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const isRtl = isRtlLanguage(locale);
  const isAr = locale.toLowerCase().startsWith('ar');
  const isFr = locale.toLowerCase().startsWith('fr');
  const currentLang = findLanguageOption(locale);
  const systemDetectedLang = useMemo(
    () => findLanguageOption(detectSystemLanguageCode()),
    [],
  );

  const [subview, setSubview] = useState<SettingsSubview>(initialSubview);
  const settingsScrollRef = useRef<HTMLDivElement | null>(null);
  const savedRootScrollTopRef = useRef(0);
  const prevSubviewRef = useRef<SettingsSubview>(initialSubview);
  const appUpdater = useAppUpdater(false);

  const openSubview = useCallback((next: SettingsSubview) => {
    if (prevSubviewRef.current === null && next !== null) {
      savedRootScrollTopRef.current = settingsScrollRef.current?.scrollTop ?? 0;
    }
    setSubview(next);
  }, []);

  useEffect(() => {
    const prev = prevSubviewRef.current;
    prevSubviewRef.current = subview;
    const scroller = settingsScrollRef.current;
    if (!scroller) return;
    if (subview === null && prev !== null) {
      const target = savedRootScrollTopRef.current;
      requestAnimationFrame(() => {
        if (settingsScrollRef.current) {
          settingsScrollRef.current.scrollTop = target;
        }
      });
    } else if (subview !== null && prev !== subview) {
      scroller.scrollTop = 0;
    }
  }, [subview]);

  // Storage & key pool
  const [storageUsage, setStorageUsage] = useState<{
    configured: boolean;
    usedBytes: number | null;
    limitBytes: number | null;
  } | null>(null);
  const [storageUsageError, setStorageUsageError] = useState('');
  const [keyPoolStatus, setKeyPoolStatus] = useState<KeyPoolProviderStatus[] | null>(null);
  const [cloudinaryEnabled, setCloudinaryEnabled] = useState(true);

  // Theme, notifications, auto-nav
  const [chatAutoNavigate, setChatAutoNavigate] = useState<boolean>(readChatAutoNavigate);
  const [themeMode, setThemeMode] = useState<AppThemeMode>(readAppThemeMode);
  const [theme, setTheme] = useState<AppTheme>(() => resolveAppTheme(readAppThemeMode()));
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(readNotificationsEnabled);
  const [notifStatus, setNotifStatus] = useState<NotificationAvailability>(getNotificationAvailability);
  const [notifBusy, setNotifBusy] = useState(false);

  useEffect(() => {
    return subscribeSystemThemeChange((resolved) => {
      setTheme(resolved);
    });
  }, []);

  // Profile Display Name
  const savedLocalName = user.uid ? readSavedDisplayName(user.uid) : '';
  const initialDisplayName = savedLocalName || user.displayName || '';
  const [nameDraft, setNameDraft] = useState(initialDisplayName);
  const [savedName, setSavedName] = useState(initialDisplayName);
  const [nameSaving, setNameSaving] = useState(false);
  const [nameFeedback, setNameFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Language subview state
  const [langSearch, setLangSearch] = useState('');
  const [langChoice, setLangChoice] = useState<string>(getStoredLanguageChoice);
  const [pendingLangCode, setPendingLangCode] = useState<string>(getStoredLanguageChoice);
  const [langSavedMsg, setLangSavedMsg] = useState('');

  // Chat Text Size subview state
  const [fontSize, setFontSize] = useState<ChatFontSizeLevel>(readChatFontSize);
  const [fontSavedMsg, setFontSavedMsg] = useState('');

  // Default Startup Screen subview state
  const [defaultSec, setDefaultSec] = useState<DefaultAppSection>(readDefaultAppSection);
  const [secSavedMsg, setSecSavedMsg] = useState('');

  // Voices subview state
  const speechSupported = isSpeechSynthesisSupported();
  const [voices, setVoices] = useState<RealSpeechVoiceOption[]>(listRealSpeechVoices);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>(readPreferredVoiceUri);
  const [voiceFilter, setVoiceFilter] = useState<'all' | 'ar' | 'en' | 'fr'>('all');
  const [voiceSearch, setVoiceSearch] = useState('');
  const [speakingVoiceUri, setSpeakingVoiceUri] = useState<string | null>(null);
  const [voiceSavedMsg, setVoiceSavedMsg] = useState('');

  const vaultUi = useMemo(() => getVaultUiStrings(locale), [locale]);
  const accountIdentifier = user.email || user.uid || 'yfactory-account';

  // Vault Security state (cached non-sensitive UI flag avoids initial flicker)
  const [cachedVaultState, setCachedVaultState] = useState<CachedVaultUiState | null>(
    readCachedVaultUiState,
  );
  const [vaultStatus, setVaultStatus] = useState<VaultStatusSnapshot | null>(null);
  const [localRecoveryKey, setLocalRecoveryKey] = useState<string | null>(null);
  const [revealRecoveryKey, setRevealRecoveryKey] = useState(false);
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState(false);
  const [rotateBusy, setRotateBusy] = useState(false);
  const [vaultFeedback, setVaultFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [saveSheetKey, setSaveSheetKey] = useState<string | null>(null);
  const [unlockSheetOpen, setUnlockSheetOpen] = useState(false);

  // Protected Browser Storage Cleaner state
  const [browserStorage, setBrowserStorage] = useState<BrowserStorageSummary | null>(null);
  const [storageLoading, setStorageLoading] = useState(false);
  const [storageCleanMsg, setStorageCleanMsg] = useState('');

  const signOutDialogRef = useRef<ConfirmActionDialogHandle | null>(null);
  const deleteAccountDialogRef = useRef<ConfirmActionDialogHandle | null>(null);
  const rotateVaultDialogRef = useRef<ConfirmActionDialogHandle | null>(null);
  const clearImageDialogRef = useRef<ConfirmActionDialogHandle | null>(null);
  const clearTempDialogRef = useRef<ConfirmActionDialogHandle | null>(null);

  const refreshVaultSecurity = useCallback(async () => {
    if (!user.uid) return;
    try {
      const status = await getBrowserVaultStatus();
      if (status.state === 'uninitialized') {
        const init = await ensureBrowserVaultInitialized();
        const nextStatus = await getBrowserVaultStatus();
        setVaultStatus(nextStatus);
        setCachedVaultState(nextStatus.state);
        writeCachedVaultUiState(nextStatus.state);
        setLocalRecoveryKey(init.recoveryKey ?? (await getLocalRecoveryKeyForDisplay()));
      } else {
        setVaultStatus(status);
        setCachedVaultState(status.state);
        writeCachedVaultUiState(status.state);
        setLocalRecoveryKey(
          status.state === 'unlocked' ? await getLocalRecoveryKeyForDisplay() : null,
        );
      }
    } catch {
      // Keep previous status on transient error
    }
  }, [user.uid]);

  const refreshBrowserStorage = useCallback(async () => {
    setStorageLoading(true);
    try {
      const summary = await getBrowserStorageSummary();
      setBrowserStorage(summary);
    } finally {
      setStorageLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshVaultSecurity();
    const onVaultUpdate = () => void refreshVaultSecurity();
    window.addEventListener(E2EE_VAULT_UPDATED_EVENT, onVaultUpdate);
    return () => {
      window.removeEventListener(E2EE_VAULT_UPDATED_EVENT, onVaultUpdate);
    };
  }, [refreshVaultSecurity]);

  useEffect(() => {
    if (subview === 'storage-about') {
      void refreshBrowserStorage();
    }
  }, [subview, refreshBrowserStorage]);

  const handleCopyRecoveryKey = async () => {
    if (!localRecoveryKey) return;
    try {
      await navigator.clipboard.writeText(localRecoveryKey);
      setCopiedRecoveryKey(true);
      window.setTimeout(() => setCopiedRecoveryKey(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRotateRecoveryKey = async () => {
    setRotateBusy(true);
    setVaultFeedback(null);
    try {
      const res = await rotateBrowserVaultRecoveryKey();
      setLocalRecoveryKey(res.recoveryKey);
      setRevealRecoveryKey(false);
      setVaultFeedback({ ok: true, text: vaultUi.rotateSuccess(res.reencryptedCount) });
      setSaveSheetKey(res.recoveryKey);
      await refreshVaultSecurity();
    } catch {
      setVaultFeedback({ ok: false, text: vaultUi.rotateFailed });
    } finally {
      setRotateBusy(false);
    }
  };

  const handleClearImageHistory = async () => {
    const res = await clearImageStudioHistory();
    setStorageCleanMsg(vaultUi.clearedItemsOk(res.clearedCount));
    await refreshBrowserStorage();
  };

  const handleClearTempMedia = async () => {
    const res = await clearTemporaryMediaCache();
    setStorageCleanMsg(vaultUi.clearedItemsOk(res.clearedCount));
    await refreshBrowserStorage();
  };

  const displayName = savedName || user.displayName || user.email || t('settings.creator');

  useEffect(() => {
    const stored = getStoredLanguageChoice();
    setLangChoice(stored);
    setPendingLangCode(stored);
  }, [currentLang.code]);

  useEffect(() => {
    if (!speechSupported) return;
    const refreshVoices = () => setVoices(listRealSpeechVoices());
    refreshVoices();
    const synth = window.speechSynthesis;
    synth.addEventListener?.('voiceschanged', refreshVoices);
    // Android Chrome sometimes populates voices slightly asynchronously
    const retryTimer = window.setTimeout(refreshVoices, 350);
    return () => {
      window.clearTimeout(retryTimer);
      synth.removeEventListener?.('voiceschanged', refreshVoices);
      stopSpeechPreview();
    };
  }, [speechSupported]);

  useEffect(() => {
    if (!getIdToken) return;
    let active = true;
    void (async () => {
      try {
        const token = await getIdToken();
        const [providersResult, usageResult, keyStatusResult] = await Promise.allSettled([
          loadProviders(token),
          loadStorageUsage(token),
          loadKeyPoolStatus(token),
        ]);
        if (!active) return;
        if (providersResult.status === 'fulfilled') {
          setCloudinaryEnabled(
            providersResult.value.some((p) => p.id === 'cloudinary' && p.enabled),
          );
        }
        if (keyStatusResult.status === 'fulfilled') {
          setKeyPoolStatus(keyStatusResult.value);
        }
        if (usageResult.status === 'rejected') {
          setStorageUsage(null);
          setStorageUsageError(t('settings.storageLoadFailed'));
          return;
        }
        setStorageUsage(usageResult.value);
        setStorageUsageError('');
      } catch {
        if (active) setStorageUsageError(t('settings.storageLoadFailed'));
      }
    })();
    return () => {
      active = false;
    };
  }, [getIdToken, t]);

  const handleSaveProfileName = async () => {
    const clean = sanitizeDisplayName(nameDraft);
    if (!clean || nameSaving) return;
    setNameSaving(true);
    setNameFeedback(null);
    try {
      await updateFirebaseDisplayName(clean);
      if (user.uid) {
        writeSavedDisplayName(user.uid, clean);
        markDisplayNamePromptCompleted(user.uid);
      }
      setSavedName(clean);
      setNameDraft(clean);
      setNameFeedback({
        ok: true,
        text: isAr ? 'تم حفظ اسم العرض بنجاح.' : 'Display name saved.',
      });
    } catch {
      if (user.uid) {
        writeSavedDisplayName(user.uid, clean);
        markDisplayNamePromptCompleted(user.uid);
        setSavedName(clean);
        setNameFeedback({
          ok: true,
          text: isAr ? 'تم حفظ اسم العرض على جهازك.' : 'Display name saved locally.',
        });
      } else {
        setNameFeedback({
          ok: false,
          text: isAr ? 'تعذّر حفظ اسم العرض.' : 'Could not update display name.',
        });
      }
    } finally {
      setNameSaving(false);
    }
  };

  const handleSelectFontSize = (next: ChatFontSizeLevel) => {
    setFontSize(next);
    writeChatFontSize(next);
    setFontSavedMsg(
      isAr ? 'تم حفظ وتطبيق حجم الخط فوراً على المحادثات.' : 'Font size saved & applied to chat.',
    );
  };

  const handleSelectDefaultSection = (next: DefaultAppSection) => {
    setDefaultSec(next);
    writeDefaultAppSection(next);
    setSecSavedMsg(
      isAr
        ? 'تم الحفظ — ستُفتح هذه الواجهة تلقائياً عند تشغيل التطبيق.'
        : 'Saved — this screen will open automatically on launch.',
    );
  };

  const handleSelectVoice = (uri: string) => {
    setSelectedVoiceUri(uri);
    writePreferredVoiceUri(uri);
    setVoiceSavedMsg(
      isAr ? 'تم حفظ الصوت المختار للقراءة المسموعة.' : 'Read-aloud voice saved.',
    );
  };

  const handlePreviewVoice = (uri: string, voiceLang?: string) => {
    if (!speechSupported) return;
    const key = uri || '__auto__';
    if (speakingVoiceUri === key) {
      stopSpeechPreview();
      setSpeakingVoiceUri(null);
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const targetLang = (voiceLang || (isAr ? 'ar-SA' : isFr ? 'fr-FR' : 'en-US')).toLowerCase();
      const sample = targetLang.startsWith('ar')
        ? 'مرحباً بك في YFactory AI، هذا صوت القراءة المسموعة.'
        : targetLang.startsWith('fr')
          ? 'Bienvenue sur YFactory AI, ceci est un aperçu vocal.'
          : 'Welcome to YFactory AI. This is a preview of this voice.';
      const utt = new window.SpeechSynthesisUtterance(sample);
      const rawVoices = synth.getVoices();
      const exact = uri
        ? rawVoices.find((v) => v.voiceURI === uri || v.name === uri)
        : rawVoices.find((v) => v.lang.toLowerCase().startsWith(targetLang.split('-')[0] || 'ar'));
      if (exact) {
        utt.voice = exact;
        utt.lang = exact.lang;
      } else {
        utt.lang = voiceLang || (isAr ? 'ar-SA' : 'en-US');
      }
      utt.onend = () => setSpeakingVoiceUri((cur) => (cur === key ? null : cur));
      utt.onerror = () => setSpeakingVoiceUri((cur) => (cur === key ? null : cur));
      setSpeakingVoiceUri(key);
      synth.speak(utt);
    } catch {
      setSpeakingVoiceUri(null);
    }
  };

  const handleSelectThemeMode = (nextMode: AppThemeMode) => {
    setThemeMode(nextMode);
    const resolved = writeAppThemeMode(nextMode);
    setTheme(resolved);
  };

  const handleToggleNotifications = async () => {
    if (notifBusy || notifStatus === 'unsupported') return;
    setNotifBusy(true);
    try {
      const result = await toggleAppNotifications(!notificationsEnabled, {
        title: 'YFactory AI',
        body: isAr ? 'تم تفعيل الإشعارات بنجاح.' : 'Notifications are now enabled.',
      });
      setNotificationsEnabled(result.enabled);
      setNotifStatus(result.status);
    } finally {
      setNotifBusy(false);
    }
  };

  const handleToggleAutoNav = () => {
    setChatAutoNavigate((current) => {
      const next = !current;
      writeChatAutoNavigate(next);
      return next;
    });
  };

  const allLanguages = useMemo(() => getAvailableLanguages(), []);
  const filteredLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return allLanguages;
    return allLanguages.filter(
      (l) =>
        l.nativeName.toLowerCase().includes(q) ||
        l.englishName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q),
    );
  }, [allLanguages, langSearch]);

  const filteredVoices = useMemo(() => {
    const q = voiceSearch.trim().toLowerCase();
    return voices.filter((v) => {
      if (voiceFilter !== 'all' && !v.lang.toLowerCase().startsWith(voiceFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.lang.toLowerCase().includes(q)
      );
    });
  }, [voices, voiceFilter, voiceSearch]);

  const activeFontSpec =
    CHAT_FONT_SIZE_SPECS.find((s) => s.level === fontSize) ?? CHAT_FONT_SIZE_SPECS[2]!;
  const currentFontLabel = isAr
    ? activeFontSpec.labelAr
    : isFr
      ? activeFontSpec.labelFr
      : activeFontSpec.labelEn;

  const currentDefaultMeta = getSectionMeta(defaultSec, isAr, isFr);
  const currentVoiceName = useMemo(() => {
    if (!selectedVoiceUri) {
      return isAr ? 'تلقائي حسب اللغة' : isFr ? 'Automatique' : 'Automatic';
    }
    const found = voices.find((v) => v.voiceURI === selectedVoiceUri);
    return found ? found.name : selectedVoiceUri;
  }, [selectedVoiceUri, voices, isAr, isFr]);

  const subviewTitle = (): string => {
    switch (subview) {
      case 'profile':
        return isAr ? 'الملف الشخصي والحساب' : isFr ? 'Profil et compte' : 'Profile & Account';
      case 'skills':
        return isAr ? 'المهارات (Skills)' : 'Skills';
      case 'api-keys':
        return t('settings.apiKeysTitle');
      case 'vault-security':
        return vaultUi.vaultSecurityTitle;
      case 'language':
        return t('settings.language');
      case 'font-size':
        return isAr ? 'حجم النص في المحادثة' : isFr ? 'Taille du texte' : 'Chat Text Size';
      case 'default-screen':
        return isAr ? 'الواجهة الافتراضية' : isFr ? 'Écran par défaut' : 'Default Startup Screen';
      case 'voice':
        return isAr ? 'الأصوات والقراءة المسموعة' : isFr ? 'Voix de lecture' : 'Voice & Read-Aloud';
      case 'preferences':
        return isAr ? 'المظهر والتفضيلات' : isFr ? 'Apparence et préférences' : 'Appearance & Preferences';
      case 'storage-about':
        return isAr ? 'التخزين وحول YFactory' : isFr ? 'Stockage et À propos' : 'Storage & About';
      default:
        return t('settings.title');
    }
  };

  const closeActiveSubview = useCallback(() => {
    stopSpeechPreview();
    setSpeakingVoiceUri(null);
    setSubview(null);
  }, []);

  const handleTopBack = () => {
    stopSpeechPreview();
    setSpeakingVoiceUri(null);
    if (subview !== null) {
      setSubview(null);
    } else {
      onBack();
    }
  };

  // Separate back-stack entries so closing a sub-view pops ONLY the sub-view
  // and cleanly re-activates the Settings root entry (never triggering app exit).
  useBackEntry(subview === null, onBack, {
    priority: BACK_PRIORITY.subView,
    kind: 'view',
    id: 'settings-root',
  });
  useBackEntry(subview !== null, closeActiveSubview, {
    priority: BACK_PRIORITY.subView + 1,
    kind: 'view',
    id: `settings-subview-${subview ?? 'none'}`,
  });

  return (
    <main className="auth-screen settings-screen yf-stg-root" data-pb-surface="view" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="settings-shell yf-stg-shell">
        {/* ONE single, clean, unified Settings Header */}
        <header className="yf-stg-topbar">
          <button
            className="yf-stg-back-btn"
            type="button"
            onClick={handleTopBack}
            aria-label={subview ? (isAr ? 'رجوع للإعدادات' : 'Back to Settings') : t('settings.backToDashboard')}
            data-testid={subview ? 'button-settings-subpage-back' : 'button-settings-back'}
          >
            <ArrowLeft size={19} aria-hidden="true" />
          </button>
          <h1 className="yf-stg-topbar-title">{subviewTitle()}</h1>
          {subview === null ? (
            <button
              className="yf-stg-icon-action"
              type="button"
              onClick={() => signOutDialogRef.current?.open()}
              aria-label={t('settings.logout')}
              title={t('settings.logout')}
              data-testid="button-settings-logout"
            >
              <LogOut size={17} aria-hidden="true" />
            </button>
          ) : (
            <span className="yf-stg-topbar-spacer" aria-hidden="true" />
          )}
        </header>

        <div
          ref={settingsScrollRef}
          className={`yf-stg-scroll${subview === 'language' ? ' has-fixed-footer' : ''}`}
        >

        {/* SUBVIEW: SKILLS */}
        {subview === 'skills' && (
          <div className="yf-stg-subview yf-stg-subview-wide" data-testid="settings-subview-skills">
            <SkillsSettingsPanel
              locale={locale}
              initialScope={initialSkillScope}
              getIdToken={getIdToken}
              onBack={() => setSubview(null)}
            />
          </div>
        )}

        {/* SUBVIEW: API KEYS / PROVIDER CENTER */}
        {subview === 'api-keys' && (
          <div className="yf-stg-subview yf-stg-subview-wide" data-testid="settings-subview-api-keys">
            <ProviderCenter
              userId={user.uid}
              getIdToken={getIdToken}
              initialModelTarget={initialModelTarget}
            />
          </div>
        )}

        {/* SUBVIEW: VAULT SECURITY & RECOVERY KEY */}
        {subview === 'vault-security' && (
          <div className="yf-stg-subview" data-testid="settings-subview-vault-security">
            {vaultStatus?.state === 'locked' && (
              <VaultLockedBanner
                locale={locale}
                lockedKeyCount={vaultStatus.lockedKeyCount}
                isLegacyLocked={vaultStatus.isLegacyLocked}
                onUnlockClick={() => setUnlockSheetOpen(true)}
              />
            )}

            <section className="yf-stg-card">
              <div className="yf-stg-card-head">
                <strong>{vaultUi.statusLabel}</strong>
                <span
                  className={`yf-vault-status-pill ${
                    vaultStatus?.state === 'locked' ? 'is-locked' : 'is-unlocked'
                  }`}
                  data-testid="badge-vault-status"
                >
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>
                    {!vaultStatus
                      ? vaultUi.statusInitializing
                      : vaultStatus.state === 'locked'
                        ? vaultStatus.isLegacyLocked
                          ? vaultUi.statusLockedLegacy
                          : vaultUi.statusLockedV2
                        : vaultUi.statusUnlockedV2}
                  </span>
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
                <span className="yf-vault-field-label" style={{ marginBottom: 0 }}>
                  {vaultUi.recoveryKeyLabel}
                </span>

                {localRecoveryKey ? (
                  <>
                    <div className="yf-vault-key-box">
                      <code
                        className="yf-vault-key-code"
                        dir="ltr"
                        data-testid="text-settings-recovery-key"
                      >
                        {revealRecoveryKey
                          ? localRecoveryKey
                          : maskRecoveryKey(localRecoveryKey)}
                      </code>
                    </div>

                    <div className="yf-vault-actions-row">
                      <button
                        type="button"
                        className="yf-vault-btn is-secondary"
                        onClick={() => setRevealRecoveryKey((v) => !v)}
                        data-testid="button-settings-reveal-recovery-key"
                      >
                        {revealRecoveryKey ? <EyeOff size={16} /> : <Eye size={16} />}
                        <span>{revealRecoveryKey ? vaultUi.hideKey : vaultUi.revealKey}</span>
                      </button>

                      <button
                        type="button"
                        className="yf-vault-btn is-gold"
                        onClick={() => void handleCopyRecoveryKey()}
                        data-testid="button-settings-copy-recovery-key"
                      >
                        {copiedRecoveryKey ? <Check size={16} /> : <Copy size={16} />}
                        <span>{copiedRecoveryKey ? vaultUi.copiedKey : vaultUi.copyKey}</span>
                      </button>
                    </div>

                    <div className="yf-vault-actions-row">
                      <button
                        type="button"
                        className="yf-vault-btn is-secondary"
                        onClick={() =>
                          triggerRecoveryKeyDownload(localRecoveryKey, accountIdentifier)
                        }
                        data-testid="button-settings-download-recovery-key"
                      >
                        <Download size={16} />
                        <span>{vaultUi.downloadBackup}</span>
                      </button>

                      <button
                        type="button"
                        className="yf-vault-btn is-secondary"
                        disabled={rotateBusy}
                        onClick={() => rotateVaultDialogRef.current?.open()}
                        data-testid="button-settings-rotate-recovery-key"
                      >
                        <RotateCcw size={16} />
                        <span>{rotateBusy ? vaultUi.rotatingKey : vaultUi.rotateKeyBtn}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="yf-vault-note">{vaultUi.recoveryKeyMissingLocal}</p>
                )}

                <p className="yf-vault-note">{vaultUi.vaultSecurityNote}</p>

                {vaultFeedback && (
                  <p
                    className={vaultFeedback.ok ? 'yf-vault-ok' : 'yf-vault-error'}
                    role="status"
                  >
                    {vaultFeedback.text}
                  </p>
                )}
              </div>
            </section>
          </div>
        )}

        {/* SUBVIEW: PROFILE & ACCOUNT */}
        {subview === 'profile' && (
          <div className="yf-stg-subview" data-testid="settings-subview-profile">
            <section className="yf-stg-card">
              <div className="yf-stg-profile-hero">
                <UserAvatar
                  user={user}
                  displayName={savedName || user.displayName}
                  className="account-avatar"
                  fallbackClassName="account-avatar-fallback"
                  testId="img-account-avatar"
                />
                <div className="yf-stg-profile-meta">
                  <strong data-testid="text-account-name">{displayName}</strong>
                  {user.email && <small data-testid="text-account-email">{user.email}</small>}
                  <span className="account-verified">
                    <ShieldCheck size={14} /> <span>{t('settings.signedIn')}</span>
                  </span>
                </div>
              </div>

              <div className="yf-profile-edit-row">
                <label className="yf-settings-field-label" htmlFor="yf-profile-display-name">
                  <Pencil size={13} aria-hidden="true" />
                  <span>
                    {isAr
                      ? 'اسم العرض (لا يغيّر البريد أو تسجيل Google)'
                      : 'Display name (keeps your email & Google login intact)'}
                  </span>
                </label>
                <div className="yf-profile-edit-controls">
                  <input
                    id="yf-profile-display-name"
                    type="text"
                    inputMode="text"
                    autoComplete="name"
                    maxLength={60}
                    dir="auto"
                    className="yf-settings-text-input"
                    value={nameDraft}
                    onChange={(e) => {
                      setNameDraft(e.target.value);
                      setNameFeedback(null);
                    }}
                    placeholder={isAr ? 'اكتب اسمك هنا...' : 'Enter your display name...'}
                    data-testid="input-profile-display-name"
                  />
                  <button
                    type="button"
                    className="yf-settings-save-btn"
                    disabled={
                      nameSaving ||
                      !sanitizeDisplayName(nameDraft) ||
                      sanitizeDisplayName(nameDraft) === savedName
                    }
                    onClick={() => void handleSaveProfileName()}
                    data-testid="button-save-profile-name"
                  >
                    <Save size={14} aria-hidden="true" />
                    <span>{nameSaving ? (isAr ? 'جارٍ الحفظ...' : 'Saving...') : (isAr ? 'حفظ الاسم' : 'Save')}</span>
                  </button>
                </div>
                {nameFeedback && (
                  <p className={nameFeedback.ok ? 'yf-settings-ok' : 'settings-inline-error'} role="status">
                    {nameFeedback.text}
                  </p>
                )}
              </div>
            </section>

            <section className="yf-stg-card">
              <button
                type="button"
                className="yf-stg-action-row"
                onClick={() => signOutDialogRef.current?.open()}
              >
                <LogOut size={18} aria-hidden="true" />
                <span>{t('settings.logout')}</span>
              </button>
            </section>

            <section className="danger-zone" aria-labelledby="danger-zone-title">
              <div>
                <h2 id="danger-zone-title">{t('settings.dangerZone')}</h2>
                <p>{t('settings.deleteAccountDescription')}</p>
              </div>
              <button
                className="settings-delete-account"
                type="button"
                onClick={() => deleteAccountDialogRef.current?.open()}
                data-testid="button-delete-account"
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>{t('settings.deleteAccount')}</span>
              </button>
            </section>
          </div>
        )}

        {/* SUBVIEW: LANGUAGE */}
        {subview === 'language' && (
          <div className="yf-stg-subview" data-testid="settings-subview-language">
            <div className="yf-stg-search-box">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                value={langSearch}
                onChange={(e) => setLangSearch(e.target.value)}
                placeholder={isAr ? 'ابحث عن لغة...' : isFr ? 'Rechercher une langue...' : 'Search languages...'}
              />
              {langSearch && (
                <button
                  type="button"
                  className="yf-select-search-clear"
                  onClick={() => setLangSearch('')}
                  aria-label="Clear"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {langSavedMsg && (
              <p className="yf-settings-ok" role="status">{langSavedMsg}</p>
            )}

            <div className="yf-stg-option-list">
              {!langSearch.trim() && (
                <button
                  type="button"
                  role="radio"
                  aria-checked={pendingLangCode === SYSTEM_LANGUAGE_CODE}
                  className={`yf-stg-option-card${pendingLangCode === SYSTEM_LANGUAGE_CODE ? ' is-selected' : ''}`}
                  onClick={() => {
                    setPendingLangCode(SYSTEM_LANGUAGE_CODE);
                    setLangSavedMsg('');
                  }}
                  data-testid="option-language-system-default"
                >
                  <span className="yf-stg-icon" aria-hidden="true">
                    <Globe2 size={18} />
                  </span>
                  <span className="yf-stg-option-copy">
                    <strong>
                      {isAr
                        ? 'لغة النظام (تلقائي حسب الهاتف)'
                        : isFr
                          ? 'Par défaut du système (téléphone)'
                          : 'System Default (Follow Phone Language)'}
                    </strong>
                    <small dir="auto">
                      {isAr
                        ? `تلقائي · ${systemDetectedLang.nativeName}`
                        : isFr
                          ? `Auto · ${systemDetectedLang.nativeName}`
                          : `Auto · ${systemDetectedLang.nativeName}`}
                    </small>
                  </span>
                  <span className="yf-stg-lang-system-badge">
                    {isAr ? 'تلقائي' : 'Auto'}
                  </span>
                  <span
                    className={`yf-stg-radio${pendingLangCode === SYSTEM_LANGUAGE_CODE ? ' is-selected' : ''}`}
                    aria-hidden="true"
                  >
                    <span />
                  </span>
                </button>
              )}

              {filteredLanguages.map((lang) => {
                const active = lang.code === pendingLangCode;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`yf-stg-option-card${active ? ' is-selected' : ''}`}
                    onClick={() => {
                      setPendingLangCode(lang.code);
                      setLangSavedMsg('');
                    }}
                  >
                    <span className="yf-stg-option-copy">
                      <strong dir="auto">{lang.nativeName}</strong>
                      <small>{lang.englishName}</small>
                    </span>
                    <span className={`yf-stg-radio${active ? ' is-selected' : ''}`} aria-hidden="true">
                      <span />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* SUBVIEW: CHAT TEXT SIZE */}
        {subview === 'font-size' && (
          <div className="yf-stg-subview" data-testid="settings-subview-font-size">
            <section className="yf-stg-card">
              <div className="yf-stg-card-head">
                <strong>{isAr ? 'معاينة فورية لرسالة في المحادثة' : 'Live Chat Message Preview'}</strong>
                <span className="yf-stg-pill">{currentFontLabel}</span>
              </div>
              <div
                className="yf-font-live-preview"
                style={{ fontSize: `${activeFontSpec.pxExample}px` }}
                dir="auto"
              >
                {isAr
                  ? 'مرحباً! هكذا سيظهر حجم الخط فعلياً داخل محادثات YFactory AI في كل الرسائل والعناوين.'
                  : isFr
                    ? 'Bonjour ! Voici la taille réelle du texte dans vos discussions YFactory AI.'
                    : 'Hello! This is the exact text size applied across your YFactory AI chat messages.'}
              </div>

              <div className="yf-font-slider-row">
                <span style={{ fontSize: 12 }}>A</span>
                <input
                  type="range"
                  min={0}
                  max={CHAT_FONT_SIZE_SPECS.length - 1}
                  step={1}
                  value={Math.max(0, CHAT_FONT_SIZE_SPECS.findIndex((s) => s.level === fontSize))}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    const next = CHAT_FONT_SIZE_SPECS[idx]?.level ?? 'md';
                    handleSelectFontSize(next);
                  }}
                  aria-label={isAr ? 'حجم النص في المحادثة' : 'Chat text size'}
                  data-testid="slider-chat-font-size"
                />
                <span style={{ fontSize: 20, fontWeight: 700 }}>A</span>
              </div>
            </section>

            <div className="yf-stg-option-list">
              {CHAT_FONT_SIZE_SPECS.map((spec) => {
                const active = spec.level === fontSize;
                const lbl = isAr ? spec.labelAr : isFr ? spec.labelFr : spec.labelEn;
                return (
                  <button
                    key={spec.level}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`yf-stg-option-card${active ? ' is-selected' : ''}`}
                    onClick={() => handleSelectFontSize(spec.level)}
                  >
                    <span className="yf-stg-option-copy">
                      <strong>{lbl}</strong>
                      <small dir="ltr">{spec.pxExample}px · {Math.round(spec.scale * 100)}%</small>
                    </span>
                    <span className={`yf-stg-radio${active ? ' is-selected' : ''}`} aria-hidden="true">
                      <span />
                    </span>
                  </button>
                );
              })}
            </div>

            {fontSavedMsg && (
              <p className="yf-settings-ok" role="status">
                <Check size={14} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />
                {fontSavedMsg}
              </p>
            )}
          </div>
        )}

        {/* SUBVIEW: DEFAULT STARTUP SCREEN */}
        {subview === 'default-screen' && (
          <div className="yf-stg-subview" data-testid="settings-subview-default-screen">
            <p className="yf-stg-helper">
              {isAr
                ? 'اختر القسم الذي يفتح تلقائياً عند تشغيل التطبيق. هذا الإعداد مستقل تماماً عن بدء محادثة جديدة داخل الشات.'
                : 'Choose which workspace opens automatically when you launch YFactory AI.'}
            </p>

            <div className="yf-stg-option-list">
              {(
                [
                  { id: 'chat', icon: <MessageCircle size={18} /> },
                  { id: 'image', icon: <ImageIcon size={18} /> },
                  { id: 'stories', icon: <BookOpen size={18} /> },
                ] as const
              ).map(({ id, icon }) => {
                const active = defaultSec === id;
                const meta = getSectionMeta(id, isAr, isFr);
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`yf-stg-option-card${active ? ' is-selected' : ''}`}
                    onClick={() => handleSelectDefaultSection(id)}
                    data-testid={`button-default-section-${id}`}
                  >
                    <span className="yf-stg-icon" aria-hidden="true">{icon}</span>
                    <span className="yf-stg-option-copy">
                      <strong>{meta.label}</strong>
                      <small>{meta.desc}</small>
                    </span>
                    <span className={`yf-stg-radio${active ? ' is-selected' : ''}`} aria-hidden="true">
                      <span />
                    </span>
                  </button>
                );
              })}
            </div>

            {secSavedMsg && (
              <p className="yf-settings-ok" role="status">
                <Check size={14} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />
                {secSavedMsg}
              </p>
            )}
          </div>
        )}

        {/* SUBVIEW: READ-ALOUD VOICES */}
        {subview === 'voice' && (
          <div className="yf-stg-subview" data-testid="settings-subview-voice">
            {!speechSupported ? (
              <section className="yf-stg-card">
                <p style={{ margin: 0, color: 'var(--app-secondary)' }}>
                  {isAr
                    ? 'القراءة الصوتية غير مدعومة في هذا المتصفح.'
                    : 'Speech synthesis is not supported in this browser.'}
                </p>
              </section>
            ) : (
              <>
                <div className="yf-stg-filter-chips">
                  {(
                    [
                      ['all', isAr ? `الكل (${voices.length})` : `All (${voices.length})`],
                      ['ar', 'العربية'],
                      ['en', 'English'],
                      ['fr', 'Français'],
                    ] as const
                  ).map(([code, label]) => (
                    <button
                      key={code}
                      type="button"
                      className={`yf-stg-chip${voiceFilter === code ? ' is-active' : ''}`}
                      onClick={() => setVoiceFilter(code)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="yf-stg-search-box">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    inputMode="search"
                    enterKeyHint="search"
                    autoComplete="off"
                    value={voiceSearch}
                    onChange={(e) => setVoiceSearch(e.target.value)}
                    placeholder={isAr ? 'ابحث باسم الصوت أو اللغة...' : 'Filter voices...'}
                  />
                  {voiceSearch && (
                    <button
                      type="button"
                      className="yf-select-search-clear"
                      onClick={() => setVoiceSearch('')}
                      aria-label="Clear"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {voiceSavedMsg && (
                  <p className="yf-settings-ok" role="status">
                    <Check size={14} style={{ verticalAlign: 'middle', marginInlineEnd: 5 }} />
                    {voiceSavedMsg}
                  </p>
                )}

                <div className="yf-stg-option-list">
                  <div className={`yf-stg-voice-row${selectedVoiceUri === '' ? ' is-selected' : ''}`}>
                    <button
                      type="button"
                      className="yf-stg-voice-select"
                      onClick={() => handleSelectVoice('')}
                    >
                      <span className="yf-stg-option-copy">
                        <strong>{isAr ? 'تلقائي حسب لغة الرسالة' : 'Automatic (match language)'}</strong>
                        <small>{isAr ? 'يختار أفضل صوت متوفر تلقائياً' : 'Picks best device voice per language'}</small>
                      </span>
                      <span className={`yf-stg-radio${selectedVoiceUri === '' ? ' is-selected' : ''}`} aria-hidden="true">
                        <span />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="yf-stg-voice-play"
                      onClick={() => handlePreviewVoice('', isAr ? 'ar-SA' : 'en-US')}
                      aria-label={isAr ? 'معاينة' : 'Preview'}
                    >
                      {speakingVoiceUri === '__auto__' ? <VolumeX size={16} /> : <Volume2 size={16} />}
                    </button>
                  </div>

                  {filteredVoices.map((v) => {
                    const active = selectedVoiceUri === v.voiceURI;
                    const playing = speakingVoiceUri === v.voiceURI;
                    return (
                      <div
                        key={v.voiceURI}
                        className={`yf-stg-voice-row${active ? ' is-selected' : ''}`}
                      >
                        <button
                          type="button"
                          className="yf-stg-voice-select"
                          onClick={() => handleSelectVoice(v.voiceURI)}
                        >
                          <span className="yf-stg-option-copy">
                            <strong dir="ltr">{v.name}</strong>
                            <small dir="ltr">
                              {v.lang} · {v.localService ? 'Local' : 'Cloud'}
                            </small>
                          </span>
                          <span className={`yf-stg-radio${active ? ' is-selected' : ''}`} aria-hidden="true">
                            <span />
                          </span>
                        </button>
                        <button
                          type="button"
                          className={`yf-stg-voice-play${playing ? ' is-playing' : ''}`}
                          onClick={() => handlePreviewVoice(v.voiceURI, v.lang)}
                          aria-label={playing ? (isAr ? 'إيقاف' : 'Stop') : (isAr ? 'معاينة' : 'Preview')}
                        >
                          {playing ? <VolumeX size={16} /> : <Volume2 size={16} />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* SUBVIEW: APPEARANCE & PREFERENCES */}
        {subview === 'preferences' && (
          <div className="yf-stg-subview" data-testid="settings-subview-preferences">
            <section className="settings-preferences-panel">
              <div className="yf-theme-block">
                <div className="settings-preference-copy">
                  {themeMode === 'system' ? (
                    <Monitor size={19} aria-hidden="true" />
                  ) : theme === 'dark' ? (
                    <Moon size={19} aria-hidden="true" />
                  ) : (
                    <Sun size={19} aria-hidden="true" />
                  )}
                  <span className="settings-secrets-link-copy">
                    <strong>
                      {isAr ? 'مظهر التطبيق' : isFr ? 'Thème de l’application' : 'App Theme'}
                    </strong>
                    <small>
                      {themeMode === 'system'
                        ? isAr
                          ? `تلقائي حسب الهاتف (${theme === 'dark' ? 'داكن' : 'فاتح'})`
                          : isFr
                            ? `Système (${theme === 'dark' ? 'Sombre' : 'Clair'})`
                            : `Following phone (${theme === 'dark' ? 'Dark' : 'Light'})`
                        : themeMode === 'dark'
                          ? isAr
                            ? 'مظهر داكن بلمسات ذهبية'
                            : isFr
                              ? 'Thème sombre'
                              : 'Dark workspace with gold accents'
                          : isAr
                            ? 'مظهر فاتح وواضح'
                            : isFr
                              ? 'Thème clair'
                              : 'Bright high-contrast light theme'}
                    </small>
                  </span>
                </div>
                <div
                  className="yf-theme-segmented"
                  role="radiogroup"
                  aria-label={isAr ? 'مظهر التطبيق' : isFr ? 'Thème' : 'App Theme'}
                >
                  {(
                    [
                      {
                        mode: 'system' as const,
                        icon: <Monitor size={15} aria-hidden="true" />,
                        label: isAr ? 'النظام' : isFr ? 'Système' : 'System',
                      },
                      {
                        mode: 'dark' as const,
                        icon: <Moon size={15} aria-hidden="true" />,
                        label: isAr ? 'داكن' : isFr ? 'Sombre' : 'Dark',
                      },
                      {
                        mode: 'light' as const,
                        icon: <Sun size={15} aria-hidden="true" />,
                        label: isAr ? 'فاتح' : isFr ? 'Clair' : 'Light',
                      },
                    ] as const
                  ).map((opt) => {
                    const active = themeMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`yf-theme-seg-btn${active ? ' is-active' : ''}`}
                        onClick={() => handleSelectThemeMode(opt.mode)}
                        data-testid={`button-theme-${opt.mode}`}
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="settings-preference-row">
                <div className="settings-preference-copy">
                  <Bell size={19} aria-hidden="true" />
                  <span className="settings-secrets-link-copy">
                    <strong>{t('settings.notifications')}</strong>
                    <small>
                      {notifStatus === 'unsupported'
                        ? (isAr ? 'غير مدعومة في هذا المتصفح' : 'Unsupported in this browser')
                        : notifStatus === 'denied'
                          ? (isAr ? 'محظورة من إعدادات المتصفح' : 'Blocked in browser permissions')
                          : notificationsEnabled
                            ? (isAr ? 'مفعّلة — تصلك تنبيهات عند اكتمال التوليد' : 'Enabled for generation alerts')
                            : (isAr ? 'فعّل التنبيهات لاكتمال الصور والقصص' : 'Notify when generations finish')}
                    </small>
                  </span>
                </div>
                <div className="settings-preference-state">
                  <button
                    type="button"
                    className={notificationsEnabled ? 'settings-switch is-on' : 'settings-switch'}
                    role="switch"
                    aria-checked={notificationsEnabled}
                    aria-label={t('settings.notifications')}
                    disabled={notifBusy || notifStatus === 'unsupported'}
                    onClick={() => void handleToggleNotifications()}
                    data-testid="toggle-notifications"
                  >
                    <span />
                  </button>
                </div>
              </div>

              <div className="settings-preference-row">
                <div className="settings-preference-copy">
                  <ArrowUpRight size={19} aria-hidden="true" />
                  <span className="settings-secrets-link-copy">
                    <strong>{isAr ? 'الانتقال التلقائي من الشات' : 'Auto-navigate from Chat'}</strong>
                    <small>
                      {chatAutoNavigate
                        ? (isAr ? 'ينقلك تلقائياً للصور أو قصصي عند التنفيذ' : 'Jump to workspace when Chat runs an action')
                        : (isAr ? 'تبقى داخل الشات أثناء التنفيذ' : 'Stay inside Chat while actions run')}
                    </small>
                  </span>
                </div>
                <div className="settings-preference-state">
                  <button
                    type="button"
                    className={chatAutoNavigate ? 'settings-switch is-on' : 'settings-switch'}
                    role="switch"
                    aria-checked={chatAutoNavigate}
                    aria-label={isAr ? 'الانتقال التلقائي من الشات' : 'Auto-navigate from Chat'}
                    onClick={handleToggleAutoNav}
                    data-testid="toggle-chat-auto-navigate"
                  >
                    <span />
                  </button>
                </div>
              </div>
            </section>
            <YSearchSettingsPanel locale={locale} />
          </div>
        )}

        {/* SUBVIEW: STORAGE & ABOUT */}
        {subview === 'storage-about' && (
          <div className="yf-stg-subview" data-testid="settings-subview-storage-about">
            <LocalMemoryPanel locale={locale} />

            <section
              className="yf-stg-card"
              aria-labelledby="browser-storage-cleaner-title"
              data-testid="section-storage-cleaner"
            >
              <div className="yf-stg-card-head">
                <strong id="browser-storage-cleaner-title">{vaultUi.storageSectionTitle}</strong>
                <button
                  type="button"
                  className="yf-vault-icon-btn"
                  onClick={() => void refreshBrowserStorage()}
                  disabled={storageLoading}
                  aria-label={vaultUi.refreshStorageBtn}
                  title={vaultUi.refreshStorageBtn}
                >
                  <RefreshCw size={16} className={storageLoading ? 'loading-spinner' : ''} />
                </button>
              </div>
              <p className="yf-vault-note" style={{ marginTop: 4, marginBottom: 10 }}>
                {vaultUi.storageSectionSubtitle}
              </p>

              {browserStorage?.estimateSupported &&
              browserStorage.usageBytes !== null &&
              browserStorage.quotaBytes !== null ? (
                <div style={{ marginBottom: 12 }}>
                  <div className="storage-usage-copy" style={{ marginBottom: 6 }}>
                    <span>{vaultUi.browserEstimateLabel}</span>
                    <span>
                      {vaultUi.usedOfQuota(
                        formatBytes(browserStorage.usageBytes),
                        formatBytes(browserStorage.quotaBytes),
                      )}
                    </span>
                  </div>
                  <div
                    className="factory-storage-track"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.min(
                      100,
                      Math.round(
                        (browserStorage.usageBytes / Math.max(browserStorage.quotaBytes, 1)) * 100,
                      ),
                    )}
                  >
                    <span
                      style={{
                        width: `${Math.min(
                          100,
                          (browserStorage.usageBytes / Math.max(browserStorage.quotaBytes, 1)) * 100,
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ) : (
                <p className="yf-vault-note" style={{ marginBottom: 10 }}>
                  {vaultUi.browserEstimateUnavailable}
                </p>
              )}

              <div className="yf-storage-cleaner-row">
                <div className="yf-storage-cleaner-copy">
                  <strong>{vaultUi.imageStudioStoreTitle}</strong>
                  <small data-testid="text-storage-image-studio">
                    {vaultUi.imageStudioStoreMeta(
                      browserStorage?.imageStudio.count ?? 0,
                      formatBytes(browserStorage?.imageStudio.bytes ?? 0),
                    )}
                  </small>
                </div>
                <button
                  type="button"
                  className="yf-vault-btn is-secondary"
                  style={{ flex: '0 0 auto' }}
                  disabled={!browserStorage || browserStorage.imageStudio.count === 0}
                  onClick={() => clearImageDialogRef.current?.open()}
                  data-testid="button-clear-image-studio-history"
                >
                  <Trash2 size={15} aria-hidden="true" />
                  <span>{vaultUi.clearImageHistoryBtn}</span>
                </button>
              </div>

              <div className="yf-storage-cleaner-row">
                <div className="yf-storage-cleaner-copy">
                  <strong>{vaultUi.tempMediaStoreTitle}</strong>
                  <small data-testid="text-storage-temp-media">
                    {vaultUi.tempMediaStoreMeta(
                      browserStorage?.tempMedia.count ?? 0,
                      formatBytes(browserStorage?.tempMedia.bytes ?? 0),
                    )}
                  </small>
                </div>
                <button
                  type="button"
                  className="yf-vault-btn is-secondary"
                  style={{ flex: '0 0 auto' }}
                  disabled={!browserStorage || browserStorage.tempMedia.count === 0}
                  onClick={() => clearTempDialogRef.current?.open()}
                  data-testid="button-clear-temp-media-cache"
                >
                  <Trash2 size={15} aria-hidden="true" />
                  <span>{vaultUi.clearTempMediaBtn}</span>
                </button>
              </div>

              {storageCleanMsg && (
                <p className="yf-vault-ok" role="status" style={{ marginTop: 10 }}>
                  {storageCleanMsg}
                </p>
              )}

              <div className="yf-storage-protection-note" role="note">
                <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
                <span>{vaultUi.storageProtectionNotice}</span>
              </div>
            </section>

            <section className="account-panel storage-usage-panel" aria-labelledby="cloudinary-usage-title">
              <div className="section-kicker"><HardDrive size={14} /> {t('settings.cloudinaryStorage')}</div>
              <h2 id="cloudinary-usage-title">{t('settings.storageUsage')}</h2>
              {!storageUsage && storageUsageError ? (
                <p className="settings-inline-error">{storageUsageError}</p>
              ) : !cloudinaryEnabled ? (
                <p>{t('settings.storageDisabled')}</p>
              ) : storageUsage && !storageUsage.configured ? (
                <p>{t('settings.storageCredentialsMissing')}</p>
              ) : storageUsage?.configured && storageUsage.usedBytes !== null && storageUsage.limitBytes !== null ? (
                <>
                  <div className="storage-usage-copy">
                    <span>{formatBytes(storageUsage.usedBytes)} {t('settings.storageUsed')}</span>
                    <span>{formatBytes(storageUsage.limitBytes)} {t('settings.storageLimit')}</span>
                  </div>
                  <div className="factory-storage-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(storageUsage.usedBytes / Math.max(storageUsage.limitBytes, 1) * 100))}>
                    <span className={storageUsage.usedBytes / Math.max(storageUsage.limitBytes, 1) >= 0.8 ? 'storage-warning' : ''} style={{ width: `${Math.min(100, storageUsage.usedBytes / Math.max(storageUsage.limitBytes, 1) * 100)}%` }} />
                  </div>
                  {storageUsage.usedBytes / Math.max(storageUsage.limitBytes, 1) >= 0.8 && (
                    <p className="settings-inline-warning">{t('settings.storageWarning')}</p>
                  )}
                </>
              ) : (
                <p>{t('settings.storageUsageUnavailable')}</p>
              )}
            </section>

            <section className="settings-info-card">
              <span className="settings-info-icon" aria-hidden="true">
                <Info size={22} />
              </span>
              <h1>{t('settings.aboutYFactory')}</h1>
              <p>
                {isAr
                  ? 'منصة ويب متكاملة للمحادثة الذكية، إنشاء الملفات، الصور، القصص المصوّرة، البرمجة، والطلاب بنظام مفاتيح المستخدم المشفّرة (BYOK).'
                  : 'Unified AI studio for Chat, File Creation, Images, Stories, Code, and Students powered by encrypted BYOK keys.'}
              </p>
              <span className="settings-status-pill">YFactory AI · Web Studio</span>
              <div
                data-testid="app-build-stamp"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  marginTop: '10px',
                }}
              >
                <span
                  className="settings-status-pill"
                  dir="ltr"
                  style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
                >
                  {appUpdater.installedVersionLabel}
                </span>
                {appUpdater.isUpdaterEnabled && (
                  <button
                    type="button"
                    className="factory-quiet-button"
                    onClick={() => void appUpdater.checkForUpdates({ ignoreDismissed: true })}
                    disabled={appUpdater.isChecking || appUpdater.isApplyingOta}
                    data-testid="button-check-updates"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      minHeight: '40px',
                    }}
                  >
                    <RefreshCw
                      size={14}
                      className={appUpdater.isChecking ? 'loading-spinner' : ''}
                      aria-hidden="true"
                    />
                    <span>
                      {appUpdater.isChecking
                        ? isAr ? 'جارٍ التحقق...' : isFr ? 'Vérification...' : 'Checking...'
                        : isAr ? 'التحقق من التحديثات' : isFr ? 'Vérifier les mises à jour' : 'Check for updates'}
                    </span>
                  </button>
                )}
              </div>
              {appUpdater.isUpdaterEnabled && appUpdater.updateAvailable && appUpdater.latestInfo && (
                <button
                  type="button"
                  className="factory-quiet-button"
                  onClick={appUpdater.openUpdateUrl}
                  disabled={appUpdater.isApplyingOta}
                  data-testid="button-settings-update-now"
                  style={{
                    marginTop: '8px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    minHeight: '40px',
                  }}
                >
                  {appUpdater.isOtaUpdate ? (
                    <RefreshCw
                      size={14}
                      className={appUpdater.isApplyingOta ? 'loading-spinner' : ''}
                      aria-hidden="true"
                    />
                  ) : (
                    <Download size={14} aria-hidden="true" />
                  )}
                  <span>
                    {appUpdater.isApplyingOta
                      ? isAr
                        ? 'جارٍ تطبيق التحديث...'
                        : isFr
                          ? 'Application...'
                          : 'Applying update...'
                      : appUpdater.isOtaUpdate
                        ? isAr
                          ? `تطبيق التحديث الآن (#${appUpdater.latestInfo.buildNumber} · OTA)`
                          : isFr
                            ? `Appliquer maintenant (#${appUpdater.latestInfo.buildNumber} · OTA)`
                            : `Apply Update Now (#${appUpdater.latestInfo.buildNumber} · OTA)`
                        : isAr
                          ? `تحديث النظام (#${appUpdater.latestInfo.buildNumber} · APK)`
                          : isFr
                            ? `Mise à jour système (#${appUpdater.latestInfo.buildNumber} · APK)`
                            : `Download System Update (#${appUpdater.latestInfo.buildNumber} · APK)`}
                  </span>
                </button>
              )}
              {appUpdater.otaError && (
                <small style={{ color: '#f87171', marginTop: '6px', display: 'block' }} dir="ltr">
                  {appUpdater.otaError}
                </small>
              )}
              {appUpdater.isUpdaterEnabled && (appUpdater.isOtaActive || appUpdater.otaStorageBytes > 0) && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    marginTop: '8px',
                  }}
                >
                  <small style={{ color: 'var(--app-tertiary)' }}>
                    {isAr
                      ? `مساحة التحديث الفوري: ${formatOtaBytes(appUpdater.otaStorageBytes)}`
                      : isFr
                        ? `Stockage OTA : ${formatOtaBytes(appUpdater.otaStorageBytes)}`
                        : `OTA storage: ${formatOtaBytes(appUpdater.otaStorageBytes)}`}
                  </small>
                  <button
                    type="button"
                    className="factory-quiet-button"
                    onClick={() => void appUpdater.resetToBundled()}
                    disabled={appUpdater.isApplyingOta}
                    data-testid="button-reset-ota"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      minHeight: '40px',
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>
                      {isAr
                        ? 'إعادة إلى نسخة APK'
                        : isFr
                          ? 'Revenir à l’APK'
                          : 'Reset to bundled APK'}
                    </span>
                  </button>
                </div>
              )}
              {appUpdater.isUpdaterEnabled &&
                !appUpdater.isChecking &&
                appUpdater.lastCheckedAt !== null &&
                !appUpdater.updateAvailable && (
                  <small style={{ color: 'var(--app-tertiary)', marginTop: '6px', display: 'block' }}>
                    {appUpdater.latestInfo
                      ? isAr
                        ? 'أنت على أحدث إصدار.'
                        : isFr
                          ? 'Vous utilisez la dernière version.'
                          : 'You are on the latest build.'
                      : isAr
                        ? 'تعذّر الوصول إلى معلومات التحديث.'
                        : isFr
                          ? 'Impossible de vérifier les mises à jour.'
                          : 'Could not reach update metadata.'}
                  </small>
                )}
              {keyPoolStatus && keyPoolStatus.length > 0 && (
                <small style={{ color: 'var(--app-tertiary)' }}>
                  {isAr
                    ? `المزودون المربوطون: ${keyPoolStatus.filter((p) => p.credentialCount > 0).length}`
                    : `Connected providers: ${keyPoolStatus.filter((p) => p.credentialCount > 0).length}`}
                </small>
              )}
            </section>
          </div>
        )}

        {/* ROOT SETTINGS MENU: Clean Vertical Organized List (Every item opens its own focused screen) */}
        {subview === null && (
          <div className="yf-stg-home" data-testid="settings-root-menu">
            {/* Compact Profile Card Row */}
            <button
              type="button"
              className="yf-stg-profile-row"
              onClick={() => openSubview('profile')}
              data-testid="button-open-profile"
            >
              <UserAvatar
                user={user}
                displayName={savedName || user.displayName}
                className="yf-stg-avatar"
                fallbackClassName="yf-stg-avatar-fallback"
              />
              <span className="yf-stg-copy">
                <strong>{displayName}</strong>
                <small>{user.email || (isAr ? 'تعديل الملف الشخصي والحساب' : 'Edit profile & account')}</small>
              </span>
              <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
            </button>

            {/* Group 1: AI Workspace & Capabilities */}
            <div className="yf-stg-group">
              <span className="yf-stg-group-label">
                {isAr ? 'الذكاء الاصطناعي والمزودون' : isFr ? 'IA et fournisseurs' : 'AI & Providers'}
              </span>
              <div className="yf-stg-list">
                <button
                  type="button"
                  className="yf-stg-row"
                  onClick={() => openSubview('skills')}
                  data-testid="button-open-skills"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><Sparkles size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{isAr ? 'المهارات (Skills)' : 'Skills'}</strong>
                    <small>{isAr ? 'تخصيص أسلوب وقواعد الذكاء الاصطناعي' : 'Manage custom AI behaviors'}</small>
                  </span>
                  {activeSkillCount > 0 && (
                    <span className="yf-stg-badge">{activeSkillCount}</span>
                  )}
                  <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  className="yf-stg-row"
                  onClick={() => openSubview('api-keys')}
                  data-testid="button-open-api-keys"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><LockKeyhole size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{t('settings.apiKeysTitle')}</strong>
                    <small>{t('settings.apiKeysEntryDescription')}</small>
                  </span>
                  <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  className="yf-stg-row"
                  onClick={() => openSubview('vault-security')}
                  data-testid="button-open-vault-security"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><KeyRound size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{vaultUi.vaultSecurityTitle}</strong>
                    <small>
                      {(() => {
                        const effectiveState = vaultStatus?.state ?? cachedVaultState;
                        if (effectiveState === 'locked') {
                          return vaultUi.vaultSecuritySubtitleLocked;
                        }
                        if (effectiveState === 'unlocked') {
                          return vaultUi.vaultSecuritySubtitleUnlocked;
                        }
                        return vaultUi.vaultSecuritySubtitleInit;
                      })()}
                    </small>
                  </span>
                  <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Group 2: Personalization & Experience */}
            <div className="yf-stg-group">
              <span className="yf-stg-group-label">
                {isAr ? 'التخصيص والتجربة' : isFr ? 'Personnalisation' : 'Personalization'}
              </span>
              <div className="yf-stg-list">
                <button
                  type="button"
                  className="yf-stg-row"
                  onClick={() => openSubview('language')}
                  data-testid="select-language"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><Globe2 size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{t('settings.language')}</strong>
                    <small dir="auto">
                      {langChoice === SYSTEM_LANGUAGE_CODE
                        ? isAr
                          ? `النظام · ${currentLang.nativeName}`
                          : isFr
                            ? `Système · ${currentLang.nativeName}`
                            : `System · ${currentLang.nativeName}`
                        : currentLang.nativeName}
                    </small>
                  </span>
                  <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  className="yf-stg-row"
                  onClick={() => openSubview('font-size')}
                  data-testid="button-open-font-size"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><Type size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{isAr ? 'حجم النص في المحادثة' : isFr ? 'Taille du texte' : 'Chat Text Size'}</strong>
                    <small>{currentFontLabel}</small>
                  </span>
                  <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  className="yf-stg-row"
                  onClick={() => openSubview('default-screen')}
                  data-testid="button-open-default-screen"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><Home size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{isAr ? 'الواجهة الافتراضية' : isFr ? 'Écran par défaut' : 'Default Startup Screen'}</strong>
                    <small>{currentDefaultMeta.label}</small>
                  </span>
                  <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
                </button>

                {speechSupported && (
                  <button
                    type="button"
                    className="yf-stg-row"
                    onClick={() => openSubview('voice')}
                    data-testid="button-open-voice"
                  >
                    <span className="yf-stg-icon" aria-hidden="true"><Volume2 size={18} /></span>
                    <span className="yf-stg-copy">
                      <strong>{isAr ? 'الأصوات والقراءة المسموعة' : isFr ? 'Voix de lecture' : 'Voice & Read-Aloud'}</strong>
                      <small dir="auto">{currentVoiceName}</small>
                    </span>
                    <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  className="yf-stg-row"
                  onClick={() => openSubview('preferences')}
                  data-testid="button-open-preferences"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><SlidersHorizontal size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{isAr ? 'المظهر والتفضيلات' : isFr ? 'Apparence et préférences' : 'Appearance & Preferences'}</strong>
                    <small>
                      {themeMode === 'system'
                        ? isAr
                          ? `تلقائي (${theme === 'dark' ? 'داكن' : 'فاتح'})`
                          : isFr
                            ? `Système (${theme === 'dark' ? 'Sombre' : 'Clair'})`
                            : `System (${theme === 'dark' ? 'Dark' : 'Light'})`
                        : themeMode === 'dark'
                          ? (isAr ? 'داكن' : isFr ? 'Sombre' : 'Dark')
                          : (isAr ? 'فاتح' : isFr ? 'Clair' : 'Light')}
                      {' · '}
                      {notificationsEnabled ? (isAr ? 'الإشعارات مفعّلة' : 'Notifications On') : (isAr ? 'الإشعارات متوقفة' : 'Notifications Off')}
                    </small>
                  </span>
                  <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Group 3: Storage & System */}
            <div className="yf-stg-group">
              <span className="yf-stg-group-label">
                {isAr ? 'التطبيق والتخزين' : isFr ? 'Application' : 'App & Storage'}
              </span>
              <div className="yf-stg-list">
                <button
                  type="button"
                  className="yf-stg-row"
                  onClick={() => openSubview('storage-about')}
                  data-testid="button-open-storage-about"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><HardDrive size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{isAr ? 'التخزين وحول YFactory' : isFr ? 'Stockage et À propos' : 'Storage & About'}</strong>
                    <small>{isAr ? 'استخدام Cloudinary ومعلومات المنصة' : 'Storage usage & app info'}</small>
                  </span>
                  <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
                </button>
              </div>
            </div>

            <footer className="settings-footer">
              <span>YFactory</span>
              <span className="footer-separator" />
              <span>{t('settings.creatorWorkspace')}</span>
            </footer>
          </div>
        )}
        </div>

        {subview === 'language' && (
          <div className="yf-stg-fixed-footer" data-testid="language-sticky-footer">
            <div className="yf-stg-fixed-footer-inner">
              <button
                type="button"
                className="yf-settings-save-btn"
                style={{ width: '100%', minHeight: 46 }}
                disabled={pendingLangCode === langChoice}
                onClick={() => {
                  changeAppLanguage(pendingLangCode);
                  setLangChoice(pendingLangCode);
                  setLangSavedMsg(
                    isAr
                      ? 'تم تطبيق اللغة وحفظها بنجاح.'
                      : isFr
                        ? 'Langue enregistrée et appliquée.'
                        : 'Language saved & applied.',
                  );
                }}
                data-testid="button-confirm-settings-language"
              >
                <Check size={16} aria-hidden="true" />
                <span>
                  {isAr
                    ? 'تأكيد وحفظ اللغة'
                    : isFr
                      ? 'Confirmer et enregistrer'
                      : 'Confirm & Save Language'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmActionDialog
        ref={signOutDialogRef}
        title={t('confirmation.signOutTitle')}
        description={t('confirmation.logoutDescription')}
        confirmLabel={t('confirmation.signOut')}
        busyLabel={t('confirmation.loggingOut')}
        cancelLabel={t('confirmation.cancel')}
        failureMessage={t('confirmation.logoutFailed')}
        onConfirm={onLogout}
        dir={isRtl ? 'rtl' : 'ltr'}
      />
      <ConfirmActionDialog
        ref={deleteAccountDialogRef}
        title={t('confirmation.deleteTitle')}
        description={t('confirmation.deleteDescription')}
        confirmLabel={t('confirmation.deleteConfirm')}
        busyLabel={t('confirmation.deleting')}
        cancelLabel={t('confirmation.cancel')}
        failureMessage={t('confirmation.deleteFailed')}
        recentLoginMessage={t('confirmation.recentLogin')}
        onConfirm={onDeleteAccount}
        danger
        confirmationPhrase="DELETE"
        confirmationPhraseLabel={t('confirmation.typeDelete')}
        dir={isRtl ? 'rtl' : 'ltr'}
      />
      <ConfirmActionDialog
        ref={rotateVaultDialogRef}
        title={vaultUi.rotateConfirmTitle}
        description={vaultUi.rotateConfirmDesc}
        confirmLabel={vaultUi.rotateConfirmBtn}
        busyLabel={vaultUi.rotatingKey}
        cancelLabel={vaultUi.cancel}
        failureMessage={vaultUi.rotateFailed}
        onConfirm={handleRotateRecoveryKey}
        dir={isRtl ? 'rtl' : 'ltr'}
      />
      <ConfirmActionDialog
        ref={clearImageDialogRef}
        title={vaultUi.clearImageConfirmTitle}
        description={vaultUi.clearImageConfirmDesc}
        confirmLabel={vaultUi.clearImageHistoryBtn}
        busyLabel={vaultUi.clearingBtn}
        cancelLabel={vaultUi.cancel}
        failureMessage={vaultUi.errGeneric}
        onConfirm={handleClearImageHistory}
        dir={isRtl ? 'rtl' : 'ltr'}
      />
      <ConfirmActionDialog
        ref={clearTempDialogRef}
        title={vaultUi.clearTempConfirmTitle}
        description={vaultUi.clearTempConfirmDesc}
        confirmLabel={vaultUi.clearTempMediaBtn}
        busyLabel={vaultUi.clearingBtn}
        cancelLabel={vaultUi.cancel}
        failureMessage={vaultUi.errGeneric}
        onConfirm={handleClearTempMedia}
        dir={isRtl ? 'rtl' : 'ltr'}
      />

      <SaveRecoveryKeySheet
        open={Boolean(saveSheetKey)}
        recoveryKey={saveSheetKey ?? ''}
        accountIdentifier={accountIdentifier}
        locale={locale}
        onClose={() => setSaveSheetKey(null)}
      />

      <UnlockVaultSheet
        open={unlockSheetOpen}
        accountIdentifier={accountIdentifier}
        locale={locale}
        isLegacyLocked={vaultStatus?.isLegacyLocked === true}
        onClose={() => setUnlockSheetOpen(false)}
        onUnlocked={() => {
          setVaultFeedback({ ok: true, text: vaultUi.unlockSuccess });
          void refreshVaultSecurity();
        }}
        onResetComplete={(newKey) => {
          setLocalRecoveryKey(newKey);
          setSaveSheetKey(newKey);
          void refreshVaultSecurity();
        }}
      />
    </main>
  );
}