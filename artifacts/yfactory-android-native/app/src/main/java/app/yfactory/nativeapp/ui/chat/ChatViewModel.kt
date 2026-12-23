package app.yfactory.nativeapp.ui.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.ChatRepository
import app.yfactory.nativeapp.data.local.ConversationEntity
import app.yfactory.nativeapp.data.local.MessageEntity
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.ChatTurn
import app.yfactory.nativeapp.data.remote.ConnectionTestResult
import app.yfactory.nativeapp.data.remote.StreamEvent
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class StreamingMessageState(
    val messageId: String,
    val conversationId: String,
    val content: String,
    val modelId: String,
    val providerId: String,
)

@OptIn(ExperimentalCoroutinesApi::class)
class ChatViewModel(
    private val repository: ChatRepository,
    private val preferencesManager: PreferencesManager,
    val vaultManager: VaultManager,
    private val providerRouter: AiProviderRouter,
) : ViewModel() {

    val settings: StateFlow<AppSettings> = preferencesManager.settingsFlow
        .stateIn(viewModelScope, SharingStarted.Eagerly, AppSettings())

    val configuredProviders: StateFlow<Set<String>> = vaultManager.configuredProviders

    val conversations: StateFlow<List<ConversationEntity>> = repository.observeConversations()
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    // Cold boot rule: start on a clean New Chat (null conversationId)
    private val _activeConversationId = MutableStateFlow<String?>(null)
    val activeConversationId: StateFlow<String?> = _activeConversationId.asStateFlow()

    val messages: StateFlow<List<MessageEntity>> = _activeConversationId
        .flatMapLatest { id ->
            if (id == null) flowOf(emptyList()) else repository.observeMessages(id)
        }
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    private val _streamingState = MutableStateFlow<StreamingMessageState?>(null)
    val streamingState: StateFlow<StreamingMessageState?> = _streamingState.asStateFlow()

    private val _isStreaming = MutableStateFlow(false)
    val isStreaming: StateFlow<Boolean> = _isStreaming.asStateFlow()

    private val _statusBanner = MutableStateFlow<String?>(null)
    val statusBanner: StateFlow<String?> = _statusBanner.asStateFlow()

    private var streamJob: Job? = null

    fun startNewChat() {
        stopGeneration()
        _activeConversationId.value = null
        _statusBanner.value = null
    }

    fun selectConversation(conversationId: String) {
        if (_activeConversationId.value == conversationId) return
        stopGeneration()
        _activeConversationId.value = conversationId
        _statusBanner.value = null
    }

    fun clearBanner() {
        _statusBanner.value = null
    }

    fun setSearchMode(mode: SearchMode) {
        viewModelScope.launch {
            preferencesManager.setSearchMode(mode)
        }
    }

    fun selectModel(provider: AiProvider, modelId: String) {
        viewModelScope.launch {
            preferencesManager.setActiveModel(provider, modelId)
        }
    }

    fun addCustomModel(provider: AiProvider, modelId: String, selectNow: Boolean = true) {
        val cleaned = modelId.trim()
        if (cleaned.isEmpty()) return
        viewModelScope.launch {
            preferencesManager.addCustomModel(provider.id, cleaned)
            if (selectNow) {
                preferencesManager.setActiveModel(provider, cleaned)
            }
        }
    }

    fun removeCustomModel(provider: AiProvider, modelId: String) {
        viewModelScope.launch {
            preferencesManager.removeCustomModel(provider.id, modelId)
        }
    }

    fun saveApiKey(provider: AiProvider, key: String) {
        vaultManager.saveApiKey(provider.id, key)
    }

    fun deleteApiKey(provider: AiProvider) {
        vaultManager.deleteApiKey(provider.id)
    }

    fun saveCustomBaseUrl(provider: AiProvider, baseUrl: String) {
        viewModelScope.launch {
            preferencesManager.setCustomBaseUrl(provider.id, baseUrl)
        }
    }

    fun saveSystemPrompt(prompt: String) {
        viewModelScope.launch {
            preferencesManager.setSystemPrompt(prompt)
        }
    }

    suspend fun testProviderConnection(
        provider: AiProvider,
        apiKeyOverride: String?,
        baseUrl: String,
    ): ConnectionTestResult {
        val currentModel = settings.value.let { s ->
            if (s.activeProvider == provider) s.activeModelId else s.modelsFor(provider).firstOrNull()
        }
        val result = providerRouter.testConnection(
            provider = provider,
            apiKeyOverride = apiKeyOverride,
            baseUrl = baseUrl,
            modelId = currentModel,
        )
        if (result.success && result.discoveredModels.isNotEmpty()) {
            preferencesManager.setFetchedModels(provider.id, result.discoveredModels)
        }
        return result
    }

    suspend fun loadLiveModels(
        provider: AiProvider,
        apiKeyOverride: String?,
        baseUrl: String,
    ): Result<Int> {
        val result = providerRouter.fetchModels(provider, apiKeyOverride, baseUrl)
        return if (result.success) {
            preferencesManager.setFetchedModels(provider.id, result.models)
            Result.success(result.models.size)
        } else {
            Result.failure(IllegalStateException(result.error ?: "Impossible de charger les modèles."))
        }
    }

    fun renameConversation(conversationId: String, title: String) {
        viewModelScope.launch {
            repository.renameConversation(conversationId, title)
        }
    }

    fun togglePin(conversation: ConversationEntity) {
        viewModelScope.launch {
            repository.setPinned(conversation.id, !conversation.isPinned)
        }
    }

    fun deleteConversation(conversationId: String) {
        viewModelScope.launch {
            if (_activeConversationId.value == conversationId) {
                startNewChat()
            }
            repository.deleteConversation(conversationId)
        }
    }

    fun clearActiveConversation() {
        val id = _activeConversationId.value ?: return
        stopGeneration()
        viewModelScope.launch {
            repository.clearConversationMessages(id)
        }
    }

    suspend fun exportActiveConversationMarkdown(): String {
        val id = _activeConversationId.value ?: return ""
        return repository.exportConversationAsMarkdown(id)
    }

    fun stopGeneration() {
        streamJob?.cancel()
        streamJob = null
        _isStreaming.value = false
    }

    fun sendMessage(rawPrompt: String) {
        val prompt = rawPrompt.trim()
        if (prompt.isEmpty()) return
        stopGeneration()

        val currentSettings = settings.value
        val provider = currentSettings.activeProvider
        val modelId = currentSettings.activeModelId.ifBlank {
            currentSettings.modelsFor(provider).firstOrNull().orEmpty()
        }

        if (currentSettings.searchMode != SearchMode.OFF) {
            _statusBanner.value = "YSearch Deep arrive dans Native Batch 2 — réponse directe active"
        } else {
            _statusBanner.value = null
        }

        streamJob = viewModelScope.launch {
            val convId = _activeConversationId.value ?: run {
                val created = repository.createConversation(
                    firstPrompt = prompt,
                    providerId = provider.id,
                    modelId = modelId,
                )
                _activeConversationId.value = created.id
                created.id
            }

            val userTs = System.currentTimeMillis()
            repository.addMessage(
                conversationId = convId,
                role = "user",
                content = prompt,
                providerId = provider.id,
                modelId = modelId,
                timestamp = userTs,
            )
            repository.touchConversation(convId, provider.id, modelId)

            val history = repository.getMessagesOnce(convId)
                .filter { !it.isError }
                .map { ChatTurn(role = it.role, content = it.content) }

            runStreamingAssistantTurn(
                conversationId = convId,
                history = history,
                provider = provider,
                modelId = modelId,
                currentSettings = currentSettings,
                timestamp = userTs + 1L,
            )
        }
    }

    fun regenerateFrom(assistantMessage: MessageEntity) {
        stopGeneration()
        val convId = assistantMessage.conversationId
        val currentSettings = settings.value
        val provider = currentSettings.activeProvider
        val modelId = currentSettings.activeModelId.ifBlank {
            currentSettings.modelsFor(provider).firstOrNull().orEmpty()
        }

        streamJob = viewModelScope.launch {
            repository.deleteMessagesFrom(convId, assistantMessage.createdAt)
            val history = repository.getMessagesOnce(convId)
                .filter { !it.isError }
                .map { ChatTurn(role = it.role, content = it.content) }
            if (history.isEmpty()) return@launch

            runStreamingAssistantTurn(
                conversationId = convId,
                history = history,
                provider = provider,
                modelId = modelId,
                currentSettings = currentSettings,
                timestamp = System.currentTimeMillis(),
            )
        }
    }

    private suspend fun runStreamingAssistantTurn(
        conversationId: String,
        history: List<ChatTurn>,
        provider: AiProvider,
        modelId: String,
        currentSettings: AppSettings,
        timestamp: Long,
    ) {
        val assistantMsg = repository.addMessage(
            conversationId = conversationId,
            role = "assistant",
            content = "",
            providerId = provider.id,
            modelId = modelId,
            isError = false,
            timestamp = timestamp,
        )

        _isStreaming.value = true
        val buffer = StringBuilder()
        var lastUiEmitMs = 0L
        var lastDbSaveMs = 0L
        var failedMessage: String? = null

        _streamingState.value = StreamingMessageState(
            messageId = assistantMsg.id,
            conversationId = conversationId,
            content = "",
            modelId = modelId,
            providerId = provider.id,
        )

        try {
            providerRouter.streamChat(
                provider = provider,
                modelId = modelId,
                history = history,
                settings = currentSettings,
            ).collect { event ->
                when (event) {
                    is StreamEvent.Delta -> {
                        buffer.append(event.text)
                        val now = System.currentTimeMillis()
                        // Smooth ~35ms UI cadence for crisp 120fps streaming without frame drops
                        if (now - lastUiEmitMs >= 35L) {
                            lastUiEmitMs = now
                            _streamingState.value = StreamingMessageState(
                                messageId = assistantMsg.id,
                                conversationId = conversationId,
                                content = buffer.toString(),
                                modelId = modelId,
                                providerId = provider.id,
                            )
                        }
                        if (now - lastDbSaveMs >= 650L) {
                            lastDbSaveMs = now
                            repository.updateMessageContent(assistantMsg.id, buffer.toString(), false)
                        }
                    }

                    StreamEvent.Completed -> Unit

                    is StreamEvent.Failed -> {
                        failedMessage = event.message
                    }
                }
            }
        } catch (ce: CancellationException) {
            // User tapped Stop — persist partial output cleanly
            val partial = buffer.toString()
            if (partial.isNotBlank()) {
                repository.updateMessageContent(assistantMsg.id, partial, false)
            } else {
                repository.updateMessageContent(assistantMsg.id, "Génération interrompue.", false)
            }
            _streamingState.value = null
            _isStreaming.value = false
            throw ce
        }

        val finalText = buffer.toString()
        if (failedMessage != null) {
            val contentToPersist = if (finalText.isBlank()) {
                failedMessage.orEmpty()
            } else {
                "$finalText\n\n---\n⚠️ $failedMessage"
            }
            repository.updateMessageContent(assistantMsg.id, contentToPersist, isError = finalText.isBlank())
        } else {
            repository.updateMessageContent(assistantMsg.id, finalText, isError = false)
        }
        repository.touchConversation(conversationId, provider.id, modelId)
        _streamingState.value = null
        _isStreaming.value = false
    }

    class Factory(
        private val repository: ChatRepository,
        private val preferencesManager: PreferencesManager,
        private val vaultManager: VaultManager,
        private val providerRouter: AiProviderRouter,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return ChatViewModel(repository, preferencesManager, vaultManager, providerRouter) as T
        }
    }
}
