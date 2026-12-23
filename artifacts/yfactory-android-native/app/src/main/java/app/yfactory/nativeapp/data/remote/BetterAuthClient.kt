package app.yfactory.nativeapp.data.remote

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.URI

data class AuthUserSession(
    val userId: String,
    val name: String,
    val email: String,
    val token: String,
    val imageUrl: String? = null,
)

data class AuthResult(
    val success: Boolean,
    val session: AuthUserSession? = null,
    val error: String? = null,
)

/**
 * Zero-Firebase Better Auth / Cloudflare Workers REST client.
 * Endpoints:
 *   - POST /api/auth/sign-in/email
 *   - POST /api/auth/sign-up/email
 *   - GET  /api/auth/get-session
 *   - POST /api/auth/sign-out
 *   - OAuth Custom Tab: {authBaseUrl}/api/auth/sign-in/social?provider=google&callbackURL=yfactory://auth/callback
 */
class BetterAuthClient(private val httpClient: OkHttpClient) {
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    suspend fun signInEmail(
        baseUrl: String,
        email: String,
        password: String,
    ): AuthResult = withContext(Dispatchers.IO) {
        val cleanBase = validateAuthServerUrl(baseUrl)
            ?: return@withContext AuthResult(false, error = "URL du serveur d'authentification invalide (https:// requis).")
        val body = buildJsonObject {
            put("email", email.trim())
            put("password", password)
        }.toString()
        executeAuthPost("$cleanBase/api/auth/sign-in/email", body)
    }

    suspend fun signUpEmail(
        baseUrl: String,
        name: String,
        email: String,
        password: String,
    ): AuthResult = withContext(Dispatchers.IO) {
        val cleanBase = validateAuthServerUrl(baseUrl)
            ?: return@withContext AuthResult(false, error = "URL du serveur d'authentification invalide (https:// requis).")
        val body = buildJsonObject {
            put("name", name.trim().ifEmpty { email.substringBefore('@') })
            put("email", email.trim())
            put("password", password)
        }.toString()
        executeAuthPost("$cleanBase/api/auth/sign-up/email", body)
    }

    suspend fun getSession(baseUrl: String, token: String): AuthResult = withContext(Dispatchers.IO) {
        val cleanBase = validateAuthServerUrl(baseUrl)
            ?: return@withContext AuthResult(false, error = "URL serveur invalide.")
        val req = Request.Builder()
            .url("$cleanBase/api/auth/get-session")
            .header("Authorization", "Bearer ${token.trim()}")
            .get()
            .build()
        runCatching {
            httpClient.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    return@withContext AuthResult(false, error = "Session expirée (HTTP ${resp.code}).")
                }
                parseSessionResponse(raw, fallbackToken = token)
            }
        }.getOrElse {
            AuthResult(false, error = "Impossible de joindre le serveur : ${it.localizedMessage ?: "erreur réseau"}")
        }
    }

    suspend fun signOut(baseUrl: String, token: String?): Boolean = withContext(Dispatchers.IO) {
        val cleanBase = validateAuthServerUrl(baseUrl) ?: return@withContext true
        val reqBuilder = Request.Builder()
            .url("$cleanBase/api/auth/sign-out")
            .post("{}".toRequestBody(jsonMedia))
        if (!token.isNullOrBlank()) {
            reqBuilder.header("Authorization", "Bearer ${token.trim()}")
        }
        runCatching {
            httpClient.newCall(reqBuilder.build()).execute().use { it.isSuccessful }
        }.getOrDefault(true)
    }

    private fun executeAuthPost(url: String, body: String): AuthResult {
        val req = Request.Builder()
            .url(url)
            .post(body.toRequestBody(jsonMedia))
            .header("Accept", "application/json")
            .build()
        return runCatching {
            httpClient.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    val msg = runCatching {
                        json.parseToJsonElement(raw).jsonObject["message"]?.jsonPrimitive?.contentOrNull
                    }.getOrNull() ?: "Erreur d'authentification (HTTP ${resp.code})."
                    return AuthResult(false, error = msg)
                }
                val headerToken = resp.header("set-auth-token")?.trim().orEmpty()
                parseSessionResponse(raw, fallbackToken = headerToken)
            }
        }.getOrElse {
            AuthResult(false, error = "Serveur injoignable : ${it.localizedMessage ?: "erreur réseau"}")
        }
    }

    private fun parseSessionResponse(raw: String, fallbackToken: String): AuthResult {
        val root = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull()
            ?: return AuthResult(false, error = "Réponse serveur invalide.")
        val userObj = runCatching { root["user"]?.jsonObject }.getOrNull()
            ?: return AuthResult(false, error = "Utilisateur introuvable dans la réponse.")
        val token = root["token"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
            ?: runCatching { root["session"]?.jsonObject?.get("token")?.jsonPrimitive?.contentOrNull }.getOrNull()
                ?.takeIf { it.isNotBlank() }
            ?: fallbackToken
        val userId = userObj["id"]?.jsonPrimitive?.contentOrNull.orEmpty()
        val email = userObj["email"]?.jsonPrimitive?.contentOrNull.orEmpty()
        val name = userObj["name"]?.jsonPrimitive?.contentOrNull?.ifBlank { email.substringBefore('@') } ?: "Utilisateur"
        val imageUrl = userObj["image"]?.jsonPrimitive?.contentOrNull
        if (email.isBlank()) {
            return AuthResult(false, error = "Session vide reçue.")
        }
        return AuthResult(
            success = true,
            session = AuthUserSession(
                userId = userId.ifBlank { email },
                name = name,
                email = email,
                token = token,
                imageUrl = imageUrl,
            ),
        )
    }

    companion object {
        const val OAUTH_CALLBACK_URI = "yfactory://auth/callback"

        fun validateAuthServerUrl(raw: String?): String? {
            val trimmed = raw?.trim().orEmpty().trimEnd('/')
            if (trimmed.isEmpty()) return null
            val uri = runCatching { URI(trimmed) }.getOrNull() ?: return null
            val scheme = uri.scheme?.lowercase().orEmpty()
            val host = uri.host?.lowercase().orEmpty()
            val isLocal = host == "localhost" || host == "127.0.0.1"
            if (host.isEmpty()) return null
            if (scheme != "https" && !(scheme == "http" && isLocal)) return null
            return trimmed
        }

        fun buildGoogleOAuthUrl(baseUrl: String): String? {
            val clean = validateAuthServerUrl(baseUrl) ?: return null
            val encodedCb = java.net.URLEncoder.encode(OAUTH_CALLBACK_URI, Charsets.UTF_8.name())
            return "$clean/api/auth/sign-in/social?provider=google&callbackURL=$encodedCb"
        }
    }
}
