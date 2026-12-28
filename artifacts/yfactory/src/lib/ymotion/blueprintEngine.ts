import type { StoryImageRecord, StoryRecord } from "@/lib/stories";
import {
  createActivityEntry,
  createBlankScene,
  createDefaultAudioConfig,
  createDraftProject,
  createYMotionId,
  type YMotionAspectRatio,
  type YMotionAudioPresetId,
  type YMotionEngine,
  type YMotionLanguage,
  type YMotionMotionStyle,
  type YMotionProject,
  type YMotionScene,
  type YMotionSfxKind,
  type YMotionTemplateId,
} from "./db";
import type { TimelineStep } from "@/lib/streaming/timelineNormalizer";

export type YMotionTemplateDefinition = {
  id: YMotionTemplateId;
  engine: YMotionEngine;
  accentColor: string;
  defaultSfx: YMotionSfxKind;
  rtlOptimized: boolean;
  name: { ar: string; fr: string; en: string };
  description: { ar: string; fr: string; en: string };
};

/**
 * 12 battle-tested pro motion templates with guaranteed Arabic RTL typography & ligatures.
 * Heavy animation math lives inside YMotion so even the weakest AI model produces pro results.
 */
export const YMOTION_TEMPLATES: YMotionTemplateDefinition[] = [
  {
    id: "rtl_kinetic_hero",
    engine: "animejs",
    accentColor: "#d9941e",
    defaultSfx: "whoosh",
    rtlOptimized: true,
    name: { ar: "تايبوغرافي عربي حركي", fr: "Typo Cinétique RTL", en: "RTL Kinetic Typography" },
    description: { ar: "نصوص عربية متدرجة بحركة ناعمة وبدون قص.", fr: "Titres dynamiques RTL/LTR sans rognage.", en: "Staggered Arabic & multilingual kinetic text." },
  },
  {
    id: "anime_speed_impact",
    engine: "three_anime",
    accentColor: "#f43f5e",
    defaultSfx: "anime_impact",
    rtlOptimized: true,
    name: { ar: "أنمي ثلاثي الأبعاد", fr: "Anime Cel-Shading 3D", en: "3D Anime Cel-Shading" },
    description: { ar: "تظليل أنمي وخطوط سرعة واهتزاز كاميرا درامي.", fr: "MeshToon, contours sombres et speed-lines.", en: "Toon shading, dark outlines & anime speed-lines." },
  },
  {
    id: "cyber_hud_stats",
    engine: "canvas2d",
    accentColor: "#06b6d4",
    defaultSfx: "chime",
    rtlOptimized: true,
    name: { ar: "واجهة تقنية وإحصائيات", fr: "HUD Tech & Données", en: "Cyberpunk HUD & Stats" },
    description: { ar: "رسوم بيانية ومؤشرات تقنية دقيقة الإطارات.", fr: "Graphiques animés et HUD haute précision.", en: "Frame-accurate tech HUD & animated metrics." },
  },
  {
    id: "luxury_product_ad",
    engine: "animejs",
    accentColor: "#eab308",
    defaultSfx: "hit",
    rtlOptimized: true,
    name: { ar: "إعلان منتج فاخر", fr: "Pub Produit Luxe", en: "Luxury Product Ad" },
    description: { ar: "بطاقات إعلانية متناسقة مع إبراز السعر والمزايا.", fr: "Cartes produit élégantes à entrée séquentielle.", en: "Staggered luxury ad cards with crisp callouts." },
  },
  {
    id: "cinematic_story_card",
    engine: "canvas2d",
    accentColor: "#f59e0b",
    defaultSfx: "riser",
    rtlOptimized: true,
    name: { ar: "بطاقة قصة سينمائية", fr: "Carte Histoire Cinéma", en: "Cinematic Story Card" },
    description: { ar: "مثالية لفصول قصصي مع شريط ترجمة سينمائي.", fr: "Idéal pour Mes Histoires avec sous-titres.", en: "Chapter framing with cinematic lower-third subtitles." },
  },
  {
    id: "three_orbit_showcase",
    engine: "three3d",
    accentColor: "#38bdf8",
    defaultSfx: "whoosh",
    rtlOptimized: true,
    name: { ar: "عرض ثلاثي الأبعاد", fr: "Vitrine 3D Orbitale", en: "3D Orbit Showcase" },
    description: { ar: "أشكال ثلاثية الأبعاد وإضاءة ديناميكية متفاعلة مع الصوت.", fr: "Géométrie 3D réactive aux basses.", en: "Audio-reactive 3D geometric showcase." },
  },
  {
    id: "explainer_split_steps",
    engine: "animejs",
    accentColor: "#10b981",
    defaultSfx: "chime",
    rtlOptimized: true,
    name: { ar: "شرح خطوة بخطوة", fr: "Explicatif 3 Étapes", en: "Step-by-Step Explainer" },
    description: { ar: "عرض واضح ومنظم للأفكار التعليمية والتقنية.", fr: "Points clés animés pour vidéos éducatives.", en: "Structured animated key points for explainers." },
  },
  {
    id: "data_bar_race",
    engine: "canvas2d",
    accentColor: "#3b82f6",
    defaultSfx: "chime",
    rtlOptimized: true,
    name: { ar: "مقارنة أعمدة بيانية", fr: "Graphique Animé", en: "Animated Data Bars" },
    description: { ar: "مقارنات رقمية واضحة تتصاعد بسلاسة.", fr: "Barres de progression animées au frame près.", en: "Smooth frame-accurate animated bar comparisons." },
  },
  {
    id: "quote_editorial_reel",
    engine: "animejs",
    accentColor: "#e2e8f0",
    defaultSfx: "riser",
    rtlOptimized: true,
    name: { ar: "اقتباس تحريري أنيق", fr: "Citation Éditoriale", en: "Editorial Quote Reel" },
    description: { ar: "تصميم هادئ وواضح للاقتباسات والمحتوى الثقافي.", fr: "Mise en page minimaliste pour citations.", en: "Minimal editorial quote & attribution layout." },
  },
  {
    id: "news_ticker_brief",
    engine: "canvas2d",
    accentColor: "#ef4444",
    defaultSfx: "hit",
    rtlOptimized: true,
    name: { ar: "نشرة أخبار سريعة", fr: "Flash Info Broadcast", en: "Broadcast News Brief" },
    description: { ar: "شريط سفلي احترافي وعناوين عاجلة واضحة.", fr: "Bandeau d'actualité pro et titres nets.", en: "Broadcast lower-third headline & ticker bar." },
  },
  {
    id: "lottie_badge_overlay",
    engine: "lottie",
    accentColor: "#f97316",
    defaultSfx: "chime",
    rtlOptimized: true,
    name: { ar: "رسوم لوتي المتجهة", fr: "Vecteurs Lottie JSON", en: "Lottie Vector Motion" },
    description: { ar: "تشغيل وتلوين ملفات Lottie JSON بدقة متجهة.", fr: "Lecture et teinte d'animations Lottie JSON.", en: "Vector Lottie JSON playback with color tinting." },
  },
  {
    id: "hybrid_video_overlay",
    engine: "canvas2d",
    accentColor: "#d9941e",
    defaultSfx: "whoosh",
    rtlOptimized: true,
    name: { ar: "طبقة فوق فيديو مستورد", fr: "Overlay Vidéo Hybride", en: "Hybrid Video Overlay" },
    description: { ar: "دمج فيديو من المعرض أو Higgsfield مع نصوص وتأثيرات شفافة.", fr: "Textes et effets transparents sur vos vidéos.", en: "Transparent motion & captions over imported video clips." },
  },
];

export const MAX_YMOTION_DURATION_SEC = 600; // 10 full minutes
export const MIN_YMOTION_DURATION_SEC = 15;
export const BLUEPRINT_BATCH_SIZE = 5;

export type BlueprintBatchPlan = {
  totalDurationSec: number;
  totalScenes: number;
  sceneDurationSec: number;
  batches: Array<{ batchIndex: number; startSceneIndex: number; count: number }>;
};

/**
 * Plans 15s up to 600s (10 minutes) into modular 10-15s scenes grouped in batches of 5.
 * Example: 600s -> 45 scenes (~13.3s each) -> 9 batches of 5 scenes.
 */
export function planBatchesForDuration(requestedDurationSec: number): BlueprintBatchPlan {
  const clamped = Math.min(
    MAX_YMOTION_DURATION_SEC,
    Math.max(MIN_YMOTION_DURATION_SEC, Math.round(requestedDurationSec || 60)),
  );
  const targetPerScene = clamped >= 300 ? 13 : clamped >= 120 ? 12 : 10;
  const totalScenes = Math.max(2, Math.min(60, Math.round(clamped / targetPerScene)));
  const sceneDurationSec = Math.max(5, Math.min(15, Number((clamped / totalScenes).toFixed(1))));

  const batches: BlueprintBatchPlan["batches"] = [];
  for (let start = 0; start < totalScenes; start += BLUEPRINT_BATCH_SIZE) {
    batches.push({
      batchIndex: batches.length,
      startSceneIndex: start,
      count: Math.min(BLUEPRINT_BATCH_SIZE, totalScenes - start),
    });
  }
  return {
    totalDurationSec: clamped,
    totalScenes,
    sceneDurationSec,
    batches,
  };
}

const VALID_ENGINES = new Set<YMotionEngine>([
  "animejs",
  "three3d",
  "three_anime",
  "canvas2d",
  "lottie",
  "freecode",
]);
const VALID_TEMPLATES = new Set<YMotionTemplateId>(YMOTION_TEMPLATES.map((t) => t.id));
const VALID_MOTION_STYLES = new Set<YMotionMotionStyle>([
  "zoom_in",
  "zoom_out",
  "pan_left",
  "pan_right",
  "kinetic_text",
]);
const VALID_SFX = new Set<YMotionSfxKind>([
  "hit",
  "anime_impact",
  "whoosh",
  "chime",
  "riser",
]);

/**
 * Best-effort JSON extractor & repairer for weak/free AI models that output
 * markdown fences, trailing commas, unescaped newlines, or truncated arrays.
 */
function repairAndParseJsonArray(rawText: string): Array<Record<string, unknown>> {
  if (!rawText || !rawText.trim()) return [];
  let cleaned = rawText
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();

  const firstBracket = cleaned.indexOf("[");
  const firstBrace = cleaned.indexOf("{");
  if (firstBracket >= 0 && (firstBrace < 0 || firstBracket < firstBrace)) {
    cleaned = cleaned.slice(firstBracket);
  } else if (firstBrace >= 0) {
    cleaned = cleaned.slice(firstBrace);
  }

  // Remove trailing commas before } or ]
  cleaned = cleaned.replace(/,\s*([}\]])/g, "$1");

  const tryParse = (candidate: string): unknown => {
    try {
      return JSON.parse(candidate);
    } catch {
      return null;
    }
  };

  let parsed = tryParse(cleaned);

  // Repair truncated JSON array by slicing up to last complete object '}' and closing ']'
  if (!parsed) {
    const lastCloseBrace = cleaned.lastIndexOf("}");
    if (lastCloseBrace > 0) {
      const candidate = cleaned.startsWith("[")
        ? `${cleaned.slice(0, lastCloseBrace + 1)}]`
        : `[${cleaned.slice(0, lastCloseBrace + 1)}]`;
      parsed = tryParse(candidate.replace(/,\s*([}\]])/g, "$1"));
    }
  }

  if (Array.isArray(parsed)) {
    return parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"));
  }
  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.scenes)) {
      return obj.scenes.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"));
    }
    return [obj];
  }
  return [];
}

/**
 * Parses and strictly repairs a batch of 5 scenes from any AI model output.
 * Guarantees exact scene count, valid engine/template/SFX, clamped duration, and RTL-safe captions.
 */
export function parseAndRepairBlueprintBatch(
  rawModelOutput: string,
  options: {
    startSceneIndex: number;
    expectedCount: number;
    defaultDurationSec: number;
    topic: string;
    language: YMotionLanguage;
    defaultEngine?: YMotionEngine;
  },
): { scenes: YMotionScene[]; repairedCount: number } {
  const rawItems = repairAndParseJsonArray(rawModelOutput);
  const scenes: YMotionScene[] = [];
  let repairedCount = 0;

  for (let i = 0; i < options.expectedCount; i++) {
    const globalIdx = options.startSceneIndex + i;
    const raw = rawItems[i];
    if (!raw) {
      repairedCount++;
      const fallback = createBlankScene(globalIdx, {
        language: options.language,
        engine: options.defaultEngine ?? "animejs",
        durationSec: options.defaultDurationSec,
      });
      fallback.caption =
        options.language === "ar"
          ? `${options.topic.slice(0, 42)} — مشهد ${globalIdx + 1}`
          : options.language === "fr"
            ? `${options.topic.slice(0, 42)} — Scène ${globalIdx + 1}`
            : `${options.topic.slice(0, 42)} — Scene ${globalIdx + 1}`;
      fallback.narration = fallback.caption;
      scenes.push(fallback);
      continue;
    }

    const rawEngine = String(raw.engine ?? "") as YMotionEngine;
    const engine: YMotionEngine = VALID_ENGINES.has(rawEngine)
      ? rawEngine
      : options.defaultEngine ?? "animejs";

    const rawTemplate = String(raw.templateId ?? "") as YMotionTemplateId;
    const templateId: YMotionTemplateId = VALID_TEMPLATES.has(rawTemplate)
      ? rawTemplate
      : engine === "three_anime"
        ? "anime_speed_impact"
        : engine === "three3d"
          ? "three_orbit_showcase"
          : "rtl_kinetic_hero";

    const rawDuration = Number(raw.durationSec);
    const durationSec = Number.isFinite(rawDuration)
      ? Math.min(20, Math.max(4, Math.round(rawDuration)))
      : options.defaultDurationSec;
    if (!Number.isFinite(rawDuration)) repairedCount++;

    const caption =
      typeof raw.caption === "string" && raw.caption.trim()
        ? raw.caption.trim().slice(0, 140)
        : options.language === "ar"
          ? `مشهد ${globalIdx + 1}`
          : `Scene ${globalIdx + 1}`;

    const narration =
      typeof raw.narration === "string" && raw.narration.trim()
        ? raw.narration.trim().slice(0, 420)
        : caption;

    const rawMotion = String(raw.motionStyle ?? "") as YMotionMotionStyle;
    const motionStyle: YMotionMotionStyle = VALID_MOTION_STYLES.has(rawMotion)
      ? rawMotion
      : "kinetic_text";

    const rawSfx = String(raw.audioCue ?? "") as YMotionSfxKind;
    const audioCue: YMotionSfxKind = VALID_SFX.has(rawSfx)
      ? rawSfx
      : globalIdx === 0
        ? "hit"
        : "whoosh";

    const accentColor =
      typeof raw.accentColor === "string" && /^#[0-9a-f]{3,8}$/i.test(raw.accentColor.trim())
        ? raw.accentColor.trim()
        : YMOTION_TEMPLATES.find((t) => t.id === templateId)?.accentColor ?? "#d9941e";

    scenes.push({
      id: createYMotionId("scn"),
      index: globalIdx,
      durationSec,
      caption,
      narration,
      visualQuery:
        typeof raw.visualQuery === "string" ? raw.visualQuery.trim().slice(0, 120) : options.topic,
      visualPrompt:
        typeof raw.visualPrompt === "string" ? raw.visualPrompt.trim().slice(0, 260) : caption,
      motionStyle,
      accentColor,
      mediaType: "kinetic",
      status: "ready",
      engine,
      templateId,
      audioCue,
    });
  }

  return { scenes, repairedCount };
}

/**
 * 1-Tap "Import from My Stories": converts a StoryRecord + its generated StoryImageRecords
 * into an ordered, ready-to-play multi-scene YMotionProject with timeline steps.
 */
export function importStoryToYMotionProject(
  story: Pick<StoryRecord, "id" | "storyName" | "script" | "aspectRatio">,
  storyImages: Array<Pick<StoryImageRecord, "id" | "index" | "sequence" | "url" | "imageUrl" | "prompt" | "narration">>,
  options?: {
    language?: YMotionLanguage;
    engine?: YMotionEngine;
    audioPresetId?: YMotionAudioPresetId;
  },
): YMotionProject {
  const language: YMotionLanguage =
    options?.language ??
    (/[\u0600-\u06FF]/.test(`${story.storyName} ${story.script}`) ? "ar" : "en");
  const aspectRatio: YMotionAspectRatio =
    story.aspectRatio === "9:16" || story.aspectRatio === "1:1" ? story.aspectRatio : "16:9";
  const engine: YMotionEngine = options?.engine ?? "canvas2d";

  const orderedImages = [...storyImages].sort(
    (a, b) => (a.index ?? a.sequence ?? 0) - (b.index ?? b.sequence ?? 0),
  );

  let scenes: YMotionScene[] = [];
  if (orderedImages.length > 0) {
    scenes = orderedImages.map((img, idx) => {
      const captionBase =
        (img.narration || img.prompt || `${story.storyName} ${idx + 1}`).split(/[.!?\n]/)[0] ??
        `Scene ${idx + 1}`;
      return {
        id: createYMotionId("scn"),
        index: idx,
        durationSec: 10,
        caption: captionBase.trim().slice(0, 120) || `Scene ${idx + 1}`,
        narration: (img.narration || img.prompt || "").trim().slice(0, 420),
        visualQuery: story.storyName,
        visualPrompt: img.prompt || story.storyName,
        motionStyle: idx % 2 === 0 ? "zoom_in" : "pan_right",
        accentColor: "#f59e0b",
        mediaType: img.imageUrl || img.url ? "image" : "kinetic",
        mediaUrl: img.imageUrl || img.url || undefined,
        status: "ready",
        engine,
        templateId: "cinematic_story_card",
        audioCue: idx === 0 ? "hit" : "whoosh",
      };
    });
  } else {
    const chunks = story.script
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 60);
    const effectiveChunks = chunks.length > 0 ? chunks : [story.storyName];
    scenes = effectiveChunks.map((chunk, idx) => ({
      id: createYMotionId("scn"),
      index: idx,
      durationSec: 10,
      caption: chunk.split(/[.!?\n]/)[0]?.trim().slice(0, 110) || `Scene ${idx + 1}`,
      narration: chunk.slice(0, 420),
      visualQuery: story.storyName,
      visualPrompt: chunk.slice(0, 220),
      motionStyle: "kinetic_text",
      accentColor: "#f59e0b",
      mediaType: "kinetic",
      status: "ready",
      engine: "animejs",
      templateId: "cinematic_story_card",
      audioCue: idx === 0 ? "hit" : "whoosh",
    }));
  }

  const totalDurationSec = scenes.reduce((acc, s) => acc + s.durationSec, 0);
  const project = createDraftProject({
    topic: story.storyName,
    title: story.storyName,
    pipeline: "cinematic",
    aspectRatio,
    language,
    targetDurationSec: totalDurationSec,
    defaultEngine: engine,
    audioPresetId: options?.audioPresetId ?? "emotional_story",
  });

  const now = Date.now();
  const importStep: TimelineStep = {
    id: createYMotionId("step"),
    kind: "book",
    title:
      language === "ar"
        ? `استيراد «${story.storyName}» (${scenes.length} مشاهد)`
        : language === "fr"
          ? `Importé « ${story.storyName} » (${scenes.length} scènes)`
          : `Imported "${story.storyName}" (${scenes.length} scenes)`,
    status: "done",
    toolName: "import_my_stories",
    outputSummary: `${scenes.length} scenes · ${totalDurationSec}s`,
    timestamp: now,
  };

  return {
    ...project,
    stage: "ready",
    sourceStoryId: story.id,
    scenes,
    audioConfig: {
      ...createDefaultAudioConfig(options?.audioPresetId ?? "emotional_story"),
      cues: scenes.map((s, idx) => ({
        id: createYMotionId("cue"),
        timeSec: scenes.slice(0, idx).reduce((acc, prev) => acc + prev.durationSec, 0),
        sfx: s.audioCue ?? "whoosh",
        gain: 0.78,
        sceneId: s.id,
      })),
    },
    timelineSteps: [importStep],
    activityLog: [
      ...project.activityLog,
      createActivityEntry(
        "producer",
        importStep.title,
        "$0.00",
      ),
    ],
  };
}
