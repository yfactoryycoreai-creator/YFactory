import {
  isCanonicalAssetRef,
  resolveAssetToDrawable,
  type AssetResolveContext,
  type AssetUrlScope,
} from "../agent/assetBridge";
import { compileProceduralScript, type CompiledProceduralScript } from "./sandbox";
import {
  getCodeVideoTotalDuration,
  type CodeVideoBackground,
  type CodeVideoBadgeLayer,
  type CodeVideoChartLayer,
  type CodeVideoCodeCardLayer,
  type CodeVideoDividerLayer,
  type CodeVideoImageLayer,
  type CodeVideoKenBurns,
  type CodeVideoLayer,
  type CodeVideoMediaAsset,
  type CodeVideoPalette,
  type CodeVideoProgressBarLayer,
  type CodeVideoScene,
  type CodeVideoShapeLayer,
  type CodeVideoSpec,
  type CodeVideoSubtitleLayer,
  type CodeVideoTextLayer,
} from "./types";

export type LoadedMediaDrawable = HTMLImageElement | ImageBitmap;
export type LoadedMediaMap = Map<string, LoadedMediaDrawable>;

export type CodeVideoRenderOptions = {
  width: number;
  height: number;
  mediaMap?: LoadedMediaMap;
  scriptCache?: Map<string, CompiledProceduralScript>;
};

const RTL_REGEX = /[\u0591-\u07FF\u200F\u202B\u202E\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const FONT_STACK =
  '"Cairo", "Noto Sans Arabic", "Tajawal", "Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const MONO_STACK =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

export function hasRtlText(text: string): boolean {
  return RTL_REGEX.test(text);
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const p = clamp01(t);
  return 1 - Math.pow(1 - p, 3);
}

function easeOutBack(t: number): number {
  const p = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
}

function easeInOutCubic(t: number): number {
  const p = clamp01(t);
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function isSafeImageSrc(url: string): boolean {
  const trimmed = url.trim();
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return true;
  if (/^blob:/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function resolveMediaAssetUrl(
  src: string,
  assets: CodeVideoMediaAsset[],
): string | null {
  const trimmed = src.trim();
  if (!trimmed) return null;

  // Direct ID match
  const exact = assets.find((a) => a.id === trimmed);
  if (exact) return exact.url;

  // Indexed references: image:0, attachment:0, generated:0, story:0
  const refMatch = /^(image|img|attachment|generated|story):(\d+)$/i.exec(trimmed);
  if (refMatch) {
    const kind = refMatch[1]!.toLowerCase();
    const index = Number(refMatch[2]);
    const pool =
      kind === "image" || kind === "img"
        ? assets
        : assets.filter((a) => a.source === kind);
    const hit = pool[index] ?? assets[index];
    if (hit) return hit.url;
  }

  // Fallback for safe absolute/data URLs
  if (isSafeImageSrc(trimmed)) return trimmed;
  return null;
}

export function collectSpecImageRefs(spec: CodeVideoSpec): string[] {
  const refs = new Set<string>();
  if (spec.background.type === "image") {
    const ref = spec.background.assetRef || spec.background.src;
    if (ref) refs.add(ref);
  }
  for (const scene of spec.scenes) {
    if (scene.backgroundOverride?.type === "image") {
      const ref = scene.backgroundOverride.assetRef || scene.backgroundOverride.src;
      if (ref) refs.add(ref);
    }
    for (const layer of scene.layers) {
      if (layer.type === "image") {
        const ref = layer.assetRef || layer.src;
        if (ref) refs.add(ref);
      }
    }
  }
  return Array.from(refs);
}

function loadImageElement(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (!url.startsWith("data:") && !url.startsWith("blob:")) {
      img.crossOrigin = "anonymous";
    }
    const timer =
      typeof setTimeout === "function" ? setTimeout(() => resolve(null), 8000) : null;
    img.onload = () => {
      if (timer !== null) clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      if (timer !== null) clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export type PreloadCodeVideoMediaOptions = {
  assetContext?: AssetResolveContext;
  urlScope?: AssetUrlScope;
  maxDimension?: number;
};

export async function preloadCodeVideoMedia(
  spec: CodeVideoSpec,
  assets: CodeVideoMediaAsset[],
  options: PreloadCodeVideoMediaOptions = {},
): Promise<LoadedMediaMap> {
  const map: LoadedMediaMap = new Map();
  const refs = collectSpecImageRefs(spec);

  const chatAttachments =
    options.assetContext?.chatAttachments ??
    assets
      .filter((a) => a.source === "attachment")
      .map((a) => ({ url: a.url, label: a.label }));

  const mergedContext: AssetResolveContext = {
    ...options.assetContext,
    chatAttachments,
  };

  await Promise.all(
    refs.map(async (ref) => {
      if (isCanonicalAssetRef(ref)) {
        const resolved = await resolveAssetToDrawable(ref, {
          context: mergedContext,
          urlScope: options.urlScope,
          maxDimension: options.maxDimension,
        });
        if (resolved) {
          map.set(ref, resolved.drawable);
          return;
        }
      }

      const url = resolveMediaAssetUrl(ref, assets);
      if (!url) return;
      const img = await loadImageElement(url);
      if (img) {
        map.set(ref, img);
      }
    }),
  );
  return map;
}

function setCanvasDirection(ctx: CanvasRenderingContext2D, rtl: boolean): void {
  if ("direction" in ctx) {
    ctx.direction = rtl ? "rtl" : "ltr";
  }
}

/**
 * Wraps text into lines respecting maxWidth, preserving Arabic cursive words
 * and explicit newlines.
 */
function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [text];
}

function getDrawableDimensions(img: LoadedMediaDrawable): { width: number; height: number } {
  const anyImg = img as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  return {
    width: anyImg.naturalWidth || anyImg.width || 1,
    height: anyImg.naturalHeight || anyImg.height || 1,
  };
}

function drawSubtleVignette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  strength: number,
): void {
  const s = clamp01(strength);
  if (s <= 0) return;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, `rgba(10, 10, 14, ${(s * 0.45).toFixed(3)})`);
  grad.addColorStop(0.45, `rgba(10, 10, 14, ${(s * 0.14).toFixed(3)})`);
  grad.addColorStop(1, `rgba(10, 10, 14, ${(s * 0.82).toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
}

function drawImageWithKenBurns(
  ctx: CanvasRenderingContext2D,
  img: LoadedMediaDrawable,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  fit: "cover" | "contain",
  kenBurns: CodeVideoKenBurns,
  progress: number,
): void {
  const { width: iw, height: ih } = getDrawableDimensions(img);
  const imgRatio = iw / ih;
  const boxRatio = dw / dh;

  let drawW = dw;
  let drawH = dh;
  if (fit === "cover") {
    if (imgRatio > boxRatio) {
      drawH = dh;
      drawW = dh * imgRatio;
    } else {
      drawW = dw;
      drawH = dw / imgRatio;
    }
  } else {
    if (imgRatio > boxRatio) {
      drawW = dw;
      drawH = dw / imgRatio;
    } else {
      drawH = dh;
      drawW = dh * imgRatio;
    }
  }

  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  const p = clamp01(progress);

  switch (kenBurns) {
    case "zoom-in":
      scale = 1 + 0.12 * p;
      break;
    case "zoom-out":
      scale = 1.12 - 0.12 * p;
      break;
    case "pan-left":
      scale = 1.1;
      offsetX = (0.04 - 0.08 * p) * dw;
      break;
    case "pan-right":
      scale = 1.1;
      offsetX = (-0.04 + 0.08 * p) * dw;
      break;
    case "none":
    default:
      break;
  }

  const finalW = drawW * scale;
  const finalH = drawH * scale;
  const drawX = dx + (dw - finalW) / 2 + offsetX;
  const drawY = dy + (dh - finalH) / 2 + offsetY;
  ctx.drawImage(img, drawX, drawY, finalW, finalH);
}

function renderBackground(
  ctx: CanvasRenderingContext2D,
  bg: CodeVideoBackground,
  width: number,
  height: number,
  globalTime: number,
  sceneProgress: number,
  palette: CodeVideoPalette,
  mediaMap?: LoadedMediaMap,
): void {
  if (bg.type === "solid") {
    ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (bg.type === "image") {
    const fallbackGrad = ctx.createLinearGradient(0, 0, width, height);
    fallbackGrad.addColorStop(0, palette.background);
    fallbackGrad.addColorStop(1, palette.surface);
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(0, 0, width, height);

    const lookupKey = bg.assetRef || bg.src;
    const img = mediaMap?.get(lookupKey) ?? mediaMap?.get(bg.src);
    if (img) {
      ctx.save();
      drawImageWithKenBurns(
        ctx,
        img,
        0,
        0,
        width,
        height,
        "cover",
        bg.kenBurns ?? "zoom-in",
        sceneProgress,
      );
      ctx.restore();
    }
    const dim = bg.dim ?? 0.42;
    if (dim > 0) {
      ctx.fillStyle = `rgba(12, 12, 16, ${clamp01(dim)})`;
      ctx.fillRect(0, 0, width, height);
    }
    const vignetteStrength =
      typeof bg.vignette === "number"
        ? bg.vignette
        : bg.vignette === false
          ? 0
          : 0.55;
    if (vignetteStrength > 0) {
      drawSubtleVignette(ctx, 0, 0, width, height, vignetteStrength);
    }
    return;
  }

  if (bg.type === "grid") {
    ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, width, height);
    const spacing = Math.max(36, Math.round(Math.min(width, height) / 14));
    const shift = bg.animate !== false ? (globalTime * 18) % spacing : 0;
    ctx.save();
    ctx.strokeStyle = bg.gridColor ?? "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = shift - spacing; x < width + spacing; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = shift - spacing; y < height + spacing; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    // Subtle accent glow
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.28,
      spacing * 0.5,
      width * 0.5,
      height * 0.28,
      Math.max(width, height) * 0.65,
    );
    grad.addColorStop(0, "rgba(240, 178, 74, 0.12)");
    grad.addColorStop(1, "rgba(240, 178, 74, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    return;
  }

  if (bg.type === "particles") {
    ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, width, height);
    const count = bg.count ?? 28;
    const pColor = bg.particleColor ?? palette.primary;
    ctx.save();
    for (let i = 0; i < count; i += 1) {
      const seed = (i + 1) * 9301 + 49297;
      const rx = ((seed % 1000) / 1000) * width;
      const baseY = (((seed * 7) % 1000) / 1000) * height;
      const speed = 14 + (i % 5) * 8;
      const y = (baseY - globalTime * speed + height * 10) % height;
      const x = rx + Math.sin(globalTime * 0.9 + i) * 16;
      const radius = 1.6 + (i % 4) * 1.4;
      ctx.globalAlpha = 0.14 + (i % 5) * 0.08;
      ctx.fillStyle = pColor;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Animated multi-stop gradient
  const baseAngle = ((bg.angle ?? 145) + (bg.animate !== false ? Math.sin(globalTime * 0.45) * 14 : 0)) * (Math.PI / 180);
  const cx = width / 2;
  const cy = height / 2;
  const diag = Math.hypot(width, height) / 2;
  const x0 = cx - Math.cos(baseAngle) * diag;
  const y0 = cy - Math.sin(baseAngle) * diag;
  const x1 = cx + Math.cos(baseAngle) * diag;
  const y1 = cy + Math.sin(baseAngle) * diag;

  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  const stops = bg.colors.length >= 2 ? bg.colors : [palette.background, "#1d1d22"];
  stops.forEach((c, idx) => {
    grad.addColorStop(idx / Math.max(1, stops.length - 1), c);
  });
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

function renderTextLayer(
  ctx: CanvasRenderingContext2D,
  layer: CodeVideoTextLayer,
  width: number,
  height: number,
  scale: number,
  sceneTime: number,
  palette: CodeVideoPalette,
): void {
  const delay = layer.delaySec ?? 0;
  const localT = sceneTime - delay;
  if (localT < 0) return;

  const animDuration = layer.durationSec ?? 0.55;
  const p = clamp01(localT / animDuration);
  const eased = easeOutCubic(p);

  const fontSize = Math.round((layer.fontSize ?? 44) * scale);
  const weight = layer.fontWeight ?? 700;
  const lineHeight = fontSize * (layer.lineHeight ?? 1.32);
  const rtl = hasRtlText(layer.text);

  ctx.save();
  ctx.font = `${weight} ${fontSize}px ${FONT_STACK}`;
  setCanvasDirection(ctx, rtl);

  const maxW = Math.max(120, Math.min(width - 48 * scale, (layer.maxWidth ?? 0.84) * width));
  let visibleText = layer.text;

  if (layer.animation === "typewriter") {
    // Reveal by whole words for Arabic so cursive shaping stays crisp, or chars for LTR
    if (rtl) {
      const words = layer.text.split(/(\s+)/);
      const count = Math.max(1, Math.ceil(words.length * clamp01(localT / Math.max(0.6, animDuration * 2.2))));
      visibleText = words.slice(0, count).join("");
    } else {
      const chars = Array.from(layer.text);
      const count = Math.max(1, Math.ceil(chars.length * clamp01(localT / Math.max(0.6, animDuration * 2.2))));
      visibleText = chars.slice(0, count).join("");
    }
  }

  const lines = wrapCanvasText(ctx, visibleText, maxW);
  const anchorX = (layer.x ?? 0.5) * width;
  const anchorY = (layer.y ?? 0.5) * height;

  const resolvedAlign: CanvasTextAlign =
    layer.align === "left" || layer.align === "center" || layer.align === "right"
      ? layer.align
      : Math.abs((layer.x ?? 0.5) - 0.5) < 0.08
        ? "center"
        : rtl
          ? "right"
          : "left";

  ctx.textAlign = resolvedAlign;
  ctx.textBaseline = "middle";

  let translateY = 0;
  let translateX = 0;
  let scaleFactor = 1;
  let alpha = 1;

  switch (layer.animation ?? "fade-up") {
    case "fade-up":
      translateY = (1 - eased) * 28 * scale;
      alpha = eased;
      break;
    case "scale-pop":
      scaleFactor = 0.78 + 0.22 * easeOutBack(p);
      alpha = clamp01(p * 1.4);
      break;
    case "slide-in":
      translateX = (1 - eased) * (rtl ? 48 : -48) * scale;
      alpha = eased;
      break;
    case "highlight-box":
      alpha = clamp01(p * 1.5);
      break;
    case "typewriter":
    case "none":
    default:
      break;
  }

  ctx.globalAlpha = alpha;
  ctx.translate(anchorX + translateX, anchorY + translateY);
  ctx.scale(scaleFactor, scaleFactor);

  const totalH = lines.length * lineHeight;
  const startY = -totalH / 2 + lineHeight / 2;

  // Optional pill background
  if (layer.pill) {
    const pillCfg = typeof layer.pill === "object" ? layer.pill : {};
    const maxLineW = Math.min(
      maxW,
      Math.max(...lines.map((l) => ctx.measureText(l).width), 40 * scale),
    );
    const padX = 22 * scale;
    const padY = 12 * scale;
    const boxW = maxLineW + padX * 2;
    const boxH = totalH + padY * 2;
    const boxX =
      resolvedAlign === "center"
        ? -boxW / 2
        : resolvedAlign === "right"
          ? -boxW + padX
          : -padX;
    const boxY = -boxH / 2;

    drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, (pillCfg.radius ?? 18) * scale);
    ctx.fillStyle = pillCfg.bg ?? "rgba(240, 178, 74, 0.16)";
    ctx.fill();
    if (pillCfg.borderColor ?? "rgba(240, 178, 74, 0.36)") {
      ctx.strokeStyle = pillCfg.borderColor ?? "rgba(240, 178, 74, 0.36)";
      ctx.lineWidth = Math.max(1.5, 1.5 * scale);
      ctx.stroke();
    }
  }

  // Optional highlight-box sweep behind each line
  if (layer.animation === "highlight-box") {
    const hlColor = layer.highlightColor ?? "rgba(240, 178, 74, 0.28)";
    const sweep = easeOutCubic(clamp01((localT - 0.08) / 0.45));
    lines.forEach((line, idx) => {
      const lw = ctx.measureText(line).width;
      const ly = startY + idx * lineHeight;
      const bw = (lw + 18 * scale) * sweep;
      const bh = fontSize * 1.15;
      const bx =
        resolvedAlign === "center"
          ? -lw / 2 - 9 * scale
          : resolvedAlign === "right"
            ? -lw - 9 * scale
            : -9 * scale;
      drawRoundedRectPath(ctx, bx, ly - bh / 2, bw, bh, 8 * scale);
      ctx.fillStyle = hlColor;
      ctx.fill();
    });
  }

  const pillColor =
    typeof layer.pill === "object" && layer.pill.color ? layer.pill.color : undefined;
  ctx.fillStyle = layer.color ?? pillColor ?? palette.text;
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 10 * scale;
  ctx.shadowOffsetY = 2 * scale;

  lines.forEach((line, idx) => {
    ctx.fillText(line, 0, startY + idx * lineHeight);
  });

  ctx.restore();
}

function renderImageLayer(
  ctx: CanvasRenderingContext2D,
  layer: CodeVideoImageLayer,
  width: number,
  height: number,
  scale: number,
  sceneTime: number,
  sceneDuration: number,
  palette: CodeVideoPalette,
  mediaMap?: LoadedMediaMap,
): void {
  const delay = layer.delaySec ?? 0;
  const localT = sceneTime - delay;
  if (localT < 0) return;

  const p = clamp01(localT / 0.5);
  const eased = easeOutCubic(p);

  const w = (layer.width ?? 0.82) * width;
  const h = (layer.height ?? 0.44) * height;
  const cx = (layer.x ?? 0.5) * width;
  const cy = (layer.y ?? 0.45) * height;
  const radius = (layer.radius ?? 22) * scale;

  let alpha = 1;
  let offsetY = 0;
  let scaleFactor = 1;
  if (layer.animation === "fade") {
    alpha = eased;
  } else if (layer.animation === "slide-up") {
    alpha = eased;
    offsetY = (1 - eased) * 32 * scale;
  } else if (layer.animation === "scale-pop") {
    alpha = clamp01(p * 1.4);
    scaleFactor = 0.88 + 0.12 * easeOutBack(p);
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy + offsetY);
  ctx.scale(scaleFactor, scaleFactor);

  const dx = -w / 2;
  const dy = -h / 2;

  drawRoundedRectPath(ctx, dx, dy, w, h, radius);
  ctx.save();
  ctx.clip();

  const lookupKey = layer.assetRef || layer.src;
  const img = mediaMap?.get(lookupKey) ?? mediaMap?.get(layer.src);
  if (img) {
    drawImageWithKenBurns(
      ctx,
      img,
      dx,
      dy,
      w,
      h,
      layer.fit ?? "cover",
      layer.kenBurns ?? "zoom-in",
      clamp01(localT / Math.max(1, sceneDuration - delay)),
    );
  } else {
    // Graceful calm matte placeholder frame if a single asset failed or is still loading
    const phGrad = ctx.createLinearGradient(dx, dy, dx + w, dy + h);
    phGrad.addColorStop(0, palette.surface);
    phGrad.addColorStop(1, palette.background);
    ctx.fillStyle = phGrad;
    ctx.fillRect(dx, dy, w, h);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.strokeRect(dx + 8 * scale, dy + 8 * scale, w - 16 * scale, h - 16 * scale);
  }

  if (layer.dim && layer.dim > 0) {
    ctx.fillStyle = `rgba(10, 10, 14, ${clamp01(layer.dim)})`;
    ctx.fillRect(dx, dy, w, h);
  }
  const layerVignette =
    typeof layer.vignette === "number"
      ? layer.vignette
      : layer.vignette === true
        ? 0.55
        : 0;
  if (layerVignette > 0) {
    drawSubtleVignette(ctx, dx, dy, w, h, layerVignette);
  }
  ctx.restore();

  if (layer.borderColor) {
    drawRoundedRectPath(ctx, dx, dy, w, h, radius);
    ctx.strokeStyle = layer.borderColor;
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.stroke();
  }

  ctx.restore();
}

function renderShapeLayer(
  ctx: CanvasRenderingContext2D,
  layer: CodeVideoShapeLayer,
  width: number,
  height: number,
  scale: number,
  sceneTime: number,
  palette: CodeVideoPalette,
): void {
  const delay = layer.delaySec ?? 0;
  const localT = sceneTime - delay;
  if (localT < 0) return;

  const p = clamp01(localT / 0.5);
  const cx = (layer.x ?? 0.5) * width;
  const cy = (layer.y ?? 0.5) * height;
  const w = (layer.width ?? 0.25) * width;
  const h = (layer.height ?? 0.25) * height;

  let alpha = layer.opacity ?? 0.24;
  let scaleFactor = 1;
  let dy = 0;
  let rot = 0;

  switch (layer.animation ?? "fade") {
    case "fade":
      alpha *= easeOutCubic(p);
      break;
    case "scale-pop":
      scaleFactor = easeOutBack(p);
      break;
    case "pulse":
      scaleFactor = 1 + Math.sin(localT * 3.2) * 0.06;
      break;
    case "float":
      dy = Math.sin(localT * 2.2) * 10 * scale;
      break;
    case "spin":
      rot = localT * 0.8;
      break;
    case "none":
    default:
      break;
  }

  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(cx, cy + dy);
  ctx.rotate(rot);
  ctx.scale(scaleFactor, scaleFactor);

  const fill = layer.color ?? palette.primary;
  if (layer.shape === "circle" || layer.shape === "ring") {
    const r = Math.min(w, h) / 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    if (layer.shape === "circle") {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (layer.shape === "ring" || layer.strokeColor) {
      ctx.strokeStyle = layer.strokeColor ?? fill;
      ctx.lineWidth = (layer.strokeWidth ?? 4) * scale;
      ctx.stroke();
    }
  } else {
    const rad = layer.shape === "pill" ? Math.min(w, h) / 2 : (layer.radius ?? 18) * scale;
    drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, rad);
    ctx.fillStyle = fill;
    ctx.fill();
    if (layer.strokeColor) {
      ctx.strokeStyle = layer.strokeColor;
      ctx.lineWidth = (layer.strokeWidth ?? 2) * scale;
      ctx.stroke();
    }
  }

  ctx.restore();
}

function renderBadgeLayer(
  ctx: CanvasRenderingContext2D,
  layer: CodeVideoBadgeLayer,
  width: number,
  height: number,
  scale: number,
  sceneTime: number,
  palette: CodeVideoPalette,
): void {
  const delay = layer.delaySec ?? 0;
  const localT = sceneTime - delay;
  if (localT < 0) return;

  const p = clamp01(localT / 0.45);
  const rtl = hasRtlText(layer.text);
  const fontSize = Math.round(22 * scale);

  ctx.save();
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  setCanvasDirection(ctx, rtl);

  const textW = ctx.measureText(layer.text).width;
  const padX = 20 * scale;
  const padY = 10 * scale;
  const bw = Math.min(width - 40 * scale, textW + padX * 2);
  const bh = fontSize + padY * 2;
  const cx = (layer.x ?? 0.5) * width;
  const cy = (layer.y ?? 0.16) * height;

  let alpha = 1;
  let scaleFactor = 1;
  let offsetY = 0;
  let offsetX = 0;

  if (layer.animation === "scale-pop" || !layer.animation) {
    alpha = clamp01(p * 1.5);
    scaleFactor = 0.8 + 0.2 * easeOutBack(p);
  } else if (layer.animation === "fade-up") {
    alpha = easeOutCubic(p);
    offsetY = (1 - alpha) * 18 * scale;
  } else if (layer.animation === "slide-in") {
    alpha = easeOutCubic(p);
    offsetX = (1 - alpha) * (rtl ? 32 : -32) * scale;
  }

  ctx.globalAlpha = alpha;
  ctx.translate(cx + offsetX, cy + offsetY);
  ctx.scale(scaleFactor, scaleFactor);

  drawRoundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
  ctx.fillStyle = layer.bg ?? "rgba(240, 178, 74, 0.16)";
  ctx.fill();
  ctx.strokeStyle = layer.borderColor ?? "rgba(240, 178, 74, 0.46)";
  ctx.lineWidth = Math.max(1.5, 1.5 * scale);
  ctx.stroke();

  ctx.fillStyle = layer.color ?? palette.primary;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(layer.text, 0, 1 * scale, bw - padX);
  ctx.restore();
}

function renderDividerLayer(
  ctx: CanvasRenderingContext2D,
  layer: CodeVideoDividerLayer,
  width: number,
  height: number,
  scale: number,
  sceneTime: number,
  palette: CodeVideoPalette,
): void {
  const delay = layer.delaySec ?? 0;
  const localT = sceneTime - delay;
  if (localT < 0) return;

  const p = easeOutCubic(clamp01(localT / 0.5));
  const fullW = (layer.width ?? 0.45) * width;
  const drawW = layer.animation === "expand" || !layer.animation ? fullW * p : fullW;
  const thickness = (layer.thickness ?? 3) * scale;
  const cx = (layer.x ?? 0.5) * width;
  const cy = (layer.y ?? 0.5) * height;

  ctx.save();
  ctx.globalAlpha = layer.animation === "fade" ? p : 1;
  drawRoundedRectPath(ctx, cx - drawW / 2, cy - thickness / 2, drawW, thickness, thickness / 2);
  ctx.fillStyle = layer.color ?? palette.primary;
  ctx.fill();
  ctx.restore();
}

function renderProgressBarLayer(
  ctx: CanvasRenderingContext2D,
  layer: CodeVideoProgressBarLayer,
  width: number,
  height: number,
  scale: number,
  sceneTime: number,
  sceneProgress: number,
  videoProgress: number,
  palette: CodeVideoPalette,
): void {
  const delay = layer.delaySec ?? 0;
  const localT = sceneTime - delay;
  if (localT < 0) return;

  const barW = (layer.width ?? 0.78) * width;
  const barH = (layer.height ?? 10) * scale;
  const cx = (layer.x ?? 0.5) * width;
  const cy = (layer.y ?? 0.9) * height;

  const fillFrac =
    layer.value === "scene"
      ? clamp01(sceneProgress)
      : layer.value === "video" || layer.value === undefined
        ? clamp01(videoProgress)
        : clamp01(layer.value * easeOutCubic(clamp01(localT / 0.8)));

  ctx.save();
  if (layer.label) {
    const rtl = hasRtlText(layer.label);
    ctx.font = `600 ${Math.round(18 * scale)}px ${FONT_STACK}`;
    setCanvasDirection(ctx, rtl);
    ctx.fillStyle = palette.mutedText;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(layer.label, cx, cy - barH / 2 - 8 * scale);
  }

  drawRoundedRectPath(ctx, cx - barW / 2, cy - barH / 2, barW, barH, barH / 2);
  ctx.fillStyle = layer.trackColor ?? "rgba(255, 255, 255, 0.14)";
  ctx.fill();

  const activeW = Math.max(barH, barW * fillFrac);
  if (fillFrac > 0.005) {
    drawRoundedRectPath(ctx, cx - barW / 2, cy - barH / 2, activeW, barH, barH / 2);
    ctx.fillStyle = layer.fillColor ?? palette.primary;
    ctx.fill();
  }
  ctx.restore();
}

function getCodeLineColor(line: string, palette: CodeVideoPalette): string {
  const trimmed = line.trim();
  if (trimmed.startsWith("//") || trimmed.startsWith("#") || trimmed.startsWith("/*")) {
    return "#71717a";
  }
  if (/^(?:const|let|var|function|return|export|import|async|await|def|class|if|else|for|while)\b/.test(trimmed)) {
    return palette.primary;
  }
  if (/["'`].*["'`]/.test(trimmed)) {
    return "#86efac";
  }
  return "#e4e4e7";
}

function renderCodeCardLayer(
  ctx: CanvasRenderingContext2D,
  layer: CodeVideoCodeCardLayer,
  width: number,
  height: number,
  scale: number,
  sceneTime: number,
  palette: CodeVideoPalette,
): void {
  const delay = layer.delaySec ?? 0;
  const localT = sceneTime - delay;
  if (localT < 0) return;

  const p = clamp01(localT / 0.5);
  const eased = easeOutCubic(p);

  const w = (layer.width ?? 0.86) * width;
  const h = (layer.height ?? 0.42) * height;
  const cx = (layer.x ?? 0.5) * width;
  const cy = (layer.y ?? 0.52) * height;
  const radius = 18 * scale;

  ctx.save();
  ctx.globalAlpha = layer.animation === "none" ? 1 : eased;
  const offsetY = layer.animation === "fade-up" ? (1 - eased) * 26 * scale : 0;
  const scaleF = layer.animation === "scale-pop" ? 0.9 + 0.1 * easeOutBack(p) : 1;
  ctx.translate(cx, cy + offsetY);
  ctx.scale(scaleF, scaleF);

  const x0 = -w / 2;
  const y0 = -h / 2;

  drawRoundedRectPath(ctx, x0, y0, w, h, radius);
  ctx.fillStyle = "#121215";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = Math.max(1.5, 1.5 * scale);
  ctx.stroke();

  // Header bar
  const headH = 38 * scale;
  ctx.save();
  drawRoundedRectPath(ctx, x0, y0, w, h, radius);
  ctx.clip();

  ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
  ctx.fillRect(x0, y0, w, headH);

  // Window dots
  const dotColors = ["#ef4444", "#f59e0b", "#22c55e"];
  dotColors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x0 + (20 + i * 16) * scale, y0 + headH / 2, 4.5 * scale, 0, Math.PI * 2);
    ctx.fill();
  });

  if (layer.title || layer.language) {
    ctx.font = `600 ${Math.round(15 * scale)}px ${MONO_STACK}`;
    setCanvasDirection(ctx, false);
    ctx.fillStyle = palette.mutedText;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(layer.title || layer.language || "code", x0 + w - 16 * scale, y0 + headH / 2);
  }

  // Code lines
  const allLines = layer.code.replace(/\r\n/g, "\n").split("\n");
  const codeFont = Math.round(17 * scale);
  const lineH = codeFont * 1.48;
  const startY = y0 + headH + 16 * scale;
  const totalChars = layer.code.length;
  const visibleChars =
    layer.animation === "typewriter"
      ? Math.max(1, Math.floor(totalChars * clamp01(localT / Math.max(0.8, Math.min(2.6, totalChars * 0.025)))))
      : totalChars;

  ctx.font = `500 ${codeFont}px ${MONO_STACK}`;
  setCanvasDirection(ctx, false);
  ctx.textBaseline = "top";

  let consumed = 0;
  const highlights = new Set(layer.highlightLines ?? []);

  for (let i = 0; i < allLines.length; i += 1) {
    const line = allLines[i] ?? "";
    const ly = startY + i * lineH;
    if (ly + lineH > y0 + h - 8 * scale) break;

    const remaining = visibleChars - consumed;
    if (remaining <= 0) break;
    const displayLine = line.slice(0, remaining);
    consumed += line.length + 1;

    if (highlights.has(i + 1)) {
      ctx.fillStyle = "rgba(240, 178, 74, 0.14)";
      ctx.fillRect(x0, ly - 3 * scale, w, lineH);
    }

    ctx.fillStyle = "#52525b";
    ctx.textAlign = "right";
    ctx.fillText(String(i + 1), x0 + 36 * scale, ly);

    ctx.fillStyle = getCodeLineColor(line, palette);
    ctx.textAlign = "left";
    ctx.fillText(displayLine, x0 + 48 * scale, ly, w - 64 * scale);
  }

  ctx.restore();
  ctx.restore();
}

function renderChartLayer(
  ctx: CanvasRenderingContext2D,
  layer: CodeVideoChartLayer,
  width: number,
  height: number,
  scale: number,
  sceneTime: number,
  palette: CodeVideoPalette,
): void {
  const delay = layer.delaySec ?? 0;
  const localT = sceneTime - delay;
  if (localT < 0) return;

  const animP = easeOutCubic(clamp01(localT / 0.95));
  const w = (layer.width ?? 0.86) * width;
  const h = (layer.height ?? 0.42) * height;
  const cx = (layer.x ?? 0.5) * width;
  const cy = (layer.y ?? 0.54) * height;
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;

  ctx.save();
  drawRoundedRectPath(ctx, x0, y0, w, h, 20 * scale);
  ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
  ctx.lineWidth = Math.max(1.2, 1.5 * scale);
  ctx.stroke();

  let contentTop = y0 + 22 * scale;
  if (layer.title) {
    const rtl = hasRtlText(layer.title);
    ctx.font = `700 ${Math.round(22 * scale)}px ${FONT_STACK}`;
    setCanvasDirection(ctx, rtl);
    ctx.fillStyle = palette.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(layer.title, cx, contentTop, w - 36 * scale);
    contentTop += 38 * scale;
  }

  const padX = 24 * scale;
  const availH = y0 + h - contentTop - 20 * scale;

  if (layer.chartType === "counter") {
    const cols = Math.min(layer.items.length, 3);
    const colW = (w - padX * 2) / Math.max(1, cols);
    layer.items.slice(0, 3).forEach((item, idx) => {
      const ix = x0 + padX + colW * (idx + 0.5);
      const iy = contentTop + availH * 0.46;
      const animatedVal = Math.round(item.value * animP);
      const formatted = `${animatedVal.toLocaleString()}${item.unit ?? ""}`;

      ctx.font = `800 ${Math.round(40 * scale)}px ${FONT_STACK}`;
      setCanvasDirection(ctx, false);
      ctx.fillStyle = item.color ?? palette.primary;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(formatted, ix, iy - 12 * scale, colW - 12 * scale);

      const rtlLabel = hasRtlText(item.label);
      ctx.font = `600 ${Math.round(17 * scale)}px ${FONT_STACK}`;
      setCanvasDirection(ctx, rtlLabel);
      ctx.fillStyle = palette.mutedText;
      ctx.fillText(item.label, ix, iy + 26 * scale, colW - 12 * scale);
    });
    ctx.restore();
    return;
  }

  // Horizontal bar chart
  const maxVal = Math.max(
    1,
    ...layer.items.map((it) => it.max ?? Math.abs(it.value)),
  );
  const rowH = availH / Math.max(1, layer.items.length);

  layer.items.forEach((item, idx) => {
    const ry = contentTop + idx * rowH;
    const itemP = easeOutCubic(clamp01((localT - idx * 0.08) / 0.75));
    const ratio = clamp01((item.value / maxVal) * itemP);
    const rtlLabel = hasRtlText(item.label);

    ctx.font = `600 ${Math.round(17 * scale)}px ${FONT_STACK}`;
    setCanvasDirection(ctx, rtlLabel);
    ctx.fillStyle = palette.text;
    ctx.textAlign = rtlLabel ? "right" : "left";
    ctx.textBaseline = "top";
    ctx.fillText(
      item.label,
      rtlLabel ? x0 + w - padX : x0 + padX,
      ry,
      w - padX * 2 - 70 * scale,
    );

    const valLabel = `${Math.round(item.value * itemP)}${item.unit ?? ""}`;
    ctx.font = `700 ${Math.round(16 * scale)}px ${MONO_STACK}`;
    setCanvasDirection(ctx, false);
    ctx.fillStyle = item.color ?? palette.primary;
    ctx.textAlign = rtlLabel ? "left" : "right";
    ctx.fillText(valLabel, rtlLabel ? x0 + padX : x0 + w - padX, ry);

    const barY = ry + 26 * scale;
    const barH = Math.max(10 * scale, Math.min(18 * scale, rowH * 0.28));
    const barW = w - padX * 2;
    drawRoundedRectPath(ctx, x0 + padX, barY, barW, barH, barH / 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
    ctx.fill();

    if (ratio > 0.01) {
      const fillW = Math.max(barH, barW * ratio);
      const fillX = rtlLabel ? x0 + w - padX - fillW : x0 + padX;
      drawRoundedRectPath(ctx, fillX, barY, fillW, barH, barH / 2);
      ctx.fillStyle = item.color ?? palette.primary;
      ctx.fill();
    }
  });

  ctx.restore();
}

function renderSubtitleLayer(
  ctx: CanvasRenderingContext2D,
  layer: CodeVideoSubtitleLayer,
  width: number,
  height: number,
  scale: number,
  sceneTime: number,
): void {
  const start = layer.startSec ?? 0;
  const end = layer.endSec ?? Number.POSITIVE_INFINITY;
  if (sceneTime < start || sceneTime > end) return;

  const fadeIn = easeOutCubic(clamp01((sceneTime - start) / 0.22));
  const rtl = hasRtlText(layer.text);
  const fontSize = Math.round(23 * scale);

  ctx.save();
  ctx.globalAlpha = fadeIn;
  ctx.font = `600 ${fontSize}px ${FONT_STACK}`;
  setCanvasDirection(ctx, rtl);

  const maxW = width - 64 * scale;
  const lines = wrapCanvasText(ctx, layer.text, maxW - 36 * scale).slice(0, 3);
  const lineH = fontSize * 1.38;
  const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width), 80 * scale);
  const boxW = Math.min(maxW, maxLineW + 36 * scale);
  const boxH = lines.length * lineH + 18 * scale;
  const cx = width / 2;
  const cy = (layer.y ?? 0.87) * height;

  drawRoundedRectPath(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, 14 * scale);
  ctx.fillStyle = layer.bg ?? "rgba(12, 12, 16, 0.78)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = Math.max(1, scale);
  ctx.stroke();

  ctx.fillStyle = layer.color ?? "#f4f4f5";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const startY = cy - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, cx, startY + i * lineH, boxW - 24 * scale);
  });
  ctx.restore();
}

function getCompiledScript(
  code: string,
  cache?: Map<string, CompiledProceduralScript>,
): CompiledProceduralScript {
  const existing = cache?.get(code);
  if (existing) return existing;
  const compiled = compileProceduralScript(code);
  cache?.set(code, compiled);
  return compiled;
}

function renderSceneContent(
  ctx: CanvasRenderingContext2D,
  spec: CodeVideoSpec,
  scene: CodeVideoScene,
  width: number,
  height: number,
  globalTime: number,
  sceneTime: number,
  videoProgress: number,
  options: CodeVideoRenderOptions,
): void {
  const scale = Math.min(width, height) / 720;
  const sceneProgress = clamp01(sceneTime / Math.max(0.1, scene.durationSec));
  const bg = scene.backgroundOverride ?? spec.background;

  renderBackground(
    ctx,
    bg,
    width,
    height,
    globalTime,
    sceneProgress,
    spec.palette,
    options.mediaMap,
  );

  // Top-level procedural script
  if (spec.customScript) {
    const compiled = getCompiledScript(spec.customScript, options.scriptCache);
    compiled.draw(ctx, {
      t: globalTime,
      progress: videoProgress,
      width,
      height,
      palette: spec.palette,
    });
  }

  // Scene-level procedural script
  if (scene.customScript) {
    const compiled = getCompiledScript(scene.customScript, options.scriptCache);
    compiled.draw(ctx, {
      t: sceneTime,
      progress: sceneProgress,
      width,
      height,
      palette: spec.palette,
    });
  }

  // Render layers in order
  for (const layer of scene.layers) {
    switch (layer.type) {
      case "text":
        renderTextLayer(ctx, layer, width, height, scale, sceneTime, spec.palette);
        break;
      case "image":
        renderImageLayer(
          ctx,
          layer,
          width,
          height,
          scale,
          sceneTime,
          scene.durationSec,
          spec.palette,
          options.mediaMap,
        );
        break;
      case "shape":
        renderShapeLayer(ctx, layer, width, height, scale, sceneTime, spec.palette);
        break;
      case "badge":
        renderBadgeLayer(ctx, layer, width, height, scale, sceneTime, spec.palette);
        break;
      case "divider":
        renderDividerLayer(ctx, layer, width, height, scale, sceneTime, spec.palette);
        break;
      case "progress-bar":
        renderProgressBarLayer(
          ctx,
          layer,
          width,
          height,
          scale,
          sceneTime,
          sceneProgress,
          videoProgress,
          spec.palette,
        );
        break;
      case "code-card":
        renderCodeCardLayer(ctx, layer, width, height, scale, sceneTime, spec.palette);
        break;
      case "chart":
        renderChartLayer(ctx, layer, width, height, scale, sceneTime, spec.palette);
        break;
      case "subtitle":
        renderSubtitleLayer(ctx, layer, width, height, scale, sceneTime);
        break;
      case "script": {
        const compiled = getCompiledScript(layer.code, options.scriptCache);
        compiled.draw(ctx, {
          t: sceneTime,
          progress: sceneProgress,
          width,
          height,
          palette: spec.palette,
        });
        break;
      }
    }
  }
}

export function renderCodeVideoFrame(
  ctx: CanvasRenderingContext2D,
  spec: CodeVideoSpec,
  timeSec: number,
  options: CodeVideoRenderOptions,
): void {
  const { width, height } = options;
  const totalDuration = Math.max(0.5, getCodeVideoTotalDuration(spec));
  const clampedTime = Math.max(0, Math.min(totalDuration, timeSec));
  const videoProgress = clamp01(clampedTime / totalDuration);

  // Locate active scene
  let elapsed = 0;
  let activeIndex = spec.scenes.length - 1;
  let sceneTime = 0;

  for (let i = 0; i < spec.scenes.length; i += 1) {
    const dur = Math.max(0.5, spec.scenes[i]!.durationSec);
    if (clampedTime < elapsed + dur || i === spec.scenes.length - 1) {
      activeIndex = i;
      sceneTime = Math.max(0, clampedTime - elapsed);
      break;
    }
    elapsed += dur;
  }

  const scene = spec.scenes[activeIndex]!;
  const prevScene = activeIndex > 0 ? spec.scenes[activeIndex - 1] : null;
  const transitionDur = Math.min(0.45, scene.durationSec * 0.35);
  const inTransition =
    scene.transitionIn !== "none" && sceneTime < transitionDur && (prevScene !== null || scene.transitionIn === "fade");

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  if (inTransition && prevScene) {
    // Draw outgoing scene at its final moment underneath
    renderSceneContent(
      ctx,
      spec,
      prevScene,
      width,
      height,
      clampedTime,
      prevScene.durationSec,
      videoProgress,
      options,
    );

    const tp = easeInOutCubic(clamp01(sceneTime / transitionDur));
    ctx.save();
    switch (scene.transitionIn) {
      case "fade":
        ctx.globalAlpha = tp;
        break;
      case "slide-up":
        ctx.translate(0, (1 - tp) * height);
        break;
      case "slide-left":
        ctx.translate((1 - tp) * width, 0);
        break;
      case "zoom": {
        const z = 0.88 + 0.12 * tp;
        ctx.globalAlpha = tp;
        ctx.translate(width / 2, height / 2);
        ctx.scale(z, z);
        ctx.translate(-width / 2, -height / 2);
        break;
      }
      case "wipe":
        ctx.beginPath();
        ctx.rect(0, 0, width * tp, height);
        ctx.clip();
        break;
      default:
        break;
    }
    renderSceneContent(
      ctx,
      spec,
      scene,
      width,
      height,
      clampedTime,
      sceneTime,
      videoProgress,
      options,
    );
    ctx.restore();
  } else {
    if (inTransition && scene.transitionIn === "fade") {
      ctx.fillStyle = spec.palette.background;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = easeOutCubic(clamp01(sceneTime / transitionDur));
    }
    renderSceneContent(
      ctx,
      spec,
      scene,
      width,
      height,
      clampedTime,
      sceneTime,
      videoProgress,
      options,
    );
  }

  ctx.restore();
}
