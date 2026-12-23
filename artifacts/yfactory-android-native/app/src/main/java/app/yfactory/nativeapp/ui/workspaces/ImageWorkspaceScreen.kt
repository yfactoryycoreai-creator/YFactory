package app.yfactory.nativeapp.ui.workspaces

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.GeneratedImageEntity
import app.yfactory.nativeapp.data.local.LocalImageStorage
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.ImageAspectRatio
import app.yfactory.nativeapp.data.remote.ImageGenerationClient
import app.yfactory.nativeapp.data.remote.ImageModelOption
import app.yfactory.nativeapp.data.remote.ImageStylePreset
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
import kotlinx.coroutines.launch

@Composable
fun ImageWorkspaceScreen(
    settings: AppSettings,
    configuredProviders: Set<String>,
    studioRepository: StudioRepository,
    imageClient: ImageGenerationClient,
    providerRouter: AiProviderRouter,
    preferencesManager: PreferencesManager,
    onOpenApiKeys: () -> Unit,
    onSwitchToAgent: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val gallery by studioRepository.observeImages().collectAsState(initial = emptyList())

    val availableModels = remember(settings, configuredProviders) {
        imageClient.availableImageModels(settings, configuredProviders)
    }

    var selectedOption by remember(availableModels, settings.imageProviderId, settings.imageModelId) {
        mutableStateOf(
            availableModels.firstOrNull {
                it.provider.id == settings.imageProviderId && it.modelId == settings.imageModelId
            } ?: availableModels.firstOrNull(),
        )
    }
    var prompt by remember { mutableStateOf("") }
    var aspectRatio by remember { mutableStateOf(ImageAspectRatio.SQUARE) }
    var stylePreset by remember { mutableStateOf(ImageStylePreset.PHOTOREALISTIC) }
    var isGenerating by remember { mutableStateOf(false) }
    var isEnhancing by remember { mutableStateOf(false) }
    var showModelMenu by remember { mutableStateOf(false) }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var statusError by remember { mutableStateOf(false) }
    var previewImage by remember { mutableStateOf<GeneratedImageEntity?>(null) }

    LazyVerticalGrid(
        columns = GridCells.Fixed(2),
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
        contentPadding = PaddingValues(14.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item(key = "studio_header", span = { GridItemSpan(2) }) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text(
                            text = "Image Studio",
                            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
                            color = TextPrimary,
                        )
                        Text(
                            text = "Direct BYOK · Galerie locale 120fps",
                            style = MaterialTheme.typography.labelSmall,
                            color = TextTertiary,
                        )
                    }
                    if (gallery.isNotEmpty()) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                                .padding(horizontal = 10.dp, vertical = 4.dp),
                        ) {
                            Text(
                                text = "${gallery.size} image${if (gallery.size > 1) "s" else ""}",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary,
                            )
                        }
                    }
                }

                // Prompt card
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    OutlinedTextField(
                        value = prompt,
                        onValueChange = { prompt = it },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = {
                            Text(
                                text = "Décrivez l'image à générer (FR / AR / EN)…",
                                style = MaterialTheme.typography.bodyMedium,
                                color = TextTertiary,
                            )
                        },
                        minLines = 2,
                        maxLines = 5,
                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = TextPrimary),
                        shape = RoundedCornerShape(12.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = GoldPrimary,
                            unfocusedBorderColor = ObsidianBorder,
                            focusedContainerColor = ObsidianSurface,
                            unfocusedContainerColor = ObsidianSurface,
                            cursorColor = GoldPrimary,
                        ),
                    )

                    // Aspect Ratio chips
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        ImageAspectRatio.entries.forEach { ratio ->
                            val selected = aspectRatio == ratio
                            StudioChip(
                                label = ratio.label,
                                selected = selected,
                                onClick = { aspectRatio = ratio },
                            )
                        }
                    }

                    // Style Preset chips
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        ImageStylePreset.entries.forEach { style ->
                            val selected = stylePreset == style
                            StudioChip(
                                label = style.label,
                                selected = selected,
                                onClick = { stylePreset = style },
                            )
                        }
                    }

                    // Provider/Model selector + Enhance button
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(modifier = Modifier.weight(1f)) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(38.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianSurface)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .clickable(enabled = availableModels.isNotEmpty()) { showModelMenu = true }
                                    .padding(horizontal = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Tune,
                                    contentDescription = null,
                                    tint = GoldPrimary,
                                    modifier = Modifier.size(15.dp),
                                )
                                Text(
                                    text = selectedOption?.label ?: "Aucun modèle image",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (selectedOption != null) TextPrimary else TextTertiary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            DropdownMenu(
                                expanded = showModelMenu,
                                onDismissRequest = { showModelMenu = false },
                                containerColor = ObsidianRaised,
                            ) {
                                availableModels.forEach { opt ->
                                    DropdownMenuItem(
                                        text = {
                                            Text(
                                                text = opt.label,
                                                color = if (opt == selectedOption) GoldPrimary else TextPrimary,
                                                style = MaterialTheme.typography.bodySmall,
                                            )
                                        },
                                        onClick = {
                                            selectedOption = opt
                                            showModelMenu = false
                                            scope.launch {
                                                preferencesManager.setActiveImageModel(opt.provider.id, opt.modelId)
                                            }
                                        },
                                    )
                                }
                            }
                        }

                        Row(
                            modifier = Modifier
                                .height(38.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianRaised)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .clickable(enabled = !isEnhancing && prompt.isNotBlank()) {
                                    isEnhancing = true
                                    statusMessage = null
                                    scope.launch {
                                        val target = providerRouter.resolveBestChatTarget(settings)
                                        if (target == null) {
                                            statusError = true
                                            statusMessage = "Configurez un modèle texte dans Provider Center pour améliorer le prompt."
                                        } else {
                                            val improved = providerRouter.completeJson(
                                                provider = target.first,
                                                modelId = target.second,
                                                settings = settings,
                                                systemPrompt = "You are an expert image prompt engineer. Rewrite the user's idea into one rich, vivid, detailed image generation prompt (English or matching language). Output ONLY the improved prompt text, no quotes, no preamble.",
                                                userPrompt = prompt.trim(),
                                                temperature = 0.7,
                                                maxTokens = 260,
                                                timeoutMs = 20_000L,
                                            )
                                            if (!improved.isNullOrBlank()) {
                                                prompt = improved.trim()
                                                statusError = false
                                                statusMessage = "Prompt amélioré avec ${target.first.shortName}."
                                            } else {
                                                statusError = true
                                                statusMessage = "Impossible d'améliorer le prompt pour le moment."
                                            }
                                        }
                                        isEnhancing = false
                                    }
                                }
                                .padding(horizontal = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            if (isEnhancing) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(13.dp),
                                    strokeWidth = 1.8.dp,
                                    color = GoldPrimary,
                                )
                            } else {
                                Icon(
                                    imageVector = Icons.Rounded.AutoFixHigh,
                                    contentDescription = "Améliorer le prompt",
                                    tint = GoldPrimary,
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                            Text(
                                text = "IA",
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                            )
                        }
                    }

                    // Primary Generate CTA or Provider Center shortcut
                    if (availableModels.isEmpty()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(44.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(GoldContainer)
                                .border(1.dp, GoldPrimary.copy(alpha = 0.4f), RoundedCornerShape(12.dp))
                                .clickable { onOpenApiKeys() },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(Icons.Rounded.Key, null, tint = GoldPrimary, modifier = Modifier.size(17.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Configurer une clé image (Gemini, OpenAI…)",
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                color = GoldPrimary,
                            )
                        }
                    } else {
                        val opt = selectedOption ?: availableModels.first()
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(44.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (isGenerating || prompt.isBlank()) GoldPrimary.copy(alpha = 0.55f) else GoldPrimary)
                                .clickable(enabled = !isGenerating && prompt.isNotBlank()) {
                                    isGenerating = true
                                    statusMessage = null
                                    val promptSnap = prompt.trim()
                                    val ratioSnap = aspectRatio
                                    val styleSnap = stylePreset
                                    scope.launch {
                                        val appCtx = context.applicationContext as? app.yfactory.nativeapp.YFactoryApp
                                        val skillPrompt = appCtx?.batch4Repository?.applySkillsToImagePrompt(promptSnap) ?: promptSnap
                                        val res = imageClient.generateImage(
                                            provider = opt.provider,
                                            modelId = opt.modelId,
                                            prompt = skillPrompt,
                                            aspectRatio = ratioSnap,
                                            style = styleSnap,
                                            settings = settings,
                                        )
                                        res.onSuccess { generated ->
                                            studioRepository.insertImage(
                                                GeneratedImageEntity(
                                                    id = generated.id,
                                                    prompt = promptSnap,
                                                    enhancedPrompt = null,
                                                    filePath = generated.filePath,
                                                    providerId = generated.providerId,
                                                    modelId = generated.modelId,
                                                    aspectRatio = ratioSnap.id,
                                                    stylePreset = styleSnap.label,
                                                    width = generated.width,
                                                    height = generated.height,
                                                    createdAt = System.currentTimeMillis(),
                                                ),
                                            )
                                            statusError = false
                                            statusMessage = "Image générée (${opt.provider.shortName})."
                                        }.onFailure { err ->
                                            statusError = true
                                            statusMessage = err.message ?: "Échec de génération."
                                        }
                                        isGenerating = false
                                    }
                                },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            if (isGenerating) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(16.dp),
                                    strokeWidth = 2.dp,
                                    color = OnGold,
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = "Génération en cours…",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = OnGold,
                                )
                            } else {
                                Icon(Icons.Rounded.AutoAwesome, null, tint = OnGold, modifier = Modifier.size(17.dp))
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = "Générer l'image",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = OnGold,
                                )
                            }
                        }
                    }

                    if (!statusMessage.isNullOrBlank()) {
                        val tint = if (statusError) StatusRed else StatusGreen
                        Text(
                            text = statusMessage.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = tint,
                        )
                    }
                }
            }
        }

        if (gallery.isEmpty()) {
            item(key = "gallery_empty", span = { GridItemSpan(2) }) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.AutoAwesome,
                        contentDescription = null,
                        tint = GoldPrimary.copy(alpha = 0.7f),
                        modifier = Modifier.size(30.dp),
                    )
                    Text(
                        text = "Votre galerie locale est vide",
                        style = MaterialTheme.typography.titleSmall,
                        color = TextPrimary,
                    )
                    Text(
                        text = "Les images générées sont stockées directement sur votre appareil (filesDir), sans serveur intermédiaire.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                    )
                }
            }
        } else {
            items(gallery, key = { it.id }) { img ->
                GalleryImageTile(
                    image = img,
                    onClick = { previewImage = img },
                )
            }
        }

        item(key = "bottom_space", span = { GridItemSpan(2) }) {
            Spacer(modifier = Modifier.height(16.dp))
        }
    }

    previewImage?.let { img ->
        FullScreenImagePreviewDialog(
            image = img,
            onDismiss = { previewImage = null },
            onSaveToGallery = {
                scope.launch {
                    val res = LocalImageStorage.saveToGallery(context, img.filePath, "yfactory_${img.id.take(8)}")
                    statusError = res.isFailure
                    statusMessage = res.getOrElse { it.message ?: "Erreur sauvegarde." }
                }
            },
            onShare = { LocalImageStorage.shareImage(context, img.filePath, img.prompt) },
            onCopyPrompt = {
                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                cm?.setPrimaryClip(ClipData.newPlainText("Prompt YFactory", img.prompt))
                statusError = false
                statusMessage = "Prompt copié."
            },
            onDelete = {
                scope.launch {
                    studioRepository.deleteImage(img)
                    previewImage = null
                }
            },
        )
    }
}

@Composable
private fun StudioChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(100.dp))
            .background(if (selected) GoldContainer else ObsidianSurface)
            .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
            .clickable { onClick() }
            .padding(horizontal = 11.dp, vertical = 6.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            ),
            color = if (selected) GoldPrimary else TextSecondary,
            maxLines = 1,
        )
    }
}

@Composable
fun LocalBitmapThumbnail(
    filePath: String?,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
    maxDim: Int = 640,
) {
    var bitmap by remember(filePath, maxDim) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(filePath, maxDim) {
        bitmap = LocalImageStorage.loadBitmap(filePath, maxDim)
    }
    if (bitmap != null) {
        Image(
            bitmap = bitmap!!.asImageBitmap(),
            contentDescription = contentDescription,
            modifier = modifier,
            contentScale = contentScale,
        )
    } else {
        Box(
            modifier = modifier.background(ObsidianRaised),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Rounded.AutoAwesome,
                contentDescription = null,
                tint = TextTertiary,
                modifier = Modifier.size(22.dp),
            )
        }
    }
}

@Composable
private fun GalleryImageTile(
    image: GeneratedImageEntity,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .aspectRatio(1f)
            .clip(RoundedCornerShape(14.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
            .clickable { onClick() },
    ) {
        LocalBitmapThumbnail(
            filePath = image.filePath,
            contentDescription = image.prompt,
            modifier = Modifier.fillMaxSize(),
            maxDim = 512,
        )
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .background(Color(0xAA0B0B0E))
                .padding(horizontal = 8.dp, vertical = 6.dp),
        ) {
            Text(
                text = image.prompt,
                style = MaterialTheme.typography.labelSmall,
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun FullScreenImagePreviewDialog(
    image: GeneratedImageEntity,
    onDismiss: () -> Unit,
    onSaveToGallery: () -> Unit,
    onShare: () -> Unit,
    onCopyPrompt: () -> Unit,
    onDelete: () -> Unit,
) {
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xF50B0B0E))
                .padding(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "${image.modelId} · ${image.aspectRatio}",
                    style = MaterialTheme.typography.labelMedium,
                    color = GoldPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                IconButton(
                    onClick = onDismiss,
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(ObsidianRaised),
                ) {
                    Icon(Icons.Rounded.Close, "Fermer", tint = TextPrimary)
                }
            }

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .pointerInput(Unit) {
                        detectTransformGestures { _, pan, zoom, _ ->
                            val newScale = (scale * zoom).coerceIn(1f, 4f)
                            scale = newScale
                            offset = if (newScale > 1f) offset + pan else Offset.Zero
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                LocalBitmapThumbnail(
                    filePath = image.filePath,
                    contentDescription = image.prompt,
                    contentScale = ContentScale.Fit,
                    maxDim = 1600,
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            scaleX = scale
                            scaleY = scale
                            translationX = offset.x
                            translationY = offset.y
                        },
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = image.prompt,
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                ) {
                    PreviewAction(Icons.Rounded.Download, "Galerie", GoldPrimary, onSaveToGallery)
                    PreviewAction(Icons.Rounded.Share, "Partager", TextPrimary, onShare)
                    PreviewAction(Icons.Rounded.ContentCopy, "Copier", TextPrimary, onCopyPrompt)
                    PreviewAction(Icons.Rounded.DeleteOutline, "Supprimer", StatusRed, onDelete)
                }
            }
        }
    }
}

@Composable
private fun PreviewAction(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    tint: Color,
    onClick: () -> Unit,
) {
    Column(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .clickable { onClick() }
            .padding(horizontal = 10.dp, vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(20.dp))
        Text(text = label, style = MaterialTheme.typography.labelSmall, color = tint)
    }
}
