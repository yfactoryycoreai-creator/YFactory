package app.yfactory.nativeapp.ui.chat

import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import android.widget.MediaController
import android.widget.VideoView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import app.yfactory.nativeapp.data.remote.ChatAttachment
import app.yfactory.nativeapp.theme.GoldBadgeBg
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.ScrimColor
import app.yfactory.nativeapp.theme.SheetSurface
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.theme.YFShapes
import app.yfactory.nativeapp.ui.components.YFIcons
import app.yfactory.nativeapp.ui.components.YFactoryDragHandle
import app.yfactory.nativeapp.ui.components.pressScale
import java.io.File

/**
 * Horizontal live preview strip displayed directly above the composer BEFORE sending.
 * Supports unlimited mixed images, videos (thumbnail + play badge + duration), and files
 * (extension badge + name + size), with tap-to-preview modal and individual `×` remove buttons.
 */
@Composable
fun ComposerAttachmentPreviewStrip(
    attachments: List<ChatAttachment>,
    onPreview: (ChatAttachment) -> Unit,
    onRemove: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (attachments.isEmpty()) return
    Row(
        modifier = modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        attachments.forEach { att ->
            AttachmentPreviewTile(
                attachment = att,
                removable = true,
                onClick = { onPreview(att) },
                onRemove = { onRemove(att.id) },
            )
        }
    }
}

@Composable
fun AttachmentPreviewTile(
    attachment: ChatAttachment,
    removable: Boolean,
    onClick: () -> Unit,
    onRemove: (() -> Unit)? = null,
) {
    when (attachment.kind) {
        "image", "generated_image" -> {
            val bmp = remember(attachment.id, attachment.base64Data, attachment.localPath) {
                decodeAttachmentBitmap(attachment, maxDim = 256)
            }
            Box(modifier = Modifier.size(66.dp)) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(top = 4.dp, end = 4.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(0.7.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                        .clickable { onClick() },
                    contentAlignment = Alignment.Center,
                ) {
                    if (bmp != null) {
                        Image(
                            bitmap = bmp,
                            contentDescription = attachment.name,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    } else {
                        Icon(YFIcons.ImageIcon, null, tint = GoldPrimary, modifier = Modifier.size(22.dp))
                    }
                }
                if (removable && onRemove != null) {
                    RemoveAttachmentDot(
                        onClick = onRemove,
                        modifier = Modifier.align(Alignment.TopEnd),
                    )
                }
            }
        }

        "video" -> {
            val thumbBmp = remember(attachment.id, attachment.thumbnailBase64) {
                attachment.thumbnailBase64?.let { b64 ->
                    runCatching {
                        val bytes = Base64.decode(b64, Base64.NO_WRAP)
                        decodeDownsampledByteArray(bytes, maxDim = 320)?.asImageBitmap()
                    }.getOrNull()
                }
            }
            val durationText = remember(attachment.durationMs) {
                ChatAttachmentsHelper.formatDuration(attachment.durationMs)
            }
            Box(modifier = Modifier.size(width = 86.dp, height = 66.dp)) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(top = 4.dp, end = 4.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(0.7.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                        .clickable { onClick() },
                    contentAlignment = Alignment.Center,
                ) {
                    if (thumbBmp != null) {
                        Image(
                            bitmap = thumbBmp,
                            contentDescription = attachment.name,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    } else {
                        Icon(YFIcons.Video, null, tint = GoldPrimary, modifier = Modifier.size(22.dp))
                    }
                    // Translucent centered play badge
                    Box(
                        modifier = Modifier
                            .size(24.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.62f))
                            .border(0.8.dp, Color.White.copy(alpha = 0.7f), CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(YFIcons.Play, null, tint = Color.White, modifier = Modifier.size(11.dp))
                    }
                    if (durationText.isNotEmpty()) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .padding(4.dp)
                                .clip(RoundedCornerShape(5.dp))
                                .background(Color.Black.copy(alpha = 0.74f))
                                .padding(horizontal = 4.dp, vertical = 1.dp),
                        ) {
                            Text(
                                text = durationText,
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontSize = 9.sp,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.SemiBold,
                                ),
                                color = Color.White,
                            )
                        }
                    }
                }
                if (removable && onRemove != null) {
                    RemoveAttachmentDot(
                        onClick = onRemove,
                        modifier = Modifier.align(Alignment.TopEnd),
                    )
                }
            }
        }

        else -> {
            val ext = remember(attachment.name, attachment.mimeType) {
                ChatAttachmentsHelper.fileExtensionLabel(attachment.name, attachment.mimeType)
            }
            val sizeText = remember(attachment.sizeBytes) {
                ChatAttachmentsHelper.formatFileSize(attachment.sizeBytes)
            }
            Box(modifier = Modifier.height(66.dp)) {
                Row(
                    modifier = Modifier
                        .padding(top = 4.dp, end = if (removable) 6.dp else 0.dp)
                        .height(62.dp)
                        .widthIn(min = 128.dp, max = 188.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(0.7.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                        .clickable { onClick() }
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(RoundedCornerShape(9.dp))
                            .background(GoldBadgeBg)
                            .border(0.6.dp, GoldPrimary.copy(alpha = 0.35f), RoundedCornerShape(9.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = ext,
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace,
                            ),
                            color = GoldPrimary,
                            maxLines = 1,
                        )
                    }
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = attachment.name,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = sizeText.ifBlank { ext },
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                            color = TextTertiary,
                            maxLines = 1,
                        )
                    }
                }
                if (removable && onRemove != null) {
                    RemoveAttachmentDot(
                        onClick = onRemove,
                        modifier = Modifier.align(Alignment.TopEnd),
                    )
                }
            }
        }
    }
}

@Composable
private fun RemoveAttachmentDot(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .size(20.dp)
            .clip(CircleShape)
            .background(ObsidianRaised)
            .border(0.8.dp, ObsidianBorder, CircleShape)
            .clickable { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Icon(YFIcons.Close, "Retirer", tint = TextPrimary, modifier = Modifier.size(11.dp))
    }
}

private fun computeSampleSize(outWidth: Int, outHeight: Int, maxDim: Int): Int {
    var sample = 1
    val largest = maxOf(outWidth, outHeight)
    while (largest / sample > maxDim * 2 && sample < 16) {
        sample *= 2
    }
    return sample
}

private fun decodeDownsampledByteArray(bytes: ByteArray, maxDim: Int): android.graphics.Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    val opts = BitmapFactory.Options().apply {
        inSampleSize = computeSampleSize(bounds.outWidth, bounds.outHeight, maxDim)
    }
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
}

private fun decodeDownsampledFile(path: String, maxDim: Int): android.graphics.Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    val opts = BitmapFactory.Options().apply {
        inSampleSize = computeSampleSize(bounds.outWidth, bounds.outHeight, maxDim)
    }
    return BitmapFactory.decodeFile(path, opts)
}

fun decodeAttachmentBitmap(att: ChatAttachment, maxDim: Int = 1280) = runCatching {
    when {
        !att.base64Data.isNullOrBlank() -> {
            val bytes = Base64.decode(att.base64Data, Base64.NO_WRAP)
            decodeDownsampledByteArray(bytes, maxDim)?.asImageBitmap()
        }
        !att.localPath.isNullOrBlank() && File(att.localPath).exists() -> {
            decodeDownsampledFile(att.localPath, maxDim)?.asImageBitmap()
        }
        else -> null
    }
}.getOrNull()

/**
 * Full-screen modal preview for images, videos (with native playback controls), and text/PDF/DOCX files.
 */
@Composable
fun AttachmentFullScreenPreviewModal(
    attachment: ChatAttachment,
    onDismiss: () -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    var copied by remember { mutableStateOf(false) }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg)
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = attachment.name,
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val meta = buildList {
                        add(ChatAttachmentsHelper.fileExtensionLabel(attachment.name, attachment.mimeType))
                        val sz = ChatAttachmentsHelper.formatFileSize(attachment.sizeBytes)
                        if (sz.isNotEmpty()) add(sz)
                        val dur = ChatAttachmentsHelper.formatDuration(attachment.durationMs)
                        if (dur.isNotEmpty()) add(dur)
                    }.joinToString(" · ")
                    if (meta.isNotEmpty()) {
                        Text(meta, style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                    }
                }
                if (attachment.kind == "file" && !attachment.textContent.isNullOrBlank()) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (copied) GoldContainer else ObsidianRaised)
                            .border(0.6.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable {
                                clipboard.setText(AnnotatedString(attachment.textContent))
                                copied = true
                            }
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(
                            if (copied) YFIcons.Check else YFIcons.Copy,
                            null,
                            tint = if (copied) GoldPrimary else TextPrimary,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = if (copied) "Copié" else "Copier",
                            style = MaterialTheme.typography.labelSmall,
                            color = if (copied) GoldPrimary else TextPrimary,
                        )
                    }
                }
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(ObsidianRaised)
                        .clickable { onDismiss() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(YFIcons.Close, "Fermer", tint = TextPrimary, modifier = Modifier.size(18.dp))
                }
            }
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(14.dp),
                contentAlignment = Alignment.Center,
            ) {
                when (attachment.kind) {
                    "image", "generated_image" -> {
                        val bmp = remember(attachment.id, attachment.base64Data, attachment.localPath) {
                            decodeAttachmentBitmap(attachment, maxDim = 1600)
                        }
                        if (bmp != null) {
                            Image(
                                bitmap = bmp,
                                contentDescription = attachment.name,
                                contentScale = ContentScale.Fit,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(RoundedCornerShape(16.dp)),
                            )
                        } else {
                            Text("Aperçu indisponible.", color = TextSecondary)
                        }
                    }

                    "video" -> {
                        val pathOrUri = attachment.localPath.orEmpty()
                        if (pathOrUri.isNotBlank()) {
                            var videoViewRef by remember { mutableStateOf<VideoView?>(null) }
                            androidx.compose.runtime.DisposableEffect(pathOrUri) {
                                onDispose {
                                    runCatching {
                                        videoViewRef?.stopPlayback()
                                        videoViewRef?.setMediaController(null)
                                    }
                                    videoViewRef = null
                                }
                            }
                            AndroidView(
                                factory = { ctx ->
                                    VideoView(ctx).apply {
                                        val ctrl = MediaController(ctx)
                                        ctrl.setAnchorView(this)
                                        setMediaController(ctrl)
                                        if (pathOrUri.startsWith("content://") || pathOrUri.startsWith("file://")) {
                                            setVideoURI(Uri.parse(pathOrUri))
                                        } else {
                                            setVideoPath(pathOrUri)
                                        }
                                        setOnPreparedListener { start() }
                                        videoViewRef = this
                                    }
                                },
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(RoundedCornerShape(16.dp)),
                            )
                        } else {
                            Text("Vidéo locale indisponible.", color = TextSecondary)
                        }
                    }

                    else -> {
                        val content = attachment.textContent.orEmpty().ifBlank { "Aucun contenu textuel lisible." }
                        SelectionContainer {
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(ObsidianCard)
                                    .border(0.6.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                                    .verticalScroll(rememberScrollState())
                                    .padding(16.dp),
                            ) {
                                Text(
                                    text = content,
                                    style = MaterialTheme.typography.bodyMedium.copy(
                                        fontFamily = FontFamily.Monospace,
                                        lineHeight = 20.sp,
                                        textDirection = TextDirection.Content,
                                    ),
                                    color = TextPrimary,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Clean native SelectionContainer modal so users can freely highlight and copy any phrase
 * from a user or AI message without LazyColumn scroll conflicts.
 */
@Composable
fun SelectableTextModal(
    title: String,
    text: String,
    onDismiss: () -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    var copiedAll by remember { mutableStateOf(false) }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg)
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(YFIcons.TextSelect, null, tint = GoldPrimary, modifier = Modifier.size(18.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                    Text(
                        text = "Appuyez longuement sur un mot pour sélectionner librement",
                        style = MaterialTheme.typography.labelSmall,
                        color = TextSecondary,
                    )
                }
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (copiedAll) GoldContainer else ObsidianRaised)
                        .border(0.6.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                        .clickable {
                            clipboard.setText(AnnotatedString(text))
                            copiedAll = true
                        }
                        .padding(horizontal = 10.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Icon(
                        if (copiedAll) YFIcons.Check else YFIcons.Copy,
                        null,
                        tint = if (copiedAll) GoldPrimary else TextPrimary,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = if (copiedAll) "Copié" else "Tout copier",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (copiedAll) GoldPrimary else TextPrimary,
                    )
                }
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .background(ObsidianRaised)
                        .clickable { onDismiss() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(YFIcons.Close, "Fermer", tint = TextPrimary, modifier = Modifier.size(16.dp))
                }
            }
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

            SelectionContainer(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(18.dp),
                ) {
                    Text(
                        text = text,
                        style = MaterialTheme.typography.bodyLarge.copy(
                            lineHeight = 24.sp,
                            textDirection = TextDirection.Content,
                        ),
                        color = TextPrimary,
                    )
                }
            }
        }
    }
}

/**
 * Curved Claude-style long-press action sheet for User messages:
 * Copier · Sélectionner le texte · Modifier · Supprimer
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun UserMessageActionSheet(
    onCopy: () -> Unit,
    onSelectText: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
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
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = "Actions sur votre message",
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
                modifier = Modifier.padding(bottom = 2.dp),
            )
            MessageActionSheetRow("Copier", YFIcons.Copy, onClick = onCopy)
            MessageActionSheetRow("Sélectionner le texte", YFIcons.TextSelect, onClick = onSelectText)
            MessageActionSheetRow("Modifier", YFIcons.Pencil, onClick = onEdit)
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder, modifier = Modifier.padding(vertical = 2.dp))
            MessageActionSheetRow("Supprimer", YFIcons.Trash2, isDanger = true, onClick = onDelete)
            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

/**
 * Curved Claude-style long-press action sheet for AI responses:
 * Sélectionner le texte · Copier · Partager · Régénérer · Supprimer
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AssistantMessageActionSheet(
    onSelectText: () -> Unit,
    onCopy: () -> Unit,
    onShare: () -> Unit,
    onRegenerate: () -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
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
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = "Actions sur la réponse",
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
                modifier = Modifier.padding(bottom = 2.dp),
            )
            MessageActionSheetRow("Sélectionner le texte", YFIcons.TextSelect, onClick = onSelectText)
            MessageActionSheetRow("Copier", YFIcons.Copy, onClick = onCopy)
            MessageActionSheetRow("Partager", YFIcons.Share, onClick = onShare)
            MessageActionSheetRow("Régénérer", YFIcons.RefreshCw, onClick = onRegenerate)
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder, modifier = Modifier.padding(vertical = 2.dp))
            MessageActionSheetRow("Supprimer", YFIcons.Trash2, isDanger = true, onClick = onDelete)
            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

@Composable
private fun MessageActionSheetRow(
    label: String,
    icon: ImageVector,
    isDanger: Boolean = false,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .pressScale(0.98f)
            .clip(YFShapes.Control)
            .background(ObsidianCard)
            .border(0.5.dp, if (isDanger) StatusRed.copy(alpha = 0.28f) else ObsidianBorder, YFShapes.Control)
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (isDanger) StatusRed else TextSecondary,
            modifier = Modifier.size(18.dp),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
            color = if (isDanger) StatusRed else TextPrimary,
        )
    }
}

/**
 * Curved dark dialog to edit a user prompt and cleanly regenerate from that turn.
 */
@Composable
fun EditUserMessageDialog(
    initialContent: String,
    onConfirm: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    var draft by remember(initialContent) { mutableStateOf(initialContent) }
    AlertDialog(
        onDismissRequest = onDismiss,
        shape = YFShapes.Dialog,
        containerColor = ObsidianCard,
        title = {
            Text(
                text = "Modifier le message",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "La réponse de l'assistant sera régénérée à partir de ce message modifié.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary,
                )
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 100.dp, max = 240.dp),
                    shape = YFShapes.Control,
                    textStyle = MaterialTheme.typography.bodyMedium.copy(
                        color = TextPrimary,
                        textDirection = TextDirection.Content,
                    ),
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Annuler", color = TextSecondary)
            }
        },
        confirmButton = {
            Button(
                onClick = { onConfirm(draft.trim()) },
                enabled = draft.trim().isNotEmpty(),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = OnGold),
            ) {
                Text("Enregistrer et régénérer", fontWeight = FontWeight.SemiBold)
            }
        },
    )
}
