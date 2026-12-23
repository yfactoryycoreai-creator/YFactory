package app.yfactory.nativeapp.data.model

import kotlinx.serialization.Serializable

enum class AiProvider(
    val id: String,
    val displayName: String,
    val shortName: String,
    val defaultBaseUrl: String,
    val defaultModels: List<String>,
    val supportsLiveModelFetch: Boolean,
    val hasFreeTier: Boolean,
    val keyPlaceholder: String,
    val docsHint: String,
    val apiKeyUrl: String,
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
        hasFreeTier = true,
        keyPlaceholder = "AIza...",
        docsHint = "Google AI Studio · Gratuit & payant",
        apiKeyUrl = "https://aistudio.google.com/apikey",
    ),
    OPENAI(
        id = "openai",
        displayName = "OpenAI",
        shortName = "OpenAI",
        defaultBaseUrl = "https://api.openai.com/v1",
        defaultModels = listOf(
            "gpt-4.1",
            "gpt-4.1-mini",
            "gpt-4.1-nano",
            "o4-mini",
            "gpt-4o",
        ),
        supportsLiveModelFetch = true,
        hasFreeTier = false,
        keyPlaceholder = "sk-...",
        docsHint = "platform.openai.com/api-keys",
        apiKeyUrl = "https://platform.openai.com/api-keys",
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
        hasFreeTier = false,
        keyPlaceholder = "sk-ant-...",
        docsHint = "console.anthropic.com",
        apiKeyUrl = "https://console.anthropic.com/settings/keys",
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
        hasFreeTier = false,
        keyPlaceholder = "sk-...",
        docsHint = "platform.deepseek.com",
        apiKeyUrl = "https://platform.deepseek.com/api_keys",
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
            "openai/gpt-4.1-mini",
        ),
        supportsLiveModelFetch = true,
        hasFreeTier = true,
        keyPlaceholder = "sk-or-v1-...",
        docsHint = "openrouter.ai/keys · Gratuit & multi-modèles",
        apiKeyUrl = "https://openrouter.ai/keys",
    ),
    GROQ(
        id = "groq",
        displayName = "Groq",
        shortName = "Groq",
        defaultBaseUrl = "https://api.groq.com/openai/v1",
        defaultModels = listOf(
            "llama-3.3-70b-versatile",
            "llama-3.1-8b-instant",
            "qwen-qwq-32b",
            "mixtral-8x7b-32768",
        ),
        supportsLiveModelFetch = true,
        hasFreeTier = true,
        keyPlaceholder = "gsk_...",
        docsHint = "console.groq.com · Ultra-rapide & gratuit",
        apiKeyUrl = "https://console.groq.com/keys",
    ),
    MISTRAL(
        id = "mistral",
        displayName = "Mistral AI",
        shortName = "Mistral",
        defaultBaseUrl = "https://api.mistral.ai/v1",
        defaultModels = listOf(
            "mistral-large-latest",
            "mistral-medium-latest",
            "mistral-small-latest",
            "codestral-latest",
        ),
        supportsLiveModelFetch = true,
        hasFreeTier = true,
        keyPlaceholder = "Clé API Mistral...",
        docsHint = "console.mistral.ai/api-keys",
        apiKeyUrl = "https://console.mistral.ai/api-keys/",
    ),
    XAI(
        id = "xai",
        displayName = "xAI (Grok)",
        shortName = "Grok",
        defaultBaseUrl = "https://api.x.ai/v1",
        defaultModels = listOf(
            "grok-3",
            "grok-3-mini",
            "grok-2-latest",
        ),
        supportsLiveModelFetch = true,
        hasFreeTier = false,
        keyPlaceholder = "xai-...",
        docsHint = "console.x.ai",
        apiKeyUrl = "https://console.x.ai/",
    ),
    TOGETHER(
        id = "together",
        displayName = "Together AI",
        shortName = "Together",
        defaultBaseUrl = "https://api.together.xyz/v1",
        defaultModels = listOf(
            "meta-llama/Llama-3.3-70B-Instruct-Turbo",
            "deepseek-ai/DeepSeek-V3",
            "Qwen/Qwen2.5-72B-Instruct-Turbo",
        ),
        supportsLiveModelFetch = true,
        hasFreeTier = false,
        keyPlaceholder = "Clé API Together...",
        docsHint = "api.together.ai/settings/api-keys",
        apiKeyUrl = "https://api.together.ai/settings/api-keys",
    ),
    FIREWORKS(
        id = "fireworks",
        displayName = "Fireworks AI",
        shortName = "Fireworks",
        defaultBaseUrl = "https://api.fireworks.ai/inference/v1",
        defaultModels = listOf(
            "accounts/fireworks/models/llama-v3p3-70b-instruct",
            "accounts/fireworks/models/deepseek-v3",
        ),
        supportsLiveModelFetch = true,
        hasFreeTier = false,
        keyPlaceholder = "fw_...",
        docsHint = "fireworks.ai/account/api-keys",
        apiKeyUrl = "https://fireworks.ai/account/api-keys",
    ),
    COHERE(
        id = "cohere",
        displayName = "Cohere",
        shortName = "Cohere",
        defaultBaseUrl = "https://api.cohere.com/compatibility/v1",
        defaultModels = listOf(
            "command-a-03-2025",
            "command-r-plus-08-2024",
            "command-r-08-2024",
        ),
        supportsLiveModelFetch = true,
        hasFreeTier = true,
        keyPlaceholder = "Clé API Cohere...",
        docsHint = "dashboard.cohere.com/api-keys",
        apiKeyUrl = "https://dashboard.cohere.com/api-keys",
    ),
    ALIBABA(
        id = "alibaba",
        displayName = "Alibaba Qwen",
        shortName = "Qwen",
        defaultBaseUrl = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
        defaultModels = listOf(
            "qwen-plus",
            "qwen-max",
            "qwen-turbo",
            "qwen2.5-72b-instruct",
        ),
        supportsLiveModelFetch = true,
        hasFreeTier = false,
        keyPlaceholder = "sk-...",
        docsHint = "Alibaba Cloud Model Studio",
        apiKeyUrl = "https://modelstudio.console.alibabacloud.com/",
    ),
    CUSTOM(
        id = "custom",
        displayName = "Custom OpenAI-Compatible",
        shortName = "Custom",
        defaultBaseUrl = "",
        defaultModels = emptyList(),
        supportsLiveModelFetch = true,
        hasFreeTier = false,
        keyPlaceholder = "Clé API (optionnelle pour proxy local)",
        docsHint = "Ollama, vLLM, LM Studio, LiteLLM, etc.",
        apiKeyUrl = "",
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
