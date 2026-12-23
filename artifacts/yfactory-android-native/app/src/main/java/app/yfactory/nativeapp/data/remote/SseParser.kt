package app.yfactory.nativeapp.data.remote

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Pure-Kotlin SSE line parsers for Gemini, OpenAI-compatible (OpenAI, DeepSeek,
 * OpenRouter, Custom), and Anthropic Claude streaming APIs.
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

    /** Parses a single Gemini SSE `data:` JSON payload into delta text. */
    fun parseGeminiDelta(payload: String): String? {
        if (payload.isEmpty() || payload == "[DONE]") return null
        return runCatching {
            val root = json.parseToJsonElement(payload).jsonObject
            val candidates = root["candidates"]?.jsonArray ?: return@runCatching null
            if (candidates.isEmpty()) return@runCatching null
            val parts = candidates[0].jsonObject["content"]
                ?.jsonObject?.get("parts")
                ?.jsonArray ?: return@runCatching null
            val buffer = StringBuilder()
            for (part in parts) {
                val obj = part.jsonObject
                // Skip non-text thought metadata unless text is present
                val isThought = obj["thought"]?.jsonPrimitive?.contentOrNull == "true"
                if (isThought) continue
                val text = obj["text"]?.jsonPrimitive?.contentOrNull
                if (!text.isNullOrEmpty()) buffer.append(text)
            }
            buffer.toString().ifEmpty { null }
        }.getOrNull()
    }

    /** Parses a single OpenAI / DeepSeek / OpenRouter / Custom SSE `data:` JSON payload. */
    fun parseOpenAiDelta(payload: String): String? {
        if (payload.isEmpty() || payload == "[DONE]") return null
        return runCatching {
            val root = json.parseToJsonElement(payload).jsonObject
            val choices = root["choices"]?.jsonArray ?: return@runCatching null
            if (choices.isEmpty()) return@runCatching null
            val choice = choices[0].jsonObject
            val delta = choice["delta"]?.jsonObject
            val content = delta?.get("content")?.jsonPrimitive?.contentOrNull
            if (!content.isNullOrEmpty()) {
                content
            } else {
                // Fallback for providers returning reasoning_content or message.content
                choice["message"]?.jsonObject?.get("content")?.jsonPrimitive?.contentOrNull
                    ?.ifEmpty { null }
            }
        }.getOrNull()
    }

    /** Parses a single Anthropic Messages API SSE `data:` JSON payload. */
    fun parseAnthropicDelta(payload: String): String? {
        if (payload.isEmpty() || payload == "[DONE]") return null
        return runCatching {
            val root = json.parseToJsonElement(payload).jsonObject
            val type = root["type"]?.jsonPrimitive?.contentOrNull ?: return@runCatching null
            when (type) {
                "content_block_delta" -> {
                    val delta = root["delta"]?.jsonObject ?: return@runCatching null
                    val deltaType = delta["type"]?.jsonPrimitive?.contentOrNull
                    if (deltaType == "text_delta" || deltaType == null) {
                        delta["text"]?.jsonPrimitive?.contentOrNull?.ifEmpty { null }
                    } else null
                }
                else -> null
            }
        }.getOrNull()
    }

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
}
