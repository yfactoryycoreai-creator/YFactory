import { useEffect, useRef } from "react";
import {
  Bookmark,
  Download,
  MessageCircle,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useModalHistory } from "@/hooks/use-modal-history";
import type { ImageStudioRecord } from "@/lib/imageStudio/imageStore";

type ImageStudioLightboxProps = {
  record: ImageStudioRecord | null;
  previewUrl: string;
  locale: string;
  downloading: boolean;
  onClose: () => void;
  onDownload: (record: ImageStudioRecord) => void;
  onEdit: (record: ImageStudioRecord) => void;
  onToggleSave: (record: ImageStudioRecord) => void;
  onDelete: (record: ImageStudioRecord) => void;
  onOpenChat?: (chatId: string) => void;
};

export default function ImageStudioLightbox({
  record,
  previewUrl,
  locale,
  downloading,
  onClose,
  onDownload,
  onEdit,
  onToggleSave,
  onDelete,
  onOpenChat,
}: ImageStudioLightboxProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const open = Boolean(record && previewUrl);

  useModalHistory(open, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute("open", "");
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!record || !previewUrl) return null;

  const formattedDate = new Intl.DateTimeFormat(locale || "en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(record.createdAt));

  return (
    <dialog
      ref={dialogRef}
      className="image-studio-lightbox"
      aria-labelledby="image-studio-lightbox-heading"
      data-testid="image-studio-lightbox"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div className="image-studio-lightbox-shell">
        <div className="image-studio-lightbox-top">
          <h1 id="image-studio-lightbox-heading" className="image-studio-lightbox-title">
            {t("imageStudio.previewTitle")}
          </h1>
          <button
            type="button"
            className="image-studio-lightbox-close"
            onClick={onClose}
            aria-label={t("labels.close")}
            data-testid="button-lightbox-close"
            autoFocus
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="image-studio-lightbox-stage">
          <img
            src={previewUrl}
            alt={record.prompt || t("labels.generatedImage")}
            className="image-studio-lightbox-img"
            data-testid="image-studio-lightbox-img"
          />
        </div>

        <div className="image-studio-lightbox-meta">
          {record.prompt && (
            <p className="image-studio-lightbox-prompt" dir="auto">
              {record.prompt}
            </p>
          )}

          <div className="image-studio-lightbox-chips">
            <span className="image-studio-lightbox-chip" dir="ltr">
              {record.modelId}
            </span>
            <span className="image-studio-lightbox-chip" dir="ltr">
              {record.aspectRatio}
            </span>
            <span className="image-studio-lightbox-chip">
              {formattedDate}
            </span>
            {record.source === "chat-agent" && record.sourceChatId && onOpenChat && (
              <button
                type="button"
                className="image-history-chat-link"
                onClick={() => {
                  onClose();
                  onOpenChat(record.sourceChatId!);
                }}
                data-testid="button-lightbox-open-chat"
              >
                <MessageCircle size={13} aria-hidden="true" />
                <span>
                  {record.sourceChatTitle
                    ? `${t("imageStudio.openChat")}: ${record.sourceChatTitle}`
                    : t("imageStudio.openChat")}
                </span>
              </button>
            )}
          </div>

          <div className="image-studio-lightbox-actions">
            <button
              type="button"
              className="image-studio-lightbox-btn is-primary"
              disabled={downloading}
              onClick={() => onDownload(record)}
              data-testid="button-lightbox-download"
            >
              <Download size={16} aria-hidden="true" />
              <span>{downloading ? t("labels.downloading") : t("labels.download")}</span>
            </button>

            <button
              type="button"
              className="image-studio-lightbox-btn"
              onClick={() => {
                onClose();
                onEdit(record);
              }}
              data-testid="button-lightbox-edit"
            >
              <Pencil size={16} aria-hidden="true" />
              <span>{t("imageStudio.editThisImage")}</span>
            </button>

            <button
              type="button"
              className={`image-studio-lightbox-btn${record.savedToFactory ? " is-saved" : ""}`}
              onClick={() => onToggleSave(record)}
              data-testid="button-lightbox-save"
            >
              <Bookmark
                size={16}
                fill={record.savedToFactory ? "currentColor" : "none"}
                aria-hidden="true"
              />
              <span>
                {record.savedToFactory
                  ? t("stories.savedToFactory")
                  : t("stories.saveToFactory")}
              </span>
            </button>

            <button
              type="button"
              className="image-studio-lightbox-btn is-danger"
              onClick={() => {
                onClose();
                onDelete(record);
              }}
              data-testid="button-lightbox-delete"
            >
              <Trash2 size={16} aria-hidden="true" />
              <span>{t("imageStudio.delete")}</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
