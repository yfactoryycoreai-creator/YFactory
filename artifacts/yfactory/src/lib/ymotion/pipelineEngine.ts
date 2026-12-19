import {
  runDirectChatWithFailover,
  type DirectKeyCandidate,
} from "@/lib/directAiTransport";
import {
  listAllBrowserVaultKeysWithSecrets,
  type BrowserDecryptedKey,
} from "@/lib/e2eeBrowserVault";
import { resolveActiveKeyForModel } from "@/lib/modelKeyResolver";
import { sanitizeExternalUrl } from "@/lib/ysearch/httpClient";
import { runMultiSourceSearch } from "@/lib/ysearch/sources";
import {
  createActivityEntry,
  createYMotionId,
  saveYMotionProject,
  type YMotionMotionStyle,
  type YMotionProject,
  type YMotionResearchSource,
  type YMotionScene,
  type YMotionStoryBible,
} from "./db";
import { searchFreeSceneMedia } from "./freeMediaSources";

export type YMotionModelHint = {
  providerId: string;
  modelName: string;
  keyId?: string;
};

const VALID_MOTION_STYLES = new Set<YMotionMotionStyle>([
  "zoom_in",
  "zoom_out",
  "pan_left",
  "pan_right",
  "kinetic_text",
]);

const DEFAULT_ACCENTS = [
  "#d9941e",
  "#c47f17",
  "#3f8f82",
  "#5d7fb0",
  "#b86443",
  "#8c7a52",
];

function defaultModelForProvider(providerId: string): string {
  const p = providerId.toLowerCase();
  if (p === "gemini" || p === "google") return "gemini-2.5-flash";
  if (p === "groq") return "llama-3.3-70b-versatile";
  if (p === "openai") return "gpt-4o-mini";
  if (p === "anthropic") return "claude-haiku-4-5";
  if (p === "openrouter") return "openrouter/free";
  if (p === "deepseek") return "deepseek-chat";
  if (p === "mistral-ai") return "mistral-small-latest";
  return "";
}

async function resolveWriterModelTarget(hint?: YMotionModelHint): Promise<{
  providerId: string;
  model: string;
  keys: DirectKeyCandidate[];
  openRouterKeys: DirectKeyCandidate[];
} | null> {
  const allVaultKeys = await listAllBrowserVaultKeysWithSecrets().catch(
    (): BrowserDecryptedKey[] => [],
  );
  const now = Date.now();

  const openRouterResolution = resolveActiveKeyForModel(
    allVaultKeys,
    { provider: "openrouter", modelName: hint?.modelName ?? "" },
    { now, requireSecret: true, allowCooldownFallback: true },
  );
  const openRouterKeys: DirectKeyCandidate[] = openRouterResolution.activeKeys
    .filter((k) => Boolean(k.value))
    .map((k) => ({
      id: k.id,
      apiKey: k.value!,
      customBaseUrl: k.customBaseUrl ?? null,
    }));

  if (hint?.providerId && hint.modelName) {
    const res = resolveActiveKeyForModel(
      allVaultKeys,
      {
        provider: hint.providerId,
        keyId: hint.keyId ?? "",
        modelName: hint.modelName,
      },
      { now, requireSecret: true, allowCooldownFallback: true },
    );
    const keys = res.activeKeys
      .filter((k) => Boolean(k.value))
      .map((k) => ({
        id: k.id,
        apiKey: k.value!,
        customBaseUrl: k.customBaseUrl ?? null,
      }));
    if (keys.length > 0 || openRouterKeys.length > 0) {
      return {
        providerId: res.resolvedProvider || hint.providerId,
        model: hint.modelName,
        keys,
        openRouterKeys,
      };
    }
  }

  const active = allVaultKeys.filter(
    (k) =>
      k.enabled &&
      Boolean(k.value?.trim()) &&
      !k.provider.startsWith("ysearch-") &&
      !k.provider.startsWith("ymotion-") &&
      k.status !== "failing" &&
      k.status !== "locked",
  );
  const preferredOrder = [
    "gemini",
    "google",
    "groq",
    "openai",
    "openrouter",
    "anthropic",
    "deepseek",
    "mistral-ai",
  ];
  const sorted = [...active].sort((a, b) => {
    const ia = preferredOrder.indexOf(a.provider.toLowerCase());
    const ib = preferredOrder.indexOf(b.provider.toLowerCase());
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const best = sorted[0];
  if (!best || !best.value) return null;
  const model = (best.models?.[0] ?? "").trim() || defaultModelForProvider(best.provider);
  if (!model) return null;

  return {
    providerId: best.provider.toLowerCase(),
    model,
    keys: [
      {
        id: best.id,
        apiKey: best.value,
        customBaseUrl: best.customBaseUrl ?? null,
      },
    ],
    openRouterKeys,
  };
}

function appendLog(
  project: YMotionProject,
  role: "researcher" | "writer" | "producer" | "editor",
  message: string,
  costEstimate = "$0.00",
): YMotionProject {
  return {
    ...project,
    activityLog: [
      ...project.activityLog,
      createActivityEntry(role, message, costEstimate),
    ].slice(-80),
  };
}

function clampDuration(raw: unknown): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) return 6;
  return Math.max(3, Math.min(12, Math.round(num)));
}

function normalizeColor(raw: unknown, fallback: string): string {
  if (typeof raw === "string" && /^#[0-9a-f]{6}$/i.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function normalizeMotionStyle(
  raw: unknown,
  index: number,
  pipeline: YMotionProject["pipeline"],
): YMotionMotionStyle {
  if (pipeline === "explainer") return "kinetic_text";
  if (typeof raw === "string" && VALID_MOTION_STYLES.has(raw as YMotionMotionStyle)) {
    return raw as YMotionMotionStyle;
  }
  const cycle: YMotionMotionStyle[] = ["zoom_in", "pan_left", "zoom_out", "pan_right"];
  return cycle[index % cycle.length]!;
}

function buildFallbackScript(project: YMotionProject): {
  title: string;
  storyBible: YMotionStoryBible;
  scenes: YMotionScene[];
} {
  const isAr = project.language === "ar";
  const topic = project.topic.trim();
  const isExplainer = project.pipeline === "explainer";
  const summarySnippet = project.researchSummary
    .split("\n")
    .map((l) => l.replace(/^- /, "").trim())
    .filter(Boolean);

  const beats = isAr
    ? [
        {
          narration: `في هذا المقطع نستكشف موضوع "${topic}" ولماذا يهم اليوم.`,
          caption: topic.slice(0, 64),
          query: `${topic} overview`,
        },
        {
          narration:
            summarySnippet[0] ??
            `بدأت قصة ${topic} من تحوّل واضح جذب أنظار الباحثين وصنّاع القرار.`,
          caption: "البداية والسياق",
          query: `${topic} history archive`,
        },
        {
          narration:
            summarySnippet[1] ??
            `العنصر الأهم هنا هو كيف تطورت الفكرة عبر الزمن وما الذي يميزها عن غيرها.`,
          caption: "النقطة المحورية",
          query: `${topic} detail close up`,
        },
        {
          narration:
            summarySnippet[2] ??
            `الأثر العملي يظهر في النتائج اليومية والفرص المستقبلية المرتبطة بهذا المجال.`,
          caption: "الأثر والنتائج",
          query: `${topic} impact modern`,
        },
        {
          narration: `خلاصة القول: فهم ${topic} يمنحك رؤية أعمق لما سيأتي قريبًا.`,
          caption: "الخلاصة",
          query: `${topic} future horizon`,
        },
      ]
    : [
        {
          narration: `In this piece, we unpack "${topic}" and why it matters right now.`,
          caption: topic.slice(0, 64),
          query: `${topic} overview`,
        },
        {
          narration:
            summarySnippet[0] ??
            `The story of ${topic} began with a pivotal shift that reshaped how people saw the field.`,
          caption: "Origins & Context",
          query: `${topic} history archive`,
        },
        {
          narration:
            summarySnippet[1] ??
            `At its core are a few defining mechanisms that explain what really changed.`,
          caption: "The Turning Point",
          query: `${topic} close up`,
        },
        {
          narration:
            summarySnippet[2] ??
            `Today, the real-world impact shows up across research, culture, and daily tools.`,
          caption: "Real-World Impact",
          query: `${topic} modern scene`,
        },
        {
          narration: `Understanding ${topic} gives us a clearer lens on what happens next.`,
          caption: "Key Takeaway",
          query: `${topic} future horizon`,
        },
      ];

  return {
    title: project.title || topic.slice(0, 80),
    storyBible: project.storyBible,
    scenes: beats.map((beat, index) => ({
      id: createYMotionId("scn"),
      index,
      durationSec: 6,
      narration: beat.narration,
      caption: beat.caption,
      visualQuery: beat.query,
      visualPrompt: `${project.storyBible.styleNotes} Scene: ${beat.query}.`,
      motionStyle: normalizeMotionStyle(undefined, index, project.pipeline),
      accentColor: DEFAULT_ACCENTS[index % DEFAULT_ACCENTS.length]!,
      mediaType: isExplainer ? "kinetic" : project.pipeline === "cinematic" ? "external_job" : "image",
      status: "pending",
    })),
  };
}

function parseWriterJson(
  rawReply: string,
  project: YMotionProject,
): { title: string; storyBible: YMotionStoryBible; scenes: YMotionScene[] } | null {
  const cleaned = rawReply
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;

  try {
    const parsed = JSON.parse(match[0]) as Record<string, unknown>;
    const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
    if (rawScenes.length === 0) return null;

    const title =
      typeof parsed.title === "string" && parsed.title.trim()
        ? parsed.title.trim().slice(0, 120)
        : project.title;

    const rawBible =
      parsed.storyBible && typeof parsed.storyBible === "object"
        ? (parsed.storyBible as Record<string, unknown>)
        : null;
    const styleNotes =
      rawBible && typeof rawBible.styleNotes === "string" && rawBible.styleNotes.trim()
        ? rawBible.styleNotes.trim().slice(0, 500)
        : project.storyBible.styleNotes;

    const characters: Array<{ name: string; visualDescription: string }> = [];
    if (rawBible && Array.isArray(rawBible.characters)) {
      for (const ch of rawBible.characters.slice(0, 6)) {
        if (!ch || typeof ch !== "object") continue;
        const c = ch as Record<string, unknown>;
        const name = typeof c.name === "string" ? c.name.trim() : "";
        const visualDescription =
          typeof c.visualDescription === "string" ? c.visualDescription.trim() : "";
        if (name && visualDescription) {
          characters.push({
            name: name.slice(0, 60),
            visualDescription: visualDescription.slice(0, 260),
          });
        }
      }
    }

    const scenes: YMotionScene[] = rawScenes.slice(0, 10).map((raw, index) => {
      const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      const narration = typeof rec.narration === "string" ? rec.narration.trim() : "";
      const caption =
        typeof rec.caption === "string" && rec.caption.trim()
          ? rec.caption.trim().slice(0, 110)
          : narration.slice(0, 72) || `Scene ${index + 1}`;
      const visualQuery =
        typeof rec.visualQuery === "string" && rec.visualQuery.trim()
          ? rec.visualQuery.trim().slice(0, 100)
          : project.topic;
      const visualPrompt =
        typeof rec.visualPrompt === "string" && rec.visualPrompt.trim()
          ? rec.visualPrompt.trim().slice(0, 500)
          : `${styleNotes} Visual focus: ${visualQuery}`;

      return {
        id: createYMotionId("scn"),
        index,
        durationSec: clampDuration(rec.durationSec),
        narration: narration || caption,
        caption,
        visualQuery,
        visualPrompt,
        motionStyle: normalizeMotionStyle(rec.motionStyle, index, project.pipeline),
        accentColor: normalizeColor(
          rec.accentColor,
          DEFAULT_ACCENTS[index % DEFAULT_ACCENTS.length]!,
        ),
        mediaType:
          project.pipeline === "explainer"
            ? "kinetic"
            : project.pipeline === "cinematic"
              ? "external_job"
              : "image",
        status: "pending",
      };
    });

    return {
      title,
      storyBible: { styleNotes, characters },
      scenes,
    };
  } catch {
    return null;
  }
}

/* ==================== ROLE 1: RESEARCHER ==================== */

export async function runResearchStage(
  project: YMotionProject,
  options?: {
    signal?: AbortSignal;
    onUpdate?: (project: YMotionProject) => void;
  },
): Promise<YMotionProject> {
  const isAr = project.language === "ar";
  let next: YMotionProject = appendLog(
    { ...project, stage: "researching" },
    "researcher",
    isAr
      ? `جاري البحث في YSearch عن حقائق ومصادر موثقة حول "${project.topic}"…`
      : `Searching YSearch for verified facts on "${project.topic}"…`,
    "$0.00",
  );
  next = await saveYMotionProject(next);
  options?.onUpdate?.(next);

  const sources: YMotionResearchSource[] = [];
  const summaryLines: string[] = [];

  try {
    const searchRes = await runMultiSourceSearch(project.topic, {
      mode: "web",
      maxResults: 5,
      signal: options?.signal,
    });
    for (const item of searchRes.results) {
      const safeUrl = sanitizeExternalUrl(item.url);
      if (safeUrl) {
        sources.push({
          title: item.title.slice(0, 110),
          url: safeUrl,
        });
      }
      if (item.snippet) {
        summaryLines.push(`- ${item.title}: ${item.snippet.slice(0, 220)}`);
      }
    }
    next = appendLog(
      {
        ...next,
        researchSources: sources,
        researchSummary: summaryLines.join("\n"),
      },
      "researcher",
      isAr
        ? `تم جمع ${sources.length} مرجعًا موثقًا عبر YSearch.`
        : `Collected ${sources.length} verified reference${sources.length === 1 ? "" : "s"} via YSearch.`,
      "$0.00",
    );
  } catch {
    next = appendLog(
      {
        ...next,
        researchSources: [],
        researchSummary: "",
      },
      "researcher",
      isAr
        ? "تعذر الاتصال بمصادر البحث (وضع غير متصل) — سيتم المتابعة بالفكرة الأساسية."
        : "Research sources unreachable (offline) — continuing with the core topic.",
      "$0.00",
    );
  }

  next = await saveYMotionProject(next);
  options?.onUpdate?.(next);
  return next;
}

/* ==================== ROLE 2: WRITER (+ APPROVAL GATE) ==================== */

export async function runWriterStage(
  project: YMotionProject,
  options?: {
    modelHint?: YMotionModelHint;
    signal?: AbortSignal;
    onUpdate?: (project: YMotionProject) => void;
  },
): Promise<YMotionProject> {
  const isAr = project.language === "ar";
  let working = appendLog(
    { ...project, stage: "researching" },
    "writer",
    isAr
      ? "جاري كتابة السيناريو المشهدي (S1..S8) مع التوقف لبوابة الموافقة…"
      : "Drafting scene-by-scene script (S1..S8) for your approval gate…",
    "$0.00",
  );
  working = await saveYMotionProject(working);
  options?.onUpdate?.(working);

  const target = await resolveWriterModelTarget(options?.modelHint);
  let draft: {
    title: string;
    storyBible: YMotionStoryBible;
    scenes: YMotionScene[];
  } | null = null;
  let costNote = "$0.00 (local template)";

  if (target) {
    const langRule = isAr
      ? 'Write "title", "narration", and "caption" strictly in natural, punchy Modern Standard Arabic. Keep "visualQuery" in concise ENGLISH keywords (2-5 words) for best Wikimedia/NASA/Archive/Pexels image recall!'
      : 'Write "title", "narration", and "caption" strictly in crisp, engaging English. Keep "visualQuery" in concise ENGLISH keywords (2-5 words).';

    const pipelineRule =
      project.pipeline === "documentary"
        ? "Pipeline: Documentary Montage. Grounded factual storytelling with archival photo opportunities per scene."
        : project.pipeline === "explainer"
          ? 'Pipeline: Animated Explainer. Crisp concept-by-concept breakdown ideal for kinetic motion-graphics cards (set motionStyle to "kinetic_text").'
          : "Pipeline: Cinematic Storyboard. Define consistent styleNotes and recurring characters in storyBible, and weave them into every visualPrompt.";

    const systemPrompt = [
      "You are YMotion Writer, a senior documentary & short-form video scriptwriter.",
      pipelineRule,
      langRule,
      `Aspect ratio: ${project.aspectRatio} (${project.aspectRatio === "9:16" ? "vertical Reels/Shorts" : "widescreen YouTube"}).`,
      "Target 5 to 7 punchy scenes (4-8 seconds each, ~35-50 seconds total).",
      "Return ONLY one valid JSON object (no markdown fences, no commentary):",
      `{`,
      `  "title": "compelling video title",`,
      `  "storyBible": {`,
      `    "styleNotes": "consistent visual direction in English",`,
      `    "characters": [{ "name": "optional", "visualDescription": "consistent look" }]`,
      `  },`,
      `  "scenes": [`,
      `    {`,
      `      "durationSec": 6,`,
      `      "narration": "spoken voiceover sentence (1-2 short sentences)",`,
      `      "caption": "short on-screen headline (3-8 words)",`,
      `      "visualQuery": "concise English stock/archive search keywords",`,
      `      "visualPrompt": "detailed frame prompt for storyboard/image tools",`,
      `      "motionStyle": "zoom_in | zoom_out | pan_left | pan_right | kinetic_text",`,
      `      "accentColor": "#d9941e"`,
      `    }`,
      `  ]`,
      `}`,
    ].join("\n");

    const userPrompt = [
      `Topic: ${project.topic}`,
      project.researchSummary
        ? `\nVerified Research Notes:\n${project.researchSummary}`
        : "\nNo external research notes available; stick to widely verified facts.",
    ].join("\n");

    try {
      const result = await runDirectChatWithFailover({
        providerId: target.providerId,
        model: target.model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        keys: target.keys,
        openRouterKeys: target.openRouterKeys,
        stream: false,
        signal: options?.signal,
        firstByteTimeoutMs: 65_000,
      });
      draft = parseWriterJson(result.reply, project);
      costNote = `BYOK · ${target.providerId}`;
    } catch {
      draft = null;
    }
  }

  if (!draft) {
    draft = buildFallbackScript(project);
    working = appendLog(
      working,
      "writer",
      isAr
        ? "تم إنشاء مسودة سيناريو أساسية قابلة للتعديل (أضف مفتاح مزوّد AI في الإعدادات للكتابة التوليدية المتقدمة)."
        : "Generated an editable starter script (configure an AI key for richer LLM scripting).",
      "$0.00",
    );
  } else {
    working = appendLog(
      working,
      "writer",
      isAr
        ? `تم إعداد ${draft.scenes.length} مشاهد. بانتظار موافقتك قبل جلب أي وسائط.`
        : `Drafted ${draft.scenes.length} scenes. Paused at Script Approval Gate.`,
      costNote,
    );
  }

  // Mandatory Script Approval Gate: NEVER auto-proceed into Producer stage.
  const readyForReview: YMotionProject = {
    ...working,
    title: draft.title,
    storyBible: draft.storyBible,
    scenes: draft.scenes,
    stage: "script_review",
  };
  return saveYMotionProject(readyForReview);
}

/* ==================== ROLE 3: PRODUCER ==================== */

export function buildSceneExternalPrompt(
  project: YMotionProject,
  scene: YMotionScene,
): string {
  const parts: string[] = [];
  if (project.storyBible.styleNotes.trim()) {
    parts.push(`Style: ${project.storyBible.styleNotes.trim()}`);
  }
  if (project.storyBible.characters.length > 0) {
    const chars = project.storyBible.characters
      .map((c) => `${c.name}: ${c.visualDescription}`)
      .join(" | ");
    parts.push(`Characters: ${chars}`);
  }
  parts.push(`Aspect Ratio: ${project.aspectRatio}`);
  parts.push(`Scene ${scene.index + 1}: ${scene.visualPrompt || scene.visualQuery}`);
  if (scene.caption.trim()) {
    parts.push(`Beat: ${scene.caption.trim()}`);
  }
  return parts.join("\n");
}

export async function runProducerStage(
  project: YMotionProject,
  onProgress?: (updatedProject: YMotionProject, doneCount: number, total: number) => void,
  signal?: AbortSignal,
): Promise<YMotionProject> {
  const isAr = project.language === "ar";
  const total = project.scenes.length;
  const scenes = project.scenes.map((s, idx) => ({
    ...s,
    index: idx,
    status: "pending" as const,
    errorMessage: undefined,
  }));

  let working = appendLog(
    { ...project, stage: "producing", scenes },
    "producer",
    isAr
      ? `تمت الموافقة على السيناريو. جاري تجهيز ${total} مشاهد (${project.pipeline})…`
      : `Script approved. Producing ${total} scene${total === 1 ? "" : "s"} (${project.pipeline})…`,
    "$0.00",
  );
  working = await saveYMotionProject(working);
  onProgress?.(working, 0, total);

  let doneCount = 0;

  // Process up to 2 scenes concurrently to keep Android WebView RAM stable.
  for (let i = 0; i < working.scenes.length; i += 2) {
    if (signal?.aborted) {
      throw new DOMException("Production cancelled.", "AbortError");
    }
    const batchIndices = [i, i + 1].filter((idx) => idx < working.scenes.length);

    await Promise.all(
      batchIndices.map(async (idx) => {
        const scene = working.scenes[idx]!;
        if (project.pipeline === "explainer") {
          working.scenes[idx] = {
            ...scene,
            mediaType: "kinetic",
            motionStyle: "kinetic_text",
            status: "ready",
          };
          working = appendLog(
            working,
            "producer",
            isAr
              ? `S${idx + 1}: بطاقة موشن جرافيك جاهزة.`
              : `S${idx + 1}: Kinetic motion card ready.`,
            "$0.00",
          );
          return;
        }

        const enrichedPrompt =
          project.pipeline === "cinematic"
            ? buildSceneExternalPrompt(working, scene)
            : scene.visualPrompt;
        const searchQuery = scene.visualQuery.trim() || working.topic;

        try {
          const candidates = await searchFreeSceneMedia(searchQuery, {
            maxResults: 6,
            signal,
          });
          if (candidates.length > 0) {
            const top = candidates[0]!;
            working.scenes[idx] = {
              ...scene,
              visualPrompt: enrichedPrompt,
              mediaType: "image",
              mediaUrl: top.url,
              mediaCredit: top.credit || top.source,
              mediaCandidates: candidates,
              status: "ready",
            };
            working = appendLog(
              working,
              "producer",
              isAr
                ? `S${idx + 1}: تم جلب ${candidates.length} صور (${top.source}).`
                : `S${idx + 1}: Found ${candidates.length} visuals (${top.source}).`,
              "$0.00",
            );
          } else {
            working.scenes[idx] = {
              ...scene,
              visualPrompt: enrichedPrompt,
              mediaType: project.pipeline === "cinematic" ? "external_job" : "kinetic",
              mediaCandidates: [],
              status: "ready",
            };
            working = appendLog(
              working,
              "producer",
              isAr
                ? `S${idx + 1}: لا توجد صور مطابقة — تم تفعيل بطاقة حركية بديلة.`
                : `S${idx + 1}: No archive hits — using kinetic card fallback.`,
              "$0.00",
            );
          }
        } catch (err) {
          if (signal?.aborted) return;
          working.scenes[idx] = {
            ...scene,
            visualPrompt: enrichedPrompt,
            mediaType: project.pipeline === "cinematic" ? "external_job" : "kinetic",
            status: "error",
            errorMessage: err instanceof Error ? err.message : "Media fetch failed",
          };
          working = appendLog(
            working,
            "producer",
            isAr
              ? `S${idx + 1}: تعذر الجلب — يمكنك التبديل يدويًا أو رفع صورة.`
              : `S${idx + 1}: Fetch failed — swap manually or upload an image.`,
            "$0.00",
          );
        }
      }),
    );

    doneCount += batchIndices.length;
    working = await saveYMotionProject({ ...working, scenes: [...working.scenes] });
    onProgress?.(working, doneCount, total);
  }

  working = appendLog(
    { ...working, stage: "ready" },
    "editor",
    isAr
      ? `اكتمل التجهيز — المعاينة الزمنية والتصدير جاهزان (${working.scenes.length} مشاهد).`
      : `Timeline ready for preview & local export (${working.scenes.length} scenes).`,
    "$0.00",
  );
  working = await saveYMotionProject(working);
  onProgress?.(working, total, total);
  return working;
}
