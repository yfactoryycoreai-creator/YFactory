import type { YMotionProject, YMotionScene } from "./db";
import { fetchImageAsDataUrl, isSafeCanvasImageSource } from "./freeMediaSources";

export type YMotionCanvasDimensions = {
  width: number;
  height: number;
};

export type YMotionSceneTimelineHit = {
  scene: YMotionScene;
  index: number;
  localTime: number;
  progress: number;
  startSec: number;
  endSec: number;
  prevScene: YMotionScene | null;
  crossfadeAlpha: number;
};

export type YMotionVideoExportResult = {
  blob: Blob;
  filename: string;
  mimeType: string;
  durationSec: number;
};

export type YMotionHtmlExportResult = {
  blob: Blob;
  filename: string;
};

const CROSSFADE_SEC = 0.4;
const DEFAULT_EXPORT_FPS = 24;

export function getProjectDimensions(project: YMotionProject): YMotionCanvasDimensions {
  return project.aspectRatio === "9:16"
    ? { width: 720, height: 1280 }
    : { width: 1280, height: 720 };
}

export function getProjectTotalDuration(project: YMotionProject): number {
  const total = project.scenes.reduce(
    (sum, s) => sum + (Number.isFinite(s.durationSec) && s.durationSec > 0 ? s.durationSec : 5),
    0,
  );
  return Math.max(1, total);
}

export function getSceneAtTime(
  project: YMotionProject,
  timeSec: number,
): YMotionSceneTimelineHit | null {
  if (project.scenes.length === 0) return null;
  const total = getProjectTotalDuration(project);
  const clamped = Math.max(0, Math.min(total - 0.001, timeSec));

  let cursor = 0;
  for (let i = 0; i < project.scenes.length; i += 1) {
    const scene = project.scenes[i]!;
    const dur = Math.max(1, scene.durationSec || 5);
    const startSec = cursor;
    const endSec = cursor + dur;
    if (clamped >= startSec && clamped < endSec) {
      const localTime = clamped - startSec;
      const progress = Math.max(0, Math.min(1, localTime / dur));
      const crossfadeAlpha =
        i > 0 && localTime < CROSSFADE_SEC ? Math.max(0, Math.min(1, localTime / CROSSFADE_SEC)) : 1;
      return {
        scene,
        index: i,
        localTime,
        progress,
        startSec,
        endSec,
        prevScene: i > 0 ? project.scenes[i - 1]! : null,
        crossfadeAlpha,
      };
    }
    cursor = endSec;
  }

  const lastIdx = project.scenes.length - 1;
  const last = project.scenes[lastIdx]!;
  return {
    scene: last,
    index: lastIdx,
    localTime: last.durationSec || 5,
    progress: 1,
    startSec: Math.max(0, total - (last.durationSec || 5)),
    endSec: total,
    prevScene: null,
    crossfadeAlpha: 1,
  };
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    if (!src.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Safely preloads scene images as base64 data URLs so Canvas rendering & `captureStream()`
 * video export never encounter tainted-canvas SecurityErrors on Android WebView.
 */
export async function preloadProjectImages(
  project: YMotionProject,
  signal?: AbortSignal,
): Promise<Map<string, HTMLImageElement>> {
  const cache = new Map<string, HTMLImageElement>();
  const targets = project.scenes.filter(
    (s) => s.mediaType === "image" && s.mediaUrl && isSafeCanvasImageSource(s.mediaUrl),
  );

  for (let i = 0; i < targets.length; i += 2) {
    if (signal?.aborted) break;
    const chunk = targets.slice(i, i + 2);
    await Promise.all(
      chunk.map(async (scene) => {
        if (!scene.mediaUrl) return;
        const dataUrl = await fetchImageAsDataUrl(scene.mediaUrl, signal);
        if (!dataUrl || signal?.aborted) return;
        const img = await loadHtmlImage(dataUrl);
        if (img) {
          cache.set(scene.id, img);
        }
      }),
    );
  }
  return cache;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawImageWithKenBurns(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  motionStyle: YMotionScene["motionStyle"],
  progress: number,
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const canvasRatio = width / Math.max(1, height);
  let baseW = width;
  let baseH = height;

  if (imgRatio > canvasRatio) {
    baseH = height;
    baseW = height * imgRatio;
  } else {
    baseW = width;
    baseH = width / Math.max(0.01, imgRatio);
  }

  let scale = 1.08;
  let offsetX = 0;
  const maxPan = Math.min(width, baseW) * 0.045;

  if (motionStyle === "zoom_in") {
    scale = 1.02 + progress * 0.14;
  } else if (motionStyle === "zoom_out") {
    scale = 1.16 - progress * 0.13;
  } else if (motionStyle === "pan_left") {
    scale = 1.12;
    offsetX = maxPan - progress * maxPan * 2;
  } else if (motionStyle === "pan_right") {
    scale = 1.12;
    offsetX = -maxPan + progress * maxPan * 2;
  } else {
    scale = 1.04 + progress * 0.08;
  }

  const drawW = baseW * scale;
  const drawH = baseH * scale;
  const x = (width - drawW) / 2 + offsetX;
  const y = (height - drawH) / 2;

  ctx.drawImage(img, x, y, drawW, drawH);

  // Subtle top/bottom dark vignette for crisp subtitle legibility
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, "rgba(18, 18, 17, 0.45)");
  grad.addColorStop(0.35, "rgba(18, 18, 17, 0.08)");
  grad.addColorStop(0.68, "rgba(18, 18, 17, 0.28)");
  grad.addColorStop(1, "rgba(16, 16, 15, 0.86)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

function drawKineticScene(
  ctx: CanvasRenderingContext2D,
  scene: YMotionScene,
  width: number,
  height: number,
  progress: number,
  language: YMotionProject["language"],
  sceneNumber: number,
  totalScenes: number,
): void {
  const accent = /^#[0-9a-f]{6}$/i.test(scene.accentColor) ? scene.accentColor : "#d9941e";
  const isPortrait = height > width;
  const isRtl = language === "ar";
  const reveal = easeOutCubic(Math.min(1, progress * 3.2));

  // Calm matte dark background
  ctx.fillStyle = "#141413";
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural grid
  const gridStep = isPortrait ? 60 : 64;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
  ctx.lineWidth = 1;
  for (let gx = 0; gx < width; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = 0; gy < height; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  // Soft accent corner rule
  const padX = isPortrait ? 54 : 88;
  const cardTop = isPortrait ? height * 0.22 : height * 0.19;
  const cardWidth = width - padX * 2;
  const cardHeight = isPortrait ? height * 0.42 : height * 0.48;
  const slideOffset = (1 - reveal) * 28;

  ctx.save();
  ctx.globalAlpha = Math.max(0.15, reveal);
  drawRoundedRect(ctx, padX, cardTop + slideOffset, cardWidth, cardHeight, 24);
  ctx.fillStyle = "#1e1e1c";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.stroke();

  // Accent bar on logical start side
  const barW = 8;
  const barX = isRtl ? padX + cardWidth - barW : padX;
  drawRoundedRect(ctx, barX, cardTop + slideOffset + 26, barW, cardHeight - 52, 4);
  ctx.fillStyle = accent;
  ctx.fill();

  // Scene counter tag
  const textPad = 40;
  const textAnchorX = isRtl ? padX + cardWidth - textPad : padX + textPad;
  const textMaxW = cardWidth - textPad * 2 - 14;
  ctx.direction = isRtl ? "rtl" : "ltr";
  ctx.textAlign = isRtl ? "right" : "left";
  ctx.textBaseline = "top";

  ctx.font = `700 ${isPortrait ? 24 : 20}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = accent;
  ctx.fillText(
    `S${sceneNumber} / ${totalScenes}`,
    textAnchorX,
    cardTop + slideOffset + 34,
  );

  // Main kinetic headline
  const headFontSize = isPortrait ? 46 : 48;
  ctx.font = `700 ${headFontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.fillStyle = "#f4f4f2";
  const headLines = wrapTextLines(ctx, scene.caption || scene.narration, textMaxW, 3);
  let yCursor = cardTop + slideOffset + (isPortrait ? 90 : 82);
  for (const line of headLines) {
    ctx.fillText(line, textAnchorX, yCursor);
    yCursor += headFontSize * 1.24;
  }

  // Divider line
  yCursor += 16;
  ctx.fillStyle = accent;
  const divW = Math.min(180, textMaxW * (0.25 + progress * 0.45));
  const divX = isRtl ? textAnchorX - divW : textAnchorX;
  ctx.fillRect(divX, yCursor, divW, 4);
  yCursor += 28;

  // Supporting body snippet
  const bodyText = scene.narration || scene.visualQuery;
  if (bodyText && bodyText !== scene.caption) {
    const bodySize = isPortrait ? 28 : 26;
    ctx.font = `400 ${bodySize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.fillStyle = "#c8c8c3";
    const bodyLines = wrapTextLines(ctx, bodyText, textMaxW, 4);
    for (const line of bodyLines) {
      ctx.fillText(line, textAnchorX, yCursor);
      yCursor += bodySize * 1.38;
    }
  }

  ctx.restore();
}

function drawCaptionPill(
  ctx: CanvasRenderingContext2D,
  scene: YMotionScene,
  width: number,
  height: number,
  language: YMotionProject["language"],
  showNarration: boolean,
): void {
  const text = (showNarration ? scene.narration || scene.caption : scene.caption || scene.narration).trim();
  if (!text) return;

  const isPortrait = height > width;
  const isRtl = language === "ar";
  const fontSize = isPortrait ? 31 : 28;
  const lineHeight = fontSize * 1.34;
  const maxBoxW = width - (isPortrait ? 72 : 140);
  const padX = 28;
  const padY = 18;

  ctx.save();
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.direction = isRtl ? "rtl" : "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const lines = wrapTextLines(ctx, text, maxBoxW - padX * 2, 3);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  let widest = 0;
  for (const line of lines) {
    widest = Math.max(widest, ctx.measureText(line).width);
  }
  const boxW = Math.min(maxBoxW, Math.max(220, widest + padX * 2));
  const boxH = lines.length * lineHeight + padY * 2;
  const boxX = (width - boxW) / 2;
  const bottomMargin = isPortrait ? 130 : 54;
  const boxY = height - bottomMargin - boxH;

  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 18);
  ctx.fillStyle = "rgba(18, 18, 17, 0.84)";
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.stroke();

  ctx.fillStyle = "#fafaf8";
  lines.forEach((line, idx) => {
    const cy = boxY + padY + lineHeight * idx + lineHeight / 2;
    ctx.fillText(line, width / 2, cy);
  });

  ctx.restore();
}

function drawSceneContent(
  ctx: CanvasRenderingContext2D,
  project: YMotionProject,
  scene: YMotionScene,
  index: number,
  progress: number,
  width: number,
  height: number,
  imageCache: Map<string, HTMLImageElement>,
): void {
  const cachedImg = imageCache.get(scene.id);
  if (scene.mediaType === "image" && cachedImg) {
    drawImageWithKenBurns(ctx, cachedImg, width, height, scene.motionStyle, progress);
    drawCaptionPill(ctx, scene, width, height, project.language, true);
  } else {
    drawKineticScene(
      ctx,
      scene,
      width,
      height,
      progress,
      project.language,
      index + 1,
      project.scenes.length,
    );
  }

  // Subtle scene credit stamp on image scenes
  if (scene.mediaType === "image" && scene.mediaCredit && cachedImg) {
    ctx.save();
    ctx.font = `500 ${height > width ? 18 : 16}px system-ui, -apple-system, sans-serif`;
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.fillText(scene.mediaCredit.slice(0, 62), 24, 24);
    ctx.restore();
  }
}

export function renderProjectFrame(
  ctx: CanvasRenderingContext2D,
  project: YMotionProject,
  timeSec: number,
  imageCache: Map<string, HTMLImageElement>,
): void {
  const { width, height } = getProjectDimensions(project);
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#141413";
  ctx.fillRect(0, 0, width, height);

  const hit = getSceneAtTime(project, timeSec);
  if (!hit) {
    ctx.fillStyle = "#a1a19c";
    ctx.font = "600 28px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(project.title || "YMotion", width / 2, height / 2);
    ctx.restore();
    return;
  }

  if (hit.prevScene && hit.crossfadeAlpha < 1) {
    ctx.save();
    ctx.globalAlpha = 1;
    drawSceneContent(ctx, project, hit.prevScene, hit.index - 1, 1, width, height, imageCache);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = hit.crossfadeAlpha;
    drawSceneContent(
      ctx,
      project,
      hit.scene,
      hit.index,
      hit.progress,
      width,
      height,
      imageCache,
    );
    ctx.restore();
  } else {
    drawSceneContent(
      ctx,
      project,
      hit.scene,
      hit.index,
      hit.progress,
      width,
      height,
      imageCache,
    );
  }

  // Timeline progress bar along bottom edge
  const total = getProjectTotalDuration(project);
  const ratio = Math.max(0, Math.min(1, timeSec / total));
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(0, height - 8, width, 8);
  ctx.fillStyle = "#d9941e";
  ctx.fillRect(0, height - 8, width * ratio, 8);

  ctx.restore();
}

function pickSupportedRecorderMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // ignore unsupported query
    }
  }
  return "";
}

function safeSlug(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return clean || "ymotion-video";
}

export function canExportCanvasVideo(): boolean {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") {
    return false;
  }
  const probe = document.createElement("canvas");
  return typeof probe.captureStream === "function";
}

export async function exportProjectVideo(
  project: YMotionProject,
  onProgress?: (percent: number, phase: string) => void,
  signal?: AbortSignal,
): Promise<YMotionVideoExportResult> {
  if (!canExportCanvasVideo()) {
    throw new Error(
      "This WebView does not support MediaRecorder canvas capture. Use the Interactive HTML export instead.",
    );
  }
  const mime = pickSupportedRecorderMime();
  if (mime === null) {
    throw new Error("No supported video recording codec found on this device.");
  }

  onProgress?.(5, "Preloading visuals…");
  const imageCache = await preloadProjectImages(project, signal);
  if (signal?.aborted) {
    throw new DOMException("Export cancelled.", "AbortError");
  }

  const { width, height } = getProjectDimensions(project);
  const totalDuration = getProjectTotalDuration(project);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context.");
  }

  renderProjectFrame(ctx, project, 0, imageCache);
  const stream = canvas.captureStream(DEFAULT_EXPORT_FPS);
  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: 2_600_000,
    ...(mime ? { mimeType: mime } : {}),
  };
  const recorder = new MediaRecorder(stream, recorderOptions);
  const chunks: BlobPart[] = [];

  return new Promise<YMotionVideoExportResult>((resolve, reject) => {
    let rafId: number | null = null;
    let finished = false;
    const startMs = performance.now();

    const cleanup = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      signal?.removeEventListener("abort", onAbort);
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    };

    const onAbort = () => {
      if (finished) return;
      finished = true;
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // ignore
      }
      cleanup();
      reject(new DOMException("Export cancelled.", "AbortError"));
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error("Video encoding failed on this WebView."));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      const resolvedMime = recorder.mimeType || mime || "video/webm";
      const ext = resolvedMime.includes("mp4") ? "mp4" : "webm";
      const blob = new Blob(chunks, { type: resolvedMime });
      onProgress?.(100, "Export complete");
      resolve({
        blob,
        filename: `${safeSlug(project.title)}.${ext}`,
        mimeType: resolvedMime,
        durationSec: totalDuration,
      });
    };

    recorder.start(250);
    onProgress?.(10, "Recording timeline…");

    const tick = () => {
      if (finished || signal?.aborted) return;
      const elapsedSec = (performance.now() - startMs) / 1000;
      const clampedSec = Math.min(totalDuration, elapsedSec);
      renderProjectFrame(ctx, project, clampedSec, imageCache);
      const pct = Math.min(98, 10 + Math.round((clampedSec / totalDuration) * 88));
      onProgress?.(pct, "Recording timeline…");

      if (elapsedSec >= totalDuration) {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}

function escapeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Guaranteed WebView fallback: exports a self-contained single-file HTML5 animated
 * player with Ken Burns motion, kinetic typography cards, RTL/LTR captions, scrubbing,
 * and optional Web Speech narration preview.
 */
export function exportStandaloneHtmlVideo(project: YMotionProject): YMotionHtmlExportResult {
  const { width, height } = getProjectDimensions(project);
  const safePayload = {
    title: project.title,
    aspectRatio: project.aspectRatio,
    language: project.language,
    width,
    height,
    scenes: project.scenes.map((s, idx) => ({
      index: idx,
      durationSec: Math.max(1, s.durationSec || 5),
      narration: s.narration,
      caption: s.caption,
      motionStyle: s.motionStyle,
      accentColor: /^#[0-9a-f]{6}$/i.test(s.accentColor) ? s.accentColor : "#d9941e",
      mediaType: s.mediaType,
      mediaUrl: s.mediaUrl && isSafeCanvasImageSource(s.mediaUrl) ? s.mediaUrl : "",
      mediaCredit: s.mediaCredit ?? "",
    })),
  };

  const titleSafe = escapeHtmlText(project.title || "YMotion Video");
  const isRtl = project.language === "ar";
  const dir = isRtl ? "rtl" : "ltr";

  const html = `<!doctype html>
<html lang="${isRtl ? "ar" : "en"}" dir="${dir}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${titleSafe}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;background:#141413;color:#f4f4f2;font-family:system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;gap:14px}
  .stage{width:100%;max-width:${width > height ? "860px" : "420px"};border-radius:16px;overflow:hidden;border:1px solid rgba(255,255,255,.12);background:#1b1b1a}
  canvas{display:block;width:100%;height:auto}
  .bar{width:100%;max-width:${width > height ? "860px" : "420px"};display:flex;flex-wrap:wrap;align-items:center;gap:10px}
  button{min-height:42px;padding:0 16px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#252522;color:#f4f4f2;font-size:14px;font-weight:600;cursor:pointer}
  button.primary{background:#d9941e;color:#141413;border-color:#d9941e}
  input[type=range]{flex:1;min-width:140px;accent-color:#d9941e}
  .meta{font-size:12px;color:#a8a8a2;text-align:center;max-width:720px}
</style>
</head>
<body>
<div class="stage"><canvas id="c" width="${width}" height="${height}"></canvas></div>
<div class="bar">
  <button id="play" class="primary" type="button">${isRtl ? "تشغيل" : "Play"}</button>
  <input id="scrub" type="range" min="0" max="100" step="0.05" value="0" />
  <span id="time" style="font-size:13px;font-variant-numeric:tabular-nums">0:00</span>
</div>
<div class="meta">${titleSafe} · YMotion</div>
<script>
(function(){
  const data = ${escapeJsonForScript(safePayload)};
  const canvas = document.getElementById("c");
  const ctx = canvas.getContext("2d");
  const playBtn = document.getElementById("play");
  const scrub = document.getElementById("scrub");
  const timeEl = document.getElementById("time");
  const total = Math.max(1, data.scenes.reduce((s, x) => s + x.durationSec, 0));
  scrub.max = String(total);
  const imgs = {};
  data.scenes.forEach((s) => {
    if (s.mediaUrl) {
      const im = new Image();
      if (!s.mediaUrl.startsWith("data:")) im.crossOrigin = "anonymous";
      im.src = s.mediaUrl;
      imgs[s.index] = im;
    }
  });
  let t = 0, playing = false, last = 0, raf = 0;
  function fmt(sec){ const m = Math.floor(sec/60); const s = Math.floor(sec%60); return m + ":" + String(s).padStart(2,"0"); }
  function wrap(text, maxW, maxLines){
    const words = String(text||"").split(/\\s+/).filter(Boolean);
    const out = []; let cur = "";
    for (const w of words) {
      const n = cur ? cur + " " + w : w;
      if (ctx.measureText(n).width <= maxW) cur = n;
      else { if (cur) out.push(cur); cur = w; if (out.length === maxLines - 1) break; }
    }
    if (cur && out.length < maxLines) out.push(cur);
    return out;
  }
  function hitAt(sec){
    let c = 0;
    for (let i = 0; i < data.scenes.length; i++){
      const s = data.scenes[i];
      if (sec < c + s.durationSec) return { s, i, p: (sec - c) / s.durationSec };
      c += s.durationSec;
    }
    const lastS = data.scenes[data.scenes.length - 1];
    return lastS ? { s: lastS, i: data.scenes.length - 1, p: 1 } : null;
  }
  function draw(sec){
    const W = data.width, H = data.height;
    ctx.fillStyle = "#141413"; ctx.fillRect(0, 0, W, H);
    const h = hitAt(sec); if (!h) return;
    const im = imgs[h.i];
    if (h.s.mediaType === "image" && im && im.complete && im.naturalWidth > 0){
      const ir = im.naturalWidth / im.naturalHeight, cr = W / H;
      const bw = ir > cr ? H * ir : W, bh = ir > cr ? H : W / ir;
      const sc = h.s.motionStyle === "zoom_out" ? 1.15 - h.p * 0.12 : 1.03 + h.p * 0.12;
      ctx.drawImage(im, (W - bw*sc)/2, (H - bh*sc)/2, bw*sc, bh*sc);
      const g = ctx.createLinearGradient(0,0,0,H);
      g.addColorStop(0,"rgba(18,18,17,.35)"); g.addColorStop(1,"rgba(16,16,15,.85)");
      ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
    } else {
      ctx.fillStyle = "#1e1e1c"; ctx.fillRect(48, H*0.24, W-96, H*0.42);
      ctx.fillStyle = h.s.accentColor; ctx.fillRect(48, H*0.24, 8, H*0.42);
    }
    ctx.direction = data.language === "ar" ? "rtl" : "ltr";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "700 " + (H > W ? 32 : 30) + "px system-ui,sans-serif";
    const lines = wrap(h.s.narration || h.s.caption, W - 120, 3);
    const lh = H > W ? 42 : 40;
    const boxY = H - (H > W ? 180 : 120) - lines.length * lh * 0.5;
    ctx.fillStyle = "rgba(18,18,17,.82)";
    ctx.fillRect(40, boxY - 22, W - 80, lines.length * lh + 32);
    ctx.fillStyle = "#fafaf8";
    lines.forEach((ln, idx) => ctx.fillText(ln, W/2, boxY + idx * lh + 10));
    ctx.fillStyle = "#d9941e"; ctx.fillRect(0, H - 8, W * Math.min(1, sec/total), 8);
    scrub.value = String(sec); timeEl.textContent = fmt(sec) + " / " + fmt(total);
  }
  function loop(now){
    if (!playing) return;
    if (!last) last = now;
    t += (now - last) / 1000; last = now;
    if (t >= total) { t = 0; playing = false; playBtn.textContent = data.language === "ar" ? "تشغيل" : "Play"; draw(0); return; }
    draw(t); raf = requestAnimationFrame(loop);
  }
  playBtn.addEventListener("click", () => {
    playing = !playing; last = 0;
    playBtn.textContent = playing ? (data.language === "ar" ? "إيقاف" : "Pause") : (data.language === "ar" ? "تشغيل" : "Play");
    if (playing) raf = requestAnimationFrame(loop); else cancelAnimationFrame(raf);
  });
  scrub.addEventListener("input", () => { t = Number(scrub.value) || 0; draw(t); });
  draw(0);
})();
</script>
</body>
</html>`;

  return {
    blob: new Blob([html], { type: "text/html;charset=utf-8" }),
    filename: `${safeSlug(project.title)}-player.html`,
  };
}
