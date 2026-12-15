import {
  createAssetUrlScope,
  isCanonicalAssetRef,
  resolveAssetToDrawable,
  type AssetResolveContext,
  type AssetUrlScope,
} from "../agent/assetBridge";
import {
  hasRtlText,
  preloadCodeVideoMedia,
  renderCodeVideoFrame,
  type CompiledProceduralScript,
  type LoadedMediaMap,
} from "../codeVideo";
import { findVideoClipAtTime } from "./timelineOps";
import {
  getFilterCssString,
  type TextOverlayClip,
  type VideoClip,
  type VideoEditFitMode,
  type VideoEditProject,
} from "./types";

const FONT_STACK =
  '"Cairo", "Noto Sans Arabic", "Tajawal", "Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

export type VideoEditDrawable = HTMLImageElement | ImageBitmap;

export type VideoEditMediaCache = {
  images: Map<string, VideoEditDrawable>;
  videos: Map<string, HTMLVideoElement>;
  codeVideoMedia: Map<string, LoadedMediaMap>;
  codeVideoScripts: Map<string, CompiledProceduralScript>;
  offscreenCanvas: HTMLCanvasElement | null;
  urlScope: AssetUrlScope;
};

export function createVideoEditMediaCache(): VideoEditMediaCache {
  return {
    images: new Map(),
    videos: new Map(),
    codeVideoMedia: new Map(),
    codeVideoScripts: new Map(),
    offscreenCanvas: null,
    urlScope: createAssetUrlScope(),
  };
}

export function disposeVideoEditMediaCache(cache: VideoEditMediaCache): void {
  for (const video of cache.videos.values()) {
    try {
      video.pause();
      video.removeAttribute("src");
      video.load();
    } catch {
      // ignore cleanup errors
    }
  }
  cache.videos.clear();
  cache.images.clear();
  cache.codeVideoMedia.clear();
  cache.codeVideoScripts.clear();
  cache.offscreenCanvas = null;
  cache.urlScope.dispose();
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (!url.startsWith("data:") && !url.startsWith("blob:")) {
      img.crossOrigin = "anonymous";
    }
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function loadVideoElement(url: string): Promise<HTMLVideoElement | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.playsInline = true;
    video.muted = true;
    video.preload = "auto";

    let settled = false;
    const finish = (result: HTMLVideoElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish(video.readyState >= 1 ? video : null);
    }, 8000);

    video.onloadeddata = () => finish(video);
    video.onerror = () => finish(null);
    video.src = url;
    video.load();
  });
}

export async function preloadVideoEditProjectMedia(
  project: VideoEditProject,
  cache: VideoEditMediaCache,
  assetContext?: AssetResolveContext,
): Promise<void> {
  const tasks: Promise<void>[] = [];

  for (const clip of project.tracks.videoTrack) {
    if (clip.sourceType === "image" && clip.url && !cache.images.has(clip.url)) {
      const url = clip.url;
      if (isCanonicalAssetRef(url)) {
        tasks.push(
          resolveAssetToDrawable(url, {
            context: assetContext,
            urlScope: cache.urlScope,
          }).then((resolved) => {
            if (resolved) cache.images.set(url, resolved.drawable);
          }),
        );
      } else {
        tasks.push(
          loadImage(url).then((img) => {
            if (img) cache.images.set(url, img);
          }),
        );
      }
    } else if (clip.sourceType === "video" && clip.url && !cache.videos.has(clip.url)) {
      const url = clip.url;
      tasks.push(
        loadVideoElement(url).then((video) => {
          if (video) cache.videos.set(url, video);
        }),
      );
    } else if (
      clip.sourceType === "code-video" &&
      clip.codeVideoSpec &&
      !cache.codeVideoMedia.has(clip.id)
    ) {
      const clipId = clip.id;
      const spec = clip.codeVideoSpec;
      const assets = clip.codeVideoMediaAssets ?? [];
      tasks.push(
        preloadCodeVideoMedia(spec, assets, {
          assetContext,
          urlScope: cache.urlScope,
        }).then((map) => {
          cache.codeVideoMedia.set(clipId, map);
        }),
      );
    }
  }

  await Promise.all(tasks);
}

export function seekVideoElement(
  video: HTMLVideoElement,
  targetSec: number,
): Promise<void> {
  const safeTarget = Math.max(
    0,
    Math.min(
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.max(0, video.duration - 0.02)
        : targetSec,
      targetSec,
    ),
  );
  if (Math.abs(video.currentTime - safeTarget) < 0.03 && video.readyState >= 2) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener("seeked", finish);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, 400);
    video.addEventListener("seeked", finish, { once: true });
    try {
      video.currentTime = safeTarget;
    } catch {
      finish();
    }
  });
}

function drawFittedMedia(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  destW: number,
  destH: number,
  fitMode: VideoEditFitMode,
): void {
  if (srcW <= 0 || srcH <= 0 || destW <= 0 || destH <= 0) return;
  const srcRatio = srcW / srcH;
  const destRatio = destW / destH;

  let drawW = destW;
  let drawH = destH;
  let dx = 0;
  let dy = 0;

  if (fitMode === "cover") {
    if (srcRatio > destRatio) {
      drawH = destH;
      drawW = destH * srcRatio;
      dx = (destW - drawW) / 2;
    } else {
      drawW = destW;
      drawH = destW / srcRatio;
      dy = (destH - drawH) / 2;
    }
  } else {
    if (srcRatio > destRatio) {
      drawW = destW;
      drawH = destW / srcRatio;
      dy = (destH - drawH) / 2;
    } else {
      drawH = destH;
      drawW = destH * srcRatio;
      dx = (destW - drawW) / 2;
    }
  }

  ctx.drawImage(source, dx, dy, drawW, drawH);
}

function drawRoundedRect(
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

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = words[0]!;
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i]!;
      }
    }
    lines.push(current);
  }
  return lines.slice(0, 5);
}

function drawTextOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: TextOverlayClip,
  timeSec: number,
  width: number,
  height: number,
): void {
  const localT = timeSec - overlay.startSec;
  if (localT < 0 || localT > overlay.durationSec) return;

  const scale = Math.min(width, height) / 720;
  const fontSize = Math.max(16, Math.round(overlay.fontSize * scale));
  const introDur = Math.min(0.32, overlay.durationSec * 0.3);
  const outroDur = Math.min(0.24, overlay.durationSec * 0.25);

  let alpha = 1;
  let animScale = 1;
  let offsetY = 0;

  if (overlay.animation === "fade") {
    if (localT < introDur) {
      alpha = localT / Math.max(0.01, introDur);
    } else if (overlay.durationSec - localT < outroDur) {
      alpha = (overlay.durationSec - localT) / Math.max(0.01, outroDur);
    }
  } else if (overlay.animation === "pop") {
    if (localT < introDur) {
      const p = localT / Math.max(0.01, introDur);
      alpha = Math.min(1, p * 1.4);
      animScale = 0.72 + 0.28 * (1 + 1.4 * Math.pow(p - 1, 3) + 0.4 * Math.pow(p - 1, 2));
    }
  } else if (overlay.animation === "slide-up") {
    if (localT < introDur) {
      const p = 1 - Math.pow(1 - localT / Math.max(0.01, introDur), 3);
      alpha = p;
      offsetY = (1 - p) * 28 * scale;
    }
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const isRtl = hasRtlText(overlay.text);
  try {
    (ctx as CanvasRenderingContext2D & { direction?: CanvasDirection }).direction =
      isRtl ? "rtl" : "ltr";
  } catch {
    // ignore unsupported direction property
  }

  const maxTextWidth = width * 0.84;
  const lines = wrapTextLines(ctx, overlay.text, maxTextWidth);
  const lineHeight = fontSize * 1.28;
  const textBlockH = lines.length * lineHeight;
  const widestLine = lines.reduce(
    (max, line) => Math.max(max, ctx.measureText(line).width),
    0,
  );

  const centerX = overlay.x * width;
  const centerY = overlay.y * height + offsetY;

  ctx.translate(centerX, centerY);
  ctx.scale(animScale, animScale);

  if (overlay.bgStyle !== "none") {
    const padX = fontSize * 0.58;
    const padY = fontSize * 0.34;
    const boxW = Math.min(width * 0.92, widestLine + padX * 2);
    const boxH = textBlockH + padY * 2;
    const radius = overlay.bgStyle === "pill" ? Math.min(boxH / 2, 999) : 12 * scale;
    ctx.fillStyle = "rgba(12, 12, 14, 0.74)";
    drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, radius);
    ctx.fill();
    ctx.strokeStyle = "rgba(239, 177, 74, 0.35)";
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.stroke();
  }

  ctx.fillStyle = overlay.color || "#f4f4f5";
  if (overlay.bgStyle === "none") {
    ctx.shadowColor = "rgba(0, 0, 0, 0.78)";
    ctx.shadowBlur = 10 * scale;
    ctx.shadowOffsetY = 2 * scale;
  }

  const startY = -textBlockH / 2 + lineHeight / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, 0, startY + i * lineHeight, width * 0.88);
  });

  ctx.restore();
}

function drawActiveVideoClip(
  ctx: CanvasRenderingContext2D,
  clip: VideoClip,
  localSourceSec: number,
  width: number,
  height: number,
  cache: VideoEditMediaCache,
): void {
  const filterStr = getFilterCssString(clip.filter);

  ctx.save();
  if (filterStr !== "none") {
    ctx.filter = filterStr;
  }

  if (clip.sourceType === "image" && clip.url) {
    const img = cache.images.get(clip.url);
    if (img) {
      const anyImg = img as {
        complete?: boolean;
        naturalWidth?: number;
        naturalHeight?: number;
        width?: number;
        height?: number;
      };
      const ready = anyImg.complete === undefined || anyImg.complete;
      const srcW = anyImg.naturalWidth || anyImg.width || 0;
      const srcH = anyImg.naturalHeight || anyImg.height || 0;
      if (ready && srcW > 0 && srcH > 0) {
        drawFittedMedia(
          ctx,
          img,
          srcW,
          srcH,
          width,
          height,
          clip.fitMode,
        );
      }
    }
  } else if (clip.sourceType === "video" && clip.url) {
    const video = cache.videos.get(clip.url);
    if (video && video.readyState >= 2 && video.videoWidth > 0) {
      drawFittedMedia(
        ctx,
        video,
        video.videoWidth,
        video.videoHeight,
        width,
        height,
        clip.fitMode,
      );
    }
  } else if (clip.sourceType === "code-video" && clip.codeVideoSpec) {
    // Render Code Video into an offscreen canvas so filters and fitMode apply cleanly
    if (!cache.offscreenCanvas) {
      cache.offscreenCanvas = document.createElement("canvas");
    }
    const off = cache.offscreenCanvas;
    if (off.width !== width || off.height !== height) {
      off.width = width;
      off.height = height;
    }
    const offCtx = off.getContext("2d");
    if (offCtx) {
      renderCodeVideoFrame(offCtx, clip.codeVideoSpec, localSourceSec, {
        width,
        height,
        mediaMap: cache.codeVideoMedia.get(clip.id),
        scriptCache: cache.codeVideoScripts,
      });
      ctx.drawImage(off, 0, 0, width, height);
    }
  }

  ctx.restore();
}

/**
 * Renders the full composite frame for `project` at `timeSec` onto `ctx`.
 */
export function renderVideoEditFrame(
  ctx: CanvasRenderingContext2D,
  project: VideoEditProject,
  timeSec: number,
  options: {
    width: number;
    height: number;
    cache: VideoEditMediaCache;
  },
): void {
  const { width, height, cache } = options;

  ctx.save();
  ctx.fillStyle = "#0c0c0e";
  ctx.fillRect(0, 0, width, height);

  const active = findVideoClipAtTime(project, timeSec);
  if (active) {
    drawActiveVideoClip(
      ctx,
      active.clip,
      active.localSourceSec,
      width,
      height,
      cache,
    );
  }

  for (const overlay of project.tracks.overlayTrack) {
    drawTextOverlay(ctx, overlay, timeSec, width, height);
  }

  ctx.restore();
}
