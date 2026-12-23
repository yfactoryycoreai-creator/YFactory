package app.yfactory.nativeapp.data.ysearch

import java.net.URI
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/**
 * Pure-Kotlin URL validation, canonical deduplication, publisher labeling,
 * ISO date normalization, and HTML entity decoding utilities for YSearch.
 */
object SafeUrlUtils {

    private val BLOCKED_HOSTNAMES = setOf(
        "localhost",
        "localhost.localdomain",
        "ip6-localhost",
        "ip6-loopback",
        "0.0.0.0",
        "127.0.0.1",
        "::1",
        "[::1]",
        "metadata.google.internal",
        "metadata.goog",
    )

    private val TRACKING_PARAMS = setOf(
        "utm_source",
        "utm_medium",
        "utm_campaign",
        "utm_term",
        "utm_content",
        "utm_id",
        "fbclid",
        "gclid",
        "mc_cid",
        "mc_eid",
        "ref",
        "ref_src",
        "source",
    )

    private val LOCALE_SUBDOMAINS = setOf(
        "en", "ar", "fr", "de", "es", "it", "pt", "ru", "ja", "ko", "zh", "tr", "fa", "ur", "hi", "id", "nl", "pl", "sv",
    )

    private val MULTI_PART_TLDS = setOf(
        "co.uk", "org.uk", "gov.uk", "ac.uk", "com.au", "net.au", "org.au",
        "co.jp", "co.in", "com.br", "com.mx", "co.nz", "co.za",
    )

    private val HTML_ENTITY_MAP = mapOf(
        "&amp;" to "&",
        "&lt;" to "<",
        "&gt;" to ">",
        "&quot;" to "\"",
        "&#39;" to "'",
        "&#x27;" to "'",
        "&apos;" to "'",
        "&nbsp;" to " ",
        "&ndash;" to "–",
        "&mdash;" to "—",
        "&hellip;" to "…",
        "&copy;" to "©",
        "&euro;" to "€",
        "&pound;" to "£",
        "&yen;" to "¥",
        "&times;" to "×",
        "&minus;" to "-",
    )

    private val NAMED_ENTITY_RE = Regex(
        "&(?:amp|lt|gt|quot|apos|nbsp|ndash|mdash|hellip|copy|euro|pound|yen|times|minus|#39|#x27);",
        RegexOption.IGNORE_CASE,
    )
    private val DECIMAL_ENTITY_RE = Regex("&#(\\d+);")
    private val HEX_ENTITY_RE = Regex("&#x([0-9a-f]+);", RegexOption.IGNORE_CASE)
    private val TAG_RE = Regex("<[^>]+>")
    private val WS_RE = Regex("\\s+")
    private val ISO_DATE_RE = Regex("^(\\d{4})-(\\d{2})-(\\d{2})")
    private val V4_MAPPED_RE = Regex("^::ffff:(\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3})$")

    private fun isPrivateIpv4(hostname: String): Boolean {
        val parts = hostname.split(".")
        if (parts.size != 4) return false
        val nums = parts.map { p -> p.toIntOrNull() ?: return false }
        if (nums.any { it < 0 || it > 255 }) return false
        val a = nums[0]
        val b = nums[1]
        if (a == 0 || a == 10 || a == 127) return true
        if (a == 169 && b == 254) return true
        if (a == 172 && b in 16..31) return true
        if (a == 192 && b == 168) return true
        if (a == 100 && b in 64..127) return true
        return false
    }

    private fun isPrivateIpv6(hostname: String): Boolean {
        val clean = hostname.removePrefix("[").removeSuffix("]").lowercase(Locale.ROOT)
        if (clean == "::1" || clean == "::") return true
        if (clean.startsWith("fe80:") || clean.startsWith("fc") || clean.startsWith("fd")) return true
        val mapped = V4_MAPPED_RE.matchEntire(clean)
        if (mapped != null) {
            return isPrivateIpv4(mapped.groupValues[1])
        }
        return false
    }

    /** Strictly allows public http/https URLs; blocks local/private/metadata hosts & non-web schemes. */
    fun sanitizePublicSearchUrl(rawUrl: String?): String? {
        val trimmed = rawUrl?.trim().orEmpty()
        if (trimmed.isEmpty()) return null
        return runCatching {
            val parsed = URL(trimmed)
            val protocol = parsed.protocol.lowercase(Locale.ROOT)
            if (protocol != "https" && protocol != "http") return null
            val host = parsed.host.lowercase(Locale.ROOT)
            if (host.isEmpty()) return null
            if (host in BLOCKED_HOSTNAMES || host.endsWith(".localhost") || host.endsWith(".local")) {
                return null
            }
            if (isPrivateIpv4(host) || isPrivateIpv6(host)) return null
            parsed.toExternalForm()
        }.getOrNull()
    }

    fun extractDomain(rawUrl: String?): String {
        if (rawUrl.isNullOrBlank()) return ""
        return runCatching {
            URI(rawUrl.trim()).host?.lowercase(Locale.ROOT)?.removePrefix("www.").orEmpty()
        }.getOrElse {
            runCatching {
                URL(rawUrl.trim()).host.lowercase(Locale.ROOT).removePrefix("www.")
            }.getOrDefault("")
        }
    }

    fun normalizeCanonicalUrl(rawUrl: String?): String {
        val trimmed = rawUrl?.trim().orEmpty()
        if (trimmed.isEmpty()) return ""
        return runCatching {
            val uri = URI(trimmed)
            val host = (uri.host ?: return@runCatching trimmed.lowercase(Locale.ROOT))
                .lowercase(Locale.ROOT)
                .removePrefix("www.")
            val path = (uri.path ?: "").trimEnd('/')
            val rawQuery = uri.rawQuery
            val filteredQuery = if (rawQuery.isNullOrBlank()) {
                ""
            } else {
                rawQuery.split('&')
                    .filter { pair ->
                        val key = pair.substringBefore('=').lowercase(Locale.ROOT)
                        key.isNotEmpty() && key !in TRACKING_PARAMS
                    }
                    .joinToString("&")
            }
            buildString {
                append(host)
                append(path)
                if (filteredQuery.isNotEmpty()) {
                    append('?')
                    append(filteredQuery)
                }
            }
        }.getOrDefault(trimmed.lowercase(Locale.ROOT))
    }

    fun derivePublisherLabel(domain: String, fallbackUrl: String? = null): String {
        var clean = domain.trim().lowercase(Locale.ROOT)
        if (clean.isEmpty() && !fallbackUrl.isNullOrBlank()) {
            clean = extractDomain(fallbackUrl)
        }
        clean = clean.removePrefix("www.").removePrefix("m.").removePrefix("mobile.")
        if (clean.isEmpty()) return "source"

        val parts = clean.split('.').filter { it.isNotEmpty() }.toMutableList()
        if (parts.isEmpty()) return "source"
        if (parts.size >= 3 && parts[0] in LOCALE_SUBDOMAINS) {
            parts.removeAt(0)
        }
        val stem = when {
            parts.size >= 3 -> {
                val lastTwo = "${parts[parts.size - 2]}.${parts[parts.size - 1]}"
                if (lastTwo in MULTI_PART_TLDS) parts[parts.size - 3] else parts[parts.size - 2]
            }
            else -> parts[0]
        }
        return stem.replace(Regex("[^a-zA-Z0-9._-]"), "").ifEmpty { clean }.take(24)
    }

    fun decodeHtmlEntities(input: String): String {
        if (input.isEmpty() || !input.contains('&')) return input
        var out = NAMED_ENTITY_RE.replace(input) { match ->
            HTML_ENTITY_MAP[match.value.lowercase(Locale.ROOT)] ?: match.value
        }
        out = DECIMAL_ENTITY_RE.replace(out) { match ->
            val code = match.groupValues[1].toIntOrNull()
            if (code != null && code in 1..0x10FFFF) {
                String(Character.toChars(code))
            } else ""
        }
        out = HEX_ENTITY_RE.replace(out) { match ->
            val code = match.groupValues[1].toIntOrNull(16)
            if (code != null && code in 1..0x10FFFF) {
                String(Character.toChars(code))
            } else ""
        }
        return out
    }

    fun stripInlineTags(html: String): String {
        if (html.isEmpty()) return ""
        return decodeHtmlEntities(TAG_RE.replace(html, " "))
            .replace(WS_RE, " ")
            .trim()
    }

    fun cleanSnippet(text: String, maxLen: Int = 360): String {
        val normalized = text.replace(WS_RE, " ").trim()
        return if (normalized.length <= maxLen) normalized
        else normalized.take(maxLen).trimEnd() + "…"
    }

    fun normalizeShortIsoDate(raw: String?): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return null
        val iso = ISO_DATE_RE.find(trimmed)
        if (iso != null) {
            val year = iso.groupValues[1].toIntOrNull() ?: 0
            if (year in 2000..2035) {
                return "${iso.groupValues[1]}-${iso.groupValues[2]}-${iso.groupValues[3]}"
            }
        }
        val patterns = listOf(
            "EEE, dd MMM yyyy HH:mm:ss Z",
            "EEE, dd MMM yyyy HH:mm:ss z",
            "MMM dd, yyyy",
            "MMMM dd, yyyy",
            "dd MMM yyyy",
            "dd MMMM yyyy",
            "yyyy/MM/dd",
        )
        for (pattern in patterns) {
            val parsed = runCatching {
                val fmt = SimpleDateFormat(pattern, Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                    isLenient = true
                }
                fmt.parse(trimmed)
            }.getOrNull()
            if (parsed != null) {
                val outFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                }
                val formatted = outFmt.format(parsed)
                val year = formatted.take(4).toIntOrNull() ?: 0
                if (year in 2000..2035) return formatted
            }
        }
        return null
    }
}
