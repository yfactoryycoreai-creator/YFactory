package app.yfactory.nativeapp.data.local

import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Zero-Knowledge Vault v2 Recovery Key utilities matching
 * artifacts/yfactory/src/lib/vaultRecoveryCrypto.ts.
 * Uses Crockford Base32 (excludes I, L, O, U) formatted as `YF-XXXX-XXXX-XXXX-XXXX`.
 */
object VaultV2Crypto {
    const val RECOVERY_PREFIX = "YF"
    const val CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
    const val DISPLAY_GROUPS = 4
    const val GROUP_LENGTH = 4
    const val BODY_CHAR_LENGTH = DISPLAY_GROUPS * GROUP_LENGTH // 16 chars -> 4 groups of 4

    private val decodeMap: Map<Char, Int> =
        CROCKFORD_ALPHABET.mapIndexed { idx, ch -> ch to idx }.toMap()

    /**
     * Generates a fresh cryptographically random Recovery Key in `YF-XXXX-XXXX-XXXX-XXXX` format.
     */
    fun generateRecoveryKey(random: SecureRandom = SecureRandom()): String {
        val sb = StringBuilder(BODY_CHAR_LENGTH)
        repeat(BODY_CHAR_LENGTH) {
            sb.append(CROCKFORD_ALPHABET[random.nextInt(CROCKFORD_ALPHABET.length)])
        }
        return formatBody(sb.toString())
    }

    /**
     * Normalizes & validates a recovery key string.
     * Accepts `YF-XXXX-XXXX-XXXX-XXXX` (or without prefix/hyphens), strictly validating
     * exact Crockford Base32 alphabet and length.
     * Returns null when invalid.
     */
    fun normalizeRecoveryKey(input: String?): String? {
        if (input.isNullOrBlank()) return null
        val cleaned = input.trim().uppercase().replace(Regex("[\\s\\-_]+"), "")
        if (cleaned.isEmpty()) return null
        val body = when {
            cleaned.startsWith(RECOVERY_PREFIX) && cleaned.length == RECOVERY_PREFIX.length + BODY_CHAR_LENGTH ->
                cleaned.removePrefix(RECOVERY_PREFIX)
            cleaned.length == BODY_CHAR_LENGTH -> cleaned
            // Also accept full 52-char web v2 Crockford keys seamlessly
            cleaned.startsWith(RECOVERY_PREFIX) && cleaned.length == RECOVERY_PREFIX.length + 52 ->
                cleaned.removePrefix(RECOVERY_PREFIX)
            cleaned.length == 52 -> cleaned
            else -> return null
        }
        if (body.any { it !in decodeMap }) return null
        return formatBody(body)
    }

    private fun formatBody(body: String): String {
        val groups = body.chunked(GROUP_LENGTH)
        return "$RECOVERY_PREFIX-${groups.joinToString("-")}"
    }

    /**
     * Masks a recovery key safely for Settings UI when hidden.
     */
    fun maskRecoveryKey(formatted: String?): String {
        val normalized = normalizeRecoveryKey(formatted) ?: return "YF-••••-••••-••••-••••"
        val raw = normalized.removePrefix("$RECOVERY_PREFIX-").replace("-", "")
        val tail = raw.takeLast(4)
        val hiddenGroups = (raw.length / GROUP_LENGTH - 1).coerceAtLeast(3)
        return buildString {
            append(RECOVERY_PREFIX)
            repeat(hiddenGroups) { append("-••••") }
            append("-")
            append(tail)
        }
    }

    /**
     * Computes a deterministic SHA-256 fingerprint (no secret leaked) so users can confirm
     * which key is active without displaying the key itself.
     */
    fun fingerprint(formatted: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec("yfactory-vault-v2-fp".toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val digest = mac.doFinal(formatted.toByteArray(Charsets.UTF_8))
        return digest.take(4).joinToString("") { "%02X".format(it) }
    }

    /**
     * Builds the downloadable `.txt` backup sheet content for a recovery key.
     */
    fun buildExportDocument(recoveryKey: String, appVersion: String): String = buildString {
        appendLine("========================================")
        appendLine("  YFactory Vault v2 — Clé de récupération")
        appendLine("========================================")
        appendLine()
        appendLine("Clé de récupération (Zero-Knowledge) :")
        appendLine()
        appendLine("  $recoveryKey")
        appendLine()
        appendLine("Empreinte : ${fingerprint(recoveryKey)}")
        appendLine("Version   : $appVersion")
        appendLine()
        appendLine("Conservez ce fichier dans un endroit sûr et hors ligne.")
        appendLine("Ne partagez jamais cette clé.")
    }
}
