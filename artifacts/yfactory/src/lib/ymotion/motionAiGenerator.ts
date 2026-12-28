import {
  runDirectChatWithFailover,
  type DirectChatMessage,
  type DirectKeyCandidate,
} from "@/lib/directAiTransport";
import {
  listAllBrowserVaultKeysWithSecrets,
  type BrowserDecryptedKey,
} from "@/lib/e2eeBrowserVault";
import { resolveActiveKeyForModel } from "@/lib/modelKeyResolver";
import {
  deduplicateTimelineSteps,
  type TimelineStep,
} from "@/lib/streaming/timelineNormalizer";
import {
  createYMotionId,
  type YMotionAspectRatio,
  type YMotionLanguage,
  type YMotionToolId,
} from "./db";
import type { YMotionModelHint } from "./pipelineEngine";

export type YMotionToolOption = {
  id: YMotionToolId;
  label: { ar: string; fr: string; en: string };
  promptDirective: string;
};

export const YMOTION_TOOLS: readonly YMotionToolOption[] = [
  {
    id: "auto",
    label: { ar: "تلقائي", fr: "Auto", en: "Auto" },
    promptDirective:
      "Automatically pick the best combination of Canvas 2D, SVG, 3D perspective, kinetic typography, and Web Audio procedural SFX for this prompt.",
  },
  {
    id: "canvas2d",
    label: { ar: "Canvas 2D", fr: "Canvas 2D", en: "Canvas 2D" },
    promptDirective:
      "Use a high-DPI HTML5 Canvas 2D renderer with smooth 60fps requestAnimationFrame physics, layered parallax, particle systems, and dynamic lighting.",
  },
  {
    id: "three3d",
    label: { ar: "Three.js 3D", fr: "Three.js 3D", en: "Three.js 3D" },
    promptDirective:
      "Use 3D camera motion, perspective projection, volumetric lighting, and Three.js (or pure WebGL / 3D-projected Canvas geometry with zero broken external dependencies) for cinematic depth.",
  },
  {
    id: "anime_fx",
    label: { ar: "مؤثرات أنمي", fr: "Anime FX", en: "Anime FX" },
    promptDirective:
      "Include intense anime visual FX: speed lines, impact frames, aura energy flares, hit-stop flashes, shockwave rings, and dramatic camera shake.",
  },
  {
    id: "kinetic_text",
    label: { ar: "نص حركي", fr: "Texte cinétique", en: "Kinetic Text" },
    promptDirective:
      "Include expressive kinetic typography synced to action beats with crisp high-contrast titles and full Arabic RTL / Latin LTR support.",
  },
  {
    id: "audio_sfx",
    label: { ar: "مؤثرات صوتية", fr: "Audio SFX", en: "Audio SFX" },
    promptDirective:
      "Synthesize procedural Web Audio API rhythm pulses, whooshes, risers, and impact SFX synced to animation beats (safely guarded if AudioContext is suspended).",
  },
];

/**
 * Multi-select toggle logic for YMotion tool pills.
 * - Clicking "auto" resets selection to ["auto"].
 * - Clicking any specific tool removes "auto" and toggles that tool on/off.
 * - Unselecting the last specific tool falls back to ["auto"].
 */
export function toggleYMotionTool(
  current: readonly YMotionToolId[],
  clicked: YMotionToolId,
): YMotionToolId[] {
  if (clicked === "auto") {
    return ["auto"];
  }
  const withoutAuto = current.filter((t) => t !== "auto");
  if (withoutAuto.includes(clicked)) {
    const next = withoutAuto.filter((t) => t !== clicked);
    return next.length > 0 ? next : ["auto"];
  }
  return [...withoutAuto, clicked];
}

export function buildYMotionSystemPrompt(params: {
  aspectRatio: YMotionAspectRatio;
  tools: readonly YMotionToolId[];
  language: YMotionLanguage;
}): string {
  const effectiveTools = params.tools.length > 0 ? params.tools : (["auto"] as const);
  const toolDirectives = effectiveTools
    .map((id) => YMOTION_TOOLS.find((t) => t.id === id))
    .filter((t): t is YMotionToolOption => Boolean(t))
    .map((t) => `- ${t.label.en}: ${t.promptDirective}`)
    .join("\n");

  const ratioNote =
    params.aspectRatio === "9:16"
      ? "Vertical 9:16 framing (mobile reels / portrait)."
      : params.aspectRatio === "1:1"
        ? "Square 1:1 framing."
        : "Widescreen 16:9 cinematic framing.";

  const langNote =
    params.language === "ar"
      ? 'Use Arabic text where appropriate with dir="rtl" and clean Arabic-safe system fonts.'
      : params.language === "fr"
        ? "Use French captions/titles where appropriate unless the prompt is in another language."
        : "Match the language of the user's prompt (full Arabic RTL and Latin LTR support).";

  return [
    "You are YMotion, an expert real-time HTML5 motion-graphics director and creative coder.",
    "Output ONE complete, self-contained, immediately runnable HTML5 document (<!DOCTYPE html>...</html>) that vividly animates the user's EXACT prompt.",
    "STRICT REQUIREMENTS:",
    "1. Animate the EXACT subject, characters, action, mood, and choreography requested by the user. NEVER output generic placeholder circles, boxes, or unrelated templates.",
    `2. Aspect ratio & layout: ${ratioNote} Fill 100vw x 100vh cleanly with margin:0, overflow:hidden, and a rich dark OLED-compatible backdrop (#090A0F or scene-appropriate palette).`,
    "3. Smooth 60fps animation using requestAnimationFrame with delta-time clamping so playback stays buttery smooth.",
    "4. Zero broken external assets: draw all characters, environments, particles, typography, and effects procedurally with Canvas 2D / SVG / WebGL / CSS, and procedural Web Audio API SFX (wrapped in try/catch).",
    `5. Language & direction: ${langNote}`,
    "6. MANDATORY TIMELINE CONTROL API: Attach `window.__YMOTION_API__ = { play(), pause(), restart(), seek(t) }` on window where:",
    "   - play() starts/resumes the animation (and audio if enabled)",
    "   - pause() pauses the animation cleanly on the current frame",
    "   - restart() resets time to 0 and plays from the beginning",
    "   - seek(t) jumps to time `t` in seconds and renders that frame",
    "   Auto-start playback immediately on page load.",
    "7. Selected creative tools to combine:",
    toolDirectives,
    "8. Return ONLY the complete HTML document inside a single ```html ... ``` code block with no surrounding prose.",
  ].join("\n");
}

const YMOTION_CONTROL_BRIDGE_SCRIPT = `<script>
(function(){
  if (!window.__YMOTION_API__) {
    var _paused = false;
    var _origRaf = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : null;
    var _pending = [];
    if (_origRaf) {
      window.requestAnimationFrame = function(cb) {
        if (_paused) { _pending.push(cb); return 0; }
        return _origRaf(cb);
      };
    }
    window.__YMOTION_API__ = {
      play: function() {
        _paused = false;
        document.documentElement.style.setProperty("--ymotion-play-state", "running");
        document.querySelectorAll("*").forEach(function(el){
          if (el.style && el.style.animationPlayState === "paused") el.style.animationPlayState = "running";
        });
        var q = _pending.splice(0);
        if (_origRaf) q.forEach(function(cb){ _origRaf(cb); });
      },
      pause: function() {
        _paused = true;
        document.documentElement.style.setProperty("--ymotion-play-state", "paused");
        document.querySelectorAll("*").forEach(function(el){
          if (el.style) el.style.animationPlayState = "paused";
        });
      },
      restart: function() {
        window.location.reload();
      },
      seek: function() {}
    };
  }
  window.addEventListener("message", function(ev) {
    var data = ev && ev.data;
    if (!data || data.type !== "ymotion:control") return;
    var api = window.__YMOTION_API__;
    if (!api) return;
    try {
      if (data.action === "play" && typeof api.play === "function") api.play();
      else if (data.action === "pause" && typeof api.pause === "function") api.pause();
      else if (data.action === "restart" && typeof api.restart === "function") api.restart();
      else if (data.action === "seek" && typeof api.seek === "function") api.seek(Number(data.t) || 0);
    } catch (_) {}
  });
})();
</script>`;

/**
 * Extracts a runnable HTML5 motion-graphics document from raw LLM output
 * and ensures the postMessage + `window.__YMOTION_API__` bridge is present.
 * Throws if the model did not produce runnable HTML (never returns a fake template).
 */
export function extractRunnableMotionHtml(rawReply: string): string {
  const trimmed = rawReply.trim();
  if (!trimmed) {
    throw new Error("The AI model returned an empty response.");
  }

  let candidate = "";
  const fencedHtml = trimmed.match(/```(?:html|htm)\s*\n([\s\S]*?)```/i);
  if (fencedHtml?.[1]) {
    candidate = fencedHtml[1].trim();
  } else {
    const anyFence = trimmed.match(/```\s*\n([\s\S]*?)```/);
    if (anyFence?.[1] && /<(?:!doctype\s+html|html|canvas|svg|body|script)/i.test(anyFence[1])) {
      candidate = anyFence[1].trim();
    } else {
      const docMatch = trimmed.match(/(<!doctype\s+html[\s\S]*<\/html>|<html[\s\S]*<\/html>)/i);
      if (docMatch?.[1]) {
        candidate = docMatch[1].trim();
      } else if (/<(?:canvas|svg|script|style)/i.test(trimmed)) {
        candidate = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;overflow:hidden;background:#090A0F">${trimmed}</body></html>`;
      }
    }
  }

  if (!candidate || !/<(?:!doctype\s+html|html|canvas|svg|script)/i.test(candidate)) {
    throw new Error("The AI model did not return a runnable HTML5 animation.");
  }

  if (!candidate.includes("ymotion:control")) {
    if (/<\/body>/i.test(candidate)) {
      candidate = candidate.replace(/<\/body>/i, `${YMOTION_CONTROL_BRIDGE_SCRIPT}\n</body>`);
    } else if (/<\/html>/i.test(candidate)) {
      candidate = candidate.replace(/<\/html>/i, `${YMOTION_CONTROL_BRIDGE_SCRIPT}\n</html>`);
    } else {
      candidate = `${candidate}\n${YMOTION_CONTROL_BRIDGE_SCRIPT}`;
    }
  }

  return candidate;
}

export type DirectChatTransportFn = typeof runDirectChatWithFailover;

export type ResolvedAiTarget = {
  providerId: string;
  model: string;
  keys: DirectKeyCandidate[];
  openRouterKeys: DirectKeyCandidate[];
};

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

export async function resolveYMotionAiTarget(
  hint?: YMotionModelHint,
): Promise<ResolvedAiTarget | null> {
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

export async function generateYMotionHtmlWithAi(params: {
  prompt: string;
  aspectRatio: YMotionAspectRatio;
  tools: readonly YMotionToolId[];
  language: YMotionLanguage;
  modelHint?: YMotionModelHint;
  signal?: AbortSignal;
  onTimelineUpdate?: (steps: TimelineStep[]) => void;
  /** Optional dependency injection for unit tests */
  resolveTarget?: () => Promise<ResolvedAiTarget | null>;
  transport?: DirectChatTransportFn;
}): Promise<{
  html: string;
  providerId: string;
  model: string;
  steps: TimelineStep[];
}> {
  const cleanPrompt = params.prompt.trim();
  if (!cleanPrompt) {
    throw new Error("Please enter a prompt describing the motion graphics to generate.");
  }

  const resolveFn = params.resolveTarget ?? (() => resolveYMotionAiTarget(params.modelHint));
  const transportFn = params.transport ?? runDirectChatWithFailover;

  const steps: TimelineStep[] = [];
  const emit = () => {
    params.onTimelineUpdate?.(deduplicateTimelineSteps(steps));
  };

  const target = await resolveFn();
  if (!target) {
    throw new Error(
      params.language === "ar"
        ? "لم يتم إعداد أي مزوّد ذكاء اصطناعي. أضف مفتاح API في مركز المزودين أولاً."
        : params.language === "fr"
          ? "Aucun fournisseur IA configuré. Ajoutez une clé API dans Provider Center."
          : "No AI provider configured. Add an API key in Provider Center first.",
    );
  }

  const toolsLabel = (params.tools.length > 0 ? params.tools : ["auto"]).join(", ");
  const genStepId = createYMotionId("step_gen");
  const thinkStepId = createYMotionId("step_think");
  let streamedChars = 0;
  let thinkingChars = 0;

  steps.push({
    id: genStepId,
    kind: "video",
    title: `${target.providerId} · ${target.model}`,
    status: "running",
    inputSummary: `${params.aspectRatio} · ${toolsLabel}`,
    timestamp: Date.now(),
  });
  emit();

  const messages: DirectChatMessage[] = [
    {
      role: "system",
      content: buildYMotionSystemPrompt({
        aspectRatio: params.aspectRatio,
        tools: params.tools,
        language: params.language,
      }),
    },
    {
      role: "user",
      content: [
        `Create a full, vivid, self-contained HTML5 motion-graphics animation for:`,
        `"${cleanPrompt}"`,
        `Aspect ratio: ${params.aspectRatio}`,
        `Enabled tools: ${toolsLabel}`,
        `Remember: expose window.__YMOTION_API__ = { play(), pause(), restart(), seek(t) } and return ONLY the runnable HTML document.`,
      ].join("\n"),
    },
  ];

  try {
    const result = await transportFn({
      providerId: target.providerId,
      model: target.model,
      messages,
      keys: target.keys,
      openRouterKeys: target.openRouterKeys,
      stream: true,
      signal: params.signal,
      firstByteTimeoutMs: 90_000,
      onReasoningDelta: (chunk) => {
        if (!chunk) return;
        thinkingChars += chunk.length;
        const idx = steps.findIndex((s) => s.id === thinkStepId);
        const step: TimelineStep = {
          id: thinkStepId,
          kind: "thinking",
          title:
            params.language === "ar"
              ? "التفكير وتخطيط الحركة"
              : params.language === "fr"
                ? "Planification de l'animation"
                : "Planning motion choreography",
          status: "running",
          outputSummary: `${thinkingChars} chars`,
          timestamp: Date.now(),
        };
        if (idx >= 0) steps[idx] = step;
        else steps.unshift(step);
        emit();
      },
      onDelta: (chunk) => {
        if (!chunk) return;
        streamedChars += chunk.length;
        const idx = steps.findIndex((s) => s.id === genStepId);
        if (idx >= 0) {
          steps[idx] = {
            ...steps[idx]!,
            outputSummary: `${streamedChars.toLocaleString()} chars`,
          };
          emit();
        }
      },
    });

    const thinkIdx = steps.findIndex((s) => s.id === thinkStepId);
    if (thinkIdx >= 0) {
      steps[thinkIdx] = { ...steps[thinkIdx]!, status: "done" };
    }

    const html = extractRunnableMotionHtml(result.reply);

    const genIdx = steps.findIndex((s) => s.id === genStepId);
    if (genIdx >= 0) {
      steps[genIdx] = {
        ...steps[genIdx]!,
        status: "done",
        outputSummary: `${(html.length / 1024).toFixed(1)} KB HTML5`,
      };
    }
    emit();

    return {
      html,
      providerId: target.providerId,
      model: target.model,
      steps: deduplicateTimelineSteps(steps),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const genIdx = steps.findIndex((s) => s.id === genStepId);
    if (genIdx >= 0) {
      steps[genIdx] = {
        ...steps[genIdx]!,
        status: "error",
        outputSummary: msg.slice(0, 160),
      };
    }
    emit();
    throw err;
  }
}
