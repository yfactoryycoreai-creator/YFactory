package app.yfactory.nativeapp.data.local

import kotlinx.coroutines.flow.Flow
import java.util.UUID

class ChatRepository(private val dao: ChatDao) {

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
        )
        dao.upsertConversation(conversation)
        return conversation
    }

    suspend fun addMessage(
        conversationId: String,
        role: String,
        content: String,
        providerId: String? = null,
        modelId: String? = null,
        isError: Boolean = false,
        timestamp: Long = System.currentTimeMillis(),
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
        )
        dao.upsertMessage(message)
        return message
    }

    suspend fun updateMessageContent(id: String, content: String, isError: Boolean = false) {
        dao.updateMessageContent(id, content, isError)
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
