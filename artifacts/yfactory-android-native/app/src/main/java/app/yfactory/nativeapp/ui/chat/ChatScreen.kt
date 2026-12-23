package app.yfactory.nativeapp.ui.chat

import android.content.Intent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.TravelExplore
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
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
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.MessageEntity
import app.yfactory.nativeapp.data.model.SearchMode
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
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.ui.components.YFactoryLogoBadge
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json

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
    statusBanner: String?,
    listState: LazyListState,
    onDismissBanner: () -> Unit,
    onSearchModeChange: (SearchMode) -> Unit,
    onSendMessage: (String) -> Unit,
    onStopGeneration: () -> Unit,
    onRegenerateMessage: (MessageEntity) -> Unit,
    onOpenApiKeys: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val activeStream = streamingState
    var sourcesSheet by remember { mutableStateOf<SourcesSheetState?>(null) }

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
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            if (messages.isEmpty()) {
                EmptyWelcomeState(
                    hasAnySavedKey = hasAnySavedKey,
                    onQuickPrompt = onSendMessage,
                    onOpenApiKeys = onOpenApiKeys,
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
                            UserMessageBubble(content = displayContent)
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
                                activitySummary = activitySummary,
                                sources = sources,
                                followUps = followUps,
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
            searchMode = settings.searchMode,
            isStreaming = isStreaming,
            onSearchModeChange = onSearchModeChange,
            onSend = onSendMessage,
            onStop = onStopGeneration,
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
    onQuickPrompt: (String) -> Unit,
    onOpenApiKeys: () -> Unit,
) {
    val suggestions = remember {
        listOf(
            "Résume un concept complexe",
            "Écris une fonction Kotlin propre",
            "Compare 3 services cloud avec prix",
            "اكتب خطة عمل مختصرة لليوم",
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        YFactoryLogoBadge(size = 64.dp)
        Spacer(modifier = Modifier.height(18.dp))
        Text(
            text = "Bonjour !",
            style = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.SemiBold),
            color = TextPrimary,
            textAlign = TextAlign.Center,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = "Comment puis-je vous aider ?",
            style = MaterialTheme.typography.bodyMedium,
            color = TextSecondary,
            textAlign = TextAlign.Center,
        )

        // Show CTA ONLY when zero API keys are saved
        if (!hasAnySavedKey) {
            Spacer(modifier = Modifier.height(20.dp))
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(100.dp))
                    .background(GoldPrimary)
                    .clickable { onOpenApiKeys() }
                    .padding(horizontal = 20.dp, vertical = 10.dp),
            ) {
                Text(
                    text = "Configurer une clé API",
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                    color = OnGold,
                )
            }
        }

        Spacer(modifier = Modifier.height(30.dp))
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            suggestions.chunked(2).forEach { pair ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    pair.forEach { prompt ->
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(14.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                                .clickable { onQuickPrompt(prompt) }
                                .padding(horizontal = 12.dp, vertical = 12.dp),
                        ) {
                            val isRtl = MarkdownParser.isRtlText(prompt)
                            CompositionLocalProvider(
                                LocalLayoutDirection provides if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr,
                            ) {
                                Text(
                                    text = prompt,
                                    style = MaterialTheme.typography.bodySmall.copy(color = TextPrimary),
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun UserMessageBubble(content: String) {
    val isRtl = remember(content) { MarkdownParser.isRtlText(content) }
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.End,
    ) {
        CompositionLocalProvider(
            LocalLayoutDirection provides if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr,
        ) {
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

@Composable
private fun AssistantMessageBlock(
    message: MessageEntity,
    displayContent: String,
    conversationTitle: String,
    isStreamingThis: Boolean,
    isSearchingThis: Boolean,
    activitySummary: ActivitySummary?,
    sources: List<TurnSource>,
    followUps: List<String>,
    onOpenSources: (Int?) -> Unit,
    onSelectFollowUp: (String) -> Unit,
    onRegenerate: () -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    var copied by remember { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1600)
            copied = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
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

        // Collapsible Résumé d'activité for Web & Deep turns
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
                text = if (isSearchingThis) "Analyse des sources en cours…" else "Réflexion…",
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

        // Sources pill + Action bar + Follow-up cards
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
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                MessageActionChip(
                    icon = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                    label = if (copied) "Copié" else "Copier",
                    tint = if (copied) GoldPrimary else TextTertiary,
                    onClick = {
                        clipboard.setText(AnnotatedString(displayContent))
                        copied = true
                    },
                )
                MessageActionChip(
                    icon = Icons.Rounded.Share,
                    label = "Partager",
                    tint = TextTertiary,
                    onClick = {
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, displayContent)
                        }
                        context.startActivity(Intent.createChooser(sendIntent, "Partager"))
                    },
                )
                MessageActionChip(
                    icon = Icons.Rounded.Description,
                    label = "MD",
                    tint = TextTertiary,
                    onClick = {
                        ReportExporter.shareMarkdownFile(context, conversationTitle, displayContent, sources)
                    },
                )
                MessageActionChip(
                    icon = Icons.Rounded.PictureAsPdf,
                    label = "PDF",
                    tint = TextTertiary,
                    onClick = {
                        ReportExporter.printAsPdf(context, conversationTitle, displayContent, sources)
                    },
                )
                MessageActionChip(
                    icon = Icons.Rounded.Refresh,
                    label = "Régénérer",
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
}

@Composable
private fun MessageActionChip(
    icon: ImageVector,
    label: String,
    tint: Color,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .clickable { onClick() }
            .padding(horizontal = 8.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = tint,
            modifier = Modifier.size(14.dp),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = tint,
        )
    }
}

@Composable
private fun IsolatedComposer(
    searchMode: SearchMode,
    isStreaming: Boolean,
    onSearchModeChange: (SearchMode) -> Unit,
    onSend: (String) -> Unit,
    onStop: () -> Unit,
) {
    var draft by rememberSaveable { mutableStateOf("") }
    val canSend = draft.trim().isNotEmpty()

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(ObsidianSurface)
            .border(width = 0.5.dp, color = ObsidianBorder)
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        // Clean single-line horizontal chip row: persisted Off | Web | Deep
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(100.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                    .padding(2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SearchMode.entries.forEach { mode ->
                    val selected = searchMode == mode
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(if (selected) GoldContainer else Color.Transparent)
                            .clickable { onSearchModeChange(mode) }
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        if (mode == SearchMode.WEB) {
                            Icon(
                                imageVector = Icons.Rounded.Public,
                                contentDescription = null,
                                tint = if (selected) GoldPrimary else TextTertiary,
                                modifier = Modifier.size(12.dp),
                            )
                        } else if (mode == SearchMode.DEEP) {
                            Icon(
                                imageVector = Icons.Rounded.TravelExplore,
                                contentDescription = null,
                                tint = if (selected) GoldPrimary else TextTertiary,
                                modifier = Modifier.size(12.dp),
                            )
                        }
                        Text(
                            text = mode.label,
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                            ),
                            color = if (selected) GoldPrimary else TextSecondary,
                        )
                    }
                }
            }
        }

        // Sleek rounded input capsule
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(26.dp))
                .background(ObsidianRaised)
                .border(1.dp, ObsidianBorder, RoundedCornerShape(26.dp))
                .padding(start = 16.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 36.dp, max = 140.dp)
                    .padding(vertical = 7.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (draft.isEmpty()) {
                    Text(
                        text = when (searchMode) {
                            SearchMode.WEB -> "Rechercher sur le web…"
                            SearchMode.DEEP -> "Lancer une recherche approfondie…"
                            SearchMode.OFF -> "Écrivez un message..."
                        },
                        style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp),
                        color = TextTertiary,
                    )
                }
                BasicTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    modifier = Modifier.fillMaxWidth(),
                    textStyle = MaterialTheme.typography.bodyLarge.copy(
                        color = TextPrimary,
                        fontSize = 15.sp,
                    ),
                    cursorBrush = SolidColor(GoldPrimary),
                    maxLines = 6,
                )
            }

            Spacer(modifier = Modifier.width(6.dp))

            val buttonBg = if (isStreaming || canSend) GoldPrimary else ObsidianCard
            val buttonTint = if (isStreaming || canSend) OnGold else TextTertiary
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(buttonBg)
                    .clickable(enabled = isStreaming || canSend) {
                        if (isStreaming) {
                            onStop()
                        } else {
                            val toSend = draft
                            draft = ""
                            onSend(toSend)
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = if (isStreaming) Icons.Rounded.Stop else Icons.Rounded.ArrowUpward,
                    contentDescription = if (isStreaming) "Arrêter" else "Envoyer",
                    tint = buttonTint,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}
