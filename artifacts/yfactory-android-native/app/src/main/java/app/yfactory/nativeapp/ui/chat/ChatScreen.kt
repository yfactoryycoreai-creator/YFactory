package app.yfactory.nativeapp.ui.chat

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.MediaStore
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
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
import app.yfactory.nativeapp.data.agent.AgentTaskLog
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.MessageEntity
import app.yfactory.nativeapp.data.local.ProjectEntity
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.remote.ChatAttachment
import app.yfactory.nativeapp.data.ysearch.ActivitySummary
import app.yfactory.nativeapp.data.ysearch.TurnSource
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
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
import app.yfactory.nativeapp.ui.components.YFactoryLogoBadge
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import java.util.Locale

private val chatJson = Json { ignoreUnknownKeys = true }

private data class SourcesSheetState(
    val sources: List<TurnSource>,
    val highlightedIndex: Int? = null,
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
    onToggleAgentStories: (Boolean) -> Unit,
    onSendMessage: (String) -> Unit,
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
    val activeStream = streamingState
    var sourcesSheet by remember { mutableStateOf<SourcesSheetState?>(null) }
    var showPlusSheet by remember { mutableStateOf(false) }
    var draft by rememberSaveable { mutableStateOf("") }
    var imageGenMode by rememberSaveable { mutableStateOf(false) }
    var speakingMsgId by remember { mutableStateOf<String?>(null) }
    var pendingCameraUri by remember { mutableStateOf<Uri?>(null) }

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

    // Activity launchers for composer + menu & microphone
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

    val speechLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data
                ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()
                ?.trim()
            if (!spoken.isNullOrEmpty()) {
                draft = if (draft.isBlank()) spoken else "$draft $spoken"
            }
        }
    }

    fun launchVoiceInput() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Parlez maintenant…")
        }
        runCatching { speechLauncher.launch(intent) }.onFailure {
            onShowBanner("Dictée vocale indisponible sur cet appareil.")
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
                            UserMessageBubble(content = displayContent, attachments = atts)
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
                                followUps = followUps,
                                onToggleSpeak = { toggleSpeak(msg.id, displayContent) },
                                onOpenSources = { highlight ->
                                    if (sources.isNotEmpty()) {
                                        sourcesSheet = SourcesSheetState(sources, highlight)
                                    }
                                },
                                onSelectFollowUp = onSendMessage,
                                onRegenerate = { onRegenerateMessage(msg) },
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
                    contentDescription = "Fermer",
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
            searchMode = settings.searchMode,
            agentEnabled = settings.agentEnabled,
            imageMode = imageGenMode,
            agentFullAccess = settings.agentFullAccess,
            agentConnectStories = settings.agentConnectStories,
            pendingAttachments = pendingAttachments,
            isStreaming = isStreaming,
            onSearchModeChange = onSearchModeChange,
            onToggleAgentEnabled = onToggleAgentEnabled,
            onToggleImageMode = { imageGenMode = !imageGenMode },
            onToggleAgentFullAccess = onToggleAgentFullAccess,
            onToggleAgentStories = onToggleAgentStories,
            onOpenPlusMenu = { showPlusSheet = true },
            onRemoveAttachment = onRemoveAttachment,
            onVoiceInput = { launchVoiceInput() },
            onOpenImageTab = onOpenImageTab,
            onOpenStoriesTab = onOpenStoriesTab,
            onOpenConnectors = onOpenConnectors,
            onSend = {
                val toSend = draft
                draft = ""
                if (imageGenMode && toSend.isNotBlank() && !settings.agentEnabled) {
                    onToggleAgentEnabled(true)
                    onSendMessage("Génère une image : $toSend")
                } else {
                    onSendMessage(toSend)
                }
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
}

@Composable
private fun EmptyWelcomeState(
    hasAnySavedKey: Boolean,
    onOpenApiKeys: () -> Unit,
    onOpenYApps: () -> Unit,
    onOpenYNotes: () -> Unit,
    onOpenYMotion: () -> Unit,
) {
    // Keep unused parameters cleanly referenced without rendering the removed yellow CTA
    val _unusedKeys = hasAnySavedKey
    val _unusedOpen = onOpenApiKeys
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        // Rounded dark Y logo matching React's .yf-brand-hero-mark (64dp)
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
            text = "Bonjour !",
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
) {
    val isRtl = remember(content) { MarkdownParser.isRtlText(content) }
    Row(
        modifier = Modifier.fillMaxWidth(),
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
    followUps: List<String>,
    onToggleSpeak: () -> Unit,
    onOpenSources: (Int?) -> Unit,
    onSelectFollowUp: (String) -> Unit,
    onRegenerate: () -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    var copied by remember { mutableStateOf(false) }
    var contextMenuOpen by remember { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1600)
            copied = false
        }
    }

    Box {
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
            // Subtle brand + model header
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.padding(bottom = 6.dp),
            ) {
                YFactoryLogoBadge(size = 20.dp)
                Text(
                    text = message.modelId ?: "YFactory",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (isStreamingThis && !isSearchingThis) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(11.dp),
                        strokeWidth = 1.6.dp,
                        color = GoldPrimary,
                    )
                }
            }

            // Collapsible Résumé d'activité for Web, Deep & Agent IA turns
            if (activitySummary != null) {
                ActivitySummaryCard(
                    summary = activitySummary,
                    isRunning = isSearchingThis,
                )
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
            } else {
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
    searchMode: SearchMode,
    agentEnabled: Boolean,
    imageMode: Boolean,
    agentFullAccess: Boolean,
    agentConnectStories: Boolean,
    pendingAttachments: List<ChatAttachment>,
    isStreaming: Boolean,
    onSearchModeChange: (SearchMode) -> Unit,
    onToggleAgentEnabled: (Boolean) -> Unit,
    onToggleImageMode: () -> Unit,
    onToggleAgentFullAccess: (Boolean) -> Unit,
    onToggleAgentStories: (Boolean) -> Unit,
    onOpenPlusMenu: () -> Unit,
    onRemoveAttachment: (String) -> Unit,
    onVoiceInput: () -> Unit,
    onOpenImageTab: () -> Unit,
    onOpenStoriesTab: () -> Unit,
    onOpenConnectors: () -> Unit,
    onSend: () -> Unit,
    onStop: () -> Unit,
) {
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

        // Row 1 (single clean non-clipping row mirroring React):
        // [Off | Web | Deep] segmented control + independent [✨ Agent IA] pill + independent [🖼️ Image] toggle pill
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
                    text = "Image",
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = if (imageMode) FontWeight.SemiBold else FontWeight.Medium,
                    ),
                    color = if (imageMode) GoldPrimary else TextPrimary,
                    maxLines = 1,
                    softWrap = false,
                )
            }

            if (agentEnabled) {
                val activeCount = (if (agentFullAccess) 1 else 0) + (if (agentConnectStories) 1 else 0)
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(ObsidianCard)
                        .border(
                            1.dp,
                            if (activeCount > 0) GoldPrimary.copy(alpha = 0.45f) else ObsidianBorder,
                            RoundedCornerShape(100.dp),
                        )
                        .clickable { showAgentOptionsSheet = true }
                        .padding(horizontal = 8.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Icon(
                        Icons.Rounded.Tune,
                        "Options Agent IA",
                        tint = if (activeCount > 0) GoldPrimary else TextSecondary,
                        modifier = Modifier.size(14.dp),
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
                    .clip(CircleShape)
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, CircleShape)
                    .clickable { onOpenPlusMenu() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.Add, "Ajouter", tint = TextPrimary, modifier = Modifier.size(20.dp))
            }

            Row(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(24.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(24.dp))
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
                                imageMode && !agentEnabled -> "Décrivez l'image..."
                                agentEnabled -> "Demandez à l'Agent IA..."
                                else -> "Écrivez un message..."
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
                        imageVector = Icons.Rounded.Mic,
                        contentDescription = "Dictée vocale",
                        tint = TextSecondary,
                        modifier = Modifier.size(18.dp),
                    )
                }

                Box(
                    modifier = Modifier
                        .size(36.dp)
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

    if (showAgentOptionsSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showAgentOptionsSheet = false },
            sheetState = sheetState,
            containerColor = ObsidianSurface,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = "Options Agent IA",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                AgentToggleSheetRow(
                    title = "Accès complet à l'agent",
                    subtitle = "Autorise la lecture et la création dans YApps, YNotes, Mémoire et Connecteurs.",
                    checked = agentFullAccess,
                    onCheckedChange = onToggleAgentFullAccess,
                )
                AgentToggleSheetRow(
                    title = "Connecté à vos histoires",
                    subtitle = "Permet à l'agent de consulter et d'enrichir vos histoires et scènes.",
                    checked = agentConnectStories,
                    onCheckedChange = onToggleAgentStories,
                )
                Spacer(modifier = Modifier.height(14.dp))
            }
        }
    }
}

@Composable
private fun AgentToggleSheetRow(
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
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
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
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = ObsidianSurface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                text = "Ajouter au message",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
            )
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SheetActionTile("Appareil photo", Icons.Rounded.CameraAlt, onCamera, Modifier.weight(1f))
                SheetActionTile("Photos", Icons.Rounded.PhotoLibrary, onPhotos, Modifier.weight(1f))
                SheetActionTile("Fichiers", Icons.Rounded.AttachFile, onFiles, Modifier.weight(1f))
            }
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
            SheetActionRow("Coller du presse-papiers", Icons.Rounded.ContentPaste, onPasteClipboard)
            SheetActionRow("Enregistrer une vidéo", Icons.Rounded.Videocam, onRecordVideo)
            SheetActionRow("Ajouter au projet", Icons.Rounded.Folder, onAssignProject)
            SheetActionRow("Mes histoires", Icons.Rounded.AutoStories, onOpenStories)
            SheetActionRow("Connecteurs", Icons.Rounded.Hub, onOpenConnectors)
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
            .clip(RoundedCornerShape(14.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
            .clickable { onClick() }
            .padding(vertical = 14.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(icon, label, tint = GoldPrimary, modifier = Modifier.size(22.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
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
            .clip(RoundedCornerShape(12.dp))
            .background(ObsidianCard)
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, null, tint = GoldPrimary, modifier = Modifier.size(19.dp))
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
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = ObsidianSurface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "Tâches de l'agent (${logs.size})",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    modifier = Modifier.weight(1f),
                )
                if (logs.isNotEmpty()) {
                    Text(
                        text = "Effacer",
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
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = ObsidianSurface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = "Ajouter au projet",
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
