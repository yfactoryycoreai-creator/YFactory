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
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import app.yfactory.nativeapp.YFactoryApp
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.GeneratedImageEntity
import app.yfactory.nativeapp.data.local.LocalImageStorage
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.StudioRepository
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
import kotlinx.coroutines.launch

private const val IMAGE_PROMPT_CHAR_LIMIT = 20_000

private enum class ImageStudioMode(val label: String) {
    CREATE("Créer"),
    EDIT("Modifier"),
}

private val REACT_IMAGE_RATIOS = listOf(
    ImageAspectRatio.SQUARE,
    ImageAspectRatio.PORTRAIT,
    ImageAspectRatio.LANDSCAPE,
    ImageAspectRatio.TALL,
)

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
    val _unusedRouter = providerRouter
    val _unusedSwitch = onSwitchToAgent
    val _unusedDrawer = onOpenDrawer
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val gallery by studioRepository.observeImages().collectAsState(initial = emptyList())
    val isAr = settings.languageCode == "ar"
    val isEn = settings.languageCode == "en"

    val availableModels = remember(settings, configuredProviders) {
        imageClient.availableImageModels(settings, configuredProviders, includeFreeAndAuto = true)
    }
    val editModels = remember(settings, configuredProviders) {
        imageClient.availableEditModels(settings, configuredProviders)
    }

    var studioMode by remember { mutableStateOf(ImageStudioMode.CREATE) }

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
    var batchCount by remember { mutableIntStateOf(1) }
    var isGenerating by remember { mutableStateOf(false) }
    var batchProgressLabel by remember { mutableStateOf("") }
    var showModelMenu by remember { mutableStateOf(false) }
    var showRatioMenu by remember { mutableStateOf(false) }
    var showCountMenu by remember { mutableStateOf(false) }
    var showHistorySheet by remember { mutableStateOf(false) }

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

    LazyVerticalGrid(
        columns = GridCells.Fixed(2),
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "studio_header", span = { GridItemSpan(2) }) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {

                // Row directly below shared header: [🖼️ Créer | 🪄 Modifier] segmented bar + circular [🕒] history button
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .padding(3.dp),
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        ImageStudioMode.entries.forEach { tab ->
                            val selected = studioMode == tab
                            val label = when (tab) {
                                ImageStudioMode.CREATE -> if (isAr) "إنشاء" else if (isEn) "Create" else "Créer"
                                ImageStudioMode.EDIT -> if (isAr) "تعديل" else if (isEn) "Edit" else "Modifier"
                            }
                            val icon = if (tab == ImageStudioMode.CREATE) Icons.Rounded.Image else Icons.Rounded.AutoFixHigh
                            Row(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(38.dp)
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(if (selected) ObsidianRaised else Color.Transparent)
                                    .border(
                                        1.dp,
                                        if (selected) ObsidianBorder else Color.Transparent,
                                        RoundedCornerShape(11.dp),
                                    )
                                    .clickable {
                                        studioMode = tab
                                        statusMessage = null
                                    },
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.Center,
                            ) {
                                Icon(
                                    imageVector = icon,
                                    contentDescription = null,
                                    tint = if (selected) TextPrimary else TextSecondary,
                                    modifier = Modifier.size(15.dp),
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.labelLarge.copy(
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                    ),
                                    color = if (selected) TextPrimary else TextSecondary,
                                    maxLines = 1,
                                )
                            }
                        }
                    }

                    // Circular [🕒] History button on the right
                    Box {
                        Box(
                            modifier = Modifier
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, CircleShape)
                                .clickable { showHistorySheet = true },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.History,
                                contentDescription = "Historique",
                                tint = TextPrimary,
                                modifier = Modifier.size(19.dp),
                            )
                        }
                        if (gallery.isNotEmpty()) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .clip(CircleShape)
                                    .background(GoldPrimary)
                                    .padding(horizontal = 5.dp, vertical = 1.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = if (gallery.size > 99) "99+" else "${gallery.size}",
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        fontSize = 9.sp,
                                        fontWeight = FontWeight.Bold,
                                    ),
                                    color = OnGold,
                                )
                            }
                        }
                    }
                }

                if (studioMode == ImageStudioMode.CREATE) {
                    // ==================== CREATE CARD (Exact React 1:1) ====================
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            OutlinedTextField(
                                value = prompt,
                                onValueChange = { if (it.length <= IMAGE_PROMPT_CHAR_LIMIT) prompt = it },
                                modifier = Modifier.fillMaxWidth(),
                                placeholder = {
                                    Text(
                                        text = when {
                                            isAr -> "صف الصورة التي تريد إنشاءها..."
                                            isEn -> "Describe the image you want to generate..."
                                            else -> "Décrivez l'image que vous souhaitez générer..."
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
                            Text(
                                text = "${prompt.length}/$IMAGE_PROMPT_CHAR_LIMIT",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (prompt.length > 18_500) StatusRed else TextTertiary,
                                modifier = Modifier.align(Alignment.End),
                            )
                        }

                        // 3 compact side-by-side dropdown pickers: Modèle | Format | Nombre
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            // 1. Modèle
                            Box(modifier = Modifier.weight(1.35f)) {
                                CompactDropdownField(
                                    label = if (isAr) "النموذج" else if (isEn) "Model" else "Modèle",
                                    value = selectedOption.label.substringBefore(" ("),
                                    onClick = { showModelMenu = true },
                                )
                                DropdownMenu(
                                    expanded = showModelMenu,
                                    onDismissRequest = { showModelMenu = false },
                                    shape = app.yfactory.nativeapp.theme.YFShapes.Menu,
                                    containerColor = app.yfactory.nativeapp.theme.MenuSurface,
                                    border = androidx.compose.foundation.BorderStroke(0.5.dp, ObsidianBorder),
                                ) {
                                    availableModels.forEach { opt ->
                                        DropdownMenuItem(
                                            text = {
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                ) {
                                                    Box(
                                                        modifier = Modifier
                                                            .size(7.dp)
                                                            .clip(CircleShape)
                                                            .background(if (opt.isFree || opt.isAuto) StatusGreen else GoldPrimary),
                                                    )
                                                    Text(
                                                        text = opt.label,
                                                        color = if (opt.id == selectedOption.id) GoldPrimary else TextPrimary,
                                                        style = MaterialTheme.typography.bodySmall,
                                                    )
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
                                        text = { Text("+ Configurer une clé API", color = GoldPrimary, style = MaterialTheme.typography.labelSmall) },
                                        onClick = {
                                            showModelMenu = false
                                            onOpenApiKeys()
                                        },
                                    )
                                }
                            }

                            // 2. Format
                            Box(modifier = Modifier.weight(0.85f)) {
                                CompactDropdownField(
                                    label = if (isAr) "المقاس" else if (isEn) "Ratio" else "Format",
                                    value = aspectRatio.label,
                                    onClick = { showRatioMenu = true },
                                )
                                DropdownMenu(
                                    expanded = showRatioMenu,
                                    onDismissRequest = { showRatioMenu = false },
                                    shape = app.yfactory.nativeapp.theme.YFShapes.Menu,
                                    containerColor = app.yfactory.nativeapp.theme.MenuSurface,
                                    border = androidx.compose.foundation.BorderStroke(0.5.dp, ObsidianBorder),
                                ) {
                                    REACT_IMAGE_RATIOS.forEach { ratio ->
                                        DropdownMenuItem(
                                            text = {
                                                Text(
                                                    text = ratio.label,
                                                    color = if (ratio == aspectRatio) GoldPrimary else TextPrimary,
                                                    style = MaterialTheme.typography.bodySmall,
                                                )
                                            },
                                            onClick = {
                                                aspectRatio = ratio
                                                showRatioMenu = false
                                            },
                                        )
                                    }
                                }
                            }

                            // 3. Nombre
                            Box(modifier = Modifier.weight(0.85f)) {
                                CompactDropdownField(
                                    label = if (isAr) "العدد" else if (isEn) "Count" else "Nombre",
                                    value = "$batchCount",
                                    onClick = { showCountMenu = true },
                                )
                                DropdownMenu(
                                    expanded = showCountMenu,
                                    onDismissRequest = { showCountMenu = false },
                                    shape = app.yfactory.nativeapp.theme.YFShapes.Menu,
                                    containerColor = app.yfactory.nativeapp.theme.MenuSurface,
                                    border = androidx.compose.foundation.BorderStroke(0.5.dp, ObsidianBorder),
                                ) {
                                    listOf(1, 2, 4).forEach { cnt ->
                                        DropdownMenuItem(
                                            text = {
                                                Text(
                                                    text = if (cnt == 1) "1 image" else "$cnt images",
                                                    color = if (cnt == batchCount) GoldPrimary else TextPrimary,
                                                    style = MaterialTheme.typography.bodySmall,
                                                )
                                            },
                                            onClick = {
                                                batchCount = cnt
                                                showCountMenu = false
                                            },
                                        )
                                    }
                                }
                            }
                        }

                        // Full-width gold Générer button
                        val opt = selectedOption
                        val canGenerate = !isGenerating && prompt.isNotBlank()
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(46.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (canGenerate) GoldPrimary else GoldPrimary.copy(alpha = 0.45f))
                                .clickable(enabled = canGenerate) {
                                    isGenerating = true
                                    statusMessage = null
                                    val promptSnap = prompt.trim()
                                    val ratioSnap = aspectRatio
                                    val countSnap = batchCount
                                    scope.launch {
                                        val appCtx = context.applicationContext as? YFactoryApp
                                        val skillPrompt = appCtx?.batch4Repository?.applySkillsToImagePrompt(promptSnap) ?: promptSnap
                                        var successCount = 0
                                        var lastErr: String? = null
                                        for (i in 1..countSnap) {
                                            batchProgressLabel = if (countSnap > 1) "Génération ($i/$countSnap)…" else "Génération…"
                                            val seed = (System.nanoTime().toInt() + i * 7919) and 0x7FFFFFFF
                                            val res = imageClient.generateImageWithOption(
                                                option = opt,
                                                prompt = skillPrompt,
                                                aspectRatio = ratioSnap,
                                                style = ImageStylePreset.NONE,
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
                                                        stylePreset = ImageStylePreset.NONE.label,
                                                        width = generated.width,
                                                        height = generated.height,
                                                        createdAt = System.currentTimeMillis(),
                                                        mode = "create",
                                                    ),
                                                )
                                                successCount += 1
                                            }.onFailure { err ->
                                                lastErr = err.message ?: "Échec de génération."
                                            }
                                        }
                                        if (successCount > 0) {
                                            statusError = false
                                            statusMessage = if (countSnap > 1) {
                                                "$successCount / $countSnap images enregistrées."
                                            } else {
                                                "Image générée et enregistrée."
                                            }
                                        } else {
                                            statusError = true
                                            statusMessage = lastErr ?: "Impossible de générer l'image."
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
                                    text = batchProgressLabel.ifBlank { "Génération…" },
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = OnGold,
                                )
                            } else {
                                Text(
                                    text = if (isAr) "توليد" else if (isEn) "Generate" else "Générer",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = OnGold,
                                )
                            }
                        }
                    }
                } else {
                    // ==================== EDIT CARD (Clean React 1:1) ====================
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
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
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(ObsidianSurface)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp)),
                            ) {
                                LocalBitmapThumbnail(
                                    filePath = if (showingBefore) editSourcePath else editResultPath,
                                    contentDescription = "Aperçu retouche",
                                    contentScale = ContentScale.Fit,
                                    maxDim = 1280,
                                    modifier = Modifier.fillMaxSize(),
                                )
                                if (!editResultPath.isNullOrBlank()) {
                                    Row(
                                        modifier = Modifier
                                            .align(Alignment.TopStart)
                                            .padding(8.dp)
                                            .clip(RoundedCornerShape(100.dp))
                                            .background(Color(0xCC0E0E11))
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
                                        .background(Color(0xCC0E0E11)),
                                ) {
                                    Icon(Icons.Rounded.Close, "Retirer", tint = TextPrimary, modifier = Modifier.size(16.dp))
                                }
                            }
                        }

                        if (editModels.isEmpty()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianSurface)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .clickable { onOpenApiKeys() }
                                    .padding(11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(Icons.Rounded.Edit, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                                Text(
                                    text = "Ajoutez une clé Gemini ou OpenAI dans Clés API pour modifier une image.",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = TextSecondary,
                                )
                            }
                        } else {
                            Box(modifier = Modifier.fillMaxWidth()) {
                                CompactDropdownField(
                                    label = "Modèle",
                                    value = selectedEditModel?.label ?: editModels.first().label,
                                    onClick = { showEditModelMenu = true },
                                )
                                DropdownMenu(
                                    expanded = showEditModelMenu,
                                    onDismissRequest = { showEditModelMenu = false },
                                    shape = app.yfactory.nativeapp.theme.YFShapes.Menu,
                                    containerColor = app.yfactory.nativeapp.theme.MenuSurface,
                                    border = androidx.compose.foundation.BorderStroke(0.5.dp, ObsidianBorder),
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

                        OutlinedTextField(
                            value = editPrompt,
                            onValueChange = { editPrompt = it },
                            modifier = Modifier.fillMaxWidth(),
                            placeholder = {
                                Text(
                                    text = "Décrivez les modifications souhaitées...",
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
                                            statusMessage = "Modification terminée et enregistrée."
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
                                Text("Modification en cours…", color = OnGold, fontWeight = FontWeight.SemiBold)
                            } else {
                                Text("Modifier l'image", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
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

                // Section header: Générations récentes + (N) badge
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = if (isAr) "أحدث التوليدات" else if (isEn) "Recent generations" else "Générations récentes",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    ) {
                        Text(
                            text = "${gallery.size}",
                            style = MaterialTheme.typography.labelSmall,
                            color = TextSecondary,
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
                        .padding(vertical = 32.dp, horizontal = 20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Image,
                        contentDescription = null,
                        tint = TextTertiary,
                        modifier = Modifier.size(28.dp),
                    )
                    Text(
                        text = if (isAr) "ستظهر الصور المولّدة هنا." else if (isEn) "Your generated images will appear here." else "Vos images générées apparaîtront ici.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                    )
                }
            }
        } else {
            items(gallery.take(12), key = { it.id }) { img ->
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

    if (showHistorySheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
        ModalBottomSheet(
            onDismissRequest = { showHistorySheet = false },
            sheetState = sheetState,
            shape = app.yfactory.nativeapp.theme.YFShapes.Sheet,
            containerColor = app.yfactory.nativeapp.theme.SheetSurface,
            scrimColor = app.yfactory.nativeapp.theme.ScrimColor,
            dragHandle = { app.yfactory.nativeapp.ui.components.YFactoryDragHandle() },
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "Historique des images (${gallery.size})",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                if (gallery.isEmpty()) {
                    Text(
                        text = "Aucune image enregistrée pour le moment.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                        modifier = Modifier.padding(vertical = 24.dp),
                    )
                } else {
                    LazyVerticalGrid(
                        columns = GridCells.Fixed(2),
                        modifier = Modifier.height(420.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(gallery, key = { "hist_${it.id}" }) { img ->
                            GalleryImageTile(
                                image = img,
                                onClick = {
                                    showHistorySheet = false
                                    previewImage = img
                                },
                            )
                        }
                    }
                }
                Spacer(modifier = Modifier.height(14.dp))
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
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
        ModalBottomSheet(
            onDismissRequest = { showRecentPickerSheet = false },
            sheetState = sheetState,
            shape = app.yfactory.nativeapp.theme.YFShapes.Sheet,
            containerColor = app.yfactory.nativeapp.theme.SheetSurface,
            scrimColor = app.yfactory.nativeapp.theme.ScrimColor,
            dragHandle = { app.yfactory.nativeapp.ui.components.YFactoryDragHandle() },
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
        var showDeleteImageConfirm by remember(img.id) { mutableStateOf(false) }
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
            onDelete = { showDeleteImageConfirm = true },
        )
        if (showDeleteImageConfirm) {
            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                title = "Supprimer cette image ?",
                message = "Cette image générée sera définitivement supprimée de votre galerie locale.",
                onDismiss = { showDeleteImageConfirm = false },
                onConfirm = {
                    showDeleteImageConfirm = false
                    scope.launch {
                        studioRepository.deleteImage(img)
                        previewImage = null
                    }
                },
            )
        }
    }
}

@Composable
private fun CompactDropdownField(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
            color = TextTertiary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(38.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(ObsidianSurface)
                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                .clickable { onClick() }
                .padding(horizontal = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = value,
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Icon(
                imageVector = Icons.Rounded.KeyboardArrowDown,
                contentDescription = null,
                tint = TextSecondary,
                modifier = Modifier.size(15.dp),
            )
        }
    }
}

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
