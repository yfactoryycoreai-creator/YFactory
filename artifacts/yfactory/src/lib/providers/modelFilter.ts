/**
 * Driftgrav-grade Chat Model Filter, Deduplicator, and Capability Tagger for React YFactory.
 *
 * Ensures:
 * - TTS-only (`*-tts`, `tts-*`), transcription-only (`*-transcribe`, `whisper*`),
 *   audio/realtime-only, embedding, reranker, image-only, and video-only models
 *   are excluded from the Chat model picker.
 * - Duplicate model IDs (including `models/` prefix or case differences) are collapsed.
 */

const NON_CHAT_PATTERNS: RegExp[] = [
  /(^|[/_.-])tts([/_.-]|$)/i,
  /-tts$/i,
  /^tts-/i,
  /(^|[/_.-])(speech|kokoro|bark|elevenlabs|orpheus|playai-tts)([/_.-]|$)/i,
  /(^|[/_.-])(transcribe|whisper|stt|asr|diarize)([/_.-]|$)/i,
  /(^|[/_.-])(audio-preview|native-audio|realtime|live-preview)([/_.-]|$)/i,
  /(embed|embedding|text-embedding|bge-|e5-|rerank|reranker|jina-embeddings)/i,
  /(^|[/_.-])(dall-e|imagen|gpt-image|flux|sd3|sdxl|stable-diffusion|seedream|cogview|wanx|midjourney|ideogram|recraft|qwen-image|glm-image)([/_.-]|$)/i,
  /-image($|-generation|-preview|-flash|-edit)/i,
  /(^|[/_.-])(veo|sora|kling|runway|luma|pika|minimax-video|hailuo)([/_.-]|$)/i,
  /(moderation|omni-moderation|babbage|davinci|ada-002|^aqa$)/i,
];

export type ModelCapabilityBadge = "Chat" | "Reasoning" | "Vision" | "Fast";

export function canonicalModelId(raw: string): string {
  return raw.trim().replace(/^models\//i, "").trim().toLowerCase();
}

export function isChatCompatibleModelId(modelId: string): boolean {
  const clean = modelId.trim().replace(/^models\//i, "").trim();
  if (!clean) return false;
  return !NON_CHAT_PATTERNS.some((re) => re.test(clean));
}

export function filterAndDeduplicateChatModels<
  T extends string | { modelName?: string; id?: string },
>(
  items: ReadonlyArray<T>,
  getModelId: (item: T) => string = (item) =>
    typeof item === "string" ? item : (item.modelName ?? item.id ?? ""),
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const rawId = getModelId(item);
    if (!isChatCompatibleModelId(rawId)) continue;
    const key = canonicalModelId(rawId);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function inferChatCapabilityBadges(modelId: string): ModelCapabilityBadge[] {
  const id = canonicalModelId(modelId);
  const badges: ModelCapabilityBadge[] = ["Chat"];
  if (
    /(reasoner|thinking|\br1\b|\bo1\b|\bo3\b|\bo4\b|deepseek-r|qwq|magistral|gemini-2\.5-pro|gemini-2\.5-flash|gemini-3|gemini-4|claude-3-7|claude-4|claude-opus|claude-sonnet|kimi-k2|glm-4\.5)/i.test(
      id,
    )
  ) {
    badges.push("Reasoning");
  }
  if (
    /(vision|vl\b|vl-|gpt-4o|gpt-4\.1|gpt-5|gpt-6|o4-mini|claude-3|claude-4|claude-5|claude-sonnet|claude-opus|claude-haiku|gemini-|pixtral|llava|qwen.*vl|qwen3|llama-3\.2-.*vision|llama-4|grok-2|grok-3|grok-4)/i.test(
      id,
    )
  ) {
    badges.push("Vision");
  }
  if (/(flash|mini|nano|haiku|instant|turbo|lite|fast|8b|small|air)/i.test(id)) {
    badges.push("Fast");
  }
  return badges;
}
