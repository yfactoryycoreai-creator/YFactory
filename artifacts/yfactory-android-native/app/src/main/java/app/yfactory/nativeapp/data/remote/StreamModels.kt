package app.yfactory.nativeapp.data.remote

data class ChatTurn(
    val role: String, // "user" | "assistant" | "system"
    val content: String,
)

sealed interface StreamEvent {
    data class Delta(val text: String) : StreamEvent
    data object Completed : StreamEvent
    data class Failed(val message: String) : StreamEvent
}

data class ConnectionTestResult(
    val success: Boolean,
    val message: String,
    val discoveredModels: List<String> = emptyList(),
)

data class ModelListResult(
    val success: Boolean,
    val models: List<String> = emptyList(),
    val error: String? = null,
)
