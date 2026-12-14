import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import {
  detectLikelyCode,
  formatPastedCardMeta,
  type PastedContentItem,
} from '@/lib/pastedContent';

type Props = {
  item: PastedContentItem | null;
  locale: string;
  onClose: () => void;
};

export default function PastedContentModal({ item, locale, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [copied, setCopied] = useState(false);

  const lower = (locale || 'en').toLowerCase();
  const isAr = lower.startsWith('ar');
  const isFr = lower.startsWith('fr');

  const titleLabel = isAr
    ? 'محتوى ملصوق'
    : isFr
      ? 'Contenu collé'
      : 'Pasted content';
  const closeLabel = isAr ? 'إغلاق' : isFr ? 'Fermer' : 'Close';
  const copyLabel = isAr ? 'نسخ' : isFr ? 'Copier' : 'Copy';
  const copiedLabel = isAr ? 'تم النسخ' : isFr ? 'Copié' : 'Copied';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (item) {
      setCopied(false);
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // Fallback if already open
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [item]);

  const isCode = useMemo(
    () => (item ? detectLikelyCode(item.content) : false),
    [item],
  );

  const metaLabel = useMemo(
    () => (item ? formatPastedCardMeta(item, locale) : ''),
    [item, locale],
  );

  const handleCopy = async () => {
    if (!item) return;
    try {
      await navigator.clipboard.writeText(item.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="yf-pasted-modal"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (item) onClose();
      }}
      data-testid="modal-pasted-content"
    >
      {item && (
        <div className="yf-pasted-modal-shell" dir={isAr ? 'rtl' : 'ltr'}>
          <header className="yf-pasted-modal-head">
            <button
              type="button"
              className="yf-pasted-modal-icon-btn"
              onClick={onClose}
              aria-label={closeLabel}
              title={closeLabel}
              autoFocus
              data-testid="button-pasted-modal-close"
            >
              <X size={21} aria-hidden="true" />
            </button>

            <div className="yf-pasted-modal-title-wrap">
              <h1 id={titleId} className="yf-pasted-modal-title">
                {titleLabel}
              </h1>
              {metaLabel && (
                <span className="yf-pasted-modal-meta">{metaLabel}</span>
              )}
            </div>

            <button
              type="button"
              className={`yf-pasted-modal-icon-btn ${copied ? 'is-copied' : ''}`}
              onClick={() => void handleCopy()}
              aria-label={copied ? copiedLabel : copyLabel}
              title={copied ? copiedLabel : copyLabel}
              data-testid="button-pasted-modal-copy"
            >
              {copied ? (
                <Check size={20} aria-hidden="true" />
              ) : (
                <Copy size={19} aria-hidden="true" />
              )}
            </button>
          </header>

          {copied && (
            <div className="yf-pasted-modal-toast" role="status">
              {copiedLabel}
            </div>
          )}

          <div className="yf-pasted-modal-body">
            {isCode ? (
              <pre
                className="yf-pasted-modal-code"
                dir="ltr"
                data-testid="pasted-modal-text"
              >
                {item.content}
              </pre>
            ) : (
              <div
                className="yf-pasted-modal-prose"
                dir="auto"
                data-testid="pasted-modal-text"
              >
                {item.content}
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
