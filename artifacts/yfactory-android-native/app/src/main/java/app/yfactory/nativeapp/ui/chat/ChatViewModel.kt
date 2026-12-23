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
import app.yfactory.nativeapp.data.ysearch.ActivitySummary
import app.yfactory.nativeapp.data.ysearch.CitationUtils
import app.yfactory.nativeapp.data.ysearch.FollowUpParser
import app.yfactory.nativeapp.data.ysearch.LlmJsonCaller
import app.yfactory.nativeapp.data.ysearch.TurnSource
import app.yfactory.nativeapp.data.ysearch.YSearchEngine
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
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

data class StreamingMessageState(
    val messageId: String,
    val conversationId: String,
    val content: String,
    val modelId: String,
    val providerId: String,
    val searchMode: String? = null,
    val isSearching: Boolean = false,
    val activitySummary: ActivitySummary? = null,
    val liveSources: List<TurnSource> = emptyList(),
)

@OptIn(ExperimentalCoroutinesApi::class)
class ChatViewModel(
    private val repository: ChatRepository,
    private val preferencesManager: PreferencesManager,
    val vaultManager: VaultManager,
    private val providerRouter: AiProviderRouter,
    private val ySearchEngine: YSearchEngine,
) : ViewModel() {

    private val json = Json { ignoreUnknownKeys = true }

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
        _statusBanner.value = null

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
                searchMode = currentSettings.searchMode.id,
            )
            repository.touchConversation(convId, provider.id, modelId)

            val history = repository.getMessagesOnce(convId)
                .filter { !it.isError }
                .map { ChatTurn(role = it.role, content = it.content) }

            runStreamingAssistantTurn(
                conversationId = convId,
                userPrompt = prompt,
                history = history,
                provider = provider,
                modelId = modelId,
                currentSettings = currentSettings,
                searchMode = currentSettings.searchMode,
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
        val effectiveMode = SearchMode.fromId(assistantMessage.searchMode ?: currentSettings.searchMode.id)

        streamJob = viewModelScope.launch {
            repository.deleteMessagesFrom(convId, assistantMessage.createdAt)
            val history = repository.getMessagesOnce(convId)
                .filter { !it.isError }
                .map { ChatTurn(role = it.role, content = it.content) }
            if (history.isEmpty()) return@launch
            val lastUserPrompt = history.lastOrNull { it.role == "user" }?.content.orEmpty()

            runStreamingAssistantTurn(
                conversationId = convId,
                userPrompt = lastUserPrompt,
                history = history,
                provider = provider,
                modelId = modelId,
                currentSettings = currentSettings,
                searchMode = effectiveMode,
                timestamp = System.currentTimeMillis(),
            )
        }
    }

    private suspend fun runStreamingAssistantTurn(
        conversationId: String,
        userPrompt: String,
        history: List<ChatTurn>,
        provider: AiProvider,
        modelId: String,
        currentSettings: AppSettings,
        searchMode: SearchMode,
        timestamp: Long,
    ) {
        val modeId = if (searchMode == SearchMode.OFF) null else searchMode.id
        val assistantMsg = repository.addMessage(
            conversationId = conversationId,
            role = "assistant",
            content = "",
            providerId = provider.id,
            modelId = modelId,
            isError = false,
            timestamp = timestamp,
            searchMode = modeId,
        )

        _isStreaming.value = true
        val rawBuffer = StringBuilder()
        var lastUiEmitMs = 0L
        var lastDbSaveMs = 0L
        var failedMessage: String? = null
        var currentActivity: ActivitySummary? = null
        var currentSources: List<TurnSource> = emptyList()
        var systemPromptOverride: String? = null

        _streamingState.value = StreamingMessageState(
            messageId = assistantMsg.id,
            conversationId = conversationId,
            content = "",
            modelId = modelId,
            providerId = provider.id,
            searchMode = modeId,
            isSearching = searchMode != SearchMode.OFF,
            activitySummary = if (searchMode != SearchMode.OFF) {
                ActivitySummary(
                    mode = searchMode.id,
                    headline = if (searchMode == SearchMode.DEEP) "Démarrage de la recherche approfondie…" else "Recherche sur le web…",
                )
            } else null,
        )

        try {
            // Phase 1: YSearch Web / Deep 3-Wave Engine
            if (searchMode != SearchMode.OFF && userPrompt.isNotBlank()) {
                val llmCaller: LlmJsonCaller = { sys, usr, temp, maxTok, timeout ->
                    providerRouter.completeJson(
                        provider = provider,
                        modelId = modelId,
                        settings = currentSettings,
                        systemPrompt = sys,
                        userPrompt = usr,
                        temperature = temp,
                        maxTokens = maxTok,
                        timeoutMs = timeout,
                    )
                }

                val response = ySearchEngine.search(
                    rawQuery = userPrompt,
                    mode = searchMode,
                    llmJsonCaller = if (searchMode == SearchMode.DEEP) llmCaller else null,
                    onActivityUpdate = { summary ->
                        currentActivity = summary
                        _streamingState.value = StreamingMessageState(
                            messageId = assistantMsg.id,
                            conversationId = conversationId,
                            content = "",
                            modelId = modelId,
                            providerId = provider.id,
                            searchMode = modeId,
                            isSearching = true,
                            activitySummary = summary,
                            liveSources = currentSources,
                        )
                    },
                )

                currentActivity = response.activitySummary
                currentSources = CitationUtils.buildTurnSources(response, "")
                systemPromptOverride = YSearchEngine.buildSynthesisSystemPrompt(
                    baseSystemPrompt = currentSettings.systemPrompt,
                    response = response,
                )

                _streamingState.value = StreamingMessageState(
                    messageId = assistantMsg.id,
                    conversationId = conversationId,
                    content = "",
                    modelId = modelId,
                    providerId = provider.id,
                    searchMode = modeId,
                    isSearching = false,
                    activitySummary = currentActivity,
                    liveSources = currentSources,
                )
            }

            // Phase 2: Real-time SSE synthesis streaming
            providerRouter.streamChat(
                provider = provider,
                modelId = modelId,
                history = history,
                settings = currentSettings,
                systemPromptOverride = systemPromptOverride,
            ).collect { event ->
                when (event) {
                    is StreamEvent.Delta -> {
                        rawBuffer.append(event.text)
                        val visible = if (searchMode != SearchMode.OFF) {
                            FollowUpParser.stripFollowUpMarkerStreaming(rawBuffer.toString())
                        } else {
                            rawBuffer.toString()
                        }
                        val now = System.currentTimeMillis()
                        if (now - lastUiEmitMs >= 35L) {
                            lastUiEmitMs = now
                            _streamingState.value = StreamingMessageState(
                                messageId = assistantMsg.id,
                                conversationId = conversationId,
                                content = visible,
                                modelId = modelId,
                                providerId = provider.id,
                                searchMode = modeId,
                                isSearching = false,
                                activitySummary = currentActivity,
                                liveSources = currentSources,
                            )
                        }
                        if (now - lastDbSaveMs >= 650L) {
                            lastDbSaveMs = now
                            repository.updateMessageContent(assistantMsg.id, visible, false)
                        }
                    }

                    StreamEvent.Completed -> Unit

                    is StreamEvent.Failed -> {
                        failedMessage = event.message
                    }
                }
            }
        } catch (ce: CancellationException) {
            val rawPartial = rawBuffer.toString()
            val partialVisible = if (searchMode != SearchMode.OFF) {
                FollowUpParser.stripFollowUpMarkerStreaming(rawPartial)
            } else rawPartial
            val contentToSave = partialVisible.ifBlank { "Génération interrompue." }
            val sourcesJson = currentSources.takeIf { it.isNotEmpty() }?.let { json.encodeToString(it) }
            val activityJson = currentActivity?.let { json.encodeToString(it) }
            repository.updateMessageWithResearch(
                id = assistantMsg.id,
                content = contentToSave,
                isError = false,
                sourcesJson = sourcesJson,
                followUpsJson = null,
                searchMode = modeId,
                activitySummaryJson = activityJson,
            )
            _streamingState.value = null
            _isStreaming.value = false
            throw ce
        }

        val rawFinal = rawBuffer.toString()
        val (cleanText, followUps) = if (searchMode != SearchMode.OFF) {
            FollowUpParser.extractFollowUpsAndCleanText(rawFinal)
        } else {
            rawFinal to emptyList()
        }

        val citedIndices = if (currentSources.isNotEmpty()) CitationUtils.extractCitedIndices(cleanText) else emptySet()
        val finalSources = currentSources.map { src -> src.copy(citedInText = src.index in citedIndices) }
        val sourcesJson = finalSources.takeIf { it.isNotEmpty() }?.let { json.encodeToString(it) }
        val followUpsJson = followUps.takeIf { it.isNotEmpty() }?.let { json.encodeToString(it) }
        val activityJson = currentActivity?.let { json.encodeToString(it) }

        if (failedMessage != null) {
            val contentToPersist = if (cleanText.isBlank()) {
                failedMessage.orEmpty()
            } else {
                "$cleanText\n\n---\n⚠️ $failedMessage"
            }
            repository.updateMessageWithResearch(
                id = assistantMsg.id,
                content = contentToPersist,
                isError = cleanText.isBlank(),
                sourcesJson = sourcesJson,
                followUpsJson = followUpsJson,
                searchMode = modeId,
                activitySummaryJson = activityJson,
            )
        } else {
            repository.updateMessageWithResearch(
                id = assistantMsg.id,
                content = cleanText,
                isError = false,
                sourcesJson = sourcesJson,
                followUpsJson = followUpsJson,
                searchMode = modeId,
                activitySummaryJson = activityJson,
            )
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
        private val ySearchEngine: YSearchEngine,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return ChatViewModel(repository, preferencesManager, vaultManager, providerRouter, ySearchEngine) as T
        }
    }
}
