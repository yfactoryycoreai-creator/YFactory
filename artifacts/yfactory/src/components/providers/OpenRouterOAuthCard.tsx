import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Link2,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import {
  clearPendingOpenRouterOAuth,
  completeOpenRouterOAuth,
  disconnectOpenRouterOAuth,
  getOpenRouterOAuthStatus,
  OPENROUTER_OAUTH_UPDATED_EVENT,
  startOpenRouterOAuthFlow,
  type OpenRouterOAuthStatus,
} from '@/lib/providers/openrouterOAuth';
import { getCachedDiscoveredModels } from '@/lib/providers/modelDiscovery';

type OpenRouterOAuthCardProps = {
  locale: string;
  onSyncModels: () => Promise<void>;
  syncingModels?: boolean;
  onConnectedChange?: (connected: boolean) => void;
};

export function OpenRouterOAuthCard({
  locale,
  onSyncModels,
  syncingModels = false,
  onConnectedChange,
}: OpenRouterOAuthCardProps) {
  const isAr = locale.startsWith('ar');
  const [status, setStatus] = useState<OpenRouterOAuthStatus>(() =>
    getOpenRouterOAuthStatus(),
  );
  const [helperOpen, setHelperOpen] = useState<boolean>(() =>
    getOpenRouterOAuthStatus().pending,
  );
  const [callbackInput, setCallbackInput] = useState('');
  const [busyAction, setBusyAction] = useState<
    'start' | 'external' | 'finish' | 'paste' | 'disconnect' | null
  >(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const syncedCount = getCachedDiscoveredModels('openrouter').length;

  const refreshStatus = useCallback(() => {
    const next = getOpenRouterOAuthStatus();
    setStatus(next);
    if (next.pending) {
      setHelperOpen(true);
    }
    onConnectedChange?.(next.connected);
  }, [onConnectedChange]);

  useEffect(() => {
    const onUpdated = () => refreshStatus();
    window.addEventListener(OPENROUTER_OAUTH_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener(OPENROUTER_OAUTH_UPDATED_EVENT, onUpdated);
    };
  }, [refreshStatus]);

  const handleStart = async (openMode: 'same-window' | 'external') => {
    setError('');
    setNotice('');
    setBusyAction(openMode === 'external' ? 'external' : 'start');
    try {
      await startOpenRouterOAuthFlow({ openMode });
      refreshStatus();
      if (openMode === 'external') {
        setHelperOpen(true);
        setNotice(
          isAr
            ? 'تم فتح OpenRouter في المتصفح. بعد الموافقة انسخ الرابط أو الكود وألصقه بالأسفل لإكمال الربط.'
            : 'Opened OpenRouter in your browser. After approving, copy the redirect URL or code and paste it below to finish.',
        );
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : isAr
            ? 'تعذّر بدء الاتصال بـ OpenRouter.'
            : 'Could not start OpenRouter sign-in.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const finishWithValue = async (rawValue: string, source: 'finish' | 'paste') => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setError(
        isAr
          ? 'ألصق رابط العودة الكامل أو قيمة الكود أولاً.'
          : 'Paste the full callback URL or authorization code first.',
      );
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
        refreshStatus();
        setNotice(
          isAr
            ? res.syncedModelsCount
              ? `تم ربط حساب OpenRouter · تمت مزامنة ${res.syncedModelsCount} نموذج.`
              : 'تم ربط حساب OpenRouter بنجاح.'
            : res.syncedModelsCount
              ? `OpenRouter account connected · ${res.syncedModelsCount} models synced.`
              : 'OpenRouter account connected successfully.',
        );
      } else {
        setError(
          res.error ||
            (isAr
              ? 'تعذّر إكمال الربط مع OpenRouter.'
              : 'Could not complete OpenRouter connection.'),
        );
        refreshStatus();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void finishWithValue(callbackInput, 'finish');
  };

  const handlePasteAndFinish = async () => {
    setError('');
    setNotice('');
    try {
      if (!navigator.clipboard?.readText) {
        setError(
          isAr
            ? 'الحافظة غير متاحة هنا. الصق الرابط يدوياً في الحقل.'
            : 'Clipboard access is unavailable. Paste the URL or code into the field below.',
        );
        return;
      }
      const clipText = (await navigator.clipboard.readText()).trim();
      if (!clipText) {
        setError(
          isAr
            ? 'الحافظة فارغة. انسخ رابط العودة أو الكود أولاً.'
            : 'Clipboard is empty. Copy the callback URL or code first.',
        );
        return;
      }
      setCallbackInput(clipText);
      await finishWithValue(clipText, 'paste');
    } catch {
      setError(
        isAr
          ? 'تعذّرت قراءة الحافظة تلقائياً. الصق الرابط يدوياً في الحقل.'
          : 'Could not read clipboard automatically. Paste the URL or code manually below.',
      );
    }
  };

  const handleDisconnect = async () => {
    setError('');
    setNotice('');
    setBusyAction('disconnect');
    try {
      await disconnectOpenRouterOAuth();
      setCallbackInput('');
      setHelperOpen(false);
      refreshStatus();
      setNotice(
        isAr
          ? 'تم فصل حساب OpenRouter وحذف المفتاح من الخزنة.'
          : 'OpenRouter account disconnected and key removed from vault.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="pc-panel"
      data-testid="openrouter-oauth-card"
      style={{
        borderColor: status.connected
          ? 'rgba(34, 197, 94, 0.35)'
          : 'rgba(212, 175, 55, 0.25)',
      }}
    >
      <div className="pc-panel-head" style={{ alignItems: 'flex-start', gap: 10 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Link2 size={15} aria-hidden="true" />
            <span>
              {isAr
                ? 'ربط الحساب السريع (اختياري)'
                : 'Quick Account Connect (Optional)'}
            </span>
          </h2>
          <small style={{ display: 'block', marginTop: 4, lineHeight: 1.45 }}>
            {status.connected
              ? isAr
                ? 'يعمل عبر حسابك الشخصي على OpenRouter بمفتاح مشفر داخل خزنتك (بما في ذلك نماذج :free).'
                : 'Using your own OpenRouter account with an encrypted vault key (including :free models).'
              : isAr
                ? 'اربط حسابك في OpenRouter بضغطة واحدة دون نسخ مفاتيح API يدوياً. يستخدم حصتك الخاصة بما فيها النماذج المجانية.'
                : 'Connect your OpenRouter account in 1 tap without copying API keys. Uses your own quota, including :free models.'}
          </small>
        </div>
        {status.connected && (
          <span className="pc-status-badge is-connected" style={{ flexShrink: 0 }}>
            <ShieldCheck size={12} aria-hidden="true" />
            <span>
              {isAr ? 'متصل عبر حساب OpenRouter' : 'Connected via OpenRouter Account'}
            </span>
          </span>
        )}
      </div>

      {notice && (
        <div className="pc-banner-ok" role="status">
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="pc-banner-err" role="alert">
          <span>{error}</span>
        </div>
      )}

      {status.connected ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span
            style={{
              fontSize: 12.5,
              color: 'var(--app-secondary)',
            }}
          >
            {isAr
              ? `${syncedCount} نموذج متزامن`
              : `${syncedCount} synced model${syncedCount === 1 ? '' : 's'}`}
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="pc-btn"
              style={{ minHeight: 40, touchAction: 'manipulation' }}
              disabled={syncingModels || busyAction !== null}
              onClick={() => void onSyncModels()}
              data-testid="button-openrouter-oauth-sync"
            >
              {syncingModels ? (
                <LoaderCircle size={14} className="loading-spinner" />
              ) : (
                <RefreshCw size={14} />
              )}
              <span>{isAr ? 'مزامنة النماذج' : 'Sync Models'}</span>
            </button>
            <button
              type="button"
              className="pc-btn is-danger"
              style={{ minHeight: 40, touchAction: 'manipulation' }}
              disabled={busyAction !== null}
              onClick={() => void handleDisconnect()}
              data-testid="button-openrouter-oauth-disconnect"
            >
              {busyAction === 'disconnect' ? (
                <LoaderCircle size={14} className="loading-spinner" />
              ) : (
                <Unlink size={14} />
              )}
              <span>{isAr ? 'فصل الحساب' : 'Disconnect'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            className="pc-btn is-primary"
            style={{
              width: '100%',
              minHeight: 42,
              justifyContent: 'center',
              touchAction: 'manipulation',
            }}
            disabled={busyAction !== null}
            onClick={() => void handleStart('same-window')}
            data-testid="button-openrouter-oauth-connect"
          >
            {busyAction === 'start' ? (
              <LoaderCircle size={15} className="loading-spinner" />
            ) : (
              <Link2 size={15} aria-hidden="true" />
            )}
            <span>
              {isAr
                ? 'ربط حساب OpenRouter (تسجيل بنقرة واحدة)'
                : 'Connect OpenRouter Account (1-Tap OAuth)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setHelperOpen((v) => !v)}
            data-testid="button-openrouter-oauth-helper-toggle"
            style={{
              background: 'transparent',
              border: 'none',
              padding: '4px 0',
              fontSize: 12.5,
              color: 'var(--app-secondary)',
              textDecoration: 'underline',
              textAlign: 'start',
              cursor: 'pointer',
              minHeight: 32,
              touchAction: 'manipulation',
            }}
          >
            {isAr
              ? 'الفتح في المتصفح / لصق رابط العودة'
              : 'Open in Browser / Paste Callback'}
          </button>

          {helperOpen && (
            <div
              data-testid="openrouter-oauth-helper"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: 12,
                borderRadius: 10,
                border: '1px solid var(--app-border, rgba(255,255,255,0.1))',
                background: 'rgba(255, 255, 255, 0.03)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <button
                  type="button"
                  className="pc-btn"
                  style={{ minHeight: 40, touchAction: 'manipulation' }}
                  disabled={busyAction !== null}
                  onClick={() => void handleStart('external')}
                  data-testid="button-openrouter-oauth-external"
                >
                  {busyAction === 'external' ? (
                    <LoaderCircle size={14} className="loading-spinner" />
                  ) : (
                    <ExternalLink size={14} aria-hidden="true" />
                  )}
                  <span>
                    {isAr
                      ? 'فتح في متصفح خارجي (Google Sign-In)'
                      : 'Open in External Browser'}
                  </span>
                </button>
                {status.pending && (
                  <button
                    type="button"
                    className="pc-btn"
                    style={{ minHeight: 40, touchAction: 'manipulation' }}
                    disabled={busyAction !== null}
                    onClick={() => {
                      clearPendingOpenRouterOAuth();
                      setHelperOpen(false);
                      setNotice('');
                      setError('');
                    }}
                  >
                    {isAr ? 'إلغاء الجلسة' : 'Cancel Session'}
                  </button>
                )}
              </div>

              <form
                onSubmit={handleManualSubmit}
                style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <label
                  htmlFor="openrouter-oauth-callback-input"
                  style={{ fontSize: 12, color: 'var(--app-secondary)' }}
                >
                  {isAr ? 'إكمال الربط' : 'Complete Connection'}
                </label>
                <input
                  id="openrouter-oauth-callback-input"
                  className="pc-input"
                  type="text"
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  style={{ minHeight: 40, fontSize: 16 }}
                  placeholder={
                    isAr
                      ? 'ألصق رابط العودة (?code=...) أو الكود'
                      : 'Paste callback URL (?code=...) or code'
                  }
                  value={callbackInput}
                  onChange={(e) => setCallbackInput(e.currentTarget.value)}
                  data-testid="input-openrouter-oauth-callback"
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="pc-btn"
                    style={{ minHeight: 40, flex: '1 1 140px', touchAction: 'manipulation' }}
                    disabled={busyAction !== null}
                    onClick={() => void handlePasteAndFinish()}
                    data-testid="button-openrouter-oauth-paste-finish"
                  >
                    {busyAction === 'paste' ? (
                      <LoaderCircle size={14} className="loading-spinner" />
                    ) : (
                      <ClipboardPaste size={14} aria-hidden="true" />
                    )}
                    <span>{isAr ? 'لصق وإكمال' : 'Paste & Finish'}</span>
                  </button>
                  <button
                    type="submit"
                    className="pc-btn is-primary"
                    style={{ minHeight: 40, flex: '1 1 120px', touchAction: 'manipulation' }}
                    disabled={busyAction !== null || !callbackInput.trim()}
                    data-testid="button-openrouter-oauth-finish"
                  >
                    {busyAction === 'finish' ? (
                      <LoaderCircle size={14} className="loading-spinner" />
                    ) : (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    )}
                    <span>{isAr ? 'إكمال الربط' : 'Finish'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
