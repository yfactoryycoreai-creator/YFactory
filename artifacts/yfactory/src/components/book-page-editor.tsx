import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Columns2,
  Copy,
  Download,
  FilePlus2,
  ImagePlus,
  LayoutGrid,
  LoaderCircle,
  Lock,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  Wand2,
} from "lucide-react";
import AppSelect from "@/components/app-select";
import {
  EDITORIAL_LAYOUT_SPECS,
  PAGE_SIZE_SPECS,
  type BookChapterImage,
  type BookEditorialPage,
  type BookImageFit,
  type BookImageFocalPoint,
  type BookMarginPreset,
  type BookTextAlignment,
  type EditorialPageLayout,
  type StoryAssetImage,
} from "@/lib/bookApi";
import {
  renderEditorialPageToDataUrl,
  resolveEditorialBookPages,
  type BookDraftInput,
  type BookImageCache,
  type ResolvedEditorialPage,
} from "@/lib/bookPdfEngine";
import {
  autoFixBookQualityIssues,
  estimatePageTextCapacity,
  runBookQualityCheck,
} from "@/lib/bookQualityEngine";

type BookPageEditorProps = {
  book: BookDraftInput;
  storyImages: StoryAssetImage[];
  locale: string;
  getIdToken: () => Promise<string>;
  exportProgress: { cur: number; tot: number } | null;
  onUpdateBook: (updater: (prev: BookDraftInput) => BookDraftInput) => void;
  onRebuildPages: () => void;
  onExportDirectPdf: () => void;
  onPrintPdf: () => void;
  onNotify: (msg: string) => void;
};

type ViewMode = "single" | "spread";

function formatPageBadge(
  resolved: ResolvedEditorialPage,
  isAr: boolean,
): string {
  const { page, pageNumber } = resolved;
  if (page.kind === "cover") return isAr ? "الغلاف" : "Cover";
  if (page.kind === "title_page") return isAr ? "العنوان" : "Title";
  if (page.kind === "copyright") return isAr ? "الحقوق" : "Rights";
  if (page.kind === "toc") return isAr ? "الفهرس" : "TOC";
  if (page.kind === "intro") return isAr ? "المقدمة" : "Preface";
  if (page.kind === "back_cover") return isAr ? "الختام" : "Back";
  return pageNumber !== null
    ? `${isAr ? "ص" : "P"}${pageNumber}`
    : `#${resolved.index + 1}`;
}

function getLayoutLabel(layout: EditorialPageLayout, isAr: boolean): string {
  const spec = EDITORIAL_LAYOUT_SPECS.find((l) => l.id === layout);
  if (!spec) return layout;
  return isAr ? spec.labelAr : spec.labelEn;
}

export default function BookPageEditor({
  book,
  storyImages,
  locale,
  getIdToken,
  exportProgress,
  onUpdateBook,
  onRebuildPages,
  onExportDirectPdf,
  onPrintPdf,
  onNotify,
}: BookPageEditorProps) {
  const isAr = locale.startsWith("ar");
  const isBookRtl = book.design.direction === "rtl";

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>("single");
  const [showQaPanel, setShowQaPanel] = useState(true);
  const [addImagePick, setAddImagePick] = useState("");
  const [rendering, setRendering] = useState(false);
  const [renderedUrls, setRenderedUrls] = useState<Record<string, string>>({});

  const blobCacheRef = useRef<Map<string, string>>(new Map());
  const imgCacheRef = useRef<BookImageCache>(new Map());
  const tokenRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    void getIdToken()
      .then((tok) => {
        if (active) tokenRef.current = tok;
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [getIdToken]);

  useEffect(() => {
    const blobs = blobCacheRef.current;
    return () => {
      blobs.forEach((u) => URL.revokeObjectURL(u));
      blobs.clear();
    };
  }, []);

  const resolvedPages = useMemo(() => resolveEditorialBookPages(book), [book]);
  const rawPages = useMemo(
    () => resolvedPages.map((r) => r.page),
    [resolvedPages],
  );
  const safeIdx = Math.min(selectedIdx, Math.max(0, resolvedPages.length - 1));
  const activeResolved = resolvedPages[safeIdx] ?? resolvedPages[0]!;
  const activePage = activeResolved.page;

  const qaReport = useMemo(
    () => runBookQualityCheck(book, rawPages),
    [book, rawPages],
  );

  // Determine visible pages (1 in single mode, 1-2 in spread mode; cover & back cover stand solo)
  const visiblePages = useMemo<ResolvedEditorialPage[]>(() => {
    if (viewMode === "single" || resolvedPages.length <= 1) {
      return [activeResolved];
    }
    if (safeIdx === 0) return [resolvedPages[0]!];
    if (safeIdx === resolvedPages.length - 1 && safeIdx % 2 === 1) {
      return [resolvedPages[safeIdx]!];
    }
    const pairStart = safeIdx % 2 === 1 ? safeIdx : safeIdx - 1;
    const first = resolvedPages[pairStart]!;
    const second = resolvedPages[pairStart + 1];
    return second ? [first, second] : [first];
  }, [viewMode, resolvedPages, safeIdx, activeResolved]);

  // Live 1:1 Canvas render of visible pages (debounced for smooth typing)
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setRendering(true);
      try {
        let tok = tokenRef.current;
        if (!tok) {
          tok = await getIdToken().catch(() => null);
          tokenRef.current = tok;
        }
        const nextMap: Record<string, string> = {};
        for (const item of visiblePages) {
          if (cancelled) return;
          const dataUrl = await renderEditorialPageToDataUrl(book, item, {
            dpiScale: viewMode === "spread" ? 1.0 : 1.2,
            idToken: tok,
            blobCache: blobCacheRef.current,
            imgCache: imgCacheRef.current,
          });
          nextMap[item.page.id] = dataUrl;
        }
        if (!cancelled) {
          setRenderedUrls((prev) => ({ ...prev, ...nextMap }));
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }, 160);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [book, visiblePages, viewMode, getIdToken]);

  const mutateEditorialPages = useCallback(
    (fn: (pages: BookEditorialPage[]) => BookEditorialPage[]) => {
      onUpdateBook((prev) => {
        const current = resolveEditorialBookPages(prev).map((r) => r.page);
        return { ...prev, editorialPages: fn(current) };
      });
    },
    [onUpdateBook],
  );

  const patchActivePage = useCallback(
    (patch: Partial<BookEditorialPage>) => {
      mutateEditorialPages((pages) =>
        pages.map((p, idx) => (idx === safeIdx ? { ...p, ...patch } : p)),
      );
    },
    [mutateEditorialPages, safeIdx],
  );

  const handleAddPage = (layout: EditorialPageLayout) => {
    const newId = `pg_custom_${Date.now().toString(36)}`;
    const insertAt = Math.min(resolvedPages.length, safeIdx + 1);
    const newPage: BookEditorialPage = {
      id: newId,
      kind: "editorial",
      layout,
      chapterIndex: activePage.chapterIndex ?? 0,
      chapterTitle: activePage.chapterTitle || book.chapters[0]?.title || "",
      heading:
        layout === "chapter_opener"
          ? isAr
            ? "فصل جديد"
            : "New Chapter"
          : "",
      body:
        layout === "quote_callout"
          ? ""
          : isAr
            ? "اكتب السرد القصصي هنا..."
            : "Write your story prose here...",
      quote:
        layout === "quote_callout"
          ? isAr
            ? "عبارة مميزة تبرز روح القصة..."
            : "A memorable pull-quote capturing the soul of the story..."
          : undefined,
      images: [],
      alignment: layout === "quote_callout" ? "center" : "justify",
    };
    mutateEditorialPages((pages) => [
      ...pages.slice(0, insertAt),
      newPage,
      ...pages.slice(insertAt),
    ]);
    setSelectedIdx(insertAt);
    onNotify(isAr ? "تمت إضافة صفحة جديدة." : "New page inserted.");
  };

  const handleDuplicatePage = () => {
    if (activePage.kind !== "editorial") return;
    const clone: BookEditorialPage = {
      ...activePage,
      id: `pg_copy_${Date.now().toString(36)}`,
      images: activePage.images.map((im) => ({ ...im })),
    };
    const insertAt = safeIdx + 1;
    mutateEditorialPages((pages) => [
      ...pages.slice(0, insertAt),
      clone,
      ...pages.slice(insertAt),
    ]);
    setSelectedIdx(insertAt);
    onNotify(isAr ? "تم تكرار الصفحة." : "Page duplicated.");
  };

  const handleDeletePage = () => {
    if (activePage.kind !== "editorial" || resolvedPages.length <= 2) return;
    mutateEditorialPages((pages) => pages.filter((_, idx) => idx !== safeIdx));
    setSelectedIdx((i) => Math.max(0, i - 1));
    onNotify(isAr ? "تم حذف الصفحة." : "Page deleted.");
  };

  const handleMovePage = (delta: -1 | 1) => {
    const target = safeIdx + delta;
    if (target < 1 || target >= resolvedPages.length) return;
    if (
      resolvedPages[safeIdx]?.page.kind !== "editorial" ||
      resolvedPages[target]?.page.kind !== "editorial"
    ) {
      return;
    }
    mutateEditorialPages((pages) => {
      const next = [...pages];
      const temp = next[safeIdx]!;
      next[safeIdx] = next[target]!;
      next[target] = temp;
      return next;
    });
    setSelectedIdx(target);
  };

  const handleAssignImageToPage = (storyImageId: string) => {
    const found = storyImages.find((im) => im.id === storyImageId);
    if (!found) return;
    const nextImg: BookChapterImage = {
      imageId: found.id,
      storyId: found.storyId,
      url: found.url,
      caption: found.narration ? found.narration.slice(0, 120) : "",
      scale: 1,
      fit: "cover",
      focalPoint: "center",
    };
    const nextImages = [...activePage.images, nextImg].slice(0, 3);
    const nextLayout: EditorialPageLayout =
      activePage.layout === "text_only"
        ? "image_top_text_bottom"
        : nextImages.length >= 2 && activePage.layout !== "hero_plus_gallery"
          ? "hero_plus_gallery"
          : activePage.layout;
    patchActivePage({ images: nextImages, layout: nextLayout });
    setAddImagePick("");
  };

  const handleUpdatePageImage = (
    imgIdx: number,
    patch: Partial<BookChapterImage>,
  ) => {
    const next = activePage.images.map((im, i) =>
      i === imgIdx ? { ...im, ...patch } : im,
    );
    patchActivePage({ images: next });
  };

  const handleRemovePageImage = (imgIdx: number) => {
    const next = activePage.images.filter((_, i) => i !== imgIdx);
    patchActivePage({
      images: next,
      layout: next.length === 0 && activePage.layout === "full_bleed_image"
        ? "text_only"
        : activePage.layout,
    });
  };

  const handleMovePageImage = (imgIdx: number, delta: -1 | 1) => {
    const target = imgIdx + delta;
    if (target < 0 || target >= activePage.images.length) return;
    const next = [...activePage.images];
    const tmp = next[imgIdx]!;
    next[imgIdx] = next[target]!;
    next[target] = tmp;
    patchActivePage({ images: next });
  };

  const handleAutoFixQa = () => {
    const fixed = autoFixBookQualityIssues(book, rawPages);
    onUpdateBook((prev) => ({
      ...prev,
      design: fixed.design,
      editorialPages: fixed.pages,
    }));
    onNotify(
      fixed.fixedCount > 0
        ? isAr
          ? `تم إصلاح ${fixed.fixedCount} ملاحظة جودة تلقائياً.`
          : `Auto-fixed ${fixed.fixedCount} quality issue(s).`
        : isAr
          ? "لا توجد مشاكل قابلة للإصلاح التلقائي."
          : "No auto-fixable issues remaining.",
    );
  };

  const sizeSpec = PAGE_SIZE_SPECS[book.design.pageSize];
  const pageAspect = `${sizeSpec.widthPt} / ${sizeSpec.heightPt}`;
  const activeCapacity = estimatePageTextCapacity(book, activePage);
  const bodyLen = (activePage.body || "").length;
  const isOverflowing = activePage.kind === "editorial" && bodyLen > activeCapacity * 1.05;

  const stepPrev = () => {
    if (viewMode === "spread" && safeIdx > 1) {
      setSelectedIdx(Math.max(0, safeIdx - 2));
    } else {
      setSelectedIdx(Math.max(0, safeIdx - 1));
    }
  };

  const stepNext = () => {
    if (viewMode === "spread" && safeIdx === 0) {
      setSelectedIdx(Math.min(resolvedPages.length - 1, 1));
    } else if (viewMode === "spread") {
      setSelectedIdx(Math.min(resolvedPages.length - 1, safeIdx + 2));
    } else {
      setSelectedIdx(Math.min(resolvedPages.length - 1, safeIdx + 1));
    }
  };

  return (
    <div className="bp-studio-root">
      {/* ==================== TOP LIVE TOOLBAR ==================== */}
      <div className="bp-panel bp-studio-toolbar">
        <div className="bp-head-row">
          <div className="bp-row">
            <button
              type="button"
              className={`bp-btn${viewMode === "single" ? " is-primary" : ""}`}
              onClick={() => setViewMode("single")}
              data-testid="button-preview-single"
            >
              <Square size={14} />
              <span>{isAr ? "صفحة منفردة" : "Single Page"}</span>
            </button>
            <button
              type="button"
              className={`bp-btn${viewMode === "spread" ? " is-primary" : ""}`}
              onClick={() => setViewMode("spread")}
              data-testid="button-preview-spread"
            >
              <Columns2 size={14} />
              <span>{isAr ? "صفحات متقابلة" : "Book Spread"}</span>
            </button>
            <button
              type="button"
              className="bp-btn"
              onClick={onRebuildPages}
              title={
                isAr
                  ? "إعادة توزيع جميع الصفحات تلقائياً من الفصول"
                  : "Rebuild editorial layout automatically from chapters"
              }
            >
              <RefreshCw size={14} />
              <span>{isAr ? "توزيع ذكي تلقائي" : "Auto-Layout All"}</span>
            </button>
          </div>

          <div className="bp-row">
            <button
              type="button"
              className="bp-btn is-primary"
              disabled={Boolean(exportProgress)}
              onClick={onExportDirectPdf}
              data-testid="button-studio-export-pdf"
            >
              {exportProgress ? (
                <LoaderCircle className="loading-spinner" size={15} />
              ) : (
                <Download size={15} />
              )}
              <span>
                {exportProgress
                  ? isAr
                    ? `جاري تصدير ${exportProgress.cur}/${exportProgress.tot}...`
                    : `Exporting ${exportProgress.cur}/${exportProgress.tot}...`
                  : isAr
                    ? "تصدير PDF مطابق 100%"
                    : "Download Exact PDF"}
              </span>
            </button>
            <button
              type="button"
              className="bp-btn"
              onClick={onPrintPdf}
              data-testid="button-studio-print-pdf"
            >
              <Printer size={15} />
              <span>{isAr ? "طباعة / Vector PDF" : "Print / Vector PDF"}</span>
            </button>
          </div>
        </div>

        {/* Page navigation + live stats strip */}
        <div className="bp-head-row">
          <div className="bp-row">
            <button
              type="button"
              className="bp-btn"
              disabled={safeIdx <= 0}
              onClick={stepPrev}
            >
              {isAr ? <ArrowRight size={14} /> : <ArrowLeft size={14} />}
              <span>{isAr ? "السابق" : "Prev"}</span>
            </button>
            <span className="bp-page-counter">
              {isAr
                ? `صفحة ${safeIdx + 1} من ${resolvedPages.length}`
                : `Page ${safeIdx + 1} of ${resolvedPages.length}`}
            </span>
            <button
              type="button"
              className="bp-btn"
              disabled={safeIdx >= resolvedPages.length - 1}
              onClick={stepNext}
            >
              <span>{isAr ? "التالي" : "Next"}</span>
              {isAr ? <ArrowLeft size={14} /> : <ArrowRight size={14} />}
            </button>
          </div>

          <div className="bp-row">
            <span className="bp-stat-chip">
              <BookOpen size={13} />
              <span>
                {qaReport.stats.wordCount.toLocaleString()}{" "}
                {isAr ? "كلمة" : "words"}
              </span>
            </span>
            <span className="bp-stat-chip">
              <LayoutGrid size={13} />
              <span>
                {qaReport.stats.uniqueLayoutsUsed}{" "}
                {isAr ? "تخطيطات" : "layouts"}
              </span>
            </span>
            <button
              type="button"
              className={`bp-qa-pill is-${qaReport.grade}`}
              onClick={() => setShowQaPanel((v) => !v)}
              data-testid="button-toggle-qa"
            >
              {qaReport.grade === "ready" ? (
                <CheckCircle2 size={14} />
              ) : (
                <AlertTriangle size={14} />
              )}
              <span>
                {isAr ? `الجودة ${qaReport.score}%` : `QA ${qaReport.score}%`}
                {qaReport.issues.length > 0 ? ` (${qaReport.issues.length})` : ""}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* ==================== LIVE 1:1 CANVAS PREVIEW STAGE ==================== */}
      <div className="bp-panel bp-live-stage-panel">
        <div
          className={`bp-live-spread${visiblePages.length === 2 ? " is-two-up" : ""}`}
          dir={isBookRtl ? "rtl" : "ltr"}
        >
          {visiblePages.map((item) => {
            const imgSrc = renderedUrls[item.page.id];
            const isSelected = item.index === safeIdx;
            return (
              <div
                key={item.page.id}
                role="button"
                tabIndex={0}
                className={`bp-live-canvas-card${isSelected ? " is-selected" : ""}`}
                style={{ aspectRatio: pageAspect }}
                onClick={() => setSelectedIdx(item.index)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedIdx(item.index);
                  }
                }}
              >
                {imgSrc ? (
                  <img
                    src={imgSrc}
                    alt={`${book.title} - ${item.index + 1}`}
                    className="bp-live-canvas-img"
                  />
                ) : (
                  <div className="bp-live-placeholder">
                    <LoaderCircle className="loading-spinner" size={22} />
                    <span>
                      {isAr ? "جارٍ تجهيز المعاينة الحقيقية..." : "Rendering exact page..."}
                    </span>
                  </div>
                )}
                <span className="bp-live-badge">
                  {formatPageBadge(item, isAr)} ·{" "}
                  {item.page.kind === "editorial"
                    ? getLayoutLabel(item.page.layout, isAr)
                    : item.page.kind}
                </span>
                {rendering && isSelected && (
                  <span className="bp-live-syncing">
                    <LoaderCircle className="loading-spinner" size={12} />
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Filmstrip Page Navigator */}
        <div className="bp-filmstrip" aria-label={isAr ? "شريط الصفحات" : "Page filmstrip"}>
          {resolvedPages.map((item) => {
            const hasIssue = qaReport.issues.some((q) => q.pageIndex === item.index);
            return (
              <button
                key={item.page.id}
                type="button"
                className={`bp-film-item${item.index === safeIdx ? " is-active" : ""}${hasIssue ? " has-issue" : ""}`}
                onClick={() => setSelectedIdx(item.index)}
              >
                <strong>{formatPageBadge(item, isAr)}</strong>
                <span>
                  {item.page.kind === "editorial"
                    ? getLayoutLabel(item.page.layout, isAr).split("·")[0]?.trim()
                    : formatPageBadge(item, isAr)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================== INTERACTIVE PAGE EDITOR ==================== */}
      <div className="bp-panel">
        <div className="bp-head-row">
          <div>
            <h3 className="bp-section-title">
              {isAr
                ? `محرر الصفحة ${safeIdx + 1} (${formatPageBadge(activeResolved, true)})`
                : `Page ${safeIdx + 1} Editor (${formatPageBadge(activeResolved, false)})`}
            </h3>
            <p className="bp-section-sub">
              {isAr
                ? "أي تعديل هنا ينعكس فوراً في المعاينة الحقيقية ويُصدَّر بنفس الشكل في ملف PDF."
                : "Changes update the live preview immediately and export identically to PDF."}
            </p>
          </div>

          <div className="bp-row">
            <button
              type="button"
              className="bp-btn"
              onClick={() => handleAddPage("text_only")}
              title={isAr ? "إضافة صفحة نصية" : "Add text page"}
            >
              <FilePlus2 size={14} />
              <span>{isAr ? "+ صفحة نصية" : "+ Text Page"}</span>
            </button>
            <button
              type="button"
              className="bp-btn"
              onClick={() => handleAddPage("quote_callout")}
              title={isAr ? "إضافة صفحة اقتباس" : "Add quote page"}
            >
              <Sparkles size={14} />
              <span>{isAr ? "+ اقتباس" : "+ Quote"}</span>
            </button>
            {activePage.kind === "editorial" && (
              <>
                <button
                  type="button"
                  className="bp-btn"
                  onClick={() => handleMovePage(-1)}
                  disabled={safeIdx <= 1}
                  title={isAr ? "تحريك الصفحة لأعلى" : "Move page earlier"}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  className="bp-btn"
                  onClick={() => handleMovePage(1)}
                  disabled={safeIdx >= resolvedPages.length - 1}
                  title={isAr ? "تحريك الصفحة لأسفل" : "Move page later"}
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="bp-btn"
                  onClick={handleDuplicatePage}
                  title={isAr ? "تكرار الصفحة" : "Duplicate page"}
                >
                  <Copy size={14} />
                </button>
                <button
                  type="button"
                  className="bp-btn"
                  onClick={() => patchActivePage({ locked: !activePage.locked })}
                  title={
                    isAr
                      ? "تثبيت تخطيط الصفحة عند الإصلاح التلقائي"
                      : "Lock layout from auto-reflow"
                  }
                >
                  {activePage.locked ? <Lock size={14} /> : <Unlock size={14} />}
                </button>
                <button
                  type="button"
                  className="bp-btn is-danger"
                  onClick={handleDeletePage}
                  title={isAr ? "حذف الصفحة" : "Delete page"}
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </div>
        </div>

        {activePage.kind !== "editorial" && activePage.kind !== "intro" && activePage.kind !== "back_cover" ? (
          <div className="bp-muted-box">
            {isAr
              ? "هذه صفحة هيكلية (غلاف / صفحة عنوان / حقوق / فهرس). يمكنك تعديل بياناتها من تبويب «الإعداد والسرد» أو الانتقال إلى أي صفحة داخلية لتحرير تخطيطها ونصها."
              : "This is a structural book page (Cover / Title / Copyright / TOC). Edit its metadata in the Setup tab, or select any interior editorial page to customize layout and prose."}
          </div>
        ) : (
          <>
            {activePage.kind === "editorial" && (
              <div className="bp-grid-3">
                <div className="bp-field">
                  <label>{isAr ? "تخطيط الصفحة (10 تخطيطات)" : "Page Layout (10 Editorial Layouts)"}</label>
                  <AppSelect
                    title={isAr ? "تخطيط الصفحة" : "Page Layout"}
                    value={activePage.layout}
                    dir={isAr ? "rtl" : "ltr"}
                    options={EDITORIAL_LAYOUT_SPECS.map((sp) => ({
                      value: sp.id,
                      label: isAr ? sp.labelAr : sp.labelEn,
                      subtitle: isAr ? sp.descAr : sp.descEn,
                    }))}
                    onChange={(val) =>
                      patchActivePage({ layout: val as EditorialPageLayout })
                    }
                  />
                </div>

                <div className="bp-field">
                  <label>{isAr ? "هوامش هذه الصفحة" : "Page Margins"}</label>
                  <AppSelect
                    title={isAr ? "هوامش الصفحة" : "Page Margins"}
                    value={activePage.marginPreset ?? book.design.marginPreset}
                    dir={isAr ? "rtl" : "ltr"}
                    options={[
                      { value: "narrow", label: isAr ? "ضيقة" : "Narrow" },
                      { value: "standard", label: isAr ? "قياسية متوازنة" : "Standard Balanced" },
                      { value: "wide", label: isAr ? "واسعة فاخرة" : "Wide Editorial" },
                    ]}
                    onChange={(val) =>
                      patchActivePage({ marginPreset: val as BookMarginPreset })
                    }
                  />
                </div>

                <div className="bp-field">
                  <label>{isAr ? "محاذاة النص" : "Text Alignment"}</label>
                  <AppSelect
                    title={isAr ? "محاذاة النص" : "Text Alignment"}
                    value={activePage.alignment ?? "justify"}
                    dir={isAr ? "rtl" : "ltr"}
                    options={[
                      { value: "start", label: isAr ? "بداية السطر" : "Start (Natural)" },
                      { value: "justify", label: isAr ? "ضبط أدبي" : "Editorial Justified" },
                      { value: "center", label: isAr ? "توسيط" : "Centered" },
                    ]}
                    onChange={(val) =>
                      patchActivePage({ alignment: val as BookTextAlignment })
                    }
                  />
                </div>
              </div>
            )}

            <div className="bp-grid-2">
              <div className="bp-field">
                <label>{isAr ? "عنوان الصفحة / الفصل" : "Page / Chapter Heading"}</label>
                <input
                  className="bp-input"
                  dir="auto"
                  value={activePage.heading ?? ""}
                  onChange={(e) =>
                    patchActivePage({
                      heading: e.currentTarget.value,
                      ...(activePage.layout === "chapter_opener"
                        ? { chapterTitle: e.currentTarget.value }
                        : {}),
                    })
                  }
                />
              </div>
              {activePage.kind === "editorial" && (
                <div className="bp-field">
                  <label>{isAr ? "سطر فرعي / اقتباس مميز" : "Subheading / Pull-Quote"}</label>
                  <input
                    className="bp-input"
                    dir="auto"
                    value={
                      activePage.layout === "quote_callout"
                        ? activePage.quote ?? ""
                        : activePage.subheading ?? ""
                    }
                    onChange={(e) =>
                      activePage.layout === "quote_callout"
                        ? patchActivePage({ quote: e.currentTarget.value })
                        : patchActivePage({ subheading: e.currentTarget.value })
                    }
                  />
                </div>
              )}
            </div>

            {activePage.layout !== "quote_callout" && (
              <div className="bp-field">
                <div className="bp-head-row">
                  <label>{isAr ? "نص الصفحة القصصي" : "Page Narrative Prose"}</label>
                  <span
                    className={`bp-cap-meter${isOverflowing ? " is-over" : ""}`}
                  >
                    {bodyLen} / ~{activeCapacity}{" "}
                    {isAr ? "حرف" : "chars"}
                  </span>
                </div>
                <textarea
                  className="bp-textarea bp-textarea-tall"
                  dir="auto"
                  value={activePage.body}
                  onChange={(e) =>
                    patchActivePage({ body: e.currentTarget.value })
                  }
                />
              </div>
            )}

            {/* Image Controls for this Page */}
            {activePage.kind === "editorial" && (
              <div className="bp-page-images-box">
                <div className="bp-head-row">
                  <label className="bp-mini-label">
                    {isAr
                      ? `صور الصفحة (${activePage.images.length})`
                      : `Page Illustrations (${activePage.images.length})`}
                  </label>
                  {storyImages.length > 0 && activePage.images.length < 3 && (
                    <div className="bp-add-img-picker">
                      <AppSelect
                        title={isAr ? "إضافة صورة من القصة" : "Add Story Image"}
                        value={addImagePick}
                        placeholder={isAr ? "+ إضافة صورة من القصة" : "+ Add Story Image"}
                        searchable={storyImages.length >= 6}
                        dir={isAr ? "rtl" : "ltr"}
                        options={storyImages.map((img, i) => ({
                          value: img.id,
                          label: isAr ? `مشهد #${i + 1}` : `Scene #${i + 1}`,
                          subtitle: img.cleanSummary?.slice(0, 56) || undefined,
                          imageUrl: img.url,
                        }))}
                        onChange={(id) => {
                          setAddImagePick(id);
                          handleAssignImageToPage(id);
                        }}
                      />
                    </div>
                  )}
                </div>

                {activePage.images.length === 0 ? (
                  <p className="bp-section-sub" style={{ margin: 0 }}>
                    {isAr
                      ? "هذه الصفحة نصية حالياً. يمكنك إضافة صورة من قصتك أو إبقائها صفحة قراءة أدبية صافية."
                      : "This page has no artwork. Add a story illustration or keep it as a pure literary reading page."}
                  </p>
                ) : (
                  <div className="bp-page-img-list">
                    {activePage.images.map((im, imgIdx) => (
                      <div key={`${im.imageId || im.url}_${imgIdx}`} className="bp-page-img-row">
                        <img src={im.url} alt="" className="bp-page-img-thumb" />
                        <div className="bp-page-img-controls">
                          <input
                            className="bp-input"
                            dir="auto"
                            placeholder={isAr ? "تعليق أدبي موجز أسفل الصورة (اختياري)" : "Brief literary caption (optional)"}
                            value={im.caption}
                            onChange={(e) =>
                              handleUpdatePageImage(imgIdx, {
                                caption: e.currentTarget.value,
                              })
                            }
                          />
                          <div className="bp-img-tune-grid">
                            <div className="bp-field">
                              <label>
                                {isAr
                                  ? `الحجم (${Math.round((im.scale ?? 1) * 100)}%)`
                                  : `Scale (${Math.round((im.scale ?? 1) * 100)}%)`}
                              </label>
                              <input
                                type="range"
                                min={50}
                                max={100}
                                step={5}
                                value={Math.round((im.scale ?? 1) * 100)}
                                onChange={(e) =>
                                  handleUpdatePageImage(imgIdx, {
                                    scale: Number(e.currentTarget.value) / 100,
                                  })
                                }
                              />
                            </div>

                            <div className="bp-field">
                              <label>{isAr ? "الاحتواء" : "Framing"}</label>
                              <AppSelect
                                title={isAr ? "الاحتواء" : "Framing"}
                                value={im.fit ?? "cover"}
                                dir={isAr ? "rtl" : "ltr"}
                                options={[
                                  { value: "cover", label: isAr ? "ملء الإطار" : "Fill Frame" },
                                  { value: "contain", label: isAr ? "الصورة كاملة بلا قصّ" : "Full Uncropped" },
                                ]}
                                onChange={(val) =>
                                  handleUpdatePageImage(imgIdx, {
                                    fit: val as BookImageFit,
                                  })
                                }
                              />
                            </div>

                            <div className="bp-field">
                              <label>{isAr ? "نقطة التركيز" : "Focal Point"}</label>
                              <AppSelect
                                title={isAr ? "نقطة التركيز" : "Focal Point"}
                                value={im.focalPoint ?? "center"}
                                dir={isAr ? "rtl" : "ltr"}
                                options={[
                                  { value: "center", label: isAr ? "المنتصف" : "Center" },
                                  { value: "top", label: isAr ? "الأعلى" : "Top" },
                                  { value: "bottom", label: isAr ? "الأسفل" : "Bottom" },
                                  { value: "left", label: isAr ? "اليسار" : "Left" },
                                  { value: "right", label: isAr ? "اليمين" : "Right" },
                                ]}
                                onChange={(val) =>
                                  handleUpdatePageImage(imgIdx, {
                                    focalPoint: val as BookImageFocalPoint,
                                  })
                                }
                              />
                            </div>
                          </div>
                          <div className="bp-row">
                            <button
                              type="button"
                              className="bp-btn"
                              disabled={imgIdx === 0}
                              onClick={() => handleMovePageImage(imgIdx, -1)}
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              className="bp-btn"
                              disabled={imgIdx === activePage.images.length - 1}
                              onClick={() => handleMovePageImage(imgIdx, 1)}
                            >
                              <ArrowDown size={13} />
                            </button>
                            <button
                              type="button"
                              className="bp-btn is-danger"
                              onClick={() => handleRemovePageImage(imgIdx)}
                            >
                              <Trash2 size={13} />
                              <span>{isAr ? "إزالة الصورة" : "Remove"}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ==================== PRE-EXPORT QUALITY ASSURANCE (QA) ==================== */}
      {showQaPanel && (
        <div className="bp-panel">
          <div className="bp-head-row">
            <div className="bp-row">
              <ShieldCheck size={18} style={{ color: "var(--app-accent-text)" }} />
              <div>
                <h3 className="bp-section-title">
                  {isAr
                    ? `فحص الجودة قبل التصدير — الجاهزية ${qaReport.score}%`
                    : `Pre-Export Quality Check — ${qaReport.score}% Ready`}
                </h3>
                <p className="bp-section-sub">
                  {isAr
                    ? `${qaReport.stats.totalPages} صفحة · ${qaReport.stats.illustratedPages} مصوّرة · ${qaReport.stats.textOnlyPages} نصية · ${qaReport.stats.wordCount} كلمة`
                    : `${qaReport.stats.totalPages} pages · ${qaReport.stats.illustratedPages} illustrated · ${qaReport.stats.textOnlyPages} text-only · ${qaReport.stats.wordCount} words`}
                </p>
              </div>
            </div>

            {qaReport.issues.some((i) => i.autoFixable) && (
              <button
                type="button"
                className="bp-btn is-primary"
                onClick={handleAutoFixQa}
                data-testid="button-qa-autofix"
              >
                <Wand2 size={14} />
                <span>{isAr ? "إصلاح تلقائي للمشاكل" : "Auto-Fix Issues"}</span>
              </button>
            )}
          </div>

          {qaReport.issues.length === 0 ? (
            <div className="bp-notice-ok">
              <CheckCircle2 size={16} />
              <span>
                {isAr
                  ? "الكتاب متوازن وجاهز للتصدير والنشر التجاري بدون أخطاء تنسيق أو تسريب برومبت."
                  : "Your book passed all editorial quality checks and is ready for commercial PDF export."}
              </span>
            </div>
          ) : (
            <div className="bp-qa-list">
              {qaReport.issues.map((issue) => (
                <div
                  key={issue.id}
                  className={`bp-qa-item is-${issue.severity}`}
                >
                  <div className="bp-qa-item-body">
                    <strong>{isAr ? issue.titleAr : issue.titleEn}</strong>
                    <p>{isAr ? issue.detailAr : issue.detailEn}</p>
                  </div>
                  {issue.pageIndex !== null && (
                    <button
                      type="button"
                      className="bp-btn"
                      onClick={() => setSelectedIdx(issue.pageIndex!)}
                    >
                      <ImagePlus size={13} />
                      <span>
                        {isAr
                          ? `صفحة ${issue.pageIndex + 1}`
                          : `Page ${issue.pageIndex + 1}`}
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}