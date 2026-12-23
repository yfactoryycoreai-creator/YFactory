package app.yfactory.nativeapp.data.local

import app.yfactory.nativeapp.data.model.ProviderCatalog
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.UUID

/**
 * Coordinates multi-key failover records, custom endpoints, and ping latency history.
 * Every raw API key and custom secret header is AES-256-GCM encrypted in VaultManager (AndroidKeyStore).
 */
class ProviderRepository(
    private val dao: ProviderDao,
    private val vaultManager: VaultManager,
) {
    private val json = Json { ignoreUnknownKeys = true }

    fun observeAllProviderKeys(): Flow<List<ProviderKeyEntity>> = dao.observeAllProviderKeys()
    fun observeCustomEndpoints(): Flow<List<CustomEndpointEntity>> = dao.observeCustomEndpoints()
    fun observePingHistory(): Flow<List<PingHistoryEntity>> = dao.observePingHistory()

    suspend fun getKeysForProviderOnce(providerId: String): List<ProviderKeyEntity> =
        dao.getKeysForProviderOnce(ProviderCatalog.normalizeId(providerId))

    suspend fun getAllEnabledKeysOnce(): List<ProviderKeyEntity> = dao.getAllEnabledKeysOnce()

    suspend fun getCustomEndpointsOnce(): List<CustomEndpointEntity> = dao.getCustomEndpointsOnce()

    suspend fun getCustomEndpointById(id: String): CustomEndpointEntity? = dao.getCustomEndpointById(id)

    suspend fun addProviderKey(
        providerId: String,
        label: String,
        rawSecret: String,
        isEnabledInChat: Boolean = true,
    ): ProviderKeyEntity? {
        val cleanSecret = rawSecret.trim()
        if (cleanSecret.isEmpty()) return null
        val normId = ProviderCatalog.normalizeId(providerId)
        val storageId = ProviderCatalog.toCanonicalStorageId(normId)
        val existing = dao.getKeysForProviderOnce(normId)
        val id = UUID.randomUUID().toString()
        val alias = "mk:$normId:$id"
        vaultManager.saveSecretByAlias(alias, cleanSecret)

        val entity = ProviderKeyEntity(
            id = id,
            providerId = normId,
            label = label.trim().ifEmpty { "Clé #${existing.size + 1}" },
            vaultAlias = alias,
            orderIndex = existing.size,
            isEnabled = true,
            isEnabledInChat = isEnabledInChat,
        )
        dao.upsertProviderKey(entity)
        // Mirror the primary active key into legacy VaultManager slot for full Batch 1–4A compatibility
        if (existing.isEmpty() || !vaultManager.hasKey(storageId)) {
            vaultManager.saveApiKey(storageId, cleanSecret)
        }
        return entity
    }

    suspend fun deleteProviderKey(entity: ProviderKeyEntity) {
        vaultManager.deleteSecretByAlias(entity.vaultAlias)
        dao.deleteProviderKey(entity.id)
        syncPrimaryKeyToLegacySlot(entity.providerId)
    }

    suspend fun toggleKeyEnabledInChat(entity: ProviderKeyEntity, enabled: Boolean) {
        dao.updateProviderKey(entity.copy(isEnabledInChat = enabled))
        syncPrimaryKeyToLegacySlot(entity.providerId)
    }

    suspend fun toggleKeyActive(entity: ProviderKeyEntity, enabled: Boolean) {
        dao.updateProviderKey(entity.copy(isEnabled = enabled))
        syncPrimaryKeyToLegacySlot(entity.providerId)
    }

    suspend fun moveKeyUp(entity: ProviderKeyEntity) {
        val list = dao.getKeysForProviderOnce(entity.providerId).toMutableList()
        val idx = list.indexOfFirst { it.id == entity.id }
        if (idx <= 0) return
        val prev = list[idx - 1]
        list[idx - 1] = entity.copy(orderIndex = idx - 1)
        list[idx] = prev.copy(orderIndex = idx)
        list.forEachIndexed { i, item -> dao.updateProviderKey(item.copy(orderIndex = i)) }
        syncPrimaryKeyToLegacySlot(entity.providerId)
    }

    suspend fun recordKeyTestResult(
        entity: ProviderKeyEntity,
        success: Boolean,
        latencyMs: Long,
        error: String? = null,
    ) {
        dao.updateProviderKey(
            entity.copy(
                lastTestedAt = System.currentTimeMillis(),
                lastLatencyMs = latencyMs,
                lastStatusOk = success,
                lastError = error?.take(200),
            ),
        )
    }

    suspend fun getDecryptedKeysInOrder(providerId: String, chatOnly: Boolean = true): List<String> {
        val normId = ProviderCatalog.normalizeId(providerId)
        val allIds = ProviderCatalog.legacyKeyIdsFor(normId)
        val fromDb = allIds.flatMap { id -> dao.getKeysForProviderOnce(id) }
            .distinctBy { it.id }
            .filter { it.isEnabled && (!chatOnly || it.isEnabledInChat) }
            .sortedBy { it.orderIndex }
            .mapNotNull { vaultManager.getSecretByAlias(it.vaultAlias) }
        val legacyKeys = allIds.mapNotNull { vaultManager.getApiKey(it) }
        return (fromDb + legacyKeys)
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinct()
    }

    /**
     * Ensures any existing single API key saved in Batches 1–4A appears automatically
     * inside `provider_keys` so the user never loses keys after upgrading.
     */
    suspend fun migrateLegacyVaultKeysIfNeeded() {
        val configured = vaultManager.configuredProviders.value
        for (rawId in configured) {
            val normId = ProviderCatalog.normalizeId(rawId)
            val existing = ProviderCatalog.legacyKeyIdsFor(normId)
                .flatMap { dao.getKeysForProviderOnce(it) }
                .distinctBy { it.id }
            if (existing.isNotEmpty()) continue
            val secret = vaultManager.getApiKey(rawId) ?: continue
            val id = UUID.randomUUID().toString()
            val alias = "mk:$normId:$id"
            vaultManager.saveSecretByAlias(alias, secret)
            dao.upsertProviderKey(
                ProviderKeyEntity(
                    id = id,
                    providerId = normId,
                    label = "Clé principale",
                    vaultAlias = alias,
                    orderIndex = 0,
                    isEnabled = true,
                    isEnabledInChat = true,
                ),
            )
        }
    }

    private suspend fun syncPrimaryKeyToLegacySlot(providerId: String) {
        val normId = ProviderCatalog.normalizeId(providerId)
        val storageId = ProviderCatalog.toCanonicalStorageId(normId)
        val remaining = ProviderCatalog.legacyKeyIdsFor(normId)
            .flatMap { dao.getKeysForProviderOnce(it) }
            .distinctBy { it.id }
            .filter { it.isEnabled }
            .sortedBy { it.orderIndex }
        val firstSecret = remaining.firstNotNullOfOrNull { vaultManager.getSecretByAlias(it.vaultAlias) }
        if (firstSecret.isNullOrBlank()) {
            vaultManager.deleteApiKey(storageId)
            if (storageId != normId) vaultManager.deleteApiKey(normId)
        } else {
            vaultManager.saveApiKey(storageId, firstSecret)
        }
    }

    // --- Custom Endpoints CRUD ---
    suspend fun saveCustomEndpoint(
        existingId: String? = null,
        name: String,
        baseUrl: String,
        protocol: String,
        modelIds: List<String>,
        apiKey: String?,
        customHeaders: Map<String, String>?,
        isEnabled: Boolean = true,
    ): Result<CustomEndpointEntity> {
        val cleanName = name.trim().take(80)
        if (cleanName.isEmpty()) return Result.failure(IllegalArgumentException("Nom requis."))
        val (valid, urlOrError) = ProviderCatalog.validateCustomGatewayUrl(baseUrl)
        if (!valid) return Result.failure(IllegalArgumentException(urlOrError))

        val id = existingId?.takeIf { it.isNotBlank() } ?: ("gw-" + UUID.randomUUID().toString().take(8))
        val prev = dao.getCustomEndpointById(id)
        val cleanModels = modelIds.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val existingSecret = vaultManager.getGatewaySecret(id)
        val nextKey = if (apiKey != null && apiKey.isNotBlank()) apiKey.trim() else existingSecret.apiKey
        val nextHeaders = if (customHeaders != null) VaultManager.sanitizeHeaders(customHeaders) else existingSecret.customHeaders
        vaultManager.saveGatewaySecret(id, nextKey, nextHeaders)

        val now = System.currentTimeMillis()
        val entity = CustomEndpointEntity(
            id = id,
            name = cleanName,
            baseUrl = urlOrError,
            protocol = protocol.lowercase().takeIf { it in setOf("openai", "anthropic", "gemini") } ?: "openai",
            modelIdsJson = json.encodeToString(cleanModels),
            defaultModelId = cleanModels.firstOrNull(),
            headerNamesJson = json.encodeToString(nextHeaders.keys.toList()),
            isEnabled = isEnabled,
            createdAt = prev?.createdAt ?: now,
            updatedAt = now,
        )
        dao.upsertCustomEndpoint(entity)
        return Result.success(entity)
    }

    suspend fun deleteCustomEndpoint(id: String) {
        vaultManager.deleteGatewaySecret(id)
        dao.deleteCustomEndpoint(id)
    }

    fun decodeStringList(rawJson: String): List<String> =
        runCatching { json.decodeFromString<List<String>>(rawJson) }.getOrDefault(emptyList())

    // --- Ping history ---
    suspend fun recordPing(
        providerId: String,
        providerName: String,
        endpoint: String,
        latencyMs: Long,
        statusCode: Int,
        success: Boolean,
        message: String,
    ) {
        dao.insertPingRecord(
            PingHistoryEntity(
                id = UUID.randomUUID().toString(),
                providerId = providerId,
                providerName = providerName,
                endpoint = endpoint.take(180),
                latencyMs = latencyMs.coerceAtLeast(0L),
                statusCode = statusCode,
                success = success,
                message = message.take(240),
                testedAt = System.currentTimeMillis(),
            ),
        )
    }

    suspend fun clearPingHistory() = dao.clearPingHistory()

    suspend fun getAverageLatencyByProvider(): Map<String, Long> {
        val records = dao.getPingHistoryOnce().filter { it.success && it.latencyMs > 0L }
        return records.groupBy { ProviderCatalog.normalizeId(it.providerId) }
            .mapValues { (_, list) -> list.map { it.latencyMs }.average().toLong() }
    }
}
