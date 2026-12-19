import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Database,
  Download,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import {
  deleteMemory,
  exportMemorySnapshotJson,
  getAutoLearnMemoryEnabled,
  getAutoMemoryEnabled,
  getMemoryStats,
  saveMemory,
  searchMemories,
  setAutoLearnMemoryEnabled,
  setAutoMemoryEnabled,
  updateMemory,
  type MemoryImportance,
  type MemoryKind,
  type MemoryRecord,
  type MemoryStats,
} from '@/lib/memory';

export type LocalMemoryPanelProps = {
  locale: string;
};

const KIND_OPTIONS: ReadonlyArray<{
  value: MemoryKind;
  ar: string;
  fr: string;
  en: string;
}> = [
  { value: 'note', ar: 'ملاحظة', fr: 'Note', en: 'Note' },
  { value: 'fact', ar: 'حقيقة', fr: 'Fait', en: 'Fact' },
  { value: 'preference', ar: 'تفضيل', fr: 'Préférence', en: 'Preference' },
  { value: 'character', ar: 'شخصية', fr: 'Personnage', en: 'Character' },
  { value: 'story_bible', ar: 'مرجع قصة', fr: 'Bible d’histoire', en: 'Story Bible' },
];

function getKindLabel(kind: MemoryKind, isAr: boolean, isFr: boolean): string {
  const match = KIND_OPTIONS.find((k) => k.value === kind) ?? KIND_OPTIONS[0]!;
  return isAr ? match.ar : isFr ? match.fr : match.en;
}

export function LocalMemoryPanel({ locale }: LocalMemoryPanelProps) {
  const isAr = locale.toLowerCase().startsWith('ar');
  const isFr = locale.toLowerCase().startsWith('fr');
  const tr = (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en);

  const [stats, setStats] = useState<MemoryStats | null>(null);
  const [autoInject, setAutoInject] = useState<boolean>(getAutoMemoryEnabled);
  const [autoLearn, setAutoLearn] = useState<boolean>(getAutoLearnMemoryEnabled);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<MemoryRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newKind, setNewKind] = useState<MemoryKind>('note');
  const [newContent, setNewContent] = useState('');
  const [newPinCore, setNewPinCore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const refreshData = useCallback(async (searchText: string) => {
    setLoading(true);
    try {
      const [nextStats, matches] = await Promise.all([
        getMemoryStats(),
        searchMemories(searchText, { limit: 20 }),
      ]);
      setStats(nextStats);
      setItems(matches);
    } catch {
      setFeedback({
        ok: false,
        text: tr(
          'تعذّر قراءة الذاكرة المحلية في هذا المتصفح.',
          'Impossible de lire la mémoire locale.',
          'Could not read local memory in this browser.',
        ),
      });
    } finally {
      setLoading(false);
    }
  }, [isAr, isFr]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshData(query);
    }, query ? 80 : 0);
    return () => window.clearTimeout(timer);
  }, [query, refreshData]);

  const handleToggleAutoInject = () => {
    const next = !autoInject;
    setAutoInject(next);
    setAutoMemoryEnabled(next);
  };

  const handleToggleAutoLearn = () => {
    const next = !autoLearn;
    setAutoLearn(next);
    setAutoLearnMemoryEnabled(next);
  };

  const handleToggleCorePin = async (item: MemoryRecord) => {
    const nextImportance: MemoryImportance = item.importance === 3 ? 2 : 3;
    setFeedback(null);
    try {
      await updateMemory(item.id, { importance: nextImportance });
      await refreshData(query);
    } catch {
      setFeedback({
        ok: false,
        text: tr('تعذّر تحديث أولوية الذاكرة.', 'Impossible de mettre à jour la priorité.', 'Could not update memory priority.'),
      });
    }
  };

  const handleAddMemory = async (e: FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    const content = newContent.trim();
    if (!title || !content || saving) return;

    setSaving(true);
    setFeedback(null);
    try {
      await saveMemory({
        title,
        kind: newKind,
        content,
        scope: 'global',
        importance: newPinCore ? 3 : 2,
      });
      setNewTitle('');
      setNewContent('');
      setNewPinCore(false);
      setShowAddForm(false);
      setFeedback({
        ok: true,
        text: tr('تم حفظ الذاكرة محلياً.', 'Mémoire enregistrée localement.', 'Memory saved locally.'),
      });
      await refreshData(query);
    } catch {
      setFeedback({
        ok: false,
        text: tr('فشل حفظ الذاكرة.', 'Échec de l’enregistrement.', 'Could not save memory.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    setFeedback(null);
    try {
      await deleteMemory(id);
      await refreshData(query);
    } catch {
      setFeedback({
        ok: false,
        text: tr('تعذّر حذف العنصر.', 'Impossible de supprimer.', 'Could not delete item.'),
      });
    }
  };

  const handleExportBackup = async () => {
    setFeedback(null);
    try {
      const json = await exportMemorySnapshotJson();
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `yfactory-memory-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setFeedback({
        ok: true,
        text: tr('تم تصدير نسخة احتياطية JSON.', 'Sauvegarde JSON exportée.', 'JSON backup exported.'),
      });
    } catch {
      setFeedback({
        ok: false,
        text: tr('فشل تصدير النسخة الاحتياطية.', 'Échec de l’export JSON.', 'Failed to export backup.'),
      });
    }
  };

  const statTiles = [
    {
      label: tr('الذكريات', 'Mémoires', 'Memories'),
      value: stats?.memoriesCount ?? 0,
      testId: 'stat-memory-count',
    },
    {
      label: tr('نقاط الحفظ', 'Checkpoints', 'Checkpoints'),
      value: stats?.activeCheckpointsCount ?? 0,
      testId: 'stat-checkpoints-count',
    },
    {
      label: tr('مهام قيد التنفيذ', 'Tâches', 'Pending Jobs'),
      value: stats?.pendingJobsCount ?? 0,
      testId: 'stat-pending-jobs-count',
    },
    {
      label: tr('ملفات النمط', 'Styles', 'Style Sheets'),
      value: stats?.styleSheetsCount ?? 0,
      testId: 'stat-style-sheets-count',
    },
  ];

  return (
    <section
      className="yf-stg-card"
      aria-labelledby="local-memory-engine-title"
      data-testid="section-local-memory"
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <div className="yf-stg-card-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <Database size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
          <strong id="local-memory-engine-title" style={{ overflowWrap: 'anywhere' }}>
            {tr(
              'الذاكرة المحلية والبحث السريع',
              'Mémoire locale & recherche rapide',
              'Local Memory & Fast Search',
            )}
          </strong>
        </div>
        <button
          type="button"
          className="yf-vault-icon-btn"
          onClick={() => void refreshData(query)}
          disabled={loading}
          aria-label={tr('تحديث الذاكرة', 'Actualiser', 'Refresh memory')}
          title={tr('تحديث الذاكرة', 'Actualiser', 'Refresh memory')}
          style={{ touchAction: 'manipulation', minWidth: 40, minHeight: 40 }}
        >
          <RefreshCw size={15} className={loading ? 'loading-spinner' : ''} />
        </button>
      </div>

      <p className="yf-vault-note" style={{ margin: 0 }}>
        {tr(
          'محرك محلي معزول (Dexie + Orama) يعمل دون إنترنت ولا يتأثر بتنظيف ذاكرة التخزين المؤقت.',
          'Moteur local isolé (Dexie + Orama) hors ligne, protégé contre le nettoyage du cache.',
          'Isolated offline engine (Dexie + Orama). Protected from cache cleanup.',
        )}
      </p>

      {/* Live Counts Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 8,
        }}
      >
        {statTiles.map((tile) => (
          <div
            key={tile.testId}
            style={{
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 10,
              padding: '8px 10px',
              background: 'rgba(255, 255, 255, 0.03)',
              minWidth: 0,
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--app-tertiary)' }}>
              {tile.label}
            </div>
            <div
              data-testid={tile.testId}
              style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.3 }}
            >
              {tile.value}
            </div>
          </div>
        ))}
      </div>

      {/* Auto-Inject Toggle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '8px 0',
          borderTop: '1px solid rgba(255, 255, 255, 0.07)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <strong style={{ display: 'block', fontSize: 14 }}>
            {tr(
              'إدراج الذاكرة المحلية تلقائياً في رسائل الذكاء الاصطناعي',
              'Injecter automatiquement la mémoire locale dans les prompts',
              'Auto-inject relevant local memory into AI prompts',
            )}
          </strong>
          <small style={{ color: 'var(--app-tertiary)' }}>
            {tr(
              'يُضاف الملف الأساسي دائماً مع السياق المطابق بحد أقصى 900 حرف.',
              'Ajoute le profil principal et le contexte pertinent (900 caractères max).',
              'Always loads your Core Profile plus matching context (900 chars max).',
            )}
          </small>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoInject}
          aria-label={tr(
            'تفعيل الإدراج التلقائي للذاكرة المحلية',
            'Activer l’injection automatique de la mémoire locale',
            'Auto-inject relevant local memory into AI prompts',
          )}
          data-testid="toggle-local-memory-auto-inject"
          className={`yf-toggle-switch ${autoInject ? 'is-on' : ''}`}
          onClick={handleToggleAutoInject}
          style={{
            flexShrink: 0,
            touchAction: 'manipulation',
            minWidth: 48,
            minHeight: 40,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span />
        </button>
      </div>

      {/* Auto-Learn Toggle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '8px 0',
          borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <strong style={{ display: 'block', fontSize: 14 }}>
            {tr(
              'التعلّم التلقائي من المحادثات (بأسلوب ChatGPT)',
              'Apprentissage automatique des conversations (style ChatGPT)',
              'Auto-learn from conversations (ChatGPT-style)',
            )}
          </strong>
          <small style={{ color: 'var(--app-tertiary)' }}>
            {tr(
              'يحفظ التفضيلات والحقائق الدائمة تلقائياً دون أي طلبات إضافية أو مفاتيح سرية.',
              'Mémorise les préférences durables sans appel supplémentaire ni secret.',
              'Automatically remembers durable facts and preferences with zero extra calls.',
            )}
          </small>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoLearn}
          aria-label={tr(
            'تفعيل التعلّم التلقائي من المحادثات',
            'Activer l’apprentissage automatique',
            'Auto-learn from conversations (ChatGPT-style)',
          )}
          data-testid="toggle-local-memory-auto-learn"
          className={`yf-toggle-switch ${autoLearn ? 'is-on' : ''}`}
          onClick={handleToggleAutoLearn}
          style={{
            flexShrink: 0,
            touchAction: 'manipulation',
            minWidth: 48,
            minHeight: 40,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span />
        </button>
      </div>

      {/* Search + Actions */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search
            size={15}
            aria-hidden="true"
            style={{
              position: 'absolute',
              insetInlineStart: 12,
              opacity: 0.65,
              pointerEvents: 'none',
            }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr(
              'ابحث بالعربية أو الإنجليزية...',
              'Rechercher en arabe ou anglais...',
              'Search Arabic & English memories...',
            )}
            data-testid="input-local-memory-search"
            style={{
              width: '100%',
              minHeight: 42,
              paddingBlock: 8,
              paddingInlineStart: 36,
              paddingInlineEnd: 12,
              borderRadius: 10,
              border: '1px solid rgba(255, 255, 255, 0.12)',
              background: 'rgba(255, 255, 255, 0.04)',
              color: 'inherit',
              fontSize: 16,
            }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="yf-vault-btn is-gold"
            onClick={() => setShowAddForm((v) => !v)}
            data-testid="button-toggle-add-memory"
            style={{ touchAction: 'manipulation', minHeight: 40, flex: '1 1 auto' }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>{tr('إضافة ذاكرة', 'Ajouter', 'Add Memory')}</span>
          </button>

          <button
            type="button"
            className="yf-vault-btn is-secondary"
            onClick={() => void handleExportBackup()}
            data-testid="button-export-memory-json"
            style={{ touchAction: 'manipulation', minHeight: 40, flex: '1 1 auto' }}
          >
            <Download size={15} aria-hidden="true" />
            <span>{tr('تصدير JSON', 'Exporter JSON', 'Export JSON Backup')}</span>
          </button>
        </div>
      </div>

      {/* Add Memory Form */}
      {showAddForm && (
        <form
          onSubmit={(e) => void handleAddMemory(e)}
          data-testid="form-add-local-memory"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: 12,
            borderRadius: 12,
            border: '1px solid rgba(255, 255, 255, 0.1)',
            background: 'rgba(255, 255, 255, 0.03)',
          }}
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            required
            placeholder={tr('العنوان', 'Titre', 'Title')}
            data-testid="input-memory-title"
            style={{
              width: '100%',
              minHeight: 42,
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.12)',
              background: 'rgba(0, 0, 0, 0.2)',
              color: 'inherit',
              fontSize: 16,
            }}
          />

          <select
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as MemoryKind)}
            data-testid="select-memory-kind"
            style={{
              width: '100%',
              minHeight: 42,
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.12)',
              background: 'rgba(0, 0, 0, 0.25)',
              color: 'inherit',
              fontSize: 16,
            }}
          >
            {KIND_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {isAr ? opt.ar : isFr ? opt.fr : opt.en}
              </option>
            ))}
          </select>

          <textarea
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            required
            rows={3}
            placeholder={tr(
              'المحتوى أو المعلومة التي تريد أن يتذكرها التطبيق...',
              'Contenu à mémoriser localement...',
              'Content to remember locally...',
            )}
            data-testid="input-memory-content"
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid rgba(255, 255, 255, 0.12)',
              background: 'rgba(0, 0, 0, 0.2)',
              color: 'inherit',
              fontSize: 16,
              resize: 'vertical',
            }}
          />

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              minHeight: 40,
              fontSize: 13,
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            <input
              type="checkbox"
              checked={newPinCore}
              onChange={(e) => setNewPinCore(e.target.checked)}
              data-testid="checkbox-memory-pin-core"
              style={{ width: 18, height: 18, accentColor: '#eab308' }}
            />
            <span>
              {tr(
                'تثبيت في الملف الأساسي (مفعّل دائماً في كل محادثة)',
                'Épingler au profil principal (toujours actif)',
                'Pin to Core Profile (Always On in every chat)',
              )}
            </span>
          </label>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="submit"
              className="yf-vault-btn is-gold"
              disabled={saving || !newTitle.trim() || !newContent.trim()}
              data-testid="button-save-memory"
              style={{ touchAction: 'manipulation', minHeight: 40, flex: 1 }}
            >
              <span>{saving ? tr('جارٍ الحفظ...', 'Enregistrement...', 'Saving...') : tr('حفظ', 'Enregistrer', 'Save')}</span>
            </button>
            <button
              type="button"
              className="yf-vault-btn is-secondary"
              onClick={() => setShowAddForm(false)}
              style={{ touchAction: 'manipulation', minHeight: 40 }}
            >
              <span>{tr('إلغاء', 'Annuler', 'Cancel')}</span>
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <p
          className={feedback.ok ? 'yf-vault-ok' : 'yf-vault-error'}
          role="status"
          style={{ margin: 0 }}
        >
          {feedback.text}
        </p>
      )}

      {/* Results List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.length === 0 ? (
          <p className="yf-vault-note" style={{ margin: 0 }}>
            {query.trim()
              ? tr('لا توجد نتائج مطابقة لبحثك.', 'Aucun résultat correspondant.', 'No memories match your search.')
              : tr('لا توجد ذكريات محفوظة بعد. أضف أول ملاحظة أعلاه.', 'Aucune mémoire enregistrée.', 'No memories saved yet. Add your first note above.')}
          </p>
        ) : (
          items.map((item) => {
            const isCoreProfile = item.importance === 3;
            return (
              <div
                key={item.id}
                data-testid="local-memory-item"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: isCoreProfile
                    ? '1px solid rgba(234, 179, 8, 0.35)'
                    : '1px solid rgba(255, 255, 255, 0.08)',
                  background: isCoreProfile
                    ? 'rgba(234, 179, 8, 0.05)'
                    : 'rgba(255, 255, 255, 0.025)',
                  minWidth: 0,
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: 6,
                      marginBottom: 4,
                    }}
                  >
                    <strong style={{ fontSize: 14, overflowWrap: 'anywhere' }}>
                      {item.title}
                    </strong>
                    <span
                      style={{
                        fontSize: 11,
                        padding: '2px 7px',
                        borderRadius: 999,
                        border: '1px solid rgba(255, 255, 255, 0.14)',
                        color: 'var(--app-tertiary)',
                      }}
                    >
                      {getKindLabel(item.kind, isAr, isFr)}
                    </span>
                    {isCoreProfile && (
                      <span
                        data-testid="badge-core-profile"
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 999,
                          border: '1px solid rgba(234, 179, 8, 0.45)',
                          background: 'rgba(234, 179, 8, 0.12)',
                          color: '#fde047',
                        }}
                      >
                        {tr(
                          'الملف الأساسي · دائم',
                          'Profil principal · Toujours actif',
                          'Core Profile · Always On',
                        )}
                      </span>
                    )}
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: 13,
                      opacity: 0.85,
                      whiteSpace: 'pre-wrap',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {item.content}
                  </p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'row', gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="yf-vault-icon-btn"
                    onClick={() => void handleToggleCorePin(item)}
                    aria-pressed={isCoreProfile}
                    aria-label={
                      isCoreProfile
                        ? tr(`إلغاء تثبيت ${item.title} من الملف الأساسي`, `Désépingler ${item.title}`, `Unpin ${item.title} from Core Profile`)
                        : tr(`تثبيت ${item.title} في الملف الأساسي`, `Épingler ${item.title}`, `Pin ${item.title} to Core Profile`)
                    }
                    title={
                      isCoreProfile
                        ? tr('إزالة من الملف الأساسي', 'Retirer du profil principal', 'Remove from Core Profile')
                        : tr('تثبيت في الملف الأساسي', 'Épingler au profil principal', 'Pin to Core Profile')
                    }
                    data-testid="button-pin-core-memory"
                    style={{
                      touchAction: 'manipulation',
                      minWidth: 40,
                      minHeight: 40,
                      color: isCoreProfile ? '#facc15' : undefined,
                    }}
                  >
                    <Star
                      size={15}
                      aria-hidden="true"
                      fill={isCoreProfile ? 'currentColor' : 'none'}
                    />
                  </button>
                  <button
                    type="button"
                    className="yf-vault-icon-btn"
                    onClick={() => void handleDeleteMemory(item.id)}
                    aria-label={tr(`حذف ${item.title}`, `Supprimer ${item.title}`, `Delete ${item.title}`)}
                    data-testid="button-delete-memory"
                    style={{
                      touchAction: 'manipulation',
                      minWidth: 40,
                      minHeight: 40,
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
