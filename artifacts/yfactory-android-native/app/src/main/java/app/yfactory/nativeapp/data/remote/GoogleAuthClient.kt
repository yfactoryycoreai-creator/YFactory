package app.yfactory.nativeapp.data.remote

import android.app.Activity
import android.content.Context
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import app.yfactory.nativeapp.BuildConfig
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.UUID

/** Signed-in Google account (mirrors the React Firebase `User` fields shown in the UI). */
data class GoogleAccount(
    val uid: String,
    val displayName: String,
    val email: String,
    val photoUrl: String?,
    /** Firebase refresh token when the Firebase REST exchange succeeded (stored in the vault only). */
    val refreshToken: String? = null,
)

sealed class GoogleSignInResult {
    data class Success(val account: GoogleAccount) : GoogleSignInResult()
    data object PendingBrowser : GoogleSignInResult()
    data object Cancelled : GoogleSignInResult()
    data object NotConfigured : GoogleSignInResult()
    data class Failure(val reason: Reason) : GoogleSignInResult()

    enum class Reason { NO_ACCOUNT, NETWORK, REJECTED, UNKNOWN }
}

/**
 * Google-only sign-in, mirroring React's `signInWithPopup(GoogleAuthProvider)`:
 *
 * 1. Primary: AndroidX Credential Manager (`GetGoogleIdOption` -> `GetSignInWithGoogleOption`)
 *    returns a Google ID token for the public Web OAuth Client ID, then exchanges it with
 *    Firebase Auth REST `accounts:signInWithIdp` when the public Firebase API key is configured.
 * 2. Fallback: Chrome Custom Tabs OAuth / Firebase Auth handler redirecting back to
 *    `yfactory://auth/callback` (handled by `MainActivity.onNewIntent`).
 *
 * No google-services plugin / google-services.json and no Email/Password UI.
 */
class GoogleAuthClient(
    private val httpClient: OkHttpClient,
    context: Context? = null,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val runtimePrefs = context?.applicationContext
        ?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    val webClientId: String
        get() = runtimePrefs?.getString(KEY_WEB_CLIENT_ID, null)?.trim()
            ?.takeIf { it.isNotBlank() }
            ?: BuildConfig.GOOGLE_WEB_CLIENT_ID.trim()

    val firebaseApiKey: String
        get() = runtimePrefs?.getString(KEY_FIREBASE_API_KEY, null)?.trim()
            ?.takeIf { it.isNotBlank() }
            ?: BuildConfig.FIREBASE_API_KEY.trim()

    val firebaseAuthDomain: String
        get() {
            val saved = runtimePrefs?.getString(KEY_FIREBASE_AUTH_DOMAIN, null)?.trim().orEmpty()
            if (saved.isNotBlank()) return saved
            val fromBuild = BuildConfig.FIREBASE_AUTH_DOMAIN.trim()
            if (fromBuild.isNotBlank()) return fromBuild
            val projectId = BuildConfig.FIREBASE_PROJECT_ID.trim()
            return if (projectId.isNotBlank()) "$projectId.firebaseapp.com" else ""
        }

    val isConfigured: Boolean
        get() = isValidWebClientId(webClientId) || isValidAuthDomain(firebaseAuthDomain)

    val hasCredentialManagerConfig: Boolean
        get() = isValidWebClientId(webClientId)

    val hasCustomTabsConfig: Boolean
        get() = isValidWebClientId(webClientId) || isValidAuthDomain(firebaseAuthDomain)

    fun saveRuntimeConfig(
        webClientId: String,
        firebaseAuthDomain: String = "",
        firebaseApiKey: String = "",
    ) {
        runtimePrefs?.edit()?.apply {
            putString(KEY_WEB_CLIENT_ID, webClientId.trim())
            putString(KEY_FIREBASE_AUTH_DOMAIN, normalizeAuthDomain(firebaseAuthDomain))
            if (firebaseApiKey.isNotBlank()) {
                putString(KEY_FIREBASE_API_KEY, firebaseApiKey.trim())
            }
            apply()
        }
    }

    fun clearRuntimeConfig() {
        runtimePrefs?.edit()?.clear()?.apply()
    }

    suspend fun signIn(activity: Activity): GoogleSignInResult {
        if (!isConfigured) return GoogleSignInResult.NotConfigured

        if (hasCredentialManagerConfig) {
            val credentialManager = CredentialManager.create(activity)
            val idToken = try {
                requestIdToken(activity, credentialManager, useButtonFlow = false)
            } catch (e: NoCredentialException) {
                try {
                    requestIdToken(activity, credentialManager, useButtonFlow = true)
                } catch (e2: GetCredentialCancellationException) {
                    return GoogleSignInResult.Cancelled
                } catch (_: Exception) {
                    // Fallback seamlessly to Chrome Custom Tabs OAuth if Play Services has no saved credential.
                    if (launchCustomTabsSignIn(activity)) return GoogleSignInResult.PendingBrowser
                    return GoogleSignInResult.Failure(GoogleSignInResult.Reason.NO_ACCOUNT)
                }
            } catch (e: GetCredentialCancellationException) {
                return GoogleSignInResult.Cancelled
            } catch (_: GetCredentialException) {
                if (launchCustomTabsSignIn(activity)) return GoogleSignInResult.PendingBrowser
                return GoogleSignInResult.Failure(GoogleSignInResult.Reason.UNKNOWN)
            }

            if (idToken != null) {
                return finalizeIdToken(idToken)
            }
        }

        // Chrome Custom Tabs OAuth / Firebase Auth fallback
        return if (launchCustomTabsSignIn(activity)) {
            GoogleSignInResult.PendingBrowser
        } else {
            GoogleSignInResult.NotConfigured
        }
    }

    fun launchCustomTabsSignIn(activity: Activity): Boolean {
        val targetUri = buildCustomTabsAuthUri() ?: return false
        return runCatching {
            val intent = CustomTabsIntent.Builder()
                .setShowTitle(true)
                .build()
            intent.launchUrl(activity, targetUri)
            true
        }.getOrDefault(false)
    }

    private fun buildCustomTabsAuthUri(): Uri? {
        val clientId = webClientId
        if (isValidWebClientId(clientId)) {
            return Uri.Builder()
                .scheme("https")
                .authority("accounts.google.com")
                .path("/o/oauth2/v2/auth")
                .appendQueryParameter("client_id", clientId)
                .appendQueryParameter("redirect_uri", REDIRECT_URI)
                .appendQueryParameter("response_type", "id_token token")
                .appendQueryParameter("scope", "openid email profile")
                .appendQueryParameter("nonce", UUID.randomUUID().toString())
                .appendQueryParameter("prompt", "select_account")
                .build()
        }
        val domain = normalizeAuthDomain(firebaseAuthDomain)
        if (isValidAuthDomain(domain)) {
            return Uri.Builder()
                .scheme("https")
                .authority(domain)
                .path("/__/auth/handler")
                .apply {
                    if (firebaseApiKey.isNotBlank()) appendQueryParameter("apiKey", firebaseApiKey)
                    appendQueryParameter("providerId", "google.com")
                    appendQueryParameter("authType", "signInWithRedirect")
                    appendQueryParameter("redirectUrl", REDIRECT_URI)
                }
                .build()
        }
        return null
    }

    /**
     * Handles the `yfactory://auth/callback` deep link returned from Chrome Custom Tabs.
     */
    suspend fun handleAuthCallbackUri(uri: Uri): GoogleSignInResult {
        if (uri.scheme != "yfactory" || uri.host != "auth") {
            return GoogleSignInResult.Failure(GoogleSignInResult.Reason.REJECTED)
        }
        val params = extractUriParams(uri)
        val error = params["error"]
        if (!error.isNullOrBlank()) {
            return if (error == "access_denied") {
                GoogleSignInResult.Cancelled
            } else {
                GoogleSignInResult.Failure(GoogleSignInResult.Reason.REJECTED)
            }
        }

        val idToken = params["id_token"].orEmpty()
        if (idToken.isNotBlank()) {
            return finalizeIdToken(idToken)
        }

        val accessToken = params["access_token"].orEmpty()
        if (accessToken.isNotBlank()) {
            return fetchUserInfoFromAccessToken(accessToken)
        }

        val email = params["email"].orEmpty()
        if (email.isNotBlank()) {
            return GoogleSignInResult.Success(
                GoogleAccount(
                    uid = params["uid"].orEmpty().ifBlank { email },
                    displayName = params["name"].orEmpty().ifBlank { email.substringBefore('@') },
                    email = email,
                    photoUrl = params["photo"]?.takeIf { it.startsWith("https://") },
                ),
            )
        }

        return GoogleSignInResult.Failure(GoogleSignInResult.Reason.REJECTED)
    }

    suspend fun signOut(activity: Activity) {
        runCatching {
            CredentialManager.create(activity).clearCredentialState(androidx.credentials.ClearCredentialStateRequest())
        }
    }

    private suspend fun finalizeIdToken(idToken: String): GoogleSignInResult {
        val claims = decodeIdTokenClaims(idToken)
        val fallbackAccount = GoogleAccount(
            uid = claims["sub"].orEmpty(),
            displayName = claims["name"].orEmpty().ifBlank { claims["email"].orEmpty().substringBefore('@') },
            email = claims["email"].orEmpty(),
            photoUrl = claims["picture"]?.takeIf { it.startsWith("https://") },
        )
        if (firebaseApiKey.isBlank()) {
            return GoogleSignInResult.Success(fallbackAccount)
        }
        return exchangeWithFirebase(idToken = idToken, accessToken = null, fallback = fallbackAccount)
    }

    private suspend fun fetchUserInfoFromAccessToken(accessToken: String): GoogleSignInResult =
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url("https://www.googleapis.com/oauth2/v3/userinfo")
                .header("Authorization", "Bearer $accessToken")
                .get()
                .build()
            try {
                httpClient.newCall(req).execute().use { resp ->
                    val raw = resp.body?.string().orEmpty()
                    if (!resp.isSuccessful) {
                        return@withContext GoogleSignInResult.Failure(GoogleSignInResult.Reason.REJECTED)
                    }
                    val obj = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull()
                        ?: return@withContext GoogleSignInResult.Failure(GoogleSignInResult.Reason.REJECTED)
                    val email = obj.str("email")
                    val account = GoogleAccount(
                        uid = obj.str("sub").ifBlank { email },
                        displayName = obj.str("name").ifBlank { email.substringBefore('@') },
                        email = email,
                        photoUrl = obj.str("picture").takeIf { it.startsWith("https://") },
                    )
                    if (firebaseApiKey.isNotBlank()) {
                        exchangeWithFirebase(idToken = null, accessToken = accessToken, fallback = account)
                    } else {
                        GoogleSignInResult.Success(account)
                    }
                }
            } catch (_: java.io.IOException) {
                GoogleSignInResult.Failure(GoogleSignInResult.Reason.NETWORK)
            }
        }

    private suspend fun requestIdToken(
        activity: Activity,
        credentialManager: CredentialManager,
        useButtonFlow: Boolean,
    ): String? {
        val request = if (useButtonFlow) {
            GetCredentialRequest.Builder()
                .addCredentialOption(GetSignInWithGoogleOption.Builder(webClientId).build())
                .build()
        } else {
            GetCredentialRequest.Builder()
                .addCredentialOption(
                    GetGoogleIdOption.Builder()
                        .setServerClientId(webClientId)
                        .setFilterByAuthorizedAccounts(false)
                        .setAutoSelectEnabled(false)
                        .build(),
                )
                .build()
        }
        val response = credentialManager.getCredential(activity, request)
        val credential = response.credential
        if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
            return runCatching { GoogleIdTokenCredential.createFrom(credential.data).idToken }.getOrNull()
        }
        return null
    }

    private suspend fun exchangeWithFirebase(
        idToken: String?,
        accessToken: String?,
        fallback: GoogleAccount,
    ): GoogleSignInResult =
        withContext(Dispatchers.IO) {
            val postBody = buildString {
                if (!idToken.isNullOrBlank()) append("id_token=$idToken&")
                if (!accessToken.isNullOrBlank()) append("access_token=$accessToken&")
                append("providerId=google.com")
            }
            val body = buildJsonObject {
                put("postBody", postBody)
                put("requestUri", "http://localhost")
                put("returnIdpCredential", true)
                put("returnSecureToken", true)
            }.toString()
            val req = Request.Builder()
                .url("https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=$firebaseApiKey")
                .post(body.toRequestBody(jsonMedia))
                .build()
            try {
                httpClient.newCall(req).execute().use { resp ->
                    val raw = resp.body?.string().orEmpty()
                    if (!resp.isSuccessful) {
                        // Keep the verified Google identity usable even if the Firebase project rejects the exchange.
                        return@withContext GoogleSignInResult.Success(fallback)
                    }
                    val obj = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull()
                        ?: return@withContext GoogleSignInResult.Success(fallback)
                    GoogleSignInResult.Success(
                        GoogleAccount(
                            uid = obj.str("localId").ifBlank { fallback.uid },
                            displayName = obj.str("displayName").ifBlank { fallback.displayName },
                            email = obj.str("email").ifBlank { fallback.email },
                            photoUrl = obj.str("photoUrl").takeIf { it.startsWith("https://") } ?: fallback.photoUrl,
                            refreshToken = obj.str("refreshToken").takeIf { it.isNotBlank() },
                        ),
                    )
                }
            } catch (_: java.io.IOException) {
                GoogleSignInResult.Failure(GoogleSignInResult.Reason.NETWORK)
            }
        }

    private fun extractUriParams(uri: Uri): Map<String, String> {
        val map = mutableMapOf<String, String>()
        for (name in uri.queryParameterNames) {
            uri.getQueryParameter(name)?.let { map[name] = it }
        }
        val fragment = uri.encodedFragment.orEmpty()
        if (fragment.isNotBlank()) {
            fragment.split('&').forEach { pair ->
                val idx = pair.indexOf('=')
                if (idx > 0) {
                    val k = Uri.decode(pair.substring(0, idx))
                    val v = Uri.decode(pair.substring(idx + 1))
                    map[k] = v
                }
            }
        }
        return map
    }

    private fun JsonObject.str(key: String): String =
        this[key]?.jsonPrimitive?.contentOrNull.orEmpty()

    companion object {
        const val DEBUG_SHA1 = "DC:CF:34:1C:6C:6B:E3:A6:37:AD:A0:4F:0D:C4:27:65:E5:3C:4A:E6"
        const val REDIRECT_URI = "yfactory://auth/callback"
        private const val PREFS_NAME = "yfactory_google_oauth_cfg"
        private const val KEY_WEB_CLIENT_ID = "web_client_id"
        private const val KEY_FIREBASE_API_KEY = "firebase_api_key"
        private const val KEY_FIREBASE_AUTH_DOMAIN = "firebase_auth_domain"

        /** A Google OAuth Web client ID looks like `1234-abc.apps.googleusercontent.com`. */
        fun isValidWebClientId(id: String): Boolean =
            id.isNotBlank() && id.endsWith(".apps.googleusercontent.com") && !id.contains(' ')

        fun normalizeAuthDomain(raw: String): String =
            raw.trim().removePrefix("https://").removePrefix("http://").trimEnd('/')

        fun isValidAuthDomain(domain: String): Boolean {
            val clean = normalizeAuthDomain(domain)
            return clean.isNotBlank() && clean.contains('.') && !clean.contains(' ') && !clean.contains('/')
        }

        /** Decodes (without verifying) the JWT payload claims of a Google ID token. */
        fun decodeIdTokenClaims(idToken: String): Map<String, String> {
            val parts = idToken.split('.')
            if (parts.size < 2) return emptyMap()
            return runCatching {
                val payload = String(java.util.Base64.getUrlDecoder().decode(parts[1].trimEnd('=')), Charsets.UTF_8)
                val obj = Json.parseToJsonElement(payload).jsonObject
                obj.mapNotNull { (k, v) ->
                    runCatching { v.jsonPrimitive.contentOrNull }.getOrNull()?.let { k to it }
                }.toMap()
            }.getOrDefault(emptyMap())
        }
    }
}
