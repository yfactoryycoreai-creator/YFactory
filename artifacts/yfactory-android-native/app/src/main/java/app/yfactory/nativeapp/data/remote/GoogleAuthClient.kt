package app.yfactory.nativeapp.data.remote

import android.app.Activity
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
    data object Cancelled : GoogleSignInResult()
    data object NotConfigured : GoogleSignInResult()
    data class Failure(val reason: Reason) : GoogleSignInResult()

    enum class Reason { NO_ACCOUNT, NETWORK, REJECTED, UNKNOWN }
}

/**
 * Google-only sign-in, mirroring React's `signInWithPopup(GoogleAuthProvider)`.
 *
 * 1. AndroidX Credential Manager returns a Google ID token for the public Web client ID.
 * 2. When the public Firebase Web API key is available, the ID token is exchanged with the
 *    Firebase Auth REST endpoint `accounts:signInWithIdp` (same Firebase project as the web app).
 *    Without it, the verified Google identity from the ID token is used directly.
 *
 * No google-services plugin / google-services.json is involved.
 */
class GoogleAuthClient(private val httpClient: OkHttpClient) {
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    val webClientId: String get() = BuildConfig.GOOGLE_WEB_CLIENT_ID.trim()
    val firebaseApiKey: String get() = BuildConfig.FIREBASE_API_KEY.trim()

    val isConfigured: Boolean get() = isValidWebClientId(webClientId)

    suspend fun signIn(activity: Activity): GoogleSignInResult {
        if (!isConfigured) return GoogleSignInResult.NotConfigured
        val credentialManager = CredentialManager.create(activity)

        // First try the bottom-sheet account picker (authorized accounts + any account),
        // then fall back to the full "Sign in with Google" flow like the React popup.
        val idToken = try {
            requestIdToken(activity, credentialManager, useButtonFlow = false)
        } catch (e: NoCredentialException) {
            try {
                requestIdToken(activity, credentialManager, useButtonFlow = true)
            } catch (e2: GetCredentialCancellationException) {
                return GoogleSignInResult.Cancelled
            } catch (e2: NoCredentialException) {
                return GoogleSignInResult.Failure(GoogleSignInResult.Reason.NO_ACCOUNT)
            } catch (e2: GetCredentialException) {
                return GoogleSignInResult.Failure(GoogleSignInResult.Reason.UNKNOWN)
            }
        } catch (e: GetCredentialCancellationException) {
            return GoogleSignInResult.Cancelled
        } catch (e: GetCredentialException) {
            return GoogleSignInResult.Failure(GoogleSignInResult.Reason.UNKNOWN)
        } ?: return GoogleSignInResult.Failure(GoogleSignInResult.Reason.REJECTED)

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
        return exchangeWithFirebase(idToken, fallbackAccount)
    }

    suspend fun signOut(activity: Activity) {
        runCatching {
            CredentialManager.create(activity).clearCredentialState(androidx.credentials.ClearCredentialStateRequest())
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

    private suspend fun exchangeWithFirebase(idToken: String, fallback: GoogleAccount): GoogleSignInResult =
        withContext(Dispatchers.IO) {
            val body = buildJsonObject {
                put("postBody", "id_token=$idToken&providerId=google.com")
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
            } catch (e: java.io.IOException) {
                GoogleSignInResult.Failure(GoogleSignInResult.Reason.NETWORK)
            }
        }

    private fun JsonObject.str(key: String): String =
        this[key]?.jsonPrimitive?.contentOrNull.orEmpty()

    companion object {
        /** A Google OAuth Web client ID looks like `1234-abc.apps.googleusercontent.com`. */
        fun isValidWebClientId(id: String): Boolean =
            id.isNotBlank() && id.endsWith(".apps.googleusercontent.com") && !id.contains(' ')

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
