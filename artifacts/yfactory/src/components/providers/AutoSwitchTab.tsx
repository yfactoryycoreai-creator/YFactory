import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
  Unlock,
  Zap,
} from 'lucide-react';
import { loadChatModelsWithVault, type ChatModelOption } from '@/lib/chatApi';
import {
  AUTO_SWITCH_UPDATED_EVENT,
  clearAllModelCooldowns,
  formatCooldownRemaining,
  getActiveModelCooldowns,
  loadAutoSwitchConfig,
  saveAutoSwitchConfig,
  type AutoSwitchConfig,
  type AutoSwitchMode,
  type AutoSwitchTaskType,
  type ModelCooldownEntry,
} from '@/lib/providers/autoSwitch';
import { CUSTOM_GATEWAYS_UPDATED_EVENT } from '@/lib/providers/customGateways';
import { MODELS_DISCOVERY_UPDATED_EVENT } from '@/lib/providers/modelDiscovery';
import { MobileSelect, type MobileSelectOption } from '@/components/ui/MobileSelect';

type AutoSwitchTabProps = {
  locale: string;
  getIdToken?: () => Promise<string>;
};

const COOLDOWN_PRESETS = [5, 10, 15, 30] as const;

function getCopy(locale: string) {
  const lower = locale.toLowerCase();
  if (lower.startsWith('ar')) {
    return {
      title: 'التبديل التلقائي والتوجيه الذكي',
      subtitle:
        'تحكم في القفل اليدوي وسلسلة البدائل عند حدود 429/5xx وتوجيه المهام التلقائي.',
      lockTitle: 'القفل اليدوي (Manual Lock)',
      lockDescOn: 'مقفل: لن يغيّر YFactory النموذج أبداً حتى لو فشل.',
      lockDescOff: 'مفتوح: يسمح بالتبديل التلقائي والبدائل عند الأخطاء.',
      lockBtnOn: 'إلغاء القفل',
      lockBtnOff: 'قفل النموذج يدوياً',
      modeLabel: 'وضع التوجيه',
      modeLock: 'قفل يدوي',
      modeFailover: 'سلسلة البدائل',
      modeSmart: 'توجيه ذكي للمهام',
      cooldownLabel: 'مدة التهدئة بعد الخطأ',
      minutes: (n: number) => `${n} د`,
      chainTitle: 'سلسلة البدائل المرتبة (Failover Chain)',
      chainHint: 'عند فشل النموذج (429 / 402 / 5xx / مهلة)، ينتقل YFactory تلقائياً للخيار التالي الجاهز (بحد أقصى 3 محاولات).',
      addModelPlaceholder: 'اختر نموذجاً لإضافته...',
      addBtn: 'إضافة',
      emptyChain: 'لا توجد نماذج في سلسلة البدائل بعد.',
      clearCooldowns: 'مسح التهدئات',
      cooldownBadge: (rem: string, reason: string) => `تهدئة ${rem} (${reason})`,
      routingTitle: 'توجيه المهام الذكي (Task Routing)',
      routingHint: 'يُستخدم تلقائياً عند تفعيل وضع "توجيه ذكي للمهام".',
      taskFast: 'سريع (Fast — أسئلة قصيرة)',
      taskDeep: 'عميق (Deep — بحث وتحليل طويل)',
      taskVision: 'رؤية (Vision — عند إرفاق صور)',
      taskGeneral: 'عام (General — افتراضي)',
      noneOpt: 'بدون تعيين (استخدم النموذج الحالي)',
      moveUp: 'لأعلى',
      moveDown: 'لأسفل',
      remove: 'حذف',
      enabled: 'مفعّل',
      disabled: 'معطّل',
      emptyModels: 'لا توجد نماذج متزامنة بعد. أضف مفتاح API أولاً.',
      searchModels: 'ابحث عن نموذج...',
      noResults: 'لا توجد نتائج مطابقة.',
    };
  }
  if (lower.startsWith('fr')) {
    return {
      title: 'Bascule auto et routage intelligent',
      subtitle:
        'Contrôlez le verrouillage manuel, la chaîne de secours (429/5xx) et le routage par tâche.',
      lockTitle: 'Verrouillage manuel',
      lockDescOn: 'Verrouillé : YFactory ne changera jamais de modèle automatiquement.',
      lockDescOff: 'Déverrouillé : la bascule et le routage auto sont autorisés.',
      lockBtnOn: 'Déverrouiller',
      lockBtnOff: 'Verrouiller',
      modeLabel: 'Mode de routage',
      modeLock: 'Verrou manuel',
      modeFailover: 'Chaîne de secours',
      modeSmart: 'Routage intelligent',
      cooldownLabel: 'Pause après erreur',
      minutes: (n: number) => `${n} min`,
      chainTitle: 'Chaîne de secours (Failover)',
      chainHint: 'En cas de 429, 402, 5xx ou délai dépassé, YFactory passe au modèle sain suivant (max 3 sauts).',
      addModelPlaceholder: 'Choisir un modèle…',
      addBtn: 'Ajouter',
      emptyChain: 'Aucun modèle dans la chaîne de secours.',
      clearCooldowns: 'Effacer les pauses',
      cooldownBadge: (rem: string, reason: string) => `Pause ${rem} (${reason})`,
      routingTitle: 'Routage par tâche',
      routingHint: 'Actif lorsque le mode "Routage intelligent" est sélectionné.',
      taskFast: 'Rapide (Fast — requêtes courtes)',
      taskDeep: 'Approfondi (Deep — YSearch Deep / long)',
      taskVision: 'Vision (images jointes)',
      taskGeneral: 'Général (par défaut)',
      noneOpt: 'Aucun (garder le modèle actif)',
      moveUp: 'Monter',
      moveDown: 'Descendre',
      remove: 'Supprimer',
      enabled: 'Actif',
      disabled: 'Inactif',
      emptyModels: 'Aucun modèle synchronisé. Ajoutez une clé API d’abord.',
      searchModels: 'Rechercher un modèle…',
      noResults: 'Aucun modèle correspondant.',
    };
  }
  return {
    title: 'Auto-Switch & Routing',
    subtitle:
      'Control manual lock, ordered failover on 429/5xx/quota limits, and task-based routing.',
    lockTitle: 'Manual Lock',
    lockDescOn: 'Locked: YFactory will never switch away from your selected model.',
    lockDescOff: 'Unlocked: Automatic failover and routing are active.',
    lockBtnOn: 'Unlock',
    lockBtnOff: 'Lock Model',
    modeLabel: 'Routing Mode',
    modeLock: 'Manual Lock',
    modeFailover: 'Failover Chain',
    modeSmart: 'Smart Routing',
    cooldownLabel: 'Cooldown After Error',
    minutes: (n: number) => `${n}m`,
    chainTitle: 'Ordered Failover Chain',
    chainHint: 'On 429, 402, 5xx, or timeout (never user cancel), YFactory hops to the next healthy model (max 3 hops).',
    addModelPlaceholder: 'Select a model to add…',
    addBtn: 'Add',
    emptyChain: 'No models in the failover chain yet.',
    clearCooldowns: 'Clear Cooldowns',
    cooldownBadge: (rem: string, reason: string) => `Cooldown ${rem} (${reason})`,
    routingTitle: 'Task-Based Routing',
    routingHint: 'Used automatically when mode is set to Smart Routing.',
    taskFast: 'Fast (short queries)',
    taskDeep: 'Deep (long prompts / YSearch Deep)',
    taskVision: 'Vision (image attachments)',
    taskGeneral: 'General (default fallback)',
    noneOpt: 'Unassigned (keep active model)',
    moveUp: 'Move up',
    moveDown: 'Move down',
    remove: 'Remove',
    enabled: 'Enabled',
    disabled: 'Paused',
    emptyModels: 'No synced models yet. Add an API key first.',
    searchModels: 'Search models…',
    noResults: 'No matching models.',
  };
}

function encodeOption(providerId: string, modelId: string): string {
  return `${providerId.trim().toLowerCase()}||${modelId.trim()}`;
}

function decodeOption(val: string): { providerId: string; modelId: string } | null {
  const idx = val.indexOf('||');
  if (idx <= 0) return null;
  const providerId = val.slice(0, idx).trim().toLowerCase();
  const modelId = val.slice(idx + 2).trim();
  if (!providerId || !modelId) return null;
  return { providerId, modelId };
}

export function AutoSwitchTab({ locale, getIdToken }: AutoSwitchTabProps) {
  const ui = getCopy(locale);
  const isRtl = locale.toLowerCase().startsWith('ar');

  const [config, setConfig] = useState<AutoSwitchConfig>(() => loadAutoSwitchConfig());
  const [cooldowns, setCooldowns] = useState<ModelCooldownEntry[]>(() => getActiveModelCooldowns());
  const [availableModels, setAvailableModels] = useState<ChatModelOption[]>([]);
  const [selectedAdd, setSelectedAdd] = useState('');

  const reloadModels = useCallback(async () => {
    try {
      const tok = getIdToken ? await getIdToken().catch(() => '') : '';
      const { models } = await loadChatModelsWithVault(tok);
      const seen = new Set<string>();
      const deduped: ChatModelOption[] = [];
      for (const m of models) {
        const key = encodeOption(m.provider, m.modelName);
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(m);
      }
      setAvailableModels(deduped);
    } catch {
      // keep existing list
    }
  }, [getIdToken]);

  useEffect(() => {
    void reloadModels();
    const syncState = () => {
      setConfig(loadAutoSwitchConfig());
      setCooldowns(getActiveModelCooldowns());
    };
    const onModelsChange = () => void reloadModels();
    window.addEventListener(AUTO_SWITCH_UPDATED_EVENT, syncState);
    window.addEventListener(CUSTOM_GATEWAYS_UPDATED_EVENT, onModelsChange);
    window.addEventListener(MODELS_DISCOVERY_UPDATED_EVENT, onModelsChange);
    const interval = window.setInterval(() => {
      setCooldowns(getActiveModelCooldowns());
    }, 15_000);
    return () => {
      window.removeEventListener(AUTO_SWITCH_UPDATED_EVENT, syncState);
      window.removeEventListener(CUSTOM_GATEWAYS_UPDATED_EVENT, onModelsChange);
      window.removeEventListener(MODELS_DISCOVERY_UPDATED_EVENT, onModelsChange);
      window.clearInterval(interval);
    };
  }, [reloadModels]);

  const cooldownMap = useMemo(() => {
    const map = new Map<string, ModelCooldownEntry>();
    for (const c of cooldowns) {
      map.set(`${c.providerId}::${c.modelId.toLowerCase()}`, c);
    }
    return map;
  }, [cooldowns]);

  const modelSelectOptions = useMemo<MobileSelectOption[]>(
    () =>
      availableModels.map((m) => ({
        value: encodeOption(m.provider, m.modelName),
        label: m.modelName,
        badge: m.providerName,
        dir: 'ltr',
      })),
    [availableModels],
  );

  const routingSelectOptions = useMemo<MobileSelectOption[]>(
    () => [{ value: '', label: ui.noneOpt }, ...modelSelectOptions],
    [ui.noneOpt, modelSelectOptions],
  );

  const persist = (next: AutoSwitchConfig) => {
    const saved = saveAutoSwitchConfig(next);
    setConfig(saved);
  };

  const isLocked = config.mode === 'manual_lock';

  const handleToggleLock = () => {
    persist({
      ...config,
      mode: isLocked ? 'failover_only' : 'manual_lock',
    });
  };

  const handleSetMode = (mode: AutoSwitchMode) => {
    persist({ ...config, mode });
  };

  const handleAddChainEntry = () => {
    const parsed = decodeOption(selectedAdd);
    if (!parsed) return;
    if (
      config.failoverChain.some(
        (e) =>
          e.providerId === parsed.providerId &&
          e.modelId.toLowerCase() === parsed.modelId.toLowerCase(),
      )
    ) {
      setSelectedAdd('');
      return;
    }
    persist({
      ...config,
      failoverChain: [...config.failoverChain, { ...parsed, enabled: true }],
    });
    setSelectedAdd('');
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= config.failoverChain.length) return;
    const next = [...config.failoverChain];
    const tmp = next[idx]!;
    next[idx] = next[target]!;
    next[target] = tmp;
    persist({ ...config, failoverChain: next });
  };

  const handleToggleEntry = (idx: number) => {
    persist({
      ...config,
      failoverChain: config.failoverChain.map((item, i) =>
        i === idx ? { ...item, enabled: !item.enabled } : item,
      ),
    });
  };

  const handleRemoveEntry = (idx: number) => {
    persist({
      ...config,
      failoverChain: config.failoverChain.filter((_, i) => i !== idx),
    });
  };

  const handleTaskRouteChange = (task: AutoSwitchTaskType, rawVal: string) => {
    const parsed = rawVal ? decodeOption(rawVal) : null;
    persist({
      ...config,
      taskRouting: {
        ...config.taskRouting,
        [task]: parsed,
      },
    });
  };

  const modelOptionLabel = (m: ChatModelOption) => `${m.providerName} · ${m.modelName}`;

  return (
    <div className="pc-v2-section" dir={isRtl ? 'rtl' : 'ltr'} data-testid="auto-switch-tab">
      <div className="pc-v2-section-head">
        <div className="pc-v2-head-text">
          <h2>{ui.title}</h2>
          <p>{ui.subtitle}</p>
        </div>
      </div>

      {/* 1-tap Manual Lock Card */}
      <div className={`pc-v2-lock-card ${isLocked ? 'is-locked' : ''}`}>
        <div className="pc-v2-head-text">
          <strong>
            {isLocked ? <Lock size={15} aria-hidden="true" /> : <Unlock size={15} aria-hidden="true" />}
            {' '}{ui.lockTitle}
          </strong>
          <p>{isLocked ? ui.lockDescOn : ui.lockDescOff}</p>
        </div>
        <button
          type="button"
          className={`pc-btn pc-v2-touch ${isLocked ? 'is-primary' : ''}`}
          onClick={handleToggleLock}
          data-testid="button-toggle-manual-lock"
        >
          {isLocked ? <Unlock size={14} /> : <Lock size={14} />}
          <span>{isLocked ? ui.lockBtnOn : ui.lockBtnOff}</span>
        </button>
      </div>

      {/* Mode & Cooldown Controls */}
      <div className="pc-v2-form-card">
        <div className="pc-v2-field">
          <span>{ui.modeLabel}</span>
          <div className="pc-v2-seg" role="radiogroup">
            {(
              [
                ['manual_lock', ui.modeLock],
                ['failover_only', ui.modeFailover],
                ['smart_routing', ui.modeSmart],
              ] as const
            ).map(([m, lbl]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={config.mode === m}
                className={`pc-filter-pill pc-v2-touch ${config.mode === m ? 'is-active' : ''}`}
                onClick={() => handleSetMode(m)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="pc-v2-field">
          <span>{ui.cooldownLabel}</span>
          <div className="pc-v2-seg">
            {COOLDOWN_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                className={`pc-filter-pill pc-v2-touch ${config.cooldownMinutes === mins ? 'is-active' : ''}`}
                onClick={() => persist({ ...config, cooldownMinutes: mins })}
              >
                {ui.minutes(mins)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Ordered Failover Chain */}
      <div className="pc-v2-form-card">
        <div className="pc-v2-field-row">
          <div>
            <h3>{ui.chainTitle}</h3>
            <p className="pc-v2-hint">{ui.chainHint}</p>
          </div>
          {cooldowns.length > 0 && (
            <button
              type="button"
              className="pc-btn pc-v2-touch"
              onClick={() => {
                clearAllModelCooldowns();
                setCooldowns([]);
              }}
              data-testid="button-clear-cooldowns"
            >
              <RotateCcw size={14} />
              <span>{ui.clearCooldowns} ({cooldowns.length})</span>
            </button>
          )}
        </div>

        <div className="pc-inline-add-model">
          <MobileSelect
            value={selectedAdd}
            onChange={(val) => setSelectedAdd(val)}
            aria-label={ui.addModelPlaceholder}
            title={ui.chainTitle}
            placeholder={ui.addModelPlaceholder}
            emptyMessage={ui.emptyModels}
            searchPlaceholder={ui.searchModels}
            noResultsMessage={ui.noResults}
            dir="ltr"
            options={modelSelectOptions}
          />
          <button
            type="button"
            className="pc-btn is-primary pc-v2-touch"
            disabled={!selectedAdd}
            onClick={handleAddChainEntry}
          >
            <Plus size={14} />
            <span>{ui.addBtn}</span>
          </button>
        </div>

        {config.failoverChain.length === 0 ? (
          <p className="pc-v2-hint">{ui.emptyChain}</p>
        ) : (
          <div className="pc-v2-list">
            {config.failoverChain.map((entry, idx) => {
              const cd = cooldownMap.get(`${entry.providerId}::${entry.modelId.toLowerCase()}`);
              return (
                <div className="pc-v2-chain-row" key={`${entry.providerId}:${entry.modelId}`}>
                  <div className="pc-v2-gw-meta">
                    <div className="pc-v2-gw-title-row">
                      <span className="pc-v2-rank">#{idx + 1}</span>
                      <strong dir="ltr">{entry.modelId}</strong>
                      <span className="pc-cap-badge" dir="ltr">{entry.providerId}</span>
                      {cd && (
                        <span className="pc-cap-badge is-warn">
                          {ui.cooldownBadge(formatCooldownRemaining(cd.until), cd.reason)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="pc-v2-gw-actions">
                    <button
                      type="button"
                      className="pc-btn pc-v2-icon-btn"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      aria-label={ui.moveUp}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="pc-btn pc-v2-icon-btn"
                      disabled={idx === config.failoverChain.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      aria-label={ui.moveDown}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className={`pc-btn pc-v2-touch ${entry.enabled ? 'is-accent-outline' : ''}`}
                      onClick={() => handleToggleEntry(idx)}
                    >
                      <span>{entry.enabled ? ui.enabled : ui.disabled}</span>
                    </button>
                    <button
                      type="button"
                      className="pc-btn is-danger pc-v2-icon-btn"
                      onClick={() => handleRemoveEntry(idx)}
                      aria-label={ui.remove}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Task-Based Routing */}
      <div className="pc-v2-form-card">
        <div className="pc-v2-head-text">
          <h3>
            <Zap size={14} aria-hidden="true" /> {ui.routingTitle}
          </h3>
          <p className="pc-v2-hint">{ui.routingHint}</p>
        </div>
        {(
          [
            ['fast', ui.taskFast],
            ['deep', ui.taskDeep],
            ['vision', ui.taskVision],
            ['general', ui.taskGeneral],
          ] as const
        ).map(([taskKey, label]) => {
          const current = config.taskRouting[taskKey];
          const val = current ? encodeOption(current.providerId, current.modelId) : '';
          return (
            <div className="pc-v2-field" key={taskKey}>
              <span>{label}</span>
              <MobileSelect
                value={val}
                onChange={(nextVal) => handleTaskRouteChange(taskKey, nextVal)}
                aria-label={label}
                title={label}
                placeholder={ui.noneOpt}
                emptyMessage={ui.emptyModels}
                searchPlaceholder={ui.searchModels}
                noResultsMessage={ui.noResults}
                options={routingSelectOptions}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
