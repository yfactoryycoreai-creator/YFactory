package app.yfactory.nativeapp.ui.workspaces

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.statusBarsPadding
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
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Menu
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import app.yfactory.nativeapp.YFactoryApp
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.GeneratedImageEntity
import app.yfactory.nativeapp.data.local.LocalImageStorage
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.model.StoryLanguage
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.ImageAspectRatio
import app.yfactory.nativeapp.data.remote.ImageGenerationClient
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
import app.yfactory.nativeapp.ui.components.YFactoryLogoBadge
import kotlinx.coroutines.launch

private const val IMAGE_PROMPT_CHAR_LIMIT = 20_000

private enum class ImageStudioMode(val label: String) {
    CREATE("Créer"),
    EDIT("Modifier"),
}

@OptIn(ExperimentalMaterial3Api::class)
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
    onOpenDrawer: () -> Unit = {},
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val gallery by studioRepository.observeImages().collectAsState(initial = emptyList())

    val availableModels = remember(settings, configuredProviders) {
        imageClient.availableImageModels(settings, configuredProviders, includeFreeAndAuto = true)
    }
    val editModels = remember(settings, configuredProviders) {
        imageClient.availableEditModels(settings, configuredProviders)
    }

    var studioMode by remember { mutableStateOf(ImageStudioMode.CREATE) }
    var promptLang by remember { mutableStateOf(StoryLanguage.fromId(settings.languageCode)) }
    var showLangMenu by remember { mutableStateOf(false) }

    // Create state
    var selectedOption by remember(availableModels, settings.imageProviderId, settings.imageModelId) {
        mutableStateOf(
            availableModels.firstOrNull {
                (it.provider?.id == settings.imageProviderId && it.modelId == settings.imageModelId) ||
                    it.id == settings.imageProviderId
            } ?: ImageGenerationClient.AUTO_OPTION,
        )
    }
    var prompt by remember { mutableStateOf("") }
    var aspectRatio by remember { mutableStateOf(ImageAspectRatio.SQUARE) }
    var stylePreset by remember { mutableStateOf(ImageStylePreset.PHOTOREALISTIC) }
    var batchCount by remember { mutableIntStateOf(1) }
    var isGenerating by remember { mutableStateOf(false) }
    var batchProgressLabel by remember { mutableStateOf("") }
    var isEnhancing by remember { mutableStateOf(false) }
    var showModelMenu by remember { mutableStateOf(false) }

    // Edit state
    var editSourcePath by remember { mutableStateOf<String?>(null) }
    var editResultPath by remember { mutableStateOf<String?>(null) }
    var editPrompt by remember { mutableStateOf("") }
    var selectedEditModel by remember(editModels) { mutableStateOf(editModels.firstOrNull()) }
    var showEditModelMenu by remember { mutableStateOf(false) }
    var showBeforeAfterBefore by remember { mutableStateOf(false) }
    var isEditing by remember { mutableStateOf(false) }
    var showCameraDialog by remember { mutableStateOf(false) }
    var showRecentPickerSheet by remember { mutableStateOf(false) }

    // Shared feedback & lightbox
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var statusError by remember { mutableStateOf(false) }
    var previewImage by remember { mutableStateOf<GeneratedImageEntity?>(null) }

    val photoPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            scope.launch {
                val copied = LocalImageStorage.copyUriToLocalImage(context, uri, LocalImageStorage.IMAGES_DIR, "edit_src")
                copied.onSuccess { path ->
                    editSourcePath = path
                    editResultPath = null
                    showBeforeAfterBefore = false
                    statusError = false
                    statusMessage = "Image importée depuis la galerie."
                }.onFailure { err ->
                    statusError = true
                    statusMessage = err.message ?: "Impossible d'importer l'image."
                }
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .statusBarsPadding(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
                    .padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                IconButton(onClick = onOpenDrawer) {
                    Icon(Icons.Rounded.Menu, "Menu", tint = TextPrimary)
                }
                YFactoryLogoBadge(size = 24.dp)
                Spacer(modifier = Modifier.width(2.dp))
                Text(
                    text = "Studio Image",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Box {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                            .clickable { showLangMenu = true }
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.Rounded.Language, null, tint = GoldPrimary, modifier = Modifier.size(14.dp))
                        Text(
                            text = promptLang.id.uppercase(),
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = TextPrimary,
                        )
                    }
                    DropdownMenu(
                        expanded = showLangMenu,
                        onDismissRequest = { showLangMenu = false },
                        containerColor = ObsidianRaised,
                    ) {
                        StoryLanguage.entries.forEach { lang ->
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        text = lang.label,
                                        color = if (lang == promptLang) GoldPrimary else TextPrimary,
                                    )
                                },
                                onClick = {
                                    promptLang = lang
                                    showLangMenu = false
                                },
                            )
                        }
                    }
                }
                if (gallery.isNotEmpty()) {
                    Box(
                        modifier = Modifier
                            .padding(end = 4.dp)
                            .clip(RoundedCornerShape(100.dp))
                            .background(GoldContainer)
                            .padding(horizontal = 8.dp, vertical = 5.dp),
                    ) {
                        Text(
                            text = "${gallery.size}",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = GoldPrimary,
                        )
                    }
                } else {
                    Spacer(modifier = Modifier.width(6.dp))
                }
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        LazyVerticalGrid(
            columns = GridCells.Fixed(2),
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .background(ObsidianBg),
            contentPadding = PaddingValues(14.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item(key = "studio_header", span = { GridItemSpan(2) }) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {

                // Segmented Mode Switcher: Créer | Modifier
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(ObsidianSurface)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    ImageStudioMode.entries.forEach { tab ->
                        val selected = studioMode == tab
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(9.dp))
                                .background(if (selected) GoldContainer else Color.Transparent)
                                .clickable {
                                    studioMode = tab
                                    statusMessage = null
                                }
                                .padding(vertical = 8.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = tab.label,
                                style = MaterialTheme.typography.labelLarge.copy(
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                ),
                                color = if (selected) GoldPrimary else TextSecondary,
                            )
                        }
                    }
                }

                if (studioMode == ImageStudioMode.CREATE) {
                    // ==================== CREATE STUDIO ====================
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
                            onValueChange = { if (it.length <= IMAGE_PROMPT_CHAR_LIMIT) prompt = it },
                            modifier = Modifier.fillMaxWidth(),
                            placeholder = {
                                Text(
                                    text = when (promptLang) {
                                        StoryLanguage.AR -> "صف الصورة التي تريد إنشاءها..."
                                        StoryLanguage.EN -> "Describe the image you want to create..."
                                        StoryLanguage.FR -> "Décrivez l'image à créer..."
                                    },
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = TextTertiary,
                                )
                            },
                            minLines = 3,
                            maxLines = 6,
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

                        // Character counter + AI enhance
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "${formatCount(prompt.length)} / 20 000",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (prompt.length > 18_500) StatusRed else TextTertiary,
                            )
                            Row(
                                modifier = Modifier
                                    .height(34.dp)
                                    .clip(RoundedCornerShape(100.dp))
                                    .background(ObsidianRaised)
                                    .border(1.dp, GoldPrimary.copy(alpha = 0.35f), RoundedCornerShape(100.dp))
                                    .clickable(enabled = !isEnhancing && prompt.isNotBlank()) {
                                        isEnhancing = true
                                        statusMessage = null
                                        scope.launch {
                                            val appCtx = context.applicationContext as? YFactoryApp
                                            val target = providerRouter.resolveBestChatTarget(settings)
                                            if (target == null) {
                                                statusError = true
                                                statusMessage = "Ajoutez un modèle texte dans le Centre des fournisseurs pour améliorer le prompt."
                                            } else {
                                                val skillsCue = appCtx?.batch4Repository?.buildSkillsSystemDirective("image").orEmpty()
                                                val sys = buildString {
                                                    append("You are an expert visual prompt director. Rewrite the user idea into one rich, vivid, detailed image generation prompt (respecting the user's intent, target language hint: ${promptLang.label}). Output ONLY the improved prompt text, no quotes, no preamble.")
                                                    if (skillsCue.isNotBlank()) {
                                                        append("\n\n")
                                                        append(skillsCue)
                                                    }
                                                }
                                                val improved = providerRouter.completeJson(
                                                    provider = target.first,
                                                    modelId = target.second,
                                                    settings = settings,
                                                    systemPrompt = sys,
                                                    userPrompt = prompt.trim(),
                                                    temperature = 0.7,
                                                    maxTokens = 320,
                                                    timeoutMs = 24_000L,
                                                )
                                                if (!improved.isNullOrBlank()) {
                                                    prompt = improved.trim().take(IMAGE_PROMPT_CHAR_LIMIT)
                                                    statusError = false
                                                    statusMessage = "Prompt amélioré avec ${target.first.shortName} et vos compétences actives."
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
                                    CircularProgressIndicator(modifier = Modifier.size(13.dp), strokeWidth = 1.8.dp, color = GoldPrimary)
                                } else {
                                    Icon(Icons.Rounded.AutoFixHigh, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
                                }
                                Text(
                                    text = "Améliorer (IA)",
                                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = GoldPrimary,
                                )
                            }
                        }

                        // Aspect Ratio chips
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            ImageAspectRatio.entries.forEach { ratio ->
                                StudioChip(ratio.label, aspectRatio == ratio) { aspectRatio = ratio }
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
                                StudioChip(style.label, stylePreset == style) { stylePreset = style }
                            }
                        }

                        // Engine selector + Batch count (1 / 2 / 4)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(modifier = Modifier.weight(1f)) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(40.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(ObsidianSurface)
                                        .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                        .clickable { showModelMenu = true }
                                        .padding(horizontal = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(Icons.Rounded.Tune, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
                                    Text(
                                        text = selectedOption.label,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = TextPrimary,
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
                                                Column {
                                                    Text(
                                                        text = opt.label,
                                                        color = if (opt.id == selectedOption.id) GoldPrimary else TextPrimary,
                                                        style = MaterialTheme.typography.bodySmall,
                                                    )
                                                    if (opt.isFree) {
                                                        Text(
                                                            text = if (opt.isAuto) "Sélection intelligente + secours gratuit" else "Sans clé API",
                                                            style = MaterialTheme.typography.labelSmall,
                                                            color = StatusGreen,
                                                        )
                                                    }
                                                }
                                            },
                                            onClick = {
                                                selectedOption = opt
                                                showModelMenu = false
                                                scope.launch {
                                                    preferencesManager.setActiveImageModel(
                                                        opt.provider?.id ?: opt.id,
                                                        opt.modelId,
                                                    )
                                                }
                                            },
                                        )
                                    }
                                    DropdownMenuItem(
                                        text = { Text("+ Configurer une clé (Gemini, OpenAI…)", color = GoldPrimary, style = MaterialTheme.typography.labelSmall) },
                                        onClick = {
                                            showModelMenu = false
                                            onOpenApiKeys()
                                        },
                                    )
                                }
                            }

                            // Batch selector: 1 / 2 / 4
                            Row(
                                modifier = Modifier
                                    .height(40.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianSurface)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .padding(horizontal = 3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                listOf(1, 2, 4).forEach { count ->
                                    val selected = batchCount == count
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(7.dp))
                                            .background(if (selected) GoldContainer else Color.Transparent)
                                            .clickable { batchCount = count }
                                            .padding(horizontal = 9.dp, vertical = 6.dp),
                                    ) {
                                        Text(
                                            text = "×$count",
                                            style = MaterialTheme.typography.labelSmall.copy(
                                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                            ),
                                            color = if (selected) GoldPrimary else TextSecondary,
                                        )
                                    }
                                }
                            }
                        }

                        // Primary Generate button
                        val opt = selectedOption
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(46.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (isGenerating || prompt.isBlank()) GoldPrimary.copy(alpha = 0.5f) else GoldPrimary)
                                .clickable(enabled = !isGenerating && prompt.isNotBlank()) {
                                    isGenerating = true
                                    statusMessage = null
                                    val promptSnap = prompt.trim()
                                    val ratioSnap = aspectRatio
                                    val styleSnap = stylePreset
                                    val countSnap = batchCount
                                    scope.launch {
                                        val appCtx = context.applicationContext as? YFactoryApp
                                        val skillPrompt = appCtx?.batch4Repository?.applySkillsToImagePrompt(promptSnap) ?: promptSnap
                                        var successCount = 0
                                        var lastErr: String? = null
                                        for (i in 1..countSnap) {
                                            batchProgressLabel = if (countSnap > 1) "Image $i / $countSnap…" else "Création en cours…"
                                            val seed = (System.nanoTime().toInt() + i * 7919) and 0x7FFFFFFF
                                            val res = imageClient.generateImageWithOption(
                                                option = opt,
                                                prompt = skillPrompt,
                                                aspectRatio = ratioSnap,
                                                style = styleSnap,
                                                settings = settings,
                                                configuredProviders = configuredProviders,
                                                seed = seed,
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
                                                        mode = "create",
                                                    ),
                                                )
                                                successCount += 1
                                            }.onFailure { err ->
                                                lastErr = err.message ?: "Échec de création."
                                            }
                                        }
                                        if (successCount > 0) {
                                            statusError = false
                                            statusMessage = if (countSnap > 1) {
                                                "$successCount / $countSnap images enregistrées dans votre galerie."
                                            } else {
                                                "Image enregistrée dans votre galerie."
                                            }
                                        } else {
                                            statusError = true
                                            statusMessage = lastErr ?: "Impossible de créer l'image."
                                        }
                                        isGenerating = false
                                        batchProgressLabel = ""
                                    }
                                },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            if (isGenerating) {
                                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = OnGold)
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = batchProgressLabel.ifBlank { "Création en cours…" },
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = OnGold,
                                )
                            } else {
                                Icon(Icons.Rounded.AutoAwesome, null, tint = OnGold, modifier = Modifier.size(17.dp))
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = if (batchCount > 1) "Créer $batchCount images" else "Créer l'image",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = OnGold,
                                )
                            }
                        }
                    }
                } else {
                    // ==================== EDIT STUDIO ====================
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
                            text = "Source de l'image",
                            style = MaterialTheme.typography.labelMedium,
                            color = TextSecondary,
                        )
                        // 3 Exact Source Buttons: Caméra | Galerie | Choisir récente
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            SourceButton(Icons.Rounded.CameraAlt, "Caméra", Modifier.weight(1f)) {
                                showCameraDialog = true
                            }
                            SourceButton(Icons.Rounded.PhotoLibrary, "Galerie", Modifier.weight(1f)) {
                                photoPickerLauncher.launch(
                                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                                )
                            }
                            SourceButton(Icons.Rounded.History, "Récente", Modifier.weight(1f)) {
                                showRecentPickerSheet = true
                            }
                        }

                        if (!editSourcePath.isNullOrBlank()) {
                            val showingBefore = showBeforeAfterBefore || editResultPath.isNullOrBlank()
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .aspectRatio(4f / 3f)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(ObsidianSurface)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp)),
                            ) {
                                LocalBitmapThumbnail(
                                    filePath = if (showingBefore) editSourcePath else editResultPath,
                                    contentDescription = "Aperçu retouche",
                                    contentScale = ContentScale.Fit,
                                    maxDim = 1280,
                                    modifier = Modifier.fillMaxSize(),
                                )
                                // Avant / Après toggle pill when result exists
                                if (!editResultPath.isNullOrBlank()) {
                                    Row(
                                        modifier = Modifier
                                            .align(Alignment.TopStart)
                                            .padding(8.dp)
                                            .clip(RoundedCornerShape(100.dp))
                                            .background(Color(0xCC0B0B0E))
                                            .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                                            .padding(2.dp),
                                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(100.dp))
                                                .background(if (showBeforeAfterBefore) GoldPrimary else Color.Transparent)
                                                .clickable { showBeforeAfterBefore = true }
                                                .padding(horizontal = 10.dp, vertical = 4.dp),
                                        ) {
                                            Text("Avant", style = MaterialTheme.typography.labelSmall, color = if (showBeforeAfterBefore) OnGold else TextPrimary)
                                        }
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(100.dp))
                                                .background(if (!showBeforeAfterBefore) GoldPrimary else Color.Transparent)
                                                .clickable { showBeforeAfterBefore = false }
                                                .padding(horizontal = 10.dp, vertical = 4.dp),
                                        ) {
                                            Text("Après", style = MaterialTheme.typography.labelSmall, color = if (!showBeforeAfterBefore) OnGold else TextPrimary)
                                        }
                                    }
                                }
                                IconButton(
                                    onClick = {
                                        editSourcePath = null
                                        editResultPath = null
                                    },
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .padding(6.dp)
                                        .size(30.dp)
                                        .clip(CircleShape)
                                        .background(Color(0xCC0B0B0E)),
                                ) {
                                    Icon(Icons.Rounded.Close, "Retirer", tint = TextPrimary, modifier = Modifier.size(16.dp))
                                }
                            }
                        }

                        OutlinedTextField(
                            value = editPrompt,
                            onValueChange = { editPrompt = it },
                            modifier = Modifier.fillMaxWidth(),
                            placeholder = {
                                Text(
                                    text = "Décrivez les modifications souhaitées…",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = TextTertiary,
                                )
                            },
                            minLines = 2,
                            maxLines = 4,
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

                        // Edit model selector
                        if (editModels.isEmpty()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(GoldContainer)
                                    .border(1.dp, GoldPrimary.copy(alpha = 0.35f), RoundedCornerShape(10.dp))
                                    .clickable { onOpenApiKeys() }
                                    .padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(Icons.Rounded.Edit, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                                Text(
                                    text = "Ajoutez une clé Gemini ou OpenAI pour retoucher une photo.",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = GoldPrimary,
                                )
                            }
                        } else {
                            Box(modifier = Modifier.fillMaxWidth()) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(40.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(ObsidianSurface)
                                        .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                        .clickable { showEditModelMenu = true }
                                        .padding(horizontal = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(Icons.Rounded.Tune, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
                                    Text(
                                        text = selectedEditModel?.label ?: editModels.first().label,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = TextPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                DropdownMenu(
                                    expanded = showEditModelMenu,
                                    onDismissRequest = { showEditModelMenu = false },
                                    containerColor = ObsidianRaised,
                                ) {
                                    editModels.forEach { opt ->
                                        DropdownMenuItem(
                                            text = {
                                                Text(
                                                    text = opt.label,
                                                    color = if (opt.id == selectedEditModel?.id) GoldPrimary else TextPrimary,
                                                    style = MaterialTheme.typography.bodySmall,
                                                )
                                            },
                                            onClick = {
                                                selectedEditModel = opt
                                                showEditModelMenu = false
                                            },
                                        )
                                    }
                                }
                            }
                        }

                        val canRunEdit = !isEditing && !editSourcePath.isNullOrBlank() && editPrompt.isNotBlank() && editModels.isNotEmpty()
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(46.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (canRunEdit) GoldPrimary else GoldPrimary.copy(alpha = 0.45f))
                                .clickable(enabled = canRunEdit) {
                                    val src = editSourcePath ?: return@clickable
                                    val model = selectedEditModel ?: editModels.firstOrNull() ?: return@clickable
                                    val instr = editPrompt.trim()
                                    isEditing = true
                                    statusMessage = null
                                    scope.launch {
                                        val res = imageClient.editImage(
                                            option = model,
                                            sourceImagePath = src,
                                            editPrompt = instr,
                                            settings = settings,
                                        )
                                        res.onSuccess { edited ->
                                            editResultPath = edited.filePath
                                            showBeforeAfterBefore = false
                                            studioRepository.insertImage(
                                                GeneratedImageEntity(
                                                    id = edited.id,
                                                    prompt = instr,
                                                    enhancedPrompt = null,
                                                    filePath = edited.filePath,
                                                    providerId = edited.providerId,
                                                    modelId = edited.modelId,
                                                    aspectRatio = "edit",
                                                    stylePreset = "Retouche",
                                                    width = edited.width,
                                                    height = edited.height,
                                                    createdAt = System.currentTimeMillis(),
                                                    mode = "edit",
                                                    sourceImagePath = src,
                                                ),
                                            )
                                            statusError = false
                                            statusMessage = "Retouche terminée et enregistrée."
                                        }.onFailure { err ->
                                            statusError = true
                                            statusMessage = err.message ?: "Échec de la retouche."
                                        }
                                        isEditing = false
                                    }
                                },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            if (isEditing) {
                                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = OnGold)
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Application de la retouche…", color = OnGold, fontWeight = FontWeight.SemiBold)
                            } else {
                                Icon(Icons.Rounded.AutoFixHigh, null, tint = OnGold, modifier = Modifier.size(17.dp))
                                Spacer(modifier = Modifier.width(8.dp))
                                Text("Appliquer la modification", color = OnGold, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }

                if (!statusMessage.isNullOrBlank()) {
                    Text(
                        text = statusMessage.orEmpty(),
                        style = MaterialTheme.typography.labelSmall,
                        color = if (statusError) StatusRed else StatusGreen,
                    )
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
                        text = "Votre galerie est vide",
                        style = MaterialTheme.typography.titleSmall,
                        color = TextPrimary,
                    )
                    Text(
                        text = "Créez votre première image gratuitement avec Pollinations ou avec vos propres clés d'accès.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                    )
                }
            }
        } else {
            item(key = "gallery_title", span = { GridItemSpan(2) }) {
                Text(
                    text = "Historique (${gallery.size})",
                    style = MaterialTheme.typography.labelLarge,
                    color = TextSecondary,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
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
    }

    if (showCameraDialog) {
        InAppCameraDialog(
            onCaptured = { path ->
                editSourcePath = path
                editResultPath = null
                showBeforeAfterBefore = false
                showCameraDialog = false
                statusError = false
                statusMessage = "Photo capturée avec la caméra YFactory."
            },
            onDismiss = { showCameraDialog = false },
        )
    }

    if (showRecentPickerSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showRecentPickerSheet = false },
            sheetState = sheetState,
            containerColor = ObsidianSurface,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "Choisir une image récente",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                if (gallery.isEmpty()) {
                    Text(
                        text = "Aucune image disponible dans votre galerie.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                        modifier = Modifier.padding(vertical = 20.dp),
                    )
                } else {
                    LazyVerticalGrid(
                        columns = GridCells.Fixed(3),
                        modifier = Modifier.height(320.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(gallery.take(30), key = { "pick_${it.id}" }) { img ->
                            Box(
                                modifier = Modifier
                                    .aspectRatio(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .clickable {
                                        editSourcePath = img.filePath
                                        editResultPath = null
                                        showBeforeAfterBefore = false
                                        showRecentPickerSheet = false
                                        statusError = false
                                        statusMessage = "Image chargée pour retouche."
                                    },
                            ) {
                                LocalBitmapThumbnail(
                                    filePath = img.filePath,
                                    contentDescription = img.prompt,
                                    modifier = Modifier.fillMaxSize(),
                                    maxDim = 320,
                                )
                            }
                        }
                    }
                }
                Spacer(modifier = Modifier.height(14.dp))
            }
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
            onEdit = {
                editSourcePath = img.filePath
                editResultPath = null
                showBeforeAfterBefore = false
                studioMode = ImageStudioMode.EDIT
                previewImage = null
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

private fun formatCount(n: Int): String =
    n.toString().reversed().chunked(3).joinToString(" ").reversed()

@Composable
private fun SourceButton(
    icon: ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(ObsidianSurface)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(vertical = 10.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(icon, contentDescription = label, tint = GoldPrimary, modifier = Modifier.size(19.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
            color = TextPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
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
        if (image.mode == "edit") {
            Box(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(6.dp)
                    .clip(RoundedCornerShape(100.dp))
                    .background(Color(0xCC0B0B0E))
                    .padding(horizontal = 7.dp, vertical = 2.dp),
            ) {
                Text("Retouche", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
            }
        }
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
    onEdit: () -> Unit,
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
                    text = if (image.providerId == ImageGenerationClient.ENGINE_POLLINATIONS_ID) {
                        "Pollinations · ${image.aspectRatio}"
                    } else {
                        "${image.modelId} · ${image.aspectRatio}"
                    },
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
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                ) {
                    PreviewAction(Icons.Rounded.Download, "Galerie", GoldPrimary, onSaveToGallery)
                    PreviewAction(Icons.Rounded.Edit, "Modifier", GoldPrimary, onEdit)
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
    icon: ImageVector,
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
        Text(text = label, style = MaterialTheme.typography.labelSmall, color = tint, maxLines = 1)
    }
}
