package app.yfactory.nativeapp.data.ysearch

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonPrimitive

/**
 * Zero-leakage streaming & final parser for YSearch follow-up question markers.
 *
 * Format appended by the model in Web & Deep modes:
 *   <!--YSEARCH_FOLLOWUPS
 *   ["Question 1?", "Question 2?", "Question 3?"]
 *   YSEARCH_FOLLOWUPS-->
 */
object FollowUpParser {
    private const val FOLLOWUP_OPEN_MARKER = "<!--YSEARCH_FOLLOWUPS"
    private val FOLLOWUP_BLOCK_RE = Regex(
        "<!--\\s*YSEARCH_FOLLOWUPS\\s*([\\s\\S]*?)\\s*YSEARCH_FOLLOWUPS\\s*-->",
        RegexOption.IGNORE_CASE,
    )
    private val FOLLOWUP_OPEN_RE = Regex("<!--\\s*YSEARCH_FOLLOWUPS\\b", RegexOption.IGNORE_CASE)
    private val QUOTED_ITEM_RE = Regex("\"([^\"\\n]{6,220})\"")
    private val json = Json { ignoreUnknownKeys = true }

    private fun findPartialOpeningMarkerIndex(text: String): Int {
        val maxCheck = minOf(text.length, FOLLOWUP_OPEN_MARKER.length + 4)
        val tailStart = text.length - maxCheck
        val tail = text.substring(tailStart)
        val commentStart = tail.lastIndexOf("<!--")
        if (commentStart < 0) return -1

        val afterOpen = tail.substring(commentStart + 4).trimStart()
        if (afterOpen.isEmpty()) return tailStart + commentStart

        val targetWord = "YSEARCH_FOLLOWUPS"
        val upperAfter = afterOpen.uppercase()
        if (targetWord.startsWith(upperAfter) || upperAfter.startsWith(targetWord)) {
            return tailStart + commentStart
        }
        return -1
    }

    /** Strips completed and in-flight partial `<!--YSEARCH_FOLLOWUPS...` blocks during live streaming. */
    fun stripFollowUpMarkerStreaming(raw: String): String {
        if (raw.isEmpty()) return ""
        var out = FOLLOWUP_BLOCK_RE.replace(raw, "")
        val openMatch = FOLLOWUP_OPEN_RE.find(out)
        if (openMatch != null) {
            out = out.substring(0, openMatch.range.first)
        } else {
            val partialIdx = findPartialOpeningMarkerIndex(out)
            if (partialIdx >= 0) {
                out = out.substring(0, partialIdx)
            }
        }
        return out.trimEnd()
    }

    private fun parsePayload(payload: String): List<String> {
        val clean = payload
            .replace(Regex("^```(?:json)?\\s*", RegexOption.IGNORE_CASE), "")
            .replace(Regex("\\s*```$"), "")
            .trim()
        if (clean.isEmpty()) return emptyList()

        val parsed = runCatching {
            val arr = json.parseToJsonElement(clean) as? JsonArray ?: return@runCatching emptyList()
            arr.mapNotNull { el ->
                runCatching { el.jsonPrimitive.content }.getOrNull()
                    ?.replace(Regex("\\s+"), " ")
                    ?.trim()
                    ?.takeIf { it.length in 6..220 }
            }.take(3)
        }.getOrNull()
        if (!parsed.isNullOrEmpty()) return parsed

        return QUOTED_ITEM_RE.findAll(clean)
            .map { it.groupValues[1].replace(Regex("\\s+"), " ").trim() }
            .filter { it.length >= 6 }
            .take(3)
            .toList()
    }

    /** Extracts up to 3 follow-up questions and returns clean Markdown without marker residue. */
    fun extractFollowUpsAndCleanText(raw: String): Pair<String, List<String>> {
        if (raw.isEmpty()) return "" to emptyList()
        var followUps = emptyList<String>()
        FOLLOWUP_BLOCK_RE.findAll(raw).forEach { match ->
            val parsed = parsePayload(match.groupValues[1])
            if (parsed.isNotEmpty()) followUps = parsed
        }
        if (followUps.isEmpty()) {
            val openMatch = FOLLOWUP_OPEN_RE.find(raw)
            if (openMatch != null) {
                val remainder = raw.substring(openMatch.range.last + 1)
                followUps = parsePayload(remainder)
            }
        }
        val cleanText = stripFollowUpMarkerStreaming(raw).trim()
        return cleanText to followUps.distinct().take(3)
    }
}
