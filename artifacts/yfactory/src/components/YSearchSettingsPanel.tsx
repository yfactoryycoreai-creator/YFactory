import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Globe,
  KeyRound,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  ALL_BYOK_SOURCES,
  ALL_FREE_SOURCES,
  clearYSearchByokKey,
  listYSearchByokKeySummaries,
  loadYSearchPreferences,
  runMultiSourceSearch,
  saveYSearchByokKey,
  saveYSearchPreferences,
  YSEARCH_BYOK_META,
  type YSearchByokKeySummary,
  type YSearchByokSourceId,
  type YSearchDefaultMode,
  type YSearchFreeSourceId,
  type YSearchPreferences,
} from '@/lib/ysearch';

export type YSearchSettingsPanelProps = {
  locale: string;
};

const FREE_SOURCE_LABELS: Record<
  YSearchFreeSourceId,
  { ar: string; fr: string; en: string; descAr: string; descFr: string; descEn: string }
> = {
  duckduckgo: {
    ar: 'DuckDuckGo',
    fr: 'DuckDuckGo',
    en: 'DuckDuckGo',
    descAr: 'بحث ويب عام مجاني عبر CapacitorHttp',
    descFr: 'Recherche web générale gratuite via CapacitorHttp',
    descEn: 'Free general web search via CapacitorHttp',
  },
  wikipedia: {
    ar: 'ويكيبيديا (AR/EN)',
    fr: 'Wikipédia (AR/EN)',
    en: 'Wikipedia (AR/EN)',
    descAr: 'ملخصات موثوقة بالعربية أو الإنجليزية تلقائياً',
    descFr: 'Résumés automatiques en arabe ou en anglais',
    descEn: 'Auto Arabic or English summaries via Wikimedia API',
  },
  github: {
    ar: 'GitHub',
    fr: 'GitHub',
    en: 'GitHub',
    descAr: 'مستودعات ومكتبات برمجية للاستعلامات التقنية',
    descFr: 'Dépôts et bibliothèques pour les requêtes techniques',
    descEn: 'Repositories and libraries for coding queries',
  },
  arxiv: {
    ar: 'arXiv',
    fr: 'arXiv',
    en: 'arXiv',
    descAr: 'أوراق علمية وأبحاث أكاديمية',
    descFr: 'Articles scientifiques et recherche académique',
    descEn: 'Scientific papers and academic research',
  },
};

export function YSearchSettingsPanel({ locale }: YSearchSettingsPanelProps) {
  const isAr = locale.toLowerCase().startsWith('ar');
  const isFr = locale.toLowerCase().startsWith('fr');
  const tr = (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en);

  const [prefs, setPrefs] = useState<YSearchPreferences>(loadYSearchPreferences);
  const [keySummaries, setKeySummaries] = useState<YSearchByokKeySummary[]>([]);
  const [draftKeys, setDraftKeys] = useState<Partial<Record<YSearchByokSourceId, string>>>({});
  const [busySource, setBusySource] = useState<YSearchByokSourceId | null>(null);
  const [keyFeedback, setKeyFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const refreshKeys = useCallback(async () => {
    const list = await listYSearchByokKeySummaries();
    setKeySummaries(list);
  }, []);

  useEffect(() => {
    void refreshKeys();
  }, [refreshKeys]);

  const updatePrefs = (next: YSearchPreferences) => {
    const saved = saveYSearchPreferences(next);
    setPrefs(saved);
  };

  const handleModeChange = (defaultMode: YSearchDefaultMode) => {
    updatePrefs({ ...prefs, defaultMode });
  };

  const handleToggleFreeSource = (sourceId: YSearchFreeSourceId) => {
    const has = prefs.enabledFreeSources.includes(sourceId);
    const nextSources = has
      ? prefs.enabledFreeSources.filter((s) => s !== sourceId)
      : [...prefs.enabledFreeSources, sourceId];
    updatePrefs({ ...prefs, enabledFreeSources: nextSources });
  };

  const handleSaveKey = async (source: YSearchByokSourceId) => {
    const value = (draftKeys[source] ?? '').trim();
    if (!value) return;
    setBusySource(source);
    setKeyFeedback(null);
    try {
      const saved = await saveYSearchByokKey(source, value);
      setDraftKeys((prev) => ({ ...prev, [source]: '' }));
      await refreshKeys();
      setKeyFeedback({
        ok: true,
        text: tr(
          `تم حفظ مفتاح ${YSEARCH_BYOK_META[source].label} مشفّراً (${saved.maskedValue}).`,
          `Clé ${YSEARCH_BYOK_META[source].label} enregistrée et chiffrée (${saved.maskedValue}).`,
          `Saved ${YSEARCH_BYOK_META[source].label} key encrypted (${saved.maskedValue}).`,
        ),
      });
    } catch (err) {
      setKeyFeedback({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : tr(
                'تعذّر حفظ المفتاح. تأكد من تسجيل الدخول وفك قفل الخزنة.',
                'Impossible d’enregistrer la clé. Vérifiez la connexion au coffre.',
                'Could not save key. Make sure you are signed in and vault is unlocked.',
              ),
      });
    } finally {
      setBusySource(null);
    }
  };

  const handleClearKey = async (source: YSearchByokSourceId) => {
    setBusySource(source);
    setKeyFeedback(null);
    try {
      await clearYSearchByokKey(source);
      await refreshKeys();
      setKeyFeedback({
        ok: true,
        text: tr(
          `تم حذف مفتاح ${YSEARCH_BYOK_META[source].label}.`,
          `Clé ${YSEARCH_BYOK_META[source].label} supprimée.`,
          `Cleared ${YSEARCH_BYOK_META[source].label} key.`,
        ),
      });
    } catch (err) {
      setKeyFeedback({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : tr('تعذّر حذف المفتاح.', 'Impossible de supprimer la clé.', 'Could not clear key.'),
      });
    } finally {
      setBusySource(null);
    }
  };

  const handleTestSearch = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await runMultiSourceSearch('Capacitor WebView documentation', {
        mode: prefs.defaultMode === 'deep' ? 'web' : prefs.defaultMode,
        maxResults: 4,
        enabledFreeSources: prefs.enabledFreeSources,
      });
      const okSources = res.diagnostics.filter((d) => d.ok);
      if (res.results.length > 0) {
        setTestResult({
          ok: true,
          text: tr(
            `نجح الاختبار: ${res.results.length} نتيجة من ${okSources.length}/${res.diagnostics.length} مصادر خلال ${res.totalLatencyMs}ms.`,
            `Test réussi : ${res.results.length} résultat(s) depuis ${okSources.length}/${res.diagnostics.length} sources en ${res.totalLatencyMs}ms.`,
            `Test passed: ${res.results.length} result(s) from ${okSources.length}/${res.diagnostics.length} sources in ${res.totalLatencyMs}ms.`,
          ),
        });
      } else {
        setTestResult({
          ok: false,
          text: tr(
            `لم تُرجَع نتائج (${res.totalLatencyMs}ms). على المتصفح قد تمنع سياسة CORS بعض المصادر؛ على Android يعمل بالكامل.`,
            `Aucun résultat (${res.totalLatencyMs}ms). Le navigateur peut bloquer certaines sources (CORS) ; fonctionne pleinement sur Android.`,
            `No results returned (${res.totalLatencyMs}ms). Web preview may hit CORS on some sources; full access works natively on Android.`,
          ),
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : tr('فشل اختبار البحث.', 'Échec du test de recherche.', 'Search test failed.'),
      });
    } finally {
      setTesting(false);
    }
  };

  const modeOptions: ReadonlyArray<{ id: YSearchDefaultMode; ar: string; fr: string; en: string }> = [
    { id: 'auto', ar: 'تلقائي', fr: 'Auto', en: 'Auto' },
    { id: 'web', ar: 'ويب', fr: 'Web', en: 'Web' },
    { id: 'deep', ar: 'عميق', fr: 'Approfondi', en: 'Deep' },
  ];

  return (
    <section
      className="yf-stg-card"
      aria-labelledby="ysearch-settings-title"
      data-testid="section-ysearch-settings"
      style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}
    >
      <div className="yf-stg-card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <Globe size={18} aria-hidden="true" />
          <strong id="ysearch-settings-title">
            {tr('YSearch — البحث العميق', 'YSearch — Recherche Web', 'YSearch — Web Research')}
          </strong>
        </div>
        <button
          type="button"
          className="yf-vault-icon-btn"
          onClick={() => void handleTestSearch()}
          disabled={testing}
          style={{
            minHeight: 40,
            padding: '0 12px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 13,
            touchAction: 'manipulation',
            width: 'auto',
          }}
          data-testid="button-test-ysearch"
        >
          <RefreshCw size={14} className={testing ? 'loading-spinner' : ''} aria-hidden="true" />
          <span>{tr('اختبار YSearch', 'Tester YSearch', 'Test YSearch')}</span>
        </button>
      </div>

      <p className="yf-vault-note" style={{ margin: 0, textAlign: 'start' }}>
        {tr(
          'محرك بحث متعدد المصادر يعمل 100٪ على جهازك بدون خادم وسيط، مع قراءة الصفحات النظيفة عبر Readability.',
          'Moteur multi-sources 100 % côté client sans serveur proxy, avec lecture propre via Readability.',
          '100% client-side multi-source search with zero server proxy and Readability page extraction.',
        )}
      </p>

      {testResult && (
        <div
          role="status"
          data-testid="ysearch-test-result"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 10,
            fontSize: 12.5,
            border: testResult.ok
              ? '1px solid rgba(34, 197, 94, 0.35)'
              : '1px solid rgba(245, 158, 11, 0.35)',
            background: testResult.ok
              ? 'rgba(34, 197, 94, 0.08)'
              : 'rgba(245, 158, 11, 0.08)',
            wordBreak: 'break-word',
          }}
        >
          {testResult.ok && <CheckCircle2 size={15} aria-hidden="true" />}
          <span>{testResult.text}</span>
        </div>
      )}

      {/* Default mode selector */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, textAlign: 'start' }}>
          {tr('الوضع الافتراضي', 'Mode par défaut', 'Default Mode')}
        </span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {modeOptions.map((opt) => {
            const active = prefs.defaultMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleModeChange(opt.id)}
                aria-pressed={active}
                data-testid={`button-ysearch-mode-${opt.id}`}
                style={{
                  minHeight: 40,
                  minWidth: 72,
                  padding: '0 14px',
                  borderRadius: 999,
                  border: active
                    ? '1px solid rgba(212, 175, 55, 0.7)'
                    : '1px solid rgba(255, 255, 255, 0.14)',
                  background: active ? 'rgba(212, 175, 55, 0.16)' : 'rgba(255, 255, 255, 0.04)',
                  color: 'inherit',
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  touchAction: 'manipulation',
                }}
              >
                {tr(opt.ar, opt.fr, opt.en)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Free built-in sources */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 600, textAlign: 'start' }}>
          {tr('المصادر المجانية المدمجة', 'Sources gratuites intégrées', 'Free Built-In Sources')}
        </span>
        {ALL_FREE_SOURCES.map((sourceId) => {
          const info = FREE_SOURCE_LABELS[sourceId];
          const enabled = prefs.enabledFreeSources.includes(sourceId);
          return (
            <div
              key={sourceId}
              className="settings-preference-row"
              style={{ minHeight: 48, padding: '8px 0' }}
            >
              <div className="settings-preference-copy" style={{ minWidth: 0 }}>
                <span className="settings-secrets-link-copy" style={{ minWidth: 0 }}>
                  <strong>{tr(info.ar, info.fr, info.en)}</strong>
                  <small>{tr(info.descAr, info.descFr, info.descEn)}</small>
                </span>
              </div>
              <div className="settings-preference-state">
                <button
                  type="button"
                  className={enabled ? 'settings-switch is-on' : 'settings-switch'}
                  role="switch"
                  aria-checked={enabled}
                  aria-label={tr(info.ar, info.fr, info.en)}
                  onClick={() => handleToggleFreeSource(sourceId)}
                  data-testid={`toggle-ysearch-source-${sourceId}`}
                >
                  <span />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Optional BYOK Pro Search Keys */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <KeyRound size={15} aria-hidden="true" />
          <span style={{ fontSize: 13, fontWeight: 600, textAlign: 'start' }}>
            {tr(
              'مفاتيح البحث الاحترافية (اختياري — E2EE Vault)',
              'Clés de recherche Pro (optionnel — coffre E2EE)',
              'Optional BYOK Search Keys (E2EE Vault)',
            )}
          </span>
        </div>
        <p className="yf-vault-note" style={{ margin: 0, textAlign: 'start' }}>
          {tr(
            'تُحفَظ مشفّرةً بالكامل داخل خزنتك (AES-256-GCM) وتُمنَح أولوية تلقائية عند توفرها.',
            'Chiffrées localement dans votre coffre E2EE et priorisées automatiquement.',
            'Encrypted in your E2EE vault and automatically prioritized when configured.',
          )}
        </p>

        {keyFeedback && (
          <div
            role="status"
            style={{
              fontSize: 12.5,
              padding: '8px 10px',
              borderRadius: 8,
              border: keyFeedback.ok
                ? '1px solid rgba(34, 197, 94, 0.35)'
                : '1px solid rgba(239, 68, 68, 0.35)',
              background: keyFeedback.ok
                ? 'rgba(34, 197, 94, 0.08)'
                : 'rgba(239, 68, 68, 0.08)',
              wordBreak: 'break-word',
            }}
          >
            {keyFeedback.text}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {ALL_BYOK_SOURCES.map((sourceId) => {
            const meta = YSEARCH_BYOK_META[sourceId];
            const summary = keySummaries.find((s) => s.source === sourceId);
            const busy = busySource === sourceId;
            return (
              <div
                key={sourceId}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  padding: '10px',
                  borderRadius: 10,
                  border: '1px solid rgba(255, 255, 255, 0.09)',
                  background: 'rgba(255, 255, 255, 0.02)',
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <strong style={{ fontSize: 13 }}>{meta.label}</strong>
                  {summary?.configured && summary.maskedValue && (
                    <span
                      dir="ltr"
                      style={{
                        fontSize: 12,
                        opacity: 0.78,
                        fontFamily: 'monospace',
                      }}
                    >
                      {summary.maskedValue}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                  <input
                    type="password"
                    autoComplete="off"
                    dir="ltr"
                    value={draftKeys[sourceId] ?? ''}
                    onChange={(e) =>
                      setDraftKeys((prev) => ({ ...prev, [sourceId]: e.target.value }))
                    }
                    placeholder={
                      summary?.configured
                        ? tr('أدخل مفتاحاً جديداً للاستبدال', 'Nouvelle clé pour remplacer', 'Enter new key to replace')
                        : meta.placeholder
                    }
                    aria-label={`${meta.label} API key`}
                    data-testid={`input-ysearch-key-${sourceId}`}
                    style={{
                      flex: '1 1 180px',
                      minWidth: 0,
                      minHeight: 40,
                      fontSize: 16,
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      background: 'rgba(0, 0, 0, 0.25)',
                      color: 'inherit',
                      textAlign: 'start',
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy || !(draftKeys[sourceId] ?? '').trim()}
                    onClick={() => void handleSaveKey(sourceId)}
                    data-testid={`button-save-ysearch-key-${sourceId}`}
                    style={{
                      minHeight: 40,
                      padding: '0 14px',
                      borderRadius: 8,
                      border: '1px solid rgba(212, 175, 55, 0.5)',
                      background: 'rgba(212, 175, 55, 0.14)',
                      color: 'inherit',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                      touchAction: 'manipulation',
                      opacity: busy || !(draftKeys[sourceId] ?? '').trim() ? 0.5 : 1,
                    }}
                  >
                    {tr('حفظ', 'Enregistrer', 'Save')}
                  </button>
                  {summary?.configured && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleClearKey(sourceId)}
                      aria-label={tr(`حذف مفتاح ${meta.label}`, `Supprimer ${meta.label}`, `Clear ${meta.label} key`)}
                      data-testid={`button-clear-ysearch-key-${sourceId}`}
                      style={{
                        minHeight: 40,
                        minWidth: 40,
                        padding: '0 10px',
                        borderRadius: 8,
                        border: '1px solid rgba(239, 68, 68, 0.4)',
                        background: 'rgba(239, 68, 68, 0.1)',
                        color: 'inherit',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        touchAction: 'manipulation',
                      }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
