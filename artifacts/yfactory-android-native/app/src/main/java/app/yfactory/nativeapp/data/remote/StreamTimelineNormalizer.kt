package app.yfactory.nativeapp.data.remote

import androidx.compose.runtime.Immutable
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.UUID

/**
 * Unified provider-agnostic stream events normalized from Anthropic, OpenAI/OpenRouter,
 * Google Gemini, DeepSeek, Qwen, and Custom SSE streams, plus real in-app tool invocations.
 */
sealed interface NormalizedStreamEvent {
    data class ThinkingDelta(val text: String) : NormalizedStreamEvent
    data class ToolStart(
        val id: String,
        val toolName: String,
        val title: String,
        val category: String = "tool", // "search" | "file" | "video" | "book" | "notes" | "image" | "tool"
        val inputSummary: String? = null,
    ) : NormalizedStreamEvent

    data class ToolEnd(
        val id: String,
        val toolName: String,
        val title: String? = null,
        val category: String = "tool",
        val outputSummary: String? = null,
        val isError: Boolean = false,
    ) : NormalizedStreamEvent

    data class AnswerDelta(val text: String) : NormalizedStreamEvent
}

/**
 * Persisted & immutable Claude-style timeline step rendered in the inline Summary row
 * and the expandable dark Summary bottom sheet.
 */
@Immutable
@Serializable
data class TimelineStep(
    val id: String,
    /** "thinking" | "search" | "file" | "video" | "book" | "notes" | "image" | "tool" */
    val kind: String,
    /** Concise single-sentence thinking thought OR bold tool/action title. */
    val title: String,
    /** "running" | "done" | "error" */
    val status: String = "done",
    /** Optional structured tool input (JSON/summary) expanded on tap. */
    val inputSummary: String? = null,
    /** Optional structured tool output / detail expanded on tap. */
    val outputSummary: String? = null,
    /** Optional raw tool name for telemetry/rendering. */
    val toolName: String? = null,
    val timestamp: Long = System.currentTimeMillis(),
) {
    val isThinking: Boolean get() = kind == "thinking"
    val isExpandable: Boolean get() = !isThinking && (!inputSummary.isNullOrBlank() || !outputSummary.isNullOrBlank())
}

/**
 * Split-chunk-safe incremental parser for `<think>...</think>` tags emitted by
 * DeepSeek-R1, Qwen, Ollama, and custom reasoning models.
 *
 * Guarantees tags split across arbitrary SSE chunk boundaries (e.g. `"<thi"`, `"nk>abc</th"`, `"ink>def"`)
 * never leak into the visible answer stream and are cleanly routed into ThinkingDelta vs AnswerDelta.
 */
class ThinkTagStreamParser {
    private var insideThink = false
    private val pending = StringBuilder()

    fun push(chunk: String): List<NormalizedStreamEvent> {
        if (chunk.isEmpty()) return emptyList()
        pending.append(chunk)
        val events = mutableListOf<NormalizedStreamEvent>()

        while (pending.isNotEmpty()) {
            val current = pending.toString()
            if (!insideThink) {
                val lower = current.lowercase()
                val openIdx = lower.indexOf(OPEN_TAG)
                if (openIdx >= 0) {
                    if (openIdx > 0) {
                        val before = current.substring(0, openIdx)
                        if (before.isNotEmpty()) events.add(NormalizedStreamEvent.AnswerDelta(before))
                    }
                    pending.delete(0, openIdx + OPEN_TAG.length)
                    insideThink = true
                    continue
                }
                // Check if the tail could be a partial `<think>` tag
                val holdLen = partialSuffixMatchLength(lower, OPEN_TAG)
                val emitLen = current.length - holdLen
                if (emitLen > 0) {
                    events.add(NormalizedStreamEvent.AnswerDelta(current.substring(0, emitLen)))
                    pending.delete(0, emitLen)
                }
                break
            } else {
                val lower = current.lowercase()
                val closeIdx = lower.indexOf(CLOSE_TAG)
                if (closeIdx >= 0) {
                    if (closeIdx > 0) {
                        val thought = current.substring(0, closeIdx)
                        if (thought.isNotEmpty()) events.add(NormalizedStreamEvent.ThinkingDelta(thought))
                    }
                    pending.delete(0, closeIdx + CLOSE_TAG.length)
                    insideThink = false
                    continue
                }
                val holdLen = partialSuffixMatchLength(lower, CLOSE_TAG)
                val emitLen = current.length - holdLen
                if (emitLen > 0) {
                    events.add(NormalizedStreamEvent.ThinkingDelta(current.substring(0, emitLen)))
                    pending.delete(0, emitLen)
                }
                break
            }
        }
        return events
    }

    /** Flushes any trailing buffered text at end-of-stream. */
    fun flush(): List<NormalizedStreamEvent> {
        if (pending.isEmpty()) return emptyList()
        val leftover = pending.toString()
        pending.clear()
        return listOf(
            if (insideThink) NormalizedStreamEvent.ThinkingDelta(leftover)
            else NormalizedStreamEvent.AnswerDelta(leftover),
        )
    }

    companion object {
        private const val OPEN_TAG = "<think>"
        private const val CLOSE_TAG = "</think>"

        private fun partialSuffixMatchLength(haystackLower: String, needleLower: String): Int {
            val maxCheck = minOf(haystackLower.length, needleLower.length - 1)
            for (len in maxCheck downTo 1) {
                if (haystackLower.endsWith(needleLower.substring(0, len))) {
                    return len
                }
            }
            return 0
        }
    }
}

/**
 * Accumulates normalized thinking & tool events into a clean, deduplicated,
 * Claude-style vertical timeline with Strict Truth semantics:
 * - Thinking deltas are segmented into concise single sentences and deduplicated
 *   (both identical and prefix-duplicate consecutive lines are collapsed).
 * - ToolStart / ToolEnd update existing tool steps cleanly in place.
 * - Plain chat turns with zero thinking and zero tools produce 0 steps so the UI
 *   hides the Summary row completely.
 */
class TimelineAccumulator {
    private val steps = mutableListOf<TimelineStep>()
    private val thinkingBuffer = StringBuilder()
    private var activeThinkingId: String? = null

    fun ingest(event: NormalizedStreamEvent) {
        when (event) {
            is NormalizedStreamEvent.ThinkingDelta -> ingestThinking(event.text)
            is NormalizedStreamEvent.ToolStart -> {
                finalizeActiveThinking()
                val existingIdx = steps.indexOfFirst { it.id == event.id }
                val step = TimelineStep(
                    id = event.id,
                    kind = normalizeCategory(event.category, event.toolName),
                    title = event.title.trim().ifBlank { event.toolName },
                    status = "running",
                    inputSummary = event.inputSummary?.trim()?.take(1800)?.ifBlank { null },
                    outputSummary = null,
                    toolName = event.toolName,
                )
                if (existingIdx >= 0) steps[existingIdx] = step else steps.add(step)
            }
            is NormalizedStreamEvent.ToolEnd -> {
                val existingIdx = steps.indexOfFirst { it.id == event.id }
                val status = if (event.isError) "error" else "done"
                if (existingIdx >= 0) {
                    val prev = steps[existingIdx]
                    steps[existingIdx] = prev.copy(
                        title = event.title?.trim()?.takeIf { it.isNotBlank() } ?: prev.title,
                        status = status,
                        outputSummary = event.outputSummary?.trim()?.take(2400)?.ifBlank { null } ?: prev.outputSummary,
                    )
                } else {
                    steps.add(
                        TimelineStep(
                            id = event.id,
                            kind = normalizeCategory(event.category, event.toolName),
                            title = event.title?.trim()?.takeIf { it.isNotBlank() } ?: event.toolName,
                            status = status,
                            outputSummary = event.outputSummary?.trim()?.take(2400)?.ifBlank { null },
                            toolName = event.toolName,
                        ),
                    )
                }
            }
            is NormalizedStreamEvent.AnswerDelta -> {
                if (event.text.isNotBlank()) {
                    finalizeActiveThinking()
                }
            }
        }
    }

    private fun ingestThinking(delta: String) {
        if (delta.isEmpty()) return
        thinkingBuffer.append(delta)
        extractCompletedThinkingSentences(flushAll = false)
    }

    fun finalizeAll(): List<TimelineStep> {
        finalizeActiveThinking()
        for (i in steps.indices) {
            if (steps[i].status == "running") {
                steps[i] = steps[i].copy(status = "done")
            }
        }
        return snapshot()
    }

    private fun finalizeActiveThinking() {
        extractCompletedThinkingSentences(flushAll = true)
        activeThinkingId = null
    }

    private fun extractCompletedThinkingSentences(flushAll: Boolean) {
        if (thinkingBuffer.isEmpty()) return
        val raw = thinkingBuffer.toString()
        val parts = mutableListOf<String>()
        val cur = StringBuilder()

        var i = 0
        while (i < raw.length) {
            val ch = raw[i]
            cur.append(ch)
            val isBreak = ch == '\n' ||
                ((ch == '.' || ch == '!' || ch == '?' || ch == '؟' || ch == '。') &&
                    (i + 1 >= raw.length || raw[i + 1].isWhitespace()))
            if (isBreak) {
                val sentence = cleanThinkingSentence(cur.toString())
                if (sentence.isNotEmpty()) parts.add(sentence)
                cur.clear()
            }
            i++
        }

        if (flushAll) {
            val tail = cleanThinkingSentence(cur.toString())
            if (tail.isNotEmpty()) parts.add(tail)
            thinkingBuffer.clear()
            for (s in parts) {
                addOrMergeThinkingSentence(s, isFinal = true)
            }
        } else {
            thinkingBuffer.clear()
            thinkingBuffer.append(cur)
            for (s in parts) {
                addOrMergeThinkingSentence(s, isFinal = true)
            }
            val liveTail = cleanThinkingSentence(cur.toString())
            if (liveTail.length >= 12) {
                addOrMergeThinkingSentence(liveTail, isFinal = false)
            }
        }
    }

    private fun addOrMergeThinkingSentence(sentence: String, isFinal: Boolean) {
        val clean = sentence.take(220).trim()
        if (clean.length < 3) return
        val normNew = normalizeForDedup(clean)

        // Update existing live streaming thinking step if present
        val liveId = activeThinkingId
        if (liveId != null) {
            val liveIdx = steps.indexOfFirst { it.id == liveId }
            if (liveIdx >= 0) {
                // Check against the step BEFORE the live step for prefix/exact duplicates
                val prevBeforeLive = if (liveIdx > 0) steps[liveIdx - 1] else null
                if (prevBeforeLive != null && prevBeforeLive.isThinking && isDuplicateOrPrefix(prevBeforeLive.title, clean)) {
                    // Replace previous if new is strictly longer expansion, otherwise drop live
                    if (normNew.length > normalizeForDedup(prevBeforeLive.title).length) {
                        steps[liveIdx - 1] = prevBeforeLive.copy(title = clean, status = if (isFinal) "done" else "running")
                    }
                    steps.removeAt(liveIdx)
                    if (isFinal) activeThinkingId = null
                    return
                }
                steps[liveIdx] = steps[liveIdx].copy(
                    title = clean,
                    status = if (isFinal) "done" else "running",
                )
                if (isFinal) activeThinkingId = null
                return
            }
        }

        // Deduplicate against the last thinking step (consecutive identical or prefix-duplicate)
        val last = steps.lastOrNull()
        if (last != null && last.isThinking && isDuplicateOrPrefix(last.title, clean)) {
            if (normNew.length > normalizeForDedup(last.title).length) {
                steps[steps.lastIndex] = last.copy(
                    title = clean,
                    status = if (isFinal) "done" else "running",
                )
            } else if (isFinal && last.status == "running") {
                steps[steps.lastIndex] = last.copy(status = "done")
            }
            return
        }

        // Also skip if identical sentence already appeared recently in thinking steps
        if (steps.any { it.isThinking && normalizeForDedup(it.title) == normNew }) {
            return
        }

        val id = "think_${UUID.randomUUID().toString().take(8)}"
        steps.add(
            TimelineStep(
                id = id,
                kind = "thinking",
                title = clean,
                status = if (isFinal) "done" else "running",
            ),
        )
        if (!isFinal) {
            activeThinkingId = id
        }
    }

    fun snapshot(): List<TimelineStep> = deduplicateTimelineSteps(steps)

    fun hasRealActivity(): Boolean = steps.isNotEmpty()

    companion object {
        private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

        fun encodeSteps(steps: List<TimelineStep>): String? {
            val clean = deduplicateTimelineSteps(steps)
            if (clean.isEmpty()) return null
            return runCatching { json.encodeToString(clean) }.getOrNull()
        }

        fun decodeSteps(rawJson: String?): List<TimelineStep> {
            if (rawJson.isNullOrBlank()) return emptyList()
            return runCatching {
                deduplicateTimelineSteps(json.decodeFromString<List<TimelineStep>>(rawJson))
            }.getOrDefault(emptyList())
        }

        /** Strict Truth Rule: hide the Summary row completely when 0 real steps occurred. */
        fun shouldShowSummaryRow(steps: List<TimelineStep>): Boolean = steps.isNotEmpty()

        fun deduplicateTimelineSteps(raw: List<TimelineStep>): List<TimelineStep> {
            if (raw.isEmpty()) return emptyList()
            val out = mutableListOf<TimelineStep>()
            for (step in raw) {
                val cleanTitle = step.title.trim()
                if (cleanTitle.isEmpty()) continue
                val normalized = step.copy(title = cleanTitle)
                val prev = out.lastOrNull()
                if (prev != null && prev.isThinking && normalized.isThinking) {
                    if (isDuplicateOrPrefix(prev.title, normalized.title)) {
                        if (normalizeForDedup(normalized.title).length >= normalizeForDedup(prev.title).length) {
                            out[out.lastIndex] = normalized
                        }
                        continue
                    }
                }
                if (normalized.isThinking && out.any { it.isThinking && normalizeForDedup(it.title) == normalizeForDedup(normalized.title) }) {
                    continue
                }
                out.add(normalized)
            }
            return out
        }

        fun normalizeCategory(category: String?, toolName: String?): String {
            val cat = category?.trim()?.lowercase().orEmpty()
            if (cat in setOf("thinking", "search", "file", "video", "book", "notes", "image", "tool")) {
                return cat
            }
            val tool = toolName?.trim()?.lowercase().orEmpty()
            return when {
                "search" in tool || "ysearch" in tool || "web" in tool -> "search"
                "motion" in tool || "video" in tool || "higgsfield" in tool -> "video"
                "story" in tool || "stories" in tool || "book" in tool -> "book"
                "note" in tool || "task" in tool -> "notes"
                "image" in tool -> "image"
                "file" in tool || "export" in tool || "yapp" in tool -> "file"
                else -> "tool"
            }
        }

        private fun cleanThinkingSentence(raw: String): String {
            return raw
                .replace(Regex("^[\\-*•#>\\s]+"), "")
                .replace(Regex("\\*\\*([^*]+)\\*\\*"), "$1")
                .replace(Regex("\\s+"), " ")
                .trim()
        }

        private fun normalizeForDedup(s: String): String {
            return s.lowercase()
                .replace(Regex("[\\s.,!?:;…\"'«»]+"), " ")
                .trim()
        }

        private fun isDuplicateOrPrefix(a: String, b: String): Boolean {
            val na = normalizeForDedup(a)
            val nb = normalizeForDedup(b)
            if (na.isEmpty() || nb.isEmpty()) return false
            if (na == nb) return true
            val shorter = if (na.length <= nb.length) na else nb
            val longer = if (na.length <= nb.length) nb else na
            return shorter.length >= 8 && longer.startsWith(shorter)
        }
    }
}
