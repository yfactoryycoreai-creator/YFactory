package app.yfactory.nativeapp.data.local

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Hardware-backed local API key vault using AndroidKeyStore (AES-256-GCM).
 * Avoids deprecated EncryptedSharedPreferences while encrypting every secret
 * at rest with a non-exportable Keystore key.
 * Keys never leave the device except directly to the selected AI provider over HTTPS.
 */
class VaultManager(context: Context) {

    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val keyStore: KeyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
    private val lock = Any()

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

    fun saveApiKey(providerId: String, rawKey: String) {
        val trimmed = rawKey.trim()
        if (trimmed.isEmpty()) {
            deleteApiKey(providerId)
            return
        }
        val secretKey = getOrCreateSecretKey()
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, secretKey)
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(trimmed.toByteArray(Charsets.UTF_8))
        val payload = ByteArray(1 + iv.size + ciphertext.size)
        payload[0] = iv.size.toByte()
        System.arraycopy(iv, 0, payload, 1, iv.size)
        System.arraycopy(ciphertext, 0, payload, 1 + iv.size, ciphertext.size)
        val encoded = Base64.encodeToString(payload, Base64.NO_WRAP)
        prefs.edit().putString(KEY_PREFIX + providerId, encoded).apply()
        _configuredProviders.value = loadConfiguredSet()
    }

    fun getApiKey(providerId: String): String? {
        val encoded = prefs.getString(KEY_PREFIX + providerId, null) ?: return null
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

    fun deleteApiKey(providerId: String) {
        prefs.edit().remove(KEY_PREFIX + providerId).apply()
        _configuredProviders.value = loadConfiguredSet()
    }

    fun hasKey(providerId: String): Boolean = providerId in _configuredProviders.value

    fun getMaskedKey(providerId: String): String? {
        val key = getApiKey(providerId) ?: return null
        return if (key.length <= 10) {
            "••••" + key.takeLast(2)
        } else {
            key.take(6) + "••••••••" + key.takeLast(4)
        }
    }

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "yfactory_native_vault_aes256_gcm"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_TAG_LENGTH = 128
        private const val PREFS_NAME = "yfactory_native_vault"
        private const val KEY_PREFIX = "enc_key_"
    }
}
