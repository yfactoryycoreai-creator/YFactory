package app.yfactory.nativeapp.data.remote

import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.model.AiProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

data class CloudflareCredential(
    val accountId: String,
    val apiToken: String,
)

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

    fun parseCloudflareCredential(raw: String?): CloudflareCredential? {
        val clean = raw?.trim().orEmpty()
        val idx = clean.indexOf(':')
        if (idx <= 0 || idx >= clean.lastIndex) return null
        val accountId = clean.substring(0, idx).trim()
        val apiToken = clean.substring(idx + 1).trim()
        if (accountId.isEmpty() || apiToken.isEmpty()) return null
        return CloudflareCredential(accountId = accountId, apiToken = apiToken)
    }

    private fun resolveEffectiveEndpoint(
        provider: AiProvider,
        rawBaseUrl: String,
        rawApiKey: String?,
    ): Triple<String, String?, String> {
        val cleanedBase = rawBaseUrl.trim().trimEnd('/').ifEmpty { provider.defaultBaseUrl }
        if (provider == AiProvider.CLOUDFLARE) {
            val cf = parseCloudflareCredential(rawApiKey)
            if (cf != null) {
                val root = cleanedBase.removeSuffix("/ai/v1").trimEnd('/')
                val cfBase = if (root.contains("/accounts/")) root else "$root/accounts/${cf.accountId}"
                return Triple(cfBase, cf.apiToken, "/ai/v1/chat/completions")
            }
        }
        return Triple(cleanedBase, rawApiKey, provider.chatPath)
    }

    fun streamChat(
        provider: AiProvider,
        modelId: String,
        history: List<ChatTurn>,
        settings: AppSettings,
        systemPromptOverride: String? = null,
    ): Flow<StreamEvent> {
        if (!provider.supportsChat) {
            return flowOf(
                StreamEvent.Failed(
                    "${provider.displayName} est dédié à la génération d'images. " +
                        "Utilisez-le dans l'onglet Image ou choisissez un modèle texte.",
                ),
            )
        }
        val apiKey = vaultManager.getApiKey(provider.id)
        if (apiKey.isNullOrBlank() && provider != AiProvider.CUSTOM && provider != AiProvider.POLLINATIONS) {
            return flowOf(
                StreamEvent.Failed(
                    "Aucune clé API configurée pour ${provider.displayName}. " +
                        "Ouvrez le menu ☰ → Provider Center pour l'ajouter localement.",
                ),
            )
        }
        if (provider == AiProvider.CLOUDFLARE && parseCloudflareCredential(apiKey) == null) {
            return flowOf(
                StreamEvent.Failed(
                    "Format Cloudflare invalide. Enregistrez votre clé au format accountId:apiToken.",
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
        val rawBaseUrl = settings.effectiveBaseUrl(provider)
        val systemPrompt = systemPromptOverride ?: settings.systemPrompt

        return when (provider) {
            AiProvider.GEMINI, AiProvider.GOOGLE -> geminiClient.streamChat(
                baseUrl = rawBaseUrl,
                apiKey = apiKey.orEmpty(),
                modelId = cleanModel,
                history = history,
                systemPrompt = systemPrompt,
            )

            AiProvider.ANTHROPIC -> anthropicClient.streamChat(
                baseUrl = rawBaseUrl,
                apiKey = apiKey.orEmpty(),
                modelId = cleanModel,
                history = history,
                systemPrompt = systemPrompt,
            )

            else -> {
                val (baseUrl, effectiveKey, chatPath) = resolveEffectiveEndpoint(provider, rawBaseUrl, apiKey)
                openAiClient.streamChat(
                    providerName = provider.displayName,
                    baseUrl = baseUrl,
                    apiKey = effectiveKey,
                    modelId = cleanModel,
                    history = history,
                    systemPrompt = systemPrompt,
                    includeOpenRouterHeaders = provider == AiProvider.OPENROUTER,
                    chatPath = chatPath,
                )
            }
        }
    }

    /**
     * Non-streaming completion powered by the user's OWN active AI model.
     * Used by YSearch, Image prompt enhancement, Story generator, YNotes AI actions, and YApps.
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
        if (!provider.supportsChat) return null
        val apiKey = vaultManager.getApiKey(provider.id)
        if (apiKey.isNullOrBlank() && provider != AiProvider.CUSTOM && provider != AiProvider.POLLINATIONS) return null
        val cleanModel = modelId.trim().ifEmpty { provider.defaultModels.firstOrNull().orEmpty() }
        if (cleanModel.isEmpty()) return null
        val rawBaseUrl = settings.effectiveBaseUrl(provider)

        return when (provider) {
            AiProvider.GEMINI, AiProvider.GOOGLE -> geminiClient.completeText(
                baseUrl = rawBaseUrl,
                apiKey = apiKey.orEmpty(),
                modelId = cleanModel,
                systemPrompt = systemPrompt,
                userPrompt = userPrompt,
                temperature = temperature,
                maxTokens = maxTokens,
                timeoutMs = timeoutMs,
            )

            AiProvider.ANTHROPIC -> anthropicClient.completeText(
                baseUrl = rawBaseUrl,
                apiKey = apiKey.orEmpty(),
                modelId = cleanModel,
                systemPrompt = systemPrompt,
                userPrompt = userPrompt,
                temperature = temperature,
                maxTokens = maxTokens,
                timeoutMs = timeoutMs,
            )

            else -> {
                val (baseUrl, effectiveKey, chatPath) = resolveEffectiveEndpoint(provider, rawBaseUrl, apiKey)
                if (provider == AiProvider.CLOUDFLARE && parseCloudflareCredential(apiKey) == null) {
                    return null
                }
                openAiClient.completeText(
                    baseUrl = baseUrl,
                    apiKey = effectiveKey,
                    modelId = cleanModel,
                    systemPrompt = systemPrompt,
                    userPrompt = userPrompt,
                    temperature = temperature,
                    maxTokens = maxTokens,
                    timeoutMs = timeoutMs,
                    includeOpenRouterHeaders = provider == AiProvider.OPENROUTER,
                    chatPath = chatPath,
                )
            }
        }
    }

    /**
     * Picks the best available configured chat provider (active first, then any configured chat key).
     */
    fun resolveBestChatTarget(settings: AppSettings): Pair<AiProvider, String>? {
        val active = settings.activeProvider
        if (active.supportsChat && (vaultManager.hasKey(active.id) || active == AiProvider.CUSTOM || active == AiProvider.POLLINATIONS)) {
            val model = settings.activeModelId.ifBlank { settings.modelsFor(active).firstOrNull().orEmpty() }
            if (model.isNotBlank()) return active to model
        }
        val preferred = listOf(
            AiProvider.GEMINI,
            AiProvider.GOOGLE,
            AiProvider.OPENROUTER,
            AiProvider.OPENAI,
            AiProvider.GROQ,
            AiProvider.ANTHROPIC,
            AiProvider.DEEPSEEK,
            AiProvider.MISTRAL,
        )
        for (p in preferred + AiProvider.chatProviders) {
            if (!p.supportsChat || !vaultManager.hasKey(p.id)) continue
            val m = settings.modelsFor(p).firstOrNull().orEmpty()
            if (m.isNotBlank()) return p to m
        }
        return null
    }

    suspend fun testConnection(
        provider: AiProvider,
        apiKeyOverride: String?,
        baseUrl: String,
        modelId: String?,
    ): ConnectionTestResult {
        val key = apiKeyOverride?.trim()?.ifEmpty { null } ?: vaultManager.getApiKey(provider.id)
        if (key.isNullOrBlank() && provider != AiProvider.CUSTOM && provider != AiProvider.POLLINATIONS) {
            return ConnectionTestResult(
                success = false,
                message = "Collez d'abord une clé API pour ${provider.displayName}.",
            )
        }
        return when (provider) {
            AiProvider.GEMINI, AiProvider.GOOGLE -> geminiClient.testConnection(baseUrl, key.orEmpty())
            AiProvider.ANTHROPIC -> anthropicClient.testConnection(
                baseUrl = baseUrl,
                apiKey = key.orEmpty(),
                modelId = modelId ?: provider.defaultModels.lastOrNull().orEmpty(),
            )
            AiProvider.CLOUDFLARE -> testCloudflareConnection(baseUrl, key.orEmpty())
            AiProvider.BLACK_FOREST_LABS -> testSimpleGetAuth(
                providerName = provider.displayName,
                url = "https://api.bfl.ai/v1/get_result?id=ping",
                headerName = "x-key",
                headerValue = key.orEmpty(),
                accept404AsValid = true,
            )
            AiProvider.STABILITY_AI -> testSimpleGetAuth(
                providerName = provider.displayName,
                url = "https://api.stability.ai/v1/user/balance",
                headerName = "Authorization",
                headerValue = "Bearer ${key.orEmpty()}",
                accept404AsValid = false,
            )
            AiProvider.REPLICATE -> testSimpleGetAuth(
                providerName = provider.displayName,
                url = "https://api.replicate.com/v1/account",
                headerName = "Authorization",
                headerValue = "Bearer ${key.orEmpty()}",
                accept404AsValid = false,
            )
            AiProvider.FAL -> ConnectionTestResult(
                success = key.orEmpty().contains(':'),
                message = if (key.orEmpty().contains(':')) {
                    "Format clé fal.ai valide (utilisée dans l'onglet Image)."
                } else {
                    "Format attendu pour fal.ai : key_id:key_secret"
                },
            )
            AiProvider.PERPLEXITY, AiProvider.MINIMAX -> {
                val started = System.currentTimeMillis()
                val (resolvedBase, effectiveKey, chatPath) = resolveEffectiveEndpoint(provider, baseUrl, key)
                val targetModel = modelId?.trim().takeUnless { it.isNullOrEmpty() }
                    ?: provider.defaultModels.firstOrNull().orEmpty()
                val text = openAiClient.completeText(
                    baseUrl = resolvedBase,
                    apiKey = effectiveKey,
                    modelId = targetModel,
                    systemPrompt = "",
                    userPrompt = "OK",
                    temperature = 0.0,
                    maxTokens = 8,
                    timeoutMs = 15_000L,
                    chatPath = chatPath,
                )
                val elapsed = (System.currentTimeMillis() - started).coerceAtLeast(1L)
                if (text != null) {
                    ConnectionTestResult(
                        success = true,
                        message = "Connecté · ${provider.defaultModels.size} modèle(s) ($targetModel)",
                        discoveredModels = provider.defaultModels,
                        latencyMs = elapsed,
                    )
                } else {
                    ConnectionTestResult(
                        success = false,
                        message = "Échec du test de connexion ${provider.displayName} (clé ou modèle rejeté).",
                        latencyMs = elapsed,
                    )
                }
            }
            else -> openAiClient.testConnection(
                providerName = provider.displayName,
                baseUrl = baseUrl,
                apiKey = key,
                includeOpenRouterHeaders = provider == AiProvider.OPENROUTER,
                modelsPath = provider.modelsPath,
            )
        }
    }

    private suspend fun fetchCloudflareModels(baseUrl: String, rawKey: String): ModelListResult =
        withContext(Dispatchers.IO) {
            val cf = parseCloudflareCredential(rawKey)
                ?: return@withContext ModelListResult(
                    success = false,
                    error = "Format requis : accountId:apiToken",
                )
            val root = baseUrl.trim().trimEnd('/').ifEmpty { AiProvider.CLOUDFLARE.defaultBaseUrl }
                .removeSuffix("/ai/v1").trimEnd('/')
            val url = "$root/accounts/${cf.accountId}/ai/models/search?per_page=100"
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer ${cf.apiToken}")
                .get()
                .build()
            runCatching {
                httpClient.newCall(req).execute().use { resp ->
                    val body = resp.body?.string().orEmpty()
                    if (!resp.isSuccessful) {
                        return@withContext ModelListResult(
                            success = false,
                            error = HttpErrorFormatter.formatHttpError("Cloudflare", resp.code, body),
                        )
                    }
                    val json = kotlinx.serialization.json.Json { ignoreUnknownKeys = true }
                    val rootObj = json.parseToJsonElement(body) as? kotlinx.serialization.json.JsonObject
                    val arr = rootObj?.get("result") as? kotlinx.serialization.json.JsonArray
                    val ids = arr?.mapNotNull { el ->
                        val obj = el as? kotlinx.serialization.json.JsonObject ?: return@mapNotNull null
                        val task = ((obj["task"] as? kotlinx.serialization.json.JsonObject)?.get("name")
                            as? kotlinx.serialization.json.JsonPrimitive)?.content?.lowercase().orEmpty()
                        if (task.isNotEmpty() && !task.contains("text")) return@mapNotNull null
                        (obj["name"] as? kotlinx.serialization.json.JsonPrimitive)?.content?.trim()?.ifEmpty { null }
                    }.orEmpty().distinct().sorted()
                    ModelListResult(success = true, models = ids)
                }
            }.getOrElse {
                ModelListResult(false, error = HttpErrorFormatter.formatThrowable("Cloudflare", it))
            }
        }

    private suspend fun testCloudflareConnection(baseUrl: String, rawKey: String): ConnectionTestResult {
        val started = System.currentTimeMillis()
        val res = fetchCloudflareModels(baseUrl, rawKey)
        val elapsed = (System.currentTimeMillis() - started).coerceAtLeast(1L)
        return if (res.success) {
            ConnectionTestResult(
                success = true,
                message = "Connecté · ${res.models.size} modèle(s) découvert(s)",
                discoveredModels = res.models,
                latencyMs = elapsed,
            )
        } else {
            ConnectionTestResult(
                success = false,
                message = res.error ?: "Échec de connexion Cloudflare.",
                latencyMs = elapsed,
            )
        }
    }

    private suspend fun testSimpleGetAuth(
        providerName: String,
        url: String,
        headerName: String,
        headerValue: String,
        accept404AsValid: Boolean,
    ): ConnectionTestResult = withContext(Dispatchers.IO) {
        val started = System.currentTimeMillis()
        val req = Request.Builder().url(url).header(headerName, headerValue).get().build()
        runCatching {
            httpClient.newCall(req).execute().use { resp ->
                val elapsed = (System.currentTimeMillis() - started).coerceAtLeast(1L)
                if (resp.isSuccessful || (accept404AsValid && resp.code in listOf(400, 404))) {
                    ConnectionTestResult(true, "Connecté · Clé $providerName acceptée", latencyMs = elapsed)
                } else {
                    ConnectionTestResult(
                        false,
                        HttpErrorFormatter.formatHttpError(providerName, resp.code, resp.body?.string()),
                        latencyMs = elapsed,
                    )
                }
            }
        }.getOrElse {
            ConnectionTestResult(false, HttpErrorFormatter.formatThrowable(providerName, it))
        }
    }

    suspend fun fetchModels(
        provider: AiProvider,
        apiKeyOverride: String?,
        baseUrl: String,
    ): ModelListResult {
        val key = apiKeyOverride?.trim()?.ifEmpty { null } ?: vaultManager.getApiKey(provider.id)
        if (key.isNullOrBlank() && provider != AiProvider.CUSTOM && provider != AiProvider.POLLINATIONS) {
            return ModelListResult(
                success = false,
                error = "Ajoutez d'abord une clé API pour ${provider.displayName}.",
            )
        }
        return when (provider) {
            AiProvider.GEMINI, AiProvider.GOOGLE -> geminiClient.fetchModels(baseUrl, key.orEmpty())
            AiProvider.ANTHROPIC -> anthropicClient.fetchModels(baseUrl, key.orEmpty())
            AiProvider.CLOUDFLARE -> fetchCloudflareModels(baseUrl, key.orEmpty())
            AiProvider.PERPLEXITY,
            AiProvider.MINIMAX,
            AiProvider.BLACK_FOREST_LABS,
            AiProvider.STABILITY_AI,
            AiProvider.FAL,
            AiProvider.REPLICATE,
            -> ModelListResult(
                success = true,
                models = provider.defaultModels,
            )
            else -> openAiClient.fetchModels(
                providerName = provider.displayName,
                baseUrl = baseUrl,
                apiKey = key,
                includeOpenRouterHeaders = provider == AiProvider.OPENROUTER,
                modelsPath = provider.modelsPath,
            )
        }
    }

    /**
     * Streams a chat turn using an explicit API key override (used for multi-key failover rotation).
     */
    fun streamChatWithExplicitKey(
        provider: AiProvider,
        modelId: String,
        apiKey: String?,
        baseUrl: String,
        history: List<ChatTurn>,
        systemPrompt: String,
        extraHeaders: Map<String, String> = emptyMap(),
    ): Flow<StreamEvent> {
        val cleanModel = modelId.trim().ifEmpty { provider.defaultModels.firstOrNull().orEmpty() }
        return when (provider) {
            AiProvider.GEMINI, AiProvider.GOOGLE -> geminiClient.streamChat(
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
            else -> {
                val (resolvedBase, effectiveKey, chatPath) = resolveEffectiveEndpoint(provider, baseUrl, apiKey)
                openAiClient.streamChat(
                    providerName = provider.displayName,
                    baseUrl = resolvedBase,
                    apiKey = effectiveKey,
                    modelId = cleanModel,
                    history = history,
                    systemPrompt = systemPrompt,
                    includeOpenRouterHeaders = provider == AiProvider.OPENROUTER,
                    chatPath = chatPath,
                    extraHeaders = extraHeaders,
                )
            }
        }
    }

    /**
     * Measures real HTTP round-trip latency in ms against a provider or custom endpoint.
     */
    suspend fun pingEndpoint(
        providerName: String,
        baseUrl: String,
        protocol: String,
        apiKey: String?,
        extraHeaders: Map<String, String> = emptyMap(),
    ): Triple<Boolean, Long, Pair<Int, String>> = withContext(Dispatchers.IO) {
        val cleanBase = baseUrl.trim().trimEnd('/')
        if (cleanBase.isEmpty()) {
            return@withContext Triple(false, 0L, 0 to "URL de base manquante")
        }
        val probeUrl = when (protocol.lowercase()) {
            "gemini" -> "$cleanBase/models"
            "anthropic" -> "$cleanBase/models"
            else -> "$cleanBase/models"
        }
        val reqBuilder = Request.Builder().url(probeUrl).get()
        if (!apiKey.isNullOrBlank()) {
            when (protocol.lowercase()) {
                "gemini" -> reqBuilder.header("x-goog-api-key", apiKey.trim())
                "anthropic" -> {
                    reqBuilder.header("x-api-key", apiKey.trim())
                    reqBuilder.header("anthropic-version", "2023-06-01")
                }
                else -> reqBuilder.header("Authorization", "Bearer ${apiKey.trim()}")
            }
        }
        extraHeaders.forEach { (k, v) ->
            if (k.isNotBlank() && v.isNotBlank()) reqBuilder.header(k.trim(), v.trim())
        }

        val started = System.currentTimeMillis()
        runCatching {
            httpClient.newBuilder()
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(12, TimeUnit.SECONDS)
                .build()
                .newCall(reqBuilder.build())
                .execute()
                .use { resp ->
                    val elapsed = (System.currentTimeMillis() - started).coerceAtLeast(1L)
                    // 200..299 or 404/405 on /models means server reachable & TLS ok
                    val ok = resp.isSuccessful || resp.code in listOf(404, 405)
                    val msg = if (resp.isSuccessful) {
                        "OK · ${elapsed}ms (HTTP ${resp.code})"
                    } else {
                        HttpErrorFormatter.formatHttpError(providerName, resp.code, resp.body?.string())
                    }
                    Triple(ok, elapsed, resp.code to msg)
                }
        }.getOrElse { err ->
            val elapsed = (System.currentTimeMillis() - started).coerceAtLeast(1L)
            Triple(false, elapsed, 0 to HttpErrorFormatter.formatThrowable(providerName, err))
        }
    }
}
