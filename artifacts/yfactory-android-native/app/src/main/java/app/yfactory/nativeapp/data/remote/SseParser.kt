package app.yfactory.nativeapp.data.remote

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

data class ParsedSseChunk(
    val thinking: String? = null,
    val text: String? = null,
)

/**
 * Pure-Kotlin SSE line parsers for Gemini, OpenAI-compatible (OpenAI, DeepSeek,
 * OpenRouter, Qwen, Custom), and Anthropic Claude streaming APIs.
 *
 * Extracts BOTH reasoning/thinking deltas and answer text deltas across all providers:
 * - Anthropic: `content_block_delta` (`thinking_delta` + `text_delta`)
 * - OpenAI / OpenRouter / DeepSeek / Qwen / Custom: `reasoning_content`, `reasoning`, `reasoning_details` + `content`
 * - Gemini: `parts[].thought == true` -> thinking, other `parts[].text` -> text
 */
object SseParser {
    private val json = Json { ignoreUnknownKeys = true }

    /** Extracts the payload after "data:" or returns null for comments/empty lines. */
    fun extractDataPayload(rawLine: String): String? {
        val line = rawLine.trim()
        if (line.isEmpty() || line.startsWith(":")) return null
        if (!line.startsWith("data:")) return null
        return line.removePrefix("data:").trim()
    }

    /** Parses a single Gemini SSE `data:` JSON payload into thinking + text deltas. */
    fun parseGeminiChunk(payload: String): ParsedSseChunk? {
        if (payload.isEmpty() || payload == "[DONE]") return null
        return runCatching {
            val root = json.parseToJsonElement(payload).jsonObject
            val candidates = root["candidates"]?.jsonArray ?: return@runCatching null
            if (candidates.isEmpty()) return@runCatching null
            val parts = candidates[0].jsonObject["content"]
                ?.jsonObject?.get("parts")
                ?.jsonArray ?: return@runCatching null
            val thoughtBuf = StringBuilder()
            val textBuf = StringBuilder()
            for (part in parts) {
                val obj = part.jsonObject
                val text = obj["text"]?.jsonPrimitive?.contentOrNull
                if (text.isNullOrEmpty()) continue
                val isThought = obj["thought"]?.jsonPrimitive?.contentOrNull.equals("true", ignoreCase = true)
                if (isThought) thoughtBuf.append(text) else textBuf.append(text)
            }
            val th = thoughtBuf.toString().ifEmpty { null }
            val tx = textBuf.toString().ifEmpty { null }
            if (th == null && tx == null) null else ParsedSseChunk(thinking = th, text = tx)
        }.getOrNull()
    }

    /** Backwards-compatible text-only Gemini delta helper. */
    fun parseGeminiDelta(payload: String): String? = parseGeminiChunk(payload)?.text

    /** Parses a single OpenAI / DeepSeek / OpenRouter / Qwen / Custom SSE `data:` JSON payload. */
    fun parseOpenAiChunk(payload: String): ParsedSseChunk? {
        if (payload.isEmpty() || payload == "[DONE]") return null
        return runCatching {
            val root = json.parseToJsonElement(payload).jsonObject
            val choices = root["choices"]?.jsonArray ?: return@runCatching null
            if (choices.isEmpty()) return@runCatching null
            val choice = choices[0].jsonObject
            val delta = choice["delta"] as? JsonObject
            val message = choice["message"] as? JsonObject

            val thinking = extractReasoningFromObject(delta) ?: extractReasoningFromObject(message)
            val content = extractContentFromObject(delta) ?: extractContentFromObject(message)

            if (thinking == null && content == null) null
            else ParsedSseChunk(thinking = thinking, text = content)
        }.getOrNull()
    }

    /** Backwards-compatible text-only OpenAI delta helper. */
    fun parseOpenAiDelta(payload: String): String? = parseOpenAiChunk(payload)?.text

    /** Parses a single Anthropic Messages API SSE `data:` JSON payload into thinking + text deltas. */
    fun parseAnthropicChunk(payload: String): ParsedSseChunk? {
        if (payload.isEmpty() || payload == "[DONE]") return null
        return runCatching {
            val root = json.parseToJsonElement(payload).jsonObject
            val type = root["type"]?.jsonPrimitive?.contentOrNull ?: return@runCatching null
            when (type) {
                "content_block_delta" -> {
                    val delta = root["delta"]?.jsonObject ?: return@runCatching null
                    val deltaType = delta["type"]?.jsonPrimitive?.contentOrNull
                    when (deltaType) {
                        "thinking_delta" -> {
                            val t = delta["thinking"]?.jsonPrimitive?.contentOrNull?.ifEmpty { null }
                            t?.let { ParsedSseChunk(thinking = it) }
                        }
                        "text_delta", null -> {
                            val t = delta["text"]?.jsonPrimitive?.contentOrNull?.ifEmpty { null }
                            t?.let { ParsedSseChunk(text = it) }
                        }
                        else -> null
                    }
                }
                else -> null
            }
        }.getOrNull()
    }

    /** Backwards-compatible text-only Anthropic delta helper. */
    fun parseAnthropicDelta(payload: String): String? = parseAnthropicChunk(payload)?.text

    /** Checks if an SSE payload contains an inline error object. */
    fun parseInlineError(payload: String): String? {
        if (payload.isEmpty() || payload == "[DONE]") return null
        return runCatching {
            val root = json.parseToJsonElement(payload).jsonObject
            val err = root["error"] ?: return@runCatching null
            val errObj = err.jsonObject
            errObj["message"]?.jsonPrimitive?.contentOrNull
                ?: errObj["type"]?.jsonPrimitive?.contentOrNull
                ?: err.toString()
        }.getOrNull()
    }

    /** Parses error body returned on non-2xx HTTP responses. */
    fun parseErrorBody(rawBody: String?): String? {
        if (rawBody.isNullOrBlank()) return null
        return runCatching {
            val root = json.parseToJsonElement(rawBody).jsonObject
            root["error"]?.jsonObject?.get("message")?.jsonPrimitive?.contentOrNull
                ?: root["message"]?.jsonPrimitive?.contentOrNull
                ?: rawBody.trim().take(280)
        }.getOrElse {
            rawBody.trim().take(280)
        }
    }

    private fun extractContentFromObject(obj: JsonObject?): String? {
        if (obj == null) return null
        val contentEl = obj["content"] ?: return null
        return when (contentEl) {
            is JsonPrimitive -> contentEl.contentOrNull?.ifEmpty { null }
            is JsonArray -> buildString {
                contentEl.forEach { part ->
                    when (part) {
                        is JsonPrimitive -> part.contentOrNull?.let { append(it) }
                        is JsonObject -> part["text"]?.jsonPrimitive?.contentOrNull?.let { append(it) }
                        else -> Unit
                    }
                }
            }.ifEmpty { null }
            else -> null
        }
    }

    private fun extractReasoningFromObject(obj: JsonObject?): String? {
        if (obj == null) return null
        val direct = (obj["reasoning_content"] as? JsonPrimitive)?.contentOrNull?.ifEmpty { null }
            ?: (obj["reasoning"] as? JsonPrimitive)?.contentOrNull?.ifEmpty { null }
            ?: (obj["thinking"] as? JsonPrimitive)?.contentOrNull?.ifEmpty { null }
        if (direct != null) return direct

        // OpenRouter `reasoning_details`: array of `{ type: "reasoning.text" | "reasoning.summary", text, summary }`
        val details = obj["reasoning_details"] as? JsonArray ?: return null
        val sb = StringBuilder()
        for (item in details) {
            val itemObj = item as? JsonObject ?: continue
            val piece = (itemObj["text"] as? JsonPrimitive)?.contentOrNull
                ?: (itemObj["summary"] as? JsonPrimitive)?.contentOrNull
            if (!piece.isNullOrEmpty()) sb.append(piece)
        }
        return sb.toString().ifEmpty { null }
    }
}
