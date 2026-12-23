package app.yfactory.nativeapp.data.ysearch

import kotlinx.serialization.Serializable

@Serializable
data class TurnSource(
    val id: String,
    val index: Int,
    val title: String,
    val url: String,
    val domain: String,
    val publisherLabel: String,
    val snippet: String? = null,
    val publishedDate: String? = null,
    val updatedDate: String? = null,
    val isOfficial: Boolean = false,
    val citedInText: Boolean = false,
)

@Serializable
data class ActivityStep(
    val id: String,
    val type: String, // "planning" | "web_search" | "page_read" | "audit" | "synthesis"
    val label: String,
    val status: String, // "running" | "done" | "error"
    val detail: String? = null,
    val domain: String? = null,
    val url: String? = null,
    val timestamp: Long = System.currentTimeMillis(),
)

@Serializable
data class ActivitySummary(
    val mode: String, // "web" | "deep"
    val headline: String,
    val totalSearches: Int = 0,
    val totalPagesRead: Int = 0,
    val totalSources: Int = 0,
    val wave1Sources: Int = 0,
    val wave2Pages: Int = 0,
    val wave3Queries: Int = 0,
    val wave3Pages: Int = 0,
    val conflictsFound: Int = 0,
    val plannerUsedLlm: Boolean = false,
    val auditorUsedLlm: Boolean = false,
    val officialUrlsSeeded: Int = 0,
    val totalLatencyMs: Long = 0L,
    val steps: List<ActivityStep> = emptyList(),
)

data class QueryIntent(
    val pricing: Boolean = false,
    val limits: Boolean = false,
    val api: Boolean = false,
    val freshness: Boolean = false,
    val comparison: Boolean = false,
    val architecture: Boolean = false,
    val traps: Boolean = false,
    val academic: Boolean = false,
    val code: Boolean = false,
)

data class QueryPlan(
    val originalQuery: String,
    val language: String, // "ar" | "fr" | "en"
    val tier: String, // "quick" | "balanced" | "deep"
    val entities: List<String>,
    val intent: QueryIntent,
    val subQueries: List<String>,
    val plannerUsedLlm: Boolean = false,
)

data class DiscoveryCandidate(
    val title: String,
    val url: String,
    val domain: String,
    val snippet: String,
    val source: String, // "duckduckgo" | "bing_rss" | "google_news_rss" | "wikipedia" | "github" | "arxiv" | "hackernews"
    val publishedAt: String? = null,
    val publishedDate: String? = null,
    val updatedDate: String? = null,
    val isOfficial: Boolean = false,
    val score: Double = 0.65,
    val matchedEntities: List<String> = emptyList(),
)

data class DiscoveryDiagnostic(
    val source: String,
    val ok: Boolean,
    val count: Int,
    val latencyMs: Long,
    val error: String? = null,
    val silent: Boolean = false,
)

data class RankedPassage(
    val text: String,
    val score: Double,
    val index: Int,
    val band: String = "top", // "top" | "middle" | "bottom"
)

data class DeepReadPageResult(
    val url: String,
    val domain: String,
    val title: String,
    val passages: List<RankedPassage>,
    val evidenceText: String,
    val rawCharCount: Int,
    val fetchedAt: Long,
    val transport: String, // "okhttp" | "jina-fallback"
    val publishedDate: String? = null,
    val updatedDate: String? = null,
    val isOfficial: Boolean = false,
    val discoveredLinks: List<String> = emptyList(),
)

data class FactPreview(
    val preview: String,
    val hasTable: Boolean = false,
    val hasFreeTierTerms: Boolean = false,
    val hasPaidOrTierTerms: Boolean = false,
    val hasOverageOrAddonTerms: Boolean = false,
    val hasBaseFeeOrSubscription: Boolean = false,
    val metricSamples: List<String> = emptyList(),
    val dateSamples: List<String> = emptyList(),
)

data class EvidenceGap(
    val entity: String,
    val reason: String, // "missing_coverage" | "missing_numbers" | "missing_fresh_date"
    val missingTopic: String,
)

data class ConflictSourceRef(
    val url: String,
    val domain: String,
    val date: String? = null,
    val value: String,
    val excerpt: String,
)

data class EvidenceConflict(
    val entity: String,
    val metricType: String, // "price" | "limit" | "deprecation_date"
    val summary: String,
    val sources: List<ConflictSourceRef>,
)

data class EvidenceAuditResult(
    val gaps: List<EvidenceGap>,
    val conflicts: List<EvidenceConflict>,
    val verificationQueries: List<String>,
    val missingEntities: List<String>,
)

data class YSearchWaveStats(
    val wave1Sources: Int = 0,
    val wave2Pages: Int = 0,
    val wave3Queries: Int = 0,
    val wave3Pages: Int = 0,
    val conflictsFound: Int = 0,
    val totalScannedSources: Int = 0,
    val totalDeepReadPages: Int = 0,
    val plannerUsedLlm: Boolean = false,
    val auditorUsedLlm: Boolean = false,
    val officialUrlsSeeded: Int = 0,
)

data class YSearchResponse(
    val query: String,
    val mode: String, // "web" | "deep"
    val results: List<DiscoveryCandidate>,
    val pages: List<DeepReadPageResult>,
    val diagnostics: List<DiscoveryDiagnostic>,
    val totalLatencyMs: Long,
    val language: String = "fr",
    val domainContext: String = "",
    val entities: List<String> = emptyList(),
    val plannedQueries: List<String> = emptyList(),
    val conflicts: List<EvidenceConflict> = emptyList(),
    val waveStats: YSearchWaveStats = YSearchWaveStats(),
    val activitySummary: ActivitySummary,
)
