package app.yfactory.nativeapp.data.model

/**
 * Driftgrav-grade chat model filter, deduplicator, and capability tagger.
 * Excludes non-chat models (TTS, transcription, audio-only, embeddings, image-only,
 * video-only, moderation) from Chat model pickers and removes all duplicates.
 */
object ChatModelFilter {

    private val NON_CHAT_PATTERNS = listOf(
        // TTS / Speech synthesis
        Regex("(?i)(^|[/_.-])tts([/_.-]|$)"),
        Regex("(?i)-tts$"),
        Regex("(?i)^tts-"),
        Regex("(?i)(^|[/_.-])(speech|kokoro|bark|elevenlabs|orpheus|playai-tts)([/_.-]|$)"),
        // Transcription / ASR / STT / Audio-only / Realtime
        Regex("(?i)(^|[/_.-])(transcribe|whisper|stt|asr|diarize)([/_.-]|$)"),
        Regex("(?i)(^|[/_.-])(audio-preview|native-audio|realtime|live-preview)([/_.-]|$)"),
        // Embeddings & Rerankers
        Regex("(?i)(embed|embedding|text-embedding|bge-|e5-|rerank|reranker|jina-embeddings)"),
        // Image generation / editing only
        Regex("(?i)(^|[/_.-])(dall-e|imagen|gpt-image|flux|sd3|sdxl|stable-diffusion|seedream|cogview|wanx|midjourney|ideogram|recraft|qwen-image|glm-image)([/_.-]|$)"),
        Regex("(?i)-image($|-generation|-preview|-flash|-edit)"),
        // Video generation only
        Regex("(?i)(^|[/_.-])(veo|sora|kling|runway|luma|pika|minimax-video|hailuo)([/_.-]|$)"),
        // Moderation & legacy completions
        Regex("(?i)(moderation|omni-moderation|babbage|davinci|ada-002|^aqa$)"),
    )

    /** Normalizes a model ID for deduplication (strips `models/` prefix, trims, lowercases). */
    fun canonicalKey(modelId: String): String =
        modelId.trim().removePrefix("models/").trim().lowercase()

    /** Returns true if the model ID is compatible with interactive text Chat. */
    fun isChatCompatible(modelId: String): Boolean {
        val clean = modelId.trim().removePrefix("models/").trim()
        if (clean.isEmpty()) return false
        return NON_CHAT_PATTERNS.none { it.containsMatchIn(clean) }
    }

    /** Filters out non-chat models and strictly deduplicates by canonical ID while preserving order. */
    fun filterAndDeduplicate(models: List<String>): List<String> {
        val seen = HashSet<String>(models.size)
        val out = ArrayList<String>(models.size)
        for (raw in models) {
            val clean = raw.trim().removePrefix("models/").trim()
            if (clean.isEmpty() || !isChatCompatible(clean)) continue
            val key = clean.lowercase()
            if (seen.add(key)) {
                out.add(clean)
            }
        }
        return out
    }

    /** Infers crisp Driftgrav-style capability badges (`Chat`, `Reasoning`, `Vision`, `Fast`). */
    fun inferCapabilities(modelId: String): List<String> {
        val id = canonicalKey(modelId)
        val tags = mutableListOf("Chat")
        val isReasoning = Regex("(?i)(reasoner|thinking|\\br1\\b|\\bo1\\b|\\bo3\\b|\\bo4\\b|deepseek-r|qwq|magistral|gemini-2\\.5-pro|gemini-2\\.5-flash|gemini-3|gemini-4|claude-3-7|claude-4|claude-opus|claude-sonnet|kimi-k2|glm-4\\.5)").containsMatchIn(id)
        val isVision = Regex("(?i)(vision|vl\\b|vl-|gpt-4o|gpt-4\\.1|gpt-5|gpt-6|o4-mini|claude-3|claude-4|claude-5|gemini-|pixtral|llava|qwen.*vl|qwen3|llama-3\\.2-.*vision|llama-4|grok-2|grok-3|grok-4)").containsMatchIn(id)
        val isFast = Regex("(?i)(flash|mini|nano|haiku|instant|turbo|lite|fast|8b|small|air)").containsMatchIn(id)

        if (isReasoning) tags.add("Reasoning")
        if (isVision) tags.add("Vision")
        if (isFast) tags.add("Fast")
        return tags
    }
}
