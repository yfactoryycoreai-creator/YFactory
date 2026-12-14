import {
  buildEditorialBlueprint,
  fetchStoryImageBlobUrl,
  FONT_OPTIONS,
  getTemplatePreset,
  PAGE_SIZE_SPECS,
  type BookChapterImage,
  type BookEditorialPage,
  type BookImageFocalPoint,
  type BookMarginPreset,
  type EditorialPageLayout,
  type SavedBookProject,
} from "@/lib/bookApi";

export type BookDraftInput = Omit<
  SavedBookProject,
  "id" | "exportCount" | "lastExportedAt" | "lastExportPageCount" | "createdAt" | "updatedAt"
>;

/**
 * Legacy laid-out page union kept exported for backwards compatibility with
 * earlier BookPublisher preview tabs until upgraded in Batch 23C.
 */
export type LaidOutPage =
  | { kind: "cover"; pageNumber: null }
  | { kind: "copyright"; pageNumber: null }
  | { kind: "intro"; pageNumber: number; title: string; paragraphs: string[] }
  | {
      kind: "toc";
      pageNumber: number;
      entries: Array<{ index: number; title: string; startPage: number }>;
    }
  | {
      kind: "chapter";
      pageNumber: number;
      chapterIndex: number;
      chapterTitle: string;
      isChapterStart: boolean;
      paragraphs: string[];
      image: BookChapterImage | null;
      imagePosition: "top" | "bottom";
    }
  | {
      kind: "full_image";
      pageNumber: number;
      chapterIndex: number;
      chapterTitle: string;
      image: BookChapterImage;
    };

export type BookTocEntry = {
  chapterNumber: number;
  title: string;
  startPage: number;
};

export type ResolvedEditorialPage = {
  page: BookEditorialPage;
  index: number;
  pageNumber: number | null;
  tocEntries: BookTocEntry[];
};

const GOOGLE_FONT_URLS: Record<string, string> = {
  Amiri:
    "https://fonts.googleapis.com/css2?family=Amiri:ital,wght@0,400;0,700;1,400&display=swap",
  Cairo:
    "https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap",
  Tajawal:
    "https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700&display=swap",
  Merriweather:
    "https://fonts.googleapis.com/css2?family=Merriweather:ital,wght@0,400;0,700;1,400&display=swap",
};

const loadedFonts = new Set<string>();

/**
 * Ensures Arabic & editorial web fonts are loaded before rendering Canvas
 * previews or exporting PDF pages so glyphs connect cleanly in RTL & LTR.
 */
export async function ensureBookFontLoaded(fontFamily: string): Promise<void> {
  if (typeof document === "undefined") return;
  const href = GOOGLE_FONT_URLS[fontFamily];
  if (href && !loadedFonts.has(fontFamily)) {
    const linkId = `yf-book-font-${fontFamily.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
    if (!document.getElementById(linkId)) {
      const link = document.createElement("link");
      link.id = linkId;
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
    }
    loadedFonts.add(fontFamily);
  }
  if ("fonts" in document) {
    try {
      await Promise.race([
        Promise.all([
          document.fonts.load(`400 18px "${fontFamily}"`),
          document.fonts.load(`700 22px "${fontFamily}"`),
          document.fonts.ready,
        ]),
        new Promise((resolve) => window.setTimeout(resolve, 1800)),
      ]);
    } catch {
      // Fall back gracefully if offline
    }
  }
}

export function fontStackForBook(fontFamily: string): string {
  return (
    FONT_OPTIONS.find((f) => f.value === fontFamily)?.stack ??
    `'${fontFamily}', Georgia, serif`
  );
}

/* ==================== EDITORIAL PAGE RESOLUTION & PAGINATION ==================== */

/**
 * Resolves the authoritative sequence of editorial pages for Live Preview, QA,
 * and PDF Export — guaranteeing 1:1 page numbers and TOC parity everywhere.
 */
export function resolveEditorialBookPages(
  book: BookDraftInput,
): ResolvedEditorialPage[] {
  const sourcePages: BookEditorialPage[] =
    Array.isArray(book.editorialPages) && book.editorialPages.length > 0
      ? book.editorialPages
      : buildEditorialBlueprint(book);

  let nextNumber = 1;
  const numbered = sourcePages.map((page, index) => {
    const isUnnumbered =
      page.kind === "cover" ||
      page.kind === "title_page" ||
      page.kind === "copyright" ||
      page.kind === "back_cover";
    const pageNumber = isUnnumbered ? null : nextNumber++;
    return { page, index, pageNumber };
  });

  // Compute exact TOC entries from first appearance of each chapter
  const tocMap = new Map<number, BookTocEntry>();
  for (const item of numbered) {
    if (
      item.page.kind === "editorial" &&
      typeof item.page.chapterIndex === "number" &&
      item.pageNumber !== null
    ) {
      const chIdx = item.page.chapterIndex;
      if (!tocMap.has(chIdx)) {
        const chapterFallback = book.chapters[chIdx]?.title;
        tocMap.set(chIdx, {
          chapterNumber: chIdx + 1,
          title:
            item.page.chapterTitle ||
            item.page.heading ||
            chapterFallback ||
            (book.design.direction === "rtl"
              ? `الفصل ${chIdx + 1}`
              : `Chapter ${chIdx + 1}`),
          startPage: item.pageNumber,
        });
      }
    }
  }
  const tocEntries = Array.from(tocMap.values()).sort(
    (a, b) => a.chapterNumber - b.chapterNumber,
  );

  return numbered.map((item) => ({
    ...item,
    tocEntries,
  }));
}

/**
 * Backwards-compatible paginator for legacy preview consumers.
 */
export function paginateBook(book: BookDraftInput): LaidOutPage[] {
  const resolved = resolveEditorialBookPages(book);
  const out: LaidOutPage[] = [];

  for (const item of resolved) {
    const { page, pageNumber, tocEntries } = item;
    if (page.kind === "cover") {
      out.push({ kind: "cover", pageNumber: null });
    } else if (page.kind === "copyright" || page.kind === "title_page") {
      out.push({ kind: "copyright", pageNumber: null });
    } else if (page.kind === "toc") {
      out.push({
        kind: "toc",
        pageNumber: pageNumber ?? 1,
        entries: tocEntries.map((e) => ({
          index: e.chapterNumber,
          title: e.title,
          startPage: e.startPage,
        })),
      });
    } else if (page.kind === "intro" || page.kind === "back_cover") {
      out.push({
        kind: "intro",
        pageNumber: pageNumber ?? out.length,
        title: page.heading || book.introTitle,
        paragraphs: page.body
          .split(/\n+/)
          .map((p) => p.trim())
          .filter(Boolean),
      });
    } else if (page.layout === "full_bleed_image" && page.images[0]) {
      out.push({
        kind: "full_image",
        pageNumber: pageNumber ?? 1,
        chapterIndex: (page.chapterIndex ?? 0) + 1,
        chapterTitle: page.chapterTitle || page.heading || "",
        image: page.images[0],
      });
    } else {
      const paras = [
        ...(page.quote ? [`“${page.quote}”`] : []),
        ...page.body
          .split(/\n+/)
          .map((p) => p.trim())
          .filter(Boolean),
      ];
      out.push({
        kind: "chapter",
        pageNumber: pageNumber ?? 1,
        chapterIndex: (page.chapterIndex ?? 0) + 1,
        chapterTitle: page.chapterTitle || page.heading || "",
        isChapterStart: page.layout === "chapter_opener",
        paragraphs: paras,
        image: page.images[0] ?? null,
        imagePosition: page.layout === "text_top_image_bottom" ? "bottom" : "top",
      });
    }
  }

  return out;
}

/* ==================== IMAGE LOADING & ASPECT-SAFE DRAWING ==================== */

export type BookImageCache = Map<string, HTMLImageElement | null>;

function loadHtmlImage(src: string, crossOrigin?: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = crossOrigin;
    const timeout = window.setTimeout(() => resolve(null), 12_000);
    img.onload = () => {
      window.clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = src;
  });
}

function isSameOriginOrLocalUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  if (rawUrl.startsWith("blob:") || rawUrl.startsWith("data:") || rawUrl.startsWith("/")) {
    return true;
  }
  if (typeof window === "undefined") return false;
  try {
    return new URL(rawUrl, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

async function resolveImageElement(
  imgRef: { imageId?: string | null; storyId?: string | null; url: string },
  idToken: string | null,
  blobCache: Map<string, string>,
  imgCache?: BookImageCache,
  bookFallback?: { storyId: string | null; coverImageId: string | null; coverImageUrl: string | null },
): Promise<HTMLImageElement | null> {
  const effectiveStoryId =
    imgRef.storyId ||
    (bookFallback?.storyId && imgRef.url === bookFallback.coverImageUrl
      ? bookFallback.storyId
      : null);
  const effectiveImageId =
    imgRef.imageId ||
    (bookFallback?.coverImageId && imgRef.url === bookFallback.coverImageUrl
      ? bookFallback.coverImageId
      : null);

  const cacheKey = `${effectiveStoryId ?? ""}:${effectiveImageId ?? ""}:${imgRef.url}`;
  if (imgCache && imgCache.has(cacheKey)) {
    return imgCache.get(cacheKey) ?? null;
  }

  let loaded: HTMLImageElement | null = null;
  if (idToken && effectiveStoryId && effectiveImageId) {
    let blobUrl = blobCache.get(cacheKey);
    if (!blobUrl) {
      const fetched = await fetchStoryImageBlobUrl(
        idToken,
        effectiveStoryId,
        effectiveImageId,
      );
      if (fetched) {
        blobCache.set(cacheKey, fetched);
        blobUrl = fetched;
      }
    }
    if (blobUrl) {
      loaded = await loadHtmlImage(blobUrl);
    }
  }

  // Strictly require CORS-safe loading for cross-origin images so canvas.toBlob()
  // and live preview canvas.toDataURL() never throw SecurityError (canvas tainting).
  if (!loaded && imgRef.url) {
    if (isSameOriginOrLocalUrl(imgRef.url)) {
      loaded = await loadHtmlImage(imgRef.url);
    } else {
      loaded = await loadHtmlImage(imgRef.url, "anonymous");
    }
  }

  if (imgCache) imgCache.set(cacheKey, loaded);
  return loaded;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Draws an illustration inside a target frame while strictly preserving its
 * original aspect ratio (never stretches or distorts). Supports cover/contain,
 * focal point framing, and custom scale.
 */
function drawFramedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  opts: {
    radius?: number;
    fit?: "cover" | "contain";
    focalPoint?: BookImageFocalPoint;
    scale?: number;
    borderColor?: string;
    borderWidth?: number;
    backdropColor?: string;
  } = {},
): { x: number; y: number; w: number; h: number } {
  const scaleFactor =
    typeof opts.scale === "number" && Number.isFinite(opts.scale)
      ? Math.max(0.45, Math.min(1, opts.scale))
      : 1;
  const w = boxW * scaleFactor;
  const h = boxH * scaleFactor;
  const x = boxX + (boxW - w) / 2;
  const y = boxY + (boxH - h) / 2;
  const radius = opts.radius ?? 8;
  const fit = opts.fit ?? "cover";
  const focal = opts.focalPoint ?? "center";

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.clip();

  if (opts.backdropColor) {
    ctx.fillStyle = opts.backdropColor;
    ctx.fillRect(x, y, w, h);
  }

  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const srcRatio = iw / ih;
  const dstRatio = w / Math.max(1, h);

  if (fit === "contain") {
    let drawW = w;
    let drawH = h;
    if (srcRatio > dstRatio) {
      drawH = w / srcRatio;
    } else {
      drawW = h * srcRatio;
    }
    const dx = x + (w - drawW) / 2;
    const dy = y + (h - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);
  } else {
    let sx = 0;
    let sy = 0;
    let sw = iw;
    let sh = ih;
    if (srcRatio > dstRatio) {
      sw = ih * dstRatio;
      if (focal === "left") sx = 0;
      else if (focal === "right") sx = iw - sw;
      else sx = (iw - sw) / 2;
    } else {
      sh = iw / dstRatio;
      if (focal === "top") sy = 0;
      else if (focal === "bottom") sy = ih - sh;
      else sy = (ih - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }
  ctx.restore();

  if (opts.borderColor) {
    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, radius);
    ctx.strokeStyle = opts.borderColor;
    ctx.lineWidth = opts.borderWidth ?? 1.25;
    ctx.stroke();
    ctx.restore();
  }

  return { x, y, w, h };
}

/* ==================== TYPOGRAPHY & MULTI-PARAGRAPH FLOW ==================== */

function wrapParagraphLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let cur = words[0]!;
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${cur} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      cur = candidate;
    } else {
      lines.push(cur);
      cur = words[i]!;
    }
  }
  lines.push(cur);
  return lines;
}

type StyledLine = {
  text: string;
  isParagraphEnd: boolean;
  isDialogue: boolean;
};

function buildStyledLines(
  ctx: CanvasRenderingContext2D,
  paragraphs: string[],
  maxWidth: number,
): StyledLine[] {
  const out: StyledLine[] = [];
  paragraphs.forEach((raw) => {
    const p = raw.trim();
    if (!p) return;
    const isDialogue = /^[«"“—–-]/.test(p);
    const wrapped = wrapParagraphLines(ctx, p, maxWidth);
    wrapped.forEach((line, idx) => {
      out.push({
        text: line,
        isParagraphEnd: idx === wrapped.length - 1,
        isDialogue,
      });
    });
  });
  return out;
}

function drawProseBlock(
  ctx: CanvasRenderingContext2D,
  paragraphs: string[],
  box: { x: number; y: number; w: number; h: number },
  opts: {
    fontPx: number;
    lineHeight: number;
    fontStack: string;
    textColor: string;
    accentColor: string;
    isRtl: boolean;
    align?: "start" | "center" | "justify";
    firstDropCap?: boolean;
  },
): { endY: number; clipped: boolean } {
  if (paragraphs.length === 0 || box.h < opts.lineHeight) {
    return { endY: box.y, clipped: false };
  }

  ctx.save();
  ctx.fillStyle = opts.textColor;
  ctx.font = `400 ${opts.fontPx}px ${opts.fontStack}`;
  ctx.direction = opts.isRtl ? "rtl" : "ltr";

  const alignCenter = opts.align === "center";
  ctx.textAlign = alignCenter ? "center" : opts.isRtl ? "right" : "left";
  const anchorX = alignCenter
    ? box.x + box.w / 2
    : opts.isRtl
      ? box.x + box.w
      : box.x;

  const lines = buildStyledLines(ctx, paragraphs, box.w);
  let y = box.y + opts.fontPx;
  const maxY = box.y + box.h;
  const paraGap = Math.round(opts.lineHeight * 0.44);
  let clipped = false;

  for (let i = 0; i < lines.length; i += 1) {
    if (y > maxY) {
      clipped = true;
      break;
    }
    const ln = lines[i]!;
    if (ln.isDialogue) {
      // Subtle vertical accent bar for literary dialogue lines
      ctx.save();
      ctx.fillStyle = opts.accentColor;
      ctx.globalAlpha = 0.35;
      const barX = opts.isRtl ? box.x + box.w + 5 : box.x - 7;
      ctx.fillRect(barX, y - opts.fontPx * 0.78, 2, opts.fontPx * 0.92);
      ctx.restore();
    }
    ctx.fillText(ln.text, anchorX, y);
    y += opts.lineHeight + (ln.isParagraphEnd ? paraGap : 0);
  }

  ctx.restore();
  return { endY: y, clipped };
}

function drawCaptionBelow(
  ctx: CanvasRenderingContext2D,
  caption: string,
  x: number,
  y: number,
  w: number,
  opts: {
    fontPx: number;
    fontStack: string;
    textColor: string;
    isRtl: boolean;
  },
): number {
  const clean = caption.trim();
  if (!clean) return y;
  ctx.save();
  ctx.font = `italic 400 ${opts.fontPx}px ${opts.fontStack}`;
  ctx.fillStyle = opts.textColor;
  ctx.globalAlpha = 0.72;
  ctx.direction = opts.isRtl ? "rtl" : "ltr";
  ctx.textAlign = "center";
  const lines = wrapParagraphLines(ctx, clean, w).slice(0, 2);
  let cy = y + opts.fontPx + 4;
  for (const line of lines) {
    ctx.fillText(line, x + w / 2, cy);
    cy += opts.fontPx * 1.32;
  }
  ctx.restore();
  return cy + 4;
}

/* ==================== VISUAL IDENTITY CHROME (6 TEMPLATES) ==================== */

function marginPxFor(preset: BookMarginPreset, width: number): number {
  if (preset === "narrow") return Math.round(width * 0.068);
  if (preset === "wide") return Math.round(width * 0.118);
  return Math.round(width * 0.09);
}

function drawTemplateChrome(
  ctx: CanvasRenderingContext2D,
  book: BookDraftInput,
  W: number,
  H: number,
  margin: number,
  scale: number,
) {
  const preset = getTemplatePreset(book.design.template);
  const accent = book.design.accentColor;

  ctx.save();
  ctx.strokeStyle = accent;

  if (preset.borderStyle === "ornate") {
    ctx.globalAlpha = 0.34;
    ctx.lineWidth = 1.2 * scale;
    ctx.strokeRect(margin * 0.44, margin * 0.44, W - margin * 0.88, H - margin * 0.88);
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 0.7 * scale;
    ctx.strokeRect(margin * 0.56, margin * 0.56, W - margin * 1.12, H - margin * 1.12);

    // Subtle corner diamonds
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = accent;
    const d = 3.2 * scale;
    const pts = [
      [margin * 0.44, margin * 0.44],
      [W - margin * 0.44, margin * 0.44],
      [margin * 0.44, H - margin * 0.44],
      [W - margin * 0.44, H - margin * 0.44],
    ];
    for (const [px, py] of pts) {
      ctx.beginPath();
      ctx.moveTo(px!, py! - d);
      ctx.lineTo(px! + d, py!);
      ctx.lineTo(px!, py! + d);
      ctx.lineTo(px! - d, py!);
      ctx.closePath();
      ctx.fill();
    }
  } else if (preset.borderStyle === "tech") {
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = 1.5 * scale;
    const c = 16 * scale;
    const pad = margin * 0.46;
    ctx.beginPath();
    ctx.moveTo(pad, pad + c);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + c, pad);
    ctx.moveTo(W - pad - c, pad);
    ctx.lineTo(W - pad, pad);
    ctx.lineTo(W - pad, pad + c);
    ctx.moveTo(pad, H - pad - c);
    ctx.lineTo(pad, H - pad);
    ctx.lineTo(pad + c, H - pad);
    ctx.moveTo(W - pad - c, H - pad);
    ctx.lineTo(W - pad, H - pad);
    ctx.lineTo(W - pad, H - pad - c);
    ctx.stroke();
  } else if (preset.borderStyle === "playful") {
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 2.2 * scale;
    drawRoundedRectPath(
      ctx,
      margin * 0.42,
      margin * 0.42,
      W - margin * 0.84,
      H - margin * 0.84,
      14 * scale,
    );
    ctx.stroke();
  } else if (preset.borderStyle === "noir") {
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(margin, margin * 0.42, W - margin * 2, 2.2 * scale);
    ctx.globalAlpha = 0.25;
    ctx.fillRect(margin, H - margin * 0.42, W - margin * 2, 1 * scale);
  } else if (preset.borderStyle === "expedition") {
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 1.3 * scale;
    ctx.setLineDash([5 * scale, 4 * scale]);
    ctx.strokeRect(margin * 0.48, margin * 0.48, W - margin * 0.96, H - margin * 0.96);
    ctx.setLineDash([]);
  } else if (preset.borderStyle === "academic") {
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1 * scale;
    ctx.beginPath();
    ctx.moveTo(margin, margin * 0.62);
    ctx.lineTo(W - margin, margin * 0.62);
    ctx.moveTo(margin, H - margin * 0.62);
    ctx.lineTo(W - margin, H - margin * 0.62);
    ctx.stroke();
  }

  ctx.restore();
}

function drawHeaderAndFooter(
  ctx: CanvasRenderingContext2D,
  book: BookDraftInput,
  resolved: ResolvedEditorialPage,
  W: number,
  H: number,
  margin: number,
  scale: number,
  fontStack: string,
) {
  const isRtl = book.design.direction === "rtl";
  const page = resolved.page;

  if (
    book.design.showRunningHeader &&
    page.layout !== "chapter_opener" &&
    page.layout !== "full_bleed_image"
  ) {
    const headerText = page.chapterTitle
      ? `${book.title}  ·  ${page.chapterTitle}`
      : book.title;
    ctx.save();
    ctx.font = `400 ${Math.round(8.5 * scale)}px ${fontStack}`;
    ctx.fillStyle = book.design.textColor;
    ctx.globalAlpha = 0.5;
    ctx.direction = isRtl ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.fillText(headerText.slice(0, 72), W / 2, margin * 0.78);
    ctx.restore();
  }

  if (book.design.showPageNumbers && resolved.pageNumber !== null) {
    ctx.save();
    const numY = H - margin * 0.44;
    ctx.fillStyle = book.design.accentColor;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(W / 2 - 22 * scale, numY - 12 * scale, 44 * scale, 0.8 * scale);

    ctx.globalAlpha = 0.75;
    ctx.font = `600 ${Math.round(9.5 * scale)}px ${fontStack}`;
    ctx.fillStyle = book.design.textColor;
    ctx.textAlign = "center";
    ctx.fillText(String(resolved.pageNumber), W / 2, numY);
    ctx.restore();
  }
}

/* ==================== UNIFIED EDITORIAL PAGE RENDERER (1:1 PREVIEW & PDF) ==================== */

export async function renderEditorialPageToCanvas(
  canvas: HTMLCanvasElement,
  book: BookDraftInput,
  resolved: ResolvedEditorialPage,
  dpiScale: number,
  idToken: string | null,
  blobCache: Map<string, string>,
  imgCache?: BookImageCache,
): Promise<{ width: number; height: number }> {
  await ensureBookFontLoaded(book.design.fontFamily);

  const sizeSpec = PAGE_SIZE_SPECS[book.design.pageSize];
  const W = Math.round(sizeSpec.widthPt * dpiScale);
  const H = Math.round(sizeSpec.heightPt * dpiScale);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  const preset = getTemplatePreset(book.design.template);
  const isRtl = book.design.direction === "rtl";
  const fontStack = fontStackForBook(book.design.fontFamily);
  const page = resolved.page;
  const effectiveMargin = page.marginPreset ?? book.design.marginPreset;
  const margin = marginPxFor(effectiveMargin, W);

  const bodyPt =
    book.design.fontSize === "small"
      ? 10.6
      : book.design.fontSize === "large"
        ? 13.8
        : 12.1;
  const bodyPx = Math.round(bodyPt * dpiScale);
  const lineH = Math.round(bodyPx * 1.62);
  const captionPx = Math.round(9.2 * dpiScale);
  const contentW = W - margin * 2;
  const topY = margin + Math.round(14 * dpiScale);
  const bottomY = H - margin - Math.round(14 * dpiScale);
  const contentH = bottomY - topY;

  ctx.textBaseline = "alphabetic";
  ctx.direction = isRtl ? "rtl" : "ltr";

  const coverFallback = {
    storyId: book.storyId,
    coverImageId: book.coverImageId,
    coverImageUrl: book.coverImageUrl,
  };

  // Preload images for this page concurrently with CORS-safe authenticated proxy
  const loadedImages: Array<HTMLImageElement | null> = await Promise.all(
    page.images.map((im) =>
      resolveImageElement(im, idToken, blobCache, imgCache, coverFallback),
    ),
  );

  /* -------------------- 1. COVER PAGE -------------------- */
  if (page.kind === "cover") {
    ctx.fillStyle = preset.coverBg;
    ctx.fillRect(0, 0, W, H);

    const coverImg = book.coverImageUrl
      ? await resolveImageElement(
          {
            imageId: book.coverImageId,
            storyId: book.storyId,
            url: book.coverImageUrl,
          },
          idToken,
          blobCache,
          imgCache,
        )
      : loadedImages[0] ?? null;

    if (coverImg && book.design.coverStyle === "full_bleed") {
      drawFramedImage(ctx, coverImg, 0, 0, W, H, { radius: 0, fit: "cover" });
      const grad = ctx.createLinearGradient(0, H * 0.28, 0, H);
      grad.addColorStop(0, "rgba(8,10,16,0.14)");
      grad.addColorStop(0.55, "rgba(8,10,16,0.68)");
      grad.addColorStop(1, "rgba(6,8,14,0.95)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    } else if (coverImg) {
      const framePad = Math.round(W * 0.1);
      const frameTop = Math.round(H * 0.085);
      const frameH = Math.round(H * 0.5);
      drawFramedImage(ctx, coverImg, framePad, frameTop, W - framePad * 2, frameH, {
        radius: 10 * dpiScale,
        fit: "cover",
        borderColor: book.design.accentColor,
        borderWidth: 2 * dpiScale,
      });
    }

    if (book.design.coverStyle === "ornate_gold" || book.design.coverStyle === "classic_framed") {
      ctx.save();
      ctx.strokeStyle = book.design.accentColor;
      ctx.lineWidth = (book.design.coverStyle === "ornate_gold" ? 2.4 : 1.4) * dpiScale;
      ctx.strokeRect(W * 0.048, H * 0.036, W * 0.904, H * 0.928);
      if (book.design.coverStyle === "ornate_gold") {
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 0.9 * dpiScale;
        ctx.strokeRect(W * 0.062, H * 0.048, W * 0.876, H * 0.904);
      }
      ctx.restore();
    }

    const titleBaseY = coverImg ? H * 0.67 : H * 0.39;
    const titleSize = Math.round(30 * dpiScale);
    ctx.font = `700 ${titleSize}px ${fontStack}`;
    ctx.fillStyle = preset.coverText;
    ctx.textAlign = "center";
    const titleLines = wrapParagraphLines(
      ctx,
      book.title || "Untitled Book",
      W * 0.8,
    ).slice(0, 3);
    let cy = titleBaseY;
    for (const ln of titleLines) {
      ctx.fillText(ln, W / 2, cy);
      cy += Math.round(titleSize * 1.24);
    }

    if (book.subtitle.trim()) {
      ctx.font = `400 ${Math.round(13.5 * dpiScale)}px ${fontStack}`;
      ctx.globalAlpha = 0.88;
      const subLines = wrapParagraphLines(ctx, book.subtitle.trim(), W * 0.76).slice(0, 2);
      cy += Math.round(8 * dpiScale);
      for (const ln of subLines) {
        ctx.fillText(ln, W / 2, cy);
        cy += Math.round(19 * dpiScale);
      }
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = book.design.accentColor;
    ctx.fillRect(W * 0.36, cy + 8 * dpiScale, W * 0.28, 2 * dpiScale);

    ctx.fillStyle = preset.coverText;
    ctx.font = `600 ${Math.round(14.5 * dpiScale)}px ${fontStack}`;
    ctx.fillText(book.authorName || "YFactory Author", W / 2, H * 0.885);

    ctx.globalAlpha = 0.6;
    ctx.font = `400 ${Math.round(9 * dpiScale)}px ${fontStack}`;
    ctx.fillText("YFactory Publishing Studio", W / 2, H * 0.935);
    ctx.globalAlpha = 1;
    return { width: W, height: H };
  }

  /* -------------------- PAPER BACKGROUND FOR INTERIOR PAGES -------------------- */
  ctx.fillStyle = book.design.paperColor;
  ctx.fillRect(0, 0, W, H);
  if (page.kind !== "back_cover" && page.layout !== "full_bleed_image") {
    drawTemplateChrome(ctx, book, W, H, margin, dpiScale);
  }

  /* -------------------- 2. TITLE PAGE -------------------- */
  if (page.kind === "title_page") {
    ctx.textAlign = "center";
    ctx.fillStyle = book.design.accentColor;
    ctx.fillRect(W * 0.42, H * 0.28, W * 0.16, 2 * dpiScale);

    const tSize = Math.round(27 * dpiScale);
    ctx.font = `700 ${tSize}px ${fontStack}`;
    ctx.fillStyle = book.design.textColor;
    let y = H * 0.37;
    for (const ln of wrapParagraphLines(ctx, book.title, contentW * 0.9).slice(0, 3)) {
      ctx.fillText(ln, W / 2, y);
      y += Math.round(tSize * 1.3);
    }

    if (book.subtitle.trim()) {
      ctx.font = `italic 400 ${Math.round(13 * dpiScale)}px ${fontStack}`;
      ctx.globalAlpha = 0.78;
      y += Math.round(10 * dpiScale);
      for (const ln of wrapParagraphLines(ctx, book.subtitle.trim(), contentW * 0.82).slice(0, 2)) {
        ctx.fillText(ln, W / 2, y);
        y += Math.round(20 * dpiScale);
      }
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = book.design.accentColor;
    ctx.fillRect(W * 0.38, y + 18 * dpiScale, W * 0.24, 1.5 * dpiScale);

    ctx.fillStyle = book.design.textColor;
    ctx.font = `600 ${Math.round(14 * dpiScale)}px ${fontStack}`;
    ctx.fillText(book.authorName || "YFactory Author", W / 2, H * 0.72);

    ctx.globalAlpha = 0.56;
    ctx.font = `400 ${Math.round(9.5 * dpiScale)}px ${fontStack}`;
    ctx.fillText("YFactory Publishing Studio", W / 2, H * 0.86);
    ctx.globalAlpha = 1;
    return { width: W, height: H };
  }

  /* -------------------- 3. COPYRIGHT PAGE -------------------- */
  if (page.kind === "copyright") {
    ctx.textAlign = isRtl ? "right" : "left";
    const ax = isRtl ? W - margin : margin;
    let y = H * 0.52;

    ctx.font = `700 ${Math.round(15 * dpiScale)}px ${fontStack}`;
    ctx.fillStyle = book.design.textColor;
    ctx.fillText(book.title, ax, y);
    y += Math.round(22 * dpiScale);

    ctx.font = `600 ${Math.round(11.5 * dpiScale)}px ${fontStack}`;
    ctx.fillStyle = book.design.accentColor;
    ctx.fillText(book.authorName || "YFactory Author", ax, y);
    y += Math.round(26 * dpiScale);

    ctx.fillStyle = book.design.textColor;
    ctx.font = `400 ${Math.round(10 * dpiScale)}px ${fontStack}`;
    ctx.globalAlpha = 0.85;
    const copyBlock = [book.copyrightText, book.rightsNotice].filter(Boolean);
    for (const para of copyBlock) {
      for (const ln of wrapParagraphLines(ctx, para, contentW)) {
        ctx.fillText(ln, ax, y);
        y += Math.round(15 * dpiScale);
      }
      y += Math.round(10 * dpiScale);
    }
    ctx.globalAlpha = 1;
    return { width: W, height: H };
  }

  /* -------------------- 4. TABLE OF CONTENTS -------------------- */
  if (page.kind === "toc") {
    drawHeaderAndFooter(ctx, book, resolved, W, H, margin, dpiScale, fontStack);
    ctx.textAlign = "center";
    ctx.font = `700 ${Math.round(20 * dpiScale)}px ${fontStack}`;
    ctx.fillStyle = book.design.accentColor;
    const heading =
      page.heading || (isRtl ? "فهرس المحتويات" : "Table of Contents");
    ctx.fillText(heading, W / 2, topY + 26 * dpiScale);

    ctx.fillRect(W * 0.4, topY + 38 * dpiScale, W * 0.2, 1.8 * dpiScale);

    let y = topY + 72 * dpiScale;
    const rowStep = Math.round(28 * dpiScale);
    ctx.font = `400 ${Math.round(11.8 * dpiScale)}px ${fontStack}`;
    for (const entry of resolved.tocEntries) {
      if (y > bottomY - 12 * dpiScale) break;
      ctx.fillStyle = book.design.textColor;
      ctx.textAlign = isRtl ? "right" : "left";
      const label = `${entry.chapterNumber}.  ${entry.title}`;
      ctx.fillText(label.slice(0, 62), isRtl ? W - margin : margin, y);

      ctx.textAlign = isRtl ? "left" : "right";
      ctx.fillStyle = book.design.accentColor;
      ctx.font = `700 ${Math.round(11.5 * dpiScale)}px ${fontStack}`;
      ctx.fillText(String(entry.startPage), isRtl ? margin : W - margin, y);
      ctx.font = `400 ${Math.round(11.8 * dpiScale)}px ${fontStack}`;

      ctx.save();
      ctx.strokeStyle = book.design.accentColor;
      ctx.globalAlpha = 0.22;
      ctx.setLineDash([2 * dpiScale, 3 * dpiScale]);
      ctx.beginPath();
      ctx.moveTo(margin, y + 8 * dpiScale);
      ctx.lineTo(W - margin, y + 8 * dpiScale);
      ctx.stroke();
      ctx.restore();

      y += rowStep;
    }
    return { width: W, height: H };
  }

  /* -------------------- 5. INTRO / PREFACE PAGE -------------------- */
  if (page.kind === "intro") {
    drawHeaderAndFooter(ctx, book, resolved, W, H, margin, dpiScale, fontStack);
    ctx.textAlign = "center";
    ctx.font = `700 ${Math.round(19 * dpiScale)}px ${fontStack}`;
    ctx.fillStyle = book.design.accentColor;
    ctx.fillText(page.heading || book.introTitle, W / 2, topY + 26 * dpiScale);
    ctx.fillRect(W * 0.42, topY + 38 * dpiScale, W * 0.16, 1.5 * dpiScale);

    const paras = page.body
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    drawProseBlock(
      ctx,
      paras,
      { x: margin, y: topY + 58 * dpiScale, w: contentW, h: contentH - 64 * dpiScale },
      {
        fontPx: bodyPx,
        lineHeight: lineH,
        fontStack,
        textColor: book.design.textColor,
        accentColor: book.design.accentColor,
        isRtl,
        align: page.alignment ?? "start",
      },
    );
    return { width: W, height: H };
  }

  /* -------------------- 6. BACK COVER / CLOSING PAGE -------------------- */
  if (page.kind === "back_cover") {
    ctx.fillStyle = preset.coverBg;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.strokeStyle = book.design.accentColor;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.6 * dpiScale;
    ctx.strokeRect(W * 0.06, H * 0.045, W * 0.88, H * 0.91);
    ctx.restore();

    const thumb = loadedImages[0] ?? null;
    let cursorY = H * 0.16;
    if (thumb) {
      const thumbW = Math.round(W * 0.34);
      const thumbH = Math.round(H * 0.22);
      drawFramedImage(ctx, thumb, (W - thumbW) / 2, cursorY, thumbW, thumbH, {
        radius: 8 * dpiScale,
        fit: "cover",
        borderColor: book.design.accentColor,
        borderWidth: 1.5 * dpiScale,
      });
      cursorY += thumbH + Math.round(32 * dpiScale);
    } else {
      cursorY = H * 0.24;
    }

    ctx.textAlign = "center";
    ctx.fillStyle = book.design.accentColor;
    ctx.font = `700 ${Math.round(18 * dpiScale)}px ${fontStack}`;
    const heading =
      page.heading ||
      book.backCoverTitle ||
      (isRtl ? "عن هذا الكتاب" : "About This Book");
    ctx.fillText(heading, W / 2, cursorY);
    cursorY += Math.round(14 * dpiScale);
    ctx.fillRect(W * 0.4, cursorY, W * 0.2, 1.8 * dpiScale);
    cursorY += Math.round(24 * dpiScale);

    const blurbParas = (page.body || book.backCoverText || book.subtitle || "")
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    drawProseBlock(
      ctx,
      blurbParas,
      { x: W * 0.14, y: cursorY, w: W * 0.72, h: H * 0.78 - cursorY },
      {
        fontPx: Math.round(11.8 * dpiScale),
        lineHeight: Math.round(19 * dpiScale),
        fontStack,
        textColor: preset.coverText,
        accentColor: book.design.accentColor,
        isRtl,
        align: "center",
      },
    );

    ctx.fillStyle = preset.coverText;
    ctx.globalAlpha = 0.7;
    ctx.font = `600 ${Math.round(11 * dpiScale)}px ${fontStack}`;
    ctx.fillText(book.title, W / 2, H * 0.875);
    ctx.globalAlpha = 0.5;
    ctx.font = `400 ${Math.round(9 * dpiScale)}px ${fontStack}`;
    ctx.fillText(
      `${book.authorName || "YFactory Author"}  ·  YFactory Publishing Studio`,
      W / 2,
      H * 0.91,
    );
    ctx.globalAlpha = 1;
    return { width: W, height: H };
  }

  /* -------------------- 7. ALL 10 EDITORIAL LAYOUTS -------------------- */
  drawHeaderAndFooter(ctx, book, resolved, W, H, margin, dpiScale, fontStack);

  const paras = page.body
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const img0 = loadedImages[0] ?? null;
  const imgMeta0 = page.images[0];
  const layout: EditorialPageLayout = page.layout;

  // Layout 1: Full-bleed showcase plate
  if (layout === "full_bleed_image") {
    if (img0) {
      const pad = Math.round(margin * 0.45);
      const captionSpace = page.body.trim() || imgMeta0?.caption ? Math.round(52 * dpiScale) : Math.round(24 * dpiScale);
      const imgH = H - pad * 2 - captionSpace;
      drawFramedImage(ctx, img0, pad, pad, W - pad * 2, imgH, {
        radius: 10 * dpiScale,
        fit: imgMeta0?.fit ?? "cover",
        focalPoint: imgMeta0?.focalPoint ?? "center",
        scale: imgMeta0?.scale ?? 1,
        borderColor: book.design.accentColor,
        borderWidth: 1.4 * dpiScale,
      });
      const captionText = (imgMeta0?.caption || page.body || "").trim();
      if (captionText) {
        drawCaptionBelow(ctx, captionText, margin, pad + imgH + 6 * dpiScale, contentW, {
          fontPx: Math.round(10.5 * dpiScale),
          fontStack,
          textColor: book.design.textColor,
          isRtl,
        });
      }
    }
    return { width: W, height: H };
  }

  // Layout 2: Cinematic Chapter Opener
  if (layout === "chapter_opener") {
    let cy = topY + Math.round(10 * dpiScale);
    const chLabel =
      typeof page.chapterIndex === "number"
        ? isRtl
          ? `الفصل ${page.chapterIndex + 1}`
          : `CHAPTER ${page.chapterIndex + 1}`
        : "";

    ctx.textAlign = "center";
    if (chLabel) {
      ctx.fillStyle = book.design.accentColor;
      ctx.font = `700 ${Math.round(10.5 * dpiScale)}px ${fontStack}`;
      ctx.fillText(chLabel, W / 2, cy);
      cy += Math.round(24 * dpiScale);
    }

    const headingSize = Math.round(21 * dpiScale);
    ctx.font = `700 ${headingSize}px ${fontStack}`;
    ctx.fillStyle = book.design.textColor;
    const hLines = wrapParagraphLines(
      ctx,
      page.heading || page.chapterTitle || chLabel,
      contentW * 0.92,
    ).slice(0, 2);
    for (const hl of hLines) {
      ctx.fillText(hl, W / 2, cy);
      cy += Math.round(headingSize * 1.25);
    }

    if (page.subheading) {
      ctx.font = `italic 400 ${Math.round(11 * dpiScale)}px ${fontStack}`;
      ctx.globalAlpha = 0.72;
      ctx.fillText(page.subheading.slice(0, 80), W / 2, cy);
      ctx.globalAlpha = 1;
      cy += Math.round(16 * dpiScale);
    }

    ctx.fillStyle = book.design.accentColor;
    ctx.fillRect(W * 0.4, cy, W * 0.2, 2 * dpiScale);
    cy += Math.round(16 * dpiScale);

    if (img0) {
      const heroH = Math.round(contentH * (paras.length > 0 ? 0.36 : 0.62));
      drawFramedImage(ctx, img0, margin, cy, contentW, heroH, {
        radius: 8 * dpiScale,
        fit: imgMeta0?.fit ?? "cover",
        focalPoint: imgMeta0?.focalPoint ?? "center",
        scale: imgMeta0?.scale ?? 1,
        borderColor: book.design.accentColor,
        borderWidth: 1.2 * dpiScale,
      });
      cy += heroH + Math.round(8 * dpiScale);
      if (imgMeta0?.caption) {
        cy = drawCaptionBelow(ctx, imgMeta0.caption, margin, cy, contentW, {
          fontPx: captionPx,
          fontStack,
          textColor: book.design.textColor,
          isRtl,
        });
      }
      cy += Math.round(8 * dpiScale);
    }

    drawProseBlock(
      ctx,
      paras,
      { x: margin, y: cy, w: contentW, h: bottomY - cy },
      {
        fontPx: bodyPx,
        lineHeight: lineH,
        fontStack,
        textColor: book.design.textColor,
        accentColor: book.design.accentColor,
        isRtl,
        align: page.alignment ?? "start",
      },
    );
    return { width: W, height: H };
  }

  // Layout 3: Quote Callout spotlight
  if (layout === "quote_callout") {
    const quoteText = (page.quote || page.body || "").trim();
    const boxTop = img0 ? topY + Math.round(contentH * 0.42) : topY + Math.round(contentH * 0.22);

    if (img0) {
      const artH = Math.round(contentH * 0.34);
      drawFramedImage(ctx, img0, margin + contentW * 0.08, topY + 12 * dpiScale, contentW * 0.84, artH, {
        radius: 10 * dpiScale,
        fit: imgMeta0?.fit ?? "cover",
        focalPoint: imgMeta0?.focalPoint ?? "center",
        scale: imgMeta0?.scale ?? 1,
        borderColor: book.design.accentColor,
        borderWidth: 1.2 * dpiScale,
      });
    }

    // Large ornamental quotation glyph
    ctx.save();
    ctx.fillStyle = book.design.accentColor;
    ctx.globalAlpha = 0.28;
    ctx.textAlign = "center";
    ctx.font = `700 ${Math.round(54 * dpiScale)}px Georgia, serif`;
    ctx.fillText("“", W / 2, boxTop);
    ctx.restore();

    const quotePx = Math.round(17.5 * dpiScale);
    ctx.save();
    ctx.font = `italic 700 ${quotePx}px ${fontStack}`;
    ctx.fillStyle = book.design.textColor;
    ctx.textAlign = "center";
    const qLines = wrapParagraphLines(ctx, quoteText, contentW * 0.82).slice(0, 6);
    let qy = boxTop + Math.round(24 * dpiScale);
    for (const ql of qLines) {
      ctx.fillText(ql, W / 2, qy);
      qy += Math.round(quotePx * 1.5);
    }
    ctx.fillStyle = book.design.accentColor;
    ctx.fillRect(W * 0.43, qy + 8 * dpiScale, W * 0.14, 2 * dpiScale);
    if (page.chapterTitle) {
      ctx.font = `600 ${Math.round(10.5 * dpiScale)}px ${fontStack}`;
      ctx.fillText(page.chapterTitle, W / 2, qy + 30 * dpiScale);
    }
    ctx.restore();
    return { width: W, height: H };
  }

  // Layout 4 & 5: Image Right / Text Left  OR  Image Left / Text Right
  if (layout === "image_right_text_left" || layout === "image_left_text_right") {
    const gutter = Math.round(18 * dpiScale);
    const imgColW = Math.round((contentW - gutter) * 0.44);
    const txtColW = contentW - gutter - imgColW;
    const imageOnRight = layout === "image_right_text_left";
    const imgX = imageOnRight ? margin + txtColW + gutter : margin;
    const txtX = imageOnRight ? margin : margin + imgColW + gutter;

    let txtY = topY + Math.round(6 * dpiScale);
    if (page.heading) {
      ctx.font = `700 ${Math.round(15 * dpiScale)}px ${fontStack}`;
      ctx.fillStyle = book.design.accentColor;
      ctx.textAlign = isRtl ? "right" : "left";
      ctx.fillText(page.heading.slice(0, 48), isRtl ? txtX + txtColW : txtX, txtY + 14 * dpiScale);
      txtY += Math.round(28 * dpiScale);
    }

    if (img0) {
      const imgH = Math.round(contentH * 0.72);
      const imgY = topY + Math.round((contentH - imgH) * 0.35);
      drawFramedImage(ctx, img0, imgX, imgY, imgColW, imgH, {
        radius: 8 * dpiScale,
        fit: imgMeta0?.fit ?? "cover",
        focalPoint: imgMeta0?.focalPoint ?? "center",
        scale: imgMeta0?.scale ?? 1,
        borderColor: book.design.accentColor,
        borderWidth: 1.2 * dpiScale,
      });
      if (imgMeta0?.caption) {
        drawCaptionBelow(ctx, imgMeta0.caption, imgX, imgY + imgH + 4 * dpiScale, imgColW, {
          fontPx: captionPx,
          fontStack,
          textColor: book.design.textColor,
          isRtl,
        });
      }
    }

    drawProseBlock(
      ctx,
      paras,
      { x: txtX, y: txtY, w: txtColW, h: bottomY - txtY },
      {
        fontPx: bodyPx,
        lineHeight: lineH,
        fontStack,
        textColor: book.design.textColor,
        accentColor: book.design.accentColor,
        isRtl,
        align: page.alignment ?? "start",
      },
    );
    return { width: W, height: H };
  }

  // Layout 6: Image Top · Text Below
  if (layout === "image_top_text_bottom") {
    let cy = topY;
    if (page.heading) {
      ctx.font = `700 ${Math.round(15 * dpiScale)}px ${fontStack}`;
      ctx.fillStyle = book.design.accentColor;
      ctx.textAlign = isRtl ? "right" : "left";
      ctx.fillText(page.heading, isRtl ? W - margin : margin, cy + 14 * dpiScale);
      cy += Math.round(24 * dpiScale);
    }
    if (img0) {
      const imgH = Math.round(contentH * (paras.length > 0 ? 0.42 : 0.78));
      drawFramedImage(ctx, img0, margin, cy, contentW, imgH, {
        radius: 8 * dpiScale,
        fit: imgMeta0?.fit ?? "cover",
        focalPoint: imgMeta0?.focalPoint ?? "center",
        scale: imgMeta0?.scale ?? 1,
        borderColor: book.design.accentColor,
        borderWidth: 1.2 * dpiScale,
      });
      cy += imgH + Math.round(6 * dpiScale);
      if (imgMeta0?.caption) {
        cy = drawCaptionBelow(ctx, imgMeta0.caption, margin, cy, contentW, {
          fontPx: captionPx,
          fontStack,
          textColor: book.design.textColor,
          isRtl,
        });
      }
      cy += Math.round(10 * dpiScale);
    }
    drawProseBlock(
      ctx,
      paras,
      { x: margin, y: cy, w: contentW, h: bottomY - cy },
      {
        fontPx: bodyPx,
        lineHeight: lineH,
        fontStack,
        textColor: book.design.textColor,
        accentColor: book.design.accentColor,
        isRtl,
        align: page.alignment ?? "start",
      },
    );
    return { width: W, height: H };
  }

  // Layout 7: Text Top · Image Bottom
  if (layout === "text_top_image_bottom") {
    let cy = topY;
    const imgH = img0 ? Math.round(contentH * 0.4) : 0;
    const capH = img0 && imgMeta0?.caption ? Math.round(24 * dpiScale) : 0;
    const textAvailH = contentH - imgH - capH - (img0 ? Math.round(18 * dpiScale) : 0);

    if (page.heading) {
      ctx.font = `700 ${Math.round(15 * dpiScale)}px ${fontStack}`;
      ctx.fillStyle = book.design.accentColor;
      ctx.textAlign = isRtl ? "right" : "left";
      ctx.fillText(page.heading, isRtl ? W - margin : margin, cy + 14 * dpiScale);
      cy += Math.round(24 * dpiScale);
    }

    drawProseBlock(
      ctx,
      paras,
      { x: margin, y: cy, w: contentW, h: Math.max(lineH, textAvailH - (cy - topY)) },
      {
        fontPx: bodyPx,
        lineHeight: lineH,
        fontStack,
        textColor: book.design.textColor,
        accentColor: book.design.accentColor,
        isRtl,
        align: page.alignment ?? "start",
      },
    );

    if (img0) {
      const imgY = bottomY - imgH - capH;
      drawFramedImage(ctx, img0, margin, imgY, contentW, imgH, {
        radius: 8 * dpiScale,
        fit: imgMeta0?.fit ?? "cover",
        focalPoint: imgMeta0?.focalPoint ?? "center",
        scale: imgMeta0?.scale ?? 1,
        borderColor: book.design.accentColor,
        borderWidth: 1.2 * dpiScale,
      });
      if (imgMeta0?.caption) {
        drawCaptionBelow(ctx, imgMeta0.caption, margin, imgY + imgH + 4 * dpiScale, contentW, {
          fontPx: captionPx,
          fontStack,
          textColor: book.design.textColor,
          isRtl,
        });
      }
    }
    return { width: W, height: H };
  }

  // Layout 8: Hero Image + Supporting Gallery (1 main + 1–2 secondary panels + prose)
  if (layout === "hero_plus_gallery") {
    let cy = topY;
    const galleryGap = Math.round(10 * dpiScale);
    const validImgs = loadedImages
      .map((im, idx) => ({ im, meta: page.images[idx]! }))
      .filter((x): x is { im: HTMLImageElement; meta: BookChapterImage } => x.im !== null);

    if (validImgs.length > 0) {
      const hero = validImgs[0]!;
      const secondary = validImgs.slice(1, 3);
      const heroH = Math.round(
        contentH * (paras.length > 0 ? (secondary.length > 0 ? 0.3 : 0.44) : 0.54),
      );
      drawFramedImage(ctx, hero.im, margin, cy, contentW, heroH, {
        radius: 8 * dpiScale,
        fit: hero.meta.fit ?? "cover",
        focalPoint: hero.meta.focalPoint ?? "center",
        scale: hero.meta.scale ?? 1,
        borderColor: book.design.accentColor,
        borderWidth: 1.2 * dpiScale,
      });
      cy += heroH + galleryGap;

      if (secondary.length > 0) {
        const subH = Math.round(contentH * (paras.length > 0 ? 0.2 : 0.3));
        const subW = Math.round(
          (contentW - galleryGap * (secondary.length - 1)) / secondary.length,
        );
        secondary.forEach((sec, sIdx) => {
          const sx = margin + sIdx * (subW + galleryGap);
          drawFramedImage(ctx, sec.im, sx, cy, subW, subH, {
            radius: 6 * dpiScale,
            fit: sec.meta.fit ?? "cover",
            focalPoint: sec.meta.focalPoint ?? "center",
            borderColor: book.design.accentColor,
            borderWidth: 1 * dpiScale,
          });
        });
        cy += subH + Math.round(12 * dpiScale);
      }
    }

    if (paras.length > 0) {
      drawProseBlock(
        ctx,
        paras,
        { x: margin, y: cy, w: contentW, h: bottomY - cy },
        {
          fontPx: bodyPx,
          lineHeight: lineH,
          fontStack,
          textColor: book.design.textColor,
          accentColor: book.design.accentColor,
          isRtl,
          align: page.alignment ?? "start",
        },
      );
    }
    return { width: W, height: H };
  }

  // Layout 9: Two-Column Editorial Magazine Spread
  if (layout === "multi_column_editorial") {
    let cy = topY;
    if (page.heading) {
      ctx.font = `700 ${Math.round(16 * dpiScale)}px ${fontStack}`;
      ctx.fillStyle = book.design.accentColor;
      ctx.textAlign = "center";
      ctx.fillText(page.heading, W / 2, cy + 16 * dpiScale);
      cy += Math.round(28 * dpiScale);
    }

    if (img0) {
      const bannerH = Math.round(contentH * 0.34);
      drawFramedImage(ctx, img0, margin, cy, contentW, bannerH, {
        radius: 8 * dpiScale,
        fit: imgMeta0?.fit ?? "cover",
        focalPoint: imgMeta0?.focalPoint ?? "center",
        scale: imgMeta0?.scale ?? 1,
        borderColor: book.design.accentColor,
        borderWidth: 1.2 * dpiScale,
      });
      cy += bannerH + Math.round(8 * dpiScale);
      if (imgMeta0?.caption) {
        cy = drawCaptionBelow(ctx, imgMeta0.caption, margin, cy, contentW, {
          fontPx: captionPx,
          fontStack,
          textColor: book.design.textColor,
          isRtl,
        });
      }
      cy += Math.round(10 * dpiScale);
    }

    const colGap = Math.round(20 * dpiScale);
    const colW = Math.round((contentW - colGap) / 2);
    const colFontPx = Math.round(bodyPx * 0.92);
    const colLineH = Math.round(colFontPx * 1.56);

    ctx.save();
    ctx.font = `400 ${colFontPx}px ${fontStack}`;
    const allLines = buildStyledLines(ctx, paras, colW);
    const halfIdx = Math.ceil(allLines.length / 2);
    const firstColLines = allLines.slice(0, halfIdx);
    const secondColLines = allLines.slice(halfIdx);

    // Subtle vertical divider between columns
    ctx.strokeStyle = book.design.accentColor;
    ctx.globalAlpha = 0.2;
    ctx.lineWidth = 0.9 * dpiScale;
    ctx.beginPath();
    ctx.moveTo(margin + colW + colGap / 2, cy);
    ctx.lineTo(margin + colW + colGap / 2, bottomY - 6 * dpiScale);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // For RTL, first column starts on the right; for LTR, first column starts on the left
    const firstColX = isRtl ? margin + colW + colGap : margin;
    const secondColX = isRtl ? margin : margin + colW + colGap;

    const renderColumn = (lines: StyledLine[], colX: number) => {
      ctx.fillStyle = book.design.textColor;
      ctx.direction = isRtl ? "rtl" : "ltr";
      ctx.textAlign = isRtl ? "right" : "left";
      const ax = isRtl ? colX + colW : colX;
      let y = cy + colFontPx;
      const pGap = Math.round(colLineH * 0.36);
      for (const ln of lines) {
        if (y > bottomY) break;
        ctx.fillText(ln.text, ax, y);
        y += colLineH + (ln.isParagraphEnd ? pGap : 0);
      }
    };

    renderColumn(firstColLines, firstColX);
    renderColumn(secondColLines, secondColX);
    ctx.restore();
    return { width: W, height: H };
  }

  // Layout 10: Pure Literary Text Page (`text_only`)
  let textStartY = topY + Math.round(8 * dpiScale);
  if (page.heading) {
    ctx.font = `700 ${Math.round(17 * dpiScale)}px ${fontStack}`;
    ctx.fillStyle = book.design.accentColor;
    ctx.textAlign = "center";
    ctx.fillText(page.heading, W / 2, textStartY + 14 * dpiScale);
    ctx.fillRect(W * 0.43, textStartY + 24 * dpiScale, W * 0.14, 1.5 * dpiScale);
    textStartY += Math.round(42 * dpiScale);
  }
  drawProseBlock(
    ctx,
    paras,
    { x: margin, y: textStartY, w: contentW, h: bottomY - textStartY },
    {
      fontPx: bodyPx,
      lineHeight: lineH,
      fontStack,
      textColor: book.design.textColor,
      accentColor: book.design.accentColor,
      isRtl,
      align: page.alignment ?? "start",
    },
  );

  return { width: W, height: H };
}

/**
 * Convenience helper for Live Page Preview (Single & Spread View) so preview
 * renders the exact Canvas output exported to PDF.
 */
export async function renderEditorialPageToDataUrl(
  book: BookDraftInput,
  resolved: ResolvedEditorialPage,
  opts: {
    dpiScale?: number;
    idToken?: string | null;
    blobCache?: Map<string, string>;
    imgCache?: BookImageCache;
  } = {},
): Promise<string> {
  const canvas = document.createElement("canvas");
  const localCache = opts.blobCache ?? new Map<string, string>();
  await renderEditorialPageToCanvas(
    canvas,
    book,
    resolved,
    opts.dpiScale ?? 1.15,
    opts.idToken ?? null,
    localCache,
    opts.imgCache,
  );
  return canvas.toDataURL("image/jpeg", 0.9);
}

/* ==================== PARITY CHECK & BINARY MULTI-PAGE PDF PACKAGING ==================== */

export type BookExportParityReport = {
  ok: boolean;
  totalPages: number;
  numberedPages: number;
  tocCount: number;
  missingChapterRefs: number;
  emptyEditorialPages: number;
};

/**
 * Verifies 1:1 structural parity between Live Page Preview and PDF Export:
 * page count, chapter TOC mappings, and absence of unintended blank pages.
 */
export function verifyBookExportParity(
  book: BookDraftInput,
): BookExportParityReport {
  const resolved = resolveEditorialBookPages(book);
  const numberedPages = resolved.filter((r) => r.pageNumber !== null).length;
  const tocEntries = resolved[0]?.tocEntries ?? [];
  const validPageNums = new Set(
    resolved
      .map((r) => r.pageNumber)
      .filter((n): n is number => n !== null),
  );
  const missingChapterRefs = tocEntries.filter(
    (e) => !validPageNums.has(e.startPage),
  ).length;
  const emptyEditorialPages = resolved.filter(
    (r) =>
      r.page.kind === "editorial" &&
      !r.page.body.trim() &&
      !(r.page.quote || "").trim() &&
      !(r.page.heading || "").trim() &&
      r.page.images.length === 0,
  ).length;

  return {
    ok: resolved.length > 0 && missingChapterRefs === 0 && emptyEditorialPages === 0,
    totalPages: resolved.length,
    numberedPages,
    tocCount: tocEntries.length,
    missingChapterRefs,
    emptyEditorialPages,
  };
}

/**
 * Encodes any Unicode string (Arabic, Latin, CJK, etc.) into a standard PDF
 * UTF-16BE hex string (<FEFF...>) so PDF readers display book titles and author
 * names accurately without '?' replacement characters.
 */
export function encodePdfUnicodeString(input: string): string {
  const text = String(input || "").slice(0, 240);
  let hex = "FEFF";
  for (let i = 0; i < text.length; i += 1) {
    hex += text.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0");
  }
  return `<${hex}>`;
}

export function buildMultiPagePdfBinary(
  pages: Array<{
    jpegBytes: Uint8Array;
    pixelW: number;
    pixelH: number;
    widthPt: number;
    heightPt: number;
  }>,
  title: string,
  author: string,
): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLen = 0;

  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    byteLen += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLen += b.length;
  };

  pushStr("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");

  const n = pages.length;
  const pageObjIds: number[] = [];
  for (let i = 0; i < n; i += 1) pageObjIds.push(6 + i * 3);

  const startObj = (id: number) => {
    offsets[id] = byteLen;
    pushStr(`${id} 0 obj\n`);
  };

  startObj(1);
  pushStr("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  startObj(2);
  pushStr(
    `<< /Type /Pages /Count ${n} /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] >>\nendobj\n`,
  );

  startObj(3);
  pushStr(
    `<< /Title ${encodePdfUnicodeString(title || "YFactory Book")} /Author ${encodePdfUnicodeString(author || "YFactory Author")} /Producer (YFactory Editorial PDF Engine 2.0) >>\nendobj\n`,
  );

  for (let i = 0; i < n; i += 1) {
    const p = pages[i]!;
    const imgId = 4 + i * 3;
    const contentId = 5 + i * 3;
    const pageId = 6 + i * 3;

    startObj(imgId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${p.pixelW} /Height ${p.pixelH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`,
    );
    pushBytes(p.jpegBytes);
    pushStr("\nendstream\nendobj\n");

    const drawCmd = `q\n${p.widthPt} 0 0 ${p.heightPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const drawBytes = enc.encode(drawCmd);
    startObj(contentId);
    pushStr(`<< /Length ${drawBytes.length} >>\nstream\n`);
    pushBytes(drawBytes);
    pushStr("endstream\nendobj\n");

    startObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.widthPt} ${p.heightPt}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
  }

  const totalObjs = 3 + n * 3;
  const xrefPos = byteLen;
  pushStr(`xref\n0 ${totalObjs + 1}\n`);
  pushStr("0000000000 65535 f \n");
  for (let id = 1; id <= totalObjs; id += 1) {
    pushStr(`${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`,
  );

  return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}

export async function exportDirectBookPdf(
  book: BookDraftInput,
  idToken: string | null,
  onProgress?: (current: number, total: number) => void,
): Promise<{ pageCount: number; sizeBytes: number; fileName: string }> {
  await ensureBookFontLoaded(book.design.fontFamily);
  const resolvedPages = resolveEditorialBookPages(book);
  const sizeSpec = PAGE_SIZE_SPECS[book.design.pageSize];

  const dpiScale =
    resolvedPages.length > 65
      ? 1.5
      : resolvedPages.length > 35
        ? 1.8
        : book.design.highQualityImages
          ? 2.25
          : 1.65;
  const jpegQuality =
    resolvedPages.length > 65
      ? 0.8
      : book.design.highQualityImages
        ? 0.92
        : 0.84;

  const blobCache = new Map<string, string>();
  const imgCache: BookImageCache = new Map();
  const canvas = document.createElement("canvas");
  const rendered: Array<{
    jpegBytes: Uint8Array;
    pixelW: number;
    pixelH: number;
    widthPt: number;
    heightPt: number;
  }> = [];

  try {
    for (let i = 0; i < resolvedPages.length; i += 1) {
      onProgress?.(i + 1, resolvedPages.length);
      const { width, height } = await renderEditorialPageToCanvas(
        canvas,
        book,
        resolvedPages[i]!,
        dpiScale,
        idToken,
        blobCache,
        imgCache,
      );
      const jpegBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("JPEG encode failed"))),
          "image/jpeg",
          jpegQuality,
        );
      });
      const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
      rendered.push({
        jpegBytes,
        pixelW: width,
        pixelH: height,
        widthPt: sizeSpec.widthPt,
        heightPt: sizeSpec.heightPt,
      });
    }
  } finally {
    blobCache.forEach((url) => URL.revokeObjectURL(url));
  }

  const pdfBlob = buildMultiPagePdfBinary(rendered, book.title, book.authorName);
  const { buildUniqueExportFilename, openYFactoryExportSheet } = await import(
    "./yfactoryExportBus"
  );
  const safeSlug =
    book.title
      .trim()
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "yfactory-book";
  const fileName = buildUniqueExportFilename(safeSlug, "pdf");

  openYFactoryExportSheet({
    title: book.title || "YFactory Book",
    baseFilename: safeSlug,
    extension: "pdf",
    formatBadge: "PDF",
    mimeType: "application/pdf",
    prepare: () => ({
      blob: pdfBlob,
      filename: fileName,
      mimeType: "application/pdf",
      summaryMeta: {
        pageCount: resolvedPages.length,
        detailLines: [
          book.title ? `Title: ${book.title}` : "YFactory Book",
          ...(book.authorName ? [`Author: ${book.authorName}`] : []),
          `Pages: ${resolvedPages.length}`,
        ],
      },
    }),
  });

  return {
    pageCount: resolvedPages.length,
    sizeBytes: pdfBlob.size,
    fileName,
  };
}

/* ==================== PRINT / VECTOR HTML-TO-PDF MATCHING ALL 10 LAYOUTS ==================== */

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderParagraphsHtml(text: string): string {
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join("");
}

function renderImageHtml(img: BookChapterImage, extraClass = ""): string {
  const fit = img.fit === "contain" ? "contain" : "cover";
  const pos = img.focalPoint || "center";
  const scale = typeof img.scale === "number" ? Math.round(img.scale * 100) : 100;
  return `<figure class="art-frame ${extraClass}" style="width:${scale}%;">
    <img src="${escapeHtml(img.url)}" style="object-fit:${fit};object-position:${pos};" />
    ${img.caption ? `<figcaption>${escapeHtml(img.caption)}</figcaption>` : ""}
  </figure>`;
}

export function openPrintFriendlyBookPdf(book: BookDraftInput): number {
  const resolvedPages = resolveEditorialBookPages(book);
  const sizeSpec = PAGE_SIZE_SPECS[book.design.pageSize];
  const preset = getTemplatePreset(book.design.template);
  const isRtl = book.design.direction === "rtl";
  const marginMm =
    book.design.marginPreset === "narrow"
      ? 14
      : book.design.marginPreset === "wide"
        ? 24
        : 18;
  const bodyPt =
    book.design.fontSize === "small"
      ? 10.6
      : book.design.fontSize === "large"
        ? 13.8
        : 12;
  const fontLink = GOOGLE_FONT_URLS[book.design.fontFamily]
    ? `<link rel="stylesheet" href="${GOOGLE_FONT_URLS[book.design.fontFamily]}" />`
    : "";

  const pagesHtml = resolvedPages
    .map((item) => {
      const { page, pageNumber, tocEntries } = item;
      const footer =
        book.design.showPageNumbers && pageNumber !== null
          ? `<footer class="pg-num">${pageNumber}</footer>`
          : "";
      const header =
        book.design.showRunningHeader &&
        page.kind === "editorial" &&
        page.layout !== "chapter_opener" &&
        page.layout !== "full_bleed_image"
          ? `<header class="run-hdr">${escapeHtml(page.chapterTitle ? `${book.title} · ${page.chapterTitle}` : book.title)}</header>`
          : "";

      if (page.kind === "cover") {
        return `<section class="page cover">
          ${book.coverImageUrl ? `<img class="cover-img" src="${escapeHtml(book.coverImageUrl)}" />` : ""}
          <div class="cover-overlay">
            <h1>${escapeHtml(book.title)}</h1>
            ${book.subtitle ? `<p class="sub">${escapeHtml(book.subtitle)}</p>` : ""}
            <div class="rule"></div>
            <p class="author">${escapeHtml(book.authorName || "YFactory Author")}</p>
            <small>YFactory Publishing Studio</small>
          </div>
        </section>`;
      }

      if (page.kind === "title_page") {
        return `<section class="page title-page">
          <div class="rule"></div>
          <h1>${escapeHtml(book.title)}</h1>
          ${book.subtitle ? `<p class="sub">${escapeHtml(book.subtitle)}</p>` : ""}
          <div class="rule"></div>
          <p class="author">${escapeHtml(book.authorName || "YFactory Author")}</p>
          <small>YFactory Publishing Studio</small>
        </section>`;
      }

      if (page.kind === "copyright") {
        return `<section class="page copyright-page">
          <h3>${escapeHtml(book.title)}</h3>
          <p class="accent">${escapeHtml(book.authorName || "YFactory Author")}</p>
          <p>${escapeHtml(book.copyrightText)}</p>
          <p class="muted">${escapeHtml(book.rightsNotice)}</p>
        </section>`;
      }

      if (page.kind === "toc") {
        return `<section class="page toc-page">
          ${header}
          <h2>${escapeHtml(page.heading || (isRtl ? "فهرس المحتويات" : "Table of Contents"))}</h2>
          <div class="toc-list">
            ${tocEntries
              .map(
                (e) =>
                  `<div class="toc-row"><span>${e.chapterNumber}. ${escapeHtml(e.title)}</span><span class="accent">${e.startPage}</span></div>`,
              )
              .join("")}
          </div>
          ${footer}
        </section>`;
      }

      if (page.kind === "intro") {
        return `<section class="page intro-page">
          ${header}
          <h2>${escapeHtml(page.heading || book.introTitle)}</h2>
          <div class="prose">${renderParagraphsHtml(page.body)}</div>
          ${footer}
        </section>`;
      }

      if (page.kind === "back_cover") {
        return `<section class="page back-cover">
          <h2>${escapeHtml(page.heading || book.backCoverTitle || (isRtl ? "عن هذا الكتاب" : "About This Book"))}</h2>
          <div class="rule"></div>
          <div class="prose center">${renderParagraphsHtml(page.body || book.backCoverText || book.subtitle)}</div>
          <p class="author">${escapeHtml(book.title)} · ${escapeHtml(book.authorName || "YFactory Author")}</p>
        </section>`;
      }

      // Editorial layouts (all 10)
      const img0 = page.images[0];
      let inner = "";
      if (page.layout === "full_bleed_image" && img0) {
        inner = `<div class="lay-full">${renderImageHtml(img0, "is-full")}</div>`;
      } else if (page.layout === "chapter_opener") {
        const chTag =
          typeof page.chapterIndex === "number"
            ? isRtl
              ? `الفصل ${page.chapterIndex + 1}`
              : `CHAPTER ${page.chapterIndex + 1}`
            : "";
        inner = `<div class="lay-opener">
          ${chTag ? `<div class="ch-tag">${escapeHtml(chTag)}</div>` : ""}
          <h2>${escapeHtml(page.heading || page.chapterTitle || "")}</h2>
          ${page.subheading ? `<p class="sub-line">${escapeHtml(page.subheading)}</p>` : ""}
          <div class="rule"></div>
          ${img0 ? renderImageHtml(img0, "is-banner") : ""}
          <div class="prose">${renderParagraphsHtml(page.body)}</div>
        </div>`;
      } else if (page.layout === "quote_callout") {
        inner = `<div class="lay-quote">
          ${img0 ? renderImageHtml(img0, "is-compact") : ""}
          <div class="q-mark">“</div>
          <blockquote>${escapeHtml(page.quote || page.body)}</blockquote>
          <div class="rule"></div>
          ${page.chapterTitle ? `<div class="accent">${escapeHtml(page.chapterTitle)}</div>` : ""}
        </div>`;
      } else if (
        page.layout === "image_right_text_left" ||
        page.layout === "image_left_text_right"
      ) {
        const imgHtml = img0 ? renderImageHtml(img0, "is-split") : "";
        const txtHtml = `<div class="prose">${page.heading ? `<h3>${escapeHtml(page.heading)}</h3>` : ""}${renderParagraphsHtml(page.body)}</div>`;
        inner = `<div class="lay-split" dir="ltr">
          ${page.layout === "image_left_text_right" ? `${imgHtml}<div dir="${isRtl ? "rtl" : "ltr"}">${txtHtml}</div>` : `<div dir="${isRtl ? "rtl" : "ltr"}">${txtHtml}</div>${imgHtml}`}
        </div>`;
      } else if (page.layout === "text_top_image_bottom") {
        inner = `<div class="lay-stack">
          <div class="prose">${page.heading ? `<h3>${escapeHtml(page.heading)}</h3>` : ""}${renderParagraphsHtml(page.body)}</div>
          ${img0 ? renderImageHtml(img0, "is-banner") : ""}
        </div>`;
      } else if (page.layout === "hero_plus_gallery") {
        const secondary = page.images.slice(1, 3);
        inner = `<div class="lay-gallery">
          ${img0 ? renderImageHtml(img0, "is-banner") : ""}
          ${secondary.length > 0 ? `<div class="sub-grid">${secondary.map((im) => renderImageHtml(im, "is-sub")).join("")}</div>` : ""}
          <div class="prose">${renderParagraphsHtml(page.body)}</div>
        </div>`;
      } else if (page.layout === "multi_column_editorial") {
        inner = `<div class="lay-multi">
          ${page.heading ? `<h3>${escapeHtml(page.heading)}</h3>` : ""}
          ${img0 ? renderImageHtml(img0, "is-banner") : ""}
          <div class="prose two-col">${renderParagraphsHtml(page.body)}</div>
        </div>`;
      } else if (page.layout === "text_only") {
        inner = `<div class="lay-text">
          ${page.heading ? `<h3>${escapeHtml(page.heading)}</h3>` : ""}
          <div class="prose">${renderParagraphsHtml(page.body)}</div>
        </div>`;
      } else {
        inner = `<div class="lay-stack">
          ${page.heading ? `<h3>${escapeHtml(page.heading)}</h3>` : ""}
          ${img0 ? renderImageHtml(img0, "is-banner") : ""}
          <div class="prose">${renderParagraphsHtml(page.body)}</div>
        </div>`;
      }

      return `<section class="page editorial">${header}${inner}${footer}</section>`;
    })
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="${escapeHtml(book.bookLanguage || (isRtl ? "ar" : "en"))}" dir="${isRtl ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(book.title)}</title>
${fontLink}
<style>
  @page { size: ${sizeSpec.cssSize}; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #141418; font-family: ${fontStackForBook(book.design.fontFamily)}; color: ${book.design.textColor}; }
  .page { width: ${sizeSpec.cssSize.split(" ")[0]}; height: ${sizeSpec.cssSize.split(" ")[1]}; margin: 12px auto; padding: ${marginMm}mm; background: ${book.design.paperColor}; position: relative; overflow: hidden; page-break-after: always; display: flex; flex-direction: column; }
  .cover, .back-cover { background: ${preset.coverBg}; color: ${preset.coverText}; text-align: center; justify-content: center; align-items: center; }
  .cover-img { max-width: 82%; max-height: 50%; object-fit: cover; border-radius: 10px; border: 2px solid ${book.design.accentColor}; margin-bottom: 18px; }
  .title-page { text-align: center; justify-content: center; align-items: center; }
  .copyright-page { justify-content: flex-end; font-size: 9.5pt; line-height: 1.6; }
  .rule { width: 90px; height: 2px; background: ${book.design.accentColor}; margin: 12px auto; }
  .accent { color: ${book.design.accentColor}; font-weight: 700; }
  .run-hdr { font-size: 8.5pt; opacity: 0.52; text-align: center; margin-bottom: 10px; }
  .pg-num { margin-top: auto; text-align: center; font-size: 9.5pt; font-weight: 700; opacity: 0.72; padding-top: 8px; }
  h1 { font-size: 24pt; margin: 0 0 8px; }
  h2 { font-size: 18pt; color: ${book.design.accentColor}; text-align: center; margin: 0 0 10px; }
  h3 { font-size: 13pt; color: ${book.design.accentColor}; margin: 0 0 8px; }
  .prose { font-size: ${bodyPt}pt; line-height: 1.65; }
  .prose p { margin: 0 0 9px; text-align: justify; }
  .prose.center p { text-align: center; }
  .prose.two-col { column-count: 2; column-gap: 18px; }
  .toc-row { display: flex; justify-content: space-between; border-bottom: 1px dashed ${book.design.accentColor}44; padding: 6px 0; font-size: 11pt; }
  .art-frame { margin: 0 auto 10px; text-align: center; }
  .art-frame img { width: 100%; border-radius: 8px; border: 1.2px solid ${book.design.accentColor}; display: block; }
  .art-frame.is-banner img { max-height: 36vh; }
  .art-frame.is-full img { max-height: 78vh; }
  .art-frame.is-split img { height: 55vh; }
  .art-frame.is-sub img { height: 18vh; }
  .art-frame.is-compact img { max-height: 26vh; }
  .art-frame figcaption { font-size: 8.8pt; font-style: italic; opacity: 0.72; margin-top: 4px; }
  .lay-split { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
  .sub-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 8px; }
  .lay-quote { text-align: center; margin: auto 0; }
  .q-mark { font-size: 46pt; color: ${book.design.accentColor}; opacity: 0.35; line-height: 0.7; }
  blockquote { font-size: 16pt; font-style: italic; font-weight: 700; margin: 8px 18px 14px; line-height: 1.5; }
  .ch-tag { text-align: center; font-size: 9.5pt; letter-spacing: 0.14em; color: ${book.design.accentColor}; font-weight: 700; margin-bottom: 4px; }
  .sub-line { text-align: center; font-style: italic; opacity: 0.72; margin: 0 0 8px; }
  @media print { body { background: none; } .page { margin: 0; } }
</style>
</head>
<body>${pagesHtml}</body>
</html>`;

  const win = window.open("", "_blank");
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.setTimeout(() => {
      win.focus();
      win.print();
    }, 650);
  }
  return resolvedPages.length;
}