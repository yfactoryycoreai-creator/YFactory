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
import androidx.compose.foundation.layout.statusBarsPadding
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
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.FolderZip
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Menu
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.MovieFilter
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Share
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
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

private const val STORAGE_QUOTA_BYTES = 20L * 1024L * 1024L * 1024L // 20 Go

private enum class StoriesSubTab(val label: String) {
    LIBRARY("Mes histoires"),
    PUBLISHER("PDF Book"),
    HIGGSFIELD("Higgsfield"),
}

private val storiesJson = Json { ignoreUnknownKeys = true; isLenient = true }

private fun decodeChapters(raw: String): List<StoryChapter> =
    runCatching { storiesJson.decodeFromString<List<StoryChapter>>(raw) }.getOrDefault(emptyList())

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
    var showCreatorSheet by remember { mutableStateOf(false) }
    var higgsfieldSeedPrompt by remember { mutableStateOf("") }
    var isBusy by remember { mutableStateOf(false) }
    var cancelRequested by remember { mutableStateOf(false) }
    var busyMessage by remember { mutableStateOf("") }
    var busyFraction by remember { mutableFloatStateOf(0f) }
    var feedbackMessage by remember { mutableStateOf<String?>(null) }
    var feedbackError by remember { mutableStateOf(false) }
    var usedStorageBytes by remember { mutableStateOf(0L) }

    LaunchedEffect(stories.size) {
        usedStorageBytes = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            LocalImageStorage.computeDirectoryBytes(context, LocalImageStorage.STORIES_DIR, LocalImageStorage.IMAGES_DIR)
        }
    }

    val activeStory = remember(stories, activeStoryId) {
        stories.firstOrNull { it.id == activeStoryId }
    }

    if (activeStory != null) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianSurface)
                .statusBarsPadding(),
        ) {
            StoryReaderScreen(
                story = activeStory,
                settings = settings,
                configuredProviders = configuredProviders,
                imageOptions = imageOptions,
                studioRepository = studioRepository,
                storyGenerator = storyGenerator,
                imageClient = imageClient,
                onBack = { activeStoryId = null },
                onOpenInPublisher = {
                    pendingPublisherStoryId = activeStory.id
                    activeStoryId = null
                    subTab = StoriesSubTab.PUBLISHER
                },
                onSendToHiggsfield = { prompt ->
                    higgsfieldSeedPrompt = prompt
                    activeStoryId = null
                    subTab = StoriesSubTab.HIGGSFIELD
                },
            )
        }
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        // Decoupled single-row native top bar (52dp + status bar inset)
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
                    text = "Mes histoires",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (subTab == StoriesSubTab.LIBRARY) {
                    Row(
                        modifier = Modifier
                            .padding(end = 4.dp)
                            .clip(RoundedCornerShape(100.dp))
                            .background(GoldPrimary)
                            .clickable(enabled = !isBusy) { showCreatorSheet = true }
                            .padding(horizontal = 12.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(16.dp))
                        Text(
                            text = "Nouvelle",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = OnGold,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Sub-tabs + Compact Storage Quota Bar
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {

            // Segmented Workspace Switcher: Mes histoires | PDF Book | Higgsfield
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(ObsidianBg)
                    .padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                StoriesSubTab.entries.forEach { tab ->
                    val selected = subTab == tab
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(9.dp))
                            .background(if (selected) GoldContainer else Color.Transparent)
                            .clickable { subTab = tab }
                            .padding(vertical = 8.dp, horizontal = 4.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = tab.label,
                            style = MaterialTheme.typography.labelMedium.copy(
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                            ),
                            color = if (selected) GoldPrimary else TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            // Compact Storage Quota Bar (Espace utilisé / 20 Go)
            if (subTab == StoriesSubTab.LIBRARY) {
                val ratio = (usedStorageBytes.toFloat() / STORAGE_QUOTA_BYTES.toFloat()).coerceIn(0f, 1f)
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "Espace utilisé",
                            style = MaterialTheme.typography.labelSmall,
                            color = TextTertiary,
                        )
                        Text(
                            text = "${LocalImageStorage.formatBytes(usedStorageBytes)} / 20 Go",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                            color = TextSecondary,
                        )
                    }
                    LinearProgressIndicator(
                        progress = { ratio.coerceAtLeast(if (usedStorageBytes > 0L) 0.01f else 0f) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(4.dp)
                            .clip(RoundedCornerShape(100.dp)),
                        color = GoldPrimary,
                        trackColor = ObsidianRaised,
                    )
                }
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        if (isBusy) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(GoldContainer)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = GoldPrimary)
                        Text(
                            text = busyMessage,
                            style = MaterialTheme.typography.labelMedium,
                            color = TextPrimary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    TextButton(onClick = { cancelRequested = true }) {
                        Text("Arrêter", color = StatusRed, style = MaterialTheme.typography.labelSmall)
                    }
                }
                if (busyFraction > 0f) {
                    LinearProgressIndicator(
                        progress = { busyFraction.coerceIn(0f, 1f) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(4.dp)
                            .clip(RoundedCornerShape(100.dp)),
                        color = GoldPrimary,
                        trackColor = ObsidianSurface,
                    )
                }
            }
        }

        if (!feedbackMessage.isNullOrBlank()) {
            Text(
                text = feedbackMessage.orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = if (feedbackError) StatusRed else StatusGreen,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }

        when (subTab) {
            StoriesSubTab.LIBRARY -> {
                if (stories.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(20.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(20.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(20.dp))
                                .padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.AutoStories,
                                contentDescription = null,
                                tint = GoldPrimary,
                                modifier = Modifier.size(34.dp),
                            )
                            Text(
                                text = "Aucune histoire enregistrée",
                                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                            )
                            Text(
                                text = "Créez une histoire illustrée de 5 à 100 scènes (français, arabe ou anglais), exportez-la en archive ZIP ou composez un livre PDF prêt à imprimer.",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary,
                            )
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(GoldPrimary)
                                    .clickable { showCreatorSheet = true }
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(16.dp))
                                Text(
                                    text = "Nouvelle histoire",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = OnGold,
                                )
                            }
                        }
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(stories, key = { it.id }) { story ->
                            val chapters = remember(story.chaptersJson) { decodeChapters(story.chaptersJson) }
                            StoryLibraryCard(
                                story = story,
                                chapterCount = chapters.size,
                                onOpen = { activeStoryId = story.id },
                                onOpenInPublisher = {
                                    pendingPublisherStoryId = story.id
                                    subTab = StoriesSubTab.PUBLISHER
                                },
                                onExportZip = {
                                    scope.launch {
                                        isBusy = true
                                        busyFraction = 0f
                                        busyMessage = "Préparation de l'archive ZIP…"
                                        val res = StoryZipExporter.createShareableZipAndShare(context, story, chapters) { done, tot ->
                                            busyFraction = done.toFloat() / tot.coerceAtLeast(1)
                                            busyMessage = "Empaquetage ZIP ($done/$tot)…"
                                        }
                                        isBusy = false
                                        busyFraction = 0f
                                        feedbackError = res.isFailure
                                        feedbackMessage = res.fold(
                                            onSuccess = { "Archive ZIP prête : $it" },
                                            onFailure = { it.message ?: "Échec de l'export ZIP." },
                                        )
                                    }
                                },
                                onDelete = {
                                    scope.launch {
                                        studioRepository.deleteStory(
                                            story = story,
                                            chapterImagePaths = chapters.mapNotNull { it.imagePath },
                                        )
                                    }
                                },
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

            StoriesSubTab.HIGGSFIELD -> {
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

    if (showCreatorSheet) {
        StoryCreatorSheet(
            imageOptions = imageOptions,
            onDismiss = { showCreatorSheet = false },
            onCreate = { topic, genre, language, sceneCount, visualStyle, selectedEngine, generateImages ->
                showCreatorSheet = false
                isBusy = true
                cancelRequested = false
                busyFraction = 0.02f
                busyMessage = "Écriture de l'histoire ($sceneCount scènes)…"
                feedbackMessage = null
                scope.launch {
                    val appCtx = context.applicationContext as? YFactoryApp
                    val enrichedTopic = appCtx?.batch4Repository?.applySkillsToStoryPrompt(topic) ?: topic
                    val res = storyGenerator.generateStory(
                        topic = enrichedTopic,
                        genre = genre,
                        language = language,
                        sceneCount = sceneCount,
                        settings = settings,
                        visualStyleLabel = visualStyle.label,
                        onProgress = { completed, total, msg ->
                            busyMessage = msg
                            busyFraction = (completed.toFloat() / total.coerceAtLeast(1)) * (if (generateImages) 0.5f else 1f)
                        },
                        isCancelled = { cancelRequested },
                    )
                    res.onSuccess { generated ->
                        var coverPath: String? = null
                        val updatedChapters = generated.chapters.toMutableList()

                        if (generateImages && !cancelRequested) {
                            busyMessage = "Illustration de la couverture…"
                            val enrichedCover = appCtx?.batch4Repository?.applySkillsToStoryPrompt(generated.coverPrompt) ?: generated.coverPrompt
                            imageClient.generateImageWithOption(
                                option = selectedEngine,
                                prompt = enrichedCover,
                                aspectRatio = ImageAspectRatio.TALL,
                                style = visualStyle,
                                settings = settings,
                                configuredProviders = configuredProviders,
                                targetDir = LocalImageStorage.STORIES_DIR,
                            ).onSuccess { coverPath = it.filePath }

                            for (idx in updatedChapters.indices) {
                                if (cancelRequested) break
                                val ch = updatedChapters[idx]
                                busyMessage = "Illustration scène ${idx + 1}/${updatedChapters.size}…"
                                busyFraction = 0.5f + ((idx + 1).toFloat() / updatedChapters.size.coerceAtLeast(1)) * 0.5f
                                val artPrompt = ch.imagePrompt.ifBlank { "${generated.title}: ${ch.title}" }
                                val enrichedArt = appCtx?.batch4Repository?.applySkillsToStoryPrompt(artPrompt) ?: artPrompt
                                imageClient.generateImageWithOption(
                                    option = selectedEngine,
                                    prompt = enrichedArt,
                                    aspectRatio = ImageAspectRatio.LANDSCAPE,
                                    style = visualStyle,
                                    settings = settings,
                                    configuredProviders = configuredProviders,
                                    targetDir = LocalImageStorage.STORIES_DIR,
                                ).onSuccess { img ->
                                    updatedChapters[idx] = ch.copy(imagePath = img.filePath)
                                }
                            }
                        }

                        val now = System.currentTimeMillis()
                        val entity = StoryEntity(
                            id = UUID.randomUUID().toString(),
                            title = generated.title,
                            topic = topic,
                            genre = genre.label,
                            language = language.id,
                            chaptersJson = storiesJson.encodeToString(updatedChapters),
                            coverImagePath = coverPath,
                            createdAt = now,
                            updatedAt = now,
                            targetSceneCount = sceneCount,
                            visualStyle = visualStyle.id,
                        )
                        studioRepository.upsertStory(entity)
                        activeStoryId = entity.id
                        feedbackError = false
                        feedbackMessage = if (cancelRequested) {
                            "Histoire sauvegardée (${updatedChapters.size} scènes avant arrêt)."
                        } else {
                            "Histoire créée (${updatedChapters.size} scènes) !"
                        }
                    }.onFailure { err ->
                        feedbackError = true
                        feedbackMessage = err.message ?: "Échec de création."
                    }
                    isBusy = false
                    cancelRequested = false
                    busyFraction = 0f
                    busyMessage = ""
                }
            },
        )
    }
}

@Composable
private fun StoryLibraryCard(
    story: StoryEntity,
    chapterCount: Int,
    onOpen: () -> Unit,
    onOpenInPublisher: () -> Unit,
    onExportZip: () -> Unit,
    onDelete: () -> Unit,
) {
    val dateLabel = remember(story.createdAt) {
        SimpleDateFormat("dd MMM yyyy", Locale.getDefault()).format(Date(story.createdAt))
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
            .clickable { onOpen() }
            .padding(10.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        LocalBitmapThumbnail(
            filePath = story.coverImagePath,
            contentDescription = story.title,
            modifier = Modifier
                .size(width = 62.dp, height = 82.dp)
                .clip(RoundedCornerShape(10.dp)),
            maxDim = 320,
        )
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = story.title,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(GoldContainer)
                        .padding(horizontal = 8.dp, vertical = 2.dp),
                ) {
                    Text(
                        text = story.genre,
                        style = MaterialTheme.typography.labelSmall,
                        color = GoldPrimary,
                    )
                }
                Text(
                    text = "$chapterCount scènes",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextSecondary,
                )
            }
            Text(text = dateLabel, style = MaterialTheme.typography.labelSmall, color = TextTertiary)
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            IconButton(onClick = onOpenInPublisher, modifier = Modifier.size(32.dp)) {
                Icon(Icons.Rounded.PictureAsPdf, "Publier en PDF", tint = GoldPrimary, modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = onExportZip, modifier = Modifier.size(32.dp)) {
                Icon(Icons.Rounded.FolderZip, "Exporter ZIP", tint = TextSecondary, modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = onDelete, modifier = Modifier.size(32.dp)) {
                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(17.dp))
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StoryCreatorSheet(
    imageOptions: List<ImageModelOption>,
    onDismiss: () -> Unit,
    onCreate: (String, StoryGenre, StoryLanguage, Int, ImageStylePreset, ImageModelOption, Boolean) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var topic by remember { mutableStateOf("") }
    var genre by remember { mutableStateOf(StoryGenre.CONTE) }
    var language by remember { mutableStateOf(StoryLanguage.FR) }
    var sceneCount by remember { mutableIntStateOf(5) }
    var visualStyle by remember { mutableStateOf(ImageStylePreset.ILLUSTRATION) }
    var selectedEngine by remember { mutableStateOf(imageOptions.firstOrNull() ?: ImageGenerationClient.AUTO_OPTION) }
    var showEngineMenu by remember { mutableStateOf(false) }
    var generateImages by remember { mutableStateOf(true) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = ObsidianSurface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Nouvelle histoire illustrée",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
            )

            OutlinedTextField(
                value = topic,
                onValueChange = { topic = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Titre ou idée d'histoire") },
                minLines = 2,
                maxLines = 4,
                shape = RoundedCornerShape(12.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = GoldPrimary,
                    unfocusedBorderColor = ObsidianBorder,
                    focusedContainerColor = ObsidianCard,
                    unfocusedContainerColor = ObsidianCard,
                    cursorColor = GoldPrimary,
                ),
            )

            Text("Genre", style = MaterialTheme.typography.labelMedium, color = TextSecondary)
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StoryGenre.entries.forEach { g ->
                    StoryPill(g.label, genre == g) { genre = g }
                }
            }

            Text("Langue", style = MaterialTheme.typography.labelMedium, color = TextSecondary)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StoryLanguage.entries.forEach { l ->
                    StoryPill(l.label, language == l) { language = l }
                }
            }

            // 5 to 100 scenes with presets + fine slider & stepper
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Nombre de scènes", style = MaterialTheme.typography.labelMedium, color = TextSecondary)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    IconButton(
                        onClick = { if (sceneCount > 5) sceneCount -= 1 },
                        modifier = Modifier.size(30.dp).clip(CircleShape).background(ObsidianCard),
                    ) {
                        Icon(Icons.Rounded.Remove, "Moins", tint = TextPrimary, modifier = Modifier.size(16.dp))
                    }
                    Text(
                        text = "$sceneCount",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                        color = GoldPrimary,
                    )
                    IconButton(
                        onClick = { if (sceneCount < 100) sceneCount += 1 },
                        modifier = Modifier.size(30.dp).clip(CircleShape).background(ObsidianCard),
                    ) {
                        Icon(Icons.Rounded.Add, "Plus", tint = TextPrimary, modifier = Modifier.size(16.dp))
                    }
                }
            }
            Slider(
                value = sceneCount.toFloat(),
                onValueChange = { sceneCount = it.toInt().coerceIn(5, 100) },
                valueRange = 5f..100f,
                colors = SliderDefaults.colors(thumbColor = GoldPrimary, activeTrackColor = GoldPrimary),
            )
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                listOf(5, 10, 20, 50, 100).forEach { preset ->
                    StoryPill("$preset scènes", sceneCount == preset) { sceneCount = preset }
                }
            }

            Text("Style visuel", style = MaterialTheme.typography.labelMedium, color = TextSecondary)
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                ImageStylePreset.entries.forEach { st ->
                    StoryPill(st.label, visualStyle == st) { visualStyle = st }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(ObsidianCard)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Générer les illustrations", style = MaterialTheme.typography.bodyMedium, color = TextPrimary)
                    Text(
                        text = if (selectedEngine.isFree) {
                            "Moteur : ${selectedEngine.label}"
                        } else {
                            "Couverture + scène par scène via ${selectedEngine.label}"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = TextTertiary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Switch(
                    checked = generateImages,
                    onCheckedChange = { generateImages = it },
                    colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
                )
            }

            if (generateImages) {
                Box(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(40.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable { showEngineMenu = true }
                            .padding(horizontal = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(selectedEngine.label, style = MaterialTheme.typography.labelSmall, color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("Changer", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                    }
                    DropdownMenu(
                        expanded = showEngineMenu,
                        onDismissRequest = { showEngineMenu = false },
                        containerColor = ObsidianRaised,
                    ) {
                        imageOptions.forEach { opt ->
                            DropdownMenuItem(
                                text = { Text(opt.label, color = if (opt.id == selectedEngine.id) GoldPrimary else TextPrimary, style = MaterialTheme.typography.bodySmall) },
                                onClick = {
                                    selectedEngine = opt
                                    showEngineMenu = false
                                },
                            )
                        }
                    }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (topic.isBlank()) GoldPrimary.copy(alpha = 0.5f) else GoldPrimary)
                    .clickable(enabled = topic.isNotBlank()) {
                        onCreate(topic.trim(), genre, language, sceneCount, visualStyle, selectedEngine, generateImages)
                    },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                Icon(Icons.Rounded.AutoAwesome, null, tint = OnGold, modifier = Modifier.size(17.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Créer ($sceneCount scènes)",
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                    color = OnGold,
                )
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
private fun StoryReaderScreen(
    story: StoryEntity,
    settings: AppSettings,
    configuredProviders: Set<String>,
    imageOptions: List<ImageModelOption>,
    studioRepository: StudioRepository,
    storyGenerator: StoryGenerator,
    imageClient: ImageGenerationClient,
    onBack: () -> Unit,
    onOpenInPublisher: () -> Unit,
    onSendToHiggsfield: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val lang = StoryLanguage.fromId(story.language)
    val layoutDir = if (lang.isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr
    var chapters by remember(story.chaptersJson) { mutableStateOf(decodeChapters(story.chaptersJson)) }
    var editingChapter by remember { mutableStateOf<StoryChapter?>(null) }
    var zoomedImagePath by remember { mutableStateOf<String?>(null) }
    var busyChapterIndex by remember { mutableStateOf<Int?>(null) }
    var isZipping by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var openMenuIndex by remember { mutableStateOf<Int?>(null) }

    val saveZipLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/zip"),
    ) { uri ->
        if (uri != null) {
            scope.launch {
                isZipping = true
                statusText = "Export de l'archive ZIP…"
                val res = StoryZipExporter.exportToUri(context, story, chapters, uri) { done, tot ->
                    statusText = "Empaquetage ZIP ($done/$tot)…"
                }
                isZipping = false
                statusText = res.fold(
                    onSuccess = { "Archive enregistrée : $it" },
                    onFailure = { it.message ?: "Échec de l'export ZIP." },
                )
            }
        }
    }

    fun persistChapters(next: List<StoryChapter>) {
        val reindexed = next.mapIndexed { idx, ch -> ch.copy(index = idx + 1, sceneOrder = idx + 1) }
        chapters = reindexed
        scope.launch {
            studioRepository.upsertStory(
                story.copy(
                    chaptersJson = storiesJson.encodeToString(reindexed),
                    updatedAt = System.currentTimeMillis(),
                ),
            )
        }
    }

    fun copyToClipboard(label: String, value: String, toastMsg: String) {
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        cm?.setPrimaryClip(ClipData.newPlainText(label, value))
        statusText = toastMsg
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
                .background(ObsidianSurface)
                .padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Retour", tint = TextPrimary)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = story.title,
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = "${chapters.size} scènes · ${story.genre}",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                )
            }
            IconButton(
                enabled = !isZipping,
                onClick = { saveZipLauncher.launch(StoryZipExporter.safeZipFilename(story.title)) },
            ) {
                Icon(Icons.Rounded.FolderZip, "Télécharger en ZIP", tint = TextPrimary)
            }
            IconButton(onClick = onOpenInPublisher) {
                Icon(Icons.Rounded.PictureAsPdf, "Ouvrir dans PDF Book", tint = GoldPrimary)
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Export action strip
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            ReaderActionChip(Icons.Rounded.FolderZip, "Télécharger ZIP") {
                saveZipLauncher.launch(StoryZipExporter.safeZipFilename(story.title))
            }
            ReaderActionChip(Icons.Rounded.Share, "Partager ZIP") {
                scope.launch {
                    isZipping = true
                    statusText = "Préparation du partage ZIP…"
                    StoryZipExporter.createShareableZipAndShare(context, story, chapters)
                    isZipping = false
                }
            }
            ReaderActionChip(Icons.Rounded.PictureAsPdf, "Éditer en livre PDF") {
                onOpenInPublisher()
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        if (!statusText.isNullOrBlank()) {
            Text(
                text = statusText.orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = GoldPrimary,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
            )
        }

        CompositionLocalProvider(LocalLayoutDirection provides layoutDir) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                if (!story.coverImagePath.isNullOrBlank()) {
                    item(key = "cover") {
                        LocalBitmapThumbnail(
                            filePath = story.coverImagePath,
                            contentDescription = story.title,
                            contentScale = ContentScale.Crop,
                            maxDim = 1024,
                            modifier = Modifier
                                .fillMaxWidth()
                                .aspectRatio(3f / 4f)
                                .clip(RoundedCornerShape(16.dp))
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                                .clickable { zoomedImagePath = story.coverImagePath },
                        )
                    }
                }

                items(chapters, key = { "ch_${it.index}_${it.effectiveOrder}" }) { ch ->
                    val isThisBusy = busyChapterIndex == ch.index
                    var showNeg by remember(ch.index) { mutableStateOf(false) }
                    val sceneNum = String.format(Locale.US, "#%03d", ch.effectiveOrder)

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        // Top scene badge + title + overflow menu
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(GoldContainer)
                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                            ) {
                                Text(sceneNum, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold), color = GoldPrimary)
                            }
                            Text(
                                text = ch.title,
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                                modifier = Modifier.weight(1f),
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (isThisBusy) {
                                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = GoldPrimary)
                            }
                            Box {
                                IconButton(onClick = { openMenuIndex = ch.index }, modifier = Modifier.size(30.dp)) {
                                    Icon(Icons.Rounded.MoreVert, "Menu scène", tint = TextSecondary, modifier = Modifier.size(18.dp))
                                }
                                DropdownMenu(
                                    expanded = openMenuIndex == ch.index,
                                    onDismissRequest = { openMenuIndex = null },
                                    containerColor = ObsidianRaised,
                                ) {
                                    DropdownMenuItem(
                                        text = { Text("Modifier la scène", color = TextPrimary) },
                                        leadingIcon = { Icon(Icons.Rounded.Edit, null, tint = GoldPrimary) },
                                        onClick = {
                                            openMenuIndex = null
                                            editingChapter = ch
                                        },
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Télécharger l'image", color = TextPrimary) },
                                        leadingIcon = { Icon(Icons.Rounded.Download, null, tint = GoldPrimary) },
                                        enabled = !ch.imagePath.isNullOrBlank(),
                                        onClick = {
                                            openMenuIndex = null
                                            val path = ch.imagePath ?: return@DropdownMenuItem
                                            scope.launch {
                                                val res = LocalImageStorage.saveToGallery(context, path, "yfactory_scene_${ch.effectiveOrder}")
                                                statusText = res.getOrElse { it.message ?: "Erreur sauvegarde." }
                                            }
                                        },
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Partager", color = TextPrimary) },
                                        leadingIcon = { Icon(Icons.Rounded.Share, null, tint = TextSecondary) },
                                        onClick = {
                                            openMenuIndex = null
                                            val path = ch.imagePath
                                            if (!path.isNullOrBlank()) {
                                                LocalImageStorage.shareImage(context, path, "${ch.title}\n\n${ch.text}")
                                            } else {
                                                val send = Intent(Intent.ACTION_SEND).apply {
                                                    type = "text/plain"
                                                    putExtra(Intent.EXTRA_TEXT, "${ch.title}\n\n${ch.text}")
                                                }
                                                context.startActivity(Intent.createChooser(send, "Partager la scène"))
                                            }
                                        },
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Envoyer à Higgsfield", color = TextPrimary) },
                                        leadingIcon = { Icon(Icons.Rounded.MovieFilter, null, tint = GoldPrimary) },
                                        onClick = {
                                            openMenuIndex = null
                                            onSendToHiggsfield(ch.motionPrompt.ifBlank { ch.imagePrompt.ifBlank { ch.title } })
                                        },
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Supprimer la scène", color = StatusRed) },
                                        leadingIcon = { Icon(Icons.Rounded.DeleteOutline, null, tint = StatusRed) },
                                        onClick = {
                                            openMenuIndex = null
                                            LocalImageStorage.deleteFileSafely(ch.imagePath)
                                            persistChapters(chapters.filterNot { it.index == ch.index })
                                            statusText = "Scène supprimée."
                                        },
                                    )
                                }
                            }
                        }

                        // Illustration thumbnail + generate/regenerate button
                        if (!ch.imagePath.isNullOrBlank()) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .aspectRatio(16f / 9f)
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable { zoomedImagePath = ch.imagePath },
                            ) {
                                LocalBitmapThumbnail(
                                    filePath = ch.imagePath,
                                    contentDescription = ch.title,
                                    contentScale = ContentScale.Crop,
                                    maxDim = 900,
                                    modifier = Modifier.fillMaxSize(),
                                )
                            }
                        }

                        // Narration text
                        Text(
                            text = ch.text,
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextPrimary,
                        )

                        // Motion Prompt box (always crisp & copy-ready for Higgsfield)
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianSurface)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Text("Prompt de mouvement", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)
                            Text(
                                text = ch.motionPrompt.ifBlank { withMotionSuffix("Slow cinematic push-in on the scene.") },
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary,
                            )
                        }

                        // Collapsible Negative Prompt box
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianSurface)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .clickable { showNeg = !showNeg }
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Texte négatif", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = TextSecondary)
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
                                )
                            }
                        }

                        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

                        // Complete per-scene action row
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            ReaderActionChip(Icons.Rounded.ContentCopy, "Copier la narration") {
                                copyToClipboard("Narration", ch.text, "Narration copiée.")
                            }
                            ReaderActionChip(Icons.Rounded.MovieFilter, "Copier le mouvement") {
                                val mp = ch.motionPrompt.ifBlank { withMotionSuffix("Slow cinematic push-in.") }
                                copyToClipboard("Motion Prompt", mp, "Prompt de mouvement copié.")
                            }
                            ReaderActionChip(Icons.Rounded.Refresh, "Régénérer le texte") {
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
                                        persistChapters(chapters.map {
                                            if (it.index == ch.index) updated.copy(imagePath = ch.imagePath) else it
                                        })
                                        statusText = "Scène ${ch.effectiveOrder} régénérée."
                                    }.onFailure {
                                        statusText = it.message ?: "Échec de régénération."
                                    }
                                    busyChapterIndex = null
                                }
                            }
                            ReaderActionChip(
                                icon = Icons.Rounded.AutoAwesome,
                                label = if (ch.imagePath.isNullOrBlank()) "Générer l'image" else "Régénérer l'image",
                            ) {
                                val opt = imageOptions.firstOrNull() ?: ImageGenerationClient.AUTO_OPTION
                                busyChapterIndex = ch.index
                                scope.launch {
                                    val style = ImageStylePreset.entries.firstOrNull { it.id == story.visualStyle }
                                        ?: ImageStylePreset.ILLUSTRATION
                                    val prompt = ch.imagePrompt.ifBlank { "${story.title}: ${ch.title}" }
                                    val res = imageClient.generateImageWithOption(
                                        option = opt,
                                        prompt = prompt,
                                        aspectRatio = ImageAspectRatio.LANDSCAPE,
                                        style = style,
                                        settings = settings,
                                        configuredProviders = configuredProviders,
                                        targetDir = LocalImageStorage.STORIES_DIR,
                                    )
                                    res.onSuccess { img ->
                                        persistChapters(chapters.map {
                                            if (it.index == ch.index) it.copy(imagePath = img.filePath) else it
                                        })
                                        statusText = "Illustration mise à jour."
                                    }.onFailure { statusText = it.message }
                                    busyChapterIndex = null
                                }
                            }
                        }
                    }
                }
            }
        }
    }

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

    editingChapter?.let { target ->
        var titleDraft by remember(target) { mutableStateOf(target.title) }
        var textDraft by remember(target) { mutableStateOf(target.text) }
        var negDraft by remember(target) { mutableStateOf(target.negativePrompt) }
        var motionDraft by remember(target) { mutableStateOf(target.motionPrompt) }
        AlertDialog(
            onDismissRequest = { editingChapter = null },
            containerColor = ObsidianRaised,
            title = { Text("Modifier scène ${target.effectiveOrder}", color = TextPrimary) },
            text = {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(value = titleDraft, onValueChange = { titleDraft = it }, label = { Text("Titre") }, singleLine = true)
                    OutlinedTextField(value = textDraft, onValueChange = { textDraft = it }, label = { Text("Narration") }, modifier = Modifier.heightIn(min = 90.dp, max = 200.dp))
                    OutlinedTextField(value = motionDraft, onValueChange = { motionDraft = it }, label = { Text("Prompt de mouvement") }, minLines = 2, maxLines = 4)
                    OutlinedTextField(value = negDraft, onValueChange = { negDraft = it }, label = { Text("Texte négatif") }, minLines = 2, maxLines = 3)
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    persistChapters(chapters.map {
                        if (it.index == target.index) {
                            it.copy(
                                title = titleDraft.trim(),
                                text = textDraft.trim(),
                                motionPrompt = withMotionSuffix(motionDraft),
                                negativePrompt = negDraft.trim().ifBlank { DEFAULT_NEGATIVE_PROMPT },
                            )
                        } else it
                    })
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
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "hf_intro") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(ObsidianCard)
                    .border(1.dp, GoldPrimary.copy(alpha = 0.28f), RoundedCornerShape(16.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Rounded.MovieFilter, null, tint = GoldPrimary, modifier = Modifier.size(20.dp))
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
                    .clip(RoundedCornerShape(16.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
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
                    shape = RoundedCornerShape(12.dp),
                )
                OutlinedTextField(
                    value = workspaceUrl,
                    onValueChange = { workspaceUrl = it },
                    label = { Text("URL HTTPS Higgsfield") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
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
                    .clip(RoundedCornerShape(16.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Préparer un prompt de mouvement", style = MaterialTheme.typography.labelLarge, color = TextPrimary)
                OutlinedTextField(
                    value = scenePrompt,
                    onValueChange = { scenePrompt = it },
                    placeholder = { Text("Collez ou choisissez une scène ci-dessous…") },
                    minLines = 2,
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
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

        if (stories.isNotEmpty()) {
            item(key = "hf_scenes_hdr") {
                Text("Scènes de vos histoires", style = MaterialTheme.typography.labelLarge, color = TextSecondary)
            }
            stories.take(10).forEach { story ->
                val chs = decodeChapters(story.chaptersJson)
                items(chs.take(5), key = { "hf_${story.id}_${it.index}" }) { ch ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                            .clickable {
                                scenePrompt = ch.motionPrompt.ifBlank { ch.imagePrompt.ifBlank { ch.title } }
                                copiedNotice = "Scène chargée : ${story.title} · #${ch.effectiveOrder}"
                            }
                            .padding(10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "${story.title} · Scène ${ch.effectiveOrder}",
                                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = ch.motionPrompt.ifBlank { ch.imagePrompt },
                                style = MaterialTheme.typography.labelSmall,
                                color = TextTertiary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        IconButton(
                            onClick = {
                                val text = listOf(ch.motionPrompt.ifBlank { ch.imagePrompt }, selectedPreset.directive)
                                    .filter { it.isNotBlank() }.joinToString(" ")
                                val send = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, text)
                                }
                                context.startActivity(Intent.createChooser(send, "Partager vers Higgsfield"))
                            },
                            modifier = Modifier.size(34.dp),
                        ) {
                            Icon(Icons.Rounded.Share, "Partager", tint = TextSecondary, modifier = Modifier.size(16.dp))
                        }
                    }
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
            .background(if (selected) GoldContainer else ObsidianCard)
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

@Composable
private fun ReaderActionChip(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(100.dp))
            .background(ObsidianSurface)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
            .clickable { onClick() }
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(icon, contentDescription = null, tint = GoldPrimary, modifier = Modifier.size(14.dp))
        Text(text = label, style = MaterialTheme.typography.labelSmall, color = TextPrimary, maxLines = 1)
    }
}
