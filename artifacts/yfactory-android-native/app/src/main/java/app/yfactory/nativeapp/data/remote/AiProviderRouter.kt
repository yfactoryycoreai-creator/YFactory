package app.yfactory.nativeapp.data.remote

import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.model.AiProvider
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

class AiProviderRouter(
    private val vaultManager: VaultManager,
) {
    val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private val geminiClient = GeminiStreamClient(httpClient)
    private val openAiClient = OpenAiCompatibleStreamClient(httpClient)
    private val anthropicClient = AnthropicStreamClient(httpClient)

    fun streamChat(
        provider: AiProvider,
        modelId: String,
        history: List<ChatTurn>,
        settings: AppSettings,
        systemPromptOverride: String? = null,
    ): Flow<StreamEvent> {
        val apiKey = vaultManager.getApiKey(provider.id)
        if (apiKey.isNullOrBlank() && provider != AiProvider.CUSTOM) {
            return flowOf(
                StreamEvent.Failed(
                    "Aucune clé API configurée pour ${provider.displayName}. " +
                        "Ouvrez le menu ☰ → Provider Center pour l'ajouter localement.",
                ),
            )
        }
        val cleanModel = modelId.trim().ifEmpty { provider.defaultModels.firstOrNull().orEmpty() }
        if (cleanModel.isEmpty()) {
            return flowOf(
                StreamEvent.Failed(
                    "Aucun modèle sélectionné pour ${provider.displayName}. " +
                        "Ajoutez un ID de modèle dans le sélecteur ou dans Provider Center.",
                ),
            )
        }
        val baseUrl = settings.effectiveBaseUrl(provider)
        val systemPrompt = systemPromptOverride ?: settings.systemPrompt

        return when (provider) {
            AiProvider.GEMINI -> geminiClient.streamChat(
                baseUrl = baseUrl,
                apiKey = apiKey.orEmpty(),
                modelId = cleanModel,
                history = history,
                systemPrompt = systemPrompt,
            )

            AiProvider.ANTHROPIC -> anthropicClient.streamChat(
                baseUrl = baseUrl,
                apiKey = apiKey.orEmpty(),
                modelId = cleanModel,
                history = history,
                systemPrompt = systemPrompt,
            )

            AiProvider.OPENAI,
            AiProvider.DEEPSEEK,
            AiProvider.OPENROUTER,
            AiProvider.GROQ,
            AiProvider.MISTRAL,
            AiProvider.XAI,
            AiProvider.TOGETHER,
            AiProvider.FIREWORKS,
            AiProvider.COHERE,
            AiProvider.ALIBABA,
            AiProvider.CUSTOM,
            -> openAiClient.streamChat(
                providerName = provider.displayName,
                baseUrl = baseUrl,
                apiKey = apiKey,
                modelId = cleanModel,
                history = history,
                systemPrompt = systemPrompt,
                includeOpenRouterHeaders = provider == AiProvider.OPENROUTER,
            )
        }
    }

    /**
     * Compact non-streaming completion powered by the user's OWN active AI model.
     * Used by YSearch Wave-0 LLM Research Planner and Wave-3 Sub-Dimension Gap Auditor.
     */
    suspend fun completeJson(
        provider: AiProvider,
        modelId: String,
        settings: AppSettings,
        systemPrompt: String,
        userPrompt: String,
        temperature: Double = 0.1,
        maxTokens: Int = 700,
        timeoutMs: Long = 12_000L,
    ): String? {
        val apiKey = vaultManager.getApiKey(provider.id)
        if (apiKey.isNullOrBlank() && provider != AiProvider.CUSTOM) return null
        val cleanModel = modelId.trim().ifEmpty { provider.defaultModels.firstOrNull().orEmpty() }
        if (cleanModel.isEmpty()) return null
        val baseUrl = settings.effectiveBaseUrl(provider)

        return when (provider) {
            AiProvider.GEMINI -> geminiClient.completeText(
                baseUrl = baseUrl,
                apiKey = apiKey.orEmpty(),
                modelId = cleanModel,
                systemPrompt = systemPrompt,
                userPrompt = userPrompt,
                temperature = temperature,
                maxTokens = maxTokens,
                timeoutMs = timeoutMs,
            )

            AiProvider.ANTHROPIC -> anthropicClient.completeText(
                baseUrl = baseUrl,
                apiKey = apiKey.orEmpty(),
                modelId = cleanModel,
                systemPrompt = systemPrompt,
                userPrompt = userPrompt,
                temperature = temperature,
                maxTokens = maxTokens,
                timeoutMs = timeoutMs,
            )

            else -> openAiClient.completeText(
                baseUrl = baseUrl,
                apiKey = apiKey,
                modelId = cleanModel,
                systemPrompt = systemPrompt,
                userPrompt = userPrompt,
                temperature = temperature,
                maxTokens = maxTokens,
                timeoutMs = timeoutMs,
                includeOpenRouterHeaders = provider == AiProvider.OPENROUTER,
            )
        }
    }

    suspend fun testConnection(
        provider: AiProvider,
        apiKeyOverride: String?,
        baseUrl: String,
        modelId: String?,
    ): ConnectionTestResult {
        val key = apiKeyOverride?.trim()?.ifEmpty { null } ?: vaultManager.getApiKey(provider.id)
        if (key.isNullOrBlank() && provider != AiProvider.CUSTOM) {
            return ConnectionTestResult(
                success = false,
                message = "Collez d'abord une clé API pour ${provider.displayName}.",
            )
        }
        return when (provider) {
            AiProvider.GEMINI -> geminiClient.testConnection(baseUrl, key.orEmpty())
            AiProvider.ANTHROPIC -> anthropicClient.testConnection(
                baseUrl = baseUrl,
                apiKey = key.orEmpty(),
                modelId = modelId ?: provider.defaultModels.lastOrNull().orEmpty(),
            )
            else -> openAiClient.testConnection(
                providerName = provider.displayName,
                baseUrl = baseUrl,
                apiKey = key,
                includeOpenRouterHeaders = provider == AiProvider.OPENROUTER,
            )
        }
    }

    suspend fun fetchModels(
        provider: AiProvider,
        apiKeyOverride: String?,
        baseUrl: String,
    ): ModelListResult {
        val key = apiKeyOverride?.trim()?.ifEmpty { null } ?: vaultManager.getApiKey(provider.id)
        if (key.isNullOrBlank() && provider != AiProvider.CUSTOM) {
            return ModelListResult(
                success = false,
                error = "Ajoutez d'abord une clé API pour ${provider.displayName}.",
            )
        }
        return when (provider) {
            AiProvider.GEMINI -> geminiClient.fetchModels(baseUrl, key.orEmpty())
            AiProvider.ANTHROPIC -> ModelListResult(
                success = false,
                error = "Anthropic ne propose pas d'endpoint /models public. Ajoutez un ID de modèle manuellement.",
            )
            else -> openAiClient.fetchModels(
                providerName = provider.displayName,
                baseUrl = baseUrl,
                apiKey = key,
                includeOpenRouterHeaders = provider == AiProvider.OPENROUTER,
            )
        }
    }
}
