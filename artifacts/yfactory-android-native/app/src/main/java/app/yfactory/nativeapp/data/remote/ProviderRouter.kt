package app.yfactory.nativeapp.data.remote

import app.yfactory.nativeapp.data.model.ProviderCatalog
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

enum class RoutingTaskType(val id: String, val label: String) {
    FAST("fast", "Rapide"),
    DEEP("deep", "Approfondi"),
    VISION("vision", "Vision"),
    GENERAL("general", "Général");

    companion object {
        fun fromId(id: String?): RoutingTaskType =
            entries.firstOrNull { it.id == id?.trim()?.lowercase() } ?: GENERAL
    }
}

@Serializable
data class FailoverChainEntry(
    val providerId: String,
    val modelId: String,
    val enabled: Boolean = true,
)

@Serializable
data class TaskRouteTarget(
    val providerId: String,
    val modelId: String,
)

@Serializable
data class ProviderRoutingConfig(
    val manualLock: Boolean = false,
    val failoverChain: List<FailoverChainEntry> = emptyList(),
    val cooldownMinutes: Int = 10,
    val fastTarget: TaskRouteTarget? = null,
    val deepTarget: TaskRouteTarget? = null,
    val visionTarget: TaskRouteTarget? = null,
    val generalTarget: TaskRouteTarget? = null,
) {
    fun targetFor(task: RoutingTaskType): TaskRouteTarget? = when (task) {
        RoutingTaskType.FAST -> fastTarget
        RoutingTaskType.DEEP -> deepTarget
        RoutingTaskType.VISION -> visionTarget
        RoutingTaskType.GENERAL -> generalTarget
    }

    fun withTarget(task: RoutingTaskType, target: TaskRouteTarget?): ProviderRoutingConfig = when (task) {
        RoutingTaskType.FAST -> copy(fastTarget = target)
        RoutingTaskType.DEEP -> copy(deepTarget = target)
        RoutingTaskType.VISION -> copy(visionTarget = target)
        RoutingTaskType.GENERAL -> copy(generalTarget = target)
    }

    fun toJson(): String = json.encodeToString(this)

    companion object {
        const val MAX_FAILOVER_HOPS = 3
        val COOLDOWN_OPTIONS_MINUTES = listOf(5, 10, 15, 20, 30)
        private val json = Json { ignoreUnknownKeys = true }

        fun fromJson(raw: String?): ProviderRoutingConfig {
            if (raw.isNullOrBlank()) return ProviderRoutingConfig()
            return runCatching { json.decodeFromString<ProviderRoutingConfig>(raw) }
                .getOrDefault(ProviderRoutingConfig())
        }
    }
}

data class CooldownEntry(
    val providerId: String,
    val modelId: String,
    val untilMs: Long,
    val reason: String,
)

data class SmartRecommendation(
    val providerId: String,
    val providerName: String,
    val modelId: String,
    val reason: String,
    val score: Int,
    val avgLatencyMs: Long?,
    val isFree: Boolean,
)

/**
 * Intelligent Routing & Failover engine mirroring artifacts/yfactory/src/lib/providers/autoSwitch.ts.
 * Supports:
 *   - Manual lock (`manualLock`)
 *   - Ordered fallback chain with max 3 hops on HTTP 429, 402, or 5xx
 *   - Configurable error cooldown (5 / 10 / 15 / 20 / 30 min)
 *   - Task-based routing (`fast`, `deep`, `vision`, `general`)
 *   - Smart provider recommendation scoring using configured keys + ping history
 */
object ProviderRouter {

    private val cooldowns = java.util.concurrent.ConcurrentHashMap<String, CooldownEntry>()

    fun modelKey(providerId: String, modelId: String): String =
        "${ProviderCatalog.normalizeId(providerId)}::${modelId.trim().lowercase()}"

    fun detectTaskType(
        messages: List<ChatTurn>,
        isDeepSearch: Boolean = false,
        hasTools: Boolean = false,
    ): RoutingTaskType {
        if (messages.any { it.role == "user" && it.attachments.any { att -> att.kind == "image" } }) {
            return RoutingTaskType.VISION
        }
        val lastUserText = messages.lastOrNull { it.role == "user" }?.content?.trim().orEmpty()
        if (isDeepSearch || lastUserText.length > 800) {
            return RoutingTaskType.DEEP
        }
        if (lastUserText.isNotEmpty() && lastUserText.length <= 160 && !hasTools) {
            return RoutingTaskType.FAST
        }
        return RoutingTaskType.GENERAL
    }

    fun extractHttpStatus(errorMessage: String?): Int? {
        if (errorMessage.isNullOrBlank()) return null
        val match = Regex("\\b(402|429|500|502|503|504)\\b").find(errorMessage)
        return match?.groupValues?.getOrNull(1)?.toIntOrNull()
    }

    fun isRecoverableError(httpStatus: Int?, errorMessage: String? = null): Pair<Boolean, String> {
        val code = httpStatus ?: extractHttpStatus(errorMessage)
        return when (code) {
            429 -> true to "429 limite atteinte"
            402 -> true to "402 solde insuffisant"
            500, 502, 503, 504 -> true to "HTTP $code serveur"
            else -> {
                val lower = errorMessage.orEmpty().lowercase()
                when {
                    "rate limit" in lower || "quota" in lower -> true to "429 quota"
                    "timeout" in lower || "timed out" in lower -> true to "timeout"
                    else -> false to ""
                }
            }
        }
    }

    fun recordCooldown(
        providerId: String,
        modelId: String,
        reason: String,
        cooldownMinutes: Int,
        nowMs: Long = System.currentTimeMillis(),
    ): CooldownEntry {
        val safeMinutes = cooldownMinutes.coerceIn(1, 120)
        val entry = CooldownEntry(
            providerId = ProviderCatalog.normalizeId(providerId),
            modelId = modelId.trim(),
            untilMs = nowMs + safeMinutes * 60_000L,
            reason = reason.ifBlank { "error" },
        )
        cooldowns[modelKey(entry.providerId, entry.modelId)] = entry
        return entry
    }

    fun isOnCooldown(
        providerId: String,
        modelId: String,
        nowMs: Long = System.currentTimeMillis(),
    ): Boolean {
        val key = modelKey(providerId, modelId)
        val entry = cooldowns[key] ?: return false
        if (entry.untilMs <= nowMs) {
            cooldowns.remove(key)
            return false
        }
        return true
    }

    fun activeCooldowns(nowMs: Long = System.currentTimeMillis()): List<CooldownEntry> {
        cooldowns.entries.removeIf { it.value.untilMs <= nowMs }
        return cooldowns.values.sortedBy { it.untilMs }
    }

    fun clearCooldown(providerId: String, modelId: String) {
        cooldowns.remove(modelKey(providerId, modelId))
    }

    fun clearAllCooldowns() {
        cooldowns.clear()
    }

    fun formatCooldownRemaining(untilMs: Long, nowMs: Long = System.currentTimeMillis()): String {
        val diffSec = ((untilMs - nowMs) / 1000L).coerceAtLeast(0L)
        if (diffSec < 60L) return "${diffSec}s"
        val mins = ((diffSec + 59L) / 60L)
        return "${mins}m"
    }

    fun pickNextFailoverCandidate(
        config: ProviderRoutingConfig,
        triedKeys: Set<String>,
        nowMs: Long = System.currentTimeMillis(),
    ): FailoverChainEntry? {
        if (config.manualLock) return null
        for (entry in config.failoverChain) {
            if (!entry.enabled) continue
            val key = modelKey(entry.providerId, entry.modelId)
            if (key in triedKeys) continue
            if (isOnCooldown(entry.providerId, entry.modelId, nowMs)) continue
            return entry
        }
        return null
    }

    /**
     * Resolves the ordered list of (providerId, modelId) candidates for a request:
     * starts with task-mapped target (when not locked) or user-selected model,
     * followed by up to MAX_FAILOVER_HOPS fallback chain entries.
     */
    fun buildAttemptPlan(
        config: ProviderRoutingConfig,
        primaryProviderId: String,
        primaryModelId: String,
        taskType: RoutingTaskType,
        nowMs: Long = System.currentTimeMillis(),
    ): List<Pair<String, String>> {
        val plan = mutableListOf<Pair<String, String>>()
        val seen = mutableSetOf<String>()

        fun addIfNew(pId: String, mId: String) {
            if (pId.isBlank() || mId.isBlank()) return
            val k = modelKey(pId, mId)
            if (seen.add(k)) plan.add(pId to mId)
        }

        if (!config.manualLock) {
            val mapped = config.targetFor(taskType)
            if (mapped != null && !isOnCooldown(mapped.providerId, mapped.modelId, nowMs)) {
                addIfNew(mapped.providerId, mapped.modelId)
            }
        }
        addIfNew(primaryProviderId, primaryModelId)

        if (!config.manualLock) {
            var hops = 0
            for (entry in config.failoverChain) {
                if (hops >= ProviderRoutingConfig.MAX_FAILOVER_HOPS) break
                if (!entry.enabled) continue
                if (isOnCooldown(entry.providerId, entry.modelId, nowMs)) continue
                val k = modelKey(entry.providerId, entry.modelId)
                if (seen.add(k)) {
                    plan.add(entry.providerId to entry.modelId)
                    hops++
                }
            }
        }
        return plan
    }

    /**
     * Scores configured providers for the Smart Provider Recommendation card.
     */
    fun recommendProviders(
        configuredProviderIds: Set<String>,
        avgLatencyByProvider: Map<String, Long>,
        preferredTask: RoutingTaskType = RoutingTaskType.GENERAL,
        nowMs: Long = System.currentTimeMillis(),
    ): List<SmartRecommendation> {
        val normalizedConfigured = configuredProviderIds.map { ProviderCatalog.normalizeId(it) }.toSet()
        return ProviderCatalog.ALL_PROVIDERS
            .filter { it.chatAdapterReady && ProviderCatalog.normalizeId(it.id) in normalizedConfigured }
            .mapNotNull { provider ->
                val models = ProviderCatalog.modelsFor(provider.id).filter { it.isActive }
                val bestModel = when (preferredTask) {
                    RoutingTaskType.FAST -> models.firstOrNull { it.modelId.contains("flash", true) || it.modelId.contains("mini", true) || it.modelId.contains("8b", true) }
                    RoutingTaskType.DEEP -> models.firstOrNull { it.modelId.contains("pro", true) || it.modelId.contains("reasoner", true) || it.modelId.contains("r1", true) || it.modelId.contains("sonnet", true) }
                    RoutingTaskType.VISION -> models.firstOrNull { "image_understanding" in it.capabilities }
                    RoutingTaskType.GENERAL -> models.firstOrNull()
                } ?: models.firstOrNull() ?: return@mapNotNull null

                val latency = avgLatencyByProvider[provider.id]
                    ?: avgLatencyByProvider[ProviderCatalog.toCanonicalStorageId(provider.id)]
                var score = 60
                if (provider.hasFreeTier) score += 15
                if (provider.verifiedOfficial) score += 10
                if (latency != null) {
                    score += when {
                        latency < 400 -> 15
                        latency < 900 -> 10
                        latency < 2000 -> 4
                        else -> -6
                    }
                }
                if (isOnCooldown(provider.id, bestModel.modelId, nowMs)) {
                    score -= 40
                }
                val reason = buildList {
                    if (provider.hasFreeTier) add("Tier gratuit")
                    if (latency != null) add("${latency}ms")
                    if (isOnCooldown(provider.id, bestModel.modelId, nowMs)) add("En pause")
                    else add("Prêt")
                }.joinToString(" · ")

                SmartRecommendation(
                    providerId = provider.id,
                    providerName = provider.name,
                    modelId = bestModel.modelId,
                    reason = reason,
                    score = score.coerceIn(0, 100),
                    avgLatencyMs = latency,
                    isFree = provider.hasFreeTier,
                )
            }
            .sortedByDescending { it.score }
            .take(4)
    }
}
