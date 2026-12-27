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
import java.net.URLEncoder

class GeminiStreamClient(private val httpClient: OkHttpClient) {
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    fun streamChat(
        baseUrl: String,
        apiKey: String,
        modelId: String,
        history: List<ChatTurn>,
        systemPrompt: String,
    ): Flow<StreamEvent> = flow {
        val cleanBase = baseUrl.trim().trimEnd('/').ifEmpty { DEFAULT_BASE }
        val encodedModel = URLEncoder.encode(modelId.removePrefix("models/").trim(), "UTF-8")
        val encodedKey = URLEncoder.encode(apiKey.trim(), "UTF-8")
        val url = "$cleanBase/models/$encodedModel:streamGenerateContent?alt=sse&key=$encodedKey"

        val bodyJson = buildJsonObject {
            if (systemPrompt.isNotBlank()) {
                put(
                    "systemInstruction",
                    buildJsonObject {
                        put(
                            "parts",
                            buildJsonArray {
                                addJsonObject { put("text", systemPrompt) }
                            },
                        )
                    },
                )
            }
            put(
                "contents",
                buildJsonArray {
                    history.filter { it.role == "user" || it.role == "assistant" }.forEach { turn ->
                        addJsonObject {
                            put("role", if (turn.role == "assistant") "model" else "user")
                            put(
                                "parts",
                                buildJsonArray {
                                    turn.attachments.forEach { att ->
                                        if (att.kind == "image" && !att.base64Data.isNullOrBlank()) {
                                            addJsonObject {
                                                put(
                                                    "inlineData",
                                                    buildJsonObject {
                                                        put("mimeType", att.mimeType.ifBlank { "image/jpeg" })
                                                        put("data", att.base64Data)
                                                    },
                                                )
                                            }
                                        }
                                    }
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
                                    addJsonObject { put("text", combinedText.ifEmpty { "Analyse cette pièce jointe." }) }
                                },
                            )
                        }
                    }
                },
            )
        }.toString()

        val request = Request.Builder()
            .url(url)
            .post(bodyJson.toRequestBody(jsonMedia))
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
                    emit(StreamEvent.Failed(HttpErrorFormatter.formatHttpError("Google Gemini", response.code, errBody)))
                    return@flow
                }
                val stream = response.body?.byteStream()
                    ?: run {
                        emit(StreamEvent.Failed("Réponse vide reçue de Google Gemini."))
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
                            emit(StreamEvent.Failed("Google Gemini: $inlineErr"))
                            return@flow
                        }
                        val chunk = SseParser.parseGeminiChunk(payload) ?: continue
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
                        emit(StreamEvent.Failed("Aucun texte retourné par Google Gemini ($modelId)."))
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
                emit(StreamEvent.Failed(HttpErrorFormatter.formatThrowable("Google Gemini", t)))
            }
        } finally {
            completionHandle.dispose()
        }
    }.flowOn(Dispatchers.IO)

    suspend fun fetchModels(baseUrl: String, apiKey: String): ModelListResult = withContext(Dispatchers.IO) {
        val cleanBase = baseUrl.trim().trimEnd('/').ifEmpty { DEFAULT_BASE }
        val url = "$cleanBase/models?pageSize=200"
        val request = Request.Builder()
            .url(url)
            .header("x-goog-api-key", apiKey.trim())
            .get()
            .build()

        runCatching {
            httpClient.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    return@withContext ModelListResult(
                        success = false,
                        error = HttpErrorFormatter.formatHttpError("Google Gemini", response.code, body),
                    )
                }
                val root = json.parseToJsonElement(body).jsonObject
                val modelsArray = root["models"]?.jsonArray ?: return@withContext ModelListResult(
                    success = true,
                    models = emptyList(),
                )
                val rawIds = modelsArray.mapNotNull { el ->
                    val obj = el.jsonObject
                    val methods = obj["supportedGenerationMethods"]?.jsonArray
                        ?.mapNotNull { it.jsonPrimitive.contentOrNull }
                        .orEmpty()
                    if (methods.isNotEmpty() && "generateContent" !in methods) return@mapNotNull null
                    obj["name"]?.jsonPrimitive?.contentOrNull?.removePrefix("models/")?.trim()?.ifEmpty { null }
                }
                val ids = app.yfactory.nativeapp.data.model.ChatModelFilter
                    .filterAndDeduplicate(rawIds)
                    .sortedDescending()
                ModelListResult(success = true, models = ids)
            }
        }.getOrElse {
            ModelListResult(
                success = false,
                error = HttpErrorFormatter.formatThrowable("Google Gemini", it),
            )
        }
    }

    suspend fun testConnection(baseUrl: String, apiKey: String): ConnectionTestResult {
        val started = System.currentTimeMillis()
        val result = fetchModels(baseUrl, apiKey)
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
                message = result.error ?: "Échec de connexion Gemini.",
                latencyMs = elapsed,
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
        val encodedModel = URLEncoder.encode(modelId.removePrefix("models/").trim(), "UTF-8")
        val encodedKey = URLEncoder.encode(apiKey.trim(), "UTF-8")
        val url = "$cleanBase/models/$encodedModel:generateContent?key=$encodedKey"

        val bodyJson = buildJsonObject {
            if (systemPrompt.isNotBlank()) {
                put(
                    "systemInstruction",
                    buildJsonObject {
                        put(
                            "parts",
                            buildJsonArray {
                                addJsonObject { put("text", systemPrompt) }
                            },
                        )
                    },
                )
            }
            put(
                "contents",
                buildJsonArray {
                    addJsonObject {
                        put("role", "user")
                        put(
                            "parts",
                            buildJsonArray {
                                addJsonObject { put("text", userPrompt) }
                            },
                        )
                    }
                },
            )
            put(
                "generationConfig",
                buildJsonObject {
                    put("temperature", temperature)
                    put("maxOutputTokens", maxTokens)
                },
            )
        }.toString()

        val client = httpClient.newBuilder()
            .callTimeout(timeoutMs, java.util.concurrent.TimeUnit.MILLISECONDS)
            .readTimeout(timeoutMs, java.util.concurrent.TimeUnit.MILLISECONDS)
            .build()
        val request = Request.Builder()
            .url(url)
            .post(bodyJson.toRequestBody(jsonMedia))
            .build()

        val call = client.newCall(request)
        val handle = currentCoroutineContext().job.invokeOnCompletion { call.cancel() }
        try {
            call.execute().use { response ->
                if (!response.isSuccessful) return@withContext null
                val body = response.body?.string().orEmpty()
                SseParser.parseGeminiDelta(body)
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
        const val DEFAULT_BASE = "https://generativelanguage.googleapis.com/v1beta"
    }
}
