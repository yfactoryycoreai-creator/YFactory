package app.yfactory.nativeapp.data.ysearch

/**
 * Citation index parsing and TurnSource builder for YSearch Deep v3.
 */
object CitationUtils {
    private val FENCED_CODE_RE = Regex("```[\\s\\S]*?```")
    private val INLINE_CODE_RE = Regex("`[^`\\n]*`")
    private val CLUSTER_RE = Regex("(?:\\[\\d{1,2}(?:\\s*,\\s*\\d{1,2})*\\])+")
    private val INT_RE = Regex("\\d{1,3}")

    fun parseCitationCluster(rawCluster: String): List<Int> {
        if (rawCluster.isEmpty()) return emptyList()
        val seen = mutableSetOf<Int>()
        val out = mutableListOf<Int>()
        INT_RE.findAll(rawCluster).forEach { match ->
            val n = match.value.toIntOrNull()
            if (n != null && n >= 1 && seen.add(n)) {
                out.add(n)
            }
        }
        return out
    }

    fun extractCitedIndices(markdown: String): Set<Int> {
        if (!markdown.contains('[')) return emptySet()
        val stripped = INLINE_CODE_RE.replace(FENCED_CODE_RE.replace(markdown, " "), " ")
        val out = mutableSetOf<Int>()
        CLUSTER_RE.findAll(stripped).forEach { match ->
            val nextIdx = match.range.last + 1
            if (nextIdx < stripped.length && stripped[nextIdx] == '(') return@forEach
            out.addAll(parseCitationCluster(match.value))
        }
        return out
    }

    fun buildTurnSources(
        response: YSearchResponse,
        assistantText: String,
    ): List<TurnSource> {
        val citedIndices = extractCitedIndices(assistantText)
        val metaByKey = response.pages.associateBy { SafeUrlUtils.normalizeCanonicalUrl(it.url) }
        val seen = mutableSetOf<String>()
        val out = mutableListOf<TurnSource>()

        for (c in response.results) {
            val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(c.url) ?: continue
            val key = SafeUrlUtils.normalizeCanonicalUrl(safeUrl)
            if (!seen.add(key)) continue
            val index = out.size + 1
            val meta = metaByKey[key]
            val domain = c.domain.ifBlank { SafeUrlUtils.extractDomain(safeUrl) }
            val publisherLabel = SafeUrlUtils.derivePublisherLabel(domain, safeUrl)
            val title = c.title.replace(Regex("\\s+"), " ").trim().take(200).ifEmpty { domain }
            val snippet = c.snippet.replace(Regex("\\s+"), " ").trim().take(320).ifEmpty { null }
            out.add(
                TurnSource(
                    id = "src_${index}_$publisherLabel",
                    index = index,
                    title = title,
                    url = safeUrl,
                    domain = domain.ifEmpty { publisherLabel },
                    publisherLabel = publisherLabel,
                    snippet = snippet,
                    publishedDate = meta?.publishedDate ?: c.publishedDate,
                    updatedDate = meta?.updatedDate ?: c.updatedDate,
                    isOfficial = meta?.isOfficial == true || c.isOfficial,
                    citedInText = index in citedIndices,
                ),
            )
            if (out.size >= 50) break
        }
        return out
    }
}
