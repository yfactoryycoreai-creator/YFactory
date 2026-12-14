import { getCodeVideoTotalDuration, type CodeVideoClipDescriptor, type CodeVideoMediaAsset } from "../codeVideo/types";
import {
  DEFAULT_IMAGE_CLIP_DURATION_SEC,
  DEFAULT_VIDEO_EDIT_FPS,
  MIN_CLIP_DURATION_SEC,
  VIDEO_EDIT_FILTERS,
  VIDEO_EDIT_SPEEDS,
  type AudioClip,
  type TextOverlayClip,
  type VideoClip,
  type VideoEditAspectRatio,
  type VideoEditFilter,
  type VideoEditFitMode,
  type VideoEditProject,
  type VideoEditSpeed,
  type VideoEditTrackKind,
} from "./types";

let clipSeq = 1;

export function createVideoEditId(prefix = "clip"): string {
  clipSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${clipSeq.toString(36)}`;
}

function roundTime(sec: number): number {
  if (!Number.isFinite(sec)) return 0;
  return Math.max(0, Math.round(sec * 1000) / 1000);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function normalizeSpeed(speed: number): VideoEditSpeed {
  let closest: VideoEditSpeed = 1;
  let bestDiff = Infinity;
  for (const candidate of VIDEO_EDIT_SPEEDS) {
    const diff = Math.abs(candidate - speed);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = candidate;
    }
  }
  return closest;
}

export function normalizeFilter(filter: string | undefined): VideoEditFilter {
  if (filter && (VIDEO_EDIT_FILTERS as readonly string[]).includes(filter)) {
    return filter as VideoEditFilter;
  }
  return "none";
}

export function computeEffectiveVideoDuration(
  trimStartSec: number,
  trimEndSec: number,
  speed: VideoEditSpeed,
): number {
  const sourceSpan = Math.max(MIN_CLIP_DURATION_SEC, trimEndSec - trimStartSec);
  return roundTime(Math.max(MIN_CLIP_DURATION_SEC, sourceSpan / speed));
}

/**
 * Packs videoTrack clips sequentially without gaps and updates project.durationSec
 * across videoTrack, overlayTrack, and audioTrack.
 */
export function recomputeProjectDuration(
  project: VideoEditProject,
): VideoEditProject {
  let cursor = 0;
  const packedVideo: VideoClip[] = project.tracks.videoTrack.map((clip) => {
    const safeSpeed = normalizeSpeed(clip.speed);
    const maxNatural = Math.max(
      MIN_CLIP_DURATION_SEC,
      clip.naturalDurationSec || clip.trimEndSec || clip.durationSec || DEFAULT_IMAGE_CLIP_DURATION_SEC,
    );
    const trimStart = roundTime(
      clamp(clip.trimStartSec, 0, Math.max(0, maxNatural - MIN_CLIP_DURATION_SEC)),
    );
    const trimEnd = roundTime(
      clamp(
        clip.trimEndSec,
        trimStart + MIN_CLIP_DURATION_SEC,
        Math.max(maxNatural, trimStart + MIN_CLIP_DURATION_SEC),
      ),
    );
    const durationSec = computeEffectiveVideoDuration(trimStart, trimEnd, safeSpeed);
    const nextClip: VideoClip = {
      ...clip,
      speed: safeSpeed,
      naturalDurationSec: roundTime(Math.max(maxNatural, trimEnd)),
      startSec: roundTime(cursor),
      trimStartSec: trimStart,
      trimEndSec: trimEnd,
      durationSec,
      volume: clamp(Number.isFinite(clip.volume) ? clip.volume : 1, 0, 1),
      muted: Boolean(clip.muted),
    };
    cursor += durationSec;
    return nextClip;
  });

  const normalizedOverlays: TextOverlayClip[] = project.tracks.overlayTrack.map((ov) => ({
    ...ov,
    startSec: roundTime(Math.max(0, ov.startSec)),
    durationSec: roundTime(Math.max(MIN_CLIP_DURATION_SEC, ov.durationSec)),
    x: clamp(ov.x, 0.05, 0.95),
    y: clamp(ov.y, 0.05, 0.95),
    fontSize: clamp(Math.round(ov.fontSize || 42), 16, 96),
  }));

  const normalizedAudio: AudioClip[] = project.tracks.audioTrack.map((au) => {
    const maxNatural = Math.max(
      MIN_CLIP_DURATION_SEC,
      au.naturalDurationSec || au.durationSec || 5,
    );
    const trimStart = roundTime(
      clamp(au.trimStartSec, 0, Math.max(0, maxNatural - MIN_CLIP_DURATION_SEC)),
    );
    const maxAvail = Math.max(MIN_CLIP_DURATION_SEC, maxNatural - trimStart);
    const durationSec = roundTime(clamp(au.durationSec, MIN_CLIP_DURATION_SEC, maxAvail));
    return {
      ...au,
      naturalDurationSec: roundTime(maxNatural),
      startSec: roundTime(Math.max(0, au.startSec)),
      trimStartSec: trimStart,
      durationSec,
      volume: clamp(Number.isFinite(au.volume) ? au.volume : 0.85, 0, 1),
      muted: Boolean(au.muted),
    };
  });

  const maxOverlayEnd = normalizedOverlays.reduce(
    (max, item) => Math.max(max, item.startSec + item.durationSec),
    0,
  );
  const maxAudioEnd = normalizedAudio.reduce(
    (max, item) => Math.max(max, item.startSec + item.durationSec),
    0,
  );
  const totalDuration = roundTime(Math.max(cursor, maxOverlayEnd, maxAudioEnd));

  return {
    ...project,
    durationSec: totalDuration,
    tracks: {
      videoTrack: packedVideo,
      overlayTrack: normalizedOverlays,
      audioTrack: normalizedAudio,
    },
  };
}

export function createEmptyVideoEditProject(options?: {
  id?: string;
  title?: string;
  aspectRatio?: VideoEditAspectRatio;
}): VideoEditProject {
  return {
    id: options?.id || createVideoEditId("proj"),
    title: options?.title?.trim() || "Untitled Edit",
    aspectRatio: options?.aspectRatio || "9:16",
    fps: DEFAULT_VIDEO_EDIT_FPS,
    durationSec: 0,
    tracks: {
      videoTrack: [],
      overlayTrack: [],
      audioTrack: [],
    },
  };
}

export function createVideoClipFromCodeVideo(
  descriptor: CodeVideoClipDescriptor,
  mediaAssets?: CodeVideoMediaAsset[],
): VideoClip {
  const duration = Math.max(
    MIN_CLIP_DURATION_SEC,
    descriptor.durationSec || getCodeVideoTotalDuration(descriptor.spec),
  );
  return {
    id: createVideoEditId("cv"),
    sourceType: "code-video",
    name: descriptor.title || descriptor.spec.title || "Code Video",
    codeVideoSpec: descriptor.spec,
    codeVideoMediaAssets: mediaAssets,
    naturalDurationSec: roundTime(duration),
    startSec: 0,
    trimStartSec: 0,
    trimEndSec: roundTime(duration),
    durationSec: roundTime(duration),
    speed: 1,
    volume: 1,
    muted: false,
    fitMode: "contain",
    filter: "none",
  };
}

export function createVideoClipFromMedia(input: {
  id?: string;
  sourceType: "video" | "image";
  name: string;
  url: string;
  durationSec?: number;
  fitMode?: VideoEditFitMode;
  filter?: VideoEditFilter;
  speed?: VideoEditSpeed;
}): VideoClip {
  const isImage = input.sourceType === "image";
  const clipDuration = roundTime(
    Math.max(
      MIN_CLIP_DURATION_SEC,
      input.durationSec ?? (isImage ? DEFAULT_IMAGE_CLIP_DURATION_SEC : 5),
    ),
  );
  // Images can be trimmed/extended up to 30s without re-uploading.
  const naturalDuration = isImage ? Math.max(30, clipDuration) : clipDuration;
  const speed = normalizeSpeed(input.speed ?? 1);
  return {
    id: input.id || createVideoEditId(isImage ? "img" : "vid"),
    sourceType: input.sourceType,
    name: input.name || (isImage ? "Image" : "Video"),
    url: input.url,
    naturalDurationSec: roundTime(naturalDuration),
    startSec: 0,
    trimStartSec: 0,
    trimEndSec: clipDuration,
    durationSec: computeEffectiveVideoDuration(0, clipDuration, speed),
    speed,
    volume: isImage ? 0 : 1,
    muted: isImage,
    fitMode: input.fitMode ?? "cover",
    filter: normalizeFilter(input.filter),
  };
}

export function createAudioClip(input: {
  id?: string;
  sourceType?: AudioClip["sourceType"];
  name: string;
  url: string;
  durationSec: number;
  startSec?: number;
  volume?: number;
  licenseMeta?: AudioClip["licenseMeta"];
}): AudioClip {
  const dur = roundTime(Math.max(MIN_CLIP_DURATION_SEC, input.durationSec));
  return {
    id: input.id || createVideoEditId("aud"),
    sourceType: input.sourceType ?? "local",
    name: input.name || "Audio",
    url: input.url,
    naturalDurationSec: dur,
    startSec: roundTime(Math.max(0, input.startSec ?? 0)),
    trimStartSec: 0,
    durationSec: dur,
    volume: clamp(input.volume ?? 0.85, 0, 1),
    muted: false,
    licenseMeta: input.licenseMeta,
  };
}

export function addClip(
  project: VideoEditProject,
  clip: VideoClip | AudioClip | TextOverlayClip,
  track?: VideoEditTrackKind,
): VideoEditProject {
  const inferredTrack: VideoEditTrackKind =
    track ??
    ("text" in clip
      ? "overlay"
      : "fitMode" in clip
        ? "video"
        : "audio");

  if (inferredTrack === "video") {
    return recomputeProjectDuration({
      ...project,
      tracks: {
        ...project.tracks,
        videoTrack: [...project.tracks.videoTrack, clip as VideoClip],
      },
    });
  }
  if (inferredTrack === "audio") {
    return recomputeProjectDuration({
      ...project,
      tracks: {
        ...project.tracks,
        audioTrack: [...project.tracks.audioTrack, clip as AudioClip],
      },
    });
  }
  return recomputeProjectDuration({
    ...project,
    tracks: {
      ...project.tracks,
      overlayTrack: [...project.tracks.overlayTrack, clip as TextOverlayClip],
    },
  });
}

export function addTextOverlay(
  project: VideoEditProject,
  overlay: Omit<TextOverlayClip, "id"> & { id?: string },
): VideoEditProject {
  const fullOverlay: TextOverlayClip = {
    id: overlay.id || createVideoEditId("txt"),
    text: overlay.text,
    startSec: roundTime(Math.max(0, overlay.startSec)),
    durationSec: roundTime(Math.max(MIN_CLIP_DURATION_SEC, overlay.durationSec)),
    x: clamp(overlay.x, 0.05, 0.95),
    y: clamp(overlay.y, 0.05, 0.95),
    fontSize: clamp(Math.round(overlay.fontSize || 42), 16, 96),
    color: overlay.color || "#f4f4f5",
    bgStyle: overlay.bgStyle || "pill",
    animation: overlay.animation || "fade",
  };
  return addClip(project, fullOverlay, "overlay");
}

export function updateTextOverlay(
  project: VideoEditProject,
  overlayId: string,
  patch: Partial<Omit<TextOverlayClip, "id">>,
): VideoEditProject {
  let changed = false;
  const nextOverlays = project.tracks.overlayTrack.map((item) => {
    if (item.id !== overlayId) return item;
    changed = true;
    return { ...item, ...patch };
  });
  if (!changed) return project;
  return recomputeProjectDuration({
    ...project,
    tracks: {
      ...project.tracks,
      overlayTrack: nextOverlays,
    },
  });
}

/**
 * Splits a selected video or audio clip cleanly at the given timeline timeSec.
 * Returns the original project unchanged if timeSec does not fall safely inside the clip.
 */
export function splitClipAtTime(
  project: VideoEditProject,
  track: "video" | "audio",
  clipId: string,
  timeSec: number,
): VideoEditProject {
  const safeTime = roundTime(timeSec);

  if (track === "video") {
    const idx = project.tracks.videoTrack.findIndex((c) => c.id === clipId);
    if (idx === -1) return project;
    const clip = project.tracks.videoTrack[idx]!;
    const offsetInTimeline = safeTime - clip.startSec;
    if (
      offsetInTimeline < MIN_CLIP_DURATION_SEC ||
      clip.durationSec - offsetInTimeline < MIN_CLIP_DURATION_SEC
    ) {
      return project;
    }

    const splitSourceTime = roundTime(
      clip.trimStartSec + offsetInTimeline * clip.speed,
    );
    if (
      splitSourceTime <= clip.trimStartSec + 0.05 ||
      splitSourceTime >= clip.trimEndSec - 0.05
    ) {
      return project;
    }

    const firstHalf: VideoClip = {
      ...clip,
      trimEndSec: splitSourceTime,
      durationSec: computeEffectiveVideoDuration(
        clip.trimStartSec,
        splitSourceTime,
        clip.speed,
      ),
    };
    const secondHalf: VideoClip = {
      ...clip,
      id: createVideoEditId(clip.sourceType === "code-video" ? "cv" : "vid"),
      trimStartSec: splitSourceTime,
      trimEndSec: clip.trimEndSec,
      durationSec: computeEffectiveVideoDuration(
        splitSourceTime,
        clip.trimEndSec,
        clip.speed,
      ),
    };

    const nextTrack = [
      ...project.tracks.videoTrack.slice(0, idx),
      firstHalf,
      secondHalf,
      ...project.tracks.videoTrack.slice(idx + 1),
    ];

    return recomputeProjectDuration({
      ...project,
      tracks: {
        ...project.tracks,
        videoTrack: nextTrack,
      },
    });
  }

  // Audio clip split
  const idx = project.tracks.audioTrack.findIndex((c) => c.id === clipId);
  if (idx === -1) return project;
  const clip = project.tracks.audioTrack[idx]!;
  const offset = roundTime(safeTime - clip.startSec);
  if (
    offset < MIN_CLIP_DURATION_SEC ||
    clip.durationSec - offset < MIN_CLIP_DURATION_SEC
  ) {
    return project;
  }

  const firstHalf: AudioClip = {
    ...clip,
    durationSec: offset,
  };
  const secondHalf: AudioClip = {
    ...clip,
    id: createVideoEditId("aud"),
    startSec: roundTime(clip.startSec + offset),
    trimStartSec: roundTime(clip.trimStartSec + offset),
    durationSec: roundTime(clip.durationSec - offset),
  };

  const nextAudio = [
    ...project.tracks.audioTrack.slice(0, idx),
    firstHalf,
    secondHalf,
    ...project.tracks.audioTrack.slice(idx + 1),
  ];

  return recomputeProjectDuration({
    ...project,
    tracks: {
      ...project.tracks,
      audioTrack: nextAudio,
    },
  });
}

export function trimClip(
  project: VideoEditProject,
  track: "video" | "audio",
  clipId: string,
  trimStartSec: number,
  trimEndSec?: number,
): VideoEditProject {
  if (track === "video") {
    let changed = false;
    const nextVideo = project.tracks.videoTrack.map((clip) => {
      if (clip.id !== clipId) return clip;
      changed = true;
      const maxSource = Math.max(
        clip.naturalDurationSec,
        trimEndSec ?? clip.trimEndSec,
        MIN_CLIP_DURATION_SEC,
      );
      const nextStart = roundTime(
        clamp(trimStartSec, 0, Math.max(0, maxSource - MIN_CLIP_DURATION_SEC)),
      );
      const rawEnd = trimEndSec ?? clip.trimEndSec;
      const nextEnd = roundTime(
        clamp(rawEnd, nextStart + MIN_CLIP_DURATION_SEC, maxSource),
      );
      return {
        ...clip,
        trimStartSec: nextStart,
        trimEndSec: nextEnd,
        durationSec: computeEffectiveVideoDuration(nextStart, nextEnd, clip.speed),
      };
    });
    if (!changed) return project;
    return recomputeProjectDuration({
      ...project,
      tracks: {
        ...project.tracks,
        videoTrack: nextVideo,
      },
    });
  }

  let changed = false;
  const nextAudio = project.tracks.audioTrack.map((clip) => {
    if (clip.id !== clipId) return clip;
    changed = true;
    const nextTrimStart = roundTime(
      clamp(trimStartSec, 0, Math.max(0, clip.naturalDurationSec - MIN_CLIP_DURATION_SEC)),
    );
    const maxAvail = Math.max(MIN_CLIP_DURATION_SEC, clip.naturalDurationSec - nextTrimStart);
    const targetEnd = trimEndSec ?? nextTrimStart + clip.durationSec;
    const nextDur = roundTime(
      clamp(targetEnd - nextTrimStart, MIN_CLIP_DURATION_SEC, maxAvail),
    );
    return {
      ...clip,
      trimStartSec: nextTrimStart,
      durationSec: nextDur,
    };
  });
  if (!changed) return project;
  return recomputeProjectDuration({
    ...project,
    tracks: {
      ...project.tracks,
      audioTrack: nextAudio,
    },
  });
}

export function reorderClip(
  project: VideoEditProject,
  clipId: string,
  directionOrIndex: "left" | "right" | number,
): VideoEditProject {
  const track = project.tracks.videoTrack;
  const fromIdx = track.findIndex((c) => c.id === clipId);
  if (fromIdx === -1) return project;

  const toIdx =
    typeof directionOrIndex === "number"
      ? clamp(Math.round(directionOrIndex), 0, track.length - 1)
      : directionOrIndex === "left"
        ? Math.max(0, fromIdx - 1)
        : Math.min(track.length - 1, fromIdx + 1);

  if (toIdx === fromIdx) return project;

  const nextTrack = [...track];
  const [moved] = nextTrack.splice(fromIdx, 1);
  if (!moved) return project;
  nextTrack.splice(toIdx, 0, moved);

  return recomputeProjectDuration({
    ...project,
    tracks: {
      ...project.tracks,
      videoTrack: nextTrack,
    },
  });
}

export function deleteClip(
  project: VideoEditProject,
  track: VideoEditTrackKind,
  clipId: string,
): VideoEditProject {
  if (track === "video") {
    const nextVideo = project.tracks.videoTrack.filter((c) => c.id !== clipId);
    if (nextVideo.length === project.tracks.videoTrack.length) return project;
    return recomputeProjectDuration({
      ...project,
      tracks: { ...project.tracks, videoTrack: nextVideo },
    });
  }
  if (track === "overlay") {
    const nextOverlay = project.tracks.overlayTrack.filter((c) => c.id !== clipId);
    if (nextOverlay.length === project.tracks.overlayTrack.length) return project;
    return recomputeProjectDuration({
      ...project,
      tracks: { ...project.tracks, overlayTrack: nextOverlay },
    });
  }
  const nextAudio = project.tracks.audioTrack.filter((c) => c.id !== clipId);
  if (nextAudio.length === project.tracks.audioTrack.length) return project;
  return recomputeProjectDuration({
    ...project,
    tracks: { ...project.tracks, audioTrack: nextAudio },
  });
}

export function duplicateClip(
  project: VideoEditProject,
  track: VideoEditTrackKind,
  clipId: string,
): VideoEditProject {
  if (track === "video") {
    const idx = project.tracks.videoTrack.findIndex((c) => c.id === clipId);
    if (idx === -1) return project;
    const orig = project.tracks.videoTrack[idx]!;
    const copy: VideoClip = {
      ...orig,
      id: createVideoEditId("vid"),
      name: `${orig.name} (2)`,
    };
    const nextVideo = [
      ...project.tracks.videoTrack.slice(0, idx + 1),
      copy,
      ...project.tracks.videoTrack.slice(idx + 1),
    ];
    return recomputeProjectDuration({
      ...project,
      tracks: { ...project.tracks, videoTrack: nextVideo },
    });
  }

  if (track === "overlay") {
    const idx = project.tracks.overlayTrack.findIndex((c) => c.id === clipId);
    if (idx === -1) return project;
    const orig = project.tracks.overlayTrack[idx]!;
    const copy: TextOverlayClip = {
      ...orig,
      id: createVideoEditId("txt"),
      startSec: roundTime(orig.startSec + orig.durationSec),
    };
    return recomputeProjectDuration({
      ...project,
      tracks: {
        ...project.tracks,
        overlayTrack: [...project.tracks.overlayTrack, copy],
      },
    });
  }

  const idx = project.tracks.audioTrack.findIndex((c) => c.id === clipId);
  if (idx === -1) return project;
  const orig = project.tracks.audioTrack[idx]!;
  const copy: AudioClip = {
    ...orig,
    id: createVideoEditId("aud"),
    name: `${orig.name} (2)`,
    startSec: roundTime(orig.startSec + orig.durationSec),
  };
  return recomputeProjectDuration({
    ...project,
    tracks: {
      ...project.tracks,
      audioTrack: [...project.tracks.audioTrack, copy],
    },
  });
}

export function updateClipSpeed(
  project: VideoEditProject,
  clipId: string,
  speed: VideoEditSpeed,
): VideoEditProject {
  const safeSpeed = normalizeSpeed(speed);
  let changed = false;
  const nextVideo = project.tracks.videoTrack.map((clip) => {
    if (clip.id !== clipId) return clip;
    changed = true;
    return {
      ...clip,
      speed: safeSpeed,
      durationSec: computeEffectiveVideoDuration(
        clip.trimStartSec,
        clip.trimEndSec,
        safeSpeed,
      ),
    };
  });
  if (!changed) return project;
  return recomputeProjectDuration({
    ...project,
    tracks: { ...project.tracks, videoTrack: nextVideo },
  });
}

export function updateClipFilter(
  project: VideoEditProject,
  clipId: string,
  filter: VideoEditFilter,
): VideoEditProject {
  const safeFilter = normalizeFilter(filter);
  let changed = false;
  const nextVideo = project.tracks.videoTrack.map((clip) => {
    if (clip.id !== clipId) return clip;
    changed = true;
    return { ...clip, filter: safeFilter };
  });
  if (!changed) return project;
  return {
    ...project,
    tracks: { ...project.tracks, videoTrack: nextVideo },
  };
}

export function updateClipFitMode(
  project: VideoEditProject,
  clipId: string,
  fitMode: VideoEditFitMode,
): VideoEditProject {
  let changed = false;
  const nextVideo = project.tracks.videoTrack.map((clip) => {
    if (clip.id !== clipId) return clip;
    changed = true;
    return { ...clip, fitMode };
  });
  if (!changed) return project;
  return {
    ...project,
    tracks: { ...project.tracks, videoTrack: nextVideo },
  };
}

export function updateClipAudioSettings(
  project: VideoEditProject,
  track: "video" | "audio",
  clipId: string,
  patch: { volume?: number; muted?: boolean; startSec?: number },
): VideoEditProject {
  if (track === "video") {
    let changed = false;
    const nextVideo = project.tracks.videoTrack.map((clip) => {
      if (clip.id !== clipId) return clip;
      changed = true;
      return {
        ...clip,
        volume:
          patch.volume !== undefined
            ? clamp(patch.volume, 0, 1)
            : clip.volume,
        muted: patch.muted !== undefined ? Boolean(patch.muted) : clip.muted,
      };
    });
    if (!changed) return project;
    return {
      ...project,
      tracks: { ...project.tracks, videoTrack: nextVideo },
    };
  }

  let changed = false;
  const nextAudio = project.tracks.audioTrack.map((clip) => {
    if (clip.id !== clipId) return clip;
    changed = true;
    return {
      ...clip,
      volume:
        patch.volume !== undefined ? clamp(patch.volume, 0, 1) : clip.volume,
      muted: patch.muted !== undefined ? Boolean(patch.muted) : clip.muted,
      startSec:
        patch.startSec !== undefined
          ? roundTime(Math.max(0, patch.startSec))
          : clip.startSec,
    };
  });
  if (!changed) return project;
  return recomputeProjectDuration({
    ...project,
    tracks: { ...project.tracks, audioTrack: nextAudio },
  });
}

export function findVideoClipAtTime(
  project: VideoEditProject,
  timeSec: number,
): { clip: VideoClip; localSourceSec: number } | null {
  const t = Math.max(0, timeSec);
  for (const clip of project.tracks.videoTrack) {
    const end = clip.startSec + clip.durationSec;
    if (t >= clip.startSec && t < end) {
      const localTimelineSec = t - clip.startSec;
      const localSourceSec = Math.min(
        clip.trimEndSec,
        clip.trimStartSec + localTimelineSec * clip.speed,
      );
      return { clip, localSourceSec };
    }
  }
  const last = project.tracks.videoTrack[project.tracks.videoTrack.length - 1];
  if (last && t >= last.startSec + last.durationSec) {
    return { clip: last, localSourceSec: last.trimEndSec };
  }
  return null;
}
