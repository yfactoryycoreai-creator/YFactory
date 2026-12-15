import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Bookmark,
  Camera,
  Download,
  History,
  Image as ImageIcon,
  ImagePlus,
  Images,
  LoaderCircle,
  MessageCircle,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import ImageStudioLightbox from "@/components/imageStudio/ImageStudioLightbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { GeneratorSettings } from "@/lib/generationStorage";
import {
  E2EE_VAULT_UPDATED_EVENT,
  listBrowserVaultKeys,
  type BrowserVaultKeyMetadata,
} from "@/lib/e2eeBrowserVault";
import {
  buildImageStudioModelOptions,
  resolveSelectedImageModelValue,
} from "@/lib/imageStudio/imageProviderModels";
import {
  createStudioRecordDisplayUrl,
  deleteStudioImage,
  IMAGE_STUDIO_UPDATED_EVENT,
  listStudioImages,
  migrateLegacyLocalStorageImages,
  studioImageToFile,
  toggleStudioImageSaved,
  type ImageStudioFilter,
  type ImageStudioMode,
  type ImageStudioRecord,
} from "@/lib/imageStudio/imageStore";
import "./image-studio.css";

type ImageStudioPanelProps = {
  locale: string;
  isRtl: boolean;
  prompt: string;
  onPromptChange: (value: string) => void;
  generatorSettings: GeneratorSettings;
  onSettingsChange: (updater: (cur: GeneratorSettings) => GeneratorSettings) => void;
  isImageGenerating: boolean;
  onGenerate: () => void;
  imageError: string;
  statusMessage: string;
  imageEditFile: File | null;
  imageEditPreviewUrl: string;
  imageEditPrompt: string;
  onImageEditPromptChange: (value: string) => void;
  onSelectEditFile: (file: File | undefined) => void;
  onOpenCamera: () => void;
  isImageEditing: boolean;
  onGenerateEdit: () => void;
  imageEditError: string;
  onDownloadRecord: (record: ImageStudioRecord, previewUrl: string) => void;
  downloadingRecordId: string | null;
  highlightedImageId?: string | null;
  onClearHighlightedImage?: () => void;
  onOpenChat?: (chatId: string) => void;
};

const CHARACTER_LIMIT = 20_000;

export default function ImageStudioPanel({
  locale,
  isRtl,
  prompt,
  onPromptChange,
  generatorSettings,
  onSettingsChange,
  isImageGenerating,
  onGenerate,
  imageError,
  statusMessage,
  imageEditFile,
  imageEditPreviewUrl,
  imageEditPrompt,
  onImageEditPromptChange,
  onSelectEditFile,
  onOpenCamera,
  isImageEditing,
  onGenerateEdit,
  imageEditError,
  onDownloadRecord,
  downloadingRecordId,
  highlightedImageId,
  onClearHighlightedImage,
  onOpenChat,
}: ImageStudioPanelProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<ImageStudioMode>("create");
  const [records, setRecords] = useState<ImageStudioRecord[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<ImageStudioFilter>("all");
  const [recentPickerOpen, setRecentPickerOpen] = useState(false);
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Manage blob: preview URLs cleanly and revoke on removal or unmount
  const urlCacheRef = useRef(
    new Map<string, { url: string; isObjectUrl: boolean; blobRef?: Blob }>(),
  );
  const [urlMapVersion, setUrlMapVersion] = useState(0);

  const syncUrlsForRecords = useCallback((nextRecords: ImageStudioRecord[]) => {
    const cache = urlCacheRef.current;
    const validIds = new Set(nextRecords.map((r) => r.id));

    for (const [id, entry] of cache.entries()) {
      if (!validIds.has(id)) {
        if (entry.isObjectUrl) URL.revokeObjectURL(entry.url);
        cache.delete(id);
      }
    }

    for (const rec of nextRecords) {
      const existing = cache.get(rec.id);
      if (existing && existing.blobRef === rec.blob) continue;
      if (existing?.isObjectUrl) URL.revokeObjectURL(existing.url);
      const created = createStudioRecordDisplayUrl(rec);
      if (created) {
        cache.set(rec.id, { ...created, blobRef: rec.blob });
      } else {
        cache.delete(rec.id);
      }
    }
    setUrlMapVersion((v) => v + 1);
  }, []);

  const refreshRecords = useCallback(async () => {
    const items = await listStudioImages({ filter: "all" });
    setRecords(items);
    syncUrlsForRecords(items);
  }, [syncUrlsForRecords]);

  useEffect(() => {
    let active = true;
    void (async () => {
      await migrateLegacyLocalStorageImages();
      if (!active) return;
      await refreshRecords();
    })();

    const onUpdated = () => {
      void refreshRecords();
    };
    window.addEventListener(IMAGE_STUDIO_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.removeEventListener(IMAGE_STUDIO_UPDATED_EVENT, onUpdated);
    };
  }, [refreshRecords]);

  useEffect(() => {
    return () => {
      for (const entry of urlCacheRef.current.values()) {
        if (entry.isObjectUrl) URL.revokeObjectURL(entry.url);
      }
      urlCacheRef.current.clear();
    };
  }, []);

  // Auto-open Lightbox when navigated directly from Chat Agent ("Open in Image")
  useEffect(() => {
    if (!highlightedImageId) return;
    const hit = records.find((r) => r.id === highlightedImageId);
    if (hit) {
      setLightboxId(hit.id);
      onClearHighlightedImage?.();
    }
  }, [highlightedImageId, records, onClearHighlightedImage]);

  const getPreviewUrl = useCallback(
    (id: string) => {
      void urlMapVersion;
      return urlCacheRef.current.get(id)?.url ?? "";
    },
    [urlMapVersion],
  );

  const filteredHistory = useMemo(() => {
    if (historyFilter === "chat-agent") {
      return records.filter((r) => r.source === "chat-agent");
    }
    if (historyFilter === "saved") {
      return records.filter((r) => r.savedToFactory);
    }
    return records;
  }, [records, historyFilter]);

  const lightboxRecord = useMemo(
    () => (lightboxId ? records.find((r) => r.id === lightboxId) ?? null : null),
    [lightboxId, records],
  );

  const handleToggleSave = useCallback(async (record: ImageStudioRecord) => {
    const updated = await toggleStudioImageSaved(record.id);
    if (updated) {
      setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    }
  }, []);

  const handleDelete = useCallback(async (record: ImageStudioRecord) => {
    await deleteStudioImage(record.id);
    setRecords((prev) => prev.filter((r) => r.id !== record.id));
    setLightboxId((cur) => (cur === record.id ? null : cur));
  }, []);

  const handleEditRecord = useCallback(
    async (record: ImageStudioRecord) => {
      const file = await studioImageToFile(record);
      if (!file) return;
      onSelectEditFile(file);
      setMode("edit");
      setRecentPickerOpen(false);
      setHistoryOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [onSelectEditFile],
  );

  const [vaultKeys, setVaultKeys] = useState<BrowserVaultKeyMetadata[]>([]);

  const refreshVaultKeys = useCallback(async () => {
    try {
      const keys = await listBrowserVaultKeys();
      setVaultKeys(keys);
    } catch {
      // Signed-out or offline state falls back cleanly to Auto + Pollinations
      setVaultKeys([]);
    }
  }, []);

  useEffect(() => {
    void refreshVaultKeys();
    const onVaultChange = () => {
      void refreshVaultKeys();
    };
    const onFocus = () => {
      void refreshVaultKeys();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshVaultKeys();
      }
    };
    window.addEventListener(E2EE_VAULT_UPDATED_EVENT, onVaultChange);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener(E2EE_VAULT_UPDATED_EVENT, onVaultChange);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refreshVaultKeys]);

  const createModelOptions = useMemo(
    () =>
      buildImageStudioModelOptions(vaultKeys, {
        autoLabel: t("imageStudio.modelAuto"),
        mode: "create",
      }),
    [vaultKeys, t],
  );

  const editModelOptions = useMemo(
    () =>
      buildImageStudioModelOptions(vaultKeys, {
        autoLabel: t("imageStudio.modelAuto"),
        mode: "edit",
      }),
    [vaultKeys, t],
  );

  const activeModelOptions =
    mode === "edit" ? editModelOptions : createModelOptions;

  const resolvedModelValue = useMemo(
    () => resolveSelectedImageModelValue(generatorSettings.modelId, activeModelOptions),
    [generatorSettings.modelId, activeModelOptions],
  );

  const ratioOptions = [
    { value: "1:1", label: "1:1" },
    { value: "9:16", label: "9:16" },
    { value: "16:9", label: "16:9" },
    { value: "3:4", label: "3:4" },
  ];

  const countOptions = [
    { value: "1", label: t("options.imageCountOne") },
    { value: "2", label: t("options.imageCountTwo") },
    { value: "4", label: t("options.imageCountFour") },
  ];

  const renderGalleryCard = (rec: ImageStudioRecord, showOpenChatLink: boolean) => {
    const previewUrl = getPreviewUrl(rec.id);
    const isDownloading = downloadingRecordId === rec.id;
    return (
      <article
        key={rec.id}
        className={`image-studio-card-tile${highlightedImageId === rec.id ? " is-highlighted" : ""}`}
        data-testid={`studio-image-card-${rec.id}`}
      >
        <button
          type="button"
          className="image-studio-thumb-btn"
          onClick={() => setLightboxId(rec.id)}
          aria-label={rec.prompt || t("labels.generatedImage")}
          data-testid={`studio-image-thumb-${rec.id}`}
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={rec.prompt || t("labels.generatedImage")}
              className="image-studio-thumb-img"
              loading="lazy"
            />
          ) : (
            <ImageIcon size={24} aria-hidden="true" />
          )}
          {rec.source === "chat-agent" && (
            <span className="image-studio-chat-chip" dir="auto">
              <MessageCircle size={11} aria-hidden="true" />
              <span>{rec.sourceChatTitle || t("imageStudio.fromChat")}</span>
            </span>
          )}
        </button>

        {showOpenChatLink && rec.source === "chat-agent" && rec.sourceChatId && onOpenChat && (
          <div style={{ padding: "6px 8px 0" }}>
            <button
              type="button"
              className="image-history-chat-link"
              onClick={() => {
                setHistoryOpen(false);
                onOpenChat(rec.sourceChatId!);
              }}
              data-testid={`button-history-open-chat-${rec.id}`}
            >
              <MessageCircle size={12} aria-hidden="true" />
              <span>{t("imageStudio.openChat")}</span>
            </button>
          </div>
        )}

        <div className="image-studio-tile-bar">
          <button
            type="button"
            className={`image-studio-icon-btn${rec.savedToFactory ? " is-saved" : ""}`}
            aria-label={
              rec.savedToFactory
                ? t("stories.savedToFactory")
                : t("stories.saveToFactory")
            }
            aria-pressed={rec.savedToFactory}
            title={
              rec.savedToFactory
                ? t("stories.savedToFactory")
                : t("stories.saveToFactory")
            }
            onClick={() => void handleToggleSave(rec)}
            data-testid={`button-save-studio-${rec.id}`}
          >
            <Bookmark
              size={16}
              fill={rec.savedToFactory ? "currentColor" : "none"}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            className="image-studio-icon-btn"
            aria-label={t("labels.download")}
            title={t("labels.download")}
            disabled={isDownloading || !previewUrl}
            onClick={() => previewUrl && onDownloadRecord(rec, previewUrl)}
            data-testid={`button-download-studio-${rec.id}`}
          >
            {isDownloading ? (
              <LoaderCircle size={16} className="loading-spinner" aria-hidden="true" />
            ) : (
              <Download size={16} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="image-studio-icon-btn is-danger"
            aria-label={t("imageStudio.delete")}
            title={t("imageStudio.delete")}
            onClick={() => void handleDelete(rec)}
            data-testid={`button-delete-studio-${rec.id}`}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="image-studio" data-testid="image-studio-panel">
      {/* Top Studio Bar: Create | Edit segmented switch + circular Image History button */}
      <div className="image-studio-bar">
        <div
          className="image-studio-segment"
          role="tablist"
          aria-label={t("imageStudio.modeSwitch")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "create"}
            className={`image-studio-segment-btn${mode === "create" ? " is-active" : ""}`}
            onClick={() => setMode("create")}
            data-testid="tab-image-mode-create"
          >
            <ImageIcon size={16} aria-hidden="true" />
            <span>{t("imageStudio.modeCreate")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "edit"}
            className={`image-studio-segment-btn${mode === "edit" ? " is-active" : ""}`}
            onClick={() => setMode("edit")}
            data-testid="tab-image-mode-edit"
          >
            <Pencil size={15} aria-hidden="true" />
            <span>{t("imageStudio.modeEdit")}</span>
          </button>
        </div>

        <button
          type="button"
          className="image-studio-history-btn"
          aria-label={t("imageStudio.historyTitle")}
          title={t("imageStudio.historyTitle")}
          onClick={() => setHistoryOpen(true)}
          data-testid="button-image-history"
        >
          <History size={18} aria-hidden="true" />
          {records.length > 0 && (
            <span className="image-studio-history-badge">
              {records.length > 99 ? "99+" : records.length}
            </span>
          )}
        </button>
      </div>

      {/* CREATE MODE */}
      {mode === "create" ? (
        <section className="image-studio-card" aria-label={t("imageStudio.modeCreate")}>
          <div className="image-studio-textarea-wrap">
            <textarea
              className="image-studio-textarea"
              value={prompt}
              maxLength={CHARACTER_LIMIT}
              onChange={(event) => onPromptChange(event.currentTarget.value)}
              placeholder={t("prompt.image")}
              aria-label={t("labels.prompt")}
              data-testid="input-generation-prompt"
            />
            <div className="image-studio-char-count" aria-live="polite" data-testid="text-character-count">
              {t("labels.characterCount", { count: prompt.length, max: CHARACTER_LIMIT })}
            </div>
          </div>

          <div className="image-studio-controls-row" data-testid="image-controls">
            <div className="image-studio-control-field">
              <label className="image-studio-control-label" htmlFor="image-model">
                {t("imageStudio.modelLabel")}
              </label>
              <Select
                dir={isRtl ? "rtl" : "ltr"}
                value={resolvedModelValue}
                onValueChange={(value) =>
                  onSettingsChange((cur) => ({
                    ...cur,
                    modelId: value,
                  }))
                }
              >
                <SelectTrigger
                  className="image-studio-select-trigger"
                  id="image-model"
                  data-testid="select-image-model"
                  aria-label={t("imageStudio.modelLabel")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  align="start"
                  collisionPadding={12}
                  className="custom-select-content image-studio-select-content is-model"
                >
                  {createModelOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="custom-select-item">
                      <span className="image-studio-model-opt">
                        <span
                          className={`image-studio-model-dot is-${opt.status}`}
                          aria-hidden="true"
                        />
                        <span className="image-studio-model-opt-text">{opt.label}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="image-studio-control-field">
              <label className="image-studio-control-label" htmlFor="image-ratio">
                {t("imageStudio.aspectRatioLabel")}
              </label>
              <Select
                dir={isRtl ? "rtl" : "ltr"}
                value={generatorSettings.aspectRatio}
                onValueChange={(value) =>
                  onSettingsChange((cur) => ({
                    ...cur,
                    aspectRatio: value as GeneratorSettings["aspectRatio"],
                  }))
                }
              >
                <SelectTrigger
                  className="image-studio-select-trigger"
                  id="image-ratio"
                  data-testid="select-image-ratio"
                  aria-label={t("imageStudio.aspectRatioLabel")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  align="center"
                  collisionPadding={12}
                  className="custom-select-content image-studio-select-content is-compact"
                >
                  {ratioOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="custom-select-item">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="image-studio-control-field">
              <label className="image-studio-control-label" htmlFor="image-count">
                {t("imageStudio.countLabel")}
              </label>
              <Select
                dir={isRtl ? "rtl" : "ltr"}
                value={generatorSettings.imageCount}
                onValueChange={(value) =>
                  onSettingsChange((cur) => ({
                    ...cur,
                    imageCount: value as GeneratorSettings["imageCount"],
                  }))
                }
              >
                <SelectTrigger
                  className="image-studio-select-trigger"
                  id="image-count"
                  data-testid="select-image-count"
                  aria-label={t("labels.imageCount")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  align="end"
                  collisionPadding={12}
                  className="custom-select-content image-studio-select-content is-compact"
                >
                  {countOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="custom-select-item">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <button
            type="button"
            className="image-studio-primary-btn"
            onClick={onGenerate}
            disabled={isImageGenerating || !prompt.trim()}
            aria-busy={isImageGenerating}
            data-testid="button-generate"
          >
            {isImageGenerating && (
              <LoaderCircle className="loading-spinner" size={18} aria-hidden="true" />
            )}
            <span>
              {isImageGenerating ? t("generate.imageLoading") : t("generate.button")}
            </span>
          </button>

          {imageError && (
            <div className="notice notice-error" role="alert" data-testid="image-generation-error">
              {imageError}
            </div>
          )}
          {statusMessage && (
            <div className="notice" role="status" aria-live="polite" data-testid="status-response">
              {statusMessage}
            </div>
          )}
        </section>
      ) : (
        /* EDIT MODE */
        <section className="image-studio-card" aria-label={t("imageStudio.modeEdit")} data-testid="image-edit-panel">
          <input
            ref={fileInputRef}
            className="visually-hidden"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            aria-label={t("imageEdit.reference")}
            data-testid="input-image-edit-reference"
            onChange={(event) => {
              onSelectEditFile(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />

          <div className="image-studio-ref-actions">
            <button
              type="button"
              className="image-studio-ref-btn"
              onClick={onOpenCamera}
              disabled={isImageEditing}
              data-testid="button-image-edit-camera"
            >
              <Camera size={16} aria-hidden="true" />
              <span>{t("imageStudio.camera")}</span>
            </button>
            <button
              type="button"
              className="image-studio-ref-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImageEditing}
              data-testid="button-image-edit-upload"
            >
              <ImagePlus size={16} aria-hidden="true" />
              <span>{t("imageStudio.gallery")}</span>
            </button>
            <button
              type="button"
              className="image-studio-ref-btn"
              onClick={() => setRecentPickerOpen(true)}
              disabled={isImageEditing || records.length === 0}
              data-testid="button-image-edit-pick-recent"
            >
              <Images size={16} aria-hidden="true" />
              <span>{t("imageStudio.pickFromRecent")}</span>
            </button>
          </div>

          {imageEditFile && imageEditPreviewUrl && (
            <div className="image-studio-ref-preview" data-testid="image-edit-ref-preview">
              <img
                src={imageEditPreviewUrl}
                alt={t("imageEdit.original")}
                className="image-studio-ref-thumb"
              />
              <div className="image-studio-ref-meta">
                <span className="image-studio-ref-name" dir="ltr">
                  {imageEditFile.name}
                </span>
                <span className="image-studio-ref-sub">
                  {t("imageStudio.referenceReady")}
                </span>
              </div>
              <button
                type="button"
                className="image-studio-ref-remove"
                aria-label={t("imageStudio.removeReference")}
                onClick={() => onSelectEditFile(undefined)}
                data-testid="button-image-edit-remove-ref"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="image-studio-edit-model-row">
            <label className="image-studio-control-label" htmlFor="image-edit-model">
              {t("imageStudio.modelLabel")}
            </label>
            <Select
              dir={isRtl ? "rtl" : "ltr"}
              value={resolvedModelValue}
              onValueChange={(value) =>
                onSettingsChange((cur) => ({
                  ...cur,
                  modelId: value,
                }))
              }
            >
              <SelectTrigger
                className="image-studio-select-trigger"
                id="image-edit-model"
                data-testid="select-image-edit-model"
                aria-label={t("imageStudio.modelLabel")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                align="start"
                collisionPadding={12}
                className="custom-select-content image-studio-select-content is-model"
              >
                {editModelOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="custom-select-item">
                    <span className="image-studio-model-opt">
                      <span
                        className={`image-studio-model-dot is-${opt.status}`}
                        aria-hidden="true"
                      />
                      <span className="image-studio-model-opt-text">{opt.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="image-studio-textarea-wrap">
            <textarea
              id="image-edit-prompt"
              className="image-studio-textarea"
              value={imageEditPrompt}
              maxLength={CHARACTER_LIMIT}
              onChange={(event) => onImageEditPromptChange(event.currentTarget.value)}
              placeholder={t("imageEdit.promptPlaceholder")}
              aria-label={t("imageEdit.prompt")}
              data-testid="input-image-edit-prompt"
            />
          </div>

          <button
            type="button"
            className="image-studio-primary-btn"
            onClick={onGenerateEdit}
            disabled={isImageEditing || !imageEditFile || !imageEditPrompt.trim()}
            aria-busy={isImageEditing}
            data-testid="button-image-edit-generate"
          >
            {isImageEditing && (
              <LoaderCircle className="loading-spinner" size={18} aria-hidden="true" />
            )}
            <span>
              {isImageEditing ? t("imageEdit.loading") : t("imageEdit.generate")}
            </span>
          </button>

          {imageEditError && (
            <div className="notice notice-error" role="alert" data-testid="image-edit-error">
              {imageEditError}
            </div>
          )}
        </section>
      )}

      {/* GALLERY-FIRST RECENT GENERATIONS GRID */}
      <div className="image-studio-gallery-head">
        <h2>{t("labels.recentGenerations")}</h2>
        <span className="image-studio-gallery-count" data-testid="recent-generations-count">
          {records.length}
        </span>
      </div>

      {records.length === 0 ? (
        <div className="image-studio-empty" data-testid="results-grid-empty">
          <ImageIcon size={24} aria-hidden="true" />
          <span>{t("imageStudio.emptyGallery")}</span>
        </div>
      ) : (
        <section
          className="image-studio-grid"
          aria-label={`${t("tabs.image")} — ${t("labels.results")}`}
          data-testid="results-grid"
        >
          {records.slice(0, 12).map((rec) => renderGalleryCard(rec, false))}
        </section>
      )}

      {/* IMAGE HISTORY / LIBRARY DRAWER (SmoothBottomSheet + useModalHistory) */}
      <SmoothBottomSheet
        open={historyOpen}
        title={t("imageStudio.historyTitle")}
        subtitle={t("imageStudio.historyCount", { count: records.length })}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        initialHeight="tall"
        testId="image-history-drawer"
        onClose={() => setHistoryOpen(false)}
      >
        <div className="image-history-filters" role="tablist" aria-label={t("imageStudio.historyTitle")}>
          {(
            [
              { id: "all", label: t("imageStudio.filterAll") },
              { id: "chat-agent", label: t("imageStudio.filterFromChat") },
              { id: "saved", label: t("imageStudio.filterSaved") },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              role="tab"
              aria-selected={historyFilter === pill.id}
              className={`image-history-pill${historyFilter === pill.id ? " is-active" : ""}`}
              onClick={() => setHistoryFilter(pill.id)}
              data-testid={`button-history-filter-${pill.id}`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {filteredHistory.length === 0 ? (
          <div className="image-studio-empty">
            <ImageIcon size={22} aria-hidden="true" />
            <span>{t("imageStudio.emptyFilter")}</span>
          </div>
        ) : (
          <div className="image-studio-grid">
            {filteredHistory.map((rec) => renderGalleryCard(rec, true))}
          </div>
        )}
      </SmoothBottomSheet>

      {/* PICK FROM RECENT SHEET FOR EDIT MODE */}
      <SmoothBottomSheet
        open={recentPickerOpen}
        title={t("imageStudio.pickFromRecent")}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        initialHeight="compact"
        testId="image-recent-picker-sheet"
        onClose={() => setRecentPickerOpen(false)}
      >
        <div className="image-studio-grid">
          {records.slice(0, 24).map((rec) => {
            const previewUrl = getPreviewUrl(rec.id);
            return (
              <button
                key={rec.id}
                type="button"
                className="image-studio-thumb-btn"
                style={{ borderRadius: 14 }}
                onClick={() => void handleEditRecord(rec)}
                data-testid={`button-pick-recent-${rec.id}`}
              >
                {previewUrl && (
                  <img
                    src={previewUrl}
                    alt={rec.prompt || t("labels.generatedImage")}
                    className="image-studio-thumb-img"
                    loading="lazy"
                  />
                )}
              </button>
            );
          })}
        </div>
      </SmoothBottomSheet>

      {/* FULL-SCREEN PREVIEW LIGHTBOX */}
      <ImageStudioLightbox
        record={lightboxRecord}
        previewUrl={lightboxRecord ? getPreviewUrl(lightboxRecord.id) : ""}
        locale={locale}
        downloading={Boolean(lightboxRecord && downloadingRecordId === lightboxRecord.id)}
        onClose={() => setLightboxId(null)}
        onDownload={(rec) => {
          const url = getPreviewUrl(rec.id);
          if (url) onDownloadRecord(rec, url);
        }}
        onEdit={(rec) => void handleEditRecord(rec)}
        onToggleSave={(rec) => void handleToggleSave(rec)}
        onDelete={(rec) => void handleDelete(rec)}
        onOpenChat={onOpenChat}
      />
    </div>
  );
}
