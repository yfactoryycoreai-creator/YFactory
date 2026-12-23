package app.yfactory.nativeapp.data.ysearch

import app.yfactory.nativeapp.data.model.SearchMode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.OkHttpClient
import java.util.Locale

/**
 * YSearch Deep v3 Orchestrator — 100% Zero-Key, Zero-Server, Abortable.
 *   - `SearchMode.WEB`  : Fast 2–3 query discovery + top 3–4 deep-read pages (~5–12s)
 *   - `SearchMode.DEEP` : Full 3-Wave loop (Wave 0 LLM Planner -> Wave 1 Equal Discovery ->
 *                         Wave 2 Stratified Deep Read + Backfill -> Wave 3 LLM Gap Auditor
 *                         + rescue queries/reads -> Balanced ~34k Evidence Dossier)
 */
class YSearchEngine(httpClient: OkHttpClient) {

    private val discoveryClient = WebDiscoveryClient(httpClient)
    private val deepReader = DeepPageReader(discoveryClient)

    suspend fun search(
        rawQuery: String,
        mode: SearchMode,
        llmJsonCaller: LlmJsonCaller?,
        enabledSources: Set<String> = setOf("duckduckgo", "wikipedia", "github", "arxiv"),
        onActivityUpdate: (ActivitySummary) -> Unit = {},
    ): YSearchResponse {
        val startedAt = System.currentTimeMillis()
        val isDeep = mode == SearchMode.DEEP
        val modeId = if (isDeep) "deep" else "web"
        val budgetMs = if (isDeep) DEEP_BUDGET_MS else WEB_BUDGET_MS
        val cleanQuery = QueryPlanner.extractCleanSearchQuery(rawQuery)
        val steps = java.util.Collections.synchronizedList(mutableListOf<ActivityStep>())
        val stepCounter = java.util.concurrent.atomic.AtomicInteger(0)

        fun addStep(type: String, label: String, status: String = "running", detail: String? = null, domain: String? = null, url: String? = null): String {
            val id = "step_${stepCounter.incrementAndGet()}"
            synchronized(steps) {
                steps.add(ActivityStep(id, type, label, status, detail, domain, url))
            }
            return id
        }

        fun finishStep(id: String, status: String = "done", label: String? = null, detail: String? = null) {
            synchronized(steps) {
                val idx = steps.indexOfFirst { it.id == id }
                if (idx >= 0) {
                    val prev = steps[idx]
                    steps[idx] = prev.copy(status = status, label = label ?: prev.label, detail = detail ?: prev.detail)
                }
            }
        }

        fun snapshot(
            headline: String,
            totalSearches: Int = 0,
            totalPagesRead: Int = 0,
            totalSources: Int = 0,
            stats: YSearchWaveStats = YSearchWaveStats(),
        ): ActivitySummary = ActivitySummary(
            mode = modeId,
            headline = headline,
            totalSearches = totalSearches,
            totalPagesRead = totalPagesRead,
            totalSources = totalSources,
            wave1Sources = stats.wave1Sources,
            wave2Pages = stats.wave2Pages,
            wave3Queries = stats.wave3Queries,
            wave3Pages = stats.wave3Pages,
            conflictsFound = stats.conflictsFound,
            plannerUsedLlm = stats.plannerUsedLlm,
            auditorUsedLlm = stats.auditorUsedLlm,
            officialUrlsSeeded = stats.officialUrlsSeeded,
            totalLatencyMs = System.currentTimeMillis() - startedAt,
            steps = synchronized(steps) { steps.toList() },
        )

        if (cleanQuery.isBlank()) {
            return YSearchResponse(
                query = "",
                mode = modeId,
                results = emptyList(),
                pages = emptyList(),
                diagnostics = emptyList(),
                totalLatencyMs = 0L,
                activitySummary = snapshot("Aucune requête"),
            )
        }

        fun remainingMs() = maxOf(0L, budgetMs - (System.currentTimeMillis() - startedAt))

        var domainContext = ""
        var entities = emptyList<String>()
        var language = QueryPlanner.detectQueryLanguage(cleanQuery)
        var intent = QueryPlanner.detectQueryIntent(cleanQuery)
        var executedQueries = mutableListOf<String>()
        val combinedCandidates = mutableListOf<DiscoveryCandidate>()
        val diagnostics = mutableListOf<DiscoveryDiagnostic>()
        val deepPages = mutableListOf<DeepReadPageResult>()
        var plannerUsedLlm = false
        var auditorUsedLlm = false
        var officialUrlsSeeded = 0
        var wave1Count = 0
        var wave2Count = 0
        var wave3QueryCount = 0
        var wave3PageCount = 0
        var wikiUsed = 0
        var conflicts = emptyList<EvidenceConflict>()
        val attemptedKeys = mutableSetOf<String>()

        try {
            // ==================== WAVE 0: Plan Queries ====================
            val planStepId = addStep("planning", if (isDeep) "Planification de la recherche approfondie…" else "Préparation des requêtes…")
            onActivityUpdate(snapshot(if (isDeep) "Planification…" else "Recherche web…"))

            val subQueries: List<String>
            val seededOfficialCandidates: List<DiscoveryCandidate>

            if (isDeep) {
                val planned = withTimeoutOrNull(minOf(LlmResearchPlanner.PLANNER_TIMEOUT_MS + 1_000L, remainingMs().coerceAtLeast(3_000L))) {
                    LlmResearchPlanner.planResearchWithLlm(cleanQuery, llmJsonCaller, LlmResearchPlanner.PLANNER_TIMEOUT_MS)
                } ?: LlmResearchPlanner.planResearchWithLlm(cleanQuery, null)

                domainContext = planned.domainContext
                entities = planned.entities
                language = planned.basePlan.language
                intent = planned.basePlan.intent
                plannerUsedLlm = planned.usedLlm
                subQueries = planned.wave1Queries.map { it.query }.ifEmpty { listOf(cleanQuery) }
                seededOfficialCandidates = officialUrlsToCandidates(planned.officialUrls)
                finishStep(
                    planStepId,
                    "done",
                    label = "Plan : ${subQueries.size} requêtes · ${maxOf(1, entities.size)} sujet(s)${if (plannerUsedLlm) " (IA)" else ""}",
                    detail = if (entities.isNotEmpty()) entities.joinToString(", ") else null,
                )
            } else {
                val quickPlan = QueryPlanner.buildDeterministicQueryPlan(cleanQuery, "balanced")
                entities = quickPlan.entities
                language = quickPlan.language
                intent = quickPlan.intent
                subQueries = quickPlan.subQueries.ifEmpty { listOf(cleanQuery) }
                seededOfficialCandidates = emptyList()
                finishStep(planStepId, "done", label = "Plan : ${subQueries.size} requêtes")
            }

            executedQueries.addAll(subQueries)

            // ==================== WAVE 1: Multi-Engine Discovery ====================
            val w1StepId = addStep("web_search", "Recherche sur le web (${subQueries.size} requêtes)…")
            onActivityUpdate(snapshot("Recherche (${subQueries.size} requêtes)…", totalSearches = executedQueries.size))

            val (w1Results, w1Diags, w1WikiUsed) = discoveryClient.discoverSources(
                queries = subQueries,
                entities = entities,
                intent = intent,
                isDeep = isDeep,
                maxResults = if (isDeep) DEEP_WAVE1_MAX_SOURCES else WEB_MAX_RESULTS,
                domainContext = domainContext,
                wikiBudget = if (isDeep) 2 else 1,
                enabledSources = enabledSources,
            )
            wikiUsed += w1WikiUsed
            wave1Count = w1Results.size
            combinedCandidates.addAll(w1Results)
            diagnostics.addAll(w1Diags)

            if (isDeep && seededOfficialCandidates.isNotEmpty()) {
                officialUrlsSeeded = mergeSeededOfficial(combinedCandidates, seededOfficialCandidates)
            }

            finishStep(
                w1StepId,
                "done",
                label = "${combinedCandidates.size} sources trouvées${if (officialUrlsSeeded > 0) " (+$officialUrlsSeeded officielles)" else ""}",
            )
            onActivityUpdate(snapshot("${executedQueries.size} recherches · ${combinedCandidates.size} sources", totalSearches = executedQueries.size, totalSources = combinedCandidates.size))

            // ==================== WAVE 2: Deep Page Reading (+ Backfill) ====================
            if (combinedCandidates.isNotEmpty() && remainingMs() > 4_000L) {
                val maxW2Pages = if (isDeep) DEEP_WAVE2_MAX_PAGES else WEB_MAX_PAGES
                val w2Targets = DeepPageReader.selectDeepReadTargets(
                    candidates = combinedCandidates,
                    entities = entities,
                    maxPages = minOf(maxW2Pages, combinedCandidates.size),
                    domainContext = domainContext,
                )
                w2Targets.forEach { attemptedKeys.add(SafeUrlUtils.normalizeCanonicalUrl(it.url)) }

                val w2StepId = addStep("page_read", "Lecture approfondie de ${w2Targets.size} pages…")
                onActivityUpdate(snapshot("${executedQueries.size} recherches · Lecture de ${w2Targets.size} pages…", totalSearches = executedQueries.size, totalSources = combinedCandidates.size))

                val liveReadCounter = java.util.concurrent.atomic.AtomicInteger(0)
                val w2Read = deepReader.deepReadPages(
                    targets = w2Targets,
                    query = cleanQuery,
                    entities = entities,
                    primaryMaxPassages = if (isDeep) 5 else 3,
                    secondaryMaxPassages = if (isDeep) 3 else 2,
                    totalBudgetChars = if (isDeep) DEEP_WAVE2_BUDGET_CHARS else WEB_EVIDENCE_BUDGET,
                    timeoutMs = minOf(DeepPageReader.PAGE_READ_TIMEOUT_MS, maxOf(4_000L, remainingMs() - 2_000L)),
                    concurrency = 3,
                    onPageRead = { page ->
                        val count = liveReadCounter.incrementAndGet()
                        synchronized(steps) {
                            addStep("page_read", page.domain, "done", detail = page.title.take(80), domain = page.domain, url = page.url)
                        }
                        onActivityUpdate(
                            snapshot(
                                "${executedQueries.size} recherches · $count page${if (count > 1) "s" else ""} lue${if (count > 1) "s" else ""}…",
                                totalSearches = executedQueries.size,
                                totalPagesRead = count,
                                totalSources = combinedCandidates.size,
                            ),
                        )
                    },
                )
                deepPages.addAll(w2Read)

                // Automatic Failed-Read Backfill for Deep Mode (same entity!)
                if (isDeep && remainingMs() > 16_000L) {
                    val succeededKeys = w2Read.map { SafeUrlUtils.normalizeCanonicalUrl(it.url) }.toSet()
                    val failed = w2Targets.filter { SafeUrlUtils.normalizeCanonicalUrl(it.url) !in succeededKeys }
                    if (failed.isNotEmpty()) {
                        val backfill = DeepPageReader.selectBackfillTargets(
                            candidates = combinedCandidates,
                            failedTargets = failed,
                            attemptedKeys = attemptedKeys,
                            entities = entities,
                            domainContext = domainContext,
                            maxPerEntity = 2,
                            maxTotal = minOf(failed.size, maxOf(2, DEEP_WAVE2_MAX_PAGES - deepPages.size)),
                        )
                        if (backfill.isNotEmpty()) {
                            backfill.forEach { attemptedKeys.add(SafeUrlUtils.normalizeCanonicalUrl(it.url)) }
                            val usedW2 = deepPages.sumOf { it.evidenceText.length }
                            val bfRead = deepReader.deepReadPages(
                                targets = backfill,
                                query = cleanQuery,
                                entities = entities,
                                primaryMaxPassages = 5,
                                secondaryMaxPassages = 3,
                                totalBudgetChars = maxOf(3_000, DEEP_WAVE2_BUDGET_CHARS - usedW2),
                                timeoutMs = minOf(DeepPageReader.PAGE_READ_TIMEOUT_MS, maxOf(4_000L, remainingMs() - 12_000L)),
                                concurrency = 3,
                                onPageRead = { page ->
                                    addStep("page_read", "${page.domain} (relais)", "done", detail = page.title.take(80), domain = page.domain, url = page.url)
                                },
                            )
                            deepPages.addAll(bfRead)
                        }
                    }
                }
                wave2Count = deepPages.size
                finishStep(w2StepId, "done", label = "$wave2Count page(s) lue(s) en profondeur")
            }

            // Backfill extracted dates & official flags onto candidate objects
            val pageMeta = deepPages.associateBy { SafeUrlUtils.normalizeCanonicalUrl(it.url) }
            for (i in combinedCandidates.indices) {
                val c = combinedCandidates[i]
                val pm = pageMeta[SafeUrlUtils.normalizeCanonicalUrl(c.url)] ?: continue
                combinedCandidates[i] = c.copy(
                    publishedDate = c.publishedDate ?: pm.publishedDate,
                    updatedDate = c.updatedDate ?: pm.updatedDate,
                    isOfficial = c.isOfficial || pm.isOfficial,
                )
            }

            // ==================== WAVE 3: LLM Sub-Dimension Gap Auditor (Deep Only) ====================
            if (isDeep && remainingMs() >= WAVE3_MIN_REMAINING_MS) {
                val auditStepId = addStep("audit", "Audit des lacunes et contradictions…")
                onActivityUpdate(snapshot("Audit des sources (Vague 3)…", totalSearches = executedQueries.size, totalPagesRead = deepPages.size, totalSources = combinedCandidates.size))

                val audit = EvidenceAudit.auditEvidenceDossier(
                    entities = entities,
                    candidates = combinedCandidates,
                    pages = deepPages,
                    intent = intent,
                    domainContext = domainContext,
                    maxQueries = 4,
                    originalQuery = cleanQuery,
                )
                conflicts = audit.conflicts

                val companionPool = mutableListOf<LlmOfficialUrl>()
                val seenCompanion = mutableSetOf<String>()
                val summaries = entities.map { entity ->
                    val entCands = combinedCandidates.filter {
                        WebDiscoveryClient.matchEntities(it.title, it.url, it.domain, it.snippet, listOf(entity), domainContext).isNotEmpty()
                    }
                    val entPages = deepPages.filter {
                        WebDiscoveryClient.matchEntities(it.title, it.url, it.domain, it.evidenceText, listOf(entity), domainContext).isNotEmpty()
                    }
                    val figures = entPages.sumOf { DeepPageReader.countNumericPricingEvidence(it.evidenceText) }
                    val hasFresh = entPages.any {
                        Regex("\\b(2025|2026|2027)\\b").containsMatchIn("${it.updatedDate.orEmpty()} ${it.publishedDate.orEmpty()} ${it.evidenceText}")
                    }
                    val preview = DeepPageReader.extractCompactFactPreview(entPages.joinToString("\n\n") { it.evidenceText }, 360)
                    val links = entPages.flatMap { it.discoveredLinks }
                        .filter { l ->
                            val k = SafeUrlUtils.normalizeCanonicalUrl(l)
                            k !in attemptedKeys && seenCompanion.add(k)
                        }.take(2)
                    links.forEach { companionPool.add(LlmOfficialUrl(entity, it)) }
                    LlmEntityFactSummary(entity, entCands.size, entPages.size, figures, hasFresh, preview, entPages.map { it.url }.take(6), links)
                }

                val llmAudit = if (llmJsonCaller != null && summaries.isNotEmpty() && remainingMs() >= 16_000L) {
                    LlmResearchPlanner.auditEvidenceWithLlm(
                        originalQuery = cleanQuery,
                        domainContext = domainContext,
                        entitySummaries = summaries,
                        deterministicGaps = audit.gaps,
                        deterministicConflicts = audit.conflicts,
                        alreadyReadUrls = deepPages.map { it.url },
                        caller = llmJsonCaller,
                        timeoutMs = minOf(LlmResearchPlanner.AUDITOR_TIMEOUT_MS, maxOf(4_000L, remainingMs() - 10_000L)),
                    )
                } else LlmGapAuditResult(emptyList(), emptyList(), emptyList(), false)

                auditorUsedLlm = llmAudit.usedLlm
                val w3Queries = (llmAudit.followUpQueries.map { it.second }.take(5) + audit.verificationQueries)
                    .map { it.replace(Regex("\\s+"), " ").trim() }
                    .filter { it.isNotEmpty() }
                    .distinctBy { it.lowercase(Locale.ROOT) }
                    .take(5)

                val w3Official = (llmAudit.officialUrlsToRead + companionPool.take(2))
                    .distinctBy { SafeUrlUtils.normalizeCanonicalUrl(it.url) }
                    .filter { SafeUrlUtils.normalizeCanonicalUrl(it.url) !in attemptedKeys }

                if (w3Queries.isNotEmpty() || w3Official.isNotEmpty()) {
                    wave3QueryCount = w3Queries.size
                    executedQueries.addAll(w3Queries)
                    val w3Candidates = mutableListOf<DiscoveryCandidate>()

                    if (w3Queries.isNotEmpty()) {
                        val (w3Disc, w3Diags, w3Wiki) = discoveryClient.discoverSources(
                            queries = w3Queries,
                            entities = audit.missingEntities.ifEmpty { entities },
                            intent = intent,
                            isDeep = true,
                            maxResults = 20,
                            domainContext = domainContext,
                            skipWikipedia = wikiUsed >= 2,
                            wikiBudget = maxOf(0, 2 - wikiUsed),
                            enabledSources = enabledSources,
                        )
                        wikiUsed += w3Wiki
                        diagnostics.addAll(w3Diags)
                        w3Candidates.addAll(w3Disc)
                        combinedCandidates.addAll(w3Disc)
                    }

                    if (w3Official.isNotEmpty()) {
                        val seededW3 = officialUrlsToCandidates(w3Official)
                        officialUrlsSeeded += mergeSeededOfficial(combinedCandidates, seededW3)
                        w3Candidates.addAll(0, seededW3)
                    }

                    if (w3Candidates.isNotEmpty() && remainingMs() >= 6_000L) {
                        val unseen = w3Candidates.filter { SafeUrlUtils.normalizeCanonicalUrl(it.url) !in attemptedKeys }
                        val w3Targets = DeepPageReader.selectDeepReadTargets(
                            candidates = unseen,
                            entities = audit.missingEntities.ifEmpty { entities },
                            maxPages = minOf(DEEP_WAVE3_MAX_PAGES, maxOf(4, 16 - deepPages.size), unseen.size),
                            domainContext = domainContext,
                        )
                        w3Targets.forEach { attemptedKeys.add(SafeUrlUtils.normalizeCanonicalUrl(it.url)) }
                        val w3Read = deepReader.deepReadPages(
                            targets = w3Targets,
                            query = cleanQuery,
                            entities = entities,
                            primaryMaxPassages = 4,
                            secondaryMaxPassages = 3,
                            totalBudgetChars = DEEP_WAVE3_BUDGET_CHARS,
                            timeoutMs = minOf(DeepPageReader.PAGE_READ_TIMEOUT_MS, maxOf(4_000L, remainingMs() - 2_000L)),
                            concurrency = 3,
                            onPageRead = { page ->
                                addStep("page_read", "${page.domain} (vague 3)", "done", detail = page.title.take(80), domain = page.domain, url = page.url)
                            },
                        )
                        wave3PageCount = w3Read.size
                        deepPages.addAll(w3Read)
                    }

                    if (deepPages.size >= 2) {
                        conflicts = EvidenceAudit.auditEvidenceDossier(
                            entities = entities,
                            candidates = combinedCandidates,
                            pages = deepPages,
                            intent = intent,
                            domainContext = domainContext,
                            maxQueries = 2,
                            originalQuery = cleanQuery,
                        ).conflicts
                    }
                }
                finishStep(
                    auditStepId,
                    "done",
                    label = "Audit${if (auditorUsedLlm) " (IA)" else ""} : $wave3QueryCount requête(s) · $wave3PageCount page(s) · ${conflicts.size} contradiction(s)",
                )
            }
        } catch (ce: CancellationException) {
            throw ce
        }

        // Final balanced canonical ranking
        val finalResults = WebDiscoveryClient.rankAndDiversifyCandidates(
            rawCandidates = combinedCandidates,
            entities = entities,
            intent = intent,
            maxResults = if (isDeep) DEEP_FINAL_MAX_SOURCES else WEB_MAX_RESULTS,
            maxPerDomain = if (isDeep) 3 else 2,
            dropZeroRelevanceWhenEntitiesPresent = isDeep,
            domainContext = domainContext,
        )

        val finalPages = balanceDeepPages(deepPages, entities, domainContext, if (isDeep) DEEP_TOTAL_EVIDENCE_BUDGET else WEB_EVIDENCE_BUDGET)
        val synthLabel = "${executedQueries.size} recherche${if (executedQueries.size > 1) "s" else ""} · ${finalPages.size} page${if (finalPages.size > 1) "s" else ""} lue${if (finalPages.size > 1) "s" else ""}"
        val stats = YSearchWaveStats(
            wave1Sources = wave1Count,
            wave2Pages = wave2Count,
            wave3Queries = wave3QueryCount,
            wave3Pages = wave3PageCount,
            conflictsFound = conflicts.size,
            totalScannedSources = finalResults.size,
            totalDeepReadPages = finalPages.size,
            plannerUsedLlm = plannerUsedLlm,
            auditorUsedLlm = auditorUsedLlm,
            officialUrlsSeeded = officialUrlsSeeded,
        )

        val summary = snapshot(
            headline = synthLabel,
            totalSearches = executedQueries.size,
            totalPagesRead = finalPages.size,
            totalSources = finalResults.size,
            stats = stats,
        )
        onActivityUpdate(summary)

        return YSearchResponse(
            query = cleanQuery,
            mode = modeId,
            results = finalResults,
            pages = finalPages,
            diagnostics = diagnostics,
            totalLatencyMs = System.currentTimeMillis() - startedAt,
            language = language,
            domainContext = domainContext,
            entities = entities,
            plannedQueries = executedQueries.distinct(),
            conflicts = conflicts,
            waveStats = stats,
            activitySummary = summary,
        )
    }

    private fun officialUrlsToCandidates(urls: List<LlmOfficialUrl>): List<DiscoveryCandidate> {
        val out = mutableListOf<DiscoveryCandidate>()
        val seen = mutableSetOf<String>()
        for (entry in urls) {
            val safe = SafeUrlUtils.sanitizePublicSearchUrl(entry.url) ?: continue
            val key = SafeUrlUtils.normalizeCanonicalUrl(safe)
            if (!seen.add(key)) continue
            val domain = SafeUrlUtils.extractDomain(safe)
            val isPricing = Regex("/(pricing|price|plans|limits|quotas|rate-?limits|billing)(/|\\?|#|\$)", RegexOption.IGNORE_CASE).containsMatchIn(safe)
            out.add(
                DiscoveryCandidate(
                    title = "${entry.entity.ifBlank { domain }}${if (isPricing) " — Official Pricing & Limits" else " — Official Documentation"}",
                    url = safe,
                    domain = domain,
                    snippet = "Official source page for ${entry.entity.ifBlank { domain }}.",
                    source = "duckduckgo",
                    isOfficial = true,
                    score = if (isPricing) 1.95 else 1.75,
                    matchedEntities = if (entry.entity.isNotBlank()) listOf(entry.entity) else emptyList(),
                ),
            )
        }
        return out
    }

    private fun mergeSeededOfficial(target: MutableList<DiscoveryCandidate>, seeded: List<DiscoveryCandidate>): Int {
        var count = 0
        for (s in seeded) {
            val key = SafeUrlUtils.normalizeCanonicalUrl(s.url)
            val idx = target.indexOfFirst { SafeUrlUtils.normalizeCanonicalUrl(it.url) == key }
            if (idx >= 0) {
                val prev = target[idx]
                target[idx] = prev.copy(
                    isOfficial = true,
                    score = maxOf(prev.score, s.score),
                    matchedEntities = (prev.matchedEntities + s.matchedEntities).distinct(),
                )
            } else {
                target.add(0, s)
            }
            count++
        }
        return count
    }

    private fun balanceDeepPages(
        rawPages: List<DeepReadPageResult>,
        entities: List<String>,
        domainContext: String,
        budgetChars: Int,
    ): List<DeepReadPageResult> {
        val unique = rawPages.distinctBy { SafeUrlUtils.normalizeCanonicalUrl(it.url) }
        fun priority(p: DeepReadPageResult): Double {
            val nums = DeepPageReader.countNumericPricingEvidence(p.evidenceText)
            val fresh = if (Regex("\\b(2025|2026|2027)\\b").containsMatchIn("${p.updatedDate.orEmpty()} ${p.evidenceText}")) 2.0 else 0.0
            val table = if (p.evidenceText.contains("|")) 3.0 else 0.0
            return (if (p.isOfficial) 10.0 else 0.0) + minOf(8.0, nums * 0.6) + fresh + table
        }

        val ordered = mutableListOf<DeepReadPageResult>()
        if (entities.size >= 2) {
            val picked = mutableSetOf<String>()
            val buckets = entities.map { ent ->
                unique.filter {
                    WebDiscoveryClient.matchEntities(it.title, it.url, it.domain, it.evidenceText, listOf(ent), domainContext).isNotEmpty()
                }.sortedByDescending { priority(it) }
            }
            val maxLen = buckets.maxOfOrNull { it.size } ?: 0
            for (r in 0 until maxLen) {
                for (bucket in buckets) {
                    val item = bucket.getOrNull(r) ?: continue
                    val key = SafeUrlUtils.normalizeCanonicalUrl(item.url)
                    if (picked.add(key)) ordered.add(item)
                }
            }
            unique.forEach { if (picked.add(SafeUrlUtils.normalizeCanonicalUrl(it.url))) ordered.add(it) }
        } else {
            ordered.addAll(unique.sortedByDescending { priority(it) })
        }

        val out = mutableListOf<DeepReadPageResult>()
        var used = 0
        for (p in ordered) {
            if (used >= budgetChars) break
            val rem = budgetChars - used
            val text = if (p.evidenceText.length <= rem) p.evidenceText
            else if (rem >= 400) p.evidenceText.take(rem).trimEnd() + "…"
            else break
            out.add(p.copy(evidenceText = text))
            used += text.length
        }
        return out
    }

    companion object {
        const val DEEP_BUDGET_MS = 120_000L
        const val WEB_BUDGET_MS = 15_000L
        const val WAVE3_MIN_REMAINING_MS = 10_000L
        const val WEB_MAX_RESULTS = 8
        const val WEB_MAX_PAGES = 4
        const val WEB_EVIDENCE_BUDGET = 12_000
        const val DEEP_WAVE1_MAX_SOURCES = 48
        const val DEEP_FINAL_MAX_SOURCES = 50
        const val DEEP_WAVE2_MAX_PAGES = 16
        const val DEEP_WAVE3_MAX_PAGES = 6
        const val DEEP_WAVE2_BUDGET_CHARS = 26_000
        const val DEEP_WAVE3_BUDGET_CHARS = 14_000
        const val DEEP_TOTAL_EVIDENCE_BUDGET = 34_000

        private const val FOLLOWUP_INSTRUCTION =
            "[Follow-Up Suggestions Requirement]\n" +
                "At the VERY END of your response (after all conclusions and tables), append EXACTLY 3 sharp, context-aware follow-up questions in the SAME language as the user, wrapped strictly inside this marker block (valid JSON array of 3 strings):\n" +
                "<!--YSEARCH_FOLLOWUPS\n" +
                "[\"Question 1?\", \"Question 2?\", \"Question 3?\"]\n" +
                "YSEARCH_FOLLOWUPS-->"

        private const val STRICT_DEEP_RULES =
            "[Strict Evidence-Grounding & Honesty Rules — YSearch Deep v3]\n" +
                "1. Open with a crisp 2–4 line **Executive Summary** answering the core question immediately before tables or deep dives.\n" +
                "2. Rely FIRST AND FOREMOST on the numbered evidence dossier [1]..[N] (prioritizing Official vendor pages and newer 2025/2026 dates).\n" +
                "3. Attach inline citations like [n] or [1][2] IMMEDIATELY after every concrete number, price, limit, quota, date, or claim. NEVER invent citation numbers outside [1]..[N].\n" +
                "4. Whenever two sources contradict each other (or are flagged in the Conflict Ledger below), explicitly state BOTH values, BOTH dates, and BOTH [n] citations instead of averaging or guessing.\n" +
                "5. If a requested figure, price, limit, or date does NOT appear anywhere in [1]..[N], explicitly write: \"غير مؤكد من مصدر حديث\" (Arabic) / \"Unconfirmed from recent sources\" (English) / \"Non confirmé par une source récente\" (French).\n" +
                "6. Fulfill EVERY requested section, entity, and exact count from the user prompt.\n" +
                "7. Double-check unit conversions step-by-step before multiplying costs.\n\n" +
                FOLLOWUP_INSTRUCTION

        fun buildSynthesisSystemPrompt(baseSystemPrompt: String, response: YSearchResponse): String {
            if (response.results.isEmpty()) {
                return buildString {
                    appendLine(baseSystemPrompt)
                    appendLine()
                    appendLine("[YSearch Live Web Notice — 0 sources returned]")
                    appendLine("Live web search returned 0 sources right now (network issue, rate limit, or no matches).")
                    appendLine("1. Do NOT fabricate numbered citations like [1], [2], [3].")
                    appendLine("2. Clearly inform the user that live web search returned 0 sources right now and mark recent figures from memory as unverified.")
                }
            }

            val isDeep = response.mode == "deep"
            val pageMap = response.pages.associateBy { SafeUrlUtils.normalizeCanonicalUrl(it.url) }
            val maxChars = if (isDeep) DEEP_TOTAL_EVIDENCE_BUDGET else WEB_EVIDENCE_BUDGET
            val sb = StringBuilder()
            sb.appendLine(baseSystemPrompt)
            sb.appendLine()
            sb.appendLine(
                "[YSearch ${if (isDeep) "Deep Research Evidence Dossier" else "Live Web Context"} — \"${response.query}\" — ${response.results.size} sources, ${response.pages.size} deep-read pages]",
            )
            sb.appendLine()
            if (isDeep) {
                sb.appendLine(STRICT_DEEP_RULES)
            } else {
                sb.appendLine(
                    "Use the numbered sources below to ground your answer. Place inline citation markers like [1], [2], or [1][2] directly after supported claims matching the list below. Never invent citation numbers.",
                )
                sb.appendLine()
                sb.appendLine(FOLLOWUP_INSTRUCTION)
            }

            if (response.conflicts.isNotEmpty()) {
                sb.appendLine()
                sb.appendLine("## Detected Cross-Source Discrepancies (MUST Explicitly Report with Dates & Citations)")
                val idxByUrl = response.results.mapIndexed { i, r -> SafeUrlUtils.normalizeCanonicalUrl(r.url) to (i + 1) }.toMap()
                response.conflicts.forEach { c ->
                    val refs = c.sources.joinToString(" vs ") { s ->
                        val tag = idxByUrl[SafeUrlUtils.normalizeCanonicalUrl(s.url)]?.let { "[$it]" } ?: s.domain
                        val d = s.date?.let { " ($it)" }.orEmpty()
                        "${s.value} per $tag$d"
                    }
                    sb.appendLine("- **${c.entity} (${c.metricType}):** $refs")
                }
            }

            sb.appendLine()
            var usedChars = 0
            response.results.forEachIndexed { i, r ->
                val idx = i + 1
                val key = SafeUrlUtils.normalizeCanonicalUrl(r.url)
                val pm = pageMap[key]
                val pub = pm?.publishedDate ?: r.publishedDate
                val upd = pm?.updatedDate ?: r.updatedDate
                val isOfficial = pm?.isOfficial == true || r.isOfficial
                val meta = buildList {
                    add("Domain: ${r.domain}")
                    add("URL: ${r.url}")
                    add("Source: ${r.source}")
                    if (isOfficial) add("Official: YES")
                    if (!upd.isNullOrBlank()) add("Updated: $upd")
                    else if (!pub.isNullOrBlank()) add("Published: $pub")
                }.joinToString(" | ")

                val entry = if (pm != null && pm.evidenceText.isNotBlank()) {
                    "[$idx] ${r.title}${if (isOfficial) " [OFFICIAL]" else ""}\n$meta\nDeep-Read BM25 Passages:\n${pm.evidenceText}"
                } else {
                    "[$idx] ${r.title}${if (isOfficial) " [OFFICIAL]" else ""}\n$meta\nVerified Snippet: ${r.snippet.ifBlank { "(no snippet)" }}"
                }

                if (usedChars + entry.length > maxChars && i >= 10) {
                    val dateSuffix = (upd ?: pub)?.let { " ($it)" }.orEmpty()
                    val compact = "[$idx] ${r.title}${if (isOfficial) " [OFFICIAL]" else ""} — ${r.url}$dateSuffix"
                    sb.appendLine(compact)
                    sb.appendLine()
                    usedChars += compact.length + 2
                } else {
                    sb.appendLine(entry)
                    sb.appendLine()
                    sb.appendLine("---")
                    sb.appendLine()
                    usedChars += entry.length + 7
                }
            }
            return sb.toString()
        }
    }
}
