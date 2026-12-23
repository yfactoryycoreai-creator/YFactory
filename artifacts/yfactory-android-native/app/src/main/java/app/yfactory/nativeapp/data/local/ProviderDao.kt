package app.yfactory.nativeapp.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface ProviderDao {
    // --- Multi-key records ---
    @Query("SELECT * FROM provider_keys ORDER BY providerId ASC, orderIndex ASC, createdAt ASC")
    fun observeAllProviderKeys(): Flow<List<ProviderKeyEntity>>

    @Query("SELECT * FROM provider_keys WHERE providerId = :providerId ORDER BY orderIndex ASC, createdAt ASC")
    suspend fun getKeysForProviderOnce(providerId: String): List<ProviderKeyEntity>

    @Query("SELECT * FROM provider_keys WHERE isEnabled = 1 ORDER BY providerId ASC, orderIndex ASC, createdAt ASC")
    suspend fun getAllEnabledKeysOnce(): List<ProviderKeyEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertProviderKey(entity: ProviderKeyEntity)

    @Update
    suspend fun updateProviderKey(entity: ProviderKeyEntity)

    @Query("DELETE FROM provider_keys WHERE id = :id")
    suspend fun deleteProviderKey(id: String)

    @Query("DELETE FROM provider_keys WHERE providerId = :providerId")
    suspend fun deleteAllKeysForProvider(providerId: String)

    // --- Custom endpoints ---
    @Query("SELECT * FROM custom_endpoints ORDER BY updatedAt DESC")
    fun observeCustomEndpoints(): Flow<List<CustomEndpointEntity>>

    @Query("SELECT * FROM custom_endpoints ORDER BY updatedAt DESC")
    suspend fun getCustomEndpointsOnce(): List<CustomEndpointEntity>

    @Query("SELECT * FROM custom_endpoints WHERE id = :id LIMIT 1")
    suspend fun getCustomEndpointById(id: String): CustomEndpointEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCustomEndpoint(entity: CustomEndpointEntity)

    @Query("DELETE FROM custom_endpoints WHERE id = :id")
    suspend fun deleteCustomEndpoint(id: String)

    // --- Ping history ---
    @Query("SELECT * FROM ping_history ORDER BY testedAt DESC LIMIT 60")
    fun observePingHistory(): Flow<List<PingHistoryEntity>>

    @Query("SELECT * FROM ping_history ORDER BY testedAt DESC LIMIT 120")
    suspend fun getPingHistoryOnce(): List<PingHistoryEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertPingRecord(entity: PingHistoryEntity)

    @Query("DELETE FROM ping_history")
    suspend fun clearPingHistory()
}
