package app.yfactory.nativeapp.ui.workspaces

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.Book
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.MenuBook
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.Warning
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
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.LocalImageStorage
import app.yfactory.nativeapp.data.local.PublishedBookEntity
import app.yfactory.nativeapp.data.local.StoryEntity
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.model.BookChapterData
import app.yfactory.nativeapp.data.model.BookLicenseType
import app.yfactory.nativeapp.data.model.BookPageSize
import app.yfactory.nativeapp.data.model.BookTemplate
import app.yfactory.nativeapp.data.model.StoryChapter
import app.yfactory.nativeapp.data.model.StoryLanguage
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
import app.yfactory.nativeapp.theme.StatusAmber
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.Calendar
import java.util.UUID

private enum class PublisherTab(val label: String) {
    PREVIEW("Aperçu"),
    EDITION("Édition"),
    TEMPLATES("Modèles (10)"),
    CHAPTERS("Chapitres"),
    SAVED("Mes livres"),
}

private val bookJson = Json { ignoreUnknownKeys = true; isLenient = true }

private fun decodeBookChapters(raw: String): List<BookChapterData> =
    runCatching { bookJson.decodeFromString<List<BookChapterData>>(raw) }.getOrDefault(emptyList())

private fun parseColorSafe(hex: String, fallback: Color = Color(0xFF1A1A20)): Color =
    runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(fallback)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PdfBookPublisherPane(
    stories: List<StoryEntity>,
    pendingImportStoryId: String?,
    onPendingImportConsumed: () -> Unit,
    settings: AppSettings,
    configuredProviders: Set<String>,
    studioRepository: StudioRepository,
    storyGenerator: StoryGenerator,
    imageClient: ImageGenerationClient,
    decodeStoryChapters: (String) -> List<StoryChapter>,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val savedBooks by studioRepository.observePublishedBooks().collectAsState(initial = emptyList())
    val currentYear = remember { Calendar.getInstance().get(Calendar.YEAR) }

    var pubTab by remember { mutableStateOf(PublisherTab.PREVIEW) }
    var editingBookId by remember { mutableStateOf<String?>(null) }
    var sourceStoryId by remember { mutableStateOf<String?>(null) }

    // Front Cover
    var title by remember { mutableStateOf("Mon livre illustré") }
    var subtitle by remember { mutableStateOf("") }
    var authorName by remember { mutableStateOf(settings.userDisplayName.ifBlank { "Auteur YFactory" }) }
    var language by remember { mutableStateOf(StoryLanguage.FR) }
    var coverImagePath by remember { mutableStateOf<String?>(null) }

    // Editorial
    var template by remember { mutableStateOf(BookTemplate.MINIMALIST_GOLD) }
    var pageSize by remember { mutableStateOf(BookPageSize.A4) }
    var prefaceTitle by remember { mutableStateOf("Préface") }
    var prefaceText by remember { mutableStateOf("") }

    // Back Cover & Copyright
    var backCoverTitle by remember { mutableStateOf("À propos du livre") }
    var backCoverSynopsis by remember { mutableStateOf("") }
    var authorBio by remember { mutableStateOf("") }
    var editionIsbn by remember { mutableStateOf("") }
    var publisherName by remember { mutableStateOf("YFactory Editions") }
    var copyrightYear by remember { mutableIntStateOf(currentYear) }
    var licenseType by remember { mutableStateOf(BookLicenseType.ALL_RIGHTS_RESERVED) }
    var copyrightNotice by remember { mutableStateOf("© $currentYear ${settings.userDisplayName.ifBlank { "Auteur" }}. Tous droits réservés.") }

    var chapters by remember {
        mutableStateOf(
            listOf(
                BookChapterData(index = 1, title = "Chapitre 1", body = ""),
            ),
        )
    }

    var showStoryPicker by remember { mutableStateOf(false) }
    var showLicenseMenu by remember { mutableStateOf(false) }
    var isComposing by remember { mutableStateOf(false) }
    var isGeneratingCover by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var statusError by remember { mutableStateOf(false) }

    fun importStory(story: StoryEntity) {
        val scenes = decodeStoryChapters(story.chaptersJson)
        editingBookId = null
        sourceStoryId = story.id
        title = story.title
        subtitle = story.genre
        language = StoryLanguage.fromId(story.language)
        coverImagePath = story.coverImagePath ?: scenes.firstOrNull { !it.imagePath.isNullOrBlank() }?.imagePath
        backCoverSynopsis = story.topic
        chapters = scenes.mapIndexed { idx, ch ->
            BookChapterData(
                index = idx + 1,
                title = ch.title,
                body = ch.text,
                imagePath = ch.imagePath,
                layout = if (idx == 0) "chapter_opener" else "image_top_text_bottom",
            )
        }.ifEmpty { listOf(BookChapterData(1, "Chapitre 1", "")) }
        statusError = false
        statusText = "Histoire « ${story.title} » importée (${chapters.size} chapitres)."
    }

    fun loadSavedBook(book: PublishedBookEntity) {
        editingBookId = book.id
        sourceStoryId = book.sourceStoryId
        title = book.title
        subtitle = book.subtitle
        authorName = book.authorName
        language = StoryLanguage.fromId(book.language)
        template = BookTemplate.fromId(book.templateId)
        pageSize = BookPageSize.fromId(book.pageSize)
        coverImagePath = book.coverImagePath
        prefaceTitle = book.prefaceTitle
        prefaceText = book.prefaceText
        backCoverTitle = book.backCoverTitle
        backCoverSynopsis = book.backCoverSynopsis
        authorBio = book.authorBio
        editionIsbn = book.editionIsbn
        publisherName = book.publisherName
        copyrightYear = book.copyrightYear
        licenseType = BookLicenseType.fromId(book.licenseType)
        copyrightNotice = book.copyrightNotice
        chapters = decodeBookChapters(book.chaptersJson).ifEmpty { listOf(BookChapterData(1, "Chapitre 1", "")) }
        pubTab = PublisherTab.EDITION
        statusError = false
        statusText = "Livre chargé depuis votre espace."
    }

    LaunchedEffect(pendingImportStoryId, stories) {
        if (!pendingImportStoryId.isNullOrBlank()) {
            stories.firstOrNull { it.id == pendingImportStoryId }?.let { importStory(it) }
            onPendingImportConsumed()
        }
    }

    val coverPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            scope.launch {
                LocalImageStorage.copyUriToLocalImage(context, uri, LocalImageStorage.STORIES_DIR, "book_cover")
                    .onSuccess { path ->
                        coverImagePath = path
                        statusError = false
                        statusText = "Couverture importée."
                    }
                    .onFailure {
                        statusError = true
                        statusText = it.message ?: "Erreur d'import de la couverture."
                    }
            }
        }
    }

    fun buildCurrentEntity(markSynced: Boolean = true, exportedAt: Long? = null): PublishedBookEntity {
        val now = System.currentTimeMillis()
        val id = editingBookId ?: UUID.randomUUID().toString().also { editingBookId = it }
        return PublishedBookEntity(
            id = id,
            sourceStoryId = sourceStoryId,
            title = title.trim().ifBlank { "Livre sans titre" },
            subtitle = subtitle.trim(),
            authorName = authorName.trim(),
            language = language.id,
            templateId = template.id,
            pageSize = pageSize.id,
            fontFamily = "default",
            coverImagePath = coverImagePath,
            prefaceTitle = prefaceTitle.trim(),
            prefaceText = prefaceText.trim(),
            backCoverTitle = backCoverTitle.trim(),
            backCoverSynopsis = backCoverSynopsis.trim(),
            authorBio = authorBio.trim(),
            editionIsbn = editionIsbn.trim(),
            publisherName = publisherName.trim().ifBlank { "YFactory Editions" },
            copyrightYear = copyrightYear,
            copyrightNotice = copyrightNotice.trim(),
            licenseType = licenseType.id,
            chaptersJson = bookJson.encodeToString(chapters),
            accountSyncStatus = if (markSynced) "synced" else "local",
            lastExportedAt = exportedAt,
            createdAt = now,
            updatedAt = now,
        )
    }

    // Global Auto-Save: persists PDF Book Publisher edits on debounce, ON_PAUSE, ON_STOP, and exit
    val bookEditSignature = remember(
        editingBookId, title, subtitle, authorName, language, template, pageSize,
        coverImagePath, prefaceTitle, prefaceText, backCoverTitle, backCoverSynopsis,
        authorBio, editionIsbn, publisherName, copyrightYear, licenseType, copyrightNotice, chapters,
    ) {
        listOf(
            title, subtitle, authorName, language.id, template.id, pageSize.id,
            coverImagePath.orEmpty(), prefaceTitle, prefaceText, backCoverTitle, backCoverSynopsis,
            authorBio, editionIsbn, publisherName, copyrightYear.toString(), licenseType.id,
            copyrightNotice, chapters.hashCode().toString(),
        ).joinToString("|")
    }
    var lastSavedBookSig by remember(editingBookId) { mutableStateOf(bookEditSignature) }
    val hasSubstantiveBookContent = editingBookId != null ||
        title.trim() != "Mon livre illustré" ||
        prefaceText.isNotBlank() ||
        backCoverSynopsis.isNotBlank() ||
        chapters.any { it.body.isNotBlank() || !it.imagePath.isNullOrBlank() }
    app.yfactory.nativeapp.ui.components.AutoSaveEffect(
        value = bookEditSignature,
        savedValue = lastSavedBookSig,
        debounceMs = 900L,
        enabled = hasSubstantiveBookContent,
    ) { sig ->
        lastSavedBookSig = sig
        scope.launch {
            runCatching { studioRepository.upsertPublishedBook(buildCurrentEntity(markSynced = false)) }
        }
    }

    Column(modifier = Modifier.fillMaxSize().background(ObsidianBg)) {
        // Publisher sub-tabs
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            PublisherTab.entries.forEach { tab ->
                val selected = pubTab == tab
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(if (selected) GoldContainer else ObsidianCard)
                        .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                        .clickable { pubTab = tab }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Text(
                        text = if (tab == PublisherTab.SAVED && savedBooks.isNotEmpty()) "${tab.label} (${savedBooks.size})" else tab.label,
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                        ),
                        color = if (selected) GoldPrimary else TextSecondary,
                    )
                }
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Sticky Quick Actions Bar: Importer | IA | Save | Direct PDF
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            PublisherMiniAction(
                icon = Icons.Rounded.AutoStories,
                label = "Importer",
                highlighted = false,
                enabled = !isComposing,
                modifier = Modifier.weight(1f),
            ) { showStoryPicker = true }

            PublisherMiniAction(
                icon = Icons.Rounded.AutoAwesome,
                label = if (isComposing) "…" else "IA",
                highlighted = false,
                enabled = !isComposing && chapters.isNotEmpty(),
                modifier = Modifier.weight(1f),
            ) {
                isComposing = true
                statusText = null
                scope.launch {
                    val src = chapters.map {
                        StoryChapter(index = it.index, title = it.title, text = it.body, imagePath = it.imagePath)
                    }
                    val res = storyGenerator.composeFullBookWithAi(
                        bookTitle = title,
                        authorName = authorName,
                        language = language,
                        toneLabel = template.label,
                        sourceChapters = src,
                        settings = settings,
                    )
                    res.onSuccess { composed ->
                        title = composed.title
                        subtitle = composed.subtitle
                        prefaceTitle = composed.prefaceTitle
                        prefaceText = composed.prefaceText
                        backCoverTitle = composed.backCoverTitle
                        backCoverSynopsis = composed.backCoverSynopsis
                        authorBio = composed.authorBio
                        chapters = composed.chapters
                        statusError = false
                        statusText = "Livre composé avec l'IA (${chapters.size} chapitres enrichis)."
                    }.onFailure { err ->
                        statusError = true
                        statusText = err.message ?: "Échec de la composition."
                    }
                    isComposing = false
                }
            }

            PublisherMiniAction(
                icon = Icons.Rounded.Save,
                label = "Sauver",
                highlighted = false,
                enabled = !isComposing,
                modifier = Modifier.weight(1f),
            ) {
                scope.launch {
                    val entity = buildCurrentEntity(markSynced = true)
                    studioRepository.upsertPublishedBook(entity)
                    statusError = false
                    statusText = "Livre enregistré dans votre espace."
                }
            }

            PublisherMiniAction(
                icon = Icons.Rounded.PictureAsPdf,
                label = "PDF",
                highlighted = true,
                enabled = !isComposing,
                modifier = Modifier.weight(1f),
            ) {
                scope.launch {
                    val entity = buildCurrentEntity(markSynced = true, exportedAt = System.currentTimeMillis())
                    studioRepository.upsertPublishedBook(entity)
                    StoryBookPdfExporter.exportPublishedBookPdf(context, entity, chapters)
                    statusError = false
                    statusText = "Export PDF prêt (modèle : ${template.label})."
                }
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        if (!statusText.isNullOrBlank()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(if (statusError) StatusRed.copy(alpha = 0.1f) else GoldContainer)
                    .padding(horizontal = 14.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (isComposing || isGeneratingCover) {
                    CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp, color = GoldPrimary)
                }
                Text(
                    text = statusText.orEmpty(),
                    style = MaterialTheme.typography.labelSmall,
                    color = if (statusError) StatusRed else TextPrimary,
                )
            }
        }

        when (pubTab) {
            PublisherTab.PREVIEW -> {
                LiveBookPreviewTab(
                    title = title,
                    subtitle = subtitle,
                    authorName = authorName,
                    publisherName = publisherName,
                    language = language,
                    template = template,
                    pageSize = pageSize,
                    coverImagePath = coverImagePath,
                    prefaceTitle = prefaceTitle,
                    prefaceText = prefaceText,
                    backCoverTitle = backCoverTitle,
                    backCoverSynopsis = backCoverSynopsis,
                    authorBio = authorBio,
                    editionIsbn = editionIsbn,
                    copyrightNotice = copyrightNotice,
                    chapters = chapters,
                    onJumpToEdition = { pubTab = PublisherTab.EDITION },
                    onJumpToTemplates = { pubTab = PublisherTab.TEMPLATES },
                )
            }

            PublisherTab.EDITION -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    // Front cover preview & inputs
                    item(key = "front_cover") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text("Couverture avant", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)

                            // Mini live cover preview
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(140.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(
                                        Brush.linearGradient(
                                            listOf(
                                                parseColorSafe(template.coverBgHex),
                                                parseColorSafe(template.coverBgEndHex),
                                            ),
                                        ),
                                    )
                                    .border(1.dp, parseColorSafe(template.accentHex), RoundedCornerShape(12.dp)),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxSize().padding(14.dp),
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    if (!coverImagePath.isNullOrBlank()) {
                                        LocalBitmapThumbnail(
                                            filePath = coverImagePath,
                                            contentDescription = "Couverture",
                                            contentScale = ContentScale.Crop,
                                            maxDim = 320,
                                            modifier = Modifier
                                                .size(width = 76.dp, height = 108.dp)
                                                .clip(RoundedCornerShape(8.dp))
                                                .border(1.dp, parseColorSafe(template.accentHex), RoundedCornerShape(8.dp)),
                                        )
                                    }
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(
                                            text = publisherName.ifBlank { "YFactory Editions" }.uppercase(),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = parseColorSafe(template.accentHex),
                                        )
                                        Text(
                                            text = title.ifBlank { "Titre du livre" },
                                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                                            color = parseColorSafe(template.coverTextHex),
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        if (subtitle.isNotBlank()) {
                                            Text(
                                                text = subtitle,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = parseColorSafe(template.coverTextHex).copy(alpha = 0.8f),
                                                maxLines = 1,
                                            )
                                        }
                                        Text(
                                            text = authorName.ifBlank { "Auteur" },
                                            style = MaterialTheme.typography.labelSmall,
                                            color = parseColorSafe(template.accentHex),
                                        )
                                    }
                                }
                            }

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(38.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(ObsidianSurface)
                                        .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                        .clickable {
                                            coverPickerLauncher.launch(
                                                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                                            )
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                        Icon(Icons.Rounded.Image, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                                        Text("Choisir photo", style = MaterialTheme.typography.labelSmall, color = TextPrimary)
                                    }
                                }
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(38.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(GoldContainer)
                                        .border(1.dp, GoldPrimary.copy(alpha = 0.4f), RoundedCornerShape(10.dp))
                                        .clickable(enabled = !isGeneratingCover && title.isNotBlank()) {
                                            isGeneratingCover = true
                                            statusText = "Création de la couverture…"
                                            scope.launch {
                                                val opt = imageClient.availableImageModels(settings, configuredProviders, true).first()
                                                imageClient.generateImageWithOption(
                                                    option = opt,
                                                    prompt = "Illustrated editorial book cover art for \"$title\" ${subtitle}, ${template.label} aesthetic, no text, no watermark",
                                                    aspectRatio = ImageAspectRatio.TALL,
                                                    style = ImageStylePreset.ILLUSTRATION,
                                                    settings = settings,
                                                    configuredProviders = configuredProviders,
                                                    targetDir = LocalImageStorage.STORIES_DIR,
                                                ).onSuccess { img ->
                                                    coverImagePath = img.filePath
                                                    statusError = false
                                                    statusText = "Couverture générée !"
                                                }.onFailure {
                                                    statusError = true
                                                    statusText = it.message ?: "Échec création couverture."
                                                }
                                                isGeneratingCover = false
                                            }
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                        Icon(Icons.Rounded.AutoAwesome, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
                                        Text(if (isGeneratingCover) "Création…" else "Générer (IA)", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                                    }
                                }
                            }

                            OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Titre du livre") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(value = subtitle, onValueChange = { subtitle = it }, label = { Text("Sous-titre") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(value = authorName, onValueChange = { authorName = it }, label = { Text("Nom de l'auteur") }, singleLine = true, modifier = Modifier.fillMaxWidth())

                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                StoryLanguage.entries.forEach { l ->
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(100.dp))
                                            .background(if (language == l) GoldContainer else ObsidianSurface)
                                            .border(1.dp, if (language == l) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                                            .clickable { language = l }
                                            .padding(horizontal = 12.dp, vertical = 6.dp),
                                    ) {
                                        Text(l.label, style = MaterialTheme.typography.labelSmall, color = if (language == l) GoldPrimary else TextSecondary)
                                    }
                                }
                            }

                            Text("Format de page", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                            Row(
                                modifier = Modifier.horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                BookPageSize.entries.forEach { ps ->
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(100.dp))
                                            .background(if (pageSize == ps) GoldContainer else ObsidianSurface)
                                            .border(1.dp, if (pageSize == ps) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                                            .clickable { pageSize = ps }
                                            .padding(horizontal = 10.dp, vertical = 5.dp),
                                    ) {
                                        Text(ps.label, style = MaterialTheme.typography.labelSmall, color = if (pageSize == ps) GoldPrimary else TextSecondary)
                                    }
                                }
                            }
                        }
                    }

                    // Preface
                    item(key = "preface") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text("Préface / Introduction", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)
                            OutlinedTextField(value = prefaceTitle, onValueChange = { prefaceTitle = it }, label = { Text("Titre de la préface") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(value = prefaceText, onValueChange = { prefaceText = it }, label = { Text("Texte d'introduction") }, minLines = 2, maxLines = 6, modifier = Modifier.fillMaxWidth())
                        }
                    }

                    // Back Cover
                    item(key = "back_cover") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text("Quatrième de couverture", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)
                            OutlinedTextField(value = backCoverTitle, onValueChange = { backCoverTitle = it }, label = { Text("Titre") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(value = backCoverSynopsis, onValueChange = { backCoverSynopsis = it }, label = { Text("Synopsis / Présentation") }, minLines = 2, maxLines = 5, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(value = authorBio, onValueChange = { authorBio = it }, label = { Text("Biographie de l'auteur") }, minLines = 2, maxLines = 4, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(value = editionIsbn, onValueChange = { editionIsbn = it }, label = { Text("Édition / ISBN (optionnel)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        }
                    }

                    // Copyright & License
                    item(key = "copyright") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text("Droits d'auteur & Licence", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)
                            OutlinedTextField(value = publisherName, onValueChange = { publisherName = it }, label = { Text("Maison d'édition / Empreinte") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                            OutlinedTextField(value = copyrightNotice, onValueChange = { copyrightNotice = it }, label = { Text("Mention de copyright") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                            Box(modifier = Modifier.fillMaxWidth()) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(44.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(ObsidianSurface)
                                        .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                        .clickable { showLicenseMenu = true }
                                        .padding(horizontal = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text("Licence : ${licenseType.label}", style = MaterialTheme.typography.bodySmall, color = TextPrimary)
                                    Text("Changer", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                                }
                                DropdownMenu(
                                    expanded = showLicenseMenu,
                                    onDismissRequest = { showLicenseMenu = false },
                                    shape = app.yfactory.nativeapp.theme.YFShapes.Menu,
                                    containerColor = app.yfactory.nativeapp.theme.MenuSurface,
                                    border = androidx.compose.foundation.BorderStroke(0.5.dp, ObsidianBorder),
                                ) {
                                    BookLicenseType.entries.forEach { lic ->
                                        DropdownMenuItem(
                                            text = { Text(lic.label, color = if (lic == licenseType) GoldPrimary else TextPrimary) },
                                            onClick = {
                                                licenseType = lic
                                                showLicenseMenu = false
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            PublisherTab.TEMPLATES -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(BookTemplate.entries, key = { it.id }) { tpl ->
                        val selected = tpl == template
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(ObsidianCard)
                                .border(if (selected) 2.dp else 1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(14.dp))
                                .clickable {
                                    template = tpl
                                    statusError = false
                                    statusText = "Modèle sélectionné : ${tpl.label}"
                                }
                                .padding(12.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            // Mini swatch preview matching template colors
                            Box(
                                modifier = Modifier
                                    .size(width = 48.dp, height = 64.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(
                                        Brush.linearGradient(
                                            listOf(parseColorSafe(tpl.coverBgHex), parseColorSafe(tpl.coverBgEndHex)),
                                        ),
                                    )
                                    .border(1.dp, parseColorSafe(tpl.accentHex), RoundedCornerShape(8.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(width = 26.dp, height = 2.dp)
                                        .background(parseColorSafe(tpl.accentHex)),
                                )
                            }
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(tpl.label, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                                Text(tpl.subtitle, style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                                Text(
                                    text = if (tpl.twoColumn) "Mise en page 2 colonnes" else "Pleine largeur éditoriale",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = GoldPrimary,
                                )
                            }
                            if (selected) {
                                Icon(Icons.Rounded.CheckCircle, "Sélectionné", tint = GoldPrimary, modifier = Modifier.size(22.dp))
                            }
                        }
                    }
                }
            }

            PublisherTab.CHAPTERS -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(chapters, key = { "bch_${it.index}" }) { ch ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Chapitre ${ch.index}", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)
                                if (chapters.size > 1) {
                                    var confirmDeleteChapter by remember(ch.index) { mutableStateOf(false) }
                                    IconButton(
                                        onClick = { confirmDeleteChapter = true },
                                        modifier = Modifier.size(28.dp),
                                    ) {
                                        Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(17.dp))
                                    }
                                    if (confirmDeleteChapter) {
                                        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                            title = "Supprimer le chapitre ${ch.index} ?",
                                            message = "Le contenu de ce chapitre sera retiré du livre en cours.",
                                            onDismiss = { confirmDeleteChapter = false },
                                            onConfirm = {
                                                confirmDeleteChapter = false
                                                chapters = chapters.filterNot { it.index == ch.index }
                                                    .mapIndexed { idx, item -> item.copy(index = idx + 1) }
                                            },
                                        )
                                    }
                                }
                            }
                            if (!ch.imagePath.isNullOrBlank()) {
                                LocalBitmapThumbnail(
                                    filePath = ch.imagePath,
                                    contentDescription = ch.title,
                                    contentScale = ContentScale.Crop,
                                    maxDim = 600,
                                    modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(10.dp)),
                                )
                            }
                            OutlinedTextField(
                                value = ch.title,
                                onValueChange = { next ->
                                    chapters = chapters.map { if (it.index == ch.index) it.copy(title = next) else it }
                                },
                                label = { Text("Titre du chapitre") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = ch.quote,
                                onValueChange = { next ->
                                    chapters = chapters.map { if (it.index == ch.index) it.copy(quote = next) else it }
                                },
                                label = { Text("Citation mise en avant (optionnel)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = ch.body,
                                onValueChange = { next ->
                                    chapters = chapters.map { if (it.index == ch.index) it.copy(body = next) else it }
                                },
                                label = { Text("Texte") },
                                minLines = 3,
                                maxLines = 8,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                    item(key = "add_ch") {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(44.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(GoldContainer)
                                .border(1.dp, GoldPrimary.copy(alpha = 0.4f), RoundedCornerShape(12.dp))
                                .clickable {
                                    val nextIdx = (chapters.maxOfOrNull { it.index } ?: 0) + 1
                                    chapters = chapters + BookChapterData(index = nextIdx, title = "Chapitre $nextIdx", body = "")
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("+ Ajouter un chapitre", color = GoldPrimary, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }

            PublisherTab.SAVED -> {
                if (savedBooks.isEmpty()) {
                    Box(modifier = Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Rounded.Book, null, tint = GoldPrimary.copy(alpha = 0.7f), modifier = Modifier.size(32.dp))
                            Text("Aucun livre enregistré", style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                            Text("Cliquez sur « Sauver » pour conserver vos éditions ici.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                        }
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(savedBooks, key = { it.id }) { saved ->
                            val chs = remember(saved.chaptersJson) { decodeBookChapters(saved.chaptersJson) }
                            val tpl = BookTemplate.fromId(saved.templateId)
                            var confirmDeleteBook by remember(saved.id) { mutableStateOf(false) }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(ObsidianCard)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                                    .clickable { loadSavedBook(saved) }
                                    .padding(10.dp),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                LocalBitmapThumbnail(
                                    filePath = saved.coverImagePath,
                                    contentDescription = saved.title,
                                    modifier = Modifier.size(width = 52.dp, height = 70.dp).clip(RoundedCornerShape(8.dp)),
                                    maxDim = 260,
                                )
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(saved.title, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text("${tpl.label} · ${chs.size} chap.", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                                    Text(
                                        text = if (saved.accountSyncStatus == "synced") "Enregistré dans mon espace" else "Brouillon local",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (saved.accountSyncStatus == "synced") StatusGreen else TextTertiary,
                                    )
                                }
                                Row {
                                    IconButton(
                                        onClick = {
                                            scope.launch {
                                                StoryBookPdfExporter.exportPublishedBookPdf(context, saved, chs)
                                            }
                                        },
                                        modifier = Modifier.size(34.dp),
                                    ) {
                                        Icon(Icons.Rounded.PictureAsPdf, "Exporter PDF", tint = GoldPrimary, modifier = Modifier.size(19.dp))
                                    }
                                    IconButton(
                                        onClick = { confirmDeleteBook = true },
                                        modifier = Modifier.size(34.dp),
                                    ) {
                                        Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                            if (confirmDeleteBook) {
                                app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                    title = "Supprimer « ${saved.title} » ?",
                                    message = "Ce livre enregistré sera définitivement supprimé.",
                                    onDismiss = { confirmDeleteBook = false },
                                    onConfirm = {
                                        confirmDeleteBook = false
                                        scope.launch { studioRepository.deletePublishedBook(saved.id) }
                                    },
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showStoryPicker) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
        ModalBottomSheet(
            onDismissRequest = { showStoryPicker = false },
            sheetState = sheetState,
            shape = app.yfactory.nativeapp.theme.YFShapes.Sheet,
            containerColor = app.yfactory.nativeapp.theme.SheetSurface,
            scrimColor = app.yfactory.nativeapp.theme.ScrimColor,
            dragHandle = { app.yfactory.nativeapp.ui.components.YFactoryDragHandle() },
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Importer une histoire", style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                if (stories.isEmpty()) {
                    Text("Créez d'abord une histoire dans l'onglet « Mes histoires ».", style = MaterialTheme.typography.bodySmall, color = TextSecondary, modifier = Modifier.padding(vertical = 16.dp))
                } else {
                    stories.forEach { st ->
                        val count = decodeStoryChapters(st.chaptersJson).size
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                                .clickable {
                                    importStory(st)
                                    showStoryPicker = false
                                }
                                .padding(12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(st.title, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium), color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("${st.genre} · $count scènes", style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                            }
                            Text("Choisir", style = MaterialTheme.typography.labelMedium, color = GoldPrimary)
                        }
                    }
                }
                Spacer(modifier = Modifier.height(16.dp))
            }
        }
    }
}

@Composable
private fun PublisherMiniAction(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    highlighted: Boolean,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier = modifier
            .height(36.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (highlighted) GoldPrimary else ObsidianCard)
            .border(1.dp, if (highlighted) GoldPrimary else ObsidianBorder, RoundedCornerShape(10.dp))
            .clickable(enabled = enabled) { onClick() }
            .padding(horizontal = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = label, tint = if (highlighted) OnGold else GoldPrimary, modifier = Modifier.size(14.dp))
        Spacer(modifier = Modifier.width(4.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
            color = if (highlighted) OnGold else TextPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

private enum class BookPreviewMode(val label: String) {
    SINGLE("Page"),
    SPREAD("Double"),
}

private sealed class BookPreviewPage(val thumbLabel: String) {
    data object FrontCover : BookPreviewPage("Couv.")
    data class Preface(val heading: String, val body: String) : BookPreviewPage("Préf.")
    data class Chapter(val chapter: BookChapterData, val pageNumber: Int) : BookPreviewPage("Ch.${chapter.index}")
    data object BackCover : BookPreviewPage("4e")
}

private data class BookQaCheck(
    val label: String,
    val passed: Boolean,
    val hint: String,
)

@Composable
private fun LiveBookPreviewTab(
    title: String,
    subtitle: String,
    authorName: String,
    publisherName: String,
    language: StoryLanguage,
    template: BookTemplate,
    pageSize: BookPageSize,
    coverImagePath: String?,
    prefaceTitle: String,
    prefaceText: String,
    backCoverTitle: String,
    backCoverSynopsis: String,
    authorBio: String,
    editionIsbn: String,
    copyrightNotice: String,
    chapters: List<BookChapterData>,
    onJumpToEdition: () -> Unit,
    onJumpToTemplates: () -> Unit,
) {
    val isBookRtl = language == StoryLanguage.AR
    val pages = remember(title, prefaceTitle, prefaceText, chapters) {
        buildList {
            add(BookPreviewPage.FrontCover)
            if (prefaceText.isNotBlank()) {
                add(BookPreviewPage.Preface(prefaceTitle.ifBlank { "Préface" }, prefaceText))
            }
            var pageNum = if (prefaceText.isNotBlank()) 3 else 2
            chapters.forEach { ch ->
                add(BookPreviewPage.Chapter(ch, pageNum))
                pageNum += 1
            }
            add(BookPreviewPage.BackCover)
        }
    }

    var previewMode by remember { mutableStateOf(BookPreviewMode.SINGLE) }
    var currentIndex by remember { mutableIntStateOf(0) }
    var showQaPanel by remember { mutableStateOf(false) }

    val safeIndex = currentIndex.coerceIn(0, (pages.size - 1).coerceAtLeast(0))
    if (safeIndex != currentIndex) currentIndex = safeIndex

    // Pre-export editorial QA checks (mirrors bookQualityEngine.ts)
    val qaChecks = remember(title, authorName, coverImagePath, chapters, copyrightNotice) {
        val nonEmptyChapters = chapters.count { it.body.trim().length >= 20 }
        listOf(
            BookQaCheck("Titre & auteur renseignés", title.isNotBlank() && authorName.isNotBlank(), "Ajoutez titre et auteur dans Édition."),
            BookQaCheck("Couverture illustrée", !coverImagePath.isNullOrBlank(), "Générez ou importez une couverture dans Édition."),
            BookQaCheck("Chapitres rédigés ($nonEmptyChapters/${chapters.size})", chapters.isNotEmpty() && nonEmptyChapters == chapters.size, "Complétez ou composez vos chapitres avec l'IA."),
            BookQaCheck("Mentions légales / copyright", copyrightNotice.isNotBlank(), "Renseignez les droits d'auteur dans Édition."),
        )
    }
    val qaScore = remember(qaChecks) {
        if (qaChecks.isEmpty()) 100 else (qaChecks.count { it.passed } * 100) / qaChecks.size
    }
    val qaReady = qaScore >= 75

    val pageRatio = when (pageSize) {
        BookPageSize.SQUARE_8X8 -> 0.92f
        BookPageSize.TRADE_6X9 -> 0.67f
        else -> 0.707f
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // Toolbar: Single Page | Book Spread + QA Score Badge
        item(key = "preview_toolbar") {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    BookPreviewMode.entries.forEach { mode ->
                        val selected = previewMode == mode
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (selected) GoldContainer else Color.Transparent)
                                .clickable { previewMode = mode }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                imageVector = if (mode == BookPreviewMode.SINGLE) Icons.Rounded.Book else Icons.Rounded.MenuBook,
                                contentDescription = null,
                                tint = if (selected) GoldPrimary else TextTertiary,
                                modifier = Modifier.size(13.dp),
                            )
                            Text(
                                text = mode.label,
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                ),
                                color = if (selected) GoldPrimary else TextSecondary,
                                maxLines = 1,
                            )
                        }
                    }
                }

                // Pre-export QA Badge
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(if (qaReady) StatusGreen.copy(alpha = 0.16f) else StatusAmber.copy(alpha = 0.16f))
                        .border(
                            1.dp,
                            if (qaReady) StatusGreen.copy(alpha = 0.45f) else StatusAmber.copy(alpha = 0.45f),
                            RoundedCornerShape(100.dp),
                        )
                        .clickable { showQaPanel = !showQaPanel }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(
                        imageVector = if (qaReady) Icons.Rounded.Verified else Icons.Rounded.Warning,
                        contentDescription = "Contrôle qualité",
                        tint = if (qaReady) StatusGreen else StatusAmber,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = "QA $qaScore%",
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                        color = if (qaReady) StatusGreen else StatusAmber,
                        maxLines = 1,
                    )
                }
            }
        }

        // Expandable Pre-export QA checklist
        item(key = "qa_checklist") {
            AnimatedVisibility(visible = showQaPanel) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Contrôle qualité pré-export",
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                            color = TextPrimary,
                        )
                        Text(
                            text = "${template.label} · ${pageSize.label}",
                            style = MaterialTheme.typography.labelSmall,
                            color = GoldPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.clickable { onJumpToTemplates() },
                        )
                    }
                    qaChecks.forEach { check ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                imageVector = if (check.passed) Icons.Rounded.CheckCircle else Icons.Rounded.Warning,
                                contentDescription = null,
                                tint = if (check.passed) StatusGreen else StatusAmber,
                                modifier = Modifier.size(15.dp),
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(check.label, style = MaterialTheme.typography.labelMedium, color = TextPrimary)
                                if (!check.passed) {
                                    Text(check.hint, style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                                }
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            text = "Modifier couverture & infos →",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = GoldPrimary,
                            modifier = Modifier.clickable { onJumpToEdition() },
                        )
                    }
                }
            }
        }

        // Interactive Live Page Canvas (Single Page OR Facing Book Spread)
        item(key = "live_canvas") {
            CompositionLocalProvider(
                LocalLayoutDirection provides if (isBookRtl) LayoutDirection.Rtl else LayoutDirection.Ltr,
            ) {
                if (previewMode == BookPreviewMode.SINGLE) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(ObsidianSurface)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        BookPageCanvas(
                            page = pages[safeIndex],
                            title = title,
                            subtitle = subtitle,
                            authorName = authorName,
                            publisherName = publisherName,
                            template = template,
                            coverImagePath = coverImagePath,
                            backCoverTitle = backCoverTitle,
                            backCoverSynopsis = backCoverSynopsis,
                            authorBio = authorBio,
                            editionIsbn = editionIsbn,
                            copyrightNotice = copyrightNotice,
                            isRtl = isBookRtl,
                            compact = false,
                            modifier = Modifier
                                .fillMaxWidth(0.92f)
                                .aspectRatio(pageRatio),
                        )
                    }
                } else {
                    val leftIdx = safeIndex
                    val rightIdx = (safeIndex + 1).takeIf { it < pages.size }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(ObsidianSurface)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                            .padding(8.dp),
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        BookPageCanvas(
                            page = pages[leftIdx],
                            title = title,
                            subtitle = subtitle,
                            authorName = authorName,
                            publisherName = publisherName,
                            template = template,
                            coverImagePath = coverImagePath,
                            backCoverTitle = backCoverTitle,
                            backCoverSynopsis = backCoverSynopsis,
                            authorBio = authorBio,
                            editionIsbn = editionIsbn,
                            copyrightNotice = copyrightNotice,
                            isRtl = isBookRtl,
                            compact = true,
                            modifier = Modifier
                                .weight(1f)
                                .aspectRatio(pageRatio),
                        )
                        if (rightIdx != null) {
                            BookPageCanvas(
                                page = pages[rightIdx],
                                title = title,
                                subtitle = subtitle,
                                authorName = authorName,
                                publisherName = publisherName,
                                template = template,
                                coverImagePath = coverImagePath,
                                backCoverTitle = backCoverTitle,
                                backCoverSynopsis = backCoverSynopsis,
                                authorBio = authorBio,
                                editionIsbn = editionIsbn,
                                copyrightNotice = copyrightNotice,
                                isRtl = isBookRtl,
                                compact = true,
                                modifier = Modifier
                                    .weight(1f)
                                    .aspectRatio(pageRatio),
                            )
                        } else {
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .aspectRatio(pageRatio)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(ObsidianCard.copy(alpha = 0.4f))
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(8.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("Fin du livre", style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                            }
                        }
                    }
                }
            }
        }

        // Previous / Page Counter / Next bar
        item(key = "page_nav") {
            val step = if (previewMode == BookPreviewMode.SPREAD) 2 else 1
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                    .padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                IconButton(
                    enabled = safeIndex > 0,
                    onClick = { currentIndex = (safeIndex - step).coerceAtLeast(0) },
                    modifier = Modifier.size(36.dp),
                ) {
                    Icon(Icons.Rounded.ChevronLeft, "Page précédente", tint = if (safeIndex > 0) GoldPrimary else TextTertiary)
                }
                Text(
                    text = if (previewMode == BookPreviewMode.SPREAD && safeIndex + 1 < pages.size) {
                        "Pages ${safeIndex + 1}–${safeIndex + 2} / ${pages.size} · ${template.label}"
                    } else {
                        "Page ${safeIndex + 1} / ${pages.size} · ${pages[safeIndex].thumbLabel}"
                    },
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                IconButton(
                    enabled = safeIndex + 1 < pages.size,
                    onClick = { currentIndex = (safeIndex + step).coerceAtMost(pages.size - 1) },
                    modifier = Modifier.size(36.dp),
                ) {
                    Icon(Icons.Rounded.ChevronRight, "Page suivante", tint = if (safeIndex + 1 < pages.size) GoldPrimary else TextTertiary)
                }
            }
        }

        // Interactive Page Thumbnails Strip
        item(key = "thumbs_strip") {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "Vignettes des pages (${pages.size})",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextSecondary,
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    pages.forEachIndexed { idx, p ->
                        val active = idx == safeIndex || (previewMode == BookPreviewMode.SPREAD && idx == safeIndex + 1)
                        val isCover = p is BookPreviewPage.FrontCover || p is BookPreviewPage.BackCover
                        Column(
                            modifier = Modifier
                                .width(54.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (isCover) parseColorSafe(template.coverBgHex) else parseColorSafe(template.paperHex))
                                .border(
                                    width = if (active) 2.dp else 1.dp,
                                    color = if (active) GoldPrimary else ObsidianBorder,
                                    shape = RoundedCornerShape(8.dp),
                                )
                                .clickable { currentIndex = idx }
                                .padding(horizontal = 4.dp, vertical = 6.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(3.dp)
                                    .clip(RoundedCornerShape(2.dp))
                                    .background(parseColorSafe(template.accentHex)),
                            )
                            Text(
                                text = p.thumbLabel,
                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.5.sp, fontWeight = FontWeight.Bold),
                                color = if (isCover) parseColorSafe(template.coverTextHex) else parseColorSafe(template.textHex),
                                maxLines = 1,
                            )
                            Text(
                                text = "${idx + 1}",
                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 8.5.sp),
                                color = if (isCover) parseColorSafe(template.accentHex) else parseColorSafe(template.textHex).copy(alpha = 0.65f),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun BookPageCanvas(
    page: BookPreviewPage,
    title: String,
    subtitle: String,
    authorName: String,
    publisherName: String,
    template: BookTemplate,
    coverImagePath: String?,
    backCoverTitle: String,
    backCoverSynopsis: String,
    authorBio: String,
    editionIsbn: String,
    copyrightNotice: String,
    isRtl: Boolean,
    compact: Boolean,
    modifier: Modifier = Modifier,
) {
    val accent = parseColorSafe(template.accentHex)
    val paper = parseColorSafe(template.paperHex, Color.White)
    val ink = parseColorSafe(template.textHex, Color(0xFF18181B))
    val coverStart = parseColorSafe(template.coverBgHex)
    val coverEnd = parseColorSafe(template.coverBgEndHex)
    val coverInk = parseColorSafe(template.coverTextHex, Color.White)
    val align = if (isRtl) TextAlign.End else TextAlign.Start
    val pad = if (compact) 8.dp else 16.dp

    when (page) {
        BookPreviewPage.FrontCover -> {
            Column(
                modifier = modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(Brush.linearGradient(listOf(coverStart, coverEnd)))
                    .border(1.5.dp, accent, RoundedCornerShape(10.dp))
                    .padding(pad),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = publisherName.ifBlank { "YFactory Editions" }.uppercase(),
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontSize = if (compact) 7.sp else 9.sp,
                        letterSpacing = 1.2.sp,
                    ),
                    color = accent,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (!coverImagePath.isNullOrBlank()) {
                    LocalBitmapThumbnail(
                        filePath = coverImagePath,
                        contentDescription = "Couverture",
                        contentScale = ContentScale.Crop,
                        maxDim = 512,
                        modifier = Modifier
                            .fillMaxWidth(0.76f)
                            .weight(1f)
                            .padding(vertical = if (compact) 4.dp else 10.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .border(1.dp, accent.copy(alpha = 0.7f), RoundedCornerShape(8.dp)),
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(0.5f)
                            .height(2.dp)
                            .background(accent),
                    )
                }
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(if (compact) 2.dp else 6.dp),
                ) {
                    Text(
                        text = title.ifBlank { "Mon livre illustré" },
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontSize = if (compact) 11.sp else 18.sp,
                            fontWeight = FontWeight.Bold,
                        ),
                        color = coverInk,
                        textAlign = TextAlign.Center,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (subtitle.isNotBlank()) {
                        Text(
                            text = subtitle,
                            style = MaterialTheme.typography.bodySmall.copy(
                                fontSize = if (compact) 8.sp else 11.sp,
                                fontStyle = FontStyle.Italic,
                            ),
                            color = coverInk.copy(alpha = 0.82f),
                            textAlign = TextAlign.Center,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        text = authorName.ifBlank { "Auteur" },
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = if (compact) 8.sp else 11.sp,
                            fontWeight = FontWeight.SemiBold,
                        ),
                        color = accent,
                        maxLines = 1,
                    )
                }
            }
        }

        is BookPreviewPage.Preface -> {
            Column(
                modifier = modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(paper)
                    .border(1.dp, accent.copy(alpha = 0.4f), RoundedCornerShape(10.dp))
                    .padding(pad),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 8.dp)) {
                    Text(
                        text = page.heading,
                        style = MaterialTheme.typography.titleSmall.copy(
                            fontSize = if (compact) 10.sp else 15.sp,
                            fontWeight = FontWeight.Bold,
                        ),
                        color = accent,
                        textAlign = align,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Box(modifier = Modifier.fillMaxWidth(0.3f).height(1.5.dp).background(accent))
                    Text(
                        text = page.body,
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontSize = if (compact) 7.5.sp else 11.sp,
                            lineHeight = if (compact) 10.sp else 16.sp,
                            fontStyle = FontStyle.Italic,
                        ),
                        color = ink,
                        textAlign = align,
                        maxLines = if (compact) 10 else 16,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(
                    text = title,
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = if (compact) 6.5.sp else 9.sp),
                    color = ink.copy(alpha = 0.45f),
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                    maxLines = 1,
                )
            }
        }

        is BookPreviewPage.Chapter -> {
            Column(
                modifier = modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(paper)
                    .border(1.dp, accent.copy(alpha = 0.35f), RoundedCornerShape(10.dp))
                    .padding(pad),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(if (compact) 3.dp else 7.dp),
                ) {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = if (compact) 6.5.sp else 8.5.sp),
                        color = ink.copy(alpha = 0.45f),
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth(),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "Chapitre ${page.chapter.index}",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = if (compact) 7.sp else 9.5.sp,
                            fontWeight = FontWeight.Bold,
                        ),
                        color = accent,
                        textAlign = align,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(
                        text = page.chapter.title.ifBlank { "Chapitre ${page.chapter.index}" },
                        style = MaterialTheme.typography.titleSmall.copy(
                            fontSize = if (compact) 9.5.sp else 14.sp,
                            fontWeight = FontWeight.Bold,
                        ),
                        color = ink,
                        textAlign = align,
                        modifier = Modifier.fillMaxWidth(),
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (!page.chapter.imagePath.isNullOrBlank()) {
                        LocalBitmapThumbnail(
                            filePath = page.chapter.imagePath,
                            contentDescription = page.chapter.title,
                            contentScale = ContentScale.Crop,
                            maxDim = 480,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(if (compact) 54.dp else 118.dp)
                                .clip(RoundedCornerShape(6.dp)),
                        )
                    }
                    Text(
                        text = page.chapter.body.ifBlank { "Rédigez ce chapitre dans l'onglet Chapitres ou cliquez sur IA pour le composer." },
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontSize = if (compact) 7.sp else 10.5.sp,
                            lineHeight = if (compact) 9.5.sp else 15.sp,
                        ),
                        color = ink.copy(alpha = if (page.chapter.body.isBlank()) 0.45f else 0.92f),
                        textAlign = align,
                        maxLines = if (compact) 7 else 12,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(
                    text = "${page.pageNumber}",
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontSize = if (compact) 7.sp else 9.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    ),
                    color = accent,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        BookPreviewPage.BackCover -> {
            Column(
                modifier = modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(Brush.linearGradient(listOf(coverEnd, coverStart)))
                    .border(1.5.dp, accent, RoundedCornerShape(10.dp))
                    .padding(pad),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 8.dp)) {
                    Text(
                        text = backCoverTitle.ifBlank { "À propos du livre" },
                        style = MaterialTheme.typography.titleSmall.copy(
                            fontSize = if (compact) 9.5.sp else 14.sp,
                            fontWeight = FontWeight.Bold,
                        ),
                        color = accent,
                        textAlign = align,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(
                        text = backCoverSynopsis.ifBlank { "Ajoutez le résumé de 4e de couverture dans l'onglet Édition." },
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontSize = if (compact) 7.sp else 10.5.sp,
                            lineHeight = if (compact) 9.5.sp else 15.sp,
                        ),
                        color = coverInk.copy(alpha = 0.88f),
                        textAlign = align,
                        maxLines = if (compact) 7 else 11,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (authorBio.isNotBlank()) {
                        Text(
                            text = authorBio,
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = if (compact) 6.5.sp else 9.5.sp,
                                fontStyle = FontStyle.Italic,
                            ),
                            color = coverInk.copy(alpha = 0.72f),
                            textAlign = align,
                            maxLines = 3,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    if (editionIsbn.isNotBlank()) {
                        Text(
                            text = "ISBN $editionIsbn",
                            style = MaterialTheme.typography.labelSmall.copy(fontSize = if (compact) 6.5.sp else 9.sp),
                            color = accent,
                        )
                    }
                    Text(
                        text = copyrightNotice.ifBlank { publisherName },
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = if (compact) 6.sp else 8.5.sp),
                        color = coverInk.copy(alpha = 0.65f),
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
