import {
  DEFAULT_CODE_VIDEO_PALETTE,
  type CodeVideoAspectRatio,
  type CodeVideoAudioMode,
  type CodeVideoBackground,
  type CodeVideoChartItem,
  type CodeVideoKenBurns,
  type CodeVideoLayer,
  type CodeVideoPalette,
  type CodeVideoScene,
  type CodeVideoSpec,
  type CodeVideoTextAnimation,
  type CodeVideoTransition,
} from "./types";

export type ParseCodeVideoResult =
  | {
      ok: true;
      spec: CodeVideoSpec;
      normalizedJson: string;
    }
  | {
      ok: false;
      error: string;
      raw: string;
    };

export type StreamingCodeVideoInfo = {
  title?: string;
  aspectRatio?: CodeVideoAspectRatio;
  sceneCount: number;
  estimatedProgress: number;
};

const VALID_ASPECT_RATIOS = new Set<CodeVideoAspectRatio>(["9:16", "16:9", "1:1"]);
const VALID_TRANSITIONS = new Set<CodeVideoTransition>([
  "fade",
  "slide-up",
  "slide-left",
  "zoom",
  "wipe",
  "none",
]);
const VALID_KEN_BURNS = new Set<CodeVideoKenBurns>([
  "zoom-in",
  "zoom-out",
  "pan-left",
  "pan-right",
  "none",
]);
const VALID_TEXT_ANIMATIONS = new Set<CodeVideoTextAnimation>([
  "fade-up",
  "typewriter",
  "scale-pop",
  "slide-in",
  "highlight-box",
  "none",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function asNumber(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function asOptionalNumber(value: unknown, min: number, max: number): number | undefined {
  const num = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(num)) return undefined;
  return Math.max(min, Math.min(max, num));
}

/**
 * Strips single-line/block comments outside strings and removes trailing commas
 * so minor LLM JSON formatting slips recover cleanly.
 */
function sanitizeRelaxedJson(raw: string): string {
  let text = raw.replace(/^\uFEFF/, "").trim();
  const fencedMatch = /```(?:yfactory-video|yfactory_video|code-video|json)?\s*\n?([\s\S]*?)```/i.exec(text);
  if (fencedMatch && fencedMatch[1]) {
    text = fencedMatch[1].trim();
  } else if (text.startsWith("```")) {
    text = text.replace(/^```[A-Za-z0-9_+#.-]*\s*\n?/, "").replace(/\n?```\s*$/, "").trim();
  }

  // Strip comments while respecting double-quoted JSON strings
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    const next = text[i + 1];

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < text.length && text[i] !== "\n") {
        i += 1;
      }
      out += "\n";
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) {
        i += 1;
      }
      i += 1;
      continue;
    }

    out += ch;
  }

  // Remove trailing commas before } or ]
  out = out.replace(/,\s*([}\]])/g, "$1");
  return out.trim();
}

function parsePalette(raw: unknown): CodeVideoPalette {
  if (!isRecord(raw)) return { ...DEFAULT_CODE_VIDEO_PALETTE };
  return {
    primary: asOptionalString(raw.primary) ?? DEFAULT_CODE_VIDEO_PALETTE.primary,
    accent: asOptionalString(raw.accent) ?? DEFAULT_CODE_VIDEO_PALETTE.accent,
    text: asOptionalString(raw.text) ?? DEFAULT_CODE_VIDEO_PALETTE.text,
    mutedText: asOptionalString(raw.mutedText) ?? DEFAULT_CODE_VIDEO_PALETTE.mutedText,
    surface: asOptionalString(raw.surface) ?? DEFAULT_CODE_VIDEO_PALETTE.surface,
    background: asOptionalString(raw.background) ?? DEFAULT_CODE_VIDEO_PALETTE.background,
  };
}

function parseBackground(raw: unknown, palette: CodeVideoPalette): CodeVideoBackground {
  if (typeof raw === "string" && raw.trim()) {
    return { type: "solid", color: raw.trim() };
  }
  if (!isRecord(raw)) {
    return {
      type: "gradient",
      colors: [palette.background, "#1d1d22", "#111114"],
      angle: 145,
      animate: true,
    };
  }
  const type = asString(raw.type, "gradient").toLowerCase();
  if (type === "solid") {
    return {
      type: "solid",
      color: asOptionalString(raw.color) ?? palette.background,
    };
  }
  if (type === "grid") {
    return {
      type: "grid",
      color: asOptionalString(raw.color) ?? palette.background,
      gridColor: asOptionalString(raw.gridColor) ?? "rgba(255,255,255,0.06)",
      accentColor: asOptionalString(raw.accentColor) ?? palette.primary,
      animate: raw.animate !== false,
    };
  }
  if (type === "particles") {
    return {
      type: "particles",
      color: asOptionalString(raw.color) ?? palette.background,
      particleColor: asOptionalString(raw.particleColor) ?? palette.primary,
      count: Math.round(asNumber(raw.count, 28, 6, 80)),
    };
  }
  if (type === "image") {
    const src =
      asOptionalString(raw.assetRef) ??
      asOptionalString(raw.src) ??
      asOptionalString(raw.ref) ??
      "";
    if (src) {
      const kb = asString(raw.kenBurns, "zoom-in") as CodeVideoKenBurns;
      const vignette =
        typeof raw.vignette === "boolean"
          ? raw.vignette
          : asOptionalNumber(raw.vignette, 0, 0.9);
      return {
        type: "image",
        src,
        ...(asOptionalString(raw.assetRef) ? { assetRef: asOptionalString(raw.assetRef) } : {}),
        dim: asNumber(raw.dim, 0.42, 0, 0.9),
        ...(vignette !== undefined ? { vignette } : {}),
        kenBurns: VALID_KEN_BURNS.has(kb) ? kb : "zoom-in",
      };
    }
  }
  const colors = Array.isArray(raw.colors)
    ? raw.colors.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
    : [];
  return {
    type: "gradient",
    colors: colors.length >= 2 ? colors.slice(0, 4) : [palette.background, "#1e1d24"],
    angle: asNumber(raw.angle, 145, 0, 360),
    animate: raw.animate !== false,
  };
}

function parseLayer(raw: unknown): CodeVideoLayer | null {
  if (!isRecord(raw)) return null;
  const rawType = asString(raw.type, "text").toLowerCase().trim();

  switch (rawType) {
    case "text":
    case "title":
    case "heading": {
      const text = asString(raw.text ?? raw.content ?? raw.label, "").trim();
      if (!text) return null;
      const anim = asString(raw.animation, "fade-up") as CodeVideoTextAnimation;
      const alignRaw = asString(raw.align, "auto");
      const align =
        alignRaw === "left" || alignRaw === "center" || alignRaw === "right"
          ? alignRaw
          : "auto";
      const weightRaw = Number(raw.fontWeight);
      const fontWeight =
        weightRaw === 400 ||
        weightRaw === 500 ||
        weightRaw === 600 ||
        weightRaw === 700 ||
        weightRaw === 800
          ? weightRaw
          : rawType === "title" || rawType === "heading"
            ? 800
            : 700;
      let pill:
        | boolean
        | { bg?: string; color?: string; borderColor?: string; radius?: number }
        | undefined;
      if (raw.pill === true) {
        pill = true;
      } else if (isRecord(raw.pill)) {
        pill = {
          bg: asOptionalString(raw.pill.bg),
          color: asOptionalString(raw.pill.color),
          borderColor: asOptionalString(raw.pill.borderColor),
          radius: asOptionalNumber(raw.pill.radius, 0, 60),
        };
      }
      return {
        type: "text",
        text,
        x: asOptionalNumber(raw.x, 0.04, 0.96),
        y: asOptionalNumber(raw.y, 0.04, 0.96),
        maxWidth: asOptionalNumber(raw.maxWidth, 0.2, 0.94),
        fontSize: asOptionalNumber(raw.fontSize, 16, 120),
        fontWeight,
        color: asOptionalString(raw.color),
        align,
        animation: VALID_TEXT_ANIMATIONS.has(anim) ? anim : "fade-up",
        delaySec: asOptionalNumber(raw.delaySec ?? raw.delay, 0, 30),
        durationSec: asOptionalNumber(raw.durationSec ?? raw.duration, 0.15, 15),
        lineHeight: asOptionalNumber(raw.lineHeight, 1.05, 2.2),
        highlightColor: asOptionalString(raw.highlightColor),
        pill,
      };
    }

    case "image":
    case "img": {
      const src = asOptionalString(raw.assetRef ?? raw.src ?? raw.ref ?? raw.url) ?? "";
      if (!src) return null;
      const kb = asString(raw.kenBurns, "zoom-in") as CodeVideoKenBurns;
      const animRaw = asString(raw.animation, "fade");
      const animation =
        animRaw === "scale-pop" || animRaw === "slide-up" || animRaw === "none"
          ? animRaw
          : "fade";
      const vignette =
        typeof raw.vignette === "boolean"
          ? raw.vignette
          : asOptionalNumber(raw.vignette, 0, 0.9);
      return {
        type: "image",
        src,
        ...(asOptionalString(raw.assetRef) ? { assetRef: asOptionalString(raw.assetRef) } : {}),
        x: asOptionalNumber(raw.x, 0, 1),
        y: asOptionalNumber(raw.y, 0, 1),
        width: asOptionalNumber(raw.width, 0.1, 1),
        height: asOptionalNumber(raw.height, 0.1, 1),
        radius: asOptionalNumber(raw.radius, 0, 80),
        fit: raw.fit === "contain" ? "contain" : "cover",
        kenBurns: VALID_KEN_BURNS.has(kb) ? kb : "zoom-in",
        dim: asOptionalNumber(raw.dim, 0, 0.9),
        ...(vignette !== undefined ? { vignette } : {}),
        borderColor: asOptionalString(raw.borderColor),
        animation,
        delaySec: asOptionalNumber(raw.delaySec ?? raw.delay, 0, 30),
      };
    }

    case "shape": {
      const shapeRaw = asString(raw.shape, "rect");
      const shape =
        shapeRaw === "circle" || shapeRaw === "pill" || shapeRaw === "ring"
          ? shapeRaw
          : "rect";
      const animRaw = asString(raw.animation, "fade");
      const animation =
        animRaw === "scale-pop" ||
        animRaw === "pulse" ||
        animRaw === "float" ||
        animRaw === "spin" ||
        animRaw === "none"
          ? animRaw
          : "fade";
      return {
        type: "shape",
        shape,
        x: asOptionalNumber(raw.x, 0, 1),
        y: asOptionalNumber(raw.y, 0, 1),
        width: asOptionalNumber(raw.width, 0.02, 1),
        height: asOptionalNumber(raw.height, 0.02, 1),
        color: asOptionalString(raw.color),
        strokeColor: asOptionalString(raw.strokeColor),
        strokeWidth: asOptionalNumber(raw.strokeWidth, 1, 24),
        opacity: asOptionalNumber(raw.opacity, 0.02, 1),
        radius: asOptionalNumber(raw.radius, 0, 120),
        animation,
        delaySec: asOptionalNumber(raw.delaySec ?? raw.delay, 0, 30),
      };
    }

    case "badge":
    case "callout": {
      const text = asString(raw.text ?? raw.label ?? raw.content, "").trim();
      if (!text) return null;
      const animRaw = asString(raw.animation, "scale-pop");
      const animation =
        animRaw === "fade-up" || animRaw === "slide-in" || animRaw === "none"
          ? animRaw
          : "scale-pop";
      return {
        type: "badge",
        text,
        x: asOptionalNumber(raw.x, 0.05, 0.95),
        y: asOptionalNumber(raw.y, 0.05, 0.95),
        bg: asOptionalString(raw.bg),
        color: asOptionalString(raw.color),
        borderColor: asOptionalString(raw.borderColor),
        animation,
        delaySec: asOptionalNumber(raw.delaySec ?? raw.delay, 0, 30),
      };
    }

    case "divider":
    case "line": {
      const animRaw = asString(raw.animation, "expand");
      const animation = animRaw === "fade" || animRaw === "none" ? animRaw : "expand";
      return {
        type: "divider",
        x: asOptionalNumber(raw.x, 0.05, 0.95),
        y: asOptionalNumber(raw.y, 0.05, 0.95),
        width: asOptionalNumber(raw.width, 0.05, 0.92),
        thickness: asOptionalNumber(raw.thickness, 1, 16),
        color: asOptionalString(raw.color),
        animation,
        delaySec: asOptionalNumber(raw.delaySec ?? raw.delay, 0, 30),
      };
    }

    case "progress-bar":
    case "progress": {
      const valRaw = raw.value;
      const value =
        valRaw === "scene" || valRaw === "video"
          ? valRaw
          : asOptionalNumber(valRaw, 0, 1) ?? "video";
      return {
        type: "progress-bar",
        x: asOptionalNumber(raw.x, 0.05, 0.95),
        y: asOptionalNumber(raw.y, 0.03, 0.97),
        width: asOptionalNumber(raw.width, 0.15, 0.94),
        height: asOptionalNumber(raw.height, 4, 28),
        value,
        trackColor: asOptionalString(raw.trackColor),
        fillColor: asOptionalString(raw.fillColor),
        label: asOptionalString(raw.label),
        delaySec: asOptionalNumber(raw.delaySec ?? raw.delay, 0, 30),
      };
    }

    case "code-card":
    case "code": {
      const code = asString(raw.code ?? raw.text ?? raw.content, "");
      if (!code.trim()) return null;
      const animRaw = asString(raw.animation, "typewriter");
      const animation =
        animRaw === "fade-up" || animRaw === "scale-pop" || animRaw === "none"
          ? animRaw
          : "typewriter";
      const highlightLines = Array.isArray(raw.highlightLines)
        ? raw.highlightLines
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n >= 1)
        : undefined;
      return {
        type: "code-card",
        title: asOptionalString(raw.title),
        language: asOptionalString(raw.language),
        code: code.slice(0, 2400),
        x: asOptionalNumber(raw.x, 0.05, 0.95),
        y: asOptionalNumber(raw.y, 0.08, 0.92),
        width: asOptionalNumber(raw.width, 0.35, 0.92),
        height: asOptionalNumber(raw.height, 0.18, 0.72),
        highlightLines,
        animation,
        delaySec: asOptionalNumber(raw.delaySec ?? raw.delay, 0, 30),
      };
    }

    case "chart":
    case "stats": {
      const rawItems = Array.isArray(raw.items)
        ? raw.items
        : Array.isArray(raw.bars)
          ? raw.bars
          : [];
      const items: CodeVideoChartItem[] = [];
      for (const item of rawItems.slice(0, 8)) {
        if (!isRecord(item)) continue;
        const label = asString(item.label ?? item.name, "").trim();
        const value = Number(item.value);
        if (!label || !Number.isFinite(value)) continue;
        items.push({
          label,
          value,
          max: asOptionalNumber(item.max, 0.0001, 1e12),
          unit: asOptionalString(item.unit),
          color: asOptionalString(item.color),
        });
      }
      if (items.length === 0) return null;
      return {
        type: "chart",
        chartType: raw.chartType === "counter" ? "counter" : "bar",
        title: asOptionalString(raw.title),
        items,
        x: asOptionalNumber(raw.x, 0.05, 0.95),
        y: asOptionalNumber(raw.y, 0.1, 0.9),
        width: asOptionalNumber(raw.width, 0.35, 0.92),
        height: asOptionalNumber(raw.height, 0.18, 0.68),
        delaySec: asOptionalNumber(raw.delaySec ?? raw.delay, 0, 30),
      };
    }

    case "subtitle":
    case "caption": {
      const text = asString(raw.text ?? raw.content, "").trim();
      if (!text) return null;
      return {
        type: "subtitle",
        text,
        startSec: asOptionalNumber(raw.startSec, 0, 60),
        endSec: asOptionalNumber(raw.endSec, 0.1, 60),
        y: asOptionalNumber(raw.y, 0.55, 0.95),
        bg: asOptionalString(raw.bg),
        color: asOptionalString(raw.color),
      };
    }

    case "script":
    case "custom-script": {
      const code = asString(raw.code ?? raw.script, "").trim();
      if (!code) return null;
      return {
        type: "script",
        code: code.slice(0, 6000),
      };
    }

    default:
      return null;
  }
}

export function parseCodeVideoSpec(rawInput: string): ParseCodeVideoResult {
  const sanitized = sanitizeRelaxedJson(rawInput);
  if (!sanitized) {
    return {
      ok: false,
      error: "Empty video composition JSON.",
      raw: rawInput,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(sanitized);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid JSON syntax.",
      raw: rawInput,
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      error: "Video composition must be a JSON object.",
      raw: rawInput,
    };
  }

  const rawAspect = asString(parsed.aspectRatio, "9:16") as CodeVideoAspectRatio;
  const aspectRatio: CodeVideoAspectRatio = VALID_ASPECT_RATIOS.has(rawAspect)
    ? rawAspect
    : "9:16";
  const fps = Math.round(asNumber(parsed.fps, 30, 24, 60));
  const palette = parsePalette(parsed.palette);
  const background = parseBackground(parsed.background, palette);
  const title = asOptionalString(parsed.title) ?? "YFactory Code Video";
  const topCustomScript = asOptionalString(parsed.customScript);

  const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  const scenes: CodeVideoScene[] = [];
  let runningTotalSec = 0;

  for (let i = 0; i < rawScenes.length && i < 24; i += 1) {
    const rawScene = rawScenes[i];
    if (!isRecord(rawScene)) continue;
    const durationSec = asNumber(rawScene.durationSec ?? rawScene.duration, 3.5, 0.5, 45);
    if (runningTotalSec + durationSec > 180) break;
    runningTotalSec += durationSec;

    const rawTrans = asString(
      rawScene.transitionIn ?? rawScene.transition,
      i === 0 ? "fade" : "slide-up",
    ) as CodeVideoTransition;
    const transitionIn: CodeVideoTransition = VALID_TRANSITIONS.has(rawTrans)
      ? rawTrans
      : "fade";

    const rawLayers = Array.isArray(rawScene.layers) ? rawScene.layers : [];
    const layers: CodeVideoLayer[] = [];
    for (const rawLayer of rawLayers.slice(0, 24)) {
      const layer = parseLayer(rawLayer);
      if (layer) layers.push(layer);
    }

    const sceneScript = asOptionalString(rawScene.customScript);
    if (layers.length === 0 && !sceneScript && !topCustomScript) {
      continue;
    }

    scenes.push({
      id: asOptionalString(rawScene.id) ?? `scene-${i + 1}`,
      durationSec,
      transitionIn,
      backgroundOverride: rawScene.backgroundOverride
        ? parseBackground(rawScene.backgroundOverride, palette)
        : undefined,
      layers,
      customScript: sceneScript,
    });
  }

  // Allow a pure customScript video even if scenes array is empty
  if (scenes.length === 0 && topCustomScript) {
    scenes.push({
      id: "scene-1",
      durationSec: asNumber(parsed.durationSec, 8, 1, 45),
      transitionIn: "fade",
      layers: [],
      customScript: topCustomScript,
    });
  }

  if (scenes.length === 0) {
    return {
      ok: false,
      error: "Video composition must include at least one valid scene with layers.",
      raw: rawInput,
    };
  }

  let audioMode: CodeVideoAudioMode | undefined;
  if (isRecord(parsed.audio)) {
    const m = asString(parsed.audio.mode, "none");
    if (m === "ambient" || m === "chime" || m === "none") {
      audioMode = m;
    }
  }

  const spec: CodeVideoSpec = {
    version: 1,
    title,
    aspectRatio,
    fps,
    palette,
    background,
    scenes,
    ...(topCustomScript ? { customScript: topCustomScript } : {}),
    ...(audioMode ? { audio: { mode: audioMode } } : {}),
  };

  return {
    ok: true,
    spec,
    normalizedJson: JSON.stringify(spec, null, 2),
  };
}

/**
 * Extracts lightweight live metadata from a partially-streamed yfactory-video block
 * so the UI can display a calm progress card instead of raw JSON walls.
 */
export function inspectStreamingCodeVideo(rawPartial: string): StreamingCodeVideoInfo {
  const titleMatch = /"title"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/.exec(rawPartial);
  const aspectMatch = /"aspectRatio"\s*:\s*"(9:16|16:9|1:1)"/.exec(rawPartial);
  const sceneIdMatches = rawPartial.match(/"durationSec"\s*:/g);
  const layerMatches = rawPartial.match(/"layers"\s*:/g);
  const sceneCount = Math.max(sceneIdMatches?.length ?? 0, layerMatches?.length ?? 0);

  // Smooth asymptotic progress estimate while streaming (12% -> 92%)
  const charFactor = Math.min(1, rawPartial.length / 2600);
  const sceneFactor = Math.min(1, sceneCount / 5);
  const estimatedProgress = Math.min(
    92,
    Math.max(12, Math.round(12 + (charFactor * 0.45 + sceneFactor * 0.55) * 80)),
  );

  return {
    title: titleMatch?.[1]?.replace(/\\"/g, '"').trim() || undefined,
    aspectRatio: (aspectMatch?.[1] as CodeVideoAspectRatio | undefined) ?? undefined,
    sceneCount,
    estimatedProgress,
  };
}

/**
 * Detects whether an open (still-streaming) ```json code block is likely a CodeVideoSpec
 * so the UI can show the CodeVideoStreamingCard instead of raw JSON when Code Video is active.
 */
export function isLikelyStreamingCodeVideoJson(rawPartial: string): boolean {
  if (!rawPartial || !rawPartial.includes("{")) return false;
  const hasScenes = /"scenes"\s*:\s*\[/.test(rawPartial);
  const hasVideoMeta =
    /"aspectRatio"\s*:/.test(rawPartial) ||
    /"durationSec"\s*:/.test(rawPartial) ||
    /"layers"\s*:\s*\[/.test(rawPartial) ||
    /"transitionIn"\s*:/.test(rawPartial);
  return hasScenes && hasVideoMeta;
}

/**
 * Checks whether a completed ```json block (not explicitly tagged ```yfactory-video)
 * contains a valid CodeVideoSpec (with a `scenes` array plus `aspectRatio` or `title`).
 */
export function isFallbackCodeVideoJson(rawJson: string): boolean {
  if (!rawJson || !rawJson.includes("{")) return false;
  const hasScenes = /"scenes"\s*:\s*\[/.test(rawJson);
  const hasMeta =
    /"aspectRatio"\s*:/.test(rawJson) ||
    /"title"\s*:/.test(rawJson);
  if (!hasScenes || !hasMeta) return false;
  return parseCodeVideoSpec(rawJson).ok;
}

/**
 * Upgrades fallback ```json (or ```yfactory_video / ```code-video) fenced blocks that contain
 * a valid CodeVideoSpec into canonical ```yfactory-video blocks so saved conversations
 * continue rendering CodeVideoPlayerCard even after page reload.
 */
export function normalizeCodeVideoFences(markdown: string): string {
  if (!markdown || !markdown.includes("```")) return markdown;
  return markdown.replace(
    /```(json|yfactory_video|code-video)?[ \t]*\r?\n([\s\S]*?)```/gi,
    (fullMatch, rawLang: string | undefined, body: string) => {
      const lang = (rawLang ?? "").trim().toLowerCase();
      if (lang === "yfactory_video" || lang === "code-video") {
        return `\`\`\`yfactory-video\n${body}\`\`\``;
      }
      if ((lang === "json" || lang === "") && isFallbackCodeVideoJson(body)) {
        return `\`\`\`yfactory-video\n${body}\`\`\``;
      }
      return fullMatch;
    },
  );
}

