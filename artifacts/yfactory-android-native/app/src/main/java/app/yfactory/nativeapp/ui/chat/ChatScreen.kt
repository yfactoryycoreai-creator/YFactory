package app.yfactory.nativeapp.ui.chat

import android.Manifest
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import android.provider.MediaStore
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.flow.StateFlow
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.agent.AgentTaskLog
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.MessageEntity
import app.yfactory.nativeapp.data.local.ProjectEntity
import app.yfactory.nativeapp.data.local.StoryEntity
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.model.StoryChapter
import app.yfactory.nativeapp.data.remote.ChatAttachment
import app.yfactory.nativeapp.data.ysearch.ActivitySummary
import app.yfactory.nativeapp.data.ysearch.TurnSource
import app.yfactory.nativeapp.theme.GoldBadgeBg
import app.yfactory.nativeapp.theme.GoldBadgeBorder
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.InputSurface
import app.yfactory.nativeapp.theme.LocalUiStrings
import app.yfactory.nativeapp.theme.MenuSurface
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.ScrimColor
import app.yfactory.nativeapp.theme.SheetSurface
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.theme.YFShapes
import app.yfactory.nativeapp.ui.components.AutoSaveEffect
import app.yfactory.nativeapp.ui.components.YFIcons
import app.yfactory.nativeapp.ui.components.YFactoryDragHandle
import app.yfactory.nativeapp.ui.components.YFactoryLogoBadge
import app.yfactory.nativeapp.ui.components.pressScale
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import java.io.File
import java.util.Locale

private val chatJson = Json { ignoreUnknownKeys = true }

private data class SourcesSheetState(
    val sources: List<TurnSource>,
    val highlightedIndex: Int? = null,
)

private data class TimelineSheetState(
    val steps: List<app.yfactory.nativeapp.data.remote.TimelineStep>,
    val sources: List<TurnSource>,
)

@Composable
fun ChatScreen(
    messages: List<MessageEntity>,
    activeStreamUiStateFlow: StateFlow<ActiveStreamUiState?>,
    isStreaming: Boolean,
    settings: AppSettings,
    hasAnySavedKey: Boolean,
    conversationTitle: String,
    activeConversationId: String? = null,
    activeProject: ProjectEntity?,
    stories: List<StoryEntity> = emptyList(),
    linkedStory: StoryEntity? = null,
    connectedConnectorsCount: Int = 0,
    pendingAttachments: List<ChatAttachment>,
    statusBanner: String?,
    listState: LazyListState,
    onDismissBanner: () -> Unit,
    onShowBanner: (String) -> Unit,
    onSearchModeChange: (SearchMode) -> Unit,
    onToggleAgentEnabled: (Boolean) -> Unit = {},
    onToggleAgentFullAccess: (Boolean) -> Unit,
    onToggleAgentImage: (Boolean) -> Unit = {},
    onToggleAgentStories: (Boolean) -> Unit,
    onToggleAgentVideo: (Boolean) -> Unit = {},
    onToggleAgentSearch: (Boolean) -> Unit = {},
    onToggleAgentYApps: (Boolean) -> Unit = {},
    onToggleAgentYNotes: (Boolean) -> Unit = {},
    onToggleAgentConnectors: (Boolean) -> Unit = {},
    onToggleComposerImageMode: (Boolean) -> Unit = {},
    onToggleComposerStoriesMode: (Boolean) -> Unit = {},
    onToggleComposerConnectorsMode: (Boolean) -> Unit = {},
    onSaveScrollPosition: (Int, Int) -> Unit = { _, _ -> },
    onSelectLinkedStory: (StoryEntity?) -> Unit = {},
    onSaveDraft: (String) -> Unit = {},
    onSendMessage: (String, Boolean) -> Unit,
    onStopGeneration: () -> Unit,
    onRegenerateMessage: (MessageEntity) -> Unit,
    onEditUserMessage: (MessageEntity, String) -> Unit = { _, _ -> },
    onDeleteMessage: (String) -> Unit = {},
    onAddAttachment: (ChatAttachment) -> Unit,
    onRemoveAttachment: (String) -> Unit,
    onOpenApiKeys: () -> Unit,
    onOpenYApps: () -> Unit,
    onOpenYNotes: () -> Unit,
    onOpenYMotion: () -> Unit,
    onOpenImageTab: () -> Unit,
    onOpenStoriesTab: () -> Unit,
    onOpenConnectors: () -> Unit,
    onOpenAssignProject: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val _keepRefs = listOf(onToggleAgentFullAccess, onToggleAgentImage, onToggleAgentVideo, onToggleAgentSearch, onToggleAgentYApps, onToggleAgentYNotes, onToggleAgentConnectors, onOpenImageTab)
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val scope = rememberCoroutineScope()
    val strings = LocalUiStrings.current
    val stableMessages = remember(messages) { messages.map { StableChatMessage(it) } }
    var sourcesSheet by remember { mutableStateOf<SourcesSheetState?>(null) }
    var timelineSheet by remember { mutableStateOf<TimelineSheetState?>(null) }
    var showPlusSheet by remember { mutableStateOf(false) }
    var showStoryPickerSheet by remember { mutableStateOf(false) }

    // Built-in Caméra YFactory modal state (PHOTO or VIDEO mode)
    var inAppCameraMode by remember { mutableStateOf<app.yfactory.nativeapp.ui.workspaces.CameraCaptureMode?>(null) }

    // Rich previews, long-press action sheets, free text selection, edit & delete confirmation state
    var previewingAttachment by remember { mutableStateOf<ChatAttachment?>(null) }
    var selectableTextModal by remember { mutableStateOf<Pair<String, String>?>(null) }
    var longPressUserMsg by remember { mutableStateOf<MessageEntity?>(null) }
    var longPressAssistantMsg by remember { mutableStateOf<Pair<MessageEntity, String>?>(null) }
    var editingUserMsg by remember { mutableStateOf<MessageEntity?>(null) }
    var pendingDeleteMsg by remember { mutableStateOf<MessageEntity?>(null) }

    var draft by rememberSaveable { mutableStateOf(settings.chatDraftText) }
    var draftHydrated by rememberSaveable { mutableStateOf(settings.chatDraftText.isNotEmpty()) }
    LaunchedEffect(settings.chatDraftText) {
        if (!draftHydrated && draft.isEmpty() && settings.chatDraftText.isNotEmpty()) {
            draft = settings.chatDraftText
            draftHydrated = true
        }
    }
    AutoSaveEffect(
        value = draft,
        savedValue = settings.chatDraftText,
        debounceMs = 500L,
    ) { unsent ->
        onSaveDraft(unsent)
    }

    // Durable persisted composer toggles (no Montage vidéo / Vidéo par code on main page — YMotion is the single destination)
    val imageMode = settings.composerImageMode
    val storiesMode = settings.composerStoriesMode
    val connectorsMode = settings.composerConnectorsMode

    var speakingMsgId by remember { mutableStateOf<String?>(null) }

    // Sleek embedded in-app SpeechRecognizer state
    var isVoiceListening by remember { mutableStateOf(false) }
    var voicePartialText by remember { mutableStateOf("") }
    var voiceRmsLevel by remember { mutableFloatStateOf(0.15f) }
    var speechRecognizer by remember { mutableStateOf<SpeechRecognizer?>(null) }

    fun stopInAppVoice(commitPartial: Boolean) {
        runCatching { speechRecognizer?.stopListening() }
        runCatching { speechRecognizer?.cancel() }
        runCatching { speechRecognizer?.destroy() }
        speechRecognizer = null
        if (commitPartial && voicePartialText.isNotBlank()) {
            val spoken = voicePartialText.trim()
            draft = if (draft.isBlank()) spoken else "$draft $spoken"
        }
        isVoiceListening = false
        voicePartialText = ""
        voiceRmsLevel = 0.15f
    }

    fun startInAppVoiceRecognition() {
        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            onShowBanner("Reconnaissance vocale intégrée indisponible sur cet appareil.")
            return
        }
        stopInAppVoice(commitPartial = false)
        val sr = SpeechRecognizer.createSpeechRecognizer(context.applicationContext)
        speechRecognizer = sr
        isVoiceListening = true
        voicePartialText = ""
        voiceRmsLevel = 0.2f

        sr.setRecognitionListener(
            object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    isVoiceListening = true
                }

                override fun onBeginningOfSpeech() = Unit

                override fun onRmsChanged(rmsdB: Float) {
                    voiceRmsLevel = ((rmsdB + 2f) / 12f).coerceIn(0.12f, 1f)
                }

                override fun onBufferReceived(buffer: ByteArray?) = Unit

                override fun onEndOfSpeech() = Unit

                override fun onError(error: Int) {
                    val keepPartial = voicePartialText.trim()
                    stopInAppVoice(commitPartial = keepPartial.isNotEmpty())
                    if (keepPartial.isEmpty() && error != SpeechRecognizer.ERROR_NO_MATCH && error != SpeechRecognizer.ERROR_CLIENT) {
                        onShowBanner("Dictée vocale interrompue (code $error).")
                    }
                }

                override fun onResults(results: Bundle?) {
                    val spoken = results
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        ?.trim()
                    if (!spoken.isNullOrEmpty()) {
                        draft = if (draft.isBlank()) spoken else "$draft $spoken"
                        voicePartialText = ""
                    }
                    stopInAppVoice(commitPartial = false)
                }

                override fun onPartialResults(partialResults: Bundle?) {
                    val partial = partialResults
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        ?.trim()
                    if (!partial.isNullOrEmpty()) {
                        voicePartialText = partial
                    }
                }

                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            },
        )

        val localeTag = when (settings.languageCode) {
            "ar" -> "ar-SA"
            "en" -> "en-US"
            "de" -> "de-DE"
            "es" -> "es-ES"
            else -> "fr-FR"
        }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeTag)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        runCatching { sr.startListening(intent) }.onFailure {
            stopInAppVoice(commitPartial = false)
            onShowBanner("Impossible de démarrer le microphone.")
        }
    }

    val audioPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            startInAppVoiceRecognition()
        } else {
            onShowBanner("Autorisation microphone requise pour la dictée vocale.")
        }
    }

    fun toggleVoiceInput() {
        if (isVoiceListening) {
            stopInAppVoice(commitPartial = true)
            return
        }
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            startInAppVoiceRecognition()
        } else {
            audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            runCatching { speechRecognizer?.destroy() }
            speechRecognizer = null
        }
    }

    // Native Android TTS for Read-Aloud (use applicationContext to avoid leaking Activity)
    val appContext = remember(context) { context.applicationContext }
    var ttsReady by remember { mutableStateOf(false) }
    val tts = remember(appContext) {
        TextToSpeech(appContext) { status ->
            ttsReady = status == TextToSpeech.SUCCESS
        }
    }
    DisposableEffect(tts) {
        onDispose {
            tts.stop()
            tts.shutdown()
        }
    }

    fun toggleSpeak(msgId: String, rawText: String) {
        if (speakingMsgId == msgId) {
            tts.stop()
            speakingMsgId = null
            return
        }
        if (!ttsReady) {
            onShowBanner("Synthèse vocale non disponible sur cet appareil.")
            return
        }
        val clean = rawText
            .replace(Regex("```[\\s\\S]*?```"), " bloc de code ")
            .replace(Regex("[#*_`>\\[\\]]"), " ")
            .take(3500)
        val lang = if (MarkdownParser.isRtlText(rawText)) Locale("ar") else Locale.FRENCH
        tts.language = lang
        tts.speak(clean, TextToSpeech.QUEUE_FLUSH, null, msgId)
        speakingMsgId = msgId
    }

    // Multi-attachment pickers (unlimited mix of images, videos, PDF, TXT, DOCX, code, audio)
    val multiMediaPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickMultipleVisualMedia(),
    ) { uris ->
        if (uris.isNotEmpty()) {
            scope.launch {
                var added = 0
                uris.forEach { uri ->
                    val att = ChatAttachmentsHelper.loadImageAttachment(context, uri)
                    if (att != null) {
                        onAddAttachment(att)
                        added++
                    }
                }
                if (added == 0) onShowBanner("Impossible de charger les médias sélectionnés.")
            }
        }
    }

    val multiFilePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris ->
        if (uris.isNotEmpty()) {
            scope.launch {
                var added = 0
                uris.forEach { uri ->
                    val att = ChatAttachmentsHelper.loadFileAttachment(context, uri)
                    if (att != null) {
                        onAddAttachment(att)
                        added++
                    }
                }
                if (added == 0) onShowBanner("Impossible de lire les fichiers sélectionnés.")
            }
        }
    }

    // Driftgrav / Antigravity Smart Auto-Scroll:
    // 1. Open existing conversations directly at the latest message (bottom).
    // 2. Follow streaming smoothly when pinned; IMMEDIATELY pause if user drags upward.
    // 3. Show crisp circular floating `↓` button when scrolled up.
    var userPinnedToBottom by remember { mutableStateOf(true) }
    var lastJumpedConvId by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(activeConversationId, messages.size) {
        if (messages.isNotEmpty() && activeConversationId != null && lastJumpedConvId != activeConversationId) {
            lastJumpedConvId = activeConversationId
            userPinnedToBottom = true
            val targetIdx = (listState.layoutInfo.totalItemsCount - 1).coerceAtLeast(messages.size)
            listState.scrollToItem(targetIdx)
        }
    }

    // Detect user scroll / drag immediately: the moment user scrolls up away from bottom, pause auto-scroll.
    LaunchedEffect(listState) {
        var prevIndex = listState.firstVisibleItemIndex
        var prevOffset = listState.firstVisibleItemScrollOffset
        androidx.compose.runtime.snapshotFlow {
            val info = listState.layoutInfo
            val total = info.totalItemsCount
            val lastVisible = info.visibleItemsInfo.lastOrNull()
            val nearBottom = if (total == 0 || lastVisible == null) {
                true
            } else {
                lastVisible.index >= total - 2 &&
                    (lastVisible.offset + lastVisible.size) <= info.viewportEndOffset + 120
            }
            Triple(
                listState.isScrollInProgress,
                nearBottom,
                listState.firstVisibleItemIndex to listState.firstVisibleItemScrollOffset,
            )
        }.collect { (inProgress, nearBottom, pos) ->
            val scrolledUp = pos.first < prevIndex || (pos.first == prevIndex && pos.second < prevOffset - 8)
            prevIndex = pos.first
            prevOffset = pos.second
            if (inProgress && (scrolledUp || !nearBottom)) {
                userPinnedToBottom = false
            } else if (!inProgress && nearBottom) {
                userPinnedToBottom = true
            }
            if (!inProgress && messages.isNotEmpty()) {
                onSaveScrollPosition(pos.first, pos.second)
            }
        }
    }

    // Isolated streaming auto-scroll: collects activeStreamUiStateFlow inside coroutine (zero ChatScreen recomposition),
    // snaps cleanly without animateScrollToItem fighting ONLY when pinned and content grew.
    LaunchedEffect(listState, activeStreamUiStateFlow) {
        var lastLen = -1
        var lastSteps = -1
        activeStreamUiStateFlow.collect { stream ->
            if (stream == null) {
                lastLen = -1
                lastSteps = -1
                return@collect
            }
            val len = stream.content.length
            val stepCount = stream.timelineSteps.size
            val grew = len > lastLen || stepCount > lastSteps
            lastLen = len
            lastSteps = stepCount
            if (grew && userPinnedToBottom && !listState.isScrollInProgress) {
                val targetIndex = (listState.layoutInfo.totalItemsCount - 1).coerceAtLeast(0)
                listState.scrollToItem(targetIndex)
            }
        }
    }

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty() && userPinnedToBottom && !listState.isScrollInProgress) {
            val targetIndex = (listState.layoutInfo.totalItemsCount - 1).coerceAtLeast(0)
            listState.scrollToItem(targetIndex)
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(ObsidianBg)
            .imePadding(),
    ) {
        if (activeProject != null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ObsidianSurface)
                    .clickable { onOpenAssignProject() }
                    .padding(horizontal = 14.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(YFIcons.Folder, null, tint = GoldPrimary, modifier = Modifier.size(14.dp))
                Text(
                    text = "Projet : ${activeProject.name}",
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                    color = GoldPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            if (stableMessages.isEmpty() && !isStreaming) {
                EmptyWelcomeState(
                    hasAnySavedKey = hasAnySavedKey,
                    onOpenApiKeys = onOpenApiKeys,
                    onOpenYApps = onOpenYApps,
                    onOpenYNotes = onOpenYNotes,
                    onOpenYMotion = onOpenYMotion,
                )
            } else {
                LazyColumn(
                    state = listState,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(
                        start = 14.dp,
                        end = 14.dp,
                        top = 12.dp,
                        bottom = 22.dp,
                    ),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    // Historical persisted messages: @Immutable models with stable keys; NEVER recompose during streaming!
                    items(
                        items = stableMessages,
                        key = { it.id },
                        contentType = { it.role },
                    ) { stableMsg ->
                        val msg = stableMsg.entity
                        if (msg.role == "user") {
                            val atts = remember(msg.attachmentsJson) {
                                if (!msg.attachmentsJson.isNullOrBlank()) {
                                    runCatching { chatJson.decodeFromString<List<ChatAttachment>>(msg.attachmentsJson) }.getOrDefault(emptyList())
                                } else emptyList()
                            }
                            UserMessageBubble(
                                content = msg.content,
                                attachments = atts,
                                onPreviewAttachment = { att -> previewingAttachment = att },
                                onLongClick = { longPressUserMsg = msg },
                            )
                        } else {
                            val timelineSteps = remember(msg.timelineStepsJson, msg.activitySummaryJson) {
                                val decoded = app.yfactory.nativeapp.data.remote.TimelineAccumulator.decodeSteps(msg.timelineStepsJson)
                                if (decoded.isNotEmpty()) {
                                    decoded
                                } else if (!msg.activitySummaryJson.isNullOrBlank()) {
                                    val legacy = runCatching { chatJson.decodeFromString<ActivitySummary>(msg.activitySummaryJson) }.getOrNull()
                                    legacy?.steps.orEmpty().map { st ->
                                        app.yfactory.nativeapp.data.remote.TimelineStep(
                                            id = st.id,
                                            kind = app.yfactory.nativeapp.data.remote.TimelineAccumulator.normalizeCategory(st.type, st.label),
                                            title = st.label,
                                            status = st.status,
                                            outputSummary = st.detail,
                                        )
                                    }
                                } else {
                                    emptyList()
                                }
                            }
                            val sources = remember(msg.sourcesJson) {
                                if (!msg.sourcesJson.isNullOrBlank()) {
                                    runCatching { chatJson.decodeFromString<List<TurnSource>>(msg.sourcesJson) }.getOrDefault(emptyList())
                                } else emptyList()
                            }
                            val generatedAttachments = remember(msg.attachmentsJson) {
                                if (!msg.attachmentsJson.isNullOrBlank()) {
                                    runCatching { chatJson.decodeFromString<List<ChatAttachment>>(msg.attachmentsJson) }.getOrDefault(emptyList())
                                } else emptyList()
                            }
                            val followUps = remember(msg.followUpsJson) {
                                if (msg.followUpsJson.isNullOrBlank()) emptyList()
                                else runCatching { chatJson.decodeFromString<List<String>>(msg.followUpsJson) }.getOrDefault(emptyList())
                            }
                            val isCodeVideoTurn = msg.searchMode == "code_video"

                            AssistantMessageBlock(
                                message = msg,
                                displayContent = msg.content,
                                conversationTitle = conversationTitle,
                                languageCode = settings.languageCode,
                                isStreamingThis = false,
                                isSearchingThis = false,
                                isCodeVideoTurn = isCodeVideoTurn,
                                isSpeaking = speakingMsgId == msg.id,
                                timelineSteps = timelineSteps,
                                sources = sources,
                                generatedAttachments = generatedAttachments,
                                followUps = followUps,
                                onToggleSpeak = { toggleSpeak(msg.id, msg.content) },
                                onOpenTimelineSheet = {
                                    if (timelineSteps.isNotEmpty()) {
                                        timelineSheet = TimelineSheetState(timelineSteps, sources)
                                    }
                                },
                                onOpenSources = { highlight ->
                                    if (sources.isNotEmpty()) {
                                        sourcesSheet = SourcesSheetState(sources, highlight)
                                    }
                                },
                                onOpenYApps = onOpenYApps,
                                onOpenYMotion = onOpenYMotion,
                                onSelectFollowUp = { q -> onSendMessage(q, false) },
                                onRegenerate = { onRegenerateMessage(msg) },
                                onPreviewAttachment = { att -> previewingAttachment = att },
                                onSelectText = {
                                    selectableTextModal = "Sélectionner le texte" to msg.content
                                },
                                onLongClick = {
                                    if (msg.content.isNotBlank()) {
                                        longPressAssistantMsg = msg to msg.content
                                    }
                                },
                                onRequestDelete = { pendingDeleteMsg = msg },
                                onShowFeedbackBanner = onShowBanner,
                            )
                        }
                    }

                    // ONE isolated trailing item that ALONE collects activeStreamUiStateFlow (zero history recomposition!)
                    item(key = "active_stream", contentType = "active_stream") {
                        ActiveStreamingMessageItem(
                            activeStreamUiStateFlow = activeStreamUiStateFlow,
                            activeConversationId = activeConversationId,
                            conversationTitle = conversationTitle,
                            languageCode = settings.languageCode,
                            onOpenTimelineSheet = { steps, srcs ->
                                if (steps.isNotEmpty()) {
                                    timelineSheet = TimelineSheetState(steps, srcs)
                                }
                            },
                            onOpenSources = { srcs, highlight ->
                                if (srcs.isNotEmpty()) {
                                    sourcesSheet = SourcesSheetState(srcs, highlight)
                                }
                            },
                            onOpenYApps = onOpenYApps,
                            onOpenYMotion = onOpenYMotion,
                            onPreviewAttachment = { att -> previewingAttachment = att },
                            onShowFeedbackBanner = onShowBanner,
                        )
                    }

                    // Bottom anchor item so scrolling follows the tail of tall streaming replies smoothly
                    item(key = "chat_bottom_anchor", contentType = "anchor") {
                        Spacer(modifier = Modifier.height(6.dp))
                    }
                }

                // Crisp circular floating `↓` Jump-to-Bottom button (Driftgrav / Antigravity style)
                androidx.compose.animation.AnimatedVisibility(
                    visible = !userPinnedToBottom,
                    enter = fadeIn(),
                    exit = fadeOut(),
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = 12.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .pressScale(0.92f)
                            .clip(CircleShape)
                            .background(ObsidianRaised)
                            .border(1.dp, ObsidianBorder, CircleShape)
                            .clickable {
                                userPinnedToBottom = true
                                scope.launch {
                                    val target = (listState.layoutInfo.totalItemsCount - 1).coerceAtLeast(0)
                                    listState.scrollToItem(target)
                                }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = YFIcons.ChevronDown,
                            contentDescription = "Aller en bas",
                            tint = GoldPrimary,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }
        }

        AnimatedVisibility(
            visible = !statusBanner.isNullOrBlank(),
            enter = fadeIn() + expandVertically(),
            exit = fadeOut() + shrinkVertically(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 4.dp)
                    .clip(YFShapes.Control)
                    .background(GoldContainer)
                    .border(0.5.dp, GoldPrimary.copy(alpha = 0.28f), YFShapes.Control)
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = statusBanner.orEmpty(),
                    style = MaterialTheme.typography.labelSmall,
                    color = GoldPrimary,
                    modifier = Modifier.weight(1f),
                )
                Icon(
                    imageVector = YFIcons.Close,
                    contentDescription = strings.cancel,
                    tint = GoldPrimary,
                    modifier = Modifier
                        .size(15.dp)
                        .clickable { onDismissBanner() },
                )
            }
        }

        IsolatedComposer(
            draft = draft,
            onDraftChange = { newVal ->
                val jump = newVal.length - draft.length
                if (jump >= 1600 && newVal.length >= 1600) {
                    val pastedChunk = if (draft.isEmpty()) newVal else newVal.removePrefix(draft).trim()
                    if (pastedChunk.length >= 1600) {
                        val txtIdx = pendingAttachments.count { it.name.startsWith("texte_colle_") } + 1
                        onAddAttachment(ChatAttachmentsHelper.createPastedTextAttachment(pastedChunk, txtIdx))
                        onShowBanner("Texte long joint en carte TXT (${pastedChunk.length} caractères).")
                        return@IsolatedComposer
                    }
                }
                draft = newVal
            },
            settings = settings,
            imageMode = imageMode,
            storiesMode = storiesMode,
            connectorsMode = connectorsMode,
            linkedStory = linkedStory,
            connectedConnectorsCount = connectedConnectorsCount,
            pendingAttachments = pendingAttachments,
            isStreaming = isStreaming,
            isVoiceListening = isVoiceListening,
            voicePartialText = voicePartialText,
            voiceRmsLevel = voiceRmsLevel,
            onSearchModeChange = onSearchModeChange,
            onToggleAgentEnabled = onToggleAgentEnabled,
            onToggleImageMode = { onToggleComposerImageMode(!imageMode) },
            onToggleStoriesMode = {
                val next = !storiesMode
                onToggleComposerStoriesMode(next)
                onToggleAgentStories(next || settings.agentEnabled)
            },
            onToggleConnectorsMode = { onToggleComposerConnectorsMode(!connectorsMode) },
            onOpenStoryPicker = { showStoryPickerSheet = true },
            onClearLinkedStory = { onSelectLinkedStory(null) },
            onOpenPlusMenu = { showPlusSheet = true },
            onPreviewAttachment = { att -> previewingAttachment = att },
            onRemoveAttachment = onRemoveAttachment,
            onVoiceInput = { toggleVoiceInput() },
            onCancelVoice = { stopInAppVoice(commitPartial = false) },
            onCommitVoice = { stopInAppVoice(commitPartial = true) },
            onSend = {
                val raw = draft.trim()
                val shouldForceImage = imageMode && !settings.agentEnabled && raw.isNotBlank()
                val promptWithMode = when {
                    raw.isBlank() -> raw
                    !settings.agentEnabled && storiesMode && !imageMode -> "[Mode Mes histoires] $raw"
                    !settings.agentEnabled && connectorsMode -> "[Mode Connecteurs MCP] $raw"
                    else -> raw
                }
                userPinnedToBottom = true
                draft = ""
                onSaveDraft("")
                onSendMessage(promptWithMode, shouldForceImage)
            },
            onStop = onStopGeneration,
        )
    }

    // Built-in Caméra YFactory reused for both Photo and Video recording in Chat!
    inAppCameraMode?.let { mode ->
        app.yfactory.nativeapp.ui.workspaces.InAppCameraDialog(
            initialMode = mode,
            allowModeSwitch = true,
            onCaptured = { path ->
                inAppCameraMode = null
                scope.launch {
                    val att = ChatAttachmentsHelper.loadImageFromPath(path)
                    if (att != null) onAddAttachment(att) else onShowBanner("Impossible de charger la photo.")
                }
            },
            onVideoCaptured = { path ->
                inAppCameraMode = null
                scope.launch {
                    val att = ChatAttachmentsHelper.loadVideoFromPath(path)
                    if (att != null) {
                        onAddAttachment(att)
                        onShowBanner("Vidéo enregistrée et jointe.")
                    } else {
                        onShowBanner("Impossible de charger la vidéo.")
                    }
                }
            },
            onDismiss = { inAppCameraMode = null },
        )
    }

    if (showPlusSheet) {
        ComposerPlusBottomSheet(
            onDismiss = { showPlusSheet = false },
            onCamera = {
                showPlusSheet = false
                inAppCameraMode = app.yfactory.nativeapp.ui.workspaces.CameraCaptureMode.PHOTO
            },
            onPhotos = {
                showPlusSheet = false
                multiMediaPickerLauncher.launch(
                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo),
                )
            },
            onFiles = {
                showPlusSheet = false
                multiFilePickerLauncher.launch(arrayOf("*/*"))
            },
            onRecordVideo = {
                showPlusSheet = false
                inAppCameraMode = app.yfactory.nativeapp.ui.workspaces.CameraCaptureMode.VIDEO
            },
            onAssignProject = {
                showPlusSheet = false
                onOpenAssignProject()
            },
            onOpenStories = {
                showPlusSheet = false
                onOpenStoriesTab()
            },
            onOpenConnectors = {
                showPlusSheet = false
                onOpenConnectors()
            },
        )
    }

    if (showStoryPickerSheet) {
        StoryPickerBottomSheet(
            stories = stories,
            selectedStoryId = linkedStory?.id,
            languageCode = settings.languageCode,
            onSelect = { story ->
                onSelectLinkedStory(story)
                onToggleComposerStoriesMode(true)
                showStoryPickerSheet = false
            },
            onClear = {
                onSelectLinkedStory(null)
                showStoryPickerSheet = false
            },
            onDismiss = { showStoryPickerSheet = false },
        )
    }

    sourcesSheet?.let { sheet ->
        SourcesBottomSheet(
            sources = sheet.sources,
            highlightedIndex = sheet.highlightedIndex,
            onDismiss = { sourcesSheet = null },
        )
    }

    timelineSheet?.let { sheet ->
        TimelineSummaryBottomSheet(
            steps = sheet.steps,
            sources = sheet.sources,
            languageCode = settings.languageCode,
            onDismiss = { timelineSheet = null },
        )
    }

    previewingAttachment?.let { att ->
        AttachmentFullScreenPreviewModal(
            attachment = att,
            onDismiss = { previewingAttachment = null },
        )
    }

    selectableTextModal?.let { (title, text) ->
        SelectableTextModal(
            title = title,
            text = text,
            onDismiss = { selectableTextModal = null },
        )
    }

    longPressUserMsg?.let { uMsg ->
        UserMessageActionSheet(
            onCopy = {
                longPressUserMsg = null
                clipboard.setText(AnnotatedString(uMsg.content))
                onShowBanner("Message copié.")
            },
            onSelectText = {
                longPressUserMsg = null
                selectableTextModal = "Sélectionner le texte" to uMsg.content
            },
            onEdit = {
                longPressUserMsg = null
                editingUserMsg = uMsg
            },
            onDelete = {
                longPressUserMsg = null
                pendingDeleteMsg = uMsg
            },
            onDismiss = { longPressUserMsg = null },
        )
    }

    longPressAssistantMsg?.let { (aMsg, content) ->
        AssistantMessageActionSheet(
            onSelectText = {
                longPressAssistantMsg = null
                selectableTextModal = "Sélectionner le texte" to content
            },
            onCopy = {
                longPressAssistantMsg = null
                clipboard.setText(AnnotatedString(content))
                onShowBanner("Réponse copiée.")
            },
            onShare = {
                longPressAssistantMsg = null
                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, content)
                }
                context.startActivity(Intent.createChooser(sendIntent, "Partager"))
            },
            onRegenerate = {
                longPressAssistantMsg = null
                onRegenerateMessage(aMsg)
            },
            onDelete = {
                longPressAssistantMsg = null
                pendingDeleteMsg = aMsg
            },
            onDismiss = { longPressAssistantMsg = null },
        )
    }

    editingUserMsg?.let { uMsg ->
        EditUserMessageDialog(
            initialContent = uMsg.content,
            onConfirm = { edited ->
                editingUserMsg = null
                onEditUserMessage(uMsg, edited)
            },
            onDismiss = { editingUserMsg = null },
        )
    }

    pendingDeleteMsg?.let { target ->
        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
            title = if (target.role == "user") "Supprimer ce message ?" else "Supprimer cette réponse ?",
            message = "Ce message sera définitivement supprimé de cette conversation.",
            onConfirm = {
                pendingDeleteMsg = null
                onDeleteMessage(target.id)
            },
            onDismiss = { pendingDeleteMsg = null },
        )
    }
}

@Composable
private fun EmptyWelcomeState(
    hasAnySavedKey: Boolean,
    onOpenApiKeys: () -> Unit,
    onOpenYApps: () -> Unit,
    onOpenYNotes: () -> Unit,
    onOpenYMotion: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val _unusedKeys = hasAnySavedKey
    val _unusedOpen = onOpenApiKeys
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(
            modifier = Modifier
                .size(66.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(ObsidianCard)
                .border(0.5.dp, ObsidianBorder, RoundedCornerShape(20.dp)),
            contentAlignment = Alignment.Center,
        ) {
            YFactoryLogoBadge(size = 56.dp)
        }
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = strings.welcomeHello,
            style = MaterialTheme.typography.headlineMedium.copy(
                fontWeight = FontWeight.SemiBold,
                letterSpacing = (-0.3).sp,
            ),
            color = TextPrimary,
            textAlign = TextAlign.Center,
        )
        Spacer(modifier = Modifier.height(22.dp))

        Row(
            horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            QuickToolLaunchCard(
                label = "YApps",
                icon = YFIcons.LayoutGrid,
                onClick = onOpenYApps,
            )
            QuickToolLaunchCard(
                label = "YMotion",
                icon = YFIcons.Clapperboard,
                onClick = onOpenYMotion,
            )
            QuickToolLaunchCard(
                label = "YNotes",
                icon = YFIcons.Mic,
                onClick = onOpenYNotes,
            )
        }
    }
}

@Composable
private fun QuickToolLaunchCard(
    label: String,
    icon: ImageVector,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .height(42.dp)
            .pressScale(0.96f)
            .clip(YFShapes.Pill)
            .background(ObsidianCard)
            .border(0.5.dp, ObsidianBorder, YFShapes.Pill)
            .clickable { onClick() }
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, contentDescription = label, tint = TextSecondary, modifier = Modifier.size(16.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Medium),
            color = TextPrimary,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun UserMessageBubble(
    content: String,
    attachments: List<ChatAttachment> = emptyList(),
    onPreviewAttachment: (ChatAttachment) -> Unit = {},
    onLongClick: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val isRtl = remember(content) { MarkdownParser.isRtlText(content) }
    var expanded by remember(content) { mutableStateOf(false) }
    var canCollapse by remember(content) {
        mutableStateOf(content.count { it == '\n' } >= 6 || content.length > 340)
    }

    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.End,
    ) {
        CompositionLocalProvider(
            LocalLayoutDirection provides if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr,
        ) {
            Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                if (attachments.isNotEmpty()) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(7.dp),
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                    ) {
                        attachments.forEach { att ->
                            AttachmentPreviewTile(
                                attachment = att,
                                removable = false,
                                onClick = { onPreviewAttachment(att) },
                            )
                        }
                    }
                }
                val bubbleShape = RoundedCornerShape(
                    topStart = 22.dp,
                    topEnd = 22.dp,
                    bottomStart = 22.dp,
                    bottomEnd = 6.dp,
                )
                Column(
                    modifier = Modifier
                        .widthIn(max = 316.dp)
                        .clip(bubbleShape)
                        .background(ObsidianRaised)
                        .border(width = 0.5.dp, color = ObsidianBorder, shape = bubbleShape)
                        .combinedClickable(
                            onClick = { if (canCollapse) expanded = !expanded },
                            onLongClick = onLongClick,
                        )
                        .padding(horizontal = 15.dp, vertical = 11.dp),
                ) {
                    Box(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = content,
                            style = MaterialTheme.typography.bodyLarge.copy(
                                lineHeight = 22.sp,
                                textDirection = androidx.compose.ui.text.style.TextDirection.Content,
                            ),
                            color = TextPrimary,
                            maxLines = if (!expanded && canCollapse) 6 else Int.MAX_VALUE,
                            overflow = TextOverflow.Clip,
                            onTextLayout = { layout ->
                                if (!expanded && (layout.hasVisualOverflow || layout.lineCount > 6)) {
                                    canCollapse = true
                                }
                            },
                        )
                        if (canCollapse && !expanded) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .fillMaxWidth()
                                    .height(32.dp)
                                    .background(
                                        androidx.compose.ui.graphics.Brush.verticalGradient(
                                            colors = listOf(Color.Transparent, ObsidianRaised),
                                        ),
                                    ),
                            )
                        }
                    }
                    if (canCollapse) {
                        Spacer(modifier = Modifier.height(5.dp))
                        Row(
                            modifier = Modifier
                                .align(Alignment.End)
                                .clip(RoundedCornerShape(100.dp))
                                .background(ObsidianCard.copy(alpha = 0.85f))
                                .border(0.5.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                                .clickable { expanded = !expanded }
                                .padding(horizontal = 10.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(
                                text = if (expanded) "Afficher moins" else "Afficher plus",
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontWeight = FontWeight.Medium,
                                    fontSize = 11.sp,
                                ),
                                color = GoldPrimary,
                            )
                            Icon(
                                imageVector = if (expanded) YFIcons.ChevronUp else YFIcons.ChevronDown,
                                contentDescription = null,
                                tint = GoldPrimary,
                                modifier = Modifier.size(13.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ActiveStreamingMessageItem(
    activeStreamUiStateFlow: StateFlow<ActiveStreamUiState?>,
    activeConversationId: String?,
    conversationTitle: String,
    languageCode: String,
    onOpenTimelineSheet: (List<app.yfactory.nativeapp.data.remote.TimelineStep>, List<TurnSource>) -> Unit,
    onOpenSources: (List<TurnSource>, Int?) -> Unit,
    onOpenYApps: () -> Unit,
    onOpenYMotion: () -> Unit,
    onPreviewAttachment: (ChatAttachment) -> Unit,
    onShowFeedbackBanner: (String) -> Unit,
) {
    val activeStream by activeStreamUiStateFlow.collectAsStateWithLifecycle()
    val stream = activeStream ?: return
    if (activeConversationId != null && stream.conversationId != activeConversationId) return

    val syntheticEntity = remember(stream.messageId, stream.conversationId, stream.providerId, stream.modelId, stream.searchMode, stream.createdAt) {
        MessageEntity(
            id = stream.messageId,
            conversationId = stream.conversationId,
            role = "assistant",
            content = "",
            providerId = stream.providerId,
            modelId = stream.modelId,
            isError = false,
            createdAt = stream.createdAt,
            searchMode = stream.searchMode,
        )
    }

    AssistantMessageBlock(
        message = syntheticEntity,
        displayContent = stream.content,
        conversationTitle = conversationTitle,
        languageCode = languageCode,
        isStreamingThis = true,
        isSearchingThis = stream.isSearching,
        isCodeVideoTurn = stream.isCodeVideo,
        isSpeaking = false,
        timelineSteps = stream.timelineSteps,
        sources = stream.liveSources,
        generatedAttachments = stream.liveAttachments,
        followUps = emptyList(),
        onToggleSpeak = {},
        onOpenTimelineSheet = { onOpenTimelineSheet(stream.timelineSteps, stream.liveSources) },
        onOpenSources = { highlight -> onOpenSources(stream.liveSources, highlight) },
        onOpenYApps = onOpenYApps,
        onOpenYMotion = onOpenYMotion,
        onSelectFollowUp = {},
        onRegenerate = {},
        onPreviewAttachment = onPreviewAttachment,
        onSelectText = {},
        onLongClick = {},
        onRequestDelete = {},
        onShowFeedbackBanner = onShowFeedbackBanner,
    )
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun AssistantMessageBlock(
    message: MessageEntity,
    displayContent: String,
    conversationTitle: String,
    languageCode: String = "fr",
    isStreamingThis: Boolean,
    isSearchingThis: Boolean,
    isCodeVideoTurn: Boolean = false,
    isSpeaking: Boolean,
    timelineSteps: List<app.yfactory.nativeapp.data.remote.TimelineStep> = emptyList(),
    sources: List<TurnSource>,
    generatedAttachments: List<ChatAttachment> = emptyList(),
    followUps: List<String>,
    onToggleSpeak: () -> Unit,
    onOpenTimelineSheet: () -> Unit = {},
    onOpenSources: (Int?) -> Unit,
    onOpenYApps: () -> Unit = {},
    onOpenYMotion: () -> Unit = {},
    onSelectFollowUp: (String) -> Unit,
    onRegenerate: () -> Unit,
    onPreviewAttachment: (ChatAttachment) -> Unit = {},
    onSelectText: () -> Unit = {},
    onLongClick: () -> Unit = {},
    onRequestDelete: () -> Unit = {},
    onShowFeedbackBanner: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    var copied by remember { mutableStateOf(false) }
    var bookmarked by remember(message.id) { mutableStateOf(false) }
    var feedback by remember(message.id) { mutableStateOf<String?>(null) } // "like" | "dislike"
    var moreMenuOpen by remember { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1600)
            copied = false
        }
    }

    Box(modifier = modifier) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .combinedClickable(
                    onClick = {},
                    onLongClick = onLongClick,
                )
                .padding(horizontal = 2.dp),
        ) {
            // Exact React Assistant Header: golden rounded-square Sparkles icon + YFactory + model ID
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.padding(bottom = 6.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(26.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(GoldPrimary.copy(alpha = 0.14f))
                        .border(1.dp, GoldPrimary.copy(alpha = 0.36f), RoundedCornerShape(9.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = YFIcons.Sparkles,
                        contentDescription = "YFactory",
                        tint = GoldPrimary,
                        modifier = Modifier.size(15.dp),
                    )
                }
                Text(
                    text = "YFactory",
                    style = MaterialTheme.typography.labelLarge.copy(
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.5.sp,
                    ),
                    color = TextPrimary,
                    maxLines = 1,
                )
                if (!message.modelId.isNullOrBlank()) {
                    Text(
                        text = message.modelId,
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace,
                            fontSize = 10.5.sp,
                        ),
                        color = TextTertiary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                }
            }

            // Driftgrav-grade Claude-style Summary Timeline trigger row (Strict Truth: hidden completely when 0 steps)
            val thinkingLabel = when (languageCode.lowercase()) {
                "ar" -> "جارٍ التفكير…"
                "en" -> "Thinking…"
                else -> "Réflexion…"
            }
            if (timelineSteps.isNotEmpty()) {
                TimelineSummaryTriggerRow(
                    steps = timelineSteps,
                    isRunning = isSearchingThis || (isStreamingThis && displayContent.isEmpty()),
                    languageCode = languageCode,
                    onOpenSheet = onOpenTimelineSheet,
                    modifier = Modifier.padding(bottom = 6.dp),
                )
            } else if (isStreamingThis && displayContent.isEmpty()) {
                ThinkingStatusRow(
                    label = thinkingLabel,
                    useBrokenRing = isCodeVideoTurn,
                    modifier = Modifier.padding(bottom = 4.dp),
                )
            }

            // 1-tap Agent Action Cards (Open in YApps / Open in YMotion)
            val agentActionCards = remember(generatedAttachments) {
                generatedAttachments.filter { it.kind == "agent_card_yapp" || it.kind == "agent_card_ymotion" }
            }
            if (agentActionCards.isNotEmpty()) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 10.dp),
                ) {
                    agentActionCards.forEach { card ->
                        val isYApp = card.kind == "agent_card_yapp"
                        val ctaLabel = when (languageCode.lowercase()) {
                            "ar" -> if (isYApp) "فتح في YApps" else "فتح في YMotion"
                            "en" -> if (isYApp) "Open in YApps" else "Open in YMotion"
                            else -> if (isYApp) "Ouvrir dans YApps" else "Ouvrir dans YMotion"
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(ObsidianCard)
                                .border(0.75.dp, GoldPrimary.copy(alpha = 0.4f), RoundedCornerShape(14.dp))
                                .clickable { if (isYApp) onOpenYApps() else onOpenYMotion() }
                                .padding(horizontal = 13.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(34.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(GoldPrimary.copy(alpha = 0.14f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = if (isYApp) YFIcons.LayoutGrid else YFIcons.Clapperboard,
                                    contentDescription = null,
                                    tint = GoldPrimary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = card.name,
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = ctaLabel,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = GoldPrimary,
                                    maxLines = 1,
                                )
                            }
                            Icon(
                                imageVector = YFIcons.ChevronRight,
                                contentDescription = ctaLabel,
                                tint = GoldPrimary,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
            }

            val inlineImages = remember(generatedAttachments) {
                generatedAttachments.filter {
                    (it.kind == "generated_image" || it.kind == "image") && !it.localPath.isNullOrBlank()
                }
            }
            if (inlineImages.isNotEmpty()) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 10.dp),
                ) {
                    inlineImages.forEach { att ->
                        val bmp = remember(att.id, att.localPath) {
                            decodeAttachmentBitmap(att, maxDim = 1024)
                        }
                        if (bmp != null) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(YFShapes.Card)
                                    .background(ObsidianCard)
                                    .border(0.5.dp, ObsidianBorder, YFShapes.Card),
                            ) {
                                Image(
                                    bitmap = bmp,
                                    contentDescription = att.name,
                                    contentScale = ContentScale.FillWidth,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 180.dp, max = 380.dp)
                                        .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp))
                                        .clickable { onPreviewAttachment(att) },
                                )
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 14.dp, vertical = 9.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Icon(YFIcons.ImageIcon, null, tint = TextSecondary, modifier = Modifier.size(15.dp))
                                    Text(
                                        text = att.name,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = TextSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    IconButton(
                                        onClick = {
                                            runCatching {
                                                val file = File(att.localPath!!)
                                                val uri = FileProvider.getUriForFile(
                                                    context,
                                                    "${context.packageName}.fileprovider",
                                                    file,
                                                )
                                                val share = Intent(Intent.ACTION_SEND).apply {
                                                    type = "image/png"
                                                    putExtra(Intent.EXTRA_STREAM, uri)
                                                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                                }
                                                context.startActivity(Intent.createChooser(share, "Partager l'image"))
                                            }
                                        },
                                        modifier = Modifier.size(28.dp),
                                    ) {
                                        Icon(YFIcons.Share, "Partager", tint = TextPrimary, modifier = Modifier.size(16.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Only scan for code-video scenes on explicit code_video turns — never stall normal code streaming
            val codeVideoScene = remember(displayContent, isStreamingThis, isCodeVideoTurn) {
                if (isCodeVideoTurn && displayContent.isNotEmpty() && !message.isError) {
                    CodeVideoEngine.extractScene(
                        markdown = displayContent,
                        isStreaming = isStreamingThis,
                        forceDetectHtml = true,
                    )
                } else null
            }

            if (message.isError && !isStreamingThis) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(YFShapes.Control)
                        .background(StatusRed.copy(alpha = 0.12f))
                        .border(0.6.dp, StatusRed.copy(alpha = 0.35f), YFShapes.Control)
                        .padding(12.dp),
                ) {
                    Text(
                        text = displayContent,
                        style = MaterialTheme.typography.bodyMedium,
                        color = StatusRed,
                    )
                }
            } else if (codeVideoScene != null) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (codeVideoScene.proseBefore.isNotBlank()) {
                        StreamingMarkdownText(
                            markdown = codeVideoScene.proseBefore,
                            sources = sources,
                            onCitationClick = { idx -> onOpenSources(idx) },
                            isStreaming = isStreamingThis,
                        )
                    }
                    CodeVideoPlayerCard(
                        scene = codeVideoScene,
                        onFeedbackBanner = onShowFeedbackBanner,
                    )
                    if (codeVideoScene.proseAfter.isNotBlank()) {
                        StreamingMarkdownText(
                            markdown = codeVideoScene.proseAfter,
                            sources = sources,
                            onCitationClick = { idx -> onOpenSources(idx) },
                            isStreaming = isStreamingThis,
                        )
                    }
                }
            } else if (displayContent.isNotEmpty()) {
                StreamingMarkdownText(
                    markdown = displayContent,
                    sources = sources,
                    onCitationClick = { idx -> onOpenSources(idx) },
                    isStreaming = isStreamingThis,
                )
            }

            if (!isStreamingThis) {
                if (sources.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    SourcesPillButton(
                        sourcesCount = sources.size,
                        sources = sources,
                        onClick = { onOpenSources(null) },
                    )
                }

                // Exact React Message Bottom Action Toolbar (sleek bordered pill container)
                Spacer(modifier = Modifier.height(8.dp))
                Box {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(12.dp))
                            .background(ObsidianCard)
                            .border(0.6.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 5.dp, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        CompactActionIcon(
                            icon = if (copied) YFIcons.Check else YFIcons.Copy,
                            contentDescription = "Copier",
                            tint = if (copied) GoldPrimary else TextSecondary,
                            onClick = {
                                clipboard.setText(AnnotatedString(displayContent))
                                copied = true
                            },
                        )
                        CompactActionIcon(
                            icon = YFIcons.Share,
                            contentDescription = "Partager",
                            tint = TextSecondary,
                            onClick = {
                                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, displayContent)
                                }
                                context.startActivity(Intent.createChooser(sendIntent, "Partager"))
                            },
                        )
                        CompactActionIcon(
                            icon = if (bookmarked) YFIcons.BookmarkCheck else YFIcons.Bookmark,
                            contentDescription = "Enregistrer",
                            tint = if (bookmarked) GoldPrimary else TextSecondary,
                            onClick = {
                                bookmarked = !bookmarked
                                onShowFeedbackBanner(if (bookmarked) "Réponse enregistrée." else "Retirée des favoris.")
                            },
                        )
                        CompactActionIcon(
                            icon = YFIcons.ThumbsUp,
                            contentDescription = "J'aime",
                            tint = if (feedback == "like") GoldPrimary else TextSecondary,
                            onClick = {
                                feedback = if (feedback == "like") null else "like"
                            },
                        )
                        CompactActionIcon(
                            icon = YFIcons.ThumbsDown,
                            contentDescription = "Je n'aime pas",
                            tint = if (feedback == "dislike") StatusRed else TextSecondary,
                            onClick = {
                                feedback = if (feedback == "dislike") null else "dislike"
                            },
                        )
                        CompactActionIcon(
                            icon = YFIcons.RefreshCw,
                            contentDescription = "Régénérer",
                            tint = TextSecondary,
                            onClick = onRegenerate,
                        )
                        CompactActionIcon(
                            icon = YFIcons.Download,
                            contentDescription = "Télécharger",
                            tint = TextSecondary,
                            onClick = { ReportExporter.shareMarkdownFile(context, conversationTitle, displayContent, sources) },
                        )
                        CompactActionIcon(
                            icon = YFIcons.Printer,
                            contentDescription = "Imprimer",
                            tint = TextSecondary,
                            onClick = { ReportExporter.printAsPdf(context, conversationTitle, displayContent, sources) },
                        )
                        CompactActionIcon(
                            icon = YFIcons.MoreVertical,
                            contentDescription = "Plus d'options",
                            tint = TextSecondary,
                            onClick = { moreMenuOpen = true },
                        )
                    }

                    DropdownMenu(
                        expanded = moreMenuOpen,
                        onDismissRequest = { moreMenuOpen = false },
                        shape = YFShapes.Menu,
                        containerColor = MenuSurface,
                        modifier = Modifier.border(0.5.dp, ObsidianBorder, YFShapes.Menu),
                    ) {
                        DropdownMenuItem(
                            text = { Text("Copier", color = TextPrimary) },
                            leadingIcon = { Icon(YFIcons.Copy, null, tint = TextSecondary, modifier = Modifier.size(16.dp)) },
                            onClick = {
                                moreMenuOpen = false
                                clipboard.setText(AnnotatedString(displayContent))
                                copied = true
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("Sélectionner le texte", color = TextPrimary) },
                            leadingIcon = { Icon(YFIcons.TextSelect, null, tint = TextSecondary, modifier = Modifier.size(16.dp)) },
                            onClick = {
                                moreMenuOpen = false
                                onSelectText()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text(if (isSpeaking) "Arrêter la lecture" else "Lire à voix haute", color = TextPrimary) },
                            leadingIcon = { Icon(YFIcons.Volume2, null, tint = TextSecondary, modifier = Modifier.size(16.dp)) },
                            onClick = {
                                moreMenuOpen = false
                                onToggleSpeak()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("Régénérer", color = TextPrimary) },
                            leadingIcon = { Icon(YFIcons.RefreshCw, null, tint = TextSecondary, modifier = Modifier.size(16.dp)) },
                            onClick = {
                                moreMenuOpen = false
                                onRegenerate()
                            },
                        )
                        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder, modifier = Modifier.padding(vertical = 3.dp))
                        DropdownMenuItem(
                            text = { Text("Exporter PDF", color = TextPrimary) },
                            leadingIcon = { Icon(YFIcons.Printer, null, tint = TextSecondary, modifier = Modifier.size(16.dp)) },
                            onClick = {
                                moreMenuOpen = false
                                ReportExporter.printAsPdf(context, conversationTitle, displayContent, sources)
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("Exporter Markdown", color = TextPrimary) },
                            leadingIcon = { Icon(YFIcons.Code2, null, tint = TextSecondary, modifier = Modifier.size(16.dp)) },
                            onClick = {
                                moreMenuOpen = false
                                ReportExporter.shareMarkdownFile(context, conversationTitle, displayContent, sources)
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("Exporter DOCX", color = TextPrimary) },
                            leadingIcon = { Icon(YFIcons.FileCode2, null, tint = TextSecondary, modifier = Modifier.size(16.dp)) },
                            onClick = {
                                moreMenuOpen = false
                                DocxExporter.shareDocxFile(context, conversationTitle, displayContent, sources)
                            },
                        )
                        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder, modifier = Modifier.padding(vertical = 3.dp))
                        DropdownMenuItem(
                            text = { Text("Supprimer", color = StatusRed) },
                            leadingIcon = { Icon(YFIcons.Trash2, null, tint = StatusRed, modifier = Modifier.size(16.dp)) },
                            onClick = {
                                moreMenuOpen = false
                                onRequestDelete()
                            },
                        )
                    }
                }

                if (followUps.isNotEmpty()) {
                    FollowUpCardsColumn(
                        followUps = followUps,
                        onSelectFollowUp = onSelectFollowUp,
                    )
                }
            }
        }
    }
}

@Composable
private fun CompactActionIcon(
    icon: ImageVector,
    contentDescription: String,
    tint: Color,
    onClick: () -> Unit,
) {
    app.yfactory.nativeapp.ui.components.YFactoryTooltipBox(label = contentDescription) {
        Box(
            modifier = Modifier
                .size(31.dp)
                .pressScale(0.94f)
                .clip(RoundedCornerShape(8.dp))
                .clickable { onClick() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = contentDescription,
                tint = tint,
                modifier = Modifier.size(15.dp),
            )
        }
    }
}

/**
 * Clean Agent IA Composer:
 * - Optional golden active pill strip above mode bar: `Accès complet à l'agent ×` & linked story pill
 * - Smooth horizontally scrollable mode bar:
 *   `[Off | Web | Deep]` | `Agent IA` | `Image` | `Mes histoires` | `Connecteurs` | `Lier une histoire`
 * - Tactile rounded composer bar with subtle warm-gold highlight when Agent IA is active
 * - Dynamic placeholders + `Connecté à vos histoires` footer indicator when Agent IA or Stories is active
 */
@Composable
private fun IsolatedComposer(
    draft: String,
    onDraftChange: (String) -> Unit,
    settings: AppSettings,
    imageMode: Boolean,
    storiesMode: Boolean,
    connectorsMode: Boolean,
    linkedStory: StoryEntity?,
    connectedConnectorsCount: Int,
    pendingAttachments: List<ChatAttachment>,
    isStreaming: Boolean,
    isVoiceListening: Boolean,
    voicePartialText: String,
    voiceRmsLevel: Float,
    onSearchModeChange: (SearchMode) -> Unit,
    onToggleAgentEnabled: (Boolean) -> Unit,
    onToggleImageMode: () -> Unit,
    onToggleStoriesMode: () -> Unit,
    onToggleConnectorsMode: () -> Unit,
    onOpenStoryPicker: () -> Unit,
    onClearLinkedStory: () -> Unit,
    onOpenPlusMenu: () -> Unit,
    onPreviewAttachment: (ChatAttachment) -> Unit = {},
    onRemoveAttachment: (String) -> Unit,
    onVoiceInput: () -> Unit,
    onCancelVoice: () -> Unit,
    onCommitVoice: () -> Unit,
    onSend: () -> Unit,
    onStop: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val isAr = settings.languageCode == "ar"
    val isEn = settings.languageCode == "en"
    val searchMode = settings.searchMode
    val agentEnabled = settings.agentEnabled
    val effectiveCanStories = agentEnabled || storiesMode
    val canSend = draft.trim().isNotEmpty() || pendingAttachments.isNotEmpty()

    val dynamicPlaceholder = when {
        agentEnabled ->
            if (isAr) "اطلب أي مهمة من الوكيل الذكي..."
            else if (isEn) "Ask AI Agent to run any task..."
            else "Demandez n'importe quelle tâche à l'Agent IA..."
        imageMode && !storiesMode ->
            if (isAr) "صِف الصورة المراد إنشاؤها..."
            else if (isEn) "Describe the image to generate..."
            else "Décrivez l'image à générer..."
        storiesMode && !imageMode ->
            if (isAr) "صِف القصة، عدد الصور والشخصيات..."
            else if (isEn) "Describe story, image count & characters..."
            else "Décrivez histoire, nb images et personnages..."
        connectorsMode ->
            if (isAr) "اطلب إجراءً عبر الموصلات..."
            else if (isEn) "Run a task with your connectors..."
            else "Demandez une action à vos connecteurs..."
        else -> strings.composerPlaceholder
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(ObsidianBg)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // Rich Live Attachment Preview Strip directly above composer BEFORE sending
        AnimatedVisibility(
            visible = pendingAttachments.isNotEmpty(),
            enter = expandVertically() + fadeIn(),
            exit = shrinkVertically() + fadeOut(),
        ) {
            ComposerAttachmentPreviewStrip(
                attachments = pendingAttachments,
                onPreview = onPreviewAttachment,
                onRemove = onRemoveAttachment,
            )
        }

        // Pending status pills: golden `Accès complet à l'agent ×` & linked story pill
        val showStatusPills = agentEnabled || (effectiveCanStories && linkedStory != null)
        AnimatedVisibility(
            visible = showStatusPills,
            enter = expandVertically() + fadeIn(),
            exit = shrinkVertically() + fadeOut(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                if (agentEnabled) {
                    Row(
                        modifier = Modifier
                            .clip(YFShapes.Pill)
                            .background(GoldContainer)
                            .border(0.6.dp, GoldPrimary.copy(alpha = 0.55f), YFShapes.Pill)
                            .padding(start = 10.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(YFIcons.ShieldCheck, null, tint = GoldPrimary, modifier = Modifier.size(13.dp))
                        Text(
                            text = if (isAr) "صلاحية كاملة للوكيل" else if (isEn) "Full agent access" else "Accès complet à l'agent",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = GoldPrimary,
                            maxLines = 1,
                            softWrap = false,
                        )
                        Box(
                            modifier = Modifier
                                .size(18.dp)
                                .clip(CircleShape)
                                .clickable { onToggleAgentEnabled(false) },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(YFIcons.Close, strings.cancel, tint = GoldPrimary, modifier = Modifier.size(12.dp))
                        }
                    }
                }

                if (effectiveCanStories && linkedStory != null) {
                    Row(
                        modifier = Modifier
                            .clip(YFShapes.Pill)
                            .background(ObsidianCard)
                            .border(0.6.dp, GoldPrimary.copy(alpha = 0.45f), YFShapes.Pill)
                            .padding(start = 10.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(YFIcons.BookOpen, null, tint = GoldPrimary, modifier = Modifier.size(13.dp))
                        Text(
                            text = linkedStory.title.take(24),
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                            color = TextPrimary,
                            maxLines = 1,
                            softWrap = false,
                        )
                        Box(
                            modifier = Modifier
                                .size(18.dp)
                                .clip(CircleShape)
                                .clickable { onClearLinkedStory() },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(YFIcons.Close, strings.cancel, tint = TextSecondary, modifier = Modifier.size(12.dp))
                        }
                    }
                }
            }
        }

        AnimatedVisibility(
            visible = isVoiceListening,
            enter = expandVertically() + fadeIn(),
            exit = shrinkVertically() + fadeOut(),
        ) {
            InAppVoiceWaveformBar(
                partialText = voicePartialText,
                rmsLevel = voiceRmsLevel,
                listeningLabel = strings.voiceListening,
                onCancel = onCancelVoice,
                onCommit = onCommitVoice,
            )
        }

        // Clean Horizontally Scrollable Mode Bar (Montage vidéo & Vidéo par code moved exclusively to YMotion):
        // [Off | Web | Deep] | Agent IA | Image | Mes histoires | Connecteurs | Lier une histoire
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            val effectiveSearch = if (searchMode == SearchMode.AGENT) SearchMode.OFF else searchMode
            Row(
                modifier = Modifier
                    .clip(YFShapes.Pill)
                    .background(ObsidianCard)
                    .border(
                        0.5.dp,
                        if (effectiveSearch != SearchMode.OFF) GoldPrimary.copy(alpha = 0.5f) else ObsidianBorder,
                        YFShapes.Pill,
                    )
                    .padding(3.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                listOf(SearchMode.OFF, SearchMode.WEB, SearchMode.DEEP).forEach { mode ->
                    val selected = effectiveSearch == mode
                    Row(
                        modifier = Modifier
                            .clip(YFShapes.Pill)
                            .background(if (selected) ObsidianRaised else Color.Transparent)
                            .clickable { onSearchModeChange(mode) }
                            .padding(horizontal = 9.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        if (mode == SearchMode.WEB) {
                            Icon(
                                YFIcons.Globe,
                                null,
                                tint = if (selected) GoldPrimary else TextTertiary,
                                modifier = Modifier.size(12.dp),
                            )
                        }
                        Text(
                            text = when (mode) {
                                SearchMode.OFF -> if (isAr) "إيقاف" else "Off"
                                SearchMode.WEB -> if (isAr) "ويب" else "Web"
                                else -> if (isAr) "عميق" else "Deep"
                            },
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                            ),
                            color = if (selected) {
                                if (mode == SearchMode.OFF) TextPrimary else GoldPrimary
                            } else {
                                TextSecondary
                            },
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            }

            ComposerModePill(
                label = if (isAr) "الوكيل الشامل" else if (isEn) "AI Agent" else "Agent IA",
                icon = YFIcons.Wand2,
                active = agentEnabled,
                inherited = false,
                enabled = !isStreaming,
                onClick = { onToggleAgentEnabled(!agentEnabled) },
            )
            ComposerModePill(
                label = strings.tabImages,
                icon = YFIcons.ImageIcon,
                active = imageMode,
                inherited = !imageMode && agentEnabled,
                enabled = !isStreaming,
                onClick = onToggleImageMode,
            )
            ComposerModePill(
                label = strings.tabStories,
                icon = YFIcons.BookOpen,
                active = storiesMode,
                inherited = !storiesMode && agentEnabled,
                enabled = !isStreaming,
                onClick = onToggleStoriesMode,
            )
            ComposerModePill(
                label = buildString {
                    append(strings.connectors)
                    if (connectedConnectorsCount > 0) append(" ($connectedConnectorsCount)")
                },
                icon = YFIcons.Puzzle,
                active = connectorsMode,
                inherited = !connectorsMode && agentEnabled,
                enabled = !isStreaming,
                onClick = onToggleConnectorsMode,
            )
            ComposerModePill(
                label = if (isAr) "ربط قصة" else if (isEn) "Link a story" else "Lier une histoire",
                icon = YFIcons.Folder,
                active = linkedStory != null,
                inherited = false,
                enabled = !isStreaming,
                onClick = onOpenStoryPicker,
            )
            Spacer(modifier = Modifier.width(4.dp))
        }

        // Composer input bar
        val highlightComposer = agentEnabled || isVoiceListening
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            app.yfactory.nativeapp.ui.components.YFactoryTooltipBox(label = strings.addToMessage) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .pressScale(0.95f)
                        .clip(CircleShape)
                        .background(ObsidianCard)
                        .border(0.5.dp, ObsidianBorder, CircleShape)
                        .clickable { onOpenPlusMenu() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(YFIcons.Plus, strings.addToMessage, tint = TextPrimary, modifier = Modifier.size(19.dp))
                }
            }

            Row(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(26.dp))
                    .background(ObsidianCard)
                    .border(
                        width = if (highlightComposer) 1.dp else 0.5.dp,
                        color = if (highlightComposer) GoldPrimary.copy(alpha = 0.58f) else ObsidianBorder,
                        shape = RoundedCornerShape(26.dp),
                    )
                    .padding(start = 15.dp, end = 4.dp, top = 3.dp, bottom = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 38.dp, max = 132.dp)
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.CenterStart,
                ) {
                    if (draft.isEmpty()) {
                        Text(
                            text = dynamicPlaceholder,
                            style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp),
                            color = TextTertiary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    BasicTextField(
                        value = draft,
                        onValueChange = onDraftChange,
                        modifier = Modifier.fillMaxWidth(),
                        textStyle = MaterialTheme.typography.bodyLarge.copy(
                            color = TextPrimary,
                            fontSize = 14.5.sp,
                            textDirection = androidx.compose.ui.text.style.TextDirection.Content,
                        ),
                        cursorBrush = SolidColor(GoldPrimary),
                        maxLines = 6,
                    )
                }

                app.yfactory.nativeapp.ui.components.YFactoryTooltipBox(label = "Dictée vocale") {
                    IconButton(
                        onClick = onVoiceInput,
                        modifier = Modifier.size(34.dp),
                    ) {
                        Icon(
                            imageVector = if (isVoiceListening) YFIcons.Square else YFIcons.Mic,
                            contentDescription = "Dictée vocale",
                            tint = if (isVoiceListening) GoldPrimary else TextSecondary,
                            modifier = Modifier.size(17.dp),
                        )
                    }
                }

                val sendLabel = when {
                    isStreaming -> "Arrêter"
                    canSend -> "Envoyer"
                    else -> "Mode vocal"
                }
                app.yfactory.nativeapp.ui.components.YFactoryTooltipBox(label = sendLabel) {
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .pressScale(0.94f)
                            .clip(CircleShape)
                            .background(GoldPrimary)
                            .clickable {
                                when {
                                    isStreaming -> onStop()
                                    canSend -> onSend()
                                    else -> onVoiceInput()
                                }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = when {
                                isStreaming -> YFIcons.Square
                                canSend -> YFIcons.ArrowUp
                                isVoiceListening -> YFIcons.Check
                                else -> YFIcons.AudioLines
                            },
                            contentDescription = sendLabel,
                            tint = OnGold,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }

        // Exact React footer hint below composer when Agent IA or Stories is active
        AnimatedVisibility(
            visible = effectiveCanStories,
            enter = expandVertically() + fadeIn(),
            exit = shrinkVertically() + fadeOut(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Icon(YFIcons.BookOpen, null, tint = TextTertiary, modifier = Modifier.size(12.dp))
                Text(
                    text = if (linkedStory != null) {
                        if (isAr) "القصة المربوطة : ${linkedStory.title}"
                        else if (isEn) "Story linked: ${linkedStory.title}"
                        else "Histoire liée : ${linkedStory.title}"
                    } else {
                        if (isAr) "متصل بقصصك"
                        else if (isEn) "Connected to your stories"
                        else "Connecté à vos histoires"
                    },
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
                    color = TextTertiary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun ComposerModePill(
    label: String,
    icon: ImageVector,
    active: Boolean,
    inherited: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val bgColor = when {
        active -> GoldContainer
        inherited -> GoldContainer.copy(alpha = 0.45f)
        else -> ObsidianCard
    }
    val borderColor = when {
        active -> GoldPrimary.copy(alpha = 0.65f)
        inherited -> GoldPrimary.copy(alpha = 0.30f)
        else -> ObsidianBorder
    }
    val contentTint = when {
        active -> GoldPrimary
        inherited -> GoldPrimary.copy(alpha = 0.85f)
        else -> TextPrimary
    }
    val iconTint = when {
        active || inherited -> GoldPrimary
        else -> TextSecondary
    }
    Row(
        modifier = Modifier
            .pressScale(0.96f)
            .clip(YFShapes.Pill)
            .background(bgColor)
            .border(0.6.dp, borderColor, YFShapes.Pill)
            .clickable(enabled = enabled) { onClick() }
            .padding(horizontal = 11.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(13.5.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
            ),
            color = contentTint,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
private fun InAppVoiceWaveformBar(
    partialText: String,
    rmsLevel: Float,
    listeningLabel: String,
    onCancel: () -> Unit,
    onCommit: () -> Unit,
) {
    val barMultipliers = remember { listOf(0.42f, 0.78f, 1.0f, 0.68f, 0.92f, 0.54f, 0.85f, 0.46f) }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(YFShapes.CardCompact)
            .background(GoldBadgeBg)
            .border(0.6.dp, GoldPrimary.copy(alpha = 0.45f), YFShapes.CardCompact)
            .padding(horizontal = 12.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(3.dp),
            modifier = Modifier.height(22.dp),
        ) {
            barMultipliers.forEachIndexed { idx, mult ->
                val targetHeight by animateFloatAsState(
                    targetValue = (6f + 16f * rmsLevel * mult).coerceIn(5f, 22f),
                    animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
                    label = "wave_$idx",
                )
                Box(
                    modifier = Modifier
                        .width(3.dp)
                        .height(targetHeight.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(GoldPrimary),
                )
            }
        }

        Text(
            text = partialText.ifBlank { listeningLabel },
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
            color = if (partialText.isBlank()) GoldPrimary else TextPrimary,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )

        Box(
            modifier = Modifier
                .size(30.dp)
                .clip(CircleShape)
                .background(ObsidianRaised)
                .clickable { onCancel() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(YFIcons.Close, "Annuler", tint = TextSecondary, modifier = Modifier.size(15.dp))
        }
        Box(
            modifier = Modifier
                .size(30.dp)
                .clip(CircleShape)
                .background(GoldPrimary)
                .clickable { onCommit() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(YFIcons.Check, "Valider", tint = OnGold, modifier = Modifier.size(15.dp))
        }
    }
}

/** Exact React `Choisir une histoire` bottom sheet with native Material3 DragHandle & `X / Y images` counts. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StoryPickerBottomSheet(
    stories: List<StoryEntity>,
    selectedStoryId: String?,
    languageCode: String,
    onSelect: (StoryEntity) -> Unit,
    onClear: () -> Unit,
    onDismiss: () -> Unit,
) {
    val isAr = languageCode == "ar"
    val isEn = languageCode == "en"
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    var query by remember { mutableStateOf("") }

    val filtered = remember(stories, query) {
        val q = query.trim().lowercase()
        if (q.isEmpty()) stories
        else stories.filter {
            it.title.lowercase().contains(q) || it.topic.lowercase().contains(q)
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = YFShapes.Sheet,
        containerColor = SheetSurface,
        scrimColor = ScrimColor,
        dragHandle = { YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 18.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (isAr) "اختر قصة من قصصك" else if (isEn) "Choose a story" else "Choisir une histoire",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    modifier = Modifier.weight(1f),
                )
                if (selectedStoryId != null) {
                    Text(
                        text = if (isAr) "إزالة" else if (isEn) "Detach" else "Retirer",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium),
                        color = StatusRed,
                        modifier = Modifier
                            .clip(YFShapes.Pill)
                            .clickable { onClear() }
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(42.dp)
                    .clip(YFShapes.Control)
                    .background(InputSurface)
                    .border(0.5.dp, ObsidianBorder, YFShapes.Control)
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(YFIcons.Search, null, tint = TextTertiary, modifier = Modifier.size(16.dp))
                Box(modifier = Modifier.weight(1f)) {
                    if (query.isEmpty()) {
                        Text(
                            text = if (isAr) "ابحث في قصصك..." else if (isEn) "Search your stories..." else "Rechercher vos histoires...",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextTertiary,
                        )
                    }
                    BasicTextField(
                        value = query,
                        onValueChange = { query = it },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodySmall.copy(color = TextPrimary),
                        cursorBrush = SolidColor(GoldPrimary),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (query.isNotEmpty()) {
                    Icon(
                        YFIcons.Close,
                        null,
                        tint = TextTertiary,
                        modifier = Modifier.size(15.dp).clickable { query = "" },
                    )
                }
            }

            if (filtered.isEmpty()) {
                Text(
                    text = if (isAr) "لا توجد قصص محفوظة بعد." else if (isEn) "No saved stories yet." else "Aucune histoire enregistrée pour le moment.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary,
                    modifier = Modifier.padding(vertical = 22.dp),
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 380.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items(filtered, key = { it.id }) { story ->
                        val chapters = remember(story.chaptersJson) {
                            runCatching { chatJson.decodeFromString<List<StoryChapter>>(story.chaptersJson) }.getOrDefault(emptyList())
                        }
                        val totalScenes = maxOf(chapters.size, story.targetSceneCount)
                        val renderedImages = chapters.count { !it.imagePath.isNullOrBlank() }
                        val selected = story.id == selectedStoryId
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .pressScale(0.98f)
                                .clip(YFShapes.CardCompact)
                                .background(if (selected) GoldContainer else ObsidianCard)
                                .border(
                                    width = if (selected) 0.9.dp else 0.5.dp,
                                    color = if (selected) GoldPrimary.copy(alpha = 0.65f) else ObsidianBorder,
                                    shape = YFShapes.CardCompact,
                                )
                                .clickable { onSelect(story) }
                                .padding(horizontal = 14.dp, vertical = 13.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(if (selected) GoldBadgeBg else ObsidianRaised)
                                    .border(0.5.dp, ObsidianBorder, RoundedCornerShape(11.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    YFIcons.BookOpen,
                                    null,
                                    tint = if (selected) GoldPrimary else TextSecondary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = story.title.ifBlank { "Histoire sans titre" },
                                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = "$renderedImages / $totalScenes ${if (isAr) "صور" else "images"} · ${story.genre}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = TextSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            if (selected) {
                                Icon(YFIcons.Check, null, tint = GoldPrimary, modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(10.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ComposerPlusBottomSheet(
    onDismiss: () -> Unit,
    onCamera: () -> Unit,
    onPhotos: () -> Unit,
    onFiles: () -> Unit,
    onRecordVideo: () -> Unit,
    onAssignProject: () -> Unit,
    onOpenStories: () -> Unit,
    onOpenConnectors: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = YFShapes.Sheet,
        containerColor = SheetSurface,
        scrimColor = ScrimColor,
        dragHandle = { YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                text = strings.addToMessage,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
            )
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SheetActionTile(strings.camera, YFIcons.Camera, onCamera, Modifier.weight(1f))
                SheetActionTile(strings.photos, YFIcons.ImageIcon, onPhotos, Modifier.weight(1f))
                SheetActionTile(strings.files, YFIcons.Paperclip, onFiles, Modifier.weight(1f))
            }
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
            SheetActionRow(strings.recordVideo, YFIcons.Video, onRecordVideo)
            SheetActionRow(strings.addToProject, YFIcons.FolderPlus, onAssignProject)
            SheetActionRow(strings.tabStories, YFIcons.BookOpen, onOpenStories)
            SheetActionRow(strings.connectors, YFIcons.Puzzle, onOpenConnectors)
            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}

@Composable
private fun SheetActionTile(
    label: String,
    icon: ImageVector,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .pressScale(0.96f)
            .clip(YFShapes.CardCompact)
            .background(ObsidianCard)
            .border(0.5.dp, ObsidianBorder, YFShapes.CardCompact)
            .clickable { onClick() }
            .padding(vertical = 15.dp, horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(ObsidianRaised)
                .border(0.5.dp, ObsidianBorder, RoundedCornerShape(12.dp)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = label, tint = TextPrimary, modifier = Modifier.size(19.dp))
        }
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
            color = TextPrimary,
            textAlign = TextAlign.Center,
            maxLines = 2,
        )
    }
}

@Composable
private fun SheetActionRow(
    label: String,
    icon: ImageVector,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .pressScale(0.98f)
            .clip(YFShapes.Control)
            .background(ObsidianCard)
            .border(0.5.dp, ObsidianBorder, YFShapes.Control)
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, contentDescription = null, tint = TextSecondary, modifier = Modifier.size(18.dp))
        Text(label, style = MaterialTheme.typography.bodyMedium, color = TextPrimary)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AgentTasksBottomSheet(
    logs: List<AgentTaskLog>,
    onClear: () -> Unit,
    onDismiss: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    var confirmClear by remember { mutableStateOf(false) }

    if (confirmClear) {
        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
            title = "Supprimer le journal de l'agent ?",
            message = "Toutes les actions enregistrées dans ce journal seront effacées.",
            onConfirm = {
                confirmClear = false
                onClear()
            },
            onDismiss = { confirmClear = false },
        )
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = YFShapes.Sheet,
        containerColor = SheetSurface,
        scrimColor = ScrimColor,
        dragHandle = { YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "${strings.agentTasks} (${logs.size})",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    modifier = Modifier.weight(1f),
                )
                if (logs.isNotEmpty()) {
                    Text(
                        text = strings.delete,
                        style = MaterialTheme.typography.labelMedium,
                        color = StatusRed,
                        modifier = Modifier.clickable { confirmClear = true }.padding(6.dp),
                    )
                }
            }
            if (logs.isEmpty()) {
                Text(
                    text = "Aucune action d'agent exécutée pour le moment. Activez le mode Agent IA et envoyez une demande.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary,
                    modifier = Modifier.padding(vertical = 18.dp),
                )
            } else {
                logs.forEach { log ->
                    val statusColor = when (log.status) {
                        "done" -> StatusGreen
                        "error" -> StatusRed
                        else -> GoldPrimary
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(YFShapes.CardCompact)
                            .background(ObsidianCard)
                            .border(0.5.dp, ObsidianBorder, YFShapes.CardCompact)
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Box(modifier = Modifier.size(7.dp).clip(CircleShape).background(statusColor))
                            Text(
                                text = "${log.stepIndex}. ${log.toolName}",
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                            )
                        }
                        Text(log.inputSummary, style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                        if (log.outputSummary.isNotBlank()) {
                            Text(log.outputSummary, style = MaterialTheme.typography.bodySmall, color = TextSecondary, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AssignProjectSheet(
    projects: List<ProjectEntity>,
    currentProjectId: String?,
    onSelect: (String?) -> Unit,
    onCreateProjectClick: () -> Unit,
    onDismiss: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = YFShapes.Sheet,
        containerColor = SheetSurface,
        scrimColor = ScrimColor,
        dragHandle = { YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = strings.addToProject,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
            )
            if (currentProjectId != null) {
                SheetActionRow("Retirer du projet actuel", YFIcons.Close) { onSelect(null) }
            }
            if (projects.isEmpty()) {
                Text(
                    text = "Aucun projet créé. Créez votre premier dossier de projet.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary,
                    modifier = Modifier.padding(vertical = 8.dp),
                )
            } else {
                projects.forEach { proj ->
                    val selected = proj.id == currentProjectId
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .pressScale(0.98f)
                            .clip(YFShapes.CardCompact)
                            .background(if (selected) GoldContainer else ObsidianCard)
                            .border(0.6.dp, if (selected) GoldPrimary else ObsidianBorder, YFShapes.CardCompact)
                            .clickable { onSelect(proj.id) }
                            .padding(horizontal = 14.dp, vertical = 13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        val dotColor = runCatching { Color(android.graphics.Color.parseColor(proj.colorHex)) }.getOrDefault(GoldPrimary)
                        Box(modifier = Modifier.size(10.dp).clip(CircleShape).background(dotColor))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(proj.name, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                            if (proj.description.isNotBlank()) {
                                Text(proj.description, style = MaterialTheme.typography.labelSmall, color = TextSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                        if (selected) Icon(YFIcons.Check, null, tint = GoldPrimary, modifier = Modifier.size(17.dp))
                    }
                }
            }
            SheetActionRow("+ Gérer / Créer un projet", YFIcons.Plus, onCreateProjectClick)
            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}
