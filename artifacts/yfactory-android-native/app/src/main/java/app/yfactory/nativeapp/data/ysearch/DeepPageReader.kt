package app.yfactory.nativeapp.data.ysearch

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import java.net.URI
import java.util.Locale
import kotlin.math.ln

/**
 * Parallel Deep Page Reader + Stratified Top/Middle/Bottom Multilingual BM25 Extractor.
 * Uses direct Android OkHttp fetch with automatic `https://r.jina.ai/{url}` fallback
 * when a page is JS-heavy, blocked, or missing concrete pricing metrics.
 */
class DeepPageReader(private val discoveryClient: WebDiscoveryClient) {

    suspend fun deepReadPages(
        targets: List<DiscoveryCandidate>,
        query: String,
        entities: List<String> = emptyList(),
        primaryMaxPassages: Int = 5,
        secondaryMaxPassages: Int = 3,
        minCleanChars: Int = MIN_SUCCESS_CHARS,
        totalBudgetChars: Int = 26_000,
        timeoutMs: Long = PAGE_READ_TIMEOUT_MS,
        concurrency: Int = 3,
        onPageRead: (DeepReadPageResult) -> Unit = {},
    ): List<DeepReadPageResult> = coroutineScope {
        if (targets.isEmpty()) return@coroutineScope emptyList()

        val extraTerms = entities + listOf(
            "pricing", "free", "paid", "pro", "overage", "billing",
            "limit", "limits", "quota", "specs", "2025", "2026",
        )
        val semaphore = Semaphore(concurrency.coerceIn(1, 5))

        val results = targets.mapIndexed { idx, target ->
            async(Dispatchers.IO) {
                if (idx >= concurrency) {
                    delay(((idx / concurrency) * 200L).coerceAtMost(800L))
                }
                semaphore.withPermit {
                    try {
                        val page = readSinglePage(
                            target = target,
                            query = query,
                            entities = entities,
                            extraTerms = extraTerms,
                            primaryMaxPassages = primaryMaxPassages,
                            secondaryMaxPassages = secondaryMaxPassages,
                            minCleanChars = minCleanChars,
                            timeoutMs = timeoutMs,
                        )
                        if (page != null) onPageRead(page)
                        page
                    } catch (ce: CancellationException) {
                        throw ce
                    } catch (_: Throwable) {
                        null
                    }
                }
            }
        }.awaitAll().filterNotNull()

        val out = mutableListOf<DeepReadPageResult>()
        var usedChars = 0
        for (page in results) {
            if (usedChars >= totalBudgetChars) break
            if (page.evidenceText.isBlank()) continue
            val remaining = totalBudgetChars - usedChars
            if (page.evidenceText.length <= remaining) {
                out.add(page)
                usedChars += page.evidenceText.length
            } else if (remaining >= 500) {
                out.add(page.copy(evidenceText = page.evidenceText.take(remaining).trimEnd() + "…"))
                usedChars += remaining
            }
        }
        out
    }

    private suspend fun readSinglePage(
        target: DiscoveryCandidate,
        query: String,
        entities: List<String>,
        extraTerms: List<String>,
        primaryMaxPassages: Int,
        secondaryMaxPassages: Int,
        minCleanChars: Int,
        timeoutMs: Long,
    ): DeepReadPageResult? {
        val domain = SafeUrlUtils.extractDomain(target.url).ifBlank { target.domain }
        val isOfficial = target.isOfficial || WebDiscoveryClient.isOfficialSourceUrl(target.url, domain, entities)

        val directRes = discoveryClient.httpGetText(
            url = target.url,
            headers = mapOf("Accept" to "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8"),
            timeoutMs = timeoutMs,
            maxBytes = MAX_HTML_BYTES + 50_000,
        )

        var transport = "okhttp"
        var resolvedTitle = target.title.ifBlank { domain }
        var resolvedText = ""
        var rawHtml = ""
        var discoveredLinks = emptyList<String>()
        var publishedDate = target.publishedDate ?: SafeUrlUtils.normalizeShortIsoDate(target.publishedAt)
        var updatedDate = target.updatedDate

        val contentType = directRes.contentType.lowercase(Locale.ROOT)
        if (directRes.ok && directRes.text.isNotBlank()) {
            if (contentType.contains("text/plain") || contentType.contains("text/markdown")) {
                resolvedText = directRes.text.take(MAX_HTML_BYTES)
            } else {
                rawHtml = directRes.text
                val (extractedTitle, extractedText) = extractStructuredTextFromHtml(rawHtml, resolvedTitle)
                resolvedTitle = extractedTitle.ifBlank { resolvedTitle }
                resolvedText = extractedText
                val (pub, upd) = extractDatesFromHtml(rawHtml, resolvedText)
                if (publishedDate == null) publishedDate = pub
                if (updatedDate == null) updatedDate = upd
                if (isOfficial) {
                    discoveredLinks = extractCompanionLinks(rawHtml, target.url, isMarkdown = false)
                }
            }
        }

        val needsJina = !directRes.ok || shouldTriggerJinaFallback(rawHtml, resolvedText, query)
        // Release raw HTML immediately to protect mobile RAM
        rawHtml = ""

        if (needsJina) {
            val jinaRes = discoveryClient.httpGetText(
                url = "https://r.jina.ai/${target.url}",
                headers = mapOf("Accept" to "text/plain"),
                timeoutMs = minOf(timeoutMs, JINA_TIMEOUT_MS),
                maxBytes = MAX_HTML_BYTES + 50_000,
            )
            if (jinaRes.ok && jinaRes.text.isNotBlank()) {
                val (jTitle, jPub, jContent) = stripJinaBoilerplate(jinaRes.text)
                if (publishedDate == null && jPub != null) publishedDate = jPub
                if (isJinaBetter(jContent, resolvedText, query)) {
                    resolvedText = jContent.take(MAX_HTML_BYTES)
                    if (!jTitle.isNullOrBlank() && (resolvedTitle.isBlank() || resolvedTitle == domain)) {
                        resolvedTitle = jTitle
                    }
                    transport = "jina-fallback"
                    if (isOfficial && discoveredLinks.size < 2) {
                        val mdLinks = extractCompanionLinks(resolvedText, target.url, isMarkdown = true)
                        discoveredLinks = (discoveredLinks + mdLinks).distinctBy { SafeUrlUtils.normalizeCanonicalUrl(it) }.take(2)
                    }
                }
            }
        }

        if (resolvedText.trim().length < minCleanChars) return null

        if (updatedDate == null && publishedDate == null) {
            val (pub, upd) = extractDatesFromHtml("", resolvedText)
            publishedDate = pub
            updatedDate = upd
        }

        val rawCharCount = resolvedText.length
        val passages = rankPassagesWithBm25(
            text = resolvedText,
            query = query,
            maxPassages = if (isOfficial) primaryMaxPassages else secondaryMaxPassages,
            maxCharsPerPage = if (isOfficial) PRIMARY_MAX_CHARS else SECONDARY_MAX_CHARS,
            extraTerms = extraTerms,
            isPrimaryOfficial = isOfficial,
        )
        // Release full text immediately after BM25 passage extraction
        resolvedText = ""

        val evidenceText = passages.joinToString("\n\n[...]\n\n") { it.text }
        if (evidenceText.isBlank()) return null

        return DeepReadPageResult(
            url = target.url,
            domain = domain,
            title = resolvedTitle.ifBlank { domain },
            passages = passages,
            evidenceText = evidenceText,
            rawCharCount = rawCharCount,
            fetchedAt = System.currentTimeMillis(),
            transport = transport,
            publishedDate = publishedDate,
            updatedDate = updatedDate,
            isOfficial = isOfficial,
            discoveredLinks = discoveredLinks,
        )
    }

    companion object {
        const val MAX_HTML_BYTES = 500_000
        const val CHUNK_SIZE = 1_200
        const val CHUNK_OVERLAP = 150
        const val PRIMARY_MAX_CHARS = 4_800
        const val SECONDARY_MAX_CHARS = 2_300
        const val MIN_SUCCESS_CHARS = 300
        const val PAGE_READ_TIMEOUT_MS = 12_000L
        const val JINA_TIMEOUT_MS = 12_000L

        private val PRICING_QUERY_RE = Regex(
            "\\b(pricing|price|prices|cost|costs|free tier|free plan|rate limit|rate limits|token|tokens|quota|quotas|limits?)\\b|سعر|تسعير|أسعار|اسعار|مجانية|مجاني|حدود|حد",
            RegexOption.IGNORE_CASE,
        )
        private val CONCRETE_METRIC_RE = Regex("\\$|€|\\b(?:USD|RPM|RPD|TPM|million|GB|MB)\\b|/mo\\b|شهر", RegexOption.IGNORE_CASE)
        private val NUMERIC_PRICING_RE = Regex(
            "\\$\\s*\\d+(?:[.,]\\d+)?|€\\s*\\d+(?:[.,]\\d+)?|\\b\\d+(?:[.,]\\d+)?\\s*(?:USD|EUR|/1M|/M|per\\s+1M|per\\s+million|RPM|RPD|TPM|GB|MB|/mo)\\b",
            RegexOption.IGNORE_CASE,
        )
        private val SPA_OR_CHALLENGE_RE = Regex(
            "enable\\s+javascript|just\\s+a\\s+moment|checking\\s+your\\s+browser|<div[^>]+id=[\"'](?:root|app|__next)[\"'][^>]*>\\s*</div>",
            RegexOption.IGNORE_CASE,
        )
        private val UNIT_METRIC_RE = Regex(
            "\\b\\d+(?:[.,]\\d+)?\\s*(?:gb|mb|kb|tb|ms|sec|s|min|hr|h|rpm|rpd|tpm|mau|req|requests|calls|million|billion|%|k|m)\\b|\\$\\s*\\d+(?:[.,]\\d+)?|€\\s*\\d+(?:[.,]\\d+)?|£\\s*\\d+(?:[.,]\\d+)?|/(?:mo|month|yr|year|hr|hour|day|1m|m|gb|tb|req)\\b",
            RegexOption.IGNORE_CASE,
        )
        private val SECONDARY_TIER_RE = Regex(
            "\\b(pro|paid|starter|developer|team|business|scale|enterprise|overage|add[- ]?ons?|usage|limits?|quotas?|specs?|specifications?|pricing|billing|fees?|rates?|base\\s+fee|beyond|exceed|tier|plans?|tarif|facturation|limites|forfait)\\b|دفع|باقة|باقات|حدود|تكلفة|إضافي|اشتراك|تسعير",
            RegexOption.IGNORE_CASE,
        )
        private val COMPANION_INTENT_RE = Regex(
            "\\b(pricing|price|prices|billing|limits?|quotas?|plans?|specs?|specifications?|changelog|docs?|documentation|faq|tiers?|fees?|rates?|usage|overage|add[- ]?ons?|enterprise|compare|tarif|facturation)\\b",
            RegexOption.IGNORE_CASE,
        )
        private val BINARY_EXT_RE = Regex("\\.(pdf|zip|gz|tar|png|jpe?g|gif|webp|svg|ico|mp4|mp3|wav|woff2?|ttf|css|js|json|xml|exe|apk)(\\?|#|\$)", RegexOption.IGNORE_CASE)

        private val BM25_STOPWORDS = setOf(
            "the", "and", "for", "with", "from", "that", "this", "are", "was", "were", "will", "would",
            "could", "should", "have", "has", "had", "not", "but", "you", "your", "our", "their", "they",
            "them", "its", "can", "all", "any", "into", "more", "most", "also", "about", "when", "what",
            "where", "which", "who", "how", "why", "than", "then", "there", "here", "been", "being", "over",
            "les", "des", "une", "est", "sont", "pour", "avec", "dans", "sur", "par", "plus", "pas", "que",
            "qui", "quoi", "dont", "mais", "cette", "ces", "nous", "vous", "leurs", "aux", "tout", "comme",
            "في", "من", "الي", "على", "علي", "عن", "مع", "هذا", "هذه", "ذلك", "تلك", "التي", "الذي",
            "الذين", "ما", "هو", "هي", "هم", "كان", "كانت", "يكون", "او", "ان", "إن", "أن", "لا", "لم",
            "لن", "قد", "كل", "بين", "بعد", "قبل", "حتي", "حتى", "مثل", "غير", "فقط", "تم", "عند",
        )

        fun countNumericPricingEvidence(text: String): Int =
            if (text.isEmpty()) 0 else NUMERIC_PRICING_RE.findAll(text).count()

        private fun isTableLine(line: String): Boolean {
            val t = line.trim()
            return t.startsWith("|") && t.indexOf('|', 1) > 0
        }

        private fun shouldTriggerJinaFallback(rawHtml: String, extractedText: String, query: String): Boolean {
            val len = extractedText.trim().length
            if (len < 900) return true
            if (rawHtml.isNotEmpty() && SPA_OR_CHALLENGE_RE.containsMatchIn(rawHtml)) return true
            if (rawHtml.contains("__NEXT_DATA__", ignoreCase = true) && len < 2_200) return true
            if (PRICING_QUERY_RE.containsMatchIn(query) && CONCRETE_METRIC_RE.findAll(extractedText).count() < 2) {
                return true
            }
            return false
        }

        private fun isJinaBetter(jinaText: String, directText: String, query: String): Boolean {
            val j = jinaText.trim()
            val d = directText.trim()
            if (j.length < 150) return false
            if (d.length < 150) return true
            val jMetrics = CONCRETE_METRIC_RE.findAll(j).count()
            val dMetrics = CONCRETE_METRIC_RE.findAll(d).count()
            if (PRICING_QUERY_RE.containsMatchIn(query) && jMetrics > dMetrics) return true
            if (jMetrics >= dMetrics + 2) return true
            if (j.contains("|") && Regex("\\|[-:\\s]+\\|").containsMatchIn(j) && !d.contains("|")) return true
            return j.length > (d.length * 1.15).toInt()
        }

        fun stripJinaBoilerplate(raw: String): Triple<String?, String?, String> {
            val lines = raw.replace("\r\n", "\n").split('\n').toMutableList()
            var title: String? = null
            var publishedDate: String? = null
            var idx = 0
            while (idx < minOf(lines.size, 15)) {
                val line = lines[idx].trim()
                when {
                    line.isEmpty() -> idx++
                    line.startsWith("Title:", ignoreCase = true) -> {
                        title = line.substringAfter(':').trim().take(180).ifEmpty { null }
                        idx++
                    }
                    line.startsWith("Published Time:", ignoreCase = true) -> {
                        publishedDate = SafeUrlUtils.normalizeShortIsoDate(line.substringAfter(':').trim())
                        idx++
                    }
                    line.startsWith("URL Source:", ignoreCase = true) ||
                        line.startsWith("Warning:", ignoreCase = true) ||
                        line.startsWith("Target URL:", ignoreCase = true) -> idx++
                    line.equals("Markdown Content:", ignoreCase = true) -> {
                        idx++
                        break
                    }
                    line.startsWith("Markdown Content:", ignoreCase = true) -> {
                        lines[idx] = line.substringAfter(':').trimStart()
                        break
                    }
                    else -> break
                }
            }
            return Triple(title, publishedDate, lines.drop(idx).joinToString("\n").trim())
        }

        fun extractDatesFromHtml(rawHtml: String, visibleText: String = ""): Pair<String?, String?> {
            val sample = rawHtml.take(140_000)
            var pub: String? = null
            var upd: String? = null

            fun pickMeta(pattern: String): String? {
                val r1 = Regex("<meta[^>]+(?:property|name|itemprop)=[\"'](?:$pattern)[\"'][^>]+content=[\"']([^\"']+)[\"'][^>]*>", RegexOption.IGNORE_CASE)
                val r2 = Regex("<meta[^>]+content=[\"']([^\"']+)[\"'][^>]+(?:property|name|itemprop)=[\"'](?:$pattern)[\"'][^>]*>", RegexOption.IGNORE_CASE)
                val m = r1.find(sample) ?: r2.find(sample)
                return m?.groupValues?.get(1)?.let { SafeUrlUtils.normalizeShortIsoDate(it) }
            }

            if (sample.isNotEmpty()) {
                pub = pickMeta("article:published_time|og:published_time|pubdate|publishdate|date|DC\\.date\\.issued|datePublished")
                upd = pickMeta("article:modified_time|og:updated_time|last-modified|revised|DC\\.date\\.modified|dateModified")
                if (pub == null) pub = Regex("\"datePublished\"\\s*:\\s*\"([^\"]+)\"", RegexOption.IGNORE_CASE).find(sample)?.groupValues?.get(1)?.let { SafeUrlUtils.normalizeShortIsoDate(it) }
                if (upd == null) upd = Regex("\"dateModified\"\\s*:\\s*\"([^\"]+)\"", RegexOption.IGNORE_CASE).find(sample)?.groupValues?.get(1)?.let { SafeUrlUtils.normalizeShortIsoDate(it) }
                if (pub == null && upd == null) {
                    pub = Regex("<time\\b[^>]*datetime=[\"']([^\"']+)[\"'][^>]*>", RegexOption.IGNORE_CASE).find(sample)?.groupValues?.get(1)?.let { SafeUrlUtils.normalizeShortIsoDate(it) }
                }
            }

            val textSample = visibleText.take(2_000)
            if (upd == null && textSample.isNotEmpty()) {
                upd = Regex("(?:last\\s+updated|updated(?:\\s+on)?|mis\\s+[aà]\\s+jour(?:\\s+le)?|آخر\\s+تحديث)[:\\s]+([A-Za-z0-9,.\\-/ ]{6,28})", RegexOption.IGNORE_CASE)
                    .find(textSample)?.groupValues?.get(1)?.let { SafeUrlUtils.normalizeShortIsoDate(it) }
            }
            if (pub == null && textSample.isNotEmpty()) {
                pub = Regex("(?:published(?:\\s+on)?|posted(?:\\s+on)?|publi[eé](?:\\s+le)?|نُشر(?:\\s+في)?)[:\\s]+([A-Za-z0-9,.\\-/ ]{6,28})", RegexOption.IGNORE_CASE)
                    .find(textSample)?.groupValues?.get(1)?.let { SafeUrlUtils.normalizeShortIsoDate(it) }
            }
            return pub to upd
        }

        fun extractStructuredTextFromHtml(rawHtml: String, fallbackTitle: String = ""): Pair<String, String> {
            val html = if (rawHtml.length > MAX_HTML_BYTES) rawHtml.take(MAX_HTML_BYTES) else rawHtml
            val title = Regex("<title[^>]*>([\\s\\S]*?)</title>", RegexOption.IGNORE_CASE).find(html)
                ?.groupValues?.get(1)
                ?.let { SafeUrlUtils.stripInlineTags(it).take(180) }
                ?.ifBlank { null }
                ?: fallbackTitle

            var work = runCatching {
                var s = html
                s = Regex("<!--[\\s\\S]*?-->").replace(s, " ")
                s = Regex("<(script|style|noscript|iframe|svg|canvas|object|embed|template|math|head)\\b[^>]*>[\\s\\S]*?</\\1>", RegexOption.IGNORE_CASE).replace(s, " ")
                s = Regex("<(nav|footer|header|aside|form)\\b[^>]*>[\\s\\S]*?</\\1>", RegexOption.IGNORE_CASE).replace(s, "\n")

                // Convert HTML tables to intact pipe-delimited Markdown rows
                s = Regex("<table\\b[^>]*>([\\s\\S]*?)</table>", RegexOption.IGNORE_CASE).replace(s) { tableMatch ->
                    val rows = mutableListOf<String>()
                    val trRe = Regex("<tr\\b[^>]*>([\\s\\S]*?)</tr>", RegexOption.IGNORE_CASE)
                    val cellRe = Regex("<(th|td)\\b[^>]*>([\\s\\S]*?)</\\1>", RegexOption.IGNORE_CASE)
                    trRe.findAll(tableMatch.groupValues[1]).take(80).forEach { trMatch ->
                        val cells = cellRe.findAll(trMatch.groupValues[1]).take(12).map { cm ->
                            SafeUrlUtils.stripInlineTags(cm.groupValues[2]).replace('|', '/')
                        }.toList()
                        if (cells.any { it.isNotEmpty() }) {
                            rows.add("| ${cells.joinToString(" | ")} |")
                        }
                    }
                    if (rows.isNotEmpty()) "\n\n${rows.joinToString("\n")}\n\n" else "\n"
                }

                // Headings h1-h4
                s = Regex("<h([1-4])\\b[^>]*>([\\s\\S]*?)</h\\1>", RegexOption.IGNORE_CASE).replace(s) { hm ->
                    val lvl = hm.groupValues[1].toIntOrNull()?.coerceIn(1, 4) ?: 2
                    val heading = SafeUrlUtils.stripInlineTags(hm.groupValues[2])
                    if (heading.isNotEmpty()) "\n\n${"#".repeat(lvl)} $heading\n" else "\n"
                }

                // List items
                s = Regex("<li\\b[^>]*>([\\s\\S]*?)</li>", RegexOption.IGNORE_CASE).replace(s) { lm ->
                    val item = SafeUrlUtils.stripInlineTags(lm.groupValues[1])
                    if (item.isNotEmpty()) "\n- $item" else "\n"
                }

                s = Regex("<br\\s*/?>", RegexOption.IGNORE_CASE).replace(s, "\n")
                s = Regex("</?(?:p|div|section|article|main|blockquote|pre|tr|dt|dd|hr)\\b[^>]*>", RegexOption.IGNORE_CASE).replace(s, "\n")
                s = Regex("<[^>]+>").replace(s, " ")
                SafeUrlUtils.decodeHtmlEntities(s)
            }.getOrElse {
                SafeUrlUtils.decodeHtmlEntities(Regex("<[^>]+>").replace(html, " "))
            }

            val dedupedLines = mutableListOf<String>()
            work.replace("\r\n", "\n").split('\n').forEach { rawLine ->
                val cleaned = rawLine.replace(Regex("[ \\t\\u00A0]+"), " ").trim()
                if (cleaned.isNotEmpty() && dedupedLines.lastOrNull() != cleaned) {
                    dedupedLines.add(cleaned)
                }
            }
            return title to dedupedLines.joinToString("\n").replace(Regex("\\n{3,}"), "\n\n").trim()
        }

        fun extractCompanionLinks(rawSource: String, pageUrl: String, isMarkdown: Boolean): List<String> {
            val base = runCatching { URI(pageUrl) }.getOrNull() ?: return emptyList()
            val originHost = base.host?.lowercase(Locale.ROOT) ?: return emptyList()
            val selfKey = SafeUrlUtils.normalizeCanonicalUrl(pageUrl)
            val sample = rawSource.take(250_000)
            val scored = linkedMapOf<String, Pair<String, Double>>()

            fun consider(rawHref: String, anchorText: String) {
                val href = rawHref.trim()
                if (href.isEmpty() || href.startsWith("#") ||
                    Regex("^(mailto|tel|javascript|data):", RegexOption.IGNORE_CASE).containsMatchIn(href)
                ) return
                val resolved = runCatching { base.resolve(href) }.getOrNull() ?: return
                if (resolved.scheme != "https" && resolved.scheme != "http") return
                if (!resolved.host.equals(originHost, ignoreCase = true)) return
                val cleanUrl = resolved.toString().substringBefore('#')
                if (BINARY_EXT_RE.containsMatchIn(cleanUrl)) return
                val key = SafeUrlUtils.normalizeCanonicalUrl(cleanUrl)
                if (key.isEmpty() || key == selfKey) return

                val pathAndQuery = "${resolved.path.orEmpty()}${resolved.rawQuery?.let { "?$it" }.orEmpty()}"
                var score = 0.0
                if (Regex("/(pricing|price|billing|limits?|quotas?|plans?|overage|usage|specs?|tiers?)(/|\\?|\$)", RegexOption.IGNORE_CASE).containsMatchIn(pathAndQuery)) {
                    score += 4.0
                } else if (COMPANION_INTENT_RE.containsMatchIn(pathAndQuery)) {
                    score += 2.5
                }
                if (COMPANION_INTENT_RE.containsMatchIn(anchorText)) score += 2.0
                if (score <= 0.0) return
                val prev = scored[key]
                if (prev == null || score > prev.second) {
                    scored[key] = cleanUrl to score
                }
            }

            if (isMarkdown) {
                Regex("\\[([^\\]]{1,100})]\\(([^)\\s]+)\\)").findAll(sample).take(400).forEach {
                    consider(it.groupValues[2], it.groupValues[1])
                }
            } else {
                Regex("<a\\b[^>]*\\bhref=[\"']([^\"']+)[\"'][^>]*>([\\s\\S]{0,200}?)</a>", RegexOption.IGNORE_CASE)
                    .findAll(sample).take(400).forEach {
                        consider(it.groupValues[1], SafeUrlUtils.stripInlineTags(it.groupValues[2]))
                    }
            }
            return scored.values.sortedByDescending { it.second }.take(2).map { it.first }
        }

        fun normalizeBm25Text(input: String): String = input
            .lowercase(Locale.ROOT)
            .replace(Regex("[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED\\u0640]"), "")
            .replace(Regex("[أإآٱ]"), "ا")
            .replace('ة', 'ه')
            .replace('ى', 'ي')

        fun tokenizeBm25(input: String): List<String> {
            val norm = normalizeBm25Text(input)
            if (norm.isEmpty()) return emptyList()
            val shortKeep = setOf("gb", "mb", "ms", "kb", "tb", "rpm", "rpd", "tpm", "mau", "api", "cpu", "ram", "sla")
            return Regex("[\\p{L}\\p{N}$€%._+-]+").findAll(norm)
                .map { it.value.trim('.', '_', '+', '-') }
                .filter { tok ->
                    if (tok.isEmpty() || tok in BM25_STOPWORDS) return@filter false
                    val isRich = tok.any { it.isDigit() } || tok.contains('$') || tok.contains('€') || tok.contains('%') || tok in shortKeep
                    isRich || tok.length >= 2
                }
                .toList()
        }

        fun chunkStructuredText(text: String, chunkSize: Int = CHUNK_SIZE, overlap: Int = CHUNK_OVERLAP): List<String> {
            val clean = text.trim()
            if (clean.isEmpty()) return emptyList()
            if (clean.length <= chunkSize) return listOf(clean)

            val maxChunkWithTable = (chunkSize * 1.35).toInt()
            val chunks = mutableListOf<String>()
            var start = 0
            while (start < clean.length && chunks.size < 200) {
                var end = minOf(clean.length, start + chunkSize)
                if (end < clean.length) {
                    val lineStart = clean.lastIndexOf('\n', end)
                    val lineEnd = clean.indexOf('\n', end).let { if (it < 0) clean.length else it }
                    val curLine = clean.substring(if (lineStart >= 0) lineStart + 1 else 0, lineEnd)
                    if (isTableLine(curLine)) {
                        var scan = if (lineEnd < clean.length) lineEnd + 1 else clean.length
                        var tableEnd = lineEnd
                        while (scan < clean.length && scan - start <= maxChunkWithTable) {
                            val nextNl = clean.indexOf('\n', scan)
                            val nextLine = clean.substring(scan, if (nextNl >= 0) nextNl else clean.length)
                            if (!isTableLine(nextLine)) break
                            tableEnd = if (nextNl >= 0) nextNl else clean.length
                            if (nextNl < 0) break
                            scan = nextNl + 1
                        }
                        if (tableEnd > start && tableEnd - start <= maxChunkWithTable) {
                            end = tableEnd
                        } else if (lineStart > start + (chunkSize * 0.4).toInt()) {
                            end = lineStart
                        }
                    } else {
                        val slice = clean.substring(start, end)
                        val dblNl = slice.lastIndexOf("\n\n")
                        val nl = slice.lastIndexOf('\n')
                        val sp = slice.lastIndexOf(' ')
                        end = when {
                            dblNl > (chunkSize * 0.5).toInt() -> start + dblNl
                            nl > (chunkSize * 0.55).toInt() -> start + nl
                            sp > (chunkSize * 0.7).toInt() -> start + sp
                            else -> end
                        }
                    }
                }
                val piece = clean.substring(start, end).trim()
                if (piece.length >= 40 || chunks.isEmpty()) chunks.add(piece)
                if (end >= clean.length) break
                var nextStart = maxOf(start + 1, end - overlap)
                val overlapNl = clean.indexOf('\n', nextStart)
                if (overlapNl in nextStart until (end - 20)) nextStart = overlapNl + 1
                start = nextStart
            }
            return chunks
        }

        private fun richnessBoost(chunk: String): Double {
            var boost = 0.0
            boost += minOf(2.6, UNIT_METRIC_RE.findAll(chunk).count() * 0.22)
            if (Regex("\\b(2025|2026|2027)\\b").containsMatchIn(chunk)) boost += 0.55
            val pipeLines = chunk.split('\n').count { isTableLine(it) }
            if (pipeLines >= 2) boost += minOf(2.4, pipeLines * 0.35)
            else if (pipeLines == 1) boost += 0.4
            if (SECONDARY_TIER_RE.containsMatchIn(chunk)) boost += 1.05
            if (Regex("\\b(free tier|free plan|cold start|timeout|egress|bandwidth|deprecated|included|per month|per year)\\b", RegexOption.IGNORE_CASE).containsMatchIn(chunk)) {
                boost += 0.45
            }
            return boost
        }

        fun rankPassagesWithBm25(
            text: String,
            query: String,
            maxPassages: Int = 5,
            maxCharsPerPage: Int = PRIMARY_MAX_CHARS,
            extraTerms: List<String> = emptyList(),
            isPrimaryOfficial: Boolean = false,
        ): List<RankedPassage> {
            val useStratified = isPrimaryOfficial || text.length > 4_000
            val chunks = chunkStructuredText(text)
            if (chunks.isEmpty()) return emptyList()

            val queryTerms = tokenizeBm25((listOf(query) + extraTerms).joinToString(" ")).toSet()
            val tokenizedDocs = chunks.map { chunk ->
                val tokens = tokenizeBm25(chunk)
                val tf = mutableMapOf<String, Int>()
                tokens.forEach { t -> tf[t] = (tf[t] ?: 0) + 1 }
                tf to maxOf(1, tokens.size)
            }

            val n = tokenizedDocs.size
            val avgDl = tokenizedDocs.sumOf { it.second }.toDouble() / maxOf(1, n)
            val k1 = 1.5
            val b = 0.75
            val df = queryTerms.associateWith { term -> tokenizedDocs.count { (it.first[term] ?: 0) > 0 } }

            val firstEnd = (n + 2) / 3
            val secondEnd = (2 * n + 2) / 3

            val scored = tokenizedDocs.mapIndexed { idx, (tf, docLen) ->
                var bm25 = 0.0
                for (term in queryTerms) {
                    val f = tf[term] ?: continue
                    val termDf = df[term] ?: 0
                    val idf = ln(1.0 + (n - termDf + 0.5) / (termDf + 0.5))
                    val denom = f + k1 * (1.0 - b + b * (docLen / maxOf(1.0, avgDl)))
                    bm25 += idf * ((f * (k1 + 1.0)) / maxOf(1e-6, denom))
                }
                val band = when {
                    idx < firstEnd -> "top"
                    idx < secondEnd -> "middle"
                    else -> "bottom"
                }
                val leadBoost = when (idx) { 0 -> 0.12; 1 -> 0.06; else -> 0.0 }
                RankedPassage(
                    text = chunks[idx],
                    score = bm25 + richnessBoost(chunks[idx]) + leadBoost,
                    index = idx,
                    band = band,
                )
            }

            val selected = mutableListOf<RankedPassage>()
            val selectedIndices = mutableSetOf<Int>()
            val selectedNormSets = mutableListOf<Set<String>>()

            fun trySelect(p: RankedPassage?): Boolean {
                if (p == null || p.index in selectedIndices || selected.size >= maxPassages) return false
                val candTokens = tokenizeBm25(p.text.take(600)).toSet()
                if (candTokens.size >= 4) {
                    for (prevSet in selectedNormSets) {
                        val inter = candTokens.count { it in prevSet }
                        val ratio = inter.toDouble() / maxOf(1, minOf(candTokens.size, prevSet.size))
                        if (ratio >= 0.82) return false
                    }
                }
                selected.add(p)
                selectedIndices.add(p.index)
                selectedNormSets.add(candTokens)
                return true
            }

            if (useStratified && n >= 6 && maxPassages >= 3) {
                val top = scored.filter { it.band == "top" }.sortedByDescending { it.score }
                val mid = scored.filter { it.band == "middle" }.sortedByDescending { it.score }
                val bot = scored.filter { it.band == "bottom" }.sortedByDescending { it.score }
                trySelect(top.firstOrNull())
                mid.firstOrNull()?.takeIf { it.score >= 0.8 || isTableLine(it.text) || UNIT_METRIC_RE.containsMatchIn(it.text) }?.let { trySelect(it) }
                bot.firstOrNull()?.takeIf { it.score >= 0.8 || isTableLine(it.text) || UNIT_METRIC_RE.containsMatchIn(it.text) }?.let { trySelect(it) }
                scored.sortedByDescending { it.score }.forEach { cand ->
                    if (selected.size < maxPassages) trySelect(cand)
                }
            } else {
                val sorted = scored.sortedByDescending { it.score }
                sorted.forEach { if (selected.size < maxPassages) trySelect(it) }
                if (selected.isEmpty() && sorted.isNotEmpty()) selected.add(sorted.first())
            }

            val kept = mutableListOf<RankedPassage>()
            var usedChars = 0
            for (p in selected) {
                if (usedChars >= maxCharsPerPage) break
                val rem = maxCharsPerPage - usedChars
                if (rem < 160 && kept.isNotEmpty()) break
                val txt = if (p.text.length <= rem) p.text else p.text.take(rem).trimEnd() + "…"
                kept.add(p.copy(text = txt))
                usedChars += txt.length
            }
            return kept.sortedBy { it.index }
        }

        private fun isDirectOfficialPricingOrLimits(c: DiscoveryCandidate): Boolean =
            c.isOfficial && Regex("/(pricing|price|plans|limits|quotas|rate-?limits|billing)(/|\\?|#|\$)", RegexOption.IGNORE_CASE)
                .containsMatchIn(c.url.lowercase(Locale.ROOT))

        private fun hasStructuredPricingSignal(c: DiscoveryCandidate): Boolean =
            Regex("\\$|€|\\b(?:2025|2026|pricing|changelog|per\\s+million|rpm|rpd|tpm|free tier)\\b", RegexOption.IGNORE_CASE)
                .containsMatchIn("${c.title} ${c.url} ${c.snippet}")

        fun selectDeepReadTargets(
            candidates: List<DiscoveryCandidate>,
            entities: List<String>,
            maxPages: Int = 16,
            domainContext: String = "",
        ): List<DiscoveryCandidate> {
            val hasEntities = entities.isNotEmpty()
            val eligible = if (hasEntities) {
                candidates.filter {
                    WebDiscoveryClient.matchEntities(it.title, it.url, it.domain, it.snippet, entities, domainContext).isNotEmpty()
                }
            } else candidates

            val picked = mutableListOf<DiscoveryCandidate>()
            val seenUrl = mutableSetOf<String>()
            val seenDomain = mutableSetOf<String>()

            fun tryAdd(c: DiscoveryCandidate, allowSameDomain: Boolean): Boolean {
                val key = SafeUrlUtils.normalizeCanonicalUrl(c.url)
                if (key in seenUrl) return false
                if (BINARY_EXT_RE.containsMatchIn(c.url)) return false
                val host = c.domain.ifBlank { SafeUrlUtils.extractDomain(c.url) }.lowercase(Locale.ROOT)
                if (!allowSameDomain && host in seenDomain) return false
                seenUrl.add(key)
                seenDomain.add(host)
                picked.add(c)
                return true
            }

            if (hasEntities) {
                val equalPasses = maxOf(2, maxPages / entities.size)
                for (pass in 0 until equalPasses) {
                    if (picked.size >= maxPages) break
                    for (entity in entities) {
                        if (picked.size >= maxPages) break
                        val matches = eligible.filter {
                            SafeUrlUtils.normalizeCanonicalUrl(it.url) !in seenUrl &&
                                WebDiscoveryClient.matchEntities(it.title, it.url, it.domain, it.snippet, listOf(entity), domainContext).isNotEmpty()
                        }
                        val preferred = matches.firstOrNull { isDirectOfficialPricingOrLimits(it) }
                            ?: matches.firstOrNull { it.isOfficial && it.domain.lowercase(Locale.ROOT) !in seenDomain }
                            ?: matches.firstOrNull { hasStructuredPricingSignal(it) && it.domain.lowercase(Locale.ROOT) !in seenDomain }
                            ?: matches.firstOrNull { it.domain.lowercase(Locale.ROOT) !in seenDomain }
                            ?: matches.firstOrNull { hasStructuredPricingSignal(it) }
                            ?: matches.firstOrNull()
                        if (preferred != null) {
                            val allowSame = isDirectOfficialPricingOrLimits(preferred)
                            if (!tryAdd(preferred, allowSame)) tryAdd(preferred, true)
                        }
                    }
                }
            }
            for (c in eligible) {
                if (picked.size >= maxPages) break
                tryAdd(c, false)
            }
            if (picked.size < maxPages) {
                for (c in eligible) {
                    if (picked.size >= maxPages) break
                    tryAdd(c, true)
                }
            }
            return picked
        }

        fun selectBackfillTargets(
            candidates: List<DiscoveryCandidate>,
            failedTargets: List<DiscoveryCandidate>,
            attemptedKeys: Set<String>,
            entities: List<String>,
            domainContext: String = "",
            maxPerEntity: Int = 2,
            maxTotal: Int = failedTargets.size,
        ): List<DiscoveryCandidate> {
            if (failedTargets.isEmpty() || candidates.isEmpty()) return emptyList()
            val neededByEntity = linkedMapOf<String, Int>()
            for (ft in failedTargets) {
                val matched = if (entities.isNotEmpty()) {
                    WebDiscoveryClient.matchEntities(ft.title, ft.url, ft.domain, ft.snippet, entities, domainContext)
                } else emptyList()
                val key = matched.firstOrNull() ?: "__general__"
                neededByEntity[key] = minOf(maxPerEntity, (neededByEntity[key] ?: 0) + 1)
            }

            val picked = mutableListOf<DiscoveryCandidate>()
            val pickedKeys = mutableSetOf<String>()
            for ((ent, need) in neededByEntity) {
                if (picked.size >= maxTotal) break
                var filled = 0
                val matching = if (ent == "__general__") candidates else candidates.filter {
                    WebDiscoveryClient.matchEntities(it.title, it.url, it.domain, it.snippet, listOf(ent), domainContext).isNotEmpty()
                }
                val ordered = matching.sortedWith(
                    compareByDescending<DiscoveryCandidate> {
                        when {
                            isDirectOfficialPricingOrLimits(it) -> 2
                            it.isOfficial -> 1
                            else -> 0
                        }
                    }.thenByDescending { it.score },
                )
                for (c in ordered) {
                    if (filled >= need || picked.size >= maxTotal) break
                    val key = SafeUrlUtils.normalizeCanonicalUrl(c.url)
                    if (key in attemptedKeys || key in pickedKeys || BINARY_EXT_RE.containsMatchIn(c.url)) continue
                    pickedKeys.add(key)
                    picked.add(c)
                    filled++
                }
            }
            return picked
        }

        fun extractCompactFactPreview(passagesText: String, maxChars: Int = 380): FactPreview {
            val clean = passagesText.trim()
            if (clean.isEmpty()) return FactPreview("")
            val lines = clean.split('\n').map { it.trim() }.filter { it.isNotEmpty() && it != "[...]" }
            val hasTable = lines.any { isTableLine(it) }
            val hasFree = Regex("\\b(free tier|free plan|no cost|\\\$0|€0|0/mo|free forever|hobby)\\b|مجاني|مجانية", RegexOption.IGNORE_CASE).containsMatchIn(clean)
            val hasPaid = Regex("\\b(pro|paid|starter|developer|team|business|scale|enterprise|plus|premium|standard)\\b|مدفوع|احترافي", RegexOption.IGNORE_CASE).containsMatchIn(clean)
            val hasOverage = Regex("\\b(overage|add[- ]?on|additional|beyond|exceed|extra|usage[- ]based|pay[- ]as[- ]you[- ]go)\\b|إضافي|تجاوز", RegexOption.IGNORE_CASE).containsMatchIn(clean)
            val hasBaseFee = Regex("\\b(base fee|monthly fee|per month|/mo\\b|/month|annual|per year|/yr\\b|subscription|starting at)\\b|شهري|اشتراك|سنوي", RegexOption.IGNORE_CASE).containsMatchIn(clean)
            val metrics = UNIT_METRIC_RE.findAll(clean).map { it.value.replace(Regex("\\s+"), " ").trim() }.distinct().take(10).toList()
            val dates = Regex("\\b(?:2024|2025|2026|2027)(?:-\\d{2}-\\d{2})?\\b").findAll(clean).map { it.value }.distinct().take(5).toList()

            val rankedLines = lines.map { line ->
                val s = UNIT_METRIC_RE.findAll(line).count() +
                    (if (isTableLine(line)) 2 else 0) +
                    (if (SECONDARY_TIER_RE.containsMatchIn(line)) 1 else 0)
                line to s
            }.filter { it.second > 0 }.sortedByDescending { it.second }

            val picked = mutableListOf<String>()
            var used = 0
            for ((line, _) in rankedLines) {
                val trunc = if (line.length > 130) line.take(130).trimEnd() + "…" else line
                if (used + trunc.length + 3 > maxChars && picked.isNotEmpty()) break
                picked.add(trunc)
                used += trunc.length + 3
                if (used >= maxChars) break
            }
            val preview = if (picked.isNotEmpty()) picked.joinToString(" | ").take(maxChars) else clean.take(maxChars)
            return FactPreview(preview, hasTable, hasFree, hasPaid, hasOverage, hasBaseFee, metrics, dates)
        }
    }
}
