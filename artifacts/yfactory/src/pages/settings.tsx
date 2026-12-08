import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  Code2,
  Globe2,
  GraduationCap,
  HardDrive,
  Home,
  Image as ImageIcon,
  Info,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Moon,
  Pencil,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Type,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import ConfirmActionDialog, {
  type ConfirmActionDialogHandle,
} from '@/components/confirm-action-dialog';
import ProviderCenter from '@/components/provider-center';
import { SkillsSettingsPanel } from '@/components/skills-hub-modal';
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
  readAppTheme,
  readChatFontSize,
  readDefaultAppSection,
  readNotificationsEnabled,
  readPreferredVoiceUri,
  readSavedDisplayName,
  sanitizeDisplayName,
  stopSpeechPreview,
  toggleAppNotifications,
  writeAppTheme,
  writeChatFontSize,
  writeDefaultAppSection,
  writePreferredVoiceUri,
  writeSavedDisplayName,
  type AppTheme,
  type ChatFontSizeLevel,
  type DefaultAppSection,
  type NotificationAvailability,
  type RealSpeechVoiceOption,
} from '@/lib/appPreferences';
import { readChatAutoNavigate, writeChatAutoNavigate } from '@/lib/chatAgent';
import { updateFirebaseDisplayName } from '@/lib/firebase';
import {
  changeAppLanguage,
  findLanguageOption,
  getAvailableLanguages,
  isRtlLanguage,
} from '@/lib/languages';
import type { SkillScope } from '@/lib/skillsStore';
import './auth-pages.css';

export type SettingsUser = {
  uid: string | null;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
};

export type SettingsSubview =
  | null
  | 'profile'
  | 'skills'
  | 'api-keys'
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
      label: isAr ? 'الدردشة (Chat)' : isFr ? 'Discussion (Chat)' : 'Chat',
      desc: isAr
        ? 'ابدأ مباشرةً بمحادثة جديدة ونظيفة عند فتح التطبيق'
        : 'Open directly into a clean new AI chat on launch',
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
  if (section === 'stories') {
    return {
      label: isAr ? 'قصصي (My Stories)' : isFr ? 'Mes histoires' : 'My Stories',
      desc: isAr
        ? 'افتح مصنع القصص المصوّرة وناشر كتب PDF مباشرةً'
        : 'Launch into Story Factory & PDF Book Publisher',
    };
  }
  if (section === 'code') {
    return {
      label: isAr ? 'البرمجة (YF Code)' : isFr ? 'Code' : 'Code (YF Code)',
      desc: isAr
        ? 'افتح مساحة البرمجة المرتبطة بـ IDE مباشرةً'
        : 'Launch into your IDE-connected coding workspace',
    };
  }
  return {
    label: isAr ? 'الطلاب (Students)' : isFr ? 'Étudiants' : 'Students',
    desc: isAr
      ? 'افتح المدرس الذكي والامتحانات التفاعلية مباشرةً'
      : 'Launch into AI Teacher & interactive study studio',
  };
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

  const [subview, setSubview] = useState<SettingsSubview>(initialSubview);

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
  const [theme, setTheme] = useState<AppTheme>(readAppTheme);
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(readNotificationsEnabled);
  const [notifStatus, setNotifStatus] = useState<NotificationAvailability>(getNotificationAvailability);
  const [notifBusy, setNotifBusy] = useState(false);

  // Profile Display Name
  const savedLocalName = user.uid ? readSavedDisplayName(user.uid) : '';
  const initialDisplayName = savedLocalName || user.displayName || '';
  const [nameDraft, setNameDraft] = useState(initialDisplayName);
  const [savedName, setSavedName] = useState(initialDisplayName);
  const [nameSaving, setNameSaving] = useState(false);
  const [nameFeedback, setNameFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Language subview state
  const [langSearch, setLangSearch] = useState('');
  const [pendingLangCode, setPendingLangCode] = useState(currentLang.code);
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

  const signOutDialogRef = useRef<ConfirmActionDialogHandle | null>(null);
  const deleteAccountDialogRef = useRef<ConfirmActionDialogHandle | null>(null);

  const displayName = savedName || user.displayName || user.email || t('settings.creator');
  const initials = (displayName || 'Y')
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  useEffect(() => {
    setPendingLangCode(currentLang.code);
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

  const handleToggleTheme = () => {
    setTheme((current) => {
      const next: AppTheme = current === 'dark' ? 'light' : 'dark';
      writeAppTheme(next);
      return next;
    });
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

  const handleTopBack = () => {
    stopSpeechPreview();
    setSpeakingVoiceUri(null);
    if (subview !== null) {
      setSubview(null);
    } else {
      onBack();
    }
  };

  return (
    <main className="auth-screen settings-screen yf-stg-root" dir={isRtl ? 'rtl' : 'ltr'}>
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

        {/* SUBVIEW: PROFILE & ACCOUNT */}
        {subview === 'profile' && (
          <div className="yf-stg-subview" data-testid="settings-subview-profile">
            <section className="yf-stg-card">
              <div className="yf-stg-profile-hero">
                {user.photoURL ? (
                  <img className="account-avatar" src={user.photoURL} alt="" loading="lazy" data-testid="img-account-avatar" />
                ) : (
                  <div className="account-avatar account-avatar-fallback" aria-hidden="true">
                    {initials || <UserRound size={22} />}
                  </div>
                )}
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

            <div className="yf-stg-sticky-footer">
              <button
                type="button"
                className="yf-settings-save-btn"
                style={{ width: '100%' }}
                disabled={pendingLangCode === currentLang.code}
                onClick={() => {
                  changeAppLanguage(pendingLangCode);
                  setLangSavedMsg(
                    isAr ? 'تم تطبيق اللغة وحفظها بنجاح.' : 'Language saved & applied.',
                  );
                }}
                data-testid="button-confirm-settings-language"
              >
                <Check size={16} aria-hidden="true" />
                <span>{isAr ? 'تأكيد وحفظ اللغة' : isFr ? 'Confirmer la langue' : 'Confirm & Save Language'}</span>
              </button>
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
                  { id: 'code', icon: <Code2 size={18} /> },
                  { id: 'students', icon: <GraduationCap size={18} /> },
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
              <div className="settings-preference-row">
                <div className="settings-preference-copy">
                  {theme === 'dark' ? <Moon size={19} aria-hidden="true" /> : <Sun size={19} aria-hidden="true" />}
                  <span className="settings-secrets-link-copy">
                    <strong>{theme === 'dark' ? (isAr ? 'الوضع الداكن' : 'Dark Mode') : (isAr ? 'الوضع الفاتح' : 'Light Mode')}</strong>
                    <small>{theme === 'dark' ? (isAr ? 'مظهر داكن بلمسات ذهبية' : 'Dark workspace with gold accents') : (isAr ? 'مظهر فاتح وواضح' : 'Bright light theme')}</small>
                  </span>
                </div>
                <div className="settings-preference-state">
                  <button
                    type="button"
                    className={theme === 'dark' ? 'settings-switch is-on' : 'settings-switch'}
                    role="switch"
                    aria-checked={theme === 'dark'}
                    aria-label={t('settings.darkMode')}
                    onClick={handleToggleTheme}
                    data-testid="toggle-dark-mode"
                  >
                    <span />
                  </button>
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
          </div>
        )}

        {/* SUBVIEW: STORAGE & ABOUT */}
        {subview === 'storage-about' && (
          <div className="yf-stg-subview" data-testid="settings-subview-storage-about">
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
              onClick={() => setSubview('profile')}
              data-testid="button-open-profile"
            >
              {user.photoURL ? (
                <img className="yf-stg-avatar" src={user.photoURL} alt="" loading="lazy" />
              ) : (
                <span className="yf-stg-avatar yf-stg-avatar-fallback" aria-hidden="true">
                  {initials || <UserRound size={19} />}
                </span>
              )}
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
                  onClick={() => setSubview('skills')}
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
                  onClick={() => setSubview('api-keys')}
                  data-testid="button-open-api-keys"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><LockKeyhole size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{t('settings.apiKeysTitle')}</strong>
                    <small>{t('settings.apiKeysEntryDescription')}</small>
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
                  onClick={() => setSubview('language')}
                  data-testid="select-language"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><Globe2 size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{t('settings.language')}</strong>
                    <small dir="auto">{currentLang.nativeName}</small>
                  </span>
                  <ChevronRight size={18} className="yf-stg-chevron" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  className="yf-stg-row"
                  onClick={() => setSubview('font-size')}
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
                  onClick={() => setSubview('default-screen')}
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
                    onClick={() => setSubview('voice')}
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
                  onClick={() => setSubview('preferences')}
                  data-testid="button-open-preferences"
                >
                  <span className="yf-stg-icon" aria-hidden="true"><SlidersHorizontal size={18} /></span>
                  <span className="yf-stg-copy">
                    <strong>{isAr ? 'المظهر والتفضيلات' : isFr ? 'Apparence et préférences' : 'Appearance & Preferences'}</strong>
                    <small>
                      {theme === 'dark' ? (isAr ? 'داكن' : 'Dark') : (isAr ? 'فاتح' : 'Light')}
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
                  onClick={() => setSubview('storage-about')}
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
    </main>
  );
}