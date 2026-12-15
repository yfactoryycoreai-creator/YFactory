export type CodeVideoAspectRatio = "9:16" | "16:9" | "1:1";

export type CodeVideoQuality = "720p" | "1080p";

export type CodeVideoTransition =
  | "fade"
  | "slide-up"
  | "slide-left"
  | "zoom"
  | "wipe"
  | "none";

export type CodeVideoKenBurns =
  | "zoom-in"
  | "zoom-out"
  | "pan-left"
  | "pan-right"
  | "none";

export type CodeVideoTextAnimation =
  | "fade-up"
  | "typewriter"
  | "scale-pop"
  | "slide-in"
  | "highlight-box"
  | "none";

export type CodeVideoPalette = {
  primary: string;
  accent: string;
  text: string;
  mutedText: string;
  surface: string;
  background: string;
};

export type CodeVideoBackground =
  | { type: "solid"; color: string }
  | {
      type: "gradient";
      colors: string[];
      angle?: number;
      animate?: boolean;
    }
  | {
      type: "grid";
      color: string;
      gridColor?: string;
      accentColor?: string;
      animate?: boolean;
    }
  | {
      type: "particles";
      color: string;
      particleColor?: string;
      count?: number;
    }
  | {
      type: "image";
      src: string;
      assetRef?: string;
      dim?: number;
      vignette?: boolean | number;
      kenBurns?: CodeVideoKenBurns;
    };

export type CodeVideoTextLayer = {
  type: "text";
  text: string;
  x?: number;
  y?: number;
  maxWidth?: number;
  fontSize?: number;
  fontWeight?: 400 | 500 | 600 | 700 | 800;
  color?: string;
  align?: "auto" | "left" | "center" | "right";
  animation?: CodeVideoTextAnimation;
  delaySec?: number;
  durationSec?: number;
  lineHeight?: number;
  highlightColor?: string;
  pill?:
    | boolean
    | {
        bg?: string;
        color?: string;
        borderColor?: string;
        radius?: number;
      };
};

export type CodeVideoImageLayer = {
  type: "image";
  src: string;
  assetRef?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  radius?: number;
  fit?: "cover" | "contain";
  kenBurns?: CodeVideoKenBurns;
  dim?: number;
  vignette?: boolean | number;
  borderColor?: string;
  animation?: "fade" | "scale-pop" | "slide-up" | "none";
  delaySec?: number;
};

export type CodeVideoShapeLayer = {
  type: "shape";
  shape: "rect" | "circle" | "pill" | "ring";
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  color?: string;
  strokeColor?: string;
  strokeWidth?: number;
  opacity?: number;
  radius?: number;
  animation?: "fade" | "scale-pop" | "pulse" | "float" | "spin" | "none";
  delaySec?: number;
};

export type CodeVideoBadgeLayer = {
  type: "badge";
  text: string;
  x?: number;
  y?: number;
  bg?: string;
  color?: string;
  borderColor?: string;
  animation?: "fade-up" | "scale-pop" | "slide-in" | "none";
  delaySec?: number;
};

export type CodeVideoDividerLayer = {
  type: "divider";
  x?: number;
  y?: number;
  width?: number;
  thickness?: number;
  color?: string;
  animation?: "expand" | "fade" | "none";
  delaySec?: number;
};

export type CodeVideoProgressBarLayer = {
  type: "progress-bar";
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  value?: number | "scene" | "video";
  trackColor?: string;
  fillColor?: string;
  label?: string;
  delaySec?: number;
};

export type CodeVideoCodeCardLayer = {
  type: "code-card";
  title?: string;
  language?: string;
  code: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  highlightLines?: number[];
  animation?: "fade-up" | "typewriter" | "scale-pop" | "none";
  delaySec?: number;
};

export type CodeVideoChartItem = {
  label: string;
  value: number;
  max?: number;
  unit?: string;
  color?: string;
};

export type CodeVideoChartLayer = {
  type: "chart";
  chartType?: "bar" | "counter";
  title?: string;
  items: CodeVideoChartItem[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  delaySec?: number;
};

export type CodeVideoSubtitleLayer = {
  type: "subtitle";
  text: string;
  startSec?: number;
  endSec?: number;
  y?: number;
  bg?: string;
  color?: string;
};

export type CodeVideoScriptLayer = {
  type: "script";
  code: string;
};

export type CodeVideoLayer =
  | CodeVideoTextLayer
  | CodeVideoImageLayer
  | CodeVideoShapeLayer
  | CodeVideoBadgeLayer
  | CodeVideoDividerLayer
  | CodeVideoProgressBarLayer
  | CodeVideoCodeCardLayer
  | CodeVideoChartLayer
  | CodeVideoSubtitleLayer
  | CodeVideoScriptLayer;

export type CodeVideoScene = {
  id: string;
  durationSec: number;
  transitionIn: CodeVideoTransition;
  backgroundOverride?: CodeVideoBackground;
  layers: CodeVideoLayer[];
  customScript?: string;
};

export type CodeVideoAudioMode = "none" | "ambient" | "chime";

export type CodeVideoSpec = {
  version: number;
  title: string;
  aspectRatio: CodeVideoAspectRatio;
  fps: number;
  palette: CodeVideoPalette;
  background: CodeVideoBackground;
  scenes: CodeVideoScene[];
  customScript?: string;
  audio?: {
    mode?: CodeVideoAudioMode;
  };
};

export type CodeVideoMediaAsset = {
  id: string;
  url: string;
  label?: string;
  source: "attachment" | "generated" | "story";
};

export type CodeVideoClipDescriptor = {
  kind: "yfactory-code-video-clip";
  version: 1;
  title: string;
  aspectRatio: CodeVideoAspectRatio;
  fps: number;
  durationSec: number;
  sceneCount: number;
  spec: CodeVideoSpec;
};

export const DEFAULT_CODE_VIDEO_PALETTE: CodeVideoPalette = {
  primary: "#f0b24a",
  accent: "#ffd584",
  text: "#f4f4f5",
  mutedText: "#a1a1aa",
  surface: "#202024",
  background: "#141416",
};

export function getCodeVideoDimensions(
  aspectRatio: CodeVideoAspectRatio,
  quality: CodeVideoQuality = "720p",
): { width: number; height: number } {
  const isHd = quality === "1080p";
  switch (aspectRatio) {
    case "16:9":
      return isHd ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
    case "1:1":
      return isHd ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
    case "9:16":
    default:
      return isHd ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
}

export function getCodeVideoTotalDuration(spec: CodeVideoSpec): number {
  return spec.scenes.reduce((sum, scene) => sum + Math.max(0.5, scene.durationSec), 0);
}

export function buildCodeVideoClipDescriptor(spec: CodeVideoSpec): CodeVideoClipDescriptor {
  return {
    kind: "yfactory-code-video-clip",
    version: 1,
    title: spec.title,
    aspectRatio: spec.aspectRatio,
    fps: spec.fps,
    durationSec: getCodeVideoTotalDuration(spec),
    sceneCount: spec.scenes.length,
    spec,
  };
}
