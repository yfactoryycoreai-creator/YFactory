package app.yfactory.nativeapp.data.remote

import kotlinx.serialization.Serializable

@Serializable
data class ChatAttachment(
    val id: String,
    val kind: String, // "image" | "file" | "video"
    val name: String,
    val mimeType: String,
    val base64Data: String? = null,
    val textContent: String? = null,
    val localPath: String? = null,
    val sizeBytes: Long = 0L,
    val thumbnailBase64: String? = null,
    val durationMs: Long = 0L,
)

data class ChatTurn(
    val role: String, // "user" | "assistant" | "system"
    val content: String,
    val attachments: List<ChatAttachment> = emptyList(),
)

sealed interface StreamEvent {
    data class ThinkingDelta(val text: String) : StreamEvent
    data class Delta(val text: String) : StreamEvent
    data object Completed : StreamEvent
    data class Failed(val message: String) : StreamEvent
}

data class ConnectionTestResult(
    val success: Boolean,
    val message: String,
    val discoveredModels: List<String> = emptyList(),
    val latencyMs: Long = 0L,
)

data class ModelListResult(
    val success: Boolean,
    val models: List<String> = emptyList(),
    val error: String? = null,
)
