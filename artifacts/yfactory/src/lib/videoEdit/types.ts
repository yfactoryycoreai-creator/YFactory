import type {
  CodeVideoAspectRatio,
  CodeVideoClipDescriptor,
  CodeVideoMediaAsset,
  CodeVideoSpec,
} from "../codeVideo/types";

export const MAX_HISTORY = 30;
export const DEFAULT_IMAGE_CLIP_DURATION_SEC = 3.5;
export const MIN_CLIP_DURATION_SEC = 0.25;
export const DEFAULT_VIDEO_EDIT_FPS = 30 as const;

export type VideoEditAspectRatio = CodeVideoAspectRatio; // "9:16" | "16:9" | "1:1"
export type VideoEditQuality = "720p" | "1080p";
export type VideoEditSpeed = 0.5 | 0.75 | 1 | 1.25 | 1.5 | 2;
export type VideoEditFitMode = "cover" | "contain";
export type VideoEditFilter =
  | "none"
  | "cinematic"
  | "warm-gold"
  | "noir"
  | "vivid"
  | "cool";

export const VIDEO_EDIT_SPEEDS: readonly VideoEditSpeed[] = [
  0.5, 0.75, 1, 1.25, 1.5, 2,
] as const;

export const VIDEO_EDIT_FILTERS: readonly VideoEditFilter[] = [
  "none",
  "cinematic",
  "warm-gold",
  "noir",
  "vivid",
  "cool",
] as const;

export type VideoClipSourceType = "video" | "image" | "code-video";

export type VideoClip = {
  id: string;
  sourceType: VideoClipSourceType;
  name: string;
  /** Object URL, data URL, or remote URL for "video" / "image" clips. */
  url?: string;
  /** Native Code Video specification for "code-video" clips. */
  codeVideoSpec?: CodeVideoSpec;
  /** Optional media assets referenced inside codeVideoSpec. */
  codeVideoMediaAssets?: CodeVideoMediaAsset[];
  /** Natural full duration of the underlying source in seconds. */
  naturalDurationSec: number;
  /** Timeline start position in seconds (sequentially packed on videoTrack). */
  startSec: number;
  /** In-point within the source media in seconds. */
  trimStartSec: number;
  /** Out-point within the source media in seconds. */
  trimEndSec: number;
  /** Effective timeline duration in seconds = (trimEndSec - trimStartSec) / speed. */
  durationSec: number;
  speed: VideoEditSpeed;
  volume: number; // 0..1
  muted: boolean;
  fitMode: VideoEditFitMode;
  filter: VideoEditFilter;
};

export type TextOverlayBgStyle = "none" | "pill" | "box";
export type TextOverlayAnimation = "none" | "fade" | "pop" | "slide-up";

export type TextOverlayClip = {
  id: string;
  text: string;
  startSec: number;
  durationSec: number;
  /** Normalized 0..1 horizontal center position. */
  x: number;
  /** Normalized 0..1 vertical center position. */
  y: number;
  /** Font size in reference 720p pixels (18..96). */
  fontSize: number;
  color: string;
  bgStyle: TextOverlayBgStyle;
  animation: TextOverlayAnimation;
};

export type AudioClipSourceType = "local" | "remote-sfx" | "synth";

/** Attribution metadata kept ready for Phase 2 Openverse SFX integration. */
export type AudioClipLicenseMeta = {
  provider?: string;
  license?: string;
  creator?: string;
  attributionUrl?: string;
};

export type AudioClip = {
  id: string;
  sourceType: AudioClipSourceType;
  name: string;
  url: string;
  naturalDurationSec: number;
  startSec: number;
  trimStartSec: number;
  durationSec: number;
  volume: number; // 0..1
  muted: boolean;
  licenseMeta?: AudioClipLicenseMeta;
};

export type VideoEditTracks = {
  videoTrack: VideoClip[];
  overlayTrack: TextOverlayClip[];
  audioTrack: AudioClip[];
};

export type VideoEditProject = {
  id: string;
  title: string;
  aspectRatio: VideoEditAspectRatio;
  fps: 30;
  durationSec: number;
  tracks: VideoEditTracks;
};

export type VideoEditTrackKind = "video" | "overlay" | "audio";

export type VideoEditSelection = {
  track: VideoEditTrackKind;
  id: string;
} | null;

export type VideoEditState = {
  project: VideoEditProject;
  past: VideoEditProject[];
  future: VideoEditProject[];
  selection: VideoEditSelection;
  playheadSec: number;
  dirty: boolean;
};

export type VideoEditStudioSeed = {
  title?: string;
  aspectRatio?: VideoEditAspectRatio;
  codeVideoClip?: CodeVideoClipDescriptor;
  codeVideoMediaAssets?: CodeVideoMediaAsset[];
  initialProject?: VideoEditProject;
};

export function getVideoEditDimensions(
  aspectRatio: VideoEditAspectRatio,
  quality: VideoEditQuality = "720p",
): { width: number; height: number } {
  const hd = quality === "1080p";
  switch (aspectRatio) {
    case "16:9":
      return hd ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
    case "1:1":
      return hd ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
    case "9:16":
    default:
      return hd ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
}

export function getFilterCssString(filter: VideoEditFilter): string {
  switch (filter) {
    case "cinematic":
      return "contrast(1.12) saturate(0.88) brightness(0.96)";
    case "warm-gold":
      return "sepia(0.26) saturate(1.22) contrast(1.05) brightness(1.03)";
    case "noir":
      return "grayscale(1) contrast(1.25) brightness(0.95)";
    case "vivid":
      return "saturate(1.38) contrast(1.08) brightness(1.02)";
    case "cool":
      return "hue-rotate(-14deg) saturate(1.08) contrast(1.05) brightness(0.98)";
    case "none":
    default:
      return "none";
  }
}
