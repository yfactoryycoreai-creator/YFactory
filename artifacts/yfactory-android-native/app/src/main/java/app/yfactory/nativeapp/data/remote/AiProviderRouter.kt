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
    private val httpClient: OkHttpClient = OkHttpClient.Builder()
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
    ): Flow<StreamEvent> {
        val apiKey = vaultManager.getApiKey(provider.id)
        if (apiKey.isNullOrBlank() && provider != AiProvider.CUSTOM) {
            return flowOf(
                StreamEvent.Failed(
                    "Aucune clé API configurée pour ${provider.displayName}. " +
                        "Ouvrez le menu ☰ → Clés API pour l'ajouter localement.",
                ),
            )
        }
        val cleanModel = modelId.trim().ifEmpty { provider.defaultModels.firstOrNull().orEmpty() }
        if (cleanModel.isEmpty()) {
            return flowOf(
                StreamEvent.Failed(
                    "Aucun modèle sélectionné pour ${provider.displayName}. " +
                        "Ajoutez un ID de modèle dans le sélecteur ou dans Clés API.",
                ),
            )
        }
        val baseUrl = settings.effectiveBaseUrl(provider)
        val systemPrompt = settings.systemPrompt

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
            AiProvider.OPENAI,
            AiProvider.DEEPSEEK,
            AiProvider.OPENROUTER,
            AiProvider.CUSTOM,
            -> openAiClient.testConnection(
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
                error = "Anthropic ne propose pas d'endpoint /models public sans liste fixe. Ajoutez un modèle manuellement.",
            )
            AiProvider.OPENAI,
            AiProvider.DEEPSEEK,
            AiProvider.OPENROUTER,
            AiProvider.CUSTOM,
            -> openAiClient.fetchModels(
                providerName = provider.displayName,
                baseUrl = baseUrl,
                apiKey = key,
                includeOpenRouterHeaders = provider == AiProvider.OPENROUTER,
            )
        }
    }
}
