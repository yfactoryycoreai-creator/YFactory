import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type DocumentData,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { requireSignedInUid } from "@/lib/e2eeBrowserVault";
import { loadChatModels, sendChatCompletion } from "@/lib/chatApi";

export type BookTemplateId =
  | "fantasy"
  | "mystery"
  | "adventure"
  | "children"
  | "scifi"
  | "educational";

export type BookPageSize = "a4" | "letter" | "trade_6x9" | "a5" | "square_8x8";
export type BookMarginPreset = "narrow" | "standard" | "wide";
export type BookFontSize = "small" | "medium" | "large";
export type BookImageLayout =
  | "editorial_auto"
  | "top"
  | "bottom"
  | "full_page"
  | "alternating";
export type BookCoverStyle =
  | "classic_framed"
  | "full_bleed"
  | "minimal_editorial"
  | "ornate_gold";
export type BookDirection = "rtl" | "ltr";

export type BookNarrativeTone =
  | "literary"
  | "cinematic"
  | "epic"
  | "mystery"
  | "children"
  | "educational";

export type EditorialPageLayout =
  | "image_right_text_left"
  | "image_left_text_right"
  | "image_top_text_bottom"
  | "text_top_image_bottom"
  | "full_bleed_image"
  | "text_only"
  | "hero_plus_gallery"
  | "chapter_opener"
  | "quote_callout"
  | "multi_column_editorial";

export type EditorialPageKind =
  | "cover"
  | "title_page"
  | "copyright"
  | "toc"
  | "intro"
  | "editorial"
  | "back_cover";

export type BookImageFocalPoint = "center" | "top" | "bottom" | "left" | "right";
export type BookImageFit = "cover" | "contain";
export type BookTextAlignment = "start" | "center" | "justify";

export type BookChapterImage = {
  imageId: string;
  storyId: string;
  url: string;
  caption: string;
  scale?: number;
  focalPoint?: BookImageFocalPoint;
  fit?: BookImageFit;
};

export type BookChapter = {
  id: string;
  title: string;
  subtitle?: string;
  quote?: string;
  body: string;
  images: BookChapterImage[];
};

export type BookEditorialPage = {
  id: string;
  kind: EditorialPageKind;
  layout: EditorialPageLayout;
  chapterIndex?: number;
  chapterTitle?: string;
  heading?: string;
  subheading?: string;
  body: string;
  quote?: string;
  images: BookChapterImage[];
  marginPreset?: BookMarginPreset;
  alignment?: BookTextAlignment;
  locked?: boolean;
};

export type BookDesignSettings = {
  template: BookTemplateId;
  pageSize: BookPageSize;
  fontFamily: string;
  marginPreset: BookMarginPreset;
  fontSize: BookFontSize;
  imageLayout: BookImageLayout;
  coverStyle: BookCoverStyle;
  accentColor: string;
  paperColor: string;
  textColor: string;
  direction: BookDirection;
  showPageNumbers: boolean;
  showRunningHeader: boolean;
  highQualityImages: boolean;
};

export type SavedBookProject = {
  id: string;
  storyId: string | null;
  storyName: string;
  bookLanguage?: string;
  narrativeTone?: BookNarrativeTone;
  title: string;
  subtitle: string;
  authorName: string;
  coverImageUrl: string | null;
  coverImageId: string | null;
  copyrightText: string;
  rightsNotice: string;
  includeTitlePage?: boolean;
  includeIntro: boolean;
  introTitle: string;
  introText: string;
  includeToc: boolean;
  includeBackCover?: boolean;
  backCoverTitle?: string;
  backCoverText?: string;
  chapters: BookChapter[];
  editorialPages?: BookEditorialPage[];
  design: BookDesignSettings;
  exportCount: number;
  lastExportedAt: number | null;
  lastExportPageCount: number | null;
  createdAt: number;
  updatedAt: number;
};

export type StoryAssetImage = {
  id: string;
  storyId: string;
  url: string;
  sceneNumber: number;
  prompt: string;
  narration?: string;
  scenePrompt?: string;
  cleanSummary?: string;
  aspectRatio?: string;
  createdAt: number;
};

export type StoryAssetsResponse = {
  storyId: string;
  storyName: string;
  script: string;
  characterTraits?: string[];
  aspectRatio?: string;
  images: StoryAssetImage[];
};

export type BookWriterModelOption = {
  provider: string;
  providerName: string;
  keyId: string;
  modelName: string;
  recommended: boolean;
};

export type BookModelSelection = {
  provider: string;
  keyId: string;
  modelName: string;
};

export type ComposeBookNarrativeRequest = {
  storyName: string;
  script?: string;
  characterTraits?: string[];
  bookLanguage: string;
  narrativeTone?: BookNarrativeTone;
  authorName?: string;
  targetChapters?: number;
  preservePlot?: boolean;
  includeDialogue?: boolean;
  customInstructions?: string;
  modelSelection?: Partial<BookModelSelection>;
  scenes: Array<{
    imageId: string;
    storyId: string;
    url: string;
    sceneNumber: number;
    prompt?: string;
    narration?: string;
  }>;
};

export type ComposeBookNarrativeResponse = {
  bookLanguage: string;
  direction: BookDirection;
  title: string;
  subtitle: string;
  introTitle: string;
  introText: string;
  backCoverTitle: string;
  backCoverText: string;
  chapters: BookChapter[];
  modelUsed: {
    provider: string;
    keyId: string;
    modelName: string;
  };
};

export const BOOK_COMPOSE_BATCH_SIZE = 4;

export type BookComposeBatchProgress = {
  phase: "batch_start" | "batch_complete";
  batchIndex: number;
  totalBatches: number;
  chapterStart: number;
  chapterEnd: number;
  completedChapters: number;
  totalChapters: number;
  modelName: string;
};

export type BookLanguageOption = {
  code: string;
  labelEn: string;
  labelAr: string;
  nativeLabel: string;
  direction: BookDirection;
};

export const BOOK_LANGUAGES: ReadonlyArray<BookLanguageOption> = [
  { code: "ar", labelEn: "Arabic", labelAr: "العربية (فصحى أدبية)", nativeLabel: "العربية", direction: "rtl" },
  { code: "en", labelEn: "English", labelAr: "الإنجليزية", nativeLabel: "English", direction: "ltr" },
  { code: "fr", labelEn: "French", labelAr: "الفرنسية", nativeLabel: "Français", direction: "ltr" },
  { code: "es", labelEn: "Spanish", labelAr: "الإسبانية", nativeLabel: "Español", direction: "ltr" },
  { code: "de", labelEn: "German", labelAr: "الألمانية", nativeLabel: "Deutsch", direction: "ltr" },
  { code: "tr", labelEn: "Turkish", labelAr: "التركية", nativeLabel: "Türkçe", direction: "ltr" },
  { code: "it", labelEn: "Italian", labelAr: "الإيطالية", nativeLabel: "Italiano", direction: "ltr" },
  { code: "pt", labelEn: "Portuguese", labelAr: "البرتغالية", nativeLabel: "Português", direction: "ltr" },
  { code: "ja", labelEn: "Japanese", labelAr: "اليابانية", nativeLabel: "日本語", direction: "ltr" },
  { code: "ko", labelEn: "Korean", labelAr: "الكورية", nativeLabel: "한국어", direction: "ltr" },
  { code: "zh", labelEn: "Chinese", labelAr: "الصينية", nativeLabel: "中文", direction: "ltr" },
  { code: "ur", labelEn: "Urdu", labelAr: "الأردية", nativeLabel: "اردو", direction: "rtl" },
  { code: "fa", labelEn: "Persian", labelAr: "الفارسية", nativeLabel: "فارسی", direction: "rtl" },
  { code: "hi", labelEn: "Hindi", labelAr: "الهندية", nativeLabel: "हिन्दी", direction: "ltr" },
  { code: "id", labelEn: "Indonesian", labelAr: "الإندونيسية", nativeLabel: "Bahasa Indonesia", direction: "ltr" },
  { code: "ru", labelEn: "Russian", labelAr: "الروسية", nativeLabel: "Русский", direction: "ltr" },
];

export const EDITORIAL_LAYOUT_SPECS: ReadonlyArray<{
  id: EditorialPageLayout;
  labelEn: string;
  labelAr: string;
  descEn: string;
  descAr: string;
  maxImages: number;
}> = [
  {
    id: "image_right_text_left",
    labelEn: "Image Right · Text Left",
    labelAr: "صورة يمين · نص يسار",
    descEn: "Balanced editorial split with artwork on the right column.",
    descAr: "توزيع تحريري متوازن: الصورة في اليمين والنص في اليسار.",
    maxImages: 1,
  },
  {
    id: "image_left_text_right",
    labelEn: "Image Left · Text Right",
    labelAr: "صورة يسار · نص يمين",
    descEn: "Balanced editorial split with artwork on the left column.",
    descAr: "توزيع تحريري متوازن: الصورة في اليسار والنص في اليمين.",
    maxImages: 1,
  },
  {
    id: "image_top_text_bottom",
    labelEn: "Feature Image Top · Story Below",
    labelAr: "صورة علوية · سرد أسفلها",
    descEn: "Wide visual centerpiece above rich story prose.",
    descAr: "صورة واسعة في أعلى الصفحة يتبعها السرد القصصي.",
    maxImages: 1,
  },
  {
    id: "text_top_image_bottom",
    labelEn: "Story Top · Visual Bottom",
    labelAr: "سرد علوي · صورة بالأسفل",
    descEn: "Opens with literary narrative anchored by an illustration below.",
    descAr: "تبدأ الصفحة بالسرد الأدبي وتُختَم بلوحة فنية بالأسفل.",
    maxImages: 1,
  },
  {
    id: "full_bleed_image",
    labelEn: "Full-Page Showcase Plate",
    labelAr: "لوحة فنية بعرض الصفحة",
    descEn: "Cinematic full-page illustration with a subtle literary caption.",
    descAr: "صورة سينمائية رئيسية تملأ الصفحة مع تعليق أدبي أنيق.",
    maxImages: 1,
  },
  {
    id: "text_only",
    labelEn: "Literary Text Page",
    labelAr: "صفحة نصية أدبية",
    descEn: "Pure distraction-free reading page with generous typography.",
    descAr: "صفحة قراءة أدبية صافية بدون صور بمسافات مريحة.",
    maxImages: 0,
  },
  {
    id: "hero_plus_gallery",
    labelEn: "Hero Image + Supporting Panels",
    labelAr: "صورة رئيسية + صور داعمة",
    descEn: "Combines a lead scene with 1–2 supporting visual beats and prose.",
    descAr: "تجمع بين مشهد رئيسي وصور داعمة متناسقة مع النص.",
    maxImages: 3,
  },
  {
    id: "chapter_opener",
    labelEn: "Cinematic Chapter Opener",
    labelAr: "افتتاحية فصل سينمائية",
    descEn: "Dramatic chapter title banner, artwork frame, and opening prose.",
    descAr: "صفحة افتتاحية فخمة للفصل بعنوان بارز وإطار سينمائي.",
    maxImages: 1,
  },
  {
    id: "quote_callout",
    labelEn: "Featured Quote & Reflection",
    labelAr: "صفحة اقتباس مميزة",
    descEn: "Editorial pull-quote spotlight paired with atmosphere or artwork.",
    descAr: "إبراز عبارة ملهمة أو اقتباس محوري بتصميم مطبعي فاخر.",
    maxImages: 1,
  },
  {
    id: "multi_column_editorial",
    labelEn: "Two-Column Magazine Spread",
    labelAr: "تصميم تحريري بعمودين",
    descEn: "Structured two-column editorial layout for rich lore or exposition.",
    descAr: "توزيع تحريري بعمودين مثالي للسرد الغني أو المعلومات التفصيلية.",
    maxImages: 1,
  },
];

export const NARRATIVE_TONE_OPTIONS: ReadonlyArray<{
  id: BookNarrativeTone;
  labelEn: string;
  labelAr: string;
}> = [
  { id: "literary", labelEn: "Rich Literary Novel", labelAr: "روائي أدبي غني" },
  { id: "cinematic", labelEn: "Cinematic Action & Drama", labelAr: "سينمائي درامي مشوّق" },
  { id: "epic", labelEn: "Epic Dark Fantasy", labelAr: "ملحمي وفانتازيا" },
  { id: "mystery", labelEn: "Atmospheric Mystery", labelAr: "غموض وتشويق" },
  { id: "children", labelEn: "Warm Children's Storytelling", labelAr: "حكايات أطفال دافئة" },
  { id: "educational", labelEn: "Clear Educational Narrative", labelAr: "تعليمي منظم وواضح" },
];

export type BookTemplatePreset = {
  id: BookTemplateId;
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  accentColor: string;
  paperColor: string;
  textColor: string;
  coverBg: string;
  coverText: string;
  coverStyle: BookCoverStyle;
  fontRtl: string;
  fontLtr: string;
  borderStyle: "ornate" | "noir" | "expedition" | "playful" | "tech" | "academic";
};

export const BOOK_TEMPLATES: ReadonlyArray<BookTemplatePreset> = [
  {
    id: "fantasy",
    nameEn: "Fantasy",
    nameAr: "فانتازيا وخيال",
    descEn: "Warm parchment pages, royal gold frames, classic serif feel.",
    descAr: "ورق دافئ بإطارات ذهبية ملكية ولمسة كلاسيكية.",
    accentColor: "#b8860b",
    paperColor: "#fbf7ee",
    textColor: "#231e18",
    coverBg: "#15111b",
    coverText: "#f6e3b4",
    coverStyle: "ornate_gold",
    fontRtl: "Amiri",
    fontLtr: "Georgia",
    borderStyle: "ornate",
  },
  {
    id: "mystery",
    nameEn: "Mystery",
    nameAr: "غموض وإثارة",
    descEn: "Crisp ivory stock, noir slate accents, dramatic chapter headers.",
    descAr: "تصميم غامض بتباين أنيق وعناوين فصول درامية.",
    accentColor: "#9f1239",
    paperColor: "#f8f7f4",
    textColor: "#18181b",
    coverBg: "#111216",
    coverText: "#f4f4f5",
    coverStyle: "classic_framed",
    fontRtl: "Cairo",
    fontLtr: "Georgia",
    borderStyle: "noir",
  },
  {
    id: "adventure",
    nameEn: "Adventure",
    nameAr: "مغامرة ورحلات",
    descEn: "Expedition terracotta accents and bold storytelling headers.",
    descAr: "طابع رحلات ومغامرات بألوان دافئة وتنسيق حيوي.",
    accentColor: "#b45309",
    paperColor: "#fcf9f2",
    textColor: "#241d15",
    coverBg: "#1c241b",
    coverText: "#fde68a",
    coverStyle: "full_bleed",
    fontRtl: "Cairo",
    fontLtr: "Trebuchet MS",
    borderStyle: "expedition",
  },
  {
    id: "children",
    nameEn: "Children's Stories",
    nameAr: "قصص الأطفال",
    descEn: "Bright cheerful frames, larger readable text, picture-book feel.",
    descAr: "إطارات مبهجة، خط كبير وواضح، وتنسيق مناسب لكتب الأطفال.",
    accentColor: "#0284c7",
    paperColor: "#fffdf7",
    textColor: "#1e293b",
    coverBg: "#0f3d5e",
    coverText: "#fef08a",
    coverStyle: "full_bleed",
    fontRtl: "Tajawal",
    fontLtr: "Verdana",
    borderStyle: "playful",
  },
  {
    id: "scifi",
    nameEn: "Science Fiction",
    nameAr: "خيال علمي",
    descEn: "Geometric cyber lines, clean technical typography, sleek framing.",
    descAr: "خطوط هندسية عصرية وتصميم تقني أنيق للخيال العلمي.",
    accentColor: "#0891b2",
    paperColor: "#f7fafc",
    textColor: "#0f172a",
    coverBg: "#091322",
    coverText: "#bae6fd",
    coverStyle: "minimal_editorial",
    fontRtl: "Cairo",
    fontLtr: "Segoe UI",
    borderStyle: "tech",
  },
  {
    id: "educational",
    nameEn: "Educational Books",
    nameAr: "الكتب التعليمية",
    descEn: "Clean academic typography, structured chapters, print-first clarity.",
    descAr: "تنظيم أكاديمي واضح للفصول والصور والطباعة التعليمية.",
    accentColor: "#1d4ed8",
    paperColor: "#ffffff",
    textColor: "#111827",
    coverBg: "#13294b",
    coverText: "#f8fafc",
    coverStyle: "minimal_editorial",
    fontRtl: "Cairo",
    fontLtr: "Arial",
    borderStyle: "academic",
  },
];

export const PAGE_SIZE_SPECS: Record<
  BookPageSize,
  { labelEn: string; labelAr: string; widthPt: number; heightPt: number; cssSize: string }
> = {
  a4: { labelEn: "A4 (210 × 297 mm)", labelAr: "A4 (210 × 297 مم)", widthPt: 595, heightPt: 842, cssSize: "210mm 297mm" },
  letter: { labelEn: "US Letter (8.5 × 11 in)", labelAr: "Letter (8.5 × 11 إنش)", widthPt: 612, heightPt: 792, cssSize: "8.5in 11in" },
  trade_6x9: { labelEn: "Trade Book (6 × 9 in)", labelAr: "كتاب مطبوع (6 × 9 إنش)", widthPt: 432, heightPt: 648, cssSize: "6in 9in" },
  a5: { labelEn: "A5 Novel (148 × 210 mm)", labelAr: "رواية A5 (148 × 210 مم)", widthPt: 420, heightPt: 595, cssSize: "148mm 210mm" },
  square_8x8: { labelEn: "Picture Book (8 × 8 in)", labelAr: "كتاب مصور مربع (8 × 8 إنش)", widthPt: 576, heightPt: 576, cssSize: "8in 8in" },
};

export const FONT_OPTIONS: ReadonlyArray<{ value: string; label: string; stack: string }> = [
  { value: "Amiri", label: "Amiri (Arabic Classic Serif)", stack: "'Amiri', 'Traditional Arabic', Georgia, serif" },
  { value: "Cairo", label: "Cairo (Modern Arabic & Latin)", stack: "'Cairo', 'Segoe UI', Tahoma, sans-serif" },
  { value: "Tajawal", label: "Tajawal (Friendly Readable)", stack: "'Tajawal', 'Segoe UI', sans-serif" },
  { value: "Georgia", label: "Georgia (Classic Book Serif)", stack: "Georgia, 'Times New Roman', serif" },
  { value: "Merriweather", label: "Merriweather (Editorial Serif)", stack: "'Merriweather', Georgia, serif" },
  { value: "Segoe UI", label: "Clean Sans (Modern Editorial)", stack: "'Segoe UI', system-ui, -apple-system, sans-serif" },
  { value: "Verdana", label: "Verdana (Children's Clarity)", stack: "Verdana, Geneva, sans-serif" },
];

export function getTemplatePreset(id: BookTemplateId): BookTemplatePreset {
  return BOOK_TEMPLATES.find((t) => t.id === id) ?? BOOK_TEMPLATES[0]!;
}

export function getBookLanguageOption(code: string): BookLanguageOption {
  const base = code.trim().toLowerCase().split(/[-_]/)[0] || "ar";
  return BOOK_LANGUAGES.find((l) => l.code === base) ?? BOOK_LANGUAGES[0]!;
}

export function detectTextDirection(text: string): BookDirection {
  const rtlMatches = text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) ?? [];
  const ltrMatches = text.match(/[A-Za-z]/g) ?? [];
  return rtlMatches.length >= ltrMatches.length && rtlMatches.length > 0 ? "rtl" : "ltr";
}

export function defaultRightsNotice(dir: BookDirection): string {
  if (dir === "rtl") {
    return "ملاحظة الحقوق والترخيص: يحتوي هذا الكتاب على نصوص و/أو رسومات مولّدة بالذكاء الاصطناعي. تقع على عاتق المؤلف مسؤولية التحقق من شروط ترخيص مزوّد النماذج والخطوط والصور قبل أي نشر أو بيع تجاري.";
  }
  return "Licensing & Rights Notice: This book may include AI-generated text and/or illustrations. Commercial distribution rights depend on the licensing terms of the underlying AI providers, fonts, and third-party assets used. Verify all licenses before commercial publication.";
}

export function sanitizeRawPromptSnippet(raw: string): string {
  return String(raw || "")
    .replace(/^Character traits to keep consistent:[^\n]*[\n]?/gim, "")
    .replace(/No distortion,?\s*no morphing face[^.]*\.?/gi, "")
    .replace(/^(?:Scene|Shot|Frame|Panel)\s*\d+\s*[:.-]\s*/gim, "")
    .replace(
      /^(?:Wide|Close-up|Medium|Low-angle|High-angle|Panoramic|Final|Epic|Fast-paced)\s+(?:cinematic\s+|dramatic\s+|hero\s+)?(?:shot|view|montage|scene)\s+(?:of\s+)?/gim,
      "",
    )
    .replace(
      /,?\s*(?:evoking|capturing|embodying|like|inspired by)\s+(?:the\s+)?(?:dark\s+aesthetic\s+of\s+)?(?:Attack on Titan|Jujutsu Kaisen|Naruto|Demon Slayer|Studio Ghibli|Pixar|Disney|traditional anime[^,.]*)/gi,
      "",
    )
    .replace(/\s{2,}/g, " ")
    .replace(/^[,;:\s-]+|[,;\s]+$/g, "")
    .trim();
}

export function buildChaptersFromStory(
  storyName: string,
  script: string,
  images: StoryAssetImage[],
  dir: BookDirection,
): BookChapter[] {
  const cleanScript = script.trim();

  // Filter out pure prompt lines if the script itself is just a numbered prompt list
  const rawSections = cleanScript
    ? cleanScript
        .split(/\n{2,}|(?=^(?:Chapter|CHAPTER|الفصل)\s+[\d٠-٩]+)/m)
        .map((s) => sanitizeRawPromptSnippet(s))
        .filter((s) => s.length > 0)
    : [];

  // Group into balanced commercial chapters instead of 25 tiny 1-line chapters
  const targetChapterCount =
    rawSections.length > 0 && rawSections.length <= 16
      ? rawSections.length
      : images.length > 0
        ? Math.max(
            1,
            Math.min(
              12,
              images.length <= 4
                ? images.length
                : Math.ceil(images.length / 3),
            ),
          )
        : 1;

  const chapters: BookChapter[] = [];
  for (let i = 0; i < targetChapterCount; i += 1) {
    let body = "";
    let title = dir === "rtl" ? `الفصل ${i + 1}` : `Chapter ${i + 1}`;

    if (rawSections.length > 0) {
      const start = Math.floor((i * rawSections.length) / targetChapterCount);
      const end = Math.max(
        start + 1,
        Math.floor(((i + 1) * rawSections.length) / targetChapterCount),
      );
      const merged = rawSections.slice(start, end).join("\n\n");
      const lines = merged
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length > 1 && lines[0]!.length <= 75) {
        const cleanedHeading = lines[0]!
          .replace(/^#+\s*/, "")
          .replace(/^(?:Chapter|CHAPTER|الفصل)\s*[\d٠-٩]+\s*[:.-]?\s*/i, "")
          .trim();
        if (cleanedHeading) title = cleanedHeading;
        body = lines.slice(1).join("\n\n");
      } else {
        body = merged;
      }
    } else if (i === 0 && targetChapterCount === 1 && storyName) {
      title = storyName;
    }

    chapters.push({
      id: `ch_${i + 1}`,
      title,
      body,
      images: [],
    });
  }

  // Distribute story images across chapters cleanly without leaking raw camera prompts
  if (images.length > 0) {
    images.forEach((img, idx) => {
      const targetIdx = Math.min(
        chapters.length - 1,
        Math.floor((idx * chapters.length) / images.length),
      );
      const ch = chapters[targetIdx]!;
      const preferredNarrative = (img.narration || "").trim();
      if (!ch.body.trim() && preferredNarrative) {
        ch.body = preferredNarrative;
      } else if (preferredNarrative && !ch.body.includes(preferredNarrative)) {
        ch.body = ch.body ? `${ch.body}\n\n${preferredNarrative}` : preferredNarrative;
      }
      ch.images.push({
        imageId: img.id,
        storyId: img.storyId,
        url: img.url,
        caption: preferredNarrative
          ? preferredNarrative.slice(0, 120)
          : "",
      });
    });
  }

  return chapters;
}

/**
 * Generates an intelligent, non-repetitive editorial page plan from chapters,
 * mixing openers, split spreads, literary text pages, galleries, and pull-quotes.
 */
export function buildEditorialBlueprint(book: {
  title: string;
  subtitle: string;
  authorName: string;
  coverImageUrl: string | null;
  includeTitlePage?: boolean;
  includeIntro: boolean;
  introTitle: string;
  introText: string;
  includeToc: boolean;
  includeBackCover?: boolean;
  backCoverTitle?: string;
  backCoverText?: string;
  chapters: BookChapter[];
  design: BookDesignSettings;
}): BookEditorialPage[] {
  const pages: BookEditorialPage[] = [];
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  pages.push({
    id: nextId("cover"),
    kind: "cover",
    layout: "full_bleed_image",
    heading: book.title,
    subheading: book.subtitle,
    body: book.authorName,
    images: book.coverImageUrl
      ? [{ imageId: "", storyId: "", url: book.coverImageUrl, caption: "" }]
      : [],
  });

  if (book.includeTitlePage !== false) {
    pages.push({
      id: nextId("title"),
      kind: "title_page",
      layout: "text_only",
      heading: book.title,
      subheading: book.subtitle,
      body: book.authorName,
      images: [],
      alignment: "center",
    });
  }

  pages.push({
    id: nextId("copy"),
    kind: "copyright",
    layout: "text_only",
    heading: book.title,
    body: "",
    images: [],
  });

  if (book.includeToc && book.chapters.length > 0) {
    pages.push({
      id: nextId("toc"),
      kind: "toc",
      layout: "text_only",
      heading: book.design.direction === "rtl" ? "فهرس المحتويات" : "Table of Contents",
      body: "",
      images: [],
    });
  }

  if (book.includeIntro && book.introText.trim()) {
    pages.push({
      id: nextId("intro"),
      kind: "intro",
      layout: "text_only",
      heading: book.introTitle,
      body: book.introText.trim(),
      images: [],
      alignment: "justify",
    });
  }

  // Smart editorial cadence that avoids repeating identical layouts consecutively
  const singleImageCycle: EditorialPageLayout[] = [
    "image_right_text_left",
    "image_top_text_bottom",
    "image_left_text_right",
    "text_top_image_bottom",
    "multi_column_editorial",
  ];
  let lastLayout: EditorialPageLayout = "text_only";
  let cycleIdx = 0;

  const pickNextLayout = (preferred?: EditorialPageLayout): EditorialPageLayout => {
    if (preferred && preferred !== lastLayout) {
      lastLayout = preferred;
      return preferred;
    }
    for (let tries = 0; tries < singleImageCycle.length; tries += 1) {
      const cand = singleImageCycle[(cycleIdx + tries) % singleImageCycle.length]!;
      if (cand !== lastLayout) {
        cycleIdx = (cycleIdx + tries + 1) % singleImageCycle.length;
        lastLayout = cand;
        return cand;
      }
    }
    lastLayout = "image_top_text_bottom";
    return lastLayout;
  };

  const budgetTextOnly =
    book.design.pageSize === "a5" || book.design.pageSize === "trade_6x9"
      ? 1050
      : 1450;
  const budgetWithImage = Math.round(budgetTextOnly * 0.56);

  book.chapters.forEach((chapter, chIdx) => {
    const paragraphs = chapter.body
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const images = [...chapter.images];

    // 1. Cinematic Chapter Opener page
    const openerImage = images.shift();
    const openerParagraphs: string[] = [];
    let openerLen = 0;
    const openerBudget = openerImage ? Math.round(budgetWithImage * 0.65) : Math.round(budgetTextOnly * 0.7);
    while (paragraphs.length > 0 && (openerParagraphs.length === 0 || openerLen + paragraphs[0]!.length <= openerBudget)) {
      const nextP = paragraphs.shift()!;
      openerParagraphs.push(nextP);
      openerLen += nextP.length + 30;
    }

    pages.push({
      id: nextId("ch"),
      kind: "editorial",
      layout: "chapter_opener",
      chapterIndex: chIdx,
      chapterTitle: chapter.title,
      heading: chapter.title,
      subheading: chapter.subtitle,
      body: openerParagraphs.join("\n\n"),
      images: openerImage ? [openerImage] : [],
      alignment: "justify",
    });
    lastLayout = "chapter_opener";

    // 2. Distribute remaining prose and images dynamically
    while (paragraphs.length > 0 || images.length > 0) {
      if (images.length >= 3 && paragraphs.length > 0) {
        // Hero + supporting visual spread
        const bundle = images.splice(0, 3);
        const chunk: string[] = [];
        let len = 0;
        while (paragraphs.length > 0 && (chunk.length === 0 || len + paragraphs[0]!.length <= Math.round(budgetWithImage * 0.72))) {
          const p = paragraphs.shift()!;
          chunk.push(p);
          len += p.length + 30;
        }
        pages.push({
          id: nextId("pg"),
          kind: "editorial",
          layout: pickNextLayout("hero_plus_gallery"),
          chapterIndex: chIdx,
          chapterTitle: chapter.title,
          body: chunk.join("\n\n"),
          images: bundle,
          alignment: "justify",
        });
        continue;
      }

      if (images.length > 0 && paragraphs.length > 0) {
        const img = images.shift()!;
        const layout = pickNextLayout();
        const maxChars =
          layout === "multi_column_editorial"
            ? Math.round(budgetWithImage * 1.15)
            : budgetWithImage;
        const chunk: string[] = [];
        let len = 0;
        while (paragraphs.length > 0 && (chunk.length === 0 || len + paragraphs[0]!.length <= maxChars)) {
          const p = paragraphs.shift()!;
          chunk.push(p);
          len += p.length + 30;
        }
        pages.push({
          id: nextId("pg"),
          kind: "editorial",
          layout,
          chapterIndex: chIdx,
          chapterTitle: chapter.title,
          body: chunk.join("\n\n"),
          images: [img],
          alignment: "justify",
        });
        continue;
      }

      if (paragraphs.length > 0) {
        // Pure literary reading page (or two-column editorial for variety)
        const chunk: string[] = [];
        let len = 0;
        while (paragraphs.length > 0 && (chunk.length === 0 || len + paragraphs[0]!.length <= budgetTextOnly)) {
          const p = paragraphs.shift()!;
          chunk.push(p);
          len += p.length + 30;
        }
        const layout: EditorialPageLayout =
          lastLayout === "text_only" && chunk.join(" ").length > 700
            ? "multi_column_editorial"
            : "text_only";
        lastLayout = layout;
        pages.push({
          id: nextId("pg"),
          kind: "editorial",
          layout,
          chapterIndex: chIdx,
          chapterTitle: chapter.title,
          body: chunk.join("\n\n"),
          images: [],
          alignment: "justify",
        });
        continue;
      }

      // Remaining images with no leftover prose -> full-bleed showcase or hero gallery
      if (images.length >= 2) {
        const pair = images.splice(0, Math.min(3, images.length));
        pages.push({
          id: nextId("pg"),
          kind: "editorial",
          layout: "hero_plus_gallery",
          chapterIndex: chIdx,
          chapterTitle: chapter.title,
          body: "",
          images: pair,
        });
        lastLayout = "hero_plus_gallery";
      } else if (images.length === 1) {
        const solo = images.shift()!;
        pages.push({
          id: nextId("pg"),
          kind: "editorial",
          layout: "full_bleed_image",
          chapterIndex: chIdx,
          chapterTitle: chapter.title,
          body: solo.caption || "",
          images: [solo],
        });
        lastLayout = "full_bleed_image";
      }
    }

    // 3. Optional Pull-Quote callout page on key chapters (every 2nd chapter if quote exists)
    if (chapter.quote && chapter.quote.trim() && (chIdx % 2 === 1 || book.chapters.length <= 3)) {
      pages.push({
        id: nextId("quote"),
        kind: "editorial",
        layout: "quote_callout",
        chapterIndex: chIdx,
        chapterTitle: chapter.title,
        quote: chapter.quote.trim(),
        body: "",
        images: [],
        alignment: "center",
      });
      lastLayout = "quote_callout";
    }
  });

  if (book.includeBackCover !== false) {
    pages.push({
      id: nextId("back"),
      kind: "back_cover",
      layout: "text_only",
      heading:
        book.backCoverTitle?.trim() ||
        (book.design.direction === "rtl" ? "عن هذا الكتاب" : "About This Book"),
      body:
        book.backCoverText?.trim() ||
        book.subtitle ||
        book.introText.trim().slice(0, 500),
      images: book.coverImageUrl
        ? [{ imageId: "", storyId: "", url: book.coverImageUrl, caption: "" }]
        : [],
      alignment: "center",
    });
  }

  return pages;
}

export class BookApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "BookApiError";
    this.code = code;
    this.status = status;
  }
}

function booksCollection(uid: string) {
  if (!firestore) {
    throw new BookApiError("Firebase Firestore is not configured.", "firestore_unavailable", 500);
  }
  return collection(firestore, "users", uid, "bookExports");
}

function toMillisBook(val: unknown, fallback = Date.now()): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  return fallback;
}

function stripUndefinedBook<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function normalizeSavedBook(id: string, data: DocumentData): SavedBookProject {
  const createdAt = toMillisBook(data.createdAt);
  const updatedAt = toMillisBook(data.updatedAt, createdAt);
  return {
    id,
    storyId: typeof data.storyId === "string" ? data.storyId : null,
    storyName: typeof data.storyName === "string" ? data.storyName : "",
    bookLanguage: typeof data.bookLanguage === "string" ? data.bookLanguage : "ar",
    narrativeTone:
      typeof data.narrativeTone === "string"
        ? (data.narrativeTone as BookNarrativeTone)
        : "literary",
    title: typeof data.title === "string" ? data.title : "Untitled Book",
    subtitle: typeof data.subtitle === "string" ? data.subtitle : "",
    authorName: typeof data.authorName === "string" ? data.authorName : "",
    coverImageUrl: typeof data.coverImageUrl === "string" ? data.coverImageUrl : null,
    coverImageId: typeof data.coverImageId === "string" ? data.coverImageId : null,
    copyrightText: typeof data.copyrightText === "string" ? data.copyrightText : "",
    rightsNotice: typeof data.rightsNotice === "string" ? data.rightsNotice : "",
    includeTitlePage: data.includeTitlePage !== false,
    includeIntro: data.includeIntro !== false,
    introTitle: typeof data.introTitle === "string" ? data.introTitle : "",
    introText: typeof data.introText === "string" ? data.introText : "",
    includeToc: data.includeToc !== false,
    includeBackCover: data.includeBackCover !== false,
    backCoverTitle: typeof data.backCoverTitle === "string" ? data.backCoverTitle : "",
    backCoverText: typeof data.backCoverText === "string" ? data.backCoverText : "",
    chapters: Array.isArray(data.chapters) ? (data.chapters as BookChapter[]) : [],
    editorialPages: Array.isArray(data.editorialPages)
      ? (data.editorialPages as BookEditorialPage[])
      : undefined,
    design: (data.design as BookDesignSettings) ?? {
      template: "fantasy",
      pageSize: "trade_6x9",
      fontFamily: "Georgia, serif",
      marginPreset: "standard",
      fontSize: "medium",
      imageLayout: "editorial_auto",
      coverStyle: "classic_framed",
      accentColor: "#c89b3c",
      paperColor: "#faf6ef",
      textColor: "#1d1a16",
      direction: "rtl",
      showPageNumbers: true,
      showRunningHeader: true,
      highQualityImages: true,
    },
    exportCount: typeof data.exportCount === "number" ? data.exportCount : 0,
    lastExportedAt:
      typeof data.lastExportedAt === "number" ? data.lastExportedAt : null,
    lastExportPageCount:
      typeof data.lastExportPageCount === "number" ? data.lastExportPageCount : null,
    createdAt,
    updatedAt,
  };
}

export async function fetchSavedBooks(
  _idToken: string,
): Promise<SavedBookProject[]> {
  const uid = requireSignedInUid();
  const snap = await getDocs(
    query(booksCollection(uid), orderBy("updatedAt", "desc")),
  );
  return snap.docs.map((d) => normalizeSavedBook(d.id, d.data()));
}

export async function fetchBookWriterModels(
  idToken: string,
): Promise<BookWriterModelOption[]> {
  const models = await loadChatModels(idToken);
  return models.map((m, idx) => ({
    provider: m.provider,
    providerName: m.providerName,
    keyId: m.id,
    modelName: m.modelName,
    recommended: idx === 0 || /gemini|claude|gpt|deepseek/i.test(m.modelName),
  }));
}

function tryParseJsonPayloadBook(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function groupScenesIntoChaptersBrowser(
  scenes: ComposeBookNarrativeRequest["scenes"],
  targetChapters?: number,
): Array<{ chapterIndex: number; scenes: ComposeBookNarrativeRequest["scenes"] }> {
  if (scenes.length === 0) {
    return [{ chapterIndex: 0, scenes: [] }];
  }
  const desired =
    targetChapters && targetChapters >= 1
      ? Math.min(scenes.length, Math.min(20, Math.floor(targetChapters)))
      : Math.max(1, Math.min(12, Math.ceil(scenes.length / 2)));
  const groups: Array<{
    chapterIndex: number;
    scenes: ComposeBookNarrativeRequest["scenes"];
  }> = Array.from({ length: desired }, (_, i) => ({ chapterIndex: i, scenes: [] }));
  scenes.forEach((sc, idx) => {
    const bucket = Math.min(desired - 1, Math.floor((idx * desired) / scenes.length));
    groups[bucket]!.scenes.push(sc);
  });
  return groups.filter((g) => g.scenes.length > 0);
}

export async function composeBookNarrativeApi(
  idToken: string,
  payload: ComposeBookNarrativeRequest,
  onBatchProgress?: (progress: BookComposeBatchProgress) => void,
): Promise<ComposeBookNarrativeResponse> {
  const models = await loadChatModels(idToken);
  const chosen =
    (payload.modelSelection?.keyId && payload.modelSelection?.modelName
      ? models.find(
          (m) =>
            m.id === payload.modelSelection?.keyId &&
            m.modelName === payload.modelSelection?.modelName,
        )
      : undefined) ?? models[0];

  if (!chosen) {
    throw new BookApiError(
      "Add a chat API key (such as Gemini or OpenRouter) in Provider Center first.",
      "missing_key",
      400,
    );
  }

  const langOpt = getBookLanguageOption(payload.bookLanguage || "ar");
  const direction: BookDirection = langOpt.direction;
  const tone = payload.narrativeTone ?? "literary";
  const groups = groupScenesIntoChaptersBrowser(
    payload.scenes ?? [],
    payload.targetChapters,
  );
  const totalChapters = groups.length;

  let bookMeta = {
    title: payload.storyName || "Untitled Story",
    subtitle: "",
    introTitle: direction === "rtl" ? "مقدمة الكتاب" : "Preface",
    introText: "",
    backCoverTitle: direction === "rtl" ? "عن هذا الكتاب" : "About This Book",
    backCoverText: "",
  };

  const systemPrompt = [
    "You are a senior literary editor and commercial book author for YFactory Publishing Studio.",
    `TARGET BOOK LANGUAGE: ${langOpt.labelEn} (${langOpt.nativeLabel}).`,
    `EVERY SINGLE OUTPUT FIELD MUST be written exclusively in ${langOpt.labelEn}.`,
    `NARRATIVE TONE: ${tone}.`,
    "RULES:",
    "1. Never copy raw image-generation prompts or camera terms into the prose.",
    payload.preservePlot !== false
      ? "2. Preserve all story events in chronological order and keep characters consistent."
      : "2. Keep core characters coherent while elevating literary pacing.",
    payload.includeDialogue !== false
      ? "3. Write immersive literary prose with vivid atmosphere and natural character dialogue."
      : "3. Write rich atmospheric literary narrative prose.",
    "4. Each chapter must have 3-5 well-crafted paragraphs separated by \\n\\n.",
    "5. Respond ONLY with a valid JSON object matching the schema.",
  ].join("\n");

  const composedChapters: BookChapter[] = [];
  const BATCH_SIZE = BOOK_COMPOSE_BATCH_SIZE;
  const totalBatches = Math.max(1, Math.ceil(groups.length / BATCH_SIZE));

  for (let startIdx = 0; startIdx < groups.length; startIdx += BATCH_SIZE) {
    const slice = groups.slice(startIdx, startIdx + BATCH_SIZE);
    const batchIndex = Math.floor(startIdx / BATCH_SIZE) + 1;
    const chapterStart = startIdx + 1;
    const chapterEnd = startIdx + slice.length;
    const isFirstBatch = startIdx === 0;

    onBatchProgress?.({
      phase: "batch_start",
      batchIndex,
      totalBatches,
      chapterStart,
      chapterEnd,
      completedChapters: composedChapters.length,
      totalChapters,
      modelName: chosen.modelName,
    });

    const prevSummary =
      composedChapters.length > 0
        ? `Previous chapter ended with: "${composedChapters[composedChapters.length - 1]!.title}" — ${composedChapters[composedChapters.length - 1]!.body.slice(-300)}`
        : "Opening of the book.";

    const batchSpec = slice.map((g) => ({
      chapterNumber: g.chapterIndex + 1,
      scenes: g.scenes.map((sc) => ({
        sceneNumber: sc.sceneNumber,
        imageId: sc.imageId,
        visualBeat: (sc.prompt || "").slice(0, 320),
        existingNarration: (sc.narration || "").slice(0, 320),
      })),
    }));

    const userPrompt = [
      `SOURCE STORY TITLE: ${payload.storyName}`,
      payload.characterTraits?.length
        ? `CHARACTER TRAITS: ${payload.characterTraits.join("; ")}`
        : "",
      payload.script ? `STORY SCRIPT:\n${payload.script.slice(0, 4500)}` : "",
      `CONTINUITY: ${prevSummary}`,
      payload.customInstructions ? `INSTRUCTIONS: ${payload.customInstructions}` : "",
      `TOTAL CHAPTERS: ${totalChapters}. WRITE CHAPTERS ${startIdx + 1} TO ${startIdx + slice.length}.`,
      `SCENES:\n${JSON.stringify(batchSpec, null, 2)}`,
      isFirstBatch
        ? `Return STRICT JSON: {"title":"...","subtitle":"...","introTitle":"...","introText":"...","backCoverTitle":"...","backCoverText":"...","chapters":[{"chapterNumber":1,"title":"...","subtitle":"...","quote":"...","body":"...","captions":[{"imageId":"...","caption":"..."}]}]}`
        : `Return STRICT JSON: {"chapters":[{"chapterNumber":${startIdx + 1},"title":"...","subtitle":"...","quote":"...","body":"...","captions":[{"imageId":"...","caption":"..."}]}]}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    let rawReply: string;
    try {
      rawReply = await sendChatCompletion(idToken, {
        provider: chosen.provider,
        keyId: chosen.id,
        modelName: chosen.modelName,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      });
    } catch (err) {
      throw new BookApiError(
        `${chosen.modelName}: AI book composition failed.`,
        err instanceof Error ? err.message : "compose_failed",
        503,
      );
    }

    const parsed = tryParseJsonPayloadBook(rawReply);
    if (isFirstBatch && parsed) {
      if (typeof parsed.title === "string" && parsed.title.trim()) {
        bookMeta.title = parsed.title.trim().slice(0, 160);
      }
      if (typeof parsed.subtitle === "string" && parsed.subtitle.trim()) {
        bookMeta.subtitle = parsed.subtitle.trim().slice(0, 220);
      }
      if (typeof parsed.introTitle === "string" && parsed.introTitle.trim()) {
        bookMeta.introTitle = parsed.introTitle.trim().slice(0, 120);
      }
      if (typeof parsed.introText === "string" && parsed.introText.trim()) {
        bookMeta.introText = parsed.introText.trim().slice(0, 4000);
      }
      if (typeof parsed.backCoverTitle === "string" && parsed.backCoverTitle.trim()) {
        bookMeta.backCoverTitle = parsed.backCoverTitle.trim().slice(0, 160);
      }
      if (typeof parsed.backCoverText === "string" && parsed.backCoverText.trim()) {
        bookMeta.backCoverText = parsed.backCoverText.trim().slice(0, 2500);
      }
    }

    const aiChapters = Array.isArray(parsed?.chapters)
      ? (parsed.chapters as Array<Record<string, unknown>>)
      : [];

    slice.forEach((group, localIdx) => {
      const chNum = group.chapterIndex + 1;
      const matched =
        aiChapters.find((c) => Number(c?.chapterNumber) === chNum) ??
        aiChapters[localIdx] ??
        null;

      const captionMap = new Map<string, string>();
      if (matched && Array.isArray(matched.captions)) {
        for (const item of matched.captions) {
          if (item && typeof item === "object") {
            const co = item as Record<string, unknown>;
            const cid = String(co.imageId ?? "").trim();
            const cap = String(co.caption ?? "").trim();
            if (cid && cap) captionMap.set(cid, cap.slice(0, 220));
          }
        }
      }

      const fallbackBody = group.scenes
        .map((sc) => sc.narration || sc.prompt || "")
        .filter(Boolean)
        .join("\n\n");

      composedChapters.push({
        id: `ch_${chNum}_${Date.now()}`,
        title:
          typeof matched?.title === "string" && matched.title.trim()
            ? matched.title.trim().slice(0, 160)
            : direction === "rtl"
              ? `الفصل ${chNum}`
              : `Chapter ${chNum}`,
        subtitle:
          typeof matched?.subtitle === "string" && matched.subtitle.trim()
            ? matched.subtitle.trim().slice(0, 180)
            : undefined,
        quote:
          typeof matched?.quote === "string" && matched.quote.trim()
            ? matched.quote.trim().slice(0, 240)
            : undefined,
        body:
          typeof matched?.body === "string" && matched.body.trim()
            ? matched.body.trim().slice(0, 12_000)
            : fallbackBody,
        images: group.scenes.map((sc) => ({
          imageId: sc.imageId,
          storyId: sc.storyId,
          url: sc.url,
          caption: captionMap.get(sc.imageId) ?? sc.narration ?? "",
        })),
      });
    });

    onBatchProgress?.({
      phase: "batch_complete",
      batchIndex,
      totalBatches,
      chapterStart,
      chapterEnd,
      completedChapters: composedChapters.length,
      totalChapters,
      modelName: chosen.modelName,
    });
  }

  return {
    bookLanguage: langOpt.code,
    direction,
    title: bookMeta.title,
    subtitle: bookMeta.subtitle,
    introTitle: bookMeta.introTitle,
    introText: bookMeta.introText,
    backCoverTitle: bookMeta.backCoverTitle,
    backCoverText: bookMeta.backCoverText,
    chapters: composedChapters,
    modelUsed: {
      provider: chosen.provider,
      keyId: chosen.id,
      modelName: chosen.modelName,
    },
  };
}

export async function createSavedBook(
  _idToken: string,
  payload: Omit<
    SavedBookProject,
    "id" | "exportCount" | "lastExportedAt" | "lastExportPageCount" | "createdAt" | "updatedAt"
  >,
): Promise<SavedBookProject> {
  const uid = requireSignedInUid();
  const now = Date.now();
  const docRef = doc(booksCollection(uid));
  const record = stripUndefinedBook({
    ...payload,
    exportCount: 0,
    lastExportedAt: null,
    lastExportPageCount: null,
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(docRef, { ...record, serverUpdatedAt: serverTimestamp() });
  return normalizeSavedBook(docRef.id, record);
}

export async function updateSavedBook(
  _idToken: string,
  bookId: string,
  payload: Partial<SavedBookProject>,
): Promise<SavedBookProject> {
  const uid = requireSignedInUid();
  const docRef = doc(booksCollection(uid), bookId);
  const existing = await getDoc(docRef);
  if (!existing.exists()) {
    throw new BookApiError("Book project not found.", "book_not_found", 404);
  }
  const updates = stripUndefinedBook({
    ...payload,
    updatedAt: Date.now(),
  });
  delete (updates as Record<string, unknown>).id;
  await updateDoc(docRef, { ...updates, serverUpdatedAt: serverTimestamp() });
  const refreshed = await getDoc(docRef);
  return normalizeSavedBook(refreshed.id, refreshed.data() ?? {});
}

export async function markBookExported(
  _idToken: string,
  bookId: string,
  pageCount: number,
): Promise<SavedBookProject> {
  const uid = requireSignedInUid();
  const docRef = doc(booksCollection(uid), bookId);
  const existing = await getDoc(docRef);
  if (!existing.exists()) {
    throw new BookApiError("Book project not found.", "book_not_found", 404);
  }
  const prevCount =
    Number((existing.data() as { exportCount?: unknown }).exportCount) || 0;
  const now = Date.now();
  await updateDoc(docRef, {
    exportCount: prevCount + 1,
    lastExportedAt: now,
    lastExportPageCount: Math.max(1, Math.floor(pageCount) || 1),
    updatedAt: now,
    serverUpdatedAt: serverTimestamp(),
  });
  const refreshed = await getDoc(docRef);
  return normalizeSavedBook(refreshed.id, refreshed.data() ?? {});
}

export async function deleteSavedBookApi(
  _idToken: string,
  bookId: string,
): Promise<void> {
  const uid = requireSignedInUid();
  await deleteDoc(doc(booksCollection(uid), bookId));
}

export async function fetchStoryBookAssets(
  _idToken: string,
  storyId: string,
): Promise<StoryAssetsResponse> {
  const uid = requireSignedInUid();
  if (!firestore) {
    throw new BookApiError("Firebase Firestore is not configured.", "firestore_unavailable", 500);
  }
  const storyRef = doc(firestore, "users", uid, "stories", storyId);
  const [storySnap, imagesSnap] = await Promise.all([
    getDoc(storyRef),
    getDocs(collection(firestore, "users", uid, "stories", storyId, "images")),
  ]);
  if (!storySnap.exists()) {
    throw new BookApiError("Story not found.", "story_not_found", 404);
  }
  const sData = storySnap.data();
  const images: StoryAssetImage[] = imagesSnap.docs
    .map((d, idx) => {
      const data = d.data();
      const url =
        typeof data.imageUrl === "string"
          ? data.imageUrl
          : typeof data.url === "string"
            ? data.url
            : "";
      const prompt =
        typeof data.scenePrompt === "string"
          ? data.scenePrompt
          : typeof data.prompt === "string"
            ? data.prompt
            : "";
      const sceneNumber =
        typeof data.index === "number"
          ? data.index
          : typeof data.sequence === "number"
            ? data.sequence
            : idx + 1;
      return {
        id: d.id,
        storyId,
        url,
        sceneNumber,
        prompt,
        narration: typeof data.narration === "string" ? data.narration : undefined,
        scenePrompt: prompt,
        aspectRatio: typeof data.aspectRatio === "string" ? data.aspectRatio : "1:1",
        createdAt: toMillisBook(data.createdAt),
      };
    })
    .filter((img) => Boolean(img.url))
    .sort((a, b) => a.sceneNumber - b.sceneNumber);

  return {
    storyId,
    storyName: typeof sData.storyName === "string" ? sData.storyName : "",
    script: typeof sData.script === "string" ? sData.script : "",
    characterTraits: Array.isArray(sData.characterTraits)
      ? (sData.characterTraits as string[])
      : [],
    aspectRatio: typeof sData.aspectRatio === "string" ? sData.aspectRatio : "1:1",
    images,
  };
}

export async function fetchStoryImageBlobUrl(
  _idToken: string,
  storyId: string,
  imageId: string,
): Promise<string | null> {
  try {
    const uid = requireSignedInUid();
    if (!firestore) return null;
    const imgSnap = await getDoc(
      doc(firestore, "users", uid, "stories", storyId, "images", imageId),
    );
    if (!imgSnap.exists()) return null;
    const data = imgSnap.data();
    const url =
      typeof data.imageUrl === "string"
        ? data.imageUrl
        : typeof data.url === "string"
          ? data.url
          : "";
    if (!url) return null;
    if (url.startsWith("data:image/")) return url;
    const resp = await fetch(url, { mode: "cors" });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}