package app.yfactory.nativeapp.data.ysearch

import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.util.Calendar
import java.util.Locale

data class LlmOfficialUrl(val entity: String, val url: String)
data class LlmPlannedQuery(val entity: String, val query: String, val angle: String = "")

data class LlmResearchPlan(
    val domainContext: String,
    val entities: List<String>,
    val wave1Queries: List<LlmPlannedQuery>,
    val officialUrls: List<LlmOfficialUrl>,
    val usedLlm: Boolean,
    val basePlan: QueryPlan,
)

data class LlmEntityFactSummary(
    val entity: String,
    val candidateCount: Int,
    val deepReadCount: Int,
    val numericFigureCount: Int,
    val hasFreshDate: Boolean,
    val factPreview: FactPreview,
    val readUrls: List<String>,
    val discoveredLinks: List<String>,
)

data class LlmGapAuditResult(
    val missingFacts: List<Pair<String, String>>,
    val followUpQueries: List<Pair<String, String>>,
    val officialUrlsToRead: List<LlmOfficialUrl>,
    val usedLlm: Boolean,
)

typealias LlmJsonCaller = suspend (
    systemPrompt: String,
    userPrompt: String,
    temperature: Double,
    maxTokens: Int,
    timeoutMs: Long,
) -> String?

/**
 * 100% general-purpose Wave-0 LLM Research Planner & Wave-3 Sub-Dimension Gap Auditor.
 * Powered strictly by the user's OWN active BYOK AI provider/model.
 * ZERO hardcoded brand names or vendor URL lists — falls back cleanly to deterministic
 * regex planning if JSON parsing or the LLM call fails/times out.
 */
object LlmResearchPlanner {

    const val PLANNER_TIMEOUT_MS = 12_000L
    const val AUDITOR_TIMEOUT_MS = 10_000L
    const val PLANNER_TEMPERATURE = 0.1
    const val PLANNER_MAX_TOKENS = 700
    const val AUDITOR_MAX_TOKENS = 600

    private val THINK_BLOCK_RE = Regex("<think\\b[^>]*>[\\s\\S]*?</think>", RegexOption.IGNORE_CASE)
    private val CODE_FENCE_RE = Regex("```(?:json)?\\s*([\\s\\S]*?)```", RegexOption.IGNORE_CASE)
    private val DISALLOWED_OFFICIAL_RE = Regex(
        "(duckduckgo|bing|google)\\.com/search|news\\.google\\.com|r\\.jina\\.ai",
        RegexOption.IGNORE_CASE,
    )
    private val json = Json { ignoreUnknownKeys = true }

    private val DIMENSION_PATTERNS = listOf(
        "free tier / free plan quotas" to Regex("\\b(free tier|free plan|free quota|gratis|gratuit)\\b|مجاني|مجانية", RegexOption.IGNORE_CASE),
        "paid tier pricing & base monthly fee" to Regex("\\b(pricing|price|paid|pro plan|base fee|subscription|monthly|tarif|abonnement|payant|prix|co[uû]t)\\b|سعر|تسعير|أسعار|اسعار|مدفوع|اشتراك|شهري", RegexOption.IGNORE_CASE),
        "overage / usage-based / add-on unit rates" to Regex("\\b(overage|per\\s+million|per\\s+1m|per\\s+gb|usage[- ]based|add[- ]?on|extra|d[eé]passement)\\b|إضافي|تكلفة|مليون|تجاوز", RegexOption.IGNORE_CASE),
        "limits / quotas / throughput / storage" to Regex("\\b(limit|limits|quota|quotas|rate limit|storage|bandwidth|rows|read|write|memory|ram|cpu|max|cap|limites?|stockage)\\b|حدود|حد|تخزين|قراءة|كتابة", RegexOption.IGNORE_CASE),
        "recent changes / dates / updates" to Regex("\\b(recent|latest|update|updates|change|changes|changelog|deprecat|acquisition|2025|2026|2027|nouveau|mise\\s+[aà]\\s+jour)\\b|تحديث|تغييرات|استحواذ|مؤخراً|أحدث", RegexOption.IGNORE_CASE),
        "technical specs / architecture / performance" to Regex("\\b(spec|specs|specification|benchmark|latency|performance|architecture|features?)\\b|مواصفات|أداء|ميزات|تقني|سرعة", RegexOption.IGNORE_CASE),
        "caveats / traps / hidden costs / downsides" to Regex("\\b(trap|traps|hidden|caveat|gotcha|downside|cons|pitfall|pause|sleep|pi[eè]ge)\\b|فخ|فخاخ|مخفي|عيوب|قيود", RegexOption.IGNORE_CASE),
    )

    fun extractRequestedDimensions(query: String): List<String> =
        DIMENSION_PATTERNS.filter { it.second.containsMatchIn(query) }.map { it.first }

    fun extractJsonObject(raw: String?): JsonObject? {
        if (raw.isNullOrBlank()) return null
        var cleaned = THINK_BLOCK_RE.replace(raw, " ").trim()
        CODE_FENCE_RE.find(cleaned)?.groupValues?.get(1)?.trim()?.let {
            if (it.isNotEmpty()) cleaned = it
        }
        runCatching { json.parseToJsonElement(cleaned) as? JsonObject }.getOrNull()?.let { return it }
        val first = cleaned.indexOf('{')
        val last = cleaned.lastIndexOf('}')
        if (first >= 0 && last > first) {
            return runCatching { json.parseToJsonElement(cleaned.substring(first, last + 1)) as? JsonObject }.getOrNull()
        }
        return null
    }

    private fun JsonObject.str(key: String): String =
        (this[key] as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull?.trim().orEmpty()

    private fun sanitizeOfficialUrls(arr: JsonArray?, fallbackEntities: List<String>, maxTotal: Int = 10): List<LlmOfficialUrl> {
        if (arr == null) return emptyList()
        val seen = mutableSetOf<String>()
        val out = mutableListOf<LlmOfficialUrl>()
        for (el in arr) {
            if (out.size >= maxTotal) break
            val obj = el as? JsonObject ?: continue
            val rawUrl = obj.str("url")
            val safe = SafeUrlUtils.sanitizePublicSearchUrl(rawUrl) ?: continue
            if (DISALLOWED_OFFICIAL_RE.containsMatchIn(safe)) continue
            val key = safe.trimEnd('/').lowercase(Locale.ROOT)
            if (!seen.add(key)) continue
            val entity = obj.str("entity").ifEmpty { fallbackEntities.firstOrNull().orEmpty() }
            out.add(LlmOfficialUrl(entity.take(64), safe))
        }
        return out
    }

    private fun normalizeWave1Queries(
        arr: JsonArray?,
        entities: List<String>,
        intent: QueryIntent,
        maxPerEntity: Int,
        maxTotal: Int,
    ): List<LlmPlannedQuery> {
        val out = mutableListOf<LlmPlannedQuery>()
        val seenQ = mutableSetOf<String>()
        val countByEntity = mutableMapOf<String, Int>()
        val year = Calendar.getInstance().get(Calendar.YEAR)
        val prevYear = year - 1

        fun push(entity: String, query: String, angle: String = "") {
            val cleanQ = query.replace(Regex("\\s+"), " ").trim().take(140)
            if (cleanQ.isEmpty() || out.size >= maxTotal) return
            val qKey = cleanQ.lowercase(Locale.ROOT)
            if (qKey in seenQ) return
            val entKey = entity.trim().lowercase(Locale.ROOT)
            if (entKey.isNotEmpty()) {
                val c = countByEntity[entKey] ?: 0
                if (c >= maxPerEntity) return
                countByEntity[entKey] = c + 1
            }
            seenQ.add(qKey)
            out.add(LlmPlannedQuery(entity.trim(), cleanQ, angle.take(32)))
        }

        arr?.forEach { el ->
            val obj = el as? JsonObject ?: return@forEach
            val q = obj.str("query")
            val ent = obj.str("entity")
            val angle = obj.str("angle")
            push(ent, q, angle)
        }

        val focus = when {
            intent.pricing && intent.limits -> "official pricing free tier limits $year"
            intent.pricing -> "official pricing plans free tier $year"
            intent.limits -> "official quotas limits $year"
            else -> "official documentation specs $year"
        }
        val second = if (intent.freshness || intent.pricing) {
            "pricing changes updates $prevYear $year"
        } else "hidden limits caveats reviews $year"

        for (ent in entities) {
            val key = ent.trim().lowercase(Locale.ROOT)
            if ((countByEntity[key] ?: 0) < 1) push(ent, "$ent $focus", "primary")
            if ((countByEntity[key] ?: 0) < 2 && out.size < maxTotal) push(ent, "$ent $second", "changes")
        }
        return out
    }

    private fun buildWave0SystemPrompt(year: Int): String = """
        You are a precision web research planner for a zero-key deep research engine.
        Given a user prompt in ANY language (Arabic, French, or English), extract EVERY single product, entity, brand, or topic mentioned (up to 6 — NEVER drop items #3, #4, #5, or #6 in a numbered/bulleted list!).
        Output STRICT JSON ONLY (no prose, no markdown fences):
        {
          "domainContext": "2-5 word topic domain to disambiguate homonyms",
          "entities": ["Exact Name 1", "Exact Name 2"],
          "wave1Queries": [
            { "entity": "Exact Name 1", "query": "concise English search query targeting official info/pricing/specs/$year", "angle": "primary" },
            { "entity": "Exact Name 1", "query": "concise English query targeting recent changes/limits/caveats/${year - 1} $year", "angle": "changes" }
          ],
          "officialUrls": [
            { "entity": "Exact Name 1", "url": "https://official-domain.tld/pricing-or-docs" }
          ]
        }
        Rules:
        1. Give EVERY entity 2 distinct English queries so quotas are strictly equal.
        2. Include up to 2 canonical official https:// URLs per entity (/pricing, /limits, /docs) ONLY when you are confident of the real domain.
        3. Keep queries crisp (5-11 words), English-anchored, adding the domain noun for ambiguous single-word names.
        4. Max 6 entities, max 12 wave1Queries, max 10 officialUrls.
    """.trimIndent()

    suspend fun planResearchWithLlm(
        rawQuery: String,
        caller: LlmJsonCaller?,
        timeoutMs: Long = PLANNER_TIMEOUT_MS,
    ): LlmResearchPlan {
        val basePlan = QueryPlanner.buildDeterministicQueryPlan(rawQuery, "deep")
        val fallbackQueries = basePlan.subQueries.map { q ->
            val matched = basePlan.entities.firstOrNull { e ->
                q.contains(e.split(' ').first(), ignoreCase = true)
            }.orEmpty()
            LlmPlannedQuery(matched, q)
        }
        val fallback = LlmResearchPlan(
            domainContext = "",
            entities = basePlan.entities,
            wave1Queries = fallbackQueries,
            officialUrls = emptyList(),
            usedLlm = false,
            basePlan = basePlan,
        )

        if (caller == null || rawQuery.isBlank()) return fallback
        val year = Calendar.getInstance().get(Calendar.YEAR)
        val userPrompt = buildString {
            appendLine("Current year: $year.")
            if (basePlan.entities.isNotEmpty()) {
                appendLine("Regex hint entities (verify and add any missed!): ${basePlan.entities.joinToString(", ")}")
            }
            appendLine()
            appendLine("User research prompt:")
            append(rawQuery.trim().take(1_800))
        }

        val rawReply = try {
            caller(buildWave0SystemPrompt(year), userPrompt, PLANNER_TEMPERATURE, PLANNER_MAX_TOKENS, timeoutMs)
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Throwable) {
            return fallback
        }

        val parsed = extractJsonObject(rawReply) ?: return fallback
        val domainContext = parsed.str("domainContext").take(90)
        val llmEntities = (parsed["entities"] as? JsonArray)?.mapNotNull { el ->
            (el as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull?.replace(Regex("\\s+"), " ")?.trim()?.take(64)?.ifEmpty { null }
        }?.distinctBy { it.lowercase(Locale.ROOT) }?.take(6).orEmpty()

        val entities = if (llmEntities.isNotEmpty()) llmEntities else basePlan.entities
        val maxPerEntity = if (entities.size >= 4) 2 else 3
        val maxTotal = maxOf(8, minOf(12, maxOf(entities.size, 1) * maxPerEntity))
        val wave1 = normalizeWave1Queries(parsed["wave1Queries"] as? JsonArray, entities, basePlan.intent, maxPerEntity, maxTotal)
        if (wave1.isEmpty()) return fallback

        val officialUrls = sanitizeOfficialUrls(parsed["officialUrls"] as? JsonArray, entities, 10)
        return LlmResearchPlan(
            domainContext = domainContext,
            entities = entities,
            wave1Queries = wave1,
            officialUrls = officialUrls,
            usedLlm = true,
            basePlan = basePlan.copy(
                entities = entities,
                subQueries = wave1.map { it.query },
                plannerUsedLlm = true,
            ),
        )
    }

    private fun buildWave3SystemPrompt(): String = """
        You are a surgical Wave-3 sub-dimension research gap auditor.
        Inspect each entity's compact factInventory against requestedDimensions.
        If free-tier figures are present while paid tier fees, overage unit rates, limits, or recent dates are missing, treat those exact sub-dimensions as MISSING.
        Output STRICT JSON ONLY (no prose, no markdown fences):
        {
          "missingFacts": [{ "entity": "Name", "gap": "exact missing sub-dimension" }],
          "followUpQueries": [{ "entity": "Name", "query": "laser-focused English search query (5-10 words)" }],
          "officialUrlsToRead": [{ "entity": "Name", "url": "https://official-domain.tld/docs-or-pricing" }]
        }
        Rules:
        1. Prioritize missing concrete sub-dimensions and entities with lowest numericFigures.
        2. Emit up to 5 laser-focused English followUpQueries targeting missing numbers/tiers/dates.
        3. Emit up to 5 unread officialUrlsToRead (prefer discoveredCompanionLinks when relevant).
    """.trimIndent()

    suspend fun auditEvidenceWithLlm(
        originalQuery: String,
        domainContext: String,
        entitySummaries: List<LlmEntityFactSummary>,
        deterministicGaps: List<EvidenceGap>,
        deterministicConflicts: List<EvidenceConflict>,
        alreadyReadUrls: List<String>,
        caller: LlmJsonCaller?,
        timeoutMs: Long = AUDITOR_TIMEOUT_MS,
    ): LlmGapAuditResult {
        val empty = LlmGapAuditResult(emptyList(), emptyList(), emptyList(), false)
        if (caller == null || entitySummaries.isEmpty()) return empty

        val readSet = alreadyReadUrls.map { it.trimEnd('/').lowercase(Locale.ROOT) }.toSet()
        val dimensions = extractRequestedDimensions(originalQuery)
        val perEntityPreview = (1_400 / maxOf(1, entitySummaries.size)).coerceIn(160, 320)

        val digest = buildJsonObject {
            put("prompt", originalQuery.take(500))
            if (domainContext.isNotBlank()) put("domainContext", domainContext)
            if (dimensions.isNotEmpty()) {
                put("requestedDimensions", buildJsonArray { dimensions.forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } })
            }
            put(
                "factInventory",
                buildJsonArray {
                    entitySummaries.forEach { s ->
                        val f = s.factPreview
                        val flags = listOf(
                            "table:${if (f.hasTable) "yes" else "no"}",
                            "free:${if (f.hasFreeTierTerms) "yes" else "no"}",
                            "paid:${if (f.hasPaidOrTierTerms) "yes" else "no"}",
                            "overage:${if (f.hasOverageOrAddonTerms) "yes" else "no"}",
                            "baseFee:${if (f.hasBaseFeeOrSubscription) "yes" else "no"}",
                        ).joinToString(",")
                        add(
                            buildJsonObject {
                                put("entity", s.entity)
                                put("sources", s.candidateCount)
                                put("deepRead", s.deepReadCount)
                                put("numericFigures", s.numericFigureCount)
                                put("hasFreshDate", s.hasFreshDate)
                                put("flags", flags)
                                if (f.metricSamples.isNotEmpty()) {
                                    put("metrics", buildJsonArray { f.metricSamples.take(6).forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } })
                                }
                                if (f.preview.isNotBlank()) put("sample", f.preview.take(perEntityPreview))
                                if (s.discoveredLinks.isNotEmpty()) {
                                    put("companionLinks", buildJsonArray { s.discoveredLinks.take(2).forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } })
                                }
                            },
                        )
                    }
                },
            )
            if (deterministicGaps.isNotEmpty()) {
                put(
                    "detectedGaps",
                    buildJsonArray {
                        deterministicGaps.take(6).forEach { g ->
                            add(buildJsonObject { put("entity", g.entity); put("reason", g.reason); put("topic", g.missingTopic) })
                        }
                    },
                )
            }
            if (deterministicConflicts.isNotEmpty()) {
                put(
                    "conflicts",
                    buildJsonArray {
                        deterministicConflicts.take(4).forEach { c ->
                            add(buildJsonObject { put("entity", c.entity); put("type", c.metricType); put("summary", c.summary) })
                        }
                    },
                )
            }
            put("alreadyReadUrls", buildJsonArray { alreadyReadUrls.take(16).forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } })
        }.toString().take(3_000)

        val rawReply = try {
            caller(buildWave3SystemPrompt(), digest, PLANNER_TEMPERATURE, AUDITOR_MAX_TOKENS, timeoutMs)
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Throwable) {
            return empty
        }

        val parsed = extractJsonObject(rawReply) ?: return empty
        val missingFacts = (parsed["missingFacts"] as? JsonArray)?.take(8)?.mapNotNull { el ->
            val obj = el as? JsonObject ?: return@mapNotNull null
            val ent = obj.str("entity")
            val gap = obj.str("gap")
            if (gap.isNotEmpty()) ent to gap else null
        }.orEmpty()

        val seenQ = mutableSetOf<String>()
        val followUpQueries = (parsed["followUpQueries"] as? JsonArray)?.mapNotNull { el ->
            val obj = el as? JsonObject ?: return@mapNotNull null
            val ent = obj.str("entity")
            val q = obj.str("query").replace(Regex("\\s+"), " ").trim().take(140)
            if (q.isNotEmpty() && seenQ.add(q.lowercase(Locale.ROOT))) ent to q else null
        }?.take(5).orEmpty()

        val urls = sanitizeOfficialUrls(
            parsed["officialUrlsToRead"] as? JsonArray,
            entitySummaries.map { it.entity },
            8,
        ).filter { it.url.trimEnd('/').lowercase(Locale.ROOT) !in readSet }.take(5)

        if (followUpQueries.isEmpty() && urls.isEmpty()) return empty
        return LlmGapAuditResult(missingFacts, followUpQueries, urls, usedLlm = true)
    }
}
