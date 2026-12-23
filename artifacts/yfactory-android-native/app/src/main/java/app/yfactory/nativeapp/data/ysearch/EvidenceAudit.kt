package app.yfactory.nativeapp.data.ysearch

import java.util.Calendar
import java.util.Locale

/**
 * Deterministic Wave-3 Evidence Audit: detects missing coverage/numbers/fresh dates
 * and cross-source price/limit/deprecation contradictions across distinct domains.
 */
object EvidenceAudit {

    private val FRESH_DATE_RE = Regex("\\b(2025|2026|2027)\\b")
    private val DEPRECATION_RE = Regex(
        "\\b(deprecat\\w*|discontinu\\w*|shut\\s*down|sunset\\w*|end[- ]of[- ]life|eol|removed|pricing\\s+change|price\\s+increase|rebrand\\w*)\\b",
        RegexOption.IGNORE_CASE,
    )
    private val PRICE_VALUE_RE = Regex(
        "\\$\\s*(\\d+(?:[.,]\\d{1,4})?)(?:\\s*(?:/|per\\s+)(?:1m|m|million|mo|month|gb|req|k|token))?",
        RegexOption.IGNORE_CASE,
    )
    private val LIMIT_VALUE_RE = Regex(
        "\\b(\\d+(?:[.,]\\d+)?)\\s*(rpm|rpd|tpm|gb|mb|tb|ms|mau)\\b",
        RegexOption.IGNORE_CASE,
    )

    private data class MetricMention(val raw: String, val key: String, val num: Double, val unit: String, val excerpt: String)

    private fun extractMentions(text: String, regex: Regex, isPrice: Boolean, limit: Int = 3): List<MetricMention> {
        val out = mutableListOf<MetricMention>()
        val seen = mutableSetOf<String>()
        for (match in regex.findAll(text)) {
            if (out.size >= limit) break
            val raw = match.value.replace(Regex("\\s+"), " ").trim()
            val numStr = match.groupValues[1].replace(",", "")
            val num = numStr.toDoubleOrNull() ?: continue
            if (num <= 0.0) continue
            val unit = if (isPrice) {
                when {
                    Regex("mo|month", RegexOption.IGNORE_CASE).containsMatchIn(raw) -> "mo"
                    Regex("1m|million|/m\\b", RegexOption.IGNORE_CASE).containsMatchIn(raw) -> "1m"
                    else -> "usd"
                }
            } else {
                match.groupValues[2].lowercase(Locale.ROOT)
            }
            val key = "$num:$unit"
            if (!seen.add(key)) continue
            val start = maxOf(0, match.range.first - 45)
            val end = minOf(text.length, match.range.last + 55)
            val excerpt = text.substring(start, end).replace(Regex("\\s+"), " ").trim()
            out.add(MetricMention(raw, key, num, unit, excerpt))
        }
        return out
    }

    fun auditEvidenceDossier(
        entities: List<String>,
        candidates: List<DiscoveryCandidate>,
        pages: List<DeepReadPageResult>,
        intent: QueryIntent,
        domainContext: String = "",
        maxQueries: Int = 4,
        originalQuery: String = "",
    ): EvidenceAuditResult {
        val gaps = mutableListOf<EvidenceGap>()
        val conflicts = mutableListOf<EvidenceConflict>()
        val missingEntities = linkedSetOf<String>()
        val readKeys = pages.map { SafeUrlUtils.normalizeCanonicalUrl(it.url) }.toSet()
        val year = Calendar.getInstance().get(Calendar.YEAR)
        val prevYear = year - 1

        for (entity in entities) {
            val entityCands = candidates.filter {
                WebDiscoveryClient.matchEntities(it.title, it.url, it.domain, it.snippet, listOf(entity), domainContext).isNotEmpty()
            }
            val entityPages = pages.filter {
                WebDiscoveryClient.matchEntities(it.title, it.url, it.domain, it.evidenceText, listOf(entity), domainContext).isNotEmpty()
            }
            val hasRead = entityCands.any { SafeUrlUtils.normalizeCanonicalUrl(it.url) in readKeys } || entityPages.isNotEmpty()
            if (entityCands.size < 2 || !hasRead) {
                gaps.add(EvidenceGap(entity, "missing_coverage", if (intent.pricing) "official pricing" else "official docs"))
                missingEntities.add(entity)
            }

            val figures = entityPages.sumOf { DeepPageReader.countNumericPricingEvidence(it.evidenceText) }
            if ((intent.pricing || intent.limits) && figures < 2) {
                gaps.add(EvidenceGap(entity, "missing_numbers", if (intent.pricing) "pricing table $year" else "limits quota"))
                missingEntities.add(entity)
            }

            val hasFresh = entityPages.any {
                val dateStr = "${it.updatedDate.orEmpty()} ${it.publishedDate.orEmpty()}"
                FRESH_DATE_RE.containsMatchIn(dateStr) || FRESH_DATE_RE.containsMatchIn(it.evidenceText)
            }
            if (!hasFresh && (intent.freshness || intent.pricing || intent.limits)) {
                gaps.add(EvidenceGap(entity, "missing_fresh_date", if (intent.pricing) "pricing change $prevYear $year" else "changelog $year"))
                missingEntities.add(entity)
            }

            if (entityPages.size >= 2) {
                // Price discrepancies across distinct domains
                val priceByDomain = linkedMapOf<String, Pair<DeepReadPageResult, MetricMention>>()
                for (p in entityPages) {
                    if (p.domain in priceByDomain) continue
                    extractMentions(p.evidenceText, PRICE_VALUE_RE, isPrice = true).firstOrNull()?.let {
                        priceByDomain[p.domain] = p to it
                    }
                }
                val priceEntries = priceByDomain.values.toList()
                outerPrice@ for (i in priceEntries.indices) {
                    for (j in i + 1 until priceEntries.size) {
                        val (pA, mA) = priceEntries[i]
                        val (pB, mB) = priceEntries[j]
                        if (mA.unit == mB.unit && mA.num != mB.num) {
                            val ratio = maxOf(mA.num, mB.num) / maxOf(0.0001, minOf(mA.num, mB.num))
                            if (ratio >= 1.15) {
                                val dA = pA.updatedDate ?: pA.publishedDate
                                val dB = pB.updatedDate ?: pB.publishedDate
                                conflicts.add(
                                    EvidenceConflict(
                                        entity = entity,
                                        metricType = "price",
                                        summary = "$entity: ${mA.raw} (${pA.domain}${dA?.let { " $it" }.orEmpty()}) vs ${mB.raw} (${pB.domain}${dB?.let { " $it" }.orEmpty()})",
                                        sources = listOf(
                                            ConflictSourceRef(pA.url, pA.domain, dA, mA.raw, mA.excerpt),
                                            ConflictSourceRef(pB.url, pB.domain, dB, mB.raw, mB.excerpt),
                                        ),
                                    ),
                                )
                                break@outerPrice
                            }
                        }
                    }
                }

                // Limit discrepancies across distinct domains
                val limitClaims = entityPages.flatMap { p ->
                    extractMentions(p.evidenceText, LIMIT_VALUE_RE, isPrice = false).map { p to it }
                }
                outerLimit@ for (i in limitClaims.indices) {
                    for (j in i + 1 until limitClaims.size) {
                        val (pA, mA) = limitClaims[i]
                        val (pB, mB) = limitClaims[j]
                        if (pA.domain == pB.domain) continue
                        if (mA.unit == mB.unit && mA.num != mB.num) {
                            val ratio = maxOf(mA.num, mB.num) / maxOf(0.0001, minOf(mA.num, mB.num))
                            if (ratio >= 1.25) {
                                val dA = pA.updatedDate ?: pA.publishedDate
                                val dB = pB.updatedDate ?: pB.publishedDate
                                conflicts.add(
                                    EvidenceConflict(
                                        entity = entity,
                                        metricType = "limit",
                                        summary = "$entity: ${mA.raw} (${pA.domain}${dA?.let { " $it" }.orEmpty()}) vs ${mB.raw} (${pB.domain}${dB?.let { " $it" }.orEmpty()})",
                                        sources = listOf(
                                            ConflictSourceRef(pA.url, pA.domain, dA, mA.raw, mA.excerpt),
                                            ConflictSourceRef(pB.url, pB.domain, dB, mB.raw, mB.excerpt),
                                        ),
                                    ),
                                )
                                break@outerLimit
                            }
                        }
                    }
                }

                // Conflicting change/deprecation years
                val depYears = entityPages.filter { DEPRECATION_RE.containsMatchIn(it.evidenceText) }.mapNotNull { p ->
                    val yr = Regex("\\b(2024|2025|2026|2027)\\b").find(p.updatedDate ?: p.publishedDate ?: p.evidenceText)?.value
                    yr?.let { p to it }
                }
                val distinctYears = depYears.map { it.second }.toSet()
                if (distinctYears.size >= 2) {
                    val first = depYears.first()
                    val second = depYears.first { it.second != first.second }
                    conflicts.add(
                        EvidenceConflict(
                            entity = entity,
                            metricType = "deprecation_date",
                            summary = "$entity: ${first.second} (${first.first.domain}) vs ${second.second} (${second.first.domain})",
                            sources = listOf(
                                ConflictSourceRef(first.first.url, first.first.domain, first.first.updatedDate ?: first.second, first.second, first.first.evidenceText.take(140)),
                                ConflictSourceRef(second.first.url, second.first.domain, second.first.updatedDate ?: second.second, second.second, second.first.evidenceText.take(140)),
                            ),
                        ),
                    )
                }
            }
        }

        val queries = mutableListOf<String>()
        val seenQ = mutableSetOf<String>()
        fun pushQ(q: String) {
            val clean = q.replace(Regex("\\s+"), " ").trim()
            if (clean.isEmpty() || queries.size >= maxQueries || !seenQ.add(clean.lowercase(Locale.ROOT))) return
            queries.add(clean)
        }

        conflicts.forEach { c ->
            when (c.metricType) {
                "price" -> pushQ("${c.entity} official pricing $year")
                "limit" -> pushQ("${c.entity} official rate limits quotas $year")
                else -> pushQ("${c.entity} changelog updates $prevYear $year")
            }
        }
        gaps.forEach { g ->
            when (g.reason) {
                "missing_numbers" -> pushQ("${g.entity} official pricing $year")
                "missing_fresh_date" -> pushQ("${g.entity} updates changes $prevYear $year")
                else -> pushQ("${g.entity} ${g.missingTopic} docs")
            }
        }
        if (queries.size < 2 && originalQuery.isNotBlank()) {
            val base = originalQuery.take(80).trim()
            if (entities.isNotEmpty()) {
                pushQ("${entities[0]} official changelog updates $year")
                if (entities.size >= 2) pushQ("${entities[1]} changes $prevYear $year")
                else pushQ("$base limitations benchmarks $year")
            } else {
                pushQ("$base latest updates $year")
                pushQ("$base official specs verification $year")
            }
        }

        return EvidenceAuditResult(
            gaps = gaps,
            conflicts = conflicts,
            verificationQueries = queries.take(maxQueries),
            missingEntities = missingEntities.toList(),
        )
    }
}
