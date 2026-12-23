package app.yfactory.nativeapp.ui.workspaces

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.MovieFilter
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.LocalImageStorage
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.StoryEntity
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.model.HiggsfieldCameraPreset
import app.yfactory.nativeapp.data.model.StoryChapter
import app.yfactory.nativeapp.data.model.StoryGenre
import app.yfactory.nativeapp.data.model.StoryLanguage
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.ImageAspectRatio
import app.yfactory.nativeapp.data.remote.ImageGenerationClient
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
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

private enum class StoriesSubTab(val label: String) {
    LIBRARY("Bibliothèque"),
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
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val stories by studioRepository.observeStories().collectAsState(initial = emptyList())
    val storyGenerator = remember(providerRouter) { StoryGenerator(providerRouter) }

    var subTab by remember { mutableStateOf(StoriesSubTab.LIBRARY) }
    var activeStoryId by remember { mutableStateOf<String?>(null) }
    var showCreatorSheet by remember { mutableStateOf(false) }
    var higgsfieldSeedPrompt by remember { mutableStateOf("") }
    var isBusy by remember { mutableStateOf(false) }
    var busyMessage by remember { mutableStateOf("") }
    var feedbackMessage by remember { mutableStateOf<String?>(null) }
    var feedbackError by remember { mutableStateOf(false) }

    val activeStory = remember(stories, activeStoryId) {
        stories.firstOrNull { it.id == activeStoryId }
    }

    if (activeStory != null) {
        StoryReaderScreen(
            story = activeStory,
            settings = settings,
            configuredProviders = configuredProviders,
            studioRepository = studioRepository,
            storyGenerator = storyGenerator,
            imageClient = imageClient,
            onBack = { activeStoryId = null },
            onSendToHiggsfield = { prompt ->
                higgsfieldSeedPrompt = prompt
                activeStoryId = null
                subTab = StoriesSubTab.HIGGSFIELD
            },
            onOpenApiKeys = onOpenApiKeys,
        )
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        // Header + Sub-tabs
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column {
                    Text(
                        text = "Mes histoires",
                        style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                    Text(
                        text = "Livres PDF illustrés · Connecteur Higgsfield",
                        style = MaterialTheme.typography.labelSmall,
                        color = TextTertiary,
                    )
                }
                if (subTab == StoriesSubTab.LIBRARY) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(GoldPrimary)
                            .clickable(enabled = !isBusy) { showCreatorSheet = true }
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(16.dp))
                        Text(
                            text = "Nouvelle",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = OnGold,
                        )
                    }
                }
            }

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
                            .background(if (selected) GoldContainer else ObsidianBg)
                            .clickable { subTab = tab }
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
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        if (isBusy) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(GoldContainer)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = GoldPrimary)
                Text(
                    text = busyMessage,
                    style = MaterialTheme.typography.labelMedium,
                    color = TextPrimary,
                )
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
                                text = "Créez une histoire illustrée (Arabe RTL, Français ou Anglais) et exportez-la en livre PDF prêt à imprimer.",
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
                                onExportPdf = {
                                    scope.launch {
                                        StoryBookPdfExporter.exportStoryBookPdf(context, story, chapters)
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

            StoriesSubTab.HIGGSFIELD -> {
                HiggsfieldConnectorPane(
                    settings = settings,
                    stories = stories,
                    initialPrompt = higgsfieldSeedPrompt,
                    onSaveLink = { label, url ->
                        scope.launch {
                            preferencesManager.setHiggsfieldLink(label, url)
                            feedbackError = false
                            feedbackMessage = "Lien Higgsfield enregistré localement."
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
            hasImageProvider = imageClient.availableImageModels(settings, configuredProviders).isNotEmpty(),
            onDismiss = { showCreatorSheet = false },
            onCreate = { topic, genre, language, count, generateImages ->
                showCreatorSheet = false
                isBusy = true
                busyMessage = "Écriture de l'histoire en $count chapitres…"
                feedbackMessage = null
                scope.launch {
                    val appCtx = context.applicationContext as? app.yfactory.nativeapp.YFactoryApp
                    val enrichedTopic = appCtx?.batch4Repository?.applySkillsToStoryPrompt(topic) ?: topic
                    val res = storyGenerator.generateStory(enrichedTopic, genre, language, count, settings)
                    res.onSuccess { generated ->
                        var coverPath: String? = null
                        val updatedChapters = generated.chapters.toMutableList()
                        val imgOpt = if (generateImages) {
                            imageClient.availableImageModels(settings, configuredProviders).firstOrNull()
                        } else null

                        if (imgOpt != null) {
                            busyMessage = "Illustration de la couverture…"
                            val enrichedCover = appCtx?.batch4Repository?.applySkillsToStoryPrompt(generated.coverPrompt) ?: generated.coverPrompt
                            imageClient.generateImage(
                                provider = imgOpt.provider,
                                modelId = imgOpt.modelId,
                                prompt = enrichedCover,
                                aspectRatio = ImageAspectRatio.TALL,
                                style = ImageStylePreset.ILLUSTRATION,
                                settings = settings,
                                targetDir = LocalImageStorage.STORIES_DIR,
                            ).onSuccess { coverPath = it.filePath }

                            updatedChapters.forEachIndexed { idx, ch ->
                                busyMessage = "Illustration chapitre ${idx + 1}/${updatedChapters.size}…"
                                val artPrompt = ch.imagePrompt.ifBlank { "${generated.title}: ${ch.title}" }
                                val enrichedArt = appCtx?.batch4Repository?.applySkillsToStoryPrompt(artPrompt) ?: artPrompt
                                imageClient.generateImage(
                                    provider = imgOpt.provider,
                                    modelId = imgOpt.modelId,
                                    prompt = enrichedArt,
                                    aspectRatio = ImageAspectRatio.LANDSCAPE,
                                    style = ImageStylePreset.ILLUSTRATION,
                                    settings = settings,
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
                        )
                        studioRepository.upsertStory(entity)
                        activeStoryId = entity.id
                        feedbackError = false
                        feedbackMessage = "Histoire créée !"
                    }.onFailure { err ->
                        feedbackError = true
                        feedbackMessage = err.message ?: "Échec de génération."
                    }
                    isBusy = false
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
    onExportPdf: () -> Unit,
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
                .size(width = 64.dp, height = 84.dp)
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
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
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
                    text = "$chapterCount chap. · $dateLabel",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                )
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            IconButton(onClick = onExportPdf, modifier = Modifier.size(34.dp)) {
                Icon(Icons.Rounded.PictureAsPdf, "Exporter PDF", tint = GoldPrimary, modifier = Modifier.size(19.dp))
            }
            IconButton(onClick = onDelete, modifier = Modifier.size(34.dp)) {
                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(18.dp))
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StoryCreatorSheet(
    hasImageProvider: Boolean,
    onDismiss: () -> Unit,
    onCreate: (String, StoryGenre, StoryLanguage, Int, Boolean) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var topic by remember { mutableStateOf("") }
    var genre by remember { mutableStateOf(StoryGenre.CONTE) }
    var language by remember { mutableStateOf(StoryLanguage.FR) }
    var chapterCount by remember { mutableIntStateOf(3) }
    var generateImages by remember { mutableStateOf(hasImageProvider) }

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
                label = { Text("Sujet ou idée d'histoire") },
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

            Text("Chapitres", style = MaterialTheme.typography.labelMedium, color = TextSecondary)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(3, 5, 8).forEach { count ->
                    StoryPill("$count chapitres", chapterCount == count) { chapterCount = count }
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
                        text = if (hasImageProvider) {
                            "Couverture + scène par chapitre via votre clé image"
                        } else {
                            "Aucune clé image configurée (texte uniquement)"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = TextTertiary,
                    )
                }
                Switch(
                    checked = generateImages && hasImageProvider,
                    enabled = hasImageProvider,
                    onCheckedChange = { generateImages = it },
                    colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
                )
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (topic.isBlank()) GoldPrimary.copy(alpha = 0.5f) else GoldPrimary)
                    .clickable(enabled = topic.isNotBlank()) {
                        onCreate(topic.trim(), genre, language, chapterCount, generateImages && hasImageProvider)
                    },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                Icon(Icons.Rounded.AutoAwesome, null, tint = OnGold, modifier = Modifier.size(17.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Créer l'histoire",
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
    studioRepository: StudioRepository,
    storyGenerator: StoryGenerator,
    imageClient: ImageGenerationClient,
    onBack: () -> Unit,
    onSendToHiggsfield: (String) -> Unit,
    onOpenApiKeys: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val lang = StoryLanguage.fromId(story.language)
    val layoutDir = if (lang.isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr
    var chapters by remember(story.chaptersJson) { mutableStateOf(decodeChapters(story.chaptersJson)) }
    var editingChapter by remember { mutableStateOf<StoryChapter?>(null) }
    var busyChapterIndex by remember { mutableStateOf<Int?>(null) }
    var statusText by remember { mutableStateOf<String?>(null) }

    fun persistChapters(next: List<StoryChapter>) {
        chapters = next
        scope.launch {
            studioRepository.upsertStory(
                story.copy(
                    chaptersJson = storiesJson.encodeToString(next),
                    updatedAt = System.currentTimeMillis(),
                ),
            )
        }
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
                .padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Retour", tint = TextPrimary)
            }
            Text(
                text = story.title,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            IconButton(onClick = {
                scope.launch {
                    statusText = "Préparation du livre PDF…"
                    StoryBookPdfExporter.exportStoryBookPdf(context, story, chapters)
                }
            }) {
                Icon(Icons.Rounded.PictureAsPdf, "Exporter en livre PDF", tint = GoldPrimary)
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
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp)),
                        )
                    }
                }

                items(chapters, key = { "ch_${it.index}" }) { ch ->
                    val isThisBusy = busyChapterIndex == ch.index
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = "${ch.index}. ${ch.title}",
                                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = GoldPrimary,
                                modifier = Modifier.weight(1f),
                            )
                            if (isThisBusy) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(16.dp),
                                    strokeWidth = 2.dp,
                                    color = GoldPrimary,
                                )
                            }
                        }

                        if (!ch.imagePath.isNullOrBlank()) {
                            LocalBitmapThumbnail(
                                filePath = ch.imagePath,
                                contentDescription = ch.title,
                                contentScale = ContentScale.Crop,
                                maxDim = 900,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .aspectRatio(16f / 9f)
                                    .clip(RoundedCornerShape(12.dp)),
                            )
                        }

                        Text(
                            text = ch.text,
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextPrimary,
                        )

                        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            ReaderActionChip(Icons.Rounded.Edit, "Éditer") { editingChapter = ch }
                            ReaderActionChip(Icons.Rounded.Refresh, "Réécrire") {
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
                                        statusText = "Chapitre ${ch.index} régénéré."
                                    }.onFailure {
                                        statusText = it.message ?: "Échec de régénération."
                                    }
                                    busyChapterIndex = null
                                }
                            }
                            ReaderActionChip(Icons.Rounded.AutoAwesome, "Illustrer") {
                                val opt = imageClient.availableImageModels(settings, configuredProviders).firstOrNull()
                                if (opt == null) {
                                    onOpenApiKeys()
                                } else {
                                    busyChapterIndex = ch.index
                                    scope.launch {
                                        val prompt = ch.imagePrompt.ifBlank { "${story.title}: ${ch.title}" }
                                        val res = imageClient.generateImage(
                                            provider = opt.provider,
                                            modelId = opt.modelId,
                                            prompt = prompt,
                                            aspectRatio = ImageAspectRatio.LANDSCAPE,
                                            style = ImageStylePreset.ILLUSTRATION,
                                            settings = settings,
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
                            ReaderActionChip(Icons.Rounded.MovieFilter, "Higgsfield") {
                                val motion = ch.motionPrompt.ifBlank { ch.imagePrompt.ifBlank { ch.title } }
                                onSendToHiggsfield(motion)
                            }
                        }
                    }
                }
            }
        }
    }

    editingChapter?.let { target ->
        var titleDraft by remember(target) { mutableStateOf(target.title) }
        var textDraft by remember(target) { mutableStateOf(target.text) }
        AlertDialog(
            onDismissRequest = { editingChapter = null },
            containerColor = ObsidianRaised,
            title = { Text("Modifier chapitre ${target.index}", color = TextPrimary) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = titleDraft,
                        onValueChange = { titleDraft = it },
                        label = { Text("Titre") },
                        singleLine = true,
                    )
                    OutlinedTextField(
                        value = textDraft,
                        onValueChange = { textDraft = it },
                        label = { Text("Texte") },
                        modifier = Modifier.heightIn(min = 120.dp, max = 280.dp),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    persistChapters(chapters.map {
                        if (it.index == target.index) it.copy(title = titleDraft.trim(), text = textDraft.trim()) else it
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
                    text = "Liez votre propre espace Higgsfield pour animer vos scènes directement sur votre compte. Aucun traitement vidéo ne passe par les serveurs YFactory.",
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
                Text("Préparer un prompt de scène", style = MaterialTheme.typography.labelLarge, color = TextPrimary)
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
            stories.take(8).forEach { story ->
                val chs = decodeChapters(story.chaptersJson)
                items(chs.take(3), key = { "hf_${story.id}_${it.index}" }) { ch ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                            .clickable {
                                scenePrompt = ch.motionPrompt.ifBlank { ch.imagePrompt.ifBlank { ch.title } }
                                copiedNotice = "Scène chargée : ${story.title} · Ch.${ch.index}"
                            }
                            .padding(10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "${story.title} · Ch.${ch.index}",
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
    icon: androidx.compose.ui.graphics.vector.ImageVector,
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
        Text(text = label, style = MaterialTheme.typography.labelSmall, color = TextPrimary)
    }
}
