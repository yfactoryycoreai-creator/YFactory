package app.yfactory.nativeapp.ui.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import app.yfactory.nativeapp.data.agent.AgentOrchestrator
import app.yfactory.nativeapp.data.agent.AgentTaskLog
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.ChatRepository
import app.yfactory.nativeapp.data.local.ConversationEntity
import app.yfactory.nativeapp.data.local.MemoryEntity
import app.yfactory.nativeapp.data.local.MessageEntity
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.ProjectEntity
import app.yfactory.nativeapp.data.local.ProviderRepository
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.model.ProviderCatalog
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.ChatAttachment
import app.yfactory.nativeapp.data.remote.ChatTurn
import app.yfactory.nativeapp.data.remote.ConnectionTestResult
import app.yfactory.nativeapp.data.remote.ProviderRouter
import app.yfactory.nativeapp.data.remote.ProviderRoutingConfig
import app.yfactory.nativeapp.data.remote.StreamEvent
import app.yfactory.nativeapp.data.ysearch.ActivityStep
import app.yfactory.nativeapp.data.ysearch.ActivitySummary
import app.yfactory.nativeapp.data.ysearch.CitationUtils
import app.yfactory.nativeapp.data.ysearch.FollowUpParser
import app.yfactory.nativeapp.data.ysearch.LlmJsonCaller
import app.yfactory.nativeapp.data.ysearch.TurnSource
import app.yfactory.nativeapp.data.ysearch.YSearchEngine
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.util.UUID

@androidx.compose.runtime.Immutable
data class StreamingMessageState(
    val messageId: String,
    val conversationId: String,
    val content: String,
    val modelId: String,
    val providerId: String,
    val searchMode: String? = null,
    val isSearching: Boolean = false,
    val isCodeVideo: Boolean = false,
    val activitySummary: ActivitySummary? = null,
    val timelineSteps: List<app.yfactory.nativeapp.data.remote.TimelineStep> = emptyList(),
    val liveSources: List<TurnSource> = emptyList(),
    val liveAttachments: List<ChatAttachment> = emptyList(),
)

@OptIn(ExperimentalCoroutinesApi::class)
class ChatViewModel(
    private val repository: ChatRepository,
    private val preferencesManager: PreferencesManager,
    val vaultManager: VaultManager,
    private val providerRouter: AiProviderRouter,
    private val ySearchEngine: YSearchEngine,
    val batch4Repository: Batch4Repository,
    val agentOrchestrator: AgentOrchestrator,
    val providerRepository: ProviderRepository? = null,
) : ViewModel() {

    private val json = Json { ignoreUnknownKeys = true }

    private val _loadedSettings = MutableStateFlow<AppSettings?>(null)
    /** Null until DataStore emits the persisted settings snapshot (prevents startup auth-gate flash). */
    val loadedSettings: StateFlow<AppSettings?> = _loadedSettings.asStateFlow()

    private val _settings = MutableStateFlow(AppSettings())
    val settings: StateFlow<AppSettings> = _settings.asStateFlow()

    private var hydratedLastConversation = false

    init {
        viewModelScope.launch {
            preferencesManager.settingsFlow.collect { latest ->
                _settings.value = latest
                _loadedSettings.value = latest
                if (!hydratedLastConversation && latest.lastActiveConversationId.isNotBlank()) {
                    hydratedLastConversation = true
                    val existing = repository.getConversationById(latest.lastActiveConversationId)
                    if (existing != null && _activeConversationId.value == null) {
                        _activeConversationId.value = existing.id
                    }
                }
            }
        }
    }

    val configuredProviders: StateFlow<Set<String>> = vaultManager.configuredProviders

    val conversations: StateFlow<List<ConversationEntity>> = repository.observeConversations()
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val projects: StateFlow<List<ProjectEntity>> = batch4Repository.observeProjects()
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    val agentTaskLogs: StateFlow<List<AgentTaskLog>> = agentOrchestrator.taskLogs

    private val _activeConversationId = MutableStateFlow<String?>(null)
    val activeConversationId: StateFlow<String?> = _activeConversationId.asStateFlow()

    // Active project for new chats started inside a Project folder
    private val _pendingProjectId = MutableStateFlow<String?>(null)
    val pendingProjectId: StateFlow<String?> = _pendingProjectId.asStateFlow()

    val messages: StateFlow<List<MessageEntity>> = _activeConversationId
        .flatMapLatest { id ->
            if (id == null) flowOf(emptyList()) else repository.observeMessages(id)
        }
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    private val _pendingAttachments = MutableStateFlow<List<ChatAttachment>>(emptyList())
    val pendingAttachments: StateFlow<List<ChatAttachment>> = _pendingAttachments.asStateFlow()

    private val _streamingState = MutableStateFlow<StreamingMessageState?>(null)
    val streamingState: StateFlow<StreamingMessageState?> = _streamingState.asStateFlow()

    private val _isStreaming = MutableStateFlow(false)
    val isStreaming: StateFlow<Boolean> = _isStreaming.asStateFlow()

    private val _statusBanner = MutableStateFlow<String?>(null)
    val statusBanner: StateFlow<String?> = _statusBanner.asStateFlow()

    private val _linkedStory = MutableStateFlow<app.yfactory.nativeapp.data.local.StoryEntity?>(null)
    val linkedStory: StateFlow<app.yfactory.nativeapp.data.local.StoryEntity?> = _linkedStory.asStateFlow()

    private var streamJob: Job? = null
    private var bannerJob: Job? = null
    private var autoMemoryCounter = 0

    fun startNewChat(projectId: String? = null) {
        stopGeneration()
        _activeConversationId.value = null
        _pendingProjectId.value = projectId
        _pendingAttachments.value = emptyList()
        clearBanner()
        viewModelScope.launch { preferencesManager.setLastActiveConversation(null) }
    }

    fun selectConversation(conversationId: String) {
        if (_activeConversationId.value == conversationId) return
        stopGeneration()
        _activeConversationId.value = conversationId
        _pendingProjectId.value = null
        clearBanner()
        viewModelScope.launch { preferencesManager.setLastActiveConversation(conversationId) }
    }

    fun saveScrollPosition(index: Int, offset: Int) {
        viewModelScope.launch { preferencesManager.setLastScrollPosition(index, offset) }
    }

    fun setComposerImageMode(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setComposerImageMode(enabled) }
    }

    fun setComposerStoriesMode(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setComposerStoriesMode(enabled) }
    }

    fun setComposerConnectorsMode(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setComposerConnectorsMode(enabled) }
    }

    fun selectLinkedStory(story: app.yfactory.nativeapp.data.local.StoryEntity?) {
        _linkedStory.value = story
        if (story != null) {
            viewModelScope.launch { preferencesManager.setAgentConnectStories(true) }
        }
    }

    fun saveChatDraft(draft: String) {
        viewModelScope.launch {
            preferencesManager.setChatDraftText(draft)
        }
    }

    fun addAttachment(attachment: ChatAttachment) {
        _pendingAttachments.value = _pendingAttachments.value + attachment
    }

    fun addAttachments(attachments: List<ChatAttachment>) {
        if (attachments.isEmpty()) return
        _pendingAttachments.value = _pendingAttachments.value + attachments
    }

    fun removeAttachment(id: String) {
        _pendingAttachments.value = _pendingAttachments.value.filterNot { it.id == id }
    }

    fun clearBanner() {
        bannerJob?.cancel()
        bannerJob = null
        _statusBanner.value = null
    }

    fun showBanner(message: String) {
        bannerJob?.cancel()
        _statusBanner.value = message
        bannerJob = viewModelScope.launch {
            kotlinx.coroutines.delay(4_200L)
            if (_statusBanner.value == message) {
                _statusBanner.value = null
            }
        }
    }

    fun setSearchMode(mode: SearchMode) {
        viewModelScope.launch {
            preferencesManager.setSearchMode(mode)
        }
    }

    fun setAgentEnabled(enabled: Boolean) {
        viewModelScope.launch {
            preferencesManager.setAgentEnabled(enabled)
            if (enabled) {
                preferencesManager.setAgentFullAccess(true)
            }
        }
    }

    fun setAgentFullAccess(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setAgentFullAccess(enabled) }
    }

    fun setAgentAllowImage(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setAgentAllowImage(enabled) }
    }

    fun setAgentConnectStories(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setAgentConnectStories(enabled) }
    }

    fun setAgentAllowVideo(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setAgentAllowVideo(enabled) }
    }

    fun setAgentAllowSearch(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setAgentAllowSearch(enabled) }
    }

    fun setAgentAllowYApps(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setAgentAllowYApps(enabled) }
    }

    fun setAgentAllowYNotes(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setAgentAllowYNotes(enabled) }
    }

    fun setAgentAllowConnectors(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setAgentAllowConnectors(enabled) }
    }

    fun setAutoMemoryEnabled(enabled: Boolean) {
        viewModelScope.launch { preferencesManager.setAutoMemoryEnabled(enabled) }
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

    fun saveRoutingConfig(config: ProviderRoutingConfig) {
        viewModelScope.launch {
            preferencesManager.setRoutingConfig(config)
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

    fun assignConversationToProject(conversationId: String, projectId: String?) {
        viewModelScope.launch {
            repository.assignConversationToProject(conversationId, projectId)
            val label = if (projectId == null) "Retiré du projet." else "Ajouté au projet."
            _statusBanner.value = label
        }
    }

    fun togglePin(conversation: ConversationEntity) {
        viewModelScope.launch {
            repository.setPinned(conversation.id, !conversation.isPinned)
        }
    }

    fun pinConversations(conversationIds: Set<String>, pinned: Boolean) {
        if (conversationIds.isEmpty()) return
        viewModelScope.launch {
            conversationIds.forEach { id -> repository.setPinned(id, pinned) }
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

    fun deleteConversations(conversationIds: Set<String>) {
        if (conversationIds.isEmpty()) return
        viewModelScope.launch {
            if (_activeConversationId.value in conversationIds) {
                startNewChat()
            }
            conversationIds.forEach { id -> repository.deleteConversation(id) }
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

    suspend fun exportConversationMarkdownById(conversationId: String): String {
        return repository.exportConversationAsMarkdown(conversationId)
    }

    fun stopGeneration() {
        streamJob?.cancel()
        streamJob = null
        _isStreaming.value = false
    }

    override fun onCleared() {
        super.onCleared()
        streamJob?.cancel()
        streamJob = null
        bannerJob?.cancel()
        bannerJob = null
    }

    fun sendMessage(rawPrompt: String, forceImage: Boolean = false) {
        val prompt = rawPrompt.trim()
        val attachmentsSnap = _pendingAttachments.value
        if (prompt.isEmpty() && attachmentsSnap.isEmpty()) return
        stopGeneration()

        val effectivePrompt = prompt.ifBlank {
            if (attachmentsSnap.any { it.kind == "image" }) "Analyse cette image." else "Analyse ce fichier."
        }
        _pendingAttachments.value = emptyList()

        val currentSettings = settings.value
        val provider = currentSettings.activeProvider
        val modelId = currentSettings.activeModelId.ifBlank {
            currentSettings.modelsFor(provider).firstOrNull().orEmpty()
        }
        _statusBanner.value = null
        viewModelScope.launch { preferencesManager.setChatDraftText("") }

        val attachmentsJson = attachmentsSnap.takeIf { it.isNotEmpty() }?.let { json.encodeToString(it) }

        streamJob = viewModelScope.launch {
            val convId = _activeConversationId.value ?: run {
                val created = repository.createConversation(
                    firstPrompt = effectivePrompt,
                    providerId = provider.id,
                    modelId = modelId,
                    projectId = _pendingProjectId.value,
                )
                _activeConversationId.value = created.id
                preferencesManager.setLastActiveConversation(created.id)
                created.id
            }

            val userTs = System.currentTimeMillis()
            repository.addMessage(
                conversationId = convId,
                role = "user",
                content = effectivePrompt,
                providerId = provider.id,
                modelId = modelId,
                timestamp = userTs,
                searchMode = currentSettings.searchMode.id,
                attachmentsJson = attachmentsJson,
            )
            repository.touchConversation(convId, provider.id, modelId)

            val history = repository.getMessagesOnce(convId)
                .filter { !it.isError }
                .map { msg ->
                    val atts = if (!msg.attachmentsJson.isNullOrBlank()) {
                        runCatching { json.decodeFromString<List<ChatAttachment>>(msg.attachmentsJson) }.getOrDefault(emptyList())
                    } else emptyList()
                    ChatTurn(role = msg.role, content = msg.content, attachments = atts)
                }

            runStreamingAssistantTurn(
                conversationId = convId,
                userPrompt = effectivePrompt,
                history = history,
                provider = provider,
                modelId = modelId,
                currentSettings = currentSettings,
                searchMode = currentSettings.searchMode,
                agentEnabled = currentSettings.agentEnabled,
                forceImage = forceImage,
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
        val effectiveAgent = currentSettings.agentEnabled || effectiveMode == SearchMode.AGENT

        streamJob = viewModelScope.launch {
            repository.deleteMessagesFrom(convId, assistantMessage.createdAt)
            val history = repository.getMessagesOnce(convId)
                .filter { !it.isError }
                .map { msg ->
                    val atts = if (!msg.attachmentsJson.isNullOrBlank()) {
                        runCatching { json.decodeFromString<List<ChatAttachment>>(msg.attachmentsJson) }.getOrDefault(emptyList())
                    } else emptyList()
                    ChatTurn(role = msg.role, content = msg.content, attachments = atts)
                }
            if (history.isEmpty()) return@launch
            val lastUserPrompt = history.lastOrNull { it.role == "user" }?.content.orEmpty()

            runStreamingAssistantTurn(
                conversationId = convId,
                userPrompt = lastUserPrompt,
                history = history,
                provider = provider,
                modelId = modelId,
                currentSettings = currentSettings,
                searchMode = if (effectiveMode == SearchMode.AGENT) SearchMode.OFF else effectiveMode,
                agentEnabled = effectiveAgent,
                timestamp = System.currentTimeMillis(),
            )
        }
    }

    fun deleteMessage(messageId: String) {
        viewModelScope.launch {
            if (_streamingState.value?.messageId == messageId) {
                stopGeneration()
                _streamingState.value = null
            }
            repository.deleteMessage(messageId)
        }
    }

    fun editUserMessageAndRegenerate(userMessage: MessageEntity, newContent: String) {
        val cleaned = newContent.trim()
        if (cleaned.isEmpty()) return
        stopGeneration()
        val convId = userMessage.conversationId
        val currentSettings = settings.value
        val provider = currentSettings.activeProvider
        val modelId = currentSettings.activeModelId.ifBlank {
            currentSettings.modelsFor(provider).firstOrNull().orEmpty()
        }
        val effectiveMode = SearchMode.fromId(userMessage.searchMode ?: currentSettings.searchMode.id)
        val effectiveAgent = currentSettings.agentEnabled || effectiveMode == SearchMode.AGENT

        streamJob = viewModelScope.launch {
            // Update the edited user message, remove all subsequent messages after this turn, and regenerate cleanly
            repository.updateMessageContent(userMessage.id, cleaned, isError = false)
            repository.deleteMessagesFrom(convId, userMessage.createdAt + 1L)
            val history = repository.getMessagesOnce(convId)
                .filter { !it.isError }
                .map { msg ->
                    val atts = if (!msg.attachmentsJson.isNullOrBlank()) {
                        runCatching { json.decodeFromString<List<ChatAttachment>>(msg.attachmentsJson) }.getOrDefault(emptyList())
                    } else emptyList()
                    ChatTurn(role = msg.role, content = msg.content, attachments = atts)
                }
            if (history.isEmpty()) return@launch
            repository.touchConversation(convId, provider.id, modelId)

            runStreamingAssistantTurn(
                conversationId = convId,
                userPrompt = cleaned,
                history = history,
                provider = provider,
                modelId = modelId,
                currentSettings = currentSettings,
                searchMode = if (effectiveMode == SearchMode.AGENT) SearchMode.OFF else effectiveMode,
                agentEnabled = effectiveAgent,
                timestamp = System.currentTimeMillis(),
            )
        }
    }

    private suspend fun buildEffectiveBaseSystemPrompt(
        conversationId: String,
        currentSettings: AppSettings,
    ): String {
        val parts = mutableListOf<String>()
        parts.add(currentSettings.systemPrompt)

        // Inject linked story context if the user linked a story from Mes histoires
        val linked = _linkedStory.value
        if (linked != null) {
            parts.add(
                "LINKED STORY CONTEXT (« ${linked.title} » | genre: ${linked.genre} | style: ${linked.visualStyle}):\n" +
                    linked.topic.take(1200),
            )
        }

        // Inject Project instructions if conversation belongs to a Project
        val conv = repository.getConversationById(conversationId)
        val project = conv?.projectId?.let { batch4Repository.getProjectById(it) }
        if (project != null && project.instructions.isNotBlank()) {
            parts.add("PROJECT CONTEXT (« ${project.name} »):\n${project.instructions.trim()}")
        }

        // Inject active Skills for Chat + Global
        val skillsBlock = batch4Repository.buildSkillsSystemDirective("chat")
        if (skillsBlock.isNotBlank()) {
            parts.add(skillsBlock)
        }

        // Inject active Local Memory facts
        val memoryBlock = batch4Repository.buildMemorySystemDirective()
        if (memoryBlock.isNotBlank()) {
            parts.add(memoryBlock)
        }

        return parts.joinToString("\n\n")
    }

    private suspend fun runStreamingAssistantTurn(
        conversationId: String,
        userPrompt: String,
        history: List<ChatTurn>,
        provider: AiProvider,
        modelId: String,
        currentSettings: AppSettings,
        searchMode: SearchMode,
        agentEnabled: Boolean = false,
        forceImage: Boolean = false,
        timestamp: Long,
    ) {
        val isCodeVideo = CodeVideoEngine.isCodeVideoPrompt(userPrompt)
        val effectiveSearchMode = if (searchMode == SearchMode.AGENT) SearchMode.OFF else searchMode
        val effectiveAgent = agentEnabled || searchMode == SearchMode.AGENT
        val modeId = when {
            isCodeVideo -> "code_video"
            effectiveSearchMode != SearchMode.OFF -> effectiveSearchMode.id
            effectiveAgent || forceImage -> SearchMode.AGENT.id
            else -> null
        }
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
        val timelineAcc = app.yfactory.nativeapp.data.remote.TimelineAccumulator()
        var lastUiEmitMs = 0L
        var hasUnflushedDelta = false
        var failedMessage: String? = null
        var currentActivity: ActivitySummary? = null
        var currentSources: List<TurnSource> = emptyList()
        var currentAttachments: List<ChatAttachment> = emptyList()
        val effectiveBasePrompt = buildEffectiveBaseSystemPrompt(conversationId, currentSettings)
        val agentAwareBase = if (effectiveAgent) {
            "$effectiveBasePrompt\n\n${AgentOrchestrator.buildMobileAgentSystemPrompt(currentSettings.languageCode)}"
        } else {
            effectiveBasePrompt
        }
        var systemPromptOverride: String? = if (isCodeVideo) {
            CodeVideoEngine.buildSystemPrompt(agentAwareBase, currentSettings.languageCode)
        } else {
            agentAwareBase
        }

        fun publishStreamingState(
            visibleContent: String,
            activeProviderId: String = provider.id,
            activeModelId: String = modelId,
            searching: Boolean = false,
        ) {
            _streamingState.value = StreamingMessageState(
                messageId = assistantMsg.id,
                conversationId = conversationId,
                content = visibleContent,
                modelId = activeModelId,
                providerId = activeProviderId,
                searchMode = modeId,
                isSearching = searching,
                isCodeVideo = isCodeVideo,
                activitySummary = currentActivity?.takeIf { it.steps.isNotEmpty() },
                timelineSteps = timelineAcc.snapshot(),
                liveSources = currentSources,
                liveAttachments = currentAttachments,
            )
        }

        // Strict Truth Rule: NEVER inject fake empty "Agent IA : analyse des outils…" steps!
        publishStreamingState(
            visibleContent = "",
            searching = effectiveSearchMode != SearchMode.OFF || effectiveAgent || forceImage,
        )

        try {
            // Direct inline Image Generation mode when composer `Image` pill is ON (works with 0 text LLM keys via Pollinations)
            if (forceImage && userPrompt.isNotBlank()) {
                val imgStepId = "img_${UUID.randomUUID().toString().take(8)}"
                timelineAcc.ingest(
                    app.yfactory.nativeapp.data.remote.NormalizedStreamEvent.ToolStart(
                        id = imgStepId,
                        toolName = "generate_image",
                        title = "Image · ${userPrompt.take(64)}",
                        category = "image",
                        inputSummary = userPrompt.take(300),
                    ),
                )
                publishStreamingState(visibleContent = "", searching = true)
                val imgRes = agentOrchestrator.generateInlineImage(
                    prompt = userPrompt,
                    settings = currentSettings,
                )
                imgRes.fold(
                    onSuccess = { att ->
                        currentAttachments = listOf(att)
                        timelineAcc.ingest(
                            app.yfactory.nativeapp.data.remote.NormalizedStreamEvent.ToolEnd(
                                id = imgStepId,
                                toolName = "generate_image",
                                title = "Image générée · ${att.textContent ?: "Auto"}",
                                category = "image",
                                outputSummary = "Image enregistrée (${att.textContent ?: "Auto"})",
                                isError = false,
                            ),
                        )
                        val finalSteps = timelineAcc.finalizeAll()
                        val summaryText = "Voici l'image générée pour **« ${userPrompt.take(120)} »** (${att.textContent ?: "Auto"})."
                        repository.updateMessageAttachments(assistantMsg.id, json.encodeToString(currentAttachments))
                        repository.updateMessageWithResearch(
                            id = assistantMsg.id,
                            content = summaryText,
                            isError = false,
                            sourcesJson = null,
                            followUpsJson = null,
                            searchMode = modeId,
                            activitySummaryJson = null,
                            timelineStepsJson = app.yfactory.nativeapp.data.remote.TimelineAccumulator.encodeSteps(finalSteps),
                        )
                        repository.touchConversation(conversationId, provider.id, modelId)
                        _streamingState.value = null
                        _isStreaming.value = false
                        return
                    },
                    onFailure = { err ->
                        timelineAcc.ingest(
                            app.yfactory.nativeapp.data.remote.NormalizedStreamEvent.ToolEnd(
                                id = imgStepId,
                                toolName = "generate_image",
                                title = "Image · échec",
                                category = "image",
                                outputSummary = err.message?.take(200),
                                isError = true,
                            ),
                        )
                        val finalSteps = timelineAcc.finalizeAll()
                        repository.updateMessageWithResearch(
                            id = assistantMsg.id,
                            content = err.message ?: "Impossible de générer l'image.",
                            isError = true,
                            sourcesJson = null,
                            followUpsJson = null,
                            searchMode = modeId,
                            activitySummaryJson = null,
                            timelineStepsJson = app.yfactory.nativeapp.data.remote.TimelineAccumulator.encodeSteps(finalSteps),
                        )
                        _streamingState.value = null
                        _isStreaming.value = false
                        return
                    },
                )
            }

            // Phase 1a: YSearch Web / Deep 3-Wave Engine (independent of Agent IA!)
            if ((effectiveSearchMode == SearchMode.WEB || effectiveSearchMode == SearchMode.DEEP) && userPrompt.isNotBlank()) {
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
                    mode = effectiveSearchMode,
                    llmJsonCaller = if (effectiveSearchMode == SearchMode.DEEP) llmCaller else null,
                    enabledSources = currentSettings.ysearchEnabledSources,
                    onActivityUpdate = { summary ->
                        currentActivity = summary
                        summary.steps.forEach { st ->
                            val cat = when (st.type) {
                                "web_search" -> "search"
                                "page_read" -> "file"
                                "planning", "thinking" -> "thinking"
                                else -> "search"
                            }
                            if (st.status == "running") {
                                timelineAcc.ingest(
                                    app.yfactory.nativeapp.data.remote.NormalizedStreamEvent.ToolStart(
                                        id = st.id,
                                        toolName = st.type,
                                        title = st.label,
                                        category = cat,
                                        inputSummary = st.domain ?: st.url,
                                    ),
                                )
                            } else {
                                timelineAcc.ingest(
                                    app.yfactory.nativeapp.data.remote.NormalizedStreamEvent.ToolEnd(
                                        id = st.id,
                                        toolName = st.type,
                                        title = st.label,
                                        category = cat,
                                        outputSummary = st.detail ?: st.domain,
                                        isError = st.status == "error",
                                    ),
                                )
                            }
                        }
                        publishStreamingState(visibleContent = "", searching = true)
                    },
                )

                currentActivity = response.activitySummary
                response.activitySummary.steps.forEach { st ->
                    val cat = when (st.type) {
                        "web_search" -> "search"
                        "page_read" -> "file"
                        else -> "search"
                    }
                    timelineAcc.ingest(
                        app.yfactory.nativeapp.data.remote.NormalizedStreamEvent.ToolEnd(
                            id = st.id,
                            toolName = st.type,
                            title = st.label,
                            category = cat,
                            outputSummary = st.detail ?: st.domain,
                            isError = st.status == "error",
                        ),
                    )
                }
                currentSources = CitationUtils.buildTurnSources(response, "")
                val synthesisPrompt = YSearchEngine.buildSynthesisSystemPrompt(
                    baseSystemPrompt = agentAwareBase,
                    response = response,
                )
                systemPromptOverride = if (isCodeVideo) {
                    CodeVideoEngine.buildSystemPrompt(synthesisPrompt, currentSettings.languageCode)
                } else {
                    synthesisPrompt
                }
            }

            // Phase 1b: Real Full-Permission Agent IA multi-step tool loop (runs independently OR combined with Web/Deep)
            if (effectiveAgent && !isCodeVideo && userPrompt.isNotBlank()) {
                val agentResult = agentOrchestrator.runToolLoop(
                    userPrompt = userPrompt,
                    provider = provider,
                    modelId = modelId,
                    settings = currentSettings,
                    onStepUpdate = { _ ->
                        publishStreamingState(visibleContent = "", searching = true)
                    },
                    onTimelineEvent = { ev ->
                        timelineAcc.ingest(ev)
                        publishStreamingState(visibleContent = "", searching = true)
                    },
                )
                if (agentResult.generatedAttachments.isNotEmpty()) {
                    currentAttachments = currentAttachments + agentResult.generatedAttachments
                    repository.updateMessageAttachments(assistantMsg.id, json.encodeToString(currentAttachments))
                }
                if (agentResult.sources.isNotEmpty()) {
                    val existingUrls = currentSources.map { it.url.lowercase() }.toSet()
                    currentSources = currentSources + agentResult.sources.filter { it.url.lowercase() !in existingUrls }
                }
                if (agentResult.contextNotes.isNotBlank()) {
                    val baseForAgent = systemPromptOverride ?: agentAwareBase
                    systemPromptOverride = "$baseForAgent\n\n${agentResult.contextNotes}"
                }
            }

            publishStreamingState(visibleContent = "", searching = false)

            // Phase 2: Intelligent task routing + multi-key rotation + up to 3-hop failover SSE streaming
            val routingConfig = currentSettings.routingConfig
            val detectedTask = ProviderRouter.detectTaskType(
                messages = history,
                isDeepSearch = effectiveSearchMode == SearchMode.DEEP,
                hasTools = effectiveAgent,
            )
            val attemptPlan = ProviderRouter.buildAttemptPlan(
                config = routingConfig,
                primaryProviderId = provider.id,
                primaryModelId = modelId,
                taskType = detectedTask,
            )

            outer@ for ((planIdx, targetPair) in attemptPlan.withIndex()) {
                val (targetProviderId, targetModelId) = targetPair
                val targetAiProvider = ProviderCatalog.resolveAiProvider(targetProviderId)
                    ?: AiProvider.fromId(targetProviderId)
                val keyPool = providerRepository?.getDecryptedKeysInOrder(targetProviderId, chatOnly = true)
                    .orEmpty()
                    .ifEmpty { listOfNotNull(vaultManager.getApiKey(targetAiProvider.id)) }
                val effectiveKeys = if (keyPool.isNotEmpty()) keyPool else listOf("")

                for ((keyIdx, candidateKey) in effectiveKeys.withIndex()) {
                    failedMessage = null
                    val flow = if (candidateKey.isNotBlank()) {
                        providerRouter.streamChatWithExplicitKey(
                            provider = targetAiProvider,
                            modelId = targetModelId,
                            apiKey = candidateKey,
                            baseUrl = currentSettings.effectiveBaseUrl(targetAiProvider),
                            history = history,
                            systemPrompt = systemPromptOverride ?: currentSettings.systemPrompt,
                        )
                    } else {
                        providerRouter.streamChat(
                            provider = targetAiProvider,
                            modelId = targetModelId,
                            history = history,
                            settings = currentSettings,
                            systemPromptOverride = systemPromptOverride,
                        )
                    }

                    fun flushStreamingUi(force: Boolean) {
                        if (!hasUnflushedDelta && !force) return
                        val now = System.currentTimeMillis()
                        if (!force && now - lastUiEmitMs < STREAM_UI_BATCH_MS) return
                        lastUiEmitMs = now
                        hasUnflushedDelta = false
                        val rawSnapshot = rawBuffer.toString()
                        val visible = if (searchMode == SearchMode.WEB || searchMode == SearchMode.DEEP) {
                            FollowUpParser.stripFollowUpMarkerStreaming(rawSnapshot)
                        } else {
                            rawSnapshot
                        }
                        publishStreamingState(
                            visibleContent = visible,
                            activeProviderId = targetAiProvider.id,
                            activeModelId = targetModelId,
                            searching = false,
                        )
                    }

                    flow.collect { event ->
                        when (event) {
                            is StreamEvent.ThinkingDelta -> {
                                timelineAcc.ingest(
                                    app.yfactory.nativeapp.data.remote.NormalizedStreamEvent.ThinkingDelta(event.text),
                                )
                                hasUnflushedDelta = true
                                flushStreamingUi(force = false)
                            }

                            is StreamEvent.Delta -> {
                                timelineAcc.ingest(
                                    app.yfactory.nativeapp.data.remote.NormalizedStreamEvent.AnswerDelta(event.text),
                                )
                                rawBuffer.append(event.text)
                                hasUnflushedDelta = true
                                // Frame-synced batching (~24ms) so Compose never recomposes per token
                                flushStreamingUi(force = false)
                            }

                            StreamEvent.Completed -> {
                                flushStreamingUi(force = true)
                            }

                            is StreamEvent.Failed -> {
                                failedMessage = event.message
                            }
                        }
                    }

                    if (failedMessage == null || rawBuffer.isNotEmpty()) {
                        break@outer
                    }
                    val (recoverable, reason) = ProviderRouter.isRecoverableError(null, failedMessage)
                    if (!recoverable) break@outer

                    if (keyIdx < effectiveKeys.lastIndex) {
                        _statusBanner.value = "Rotation vers clé de secours #${keyIdx + 2} (${targetAiProvider.shortName})…"
                        continue
                    }
                    ProviderRouter.recordCooldown(targetProviderId, targetModelId, reason, routingConfig.cooldownMinutes)
                    if (planIdx < attemptPlan.lastIndex) {
                        val nextTarget = attemptPlan[planIdx + 1]
                        _statusBanner.value = "Basculement auto → ${nextTarget.first} (${nextTarget.second}) [$reason]"
                    }
                }
            }
        } catch (ce: CancellationException) {
            // Persist partial streamed response inside NonCancellable so Stop/exit never skips DB cleanup or leaves stale streaming UI
            withContext(NonCancellable) {
                val rawPartial = rawBuffer.toString()
                val partialVisible = if (searchMode == SearchMode.WEB || searchMode == SearchMode.DEEP) {
                    FollowUpParser.stripFollowUpMarkerStreaming(rawPartial)
                } else rawPartial
                val contentToSave = partialVisible.ifBlank { "Génération interrompue." }
                val sourcesJson = currentSources.takeIf { it.isNotEmpty() }?.let { json.encodeToString(it) }
                val finalSteps = timelineAcc.finalizeAll()
                val timelineJson = app.yfactory.nativeapp.data.remote.TimelineAccumulator.encodeSteps(finalSteps)
                val activityJson = currentActivity?.takeIf { it.steps.isNotEmpty() }?.let { json.encodeToString(it) }
                if (currentAttachments.isNotEmpty()) {
                    repository.updateMessageAttachments(assistantMsg.id, json.encodeToString(currentAttachments))
                }
                repository.updateMessageWithResearch(
                    id = assistantMsg.id,
                    content = contentToSave,
                    isError = false,
                    sourcesJson = sourcesJson,
                    followUpsJson = null,
                    searchMode = modeId,
                    activitySummaryJson = activityJson,
                    timelineStepsJson = timelineJson,
                )
                _streamingState.value = null
                _isStreaming.value = false
            }
            throw ce
        }

        val rawFinal = rawBuffer.toString()
        val (cleanText, followUps) = if (searchMode == SearchMode.WEB || searchMode == SearchMode.DEEP) {
            FollowUpParser.extractFollowUpsAndCleanText(rawFinal)
        } else {
            rawFinal to emptyList()
        }

        val citedIndices = if (currentSources.isNotEmpty()) CitationUtils.extractCitedIndices(cleanText) else emptySet()
        val finalSources = currentSources.map { src -> src.copy(citedInText = src.index in citedIndices) }
        val sourcesJson = finalSources.takeIf { it.isNotEmpty() }?.let { json.encodeToString(it) }
        val followUpsJson = followUps.takeIf { it.isNotEmpty() }?.let { json.encodeToString(it) }
        val finalSteps = timelineAcc.finalizeAll()
        val timelineJson = app.yfactory.nativeapp.data.remote.TimelineAccumulator.encodeSteps(finalSteps)
        val activityJson = currentActivity?.takeIf { it.steps.isNotEmpty() }?.let { json.encodeToString(it) }
        if (currentAttachments.isNotEmpty()) {
            repository.updateMessageAttachments(assistantMsg.id, json.encodeToString(currentAttachments))
        }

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
                timelineStepsJson = timelineJson,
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
                timelineStepsJson = timelineJson,
            )
            maybeExtractAutoMemory(userPrompt, cleanText, provider, modelId, currentSettings)
        }
        repository.touchConversation(conversationId, provider.id, modelId)
        _streamingState.value = null
        _isStreaming.value = false
    }

    companion object {
        private const val STREAM_UI_BATCH_MS = 24L
    }

    /**
     * Lightweight, non-spamming local auto-memory extraction.
     * Runs only when enabled, user message looks like a lasting preference/fact,
     * and at most every 3 turns.
     */
    private fun maybeExtractAutoMemory(
        userPrompt: String,
        assistantReply: String,
        provider: AiProvider,
        modelId: String,
        currentSettings: AppSettings,
    ) {
        if (!currentSettings.autoMemoryEnabled || userPrompt.length < 18 || assistantReply.isBlank()) return
        val lower = userPrompt.lowercase()
        val looksPersonal = listOf(
            "je préfère", "je suis", "j'habite", "mon projet", "ma société", "mon travail",
            "souviens-toi", "rappelle-toi", "i prefer", "i am ", "my project", "remember ",
            "أفضل", "أنا ", "مشروعي", "تذكر",
        ).any { lower.contains(it) }
        autoMemoryCounter++
        if (!looksPersonal && autoMemoryCounter % 5 != 0) return

        viewModelScope.launch {
            runCatching {
                val raw = providerRouter.completeJson(
                    provider = provider,
                    modelId = modelId,
                    settings = currentSettings,
                    systemPrompt = "Extract 0 to 1 concise durable user fact or preference worth remembering across future chats. Return JSON ONLY: {\"facts\":[{\"title\":\"short label\",\"content\":\"concise fact\",\"kind\":\"preference|fact|project\"}]}. Return {\"facts\":[]} if nothing durable.",
                    userPrompt = "User: ${userPrompt.take(400)}",
                    temperature = 0.0,
                    maxTokens = 160,
                    timeoutMs = 10_000L,
                ) ?: return@launch
                val clean = raw.trim().removePrefix("```json").removePrefix("```").removeSuffix("```").trim()
                val arr = json.parseToJsonElement(clean).jsonObject["facts"]?.jsonArray ?: return@launch
                val existing = batch4Repository.getMemoriesOnce()
                val now = System.currentTimeMillis()
                arr.take(1).forEach { el ->
                    val o = el.jsonObject
                    val title = o["title"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                    val content = o["content"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                    val kind = o["kind"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty().ifBlank { "fact" }
                    if (title.isNotEmpty() && content.isNotEmpty() && existing.none { it.content.equals(content, ignoreCase = true) }) {
                        batch4Repository.upsertMemory(
                            MemoryEntity(
                                id = "mem_${UUID.randomUUID().toString().take(8)}",
                                scope = "global",
                                kind = kind,
                                title = title.take(60),
                                content = content.take(240),
                                isActive = true,
                                createdAt = now,
                                updatedAt = now,
                            ),
                        )
                    }
                }
            }
        }
    }

    class Factory(
        private val repository: ChatRepository,
        private val preferencesManager: PreferencesManager,
        private val vaultManager: VaultManager,
        private val providerRouter: AiProviderRouter,
        private val ySearchEngine: YSearchEngine,
        private val batch4Repository: Batch4Repository,
        private val agentOrchestrator: AgentOrchestrator,
        private val providerRepository: ProviderRepository? = null,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return ChatViewModel(
                repository = repository,
                preferencesManager = preferencesManager,
                vaultManager = vaultManager,
                providerRouter = providerRouter,
                ySearchEngine = ySearchEngine,
                batch4Repository = batch4Repository,
                agentOrchestrator = agentOrchestrator,
                providerRepository = providerRepository,
            ) as T
        }
    }
}
