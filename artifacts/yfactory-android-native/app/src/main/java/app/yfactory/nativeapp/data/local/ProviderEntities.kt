package app.yfactory.nativeapp.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * Multi-key metadata per provider. Raw API keys are NEVER stored in Room;
 * only [vaultAlias] points to the AES-256-GCM encrypted entry in VaultManager (AndroidKeyStore).
 */
@Entity(tableName = "provider_keys")
data class ProviderKeyEntity(
    @PrimaryKey val id: String,
    val providerId: String,
    val label: String,
    val vaultAlias: String,
    val orderIndex: Int = 0,
    val isEnabled: Boolean = true,
    val isEnabledInChat: Boolean = true,
    val createdAt: Long = System.currentTimeMillis(),
    val lastTestedAt: Long? = null,
    val lastLatencyMs: Long? = null,
    val lastStatusOk: Boolean? = null,
    val lastError: String? = null,
)

/**
 * Custom third-party API gateway endpoint (OpenAI / Anthropic / Gemini protocols).
 * Secret API key + secret custom HTTP headers live exclusively in VaultManager under "gw:<id>".
 */
@Entity(tableName = "custom_endpoints")
data class CustomEndpointEntity(
    @PrimaryKey val id: String,
    val name: String,
    val baseUrl: String,
    val protocol: String = "openai",
    val modelIdsJson: String = "[]",
    val defaultModelId: String? = null,
    val headerNamesJson: String = "[]",
    val isEnabled: Boolean = true,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

/**
 * Real HTTP ping & connection latency log for Provider Center diagnostics.
 */
@Entity(tableName = "ping_history")
data class PingHistoryEntity(
    @PrimaryKey val id: String,
    val providerId: String,
    val providerName: String,
    val endpoint: String,
    val latencyMs: Long,
    val statusCode: Int,
    val success: Boolean,
    val message: String,
    val testedAt: Long = System.currentTimeMillis(),
)
