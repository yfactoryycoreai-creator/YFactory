import {
  FONT_OPTIONS,
  getTemplatePreset,
  sanitizeRawPromptSnippet,
  type BookChapterImage,
  type BookDirection,
  type BookEditorialPage,
  type EditorialPageLayout,
  type SavedBookProject,
} from "@/lib/bookApi";

export type BookQaDraft = Omit<
  SavedBookProject,
  "id" | "exportCount" | "lastExportedAt" | "lastExportPageCount" | "createdAt" | "updatedAt"
>;

export type BookQualitySeverity = "error" | "warning" | "info";

export type BookQualityCategory =
  | "text_overflow"
  | "image_bounds"
  | "empty_page"
  | "element_overlap"
  | "tight_spacing"
  | "font_consistency"
  | "repetitive_layout"
  | "direction_mismatch"
  | "prompt_leak";

export type BookQualityIssue = {
  id: string;
  severity: BookQualitySeverity;
  category: BookQualityCategory;
  pageIndex: number | null;
  pageId: string | null;
  titleAr: string;
  titleEn: string;
  detailAr: string;
  detailEn: string;
  autoFixable: boolean;
};

export type BookQualityStats = {
  totalPages: number;
  wordCount: number;
  illustratedPages: number;
  textOnlyPages: number;
  uniqueLayoutsUsed: number;
};

export type BookQualityReport = {
  score: number;
  grade: "ready" | "needs_review" | "critical";
  issues: BookQualityIssue[];
  stats: BookQualityStats;
};

const ARABIC_FONTS = new Set(["Amiri", "Cairo", "Tajawal"]);
const LATIN_ONLY_FONTS = new Set(["Georgia", "Merriweather", "Verdana", "Trebuchet MS", "Arial"]);

const RAW_PROMPT_PATTERNS: ReadonlyArray<RegExp> = [
  /Character traits to keep consistent:/i,
  /\b(?:Wide|Close-up|Low-angle|High-angle|Panoramic)\s+(?:cinematic|dramatic)\s+shot\b/i,
  /\b(?:Attack on Titan|Jujutsu Kaisen|Naruto|Demon Slayer|Studio Ghibli|Pixar|Disney)\b/i,
  /\b(?:No distortion,\s*no morphing face|8k ultra detailed|traditional anime style)\b/i,
];

const DIVERSE_IMAGE_LAYOUTS: ReadonlyArray<EditorialPageLayout> = [
  "image_right_text_left",
  "image_top_text_bottom",
  "image_left_text_right",
  "text_top_image_bottom",
  "multi_column_editorial",
];

function countWords(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/u).filter(Boolean).length;
}

function detectDominantDirection(text: string): BookDirection | null {
  const rtl = (text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) ?? []).length;
  const ltr = (text.match(/[A-Za-z]/g) ?? []).length;
  if (rtl + ltr < 12) return null;
  if (rtl > ltr * 1.4) return "rtl";
  if (ltr > rtl * 1.4) return "ltr";
  return null;
}

/**
 * Estimates the comfortable character capacity for a single editorial page based
 * on trim size, font size, margins, and layout type so clipped text is caught before export.
 */
export function estimatePageTextCapacity(
  book: BookQaDraft,
  page: BookEditorialPage,
): number {
  const size = book.design.pageSize;
  const fontSize = book.design.fontSize;
  const margin = page.marginPreset ?? book.design.marginPreset;

  let base =
    size === "a4" || size === "letter"
      ? 1850
      : size === "square_8x8"
        ? 1250
        : 1200;

  if (fontSize === "small") base = Math.round(base * 1.24);
  else if (fontSize === "large") base = Math.round(base * 0.76);

  if (margin === "wide") base = Math.round(base * 0.84);
  else if (margin === "narrow") base = Math.round(base * 1.12);

  switch (page.layout) {
    case "text_only":
      return base;
    case "multi_column_editorial":
      return page.images.length > 0 ? Math.round(base * 0.72) : Math.round(base * 1.05);
    case "chapter_opener":
      return page.images.length > 0 ? Math.round(base * 0.48) : Math.round(base * 0.72);
    case "image_right_text_left":
    case "image_left_text_right":
      return Math.round(base * 0.58);
    case "image_top_text_bottom":
    case "text_top_image_bottom":
      return Math.round(base * 0.54);
    case "hero_plus_gallery":
      return Math.round(base * 0.44);
    case "quote_callout":
      return Math.round(base * 0.36);
    case "full_bleed_image":
      return 240;
    default:
      return Math.round(base * 0.6);
  }
}

export function runBookQualityCheck(
  book: BookQaDraft,
  pages: BookEditorialPage[],
): BookQualityReport {
  const issues: BookQualityIssue[] = [];
  let issueSeq = 1;
  const addIssue = (item: Omit<BookQualityIssue, "id">) => {
    issues.push({ ...item, id: `qa_${issueSeq++}` });
  };

  let totalWords = 0;
  let illustratedPages = 0;
  let textOnlyPages = 0;
  const usedLayouts = new Set<EditorialPageLayout>();
  const allProseSamples: string[] = [];

  const editorialIndices: number[] = [];
  let consecutiveSameLayout = 1;
  let prevEditorialLayout: EditorialPageLayout | null = null;
  let repetitiveAlerted = false;

  pages.forEach((page, idx) => {
    const pageNumDisplay = idx + 1;
    const bodyText = (page.body || "").trim();
    const headingText = (page.heading || "").trim();
    const quoteText = (page.quote || "").trim();
    const combinedText = [headingText, bodyText, quoteText].filter(Boolean).join(" ");

    totalWords += countWords(bodyText) + countWords(quoteText);
    if (bodyText.length > 20) allProseSamples.push(bodyText);

    if (page.kind === "editorial") {
      editorialIndices.push(idx);
      usedLayouts.add(page.layout);

      if (page.images.length > 0) illustratedPages += 1;
      else textOnlyPages += 1;

      // 1. Repetitive layout check
      if (
        prevEditorialLayout &&
        page.layout === prevEditorialLayout &&
        page.layout !== "text_only"
      ) {
        consecutiveSameLayout += 1;
        if (consecutiveSameLayout >= 3 && !repetitiveAlerted) {
          repetitiveAlerted = true;
          addIssue({
            severity: "warning",
            category: "repetitive_layout",
            pageIndex: idx,
            pageId: page.id,
            titleAr: "تكرار متتالي لنفس التخطيط",
            titleEn: "Repetitive consecutive page layouts",
            detailAr: `الصفحة ${pageNumDisplay} تكرر نفس التخطيط ثلاث مرات متتالية مما يقلل التنوّع البصري للكتاب.`,
            detailEn: `Page ${pageNumDisplay} repeats the same layout 3 times in a row, reducing visual rhythm.`,
            autoFixable: true,
          });
        }
      } else {
        consecutiveSameLayout = 1;
      }
      prevEditorialLayout = page.layout;

      // 2. Empty page check
      const isEmpty =
        !bodyText && !quoteText && !headingText && page.images.length === 0;
      if (isEmpty) {
        addIssue({
          severity: "error",
          category: "empty_page",
          pageIndex: idx,
          pageId: page.id,
          titleAr: `صفحة فارغة غير مقصودة (صفحة ${pageNumDisplay})`,
          titleEn: `Unintended empty page (Page ${pageNumDisplay})`,
          detailAr: "تحتوي هذه الصفحة على فراغ تام دون نص أو صورة. يُنصح بحذفها أو إضافة محتوى.",
          detailEn: "This page has no prose, quote, or illustration. Delete it or add content.",
          autoFixable: true,
        });
      }

      // 3. Text overflow / clipping check
      const capacity = estimatePageTextCapacity(book, page);
      if (bodyText.length > capacity * 1.08) {
        addIssue({
          severity: "error",
          category: "text_overflow",
          pageIndex: idx,
          pageId: page.id,
          titleAr: `احتمال قصّ النص في الصفحة ${pageNumDisplay}`,
          titleEn: `Potential text clipping on Page ${pageNumDisplay}`,
          detailAr: `طول النص (${bodyText.length} حرفاً) يتجاوز المساحة المريحة لهذا التخطيط (~${capacity} حرفاً). قسّم الصفحة أو اختر تخطيطاً نصياً.`,
          detailEn: `Text length (${bodyText.length} chars) exceeds comfortable capacity (~${capacity} chars) for this layout. Split the page or adjust layout.`,
          autoFixable: true,
        });
      }

      // 4. Image bounds / missing artwork check
      const needsImage =
        page.layout === "full_bleed_image" ||
        page.layout === "image_right_text_left" ||
        page.layout === "image_left_text_right" ||
        page.layout === "image_top_text_bottom" ||
        page.layout === "text_top_image_bottom" ||
        page.layout === "hero_plus_gallery";

      if (needsImage && page.images.length === 0) {
        addIssue({
          severity: "warning",
          category: "image_bounds",
          pageIndex: idx,
          pageId: page.id,
          titleAr: `تخطيط مصوّر بلا صورة (صفحة ${pageNumDisplay})`,
          titleEn: `Illustrated layout missing image (Page ${pageNumDisplay})`,
          detailAr: "تم اختيار تخطيط يعتمد على صورة لكن لا توجد صورة مرفقة في هذه الصفحة.",
          detailEn: "This layout expects artwork, but no image is assigned to the page.",
          autoFixable: true,
        });
      }

      for (const img of page.images) {
        if (typeof img.scale === "number" && (img.scale > 1 || img.scale < 0.4)) {
          addIssue({
            severity: "warning",
            category: "image_bounds",
            pageIndex: idx,
            pageId: page.id,
            titleAr: `نسبة تحجيم صورة غير متوازنة (صفحة ${pageNumDisplay})`,
            titleEn: `Image scale out of safe bounds (Page ${pageNumDisplay})`,
            detailAr: "تأكد من إبقاء حجم الصورة ضمن حدود الصفحة لمنع القصّ أو التمدد.",
            detailEn: "Keep image scale within safe page bounds to prevent clipping or overflow.",
            autoFixable: true,
          });
        }
      }

      // 5. Overlap / crowded density check (gallery + dense text or narrow margin + large font)
      if (page.layout === "hero_plus_gallery" && page.images.length >= 3 && bodyText.length > capacity * 0.9) {
        addIssue({
          severity: "warning",
          category: "element_overlap",
          pageIndex: idx,
          pageId: page.id,
          titleAr: `ازدحام بصري محتمل في الصفحة ${pageNumDisplay}`,
          titleEn: `Crowded elements on Page ${pageNumDisplay}`,
          detailAr: "وجود 3 صور مع نص طويل في نفس الصفحة قد يضغط التباعد. يُفضّل نقل جزء من النص لصفحة نصية تالية.",
          detailEn: "Combining 3 images with long text may tighten spacing. Move excess prose to a following page.",
          autoFixable: true,
        });
      }
    }

    // 6. Raw image prompt / franchise leak check on every page
    const leaked = RAW_PROMPT_PATTERNS.some((rx) => rx.test(combinedText)) ||
      page.images.some((img) => RAW_PROMPT_PATTERNS.some((rx) => rx.test(img.caption || "")));
    if (leaked) {
      addIssue({
        severity: "error",
        category: "prompt_leak",
        pageIndex: idx,
        pageId: page.id,
        titleAr: `تسريب وصف توليد صور أو اسم محمي (صفحة ${pageNumDisplay})`,
        titleEn: `Raw AI image prompt or franchise name detected (Page ${pageNumDisplay})`,
        detailAr: "تم رصد عبارات تقنية مثل (Character traits / Wide shot) أو أسماء أعمال خارجية لا تصلح للنشر التجاري.",
        detailEn: "Technical prompt instructions or third-party franchise references were detected in publishable text.",
        autoFixable: true,
      });
    }
  });

  // 7. Global book diversity check
  if (editorialIndices.length >= 5 && usedLayouts.size <= 1) {
    addIssue({
      severity: "warning",
      category: "repetitive_layout",
      pageIndex: null,
      pageId: null,
      titleAr: "الكتاب يستخدم تخطيطاً واحداً فقط",
      titleEn: "Single layout used across the entire book",
      detailAr: "توحيد كل الصفحات بقالب واحد يجعل الكتاب يبدو كمعرض صور. فعّل التنوّع التحريري التلقائي.",
      detailEn: "Using one layout everywhere makes the book feel repetitive. Apply automatic editorial diversification.",
      autoFixable: true,
    });
  }

  // 8. Tight spacing check (narrow margins + large font on small trim)
  if (
    book.design.marginPreset === "narrow" &&
    book.design.fontSize === "large" &&
    (book.design.pageSize === "a5" || book.design.pageSize === "trade_6x9")
  ) {
    addIssue({
      severity: "warning",
      category: "tight_spacing",
      pageIndex: null,
      pageId: null,
      titleAr: "ضعف التباعد والهوامش مع حجم الخط الكبير",
      titleEn: "Tight margins with large typography",
      detailAr: "الهوامش الضيقة مع الخط الكبير في مقاس صغير تُضعف راحة القراءة. يُفضّل اختيار هوامش قياسية.",
      detailEn: "Narrow margins with large font on compact trim sizes reduce readability. Switch to standard margins.",
      autoFixable: true,
    });
  }

  // 9. Direction & font consistency check
  const sampleText = [book.title, ...allProseSamples.slice(0, 6)].join(" ");
  const detectedDir = detectDominantDirection(sampleText);
  if (detectedDir && detectedDir !== book.design.direction) {
    addIssue({
      severity: "error",
      category: "direction_mismatch",
      pageIndex: null,
      pageId: null,
      titleAr: "تعارض في اتجاه الكتابة (RTL / LTR)",
      titleEn: "Writing direction mismatch (RTL / LTR)",
      detailAr:
        detectedDir === "rtl"
          ? "محتوى الكتاب عربي لكن اتجاه الكتاب مضبوط على اليسار إلى اليمين (LTR). يجب التحويل إلى RTL."
          : "محتوى الكتاب لاتيني لكن اتجاه الكتاب مضبوط على اليمين إلى اليسار (RTL). يجب التحويل إلى LTR.",
      detailEn:
        detectedDir === "rtl"
          ? "Book content is Arabic/RTL while layout direction is set to LTR. Switch direction to RTL."
          : "Book content is LTR while layout direction is set to RTL. Switch direction to LTR.",
      autoFixable: true,
    });
  }

  const effectiveDir = detectedDir ?? book.design.direction;
  const knownFont = FONT_OPTIONS.some((f) => f.value === book.design.fontFamily);
  if (!knownFont) {
    addIssue({
      severity: "info",
      category: "font_consistency",
      pageIndex: null,
      pageId: null,
      titleAr: "الخط المختار خارج خطوط النشر القياسية",
      titleEn: "Non-standard publishing font selected",
      detailAr: "لضمان تطابق المعاينة 100% مع PDF، اختر أحد الخطوط المدمجة (Amiri / Cairo / Merriweather).",
      detailEn: "For 100% preview-to-PDF consistency, choose a built-in publishing font.",
      autoFixable: true,
    });
  } else if (effectiveDir === "rtl" && LATIN_ONLY_FONTS.has(book.design.fontFamily)) {
    addIssue({
      severity: "warning",
      category: "font_consistency",
      pageIndex: null,
      pageId: null,
      titleAr: "خط لاتيني مستخدم لكتاب عربي",
      titleEn: "Latin font selected for an Arabic book",
      detailAr: `الخط "${book.design.fontFamily}" غير مخصّص للنشر العربي. يُنصح بخط Amiri أو Cairo لظهور الحروف العربية متصلة وأنيقة.`,
      detailEn: `"${book.design.fontFamily}" is designed for Latin text. Use Amiri or Cairo for crisp connected Arabic in PDF.`,
      autoFixable: true,
    });
  } else if (effectiveDir === "ltr" && ARABIC_FONTS.has(book.design.fontFamily) && book.design.fontFamily === "Amiri") {
    addIssue({
      severity: "info",
      category: "font_consistency",
      pageIndex: null,
      pageId: null,
      titleAr: "يمكن اختيار خط إنجليزي أدبي أفضل",
      titleEn: "Consider an editorial Latin serif font",
      detailAr: "يمكن تحسين المظهر الطباعي للغات اللاتينية باختيار Merriweather أو Georgia.",
      detailEn: "Merriweather or Georgia provides superior kerning for Latin-script books.",
      autoFixable: false,
    });
  }

  // Commercial prose depth hint
  if (editorialIndices.length > 0 && totalWords < editorialIndices.length * 45) {
    addIssue({
      severity: "warning",
      category: "tight_spacing",
      pageIndex: null,
      pageId: null,
      titleAr: "النص القصصي قصير مقارنة بعدد الصفحات",
      titleEn: "Narrative prose is brief for commercial publishing",
      detailAr: `إجمالي الكلمات (${totalWords} كلمة) منخفض. استخدم «تأليف وتوسيع السرد بالذكاء الاصطناعي» لإثراء الفصول بالحوار والسرد الأدبي.`,
      detailEn: `Total word count (${totalWords} words) is light. Use AI Literary Narrative Expansion to enrich chapters before selling.`,
      autoFixable: false,
    });
  }

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warnCount = issues.filter((i) => i.severity === "warning").length;
  const score = Math.max(15, Math.min(100, 100 - errorCount * 16 - warnCount * 6));
  const grade: BookQualityReport["grade"] =
    errorCount > 0 ? "critical" : warnCount > 2 ? "needs_review" : "ready";

  return {
    score,
    grade,
    issues,
    stats: {
      totalPages: pages.length,
      wordCount: totalWords,
      illustratedPages,
      textOnlyPages,
      uniqueLayoutsUsed: usedLayouts.size,
    },
  };
}

function splitTextCleanly(text: string, maxChars: number): [string, string] {
  const paras = text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paras.length >= 2) {
    let acc = "";
    let splitAt = 1;
    for (let i = 0; i < paras.length; i += 1) {
      const next = acc ? `${acc}\n\n${paras[i]}` : paras[i]!;
      if (next.length > maxChars && i > 0) {
        splitAt = i;
        break;
      }
      acc = next;
      splitAt = i + 1;
    }
    if (splitAt < paras.length) {
      return [
        paras.slice(0, splitAt).join("\n\n"),
        paras.slice(splitAt).join("\n\n"),
      ];
    }
  }
  const cut = text.lastIndexOf(" ", Math.max(120, Math.min(text.length - 40, maxChars)));
  const idx = cut > 80 ? cut : Math.min(text.length, maxChars);
  return [text.slice(0, idx).trim(), text.slice(idx).trim()];
}

/**
 * Applies safe, non-destructive automatic fixes for all auto-fixable QA warnings:
 * cleans leaked prompts, removes accidental empty pages, fixes RTL/font mismatches,
 * diversifies repetitive layouts, and splits overflowing pages cleanly.
 */
export function autoFixBookQualityIssues(
  book: BookQaDraft,
  pages: BookEditorialPage[],
): { design: BookQaDraft["design"]; pages: BookEditorialPage[]; fixedCount: number } {
  let fixedCount = 0;
  const nextDesign = { ...book.design };

  // 1. Fix direction & font consistency
  const sample = [book.title, ...pages.map((p) => p.body)].join(" ");
  const detectedDir = detectDominantDirection(sample);
  if (detectedDir && detectedDir !== nextDesign.direction) {
    nextDesign.direction = detectedDir;
    fixedCount += 1;
  }

  const preset = getTemplatePreset(nextDesign.template);
  if (nextDesign.direction === "rtl" && LATIN_ONLY_FONTS.has(nextDesign.fontFamily)) {
    nextDesign.fontFamily = preset.fontRtl;
    fixedCount += 1;
  } else if (!FONT_OPTIONS.some((f) => f.value === nextDesign.fontFamily)) {
    nextDesign.fontFamily =
      nextDesign.direction === "rtl" ? preset.fontRtl : preset.fontLtr;
    fixedCount += 1;
  }

  if (
    nextDesign.marginPreset === "narrow" &&
    nextDesign.fontSize === "large" &&
    (nextDesign.pageSize === "a5" || nextDesign.pageSize === "trade_6x9")
  ) {
    nextDesign.marginPreset = "standard";
    fixedCount += 1;
  }

  const workingBook: BookQaDraft = { ...book, design: nextDesign };
  const nextPages: BookEditorialPage[] = [];
  let prevLayout: EditorialPageLayout | null = null;
  let sameStreak = 0;
  let cycle = 0;

  for (const orig of pages) {
    // Clean leaked prompt directives
    let cleanBody = orig.body || "";
    if (RAW_PROMPT_PATTERNS.some((rx) => rx.test(cleanBody))) {
      cleanBody = sanitizeRawPromptSnippet(cleanBody);
      fixedCount += 1;
    }

    const cleanImages: BookChapterImage[] = orig.images.map((img) => {
      const nextImg = { ...img };
      if (img.caption && RAW_PROMPT_PATTERNS.some((rx) => rx.test(img.caption))) {
        nextImg.caption = sanitizeRawPromptSnippet(img.caption).slice(0, 140);
        fixedCount += 1;
      }
      if (typeof nextImg.scale === "number" && (nextImg.scale > 1 || nextImg.scale < 0.4)) {
        nextImg.scale = 1;
        fixedCount += 1;
      }
      return nextImg;
    });

    // Drop completely empty editorial pages
    if (
      orig.kind === "editorial" &&
      !cleanBody.trim() &&
      !(orig.quote || "").trim() &&
      !(orig.heading || "").trim() &&
      cleanImages.length === 0
    ) {
      fixedCount += 1;
      continue;
    }

    let layout = orig.layout;
    if (orig.kind === "editorial") {
      // Fix illustrated layout without image
      const needsImage =
        layout === "full_bleed_image" ||
        layout === "image_right_text_left" ||
        layout === "image_left_text_right" ||
        layout === "image_top_text_bottom" ||
        layout === "text_top_image_bottom" ||
        layout === "hero_plus_gallery";
      if (needsImage && cleanImages.length === 0) {
        layout = "text_only";
        fixedCount += 1;
      }

      // Break consecutive identical layouts (unless locked by user)
      if (!orig.locked && prevLayout === layout && layout !== "text_only") {
        sameStreak += 1;
        if (sameStreak >= 2 && cleanImages.length === 1) {
          const alt = DIVERSE_IMAGE_LAYOUTS.find((cand) => cand !== prevLayout)
            ?? DIVERSE_IMAGE_LAYOUTS[cycle % DIVERSE_IMAGE_LAYOUTS.length]!;
          cycle += 1;
          layout = alt;
          sameStreak = 1;
          fixedCount += 1;
        }
      } else {
        sameStreak = 1;
      }
      prevLayout = layout;
    }

    const updatedPage: BookEditorialPage = {
      ...orig,
      layout,
      body: cleanBody,
      images: cleanImages,
    };

    // Split overflowing editorial page into main + continuation text page
    if (updatedPage.kind === "editorial") {
      const cap = estimatePageTextCapacity(workingBook, updatedPage);
      if (updatedPage.body.length > cap * 1.1) {
        const [firstPart, overflowPart] = splitTextCleanly(
          updatedPage.body,
          Math.round(cap * 0.92),
        );
        if (overflowPart.length > 30) {
          nextPages.push({ ...updatedPage, body: firstPart });
          nextPages.push({
            id: `${updatedPage.id}_cont_${nextPages.length}`,
            kind: "editorial",
            layout: "text_only",
            chapterIndex: updatedPage.chapterIndex,
            chapterTitle: updatedPage.chapterTitle,
            body: overflowPart,
            images: [],
            alignment: updatedPage.alignment ?? "justify",
          });
          prevLayout = "text_only";
          fixedCount += 1;
          continue;
        }
      }
    }

    nextPages.push(updatedPage);
  }

  return { design: nextDesign, pages: nextPages, fixedCount };
}