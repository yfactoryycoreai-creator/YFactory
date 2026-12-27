package app.yfactory.nativeapp.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface ChatDao {
    @Query("SELECT * FROM conversations ORDER BY isPinned DESC, updatedAt DESC")
    fun observeConversations(): Flow<List<ConversationEntity>>

    @Query("SELECT * FROM conversations WHERE id = :id LIMIT 1")
    suspend fun getConversationById(id: String): ConversationEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertConversation(conversation: ConversationEntity)

    @Query("UPDATE conversations SET title = :title, updatedAt = :updatedAt WHERE id = :id")
    suspend fun renameConversation(id: String, title: String, updatedAt: Long = System.currentTimeMillis())

    @Query("UPDATE conversations SET isPinned = :pinned WHERE id = :id")
    suspend fun setConversationPinned(id: String, pinned: Boolean)

    @Query("UPDATE conversations SET projectId = :projectId, updatedAt = :updatedAt WHERE id = :id")
    suspend fun assignConversationToProject(id: String, projectId: String?, updatedAt: Long = System.currentTimeMillis())

    @Query("UPDATE conversations SET projectId = NULL WHERE projectId = :projectId")
    suspend fun clearProjectFromConversations(projectId: String)

    @Query("UPDATE conversations SET updatedAt = :updatedAt, providerId = :providerId, modelId = :modelId WHERE id = :id")
    suspend fun touchConversation(id: String, providerId: String, modelId: String, updatedAt: Long = System.currentTimeMillis())

    @Query("DELETE FROM conversations WHERE id = :id")
    suspend fun deleteConversation(id: String)

    @Query("SELECT * FROM messages WHERE conversationId = :conversationId ORDER BY createdAt ASC")
    fun observeMessages(conversationId: String): Flow<List<MessageEntity>>

    @Query("SELECT * FROM messages WHERE conversationId = :conversationId ORDER BY createdAt ASC")
    suspend fun getMessagesOnce(conversationId: String): List<MessageEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMessage(message: MessageEntity)

    @Query("UPDATE messages SET content = :content, isError = :isError WHERE id = :id")
    suspend fun updateMessageContent(id: String, content: String, isError: Boolean = false)

    @Query(
        """
        UPDATE messages
        SET content = :content,
            isError = :isError,
            sourcesJson = :sourcesJson,
            followUpsJson = :followUpsJson,
            searchMode = :searchMode,
            activitySummaryJson = :activitySummaryJson,
            timelineStepsJson = :timelineStepsJson
        WHERE id = :id
        """,
    )
    suspend fun updateMessageWithResearch(
        id: String,
        content: String,
        isError: Boolean,
        sourcesJson: String?,
        followUpsJson: String?,
        searchMode: String?,
        activitySummaryJson: String?,
        timelineStepsJson: String? = null,
    )

    @Query("UPDATE messages SET attachmentsJson = :attachmentsJson WHERE id = :id")
    suspend fun updateMessageAttachments(id: String, attachmentsJson: String?)

    @Query("DELETE FROM messages WHERE id = :id")
    suspend fun deleteMessage(id: String)

    @Query("DELETE FROM messages WHERE conversationId = :conversationId")
    suspend fun clearConversationMessages(conversationId: String)

    @Query("DELETE FROM messages WHERE conversationId = :conversationId AND createdAt >= :fromTimestamp")
    suspend fun deleteMessagesFrom(conversationId: String, fromTimestamp: Long)
}
