package app.yfactory.nativeapp.data.ysearch

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.job
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.ByteArrayOutputStream
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * 100% Zero-Key Android OkHttp Web Discovery Client (zero CORS restrictions!).
 * Queries free public engines in parallel (Semaphore concurrency = 3):
 *   - DuckDuckGo HTML with automatic Lite fallback
 *   - Bing Search RSS
 *   - Google News RSS (freshness / comparison / deep)
 *   - Wikipedia OpenSearch + REST summary (AR/EN, serialized >=500ms spacing, max 2 in Deep)
 *   - HackerNews Algolia API (traps / limits / pricing / deep)
 *   - GitHub Search API (intent-gated for code)
 *   - arXiv Atom API (intent-gated for academic)
 *
 * Strictly general-purpose: ZERO hardcoded brands, databases, or vendor URL lists.
 */
class WebDiscoveryClient(private val baseHttpClient: OkHttpClient) {

    private val json = Json { ignoreUnknownKeys = true }
    private val wikiMutex = Mutex()
    private var wikiLastCallEndAt = 0L

    private fun clientWithTimeout(timeoutMs: Long): OkHttpClient =
        baseHttpClient.newBuilder()
            .connectTimeout(timeoutMs.coerceAtLeast(3_000L), TimeUnit.MILLISECONDS)
            .readTimeout(timeoutMs.coerceAtLeast(3_000L), TimeUnit.MILLISECONDS)
            .callTimeout(timeoutMs.coerceAtLeast(3_000L), TimeUnit.MILLISECONDS)
            .followRedirects(true)
            .build()

    data class HttpTextResponse(
        val ok: Boolean,
        val status: Int,
        val url: String,
        val text: String,
        val contentType: String,
    )

    suspend fun httpGetText(
        url: String,
        headers: Map<String, String> = emptyMap(),
        timeoutMs: Long = SEARCH_TIMEOUT_MS,
        maxBytes: Int = DEFAULT_MAX_BYTES,
    ): HttpTextResponse = withContext(Dispatchers.IO) {
        val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(url)
            ?: return@withContext HttpTextResponse(false, 400, url, "", "")

        val reqBuilder = Request.Builder()
            .url(safeUrl)
            .get()
            .header("User-Agent", headers["User-Agent"] ?: MOBILE_USER_AGENT)
        headers.forEach { (k, v) ->
            if (!k.equals("User-Agent", ignoreCase = true)) {
                reqBuilder.header(k, v)
            }
        }

        val call = clientWithTimeout(timeoutMs).newCall(reqBuilder.build())
        val handle = currentCoroutineContext().job.invokeOnCompletion { call.cancel() }
        try {
            call.execute().use { response ->
                val contentType = response.header("Content-Type").orEmpty()
                val bodyStream = response.body?.byteStream()
                val text = if (bodyStream != null) {
                    val out = ByteArrayOutputStream()
                    val buf = ByteArray(8192)
                    var total = 0
                    while (total < maxBytes) {
                        val read = bodyStream.read(buf, 0, minOf(buf.size, maxBytes - total))
                        if (read <= 0) break
                        out.write(buf, 0, read)
                        total += read
                    }
                    out.toString(Charsets.UTF_8.name())
                } else ""
                HttpTextResponse(
                    ok = response.isSuccessful,
                    status = response.code,
                    url = response.request.url.toString(),
                    text = text,
                    contentType = contentType,
                )
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Throwable) {
            HttpTextResponse(false, 0, safeUrl, "", "")
        } finally {
            handle.dispose()
        }
    }

    suspend fun discoverSources(
        queries: List<String>,
        entities: List<String>,
        intent: QueryIntent,
        isDeep: Boolean,
        maxResults: Int,
        domainContext: String = "",
        skipWikipedia: Boolean = false,
        wikiBudget: Int = if (isDeep) 2 else 1,
        enabledSources: Set<String> = setOf("duckduckgo", "wikipedia", "github", "arxiv"),
        onQueryComplete: (asyncLabel: String, count: Int) -> Unit = { _, _ -> },
    ): Triple<List<DiscoveryCandidate>, List<DiscoveryDiagnostic>, Int> = coroutineScope {
        val cleanQueries = queries.map { it.trim() }.filter { it.isNotEmpty() }
        if (cleanQueries.isEmpty()) {
            return@coroutineScope Triple(emptyList(), emptyList(), 0)
        }

        val perQueryLimit = if (isDeep) 10 else maxResults.coerceIn(4, 8)
        val primaryQuery = cleanQueries.first()
        var wikiUsed = 0

        data class SearchTask(
            val source: String,
            val query: String,
            val run: suspend () -> List<DiscoveryCandidate>,
        )

        val tasks = mutableListOf<SearchTask>()

        // 1. DuckDuckGo HTML (+ automatic Lite fallback) across ALL planned queries
        if ("duckduckgo" in enabledSources) {
            for (q in cleanQueries) {
                tasks.add(SearchTask("duckduckgo", q) { searchDuckDuckGo(q, perQueryLimit) })
            }
        }

        // 2. Zero-CAPTCHA Bing Search RSS across planned queries
        val bingQueries = if (isDeep) cleanQueries else cleanQueries.take(2)
        for (q in bingQueries) {
            tasks.add(SearchTask("bing_rss", q) { searchBingRss(q, perQueryLimit) })
        }

        // 3. Google News RSS for freshness, comparison, or deep mode
        if (isDeep || intent.freshness || intent.comparison) {
            val year = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR)
            val newsQueries = if (isDeep && entities.size >= 2) {
                listOfNotNull(
                    "${entities.take(2).joinToString(" ")} ${year - 1} $year",
                    if (entities.size >= 4) "${entities.subList(2, 4).joinToString(" ")} ${year - 1} $year" else null,
                )
            } else {
                listOf(primaryQuery)
            }
            for (nq in newsQueries) {
                tasks.add(SearchTask("google_news_rss", nq) { searchGoogleNewsRss(nq, if (isDeep) 8 else 4) })
            }
        }

        // 4. Wikipedia API (AR/EN, serialized >=500ms spacing, strictly capped)
        if ("wikipedia" in enabledSources && !skipWikipedia && wikiBudget > 0) {
            val wikiTargets = if (isDeep && entities.isNotEmpty()) {
                entities.take(minOf(2, wikiBudget))
            } else {
                listOf(primaryQuery)
            }
            for (wt in wikiTargets) {
                wikiUsed++
                tasks.add(SearchTask("wikipedia", wt) { searchWikipedia(wt, 2) })
            }
        }

        // 5. HackerNews Algolia API (developer / user reality checks)
        if (isDeep || intent.traps || intent.limits || intent.pricing) {
            val hnQuery = if (entities.size >= 2) {
                "${entities[0]} ${entities[1]}"
            } else primaryQuery
            tasks.add(SearchTask("hackernews", hnQuery) { searchHackerNews(hnQuery, if (isDeep) 6 else 3) })
            if (isDeep && entities.size >= 3) {
                val hnQ2 = entities.subList(2, minOf(4, entities.size)).joinToString(" ")
                tasks.add(SearchTask("hackernews", hnQ2) { searchHackerNews(hnQ2, 5) })
            }
        }

        // 6. Intent-gated GitHub repos search
        if ("github" in enabledSources && intent.code) {
            val ghQ = if (entities.size >= 2) entities[0] else primaryQuery
            tasks.add(SearchTask("github", ghQ) { searchGitHubRepos(ghQ, 4) })
        }

        // 7. Intent-gated arXiv papers search
        if ("arxiv" in enabledSources && intent.academic) {
            tasks.add(SearchTask("arxiv", primaryQuery) { searchArxiv(primaryQuery, 4) })
        }

        val semaphore = Semaphore(DISCOVERY_CONCURRENCY)
        val resultsAndDiags = tasks.mapIndexed { idx, task ->
            async(Dispatchers.IO) {
                if (idx >= DISCOVERY_CONCURRENCY) {
                    delay(((idx / DISCOVERY_CONCURRENCY) * 180L).coerceAtMost(900L))
                }
                semaphore.withPermit {
                    val t0 = System.currentTimeMillis()
                    try {
                        val items = task.run()
                        onQueryComplete(task.source, items.size)
                        items to DiscoveryDiagnostic(
                            source = task.source,
                            ok = true,
                            count = items.size,
                            latencyMs = System.currentTimeMillis() - t0,
                        )
                    } catch (ce: CancellationException) {
                        throw ce
                    } catch (t: Throwable) {
                        val silent = task.source == "wikipedia"
                        emptyList<DiscoveryCandidate>() to DiscoveryDiagnostic(
                            source = task.source,
                            ok = false,
                            count = 0,
                            latencyMs = System.currentTimeMillis() - t0,
                            error = t.message,
                            silent = silent,
                        )
                    }
                }
            }
        }.awaitAll()

        val allItems = resultsAndDiags.flatMap { it.first }
        val diagnostics = resultsAndDiags.map { it.second }
        val ranked = rankAndDiversifyCandidates(
            rawCandidates = allItems,
            entities = entities,
            intent = intent,
            maxResults = maxResults,
            maxPerDomain = if (isDeep) 3 else 2,
            dropZeroRelevanceWhenEntitiesPresent = isDeep,
            domainContext = domainContext,
        )
        Triple(ranked, diagnostics, wikiUsed)
    }

    private suspend fun searchDuckDuckGo(query: String, maxResults: Int): List<DiscoveryCandidate> {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val langHeader = if (ARABIC_RE.containsMatchIn(query)) "ar,en;q=0.8" else "en-US,en;q=0.9"
        val htmlRes = httpGetText(
            url = "https://html.duckduckgo.com/html/?q=$encoded",
            headers = mapOf(
                "Accept" to "text/html,application/xhtml+xml",
                "Accept-Language" to langHeader,
            ),
        )
        if (htmlRes.ok && htmlRes.text.isNotBlank()) {
            val parsed = parseDuckDuckGoHtml(htmlRes.text, maxResults)
            if (parsed.isNotEmpty()) return parsed
        }
        val liteRes = httpGetText(
            url = "https://lite.duckduckgo.com/lite/?q=$encoded",
            headers = mapOf(
                "Accept" to "text/html,application/xhtml+xml",
                "Accept-Language" to langHeader,
            ),
        )
        if (!liteRes.ok) return emptyList()
        return parseDuckDuckGoLite(liteRes.text, maxResults)
    }

    private suspend fun searchBingRss(query: String, maxResults: Int): List<DiscoveryCandidate> {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val langHeader = if (ARABIC_RE.containsMatchIn(query)) "ar,en;q=0.8" else "en-US,en;q=0.9"
        val res = httpGetText(
            url = "https://www.bing.com/search?format=rss&q=$encoded",
            headers = mapOf(
                "Accept" to "application/rss+xml, application/xml, text/xml, */*;q=0.8",
                "Accept-Language" to langHeader,
            ),
        )
        if (!res.ok) return emptyList()
        return parseBingRss(res.text, maxResults)
    }

    private suspend fun searchGoogleNewsRss(query: String, maxResults: Int): List<DiscoveryCandidate> {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val res = httpGetText(
            url = "https://news.google.com/rss/search?q=$encoded&hl=en-US&gl=US&ceid=US:en",
            headers = mapOf("Accept" to "application/rss+xml, application/xml, text/xml, */*;q=0.8"),
        )
        if (!res.ok) return emptyList()
        return parseGoogleNewsRss(res.text, maxResults)
    }

    private suspend fun searchWikipedia(query: String, maxResults: Int): List<DiscoveryCandidate> {
        val lang = if (ARABIC_RE.containsMatchIn(query)) "ar" else "en"
        val baseHost = "https://$lang.wikipedia.org"
        val limit = maxResults.coerceIn(1, 5)
        val encoded = URLEncoder.encode(query, "UTF-8")
        val headers = mapOf(
            "Accept" to "application/json",
            "User-Agent" to WIKIPEDIA_USER_AGENT,
            "Api-User-Agent" to WIKIPEDIA_USER_AGENT,
        )

        val res = wikiMutex.withLock {
            val wait = 500L - (System.currentTimeMillis() - wikiLastCallEndAt)
            if (wait > 0) delay(wait)
            try {
                httpGetText(
                    "$baseHost/w/api.php?action=opensearch&search=$encoded&limit=$limit&namespace=0&format=json",
                    headers = headers,
                    timeoutMs = 7_000L,
                )
            } finally {
                wikiLastCallEndAt = System.currentTimeMillis()
            }
        }
        if (!res.ok || res.text.isBlank()) return emptyList()

        return runCatching {
            val arr = json.parseToJsonElement(res.text) as? JsonArray ?: return@runCatching emptyList()
            if (arr.size < 4) return@runCatching emptyList()
            val titles = arr[1].jsonArray
            val descs = arr[2].jsonArray
            val urls = arr[3].jsonArray
            val out = mutableListOf<DiscoveryCandidate>()
            for (i in 0 until minOf(titles.size, urls.size, limit)) {
                val title = titles[i].jsonPrimitive.contentOrNull?.trim().orEmpty()
                val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(urls[i].jsonPrimitive.contentOrNull)
                if (title.isEmpty() || safeUrl == null) continue
                val desc = descs.getOrNull(i)?.jsonPrimitive?.contentOrNull.orEmpty()
                out.add(
                    DiscoveryCandidate(
                        title = title,
                        url = safeUrl,
                        domain = "$lang.wikipedia.org",
                        snippet = SafeUrlUtils.cleanSnippet(desc),
                        source = "wikipedia",
                        score = 0.90 - i * 0.04,
                    ),
                )
            }
            out
        }.getOrDefault(emptyList())
    }

    private suspend fun searchHackerNews(query: String, maxResults: Int): List<DiscoveryCandidate> {
        val limit = maxResults.coerceIn(1, 6)
        val encoded = URLEncoder.encode(query, "UTF-8")
        val res = httpGetText(
            "https://hn.algolia.com/api/v1/search?query=$encoded&tags=story&hitsPerPage=$limit",
            headers = mapOf("Accept" to "application/json"),
        )
        if (!res.ok || res.text.isBlank()) return emptyList()

        return runCatching {
            val root = json.parseToJsonElement(res.text).jsonObject
            val hits = root["hits"]?.jsonArray ?: return@runCatching emptyList()
            hits.mapIndexedNotNull { idx, el ->
                val obj = el as? JsonObject ?: return@mapIndexedNotNull null
                val objectId = obj["objectID"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val fallback = if (objectId.isNotEmpty()) "https://news.ycombinator.com/item?id=$objectId" else ""
                val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(
                    obj["url"]?.jsonPrimitive?.contentOrNull ?: fallback,
                ) ?: return@mapIndexedNotNull null
                val title = obj["title"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                if (title.isEmpty()) return@mapIndexedNotNull null
                val pts = obj["points"]?.jsonPrimitive?.intOrNull ?: 0
                val comments = obj["num_comments"]?.jsonPrimitive?.intOrNull ?: 0
                val storyText = obj["story_text"]?.jsonPrimitive?.contentOrNull?.let { SafeUrlUtils.stripInlineTags(it) }.orEmpty()
                val meta = buildList {
                    if (pts > 0) add("$pts pts")
                    if (comments > 0) add("$comments comments")
                }.joinToString(", ")
                val snippet = SafeUrlUtils.cleanSnippet(
                    listOfNotNull(
                        if (meta.isNotEmpty()) "HN ($meta)" else "HN discussion",
                        storyText.ifEmpty { null },
                    ).joinToString(" — "),
                )
                val created = obj["created_at"]?.jsonPrimitive?.contentOrNull
                DiscoveryCandidate(
                    title = title,
                    url = safeUrl,
                    domain = SafeUrlUtils.extractDomain(safeUrl),
                    snippet = snippet,
                    source = "hackernews",
                    publishedAt = created,
                    publishedDate = SafeUrlUtils.normalizeShortIsoDate(created),
                    score = 0.86 - idx * 0.03,
                )
            }
        }.getOrDefault(emptyList())
    }

    private suspend fun searchGitHubRepos(query: String, maxResults: Int): List<DiscoveryCandidate> {
        val limit = maxResults.coerceIn(1, 6)
        val encoded = URLEncoder.encode(query, "UTF-8")
        val res = httpGetText(
            "https://api.github.com/search/repositories?q=$encoded&sort=stars&order=desc&per_page=$limit",
            headers = mapOf("Accept" to "application/vnd.github+json"),
        )
        if (!res.ok || res.text.isBlank()) return emptyList()

        return runCatching {
            val root = json.parseToJsonElement(res.text).jsonObject
            val items = root["items"]?.jsonArray ?: return@runCatching emptyList()
            items.mapIndexedNotNull { idx, el ->
                val obj = el as? JsonObject ?: return@mapIndexedNotNull null
                val fullName = obj["full_name"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(obj["html_url"]?.jsonPrimitive?.contentOrNull)
                    ?: return@mapIndexedNotNull null
                if (fullName.isEmpty()) return@mapIndexedNotNull null
                val lang = obj["language"]?.jsonPrimitive?.contentOrNull
                val stars = obj["stargazers_count"]?.jsonPrimitive?.intOrNull
                val desc = obj["description"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val meta = buildList {
                    if (!lang.isNullOrBlank()) add(lang)
                    if (stars != null) add("★ $stars")
                }.joinToString(" · ")
                val updated = obj["updated_at"]?.jsonPrimitive?.contentOrNull
                DiscoveryCandidate(
                    title = fullName,
                    url = safeUrl,
                    domain = "github.com",
                    snippet = SafeUrlUtils.cleanSnippet(
                        listOfNotNull(meta.ifEmpty { null }, desc.ifEmpty { null }).joinToString(" — "),
                    ),
                    source = "github",
                    publishedAt = updated,
                    updatedDate = SafeUrlUtils.normalizeShortIsoDate(updated),
                    score = 0.88 - idx * 0.04,
                )
            }
        }.getOrDefault(emptyList())
    }

    private suspend fun searchArxiv(query: String, maxResults: Int): List<DiscoveryCandidate> {
        val limit = maxResults.coerceIn(1, 6)
        val encoded = URLEncoder.encode(query, "UTF-8")
        val res = httpGetText(
            "https://export.arxiv.org/api/query?search_query=all:$encoded&start=0&max_results=$limit&sortBy=relevance&sortOrder=descending",
            headers = mapOf("Accept" to "application/atom+xml,application/xml,text/xml"),
        )
        if (!res.ok || res.text.isBlank()) return emptyList()
        val entryRe = Regex("<entry>([\\s\\S]*?)</entry>", RegexOption.IGNORE_CASE)
        val out = mutableListOf<DiscoveryCandidate>()
        entryRe.findAll(res.text).take(limit).forEachIndexed { idx, match ->
            val body = match.groupValues[1]
            val idRaw = extractXmlTag(body, "id").replace(Regex("^http://", RegexOption.IGNORE_CASE), "https://")
            val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(idRaw) ?: return@forEachIndexed
            val title = SafeUrlUtils.stripInlineTags(extractXmlTag(body, "title"))
            if (title.isEmpty()) return@forEachIndexed
            val summary = SafeUrlUtils.cleanSnippet(SafeUrlUtils.stripInlineTags(extractXmlTag(body, "summary")))
            val published = extractXmlTag(body, "published").ifEmpty { null }
            out.add(
                DiscoveryCandidate(
                    title = title,
                    url = safeUrl,
                    domain = "arxiv.org",
                    snippet = summary,
                    source = "arxiv",
                    publishedAt = published,
                    publishedDate = SafeUrlUtils.normalizeShortIsoDate(published),
                    score = 0.85 - idx * 0.03,
                ),
            )
        }
        return out
    }

    companion object {
        const val SEARCH_TIMEOUT_MS = 10_000L
        const val DEFAULT_MAX_BYTES = 1_200_000
        const val DISCOVERY_CONCURRENCY = 3
        const val MOBILE_USER_AGENT =
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
        const val WIKIPEDIA_USER_AGENT =
            "YFactoryResearch/1.0 (https://yfactory.app; android-research-client)"

        private val ARABIC_RE = Regex("[\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF]")
        private val FRESH_YEAR_RE = Regex("\\b(2025|2026|2027)\\b")
        private val OLD_YEAR_RE = Regex("\\b(2016|2017|2018|2019|2020|2021)\\b")
        private val OFFICIAL_SUBDOMAIN_RE = Regex("^(docs|developers|developer|api|support|help|learn|status|blog|changelog)\\.", RegexOption.IGNORE_CASE)
        private val OFFICIAL_PATH_RE = Regex("/(docs|documentation|pricing|price|plans|limits|quotas|rate-?limits|changelog|release-?notes|releases|blog|guides|reference|specs|faq|billing)(/|\\?|#|$)", RegexOption.IGNORE_CASE)
        private val LOW_QUALITY_DOMAIN_RE = Regex("(^|\\.)(pinterest\\.|facebook\\.com|instagram\\.com|tiktok\\.com|twitter\\.com|x\\.com|linkedin\\.com/login|quora\\.com|brainly\\.|chegg\\.com|answers\\.com|ehow\\.com|wikihow\\.com|softonic\\.|apkpure\\.|uptodown\\.)", RegexOption.IGNORE_CASE)
        private val SEO_FARM_DOMAIN_RE = Regex("(^|\\.)(w3schools\\.com|tutorialspoint\\.com|javatpoint\\.com|programiz\\.com|geeksforgeeks\\.org|simplilearn\\.com|educba\\.com|interviewbit\\.com|guru99\\.com|makeuseof\\.com|howtogeek\\.com)$", RegexOption.IGNORE_CASE)
        private val TECH_DOMAIN_RE = Regex("\\b(database|db|sql|postgres|sqlite|libsql|serverless|cloud|api|sdk|hosting|deploy|llm|ai|model|framework|runtime|developer|saas|infra|infrastructure|backend|platform|compute|storage|cdn|edge|vector|auth|billing|tokens?|software|app)\\b", RegexOption.IGNORE_CASE)
        private val RETAIL_NOISE_RE = Regex("\\b(sneakers?|shoes?|footwear|apparel|clothing|hoodie|t-?shirt|jacket|jeans|boots|sandals|dress|jewelry|necklace|earrings?|boutique|add to cart|free shipping|size chart|checkout|myshopify|menswear|womenswear|streetwear|fashion|cosmetics?|lipstick|perfume|tattoo|signage|neon sign|led sign|cocktail|nightclub|casino|aquarium)\\b", RegexOption.IGNORE_CASE)
        private val RETAIL_DOMAIN_RE = Regex("(shopify|etsy|ebay|poshmark|depop|stockx|goat\\.com|grailed|farfetch|ssense|zalando|asos|nike|adidas|footlocker|shoes|apparel|fashion|sneaker|boutique|clothing)", RegexOption.IGNORE_CASE)
        private val GENERIC_ENTITY_QUALIFIERS = setOf("serverless", "cloud", "database", "db", "platform", "api", "service", "inc", "ai", "app", "hq")

        fun decodeDuckDuckGoUrl(rawHref: String): String? {
            val trimmed = SafeUrlUtils.decodeHtmlEntities(rawHref).trim()
            if (trimmed.isEmpty()) return null
            val absolute = when {
                trimmed.startsWith("//") -> "https:$trimmed"
                trimmed.startsWith("/") -> "https://html.duckduckgo.com$trimmed"
                else -> trimmed
            }
            return runCatching {
                val uri = URI(absolute)
                val query = uri.rawQuery.orEmpty()
                val uddgParam = query.split('&')
                    .firstOrNull { it.startsWith("uddg=") }
                    ?.removePrefix("uddg=")
                if (!uddgParam.isNullOrEmpty()) {
                    val decoded = runCatching { URLDecoder.decode(uddgParam, "UTF-8") }.getOrDefault(uddgParam)
                    return@runCatching SafeUrlUtils.sanitizePublicSearchUrl(decoded)
                }
                if (uri.host?.contains("duckduckgo.com", ignoreCase = true) == true) return@runCatching null
                SafeUrlUtils.sanitizePublicSearchUrl(absolute)
            }.getOrNull()
        }

        fun parseDuckDuckGoHtml(html: String, maxResults: Int): List<DiscoveryCandidate> {
            if (html.isEmpty()) return emptyList()
            val linkRe = Regex(
                "<a[^>]*class=[\"'][^\"']*result__a[^\"']*[\"'][^>]*href=[\"']([^\"']+)[\"'][^>]*>([\\s\\S]*?)</a>",
                RegexOption.IGNORE_CASE,
            )
            val snipRe = Regex(
                "<(?:a|div|span)[^>]*class=[\"'][^\"']*result__snippet[^\"']*[\"'][^>]*>([\\s\\S]*?)</(?:a|div|span)>",
                RegexOption.IGNORE_CASE,
            )
            val matches = linkRe.findAll(html).take(maxResults * 2).toList()
            val out = mutableListOf<DiscoveryCandidate>()
            for (i in matches.indices) {
                if (out.size >= maxResults) break
                val cur = matches[i]
                val cleanUrl = decodeDuckDuckGoUrl(cur.groupValues[1]) ?: continue
                val title = SafeUrlUtils.stripInlineTags(cur.groupValues[2])
                if (title.isEmpty()) continue
                val endIdx = matches.getOrNull(i + 1)?.range?.first ?: minOf(html.length, cur.range.first + 2400)
                val chunk = html.substring(cur.range.first, endIdx.coerceAtLeast(cur.range.first))
                val snippet = snipRe.find(chunk)?.let { SafeUrlUtils.cleanSnippet(SafeUrlUtils.stripInlineTags(it.groupValues[1])) }.orEmpty()
                out.add(
                    DiscoveryCandidate(
                        title = title,
                        url = cleanUrl,
                        domain = SafeUrlUtils.extractDomain(cleanUrl),
                        snippet = snippet,
                        source = "duckduckgo",
                        score = 1.0 - out.size * 0.03,
                    ),
                )
            }
            return out
        }

        fun parseDuckDuckGoLite(html: String, maxResults: Int): List<DiscoveryCandidate> {
            if (html.isEmpty()) return emptyList()
            val linkRe = Regex(
                "<a[^>]*class=[\"'][^\"']*result-link[^\"']*[\"'][^>]*href=[\"']([^\"']+)[\"'][^>]*>([\\s\\S]*?)</a>",
                RegexOption.IGNORE_CASE,
            )
            val snipRe = Regex(
                "<td[^>]*class=[\"'][^\"']*result-snippet[^\"']*[\"'][^>]*>([\\s\\S]*?)</td>",
                RegexOption.IGNORE_CASE,
            )
            val matches = linkRe.findAll(html).take(maxResults * 2).toList()
            val out = mutableListOf<DiscoveryCandidate>()
            for (i in matches.indices) {
                if (out.size >= maxResults) break
                val cur = matches[i]
                val cleanUrl = decodeDuckDuckGoUrl(cur.groupValues[1]) ?: continue
                val title = SafeUrlUtils.stripInlineTags(cur.groupValues[2])
                if (title.isEmpty()) continue
                val endIdx = matches.getOrNull(i + 1)?.range?.first ?: minOf(html.length, cur.range.first + 1600)
                val chunk = html.substring(cur.range.first, endIdx.coerceAtLeast(cur.range.first))
                val snippet = snipRe.find(chunk)?.let { SafeUrlUtils.cleanSnippet(SafeUrlUtils.stripInlineTags(it.groupValues[1])) }.orEmpty()
                out.add(
                    DiscoveryCandidate(
                        title = title,
                        url = cleanUrl,
                        domain = SafeUrlUtils.extractDomain(cleanUrl),
                        snippet = snippet,
                        source = "duckduckgo",
                        score = 0.96 - out.size * 0.03,
                    ),
                )
            }
            return out
        }

        fun parseBingRss(xml: String, maxResults: Int): List<DiscoveryCandidate> {
            if (xml.isEmpty()) return emptyList()
            val itemRe = Regex("<item\\b[^>]*>([\\s\\S]*?)</item>", RegexOption.IGNORE_CASE)
            val out = mutableListOf<DiscoveryCandidate>()
            itemRe.findAll(xml).forEach { match ->
                if (out.size >= maxResults) return@forEach
                val body = match.groupValues[1]
                val title = SafeUrlUtils.stripInlineTags(extractXmlTag(body, "title"))
                val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(extractXmlTag(body, "link")) ?: return@forEach
                if (title.isEmpty()) return@forEach
                val snippet = SafeUrlUtils.cleanSnippet(SafeUrlUtils.stripInlineTags(extractXmlTag(body, "description")))
                val pubDate = extractXmlTag(body, "pubDate").ifEmpty { null }
                out.add(
                    DiscoveryCandidate(
                        title = title,
                        url = safeUrl,
                        domain = SafeUrlUtils.extractDomain(safeUrl),
                        snippet = snippet,
                        source = "bing_rss",
                        publishedAt = pubDate,
                        publishedDate = SafeUrlUtils.normalizeShortIsoDate(pubDate),
                        score = 1.05 - out.size * 0.03,
                    ),
                )
            }
            return out
        }

        fun parseGoogleNewsRss(xml: String, maxResults: Int): List<DiscoveryCandidate> {
            if (xml.isEmpty()) return emptyList()
            val itemRe = Regex("<item\\b[^>]*>([\\s\\S]*?)</item>", RegexOption.IGNORE_CASE)
            val sourceRe = Regex("<source\\b[^>]*url=[\"']([^\"']+)[\"'][^>]*>([\\s\\S]*?)</source>", RegexOption.IGNORE_CASE)
            val out = mutableListOf<DiscoveryCandidate>()
            itemRe.findAll(xml).forEach { match ->
                if (out.size >= maxResults) return@forEach
                val body = match.groupValues[1]
                val title = SafeUrlUtils.stripInlineTags(extractXmlTag(body, "title"))
                val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(extractXmlTag(body, "link")) ?: return@forEach
                if (title.isEmpty()) return@forEach
                val srcMatch = sourceRe.find(body)
                val sourceDomain = srcMatch?.groupValues?.get(1)?.let { SafeUrlUtils.extractDomain(it) }.orEmpty()
                val sourceLabel = srcMatch?.groupValues?.get(2)?.let { SafeUrlUtils.stripInlineTags(unwrapCdata(it)) }.orEmpty()
                val rawSnippet = SafeUrlUtils.stripInlineTags(extractXmlTag(body, "description"))
                val snippet = SafeUrlUtils.cleanSnippet(
                    if (sourceLabel.isNotEmpty() && rawSnippet.isNotEmpty() && !rawSnippet.contains(sourceLabel)) {
                        "$sourceLabel — $rawSnippet"
                    } else rawSnippet.ifEmpty { sourceLabel },
                )
                val pubDate = extractXmlTag(body, "pubDate").ifEmpty { null }
                out.add(
                    DiscoveryCandidate(
                        title = title,
                        url = safeUrl,
                        domain = sourceDomain.ifEmpty { SafeUrlUtils.extractDomain(safeUrl) },
                        snippet = snippet,
                        source = "google_news_rss",
                        publishedAt = pubDate,
                        publishedDate = SafeUrlUtils.normalizeShortIsoDate(pubDate),
                        score = 0.96 - out.size * 0.03,
                    ),
                )
            }
            return out
        }

        private fun unwrapCdata(raw: String): String =
            raw.replace(Regex("<!\\[CDATA\\[([\\s\\S]*?)]]>"), "$1").trim()

        private fun extractXmlTag(block: String, tagName: String): String {
            val re = Regex("<$tagName(?:\\s[^>]*)?>([\\s\\S]*?)</$tagName>", RegexOption.IGNORE_CASE)
            val m = re.find(block) ?: return ""
            return SafeUrlUtils.decodeHtmlEntities(unwrapCdata(m.groupValues[1])).trim()
        }

        fun isLikelyOffTopicHomonym(
            title: String,
            url: String,
            domain: String,
            snippet: String,
            domainContext: String = "",
        ): Boolean {
            val ctx = domainContext.trim()
            val isTechContext = ctx.isNotEmpty() && TECH_DOMAIN_RE.containsMatchIn(ctx)
            val hay = "$domain $url $title $snippet".lowercase(Locale.ROOT)
            val looksRetail = RETAIL_DOMAIN_RE.containsMatchIn(domain.lowercase(Locale.ROOT)) ||
                RETAIL_DOMAIN_RE.containsMatchIn(url.lowercase(Locale.ROOT)) ||
                RETAIL_NOISE_RE.containsMatchIn(hay)
            if (!looksRetail) return false
            if (ctx.isNotEmpty() && RETAIL_NOISE_RE.containsMatchIn(ctx)) return false
            if (isTechContext) return true
            return !TECH_DOMAIN_RE.containsMatchIn(hay)
        }

        private fun hasWordBoundary(haystack: String, token: String): Boolean {
            val clean = token.trim().lowercase(Locale.ROOT)
            if (clean.length < 2) return false
            val escaped = Regex.escape(clean)
            return Regex("(?:^|[^\\p{L}\\p{N}])$escaped(?:\$|[^\\p{L}\\p{N}])", RegexOption.IGNORE_CASE)
                .containsMatchIn(haystack)
        }

        fun matchEntities(
            title: String,
            url: String,
            domain: String,
            snippet: String,
            entities: List<String>,
            domainContext: String = "",
        ): List<String> {
            if (entities.isEmpty()) return emptyList()
            if (isLikelyOffTopicHomonym(title, url, domain, snippet, domainContext)) return emptyList()

            val hay = "$domain $url $title $snippet".lowercase(Locale.ROOT)
            val domainLower = domain.lowercase(Locale.ROOT)
            val matched = mutableListOf<String>()

            for (entity in entities) {
                val clean = entity.trim().lowercase(Locale.ROOT)
                if (clean.isEmpty()) continue
                if (hay.contains(clean)) {
                    matched.add(entity)
                    continue
                }
                if (clean.contains('.')) {
                    val root = clean.substringBefore('.')
                    if (root.length >= 2 && hasWordBoundary(hay, root)) {
                        matched.add(entity)
                        continue
                    }
                }
                val tokens = clean.split(Regex("[^\\p{L}\\p{N}]+")).filter { it.isNotEmpty() }
                if (tokens.size >= 2) {
                    val brand = tokens[0]
                    val specifics = tokens.drop(1).filter { it !in GENERIC_ENTITY_QUALIFIERS }
                    if (brand.length >= 3 && hasWordBoundary(domainLower, brand)) {
                        matched.add(entity)
                        continue
                    }
                    if (brand.length >= 3 && hasWordBoundary(hay, brand) &&
                        (specifics.isEmpty() || specifics.any { hasWordBoundary(hay, it) })
                    ) {
                        matched.add(entity)
                        continue
                    }
                } else if (hasWordBoundary(hay, clean)) {
                    matched.add(entity)
                }
            }
            return matched
        }

        /** 100% dynamic official-source classifier using extracted entity slugs and generic doc paths. */
        fun isOfficialSourceUrl(rawUrl: String, domain: String, entities: List<String> = emptyList()): Boolean {
            val host = domain.ifBlank { SafeUrlUtils.extractDomain(rawUrl) }.lowercase(Locale.ROOT)
            if (host.isEmpty()) return false
            if (host.endsWith(".gov") || host.endsWith(".edu")) return true
            if (RETAIL_DOMAIN_RE.containsMatchIn(host)) return false

            val path = runCatching { URI(rawUrl).path.orEmpty().lowercase(Locale.ROOT) }
                .getOrDefault(rawUrl.lowercase(Locale.ROOT))
            val hostCompact = host.replace(Regex("[^a-z0-9]"), "")

            for (ent in entities) {
                val slug = ent.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]"), "")
                val brandSlug = ent.lowercase(Locale.ROOT).split(Regex("[^a-z0-9]+")).firstOrNull().orEmpty()
                val checks = listOfNotNull(slug.takeIf { it.length >= 3 }, brandSlug.takeIf { it.length >= 3 && it != slug })
                for (s in checks) {
                    if (hostCompact.contains(s)) {
                        if (OFFICIAL_SUBDOMAIN_RE.containsMatchIn(host) || OFFICIAL_PATH_RE.containsMatchIn(path)) {
                            return true
                        }
                        val labels = host.split('.').filter { it.isNotEmpty() }
                        val primaryLabel = if (labels.size >= 2) labels[labels.size - 2] else labels.firstOrNull().orEmpty()
                        if (primaryLabel.replace(Regex("[^a-z0-9]"), "") == s) return true
                    }
                }
            }
            return OFFICIAL_SUBDOMAIN_RE.containsMatchIn(host) && OFFICIAL_PATH_RE.containsMatchIn(path)
        }

        fun scoreCandidateAuthority(
            candidate: DiscoveryCandidate,
            entities: List<String>,
            intent: QueryIntent,
            domainContext: String,
        ): Double {
            var score = candidate.score
            val domain = candidate.domain.ifBlank { SafeUrlUtils.extractDomain(candidate.url) }.lowercase(Locale.ROOT)
            val urlLower = candidate.url.lowercase(Locale.ROOT)
            val path = runCatching { URI(candidate.url).path.orEmpty().lowercase(Locale.ROOT) }.getOrDefault(urlLower)
            val text = "${candidate.title} ${candidate.snippet} ${candidate.publishedAt.orEmpty()}"

            if (isLikelyOffTopicHomonym(candidate.title, candidate.url, domain, candidate.snippet, domainContext)) {
                return score - 2.0
            }

            if (OFFICIAL_SUBDOMAIN_RE.containsMatchIn(domain)) score += 0.34
            if (OFFICIAL_PATH_RE.containsMatchIn(path)) score += 0.24
            if (domain == "github.com" || domain.endsWith(".github.com")) score += 0.22
            if (domain == "arxiv.org" || domain.endsWith(".arxiv.org")) score += 0.24
            if (domain.endsWith(".gov") || domain.endsWith(".edu")) score += 0.28
            if (candidate.source == "wikipedia") score += 0.05
            if (candidate.source == "hackernews") score += 0.10

            if (FRESH_YEAR_RE.containsMatchIn(urlLower) || FRESH_YEAR_RE.containsMatchIn(text)) {
                score += 0.20
            } else if (OLD_YEAR_RE.containsMatchIn(text) && !FRESH_YEAR_RE.containsMatchIn(text)) {
                score -= 0.15
            }

            val matched = matchEntities(candidate.title, candidate.url, domain, candidate.snippet, entities, domainContext)
            if (matched.isNotEmpty()) {
                score += minOf(0.28, matched.size * 0.14)
                for (ent in matched) {
                    val brandSlug = ent.lowercase(Locale.ROOT).split(Regex("[^a-z0-9]+")).firstOrNull().orEmpty()
                    if (brandSlug.length >= 3 && domain.replace(Regex("[^a-z0-9]"), "").contains(brandSlug)) {
                        score += 0.36
                        break
                    }
                }
            }

            if (Regex("\\$|€|\\bfree tier\\b|\\bper month\\b|\\bper million\\b|\\brpm\\b|\\brpd\\b|\\btpm\\b|\\b\\d+\\s*(gb|mb|ms|req|requests)\\b", RegexOption.IGNORE_CASE)
                    .containsMatchIn(candidate.snippet)
            ) {
                score += 0.12
            }

            if (LOW_QUALITY_DOMAIN_RE.containsMatchIn(urlLower)) score -= 0.65
            if (SEO_FARM_DOMAIN_RE.containsMatchIn(domain)) score -= 0.25
            if (candidate.snippet.trim().length < 28) score -= 0.12
            return score
        }

        fun rankAndDiversifyCandidates(
            rawCandidates: List<DiscoveryCandidate>,
            entities: List<String>,
            intent: QueryIntent,
            maxResults: Int,
            maxPerDomain: Int = 2,
            dropZeroRelevanceWhenEntitiesPresent: Boolean = false,
            domainContext: String = "",
        ): List<DiscoveryCandidate> {
            val singleSiteMode = entities.size == 1 && maxPerDomain > 2
            val effectivePerDomain = if (singleSiteMode) maxPerDomain else minOf(2, maxPerDomain)

            val byKey = linkedMapOf<String, DiscoveryCandidate>()
            for (item in rawCandidates) {
                val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(item.url) ?: continue
                if (item.title.isBlank()) continue
                val key = SafeUrlUtils.normalizeCanonicalUrl(safeUrl)
                val domain = item.domain.ifBlank { SafeUrlUtils.extractDomain(safeUrl) }.lowercase(Locale.ROOT)
                if (isLikelyOffTopicHomonym(item.title, safeUrl, domain, item.snippet, domainContext)) continue

                val matched = matchEntities(item.title, safeUrl, domain, item.snippet, entities, domainContext)
                val computedScore = scoreCandidateAuthority(item.copy(url = safeUrl, domain = domain), entities, intent, domainContext)
                val pubDate = item.publishedDate ?: SafeUrlUtils.normalizeShortIsoDate(item.publishedAt)
                val isOfficial = if (item.isOfficial) true else isOfficialSourceUrl(safeUrl, domain, entities)

                val existing = byKey[key]
                if (existing == null) {
                    byKey[key] = item.copy(
                        url = safeUrl,
                        domain = domain,
                        publishedDate = pubDate,
                        isOfficial = isOfficial,
                        score = computedScore,
                        matchedEntities = matched,
                    )
                } else {
                    val mergedEntities = (existing.matchedEntities + matched).distinct()
                    val bestScore = maxOf(existing.score, computedScore) + 0.08
                    byKey[key] = existing.copy(
                        title = if (item.title.length >= existing.title.length) item.title else existing.title,
                        snippet = if (item.snippet.length >= existing.snippet.length) item.snippet else existing.snippet,
                        publishedDate = pubDate ?: existing.publishedDate,
                        updatedDate = item.updatedDate ?: existing.updatedDate,
                        isOfficial = existing.isOfficial || isOfficial,
                        matchedEntities = mergedEntities,
                        score = bestScore,
                    )
                }
            }

            var pool = byKey.values.sortedByDescending { it.score }
            if (entities.isNotEmpty() && dropZeroRelevanceWhenEntitiesPresent) {
                val relevant = pool.filter { it.matchedEntities.isNotEmpty() && !LOW_QUALITY_DOMAIN_RE.containsMatchIn(it.url.lowercase(Locale.ROOT)) }
                if (relevant.size >= minOf(8, maxResults)) {
                    pool = relevant
                }
            }

            val selected = mutableListOf<DiscoveryCandidate>()
            val selectedKeys = mutableSetOf<String>()
            val domainCounts = mutableMapOf<String, Int>()

            fun tryPick(cand: DiscoveryCandidate): Boolean {
                val key = SafeUrlUtils.normalizeCanonicalUrl(cand.url)
                if (key in selectedKeys) return false
                val host = cand.domain.ifBlank { SafeUrlUtils.extractDomain(cand.url) }
                val count = domainCounts[host] ?: 0
                if (count >= effectivePerDomain) return false
                selected.add(cand)
                selectedKeys.add(key)
                domainCounts[host] = count + 1
                return true
            }

            // Strict equal round-robin per-entity quota so entities #3-#6 are NEVER starved
            if (entities.size >= 2) {
                val equalQuota = if (maxResults >= 24) maxOf(3, maxResults / entities.size) else maxOf(2, maxResults / entities.size)
                for (slot in 0 until equalQuota) {
                    for (entity in entities) {
                        if (selected.size >= maxResults) break
                        val match = pool.firstOrNull {
                            SafeUrlUtils.normalizeCanonicalUrl(it.url) !in selectedKeys &&
                                entity in it.matchedEntities &&
                                (domainCounts[it.domain] ?: 0) < effectivePerDomain
                        }
                        if (match != null) tryPick(match)
                    }
                }
            }

            for (cand in pool) {
                if (selected.size >= maxResults) break
                tryPick(cand)
            }
            return selected
        }
    }
}
