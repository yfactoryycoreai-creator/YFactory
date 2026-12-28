import Dexie, { type Table } from "dexie";
import type { TimelineStep } from "@/lib/streaming/timelineNormalizer";

export const YMOTION_DB_NAME = "yfactory_ymotion_v1";

export type YMotionPipeline = "documentary" | "explainer" | "cinematic";
export type YMotionAspectRatio = "9:16" | "16:9" | "1:1";
export type YMotionLanguage = "ar" | "fr" | "en";
export type YMotionStage =
  | "draft"
  | "researching"
  | "script_review"
  | "producing"
  | "ready";
export type YMotionMotionStyle =
  | "zoom_in"
  | "zoom_out"
  | "pan_left"
  | "pan_right"
  | "kinetic_text";
export type YMotionMediaType = "image" | "kinetic" | "video" | "external_job";
export type YMotionSceneStatus = "pending" | "ready" | "error";
export type YMotionRole = "researcher" | "writer" | "producer" | "editor";

export type YMotionEngine =
  | "animejs"
  | "three3d"
  | "three_anime"
  | "canvas2d"
  | "lottie"
  | "freecode";

export type YMotionTemplateId =
  | "rtl_kinetic_hero"
  | "anime_speed_impact"
  | "cyber_hud_stats"
  | "luxury_product_ad"
  | "cinematic_story_card"
  | "three_orbit_showcase"
  | "explainer_split_steps"
  | "data_bar_race"
  | "quote_editorial_reel"
  | "news_ticker_brief"
  | "lottie_badge_overlay"
  | "hybrid_video_overlay";

export type YMotionAudioPresetId =
  | "cinematic_thriller"
  | "anime_action"
  | "modern_tech_ad"
  | "emotional_story"
  | "minimal_corporate"
  | "ambient_scifi"
  | "custom_code";

export type YMotionSfxKind =
  | "hit"
  | "anime_impact"
  | "whoosh"
  | "chime"
  | "riser";

export type YMotionAudioCue = {
  id: string;
  timeSec: number;
  sfx: YMotionSfxKind;
  gain: number;
  sceneId?: string;
};

export type YMotionAudioConfig = {
  presetId: YMotionAudioPresetId;
  bpm: number;
  musicalKey: string;
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  voiceoverVolume: number; // 0..1
  audioReactive: boolean;
  useSmplrInstruments: boolean;
  customCode?: string;
  voiceoverName?: string;
  voiceoverDataUrl?: string;
  cues: YMotionAudioCue[];
};

export type YMotionFreeCodeMode = "html" | "svg" | "three" | "remotion" | "manim";

export type YMotionMediaCandidate = {
  url: string;
  thumbUrl: string;
  title: string;
  source: string;
  credit?: string;
};

export type YMotionScene = {
  id: string;
  index: number;
  durationSec: number;
  narration: string;
  caption: string;
  visualQuery: string;
  visualPrompt: string;
  motionStyle: YMotionMotionStyle;
  accentColor: string;
  mediaType: YMotionMediaType;
  mediaUrl?: string;
  mediaCredit?: string;
  mediaCandidates?: YMotionMediaCandidate[];
  status: YMotionSceneStatus;
  errorMessage?: string;
  // Studio Multi-Engine + Hybrid Layering extensions
  engine?: YMotionEngine;
  templateId?: YMotionTemplateId;
  backgroundVideoUrl?: string;
  backgroundVideoName?: string;
  lottieJson?: string;
  freeCodeMode?: YMotionFreeCodeMode;
  freeCode?: string;
  audioCue?: YMotionSfxKind;
};

export type YMotionStoryBible = {
  styleNotes: string;
  characters: Array<{ name: string; visualDescription: string }>;
};

export type YMotionActivityEntry = {
  id: string;
  role: YMotionRole;
  message: string;
  costEstimate?: string;
  timestamp: number;
};

export type YMotionResearchSource = {
  title: string;
  url: string;
};

export type YMotionToolId =
  | "auto"
  | "canvas2d"
  | "three3d"
  | "anime_fx"
  | "kinetic_text"
  | "audio_sfx";

export type YMotionProject = {
  id: string;
  title: string;
  topic: string;
  pipeline: YMotionPipeline;
  aspectRatio: YMotionAspectRatio;
  language: YMotionLanguage;
  stage: YMotionStage;
  targetDurationSec?: number;
  defaultEngine?: YMotionEngine;
  selectedTools?: YMotionToolId[];
  generatedHtml?: string;
  providerId?: string;
  modelName?: string;
  audioConfig?: YMotionAudioConfig;
  researchSummary: string;
  researchSources: YMotionResearchSource[];
  storyBible: YMotionStoryBible;
  scenes: YMotionScene[];
  activityLog: YMotionActivityEntry[];
  timelineSteps?: TimelineStep[];
  sourceStoryId?: string;
  createdAt: number;
  updatedAt: number;
};

export type YMotionLibraryItemKind = "exported" | "project" | "imported";

export type YMotionLibraryItem = {
  id: string;
  kind: YMotionLibraryItemKind;
  title: string;
  prompt?: string;
  projectId?: string;
  durationSec: number;
  aspectRatio: YMotionAspectRatio;
  engine: YMotionEngine;
  selectedTools?: YMotionToolId[];
  generatedHtml?: string;
  timelineSteps?: TimelineStep[];
  mimeType: string;
  sizeBytes: number;
  posterDataUrl?: string;
  blob?: Blob;
  createdAt: number;
  updatedAt: number;
};

export class YMotionDatabase extends Dexie {
  projects!: Table<YMotionProject, string>;
  libraryItems!: Table<YMotionLibraryItem, string>;

  constructor() {
    super(YMOTION_DB_NAME);
    this.version(1).stores({
      projects: "id, pipeline, stage, updatedAt",
    });
    this.version(2).stores({
      projects: "id, pipeline, stage, updatedAt",
      libraryItems: "id, kind, projectId, updatedAt, createdAt",
    });
  }
}

export const ymotionDb = new YMotionDatabase();

export function createYMotionId(prefix = "ym"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultAudioConfig(
  presetId: YMotionAudioPresetId = "modern_tech_ad",
): YMotionAudioConfig {
  const bpmByPreset: Record<YMotionAudioPresetId, number> = {
    cinematic_thriller: 92,
    anime_action: 148,
    modern_tech_ad: 122,
    emotional_story: 76,
    minimal_corporate: 112,
    ambient_scifi: 84,
    custom_code: 120,
  };
  const keyByPreset: Record<YMotionAudioPresetId, string> = {
    cinematic_thriller: "D minor",
    anime_action: "E minor",
    modern_tech_ad: "C minor",
    emotional_story: "G major",
    minimal_corporate: "F major",
    ambient_scifi: "A minor",
    custom_code: "C minor",
  };
  return {
    presetId,
    bpm: bpmByPreset[presetId] ?? 120,
    musicalKey: keyByPreset[presetId] ?? "C minor",
    musicVolume: 0.78,
    sfxVolume: 0.85,
    voiceoverVolume: 1.0,
    audioReactive: true,
    useSmplrInstruments: presetId === "emotional_story" || presetId === "cinematic_thriller",
    cues: [],
  };
}

export function createActivityEntry(
  role: YMotionRole,
  message: string,
  costEstimate = "$0.00",
): YMotionActivityEntry {
  return {
    id: createYMotionId("log"),
    role,
    message,
    costEstimate,
    timestamp: Date.now(),
  };
}

export function createBlankScene(
  index: number,
  options?: {
    pipeline?: YMotionPipeline;
    language?: YMotionLanguage;
    accentColor?: string;
    engine?: YMotionEngine;
    templateId?: YMotionTemplateId;
    durationSec?: number;
  },
): YMotionScene {
  const isExplainer = options?.pipeline === "explainer";
  const lang = options?.language ?? "en";
  const engine: YMotionEngine =
    options?.engine ?? (isExplainer ? "animejs" : "canvas2d");
  const templateId: YMotionTemplateId =
    options?.templateId ??
    (engine === "three_anime"
      ? "anime_speed_impact"
      : engine === "three3d"
        ? "three_orbit_showcase"
        : engine === "animejs"
          ? "rtl_kinetic_hero"
          : "cinematic_story_card");

  const defaultCaption =
    lang === "ar"
      ? `مشهد ${index + 1}`
      : lang === "fr"
        ? `Scène ${index + 1}`
        : `Scene ${index + 1}`;

  return {
    id: createYMotionId("scn"),
    index,
    durationSec: options?.durationSec ?? 10,
    narration: "",
    caption: defaultCaption,
    visualQuery: "",
    visualPrompt: "",
    motionStyle: isExplainer ? "kinetic_text" : "zoom_in",
    accentColor: options?.accentColor ?? "#d9941e",
    mediaType: isExplainer ? "kinetic" : "image",
    status: "ready",
    engine,
    templateId,
    audioCue: index === 0 ? "hit" : "whoosh",
  };
}

export function createDraftProject(input: {
  topic: string;
  pipeline: YMotionPipeline;
  aspectRatio: YMotionAspectRatio;
  language: YMotionLanguage;
  title?: string;
  targetDurationSec?: number;
  defaultEngine?: YMotionEngine;
  audioPresetId?: YMotionAudioPresetId;
}): YMotionProject {
  const now = Date.now();
  const cleanTopic = input.topic.trim();
  const title = (input.title ?? cleanTopic).trim().slice(0, 100) || "Untitled Video";
  const defaultStyleNotes =
    input.pipeline === "documentary"
      ? "Archival documentary aesthetic, grounded natural lighting, crisp lower-third typography, steady pacing."
      : input.pipeline === "explainer"
        ? "High-contrast matte dark editorial motion graphics, geometric accents, concise animated bullets, amber highlights."
        : "Cohesive cinematic storyboard frames, consistent lens framing, moody warm key light, unified palette.";

  return {
    id: createYMotionId("prj"),
    title,
    topic: cleanTopic,
    pipeline: input.pipeline,
    aspectRatio: input.aspectRatio,
    language: input.language,
    stage: "draft",
    targetDurationSec: input.targetDurationSec ?? 60,
    defaultEngine: input.defaultEngine ?? "animejs",
    audioConfig: createDefaultAudioConfig(input.audioPresetId ?? "modern_tech_ad"),
    researchSummary: "",
    researchSources: [],
    storyBible: {
      styleNotes: defaultStyleNotes,
      characters: [],
    },
    scenes: [],
    activityLog: [
      createActivityEntry(
        "researcher",
        input.language === "ar"
          ? `تم إنشاء المشروع (${input.pipeline}) حول: ${cleanTopic}`
          : input.language === "fr"
            ? `Projet ${input.pipeline} créé pour : ${cleanTopic}`
            : `Created ${input.pipeline} project for: ${cleanTopic}`,
        "$0.00",
      ),
    ],
    timelineSteps: [],
    createdAt: now,
    updatedAt: now,
  };
}

export async function listYMotionProjects(): Promise<YMotionProject[]> {
  try {
    return await ymotionDb.projects.orderBy("updatedAt").reverse().toArray();
  } catch {
    return [];
  }
}

export async function getYMotionProject(id: string): Promise<YMotionProject | null> {
  try {
    return (await ymotionDb.projects.get(id)) ?? null;
  } catch {
    return null;
  }
}

export async function saveYMotionProject(
  project: YMotionProject,
): Promise<YMotionProject> {
  const updated: YMotionProject = {
    ...project,
    updatedAt: Date.now(),
  };
  await ymotionDb.projects.put(updated);
  return updated;
}

export async function deleteYMotionProject(id: string): Promise<void> {
  await ymotionDb.projects.delete(id);
}

export async function duplicateYMotionProject(
  id: string,
): Promise<YMotionProject | null> {
  const original = await getYMotionProject(id);
  if (!original) return null;
  const now = Date.now();
  const suffix =
    original.language === "ar"
      ? " (نسخة)"
      : original.language === "fr"
        ? " (Copie)"
        : " (Copy)";
  const clone: YMotionProject = {
    ...original,
    id: createYMotionId("prj"),
    title: `${original.title}${suffix}`.slice(0, 120),
    scenes: original.scenes.map((scene) => ({
      ...scene,
      id: createYMotionId("scn"),
      mediaCandidates: scene.mediaCandidates?.map((c) => ({ ...c })),
    })),
    storyBible: {
      styleNotes: original.storyBible.styleNotes,
      characters: original.storyBible.characters.map((c) => ({ ...c })),
    },
    researchSources: original.researchSources.map((s) => ({ ...s })),
    activityLog: [
      ...original.activityLog.map((entry) => ({ ...entry })),
      createActivityEntry(
        "editor",
        original.language === "ar"
          ? "تم نسخ المشروع."
          : original.language === "fr"
            ? "Projet dupliqué."
            : "Project duplicated.",
        "$0.00",
      ),
    ],
    timelineSteps: original.timelineSteps ? original.timelineSteps.map((s) => ({ ...s })) : [],
    createdAt: now,
    updatedAt: now,
  };
  await ymotionDb.projects.put(clone);
  return clone;
}

// ============================================================================
// Persistent Organized "My Videos" Library (IndexedDB — NEVER auto-deleted)
// ============================================================================

export interface YMotionLibraryRepository {
  list(filter?: YMotionLibraryItemKind | "all"): Promise<YMotionLibraryItem[]>;
  get(id: string): Promise<YMotionLibraryItem | null>;
  save(item: YMotionLibraryItem): Promise<YMotionLibraryItem>;
  rename(id: string, newTitle: string): Promise<YMotionLibraryItem | null>;
  remove(id: string): Promise<void>;
}

export const indexedDbYMotionLibrary: YMotionLibraryRepository = {
  async list(filter = "all") {
    try {
      const all = await ymotionDb.libraryItems.orderBy("updatedAt").reverse().toArray();
      if (filter === "all") return all;
      return all.filter((item) => item.kind === filter);
    } catch {
      return [];
    }
  },
  async get(id) {
    try {
      return (await ymotionDb.libraryItems.get(id)) ?? null;
    } catch {
      return null;
    }
  },
  async save(item) {
    const updated: YMotionLibraryItem = {
      ...item,
      updatedAt: item.updatedAt || Date.now(),
    };
    await ymotionDb.libraryItems.put(updated);
    return updated;
  },
  async rename(id, newTitle) {
    const existing = await ymotionDb.libraryItems.get(id);
    if (!existing) return null;
    const cleaned = newTitle.trim().slice(0, 120);
    if (!cleaned) return existing;
    const updated: YMotionLibraryItem = {
      ...existing,
      title: cleaned,
      updatedAt: Date.now(),
    };
    await ymotionDb.libraryItems.put(updated);
    return updated;
  },
  async remove(id) {
    await ymotionDb.libraryItems.delete(id);
  },
};

/**
 * Durable serialization helper used by tests & cross-session rehydration verification.
 */
export function createPersistentMemoryLibrary(
  backingStore: Map<string, YMotionLibraryItem> = new Map(),
): YMotionLibraryRepository {
  return {
    async list(filter = "all") {
      const all = Array.from(backingStore.values()).sort((a, b) => b.updatedAt - a.updatedAt);
      if (filter === "all") return all;
      return all.filter((i) => i.kind === filter);
    },
    async get(id) {
      return backingStore.get(id) ?? null;
    },
    async save(item) {
      const copy: YMotionLibraryItem = { ...item };
      backingStore.set(copy.id, copy);
      return copy;
    },
    async rename(id, newTitle) {
      const existing = backingStore.get(id);
      if (!existing) return null;
      const cleaned = newTitle.trim().slice(0, 120);
      if (!cleaned) return existing;
      const updated: YMotionLibraryItem = { ...existing, title: cleaned, updatedAt: Date.now() };
      backingStore.set(id, updated);
      return updated;
    },
    async remove(id) {
      backingStore.delete(id);
    },
  };
}
