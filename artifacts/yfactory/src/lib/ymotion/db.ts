import Dexie, { type Table } from "dexie";

export const YMOTION_DB_NAME = "yfactory_ymotion_v1";

export type YMotionPipeline = "documentary" | "explainer" | "cinematic";
export type YMotionAspectRatio = "9:16" | "16:9";
export type YMotionLanguage = "ar" | "en";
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
export type YMotionMediaType = "image" | "kinetic" | "external_job";
export type YMotionSceneStatus = "pending" | "ready" | "error";
export type YMotionRole = "researcher" | "writer" | "producer" | "editor";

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

export type YMotionProject = {
  id: string;
  title: string;
  topic: string;
  pipeline: YMotionPipeline;
  aspectRatio: YMotionAspectRatio;
  language: YMotionLanguage;
  stage: YMotionStage;
  researchSummary: string;
  researchSources: YMotionResearchSource[];
  storyBible: YMotionStoryBible;
  scenes: YMotionScene[];
  activityLog: YMotionActivityEntry[];
  createdAt: number;
  updatedAt: number;
};

export class YMotionDatabase extends Dexie {
  projects!: Table<YMotionProject, string>;

  constructor() {
    super(YMOTION_DB_NAME);
    this.version(1).stores({
      projects: "id, pipeline, stage, updatedAt",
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
  },
): YMotionScene {
  const isExplainer = options?.pipeline === "explainer";
  const isAr = options?.language === "ar";
  return {
    id: createYMotionId("scn"),
    index,
    durationSec: 6,
    narration: isAr ? "" : "",
    caption: isAr ? `مشهد ${index + 1}` : `Scene ${index + 1}`,
    visualQuery: "",
    visualPrompt: "",
    motionStyle: isExplainer ? "kinetic_text" : "zoom_in",
    accentColor: options?.accentColor ?? "#d9941e",
    mediaType: isExplainer ? "kinetic" : "image",
    status: "pending",
  };
}

export function createDraftProject(input: {
  topic: string;
  pipeline: YMotionPipeline;
  aspectRatio: YMotionAspectRatio;
  language: YMotionLanguage;
  title?: string;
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
          : `Created ${input.pipeline} project for: ${cleanTopic}`,
        "$0.00",
      ),
    ],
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
  const suffix = original.language === "ar" ? " (نسخة)" : " (Copy)";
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
        original.language === "ar" ? "تم نسخ المشروع." : "Project duplicated.",
        "$0.00",
      ),
    ],
    createdAt: now,
    updatedAt: now,
  };
  await ymotionDb.projects.put(clone);
  return clone;
}
