package app.yfactory.nativeapp.ui.workspaces

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.FolderZip
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.MovieFilter
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import app.yfactory.nativeapp.YFactoryApp
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.LocalImageStorage
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.StoryEntity
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.model.DEFAULT_NEGATIVE_PROMPT
import app.yfactory.nativeapp.data.model.HiggsfieldCameraPreset
import app.yfactory.nativeapp.data.model.StoryChapter
import app.yfactory.nativeapp.data.model.StoryGenre
import app.yfactory.nativeapp.data.model.StoryLanguage
import app.yfactory.nativeapp.data.model.withMotionSuffix
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.ImageAspectRatio
import app.yfactory.nativeapp.data.remote.ImageGenerationClient
import app.yfactory.nativeapp.data.remote.ImageModelOption
import app.yfactory.nativeapp.data.remote.ImageStylePreset
import app.yfactory.nativeapp.data.remote.StoryGenerator
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianCardDark
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

private const val STORAGE_QUOTA_BYTES = 20L * 1024L * 1024L * 1024L // 20 GB
private val SCENE_PRESETS = listOf(5, 10, 25, 50, 100)

private enum class StoriesSubTab(val label: String, val icon: ImageVector) {
    LIBRARY("Mes histoires", Icons.Rounded.AutoStories),
    PUBLISHER("PDF Book Publisher", Icons.Rounded.Description),
}

@Serializable
private data class StoryWorkspaceSettings(
    val aspectRatio: String = "16:9",
    val trait1: String = "",
    val trait2: String = "",
    val trait3: String = "",
    val keepOneProvider: Boolean = true,
)

private val storiesJson = Json { ignoreUnknownKeys = true; isLenient = true }

private fun decodeChapters(raw: String): List<StoryChapter> =
    runCatching { storiesJson.decodeFromString<List<StoryChapter>>(raw) }.getOrDefault(emptyList())

private fun decodeStorySettings(rawVisualStyle: String): StoryWorkspaceSettings {
    val trimmed = rawVisualStyle.trim()
    if (trimmed.startsWith("{")) {
        runCatching { return storiesJson.decodeFromString<StoryWorkspaceSettings>(trimmed) }
    }
    return StoryWorkspaceSettings()
}

private fun encodeStorySettings(cfg: StoryWorkspaceSettings): String =
    storiesJson.encodeToString(cfg)

private fun aspectRatioFromString(id: String): ImageAspectRatio = when (id) {
    "9:16" -> ImageAspectRatio.PORTRAIT
    "1:1" -> ImageAspectRatio.SQUARE
    else -> ImageAspectRatio.LANDSCAPE
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StoriesWorkspaceScreen(
    settings: AppSettings,
    configuredProviders: Set<String>,
    studioRepository: StudioRepository,
    providerRouter: AiProviderRouter,
    imageClient: ImageGenerationClient,
    preferencesManager: PreferencesManager,
    onOpenApiKeys: () -> Unit,
    onSwitchToAgent: () -> Unit,
    onOpenDrawer: () -> Unit = {},
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val stories by studioRepository.observeStories().collectAsState(initial = emptyList())
    val storyGenerator = remember(providerRouter) { StoryGenerator(providerRouter) }
    val imageOptions = remember(settings, configuredProviders) {
        imageClient.availableImageModels(settings, configuredProviders, includeFreeAndAuto = true)
    }

    var subTab by remember { mutableStateOf(StoriesSubTab.LIBRARY) }
    var activeStoryId by remember { mutableStateOf<String?>(null) }
    var pendingPublisherStoryId by remember { mutableStateOf<String?>(null) }
    var showCreateModal by remember { mutableStateOf(false) }
    var renamingStory by remember { mutableStateOf<StoryEntity?>(null) }
    var deletingStory by remember { mutableStateOf<StoryEntity?>(null) }
    var showHiggsfieldSheet by remember { mutableStateOf(false) }
    var higgsfieldSeedPrompt by remember { mutableStateOf("") }
    var usedStorageBytes by remember { mutableStateOf(0L) }
    var feedbackMessage by remember { mutableStateOf<String?>(null) }
    var feedbackError by remember { mutableStateOf(false) }

    LaunchedEffect(stories.size, activeStoryId) {
        usedStorageBytes = withContext(Dispatchers.IO) {
            LocalImageStorage.computeDirectoryBytes(
                context,
                LocalImageStorage.STORIES_DIR,
                LocalImageStorage.IMAGES_DIR,
            )
        }
    }

    val activeStory = remember(stories, activeStoryId) {
        stories.firstOrNull { it.id == activeStoryId }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        val strings = app.yfactory.nativeapp.theme.LocalUiStrings.current
        // Exact 2-tab pill bar matching React: [📖 Mes histoires] | [📄 PDF Book Publisher]
        if (activeStory == null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 10.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                StoriesSubTab.entries.forEach { tab ->
                    val selected = subTab == tab
                    val localizedLabel = when (tab) {
                        StoriesSubTab.LIBRARY -> strings.tabStories
                        StoriesSubTab.PUBLISHER -> when (settings.languageCode) {
                            "ar" -> "نشر كتاب PDF"
                            "en" -> "PDF Book Publisher"
                            "de" -> "PDF-Buchverlag"
                            "es" -> "Editor libro PDF"
                            else -> "PDF Book Publisher"
                        }
                    }
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) ObsidianRaised else Color.Transparent)
                            .border(
                                width = if (selected) 1.dp else 0.dp,
                                color = if (selected) ObsidianBorder else Color.Transparent,
                                shape = RoundedCornerShape(10.dp),
                            )
                            .clickable { subTab = tab }
                            .padding(vertical = 9.dp, horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(
                            imageVector = tab.icon,
                            contentDescription = null,
                            tint = if (selected) GoldPrimary else TextSecondary,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = localizedLabel,
                            style = MaterialTheme.typography.labelMedium.copy(
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                            ),
                            color = if (selected) TextPrimary else TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }

        if (activeStory != null) {
            app.yfactory.nativeapp.ui.components.PredictiveBackContainer(
                enabled = true,
                screenKey = activeStory.id,
                onBack = { activeStoryId = null },
                modifier = Modifier.fillMaxSize(),
            ) {
                StoryWorkspaceDetail(
                    story = activeStory,
                    usedStorageBytes = usedStorageBytes,
                    settings = settings,
                    configuredProviders = configuredProviders,
                    imageOptions = imageOptions,
                    studioRepository = studioRepository,
                    storyGenerator = storyGenerator,
                    imageClient = imageClient,
                    onBack = { activeStoryId = null },
                    onRequestRename = { renamingStory = activeStory },
                    onRequestDelete = { deletingStory = activeStory },
                    onOpenInPublisher = {
                        pendingPublisherStoryId = activeStory.id
                        activeStoryId = null
                        subTab = StoriesSubTab.PUBLISHER
                    },
                    onOpenHiggsfield = { prompt ->
                        higgsfieldSeedPrompt = prompt
                        showHiggsfieldSheet = true
                    },
                    onStorageChanged = {
                        scope.launch {
                            usedStorageBytes = withContext(Dispatchers.IO) {
                                LocalImageStorage.computeDirectoryBytes(
                                    context,
                                    LocalImageStorage.STORIES_DIR,
                                    LocalImageStorage.IMAGES_DIR,
                                )
                            }
                        }
                    },
                )
            }
        } else {
            when (subTab) {
                StoriesSubTab.LIBRARY -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 24.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        // Header + Estimation du stockage card
                        item(key = "stories_header") {
                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text(
                                    text = "Mes histoires",
                                    style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                                    color = TextPrimary,
                                )
                                StorageEstimationCard(usedBytes = usedStorageBytes)
                            }
                        }

                        // Count + [+ Créer une histoire]
                        item(key = "stories_toolbar") {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = if (stories.size <= 1) "${stories.size} histoire" else "${stories.size} histoires",
                                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
                                    color = TextSecondary,
                                )
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(GoldPrimary)
                                        .clickable { showCreateModal = true }
                                        .padding(horizontal = 14.dp, vertical = 9.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(16.dp))
                                    Text(
                                        text = "Créer une histoire",
                                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                        color = OnGold,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }

                        if (!feedbackMessage.isNullOrBlank()) {
                            item(key = "stories_feedback") {
                                Text(
                                    text = feedbackMessage.orEmpty(),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (feedbackError) StatusRed else StatusGreen,
                                )
                            }
                        }

                        if (stories.isEmpty()) {
                            item(key = "stories_empty") {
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
                                    Box(
                                        modifier = Modifier
                                            .size(48.dp)
                                            .clip(RoundedCornerShape(14.dp))
                                            .background(ObsidianRaised)
                                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp)),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.AutoStories,
                                            contentDescription = null,
                                            tint = GoldPrimary,
                                            modifier = Modifier.size(24.dp),
                                        )
                                    }
                                    Text(
                                        text = "Aucune histoire pour le moment",
                                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                        color = TextPrimary,
                                    )
                                    Text(
                                        text = "Créez votre première histoire pour générer jusqu'à 100 scènes illustrées, prompts de mouvement et exports ZIP ou PDF.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = TextSecondary,
                                    )
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Row(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(GoldPrimary)
                                            .clickable { showCreateModal = true }
                                            .padding(horizontal = 16.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(16.dp))
                                        Text(
                                            text = "Créer une histoire",
                                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                            color = OnGold,
                                        )
                                    }
                                }
                            }
                        } else {
                            items(stories, key = { it.id }) { story ->
                                val chapters = remember(story.chaptersJson) { decodeChapters(story.chaptersJson) }
                                val generatedCount = remember(chapters) { chapters.count { !it.imagePath.isNullOrBlank() } }
                                StoryListCard(
                                    story = story,
                                    generatedCount = generatedCount,
                                    onOpen = { activeStoryId = story.id },
                                    onRename = { renamingStory = story },
                                    onDelete = { deletingStory = story },
                                )
                            }
                        }
                    }
                }

                StoriesSubTab.PUBLISHER -> {
                    PdfBookPublisherPane(
                        stories = stories,
                        pendingImportStoryId = pendingPublisherStoryId,
                        onPendingImportConsumed = { pendingPublisherStoryId = null },
                        settings = settings,
                        configuredProviders = configuredProviders,
                        studioRepository = studioRepository,
                        storyGenerator = storyGenerator,
                        imageClient = imageClient,
                        decodeStoryChapters = ::decodeChapters,
                    )
                }
            }
        }
    }

    // Exact React minimal "+ Créer une histoire" modal (Nom de l'histoire + Annuler + Créer une histoire ONLY)
    if (showCreateModal) {
        var newStoryName by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showCreateModal = false },
            shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
            containerColor = ObsidianCard,
            title = {
                Text(
                    text = "Créer une histoire",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Nom de l'histoire",
                        style = MaterialTheme.typography.labelMedium,
                        color = TextSecondary,
                    )
                    OutlinedTextField(
                        value = newStoryName,
                        onValueChange = { newStoryName = it },
                        placeholder = { Text("Ex : Le voyage des étoiles", color = TextTertiary) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = GoldPrimary,
                            unfocusedBorderColor = ObsidianBorder,
                            focusedContainerColor = ObsidianCardDark,
                            unfocusedContainerColor = ObsidianCardDark,
                            focusedTextColor = TextPrimary,
                            unfocusedTextColor = TextPrimary,
                            cursorColor = GoldPrimary,
                        ),
                    )
                }
            },
            confirmButton = {
                Row(
                    modifier = Modifier
                        .clip(app.yfactory.nativeapp.theme.YFShapes.Control)
                        .background(if (newStoryName.isBlank()) GoldPrimary.copy(alpha = 0.45f) else GoldPrimary)
                        .clickable(enabled = newStoryName.isNotBlank()) {
                            val cleanTitle = newStoryName.trim()
                            showCreateModal = false
                            scope.launch {
                                val now = System.currentTimeMillis()
                                val entity = StoryEntity(
                                    id = UUID.randomUUID().toString(),
                                    title = cleanTitle,
                                    topic = "",
                                    genre = StoryGenre.CONTE.label,
                                    language = StoryLanguage.FR.id,
                                    chaptersJson = "[]",
                                    coverImagePath = null,
                                    createdAt = now,
                                    updatedAt = now,
                                    targetSceneCount = 10,
                                    visualStyle = encodeStorySettings(StoryWorkspaceSettings()),
                                )
                                studioRepository.upsertStory(entity)
                                activeStoryId = entity.id
                            }
                        }
                        .padding(horizontal = 14.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(16.dp))
                    Text(
                        text = "Créer une histoire",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = OnGold,
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { showCreateModal = false }) {
                    Text("Annuler", color = TextSecondary)
                }
            },
        )
    }

    // Rename Story Dialog
    renamingStory?.let { target ->
        var draftName by remember(target.id) { mutableStateOf(target.title) }
        AlertDialog(
            onDismissRequest = { renamingStory = null },
            shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
            containerColor = ObsidianCard,
            title = {
                Text(
                    text = "Renommer l'histoire",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
            },
            text = {
                OutlinedTextField(
                    value = draftName,
                    onValueChange = { draftName = it },
                    label = { Text("Nom de l'histoire") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = GoldPrimary,
                        unfocusedBorderColor = ObsidianBorder,
                        focusedContainerColor = ObsidianCardDark,
                        unfocusedContainerColor = ObsidianCardDark,
                        focusedTextColor = TextPrimary,
                        unfocusedTextColor = TextPrimary,
                        cursorColor = GoldPrimary,
                    ),
                )
            },
            confirmButton = {
                TextButton(
                    enabled = draftName.isNotBlank(),
                    onClick = {
                        val updatedTitle = draftName.trim()
                        renamingStory = null
                        scope.launch {
                            studioRepository.upsertStory(
                                target.copy(
                                    title = updatedTitle,
                                    updatedAt = System.currentTimeMillis(),
                                ),
                            )
                        }
                    },
                ) {
                    Text("Enregistrer", color = GoldPrimary, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { renamingStory = null }) {
                    Text("Annuler", color = TextSecondary)
                }
            },
        )
    }

    // Delete Story Confirmation Dialog
    deletingStory?.let { target ->
        AlertDialog(
            onDismissRequest = { deletingStory = null },
            shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
            containerColor = ObsidianCard,
            title = {
                Text(
                    text = "Supprimer l'histoire ?",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
            },
            text = {
                Text(
                    text = "« ${target.title} » et toutes ses images générées seront définitivement supprimées.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        deletingStory = null
                        val chs = decodeChapters(target.chaptersJson)
                        if (activeStoryId == target.id) activeStoryId = null
                        scope.launch {
                            studioRepository.deleteStory(
                                story = target,
                                chapterImagePaths = chs.mapNotNull { it.imagePath },
                            )
                        }
                    },
                ) {
                    Text("Supprimer", color = StatusRed, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { deletingStory = null }) {
                    Text("Annuler", color = TextSecondary)
                }
            },
        )
    }

    // External Higgsfield Connector Modal Sheet (accessible cleanly without cluttering the 2-tab bar)
    if (showHiggsfieldSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
        ModalBottomSheet(
            onDismissRequest = { showHiggsfieldSheet = false },
            sheetState = sheetState,
            shape = app.yfactory.nativeapp.theme.YFShapes.Sheet,
            containerColor = app.yfactory.nativeapp.theme.SheetSurface,
            scrimColor = app.yfactory.nativeapp.theme.ScrimColor,
            dragHandle = { app.yfactory.nativeapp.ui.components.YFactoryDragHandle() },
        ) {
            Box(modifier = Modifier.heightIn(max = 620.dp)) {
                HiggsfieldConnectorPane(
                    settings = settings,
                    stories = stories,
                    initialPrompt = higgsfieldSeedPrompt,
                    onSaveLink = { label, url ->
                        scope.launch {
                            preferencesManager.setHiggsfieldLink(label, url)
                            feedbackError = false
                            feedbackMessage = "Lien Higgsfield enregistré."
                        }
                    },
                    onClearLink = {
                        scope.launch {
                            preferencesManager.clearHiggsfieldLink()
                            feedbackError = false
                            feedbackMessage = "Lien Higgsfield retiré."
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun StorageEstimationCard(usedBytes: Long) {
    val ratio = (usedBytes.toFloat() / STORAGE_QUOTA_BYTES.toFloat()).coerceIn(0f, 1f)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "Estimation du stockage",
                style = MaterialTheme.typography.labelSmall,
                color = TextSecondary,
            )
            Text(
                text = "${LocalImageStorage.formatBytes(usedBytes)} / 20 GB",
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
            )
        }
        LinearProgressIndicator(
            progress = { ratio.coerceAtLeast(if (usedBytes > 0L) 0.01f else 0f) },
            modifier = Modifier
                .fillMaxWidth()
                .height(4.dp)
                .clip(RoundedCornerShape(100.dp)),
            color = GoldPrimary,
            trackColor = ObsidianRaised,
        )
    }
}

@Composable
private fun StoryListCard(
    story: StoryEntity,
    generatedCount: Int,
    onOpen: () -> Unit,
    onRename: () -> Unit,
    onDelete: () -> Unit,
) {
    val dateLabel = remember(story.updatedAt) {
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(story.updatedAt))
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(ObsidianCardDark)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
            .clickable { onOpen() }
            .padding(12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (!story.coverImagePath.isNullOrBlank()) {
            LocalBitmapThumbnail(
                filePath = story.coverImagePath,
                contentDescription = story.title,
                modifier = Modifier
                    .size(48.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp)),
                maxDim = 256,
            )
        } else {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(ObsidianRaised)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.AutoStories,
                    contentDescription = null,
                    tint = GoldPrimary,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                text = story.title,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = "$generatedCount / ${story.targetSceneCount.coerceIn(1, 100)} images · $dateLabel",
                style = MaterialTheme.typography.labelSmall,
                color = TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        IconButton(onClick = onRename, modifier = Modifier.size(34.dp)) {
            Icon(Icons.Rounded.Edit, "Renommer", tint = TextSecondary, modifier = Modifier.size(17.dp))
        }
        IconButton(onClick = onDelete, modifier = Modifier.size(34.dp)) {
            Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun StoryWorkspaceDetail(
    story: StoryEntity,
    usedStorageBytes: Long,
    settings: AppSettings,
    configuredProviders: Set<String>,
    imageOptions: List<ImageModelOption>,
    studioRepository: StudioRepository,
    storyGenerator: StoryGenerator,
    imageClient: ImageGenerationClient,
    onBack: () -> Unit,
    onRequestRename: () -> Unit,
    onRequestDelete: () -> Unit,
    onOpenInPublisher: () -> Unit,
    onOpenHiggsfield: (String) -> Unit,
    onStorageChanged: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val lang = StoryLanguage.fromId(story.language)
    val layoutDir = if (lang.isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr

    val initialSettings = remember(story.id, story.visualStyle) { decodeStorySettings(story.visualStyle) }

    var chapters by remember(story.id, story.chaptersJson) { mutableStateOf(decodeChapters(story.chaptersJson)) }
    var imageCount by remember(story.id, story.targetSceneCount) {
        mutableIntStateOf(story.targetSceneCount.coerceIn(1, 100))
    }
    var scriptText by remember(story.id) { mutableStateOf(story.topic) }
    var aspectRatio by remember(story.id, story.visualStyle) { mutableStateOf(initialSettings.aspectRatio) }
    var trait1 by remember(story.id, story.visualStyle) { mutableStateOf(initialSettings.trait1) }
    var trait2 by remember(story.id, story.visualStyle) { mutableStateOf(initialSettings.trait2) }
    var trait3 by remember(story.id, story.visualStyle) { mutableStateOf(initialSettings.trait3) }
    var keepOneProvider by remember(story.id, story.visualStyle) { mutableStateOf(initialSettings.keepOneProvider) }

    var isGenerating by remember { mutableStateOf(false) }
    var cancelRequested by remember { mutableStateOf(false) }
    var genStatus by remember { mutableStateOf("") }
    var genFraction by remember { mutableFloatStateOf(0f) }
    var isZipping by remember { mutableStateOf(false) }
    var busyChapterIndex by remember { mutableStateOf<Int?>(null) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var statusIsError by remember { mutableStateOf(false) }
    var editingChapter by remember { mutableStateOf<StoryChapter?>(null) }
    var zoomedImagePath by remember { mutableStateOf<String?>(null) }
    var openMenuIndex by remember { mutableStateOf<Int?>(null) }

    val generatedImageCount = remember(chapters) { chapters.count { !it.imagePath.isNullOrBlank() } }

    val saveZipLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/zip"),
    ) { uri ->
        if (uri != null) {
            scope.launch {
                isZipping = true
                statusIsError = false
                statusText = "Export de l'archive ZIP…"
                val res = StoryZipExporter.exportToUri(context, story, chapters, uri) { done, tot ->
                    statusText = "Empaquetage ZIP ($done/$tot)…"
                }
                isZipping = false
                statusIsError = res.isFailure
                statusText = res.fold(
                    onSuccess = { "Archive enregistrée : $it" },
                    onFailure = { it.message ?: "Échec de l'export ZIP." },
                )
            }
        }
    }

    fun buildSettingsJson(): String = encodeStorySettings(
        StoryWorkspaceSettings(
            aspectRatio = aspectRatio,
            trait1 = trait1.trim(),
            trait2 = trait2.trim(),
            trait3 = trait3.trim(),
            keepOneProvider = keepOneProvider,
        ),
    )

    fun saveStoryMeta(
        nextTargetCount: Int = imageCount,
        nextScript: String = scriptText,
        nextChapters: List<StoryChapter> = chapters,
        nextCover: String? = story.coverImagePath,
        notice: String? = null,
    ) {
        val reindexed = nextChapters.mapIndexed { idx, ch -> ch.copy(index = idx + 1, sceneOrder = idx + 1) }
        chapters = reindexed
        scope.launch {
            studioRepository.upsertStory(
                story.copy(
                    topic = nextScript,
                    targetSceneCount = nextTargetCount.coerceIn(1, 100),
                    visualStyle = buildSettingsJson(),
                    chaptersJson = storiesJson.encodeToString(reindexed),
                    coverImagePath = nextCover ?: reindexed.firstOrNull { !it.imagePath.isNullOrBlank() }?.imagePath,
                    updatedAt = System.currentTimeMillis(),
                ),
            )
            if (notice != null) {
                statusIsError = false
                statusText = notice
            }
            onStorageChanged()
        }
    }

    fun copyToClipboard(label: String, value: String, toastMsg: String) {
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        cm?.setPrimaryClip(ClipData.newPlainText(label, value))
        statusIsError = false
        statusText = toastMsg
    }

    fun traitsPromptSuffix(): String =
        listOf(trait1.trim(), trait2.trim(), trait3.trim())
            .filter { it.isNotEmpty() }
            .joinToString(", ")

    fun startImageGeneration() {
        if (isGenerating) return
        isGenerating = true
        cancelRequested = false
        genFraction = 0.02f
        genStatus = "Préparation des $imageCount scènes…"
        statusText = null
        statusIsError = false

        scope.launch {
            val appCtx = context.applicationContext as? YFactoryApp
            val targetRatio = aspectRatioFromString(aspectRatio)
            val traitsText = traitsPromptSuffix()
            val seedTopic = buildString {
                append(scriptText.trim().ifBlank { story.title })
                if (traitsText.isNotEmpty()) {
                    append("\nCharacter traits: ")
                    append(traitsText)
                }
            }
            val enrichedTopic = appCtx?.batch4Repository?.applySkillsToStoryPrompt(seedTopic) ?: seedTopic

            var workingChapters = chapters.toMutableList()
            if (workingChapters.size < imageCount) {
                genStatus = "Écriture du storyboard ($imageCount scènes)…"
                val genRes = storyGenerator.generateStory(
                    topic = enrichedTopic,
                    genre = StoryGenre.entries.firstOrNull { it.label == story.genre } ?: StoryGenre.CONTE,
                    language = lang,
                    sceneCount = imageCount,
                    settings = settings,
                    visualStyleLabel = ImageStylePreset.CINEMATIC.label,
                    onProgress = { completed, total, msg ->
                        genStatus = msg
                        genFraction = (completed.toFloat() / total.coerceAtLeast(1)) * 0.35f
                    },
                    isCancelled = { cancelRequested },
                )
                genRes.onSuccess { generated ->
                    // Preserve already generated scene images if regenerating up to a larger count
                    val merged = generated.chapters.mapIndexed { idx, ch ->
                        val existing = workingChapters.getOrNull(idx)
                        if (existing != null && !existing.imagePath.isNullOrBlank()) {
                            ch.copy(imagePath = existing.imagePath)
                        } else {
                            ch
                        }
                    }
                    workingChapters = merged.toMutableList()
                }.onFailure { err ->
                    isGenerating = false
                    statusIsError = true
                    statusText = err.message ?: "Échec de préparation des scènes."
                    return@launch
                }
            } else if (workingChapters.size > imageCount) {
                workingChapters = workingChapters.take(imageCount).toMutableList()
            }

            val optionsPool = imageOptions.ifEmpty { listOf(ImageGenerationClient.AUTO_OPTION) }
            val primaryOption = optionsPool.first()
            var coverPath = story.coverImagePath

            for (idx in workingChapters.indices) {
                if (cancelRequested) break
                val ch = workingChapters[idx]
                if (!ch.imagePath.isNullOrBlank()) {
                    genFraction = 0.35f + ((idx + 1).toFloat() / workingChapters.size.coerceAtLeast(1)) * 0.65f
                    continue
                }
                genStatus = "Génération de l'image ${idx + 1}/${workingChapters.size}…"
                genFraction = 0.35f + ((idx + 1).toFloat() / workingChapters.size.coerceAtLeast(1)) * 0.65f

                val chosenOption = if (keepOneProvider || optionsPool.size == 1) {
                    primaryOption
                } else {
                    optionsPool[idx % optionsPool.size]
                }
                val basePrompt = ch.imagePrompt.ifBlank { "${story.title}: ${ch.title}" }
                val withTraits = if (traitsText.isNotEmpty()) "$basePrompt, $traitsText" else basePrompt
                val enrichedArt = appCtx?.batch4Repository?.applySkillsToStoryPrompt(withTraits) ?: withTraits

                imageClient.generateImageWithOption(
                    option = chosenOption,
                    prompt = enrichedArt,
                    aspectRatio = targetRatio,
                    style = ImageStylePreset.CINEMATIC,
                    settings = settings,
                    configuredProviders = configuredProviders,
                    targetDir = LocalImageStorage.STORIES_DIR,
                ).onSuccess { img ->
                    workingChapters[idx] = ch.copy(imagePath = img.filePath)
                    if (coverPath.isNullOrBlank()) coverPath = img.filePath
                }
            }

            saveStoryMeta(
                nextTargetCount = imageCount,
                nextScript = scriptText,
                nextChapters = workingChapters,
                nextCover = coverPath,
                notice = if (cancelRequested) {
                    "Génération interrompue (${workingChapters.count { !it.imagePath.isNullOrBlank() }}/$imageCount images)."
                } else {
                    "${workingChapters.count { !it.imagePath.isNullOrBlank() }}/$imageCount images prêtes."
                },
            )
            isGenerating = false
            cancelRequested = false
            genFraction = 0f
            genStatus = ""
        }
    }

    CompositionLocalProvider(LocalLayoutDirection provides layoutDir) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 10.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // 1. Back arrow + Story Title + Estimation du stockage
            item(key = "ws_header") {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .clip(CircleShape)
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, CircleShape)
                                .clickable { onBack() },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = "Retour",
                                tint = TextPrimary,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                        Text(
                            text = story.title,
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            color = TextPrimary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    StorageEstimationCard(usedBytes = usedStorageBytes)
                }
            }

            // 2. Nombre d'images (- [N] + stepper, slider, 5 | 10 | 25 | 50 | 100, Maximum : 100 images, progress)
            item(key = "ws_count_card") {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Nombre d'images",
                            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = TextPrimary,
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(ObsidianCardDark)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(8.dp))
                                    .clickable {
                                        if (imageCount > 1) {
                                            imageCount -= 1
                                            saveStoryMeta(nextTargetCount = imageCount)
                                        }
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Remove, "Moins", tint = TextPrimary, modifier = Modifier.size(16.dp))
                            }
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(ObsidianCardDark)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(8.dp))
                                    .padding(horizontal = 14.dp, vertical = 5.dp),
                            ) {
                                Text(
                                    text = "$imageCount",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                                    color = TextPrimary,
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(ObsidianCardDark)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(8.dp))
                                    .clickable {
                                        if (imageCount < 100) {
                                            imageCount += 1
                                            saveStoryMeta(nextTargetCount = imageCount)
                                        }
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Add, "Plus", tint = TextPrimary, modifier = Modifier.size(16.dp))
                            }
                        }
                    }

                    Slider(
                        value = imageCount.toFloat(),
                        onValueChange = { imageCount = it.toInt().coerceIn(1, 100) },
                        onValueChangeFinished = { saveStoryMeta(nextTargetCount = imageCount) },
                        valueRange = 1f..100f,
                        colors = SliderDefaults.colors(
                            thumbColor = GoldPrimary,
                            activeTrackColor = GoldPrimary,
                            inactiveTrackColor = ObsidianRaised,
                        ),
                    )

                    // Exact React presets: 5 | 10 | 25 | 50 | 100
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        SCENE_PRESETS.forEach { preset ->
                            val selected = imageCount == preset
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(if (selected) GoldContainer else ObsidianCardDark)
                                    .border(
                                        1.dp,
                                        if (selected) GoldPrimary else ObsidianBorder,
                                        RoundedCornerShape(8.dp),
                                    )
                                    .clickable {
                                        imageCount = preset
                                        saveStoryMeta(nextTargetCount = preset)
                                    }
                                    .padding(vertical = 7.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = "$preset",
                                    style = MaterialTheme.typography.labelMedium.copy(
                                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                    ),
                                    color = if (selected) GoldPrimary else TextSecondary,
                                )
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "Maximum : 100 images",
                            style = MaterialTheme.typography.labelSmall,
                            color = TextTertiary,
                        )
                        Text(
                            text = "$generatedImageCount / $imageCount images",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                            color = TextSecondary,
                        )
                    }
                    LinearProgressIndicator(
                        progress = {
                            (generatedImageCount.toFloat() / imageCount.coerceAtLeast(1).toFloat()).coerceIn(0f, 1f)
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(4.dp)
                            .clip(RoundedCornerShape(100.dp)),
                        color = GoldPrimary,
                        trackColor = ObsidianRaised,
                    )
                }
            }

            // 3. Full-width gold [🖼️ Générer des images] button + progress banner
            item(key = "ws_generate_cta") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(46.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (isGenerating) GoldPrimary.copy(alpha = 0.65f) else GoldPrimary)
                            .clickable(enabled = !isGenerating) { startImageGeneration() },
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
                            Icon(Icons.Rounded.Image, null, tint = OnGold, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Générer des images",
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                color = OnGold,
                            )
                        }
                    }

                    if (isGenerating) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = genStatus,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = TextPrimary,
                                    modifier = Modifier.weight(1f),
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                TextButton(onClick = { cancelRequested = true }) {
                                    Text("Arrêter", color = StatusRed, style = MaterialTheme.typography.labelSmall)
                                }
                            }
                            LinearProgressIndicator(
                                progress = { genFraction.coerceIn(0f, 1f) },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(4.dp)
                                    .clip(RoundedCornerShape(100.dp)),
                                color = GoldPrimary,
                                trackColor = ObsidianRaised,
                            )
                        }
                    }

                    if (!statusText.isNullOrBlank()) {
                        Text(
                            text = statusText.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = if (statusIsError) StatusRed else StatusGreen,
                        )
                    }
                }
            }

            // 4. 3 stacked action buttons: Télécharger l'histoire en ZIP, Renommer l'histoire, Supprimer l'histoire
            //    + clean external Higgsfield connector & PDF Book Publisher action
            item(key = "ws_stacked_actions") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    StackedStoryActionButton(
                        icon = Icons.Rounded.FolderZip,
                        label = if (isZipping) "Préparation du ZIP…" else "Télécharger l'histoire en ZIP",
                        enabled = !isZipping,
                        onClick = { saveZipLauncher.launch(StoryZipExporter.safeZipFilename(story.title)) },
                    )
                    StackedStoryActionButton(
                        icon = Icons.Rounded.Edit,
                        label = "Renommer l'histoire",
                        onClick = onRequestRename,
                    )
                    StackedStoryActionButton(
                        icon = Icons.Rounded.DeleteOutline,
                        label = "Supprimer l'histoire",
                        tint = StatusRed,
                        onClick = onRequestDelete,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .height(40.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianCardDark)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .clickable { onOpenHiggsfield(chapters.firstOrNull()?.motionPrompt.orEmpty()) }
                                .padding(horizontal = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(Icons.Rounded.MovieFilter, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "Higgsfield",
                                style = MaterialTheme.typography.labelMedium,
                                color = TextPrimary,
                                maxLines = 1,
                            )
                        }
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .height(40.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianCardDark)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .clickable { onOpenInPublisher() }
                                .padding(horizontal = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(Icons.Rounded.PictureAsPdf, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "PDF Book",
                                style = MaterialTheme.typography.labelMedium,
                                color = TextPrimary,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }

            // 5. Story Script input
            item(key = "ws_script") {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = "Script de l'histoire",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                    OutlinedTextField(
                        value = scriptText,
                        onValueChange = { scriptText = it },
                        placeholder = {
                            Text(
                                text = "Décrivez votre histoire, vos scènes ou collez votre script ici…",
                                color = TextTertiary,
                                style = MaterialTheme.typography.bodySmall,
                            )
                        },
                        minLines = 3,
                        maxLines = 6,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(10.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = GoldPrimary,
                            unfocusedBorderColor = ObsidianBorder,
                            focusedContainerColor = ObsidianCardDark,
                            unfocusedContainerColor = ObsidianCardDark,
                            focusedTextColor = TextPrimary,
                            unfocusedTextColor = TextPrimary,
                            cursorColor = GoldPrimary,
                        ),
                    )
                }
            }

            // 6. Paramètres de l'histoire card with Enregistrer button
            item(key = "ws_settings_panel") {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(Icons.Rounded.Tune, null, tint = GoldPrimary, modifier = Modifier.size(18.dp))
                            Text(
                                text = "Paramètres de l'histoire",
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                            )
                        }
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(GoldPrimary)
                                .clickable {
                                    saveStoryMeta(
                                        nextTargetCount = imageCount,
                                        nextScript = scriptText,
                                        notice = "Paramètres de l'histoire enregistrés.",
                                    )
                                }
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(Icons.Rounded.Save, null, tint = OnGold, modifier = Modifier.size(14.dp))
                            Text(
                                text = "Enregistrer",
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = OnGold,
                            )
                        }
                    }

                    // Format: 16:9 | 9:16 | 1:1
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            text = "Format",
                            style = MaterialTheme.typography.labelMedium,
                            color = TextSecondary,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            listOf("16:9", "9:16", "1:1").forEach { ratio ->
                                val selected = aspectRatio == ratio
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(if (selected) GoldContainer else ObsidianCardDark)
                                        .border(
                                            1.dp,
                                            if (selected) GoldPrimary else ObsidianBorder,
                                            RoundedCornerShape(10.dp),
                                        )
                                        .clickable { aspectRatio = ratio }
                                        .padding(vertical = 9.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = ratio,
                                        style = MaterialTheme.typography.labelMedium.copy(
                                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                        ),
                                        color = if (selected) GoldPrimary else TextSecondary,
                                    )
                                }
                            }
                        }
                    }

                    // Traits du personnage (Trait 1, Trait 2, Trait 3)
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            text = "Traits du personnage",
                            style = MaterialTheme.typography.labelMedium,
                            color = TextSecondary,
                        )
                        TraitTextField(value = trait1, onValueChange = { trait1 = it }, placeholder = "Trait 1")
                        TraitTextField(value = trait2, onValueChange = { trait2 = it }, placeholder = "Trait 2")
                        TraitTextField(value = trait3, onValueChange = { trait3 = it }, placeholder = "Trait 3")
                    }

                    // Garder le même fournisseur switch
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianCardDark)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "Garder le même fournisseur",
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
                            color = TextPrimary,
                            modifier = Modifier.weight(1f),
                        )
                        Switch(
                            checked = keepOneProvider,
                            onCheckedChange = { keepOneProvider = it },
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = OnGold,
                                checkedTrackColor = GoldPrimary,
                                uncheckedThumbColor = TextSecondary,
                                uncheckedTrackColor = ObsidianRaised,
                            ),
                        )
                    }
                }
            }

            // 7. Images générées header
            item(key = "ws_scenes_header") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Images générées",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                    Text(
                        text = "(${chapters.size})",
                        style = MaterialTheme.typography.labelMedium,
                        color = TextSecondary,
                    )
                }
            }

            if (chapters.isEmpty()) {
                item(key = "ws_scenes_empty") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .padding(vertical = 26.dp, horizontal = 16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(Icons.Rounded.Image, null, tint = TextTertiary, modifier = Modifier.size(26.dp))
                        Text(
                            text = "Aucune scène générée",
                            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                            color = TextSecondary,
                        )
                        Text(
                            text = "Ajoutez votre script ci-dessus puis touchez « Générer des images ».",
                            style = MaterialTheme.typography.labelSmall,
                            color = TextTertiary,
                        )
                    }
                }
            } else {
                items(chapters, key = { "scene_${it.index}_${it.effectiveOrder}" }) { ch ->
                    val isThisBusy = busyChapterIndex == ch.index
                    var showNeg by remember(ch.index) { mutableStateOf(false) }

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        // Scene header: Scène N + overflow menu
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.weight(1f),
                            ) {
                                Text(
                                    text = "Scène ${ch.effectiveOrder}",
                                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                )
                                if (ch.title.isNotBlank() && !ch.title.equals("Scène ${ch.effectiveOrder}", ignoreCase = true)) {
                                    Text(
                                        text = "· ${ch.title}",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = TextSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            if (isThisBusy) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(16.dp),
                                    strokeWidth = 2.dp,
                                    color = GoldPrimary,
                                )
                            }
                            var showDeleteSceneConfirm by remember(ch.index) { mutableStateOf(false) }
                            Box {
                                IconButton(
                                    onClick = { openMenuIndex = ch.index },
                                    modifier = Modifier.size(30.dp),
                                ) {
                                    Icon(Icons.Rounded.MoreVert, "Menu scène", tint = TextSecondary, modifier = Modifier.size(18.dp))
                                }
                                DropdownMenu(
                                    expanded = openMenuIndex == ch.index,
                                    onDismissRequest = { openMenuIndex = null },
                                    shape = app.yfactory.nativeapp.theme.YFShapes.Menu,
                                    containerColor = app.yfactory.nativeapp.theme.MenuSurface,
                                    border = androidx.compose.foundation.BorderStroke(0.5.dp, ObsidianBorder),
                                ) {
                                    DropdownMenuItem(
                                        text = { Text("Modifier la scène", color = TextPrimary) },
                                        leadingIcon = { Icon(app.yfactory.nativeapp.ui.components.YFIcons.Pencil, null, tint = TextSecondary, modifier = Modifier.size(18.dp)) },
                                        onClick = {
                                            openMenuIndex = null
                                            editingChapter = ch
                                        },
                                    )
                                    DropdownMenuItem(
                                        text = { Text(if (ch.imagePath.isNullOrBlank()) "Générer l'image" else "Régénérer l'image", color = TextPrimary) },
                                        leadingIcon = { Icon(app.yfactory.nativeapp.ui.components.YFIcons.Sparkles, null, tint = TextSecondary, modifier = Modifier.size(18.dp)) },
                                        onClick = {
                                            openMenuIndex = null
                                            val opt = imageOptions.firstOrNull() ?: ImageGenerationClient.AUTO_OPTION
                                            busyChapterIndex = ch.index
                                            scope.launch {
                                                val traitsText = traitsPromptSuffix()
                                                val rawPrompt = ch.imagePrompt.ifBlank { "${story.title}: ${ch.title}" }
                                                val prompt = if (traitsText.isNotEmpty()) "$rawPrompt, $traitsText" else rawPrompt
                                                val res = imageClient.generateImageWithOption(
                                                    option = opt,
                                                    prompt = prompt,
                                                    aspectRatio = aspectRatioFromString(aspectRatio),
                                                    style = ImageStylePreset.CINEMATIC,
                                                    settings = settings,
                                                    configuredProviders = configuredProviders,
                                                    targetDir = LocalImageStorage.STORIES_DIR,
                                                )
                                                res.onSuccess { img ->
                                                    saveStoryMeta(
                                                        nextChapters = chapters.map {
                                                            if (it.index == ch.index) it.copy(imagePath = img.filePath) else it
                                                        },
                                                        notice = "Image de la scène ${ch.effectiveOrder} mise à jour.",
                                                    )
                                                }.onFailure {
                                                    statusIsError = true
                                                    statusText = it.message ?: "Échec génération image."
                                                }
                                                busyChapterIndex = null
                                            }
                                        },
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Télécharger l'image", color = TextPrimary) },
                                        leadingIcon = { Icon(app.yfactory.nativeapp.ui.components.YFIcons.Save, null, tint = TextSecondary, modifier = Modifier.size(18.dp)) },
                                        enabled = !ch.imagePath.isNullOrBlank(),
                                        onClick = {
                                            openMenuIndex = null
                                            val path = ch.imagePath ?: return@DropdownMenuItem
                                            scope.launch {
                                                val res = LocalImageStorage.saveToGallery(context, path, "yfactory_scene_${ch.effectiveOrder}")
                                                statusIsError = res.isFailure
                                                statusText = res.getOrElse { it.message ?: "Erreur sauvegarde." }
                                            }
                                        },
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Envoyer à Higgsfield", color = TextPrimary) },
                                        leadingIcon = { Icon(app.yfactory.nativeapp.ui.components.YFIcons.Clapperboard, null, tint = TextSecondary, modifier = Modifier.size(18.dp)) },
                                        onClick = {
                                            openMenuIndex = null
                                            onOpenHiggsfield(ch.motionPrompt.ifBlank { ch.imagePrompt.ifBlank { ch.title } })
                                        },
                                    )
                                    HorizontalDivider(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                                        thickness = 0.5.dp,
                                        color = ObsidianBorder,
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Supprimer la scène", color = StatusRed) },
                                        leadingIcon = { Icon(app.yfactory.nativeapp.ui.components.YFIcons.Trash2, null, tint = StatusRed, modifier = Modifier.size(18.dp)) },
                                        onClick = {
                                            openMenuIndex = null
                                            showDeleteSceneConfirm = true
                                        },
                                    )
                                }
                            }
                            if (showDeleteSceneConfirm) {
                                app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                    title = "Supprimer cette scène ?",
                                    message = "La scène « ${ch.title} » et son image associée seront supprimées.",
                                    onDismiss = { showDeleteSceneConfirm = false },
                                    onConfirm = {
                                        showDeleteSceneConfirm = false
                                        LocalImageStorage.deleteFileSafely(ch.imagePath)
                                        saveStoryMeta(
                                            nextChapters = chapters.filterNot { it.index == ch.index },
                                            notice = "Scène supprimée.",
                                        )
                                    },
                                )
                            }
                        }

                        // Scene image
                        if (!ch.imagePath.isNullOrBlank()) {
                            val boxRatio = when (aspectRatio) {
                                "9:16" -> 9f / 16f
                                "1:1" -> 1f
                                else -> 16f / 9f
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .aspectRatio(boxRatio)
                                    .clip(RoundedCornerShape(10.dp))
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .clickable { zoomedImagePath = ch.imagePath },
                            ) {
                                LocalBitmapThumbnail(
                                    filePath = ch.imagePath,
                                    contentDescription = "Scène ${ch.effectiveOrder}",
                                    contentScale = ContentScale.Crop,
                                    maxDim = 960,
                                    modifier = Modifier.fillMaxSize(),
                                )
                            }
                        }

                        // Prompt de mouvement block (Régénérer le texte + Copier le prompt de mouvement)
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianCardDark)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = "Prompt de mouvement",
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = GoldPrimary,
                            )
                            Text(
                                text = ch.motionPrompt.ifBlank { withMotionSuffix("Slow cinematic push-in on the scene.") },
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary,
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                SceneActionButton(
                                    icon = Icons.Rounded.Refresh,
                                    label = "Régénérer le texte",
                                    modifier = Modifier.weight(1f),
                                    onClick = {
                                        busyChapterIndex = ch.index
                                        scope.launch {
                                            val genreEnum = StoryGenre.entries.firstOrNull { it.label == story.genre } ?: StoryGenre.LIBRE
                                            val res = storyGenerator.regenerateChapter(
                                                storyTitle = story.title,
                                                genre = genreEnum,
                                                language = lang,
                                                chapterIndex = ch.index,
                                                currentTitle = ch.title,
                                                settings = settings,
                                            )
                                            res.onSuccess { updated ->
                                                saveStoryMeta(
                                                    nextChapters = chapters.map {
                                                        if (it.index == ch.index) updated.copy(imagePath = ch.imagePath) else it
                                                    },
                                                    notice = "Texte de la scène ${ch.effectiveOrder} régénéré.",
                                                )
                                            }.onFailure {
                                                statusIsError = true
                                                statusText = it.message ?: "Échec de régénération."
                                            }
                                            busyChapterIndex = null
                                        }
                                    },
                                )
                                SceneActionButton(
                                    icon = Icons.Rounded.ContentCopy,
                                    label = "Copier le prompt de mouvement",
                                    modifier = Modifier.weight(1f),
                                    onClick = {
                                        val mp = ch.motionPrompt.ifBlank { withMotionSuffix("Slow cinematic push-in.") }
                                        copyToClipboard("Motion Prompt", mp, "Prompt de mouvement copié.")
                                    },
                                )
                            }
                        }

                        // Narration block
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianCardDark)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "Narration",
                                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                )
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(6.dp))
                                        .clickable {
                                            copyToClipboard("Narration", ch.text, "Narration copiée.")
                                        }
                                        .padding(horizontal = 6.dp, vertical = 2.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Icon(Icons.Rounded.ContentCopy, null, tint = TextSecondary, modifier = Modifier.size(13.dp))
                                    Text("Copier", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                                }
                            }
                            Text(
                                text = ch.text,
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary,
                            )
                        }

                        // Subtle collapsible negative prompt
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .clickable { showNeg = !showNeg }
                                .padding(horizontal = 4.dp, vertical = 2.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Texte négatif", style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                            Icon(
                                imageVector = if (showNeg) Icons.Rounded.KeyboardArrowUp else Icons.Rounded.KeyboardArrowDown,
                                contentDescription = null,
                                tint = TextTertiary,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                        if (showNeg) {
                            Text(
                                text = ch.negativePrompt.ifBlank { DEFAULT_NEGATIVE_PROMPT },
                                style = MaterialTheme.typography.labelSmall,
                                color = TextTertiary,
                                modifier = Modifier.padding(horizontal = 4.dp),
                            )
                        }
                    }
                }
            }
        }
    }

    // Lightbox Preview
    zoomedImagePath?.let { path ->
        var scale by remember { mutableFloatStateOf(1f) }
        var offset by remember { mutableStateOf(Offset.Zero) }
        Dialog(onDismissRequest = { zoomedImagePath = null }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xF50B0B0E))
                    .pointerInput(Unit) {
                        detectTransformGestures { _, pan, zoom, _ ->
                            val next = (scale * zoom).coerceIn(1f, 4f)
                            scale = next
                            offset = if (next > 1f) offset + pan else Offset.Zero
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                LocalBitmapThumbnail(
                    filePath = path,
                    contentDescription = "Aperçu scène",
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
                IconButton(
                    onClick = { zoomedImagePath = null },
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(16.dp)
                        .clip(CircleShape)
                        .background(ObsidianRaised),
                ) {
                    Icon(Icons.Rounded.Close, "Fermer", tint = TextPrimary)
                }
            }
        }
    }

    // Scene Editor Dialog (with global Auto-Save on debounce / pause / stop / dismiss)
    editingChapter?.let { target ->
        var titleDraft by remember(target) { mutableStateOf(target.title) }
        var textDraft by remember(target) { mutableStateOf(target.text) }
        var negDraft by remember(target) { mutableStateOf(target.negativePrompt) }
        var motionDraft by remember(target) { mutableStateOf(target.motionPrompt) }

        app.yfactory.nativeapp.ui.components.AutoSaveEffect(
            value = listOf(titleDraft.trim(), textDraft.trim(), motionDraft.trim(), negDraft.trim()),
            savedValue = listOf(target.title.trim(), target.text.trim(), target.motionPrompt.trim(), target.negativePrompt.trim()),
            debounceMs = 700L,
        ) {
            saveStoryMeta(
                nextChapters = chapters.map {
                    if (it.index == target.index) {
                        it.copy(
                            title = titleDraft.trim(),
                            text = textDraft.trim(),
                            motionPrompt = withMotionSuffix(motionDraft),
                            negativePrompt = negDraft.trim().ifBlank { DEFAULT_NEGATIVE_PROMPT },
                        )
                    } else it
                },
            )
        }

        AlertDialog(
            onDismissRequest = { editingChapter = null },
            shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
            containerColor = ObsidianCard,
            title = { Text("Modifier scène ${target.effectiveOrder}", color = TextPrimary) },
            text = {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(value = titleDraft, onValueChange = { titleDraft = it }, label = { Text("Titre") }, singleLine = true, shape = app.yfactory.nativeapp.theme.YFShapes.Control)
                    OutlinedTextField(value = textDraft, onValueChange = { textDraft = it }, label = { Text("Narration") }, shape = app.yfactory.nativeapp.theme.YFShapes.Control, modifier = Modifier.heightIn(min = 90.dp, max = 200.dp))
                    OutlinedTextField(value = motionDraft, onValueChange = { motionDraft = it }, label = { Text("Prompt de mouvement") }, shape = app.yfactory.nativeapp.theme.YFShapes.Control, minLines = 2, maxLines = 4)
                    OutlinedTextField(value = negDraft, onValueChange = { negDraft = it }, label = { Text("Texte négatif") }, shape = app.yfactory.nativeapp.theme.YFShapes.Control, minLines = 2, maxLines = 3)
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    saveStoryMeta(
                        nextChapters = chapters.map {
                            if (it.index == target.index) {
                                it.copy(
                                    title = titleDraft.trim(),
                                    text = textDraft.trim(),
                                    motionPrompt = withMotionSuffix(motionDraft),
                                    negativePrompt = negDraft.trim().ifBlank { DEFAULT_NEGATIVE_PROMPT },
                                )
                            } else it
                        },
                        notice = "Scène mise à jour.",
                    )
                    editingChapter = null
                }) {
                    Text("Enregistrer", color = GoldPrimary)
                }
            },
            dismissButton = {
                TextButton(onClick = { editingChapter = null }) {
                    Text("Annuler", color = TextSecondary)
                }
            },
        )
    }
}

@Composable
private fun StackedStoryActionButton(
    icon: ImageVector,
    label: String,
    tint: Color = TextPrimary,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(42.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
            .clickable(enabled = enabled) { onClick() }
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(16.dp))
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium),
            color = tint,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun TraitTextField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        placeholder = { Text(placeholder, color = TextTertiary, style = MaterialTheme.typography.bodySmall) },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(10.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = GoldPrimary,
            unfocusedBorderColor = ObsidianBorder,
            focusedContainerColor = ObsidianCardDark,
            unfocusedContainerColor = ObsidianCardDark,
            focusedTextColor = TextPrimary,
            unfocusedTextColor = TextPrimary,
            cursorColor = GoldPrimary,
        ),
    )
}

@Composable
private fun SceneActionButton(
    icon: ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .background(ObsidianRaised)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(8.dp))
            .clickable { onClick() }
            .padding(horizontal = 8.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = null, tint = TextSecondary, modifier = Modifier.size(14.dp))
        Spacer(modifier = Modifier.width(5.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
            color = TextPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun HiggsfieldConnectorPane(
    settings: AppSettings,
    stories: List<StoryEntity>,
    initialPrompt: String,
    onSaveLink: (String, String) -> Unit,
    onClearLink: () -> Unit,
) {
    val context = LocalContext.current
    var accountLabel by remember(settings.higgsfieldAccountLabel) {
        mutableStateOf(settings.higgsfieldAccountLabel)
    }
    var workspaceUrl by remember(settings.higgsfieldWorkspaceUrl) {
        mutableStateOf(settings.higgsfieldWorkspaceUrl)
    }
    var scenePrompt by remember(initialPrompt) {
        mutableStateOf(initialPrompt)
    }
    var selectedPreset by remember { mutableStateOf(HiggsfieldCameraPreset.DOLLY_IN) }
    var copiedNotice by remember { mutableStateOf<String?>(null) }

    val combinedPrompt = remember(scenePrompt, selectedPreset) {
        listOf(scenePrompt.trim(), selectedPreset.directive)
            .filter { it.isNotEmpty() }
            .joinToString(" ")
    }

    LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "hf_intro") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Rounded.MovieFilter, null, tint = GoldPrimary, modifier = Modifier.size(19.dp))
                    Text(
                        text = "Higgsfield Studio (Connecteur externe)",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                }
                Text(
                    text = "Liez votre espace Higgsfield pour animer vos scènes directement sur votre compte.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary,
                )
            }
        }

        item(key = "hf_account") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Compte / Espace personnel", style = MaterialTheme.typography.labelLarge, color = TextPrimary)
                OutlinedTextField(
                    value = accountLabel,
                    onValueChange = { accountLabel = it },
                    label = { Text("Nom / handle (ex: @mon-studio)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                )
                OutlinedTextField(
                    value = workspaceUrl,
                    onValueChange = { workspaceUrl = it },
                    label = { Text("URL HTTPS Higgsfield") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(GoldPrimary)
                            .clickable { onSaveLink(accountLabel, workspaceUrl) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("Enregistrer", style = MaterialTheme.typography.labelLarge, color = OnGold, fontWeight = FontWeight.SemiBold)
                    }
                    if (settings.higgsfieldAccountLabel.isNotBlank()) {
                        Box(
                            modifier = Modifier
                                .height(40.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianRaised)
                                .clickable { onClearLink() }
                                .padding(horizontal = 14.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("Délier", style = MaterialTheme.typography.labelMedium, color = StatusRed)
                        }
                    }
                }
            }
        }

        item(key = "hf_prompt") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Préparer un prompt de mouvement", style = MaterialTheme.typography.labelLarge, color = TextPrimary)
                OutlinedTextField(
                    value = scenePrompt,
                    onValueChange = { scenePrompt = it },
                    placeholder = { Text("Collez ou choisissez une scène…") },
                    minLines = 2,
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    HiggsfieldCameraPreset.entries.forEach { preset ->
                        StoryPill(preset.label, selectedPreset == preset) { selectedPreset = preset }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(42.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianRaised)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cm?.setPrimaryClip(ClipData.newPlainText("Higgsfield Prompt", combinedPrompt))
                                copiedNotice = "Prompt caméra copié !"
                            },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.ContentCopy, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Copier", style = MaterialTheme.typography.labelMedium, color = TextPrimary)
                    }
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(42.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(GoldPrimary)
                            .clickable {
                                val safeUrl = workspaceUrl.trim()
                                    .takeIf { it.startsWith("https://") }
                                    ?: AppSettings.DEFAULT_HIGGSFIELD_URL
                                runCatching {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(safeUrl)))
                                }
                            },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.OpenInNew, null, tint = OnGold, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Ouvrir Higgsfield", style = MaterialTheme.typography.labelMedium, color = OnGold, fontWeight = FontWeight.SemiBold)
                    }
                }
                copiedNotice?.let {
                    Text(it, style = MaterialTheme.typography.labelSmall, color = StatusGreen)
                }
            }
        }
    }
}

@Composable
private fun StoryPill(label: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(100.dp))
            .background(if (selected) GoldContainer else ObsidianCardDark)
            .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
            .clickable { onClick() }
            .padding(horizontal = 12.dp, vertical = 6.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            ),
            color = if (selected) GoldPrimary else TextSecondary,
        )
    }
}
