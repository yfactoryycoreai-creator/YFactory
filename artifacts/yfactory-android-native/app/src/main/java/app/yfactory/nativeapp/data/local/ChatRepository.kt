package app.yfactory.nativeapp.data.local

import app.yfactory.nativeapp.data.ysearch.TurnSource
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.json.Json
import java.util.UUID

class ChatRepository(private val dao: ChatDao) {

    private val json = Json { ignoreUnknownKeys = true }

    fun observeConversations(): Flow<List<ConversationEntity>> = dao.observeConversations()

    fun observeMessages(conversationId: String): Flow<List<MessageEntity>> =
        dao.observeMessages(conversationId)

    suspend fun getMessagesOnce(conversationId: String): List<MessageEntity> =
        dao.getMessagesOnce(conversationId)

    suspend fun getConversationById(id: String): ConversationEntity? =
        dao.getConversationById(id)

    suspend fun createConversation(
        firstPrompt: String,
        providerId: String,
        modelId: String,
        projectId: String? = null,
    ): ConversationEntity {
        val now = System.currentTimeMillis()
        val conversation = ConversationEntity(
            id = UUID.randomUUID().toString(),
            title = buildAutoTitle(firstPrompt),
            isPinned = false,
            providerId = providerId,
            modelId = modelId,
            createdAt = now,
            updatedAt = now,
            projectId = projectId,
        )
        dao.upsertConversation(conversation)
        return conversation
    }

    suspend fun assignConversationToProject(conversationId: String, projectId: String?) {
        dao.assignConversationToProject(conversationId, projectId)
    }

    suspend fun clearProjectFromConversations(projectId: String) {
        dao.clearProjectFromConversations(projectId)
    }

    suspend fun addMessage(
        conversationId: String,
        role: String,
        content: String,
        providerId: String? = null,
        modelId: String? = null,
        isError: Boolean = false,
        timestamp: Long = System.currentTimeMillis(),
        searchMode: String? = null,
        attachmentsJson: String? = null,
    ): MessageEntity {
        val message = MessageEntity(
            id = UUID.randomUUID().toString(),
            conversationId = conversationId,
            role = role,
            content = content,
            providerId = providerId,
            modelId = modelId,
            isError = isError,
            createdAt = timestamp,
            searchMode = searchMode,
            attachmentsJson = attachmentsJson,
        )
        dao.upsertMessage(message)
        return message
    }

    suspend fun insertFinalizedMessage(
        id: String,
        conversationId: String,
        role: String,
        content: String,
        providerId: String? = null,
        modelId: String? = null,
        isError: Boolean = false,
        timestamp: Long = System.currentTimeMillis(),
        searchMode: String? = null,
        sourcesJson: String? = null,
        followUpsJson: String? = null,
        activitySummaryJson: String? = null,
        attachmentsJson: String? = null,
        timelineStepsJson: String? = null,
    ): MessageEntity {
        val message = MessageEntity(
            id = id,
            conversationId = conversationId,
            role = role,
            content = content,
            providerId = providerId,
            modelId = modelId,
            isError = isError,
            createdAt = timestamp,
            sourcesJson = sourcesJson,
            followUpsJson = followUpsJson,
            searchMode = searchMode,
            activitySummaryJson = activitySummaryJson,
            attachmentsJson = attachmentsJson,
            timelineStepsJson = timelineStepsJson,
        )
        dao.upsertMessage(message)
        return message
    }

    suspend fun updateMessageContent(id: String, content: String, isError: Boolean = false) {
        dao.updateMessageContent(id, content, isError)
    }

    suspend fun updateMessageWithResearch(
        id: String,
        content: String,
        isError: Boolean,
        sourcesJson: String?,
        followUpsJson: String?,
        searchMode: String?,
        activitySummaryJson: String?,
        timelineStepsJson: String? = null,
    ) {
        dao.updateMessageWithResearch(
            id = id,
            content = content,
            isError = isError,
            sourcesJson = sourcesJson,
            followUpsJson = followUpsJson,
            searchMode = searchMode,
            activitySummaryJson = activitySummaryJson,
            timelineStepsJson = timelineStepsJson,
        )
    }

    suspend fun updateMessageAttachments(id: String, attachmentsJson: String?) {
        dao.updateMessageAttachments(id, attachmentsJson)
    }

    suspend fun touchConversation(id: String, providerId: String, modelId: String) {
        dao.touchConversation(id, providerId, modelId, System.currentTimeMillis())
    }

    suspend fun renameConversation(id: String, newTitle: String) {
        val cleaned = newTitle.trim().take(80)
        if (cleaned.isNotEmpty()) {
            dao.renameConversation(id, cleaned)
        }
    }

    suspend fun setPinned(id: String, pinned: Boolean) {
        dao.setConversationPinned(id, pinned)
    }

    suspend fun deleteConversation(id: String) {
        dao.deleteConversation(id)
    }

    suspend fun clearConversationMessages(conversationId: String) {
        dao.clearConversationMessages(conversationId)
    }

    suspend fun deleteMessage(id: String) {
        dao.deleteMessage(id)
    }

    suspend fun deleteMessagesFrom(conversationId: String, fromTimestamp: Long) {
        dao.deleteMessagesFrom(conversationId, fromTimestamp)
    }

    suspend fun exportConversationAsMarkdown(conversationId: String): String {
        val conv = dao.getConversationById(conversationId) ?: return ""
        val messages = dao.getMessagesOnce(conversationId)
        return buildString {
            appendLine("# ${conv.title}")
            appendLine()
            appendLine("> Modèle: `${conv.providerId} / ${conv.modelId}`")
            appendLine()
            messages.forEach { msg ->
                val label = if (msg.role == "user") "## Vous" else "## YFactory (${msg.modelId ?: conv.modelId})"
                appendLine(label)
                appendLine()
                appendLine(msg.content)
                if (!msg.sourcesJson.isNullOrBlank()) {
                    val sources = runCatching { json.decodeFromString<List<TurnSource>>(msg.sourcesJson) }.getOrDefault(emptyList())
                    if (sources.isNotEmpty()) {
                        appendLine()
                        appendLine("### Sources")
                        sources.forEach { s ->
                            val badge = if (s.isOfficial) " [Officiel]" else ""
                            appendLine("${s.index}. [${s.title}](${s.url}) — `${s.domain}`$badge")
                        }
                    }
                }
                appendLine()
                appendLine("---")
                appendLine()
            }
        }.trim()
    }

    companion object {
        fun buildAutoTitle(prompt: String): String {
            val singleLine = prompt.trim().replace(Regex("\\s+"), " ")
            if (singleLine.isEmpty()) return "Nouvelle discussion"
            return if (singleLine.length <= 48) singleLine else singleLine.take(45).trimEnd() + "…"
        }
    }
}
