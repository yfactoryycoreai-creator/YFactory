package app.yfactory.nativeapp.ui.chat

import android.Manifest
import android.app.Activity
import android.content.ClipData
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
import androidx.compose.animation.slideInVertically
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Animation
import androidx.compose.material.icons.rounded.Apps
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.TravelExplore
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.remote.ChatAttachment
import app.yfactory.nativeapp.data.ysearch.ActivitySummary
import app.yfactory.nativeapp.data.ysearch.TurnSource
import app.yfactory.nativeapp.theme.GoldBadgeBg
import app.yfactory.nativeapp.theme.GoldBadgeBorder
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.LocalUiStrings
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.ui.components.GoldIconBadge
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

private data class ActivitySheetState(
    val summary: ActivitySummary,
    val sources: List<TurnSource>,
)

@Composable
fun ChatScreen(
    messages: List<MessageEntity>,
    streamingState: StreamingMessageState?,
    isStreaming: Boolean,
    settings: AppSettings,
    hasAnySavedKey: Boolean,
    conversationTitle: String,
    activeProject: ProjectEntity?,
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
    onSendMessage: (String, Boolean) -> Unit,
    onStopGeneration: () -> Unit,
    onRegenerateMessage: (MessageEntity) -> Unit,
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
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val strings = LocalUiStrings.current
    val activeStream = streamingState
    var sourcesSheet by remember { mutableStateOf<SourcesSheetState?>(null) }
    var activitySheet by remember { mutableStateOf<ActivitySheetState?>(null) }
    var showPlusSheet by remember { mutableStateOf(false) }
    var draft by rememberSaveable { mutableStateOf("") }
    var imageGenMode by rememberSaveable { mutableStateOf(false) }
    var speakingMsgId by remember { mutableStateOf<String?>(null) }
    var pendingCameraUri by remember { mutableStateOf<Uri?>(null) }

    // Sleek embedded in-app SpeechRecognizer state (zero external Google Speech popup!)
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
        val sr = SpeechRecognizer.createSpeechRecognizer(context)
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

    // Native Android TTS for Read-Aloud & Voice Mode
    var ttsReady by remember { mutableStateOf(false) }
    val tts = remember(context) {
        TextToSpeech(context) { status ->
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

    // Activity launchers for composer + menu
    val photoPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            scope.launch {
                val att = ChatAttachmentsHelper.loadImageAttachment(context, uri)
                if (att != null) onAddAttachment(att) else onShowBanner("Impossible de charger l'image.")
            }
        }
    }

    val takePictureLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture(),
    ) { success ->
        val uri = pendingCameraUri
        pendingCameraUri = null
        if (success && uri != null) {
            scope.launch {
                val att = ChatAttachmentsHelper.loadImageAttachment(context, uri)
                if (att != null) onAddAttachment(att)
            }
        }
    }

    val filePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            scope.launch {
                val att = ChatAttachmentsHelper.loadFileAttachment(context, uri)
                if (att != null) onAddAttachment(att) else onShowBanner("Impossible de lire ce fichier.")
            }
        }
    }

    val recordVideoLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val uri = result.data?.data
            if (uri != null) {
                onAddAttachment(ChatAttachmentsHelper.loadVideoReference(context, uri))
                onShowBanner("Vidéo jointe en référence.")
            }
        }
    }

    LaunchedEffect(messages.size, activeStream?.content?.length, activeStream?.activitySummary?.headline) {
        if (messages.isNotEmpty()) {
            val lastIndex = messages.lastIndex
            val layoutInfo = listState.layoutInfo
            val lastVisible = layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            val nearBottom = lastIndex - lastVisible <= 2
            if (nearBottom || (activeStream != null && lastVisible >= lastIndex - 1)) {
                listState.scrollToItem(lastIndex)
            }
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(ObsidianBg)
            .imePadding(),
    ) {
        // Optional subtle active project badge
        if (activeProject != null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ObsidianSurface)
                    .clickable { onOpenAssignProject() }
                    .padding(horizontal = 14.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.Rounded.Folder, null, tint = GoldPrimary, modifier = Modifier.size(14.dp))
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
            if (messages.isEmpty()) {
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
                        bottom = 16.dp,
                    ),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    items(
                        items = messages,
                        key = { it.id },
                        contentType = { it.role },
                    ) { msg ->
                        val isCurrentlyStreamingThis = activeStream != null && activeStream.messageId == msg.id
                        val displayContent = if (isCurrentlyStreamingThis) activeStream!!.content else msg.content
                        if (msg.role == "user") {
                            val atts = remember(msg.attachmentsJson) {
                                if (!msg.attachmentsJson.isNullOrBlank()) {
                                    runCatching { chatJson.decodeFromString<List<ChatAttachment>>(msg.attachmentsJson) }.getOrDefault(emptyList())
                                } else emptyList()
                            }
                            UserMessageBubble(
                                content = displayContent,
                                attachments = atts,
                                modifier = Modifier.animateItem(),
                            )
                        } else {
                            val activitySummary = remember(isCurrentlyStreamingThis, activeStream?.activitySummary, msg.activitySummaryJson) {
                                if (isCurrentlyStreamingThis && activeStream?.activitySummary != null) {
                                    activeStream.activitySummary
                                } else if (!msg.activitySummaryJson.isNullOrBlank()) {
                                    runCatching { chatJson.decodeFromString<ActivitySummary>(msg.activitySummaryJson) }.getOrNull()
                                } else null
                            }
                            val sources = remember(isCurrentlyStreamingThis, activeStream?.liveSources, msg.sourcesJson) {
                                if (isCurrentlyStreamingThis && activeStream != null && activeStream.liveSources.isNotEmpty()) {
                                    activeStream.liveSources
                                } else if (!msg.sourcesJson.isNullOrBlank()) {
                                    runCatching { chatJson.decodeFromString<List<TurnSource>>(msg.sourcesJson) }.getOrDefault(emptyList())
                                } else emptyList()
                            }
                            val generatedAttachments = remember(isCurrentlyStreamingThis, activeStream?.liveAttachments, msg.attachmentsJson) {
                                if (isCurrentlyStreamingThis && activeStream != null && activeStream.liveAttachments.isNotEmpty()) {
                                    activeStream.liveAttachments
                                } else if (!msg.attachmentsJson.isNullOrBlank()) {
                                    runCatching { chatJson.decodeFromString<List<ChatAttachment>>(msg.attachmentsJson) }.getOrDefault(emptyList())
                                } else emptyList()
                            }
                            val followUps = remember(isCurrentlyStreamingThis, msg.followUpsJson) {
                                if (isCurrentlyStreamingThis || msg.followUpsJson.isNullOrBlank()) emptyList()
                                else runCatching { chatJson.decodeFromString<List<String>>(msg.followUpsJson) }.getOrDefault(emptyList())
                            }

                            AssistantMessageBlock(
                                message = msg,
                                displayContent = displayContent,
                                conversationTitle = conversationTitle,
                                isStreamingThis = isCurrentlyStreamingThis && isStreaming,
                                isSearchingThis = isCurrentlyStreamingThis && activeStream?.isSearching == true,
                                isSpeaking = speakingMsgId == msg.id,
                                activitySummary = activitySummary,
                                sources = sources,
                                generatedAttachments = generatedAttachments,
                                followUps = followUps,
                                onToggleSpeak = { toggleSpeak(msg.id, displayContent) },
                                onOpenActivitySheet = {
                                    activitySummary?.let { activitySheet = ActivitySheetState(it, sources) }
                                },
                                onOpenSources = { highlight ->
                                    if (sources.isNotEmpty()) {
                                        sourcesSheet = SourcesSheetState(sources, highlight)
                                    }
                                },
                                onSelectFollowUp = { q -> onSendMessage(q, false) },
                                onRegenerate = { onRegenerateMessage(msg) },
                                modifier = Modifier.animateItem(),
                            )
                        }
                    }
                }
            }
        }

        AnimatedVisibility(
            visible = !statusBanner.isNullOrBlank(),
            enter = fadeIn(),
            exit = fadeOut(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 4.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(GoldContainer)
                    .border(1.dp, GoldPrimary.copy(alpha = 0.25f), RoundedCornerShape(10.dp))
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = statusBanner.orEmpty(),
                    style = MaterialTheme.typography.labelSmall,
                    color = GoldPrimary,
                    modifier = Modifier.weight(1f),
                )
                Icon(
                    imageVector = Icons.Rounded.Close,
                    contentDescription = strings.cancel,
                    tint = GoldPrimary,
                    modifier = Modifier
                        .size(16.dp)
                        .clickable { onDismissBanner() },
                )
            }
        }

        IsolatedComposer(
            draft = draft,
            onDraftChange = { draft = it },
            settings = settings,
            imageMode = imageGenMode,
            pendingAttachments = pendingAttachments,
            isStreaming = isStreaming,
            isVoiceListening = isVoiceListening,
            voicePartialText = voicePartialText,
            voiceRmsLevel = voiceRmsLevel,
            onSearchModeChange = onSearchModeChange,
            onToggleAgentEnabled = onToggleAgentEnabled,
            onToggleImageMode = { imageGenMode = !imageGenMode },
            onToggleAgentFullAccess = onToggleAgentFullAccess,
            onToggleAgentImage = onToggleAgentImage,
            onToggleAgentStories = onToggleAgentStories,
            onToggleAgentVideo = onToggleAgentVideo,
            onToggleAgentSearch = onToggleAgentSearch,
            onToggleAgentYApps = onToggleAgentYApps,
            onToggleAgentYNotes = onToggleAgentYNotes,
            onToggleAgentConnectors = onToggleAgentConnectors,
            onOpenPlusMenu = { showPlusSheet = true },
            onRemoveAttachment = onRemoveAttachment,
            onVoiceInput = { toggleVoiceInput() },
            onCancelVoice = { stopInAppVoice(commitPartial = false) },
            onCommitVoice = { stopInAppVoice(commitPartial = true) },
            onOpenImageTab = onOpenImageTab,
            onOpenStoriesTab = onOpenStoriesTab,
            onOpenConnectors = onOpenConnectors,
            onSend = {
                val toSend = draft
                val shouldForceImage = imageGenMode && toSend.isNotBlank()
                draft = ""
                onSendMessage(toSend, shouldForceImage)
            },
            onStop = onStopGeneration,
        )
    }

    if (showPlusSheet) {
        ComposerPlusBottomSheet(
            onDismiss = { showPlusSheet = false },
            onCamera = {
                showPlusSheet = false
                runCatching {
                    val (uri, _) = ChatAttachmentsHelper.createCameraImageUri(context)
                    pendingCameraUri = uri
                    takePictureLauncher.launch(uri)
                }.onFailure {
                    onShowBanner("Caméra indisponible sur cet appareil.")
                }
            },
            onPhotos = {
                showPlusSheet = false
                photoPickerLauncher.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            },
            onFiles = {
                showPlusSheet = false
                filePickerLauncher.launch(arrayOf("text/*", "application/json", "application/pdf", "application/xml"))
            },
            onPasteClipboard = {
                showPlusSheet = false
                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                val clip = cm?.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString().orEmpty()
                if (clip.isNotBlank()) {
                    draft = if (draft.isBlank()) clip else "$draft\n$clip"
                    onShowBanner("Contenu collé depuis le presse-papiers.")
                } else {
                    onShowBanner("Presse-papiers vide.")
                }
            },
            onRecordVideo = {
                showPlusSheet = false
                val videoIntent = Intent(MediaStore.ACTION_VIDEO_CAPTURE).apply {
                    putExtra(MediaStore.EXTRA_DURATION_LIMIT, 30)
                }
                runCatching { recordVideoLauncher.launch(videoIntent) }.onFailure {
                    onShowBanner("Enregistrement vidéo indisponible.")
                }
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

    sourcesSheet?.let { sheet ->
        SourcesBottomSheet(
            sources = sheet.sources,
            highlightedIndex = sheet.highlightedIndex,
            onDismiss = { sourcesSheet = null },
        )
    }

    activitySheet?.let { sheet ->
        ActivitySummaryBottomSheet(
            summary = sheet.summary,
            sources = sheet.sources,
            onDismiss = { activitySheet = null },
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
                .size(64.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(ObsidianCard)
                .border(1.dp, ObsidianBorder, RoundedCornerShape(18.dp)),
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

        // Exact React 2-row dark pill chips: Row 1 [YApps] [YNotes], Row 2 centered [YMotion]
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                QuickToolLaunchCard(
                    label = "YApps",
                    icon = Icons.Rounded.Apps,
                    onClick = onOpenYApps,
                )
                QuickToolLaunchCard(
                    label = "YNotes",
                    icon = Icons.Rounded.Mic,
                    onClick = onOpenYNotes,
                )
            }
            QuickToolLaunchCard(
                label = "YMotion",
                icon = Icons.Rounded.Animation,
                onClick = onOpenYMotion,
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
            .height(40.dp)
            .clip(RoundedCornerShape(100.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
            .clickable { onClick() }
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, contentDescription = label, tint = GoldPrimary, modifier = Modifier.size(16.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Medium),
            color = TextPrimary,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
private fun UserMessageBubble(
    content: String,
    attachments: List<ChatAttachment> = emptyList(),
    modifier: Modifier = Modifier,
) {
    val isRtl = remember(content) { MarkdownParser.isRtlText(content) }
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.End,
    ) {
        CompositionLocalProvider(
            LocalLayoutDirection provides if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr,
        ) {
            Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (attachments.isNotEmpty()) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                    ) {
                        attachments.forEach { att ->
                            if (att.kind == "image" && !att.base64Data.isNullOrBlank()) {
                                val bmp = remember(att.id) {
                                    runCatching {
                                        val bytes = Base64.decode(att.base64Data, Base64.NO_WRAP)
                                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                                    }.getOrNull()
                                }
                                if (bmp != null) {
                                    Image(
                                        bitmap = bmp,
                                        contentDescription = att.name,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .size(82.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp)),
                                    )
                                }
                            } else {
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(ObsidianCard)
                                        .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                        .padding(horizontal = 8.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Icon(
                                        if (att.kind == "video") Icons.Rounded.Videocam else Icons.Rounded.AttachFile,
                                        null,
                                        tint = GoldPrimary,
                                        modifier = Modifier.size(13.dp),
                                    )
                                    Text(
                                        text = att.name,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = TextSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    }
                }
                Box(
                    modifier = Modifier
                        .widthIn(max = 310.dp)
                        .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp, bottomStart = 20.dp, bottomEnd = 6.dp))
                        .background(ObsidianRaised)
                        .border(
                            width = 1.dp,
                            color = ObsidianBorder,
                            shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp, bottomStart = 20.dp, bottomEnd = 6.dp),
                        )
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                ) {
                    Text(
                        text = content,
                        style = MaterialTheme.typography.bodyLarge,
                        color = TextPrimary,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun AssistantMessageBlock(
    message: MessageEntity,
    displayContent: String,
    conversationTitle: String,
    isStreamingThis: Boolean,
    isSearchingThis: Boolean,
    isSpeaking: Boolean,
    activitySummary: ActivitySummary?,
    sources: List<TurnSource>,
    generatedAttachments: List<ChatAttachment> = emptyList(),
    followUps: List<String>,
    onToggleSpeak: () -> Unit,
    onOpenActivitySheet: () -> Unit = {},
    onOpenSources: (Int?) -> Unit,
    onSelectFollowUp: (String) -> Unit,
    onRegenerate: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    var copied by remember { mutableStateOf(false) }
    var contextMenuOpen by remember { mutableStateOf(false) }
    var entered by remember(message.id) { mutableStateOf(false) }
    LaunchedEffect(message.id) { entered = true }
    val entranceAlpha by animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
        label = "msg_enter_alpha",
    )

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
                .clip(RoundedCornerShape(12.dp))
                .combinedClickable(
                    onClick = {},
                    onLongClick = { if (!isStreamingThis && displayContent.isNotBlank()) contextMenuOpen = true },
                )
                .padding(horizontal = 2.dp),
        ) {
            // Gold YFactory badge + model subtitle header
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
                modifier = Modifier.padding(bottom = 7.dp),
            ) {
                YFactoryLogoBadge(size = 22.dp)
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(GoldBadgeBg)
                        .border(0.6.dp, GoldBadgeBorder, RoundedCornerShape(6.dp))
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                ) {
                    Text(
                        text = "YFactory",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        ),
                        color = GoldPrimary,
                        maxLines = 1,
                    )
                }
                if (!message.modelId.isNullOrBlank()) {
                    Text(
                        text = message.modelId,
                        style = MaterialTheme.typography.labelSmall,
                        color = TextTertiary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                }
                if (isStreamingThis && !isSearchingThis) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(11.dp),
                        strokeWidth = 1.6.dp,
                        color = GoldPrimary,
                    )
                }
            }

            // Interactive Résumé d'activité > card opening ActivitySummaryBottomSheet
            if (activitySummary != null) {
                ActivitySummaryCard(
                    summary = activitySummary,
                    isRunning = isSearchingThis,
                    onOpenSheet = onOpenActivitySheet,
                )
            }

            // Inline Agent-generated images rendered right inside the conversation!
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
                        val bmp = remember(att.localPath) {
                            runCatching {
                                BitmapFactory.decodeFile(att.localPath)?.asImageBitmap()
                            }.getOrNull()
                        }
                        if (bmp != null) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(ObsidianCard)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp)),
                            ) {
                                Image(
                                    bitmap = bmp,
                                    contentDescription = att.name,
                                    contentScale = ContentScale.FillWidth,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 180.dp, max = 380.dp)
                                        .clip(RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp)),
                                )
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Icon(Icons.Rounded.Image, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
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
                                        Icon(Icons.Rounded.Share, "Partager", tint = GoldPrimary, modifier = Modifier.size(16.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (message.isError && !isStreamingThis) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(StatusRed.copy(alpha = 0.12f))
                        .border(1.dp, StatusRed.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                        .padding(12.dp),
                ) {
                    Text(
                        text = displayContent,
                        style = MaterialTheme.typography.bodyMedium,
                        color = StatusRed,
                    )
                }
            } else if (displayContent.isEmpty() && isStreamingThis) {
                Text(
                    text = if (isSearchingThis) "Exécution en cours…" else "Réflexion…",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextSecondary,
                )
            } else if (displayContent.isNotEmpty() || entranceAlpha > 0f) {
                StreamingMarkdownText(
                    markdown = displayContent,
                    sources = sources,
                    onCitationClick = { idx -> onOpenSources(idx) },
                )
            }

            // Sources pill + sleek non-clipping icon-first action bar + follow-up cards
            if (!isStreamingThis) {
                if (sources.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    SourcesPillButton(
                        sourcesCount = sources.size,
                        onClick = { onOpenSources(null) },
                    )
                }

                Spacer(modifier = Modifier.height(6.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    CompactActionIcon(
                        icon = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                        contentDescription = "Copier",
                        tint = if (copied) GoldPrimary else TextTertiary,
                        onClick = {
                            clipboard.setText(AnnotatedString(displayContent))
                            copied = true
                        },
                    )
                    CompactActionIcon(
                        icon = if (isSpeaking) Icons.Rounded.Stop else Icons.Rounded.VolumeUp,
                        contentDescription = "Lire à voix haute",
                        tint = if (isSpeaking) GoldPrimary else TextTertiary,
                        onClick = onToggleSpeak,
                    )
                    CompactActionIcon(
                        icon = Icons.Rounded.Share,
                        contentDescription = "Partager",
                        tint = TextTertiary,
                        onClick = {
                            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, displayContent)
                            }
                            context.startActivity(Intent.createChooser(sendIntent, "Partager"))
                        },
                    )
                    CompactFormatBadge(
                        label = "MD",
                        onClick = {
                            ReportExporter.shareMarkdownFile(context, conversationTitle, displayContent, sources)
                        },
                    )
                    CompactFormatBadge(
                        label = "PDF",
                        onClick = {
                            ReportExporter.printAsPdf(context, conversationTitle, displayContent, sources)
                        },
                    )
                    CompactFormatBadge(
                        label = "DOCX",
                        onClick = {
                            DocxExporter.shareDocxFile(context, conversationTitle, displayContent, sources)
                        },
                    )
                    CompactActionIcon(
                        icon = Icons.Rounded.Refresh,
                        contentDescription = "Régénérer",
                        tint = TextTertiary,
                        onClick = onRegenerate,
                    )
                }

                if (followUps.isNotEmpty()) {
                    FollowUpCardsColumn(
                        followUps = followUps,
                        onSelectFollowUp = onSelectFollowUp,
                    )
                }
            }
        }

        // Long-press context menu
        DropdownMenu(
            expanded = contextMenuOpen,
            onDismissRequest = { contextMenuOpen = false },
            containerColor = ObsidianRaised,
        ) {
            DropdownMenuItem(
                text = { Text("Copier", color = TextPrimary) },
                leadingIcon = { Icon(Icons.Rounded.ContentCopy, null, tint = TextSecondary) },
                onClick = {
                    contextMenuOpen = false
                    clipboard.setText(AnnotatedString(displayContent))
                    copied = true
                },
            )
            DropdownMenuItem(
                text = { Text(if (isSpeaking) "Arrêter la lecture" else "Lire à voix haute", color = TextPrimary) },
                leadingIcon = { Icon(Icons.Rounded.VolumeUp, null, tint = TextSecondary) },
                onClick = {
                    contextMenuOpen = false
                    onToggleSpeak()
                },
            )
            DropdownMenuItem(
                text = { Text("Exporter DOCX", color = TextPrimary) },
                leadingIcon = { Icon(Icons.Rounded.Description, null, tint = GoldPrimary) },
                onClick = {
                    contextMenuOpen = false
                    DocxExporter.shareDocxFile(context, conversationTitle, displayContent, sources)
                },
            )
            DropdownMenuItem(
                text = { Text("Régénérer", color = TextPrimary) },
                leadingIcon = { Icon(Icons.Rounded.Refresh, null, tint = TextSecondary) },
                onClick = {
                    contextMenuOpen = false
                    onRegenerate()
                },
            )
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
    Box(
        modifier = Modifier
            .size(32.dp)
            .clip(RoundedCornerShape(8.dp))
            .clickable { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = tint,
            modifier = Modifier.size(16.dp),
        )
    }
}

@Composable
private fun CompactFormatBadge(
    label: String,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(7.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(7.dp))
            .clickable { onClick() }
            .padding(horizontal = 7.dp, vertical = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.2.sp,
            ),
            color = TextSecondary,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun IsolatedComposer(
    draft: String,
    onDraftChange: (String) -> Unit,
    settings: AppSettings,
    imageMode: Boolean,
    pendingAttachments: List<ChatAttachment>,
    isStreaming: Boolean,
    isVoiceListening: Boolean,
    voicePartialText: String,
    voiceRmsLevel: Float,
    onSearchModeChange: (SearchMode) -> Unit,
    onToggleAgentEnabled: (Boolean) -> Unit,
    onToggleImageMode: () -> Unit,
    onToggleAgentFullAccess: (Boolean) -> Unit,
    onToggleAgentImage: (Boolean) -> Unit,
    onToggleAgentStories: (Boolean) -> Unit,
    onToggleAgentVideo: (Boolean) -> Unit,
    onToggleAgentSearch: (Boolean) -> Unit,
    onToggleAgentYApps: (Boolean) -> Unit,
    onToggleAgentYNotes: (Boolean) -> Unit,
    onToggleAgentConnectors: (Boolean) -> Unit,
    onOpenPlusMenu: () -> Unit,
    onRemoveAttachment: (String) -> Unit,
    onVoiceInput: () -> Unit,
    onCancelVoice: () -> Unit,
    onCommitVoice: () -> Unit,
    onOpenImageTab: () -> Unit,
    onOpenStoriesTab: () -> Unit,
    onOpenConnectors: () -> Unit,
    onSend: () -> Unit,
    onStop: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val searchMode = settings.searchMode
    val agentEnabled = settings.agentEnabled
    val canSend = draft.trim().isNotEmpty() || pendingAttachments.isNotEmpty()
    var showAgentOptionsSheet by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(ObsidianBg)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // Removable pending attachment chips
        if (pendingAttachments.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                pendingAttachments.forEach { att ->
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianCard)
                            .border(1.dp, GoldPrimary.copy(alpha = 0.4f), RoundedCornerShape(10.dp))
                            .padding(start = 6.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        if (att.kind == "image" && !att.base64Data.isNullOrBlank()) {
                            val thumb = remember(att.id) {
                                runCatching {
                                    val bytes = Base64.decode(att.base64Data, Base64.NO_WRAP)
                                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                                }.getOrNull()
                            }
                            if (thumb != null) {
                                Image(
                                    bitmap = thumb,
                                    contentDescription = att.name,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.size(26.dp).clip(RoundedCornerShape(6.dp)),
                                )
                            }
                        } else {
                            Icon(
                                if (att.kind == "video") Icons.Rounded.Videocam else Icons.Rounded.AttachFile,
                                null,
                                tint = GoldPrimary,
                                modifier = Modifier.size(15.dp),
                            )
                        }
                        Text(
                            text = att.name.take(16),
                            style = MaterialTheme.typography.labelSmall,
                            color = TextPrimary,
                            maxLines = 1,
                        )
                        Icon(
                            Icons.Rounded.Close,
                            "Retirer",
                            tint = TextTertiary,
                            modifier = Modifier
                                .size(15.dp)
                                .clickable { onRemoveAttachment(att.id) },
                        )
                    }
                }
            }
        }

        // Sleek embedded in-app SpeechRecognizer waveform bar (replaces jarring external Google dialog!)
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

        // Row 1 (single clean non-clipping row mirroring React):
        // [Off | Web | Deep] segmented control + independent [✨ Agent IA] pill + independent [🖼️ Image] toggle pill + [Tune]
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
                    .clip(RoundedCornerShape(100.dp))
                    .background(ObsidianCard)
                    .border(
                        1.dp,
                        if (effectiveSearch != SearchMode.OFF) GoldPrimary.copy(alpha = 0.45f) else ObsidianBorder,
                        RoundedCornerShape(100.dp),
                    )
                    .padding(3.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                listOf(SearchMode.OFF, SearchMode.WEB, SearchMode.DEEP).forEach { mode ->
                    val selected = effectiveSearch == mode
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(if (selected) ObsidianRaised else Color.Transparent)
                            .clickable { onSearchModeChange(mode) }
                            .padding(horizontal = 9.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        if (mode == SearchMode.WEB) {
                            Icon(
                                Icons.Rounded.Public,
                                null,
                                tint = if (selected) GoldPrimary else TextTertiary,
                                modifier = Modifier.size(12.dp),
                            )
                        }
                        Text(
                            text = mode.label,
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

            // Independent Agent IA toggle pill
            Row(
                modifier = Modifier
                    .pressScale(0.97f)
                    .clip(RoundedCornerShape(100.dp))
                    .background(if (agentEnabled) GoldContainer else ObsidianCard)
                    .border(
                        1.dp,
                        if (agentEnabled) GoldPrimary.copy(alpha = 0.6f) else ObsidianBorder,
                        RoundedCornerShape(100.dp),
                    )
                    .clickable { onToggleAgentEnabled(!agentEnabled) }
                    .padding(horizontal = 11.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.AutoAwesome,
                    contentDescription = null,
                    tint = if (agentEnabled) GoldPrimary else TextSecondary,
                    modifier = Modifier.size(13.dp),
                )
                Text(
                    text = "Agent IA",
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = if (agentEnabled) FontWeight.SemiBold else FontWeight.Medium,
                    ),
                    color = if (agentEnabled) GoldPrimary else TextPrimary,
                    maxLines = 1,
                    softWrap = false,
                )
            }

            // Independent Image toggle pill (mirrors React button-chat-pill-image)
            Row(
                modifier = Modifier
                    .pressScale(0.97f)
                    .clip(RoundedCornerShape(100.dp))
                    .background(if (imageMode) GoldContainer else ObsidianCard)
                    .border(
                        1.dp,
                        if (imageMode) GoldPrimary.copy(alpha = 0.6f) else ObsidianBorder,
                        RoundedCornerShape(100.dp),
                    )
                    .clickable { onToggleImageMode() }
                    .padding(horizontal = 11.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Image,
                    contentDescription = null,
                    tint = if (imageMode) GoldPrimary else TextSecondary,
                    modifier = Modifier.size(13.dp),
                )
                Text(
                    text = strings.tabImages,
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = if (imageMode) FontWeight.SemiBold else FontWeight.Medium,
                    ),
                    color = if (imageMode) GoldPrimary else TextPrimary,
                    maxLines = 1,
                    softWrap = false,
                )
            }

            if (agentEnabled) {
                val activeCount = listOf(
                    settings.effectiveAgentCanImage,
                    settings.effectiveAgentCanStories,
                    settings.effectiveAgentCanVideo,
                    settings.effectiveAgentCanSearch,
                    settings.effectiveAgentCanYApps,
                    settings.effectiveAgentCanYNotes,
                    settings.effectiveAgentCanConnectors,
                ).count { it }
                Row(
                    modifier = Modifier
                        .pressScale(0.97f)
                        .clip(RoundedCornerShape(100.dp))
                        .background(ObsidianCard)
                        .border(
                            1.dp,
                            if (activeCount > 0) GoldPrimary.copy(alpha = 0.45f) else ObsidianBorder,
                            RoundedCornerShape(100.dp),
                        )
                        .clickable { showAgentOptionsSheet = true }
                        .padding(horizontal = 9.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(
                        Icons.Rounded.Tune,
                        strings.agentPermissionsTitle,
                        tint = if (activeCount > 0) GoldPrimary else TextSecondary,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = "$activeCount/7",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, fontWeight = FontWeight.SemiBold),
                        color = if (activeCount > 0) GoldPrimary else TextTertiary,
                    )
                }
            }

            Spacer(modifier = Modifier.width(4.dp))
        }

        // Row 2: [+] circular button | clean non-truncated placeholder | Mic icon | solid gold circular Voice-Wave button
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .pressScale(0.95f)
                    .clip(CircleShape)
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, CircleShape)
                    .clickable { onOpenPlusMenu() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.Add, strings.addToMessage, tint = TextPrimary, modifier = Modifier.size(20.dp))
            }

            Row(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(24.dp))
                    .background(ObsidianCard)
                    .border(
                        1.dp,
                        if (isVoiceListening) GoldPrimary.copy(alpha = 0.65f) else ObsidianBorder,
                        RoundedCornerShape(24.dp),
                    )
                    .padding(start = 14.dp, end = 4.dp, top = 3.dp, bottom = 3.dp),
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
                            text = when {
                                imageMode && !agentEnabled -> strings.composerPlaceholderImage
                                agentEnabled -> strings.composerPlaceholderAgent
                                else -> strings.composerPlaceholder
                            },
                            style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp),
                            color = TextTertiary,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                    BasicTextField(
                        value = draft,
                        onValueChange = onDraftChange,
                        modifier = Modifier.fillMaxWidth(),
                        textStyle = MaterialTheme.typography.bodyLarge.copy(
                            color = TextPrimary,
                            fontSize = 14.5.sp,
                        ),
                        cursorBrush = SolidColor(GoldPrimary),
                        maxLines = 6,
                    )
                }

                IconButton(
                    onClick = onVoiceInput,
                    modifier = Modifier.size(34.dp),
                ) {
                    Icon(
                        imageVector = if (isVoiceListening) Icons.Rounded.Stop else Icons.Rounded.Mic,
                        contentDescription = "Dictée vocale",
                        tint = if (isVoiceListening) GoldPrimary else TextSecondary,
                        modifier = Modifier.size(18.dp),
                    )
                }

                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .pressScale(0.95f)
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
                            isStreaming -> Icons.Rounded.Stop
                            canSend -> Icons.Rounded.ArrowUpward
                            isVoiceListening -> Icons.Rounded.Check
                            else -> Icons.Rounded.GraphicEq
                        },
                        contentDescription = when {
                            isStreaming -> "Arrêter"
                            canSend -> "Envoyer"
                            else -> "Mode vocal"
                        },
                        tint = OnGold,
                        modifier = Modifier.size(19.dp),
                    )
                }
            }
        }
    }

    // Complete Agent Permissions Bottom Sheet (mirrors React `chatAgent.ts` permissions with native DragHandle)
    if (showAgentOptionsSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
        ModalBottomSheet(
            onDismissRequest = { showAgentOptionsSheet = false },
            sheetState = sheetState,
            containerColor = ObsidianSurface,
            dragHandle = { YFactoryDragHandle() },
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 18.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = strings.agentPermissionsTitle,
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                AgentToggleSheetRow(
                    icon = Icons.Rounded.AutoAwesome,
                    title = "Accès complet à l'agent",
                    subtitle = "Active toutes les capacités ci-dessous automatiquement.",
                    checked = settings.agentFullAccess,
                    onCheckedChange = onToggleAgentFullAccess,
                )
                HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                AgentToggleSheetRow(
                    icon = Icons.Rounded.Image,
                    title = "Image",
                    subtitle = "Générer et éditer des images directement dans le chat (rendu inline).",
                    checked = settings.effectiveAgentCanImage,
                    onCheckedChange = { enabled ->
                        if (settings.agentFullAccess && !enabled) onToggleAgentFullAccess(false)
                        onToggleAgentImage(enabled)
                    },
                )
                AgentToggleSheetRow(
                    icon = Icons.Rounded.AutoStories,
                    title = "Mes histoires (Stories)",
                    subtitle = "Créer/modifier des histoires, scènes, narrations et prompts vidéo.",
                    checked = settings.effectiveAgentCanStories,
                    onCheckedChange = { enabled ->
                        if (settings.agentFullAccess && !enabled) onToggleAgentFullAccess(false)
                        onToggleAgentStories(enabled)
                    },
                )
                AgentToggleSheetRow(
                    icon = Icons.Rounded.Animation,
                    title = "Vidéo / YMotion",
                    subtitle = "Créer des storyboards YMotion et workflows Higgsfield (0 rendu serveur).",
                    checked = settings.effectiveAgentCanVideo,
                    onCheckedChange = { enabled ->
                        if (settings.agentFullAccess && !enabled) onToggleAgentFullAccess(false)
                        onToggleAgentVideo(enabled)
                    },
                )
                AgentToggleSheetRow(
                    icon = Icons.Rounded.TravelExplore,
                    title = "YSearch (Web / Deep)",
                    subtitle = "Recherche web multi-sources avec citations vérifiées.",
                    checked = settings.effectiveAgentCanSearch,
                    onCheckedChange = { enabled ->
                        if (settings.agentFullAccess && !enabled) onToggleAgentFullAccess(false)
                        onToggleAgentSearch(enabled)
                    },
                )
                AgentToggleSheetRow(
                    icon = Icons.Rounded.Apps,
                    title = "YApps",
                    subtitle = "Créer et enregistrer des mini-apps HTML interactives.",
                    checked = settings.effectiveAgentCanYApps,
                    onCheckedChange = { enabled ->
                        if (settings.agentFullAccess && !enabled) onToggleAgentFullAccess(false)
                        onToggleAgentYApps(enabled)
                    },
                )
                AgentToggleSheetRow(
                    icon = Icons.Rounded.Mic,
                    title = "YNotes",
                    subtitle = "Enregistrer et lire vos notes vocales et tâches.",
                    checked = settings.effectiveAgentCanYNotes,
                    onCheckedChange = { enabled ->
                        if (settings.agentFullAccess && !enabled) onToggleAgentFullAccess(false)
                        onToggleAgentYNotes(enabled)
                    },
                )
                AgentToggleSheetRow(
                    icon = Icons.Rounded.Hub,
                    title = "Connecteurs (MCP) & Mémoire",
                    subtitle = "Exécuter les outils MCP connectés et la mémoire locale.",
                    checked = settings.effectiveAgentCanConnectors,
                    onCheckedChange = { enabled ->
                        if (settings.agentFullAccess && !enabled) onToggleAgentFullAccess(false)
                        onToggleAgentConnectors(enabled)
                    },
                )
                Spacer(modifier = Modifier.height(16.dp))
            }
        }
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
            .clip(RoundedCornerShape(16.dp))
            .background(GoldBadgeBg)
            .border(1.dp, GoldPrimary.copy(alpha = 0.45f), RoundedCornerShape(16.dp))
            .padding(horizontal = 12.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // Animated live audio waveform bars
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
            Icon(Icons.Rounded.Close, "Annuler", tint = TextSecondary, modifier = Modifier.size(16.dp))
        }
        Box(
            modifier = Modifier
                .size(30.dp)
                .clip(CircleShape)
                .background(GoldPrimary)
                .clickable { onCommit() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Rounded.Check, "Valider", tint = OnGold, modifier = Modifier.size(16.dp))
        }
    }
}

@Composable
private fun AgentToggleSheetRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(ObsidianCard)
            .border(1.dp, if (checked) GoldPrimary.copy(alpha = 0.4f) else ObsidianBorder, RoundedCornerShape(14.dp))
            .clickable { onCheckedChange(!checked) }
            .padding(horizontal = 12.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        GoldIconBadge(
            icon = icon,
            containerSize = 34.dp,
            iconSize = 18.dp,
            iconTint = if (checked) GoldPrimary else TextTertiary,
            backgroundColor = if (checked) GoldBadgeBg else ObsidianRaised,
        )
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
            Text(subtitle, style = MaterialTheme.typography.labelSmall, color = TextSecondary)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ComposerPlusBottomSheet(
    onDismiss: () -> Unit,
    onCamera: () -> Unit,
    onPhotos: () -> Unit,
    onFiles: () -> Unit,
    onPasteClipboard: () -> Unit,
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
        containerColor = ObsidianSurface,
        dragHandle = { YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                text = strings.addToMessage,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
            )
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SheetActionTile(strings.camera, Icons.Rounded.CameraAlt, onCamera, Modifier.weight(1f))
                SheetActionTile(strings.photos, Icons.Rounded.PhotoLibrary, onPhotos, Modifier.weight(1f))
                SheetActionTile(strings.files, Icons.Rounded.AttachFile, onFiles, Modifier.weight(1f))
            }
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
            SheetActionRow(strings.pasteClipboard, Icons.Rounded.ContentPaste, onPasteClipboard)
            SheetActionRow(strings.recordVideo, Icons.Rounded.Videocam, onRecordVideo)
            SheetActionRow(strings.addToProject, Icons.Rounded.Folder, onAssignProject)
            SheetActionRow(strings.tabStories, Icons.Rounded.AutoStories, onOpenStories)
            SheetActionRow(strings.connectors, Icons.Rounded.Hub, onOpenConnectors)
            Spacer(modifier = Modifier.height(16.dp))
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
            .clip(RoundedCornerShape(14.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
            .clickable { onClick() }
            .padding(vertical = 14.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        GoldIconBadge(icon = icon, contentDescription = label, containerSize = 40.dp, iconSize = 20.dp, cornerRadius = 12.dp)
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
            .clip(RoundedCornerShape(12.dp))
            .background(ObsidianCard)
            .border(0.75.dp, ObsidianBorder, RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        GoldIconBadge(icon = icon, containerSize = 32.dp, iconSize = 17.dp, cornerRadius = 9.dp)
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
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = ObsidianSurface,
        dragHandle = { YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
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
                        modifier = Modifier.clickable { onClear() }.padding(6.dp),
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
                            .clip(RoundedCornerShape(12.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                            .padding(12.dp),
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
            Spacer(modifier = Modifier.height(16.dp))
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
        containerColor = ObsidianSurface,
        dragHandle = { YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = strings.addToProject,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
            )
            if (currentProjectId != null) {
                SheetActionRow("Retirer du projet actuel", Icons.Rounded.Close) { onSelect(null) }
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
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (selected) GoldContainer else ObsidianCard)
                            .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(12.dp))
                            .clickable { onSelect(proj.id) }
                            .padding(horizontal = 12.dp, vertical = 12.dp),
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
                        if (selected) Icon(Icons.Rounded.Check, null, tint = GoldPrimary, modifier = Modifier.size(18.dp))
                    }
                }
            }
            SheetActionRow("+ Gérer / Créer un projet", Icons.Rounded.Add, onCreateProjectClick)
            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}
