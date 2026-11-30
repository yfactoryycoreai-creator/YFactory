import { randomBytes } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import {
  clearChatVaultKeyFailure,
  getChatVaultEntry,
  listChatVaultKeys,
  recordChatVaultKeyFailure,
  type ChatVaultEntry,
} from "./apiKeyVault";
import { CHAT_ADAPTERS, type ChatMessage } from "./chatAdapters";
import { ChatServiceError, completeWithRotation } from "./chatService";
import { getFirebaseAdmin } from "./firebaseAdmin";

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

export type ComposeBookNarrativeInput = {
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

export type ComposeBookNarrativeResult = {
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

export class BookServiceError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function userBooksCollection(uid: string) {
  return getFirebaseAdmin()
    .db.collection("users")
    .doc(uid)
    .collection("bookExports");
}

function userStoryDoc(uid: string, storyId: string) {
  return getFirebaseAdmin()
    .db.collection("users")
    .doc(uid)
    .collection("stories")
    .doc(storyId);
}

const RTL_LANG_CODES = new Set(["ar", "fa", "ur", "he"]);

const LANGUAGE_LABELS: Record<string, string> = {
  ar: "Arabic (Modern Standard Literary Arabic / العربية الفصحى الأدبية)",
  en: "English (Polished Literary Publishing English)",
  fr: "French (Français littéraire soigné)",
  es: "Spanish (Español literario)",
  de: "German (Literarisches Deutsch)",
  tr: "Turkish (Edebi Türkçe)",
  it: "Italian (Italiano letterario)",
  pt: "Portuguese (Português literário)",
  ja: "Japanese (日本語の物語文体)",
  ko: "Korean (한국어 문학 문체)",
  zh: "Chinese (优雅的中文叙事)",
  ur: "Urdu (ادبی اردو)",
  fa: "Persian (فارسی ادبی)",
  hi: "Hindi (साहित्यिक हिंदी)",
  id: "Indonesian (Bahasa Indonesia sastra)",
  ru: "Russian (Литературный русский)",
};

const VALID_TEMPLATES = new Set<BookTemplateId>([
  "fantasy",
  "mystery",
  "adventure",
  "children",
  "scifi",
  "educational",
]);
const VALID_SIZES = new Set<BookPageSize>([
  "a4",
  "letter",
  "trade_6x9",
  "a5",
  "square_8x8",
]);
const VALID_MARGINS = new Set<BookMarginPreset>(["narrow", "standard", "wide"]);
const VALID_FONT_SIZES = new Set<BookFontSize>(["small", "medium", "large"]);
const VALID_IMAGE_LAYOUTS = new Set<BookImageLayout>([
  "editorial_auto",
  "top",
  "bottom",
  "full_page",
  "alternating",
]);
const VALID_COVER_STYLES = new Set<BookCoverStyle>([
  "classic_framed",
  "full_bleed",
  "minimal_editorial",
  "ornate_gold",
]);
const VALID_TONES = new Set<BookNarrativeTone>([
  "literary",
  "cinematic",
  "epic",
  "mystery",
  "children",
  "educational",
]);
const VALID_EDITORIAL_LAYOUTS = new Set<EditorialPageLayout>([
  "image_right_text_left",
  "image_left_text_right",
  "image_top_text_bottom",
  "text_top_image_bottom",
  "full_bleed_image",
  "text_only",
  "hero_plus_gallery",
  "chapter_opener",
  "quote_callout",
  "multi_column_editorial",
]);
const VALID_PAGE_KINDS = new Set<EditorialPageKind>([
  "cover",
  "title_page",
  "copyright",
  "toc",
  "intro",
  "editorial",
  "back_cover",
]);
const VALID_FOCAL_POINTS = new Set<BookImageFocalPoint>([
  "center",
  "top",
  "bottom",
  "left",
  "right",
]);
const VALID_FITS = new Set<BookImageFit>(["cover", "contain"]);
const VALID_ALIGNMENTS = new Set<BookTextAlignment>([
  "start",
  "center",
  "justify",
]);

export function directionForBookLanguage(lang: string): BookDirection {
  const base = lang.trim().toLowerCase().split(/[-_]/)[0] || "en";
  return RTL_LANG_CODES.has(base) ? "rtl" : "ltr";
}

function sanitizeBookLanguage(raw: unknown, fallbackDir: BookDirection): string {
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 12);
    if (clean) return clean;
  }
  return fallbackDir === "rtl" ? "ar" : "en";
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw === "string" && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function sanitizeImageUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4000) return null;
  if (/^https:\/\/.+/i.test(trimmed)) return trimmed;
  return null;
}

/**
 * Strips raw image-generation directives, camera jargon, and third-party franchise
 * references so technical AI prompts never leak into a publishable book.
 */
export function cleanScenePromptForBook(raw: string): string {
  let text = String(raw || "").replace(/\r\n/g, "\n").trim();
  if (!text) return "";

  // Remove character-traits headers and technical suffixes
  text = text
    .replace(/^Character traits to keep consistent:[^\n]*[\n]?/gim, "")
    .replace(/No distortion,?\s*no morphing face[^.]*\.?/gi, "")
    .replace(/Keep the progression[^.]*\.?/gi, "")
    .replace(/visual moment from this story segment:\s*/gi, "")
    .replace(/^(?:Scene|Shot|Frame|Panel)\s*\d+\s*[:.-]\s*/gim, "")
    .replace(
      /^(?:Wide|Close-up|Medium|Low-angle|High-angle|Panoramic|Final|Epic|Fast-paced)\s+(?:cinematic\s+|dramatic\s+|hero\s+)?(?:shot|view|montage|scene)\s+(?:of\s+)?/gim,
      "",
    )
    .replace(
      /,?\s*(?:evoking|capturing|embodying|like|inspired by|in the style of)\s+(?:the\s+)?(?:dark\s+aesthetic\s+of\s+|classic\s+high-intensity\s+)?(?:Attack on Titan|Jujutsu Kaisen|Naruto|Demon Slayer|Bleach|One Piece|Studio Ghibli|Pixar|Disney|Marvel|DC Comics|traditional anime[^,.]*|deep anime[^,.]*)/gi,
      "",
    )
    .replace(/\b(?:traditional anime style|dark fantasy aesthetic|8k|4k|ultra detailed|photorealistic|masterpiece)\b[;,]?\s*/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[,;:\s-]+|[,;\s]+$/g, "")
    .trim();

  return text.slice(0, 420);
}

function sanitizeChapterImage(rawImg: unknown): BookChapterImage | null {
  if (!rawImg || typeof rawImg !== "object") return null;
  const imgObj = rawImg as Record<string, unknown>;
  const url = sanitizeImageUrl(imgObj.url);
  if (!url) return null;
  const rawScale =
    typeof imgObj.scale === "number" && Number.isFinite(imgObj.scale)
      ? Math.max(0.4, Math.min(1, Number(imgObj.scale.toFixed(2))))
      : undefined;
  const focalPoint = VALID_FOCAL_POINTS.has(imgObj.focalPoint as BookImageFocalPoint)
    ? (imgObj.focalPoint as BookImageFocalPoint)
    : undefined;
  const fit = VALID_FITS.has(imgObj.fit as BookImageFit)
    ? (imgObj.fit as BookImageFit)
    : undefined;

  const result: BookChapterImage = {
    imageId:
      typeof imgObj.imageId === "string"
        ? imgObj.imageId.trim().slice(0, 128)
        : "",
    storyId:
      typeof imgObj.storyId === "string"
        ? imgObj.storyId.trim().slice(0, 128)
        : "",
    url,
    caption:
      typeof imgObj.caption === "string"
        ? imgObj.caption.trim().slice(0, 260)
        : "",
  };
  if (rawScale !== undefined) result.scale = rawScale;
  if (focalPoint) result.focalPoint = focalPoint;
  if (fit) result.fit = fit;
  return result;
}

function sanitizeDesign(raw: unknown): BookDesignSettings {
  const d =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const template: BookTemplateId = VALID_TEMPLATES.has(
    d.template as BookTemplateId,
  )
    ? (d.template as BookTemplateId)
    : "fantasy";
  const pageSize: BookPageSize = VALID_SIZES.has(d.pageSize as BookPageSize)
    ? (d.pageSize as BookPageSize)
    : "a4";
  const marginPreset: BookMarginPreset = VALID_MARGINS.has(
    d.marginPreset as BookMarginPreset,
  )
    ? (d.marginPreset as BookMarginPreset)
    : "standard";
  const fontSize: BookFontSize = VALID_FONT_SIZES.has(
    d.fontSize as BookFontSize,
  )
    ? (d.fontSize as BookFontSize)
    : "medium";
  const imageLayout: BookImageLayout = VALID_IMAGE_LAYOUTS.has(
    d.imageLayout as BookImageLayout,
  )
    ? (d.imageLayout as BookImageLayout)
    : "editorial_auto";
  const coverStyle: BookCoverStyle = VALID_COVER_STYLES.has(
    d.coverStyle as BookCoverStyle,
  )
    ? (d.coverStyle as BookCoverStyle)
    : "classic_framed";
  const direction: BookDirection = d.direction === "rtl" ? "rtl" : "ltr";

  return {
    template,
    pageSize,
    fontFamily:
      typeof d.fontFamily === "string" && d.fontFamily.trim()
        ? d.fontFamily.trim().slice(0, 64)
        : direction === "rtl"
          ? "Amiri"
          : "Merriweather",
    marginPreset,
    fontSize,
    imageLayout,
    coverStyle,
    accentColor: sanitizeHexColor(d.accentColor, "#b8860b"),
    paperColor: sanitizeHexColor(d.paperColor, "#fdfbf7"),
    textColor: sanitizeHexColor(d.textColor, "#1f2430"),
    direction,
    showPageNumbers: d.showPageNumbers !== false,
    showRunningHeader: d.showRunningHeader !== false,
    highQualityImages: d.highQualityImages !== false,
  };
}

function sanitizeChapters(raw: unknown): BookChapter[] {
  if (!Array.isArray(raw)) return [];
  const out: BookChapter[] = [];
  for (let i = 0; i < Math.min(raw.length, 60); i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(obj.id)
        ? obj.id
        : `ch_${i + 1}`;
    const title =
      typeof obj.title === "string" && obj.title.trim()
        ? obj.title.trim().slice(0, 160)
        : `Chapter ${i + 1}`;
    const body =
      typeof obj.body === "string" ? obj.body.slice(0, 32_000) : "";
    const images: BookChapterImage[] = [];
    if (Array.isArray(obj.images)) {
      for (const rawImg of obj.images.slice(0, 20)) {
        const clean = sanitizeChapterImage(rawImg);
        if (clean) images.push(clean);
      }
    }
    const chapter: BookChapter = { id, title, body, images };
    if (typeof obj.subtitle === "string" && obj.subtitle.trim()) {
      chapter.subtitle = obj.subtitle.trim().slice(0, 200);
    }
    if (typeof obj.quote === "string" && obj.quote.trim()) {
      chapter.quote = obj.quote.trim().slice(0, 320);
    }
    out.push(chapter);
  }
  return out;
}

function sanitizeEditorialPages(raw: unknown): BookEditorialPage[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: BookEditorialPage[] = [];
  for (let i = 0; i < Math.min(raw.length, 140); i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(obj.id)
        ? obj.id
        : `pg_${i + 1}`;
    const kind: EditorialPageKind = VALID_PAGE_KINDS.has(
      obj.kind as EditorialPageKind,
    )
      ? (obj.kind as EditorialPageKind)
      : "editorial";
    const layout: EditorialPageLayout = VALID_EDITORIAL_LAYOUTS.has(
      obj.layout as EditorialPageLayout,
    )
      ? (obj.layout as EditorialPageLayout)
      : "image_top_text_bottom";
    const images: BookChapterImage[] = [];
    if (Array.isArray(obj.images)) {
      for (const rawImg of obj.images.slice(0, 6)) {
        const clean = sanitizeChapterImage(rawImg);
        if (clean) images.push(clean);
      }
    }
    const page: BookEditorialPage = {
      id,
      kind,
      layout,
      body: typeof obj.body === "string" ? obj.body.slice(0, 12_000) : "",
      images,
    };
    if (
      typeof obj.chapterIndex === "number" &&
      Number.isInteger(obj.chapterIndex) &&
      obj.chapterIndex >= 0
    ) {
      page.chapterIndex = obj.chapterIndex;
    }
    if (typeof obj.chapterTitle === "string" && obj.chapterTitle.trim()) {
      page.chapterTitle = obj.chapterTitle.trim().slice(0, 160);
    }
    if (typeof obj.heading === "string" && obj.heading.trim()) {
      page.heading = obj.heading.trim().slice(0, 180);
    }
    if (typeof obj.subheading === "string" && obj.subheading.trim()) {
      page.subheading = obj.subheading.trim().slice(0, 220);
    }
    if (typeof obj.quote === "string" && obj.quote.trim()) {
      page.quote = obj.quote.trim().slice(0, 380);
    }
    if (VALID_MARGINS.has(obj.marginPreset as BookMarginPreset)) {
      page.marginPreset = obj.marginPreset as BookMarginPreset;
    }
    if (VALID_ALIGNMENTS.has(obj.alignment as BookTextAlignment)) {
      page.alignment = obj.alignment as BookTextAlignment;
    }
    if (obj.locked === true) {
      page.locked = true;
    }
    out.push(page);
  }
  return out.length > 0 ? out : undefined;
}

function bookFromDoc(id: string, d: Record<string, unknown>): SavedBookProject {
  const design = sanitizeDesign(d.design);
  const editorialPages = sanitizeEditorialPages(d.editorialPages);
  const narrativeTone = VALID_TONES.has(d.narrativeTone as BookNarrativeTone)
    ? (d.narrativeTone as BookNarrativeTone)
    : "literary";

  const record: SavedBookProject = {
    id,
    storyId: typeof d.storyId === "string" && d.storyId ? d.storyId : null,
    storyName: String(d.storyName ?? "").slice(0, 140),
    bookLanguage: sanitizeBookLanguage(d.bookLanguage, design.direction),
    narrativeTone,
    title: String(d.title ?? "Untitled Book").slice(0, 160),
    subtitle: String(d.subtitle ?? "").slice(0, 220),
    authorName: String(d.authorName ?? "").slice(0, 120),
    coverImageUrl: sanitizeImageUrl(d.coverImageUrl),
    coverImageId:
      typeof d.coverImageId === "string" && d.coverImageId
        ? d.coverImageId.slice(0, 128)
        : null,
    copyrightText: String(d.copyrightText ?? "").slice(0, 1200),
    rightsNotice: String(d.rightsNotice ?? "").slice(0, 1200),
    includeTitlePage: d.includeTitlePage !== false,
    includeIntro: d.includeIntro === true,
    introTitle: String(d.introTitle ?? "Introduction").slice(0, 120),
    introText: String(d.introText ?? "").slice(0, 8000),
    includeToc: d.includeToc !== false,
    includeBackCover: d.includeBackCover !== false,
    backCoverTitle: String(d.backCoverTitle ?? "").slice(0, 160),
    backCoverText: String(d.backCoverText ?? "").slice(0, 3000),
    chapters: sanitizeChapters(d.chapters),
    design,
    exportCount:
      typeof d.exportCount === "number" && Number.isFinite(d.exportCount)
        ? Math.max(0, Math.round(d.exportCount))
        : 0,
    lastExportedAt:
      typeof d.lastExportedAt === "number" ? d.lastExportedAt : null,
    lastExportPageCount:
      typeof d.lastExportPageCount === "number" ? d.lastExportPageCount : null,
    createdAt: typeof d.createdAt === "number" ? d.createdAt : Date.now(),
    updatedAt: typeof d.updatedAt === "number" ? d.updatedAt : Date.now(),
  };

  if (editorialPages) {
    record.editorialPages = editorialPages;
  }
  return record;
}

export async function listSavedBooks(uid: string): Promise<SavedBookProject[]> {
  const snap = await userBooksCollection(uid)
    .orderBy("updatedAt", "desc")
    .limit(40)
    .get();
  return snap.docs.map((doc) => bookFromDoc(doc.id, doc.data()));
}

export async function getSavedBook(
  uid: string,
  bookId: string,
): Promise<SavedBookProject | null> {
  const snap = await userBooksCollection(uid).doc(bookId).get();
  if (!snap.exists) return null;
  return bookFromDoc(snap.id, snap.data() ?? {});
}

export async function saveBookProject(
  uid: string,
  input: Record<string, unknown>,
  existingBookId?: string,
): Promise<SavedBookProject> {
  const now = Date.now();
  const id = existingBookId || `book_${now}_${randomBytes(4).toString("hex")}`;
  const ref = userBooksCollection(uid).doc(id);
  const existingSnap = existingBookId ? await ref.get() : null;
  const prev = existingSnap?.exists
    ? bookFromDoc(id, existingSnap.data() ?? {})
    : null;

  const title =
    typeof input.title === "string" && input.title.trim()
      ? input.title.trim().slice(0, 160)
      : prev?.title || "Untitled Book";

  const design =
    input.design !== undefined
      ? sanitizeDesign(input.design)
      : prev?.design ?? sanitizeDesign({});

  const bookLanguage =
    input.bookLanguage !== undefined
      ? sanitizeBookLanguage(input.bookLanguage, design.direction)
      : prev?.bookLanguage ?? sanitizeBookLanguage(undefined, design.direction);

  const narrativeTone: BookNarrativeTone = VALID_TONES.has(
    input.narrativeTone as BookNarrativeTone,
  )
    ? (input.narrativeTone as BookNarrativeTone)
    : prev?.narrativeTone ?? "literary";

  const editorialPages =
    input.editorialPages !== undefined
      ? sanitizeEditorialPages(input.editorialPages)
      : prev?.editorialPages;

  const record: SavedBookProject = {
    id,
    storyId:
      typeof input.storyId === "string" && input.storyId.trim()
        ? input.storyId.trim().slice(0, 128)
        : prev?.storyId ?? null,
    storyName:
      typeof input.storyName === "string"
        ? input.storyName.trim().slice(0, 140)
        : prev?.storyName ?? "",
    bookLanguage,
    narrativeTone,
    title,
    subtitle:
      typeof input.subtitle === "string"
        ? input.subtitle.trim().slice(0, 220)
        : prev?.subtitle ?? "",
    authorName:
      typeof input.authorName === "string"
        ? input.authorName.trim().slice(0, 120)
        : prev?.authorName ?? "",
    coverImageUrl:
      input.coverImageUrl !== undefined
        ? sanitizeImageUrl(input.coverImageUrl)
        : prev?.coverImageUrl ?? null,
    coverImageId:
      input.coverImageId !== undefined
        ? typeof input.coverImageId === "string" && input.coverImageId.trim()
          ? input.coverImageId.trim().slice(0, 128)
          : null
        : prev?.coverImageId ?? null,
    copyrightText:
      typeof input.copyrightText === "string"
        ? input.copyrightText.trim().slice(0, 1200)
        : prev?.copyrightText ?? "",
    rightsNotice:
      typeof input.rightsNotice === "string"
        ? input.rightsNotice.trim().slice(0, 1200)
        : prev?.rightsNotice ?? "",
    includeTitlePage:
      typeof input.includeTitlePage === "boolean"
        ? input.includeTitlePage
        : prev?.includeTitlePage ?? true,
    includeIntro:
      typeof input.includeIntro === "boolean"
        ? input.includeIntro
        : prev?.includeIntro ?? false,
    introTitle:
      typeof input.introTitle === "string" && input.introTitle.trim()
        ? input.introTitle.trim().slice(0, 120)
        : prev?.introTitle ?? "Introduction",
    introText:
      typeof input.introText === "string"
        ? input.introText.slice(0, 8000)
        : prev?.introText ?? "",
    includeToc:
      typeof input.includeToc === "boolean"
        ? input.includeToc
        : prev?.includeToc ?? true,
    includeBackCover:
      typeof input.includeBackCover === "boolean"
        ? input.includeBackCover
        : prev?.includeBackCover ?? true,
    backCoverTitle:
      typeof input.backCoverTitle === "string"
        ? input.backCoverTitle.trim().slice(0, 160)
        : prev?.backCoverTitle ?? "",
    backCoverText:
      typeof input.backCoverText === "string"
        ? input.backCoverText.slice(0, 3000)
        : prev?.backCoverText ?? "",
    chapters:
      input.chapters !== undefined
        ? sanitizeChapters(input.chapters)
        : prev?.chapters ?? [],
    design,
    exportCount: prev?.exportCount ?? 0,
    lastExportedAt: prev?.lastExportedAt ?? null,
    lastExportPageCount: prev?.lastExportPageCount ?? null,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };

  const firestorePayload: Record<string, unknown> = {
    ...record,
    updatedAtTs: Timestamp.fromMillis(now),
  };
  if (editorialPages) {
    record.editorialPages = editorialPages;
    firestorePayload.editorialPages = editorialPages;
  }

  await ref.set(firestorePayload);
  return record;
}

export async function recordBookExportEvent(
  uid: string,
  bookId: string,
  pageCount: number,
): Promise<SavedBookProject | null> {
  const ref = userBooksCollection(uid).doc(bookId);
  const snap = await ref.get();
  if (!snap.exists) return null;
  const prev = bookFromDoc(bookId, snap.data() ?? {});
  const now = Date.now();
  const updated: SavedBookProject = {
    ...prev,
    exportCount: prev.exportCount + 1,
    lastExportedAt: now,
    lastExportPageCount: Math.max(1, Math.min(500, Math.round(pageCount))),
    updatedAt: now,
  };
  await ref.update({
    exportCount: updated.exportCount,
    lastExportedAt: updated.lastExportedAt,
    lastExportPageCount: updated.lastExportPageCount,
    updatedAt: updated.updatedAt,
  });
  return updated;
}

export async function deleteSavedBook(
  uid: string,
  bookId: string,
): Promise<boolean> {
  const ref = userBooksCollection(uid).doc(bookId);
  const snap = await ref.get();
  if (!snap.exists) return false;
  await ref.delete();
  return true;
}

function extractStoredImageUrl(d: Record<string, unknown>): string | null {
  for (const key of [
    "imageUrl",
    "url",
    "secureUrl",
    "secure_url",
    "downloadUrl",
    "imageData",
  ]) {
    const val = d[key];
    if (typeof val === "string" && val.trim()) {
      const trimmed = val.trim();
      if (
        /^https:\/\/.+/i.test(trimmed) ||
        /^data:image\/.+;base64,/i.test(trimmed)
      ) {
        return trimmed;
      }
    }
  }
  return null;
}

function extractCreatedMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val instanceof Date) return val.getTime();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  return 0;
}

export async function loadStoryAssetsForBook(
  uid: string,
  storyId: string,
): Promise<StoryAssetsResponse | null> {
  const storyRef = userStoryDoc(uid, storyId);
  const storySnap = await storyRef.get();
  if (!storySnap.exists) return null;
  const sData = storySnap.data() ?? {};

  const imagesSnap = await storyRef.collection("images").get();
  const images: StoryAssetImage[] = [];
  let fallbackIdx = 1;

  for (const doc of imagesSnap.docs) {
    const d = doc.data() ?? {};
    const rawUrl = extractStoredImageUrl(d);
    if (!rawUrl) continue;
    const num =
      typeof d.sceneNumber === "number"
        ? d.sceneNumber
        : typeof d.sequence === "number"
          ? d.sequence
          : typeof d.order === "number"
            ? d.order
            : typeof d.index === "number"
              ? d.index
              : fallbackIdx;
    fallbackIdx += 1;

    const rawPrompt =
      typeof d.prompt === "string"
        ? d.prompt.trim().slice(0, 600)
        : typeof d.sceneText === "string"
          ? d.sceneText.trim().slice(0, 600)
          : "";
    const scenePrompt =
      typeof d.scenePrompt === "string" && d.scenePrompt.trim()
        ? d.scenePrompt.trim().slice(0, 600)
        : undefined;
    const narration =
      typeof d.narration === "string" && d.narration.trim()
        ? d.narration.trim().slice(0, 600)
        : undefined;
    const cleanSummary = cleanScenePromptForBook(scenePrompt || rawPrompt);

    const imgEntry: StoryAssetImage = {
      id: doc.id,
      storyId,
      url: rawUrl,
      sceneNumber: num,
      prompt: rawPrompt,
      cleanSummary,
      createdAt: extractCreatedMillis(d.createdAt),
    };
    if (narration) imgEntry.narration = narration;
    if (scenePrompt) imgEntry.scenePrompt = scenePrompt;
    if (typeof d.aspectRatio === "string" && d.aspectRatio.trim()) {
      imgEntry.aspectRatio = d.aspectRatio.trim().slice(0, 16);
    }
    images.push(imgEntry);
  }

  images.sort(
    (a, b) => a.sceneNumber - b.sceneNumber || a.createdAt - b.createdAt,
  );

  const characterTraits = Array.isArray(sData.characterTraits)
    ? sData.characterTraits
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 160))
        .slice(0, 12)
    : [];

  return {
    storyId,
    storyName:
      typeof sData.storyName === "string" && sData.storyName.trim()
        ? sData.storyName.trim()
        : "Untitled Story",
    script: typeof sData.script === "string" ? sData.script : "",
    characterTraits,
    aspectRatio:
      typeof sData.aspectRatio === "string" ? sData.aspectRatio : undefined,
    images,
  };
}

export async function fetchOwnedStoryImageBytes(
  uid: string,
  storyId: string,
  imageId: string,
): Promise<{ contentType: string; buffer: Buffer } | null> {
  const imgSnap = await userStoryDoc(uid, storyId)
    .collection("images")
    .doc(imageId)
    .get();
  if (!imgSnap.exists) return null;
  const url = extractStoredImageUrl(imgSnap.data() ?? {});
  if (!url) return null;

  const dataMatch = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(
    url,
  );
  if (dataMatch) {
    return {
      contentType: dataMatch[1]!,
      buffer: Buffer.from(dataMatch[2]!, "base64"),
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    const contentType = resp.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) return null;
    const arr = await resp.arrayBuffer();
    if (arr.byteLength > 15_000_000) return null;
    return { contentType, buffer: Buffer.from(arr) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ==================== AI LITERARY NARRATIVE COMPOSER ==================== */

export async function listBookWriterModels(
  uid: string,
): Promise<BookWriterModelOption[]> {
  const allKeys = await listChatVaultKeys(uid);
  const now = Date.now();
  const usable = allKeys.filter(
    (k) =>
      k.enabled &&
      !k.failed &&
      (!k.cooldownUntil || k.cooldownUntil <= now) &&
      k.provider in CHAT_ADAPTERS,
  );

  const writerRank = (m: string, p: string): number => {
    const hay = `${p}:${m}`.toLowerCase();
    if (/gemini-(?:2\.5|3|2\.0)-(?:pro|flash)/.test(hay)) return 0;
    if (/claude-(?:3\.5|3\.7|4|sonnet|opus)/.test(hay)) return 1;
    if (/gpt-(?:4\.1|4o|5)/.test(hay)) return 2;
    if (/deepseek|qwen|glm|mistral|llama/.test(hay)) return 3;
    return 4;
  };

  usable.sort(
    (a, b) =>
      writerRank(a.modelName, a.provider) - writerRank(b.modelName, b.provider),
  );

  return usable.map((k) => ({
    provider: k.provider,
    providerName: k.providerName || k.provider,
    keyId: k.id,
    modelName: k.modelName,
    recommended: writerRank(k.modelName, k.provider) <= 2,
  }));
}

async function resolveBookWriterModel(
  uid: string,
  preferred?: Partial<BookModelSelection>,
): Promise<ChatVaultEntry> {
  if (preferred?.provider && preferred?.keyId && preferred?.modelName) {
    const entry = await getChatVaultEntry(
      uid,
      preferred.provider,
      preferred.keyId,
      preferred.modelName,
    );
    if (!entry || !entry.enabled) {
      throw new BookServiceError(
        `Model "${preferred.modelName}" is not enabled in Provider Center.`,
        "missing_key",
        404,
      );
    }
    if (entry.failed) {
      throw new BookServiceError(
        `API key for "${preferred.modelName}" failed authentication. Check Provider Center.`,
        "auth_failed",
        401,
      );
    }
    if (entry.cooldownUntil && entry.cooldownUntil > Date.now()) {
      const waitSec = Math.ceil((entry.cooldownUntil - Date.now()) / 1000);
      throw new BookServiceError(
        `"${preferred.modelName}" is temporarily rate-limited (${waitSec}s). Try another model.`,
        "rate_limited",
        429,
      );
    }
    return entry;
  }

  const ranked = await listBookWriterModels(uid);
  for (const cand of ranked) {
    const entry = await getChatVaultEntry(
      uid,
      cand.provider,
      cand.keyId,
      cand.modelName,
    );
    if (entry && entry.enabled && !entry.failed) return entry;
  }

  throw new BookServiceError(
    "No active AI writing model found. Enable a chat model in Provider Center first.",
    "missing_key",
    400,
  );
}

function tryParseJsonPayload(raw: string): Record<string, unknown> | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const candidate = fenced ? fenced[1]!.trim() : raw.trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

type SceneGroup = {
  chapterIndex: number;
  scenes: ComposeBookNarrativeInput["scenes"];
};

function groupScenesIntoChapters(
  scenes: ComposeBookNarrativeInput["scenes"],
  requestedChapters?: number,
): SceneGroup[] {
  if (scenes.length === 0) {
    return [{ chapterIndex: 0, scenes: [] }];
  }

  // Optimal chapter count for commercial books:
  // 1-4 scenes -> 1 per chapter; 5-12 scenes -> ~5-6 chapters; 13-30 scenes -> 7-10 rich chapters
  const autoTarget =
    scenes.length <= 4
      ? scenes.length
      : scenes.length <= 10
        ? Math.ceil(scenes.length / 2)
        : scenes.length <= 24
          ? Math.min(10, Math.ceil(scenes.length / 3))
          : Math.min(14, Math.ceil(scenes.length / 3));

  const targetCount = Math.max(
    1,
    Math.min(
      scenes.length,
      Math.min(
        18,
        typeof requestedChapters === "number" && Number.isFinite(requestedChapters)
          ? Math.round(requestedChapters)
          : autoTarget,
      ),
    ),
  );

  const groups: SceneGroup[] = Array.from({ length: targetCount }, (_, i) => ({
    chapterIndex: i,
    scenes: [],
  }));

  scenes.forEach((sc, idx) => {
    const bucket = Math.min(
      targetCount - 1,
      Math.floor((idx * targetCount) / scenes.length),
    );
    groups[bucket]!.scenes.push(sc);
  });

  return groups.filter((g) => g.scenes.length > 0);
}

export async function composeBookNarrativeWithAi(
  uid: string,
  input: ComposeBookNarrativeInput,
): Promise<ComposeBookNarrativeResult> {
  const storyName = String(input.storyName ?? "").trim().slice(0, 160) || "Untitled Story";
  const rawLang = String(input.bookLanguage ?? "ar").trim().toLowerCase() || "ar";
  const direction = directionForBookLanguage(rawLang);
  const langLabel = LANGUAGE_LABELS[rawLang] || rawLang;
  const tone: BookNarrativeTone = VALID_TONES.has(
    input.narrativeTone as BookNarrativeTone,
  )
    ? (input.narrativeTone as BookNarrativeTone)
    : "literary";
  const preservePlot = input.preservePlot !== false;
  const includeDialogue = input.includeDialogue !== false;
  const customInstructions = String(input.customInstructions ?? "").trim().slice(0, 600);
  const script = String(input.script ?? "").trim().slice(0, 14_000);
  const characterTraits = Array.isArray(input.characterTraits)
    ? input.characterTraits
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, 10)
    : [];

  const cleanScenes = (Array.isArray(input.scenes) ? input.scenes : [])
    .filter((s) => Boolean(s) && typeof s.url === "string" && s.url.trim().length > 0)
    .slice(0, 60)
    .map((s, idx) => ({
      imageId: String(s.imageId ?? "").slice(0, 128),
      storyId: String(s.storyId ?? "").slice(0, 128),
      url: String(s.url ?? "").trim(),
      sceneNumber:
        typeof s.sceneNumber === "number" && Number.isFinite(s.sceneNumber)
          ? s.sceneNumber
          : idx + 1,
      prompt: cleanScenePromptForBook(String(s.prompt ?? "")),
      narration: String(s.narration ?? "").trim().slice(0, 400),
    }));

  const entry = await resolveBookWriterModel(uid, input.modelSelection);
  const groups = groupScenesIntoChapters(cleanScenes, input.targetChapters);

  const callWriterModel = async (messages: ChatMessage[]): Promise<string> => {
    try {
      return await completeWithRotation({
        provider: entry.provider as never,
        model: entry.modelName,
        messages,
        keys: [{ id: entry.id, value: entry.value }],
        adapters: CHAT_ADAPTERS,
        onFailure: (kId, status) =>
          recordChatVaultKeyFailure(uid, entry.provider, kId, status),
        onSuccess: (kId) => clearChatVaultKeyFailure(uid, entry.provider, kId),
      });
    } catch (err) {
      const code = err instanceof ChatServiceError ? err.code : "timeout";
      const status =
        code === "auth_failed" ? 401 : code === "rate_limited" ? 429 : 503;
      throw new BookServiceError(
        `${entry.modelName}: AI book composition failed (${code}).`,
        code,
        status,
      );
    }
  };

  // Process chapters in batches of up to 4 chapters per LLM call so prose stays rich and never truncated
  const BATCH_SIZE = 4;
  const totalChapters = groups.length;
  const composedChapters: BookChapter[] = [];
  let bookMeta = {
    title: storyName,
    subtitle: "",
    introTitle: direction === "rtl" ? "مقدمة الكتاب" : "Preface",
    introText: "",
    backCoverTitle: direction === "rtl" ? "عن هذا الكتاب" : "About This Book",
    backCoverText: "",
  };

  const systemPrompt = [
    `You are a senior literary editor and commercial book author for YFactory Publishing Studio.`,
    `Your task is to transform raw story scenes into a publishable, commercial-grade illustrated book.`,
    `TARGET BOOK LANGUAGE: ${langLabel}.`,
    `EVERY SINGLE FIELD YOU OUTPUT (title, subtitle, chapter titles, prose, dialogue, quotes, image captions, preface, back cover) MUST be written exclusively in ${langLabel}.`,
    `NARRATIVE TONE: ${tone}.`,
    `CRITICAL EDITORIAL RULES:`,
    `1. NEVER copy raw image-generation prompts, camera terms ("Wide cinematic shot", "Close-up", "Low-angle"), or "Character traits to keep consistent" into the book.`,
    `2. NEVER mention any copyrighted external anime, movie, or franchise names (such as Attack on Titan, Jujutsu Kaisen, Naruto, Studio Ghibli, Pixar, etc.). Keep the world 100% original.`,
    preservePlot
      ? `3. STRICT PLOT FIDELITY: Preserve every event in exact chronological order, preserve all character names and traits, and do NOT invent conflicting twists or remove key moments.`
      : `3. Keep the core characters and world coherent while elevating pacing and narrative arcs.`,
    includeDialogue
      ? `4. Write immersive literary prose with vivid sensory detail, inner emotions, pacing, and natural character dialogue where the scene calls for it.`
      : `4. Write rich, evocative literary narrative prose with vivid atmosphere and emotional depth.`,
    `5. Each chapter MUST contain 3 to 5 well-crafted paragraphs (approx. 240 to 380 words per chapter) separated by blank lines (\\n\\n) so the book reads like a genuine novel/illustrated book, NEVER like short image captions.`,
    `6. Each chapter title must be unique, evocative, and clean (do NOT repeat "Chapter 1 / CHAPTER 1" twice — just the evocative chapter title itself).`,
    `7. Each image caption must be a poetic, concise 6–14 word literary caption in ${langLabel}, never a camera prompt.`,
    `8. Respond ONLY with a valid JSON object matching the requested schema. No extra commentary outside JSON.`,
  ].join("\n");

  for (let startIdx = 0; startIdx < groups.length; startIdx += BATCH_SIZE) {
    const slice = groups.slice(startIdx, startIdx + BATCH_SIZE);
    const isFirstBatch = startIdx === 0;
    const prevSummary =
      composedChapters.length > 0
        ? `Previous chapter ended with: "${composedChapters[composedChapters.length - 1]!.title}" — ${composedChapters[composedChapters.length - 1]!.body.slice(-320)}`
        : "This is the opening of the book.";

    const batchSpec = slice.map((g) => ({
      chapterNumber: g.chapterIndex + 1,
      scenes: g.scenes.map((sc) => ({
        sceneNumber: sc.sceneNumber,
        imageId: sc.imageId,
        visualBeat: sc.prompt || "(visual illustration)",
        existingNarration: sc.narration || "",
      })),
    }));

    const userPrompt = [
      `SOURCE STORY TITLE: ${storyName}`,
      characterTraits.length > 0
        ? `CHARACTER & WORLD CONSISTENCY NOTES: ${characterTraits.join("; ")}`
        : "",
      script
        ? `SOURCE STORY SCRIPT (reference for plot & continuity):\n${script.slice(0, 4500)}`
        : "",
      `CONTINUITY: ${prevSummary}`,
      customInstructions ? `AUTHOR INSTRUCTIONS: ${customInstructions}` : "",
      `TOTAL CHAPTERS IN BOOK: ${totalChapters}. NOW WRITE CHAPTERS ${startIdx + 1} TO ${startIdx + slice.length}.`,
      `SCENES ASSIGNED TO THESE CHAPTERS:\n${JSON.stringify(batchSpec, null, 2)}`,
      isFirstBatch
        ? `Return STRICT JSON with this exact shape:
{
  "title": "Localized commercial book title in target language",
  "subtitle": "Compelling 4-10 word book subtitle in target language",
  "introTitle": "Localized preface/introduction heading",
  "introText": "2 rich atmospheric paragraphs (120-180 words) introducing the world without spoiling the ending",
  "backCoverTitle": "Localized back-cover hook headline",
  "backCoverText": "Compelling 80-130 word commercial back-cover blurb suitable for selling the book",
  "chapters": [
    {
      "chapterNumber": 1,
      "title": "Evocative chapter title only (no 'Chapter 1' prefix)",
      "subtitle": "Short atmospheric epigraph or setting line (optional)",
      "quote": "One memorable pull-quote sentence from this chapter for editorial callout",
      "body": "3 to 5 rich literary paragraphs separated by \\n\\n (240-380 words total, with natural dialogue where fitting)",
      "captions": [
        { "imageId": "exact imageId from input", "caption": "Poetic 6-14 word caption in target language" }
      ]
    }
  ]
}`
        : `Return STRICT JSON with this exact shape:
{
  "chapters": [
    {
      "chapterNumber": ${startIdx + 1},
      "title": "Evocative chapter title only (no prefix)",
      "subtitle": "Short atmospheric setting line",
      "quote": "One memorable pull-quote sentence from this chapter",
      "body": "3 to 5 rich literary paragraphs separated by \\n\\n (240-380 words total, continuing seamlessly from previous chapters)",
      "captions": [
        { "imageId": "exact imageId from input", "caption": "Poetic 6-14 word caption in target language" }
      ]
    }
  ]
}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const rawReply = await callWriterModel([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ]);

    const parsed = tryParseJsonPayload(rawReply);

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
        for (const capItem of matched.captions) {
          if (capItem && typeof capItem === "object") {
            const co = capItem as Record<string, unknown>;
            const cid = String(co.imageId ?? "").trim();
            const ctext = String(co.caption ?? "").trim();
            if (cid && ctext) captionMap.set(cid, ctext.slice(0, 220));
          }
        }
      }

      const fallbackBody = group.scenes
        .map((sc) => sc.narration || sc.prompt)
        .filter(Boolean)
        .join("\n\n");

      const rawTitle =
        typeof matched?.title === "string" && matched.title.trim()
          ? matched.title
              .trim()
              .replace(/^(?:Chapter|CHAPTER|الفصل)\s*[\d٠-٩]+\s*[:.-]\s*/i, "")
              .slice(0, 140)
          : direction === "rtl"
            ? `الفصل ${chNum}`
            : `Chapter ${chNum}`;

      const rawBody =
        typeof matched?.body === "string" && matched.body.trim()
          ? matched.body.trim().slice(0, 25_000)
          : fallbackBody;

      const chapter: BookChapter = {
        id: `ch_${chNum}`,
        title: rawTitle,
        body: rawBody,
        images: group.scenes.map((sc) => ({
          imageId: sc.imageId,
          storyId: sc.storyId,
          url: sc.url,
          caption: captionMap.get(sc.imageId) || "",
        })),
      };

      if (typeof matched?.subtitle === "string" && matched.subtitle.trim()) {
        chapter.subtitle = matched.subtitle.trim().slice(0, 200);
      }
      if (typeof matched?.quote === "string" && matched.quote.trim()) {
        chapter.quote = matched.quote.trim().slice(0, 320);
      }

      composedChapters.push(chapter);
    });
  }

  return {
    bookLanguage: rawLang,
    direction,
    title: bookMeta.title,
    subtitle: bookMeta.subtitle,
    introTitle: bookMeta.introTitle,
    introText: bookMeta.introText,
    backCoverTitle: bookMeta.backCoverTitle,
    backCoverText: bookMeta.backCoverText,
    chapters: composedChapters,
    modelUsed: {
      provider: entry.provider,
      keyId: entry.id,
      modelName: entry.modelName,
    },
  };
}