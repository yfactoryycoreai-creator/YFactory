package app.yfactory.nativeapp.ui.chat

import androidx.compose.runtime.Immutable
import app.yfactory.nativeapp.data.local.MessageEntity
import app.yfactory.nativeapp.data.remote.ChatAttachment
import app.yfactory.nativeapp.data.remote.NormalizedStreamEvent
import app.yfactory.nativeapp.data.remote.TimelineAccumulator
import app.yfactory.nativeapp.data.remote.TimelineStep
import app.yfactory.nativeapp.data.ysearch.ActivitySummary
import app.yfactory.nativeapp.data.ysearch.TurnSource

/**
 * Isolated in-memory UI state for the single actively streaming assistant turn.
 * Never written to Room per chunk; collected ONLY by the trailing `active_stream` LazyColumn item.
 */
@Immutable
data class ActiveStreamUiState(
    val messageId: String,
    val conversationId: String,
    val content: String,
    val modelId: String,
    val providerId: String,
    val searchMode: String? = null,
    val isSearching: Boolean = false,
    val isCodeVideo: Boolean = false,
    val activitySummary: ActivitySummary? = null,
    val timelineSteps: List<TimelineStep> = emptyList(),
    val liveSources: List<TurnSource> = emptyList(),
    val liveAttachments: List<ChatAttachment> = emptyList(),
    val createdAt: Long = System.currentTimeMillis(),
)

/** Backwards-compatible alias for [ActiveStreamUiState]. */
typealias StreamingMessageState = ActiveStreamUiState

/**
 * Stable immutable wrapper around Room [MessageEntity] so historical messages
 * in LazyColumn are skipped by Compose during active streaming.
 */
@Immutable
data class StableChatMessage(
    val entity: MessageEntity,
) {
    val id: String get() = entity.id
    val role: String get() = entity.role
}

@Immutable
data class FinalizedStreamPayload(
    val messageId: String,
    val conversationId: String,
    val content: String,
    val providerId: String,
    val modelId: String,
    val isError: Boolean,
    val createdAt: Long,
    val searchMode: String?,
    val sources: List<TurnSource>,
    val attachments: List<ChatAttachment>,
    val activitySummary: ActivitySummary?,
    val timelineSteps: List<TimelineStep>,
)

/**
 * Decouples live streaming chunks from Room DB writes:
 * - Accumulates thinking/content deltas in memory and throttles UI StateFlow emissions to ~50ms (20Hz).
 * - Guarantees ZERO Room DB writes during streaming and EXACTLY ONE persistence call on finish/stop/error.
 */
class ActiveStreamSession(
    val messageId: String,
    val conversationId: String,
    initialProviderId: String,
    initialModelId: String,
    val searchMode: String?,
    val isCodeVideo: Boolean,
    val createdAt: Long = System.currentTimeMillis(),
    private val throttleMs: Long = DEFAULT_THROTTLE_MS,
    private val nowMs: () -> Long = { System.currentTimeMillis() },
    private val contentTransform: (String) -> String = { it },
    private val onEmitUi: (ActiveStreamUiState) -> Unit,
    private val onPersistOnce: suspend (FinalizedStreamPayload) -> Unit,
) {
    private val rawBuffer = StringBuilder()
    private val timelineAcc = TimelineAccumulator()
    private var lastEmitMs = 0L
    private var hasUnflushedDelta = false
    private var persisted = false

    var activeProviderId: String = initialProviderId
    var activeModelId: String = initialModelId
    var isSearching: Boolean = false
    var activitySummary: ActivitySummary? = null
    var liveSources: List<TurnSource> = emptyList()
    var liveAttachments: List<ChatAttachment> = emptyList()

    fun rawText(): String = rawBuffer.toString()

    fun hasContent(): Boolean = rawBuffer.isNotEmpty()

    fun emitInitial(searching: Boolean) {
        isSearching = searching
        emitNow()
    }

    fun onTimelineEvent(event: NormalizedStreamEvent, searching: Boolean = isSearching) {
        timelineAcc.ingest(event)
        isSearching = searching
        hasUnflushedDelta = true
        flushUi(force = true)
    }

    fun onThinkingDelta(text: String) {
        timelineAcc.ingest(NormalizedStreamEvent.ThinkingDelta(text))
        hasUnflushedDelta = true
        flushUi(force = false)
    }

    fun onContentDelta(text: String, providerId: String = activeProviderId, modelId: String = activeModelId) {
        activeProviderId = providerId
        activeModelId = modelId
        isSearching = false
        timelineAcc.ingest(NormalizedStreamEvent.AnswerDelta(text))
        rawBuffer.append(text)
        hasUnflushedDelta = true
        flushUi(force = false)
    }

    fun flushUi(force: Boolean) {
        if (!hasUnflushedDelta && !force) return
        val now = nowMs()
        if (!force && lastEmitMs > 0L && (now - lastEmitMs) < throttleMs) return
        lastEmitMs = now
        hasUnflushedDelta = false
        emitNow()
    }

    private fun emitNow() {
        val visible = contentTransform(rawBuffer.toString())
        onEmitUi(
            ActiveStreamUiState(
                messageId = messageId,
                conversationId = conversationId,
                content = visible,
                modelId = activeModelId,
                providerId = activeProviderId,
                searchMode = searchMode,
                isSearching = isSearching,
                isCodeVideo = isCodeVideo,
                activitySummary = activitySummary?.takeIf { it.steps.isNotEmpty() },
                timelineSteps = timelineAcc.snapshot(),
                liveSources = liveSources,
                liveAttachments = liveAttachments,
                createdAt = createdAt,
            ),
        )
    }

    suspend fun finalizeAndPersistOnce(
        finalContent: String,
        isError: Boolean,
        finalSources: List<TurnSource> = liveSources,
        finalAttachments: List<ChatAttachment> = liveAttachments,
    ): Boolean {
        if (persisted) return false
        persisted = true
        val finalSteps = timelineAcc.finalizeAll()
        onPersistOnce(
            FinalizedStreamPayload(
                messageId = messageId,
                conversationId = conversationId,
                content = finalContent,
                providerId = activeProviderId,
                modelId = activeModelId,
                isError = isError,
                createdAt = createdAt,
                searchMode = searchMode,
                sources = finalSources,
                attachments = finalAttachments,
                activitySummary = activitySummary?.takeIf { it.steps.isNotEmpty() },
                timelineSteps = finalSteps,
            ),
        )
        return true
    }

    companion object {
        const val DEFAULT_THROTTLE_MS = 50L
    }
}
