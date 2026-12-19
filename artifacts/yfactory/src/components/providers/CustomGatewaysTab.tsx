import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  addCustomGatewayModel,
  CUSTOM_GATEWAYS_UPDATED_EVENT,
  deleteCustomGateway,
  listCustomGateways,
  removeCustomGatewayModel,
  saveCustomGateway,
  toCustomGatewayProviderId,
  validateCustomGatewayUrl,
  type CustomGatewayConfig,
  type CustomGatewayProtocol,
} from '@/lib/providers/customGateways';
import {
  getCachedDiscoveredModels,
  MODELS_DISCOVERY_UPDATED_EVENT,
  syncProviderModels,
} from '@/lib/providers/modelDiscovery';
import { getDefaultBrowserKeySecret } from '@/lib/e2eeBrowserVault';
import { BrokenRingLoader } from '@/components/ui/ActivityLoaders';
import { useBackEntry } from '@/hooks/use-back-entry';
import { BACK_PRIORITY } from '@/lib/platform/backStack';

type CustomGatewaysTabProps = {
  locale: string;
};

type HeaderRow = { key: string; value: string };

function getCopy(locale: string) {
  const lower = locale.toLowerCase();
  if (lower.startsWith('ar')) {
    return {
      title: 'بوابات الطرف الثالث / الروابط المخصصة',
      subtitle:
        'أضف أي مزود متوافق مع OpenAI أو Anthropic أو Gemini (تُحفظ المفاتيح والترويسات السرية مشفرة داخل الخزنة).',
      addBtn: '+ إضافة مزود مخصص',
      empty: 'لا توجد بوابات مخصصة بعد. أضف رابط HTTPS للبدء.',
      nameLabel: 'الاسم',
      namePh: 'مثال: FreeModel Aggregator',
      baseUrlLabel: 'رابط API الأساسي (HTTPS)',
      baseUrlPh: 'https://api.example.com/v1',
      protocolLabel: 'البروتوكول',
      apiKeyLabel: 'مفتاح API (مشفّر في الخزنة)',
      apiKeyPh: 'الصق مفتاح API هنا...',
      apiKeyKeepHint: 'اتركه فارغاً للاحتفاظ بالمفتاح المشفر الحالي.',
      headersLabel: 'ترويسات مخصصة اختيارية (مشفّرة)',
      addHeader: 'إضافة ترويسة',
      headerNamePh: 'الاسم (مثال: X-Title)',
      headerValPh: 'القيمة',
      testSyncBtn: 'اختبار ومزامنة النماذج',
      testingBtn: 'جارٍ الاختبار...',
      saveBtn: 'حفظ البوابة',
      savingBtn: 'جارٍ الحفظ...',
      cancelBtn: 'إلغاء',
      editBtn: 'تعديل',
      delBtn: 'حذف',
      syncBtn: 'مزامنة النماذج',
      syncingBtn: 'جارٍ المزامنة...',
      enabled: 'مفعّل',
      disabled: 'معطّل',
      modelsBadge: (n: number) => `${n} نموذج`,
      addModelPh: 'أضف Model ID يدوياً...',
      addModelBtn: 'إضافة',
      delConfirm: 'هل تريد حذف هذه البوابة ومفاتيحها المشفرة؟',
      nameRequired: 'اسم البوابة مطلوب.',
      syncOk: (n: number) => `تمت مزامنة ${n} نموذجاً بنجاح.`,
      syncErrFallback: 'تعذر جلب قائمة النماذج. يمكنك إضافة Model ID يدوياً.',
      savedOk: 'تم حفظ البوابة بنجاح.',
      formNewTitle: 'إضافة بوابة مخصصة جديدة',
      formEditTitle: 'تعديل البوابة المخصصة',
      showKey: 'إظهار المفتاح',
      hideKey: 'إخفاء المفتاح',
    };
  }
  if (lower.startsWith('fr')) {
    return {
      title: 'Passerelles tierces / URL personnalisées',
      subtitle:
        'Connectez tout fournisseur compatible OpenAI, Anthropic ou Gemini (clés et en-têtes chiffrés dans le coffre).',
      addBtn: '+ Ajouter une passerelle',
      empty: 'Aucune passerelle personnalisée. Ajoutez une URL HTTPS pour commencer.',
      nameLabel: 'Nom',
      namePh: 'ex. FreeModel Aggregator',
      baseUrlLabel: 'URL de base API (HTTPS)',
      baseUrlPh: 'https://api.example.com/v1',
      protocolLabel: 'Protocole',
      apiKeyLabel: 'Clé API (chiffrée dans le coffre)',
      apiKeyPh: 'Collez votre clé API…',
      apiKeyKeepHint: 'Laissez vide pour conserver la clé chiffrée actuelle.',
      headersLabel: 'En-têtes personnalisés optionnels (chiffrés)',
      addHeader: 'Ajouter un en-tête',
      headerNamePh: 'Nom (ex. X-Title)',
      headerValPh: 'Valeur',
      testSyncBtn: 'Tester et synchroniser',
      testingBtn: 'Test en cours…',
      saveBtn: 'Enregistrer',
      savingBtn: 'Enregistrement…',
      cancelBtn: 'Annuler',
      editBtn: 'Modifier',
      delBtn: 'Supprimer',
      syncBtn: 'Synchroniser',
      syncingBtn: 'Sync…',
      enabled: 'Actif',
      disabled: 'Désactivé',
      modelsBadge: (n: number) => `${n} modèles`,
      addModelPh: 'Ajouter un Model ID…',
      addModelBtn: 'Ajouter',
      delConfirm: 'Supprimer cette passerelle et sa clé chiffrée ?',
      nameRequired: 'Le nom est requis.',
      syncOk: (n: number) => `${n} modèle(s) synchronisé(s).`,
      syncErrFallback: 'Impossible de charger /models. Ajoutez un Model ID manuellement.',
      savedOk: 'Passerelle enregistrée.',
      formNewTitle: 'Nouvelle passerelle personnalisée',
      formEditTitle: 'Modifier la passerelle',
      showKey: 'Afficher la clé',
      hideKey: 'Masquer la clé',
    };
  }
  return {
    title: 'Third-Party / Custom URL Gateways',
    subtitle:
      'Connect any OpenAI-, Anthropic-, or Gemini-compatible endpoint. Keys and custom headers are encrypted inside your Vault.',
    addBtn: '+ Add Custom Provider',
    empty: 'No custom gateways yet. Add an HTTPS endpoint to get started.',
    nameLabel: 'Name',
    namePh: 'e.g. FreeModel Aggregator',
    baseUrlLabel: 'Base URL (HTTPS)',
    baseUrlPh: 'https://api.example.com/v1',
    protocolLabel: 'Protocol',
    apiKeyLabel: 'API Key (encrypted in Vault)',
    apiKeyPh: 'Paste API key…',
    apiKeyKeepHint: 'Leave blank to keep the currently saved encrypted key.',
    headersLabel: 'Optional Custom Headers (encrypted)',
    addHeader: 'Add Header',
    headerNamePh: 'Header name (e.g. X-Title)',
    headerValPh: 'Value',
    testSyncBtn: 'Test & Sync Models',
    testingBtn: 'Testing…',
    saveBtn: 'Save Gateway',
    savingBtn: 'Saving…',
    cancelBtn: 'Cancel',
    editBtn: 'Edit',
    delBtn: 'Delete',
    syncBtn: 'Sync Models',
    syncingBtn: 'Syncing…',
    enabled: 'Enabled',
    disabled: 'Disabled',
    modelsBadge: (n: number) => `${n} models`,
    addModelPh: 'Add manual Model ID…',
    addModelBtn: 'Add',
    delConfirm: 'Delete this custom gateway and its encrypted Vault key?',
    nameRequired: 'Gateway name is required.',
    syncOk: (n: number) => `Synced ${n} model(s).`,
    syncErrFallback: 'Could not load /models. You can add Model IDs manually.',
    savedOk: 'Custom gateway saved.',
    formNewTitle: 'Add Custom Gateway',
    formEditTitle: 'Edit Custom Gateway',
    showKey: 'Show API key',
    hideKey: 'Hide API key',
  };
}

function protocolLabel(protocol: CustomGatewayProtocol): string {
  if (protocol === 'anthropic') return 'Anthropic';
  if (protocol === 'gemini') return 'Gemini';
  return 'OpenAI';
}

export function CustomGatewaysTab({ locale }: CustomGatewaysTabProps) {
  const ui = getCopy(locale);
  const isRtl = locale.toLowerCase().startsWith('ar');

  const [gateways, setGateways] = useState<CustomGatewayConfig[]>([]);
  const [, setDiscoveryTick] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  useBackEntry(formOpen, () => setFormOpen(false), {
    priority: BACK_PRIORITY.sheet,
    kind: 'sheet',
    id: 'custom-gateway-form-sheet',
  });
  useEffect(() => {
    if (!formOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevDocOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevDocOverflow;
    };
  }, [formOpen]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [protocol, setProtocol] = useState<CustomGatewayProtocol>('openai');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [headerRows, setHeaderRows] = useState<HeaderRow[]>([]);
  const [headersExpanded, setHeadersExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingForm, setTestingForm] = useState(false);
  const [formFeedback, setFormFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [gwFeedback, setGwFeedback] = useState<Record<string, { kind: 'ok' | 'err'; text: string }>>({});
  const [manualInputs, setManualInputs] = useState<Record<string, string>>({});

  const refresh = useCallback(() => {
    setGateways(listCustomGateways());
  }, []);

  useEffect(() => {
    refresh();
    const onGw = () => refresh();
    const onDisc = () => setDiscoveryTick((t) => t + 1);
    window.addEventListener(CUSTOM_GATEWAYS_UPDATED_EVENT, onGw);
    window.addEventListener(MODELS_DISCOVERY_UPDATED_EVENT, onDisc);
    return () => {
      window.removeEventListener(CUSTOM_GATEWAYS_UPDATED_EVENT, onGw);
      window.removeEventListener(MODELS_DISCOVERY_UPDATED_EVENT, onDisc);
    };
  }, [refresh]);

  const urlValidation = baseUrl.trim() ? validateCustomGatewayUrl(baseUrl) : null;

  const openNewForm = () => {
    setEditingId(null);
    setName('');
    setBaseUrl('');
    setProtocol('openai');
    setApiKey('');
    setShowApiKey(false);
    setHeaderRows([]);
    setHeadersExpanded(false);
    setFormFeedback(null);
    setFormOpen(true);
  };

  const openEditForm = (gw: CustomGatewayConfig) => {
    setEditingId(gw.id);
    setName(gw.name);
    setBaseUrl(gw.baseUrl);
    setProtocol(gw.protocol);
    setApiKey('');
    setShowApiKey(false);
    const existingHeaders = (gw.headerNames ?? []).map((k) => ({ key: k, value: '' }));
    setHeaderRows(existingHeaders);
    setHeadersExpanded(existingHeaders.length > 0);
    setFormFeedback(null);
    setFormOpen(true);
  };

  const buildHeadersMap = (): Record<string, string> => {
    const map: Record<string, string> = {};
    for (const row of headerRows) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (k && v) map[k] = v;
    }
    return map;
  };

  const handleTestAndSyncForm = async () => {
    const check = validateCustomGatewayUrl(baseUrl);
    if (!check.valid || !check.normalized) {
      setFormFeedback({ kind: 'err', text: check.error || 'Invalid URL.' });
      return;
    }
    setTestingForm(true);
    setFormFeedback(null);
    try {
      let secretToUse = apiKey.trim();
      if (!secretToUse && editingId) {
        const existingSecret = await getDefaultBrowserKeySecret(
          toCustomGatewayProviderId(editingId),
        ).catch(() => null);
        secretToUse = existingSecret?.value ?? '';
      }
      const res = await syncProviderModels({
        providerId: editingId ? toCustomGatewayProviderId(editingId) : 'custom:preview',
        apiKey: secretToUse,
        baseUrl: check.normalized,
        protocol,
        customHeaders: buildHeadersMap(),
        forceRefresh: true,
      });
      if (res.error && res.models.length === 0) {
        setFormFeedback({ kind: 'err', text: `${res.error} ${ui.syncErrFallback}` });
      } else {
        setFormFeedback({ kind: 'ok', text: ui.syncOk(res.models.length) });
      }
    } catch {
      setFormFeedback({ kind: 'err', text: ui.syncErrFallback });
    } finally {
      setTestingForm(false);
    }
  };

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormFeedback({ kind: 'err', text: ui.nameRequired });
      return;
    }
    const check = validateCustomGatewayUrl(baseUrl);
    if (!check.valid || !check.normalized) {
      setFormFeedback({ kind: 'err', text: check.error || 'Invalid URL.' });
      return;
    }
    setSaving(true);
    setFormFeedback(null);
    try {
      const headersMap = buildHeadersMap();
      const saved = await saveCustomGateway({
        ...(editingId ? { id: editingId } : {}),
        name: name.trim(),
        baseUrl: check.normalized,
        protocol,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        ...(Object.keys(headersMap).length > 0 ? { customHeaders: headersMap } : {}),
      });
      setFormOpen(false);
      setApiKey('');
      setHeaderRows([]);
      refresh();

      // Silent background model sync after saving
      const pid = toCustomGatewayProviderId(saved.id);
      const secret = await getDefaultBrowserKeySecret(pid).catch(() => null);
      void syncProviderModels({
        providerId: pid,
        apiKey: secret?.value ?? '',
        baseUrl: saved.baseUrl,
        protocol: saved.protocol,
        forceRefresh: true,
      }).then((res) => {
        if (!res.error || res.models.length > 0) {
          setGwFeedback((prev) => ({
            ...prev,
            [saved.id]: { kind: 'ok', text: ui.syncOk(res.models.length) },
          }));
        }
      });
    } catch (err) {
      setFormFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save gateway.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (gw: CustomGatewayConfig) => {
    await saveCustomGateway({
      id: gw.id,
      name: gw.name,
      baseUrl: gw.baseUrl,
      protocol: gw.protocol,
      enabled: !gw.enabled,
    }).catch(() => undefined);
    refresh();
  };

  const handleSyncGateway = async (gw: CustomGatewayConfig) => {
    setSyncingId(gw.id);
    setGwFeedback((prev) => {
      const next = { ...prev };
      delete next[gw.id];
      return next;
    });
    try {
      const pid = toCustomGatewayProviderId(gw.id);
      const secret = await getDefaultBrowserKeySecret(pid).catch(() => null);
      const res = await syncProviderModels({
        providerId: pid,
        apiKey: secret?.value ?? '',
        baseUrl: gw.baseUrl,
        protocol: gw.protocol,
        forceRefresh: true,
      });
      if (res.error && res.models.length === 0) {
        setGwFeedback((prev) => ({
          ...prev,
          [gw.id]: { kind: 'err', text: `${res.error} ${ui.syncErrFallback}` },
        }));
      } else {
        setGwFeedback((prev) => ({
          ...prev,
          [gw.id]: { kind: 'ok', text: ui.syncOk(res.models.length) },
        }));
      }
    } finally {
      setSyncingId(null);
    }
  };

  const handleAddManualModel = async (gw: CustomGatewayConfig, e: FormEvent) => {
    e.preventDefault();
    const val = (manualInputs[gw.id] ?? '').trim();
    if (!val) return;
    await addCustomGatewayModel(gw.id, val);
    setManualInputs((prev) => ({ ...prev, [gw.id]: '' }));
    refresh();
  };

  const handleRemoveModel = async (gwId: string, modelId: string) => {
    await removeCustomGatewayModel(gwId, modelId);
    refresh();
  };

  const handleDeleteGateway = async (gw: CustomGatewayConfig) => {
    if (typeof window !== 'undefined' && !window.confirm(ui.delConfirm)) return;
    await deleteCustomGateway(gw.id);
    refresh();
  };

  return (
    <div className="pc-v2-section" dir={isRtl ? 'rtl' : 'ltr'} data-testid="custom-gateways-tab">
      <div className="pc-v2-section-head">
        <div className="pc-v2-head-text">
          <h2>{ui.title}</h2>
          <p>{ui.subtitle}</p>
        </div>
        {!formOpen && (
          <button
            type="button"
            className="pc-btn is-primary pc-v2-touch"
            onClick={openNewForm}
            data-testid="button-add-custom-gateway"
          >
            <Plus size={15} aria-hidden="true" />
            <span>{ui.addBtn}</span>
          </button>
        )}
      </div>

      {formOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="pc-gw-portal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? ui.formEditTitle : ui.formNewTitle}
          dir={isRtl ? 'rtl' : 'ltr'}
          data-pb-surface="sheet"
          data-testid="custom-gateway-portal-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setFormOpen(false);
          }}
        >
          <form
            className="pc-gw-portal-sheet"
            onSubmit={(e) => void handleSaveForm(e)}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pc-gw-portal-head">
              <h3>{editingId ? ui.formEditTitle : ui.formNewTitle}</h3>
              <button
                type="button"
                className="pc-btn pc-v2-icon-btn"
                onClick={() => setFormOpen(false)}
                aria-label={ui.cancelBtn}
              >
                <X size={16} />
              </button>
            </div>

            <div className="pc-gw-portal-body">

          <label className="pc-v2-field">
            <span>{ui.nameLabel}</span>
            <input
              type="text"
              className="pc-input"
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              placeholder={ui.namePh}
              required
            />
          </label>

          <label className="pc-v2-field">
            <span>{ui.baseUrlLabel}</span>
            <input
              type="url"
              dir="ltr"
              className={`pc-input ${urlValidation && !urlValidation.valid ? 'is-invalid' : ''}`}
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.currentTarget.value)}
              placeholder={ui.baseUrlPh}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
            {urlValidation && !urlValidation.valid && (
              <small className="pc-v2-err-text">{urlValidation.error}</small>
            )}
          </label>

          <div className="pc-v2-field">
            <span>{ui.protocolLabel}</span>
            <div className="pc-v2-proto-seg" role="radiogroup">
              {(['openai', 'anthropic', 'gemini'] as const).map((proto) => (
                <button
                  key={proto}
                  type="button"
                  role="radio"
                  aria-checked={protocol === proto}
                  className={`pc-v2-proto-btn ${protocol === proto ? 'is-active' : ''}`}
                  onClick={() => setProtocol(proto)}
                >
                  {protocolLabel(proto)}
                </button>
              ))}
            </div>
          </div>

          <div className="pc-v2-field">
            <label htmlFor="pc-gw-apikey">{ui.apiKeyLabel}</label>
            <div className="pc-v2-key-wrap">
              <input
                id="pc-gw-apikey"
                type={showApiKey ? 'text' : 'password'}
                dir="ltr"
                className="pc-input"
                value={apiKey}
                onChange={(e) => setApiKey(e.currentTarget.value)}
                placeholder={ui.apiKeyPh}
                autoComplete="off"
              />
              <button
                type="button"
                className="pc-v2-key-eye"
                onClick={() => setShowApiKey((v) => !v)}
                aria-label={showApiKey ? ui.hideKey : ui.showKey}
                aria-pressed={showApiKey}
              >
                {showApiKey ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
            </div>
            {editingId && <small className="pc-v2-hint">{ui.apiKeyKeepHint}</small>}
          </div>

          <div className="pc-v2-field">
            <button
              type="button"
              className="pc-v2-collapsible-toggle"
              onClick={() => setHeadersExpanded((v) => !v)}
              aria-expanded={headersExpanded}
            >
              <span>{ui.headersLabel}</span>
              <span className="pc-v2-collapsible-meta">
                {headerRows.length > 0 && (
                  <span className="pc-cap-badge">{headerRows.length}</span>
                )}
                <ChevronDown
                  size={16}
                  className={`pc-v2-collapsible-chevron ${headersExpanded ? 'is-open' : ''}`}
                  aria-hidden="true"
                />
              </span>
            </button>
            {headersExpanded && (
              <>
                {headerRows.map((row, idx) => (
                  <div className="pc-v2-header-row" key={idx}>
                    <input
                      type="text"
                      dir="ltr"
                      className="pc-input"
                      value={row.key}
                      onChange={(e) => {
                        const val = e.currentTarget.value;
                        setHeaderRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, key: val } : r)),
                        );
                      }}
                      placeholder={ui.headerNamePh}
                    />
                    <input
                      type="password"
                      dir="ltr"
                      className="pc-input"
                      value={row.value}
                      onChange={(e) => {
                        const val = e.currentTarget.value;
                        setHeaderRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, value: val } : r)),
                        );
                      }}
                      placeholder={ui.headerValPh}
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className="pc-btn is-danger pc-v2-icon-btn"
                      onClick={() => setHeaderRows((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={ui.delBtn}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="pc-btn pc-v2-touch"
                  onClick={() => setHeaderRows((prev) => [...prev, { key: '', value: '' }])}
                >
                  <Plus size={13} />
                  <span>{ui.addHeader}</span>
                </button>
              </>
            )}
          </div>

          {formFeedback && (
            <div
              className={formFeedback.kind === 'ok' ? 'pc-v2-banner-ok' : 'pc-banner-err'}
              role="status"
            >
              {formFeedback.kind === 'ok' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              <span>{formFeedback.text}</span>
            </div>
          )}

          <div className="pc-v2-form-actions">
            <button
              type="button"
              className="pc-btn pc-v2-touch"
              disabled={testingForm || saving || !baseUrl.trim()}
              onClick={() => void handleTestAndSyncForm()}
            >
              {testingForm ? (
                <BrokenRingLoader size={14} />
              ) : (
                <RefreshCw size={14} />
              )}
              <span>{testingForm ? ui.testingBtn : ui.testSyncBtn}</span>
            </button>
            <button
              type="submit"
              className="pc-btn is-primary pc-v2-touch"
              disabled={saving || Boolean(urlValidation && !urlValidation.valid)}
            >
              {saving && <BrokenRingLoader size={14} />}
              <span>{saving ? ui.savingBtn : ui.saveBtn}</span>
            </button>
            <button
              type="button"
              className="pc-btn pc-v2-touch"
              onClick={() => setFormOpen(false)}
            >
              {ui.cancelBtn}
            </button>
          </div>
            </div>
          </form>
        </div>,
        document.body,
      )}

      {gateways.length === 0 ? (
        <div className="pc-empty-box">
          <Globe size={24} aria-hidden="true" />
          <p>{ui.empty}</p>
        </div>
      ) : (
        <div className="pc-v2-list">
          {gateways.map((gw) => {
            const pid = toCustomGatewayProviderId(gw.id);
            const discovered = getCachedDiscoveredModels(pid);
            const uniqueIds = new Set<string>([
              ...gw.customModelIds.map((m) => m.toLowerCase()),
              ...discovered.map((m) => m.id.toLowerCase()),
            ]);
            const fb = gwFeedback[gw.id];
            const isSyncing = syncingId === gw.id;

            return (
              <div className="pc-v2-gw-card" key={gw.id} data-testid={`custom-gw-${gw.id}`}>
                <div className="pc-v2-gw-top">
                  <div className="pc-v2-gw-meta">
                    <div className="pc-v2-gw-title-row">
                      <strong>{gw.name}</strong>
                      <span className="pc-cap-badge">{protocolLabel(gw.protocol)}</span>
                      <span className="pc-cap-badge is-free">{ui.modelsBadge(uniqueIds.size)}</span>
                      <span className={`pc-status-badge ${gw.enabled ? 'is-connected' : 'is-not_configured'}`}>
                        {gw.enabled ? ui.enabled : ui.disabled}
                      </span>
                    </div>
                    <code dir="ltr" className="pc-v2-url">{gw.baseUrl}</code>
                  </div>

                  <div className="pc-v2-gw-actions">
                    <button
                      type="button"
                      className="pc-btn pc-v2-touch"
                      disabled={isSyncing}
                      onClick={() => void handleSyncGateway(gw)}
                    >
                      {isSyncing ? (
                        <BrokenRingLoader size={14} />
                      ) : (
                        <RefreshCw size={14} />
                      )}
                      <span>{isSyncing ? ui.syncingBtn : ui.syncBtn}</span>
                    </button>
                    <button
                      type="button"
                      className="pc-btn pc-v2-touch"
                      onClick={() => void handleToggleEnabled(gw)}
                    >
                      <span>{gw.enabled ? ui.disabled : ui.enabled}</span>
                    </button>
                    <button
                      type="button"
                      className="pc-btn pc-v2-icon-btn"
                      onClick={() => openEditForm(gw)}
                      aria-label={ui.editBtn}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="pc-btn is-danger pc-v2-icon-btn"
                      onClick={() => void handleDeleteGateway(gw)}
                      aria-label={ui.delBtn}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {fb && (
                  <small className={fb.kind === 'ok' ? 'pc-v2-ok-text' : 'pc-v2-err-text'}>
                    {fb.text}
                  </small>
                )}

                <form
                  className="pc-inline-add-model"
                  onSubmit={(e) => void handleAddManualModel(gw, e)}
                >
                  <input
                    type="text"
                    dir="ltr"
                    className="pc-input"
                    value={manualInputs[gw.id] ?? ''}
                    onChange={(e) => {
                      const v = e.currentTarget.value;
                      setManualInputs((prev) => ({ ...prev, [gw.id]: v }));
                    }}
                    placeholder={ui.addModelPh}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                  <button type="submit" className="pc-btn pc-v2-touch">
                    <Plus size={14} />
                    <span>{ui.addModelBtn}</span>
                  </button>
                </form>

                {gw.customModelIds.length > 0 && (
                  <div className="pc-v2-chip-list">
                    {gw.customModelIds.map((mid) => (
                      <span className="pc-v2-chip" key={mid} dir="ltr">
                        <span>{mid}</span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveModel(gw.id, mid)}
                          aria-label={`Remove ${mid}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
