package app.yfactory.nativeapp.data.model

import kotlinx.serialization.Serializable

enum class AiProvider(
    val id: String,
    val displayName: String,
    val shortName: String,
    val defaultBaseUrl: String,
    val defaultModels: List<String>,
    val supportsLiveModelFetch: Boolean,
    val keyPlaceholder: String,
    val docsHint: String,
) {
    GEMINI(
        id = "gemini",
        displayName = "Google Gemini",
        shortName = "Gemini",
        defaultBaseUrl = "https://generativelanguage.googleapis.com/v1beta",
        defaultModels = listOf(
            "gemini-2.5-flash",
            "gemini-2.5-pro",
            "gemini-3.5-flash-lite",
            "gemini-4-helium",
            "gemini-4-hydrogen",
        ),
        supportsLiveModelFetch = true,
        keyPlaceholder = "AIza...",
        docsHint = "Google AI Studio (gratuit ou payant)",
    ),
    OPENAI(
        id = "openai",
        displayName = "OpenAI",
        shortName = "OpenAI",
        defaultBaseUrl = "https://api.openai.com/v1",
        defaultModels = listOf(
            "gpt-4.1",
            "gpt-4.1-mini",
            "o4-mini",
        ),
        supportsLiveModelFetch = true,
        keyPlaceholder = "sk-...",
        docsHint = "platform.openai.com/api-keys",
    ),
    ANTHROPIC(
        id = "anthropic",
        displayName = "Anthropic Claude",
        shortName = "Claude",
        defaultBaseUrl = "https://api.anthropic.com/v1",
        defaultModels = listOf(
            "claude-sonnet-4-20250514",
            "claude-3-7-sonnet-latest",
            "claude-3-5-haiku-latest",
        ),
        supportsLiveModelFetch = false,
        keyPlaceholder = "sk-ant-...",
        docsHint = "console.anthropic.com",
    ),
    DEEPSEEK(
        id = "deepseek",
        displayName = "DeepSeek",
        shortName = "DeepSeek",
        defaultBaseUrl = "https://api.deepseek.com/v1",
        defaultModels = listOf(
            "deepseek-chat",
            "deepseek-reasoner",
        ),
        supportsLiveModelFetch = true,
        keyPlaceholder = "sk-...",
        docsHint = "platform.deepseek.com",
    ),
    OPENROUTER(
        id = "openrouter",
        displayName = "OpenRouter",
        shortName = "OpenRouter",
        defaultBaseUrl = "https://openrouter.ai/api/v1",
        defaultModels = listOf(
            "deepseek/deepseek-chat-v3-0324:free",
            "meta-llama/llama-3.3-70b-instruct:free",
            "google/gemini-2.5-flash",
            "anthropic/claude-sonnet-4",
        ),
        supportsLiveModelFetch = true,
        keyPlaceholder = "sk-or-v1-...",
        docsHint = "openrouter.ai/keys (modèles gratuits & payants)",
    ),
    CUSTOM(
        id = "custom",
        displayName = "Custom OpenAI-Compatible",
        shortName = "Custom",
        defaultBaseUrl = "",
        defaultModels = emptyList(),
        supportsLiveModelFetch = true,
        keyPlaceholder = "Clé API (optionnelle pour proxy local)",
        docsHint = "Groq, Mistral, Together, Ollama, vLLM, etc.",
    );

    companion object {
        fun fromId(id: String?): AiProvider =
            entries.firstOrNull { it.id == id } ?: GEMINI
    }
}

enum class SearchMode(val id: String, val label: String) {
    OFF("off", "Off"),
    WEB("web", "Web"),
    DEEP("deep", "Deep");

    companion object {
        fun fromId(id: String?): SearchMode =
            entries.firstOrNull { it.id == id } ?: OFF
    }
}

enum class WorkspaceTab(val route: String, val label: String) {
    IMAGE("image", "Image"),
    AGENT("agent", "Agent"),
    STORIES("stories", "Mes histoires"),
}

@Serializable
data class CustomModelEntry(
    val providerId: String,
    val modelId: String,
)
