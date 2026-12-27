package app.yfactory.nativeapp.data.remote

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.job
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.BufferedReader
import java.io.InputStreamReader

/**
 * Direct SSE client for OpenAI, DeepSeek, OpenRouter, and any Custom
 * OpenAI-compatible gateway (Groq, Mistral, Together, Ollama, vLLM, etc.).
 */
class OpenAiCompatibleStreamClient(private val httpClient: OkHttpClient) {
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    fun streamChat(
        providerName: String,
        baseUrl: String,
        apiKey: String?,
        modelId: String,
        history: List<ChatTurn>,
        systemPrompt: String,
        includeOpenRouterHeaders: Boolean = false,
        chatPath: String = "/chat/completions",
        extraHeaders: Map<String, String> = emptyMap(),
    ): Flow<StreamEvent> = flow {
        val cleanBase = normalizeBaseUrl(baseUrl)
        if (cleanBase.isEmpty()) {
            emit(StreamEvent.Failed("URL de base manquante pour $providerName. Configurez-la dans Provider Center."))
            return@flow
        }
        val safePath = if (chatPath.startsWith("/")) chatPath else "/$chatPath"
        val url = "$cleanBase$safePath"

        val bodyJson = buildJsonObject {
            put("model", modelId.trim())
            put("stream", true)
            put(
                "messages",
                buildJsonArray {
                    if (systemPrompt.isNotBlank()) {
                        addJsonObject {
                            put("role", "system")
                            put("content", systemPrompt)
                        }
                    }
                    history.filter { it.role == "user" || it.role == "assistant" }.forEach { turn ->
                        addJsonObject {
                            put("role", turn.role)
                            val images = turn.attachments.filter { it.kind == "image" && !it.base64Data.isNullOrBlank() }
                            val combinedText = buildString {
                                if (turn.content.isNotBlank()) append(turn.content)
                                turn.attachments.forEach { att ->
                                    if (att.kind == "file" && !att.textContent.isNullOrBlank()) {
                                        if (isNotEmpty()) append("\n\n")
                                        append("[Fichier: ${att.name}]\n")
                                        append(att.textContent.take(24_000))
                                    } else if (att.kind == "video") {
                                        if (isNotEmpty()) append("\n\n")
                                        append("[Vidéo jointe: ${att.name} (${att.mimeType})]")
                                    }
                                }
                            }
                            if (images.isEmpty()) {
                                put("content", combinedText)
                            } else {
                                put(
                                    "content",
                                    buildJsonArray {
                                        addJsonObject {
                                            put("type", "text")
                                            put("text", combinedText.ifEmpty { "Analyse cette image." })
                                        }
                                        images.forEach { img ->
                                            val mime = img.mimeType.ifBlank { "image/jpeg" }
                                            addJsonObject {
                                                put("type", "image_url")
                                                put(
                                                    "image_url",
                                                    buildJsonObject {
                                                        put("url", "data:$mime;base64,${img.base64Data}")
                                                    },
                                                )
                                            }
                                        }
                                    },
                                )
                            }
                        }
                    }
                },
            )
        }.toString()

        val reqBuilder = Request.Builder()
            .url(url)
            .post(bodyJson.toRequestBody(jsonMedia))
            .header("Accept", "text/event-stream")
        if (!apiKey.isNullOrBlank()) {
            reqBuilder.header("Authorization", "Bearer ${apiKey.trim()}")
        }
        if (includeOpenRouterHeaders) {
            reqBuilder.header("HTTP-Referer", "https://yfactory.app")
            reqBuilder.header("X-Title", "YFactory Android")
        }
        extraHeaders.forEach { (k, v) ->
            if (k.isNotBlank() && v.isNotBlank()) reqBuilder.header(k.trim(), v.trim())
        }

        val call = httpClient.newCall(reqBuilder.build())
        val completionHandle = currentCoroutineContext().job.invokeOnCompletion {
            call.cancel()
        }

        try {
            call.execute().use { response ->
                if (!response.isSuccessful) {
                    val errBody = runCatching { response.body?.string() }.getOrNull()
                    emit(StreamEvent.Failed(HttpErrorFormatter.formatHttpError(providerName, response.code, errBody)))
                    return@flow
                }
                val stream = response.body?.byteStream()
                    ?: run {
                        emit(StreamEvent.Failed("Réponse vide reçue de $providerName."))
                        return@flow
                    }
                BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
                    var emittedAny = false
                    val thinkParser = ThinkTagStreamParser()
                    while (currentCoroutineContext().isActive) {
                        val line = reader.readLine() ?: break
                        val payload = SseParser.extractDataPayload(line) ?: continue
                        if (payload == "[DONE]") break
                        val inlineErr = SseParser.parseInlineError(payload)
                        if (inlineErr != null) {
                            emit(StreamEvent.Failed("$providerName: $inlineErr"))
                            return@flow
                        }
                        val chunk = SseParser.parseOpenAiChunk(payload) ?: continue
                        if (!chunk.thinking.isNullOrEmpty()) {
                            emit(StreamEvent.ThinkingDelta(chunk.thinking))
                        }
                        if (!chunk.text.isNullOrEmpty()) {
                            thinkParser.push(chunk.text).forEach { ev ->
                                when (ev) {
                                    is NormalizedStreamEvent.ThinkingDelta -> emit(StreamEvent.ThinkingDelta(ev.text))
                                    is NormalizedStreamEvent.AnswerDelta -> {
                                        emittedAny = true
                                        emit(StreamEvent.Delta(ev.text))
                                    }
                                    else -> Unit
                                }
                            }
                        }
                    }
                    thinkParser.flush().forEach { ev ->
                        when (ev) {
                            is NormalizedStreamEvent.ThinkingDelta -> emit(StreamEvent.ThinkingDelta(ev.text))
                            is NormalizedStreamEvent.AnswerDelta -> {
                                emittedAny = true
                                emit(StreamEvent.Delta(ev.text))
                            }
                            else -> Unit
                        }
                    }
                    if (!emittedAny && currentCoroutineContext().isActive) {
                        emit(StreamEvent.Failed("Aucun texte retourné par $providerName ($modelId)."))
                        return@flow
                    }
                }
            }
            if (currentCoroutineContext().isActive) {
                emit(StreamEvent.Completed)
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (t: Throwable) {
            if (currentCoroutineContext().isActive) {
                emit(StreamEvent.Failed(HttpErrorFormatter.formatThrowable(providerName, t)))
            }
        } finally {
            completionHandle.dispose()
        }
    }.flowOn(Dispatchers.IO)

    suspend fun fetchModels(
        providerName: String,
        baseUrl: String,
        apiKey: String?,
        includeOpenRouterHeaders: Boolean = false,
        modelsPath: String = "/models",
    ): ModelListResult = withContext(Dispatchers.IO) {
        val cleanBase = normalizeBaseUrl(baseUrl)
        if (cleanBase.isEmpty()) {
            return@withContext ModelListResult(
                success = false,
                error = "URL de base manquante pour $providerName.",
            )
        }
        val safeModelsPath = if (modelsPath.startsWith("/")) modelsPath else "/$modelsPath"
        val reqBuilder = Request.Builder().url("$cleanBase$safeModelsPath").get()
        if (!apiKey.isNullOrBlank()) {
            reqBuilder.header("Authorization", "Bearer ${apiKey.trim()}")
        }
        if (includeOpenRouterHeaders) {
            reqBuilder.header("HTTP-Referer", "https://yfactory.app")
            reqBuilder.header("X-Title", "YFactory Android")
        }

        runCatching {
            httpClient.newCall(reqBuilder.build()).execute().use { response ->
                val body = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    return@withContext ModelListResult(
                        success = false,
                        error = HttpErrorFormatter.formatHttpError(providerName, response.code, body),
                    )
                }
                val parsedEl = json.parseToJsonElement(body)
                val data = when (parsedEl) {
                    is kotlinx.serialization.json.JsonArray -> parsedEl
                    is kotlinx.serialization.json.JsonObject -> parsedEl["data"]?.jsonArray
                        ?: parsedEl["models"]?.jsonArray
                    else -> null
                } ?: return@withContext ModelListResult(
                    success = true,
                    models = emptyList(),
                )
                val rawIds = data.mapNotNull { el ->
                    when (el) {
                        is kotlinx.serialization.json.JsonPrimitive -> el.contentOrNull?.trim()?.ifEmpty { null }
                        is kotlinx.serialization.json.JsonObject ->
                            el["id"]?.jsonPrimitive?.contentOrNull?.trim()?.ifEmpty { null }
                                ?: el["name"]?.jsonPrimitive?.contentOrNull?.trim()?.ifEmpty { null }
                        else -> null
                    }
                }
                val filtered = app.yfactory.nativeapp.data.model.ChatModelFilter
                    .filterAndDeduplicate(rawIds)
                    .sorted()
                val ids = if (includeOpenRouterHeaders) {
                    app.yfactory.nativeapp.data.model.ChatModelFilter.filterAndDeduplicate(
                        listOf("openrouter/free", "openrouter/auto") + filtered,
                    )
                } else {
                    filtered
                }
                ModelListResult(success = true, models = ids)
            }
        }.getOrElse {
            ModelListResult(
                success = false,
                error = HttpErrorFormatter.formatThrowable(providerName, it),
            )
        }
    }

    suspend fun testConnection(
        providerName: String,
        baseUrl: String,
        apiKey: String?,
        includeOpenRouterHeaders: Boolean = false,
        modelsPath: String = "/models",
    ): ConnectionTestResult {
        val started = System.currentTimeMillis()
        val result = fetchModels(providerName, baseUrl, apiKey, includeOpenRouterHeaders, modelsPath)
        val elapsed = (System.currentTimeMillis() - started).coerceAtLeast(1L)
        return if (result.success) {
            ConnectionTestResult(
                success = true,
                message = "Connecté · ${result.models.size} modèle(s) découvert(s)",
                discoveredModels = result.models,
                latencyMs = elapsed,
            )
        } else {
            ConnectionTestResult(
                success = false,
                message = result.error ?: "Échec de connexion $providerName.",
                latencyMs = elapsed,
            )
        }
    }

    suspend fun completeText(
        baseUrl: String,
        apiKey: String?,
        modelId: String,
        systemPrompt: String,
        userPrompt: String,
        temperature: Double = 0.1,
        maxTokens: Int = 700,
        timeoutMs: Long = 12_000L,
        includeOpenRouterHeaders: Boolean = false,
        chatPath: String = "/chat/completions",
    ): String? = withContext(Dispatchers.IO) {
        val cleanBase = normalizeBaseUrl(baseUrl)
        if (cleanBase.isEmpty()) return@withContext null
        val safePath = if (chatPath.startsWith("/")) chatPath else "/$chatPath"
        val url = "$cleanBase$safePath"

        val bodyJson = buildJsonObject {
            put("model", modelId.trim())
            put("stream", false)
            put("temperature", temperature)
            put("max_tokens", maxTokens)
            put(
                "messages",
                buildJsonArray {
                    if (systemPrompt.isNotBlank()) {
                        addJsonObject {
                            put("role", "system")
                            put("content", systemPrompt)
                        }
                    }
                    addJsonObject {
                        put("role", "user")
                        put("content", userPrompt)
                    }
                },
            )
        }.toString()

        val reqBuilder = Request.Builder()
            .url(url)
            .post(bodyJson.toRequestBody(jsonMedia))
        if (!apiKey.isNullOrBlank()) {
            reqBuilder.header("Authorization", "Bearer ${apiKey.trim()}")
        }
        if (includeOpenRouterHeaders) {
            reqBuilder.header("HTTP-Referer", "https://yfactory.app")
            reqBuilder.header("X-Title", "YFactory Android")
        }

        val client = httpClient.newBuilder()
            .callTimeout(timeoutMs, java.util.concurrent.TimeUnit.MILLISECONDS)
            .readTimeout(timeoutMs, java.util.concurrent.TimeUnit.MILLISECONDS)
            .build()
        val call = client.newCall(reqBuilder.build())
        val handle = currentCoroutineContext().job.invokeOnCompletion { call.cancel() }
        try {
            call.execute().use { response ->
                if (!response.isSuccessful) return@withContext null
                val body = response.body?.string().orEmpty()
                SseParser.parseOpenAiDelta(body)
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Throwable) {
            null
        } finally {
            handle.dispose()
        }
    }

    private fun normalizeBaseUrl(raw: String): String {
        val trimmed = raw.trim().trimEnd('/')
        return trimmed.removeSuffix("/chat/completions").trimEnd('/')
    }
}
