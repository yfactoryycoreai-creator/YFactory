package app.yfactory.nativeapp.ui.chat

import android.content.Intent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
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
import androidx.compose.ui.graphics.SolidColor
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

@Composable
fun ChatScreen(
    messages: List<MessageEntity>,
    streamingState: StreamingMessageState?,
    isStreaming: Boolean,
    settings: AppSettings,
    hasActiveKey: Boolean,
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

    // Auto-scroll smoothly to the latest message only when near bottom or sending a new prompt
    LaunchedEffect(messages.size, activeStream?.content?.length) {
        if (messages.isNotEmpty()) {
            val lastIndex = messages.lastIndex
            val layoutInfo = listState.layoutInfo
            val lastVisible = layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            val nearBottom = lastIndex - lastVisible <= 2
            if (nearBottom || activeStream != null && lastVisible >= lastIndex - 1) {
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
        // Message stream (weight 1f) completely isolated from composer text state
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            if (messages.isEmpty()) {
                EmptyWelcomeState(
                    providerName = settings.activeProvider.shortName,
                    modelId = settings.activeModelId,
                    hasActiveKey = hasActiveKey,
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
                        val displayContent = if (isCurrentlyStreamingThis) {
                            activeStream!!.content
                        } else {
                            msg.content
                        }
                        if (msg.role == "user") {
                            UserMessageBubble(content = displayContent)
                        } else {
                            AssistantMessageBlock(
                                message = msg,
                                displayContent = displayContent,
                                isStreamingThis = isCurrentlyStreamingThis && isStreaming,
                                onRegenerate = { onRegenerateMessage(msg) },
                            )
                        }
                    }
                }
            }
        }

        // Non-blocking status note (e.g. when Web/Deep selected in Batch 1)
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

        // Isolated composer: typing NEVER recomposes the LazyColumn above!
        IsolatedComposer(
            searchMode = settings.searchMode,
            isStreaming = isStreaming,
            onSearchModeChange = onSearchModeChange,
            onSend = onSendMessage,
            onStop = onStopGeneration,
        )
    }
}

@Composable
private fun EmptyWelcomeState(
    providerName: String,
    modelId: String,
    hasActiveKey: Boolean,
    onQuickPrompt: (String) -> Unit,
    onOpenApiKeys: () -> Unit,
) {
    val suggestions = remember {
        listOf(
            "Résume un concept complexe",
            "Écris un script Kotlin propre",
            "Compare 3 options avec prix (\$25–\$35)",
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
        YFactoryLogoBadge(size = 56.dp)
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = "YFactory Native",
            style = MaterialTheme.typography.headlineMedium,
            textAlign = TextAlign.Center,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = "Direct Zero-Server BYOK · 120fps · $providerName / $modelId",
            style = MaterialTheme.typography.bodySmall,
            color = TextSecondary,
            textAlign = TextAlign.Center,
        )

        if (!hasActiveKey) {
            Spacer(modifier = Modifier.height(18.dp))
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(100.dp))
                    .background(GoldPrimary)
                    .clickable { onOpenApiKeys() }
                    .padding(horizontal = 18.dp, vertical = 10.dp),
            ) {
                Text(
                    text = "Configurer une clé API",
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                    color = OnGold,
                )
            }
        }

        Spacer(modifier = Modifier.height(26.dp))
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
                                .padding(horizontal = 12.dp, vertical = 11.dp),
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
    isStreamingThis: Boolean,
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
        // Subtle model tag
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.padding(bottom = 5.dp),
        ) {
            YFactoryLogoBadge(size = 20.dp)
            Text(
                text = message.modelId ?: "YFactory",
                style = MaterialTheme.typography.labelSmall,
                color = TextTertiary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (isStreamingThis) {
                CircularProgressIndicator(
                    modifier = Modifier.size(11.dp),
                    strokeWidth = 1.6.dp,
                    color = GoldPrimary,
                )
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
                text = "Réflexion…",
                style = MaterialTheme.typography.bodyMedium,
                color = TextSecondary,
            )
        } else {
            StreamingMarkdownText(markdown = displayContent)
        }

        // Action row under assistant message
        if (!isStreamingThis) {
            Spacer(modifier = Modifier.height(6.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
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
                        context.startActivity(Intent.createChooser(sendIntent, "Partager en Markdown"))
                    },
                )
                MessageActionChip(
                    icon = Icons.Rounded.Refresh,
                    label = "Régénérer",
                    tint = TextTertiary,
                    onClick = onRegenerate,
                )
            }
        }
    }
}

@Composable
private fun MessageActionChip(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    tint: androidx.compose.ui.graphics.Color,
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
            modifier = Modifier.size(15.dp),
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
        // Slim single-line horizontal chip row: persistent Off | Web | Deep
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
                            .background(if (selected) GoldContainer else androidx.compose.ui.graphics.Color.Transparent)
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
            if (searchMode != SearchMode.OFF) {
                Text(
                    text = "Batch 2",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                )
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
                        text = "Écrivez un message...",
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

            // Gold Send / Stop button
            val buttonBg = when {
                isStreaming -> GoldPrimary
                canSend -> GoldPrimary
                else -> ObsidianCard
            }
            val buttonTint = when {
                isStreaming || canSend -> OnGold
                else -> TextTertiary
            }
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
