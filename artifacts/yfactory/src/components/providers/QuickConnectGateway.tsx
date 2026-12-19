import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  KeyRound,
  Link2,
  LoaderCircle,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  clearPendingOpenRouterOAuth,
  completeOpenRouterOAuth,
  getOpenRouterOAuthStatus,
  isOpenRouterOAuthConnected,
  OPENROUTER_OAUTH_UPDATED_EVENT,
  startOpenRouterOAuthFlow,
  type OpenRouterOAuthStatus,
} from '@/lib/providers/openrouterOAuth';
import { getCachedDiscoveredModels } from '@/lib/providers/modelDiscovery';
import { listCustomGateways } from '@/lib/providers/customGateways';
import { listBrowserVaultKeys } from '@/lib/e2eeBrowserVault';
import { useModalHistory } from '@/hooks/use-modal-history';
import { BACK_PRIORITY } from '@/lib/platform/backStack';

export const QUICK_CONNECT_DISMISSED_KEY = 'yfactory_quick_connect_dismissed';
export const QUICK_CONNECT_DISMISSED_EVENT = 'yfactory:quick-connect-dismissed';

const MODEL_FAMILIES = ['GPT', 'Claude', 'Gemini', 'DeepSeek', 'Grok', 'Kimi'] as const;

export function isQuickConnectDismissed(): boolean {
  try {
    return window.localStorage.getItem(QUICK_CONNECT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setQuickConnectDismissed(dismissed: boolean): void {
  try {
    if (dismissed) {
      window.localStorage.setItem(QUICK_CONNECT_DISMISSED_KEY, '1');
    } else {
      window.localStorage.removeItem(QUICK_CONNECT_DISMISSED_KEY);
    }
    window.dispatchEvent(new CustomEvent(QUICK_CONNECT_DISMISSED_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export type ActiveProviderCheckState = 'active' | 'none' | 'unknown';

const NON_CHAT_UTILITY_PROVIDERS = new Set([
  'cloudinary',
  'supabase',
  's3',
  'r2',
  'uploadthing',
  'firebase_storage',
]);

export function isChatCapableProviderId(providerId: string): boolean {
  const normalized = providerId.trim().toLowerCase();
  return Boolean(normalized) && !NON_CHAT_UTILITY_PROVIDERS.has(normalized);
}

/**
 * Checks whether the user has at least one active configured CHAT AI provider:
 * - OpenRouter OAuth PKCE connection, OR
 * - Any enabled Custom Gateway, OR
 * - Any enabled encrypted key in the client-side vault that is NOT a storage/media
 *   utility (e.g. Cloudinary does NOT count as a connected chat model).
 *
 * Returns 'unknown' on transient read errors so existing users are never interrupted.
 */
export async function checkActiveProviderState(): Promise<ActiveProviderCheckState> {
  if (isOpenRouterOAuthConnected()) return 'active';
  try {
    if (listCustomGateways().some((gw) => gw.enabled)) return 'active';
  } catch {
    // Ignore localStorage read errors and fall through to vault check.
  }
  try {
    const keys = await listBrowserVaultKeys();
    return keys.some(
      (k) => k.enabled !== false && isChatCapableProviderId(k.provider),
    )
      ? 'active'
      : 'none';
  } catch {
    return 'unknown';
  }
}

type LocaleCopy = {
  title: string;
  subtitle: string;
  unlockLabel: string;
  honestNote: string;
  primaryCta: string;
  helperToggle: string;
  externalCta: string;
  cancelSession: string;
  callbackLabel: string;
  callbackPlaceholder: string;
  pasteFinish: string;
  finish: string;
  directKeysCta: string;
  skipCta: string;
  closeLabel: string;
  successTitle: string;
  successModels: (count: number) => string;
  successFallback: string;
  enterChatCta: string;
  externalNotice: string;
  emptyInputErr: string;
  clipboardUnavailableErr: string;
  clipboardEmptyErr: string;
  clipboardReadErr: string;
  startErr: string;
  completeErr: string;
};

function getCopy(locale: string): LocaleCopy {
  if (locale.startsWith('ar')) {
    return {
      title: 'اربط نماذج الذكاء الاصطناعي',
      subtitle:
        'تعمل أدوات الذاكرة وYSearch وYApps وYNotes والقصص مباشرة من حسابك بدون خادم وسيط.',
      unlockLabel: 'تسجيل واحد عبر OpenRouter يفتح لك:',
      honestNote:
        'يستخدم حسابك الشخصي في OpenRouter (بما في ذلك النماذج المجانية) — ولا يسجّل الدخول إلى اشتراكات ChatGPT Plus أو Claude Pro المنفصلة.',
      primaryCta: 'المتابعة عبر OpenRouter',
      helperToggle: 'الفتح في المتصفح / لصق رابط العودة',
      externalCta: 'فتح في متصفح خارجي (Google)',
      cancelSession: 'إلغاء الجلسة',
      callbackLabel: 'إكمال الربط يدوياً',
      callbackPlaceholder: 'ألصق رابط العودة (?code=...) أو الكود',
      pasteFinish: 'لصق وإكمال',
      finish: 'إكمال الربط',
      directKeysCta: 'استخدام مفاتيح API مباشرة (Gemini, DeepSeek, رابط مخصص)',
      skipCta: 'تخطي الآن',
      closeLabel: 'إغلاق',
      successTitle: 'تم الربط بنجاح',
      successModels: (count) => `تمت مزامنة ${count} نموذج — جارٍ فتح المحادثة...`,
      successFallback: 'حسابك جاهز الآن — جارٍ فتح المحادثة...',
      enterChatCta: 'ابدأ المحادثة الآن',
      externalNotice:
        'تم فتح OpenRouter في المتصفح الخارجي. بعد الموافقة انسخ رابط العودة أو الكود وألصقه بالأسفل.',
      emptyInputErr: 'ألصق رابط العودة الكامل أو قيمة الكود أولاً.',
      clipboardUnavailableErr: 'الحافظة غير متاحة هنا. الصق الرابط يدوياً في الحقل.',
      clipboardEmptyErr: 'الحافظة فارغة. انسخ رابط العودة أو الكود أولاً.',
      clipboardReadErr: 'تعذّرت قراءة الحافظة تلقائياً. الصق الرابط يدوياً بالأسفل.',
      startErr: 'تعذّر بدء الاتصال بـ OpenRouter.',
      completeErr: 'تعذّر إكمال الربط مع OpenRouter.',
    };
  }
  if (locale.startsWith('fr')) {
    return {
      title: 'Connectez vos modèles IA',
      subtitle:
        'Mémoire, YSearch, YApps, YNotes et Histoires fonctionnent directement depuis votre compte, sans serveur intermédiaire.',
      unlockLabel: 'Une connexion OpenRouter débloque :',
      honestNote:
        'Utilise votre propre compte OpenRouter (modèles gratuits inclus) — ne se connecte pas aux abonnements séparés ChatGPT Plus ou Claude Pro.',
      primaryCta: 'Continuer avec OpenRouter',
      helperToggle: 'Ouvrir dans le navigateur / Coller le lien',
      externalCta: 'Ouvrir dans Chrome (Google)',
      cancelSession: 'Annuler la session',
      callbackLabel: 'Terminer la connexion',
      callbackPlaceholder: 'Collez l’URL de retour (?code=...) ou le code',
      pasteFinish: 'Coller et terminer',
      finish: 'Terminer',
      directKeysCta: 'Utiliser mes clés API (Gemini, DeepSeek, URL personnalisée)',
      skipCta: 'Passer pour l’instant',
      closeLabel: 'Fermer',
      successTitle: 'Compte connecté',
      successModels: (count) => `${count} modèles synchronisés — ouverture du chat...`,
      successFallback: 'Votre compte est prêt — ouverture du chat...',
      enterChatCta: 'Ouvrir le chat',
      externalNotice:
        'OpenRouter est ouvert dans votre navigateur. Après validation, copiez l’URL de retour ou le code ci-dessous.',
      emptyInputErr: 'Collez d’abord l’URL de retour complète ou le code.',
      clipboardUnavailableErr: 'Presse-papiers indisponible ici. Collez manuellement ci-dessous.',
      clipboardEmptyErr: 'Presse-papiers vide. Copiez d’abord l’URL de retour ou le code.',
      clipboardReadErr: 'Impossible de lire le presse-papiers. Collez manuellement ci-dessous.',
      startErr: 'Impossible de démarrer la connexion OpenRouter.',
      completeErr: 'Impossible de finaliser la connexion OpenRouter.',
    };
  }
  return {
    title: 'Connect Your AI Models',
    subtitle:
      'Memory, YSearch, YApps, YNotes, and Stories run directly from your own account with zero server middleman.',
    unlockLabel: '1 OpenRouter sign-in unlocks:',
    honestNote:
      'Uses your own OpenRouter account (including free models) — does not log into separate ChatGPT Plus or Claude Pro web subscriptions.',
    primaryCta: 'Continue with OpenRouter',
    helperToggle: 'Open in Browser / Paste Callback',
    externalCta: 'Open in External Browser (Google)',
    cancelSession: 'Cancel Session',
    callbackLabel: 'Complete Connection',
    callbackPlaceholder: 'Paste callback URL (?code=...) or code',
    pasteFinish: 'Paste & Complete',
    finish: 'Complete',
    directKeysCta: 'Use Direct API Keys (Gemini, DeepSeek, Custom URL)',
    skipCta: 'Skip for now',
    closeLabel: 'Close',
    successTitle: 'Connected',
    successModels: (count) => `${count} models synced — opening Chat...`,
    successFallback: 'Ready to use — opening Chat...',
    enterChatCta: 'Start Chatting',
    externalNotice:
      'Opened OpenRouter in your browser. After approving, copy the redirect URL or code and paste it below to finish.',
    emptyInputErr: 'Paste the full callback URL or authorization code first.',
    clipboardUnavailableErr: 'Clipboard access is unavailable. Paste the URL or code below.',
    clipboardEmptyErr: 'Clipboard is empty. Copy the callback URL or code first.',
    clipboardReadErr: 'Could not read clipboard automatically. Paste manually below.',
    startErr: 'Could not start OpenRouter sign-in.',
    completeErr: 'Could not complete OpenRouter connection.',
  };
}

export type QuickConnectGatewayProps = {
  locale: string;
  onSkip: () => void;
  onOpenProviderCenter: () => void;
  onConnected: () => void;
};

export function QuickConnectGateway({
  locale,
  onSkip,
  onOpenProviderCenter,
  onConnected,
}: QuickConnectGatewayProps) {
  useModalHistory(true, onSkip, { priority: BACK_PRIORITY.sheet, kind: 'sheet' });
  const copy = getCopy(locale);
  const [status, setStatus] = useState<OpenRouterOAuthStatus>(() =>
    getOpenRouterOAuthStatus(),
  );
  const [helperOpen, setHelperOpen] = useState<boolean>(() =>
    getOpenRouterOAuthStatus().pending,
  );
  const [callbackInput, setCallbackInput] = useState('');
  const [busyAction, setBusyAction] = useState<
    'start' | 'external' | 'finish' | 'paste' | null
  >(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [successModelsCount, setSuccessModelsCount] = useState<number | null>(null);
  const [completed, setCompleted] = useState(false);
  const autoEnterTimerRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  const scheduleAutoEnter = useCallback(
    (syncedCount?: number) => {
      if (completedRef.current) return;
      completedRef.current = true;
      setQuickConnectDismissed(false);
      const count =
        typeof syncedCount === 'number' && syncedCount > 0
          ? syncedCount
          : getCachedDiscoveredModels('openrouter').length;
      setSuccessModelsCount(count > 0 ? count : null);
      setCompleted(true);
      setError('');
      autoEnterTimerRef.current = window.setTimeout(() => {
        onConnected();
      }, 1100);
    },
    [onConnected],
  );

  useEffect(() => {
    return () => {
      if (autoEnterTimerRef.current !== null) {
        window.clearTimeout(autoEnterTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onUpdated = () => {
      const next = getOpenRouterOAuthStatus();
      setStatus(next);
      if (next.pending) {
        setHelperOpen(true);
      }
      if (next.connected && !completedRef.current) {
        scheduleAutoEnter();
      }
    };
    window.addEventListener(OPENROUTER_OAUTH_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener(OPENROUTER_OAUTH_UPDATED_EVENT, onUpdated);
    };
  }, [scheduleAutoEnter]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !completedRef.current) {
        onSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSkip]);

  const handleStart = async (openMode: 'same-window' | 'external') => {
    setError('');
    setNotice('');
    setBusyAction(openMode === 'external' ? 'external' : 'start');
    try {
      await startOpenRouterOAuthFlow({ openMode });
      const next = getOpenRouterOAuthStatus();
      setStatus(next);
      if (openMode === 'external') {
        setHelperOpen(true);
        setNotice(copy.externalNotice);
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : copy.startErr);
    } finally {
      setBusyAction(null);
    }
  };

  const finishWithValue = async (rawValue: string, source: 'finish' | 'paste') => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setError(copy.emptyInputErr);
      return;
    }
    setError('');
    setNotice('');
    setBusyAction(source);
    try {
      const res = await completeOpenRouterOAuth(trimmed);
      if (res.ok) {
        setCallbackInput('');
        setHelperOpen(false);
        setStatus(getOpenRouterOAuthStatus());
        scheduleAutoEnter(res.syncedModelsCount);
      } else {
        setError(res.error || copy.completeErr);
        setStatus(getOpenRouterOAuthStatus());
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void finishWithValue(callbackInput, 'finish');
  };

  const handlePasteAndComplete = async () => {
    setError('');
    setNotice('');
    try {
      if (!navigator.clipboard?.readText) {
        setError(copy.clipboardUnavailableErr);
        return;
      }
      const clipText = (await navigator.clipboard.readText()).trim();
      if (!clipText) {
        setError(copy.clipboardEmptyErr);
        return;
      }
      setCallbackInput(clipText);
      await finishWithValue(clipText, 'paste');
    } catch {
      setError(copy.clipboardReadErr);
    }
  };

  const handleSkipClick = () => {
    setQuickConnectDismissed(true);
    onSkip();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#0f0f0e]/95 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-connect-title"
      data-testid="quick-connect-gateway"
    >
      <div className="w-full max-w-md min-w-0 rounded-2xl border border-white/10 bg-[#1b1b1a] p-5 text-zinc-100 shadow-2xl sm:p-6">
        {completed ? (
          <div
            className="flex flex-col items-center gap-4 py-6 text-center"
            role="status"
            data-testid="quick-connect-success"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <CheckCircle2 size={28} aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h2
                id="quick-connect-title"
                className="text-xl font-semibold tracking-tight text-zinc-50"
              >
                {copy.successTitle}
              </h2>
              <p className="text-sm text-zinc-300">
                {successModelsCount && successModelsCount > 0
                  ? copy.successModels(successModelsCount)
                  : copy.successFallback}
              </p>
            </div>
            <button
              type="button"
              onClick={onConnected}
              className="mt-1 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#d9941e] px-4 text-sm font-semibold text-[#111110] transition hover:bg-[#e5a22b]"
              style={{ touchAction: 'manipulation' }}
              data-testid="button-quick-connect-enter-chat"
            >
              <span>{copy.enterChatCta}</span>
              <ArrowRight size={16} className="rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src="/icon-192.png?v=5"
                  alt=""
                  width={44}
                  height={44}
                  className="h-11 w-11 shrink-0 rounded-xl border border-white/10 bg-[#141413] object-cover"
                />
                <div className="min-w-0">
                  <h2
                    id="quick-connect-title"
                    className="text-lg font-semibold leading-tight tracking-tight text-zinc-50"
                  >
                    {copy.title}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSkipClick}
                aria-label={copy.closeLabel}
                className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300 transition hover:bg-white/10 hover:text-zinc-100"
                style={{ touchAction: 'manipulation' }}
                data-testid="button-quick-connect-close"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <p className="text-start text-sm leading-relaxed text-zinc-300">
              {copy.subtitle}
            </p>

            {/* Model Families Strip */}
            <div className="rounded-xl border border-white/10 bg-[#141413] p-3.5">
              <div className="mb-2.5 flex items-center gap-2 text-xs font-medium text-zinc-300">
                <ShieldCheck size={14} className="shrink-0 text-[#d9941e]" aria-hidden="true" />
                <span>{copy.unlockLabel}</span>
              </div>
              <div className="flex flex-wrap gap-1.5" dir="ltr">
                {MODEL_FAMILIES.map((family) => (
                  <span
                    key={family}
                    className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-zinc-100"
                  >
                    {family}
                  </span>
                ))}
              </div>
              <p className="mt-2.5 text-start text-[11.5px] leading-relaxed text-zinc-400">
                {copy.honestNote}
              </p>
            </div>

            {notice && (
              <div
                role="status"
                className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-start text-xs leading-relaxed text-emerald-200"
              >
                {notice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-start text-xs leading-relaxed text-red-200"
              >
                {error}
              </div>
            )}

            {/* Primary 1-Tap OpenRouter Action */}
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleStart('same-window')}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#d9941e] px-4 text-sm font-semibold text-[#111110] transition hover:bg-[#e5a22b] disabled:opacity-60"
                style={{ touchAction: 'manipulation' }}
                data-testid="button-quick-connect-openrouter"
              >
                {busyAction === 'start' ? (
                  <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Link2 size={16} aria-hidden="true" />
                )}
                <span>{copy.primaryCta}</span>
              </button>

              <button
                type="button"
                onClick={() => setHelperOpen((open) => !open)}
                className="min-h-10 w-full rounded-lg px-2 text-start text-xs text-zinc-400 underline underline-offset-4 transition hover:text-zinc-200"
                style={{ touchAction: 'manipulation' }}
                data-testid="button-quick-connect-helper-toggle"
              >
                {copy.helperToggle}
              </button>

              {helperOpen && (
                <div
                  className="flex flex-col gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3"
                  data-testid="quick-connect-oauth-helper"
                >
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleStart('external')}
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-3 text-xs font-medium text-zinc-100 transition hover:bg-white/10 disabled:opacity-60"
                      style={{ touchAction: 'manipulation' }}
                      data-testid="button-quick-connect-external"
                    >
                      {busyAction === 'external' ? (
                        <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <ExternalLink size={14} aria-hidden="true" />
                      )}
                      <span>{copy.externalCta}</span>
                    </button>
                    {status.pending && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => {
                          clearPendingOpenRouterOAuth();
                          setHelperOpen(false);
                          setNotice('');
                          setError('');
                        }}
                        className="inline-flex min-h-10 items-center justify-center rounded-lg border border-white/12 bg-transparent px-3 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.06]"
                        style={{ touchAction: 'manipulation' }}
                      >
                        {copy.cancelSession}
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleManualSubmit} className="flex flex-col gap-2">
                    <label
                      htmlFor="quick-connect-callback-input"
                      className="text-start text-xs text-zinc-400"
                    >
                      {copy.callbackLabel}
                    </label>
                    <input
                      id="quick-connect-callback-input"
                      type="text"
                      dir="ltr"
                      autoComplete="off"
                      spellCheck={false}
                      value={callbackInput}
                      onChange={(e) => setCallbackInput(e.currentTarget.value)}
                      placeholder={copy.callbackPlaceholder}
                      className="min-h-10 w-full min-w-0 rounded-lg border border-white/12 bg-[#141413] px-3 text-base text-zinc-100 placeholder:text-zinc-500 focus:border-[#d9941e] focus:outline-none sm:text-sm"
                      data-testid="input-quick-connect-callback"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handlePasteAndComplete()}
                        className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-3 text-xs font-medium text-zinc-100 transition hover:bg-white/10 disabled:opacity-60"
                        style={{ touchAction: 'manipulation' }}
                        data-testid="button-quick-connect-paste-complete"
                      >
                        {busyAction === 'paste' ? (
                          <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <ClipboardPaste size={14} aria-hidden="true" />
                        )}
                        <span>{copy.pasteFinish}</span>
                      </button>
                      <button
                        type="submit"
                        disabled={busyAction !== null || !callbackInput.trim()}
                        className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#d9941e] px-3 text-xs font-semibold text-[#111110] transition hover:bg-[#e5a22b] disabled:opacity-50"
                        style={{ touchAction: 'manipulation' }}
                        data-testid="button-quick-connect-finish"
                      >
                        {busyAction === 'finish' ? (
                          <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 size={14} aria-hidden="true" />
                        )}
                        <span>{copy.finish}</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>

            {/* Secondary Actions */}
            <div className="flex flex-col gap-2 border-t border-white/10 pt-3.5">
              <button
                type="button"
                onClick={onOpenProviderCenter}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
                style={{ touchAction: 'manipulation' }}
                data-testid="button-quick-connect-direct-keys"
              >
                <KeyRound size={15} className="shrink-0 text-zinc-300" aria-hidden="true" />
                <span className="min-w-0 truncate">{copy.directKeysCta}</span>
              </button>
              <button
                type="button"
                onClick={handleSkipClick}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-xl px-3 text-xs font-medium text-zinc-400 transition hover:bg-white/[0.04] hover:text-zinc-200"
                style={{ touchAction: 'manipulation' }}
                data-testid="button-quick-connect-skip"
              >
                {copy.skipCta}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
