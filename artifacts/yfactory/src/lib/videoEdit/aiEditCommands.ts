import { isCanonicalAssetRef } from "../agent/assetBridge";
import type { CodeVideoMediaAsset, CodeVideoSpec } from "../codeVideo/types";
import {
  addTextOverlay,
  createEmptyVideoEditProject,
  createVideoClipFromCodeVideo,
  createVideoClipFromMedia,
  normalizeFilter,
  normalizeSpeed,
  recomputeProjectDuration,
  splitClipAtTime,
  trimClip,
  updateClipFilter,
  updateClipSpeed,
} from "./timelineOps";
import {
  DEFAULT_IMAGE_CLIP_DURATION_SEC,
  type TextOverlayAnimation,
  type TextOverlayBgStyle,
  type VideoEditAspectRatio,
  type VideoEditFilter,
  type VideoEditFitMode,
  type VideoEditProject,
  type VideoEditSpeed,
} from "./types";

export type AiEditClipInstruction = {
  source?: string;
  name?: string;
  trimStartSec?: number;
  trimEndSec?: number;
  splitAtSec?: number;
  durationSec?: number;
  speed?: VideoEditSpeed;
  filter?: VideoEditFilter;
  fitMode?: VideoEditFitMode;
  muted?: boolean;
  volume?: number;
};

export type AiEditOverlayInstruction = {
  text: string;
  startSec?: number;
  durationSec?: number;
  x?: number;
  y?: number;
  fontSize?: number;
  color?: string;
  bgStyle?: TextOverlayBgStyle;
  animation?: TextOverlayAnimation;
};

export type AiEditAudioInstruction = {
  muted?: boolean;
  volume?: number;
};

export type AiVideoEditPlan = {
  title: string;
  summary?: string;
  aspectRatio: VideoEditAspectRatio;
  globalFilter?: VideoEditFilter;
  globalSpeed?: VideoEditSpeed;
  audio?: AiEditAudioInstruction;
  clips: AiEditClipInstruction[];
  textOverlays: AiEditOverlayInstruction[];
};

export type ParseAiVideoEditResult =
  | { ok: true; plan: AiVideoEditPlan }
  | { ok: false; error: string };

export type ChatVideoEditMediaSource = {
  id: string;
  kind: "video" | "image" | "code-video";
  url: string;
  label?: string;
  durationSec?: number;
  codeVideoSpec?: CodeVideoSpec;
};

function stripJsonCommentsAndTrailingCommas(raw: string): string {
  let out = "";
  let inString = false;
  let escape = false;
  let i = 0;

  while (i < raw.length) {
    const ch = raw[i]!;
    const next = raw[i + 1];
    if (inString) {
      out += ch;
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      i += 1;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < raw.length && raw[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < raw.length - 1 && !(raw[i] === "*" && raw[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }

  return out.replace(/,\s*([}\]])/g, "$1").trim();
}

function normalizeAspectRatio(raw: unknown): VideoEditAspectRatio {
  if (raw === "16:9" || raw === "1:1" || raw === "9:16") return raw;
  return "9:16";
}

function normalizeBgStyle(raw: unknown): TextOverlayBgStyle {
  if (raw === "none" || raw === "pill" || raw === "box") return raw;
  return "pill";
}

function normalizeAnimation(raw: unknown): TextOverlayAnimation {
  if (raw === "none" || raw === "fade" || raw === "pop" || raw === "slide-up") {
    return raw;
  }
  return "fade";
}

function finiteNumber(raw: unknown): number | undefined {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Parses a ```yfactory-edit JSON block (or raw JSON object) into a normalized AiVideoEditPlan.
 */
export function parseAiVideoEditPlan(raw: string): ParseAiVideoEditResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Empty video edit plan." };
  }

  const fenced = /```(?:yfactory-edit|yfactory_edit|video-edit|json)?\s*\n?([\s\S]*?)```/i.exec(
    trimmed,
  );
  const candidate = (fenced?.[1] ?? trimmed).trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    try {
      parsed = JSON.parse(stripJsonCommentsAndTrailingCommas(candidate));
    } catch {
      return { ok: false, error: "Invalid JSON inside yfactory-edit block." };
    }
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Video edit command must be a JSON object." };
  }

  const obj = parsed as Record<string, unknown>;
  const title =
    typeof obj.title === "string" && obj.title.trim().length > 0
      ? obj.title.trim().slice(0, 80)
      : "AI Video Edit";
  const summary =
    typeof obj.summary === "string" && obj.summary.trim().length > 0
      ? obj.summary.trim().slice(0, 240)
      : undefined;
  const aspectRatio = normalizeAspectRatio(obj.aspectRatio);
  const globalFilter =
    typeof obj.filter === "string"
      ? normalizeFilter(obj.filter)
      : typeof obj.globalFilter === "string"
        ? normalizeFilter(obj.globalFilter)
        : undefined;
  const rawGlobalSpeed = finiteNumber(obj.speed ?? obj.globalSpeed);
  const globalSpeed =
    rawGlobalSpeed !== undefined ? normalizeSpeed(rawGlobalSpeed) : undefined;
  const rawAudio =
    obj.audio && typeof obj.audio === "object"
      ? (obj.audio as Record<string, unknown>)
      : null;
  const audioVol = rawAudio ? finiteNumber(rawAudio.volume) : undefined;
  const audio: AiEditAudioInstruction | undefined = rawAudio
    ? {
        muted: typeof rawAudio.muted === "boolean" ? rawAudio.muted : undefined,
        volume: audioVol !== undefined ? Math.max(0, Math.min(1, audioVol)) : undefined,
      }
    : undefined;

  const rawClips = Array.isArray(obj.clips) ? obj.clips : [];
  const clips: AiEditClipInstruction[] = rawClips
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .slice(0, 20)
    .map((item) => {
      const speedNum = finiteNumber(item.speed);
      const trimStart = finiteNumber(item.trimStartSec ?? item.trimStart);
      const trimEnd = finiteNumber(item.trimEndSec ?? item.trimEnd);
      const splitAt = finiteNumber(item.splitAtSec ?? item.splitSec);
      const durationSec = finiteNumber(item.durationSec ?? item.duration);
      const volume = finiteNumber(item.volume);
      const fitMode: VideoEditFitMode | undefined =
        item.fitMode === "contain" || item.fitMode === "cover"
          ? item.fitMode
          : undefined;
      return {
        source: typeof item.source === "string" ? item.source.trim() : undefined,
        name: typeof item.name === "string" ? item.name.trim() : undefined,
        trimStartSec: trimStart !== undefined ? Math.max(0, trimStart) : undefined,
        trimEndSec: trimEnd !== undefined ? Math.max(0.25, trimEnd) : undefined,
        splitAtSec: splitAt !== undefined && splitAt > 0 ? splitAt : undefined,
        durationSec: durationSec !== undefined ? Math.max(0.25, durationSec) : undefined,
        speed: speedNum !== undefined ? normalizeSpeed(speedNum) : undefined,
        filter: typeof item.filter === "string" ? normalizeFilter(item.filter) : undefined,
        fitMode,
        muted: typeof item.muted === "boolean" ? item.muted : undefined,
        volume: volume !== undefined ? Math.max(0, Math.min(1, volume)) : undefined,
      };
    });

  const rawOverlays = Array.isArray(obj.textOverlays)
    ? obj.textOverlays
    : Array.isArray(obj.overlays)
      ? obj.overlays
      : Array.isArray(obj.captions)
        ? obj.captions
        : [];
  const textOverlays: AiEditOverlayInstruction[] = rawOverlays
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .slice(0, 24)
    .map((item) => {
      const text = typeof item.text === "string" ? item.text.trim() : "";
      if (!text) return null;
      const startSec = finiteNumber(item.startSec ?? item.start);
      const durationSec = finiteNumber(item.durationSec ?? item.duration);
      const x = finiteNumber(item.x);
      const y = finiteNumber(item.y);
      const fontSize = finiteNumber(item.fontSize);
      return {
        text: text.slice(0, 160),
        startSec: startSec !== undefined ? Math.max(0, startSec) : undefined,
        durationSec: durationSec !== undefined ? Math.max(0.5, durationSec) : undefined,
        x: x !== undefined ? Math.max(0.05, Math.min(0.95, x)) : undefined,
        y: y !== undefined ? Math.max(0.08, Math.min(0.92, y)) : undefined,
        fontSize: fontSize !== undefined ? Math.max(18, Math.min(84, fontSize)) : undefined,
        color:
          typeof item.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(item.color.trim())
            ? item.color.trim()
            : undefined,
        bgStyle: normalizeBgStyle(item.bgStyle),
        animation: normalizeAnimation(item.animation),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return {
    ok: true,
    plan: {
      title,
      summary,
      aspectRatio,
      globalFilter,
      globalSpeed,
      ...(audio ? { audio } : {}),
      clips,
      textOverlays,
    },
  };
}

function resolveMediaByRef(
  ref: string | undefined,
  sources: ChatVideoEditMediaSource[],
  fallbackIdx: number,
): ChatVideoEditMediaSource | null {
  if (ref) {
    const exact = sources.find((s) => s.id === ref);
    if (exact) return exact;
    if (isCanonicalAssetRef(ref)) {
      return {
        id: ref,
        kind: "image",
        url: ref,
        label: ref,
        durationSec: DEFAULT_IMAGE_CLIP_DURATION_SEC,
      };
    }
    const idxMatch = /^(?:code-video|image|video|clip|attachment|generated|story):(\d+)$/i.exec(ref);
    if (idxMatch) {
      const idx = Number(idxMatch[1]);
      if (Number.isFinite(idx) && sources[idx]) return sources[idx]!;
    }
  }
  if (sources.length === 0) return null;
  return sources[fallbackIdx] ?? sources[0] ?? null;
}

/**
 * Converts a parsed AI Video Edit plan + available conversation media into a ready-to-edit VideoEditProject.
 */
export function buildProjectFromAiEditPlan(
  plan: AiVideoEditPlan,
  mediaAssets: CodeVideoMediaAsset[] = [],
  extraSources: ChatVideoEditMediaSource[] = [],
): VideoEditProject {
  const seenIds = new Set<string>(extraSources.map((s) => s.id));
  const combinedSources: ChatVideoEditMediaSource[] = [
    ...extraSources,
    ...mediaAssets
      .filter((a) => !seenIds.has(a.id))
      .map((a) => ({
        id: a.id,
        kind: "image" as const,
        url: a.url,
        label: a.label,
        durationSec: DEFAULT_IMAGE_CLIP_DURATION_SEC,
      })),
  ];

  let project = createEmptyVideoEditProject({
    title: plan.title,
    aspectRatio: plan.aspectRatio,
  });

  const buildClipFromSource = (
    media: ChatVideoEditMediaSource,
    idx: number,
    instr?: AiEditClipInstruction,
  ) => {
    const filter = instr?.filter ?? plan.globalFilter ?? "none";
    const speed = instr?.speed ?? plan.globalSpeed ?? 1;
    const muted = instr?.muted ?? plan.audio?.muted ?? false;
    const volume = instr?.volume ?? plan.audio?.volume ?? 1;

    if (media.kind === "code-video" && media.codeVideoSpec) {
      const baseClip = createVideoClipFromCodeVideo(
        {
          kind: "yfactory-code-video-clip",
          version: 1,
          title: instr?.name || media.label || media.codeVideoSpec.title,
          aspectRatio: media.codeVideoSpec.aspectRatio,
          fps: media.codeVideoSpec.fps,
          durationSec: media.durationSec ?? 6,
          sceneCount: media.codeVideoSpec.scenes.length,
          spec: media.codeVideoSpec,
        },
        mediaAssets,
      );
      return {
        ...baseClip,
        fitMode: instr?.fitMode ?? baseClip.fitMode,
        filter,
        speed,
        durationSec: Math.max(0.25, (baseClip.trimEndSec - baseClip.trimStartSec) / speed),
        muted,
        volume,
      };
    }

    const baseClip = createVideoClipFromMedia({
      sourceType: media.kind === "video" ? "video" : "image",
      name: instr?.name || media.label || `${media.kind === "video" ? "Clip" : "Image"} ${idx + 1}`,
      url: media.url,
      durationSec:
        instr?.durationSec ??
        (instr?.trimEndSec !== undefined
          ? Math.max(0.5, instr.trimEndSec)
          : media.durationSec ?? DEFAULT_IMAGE_CLIP_DURATION_SEC),
      fitMode: instr?.fitMode ?? "cover",
      filter,
      speed,
    });
    return {
      ...baseClip,
      muted,
      volume,
    };
  };

  if (plan.clips.length > 0) {
    plan.clips.forEach((instr, idx) => {
      const media = resolveMediaByRef(instr.source, combinedSources, idx);
      if (!media) return;
      const clip = buildClipFromSource(media, idx, instr);
      project = {
        ...project,
        tracks: {
          ...project.tracks,
          videoTrack: [...project.tracks.videoTrack, clip],
        },
      };
      if (instr.trimStartSec !== undefined || instr.trimEndSec !== undefined) {
        project = trimClip(
          project,
          "video",
          clip.id,
          instr.trimStartSec ?? 0,
          instr.trimEndSec ?? clip.trimEndSec,
        );
      }
      project = recomputeProjectDuration(project);
      if (instr.splitAtSec !== undefined && instr.splitAtSec > 0) {
        const added = project.tracks.videoTrack.find((c) => c.id === clip.id);
        if (added) {
          const splitTimelineSec = added.startSec + instr.splitAtSec;
          project = splitClipAtTime(project, "video", added.id, splitTimelineSec);
        }
      }
    });
  } else if (combinedSources.length > 0) {
    // Auto-populate up to 6 conversation media assets with global filter/speed/audio applied
    combinedSources.slice(0, 6).forEach((media, idx) => {
      const clip = buildClipFromSource(media, idx);
      project = {
        ...project,
        tracks: {
          ...project.tracks,
          videoTrack: [...project.tracks.videoTrack, clip],
        },
      };
    });
  }

  project = recomputeProjectDuration(project);

  // Apply global filter/speed if clips exist and individual ones didn't override
  if (plan.globalFilter && plan.globalFilter !== "none") {
    for (const clip of project.tracks.videoTrack) {
      if (clip.filter === "none") {
        project = updateClipFilter(project, clip.id, plan.globalFilter);
      }
    }
  }
  if (plan.globalSpeed && plan.globalSpeed !== 1) {
    for (const clip of project.tracks.videoTrack) {
      if (clip.speed === 1) {
        project = updateClipSpeed(project, clip.id, plan.globalSpeed);
      }
    }
  }

  // Add timed text overlays
  let overlayCursor = 0;
  for (const ov of plan.textOverlays) {
    const startSec = ov.startSec ?? overlayCursor;
    const durationSec = ov.durationSec ?? 3;
    project = addTextOverlay(project, {
      text: ov.text,
      startSec,
      durationSec,
      x: ov.x ?? 0.5,
      y: ov.y ?? 0.8,
      fontSize: ov.fontSize ?? 44,
      color: ov.color ?? "#f4f4f5",
      bgStyle: ov.bgStyle ?? "pill",
      animation: ov.animation ?? "fade",
    });
    overlayCursor = startSec + durationSec;
  }

  return recomputeProjectDuration(project);
}

export function extractAiVideoEditBlocks(markdown: string): AiVideoEditPlan[] {
  const results: AiVideoEditPlan[] = [];
  const regex = /```(?:yfactory-edit|yfactory_edit|video-edit)\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const parsed = parseAiVideoEditPlan(match[1] ?? "");
    if (parsed.ok) {
      results.push(parsed.plan);
    }
  }
  return results;
}
