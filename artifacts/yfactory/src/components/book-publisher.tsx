import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Globe,
  Layers,
  Lightbulb,
  LoaderCircle,
  Palette,
  Plus,
  Printer,
  Save,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  Wand2,
  XCircle,
} from "lucide-react";
import {
  BOOK_LANGUAGES,
  BOOK_TEMPLATES,
  BookApiError,
  buildChaptersFromStory,
  buildEditorialBlueprint,
  composeBookNarrativeApi,
  createSavedBook,
  defaultRightsNotice,
  deleteSavedBookApi,
  detectTextDirection,
  fetchBookWriterModels,
  fetchSavedBooks,
  fetchStoryBookAssets,
  FONT_OPTIONS,
  getBookLanguageOption,
  getTemplatePreset,
  markBookExported,
  NARRATIVE_TONE_OPTIONS,
  PAGE_SIZE_SPECS,
  updateSavedBook,
  type BookChapter,
  type BookComposeBatchProgress,
  type BookCoverStyle,
  type BookDirection,
  type BookFontSize,
  type BookImageLayout,
  type BookMarginPreset,
  type BookNarrativeTone,
  type BookPageSize,
  type BookTemplateId,
  type BookWriterModelOption,
  type SavedBookProject,
  type StoryAssetImage,
} from "@/lib/bookApi";
import {
  exportDirectBookPdf,
  openPrintFriendlyBookPdf,
  resolveEditorialBookPages,
  type BookDraftInput,
} from "@/lib/bookPdfEngine";
import {
  applyLiveStepEvent,
  getStepStatusLabel,
  summarizeExecutionSteps,
  type ChatProgressStep,
} from "@/lib/chatMessageUtils";
import AppSelect from "@/components/app-select";
import BookPageEditor from "@/components/book-page-editor";
import DraggableBottomSheet from "@/components/draggable-bottom-sheet";
import { isRtlLanguage } from "@/lib/languages";
import { subscribeToStories, type StoryRecord } from "@/lib/stories";
import "./book-publisher.css";

type BookPublisherProps = {
  uid: string;
  locale: string;
  authorDefaultName: string;
  initialStory: StoryRecord | null;
  getIdToken: () => Promise<string>;
};

type EditorTab = "setup" | "chapters" | "design" | "studio" | "saved";

function renderBookStepKindIcon(kind: ChatProgressStep["kind"], size = 16) {
  if (kind === "file") return <FileText size={size} aria-hidden="true" />;
  if (kind === "build") return <Terminal size={size} aria-hidden="true" />;
  if (kind === "review") return <CheckCircle2 size={size} aria-hidden="true" />;
  return <Lightbulb size={size} aria-hidden="true" />;
}

function isBookActionStepKind(kind: ChatProgressStep["kind"]): boolean {
  return kind === "file" || kind === "build" || kind === "tool" || kind === "search";
}

function formatMinimalBookStepCount(count: number, locale: string): string {
  const safeCount = Math.max(1, Math.floor(count));
  const lower = (locale || "en").toLowerCase();
  if (lower.startsWith("ar")) {
    if (safeCount === 1) return "خطوة واحدة";
    if (safeCount === 2) return "خطوتان";
    if (safeCount <= 10) return `${safeCount} خطوات`;
    return `${safeCount} خطوة`;
  }
  if (lower.startsWith("fr")) {
    return safeCount === 1 ? "1 étape" : `${safeCount} étapes`;
  }
  return safeCount === 1 ? "1 step" : `${safeCount} steps`;
}

function formatStoryImageLabel(
  img: StoryAssetImage,
  index: number,
  isAr: boolean,
): { label: string; subtitle?: string } {
  const cleaned = (img.cleanSummary || img.narration || "")
    .replace(/\s+/g, " ")
    .trim();
  const baseLabel = isAr ? `مشهد #${index + 1}` : `Scene #${index + 1}`;
  if (!cleaned) return { label: baseLabel };
  return {
    label: baseLabel,
    subtitle: cleaned.slice(0, 72),
  };
}

function defaultCopyrightFor(dir: BookDirection, author: string): string {
  const yr = new Date().getFullYear();
  if (dir === "rtl") {
    return `جميع الحقوق محفوظة © ${yr} ${author || "المؤلف"}. لا يجوز إعادة نشر أو توزيع هذا العمل دون إذن المؤلف.`;
  }
  return `Copyright © ${yr} ${author || "Author"}. All rights reserved.`;
}

function makeInitialDraft(
  locale: string,
  authorDefaultName: string,
): BookDraftInput {
  const dir: BookDirection = isRtlLanguage(locale) ? "rtl" : "ltr";
  const langCode = dir === "rtl" ? "ar" : "en";
  const preset = getTemplatePreset("fantasy");
  return {
    storyId: null,
    storyName: "",
    bookLanguage: langCode,
    narrativeTone: "literary",
    title: dir === "rtl" ? "كتابي المصوّر الجديد" : "My New Illustrated Book",
    subtitle: "",
    authorName: authorDefaultName || "",
    coverImageUrl: null,
    coverImageId: null,
    copyrightText: defaultCopyrightFor(dir, authorDefaultName),
    rightsNotice: defaultRightsNotice(dir),
    includeTitlePage: true,
    includeIntro: true,
    introTitle: dir === "rtl" ? "مقدمة الكتاب" : "Introduction",
    introText: "",
    includeToc: true,
    includeBackCover: true,
    backCoverTitle: dir === "rtl" ? "عن هذا الكتاب" : "About This Book",
    backCoverText: "",
    chapters: [
      {
        id: "ch_1",
        title: dir === "rtl" ? "الفصل الأول" : "Chapter 1",
        body: "",
        images: [],
      },
    ],
    design: {
      template: preset.id,
      pageSize: "a4",
      fontFamily: dir === "rtl" ? preset.fontRtl : preset.fontLtr,
      marginPreset: "standard",
      fontSize: "medium",
      imageLayout: "editorial_auto",
      coverStyle: preset.coverStyle,
      accentColor: preset.accentColor,
      paperColor: preset.paperColor,
      textColor: preset.textColor,
      direction: dir,
      showPageNumbers: true,
      showRunningHeader: true,
      highQualityImages: true,
    },
  };
}

function getCopy(locale: string) {
  if (locale.startsWith("ar")) {
    return {
      studioTitle: "ناشر الكتب الرقمية الاحترافي (Editorial PDF Studio)",
      studioSub:
        "حوّل قصصك في My Stories إلى كتب ومنتجات رقمية قابلة للبيع مع تأليف روائي متعدد اللغات، 10 تخطيطات تحريرية، معاينة حقيقية 1:1، وفحص جودة قبل التصدير.",
      tabSetup: "الإعداد والسرد AI",
      tabChapters: "الفصول",
      tabDesign: "الهوية البصرية",
      tabStudio: "المعاينة والمحرر",
      tabSaved: "كتبي المحفوظة",
      sourceStory: "استيراد قصة من My Stories",
      pickStory: "اختر قصة لاستيراد مشاهدها وصورها...",
      loadStoryBtn: "استيراد القصة",
      loadingStory: "جارٍ استيراد القصة والصور...",
      storyLoaded: (n: number) =>
        `تم استيراد القصة و${n} صورة بنجاح. اختر لغة الكتاب واضغط «تأليف السرد الأدبي بالذكاء الاصطناعي» لتحويلها لكتاب جاهز للبيع.`,
      aiSectionTitle: "تأليف وتوسيع السرد الروائي بالذكاء الاصطناعي",
      aiSectionSub:
        "يحوّل مشاهد قصتك إلى فصول روائية ثرية مع حوارات واقتباسات باللغة التي تختارها، دون تسريب برومبت الصور أو تغيير تسلسل الأحداث.",
      bookLangLbl: "لغة الكتاب قبل التوليد",
      toneLbl: "الأسلوب والنبرة الأدبية",
      modelLbl: "نموذج الكتابة (Provider Center)",
      noModels: "فعّل نموذج محادثة في مركز المزودين أولاً",
      preservePlotLbl: "الحفاظ الصارم على أحداث القصة الأصلية وشخصياتها",
      includeDialogueLbl: "إضافة حوارات طبيعية بين الشخصيات عند الحاجة",
      authorNotesLbl: "توجيهات إضافية للمؤلف (اختياري)",
      authorNotesPh: "مثلاً: ركّز على الأجواء الدرامية واجعل نهاية كل فصل مشوّقة...",
      composeBtn: "تأليف وتوسيع الكتاب بالذكاء الاصطناعي",
      composingBtn: "جارٍ تأليف الفصول وتنسيق الصفحات...",
      composedOk: (ch: number, pg: number, model: string) =>
        `تم تأليف ${ch} فصول أدبية وتوليد ${pg} صفحة تحريرية عبر ${model}! راجعها في «المعاينة والمحرر».`,
      bookTitle: "عنوان الكتاب",
      bookSubtitle: "العنوان الفرعي",
      authorName: "اسم المؤلف",
      coverImage: "صورة الغلاف",
      noCover: "غلاف طباعي بدون صورة",
      copyrightLabel: "نص حقوق النشر",
      rightsLabel: "إشعار التراخيص والحقوق",
      includeTitlePage: "تضمين صفحة عنوان داخلية",
      includeToc: "تضمين فهرس المحتويات تلقائياً",
      includeIntro: "تضمين صفحة المقدمة",
      includeBackCover: "تضمين صفحة ختامية / غلاف خلفي",
      introTitle: "عنوان المقدمة",
      introText: "نص المقدمة",
      backCoverTitle: "عنوان الصفحة الختامية",
      backCoverText: "نبذة ترويجية للغلاف الخلفي",
      addChapter: "+ إضافة فصل",
      chapterTitle: "عنوان الفصل",
      chapterSubtitle: "سطر تمهيدي (اختياري)",
      chapterQuote: "اقتباس مميز من الفصل (لصفحة الاقتباس)",
      chapterBody: "النص القصصي للفصل",
      chapterImages: "صور الفصل",
      addImgToChapter: "إضافة صورة من القصة لهذا الفصل",
      syncPagesBtn: "تحديث صفحات المعاينة من الفصول",
      syncedPagesOk: (n: number) => `تم توليد ${n} صفحة تحريرية متنوعة من الفصول.`,
      templateHeading: "الهوية البصرية وقالب الكتاب",
      pageSize: "مقاس الصفحة",
      fontFamily: "نوع الخط (متوافق مع العربية وPDF)",
      fontSize: "حجم الخط",
      margins: "الهوامش",
      coverStyle: "نمط الغلاف",
      direction: "اتجاه الكتاب",
      accentColor: "اللون المميز",
      paperColor: "لون الورق",
      textColor: "لون النص",
      optPageNums: "إظهار أرقام الصفحات",
      optHeader: "إظهار ترويسة الكتاب",
      optHiRes: "جودة صور عالية للطباعة والبيع",
      saveBtn: "حفظ في حسابي",
      savingBtn: "جارٍ الحفظ...",
      savedOk: "تم حفظ الكتاب مع كافة الصفحات والتعديلات في حسابك.",
      exportPdfBtn: "تنزيل PDF مباشر",
      exportingPdf: (c: number, t: number) => `تصدير صفحة ${c} من ${t}...`,
      printPdfBtn: "طباعة / Vector PDF",
      exportedOk: (p: number, mb: string) =>
        `تم تصدير الكتاب بنجاح (${p} صفحة · ${mb} MB).`,
      noSaved: "لا توجد كتب محفوظة بعد. اضغط «حفظ في حسابي» للاحتفاظ بنسخة قابلة للتعديل وإعادة التصدير.",
      openEdit: "فتح واستكمال التحرير",
      delBook: "حذف",
      newBook: "كتاب جديد",
    };
  }
  return {
    studioTitle: "Professional Editorial PDF Book Publisher",
    studioSub:
      "Turn My Stories into commercial digital books with multi-language AI prose expansion, 10 editorial layouts, live 1:1 preview, and pre-export quality checks.",
    tabSetup: "Setup & AI Story",
    tabChapters: "Chapters",
    tabDesign: "Visual Identity",
    tabStudio: "Live Preview & Editor",
    tabSaved: "Saved Books",
    sourceStory: "Import Story from My Stories",
    pickStory: "Select a story to import scenes & images...",
    loadStoryBtn: "Import Story",
    loadingStory: "Importing story & artwork...",
    storyLoaded: (n: number) =>
      `Imported story and ${n} image(s). Choose your book language and run AI Literary Composition to build publishable chapters.`,
    aiSectionTitle: "AI Literary Narrative Composer",
    aiSectionSub:
      "Expands your story scenes into rich commercial chapters with natural dialogue and pull-quotes in your chosen book language — never leaking raw camera prompts.",
    bookLangLbl: "Book Language (Before Generation)",
    toneLbl: "Literary Narrative Tone",
    modelLbl: "Writing Model (Provider Center)",
    noModels: "Enable a chat model in Provider Center first",
    preservePlotLbl: "Strictly preserve original story plot & character traits",
    includeDialogueLbl: "Include natural character dialogue where scenes call for it",
    authorNotesLbl: "Optional Author Instructions",
    authorNotesPh: "e.g., Emphasize atmospheric tension and poetic chapter endings...",
    composeBtn: "Compose Full Book with AI",
    composingBtn: "Writing literary chapters & building layouts...",
    composedOk: (ch: number, pg: number, model: string) =>
      `Composed ${ch} rich chapters and ${pg} editorial pages using ${model}! Inspect in Live Preview & Editor.`,
    bookTitle: "Book Title",
    bookSubtitle: "Subtitle",
    authorName: "Author Name",
    coverImage: "Cover Artwork",
    noCover: "Typographic Cover (No Image)",
    copyrightLabel: "Copyright Line",
    rightsLabel: "Licensing & Rights Notice",
    includeTitlePage: "Include Interior Title Page",
    includeToc: "Include Automatic Table of Contents",
    includeIntro: "Include Introduction / Preface",
    includeBackCover: "Include Closing Back Cover Page",
    introTitle: "Introduction Heading",
    introText: "Introduction Prose",
    backCoverTitle: "Back Cover Heading",
    backCoverText: "Commercial Back Cover Blurb",
    addChapter: "+ Add Chapter",
    chapterTitle: "Chapter Title",
    chapterSubtitle: "Chapter Epigraph / Subtitle (optional)",
    chapterQuote: "Featured Pull-Quote (for quote page)",
    chapterBody: "Chapter Narrative Prose",
    chapterImages: "Chapter Illustrations",
    addImgToChapter: "Add story image to this chapter",
    syncPagesBtn: "Rebuild Editorial Pages from Chapters",
    syncedPagesOk: (n: number) => `Generated ${n} diverse editorial pages from chapters.`,
    templateHeading: "Book Template & Visual Identity",
    pageSize: "Trim / Page Size",
    fontFamily: "Typography (PDF-Safe)",
    fontSize: "Font Size",
    margins: "Margins",
    coverStyle: "Cover Style",
    direction: "Book Direction",
    accentColor: "Accent Color",
    paperColor: "Paper Color",
    textColor: "Text Color",
    optPageNums: "Show page numbers",
    optHeader: "Show running header",
    optHiRes: "High-resolution images for commercial print",
    saveBtn: "Save to Account",
    savingBtn: "Saving...",
    savedOk: "Book and all custom editorial pages saved to your account.",
    exportPdfBtn: "Download Direct PDF",
    exportingPdf: (c: number, t: number) => `Exporting page ${c} of ${t}...`,
    printPdfBtn: "Print / Vector PDF",
    exportedOk: (p: number, mb: string) =>
      `PDF book exported (${p} pages · ${mb} MB).`,
    noSaved: "No saved books yet. Save to Account to keep editable drafts for future re-export.",
    openEdit: "Edit & Re-export",
    delBook: "Delete",
    newBook: "New Book",
  };
}

export default function BookPublisher({
  uid,
  locale,
  authorDefaultName,
  initialStory,
  getIdToken,
}: BookPublisherProps) {
  const isRtl = isRtlLanguage(locale);
  const isAr = locale.startsWith("ar");
  const isFr = locale.toLowerCase().startsWith("fr");
  const tr = useCallback(
    (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en),
    [isAr, isFr],
  );
  const ui = useMemo(() => getCopy(locale), [locale]);

  const [tab, setTab] = useState<EditorTab>("setup");
  const [stories, setStories] = useState<StoryRecord[]>([]);
  const [selectedStoryId, setSelectedStoryId] = useState<string>(
    initialStory?.id ?? "",
  );
  const [storyImages, setStoryImages] = useState<StoryAssetImage[]>([]);
  const [storyScript, setStoryScript] = useState<string>("");
  const [storyTraits, setStoryTraits] = useState<string[]>([]);
  const [loadingStory, setLoadingStory] = useState(false);

  const [writerModels, setWriterModels] = useState<BookWriterModelOption[]>([]);
  const [selectedModelKey, setSelectedModelKey] = useState("");
  const [preservePlot, setPreservePlot] = useState(true);
  const [includeDialogue, setIncludeDialogue] = useState(true);
  const [authorInstructions, setAuthorInstructions] = useState("");
  const [composingAi, setComposingAi] = useState(false);

  const [savedBooks, setSavedBooks] = useState<SavedBookProject[]>([]);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [draft, setDraft] = useState<BookDraftInput>(() =>
    makeInitialDraft(locale, authorDefaultName),
  );
  const draftRef = useRef<BookDraftInput>(draft);
  draftRef.current = draft;

  const [saving, setSaving] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    cur: number;
    tot: number;
  } | null>(null);
  const [bookSteps, setBookSteps] = useState<ChatProgressStep[]>([]);
  const [bookSummaryOpen, setBookSummaryOpen] = useState(false);
  const [expandedBookStep, setExpandedBookStep] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const emitBookStep = useCallback(
    (event: Parameters<typeof applyLiveStepEvent>[1]) => {
      setBookSteps((prev) => applyLiveStepEvent(prev, event));
    },
    [],
  );

  useEffect(() => {
    const unsub = subscribeToStories(
      uid,
      (items) => setStories(items),
      () => undefined,
      () => setStories([]),
    );
    return () => unsub();
  }, [uid]);

  const loadInitialRemoteData = useCallback(async () => {
    try {
      const tok = await getIdToken();
      const [booksList, modelsList] = await Promise.all([
        fetchSavedBooks(tok).catch(() => [] as SavedBookProject[]),
        fetchBookWriterModels(tok).catch(() => [] as BookWriterModelOption[]),
      ]);
      setSavedBooks(booksList);
      setWriterModels(modelsList);
      if (modelsList.length > 0) {
        setSelectedModelKey((prev) => {
          if (
            prev &&
            modelsList.some((m) => `${m.provider}|${m.keyId}|${m.modelName}` === prev)
          ) {
            return prev;
          }
          const first = modelsList[0]!;
          return `${first.provider}|${first.keyId}|${first.modelName}`;
        });
      }
    } catch {
      // ignore transient load failure
    }
  }, [getIdToken]);

  useEffect(() => {
    void loadInitialRemoteData();
  }, [loadInitialRemoteData]);

  const handleBookLanguageChange = (langCode: string) => {
    const opt = getBookLanguageOption(langCode);
    const preset = getTemplatePreset(draft.design.template);
    const dir = opt.direction;
    setDraft((prev) => ({
      ...prev,
      bookLanguage: opt.code,
      copyrightText: defaultCopyrightFor(dir, prev.authorName || authorDefaultName),
      rightsNotice: defaultRightsNotice(dir),
      introTitle: dir === "rtl" ? "مقدمة الكتاب" : "Introduction",
      backCoverTitle: dir === "rtl" ? "عن هذا الكتاب" : "About This Book",
      design: {
        ...prev.design,
        direction: dir,
        fontFamily: dir === "rtl" ? preset.fontRtl : preset.fontLtr,
      },
    }));
  };

  const importStoryIntoBook = useCallback(
    async (storyId: string) => {
      if (!storyId) return;
      setLoadingStory(true);
      setError("");
      setNotice("");
      setBookSteps(
        applyLiveStepEvent([], {
          type: "start",
          id: "analyze_story",
          kind: "file",
          label: tr(
            "تحليل القصة والمشاهد المستوردة",
            "Analyse de l'histoire et des scènes",
            "Analyzing story & imported scenes",
          ),
          detail: tr(
            "جارٍ تحميل نص القصة والصور الجاهزة من قصصي...",
            "Chargement du script et des illustrations depuis Mes histoires...",
            "Loading story script and existing images from My Stories...",
          ),
        }),
      );
      try {
        const tok = await getIdToken();
        const assets = await fetchStoryBookAssets(tok, storyId);
        setStoryImages(assets.images);
        setStoryScript(assets.script || "");
        setStoryTraits(assets.characterTraits ?? []);

        const detectedDir = detectTextDirection(
          `${assets.storyName} ${assets.script}`,
        );
        const langCode = detectedDir === "rtl" ? "ar" : "en";
        const preset = getTemplatePreset(draftRef.current.design.template);
        const chapters = buildChaptersFromStory(
          assets.storyName,
          assets.script,
          assets.images,
          detectedDir,
        );
        const firstImg = assets.images[0] ?? null;

        emitBookStep({
          type: "complete",
          id: "analyze_story",
          label: tr("تم تحليل القصة", "Histoire analysée", "Story analyzed"),
          detail:
            assets.images.length > 0
              ? tr(
                  `«${assets.storyName}» · ${chapters.length} فصول مبدئية · استيراد ${assets.images.length} صورة جاهزة من قصصي`,
                  `« ${assets.storyName} » · ${chapters.length} chapitres initiaux · ${assets.images.length} illustrations existantes importées`,
                  `"${assets.storyName}" · ${chapters.length} initial chapters · ${assets.images.length} existing images imported`,
                )
              : tr(
                  `«${assets.storyName}» · ${chapters.length} فصول مبدئية`,
                  `« ${assets.storyName} » · ${chapters.length} chapitres initiaux`,
                  `"${assets.storyName}" · ${chapters.length} initial chapters`,
                ),
        });

        emitBookStep({
          type: "start",
          id: "build_pages",
          kind: "build",
          label: tr("بناء صفحات الكتاب", "Mise en page du livre", "Building book pages"),
          detail: tr(
            "جارٍ توزيع الفصول والصور على الصفحات التحريرية...",
            "Distribution des chapitres et illustrations sur les pages...",
            "Laying out chapters and imported images into editorial pages...",
          ),
        });

        const prevDraft = draftRef.current;
        const nextBase: BookDraftInput = {
          ...prevDraft,
          storyId: assets.storyId,
          storyName: assets.storyName,
          bookLanguage: langCode,
          title: assets.storyName,
          coverImageUrl: firstImg?.url ?? null,
          coverImageId: firstImg?.id ?? null,
          copyrightText: defaultCopyrightFor(
            detectedDir,
            prevDraft.authorName || authorDefaultName,
          ),
          rightsNotice: defaultRightsNotice(detectedDir),
          introTitle: detectedDir === "rtl" ? "مقدمة الكتاب" : "Introduction",
          backCoverTitle:
            detectedDir === "rtl" ? "عن هذا الكتاب" : "About This Book",
          chapters,
          design: {
            ...prevDraft.design,
            direction: detectedDir,
            fontFamily:
              detectedDir === "rtl" ? preset.fontRtl : preset.fontLtr,
          },
        };
        const blueprint = buildEditorialBlueprint(nextBase);

        setActiveBookId(null);
        setDraft({
          ...nextBase,
          editorialPages: blueprint,
        });
        emitBookStep({
          type: "complete",
          id: "build_pages",
          label: tr("تم بناء صفحات الكتاب", "Pages du livre prêtes", "Book pages built"),
          detail: tr(
            `${blueprint.length} صفحة تحريرية جاهزة للمعاينة`,
            `${blueprint.length} pages éditoriales prêtes`,
            `${blueprint.length} editorial pages ready`,
          ),
        });
        setNotice(ui.storyLoaded(assets.images.length));
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Could not load story assets.";
        emitBookStep({
          type: "fail",
          id: "analyze_story",
          detail: msg,
        });
        setError(msg);
      } finally {
        setLoadingStory(false);
      }
    },
    [getIdToken, authorDefaultName, ui, tr, emitBookStep],
  );

  useEffect(() => {
    if (initialStory?.id && !draft.storyId && !activeBookId) {
      setSelectedStoryId(initialStory.id);
      void importStoryIntoBook(initialStory.id);
    }
  }, [initialStory?.id]);

  const handleComposeNarrativeWithAi = async () => {
    if (composingAi) return;
    if (storyImages.length === 0 && draft.chapters.every((c) => !c.body.trim())) {
      setError(
        isAr
          ? "استورد قصة من My Stories أولاً قبل التأليف بالذكاء الاصطناعي."
          : "Import a story from My Stories first before running AI composition.",
      );
      return;
    }

    setComposingAi(true);
    setError("");
    setNotice("");

    const [provider, keyId, ...rest] = selectedModelKey.split("|");
    const modelName = rest.join("|");
    const modelSelection =
      provider && keyId && modelName
        ? { provider, keyId, modelName }
        : undefined;

    const scenesInput =
      storyImages.length > 0
        ? storyImages.map((img, i) => ({
            imageId: img.id,
            storyId: img.storyId,
            url: img.url,
            sceneNumber: img.sceneNumber || i + 1,
            prompt: img.cleanSummary || img.prompt,
            narration: img.narration,
          }))
        : draft.chapters.flatMap((ch, ci) =>
            ch.images.map((im, ii) => ({
              imageId: im.imageId,
              storyId: im.storyId,
              url: im.url,
              sceneNumber: ci * 10 + ii + 1,
              prompt: im.caption || ch.body.slice(0, 240),
            })),
          );

    emitBookStep({
      type: "start",
      id: "compose_chapters",
      kind: "think",
      label: tr(
        "تأليف الفصول بالذكاء الاصطناعي...",
        "Rédaction des chapitres...",
        "Composing chapters...",
      ),
      detail: modelName
        ? tr(
            `النموذج: ${modelName} · ${scenesInput.length} مشاهد (دفعات من 4 فصول)`,
            `Modèle : ${modelName} · ${scenesInput.length} scènes (lots de 4 chapitres)`,
            `Model: ${modelName} · ${scenesInput.length} scenes (batches of 4 chapters)`,
          )
        : tr(
            `${scenesInput.length} مشاهد (دفعات من 4 فصول)`,
            `${scenesInput.length} scènes (lots de 4 chapitres)`,
            `${scenesInput.length} scenes (batches of 4 chapters)`,
          ),
    });

    try {
      const tok = await getIdToken();

      const onBatchProgress = (p: BookComposeBatchProgress) => {
        if (p.phase === "batch_start") {
          emitBookStep({
            type: "update",
            id: "compose_chapters",
            status: "running",
            label: tr(
              `تأليف الفصول ${p.chapterStart}–${p.chapterEnd} من ${p.totalChapters} · الدفعة ${p.batchIndex}/${p.totalBatches}`,
              `Chapitres ${p.chapterStart}–${p.chapterEnd}/${p.totalChapters} · Lot ${p.batchIndex}/${p.totalBatches}`,
              `Composing chapters ${p.chapterStart}–${p.chapterEnd} of ${p.totalChapters} · Batch ${p.batchIndex}/${p.totalBatches}`,
            ),
            detail: tr(
              `النموذج: ${p.modelName} · اكتمل ${p.completedChapters} من ${p.totalChapters} فصل حتى الآن`,
              `Modèle : ${p.modelName} · ${p.completedChapters}/${p.totalChapters} chapitres reçus`,
              `Model: ${p.modelName} · ${p.completedChapters} of ${p.totalChapters} chapters received so far`,
            ),
          });
          return;
        }
        emitBookStep({
          type: "update",
          id: "compose_chapters",
          status: "running",
          label: tr(
            `استُلمت الدفعة ${p.batchIndex}/${p.totalBatches} (${p.completedChapters}/${p.totalChapters} فصل)`,
            `Lot ${p.batchIndex}/${p.totalBatches} reçu (${p.completedChapters}/${p.totalChapters} chapitres)`,
            `Received batch ${p.batchIndex}/${p.totalBatches} (${p.completedChapters}/${p.totalChapters} chapters)`,
          ),
          detail: tr(
            `النموذج: ${p.modelName} · اكتملت الفصول 1–${p.completedChapters} من ${p.totalChapters}`,
            `Modèle : ${p.modelName} · Chapitres 1–${p.completedChapters}/${p.totalChapters} terminés`,
            `Model: ${p.modelName} · Completed chapters 1–${p.completedChapters} of ${p.totalChapters}`,
          ),
        });
      };

      const composed = await composeBookNarrativeApi(
        tok,
        {
          storyName: draft.storyName || draft.title,
          script:
            storyScript ||
            draft.chapters
              .map((c) => `${c.title}\n${c.body}`)
              .join("\n\n")
              .slice(0, 10_000),
          characterTraits: storyTraits,
          bookLanguage:
            draft.bookLanguage || (draft.design.direction === "rtl" ? "ar" : "en"),
          narrativeTone: draft.narrativeTone || "literary",
          authorName: draft.authorName || authorDefaultName,
          preservePlot,
          includeDialogue,
          customInstructions: authorInstructions.trim() || undefined,
          modelSelection,
          scenes: scenesInput,
        },
        onBatchProgress,
      );

      emitBookStep({
        type: "complete",
        id: "compose_chapters",
        label: tr(
          `تم تأليف ${composed.chapters.length} فصول`,
          `${composed.chapters.length} chapitres rédigés`,
          `Composed ${composed.chapters.length} chapters`,
        ),
        detail: tr(
          `النموذج: ${composed.modelUsed.modelName} · اللغة: ${composed.bookLanguage.toUpperCase()}`,
          `Modèle : ${composed.modelUsed.modelName} · Langue : ${composed.bookLanguage.toUpperCase()}`,
          `Model: ${composed.modelUsed.modelName} · Language: ${composed.bookLanguage.toUpperCase()}`,
        ),
      });

      emitBookStep({
        type: "start",
        id: "build_pages",
        kind: "build",
        label: tr("بناء صفحات الكتاب", "Mise en page du livre", "Building book pages"),
        detail: tr(
          "جارٍ توزيع الفصول المؤلفة والصور المستوردة على الصفحات...",
          "Création de la mise en page éditoriale...",
          "Generating editorial pages from composed chapters...",
        ),
      });

      const prevDraft = draftRef.current;
      const preset = getTemplatePreset(prevDraft.design.template);
      const nextDir = composed.direction;

      const nextBase: BookDraftInput = {
        ...prevDraft,
        bookLanguage: composed.bookLanguage,
        title: composed.title || prevDraft.title,
        subtitle: composed.subtitle || prevDraft.subtitle,
        includeTitlePage: true,
        includeIntro: Boolean(composed.introText.trim()),
        introTitle: composed.introTitle || prevDraft.introTitle,
        introText: composed.introText || prevDraft.introText,
        includeToc: true,
        includeBackCover: true,
        backCoverTitle: composed.backCoverTitle || prevDraft.backCoverTitle,
        backCoverText: composed.backCoverText || prevDraft.backCoverText,
        copyrightText: defaultCopyrightFor(
          nextDir,
          prevDraft.authorName || authorDefaultName,
        ),
        rightsNotice: defaultRightsNotice(nextDir),
        chapters: composed.chapters,
        design: {
          ...prevDraft.design,
          direction: nextDir,
          imageLayout: "editorial_auto",
          fontFamily: nextDir === "rtl" ? preset.fontRtl : preset.fontLtr,
        },
      };
      const blueprint = buildEditorialBlueprint(nextBase);
      const generatedPageCount = blueprint.length;

      setDraft({
        ...nextBase,
        editorialPages: blueprint,
      });

      emitBookStep({
        type: "complete",
        id: "build_pages",
        label: tr("تم بناء صفحات الكتاب", "Pages du livre prêtes", "Book pages built"),
        detail: tr(
          `${generatedPageCount} صفحة تحريرية جاهزة للمعاينة والتصدير`,
          `${generatedPageCount} pages éditoriales prêtes`,
          `${generatedPageCount} editorial pages ready for preview & export`,
        ),
      });

      setNotice(
        ui.composedOk(
          composed.chapters.length,
          generatedPageCount,
          composed.modelUsed.modelName,
        ),
      );
      setTab("studio");
    } catch (err) {
      const msg =
        err instanceof BookApiError
          ? err.message
          : isAr
            ? "تعذّر تأليف السرد بالذكاء الاصطناعي. تحقق من نموذجك في مركز المزودين."
            : "AI narrative composition failed. Check your active model in Provider Center.";
      emitBookStep({
        type: "fail",
        id: "compose_chapters",
        detail: msg,
      });
      setError(msg);
    } finally {
      setComposingAi(false);
    }
  };

  const handleRebuildEditorialPages = useCallback(() => {
    const prevDraft = draftRef.current;
    emitBookStep({
      type: "start",
      id: "build_pages",
      kind: "build",
      label: tr("إعادة بناء صفحات الكتاب", "Reconstruction des pages", "Rebuilding book pages"),
    });
    const blueprint = buildEditorialBlueprint(prevDraft);
    const count = blueprint.length;
    setDraft((prev) => ({ ...prev, editorialPages: blueprint }));
    emitBookStep({
      type: "complete",
      id: "build_pages",
      label: tr("تم بناء صفحات الكتاب", "Pages du livre prêtes", "Book pages built"),
      detail: tr(
        `${count} صفحة تحريرية متزامنة`,
        `${count} pages éditoriales synchronisées`,
        `${count} editorial pages synced`,
      ),
    });
    setNotice(ui.syncedPagesOk(count));
  }, [ui, tr, emitBookStep]);

  const applyTemplate = (tplId: BookTemplateId) => {
    const p = getTemplatePreset(tplId);
    setDraft((prev) => ({
      ...prev,
      design: {
        ...prev.design,
        template: p.id,
        accentColor: p.accentColor,
        paperColor: p.paperColor,
        textColor: p.textColor,
        coverStyle: p.coverStyle,
        fontFamily: prev.design.direction === "rtl" ? p.fontRtl : p.fontLtr,
      },
    }));
  };

  const handleSaveBook = async (): Promise<string | null> => {
    if (saving) return activeBookId;
    setSaving(true);
    setError("");
    setNotice("");
    emitBookStep({
      type: "start",
      id: "save_book",
      kind: "file",
      label: tr("حفظ الكتاب...", "Enregistrement du livre...", "Saving book..."),
      detail: draft.title || tr("كتاب بدون عنوان", "Livre sans titre", "Untitled book"),
    });
    try {
      const tok = await getIdToken();
      const payload: BookDraftInput = {
        ...draft,
        editorialPages:
          draft.editorialPages && draft.editorialPages.length > 0
            ? draft.editorialPages
            : buildEditorialBlueprint(draft),
      };
      const saved = activeBookId
        ? await updateSavedBook(tok, activeBookId, payload)
        : await createSavedBook(tok, payload);
      setActiveBookId(saved.id);
      setSavedBooks((prev) => [
        saved,
        ...prev.filter((b) => b.id !== saved.id),
      ]);
      const savedPageCount = payload.editorialPages?.length ?? 0;
      emitBookStep({
        type: "complete",
        id: "save_book",
        label: tr("تم حفظ الكتاب", "Livre enregistré", "Book saved"),
        detail: tr(
          `«${saved.title}» · ${saved.chapters.length} فصول · ${savedPageCount} صفحة`,
          `« ${saved.title} » · ${saved.chapters.length} chapitres · ${savedPageCount} pages`,
          `"${saved.title}" · ${saved.chapters.length} chapters · ${savedPageCount} pages`,
        ),
      });
      setNotice(ui.savedOk);
      return saved.id;
    } catch (err) {
      const msg =
        err instanceof BookApiError ? err.message : "Could not save book.";
      emitBookStep({
        type: "fail",
        id: "save_book",
        detail: msg,
      });
      setError(msg);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleExportDirectPdf = async () => {
    if (exportProgress) return;
    setError("");
    setNotice("");
    const total = resolveEditorialBookPages(draft).length;
    emitBookStep({
      type: "start",
      id: "export_pdf",
      kind: "build",
      label: ui.exportingPdf(1, total),
      detail: tr(
        `جارٍ تجهيز وتصدير ${total} صفحة بصيغة PDF...`,
        `Préparation de l'export PDF (${total} pages)...`,
        `Preparing PDF export (${total} pages)...`,
      ),
    });
    try {
      const tok = await getIdToken();
      setExportProgress({ cur: 1, tot: total });
      const res = await exportDirectBookPdf(draft, tok, (cur, tot) => {
        setExportProgress({ cur, tot });
        emitBookStep({
          type: "update",
          id: "export_pdf",
          status: "running",
          label: ui.exportingPdf(cur, tot),
          detail: tr(
            `تصيير الصفحة ${cur} من ${tot}`,
            `Rendu de la page ${cur} sur ${tot}`,
            `Rendering page ${cur} of ${tot}`,
          ),
        });
      });
      const mb = (res.sizeBytes / (1024 * 1024)).toFixed(2);
      emitBookStep({
        type: "complete",
        id: "export_pdf",
        label: tr("تم تصدير ملف PDF", "PDF exporté", "PDF exported"),
        detail: tr(
          `${res.fileName} · ${res.pageCount} صفحة · ${mb} MB`,
          `${res.fileName} · ${res.pageCount} pages · ${mb} Mo`,
          `${res.fileName} · ${res.pageCount} pages · ${mb} MB`,
        ),
      });
      setNotice(ui.exportedOk(res.pageCount, mb));
      if (activeBookId) {
        const updated = await markBookExported(tok, activeBookId, res.pageCount).catch(
          () => null,
        );
        if (updated) {
          setSavedBooks((prev) =>
            prev.map((b) => (b.id === updated.id ? updated : b)),
          );
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Direct PDF export failed.";
      emitBookStep({
        type: "fail",
        id: "export_pdf",
        detail: msg,
      });
      setError(msg);
    } finally {
      setExportProgress(null);
    }
  };

  const handlePrintPdf = () => {
    setError("");
    const totalPages = openPrintFriendlyBookPdf(draft);
    if (activeBookId) {
      void getIdToken()
        .then((tok) => markBookExported(tok, activeBookId, totalPages))
        .then((updated) =>
          setSavedBooks((prev) =>
            prev.map((b) => (b.id === updated.id ? updated : b)),
          ),
        )
        .catch(() => undefined);
    }
  };

  const handleOpenSavedBook = async (book: SavedBookProject) => {
    setBookSteps([]);
    setBookSummaryOpen(false);
    setExpandedBookStep({});
    setActiveBookId(book.id);
    setDraft({
      storyId: book.storyId,
      storyName: book.storyName,
      bookLanguage:
        book.bookLanguage || (book.design.direction === "rtl" ? "ar" : "en"),
      narrativeTone: book.narrativeTone || "literary",
      title: book.title,
      subtitle: book.subtitle,
      authorName: book.authorName,
      coverImageUrl: book.coverImageUrl,
      coverImageId: book.coverImageId,
      copyrightText: book.copyrightText,
      rightsNotice: book.rightsNotice,
      includeTitlePage: book.includeTitlePage !== false,
      includeIntro: book.includeIntro,
      introTitle: book.introTitle,
      introText: book.introText,
      includeToc: book.includeToc,
      includeBackCover: book.includeBackCover !== false,
      backCoverTitle: book.backCoverTitle || "",
      backCoverText: book.backCoverText || "",
      chapters: book.chapters,
      editorialPages: book.editorialPages,
      design: book.design,
    });
    if (book.storyId) {
      setSelectedStoryId(book.storyId);
      try {
        const tok = await getIdToken();
        const assets = await fetchStoryBookAssets(tok, book.storyId);
        setStoryImages(assets.images);
        setStoryScript(assets.script || "");
        setStoryTraits(assets.characterTraits ?? []);
      } catch {
        setStoryImages([]);
      }
    } else {
      setStoryImages([]);
    }
    setTab("studio");
    setNotice(isAr ? `تم فتح الكتاب «${book.title}».` : `Opened "${book.title}".`);
  };

  const handleDeleteSavedBook = async (bookId: string) => {
    try {
      const tok = await getIdToken();
      await deleteSavedBookApi(tok, bookId);
      setSavedBooks((prev) => prev.filter((b) => b.id !== bookId));
      if (activeBookId === bookId) setActiveBookId(null);
    } catch (err) {
      setError(
        err instanceof BookApiError ? err.message : "Could not delete book.",
      );
    }
  };

  const updateChapter = (idx: number, patch: Partial<BookChapter>) => {
    setDraft((prev) => ({
      ...prev,
      chapters: prev.chapters.map((ch, i) =>
        i === idx ? { ...ch, ...patch } : ch,
      ),
    }));
  };

  const moveChapter = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= draft.chapters.length) return;
    setDraft((prev) => {
      const next = [...prev.chapters];
      const item = next[idx]!;
      next[idx] = next[target]!;
      next[target] = item;
      return { ...prev, chapters: next };
    });
  };

  const totalPageCount = useMemo(
    () => resolveEditorialBookPages(draft).length,
    [draft],
  );

  const isBookWorking =
    loadingStory || composingAi || saving || Boolean(exportProgress);
  const bookSummary = useMemo(
    () =>
      summarizeExecutionSteps(bookSteps, locale, {
        isActive: isBookWorking,
      }),
    [bookSteps, locale, isBookWorking],
  );

  return (
    <section
      className="bp-root"
      dir={isRtl ? "rtl" : "ltr"}
      data-testid="book-publisher-studio"
    >
      {/* ==================== STUDIO HEADER ==================== */}
      <header className="bp-header">
        <div className="bp-head-row">
          <div className="bp-title-block">
            <div className="bp-icon-box">
              <BookOpen size={22} />
            </div>
            <div>
              <h1>{ui.studioTitle}</h1>
              <p>{ui.studioSub}</p>
            </div>
          </div>

          <div className="bp-row">
            <button
              type="button"
              className="bp-btn"
              onClick={() => {
                setActiveBookId(null);
                setDraft(makeInitialDraft(locale, authorDefaultName));
                setBookSteps([]);
                setBookSummaryOpen(false);
                setExpandedBookStep({});
                setNotice("");
                setError("");
                setTab("setup");
              }}
            >
              <Plus size={14} />
              <span>{ui.newBook}</span>
            </button>
            <button
              type="button"
              className="bp-btn"
              disabled={saving}
              onClick={() => void handleSaveBook()}
              data-testid="button-save-book"
            >
              {saving ? (
                <LoaderCircle className="loading-spinner" size={14} />
              ) : (
                <Save size={14} />
              )}
              <span>{saving ? ui.savingBtn : ui.saveBtn}</span>
            </button>
            <button
              type="button"
              className="bp-btn is-primary"
              disabled={Boolean(exportProgress)}
              onClick={() => void handleExportDirectPdf()}
              data-testid="button-export-direct-pdf"
            >
              {exportProgress ? (
                <LoaderCircle className="loading-spinner" size={14} />
              ) : (
                <Download size={14} />
              )}
              <span>
                {exportProgress
                  ? ui.exportingPdf(exportProgress.cur, exportProgress.tot)
                  : ui.exportPdfBtn}
              </span>
            </button>
          </div>
        </div>

        <nav className="bp-tabs" role="tablist">
          {(
            [
              ["setup", ui.tabSetup, <Wand2 size={14} key="st" />],
              [
                "chapters",
                `${ui.tabChapters} (${draft.chapters.length})`,
                <Layers size={14} key="ch" />,
              ],
              ["design", ui.tabDesign, <Palette size={14} key="ds" />],
              [
                "studio",
                `${ui.tabStudio} (${totalPageCount})`,
                <Eye size={14} key="pr" />,
              ],
              [
                "saved",
                `${ui.tabSaved} (${savedBooks.length})`,
                <BookMarked size={14} key="sv" />,
              ],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`bp-tab${tab === id ? " is-active" : ""}`}
              onClick={() => setTab(id)}
              data-testid={`book-tab-${id}`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </header>

      {bookSummary && (() => {
        const triggerLabel =
          bookSummary.status === "completed"
            ? formatMinimalBookStepCount(bookSummary.totalCount, locale)
            : bookSummary.headline;
        return (
          <div className="bp-live-steps-bar">
            <button
              type="button"
              className={`yf-kimi-step-trigger is-${bookSummary.status}`}
              onClick={() => {
                setExpandedBookStep({});
                setBookSummaryOpen(true);
              }}
              data-testid="book-progress-steps"
            >
              <span className="yf-kimi-step-left">
                {bookSummary.status === "running" ? (
                  <>
                    <LoaderCircle
                      size={14}
                      className="loading-spinner yf-kimi-step-spinner"
                      aria-hidden="true"
                    />
                    <span
                      className="yf-kimi-step-text"
                      dir="auto"
                      key={`${bookSummary.activeStep?.id ?? "run"}:${triggerLabel}`}
                    >
                      {triggerLabel}
                    </span>
                  </>
                ) : (
                  <>
                    {bookSummary.status === "failed" ? (
                      <XCircle size={14} className="is-fail" aria-hidden="true" />
                    ) : bookSummary.status === "cancelled" ? (
                      <AlertCircle
                        size={14}
                        className="is-cancel"
                        aria-hidden="true"
                      />
                    ) : (
                      <CheckCircle2 size={14} className="is-ok" aria-hidden="true" />
                    )}
                    <span className="yf-kimi-step-text" dir="auto">
                      {triggerLabel}
                    </span>
                  </>
                )}
              </span>
              <ChevronRight
                size={14}
                className="yf-kimi-step-arrow"
                aria-hidden="true"
              />
            </button>
          </div>
        );
      })()}

      {notice && (
        <div className="bp-notice-ok" role="status">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="bp-notice-err" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* ==================== TAB 1: SETUP + LANGUAGE + AI COMPOSER ==================== */}
      {tab === "setup" && (
        <>
          <div className="bp-panel">
            <div className="bp-field">
              <label>{ui.sourceStory}</label>
              <div className="bp-row">
                <div style={{ flex: 1, minWidth: 210 }}>
                  <AppSelect
                    title={ui.sourceStory}
                    value={selectedStoryId}
                    placeholder={ui.pickStory}
                    searchable={stories.length >= 6}
                    dir={isRtl ? "rtl" : "ltr"}
                    testId="select-book-story"
                    options={stories.map((s) => ({
                      value: s.id,
                      label: s.storyName || s.id,
                      badge: `${s.imageCount} ${isAr ? "صور" : "imgs"}`,
                    }))}
                    onChange={(nextId) => {
                      setSelectedStoryId(nextId);
                      if (nextId) void importStoryIntoBook(nextId);
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="bp-btn is-primary"
                  disabled={!selectedStoryId || loadingStory}
                  onClick={() => void importStoryIntoBook(selectedStoryId)}
                >
                  {loadingStory ? (
                    <LoaderCircle className="loading-spinner" size={14} />
                  ) : (
                    <FileText size={14} />
                  )}
                  <span>{loadingStory ? ui.loadingStory : ui.loadStoryBtn}</span>
                </button>
              </div>
            </div>
          </div>

          {/* AI Literary Narrative Composer & Book Language Selector */}
          <div className="bp-panel bp-ai-composer-card">
            <div className="bp-head-row">
              <div className="bp-row">
                <Sparkles size={18} style={{ color: "var(--app-accent-text)" }} />
                <div>
                  <h3 className="bp-section-title">{ui.aiSectionTitle}</h3>
                  <p className="bp-section-sub">{ui.aiSectionSub}</p>
                </div>
              </div>
            </div>

            <div className="bp-grid-3">
              <div className="bp-field">
                <label>
                  <Globe size={12} style={{ verticalAlign: "middle", marginInlineEnd: 4 }} />
                  {ui.bookLangLbl}
                </label>
                <AppSelect
                  title={ui.bookLangLbl}
                  value={draft.bookLanguage || (draft.design.direction === "rtl" ? "ar" : "en")}
                  searchable
                  dir={isRtl ? "rtl" : "ltr"}
                  testId="select-book-language"
                  options={BOOK_LANGUAGES.map((l) => ({
                    value: l.code,
                    label: isAr ? l.labelAr : `${l.labelEn} (${l.nativeLabel})`,
                    badge: l.direction.toUpperCase(),
                  }))}
                  onChange={handleBookLanguageChange}
                />
              </div>

              <div className="bp-field">
                <label>{ui.toneLbl}</label>
                <AppSelect
                  title={ui.toneLbl}
                  value={draft.narrativeTone || "literary"}
                  dir={isRtl ? "rtl" : "ltr"}
                  options={NARRATIVE_TONE_OPTIONS.map((t) => ({
                    value: t.id,
                    label: isAr ? t.labelAr : t.labelEn,
                  }))}
                  onChange={(val) =>
                    setDraft((p) => ({
                      ...p,
                      narrativeTone: val as BookNarrativeTone,
                    }))
                  }
                />
              </div>

              <div className="bp-field">
                <label>{ui.modelLbl}</label>
                <AppSelect
                  title={ui.modelLbl}
                  value={selectedModelKey}
                  placeholder={ui.noModels}
                  searchable={writerModels.length >= 6}
                  disabled={writerModels.length === 0}
                  dir={isRtl ? "rtl" : "ltr"}
                  valueDir="ltr"
                  options={writerModels.map((m) => ({
                    value: `${m.provider}|${m.keyId}|${m.modelName}`,
                    label: m.modelName,
                    subtitle: m.providerName,
                    badge: m.recommended ? "★" : m.providerName,
                  }))}
                  onChange={setSelectedModelKey}
                />
              </div>
            </div>

            <div className="bp-row">
              <label className="bp-check-row">
                <input
                  type="checkbox"
                  checked={preservePlot}
                  onChange={(e) => setPreservePlot(e.target.checked)}
                />
                <span>{ui.preservePlotLbl}</span>
              </label>
              <label className="bp-check-row">
                <input
                  type="checkbox"
                  checked={includeDialogue}
                  onChange={(e) => setIncludeDialogue(e.target.checked)}
                />
                <span>{ui.includeDialogueLbl}</span>
              </label>
            </div>

            <div className="bp-field">
              <label>{ui.authorNotesLbl}</label>
              <input
                className="bp-input"
                dir="auto"
                placeholder={ui.authorNotesPh}
                value={authorInstructions}
                onChange={(e) => setAuthorInstructions(e.target.value)}
              />
            </div>

            <div className="bp-row">
              <button
                type="button"
                className="bp-btn is-primary"
                disabled={composingAi || writerModels.length === 0}
                onClick={() => void handleComposeNarrativeWithAi()}
                data-testid="button-compose-book-ai"
              >
                {composingAi ? (
                  <LoaderCircle className="loading-spinner" size={15} />
                ) : (
                  <Wand2 size={15} />
                )}
                <span>{composingAi ? ui.composingBtn : ui.composeBtn}</span>
              </button>
            </div>
          </div>

          {/* Book Metadata, Cover & Front/Back Matter */}
          <div className="bp-panel">
            <div className="bp-grid-2">
              <div className="bp-field">
                <label>{ui.bookTitle}</label>
                <input
                  className="bp-input"
                  dir="auto"
                  value={draft.title}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, title: e.target.value }))
                  }
                />
              </div>
              <div className="bp-field">
                <label>{ui.authorName}</label>
                <input
                  className="bp-input"
                  dir="auto"
                  value={draft.authorName}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, authorName: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="bp-grid-2">
              <div className="bp-field">
                <label>{ui.bookSubtitle}</label>
                <input
                  className="bp-input"
                  dir="auto"
                  value={draft.subtitle}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, subtitle: e.target.value }))
                  }
                />
              </div>
              <div className="bp-field">
                <label>{ui.coverImage}</label>
                <AppSelect
                  title={ui.coverImage}
                  value={draft.coverImageId ?? ""}
                  placeholder={ui.noCover}
                  searchable={storyImages.length >= 6}
                  dir={isRtl ? "rtl" : "ltr"}
                  options={[
                    { value: "", label: ui.noCover },
                    ...storyImages.map((img, i) => {
                      const fmt = formatStoryImageLabel(img, i, isAr);
                      return {
                        value: img.id,
                        label: fmt.label,
                        subtitle: fmt.subtitle,
                        imageUrl: img.url,
                      };
                    }),
                  ]}
                  onChange={(id) => {
                    const img = storyImages.find((s) => s.id === id) ?? null;
                    setDraft((p) => ({
                      ...p,
                      coverImageId: img?.id ?? null,
                      coverImageUrl: img?.url ?? null,
                    }));
                  }}
                />
              </div>
            </div>

            <div className="bp-row">
              <label className="bp-check-row">
                <input
                  type="checkbox"
                  checked={draft.includeTitlePage !== false}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      includeTitlePage: e.target.checked,
                    }))
                  }
                />
                <span>{ui.includeTitlePage}</span>
              </label>
              <label className="bp-check-row">
                <input
                  type="checkbox"
                  checked={draft.includeToc}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, includeToc: e.target.checked }))
                  }
                />
                <span>{ui.includeToc}</span>
              </label>
              <label className="bp-check-row">
                <input
                  type="checkbox"
                  checked={draft.includeIntro}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, includeIntro: e.target.checked }))
                  }
                />
                <span>{ui.includeIntro}</span>
              </label>
              <label className="bp-check-row">
                <input
                  type="checkbox"
                  checked={draft.includeBackCover !== false}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      includeBackCover: e.target.checked,
                    }))
                  }
                />
                <span>{ui.includeBackCover}</span>
              </label>
            </div>

            {draft.includeIntro && (
              <div className="bp-grid-2">
                <div className="bp-field">
                  <label>{ui.introTitle}</label>
                  <input
                    className="bp-input"
                    dir="auto"
                    value={draft.introTitle}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, introTitle: e.target.value }))
                    }
                  />
                </div>
                <div className="bp-field">
                  <label>{ui.introText}</label>
                  <textarea
                    className="bp-textarea"
                    dir="auto"
                    value={draft.introText}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, introText: e.target.value }))
                    }
                  />
                </div>
              </div>
            )}

            {draft.includeBackCover !== false && (
              <div className="bp-grid-2">
                <div className="bp-field">
                  <label>{ui.backCoverTitle}</label>
                  <input
                    className="bp-input"
                    dir="auto"
                    value={draft.backCoverTitle ?? ""}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        backCoverTitle: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="bp-field">
                  <label>{ui.backCoverText}</label>
                  <textarea
                    className="bp-textarea"
                    dir="auto"
                    value={draft.backCoverText ?? ""}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        backCoverText: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>
            )}

            <div className="bp-grid-2">
              <div className="bp-field">
                <label>{ui.copyrightLabel}</label>
                <input
                  className="bp-input"
                  dir="auto"
                  value={draft.copyrightText}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, copyrightText: e.target.value }))
                  }
                />
              </div>
              <div className="bp-field">
                <label>
                  <ShieldAlert size={13} style={{ verticalAlign: "middle", marginInlineEnd: 4 }} />
                  {ui.rightsLabel}
                </label>
                <textarea
                  className="bp-textarea"
                  dir="auto"
                  value={draft.rightsNotice}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, rightsNotice: e.target.value }))
                  }
                />
              </div>
            </div>
          </div>
        </>
      )}

      {/* ==================== TAB 2: CHAPTERS ==================== */}
      {tab === "chapters" && (
        <div className="bp-panel">
          <div className="bp-head-row">
            <strong style={{ fontSize: 15 }}>
              {ui.tabChapters} ({draft.chapters.length})
            </strong>
            <div className="bp-row">
              <button
                type="button"
                className="bp-btn"
                onClick={handleRebuildEditorialPages}
              >
                <Wand2 size={14} />
                <span>{ui.syncPagesBtn}</span>
              </button>
              <button
                type="button"
                className="bp-btn is-primary"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    chapters: [
                      ...p.chapters,
                      {
                        id: `ch_${Date.now()}`,
                        title:
                          p.design.direction === "rtl"
                            ? `الفصل ${p.chapters.length + 1}`
                            : `Chapter ${p.chapters.length + 1}`,
                        body: "",
                        images: [],
                      },
                    ],
                  }))
                }
              >
                <Plus size={14} />
                <span>{ui.addChapter}</span>
              </button>
            </div>
          </div>

          {draft.chapters.map((ch, idx) => (
            <div key={ch.id} className="bp-chapter-card">
              <div className="bp-head-row">
                <strong style={{ fontSize: 13.5, color: "var(--app-accent-text)" }}>
                  #{idx + 1} · {ch.title}
                </strong>
                <div className="bp-row">
                  <button
                    type="button"
                    className="bp-btn"
                    disabled={idx === 0}
                    onClick={() => moveChapter(idx, -1)}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="bp-btn"
                    disabled={idx === draft.chapters.length - 1}
                    onClick={() => moveChapter(idx, 1)}
                  >
                    <ArrowDown size={13} />
                  </button>
                  {draft.chapters.length > 1 && (
                    <button
                      type="button"
                      className="bp-btn is-danger"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          chapters: p.chapters.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div className="bp-grid-2">
                <div className="bp-field">
                  <label>{ui.chapterTitle}</label>
                  <input
                    className="bp-input"
                    dir="auto"
                    value={ch.title}
                    onChange={(e) =>
                      updateChapter(idx, { title: e.target.value })
                    }
                  />
                </div>
                <div className="bp-field">
                  <label>{ui.chapterSubtitle}</label>
                  <input
                    className="bp-input"
                    dir="auto"
                    value={ch.subtitle ?? ""}
                    onChange={(e) =>
                      updateChapter(idx, { subtitle: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="bp-field">
                <label>{ui.chapterQuote}</label>
                <input
                  className="bp-input"
                  dir="auto"
                  value={ch.quote ?? ""}
                  onChange={(e) =>
                    updateChapter(idx, { quote: e.target.value })
                  }
                />
              </div>

              <div className="bp-field">
                <label>{ui.chapterBody}</label>
                <textarea
                  className="bp-textarea bp-textarea-tall"
                  dir="auto"
                  value={ch.body}
                  onChange={(e) =>
                    updateChapter(idx, { body: e.target.value })
                  }
                />
              </div>

              <div className="bp-field">
                <label>
                  {ui.chapterImages} ({ch.images.length})
                </label>
                {ch.images.length > 0 && (
                  <div className="bp-img-strip">
                    {ch.images.map((im, imgIdx) => (
                      <div key={`${im.imageId}_${imgIdx}`} className="bp-img-thumb">
                        <img src={im.url} alt="" />
                        <div className="bp-img-thumb-actions">
                          <button
                            type="button"
                            disabled={imgIdx === 0}
                            onClick={() => {
                              const next = [...ch.images];
                              const tmp = next[imgIdx]!;
                              next[imgIdx] = next[imgIdx - 1]!;
                              next[imgIdx - 1] = tmp;
                              updateChapter(idx, { images: next });
                            }}
                          >
                            ◀
                          </button>
                          <button
                            type="button"
                            disabled={imgIdx === ch.images.length - 1}
                            onClick={() => {
                              const next = [...ch.images];
                              const tmp = next[imgIdx]!;
                              next[imgIdx] = next[imgIdx + 1]!;
                              next[imgIdx + 1] = tmp;
                              updateChapter(idx, { images: next });
                            }}
                          >
                            ▶
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateChapter(idx, {
                                images: ch.images.filter((_, j) => j !== imgIdx),
                              })
                            }
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {storyImages.length > 0 && (
                  <AppSelect
                    title={ui.addImgToChapter}
                    value=""
                    placeholder={`+ ${ui.addImgToChapter}`}
                    searchable={storyImages.length >= 6}
                    dir={isRtl ? "rtl" : "ltr"}
                    options={storyImages.map((img, i) => {
                      const fmt = formatStoryImageLabel(img, i, isAr);
                      return {
                        value: img.id,
                        label: fmt.label,
                        subtitle: fmt.subtitle,
                        imageUrl: img.url,
                      };
                    })}
                    onChange={(imgId) => {
                      const found = storyImages.find((s) => s.id === imgId);
                      if (!found) return;
                      updateChapter(idx, {
                        images: [
                          ...ch.images,
                          {
                            imageId: found.id,
                            storyId: found.storyId,
                            url: found.url,
                            caption: found.narration?.slice(0, 120) || "",
                          },
                        ],
                      });
                    }}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ==================== TAB 3: VISUAL IDENTITY & DESIGN ==================== */}
      {tab === "design" && (
        <div className="bp-panel">
          <strong style={{ fontSize: 15 }}>{ui.templateHeading}</strong>
          <div className="bp-template-grid">
            {BOOK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className={`bp-template-card${draft.design.template === tpl.id ? " is-selected" : ""}`}
                onClick={() => applyTemplate(tpl.id)}
              >
                <div className="bp-swatch-row">
                  <span className="bp-swatch" style={{ background: tpl.coverBg }} />
                  <span className="bp-swatch" style={{ background: tpl.accentColor }} />
                  <span className="bp-swatch" style={{ background: tpl.paperColor }} />
                </div>
                <strong style={{ fontSize: 13.5 }}>
                  {isAr ? tpl.nameAr : tpl.nameEn}
                </strong>
                <span style={{ fontSize: 11.5, color: "var(--app-secondary)" }}>
                  {isAr ? tpl.descAr : tpl.descEn}
                </span>
              </button>
            ))}
          </div>

          <div className="bp-grid-2">
            <div className="bp-field">
              <label>{ui.pageSize}</label>
              <AppSelect
                title={ui.pageSize}
                value={draft.design.pageSize}
                dir={isRtl ? "rtl" : "ltr"}
                options={(Object.keys(PAGE_SIZE_SPECS) as BookPageSize[]).map(
                  (sz) => ({
                    value: sz,
                    label: isAr
                      ? PAGE_SIZE_SPECS[sz].labelAr
                      : PAGE_SIZE_SPECS[sz].labelEn,
                  }),
                )}
                onChange={(val) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, pageSize: val as BookPageSize },
                  }))
                }
              />
            </div>

            <div className="bp-field">
              <label>{ui.fontFamily}</label>
              <AppSelect
                title={ui.fontFamily}
                value={draft.design.fontFamily}
                dir={isRtl ? "rtl" : "ltr"}
                valueDir="ltr"
                options={FONT_OPTIONS.map((f) => ({
                  value: f.value,
                  label: f.label,
                }))}
                onChange={(val) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, fontFamily: val },
                  }))
                }
              />
            </div>

            <div className="bp-field">
              <label>{ui.fontSize}</label>
              <AppSelect
                title={ui.fontSize}
                value={draft.design.fontSize}
                dir={isRtl ? "rtl" : "ltr"}
                options={[
                  { value: "small", label: isAr ? "صغير (كثافة عالية)" : "Small (Compact)" },
                  { value: "medium", label: isAr ? "متوسط (قياسي للنشر)" : "Medium (Editorial)" },
                  { value: "large", label: isAr ? "كبير (مريح وكتب الأطفال)" : "Large (Easy Reading)" },
                ]}
                onChange={(val) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, fontSize: val as BookFontSize },
                  }))
                }
              />
            </div>

            <div className="bp-field">
              <label>{ui.margins}</label>
              <AppSelect
                title={ui.margins}
                value={draft.design.marginPreset}
                dir={isRtl ? "rtl" : "ltr"}
                options={[
                  { value: "narrow", label: isAr ? "ضيقة" : "Narrow" },
                  { value: "standard", label: isAr ? "قياسية متوازنة" : "Standard" },
                  { value: "wide", label: isAr ? "واسعة فاخرة" : "Wide Luxury" },
                ]}
                onChange={(val) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, marginPreset: val as BookMarginPreset },
                  }))
                }
              />
            </div>

            <div className="bp-field">
              <label>{ui.coverStyle}</label>
              <AppSelect
                title={ui.coverStyle}
                value={draft.design.coverStyle}
                dir={isRtl ? "rtl" : "ltr"}
                options={[
                  { value: "ornate_gold", label: isAr ? "إطار ذهبي مزخرف" : "Ornate Gold Frame" },
                  { value: "classic_framed", label: isAr ? "كلاسيكي بإطار" : "Classic Framed" },
                  { value: "full_bleed", label: isAr ? "غلاف سينمائي كامل" : "Full-Bleed Cinematic" },
                  { value: "minimal_editorial", label: isAr ? "تحريري عصري بسيط" : "Minimal Editorial" },
                ]}
                onChange={(val) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, coverStyle: val as BookCoverStyle },
                  }))
                }
              />
            </div>

            <div className="bp-field">
              <label>{ui.direction}</label>
              <AppSelect
                title={ui.direction}
                value={draft.design.direction}
                dir={isRtl ? "rtl" : "ltr"}
                options={[
                  { value: "rtl", label: isAr ? "يمين إلى يسار (العربية RTL)" : "Right-to-Left (Arabic RTL)" },
                  { value: "ltr", label: isAr ? "يسار إلى يمين (الإنجليزية LTR)" : "Left-to-Right (LTR)" },
                ]}
                onChange={(val) =>
                  setDraft((p) => ({
                    ...p,
                    design: {
                      ...p.design,
                      direction: val as BookDirection,
                      imageLayout: p.design.imageLayout as BookImageLayout,
                    },
                  }))
                }
              />
            </div>
          </div>

          <div className="bp-grid-3">
            <div className="bp-field">
              <label>{ui.accentColor}</label>
              <input
                type="color"
                className="bp-input"
                style={{ padding: 4 }}
                value={draft.design.accentColor}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, accentColor: e.target.value },
                  }))
                }
              />
            </div>
            <div className="bp-field">
              <label>{ui.paperColor}</label>
              <input
                type="color"
                className="bp-input"
                style={{ padding: 4 }}
                value={draft.design.paperColor}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, paperColor: e.target.value },
                  }))
                }
              />
            </div>
            <div className="bp-field">
              <label>{ui.textColor}</label>
              <input
                type="color"
                className="bp-input"
                style={{ padding: 4 }}
                value={draft.design.textColor}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, textColor: e.target.value },
                  }))
                }
              />
            </div>
          </div>

          <div className="bp-row">
            <label className="bp-check-row">
              <input
                type="checkbox"
                checked={draft.design.showPageNumbers}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, showPageNumbers: e.target.checked },
                  }))
                }
              />
              <span>{ui.optPageNums}</span>
            </label>
            <label className="bp-check-row">
              <input
                type="checkbox"
                checked={draft.design.showRunningHeader}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, showRunningHeader: e.target.checked },
                  }))
                }
              />
              <span>{ui.optHeader}</span>
            </label>
            <label className="bp-check-row">
              <input
                type="checkbox"
                checked={draft.design.highQualityImages}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, highQualityImages: e.target.checked },
                  }))
                }
              />
              <span>{ui.optHiRes}</span>
            </label>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: LIVE PREVIEW + PAGE EDITOR + QA ==================== */}
      {tab === "studio" && (
        <BookPageEditor
          book={draft}
          storyImages={storyImages}
          locale={locale}
          getIdToken={getIdToken}
          exportProgress={exportProgress}
          onUpdateBook={setDraft}
          onRebuildPages={handleRebuildEditorialPages}
          onExportDirectPdf={() => void handleExportDirectPdf()}
          onPrintPdf={handlePrintPdf}
          onNotify={(msg) => setNotice(msg)}
        />
      )}

      {/* ==================== TAB 5: SAVED BOOKS ==================== */}
      {tab === "saved" && (
        <div className="bp-panel">
          {savedBooks.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--app-secondary)" }}>
              {ui.noSaved}
            </p>
          ) : (
            <div className="bp-saved-list">
              {savedBooks.map((b) => (
                <div key={b.id} className="bp-saved-row">
                  <div>
                    <strong style={{ fontSize: 14 }}>{b.title}</strong>
                    <div style={{ fontSize: 11.5, color: "var(--app-secondary)" }}>
                      {b.authorName || "—"} · {(b.bookLanguage || b.design.direction).toUpperCase()} ·{" "}
                      {b.chapters.length} {isAr ? "فصول" : "ch"} ·{" "}
                      {b.editorialPages?.length ?? b.lastExportPageCount ?? "—"} {isAr ? "صفحة" : "pg"} ·{" "}
                      {b.exportCount} PDF
                    </div>
                  </div>
                  <div className="bp-row">
                    <button
                      type="button"
                      className="bp-btn is-primary"
                      onClick={() => void handleOpenSavedBook(b)}
                    >
                      <Printer size={13} />
                      <span>{ui.openEdit}</span>
                    </button>
                    <button
                      type="button"
                      className="bp-btn is-danger"
                      onClick={() => void handleDeleteSavedBook(b.id)}
                    >
                      <Trash2 size={13} />
                      <span>{ui.delBook}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <DraggableBottomSheet
        open={bookSummaryOpen && bookSummary !== null}
        title={tr("ملخص", "Résumé", "Summary")}
        dir={isRtl ? "rtl" : "ltr"}
        locale={locale}
        initialHeight="tall"
        testId="book-summary-sheet"
        onClose={() => setBookSummaryOpen(false)}
      >
        {bookSummary && (
          <div className="yf-kimi-summary-timeline">
            {bookSummary.steps.map((step) => {
              const isOpen = Boolean(expandedBookStep[step.id]);
              const detailText = step.detail?.trim() ?? "";
              const hasDetail = detailText.length > 0;
              const isAction = isBookActionStepKind(step.kind);
              const showStatusNote =
                step.status === "failed" || step.status === "cancelled";
              const statusNote = showStatusNote
                ? getStepStatusLabel(step.status, locale)
                : "";
              const nodeContent =
                step.status === "running" ? (
                  <LoaderCircle
                    size={14}
                    className="loading-spinner"
                    aria-hidden="true"
                  />
                ) : step.status === "failed" ? (
                  <XCircle size={15} aria-hidden="true" />
                ) : step.status === "cancelled" ? (
                  <AlertCircle size={15} aria-hidden="true" />
                ) : isAction ? (
                  renderBookStepKindIcon(step.kind, 16)
                ) : (
                  <span className="yf-kimi-timeline-dot" aria-hidden="true" />
                );

              const rowBody = (
                <>
                  <span
                    className={`yf-kimi-timeline-node${isAction ? " is-icon" : " is-dot"}`}
                    aria-hidden="true"
                  >
                    {nodeContent}
                  </span>
                  <span className="yf-kimi-timeline-content">
                    <span className="yf-kimi-timeline-title-row">
                      <span className="yf-kimi-timeline-label" dir="auto">
                        {step.label}
                      </span>
                      {hasDetail && (
                        <ChevronRight
                          size={14}
                          className={`yf-kimi-timeline-chevron${isOpen ? " is-open" : ""}`}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    {showStatusNote && (
                      <span
                        className={`yf-kimi-timeline-note is-${step.status}`}
                        dir="auto"
                      >
                        {statusNote}
                      </span>
                    )}
                  </span>
                </>
              );

              return (
                <div
                  key={step.id}
                  className={`yf-kimi-timeline-row is-${step.status}${isAction ? " is-action" : " is-status"}`}
                >
                  {hasDetail ? (
                    <button
                      type="button"
                      className="yf-kimi-timeline-head is-expandable"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setExpandedBookStep((prev) => ({
                          ...prev,
                          [step.id]: !prev[step.id],
                        }))
                      }
                    >
                      {rowBody}
                    </button>
                  ) : (
                    <div className="yf-kimi-timeline-head is-static">
                      {rowBody}
                    </div>
                  )}
                  {hasDetail && isOpen && (
                    <div className="yf-kimi-timeline-detail" dir="auto">
                      {detailText}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </DraggableBottomSheet>
    </section>
  );
}