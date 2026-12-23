package app.yfactory.nativeapp.data.ysearch

import java.util.Calendar
import java.util.Locale

/**
 * 100% general-purpose, deterministic query planner (zero hardcoded brands or vendors).
 * Works dynamically across Arabic, French, and English prompts, extracting named entities
 * from numbered/bulleted lists, backticks, comparison markers, and capitalized proper nouns.
 */
object QueryPlanner {

    private val ARABIC_SCRIPT_RE = Regex("[\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF]")
    private val FRENCH_HINT_RE = Regex(
        "[àâçéèêëîïôùûüÿœæ]|\\b(prix|tarifs|limites|gratuit|comparaison|diff[eé]rence|entre|avec|pour|comment|pourquoi|architecture|mise [aà] jour|pi[eè]ges|erreurs|fonctionnalit[eé]s|quel|quelle|quels|quelles|combien|meilleur)\\b",
        RegexOption.IGNORE_CASE,
    )

    private val PRICING_RE = Regex(
        "\\b(price|pricing|cost|free tier|free plan|plan|plans|billing|paid|hobby|pro|enterprise|tarif|tarifs|prix|gratuit|facturation|abonnement|payant|co[uû]t)\\b|سعر|أسعار|اسعار|تسعير|مجاني|مجانية|خطة|خطط|تكلفة|مدفوع|اشتراك",
        RegexOption.IGNORE_CASE,
    )
    private val LIMITS_RE = Regex(
        "\\b(limit|limits|quota|quotas|rate limit|rpm|rpd|tpm|bandwidth|egress|cold start|timeout|memory|ram|cpu|mau|cap|caps|restriction|restrictions|limites|plafond|stockage)\\b|حد|حدود|قيود|حصة|استهلاك|توقف|خمول|انتهاء|مهلة|تخزين",
        RegexOption.IGNORE_CASE,
    )
    private val API_RE = Regex(
        "\\b(api|sdk|endpoint|webhook|rest|graphql|grpc|cli|auth|oauth|token|docs|documentation|reference)\\b|واجهة|توثيق|مستندات|تطوير",
        RegexOption.IGNORE_CASE,
    )
    private val FRESHNESS_RE = Regex(
        "\\b(2024|2025|2026|2027|latest|new|update|updates|change|changes|changelog|release|released|deprecated|current|now|recent|nouveau|nouveaut[eé]s|mise [aà] jour|actuel|r[eé]cent)\\b|جديد|تحديث|تحديثات|تغيير|تغييرات|أحدث|احدث|حاليا|حالياً|مؤخرا|مؤخراً",
        RegexOption.IGNORE_CASE,
    )
    private val COMPARISON_RE = Regex(
        "\\b(vs\\.?|versus|compare|comparison|better|difference|differences|between|alternative|alternatives|contre|comparer|comparaison|diff[eé]rence|entre|meilleur)\\b|مقارنة|قارن|مقابل|ضد|الفرق|فرق|بين|أفضل|افضل|بديل|بدائل",
        RegexOption.IGNORE_CASE,
    )
    private val ARCHITECTURE_RE = Regex(
        "\\b(architecture|design|how it works|scale|scaling|performance|latency|benchmark|benchmarks|edge|serverless|distributed|database|stack|workflow|pipeline|specs?)\\b|معمارية|بنية|تصميم|أداء|اداء|توسع|سرعة|مواصفات",
        RegexOption.IGNORE_CASE,
    )
    private val TRAPS_RE = Regex(
        "\\b(trap|traps|gotcha|gotchas|caveat|caveats|hidden|catch|pitfall|pitfalls|downside|downsides|cons|disadvantage|disadvantages|complaint|complaints|issue|issues|problem|problems|surprise|pi[eè]ge|pi[eè]ges|inconv[eé]nients|probl[eè]mes|cach[eé])\\b|فخ|فخاخ|عيوب|مشاكل|مشكلة|مخفي|مخفية|خفي|ثغرة|سلبيات|مفاجآت|تحذير",
        RegexOption.IGNORE_CASE,
    )
    private val ACADEMIC_RE = Regex(
        "\\b(arxiv|paper|study|research paper|journal|theorem|dataset|benchmark paper|survey|citation|clinical|pubmed|doi|article scientifique)\\b|ورقة بحثية|دراسة علمية|بحث أكاديمي|مقال علمي",
        RegexOption.IGNORE_CASE,
    )
    private val CODE_RE = Regex(
        "\\b(github|open[- ]?source|repo|repository|library|sdk|npm|pip|cargo|framework|typescript|javascript|python|rust|react|android|kotlin|error|exception|bug|code)\\b|مفتوح المصدر|مستودع|مكتبة|كود|برمجة",
        RegexOption.IGNORE_CASE,
    )

    private val LIST_ITEM_RE = Regex(
        "^\\s*(?:\\d+[.)\\-:]|[-*•+])\\s+([^\\n:;—–(]{2,52})",
        RegexOption.MULTILINE,
    )
    private val BACKTICK_RE = Regex("`([^`\\n]{2,40})`")
    private val CAP_PHRASE_RE = Regex("\\b([A-Z][a-zA-Z0-9.+-]{1,24}(?:\\s+[A-Z][a-zA-Z0-9.+-]{1,20})?)\\b")
    private val COMP_SPLIT_RE = Regex(
        "\\s+(?:vs\\.?|versus|contre|مقابل|ضد)\\s+",
        RegexOption.IGNORE_CASE,
    )

    private val ENTITY_STOPWORDS = setOf(
        "the", "and", "for", "with", "from", "into", "over", "under", "about", "what", "when",
        "where", "which", "who", "how", "why", "best", "top", "new", "free", "tier", "plan",
        "plans", "pricing", "price", "cost", "limits", "limit", "quota", "docs", "api", "guide",
        "compare", "comparison", "versus", "vs", "between", "hidden", "trap", "traps", "gotcha",
        "gotchas", "latest", "update", "updates", "changes", "changelog", "summary", "report",
        "deep", "research", "search", "web", "official", "platform", "platforms", "service",
        "services", "list", "give", "make", "explain", "tell", "show", "need", "want", "each",
        "current", "recent", "monthly", "daily", "annual", "table", "feature", "features",
        "les", "des", "une", "pour", "avec", "dans", "sur", "prix", "tarifs", "limites", "gratuit",
        "comparez", "comparer", "comparaison", "entre", "contre", "quel", "quelle", "comment",
        "voici", "donne", "donnez", "explique", "liste", "points", "avantages", "inconvenients",
        "في", "من", "على", "عن", "مع", "بين", "قارن", "مقارنة", "أفضل", "افضل", "ما", "هو", "هي",
    )

    fun detectQueryLanguage(query: String): String = when {
        ARABIC_SCRIPT_RE.containsMatchIn(query) -> "ar"
        FRENCH_HINT_RE.containsMatchIn(query) -> "fr"
        else -> "en"
    }

    fun extractCleanSearchQuery(raw: String, maxLength: Int = 900): String {
        var cleaned = raw
            .replace("\r\n", "\n")
            .replace(Regex("```[A-Za-z0-9_+#.-]*\\s*\\n?"), " ")
            .replace(Regex("^[ \\t]*#{1,6}[ \\t]+", RegexOption.MULTILINE), "")
            .replace(Regex("^[ \\t]*>[ \\t]?", RegexOption.MULTILINE), "")
            .replace(Regex("^[ \\t]*(?:---+|[\\*]{3,}|___+)[ \\t]*$", RegexOption.MULTILINE), " ")
            .replace(Regex("\\[([^\\]]+)\\]\\([^)]+\\)"), "$1")
            .replace(Regex("[*_`~]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
        if (cleaned.length <= maxLength) return cleaned
        val slice = cleaned.take(maxLength)
        val lastSpace = slice.lastIndexOf(' ')
        return if (lastSpace > (maxLength * 0.6).toInt()) slice.take(lastSpace).trim() else slice.trim()
    }

    fun detectQueryIntent(query: String): QueryIntent = QueryIntent(
        pricing = PRICING_RE.containsMatchIn(query),
        limits = LIMITS_RE.containsMatchIn(query),
        api = API_RE.containsMatchIn(query),
        freshness = FRESHNESS_RE.containsMatchIn(query),
        comparison = COMPARISON_RE.containsMatchIn(query),
        architecture = ARCHITECTURE_RE.containsMatchIn(query),
        traps = TRAPS_RE.containsMatchIn(query),
        academic = ACADEMIC_RE.containsMatchIn(query),
        code = CODE_RE.containsMatchIn(query),
    )

    /**
     * Dynamically extracts up to [maxEntities] named entities/items in Arabic, French, or English
     * WITHOUT any hardcoded vendor or brand list.
     */
    fun extractQueryEntities(query: String, maxEntities: Int = 6): List<String> {
        val clean = query.trim()
        if (clean.isEmpty()) return emptyList()

        val found = mutableListOf<String>()
        val seenLower = mutableSetOf<String>()

        fun addCandidate(raw: String) {
            if (found.size >= maxEntities) return
            val trimmed = raw
                .replace(Regex("^[\\s\"'«»“”()\\[\\]:,.;-]+|[\\s\"'«»“”()\\[\\]:,.;-]+$"), "")
                .replace(Regex("\\s+"), " ")
                .trim()
            if (trimmed.length < 2 || trimmed.length > 48) return
            if (trimmed.all { it.isDigit() || it.isWhitespace() }) return
            val lower = trimmed.lowercase(Locale.ROOT)
            if (lower in ENTITY_STOPWORDS || lower in seenLower) return
            val words = lower.split(' ').filter { it.isNotEmpty() }
            if (words.isEmpty() || words.all { it in ENTITY_STOPWORDS }) return
            if (words.size > 4) return
            if (found.any { it.lowercase(Locale.ROOT) == lower }) return
            seenLower.add(lower)
            found.add(trimmed)
        }

        // 1. Numbered / bulleted list items (works identically in AR / FR / EN)
        LIST_ITEM_RE.findAll(clean).forEach { match ->
            val rawItem = match.groupValues[1].trim()
            // Avoid grabbing full long instruction sentences as entity names
            val wordCount = rawItem.split(Regex("\\s+")).size
            if (wordCount in 1..4) {
                addCandidate(rawItem)
            }
        }

        // 2. Inline comparison splits ("A vs B vs C", "A مقابل B")
        if (COMP_SPLIT_RE.containsMatchIn(clean)) {
            val parts = clean.split(COMP_SPLIT_RE)
            parts.forEachIndexed { idx, part ->
                val cleanedPart = part.trim()
                val words = cleanedPart.split(Regex("\\s+")).filter { it.isNotEmpty() }
                val candidate = if (idx == 0 && words.size > 3) {
                    words.takeLast(2).joinToString(" ")
                } else if (words.size > 3) {
                    words.take(2).joinToString(" ")
                } else {
                    cleanedPart
                }
                addCandidate(candidate)
            }
        }

        // 3. Backticked product/library/term names
        BACKTICK_RE.findAll(clean).forEach { match ->
            addCandidate(match.groupValues[1])
        }

        // 4. Capitalized proper nouns / CamelCase / product names
        val hasComparison = COMPARISON_RE.containsMatchIn(clean)
        CAP_PHRASE_RE.findAll(clean).forEach { match ->
            val raw = match.groupValues[1].trim()
            val isTechShape = Regex("[a-z][A-Z]|\\.[a-z]{2,}|[A-Z]{2,}").containsMatchIn(raw)
            if (match.range.first == 0 && !isTechShape && !hasComparison) return@forEach
            val parts = raw.split(Regex("\\s+"))
            if (parts.any { it.lowercase(Locale.ROOT) in ENTITY_STOPWORDS }) return@forEach
            if (found.any { f ->
                    f.lowercase(Locale.ROOT).contains(raw.lowercase(Locale.ROOT)) ||
                        raw.lowercase(Locale.ROOT).contains(f.lowercase(Locale.ROOT))
                }
            ) {
                return@forEach
            }
            addCandidate(raw)
        }

        return found.take(maxEntities)
    }

    private fun focusKeywords(intent: QueryIntent): String {
        val year = Calendar.getInstance().get(Calendar.YEAR)
        val prevYear = year - 1
        return when {
            intent.pricing && intent.api -> "API pricing $year free tier limits"
            intent.pricing -> "official pricing plans limits $year"
            intent.limits && intent.traps -> "limits quotas hidden issues $year"
            intent.limits -> "official limits quotas $year"
            intent.traps -> "limitations issues reviews $prevYear $year"
            intent.api -> "official API documentation $year"
            intent.academic -> "research study findings $year"
            else -> "official details specs $prevYear $year"
        }
    }

    private fun dedupeQueries(queries: List<String>, maxCount: Int): List<String> {
        val seen = mutableSetOf<String>()
        val out = mutableListOf<String>()
        for (raw in queries) {
            val clean = raw.replace(Regex("\\s+"), " ").trim()
            if (clean.isEmpty()) continue
            val key = clean.lowercase(Locale.ROOT)
            if (!seen.add(key)) continue
            out.add(clean)
            if (out.size >= maxCount) break
        }
        return out
    }

    fun buildDeterministicQueryPlan(rawQuery: String, tier: String = "deep"): QueryPlan {
        val clean = extractCleanSearchQuery(rawQuery)
        val language = detectQueryLanguage(clean)
        val intent = detectQueryIntent(clean)
        val entities = extractQueryEntities(clean, 6)
        val year = Calendar.getInstance().get(Calendar.YEAR)
        val prevYear = year - 1

        if (clean.isEmpty()) {
            return QueryPlan("", language, tier, emptyList(), intent, emptyList(), false)
        }

        if (tier == "quick" || tier == "balanced") {
            val q = mutableListOf<String>()
            q.add(clean.take(140))
            if (entities.size >= 2) {
                q.add("${entities.take(3).joinToString(" ")} ${focusKeywords(intent)}")
            } else if (language != "en") {
                q.add("$clean $year".take(140))
            } else if (intent.pricing || intent.freshness) {
                q.add("$clean official $year".take(140))
            }
            return QueryPlan(
                originalQuery = clean,
                language = language,
                tier = tier,
                entities = entities,
                intent = intent,
                subQueries = dedupeQueries(q, if (tier == "quick") 2 else 3),
                plannerUsedLlm = false,
            )
        }

        // Deep mode: balanced equal queries across ALL extracted entities (up to 6)
        val candidates = mutableListOf<String>()
        val focus = focusKeywords(intent)
        if (entities.size >= 2) {
            for (entity in entities.take(6)) {
                candidates.add("$entity $focus")
            }
            val joined = entities.take(4).joinToString(" vs ")
            candidates.add("$joined updates changes $prevYear $year")
            candidates.add(
                if (intent.traps) "${entities.take(4).joinToString(" ")} hidden limits caveats $year"
                else "${entities.take(4).joinToString(" ")} comparison specs $year",
            )
            if (language == "ar" || language == "fr") {
                candidates.add(clean.take(140))
            }
        } else {
            val base = clean.take(120)
            if (language == "ar" || language == "fr") {
                candidates.add(base)
            }
            candidates.add("$base official documentation specs $year")
            candidates.add("$base updates changes $prevYear $year")
            candidates.add(
                if (intent.traps || intent.limits) "$base hidden limits pitfalls reviews"
                else "$base limitations benchmarks analysis",
            )
            if (intent.pricing) {
                candidates.add("$base pricing free tier plans $year")
            }
            candidates.add("$base comparison alternatives $year")
        }

        return QueryPlan(
            originalQuery = clean,
            language = language,
            tier = "deep",
            entities = entities,
            intent = intent,
            subQueries = dedupeQueries(candidates, 10),
            plannerUsedLlm = false,
        )
    }
}
