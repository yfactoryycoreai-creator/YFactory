package app.yfactory.nativeapp.data.local

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class GatewaySecretPayload(
    val apiKey: String,
    val customHeaders: Map<String, String> = emptyMap(),
)

data class CloudinaryCredential(
    val cloudName: String,
    val apiKey: String,
    val apiSecret: String,
)

/**
 * Hardware-backed local API key & secret vault using AndroidKeyStore (AES-256-GCM).
 * Supports legacy single-key lookups (Batches 1–4A), unlimited multi-key aliases,
 * custom gateway secret+headers envelopes, Vault v2 Recovery Key, YSearch Pro keys,
 * and Better Auth session tokens.
 */
class VaultManager(context: Context) {

    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val keyStore: KeyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
    private val lock = Any()
    private val json = Json { ignoreUnknownKeys = true }

    private val _configuredProviders = MutableStateFlow(loadConfiguredSet())
    val configuredProviders: StateFlow<Set<String>> = _configuredProviders.asStateFlow()

    private fun loadConfiguredSet(): Set<String> {
        return prefs.all.keys
            .filter { it.startsWith(KEY_PREFIX) && !prefs.getString(it, null).isNullOrBlank() }
            .map { it.removePrefix(KEY_PREFIX) }
            .toSet()
    }

    private fun getOrCreateSecretKey(): SecretKey {
        synchronized(lock) {
            val existing = keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry
            if (existing != null) return existing.secretKey

            val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
            val spec = KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build()
            generator.init(spec)
            return generator.generateKey()
        }
    }

    private fun encryptString(plaintext: String): String {
        val secretKey = getOrCreateSecretKey()
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, secretKey)
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        val payload = ByteArray(1 + iv.size + ciphertext.size)
        payload[0] = iv.size.toByte()
        System.arraycopy(iv, 0, payload, 1, iv.size)
        System.arraycopy(ciphertext, 0, payload, 1 + iv.size, ciphertext.size)
        return Base64.encodeToString(payload, Base64.NO_WRAP)
    }

    private fun decryptString(encoded: String?): String? {
        if (encoded.isNullOrBlank()) return null
        return runCatching {
            val payload = Base64.decode(encoded, Base64.NO_WRAP)
            if (payload.isEmpty()) return null
            val ivSize = payload[0].toInt() and 0xFF
            if (ivSize <= 0 || payload.size <= 1 + ivSize) return null
            val iv = payload.copyOfRange(1, 1 + ivSize)
            val ciphertext = payload.copyOfRange(1 + ivSize, payload.size)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(GCM_TAG_LENGTH, iv))
            String(cipher.doFinal(ciphertext), Charsets.UTF_8).trim().ifEmpty { null }
        }.getOrNull()
    }

    fun saveApiKey(providerId: String, rawKey: String) {
        val trimmed = rawKey.trim()
        if (trimmed.isEmpty()) {
            deleteApiKey(providerId)
            return
        }
        prefs.edit().putString(KEY_PREFIX + providerId, encryptString(trimmed)).apply()
        _configuredProviders.value = loadConfiguredSet()
    }

    fun getApiKey(providerId: String): String? {
        val exact = decryptString(prefs.getString(KEY_PREFIX + providerId, null))
        if (!exact.isNullOrBlank()) return exact
        for (alias in app.yfactory.nativeapp.data.model.ProviderCatalog.legacyKeyIdsFor(providerId)) {
            if (alias == providerId) continue
            val candidate = decryptString(prefs.getString(KEY_PREFIX + alias, null))
            if (!candidate.isNullOrBlank()) return candidate
        }
        return null
    }

    fun deleteApiKey(providerId: String) {
        val editor = prefs.edit()
        app.yfactory.nativeapp.data.model.ProviderCatalog.legacyKeyIdsFor(providerId).forEach { id ->
            editor.remove(KEY_PREFIX + id)
        }
        editor.apply()
        _configuredProviders.value = loadConfiguredSet()
    }

    fun hasKey(providerId: String): Boolean {
        val configured = _configuredProviders.value
        return app.yfactory.nativeapp.data.model.ProviderCatalog.legacyKeyIdsFor(providerId).any { it in configured }
    }

    fun getMaskedKey(providerId: String): String? = maskSecret(getApiKey(providerId))

    // --- Generic alias-based AES-256-GCM secrets (multi-key, custom endpoints, YSearch Pro, auth) ---
    fun saveSecretByAlias(alias: String, rawValue: String) {
        val clean = rawValue.trim()
        if (clean.isEmpty()) {
            deleteSecretByAlias(alias)
            return
        }
        prefs.edit().putString(SECRET_PREFIX + alias, encryptString(clean)).apply()
    }

    fun getSecretByAlias(alias: String): String? =
        decryptString(prefs.getString(SECRET_PREFIX + alias, null))

    fun deleteSecretByAlias(alias: String) {
        prefs.edit().remove(SECRET_PREFIX + alias).apply()
    }

    fun hasSecretAlias(alias: String): Boolean =
        !prefs.getString(SECRET_PREFIX + alias, null).isNullOrBlank()

    fun getMaskedSecretByAlias(alias: String): String? = maskSecret(getSecretByAlias(alias))

    // --- Custom Gateway Secret Envelope (__yf_gw_v1) ---
    fun saveGatewaySecret(endpointId: String, apiKey: String, customHeaders: Map<String, String>) {
        val packed = encodeGatewaySecret(apiKey, customHeaders)
        if (packed.isBlank()) {
            deleteSecretByAlias("gw:$endpointId")
        } else {
            saveSecretByAlias("gw:$endpointId", packed)
        }
    }

    fun getGatewaySecret(endpointId: String): GatewaySecretPayload =
        decodeGatewaySecret(getSecretByAlias("gw:$endpointId"))

    fun deleteGatewaySecret(endpointId: String) {
        deleteSecretByAlias("gw:$endpointId")
    }

    // --- Vault v2 Zero-Knowledge Recovery Key ---
    fun getOrCreateVaultV2RecoveryKey(): String {
        val existing = VaultV2Crypto.normalizeRecoveryKey(getSecretByAlias(VAULT_V2_RECOVERY_ALIAS))
        if (existing != null) return existing
        val fresh = VaultV2Crypto.generateRecoveryKey()
        saveSecretByAlias(VAULT_V2_RECOVERY_ALIAS, fresh)
        return fresh
    }

    fun getVaultV2RecoveryKey(): String? =
        VaultV2Crypto.normalizeRecoveryKey(getSecretByAlias(VAULT_V2_RECOVERY_ALIAS))

    fun regenerateVaultV2RecoveryKey(): String {
        val fresh = VaultV2Crypto.generateRecoveryKey()
        saveSecretByAlias(VAULT_V2_RECOVERY_ALIAS, fresh)
        return fresh
    }

    // --- YSearch optional BYOK Pro Search Keys ---
    fun saveYSearchByokKey(sourceId: String, rawKey: String) {
        saveSecretByAlias("ysearch-$sourceId", rawKey)
    }

    fun getYSearchByokKey(sourceId: String): String? =
        getSecretByAlias("ysearch-$sourceId")

    fun deleteYSearchByokKey(sourceId: String) {
        deleteSecretByAlias("ysearch-$sourceId")
    }

    // --- Better Auth session token ---
    fun saveAuthToken(token: String) {
        saveSecretByAlias(AUTH_TOKEN_ALIAS, token)
    }

    fun getAuthToken(): String? = getSecretByAlias(AUTH_TOKEN_ALIAS)

    fun clearAuthToken() {
        deleteSecretByAlias(AUTH_TOKEN_ALIAS)
    }

    /** Permanently erases all stored API keys, aliases, and tokens from the encrypted local vault. */
    fun clearAllSecrets() {
        prefs.edit().clear().apply()
        _configuredProviders.value = emptySet()
    }

    // --- Cloudinary credential helper ---
    fun parseCloudinaryCredential(rawOverride: String? = null): CloudinaryCredential? {
        val raw = (rawOverride ?: getApiKey("cloudinary"))?.trim().orEmpty()
        if (raw.isEmpty()) return null
        if (raw.startsWith("cloudinary://", ignoreCase = true)) {
            val withoutScheme = raw.substringAfter("://")
            val atIdx = withoutScheme.lastIndexOf('@')
            if (atIdx <= 0 || atIdx >= withoutScheme.lastIndex) return null
            val creds = withoutScheme.substring(0, atIdx)
            val cloudName = withoutScheme.substring(atIdx + 1).substringBefore('/').trim()
            val colonIdx = creds.indexOf(':')
            if (colonIdx <= 0 || colonIdx >= creds.lastIndex || cloudName.isEmpty()) return null
            return CloudinaryCredential(
                cloudName = cloudName,
                apiKey = creds.substring(0, colonIdx).trim(),
                apiSecret = creds.substring(colonIdx + 1).trim(),
            )
        }
        val parts = raw.split(':')
        if (parts.size == 3 && parts.all { it.trim().isNotEmpty() }) {
            return CloudinaryCredential(
                cloudName = parts[0].trim(),
                apiKey = parts[1].trim(),
                apiSecret = parts[2].trim(),
            )
        }
        return null
    }

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "yfactory_native_vault_aes256_gcm"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_TAG_LENGTH = 128
        private const val PREFS_NAME = "yfactory_native_vault"
        private const val KEY_PREFIX = "enc_key_"
        private const val SECRET_PREFIX = "enc_sec_"
        private const val VAULT_V2_RECOVERY_ALIAS = "vault_v2_recovery_key"
        private const val AUTH_TOKEN_ALIAS = "better_auth_session_token"

        private val envelopeJson = Json { ignoreUnknownKeys = true }

        fun maskSecret(raw: String?): String? {
            val key = raw?.trim().orEmpty()
            if (key.isEmpty()) return null
            return if (key.length <= 10) {
                "••••" + key.takeLast(2)
            } else {
                key.take(6) + "••••••••" + key.takeLast(4)
            }
        }

        fun sanitizeHeaders(raw: Map<String, String>): Map<String, String> {
            val headerRegex = Regex("^[A-Za-z0-9-]+$")
            return buildMap {
                raw.forEach { (k, v) ->
                    val ck = k.trim()
                    val cv = v.trim()
                    if (ck.isNotEmpty() && cv.isNotEmpty() && headerRegex.matches(ck) &&
                        !ck.equals("host", ignoreCase = true) &&
                        !ck.equals("content-length", ignoreCase = true)
                    ) {
                        put(ck, cv.take(1024))
                    }
                }
            }
        }

        fun encodeGatewaySecret(apiKey: String, customHeaders: Map<String, String>): String {
            val cleanKey = apiKey.trim()
            val cleanHeaders = sanitizeHeaders(customHeaders)
            if (cleanHeaders.isEmpty()) return cleanKey
            val obj = buildJsonObject {
                put("__yf_gw_v1", true)
                put("apiKey", cleanKey)
                put(
                    "headers",
                    buildJsonObject {
                        cleanHeaders.forEach { (k, v) -> put(k, v) }
                    },
                )
            }
            return envelopeJson.encodeToString(JsonObject.serializer(), obj)
        }

        fun decodeGatewaySecret(raw: String?): GatewaySecretPayload {
            val clean = raw?.trim().orEmpty()
            if (clean.isEmpty()) return GatewaySecretPayload("")
            if (clean.startsWith("{")) {
                val parsed = runCatching { envelopeJson.parseToJsonElement(clean).jsonObject }.getOrNull()
                if (parsed != null && parsed["__yf_gw_v1"]?.jsonPrimitive?.contentOrNull == "true") {
                    val apiKey = parsed["apiKey"]?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val hdrsObj = runCatching { parsed["headers"]?.jsonObject }.getOrNull()
                    val headers = buildMap {
                        hdrsObj?.forEach { (k, v) ->
                            val value = v.jsonPrimitive.contentOrNull.orEmpty()
                            if (value.isNotBlank()) put(k, value)
                        }
                    }
                    return GatewaySecretPayload(apiKey = apiKey, customHeaders = sanitizeHeaders(headers))
                }
            }
            return GatewaySecretPayload(apiKey = clean)
        }
    }
}
