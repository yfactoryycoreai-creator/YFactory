export type AppTheme = 'dark' | 'light';
export type AppThemeMode = 'system' | 'dark' | 'light';

export type NotificationAvailability = 'supported' | 'denied' | 'unsupported';

export type ChatFontSizeLevel = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export type DefaultAppSection = 'image' | 'chat' | 'stories';

export const APP_NAV_TABS: readonly DefaultAppSection[] = [
  'image',
  'chat',
  'stories',
];

export type FloatingHandlePosition = {
  /** Horizontal ratio 0..1 (from left edge) */
  xRatio: number;
  /** Vertical ratio 0..1 (from top edge) */
  yRatio: number;
};

export type RealSpeechVoiceOption = {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  isDefault: boolean;
};

const THEME_STORAGE_KEY = 'yfactory.theme';
const NOTIFICATIONS_STORAGE_KEY = 'yfactory.notifications.enabled';
const CHAT_FONT_SIZE_KEY = 'yfactory.chat.fontSize';
const DEFAULT_SECTION_KEY = 'yfactory.app.defaultSection';
const PREFERRED_VOICE_KEY = 'yfactory.speech.voiceURI';
const DISPLAY_NAME_KEY_PREFIX = 'yfactory.profile.displayName.';
const NAME_PROMPT_DONE_PREFIX = 'yfactory.profile.namePromptDone.';
const FLOATING_HANDLE_POS_KEY = 'yfactory.ui.floatingHandlePos';

export const THEME_CHANGE_EVENT = 'yfactory:theme-changed';
export const CHAT_FONT_SIZE_CHANGE_EVENT = 'yfactory:chat-font-size-changed';
export const DEFAULT_SECTION_CHANGE_EVENT = 'yfactory:default-section-changed';
export const VOICE_PREF_CHANGE_EVENT = 'yfactory:voice-pref-changed';
export const PROFILE_NAME_CHANGE_EVENT = 'yfactory:profile-name-changed';

export const CHAT_FONT_SIZE_SPECS: ReadonlyArray<{
  level: ChatFontSizeLevel;
  scale: number;
  pxExample: number;
  labelAr: string;
  labelEn: string;
  labelFr: string;
}> = [
  { level: 'xs', scale: 0.88, pxExample: 13, labelAr: 'صغير جداً', labelEn: 'Extra Small', labelFr: 'Très petit' },
  { level: 'sm', scale: 0.94, pxExample: 14, labelAr: 'صغير', labelEn: 'Small', labelFr: 'Petit' },
  { level: 'md', scale: 1.0, pxExample: 15, labelAr: 'متوسط (افتراضي)', labelEn: 'Medium (Default)', labelFr: 'Moyen (Défaut)' },
  { level: 'lg', scale: 1.12, pxExample: 17, labelAr: 'كبير', labelEn: 'Large', labelFr: 'Grand' },
  { level: 'xl', scale: 1.24, pxExample: 19, labelAr: 'كبير جداً', labelEn: 'Extra Large', labelFr: 'Très grand' },
];

const VALID_FONT_LEVELS = new Set<ChatFontSizeLevel>(['xs', 'sm', 'md', 'lg', 'xl']);
const VALID_DEFAULT_SECTIONS = new Set<DefaultAppSection>(APP_NAV_TABS);

/**
 * Safely normalizes any stored, URL, or notification section identifier into
 * one of the 3 active YFactory tabs (`image`, `chat` [Agent], `stories`).
 * Stale values like `"students"`, `"driftgrav"`, `"code"`, or `"video"` fall
 * back gracefully to `fallback` (default `"chat"` / Agent) so returning users
 * never hit a blank screen or crash.
 */
export function normalizeAppSection(
  raw: unknown,
  fallback: DefaultAppSection = 'chat',
): DefaultAppSection {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'agent') return 'chat';
  if (VALID_DEFAULT_SECTIONS.has(cleaned as DefaultAppSection)) {
    return cleaned as DefaultAppSection;
  }
  return fallback;
}

/* ==================== THEME ==================== */

export function getSystemPreferredTheme(): AppTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveAppTheme(mode: AppThemeMode): AppTheme {
  if (mode === 'dark' || mode === 'light') return mode;
  return getSystemPreferredTheme();
}

export function readAppThemeMode(): AppThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // Fallback to dark theme.
  }
  return 'dark';
}

export function readAppTheme(): AppTheme {
  return resolveAppTheme(readAppThemeMode());
}

export function applyAppTheme(theme: AppTheme, mode?: AppThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  if (mode) {
    root.dataset.themeMode = mode;
  }
  root.style.colorScheme = theme;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
}

export function writeAppThemeMode(mode: AppThemeMode): AppTheme {
  const safeMode: AppThemeMode =
    mode === 'light' || mode === 'dark' || mode === 'system' ? mode : 'system';
  const resolved = resolveAppTheme(safeMode);
  applyAppTheme(resolved, safeMode);
  if (typeof window === 'undefined') return resolved;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, safeMode);
  } catch {
    // Keep in-memory theme for this session.
  }
  window.dispatchEvent(new CustomEvent<AppTheme>(THEME_CHANGE_EVENT, { detail: resolved }));
  return resolved;
}

export function writeAppTheme(theme: AppTheme): void {
  writeAppThemeMode(theme);
}

export function subscribeSystemThemeChange(
  onChange: (resolved: AppTheme) => void,
): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const handler = () => {
    if (readAppThemeMode() !== 'system') return;
    const resolved = mq.matches ? 'dark' : 'light';
    applyAppTheme(resolved, 'system');
    onChange(resolved);
  };
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }
  mq.addListener?.(handler);
  return () => mq.removeListener?.(handler);
}

/* ==================== CHAT FONT SIZE ==================== */

export function getChatFontScale(level: ChatFontSizeLevel): number {
  return CHAT_FONT_SIZE_SPECS.find((s) => s.level === level)?.scale ?? 1.0;
}

export function readChatFontSize(): ChatFontSizeLevel {
  if (typeof window === 'undefined') return 'md';
  try {
    const saved = window.localStorage.getItem(CHAT_FONT_SIZE_KEY);
    if (saved && VALID_FONT_LEVELS.has(saved as ChatFontSizeLevel)) {
      return saved as ChatFontSizeLevel;
    }
  } catch {
    // Fallback to medium.
  }
  return 'md';
}

export function applyChatFontSize(level: ChatFontSizeLevel): void {
  if (typeof document === 'undefined') return;
  const safeLevel = VALID_FONT_LEVELS.has(level) ? level : 'md';
  const scale = getChatFontScale(safeLevel);
  const root = document.documentElement;
  root.dataset.chatFontSize = safeLevel;
  root.style.setProperty('--yf-chat-font-scale', String(scale));
}

export function writeChatFontSize(level: ChatFontSizeLevel): void {
  const safeLevel = VALID_FONT_LEVELS.has(level) ? level : 'md';
  applyChatFontSize(safeLevel);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHAT_FONT_SIZE_KEY, safeLevel);
  } catch {
    // Keep active for current session.
  }
  window.dispatchEvent(
    new CustomEvent<ChatFontSizeLevel>(CHAT_FONT_SIZE_CHANGE_EVENT, {
      detail: safeLevel,
    }),
  );
}

/* ==================== DEFAULT STARTUP SECTION (INDEPENDENT OF CHAT RESTORE) ==================== */

export function readDefaultAppSection(): DefaultAppSection {
  if (typeof window === 'undefined') return 'chat';
  try {
    const saved = window.localStorage.getItem(DEFAULT_SECTION_KEY);
    return normalizeAppSection(saved, 'chat');
  } catch {
    // Fallback to chat (Agent).
  }
  return 'chat';
}

export function writeDefaultAppSection(section: DefaultAppSection): void {
  const safeSection = normalizeAppSection(section, 'chat');
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEFAULT_SECTION_KEY, safeSection);
  } catch {
    // Keep active for current session.
  }
  window.dispatchEvent(
    new CustomEvent<DefaultAppSection>(DEFAULT_SECTION_CHANGE_EVENT, {
      detail: safeSection,
    }),
  );
}

/* ==================== REAL SPEECH SYNTHESIS VOICES ==================== */

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function'
  );
}

export function listRealSpeechVoices(): RealSpeechVoiceOption[] {
  if (!isSpeechSynthesisSupported()) return [];
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!Array.isArray(voices) || voices.length === 0) return [];
    const seen = new Set<string>();
    const result: RealSpeechVoiceOption[] = [];
    for (const v of voices) {
      const uri = (v.voiceURI || v.name || '').trim();
      if (!uri || seen.has(uri)) continue;
      seen.add(uri);
      result.push({
        voiceURI: uri,
        name: v.name || uri,
        lang: v.lang || 'en-US',
        localService: Boolean(v.localService),
        isDefault: Boolean(v.default),
      });
    }
    return result;
  } catch {
    return [];
  }
}

export function readPreferredVoiceUri(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(PREFERRED_VOICE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function writePreferredVoiceUri(voiceURI: string): void {
  const clean = voiceURI.trim();
  if (typeof window === 'undefined') return;
  try {
    if (clean) window.localStorage.setItem(PREFERRED_VOICE_KEY, clean);
    else window.localStorage.removeItem(PREFERRED_VOICE_KEY);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent<string>(VOICE_PREF_CHANGE_EVENT, { detail: clean }),
  );
}

export function findPreferredSpeechVoice(
  localeHint?: string,
): SpeechSynthesisVoice | null {
  if (!isSpeechSynthesisSupported()) return null;
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    const savedUri = readPreferredVoiceUri();
    if (savedUri) {
      const exact = voices.find((v) => v.voiceURI === savedUri || v.name === savedUri);
      if (exact) return exact;
    }
    const base = (localeHint || '').trim().toLowerCase().split(/[-_]/)[0];
    if (base) {
      const langMatch = voices.find((v) => v.lang.toLowerCase().startsWith(base));
      if (langMatch) return langMatch;
    }
    return voices.find((v) => v.default) ?? voices[0] ?? null;
  } catch {
    return null;
  }
}

export function stopSpeechPreview(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function previewSpeechVoice(
  voiceURI: string,
  sampleText: string,
  langFallback = 'ar-SA',
): boolean {
  if (!isSpeechSynthesisSupported()) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(sampleText);
    const voices = window.speechSynthesis.getVoices();
    const chosen = voices.find((v) => v.voiceURI === voiceURI || v.name === voiceURI);
    if (chosen) {
      utterance.voice = chosen;
      utterance.lang = chosen.lang;
    } else {
      utterance.lang = langFallback;
    }
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

/* ==================== PROFILE DISPLAY NAME & FIRST-LOGIN ONBOARDING ==================== */

export function sanitizeDisplayName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

export function readSavedDisplayName(uid: string): string {
  if (!uid || typeof window === 'undefined') return '';
  try {
    return sanitizeDisplayName(
      window.localStorage.getItem(`${DISPLAY_NAME_KEY_PREFIX}${uid}`) ?? '',
    );
  } catch {
    return '';
  }
}

export function writeSavedDisplayName(uid: string, name: string): string {
  const clean = sanitizeDisplayName(name);
  if (!uid || typeof window === 'undefined') return clean;
  try {
    if (clean) {
      window.localStorage.setItem(`${DISPLAY_NAME_KEY_PREFIX}${uid}`, clean);
    } else {
      window.localStorage.removeItem(`${DISPLAY_NAME_KEY_PREFIX}${uid}`);
    }
  } catch {
    // ignore
  }
  window.dispatchEvent(
    new CustomEvent<{ uid: string; displayName: string }>(
      PROFILE_NAME_CHANGE_EVENT,
      { detail: { uid, displayName: clean } },
    ),
  );
  return clean;
}

export function hasCompletedDisplayNamePrompt(uid: string): boolean {
  if (!uid || typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(`${NAME_PROMPT_DONE_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export function markDisplayNamePromptCompleted(uid: string): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${NAME_PROMPT_DONE_PREFIX}${uid}`, '1');
  } catch {
    // ignore
  }
}

/* ==================== FLOATING DRAG HANDLE POSITION ==================== */

export function clampFloatingHandlePosition(
  pos: FloatingHandlePosition,
): FloatingHandlePosition {
  const xRatio = Number.isFinite(pos.xRatio)
    ? Math.max(0.03, Math.min(0.97, pos.xRatio))
    : 0.94;
  const yRatio = Number.isFinite(pos.yRatio)
    ? Math.max(0.14, Math.min(0.78, pos.yRatio))
    : 0.48;
  return {
    xRatio: Number(xRatio.toFixed(4)),
    yRatio: Number(yRatio.toFixed(4)),
  };
}

export function readFloatingHandlePosition(): FloatingHandlePosition {
  const fallback: FloatingHandlePosition = { xRatio: 0.94, yRatio: 0.48 };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(FLOATING_HANDLE_POS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<FloatingHandlePosition>;
    return clampFloatingHandlePosition({
      xRatio: typeof parsed.xRatio === 'number' ? parsed.xRatio : fallback.xRatio,
      yRatio: typeof parsed.yRatio === 'number' ? parsed.yRatio : fallback.yRatio,
    });
  } catch {
    return fallback;
  }
}

export function writeFloatingHandlePosition(
  pos: FloatingHandlePosition,
): FloatingHandlePosition {
  const clamped = clampFloatingHandlePosition(pos);
  if (typeof window === 'undefined') return clamped;
  try {
    window.localStorage.setItem(FLOATING_HANDLE_POS_KEY, JSON.stringify(clamped));
  } catch {
    // ignore
  }
  return clamped;
}

/* ==================== BOOT HYDRATION ==================== */

export function hydrateAllAppPreferences(): void {
  const mode = readAppThemeMode();
  applyAppTheme(resolveAppTheme(mode), mode);
  applyChatFontSize(readChatFontSize());
}

/* ==================== NOTIFICATIONS (PRESERVED) ==================== */

export function getNotificationAvailability(): NotificationAvailability {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (window.Notification.permission === 'denied') {
    return 'denied';
  }
  return 'supported';
}

export function readNotificationsEnabled(): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }
  try {
    return window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export async function toggleAppNotifications(
  nextEnabled: boolean,
  confirmationCopy: { title: string; body: string },
): Promise<{ enabled: boolean; status: NotificationAvailability }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { enabled: false, status: 'unsupported' };
  }

  if (!nextEnabled) {
    try {
      window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, 'false');
    } catch {
      // ignore
    }
    return { enabled: false, status: getNotificationAvailability() };
  }

  let permission = window.Notification.permission;
  if (permission === 'default') {
    try {
      permission = await window.Notification.requestPermission();
    } catch {
      return { enabled: false, status: 'unsupported' };
    }
  }

  if (permission !== 'granted') {
    try {
      window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, 'false');
    } catch {
      // ignore
    }
    return {
      enabled: false,
      status: permission === 'denied' ? 'denied' : 'supported',
    };
  }

  try {
    window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, 'true');
  } catch {
    // ignore
  }

  try {
    new window.Notification(confirmationCopy.title, {
      body: confirmationCopy.body,
      icon: '/favicon.svg',
    });
  } catch {
    // Mobile browsers may require service worker for direct Notification ctor.
  }

  return { enabled: true, status: 'supported' };
}

export function notifyUserIfEnabled(title: string, body: string): void {
  if (!readNotificationsEnabled()) return;
  try {
    new window.Notification(title, {
      body,
      icon: '/favicon.svg',
    });
  } catch {
    // Non-fatal on browsers restricting Notification constructor.
  }
}

/* ==================== DURABLE CHAT STATE PERSISTENCE ==================== */

const CHAT_COMPOSER_TOGGLES_KEY = 'yfactory.chat.composerToggles.v1';
const CHAT_SELECTED_MODEL_KEY = 'yfactory.chat.selectedModel.v1';
const CHAT_LAST_CONV_ID_KEY = 'yfactory.chat.lastActiveConvId.v1';
const CHAT_SCROLL_POS_PREFIX = 'yfactory.chat.scrollPos.v1.';

export type PersistedChatComposerToggles = {
  agentFullAccess: boolean;
  canGenerateImages: boolean;
  canAccessStories: boolean;
  canUseConnectors: boolean;
  searchMode: 'off' | 'web' | 'deep';
};

export const DEFAULT_PERSISTED_COMPOSER_TOGGLES: PersistedChatComposerToggles = {
  agentFullAccess: false,
  canGenerateImages: false,
  canAccessStories: false,
  canUseConnectors: false,
  searchMode: 'off',
};

export function readChatComposerToggles(): PersistedChatComposerToggles {
  if (typeof window === 'undefined') return { ...DEFAULT_PERSISTED_COMPOSER_TOGGLES };
  try {
    const raw = window.localStorage.getItem(CHAT_COMPOSER_TOGGLES_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED_COMPOSER_TOGGLES };
    const parsed = JSON.parse(raw) as Partial<PersistedChatComposerToggles>;
    const searchMode =
      parsed.searchMode === 'web' || parsed.searchMode === 'deep' || parsed.searchMode === 'off'
        ? parsed.searchMode
        : 'off';
    return {
      agentFullAccess: parsed.agentFullAccess === true,
      canGenerateImages: parsed.canGenerateImages === true,
      canAccessStories: parsed.canAccessStories === true,
      canUseConnectors: parsed.canUseConnectors === true,
      searchMode,
    };
  } catch {
    return { ...DEFAULT_PERSISTED_COMPOSER_TOGGLES };
  }
}

export function writeChatComposerToggles(toggles: PersistedChatComposerToggles): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHAT_COMPOSER_TOGGLES_KEY, JSON.stringify(toggles));
  } catch {
    // Non-fatal when storage is unavailable
  }
}

export function readSelectedChatModelKey(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(CHAT_SELECTED_MODEL_KEY);
    return saved && saved.trim() ? saved.trim() : null;
  } catch {
    return null;
  }
}

export function writeSelectedChatModelKey(modelKey: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!modelKey || !modelKey.trim()) {
      window.localStorage.removeItem(CHAT_SELECTED_MODEL_KEY);
    } else {
      window.localStorage.setItem(CHAT_SELECTED_MODEL_KEY, modelKey.trim());
    }
  } catch {
    // ignore
  }
}

export function readLastActiveConversationId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(CHAT_LAST_CONV_ID_KEY);
    return saved && saved.trim() ? saved.trim() : null;
  } catch {
    return null;
  }
}

export function writeLastActiveConversationId(conversationId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!conversationId || !conversationId.trim()) {
      window.localStorage.removeItem(CHAT_LAST_CONV_ID_KEY);
    } else {
      window.localStorage.setItem(CHAT_LAST_CONV_ID_KEY, conversationId.trim());
    }
  } catch {
    // ignore
  }
}

export function readConversationScrollPosition(conversationId: string): number | null {
  if (typeof window === 'undefined' || !conversationId) return null;
  try {
    const raw = window.localStorage.getItem(`${CHAT_SCROLL_POS_PREFIX}${conversationId}`);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}

export function writeConversationScrollPosition(conversationId: string, scrollTop: number): void {
  if (typeof window === 'undefined' || !conversationId) return;
  try {
    window.localStorage.setItem(
      `${CHAT_SCROLL_POS_PREFIX}${conversationId}`,
      String(Math.max(0, Math.round(scrollTop))),
    );
  } catch {
    // ignore
  }
}