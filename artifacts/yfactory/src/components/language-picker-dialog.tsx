import { useEffect, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import {
  getAvailableLanguages,
  isRtlLanguage,
  type AppLanguageOption,
} from '@/lib/languages';

type LanguagePickerDialogProps = {
  open: boolean;
  currentCode: string;
  onClose: () => void;
  onSelect: (language: AppLanguageOption) => void;
};

type PickerCopy = {
  title: string;
  search: string;
  empty: string;
  close: string;
  confirm: string;
  cancel: string;
};

const PICKER_COPY: Record<string, PickerCopy> = {
  ar: {
    title: 'اختر اللغة',
    search: 'ابحث عن لغة...',
    empty: 'لا توجد لغة مطابقة للبحث.',
    close: 'إغلاق',
    confirm: 'تأكيد اللغة',
    cancel: 'إلغاء',
  },
  fr: {
    title: 'Choisir la langue',
    search: 'Rechercher une langue...',
    empty: 'Aucune langue trouvée.',
    close: 'Fermer',
    confirm: 'Confirmer',
    cancel: 'Annuler',
  },
  es: {
    title: 'Elegir idioma',
    search: 'Buscar idioma...',
    empty: 'No se encontraron idiomas.',
    close: 'Cerrar',
    confirm: 'Confirmar',
    cancel: 'Cancelar',
  },
  de: {
    title: 'Sprache wählen',
    search: 'Sprachen suchen...',
    empty: 'Keine passende Sprache gefunden.',
    close: 'Schließen',
    confirm: 'Bestätigen',
    cancel: 'Abbrechen',
  },
  it: {
    title: 'Scegli lingua',
    search: 'Cerca lingue...',
    empty: 'Nessuna lingua trovata.',
    close: 'Chiudi',
    confirm: 'Conferma',
    cancel: 'Annulla',
  },
  pt: {
    title: 'Escolher idioma',
    search: 'Pesquisar idiomas...',
    empty: 'Nenhum idioma encontrado.',
    close: 'Fechar',
    confirm: 'Confirmar',
    cancel: 'Cancelar',
  },
  tr: {
    title: 'Dil seçin',
    search: 'Dil ara...',
    empty: 'Eşleşen dil bulunamadı.',
    close: 'Kapat',
    confirm: 'Onayla',
    cancel: 'İptal',
  },
  ru: {
    title: 'Выберите язык',
    search: 'Поиск языков...',
    empty: 'Подходящие языки не найдены.',
    close: 'Закрыть',
    confirm: 'Подтвердить',
    cancel: 'Отмена',
  },
  ur: {
    title: 'زبان منتخب کریں',
    search: 'زبان تلاش کریں...',
    empty: 'کوئی زبان نہیں ملی۔',
    close: 'بند کریں',
    confirm: 'تصدیق کریں',
    cancel: 'منسوخ',
  },
  fa: {
    title: 'انتخاب زبان',
    search: 'جستجوی زبان...',
    empty: 'هیچ زبان مطابقی یافت نشد.',
    close: 'بستن',
    confirm: 'تأیید',
    cancel: 'انصراف',
  },
  'zh-cn': {
    title: '选择语言',
    search: '搜索语言...',
    empty: '未找到匹配的语言。',
    close: '关闭',
    confirm: '确认',
    cancel: '取消',
  },
  'zh-tw': {
    title: '選擇語言',
    search: '搜尋語言...',
    empty: '找不到相符的語言。',
    close: '關閉',
    confirm: '確認',
    cancel: '取消',
  },
  ja: {
    title: '言語を選択',
    search: '言語を検索...',
    empty: '一致する言語が見つかりません。',
    close: '閉じる',
    confirm: '確定',
    cancel: 'キャンセル',
  },
  ko: {
    title: '언어 선택',
    search: '언어 검색...',
    empty: '일치하는 언어가 없습니다.',
    close: '닫기',
    confirm: '확인',
    cancel: '취소',
  },
  hi: {
    title: 'भाषा चुनें',
    search: 'भाषा खोजें...',
    empty: 'कोई मेल खाती भाषा नहीं मिली।',
    close: 'बंद करें',
    confirm: 'पुष्टि करें',
    cancel: 'रद्द करें',
  },
  id: {
    title: 'Pilih bahasa',
    search: 'Cari bahasa...',
    empty: 'Tidak ada bahasa yang cocok.',
    close: 'Tutup',
    confirm: 'Konfirmasi',
    cancel: 'Batal',
  },
  bn: {
    title: 'ভাষা নির্বাচন করুন',
    search: 'ভাষা খুঁজুন...',
    empty: 'কোনো মিল পাওয়া যায়নি।',
    close: 'বন্ধ করুন',
    confirm: 'নিশ্চিত করুন',
    cancel: 'বাতিল',
  },
  en: {
    title: 'Choose language',
    search: 'Search languages...',
    empty: 'No matching languages found.',
    close: 'Close',
    confirm: 'Confirm Language',
    cancel: 'Cancel',
  },
};

function getPickerLabels(lang: string): PickerCopy {
  const lower = lang.trim().toLowerCase();
  const base = lower.split('-')[0] ?? 'en';
  return PICKER_COPY[lower] ?? PICKER_COPY[base] ?? PICKER_COPY.en!;
}

export default function LanguagePickerDialog({
  open,
  currentCode,
  onClose,
  onSelect,
}: LanguagePickerDialogProps) {
  const [query, setQuery] = useState('');
  const [pendingCode, setPendingCode] = useState(currentCode);
  const isRtl = isRtlLanguage(currentCode);
  const ui = getPickerLabels(currentCode);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    setPendingCode(currentCode);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, currentCode, onClose]);

  if (!open) return null;

  const languages = getAvailableLanguages();
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = languages.filter((item) => {
    if (!normalizedQuery) return true;
    return (
      item.nativeName.toLocaleLowerCase().includes(normalizedQuery) ||
      item.englishName.toLocaleLowerCase().includes(normalizedQuery) ||
      item.code.toLocaleLowerCase().includes(normalizedQuery)
    );
  });

  const pendingNormalized = pendingCode.trim().toLowerCase();
  const selectedLangObj =
    languages.find((l) => l.code.toLowerCase() === pendingNormalized) ?? null;

  const handleConfirm = () => {
    if (selectedLangObj) {
      onSelect(selectedLangObj);
    }
    onClose();
  };

  return (
    <div
      className="lang-picker-backdrop"
      dir={isRtl ? 'rtl' : 'ltr'}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      data-testid="language-picker-dialog"
    >
      <section
        className="lang-picker-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={ui.title}
      >
        <div className="lang-picker-grabber" aria-hidden="true" />
        <div className="lang-picker-head">
          <h2>{ui.title}</h2>
          <button
            type="button"
            className="lang-picker-close"
            onClick={onClose}
            aria-label={ui.close}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="lang-picker-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={ui.search}
            aria-label={ui.search}
            data-testid="input-language-search"
          />
          {query && (
            <button
              type="button"
              className="lang-picker-search-clear"
              onClick={() => setQuery('')}
              aria-label={ui.close}
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="lang-picker-list" role="listbox" aria-label={ui.title}>
          {filtered.length === 0 ? (
            <div className="lang-picker-empty">{ui.empty}</div>
          ) : (
            filtered.map((lang) => {
              const isSelected = lang.code.toLowerCase() === pendingNormalized;
              return (
                <button
                  type="button"
                  key={lang.code}
                  role="option"
                  aria-selected={isSelected}
                  className={`lang-picker-row ${isSelected ? 'is-active' : ''}`}
                  onClick={() => setPendingCode(lang.code)}
                  data-testid={`button-lang-${lang.code}`}
                >
                  <span className="lang-picker-names">
                    <strong dir={lang.dir}>{lang.nativeName}</strong>
                    <small>{lang.englishName}</small>
                  </span>
                  <span className="lang-picker-badges">
                    {lang.dir === 'rtl' && (
                      <span className="lang-picker-dir">RTL</span>
                    )}
                    {isSelected && (
                      <Check
                        size={18}
                        className="lang-picker-check"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="lang-picker-footer">
          <button
            type="button"
            className="lang-picker-cancel-btn"
            onClick={onClose}
            data-testid="button-lang-cancel"
          >
            {ui.cancel}
          </button>
          <button
            type="button"
            className="lang-picker-confirm-btn"
            disabled={!selectedLangObj}
            onClick={handleConfirm}
            data-testid="button-lang-confirm"
          >
            {ui.confirm}
            {selectedLangObj ? ` · ${selectedLangObj.nativeName}` : ''}
          </button>
        </div>
      </section>
    </div>
  );
}