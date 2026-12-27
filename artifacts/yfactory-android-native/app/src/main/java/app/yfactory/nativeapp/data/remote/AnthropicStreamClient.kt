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
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.BufferedReader
import java.io.InputStreamReader

class AnthropicStreamClient(private val httpClient: OkHttpClient) {
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    fun streamChat(
        baseUrl: String,
        apiKey: String,
        modelId: String,
        history: List<ChatTurn>,
        systemPrompt: String,
    ): Flow<StreamEvent> = flow {
        val cleanBase = baseUrl.trim().trimEnd('/').ifEmpty { DEFAULT_BASE }
        val url = "$cleanBase/messages"

        val bodyJson = buildJsonObject {
            put("model", modelId.trim())
            put("max_tokens", 4096)
            put("stream", true)
            if (systemPrompt.isNotBlank()) {
                put("system", systemPrompt)
            }
            put(
                "messages",
                buildJsonArray {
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
                                        images.forEach { img ->
                                            addJsonObject {
                                                put("type", "image")
                                                put(
                                                    "source",
                                                    buildJsonObject {
                                                        put("type", "base64")
                                                        put("media_type", img.mimeType.ifBlank { "image/jpeg" })
                                                        put("data", img.base64Data.orEmpty())
                                                    },
                                                )
                                            }
                                        }
                                        addJsonObject {
                                            put("type", "text")
                                            put("text", combinedText.ifEmpty { "Analyse cette image." })
                                        }
                                    },
                                )
                            }
                        }
                    }
                },
            )
        }.toString()

        val request = Request.Builder()
            .url(url)
            .post(bodyJson.toRequestBody(jsonMedia))
            .header("x-api-key", apiKey.trim())
            .header("anthropic-version", ANTHROPIC_VERSION)
            .header("Accept", "text/event-stream")
            .build()

        val call = httpClient.newCall(request)
        val completionHandle = currentCoroutineContext().job.invokeOnCompletion {
            call.cancel()
        }

        try {
            call.execute().use { response ->
                if (!response.isSuccessful) {
                    val errBody = runCatching { response.body?.string() }.getOrNull()
                    emit(StreamEvent.Failed(HttpErrorFormatter.formatHttpError("Anthropic Claude", response.code, errBody)))
                    return@flow
                }
                val stream = response.body?.byteStream()
                    ?: run {
                        emit(StreamEvent.Failed("Réponse vide reçue d'Anthropic Claude."))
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
                            emit(StreamEvent.Failed("Anthropic Claude: $inlineErr"))
                            return@flow
                        }
                        val chunk = SseParser.parseAnthropicChunk(payload) ?: continue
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
                        emit(StreamEvent.Failed("Aucun texte retourné par Anthropic Claude ($modelId)."))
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
                emit(StreamEvent.Failed(HttpErrorFormatter.formatThrowable("Anthropic Claude", t)))
            }
        } finally {
            completionHandle.dispose()
        }
    }.flowOn(Dispatchers.IO)

    suspend fun fetchModels(baseUrl: String, apiKey: String): ModelListResult = withContext(Dispatchers.IO) {
        val cleanBase = baseUrl.trim().trimEnd('/').ifEmpty { DEFAULT_BASE }
        val root = if (cleanBase.endsWith("/v1", ignoreCase = true)) cleanBase else "$cleanBase/v1"
        val request = Request.Builder()
            .url("$root/models?limit=100")
            .get()
            .header("x-api-key", apiKey.trim())
            .header("anthropic-version", ANTHROPIC_VERSION)
            .build()

        runCatching {
            httpClient.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    return@withContext ModelListResult(
                        success = false,
                        error = HttpErrorFormatter.formatHttpError("Anthropic Claude", response.code, body),
                    )
                }
                val json = kotlinx.serialization.json.Json { ignoreUnknownKeys = true }
                val rootObj = json.parseToJsonElement(body) as? kotlinx.serialization.json.JsonObject
                val dataArr = rootObj?.get("data") as? kotlinx.serialization.json.JsonArray
                    ?: return@withContext ModelListResult(success = true, models = emptyList())
                val rawIds = dataArr.mapNotNull { el ->
                    ((el as? kotlinx.serialization.json.JsonObject)?.get("id") as? kotlinx.serialization.json.JsonPrimitive)
                        ?.content
                        ?.trim()
                        ?.ifEmpty { null }
                }
                val ids = app.yfactory.nativeapp.data.model.ChatModelFilter.filterAndDeduplicate(rawIds)
                ModelListResult(success = true, models = ids)
            }
        }.getOrElse {
            ModelListResult(
                success = false,
                error = HttpErrorFormatter.formatThrowable("Anthropic Claude", it),
            )
        }
    }

    suspend fun testConnection(baseUrl: String, apiKey: String, modelId: String): ConnectionTestResult =
        withContext(Dispatchers.IO) {
            val started = System.currentTimeMillis()
            val live = fetchModels(baseUrl, apiKey)
            val elapsedModels = (System.currentTimeMillis() - started).coerceAtLeast(1L)
            if (live.success) {
                return@withContext ConnectionTestResult(
                    success = true,
                    message = "Connecté · ${live.models.size} modèle(s) découvert(s)",
                    discoveredModels = live.models,
                    latencyMs = elapsedModels,
                )
            }

            // Fallback probe for custom Anthropic-compatible proxies without /models
            val cleanBase = baseUrl.trim().trimEnd('/').ifEmpty { DEFAULT_BASE }
            val probeModel = modelId.trim().ifEmpty { "claude-3-5-haiku-latest" }
            val bodyJson = buildJsonObject {
                put("model", probeModel)
                put("max_tokens", 1)
                put(
                    "messages",
                    buildJsonArray {
                        addJsonObject {
                            put("role", "user")
                            put("content", "hi")
                        }
                    },
                )
            }.toString()

            val request = Request.Builder()
                .url("$cleanBase/messages")
                .post(bodyJson.toRequestBody(jsonMedia))
                .header("x-api-key", apiKey.trim())
                .header("anthropic-version", ANTHROPIC_VERSION)
                .build()

            runCatching {
                httpClient.newCall(request).execute().use { response ->
                    val elapsed = (System.currentTimeMillis() - started).coerceAtLeast(1L)
                    if (response.isSuccessful) {
                        ConnectionTestResult(
                            success = true,
                            message = "Connecté ($probeModel)",
                            latencyMs = elapsed,
                        )
                    } else {
                        val errBody = response.body?.string()
                        ConnectionTestResult(
                            success = false,
                            message = HttpErrorFormatter.formatHttpError("Anthropic Claude", response.code, errBody),
                            latencyMs = elapsed,
                        )
                    }
                }
            }.getOrElse {
                ConnectionTestResult(
                    success = false,
                    message = HttpErrorFormatter.formatThrowable("Anthropic Claude", it),
                )
            }
        }

    suspend fun completeText(
        baseUrl: String,
        apiKey: String,
        modelId: String,
        systemPrompt: String,
        userPrompt: String,
        temperature: Double = 0.1,
        maxTokens: Int = 700,
        timeoutMs: Long = 12_000L,
    ): String? = withContext(Dispatchers.IO) {
        val cleanBase = baseUrl.trim().trimEnd('/').ifEmpty { DEFAULT_BASE }
        val url = "$cleanBase/messages"

        val bodyJson = buildJsonObject {
            put("model", modelId.trim())
            put("max_tokens", maxTokens)
            put("temperature", temperature)
            put("stream", false)
            if (systemPrompt.isNotBlank()) {
                put("system", systemPrompt)
            }
            put(
                "messages",
                buildJsonArray {
                    addJsonObject {
                        put("role", "user")
                        put("content", userPrompt)
                    }
                },
            )
        }.toString()

        val request = Request.Builder()
            .url(url)
            .post(bodyJson.toRequestBody(jsonMedia))
            .header("x-api-key", apiKey.trim())
            .header("anthropic-version", ANTHROPIC_VERSION)
            .build()

        val client = httpClient.newBuilder()
            .callTimeout(timeoutMs, java.util.concurrent.TimeUnit.MILLISECONDS)
            .readTimeout(timeoutMs, java.util.concurrent.TimeUnit.MILLISECONDS)
            .build()
        val call = client.newCall(request)
        val handle = currentCoroutineContext().job.invokeOnCompletion { call.cancel() }
        try {
            call.execute().use { response ->
                if (!response.isSuccessful) return@withContext null
                val body = response.body?.string().orEmpty()
                val json = kotlinx.serialization.json.Json { ignoreUnknownKeys = true }
                val root = json.parseToJsonElement(body) as? kotlinx.serialization.json.JsonObject
                    ?: return@withContext null
                val contentArr = root["content"] as? kotlinx.serialization.json.JsonArray
                    ?: return@withContext null
                val sb = StringBuilder()
                for (el in contentArr) {
                    val obj = el as? kotlinx.serialization.json.JsonObject ?: continue
                    val type = (obj["type"] as? kotlinx.serialization.json.JsonPrimitive)?.content
                    if (type == "text") {
                        val txt = (obj["text"] as? kotlinx.serialization.json.JsonPrimitive)?.content
                        if (!txt.isNullOrEmpty()) sb.append(txt)
                    }
                }
                sb.toString().ifBlank { null }
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Throwable) {
            null
        } finally {
            handle.dispose()
        }
    }

    companion object {
        const val DEFAULT_BASE = "https://api.anthropic.com/v1"
        const val ANTHROPIC_VERSION = "2023-06-01"
    }
}
