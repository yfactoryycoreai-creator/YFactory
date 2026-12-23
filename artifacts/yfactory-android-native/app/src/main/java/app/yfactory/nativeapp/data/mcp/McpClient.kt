package app.yfactory.nativeapp.data.mcp

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.job
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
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
import java.net.URI
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

data class McpDiscoveryResult(
    val success: Boolean,
    val serverName: String = "",
    val tools: List<McpToolInfo> = emptyList(),
    val error: String? = null,
)

data class McpToolCallResult(
    val success: Boolean,
    val output: String,
    val isError: Boolean = false,
)

/**
 * Lightweight native JSON-RPC 2.0 Remote MCP client supporting Streamable HTTP & SSE responses.
 * Validates HTTPS endpoints (allowing plain HTTP only for localhost dev), never logs secrets,
 * and respects coroutine cancellation immediately via call.cancel().
 */
class McpClient(private val baseHttpClient: OkHttpClient) {
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val idCounter = AtomicInteger(1)

    private val client: OkHttpClient by lazy {
        baseHttpClient.newBuilder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(35, TimeUnit.SECONDS)
            .writeTimeout(20, TimeUnit.SECONDS)
            .build()
    }

    fun validateEndpointUrl(rawUrl: String): Result<String> {
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty()) {
            return Result.failure(IllegalArgumentException("Entrez une URL de serveur MCP valide (https://…)."))
        }
        return runCatching {
            val uri = URI(trimmed)
            val scheme = uri.scheme?.lowercase().orEmpty()
            val host = uri.host?.lowercase().orEmpty()
            if (host.isEmpty()) throw IllegalArgumentException("Hôte invalide dans l'URL MCP.")
            val isLocal = host == "localhost" || host == "127.0.0.1" || host == "::1"
            if (scheme != "https" && !(scheme == "http" && isLocal)) {
                throw IllegalArgumentException("Les serveurs MCP distants doivent utiliser HTTPS.")
            }
            trimmed
        }
    }

    suspend fun connectAndDiscover(
        url: String,
        authToken: String?,
        customHeaders: Map<String, String> = emptyMap(),
        transportMode: String = "streamable-http",
    ): McpDiscoveryResult = withContext(Dispatchers.IO) {
        val validUrl = validateEndpointUrl(url).getOrElse {
            return@withContext McpDiscoveryResult(success = false, error = it.message)
        }
        val headers = buildHeaders(authToken, customHeaders, transportMode)
        var sessionId: String? = null

        // Step 1: JSON-RPC initialize
        val initPayload = buildJsonObject {
            put("jsonrpc", "2.0")
            put("id", idCounter.getAndIncrement())
            put("method", "initialize")
            put(
                "params",
                buildJsonObject {
                    put("protocolVersion", "2024-11-05")
                    put("capabilities", buildJsonObject {})
                    put(
                        "clientInfo",
                        buildJsonObject {
                            put("name", "YFactory Android")
                            put("version", "4.0.0")
                        },
                    )
                },
            )
        }.toString()

        val initResp = executeRpc(validUrl, initPayload, headers, sessionId)
            .getOrElse { err ->
                return@withContext McpDiscoveryResult(
                    success = false,
                    error = scrubSecrets(err.message ?: "Connexion MCP échouée.", headers),
                )
            }
        sessionId = initResp.sessionId
        val serverName = runCatching {
            initResp.json?.get("result")?.jsonObject?.get("serverInfo")?.jsonObject
                ?.get("name")?.jsonPrimitive?.contentOrNull.orEmpty()
        }.getOrDefault("")

        // Step 2: Best-effort notifications/initialized
        val notifPayload = buildJsonObject {
            put("jsonrpc", "2.0")
            put("method", "notifications/initialized")
        }.toString()
        runCatching { executeRpc(validUrl, notifPayload, headers, sessionId, expectResult = false) }

        // Step 3: tools/list
        val listPayload = buildJsonObject {
            put("jsonrpc", "2.0")
            put("id", idCounter.getAndIncrement())
            put("method", "tools/list")
            put("params", buildJsonObject {})
        }.toString()

        val listResp = executeRpc(validUrl, listPayload, headers, sessionId)
            .getOrElse { err ->
                return@withContext McpDiscoveryResult(
                    success = false,
                    serverName = serverName,
                    error = scrubSecrets(err.message ?: "Échec tools/list.", headers),
                )
            }

        val tools = runCatching {
            val arr = listResp.json?.get("result")?.jsonObject?.get("tools")?.jsonArray
                ?: return@runCatching emptyList()
            arr.mapNotNull { el ->
                val obj = el.jsonObject
                val name = obj["name"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                if (name.isEmpty()) return@mapNotNull null
                val desc = obj["description"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val schema = obj["inputSchema"]?.toString() ?: "{}"
                McpToolInfo(name = name, description = desc, inputSchemaJson = schema)
            }
        }.getOrDefault(emptyList())

        McpDiscoveryResult(
            success = true,
            serverName = serverName,
            tools = tools,
        )
    }

    suspend fun callTool(
        url: String,
        authToken: String?,
        customHeaders: Map<String, String> = emptyMap(),
        transportMode: String = "streamable-http",
        toolName: String,
        argumentsJson: String = "{}",
    ): McpToolCallResult = withContext(Dispatchers.IO) {
        val validUrl = validateEndpointUrl(url).getOrElse {
            return@withContext McpToolCallResult(false, it.message ?: "URL MCP invalide", true)
        }
        val headers = buildHeaders(authToken, customHeaders, transportMode)
        val argsObj = runCatching {
            json.parseToJsonElement(argumentsJson.ifBlank { "{}" }).jsonObject
        }.getOrElse { buildJsonObject {} }

        val callPayload = buildJsonObject {
            put("jsonrpc", "2.0")
            put("id", idCounter.getAndIncrement())
            put("method", "tools/call")
            put(
                "params",
                buildJsonObject {
                    put("name", toolName)
                    put("arguments", argsObj)
                },
            )
        }.toString()

        val resp = executeRpc(validUrl, callPayload, headers, sessionId = null).getOrElse { err ->
            return@withContext McpToolCallResult(
                success = false,
                output = scrubSecrets(err.message ?: "Erreur d'exécution MCP.", headers),
                isError = true,
            )
        }

        val resultObj = resp.json?.get("result")?.jsonObject
        val errObj = resp.json?.get("error")?.jsonObject
        if (errObj != null) {
            val msg = errObj["message"]?.jsonPrimitive?.contentOrNull ?: errObj.toString()
            return@withContext McpToolCallResult(false, scrubSecrets(msg, headers), true)
        }
        val isToolErr = resultObj?.get("isError")?.jsonPrimitive?.contentOrNull == "true"
        val textOutput = runCatching {
            val contentArr = resultObj?.get("content")?.jsonArray
            if (contentArr != null && contentArr.isNotEmpty()) {
                contentArr.joinToString("\n") { item ->
                    val o = item.jsonObject
                    o["text"]?.jsonPrimitive?.contentOrNull ?: o.toString()
                }
            } else {
                resultObj?.toString() ?: "OK"
            }
        }.getOrDefault(resultObj?.toString() ?: "OK")

        McpToolCallResult(
            success = !isToolErr,
            output = textOutput.take(12_000),
            isError = isToolErr,
        )
    }

    private data class RpcResponse(val json: JsonObject?, val sessionId: String?)

    private suspend fun executeRpc(
        url: String,
        body: String,
        headers: Map<String, String>,
        sessionId: String?,
        expectResult: Boolean = true,
    ): Result<RpcResponse> {
        val reqBuilder = Request.Builder()
            .url(url)
            .post(body.toRequestBody(jsonMedia))
        headers.forEach { (k, v) -> reqBuilder.header(k, v) }
        if (!sessionId.isNullOrBlank()) {
            reqBuilder.header("Mcp-Session-Id", sessionId)
        }
        val call = client.newCall(reqBuilder.build())
        val handle = currentCoroutineContext().job.invokeOnCompletion { call.cancel() }
        return try {
            call.execute().use { resp ->
                val respSession = resp.header("Mcp-Session-Id") ?: sessionId
                val raw = runCatching { resp.body?.string().orEmpty() }.getOrDefault("")
                if (!resp.isSuccessful) {
                    val hint = when (resp.code) {
                        401, 403 -> "Authentification refusée (HTTP ${resp.code}). Vérifiez votre token."
                        404 -> "Endpoint MCP introuvable (HTTP 404)."
                        else -> "Erreur serveur MCP (HTTP ${resp.code})."
                    }
                    return Result.failure(IllegalStateException(hint))
                }
                if (!expectResult || raw.isBlank()) {
                    return Result.success(RpcResponse(null, respSession))
                }
                val parsed = parseJsonOrSse(raw)
                Result.success(RpcResponse(parsed, respSession))
            }
        } catch (t: Throwable) {
            Result.failure(t)
        } finally {
            handle.dispose()
        }
    }

    private fun parseJsonOrSse(raw: String): JsonObject? {
        val trimmed = raw.trim()
        if (trimmed.startsWith("{")) {
            return runCatching { json.parseToJsonElement(trimmed).jsonObject }.getOrNull()
        }
        // Extract last JSON-RPC data line from SSE stream
        val dataLines = trimmed.lineSequence()
            .map { it.trim() }
            .filter { it.startsWith("data:") }
            .map { it.removePrefix("data:").trim() }
            .filter { it.startsWith("{") }
            .toList()
        val last = dataLines.lastOrNull() ?: return null
        return runCatching { json.parseToJsonElement(last).jsonObject }.getOrNull()
    }

    private fun buildHeaders(
        authToken: String?,
        customHeaders: Map<String, String>,
        transportMode: String,
    ): Map<String, String> {
        val out = linkedMapOf<String, String>()
        out["Accept"] = when (transportMode) {
            "sse" -> "text/event-stream, application/json"
            else -> "application/json, text/event-stream"
        }
        out["Content-Type"] = "application/json"
        customHeaders.forEach { (k, v) ->
            val ck = k.trim()
            val cv = v.trim()
            if (ck.isNotEmpty() && cv.isNotEmpty()) out[ck] = cv
        }
        val token = authToken?.trim().orEmpty()
        val hasAuth = out.keys.any { it.equals("authorization", ignoreCase = true) }
        if (token.isNotEmpty() && !hasAuth) {
            out["Authorization"] = if (token.startsWith("Bearer ", ignoreCase = true)) token else "Bearer $token"
        }
        return out
    }

    private fun scrubSecrets(message: String, headers: Map<String, String>): String {
        var result = message
        headers.forEach { (k, v) ->
            if (k.equals("authorization", true) || k.contains("token", true) || k.contains("key", true)) {
                val clean = v.trim()
                if (clean.length >= 6) result = result.replace(clean, "[masqué]")
                val stripped = clean.removePrefix("Bearer ").removePrefix("bearer ").trim()
                if (stripped.length >= 6) result = result.replace(stripped, "[masqué]")
            }
        }
        return result.take(280)
    }

    fun parseCustomHeadersJson(raw: String): Map<String, String> =
        runCatching {
            val obj = json.parseToJsonElement(raw.ifBlank { "{}" }).jsonObject
            obj.entries.associate { (k, v) -> k to (v.jsonPrimitive.contentOrNull.orEmpty()) }
        }.getOrDefault(emptyMap())
}
