package app.yfactory.nativeapp.data.local

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "messages",
    foreignKeys = [
        ForeignKey(
            entity = ConversationEntity::class,
            parentColumns = ["id"],
            childColumns = ["conversationId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [
        Index(value = ["conversationId", "createdAt"]),
    ],
)
@androidx.compose.runtime.Immutable
data class MessageEntity(
    @PrimaryKey val id: String,
    val conversationId: String,
    val role: String, // "user" | "assistant" | "system"
    val content: String,
    val providerId: String? = null,
    val modelId: String? = null,
    val isError: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val sourcesJson: String? = null,
    val followUpsJson: String? = null,
    val searchMode: String? = null,
    val activitySummaryJson: String? = null,
    val attachmentsJson: String? = null,
    val timelineStepsJson: String? = null,
)
