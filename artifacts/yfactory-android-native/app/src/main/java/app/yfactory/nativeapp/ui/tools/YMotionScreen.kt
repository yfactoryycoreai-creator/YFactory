package app.yfactory.nativeapp.ui.tools

import android.annotation.SuppressLint
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.MediaController
import android.widget.VideoView
import androidx.activity.compose.rememberLauncherForActivityResult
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
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewAssetLoader
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.StoryEntity
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.local.YMotionEntity
import app.yfactory.nativeapp.data.local.YMotionVideoEntity
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.TimelineAccumulator
import app.yfactory.nativeapp.data.remote.TimelineStep
import app.yfactory.nativeapp.data.ymotion.FreeMediaClient
import app.yfactory.nativeapp.data.ymotion.YMotionVideoStorage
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
import app.yfactory.nativeapp.ui.chat.TimelineSummaryBottomSheet
import app.yfactory.nativeapp.ui.chat.TimelineSummaryTriggerRow
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

private val studioJson = Json { ignoreUnknownKeys = true }

@Serializable
data class YMotionSceneItem(
    val index: Int = 1,
    val title: String = "",
    val narration: String = "",
    val visualQuery: String = "",
    val cameraPrompt: String = "",
    val lightingPrompt: String = "",
    val mediaUrl: String? = null,
    val mediaThumb: String? = null,
    val mediaAttribution: String? = null,
)

@Serializable
data class StudioScenePayload(
    val id: String = UUID.randomUUID().toString(),
    val caption: String = "",
    val title: String = "",
    val narration: String = "",
    val durationSec: Int = 10,
    val engine: String = "animejs",
    val accentColor: String = "#d9941e",
    val audioCue: String = "whoosh",
)

@Serializable
private data class StageProjectPayload(
    val title: String,
    val aspectRatio: String,
    val engine: String,
    val bpm: Int,
    val scenes: List<StudioScenePayload>,
)

private val ANDROID_ENGINES = listOf(
    "animejs" to "Anime.js",
    "three3d" to "Three.js 3D",
    "three_anime" to "Three.js Anime",
    "canvas2d" to "Canvas 2D + GSAP",
    "lottie" to "Lottie JSON",
    "freecode" to "Free-Code",
)

private val ANDROID_AUDIO_PRESETS = listOf(
    "modern_tech_ad" to "Modern Tech Ad (122 BPM)",
    "cinematic_thriller" to "Cinematic Thriller (92 BPM)",
    "anime_action" to "Anime Action (148 BPM)",
    "emotional_story" to "Emotional Story (76 BPM)",
    "minimal_corporate" to "Minimal Corporate (112 BPM)",
    "ambient_scifi" to "Ambient Sci-Fi (84 BPM)",
)

private val ANDROID_DURATIONS = listOf(15, 30, 60, 120, 300, 600)

@Composable
fun YMotionScreen(
    batch4Repository: Batch4Repository,
    vaultManager: VaultManager,
    settings: AppSettings,
    providerRouter: AiProviderRouter,
    freeMediaClient: FreeMediaClient,
    onOpenConnectors: () -> Unit,
    onBack: () -> Unit,
    stories: List<StoryEntity> = emptyList(),
) {
    val _keepRefs = listOf(vaultManager, providerRouter, freeMediaClient, onOpenConnectors)
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val lang = settings.languageCode.lowercase()
    fun tr(ar: String, fr: String, en: String) = when (lang) {
        "ar" -> ar
        "en" -> en
        else -> fr
    }

    val projects by batch4Repository.observeYMotions().collectAsState(initial = emptyList())
    val videos by batch4Repository.observeYMotionVideos().collectAsState(initial = emptyList())

    var activeTab by remember { mutableStateOf("studio") } // "studio" | "library"
    var libraryFilter by remember { mutableStateOf("all") } // "all" | "exported" | "project" | "imported"
    var activeProjectId by remember { mutableStateOf<String?>(null) }

    // Quick-create state
    var topicInput by remember { mutableStateOf("") }
    var aspectRatio by remember { mutableStateOf("16:9") }
    var selectedEngine by remember { mutableStateOf("animejs") }
    var selectedAudioPreset by remember { mutableStateOf("modern_tech_ad") }
    var targetDurationSec by remember { mutableIntStateOf(60) }
    var isPlaying by remember { mutableStateOf(true) }

    // Dialog / sheet states
    var statusBanner by remember { mutableStateOf<String?>(null) }
    var showStoryImportDialog by remember { mutableStateOf(false) }
    var showSummarySheet by remember { mutableStateOf(false) }
    var playingVideoEntity by remember { mutableStateOf<YMotionVideoEntity?>(null) }
    var renamingVideoEntity by remember { mutableStateOf<YMotionVideoEntity?>(null) }
    var renameText by remember { mutableStateOf("") }
    var deletingVideoEntity by remember { mutableStateOf<YMotionVideoEntity?>(null) }

    val activeProject = remember(projects, activeProjectId) {
        projects.firstOrNull { it.id == activeProjectId } ?: projects.firstOrNull()
    }

    // Gallery video importer -> permanently saved in context.filesDir/ymotion_videos/
    val importVideoLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent(),
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            val savedFile = YMotionVideoStorage.importVideoFromUri(context, uri, "mp4")
            if (savedFile != null) {
                val now = System.currentTimeMillis()
                batch4Repository.upsertYMotionVideo(
                    YMotionVideoEntity(
                        id = "imp_${UUID.randomUUID().toString().take(10)}",
                        kind = "imported",
                        title = savedFile.nameWithoutExtension,
                        filePath = savedFile.absolutePath,
                        durationSec = 15,
                        aspectRatio = aspectRatio,
                        engine = "canvas2d",
                        mimeType = "video/mp4",
                        sizeBytes = savedFile.length(),
                        createdAt = now,
                        updatedAt = now,
                    ),
                )
                statusBanner = tr("تم حفظ الفيديو بشكل دائم في مكتبة الفيديوهات", "Vidéo importée durablement dans Mes Vidéos", "Video saved permanently to My Videos")
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        // Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp)
                .background(ObsidianSurface)
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            app.yfactory.nativeapp.ui.components.RoundedBackButton(onClick = onBack)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "YMotion Studio",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = tr("موشن متعدد المحركات · صوت 48kHz", "Multi-moteur · Audio 48kHz", "Multi-Engine · 48kHz Audio"),
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(ObsidianRaised)
                    .border(0.6.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                    .padding(3.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                listOf(
                    "studio" to tr("الاستوديو", "Studio", "Studio"),
                    "library" to "${tr("مكتبة الفيديوهات", "Mes Vidéos", "My Videos")} (${videos.size})",
                ).forEach { (id, label) ->
                    val selected = activeTab == id
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (selected) GoldPrimary else ObsidianRaised)
                            .clickable { activeTab = id }
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = if (selected) OnGold else TextSecondary,
                            maxLines = 1,
                        )
                    }
                }
            }
        }

        if (!statusBanner.isNullOrBlank()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(GoldContainer)
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = statusBanner.orEmpty(),
                    style = MaterialTheme.typography.labelSmall,
                    color = GoldPrimary,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = "×",
                    color = GoldPrimary,
                    modifier = Modifier
                        .clickable { statusBanner = null }
                        .padding(horizontal = 6.dp),
                )
            }
        }

        if (activeTab == "library") {
            val filteredVideos = remember(videos, libraryFilter) {
                if (libraryFilter == "all") videos else videos.filter { it.kind == libraryFilter }
            }

            Column(modifier = Modifier.fillMaxSize().padding(12.dp)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    listOf(
                        "all" to tr("الكل", "Tout", "All"),
                        "exported" to tr("مصدّرة", "Exportées", "Exported Videos"),
                        "project" to tr("المشاريع", "Projets", "Projects"),
                        "imported" to tr("مستوردة", "Importées", "Imported"),
                    ).forEach { (fid, label) ->
                        val active = libraryFilter == fid
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(if (active) GoldContainer else ObsidianCard)
                                .border(0.8.dp, if (active) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                                .clickable { libraryFilter = fid }
                                .padding(horizontal = 14.dp, vertical = 8.dp),
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelMedium,
                                color = if (active) GoldPrimary else TextSecondary,
                            )
                        }
                    }
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(ObsidianRaised)
                            .border(0.8.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                            .clickable { importVideoLauncher.launch("video/*") }
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(Icons.Rounded.UploadFile, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                        Text(tr("استيراد", "Importer", "Import"), style = MaterialTheme.typography.labelMedium, color = TextPrimary)
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                if (filteredVideos.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(ObsidianCard)
                            .border(0.8.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                            .padding(24.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = tr(
                                "كل فيديو تصدّره أو تستورده أو مشروع تنشئه يبقى محفوظاً هنا بشكل دائم في ملفات التطبيق.",
                                "Chaque vidéo exportée, importée ou projet reste sauvegardé durablement ici.",
                                "Every exported, imported, or draft video stays saved permanently here.",
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondary,
                        )
                    }
                } else {
                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        contentPadding = PaddingValues(bottom = 24.dp),
                    ) {
                        items(filteredVideos, key = { it.id }) { item ->
                            val dateStr = remember(item.updatedAt) {
                                SimpleDateFormat("dd MMM yyyy", Locale.getDefault()).format(Date(item.updatedAt))
                            }
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(ObsidianCard)
                                    .border(0.8.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                                    .padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Box(
                                        modifier = Modifier
                                            .size(44.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(ObsidianRaised),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(Icons.Rounded.Movie, null, tint = GoldPrimary, modifier = Modifier.size(22.dp))
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = item.title,
                                            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                            color = TextPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = "${item.aspectRatio} · ${item.durationSec}s · ${item.engine} · $dateStr",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = TextTertiary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }

                                Row(
                                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    if (!item.filePath.isNullOrBlank() && File(item.filePath).exists()) {
                                        SmallActionPill(
                                            icon = Icons.Rounded.PlayArrow,
                                            label = tr("تشغيل", "Lire", "Play"),
                                            highlight = true,
                                            onClick = { playingVideoEntity = item },
                                        )
                                        SmallActionPill(
                                            icon = Icons.Rounded.Download,
                                            label = tr("حفظ للمعرض", "Galerie", "Gallery"),
                                            onClick = {
                                                val savedUri = YMotionVideoStorage.saveToGallery(
                                                    context = context,
                                                    sourceFile = File(item.filePath),
                                                    displayTitle = item.title,
                                                    mimeType = item.mimeType,
                                                )
                                                statusBanner = if (savedUri != null) {
                                                    tr("تم الحفظ في Movies/YFactory", "Enregistré dans Movies/YFactory", "Saved to Movies/YFactory")
                                                } else {
                                                    tr("تعذر الحفظ في المعرض", "Erreur sauvegarde galerie", "Could not save to gallery")
                                                }
                                            },
                                        )
                                        SmallActionPill(
                                            icon = Icons.Rounded.Share,
                                            label = tr("مشاركة", "Partager", "Share"),
                                            onClick = {
                                                val intent = YMotionVideoStorage.buildShareIntent(context, File(item.filePath), item.mimeType, item.title)
                                                context.startActivity(android.content.Intent.createChooser(intent, item.title))
                                            },
                                        )
                                    }
                                    if (!item.projectId.isNullOrBlank()) {
                                        SmallActionPill(
                                            icon = Icons.Rounded.Edit,
                                            label = tr("تعديل", "Studio", "Edit"),
                                            onClick = {
                                                activeProjectId = item.projectId
                                                activeTab = "studio"
                                            },
                                        )
                                    }
                                    SmallActionPill(
                                        icon = Icons.Rounded.Edit,
                                        label = tr("تسمية", "Renommer", "Rename"),
                                        onClick = {
                                            renamingVideoEntity = item
                                            renameText = item.title
                                        },
                                    )
                                    SmallActionPill(
                                        icon = Icons.Rounded.DeleteOutline,
                                        label = tr("حذف", "Supprimer", "Delete"),
                                        danger = true,
                                        onClick = { deletingVideoEntity = item },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        } else {
            // STUDIO TAB
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // Quick Creator + 1-Tap Import from My Stories
                item {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(0.8.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        OutlinedTextField(
                            value = topicInput,
                            onValueChange = { topicInput = it },
                            placeholder = {
                                Text(
                                    tr("فكرة الفيديو (حتى 10 دقائق)…", "Sujet vidéo (jusqu'à 10 min)…", "Video topic (up to 10 min)…"),
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )

                        // Duration 15s -> 600s + Aspect Ratio
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            ANDROID_DURATIONS.forEach { sec ->
                                val active = targetDurationSec == sec
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(if (active) GoldContainer else ObsidianRaised)
                                        .border(0.6.dp, if (active) GoldPrimary else ObsidianBorder, RoundedCornerShape(8.dp))
                                        .clickable { targetDurationSec = sec }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Text(
                                        text = if (sec >= 60) "${sec / 60}m" else "${sec}s",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (active) GoldPrimary else TextSecondary,
                                    )
                                }
                            }
                            listOf("9:16", "16:9", "1:1").forEach { ratio ->
                                val active = aspectRatio == ratio
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(if (active) GoldContainer else ObsidianRaised)
                                        .border(0.6.dp, if (active) GoldPrimary else ObsidianBorder, RoundedCornerShape(8.dp))
                                        .clickable { aspectRatio = ratio }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Text(
                                        text = ratio,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (active) GoldPrimary else TextSecondary,
                                    )
                                }
                            }
                        }

                        // Multi-Engine selector
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            ANDROID_ENGINES.forEach { (id, label) ->
                                val active = selectedEngine == id
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(if (active) GoldContainer else ObsidianRaised)
                                        .border(0.6.dp, if (active) GoldPrimary else ObsidianBorder, RoundedCornerShape(8.dp))
                                        .clickable { selectedEngine = id }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Text(
                                        text = label,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (active) GoldPrimary else TextSecondary,
                                    )
                                }
                            }
                        }

                        // Audio-by-Code preset selector
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            ANDROID_AUDIO_PRESETS.forEach { (id, label) ->
                                val active = selectedAudioPreset == id
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(if (active) GoldContainer else ObsidianRaised)
                                        .border(0.6.dp, if (active) GoldPrimary else ObsidianBorder, RoundedCornerShape(8.dp))
                                        .clickable { selectedAudioPreset = id }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                ) {
                                    Text(
                                        text = label,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (active) GoldPrimary else TextSecondary,
                                    )
                                }
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SmallActionPill(
                                icon = Icons.Rounded.Add,
                                label = tr("إنشاء مخطط المشاهد", "Créer Blueprint", "Build Blueprint"),
                                highlight = true,
                                onClick = {
                                    scope.launch {
                                        val cleanTopic = topicInput.trim().ifBlank { "YMotion Studio Reel" }
                                        val sceneCount = (targetDurationSec / 12).coerceIn(2, 50)
                                        val perScene = (targetDurationSec / sceneCount).coerceIn(5, 15)
                                        val scenes = List(sceneCount) { idx ->
                                            StudioScenePayload(
                                                caption = "$cleanTopic · #${idx + 1}",
                                                narration = "${selectedEngine.uppercase()} · ${selectedAudioPreset}",
                                                durationSec = perScene,
                                                engine = selectedEngine,
                                                accentColor = if (selectedEngine == "three_anime") "#f43f5e" else "#d9941e",
                                                audioCue = if (idx == 0) "hit" else "whoosh",
                                            )
                                        }
                                        val now = System.currentTimeMillis()
                                        val steps = listOf(
                                            TimelineStep(
                                                id = "ym_bp_$now",
                                                kind = "tool",
                                                title = "Blueprint · $sceneCount scenes (${targetDurationSec}s)",
                                                status = "done",
                                                outputSummary = "$selectedEngine · $selectedAudioPreset",
                                            ),
                                        )
                                        val prjId = "ym_${UUID.randomUUID().toString().take(10)}"
                                        val entity = YMotionEntity(
                                            id = prjId,
                                            title = cleanTopic,
                                            topic = cleanTopic,
                                            track = "explainer",
                                            aspectRatio = aspectRatio,
                                            language = lang,
                                            stage = "ready",
                                            scenesJson = studioJson.encodeToString(scenes),
                                            engine = selectedEngine,
                                            audioPresetId = selectedAudioPreset,
                                            timelineStepsJson = TimelineAccumulator.encodeSteps(steps),
                                            createdAt = now,
                                            updatedAt = now,
                                        )
                                        batch4Repository.upsertYMotion(entity)
                                        batch4Repository.upsertYMotionVideo(
                                            YMotionVideoEntity(
                                                id = "proj_$prjId",
                                                kind = "project",
                                                title = cleanTopic,
                                                projectId = prjId,
                                                durationSec = targetDurationSec,
                                                aspectRatio = aspectRatio,
                                                engine = selectedEngine,
                                                mimeType = "application/json",
                                                sizeBytes = entity.scenesJson.length.toLong(),
                                                createdAt = now,
                                                updatedAt = now,
                                            ),
                                        )
                                        activeProjectId = prjId
                                        topicInput = ""
                                        statusBanner = tr("تم بناء المشروع وحفظه في مكتبة الفيديوهات", "Projet créé et sauvegardé dans Mes Vidéos", "Project built & saved in My Videos")
                                    }
                                },
                            )
                            SmallActionPill(
                                icon = Icons.Rounded.AutoStories,
                                label = tr("استيراد من قصصي", "Mes Histoires", "My Stories"),
                                onClick = { showStoryImportDialog = true },
                            )
                        }
                    }
                }

                // Unified PR #73 Summary Timeline Row for active YMotion project
                if (activeProject != null) {
                    val projectSteps = TimelineAccumulator.decodeSteps(activeProject.timelineStepsJson)
                    if (projectSteps.isNotEmpty()) {
                        item {
                            TimelineSummaryTriggerRow(
                                steps = projectSteps,
                                isRunning = false,
                                languageCode = lang,
                                onOpenSheet = { showSummarySheet = true },
                            )
                        }
                    }

                    // Embedded AndroidX WebViewAssetLoader Multi-Engine Stage (NEVER file://, zero black screens)
                    item {
                        val parsedScenes = remember(activeProject.scenesJson) {
                            runCatching { studioJson.decodeFromString<List<StudioScenePayload>>(activeProject.scenesJson) }
                                .getOrDefault(listOf(StudioScenePayload(caption = activeProject.title, engine = activeProject.engine)))
                        }
                        val payloadJson = remember(activeProject, parsedScenes) {
                            studioJson.encodeToString(
                                StageProjectPayload(
                                    title = activeProject.title,
                                    aspectRatio = activeProject.aspectRatio,
                                    engine = activeProject.engine,
                                    bpm = 122,
                                    scenes = parsedScenes,
                                ),
                            )
                        }
                        val stageRatio = when (activeProject.aspectRatio) {
                            "9:16" -> 9f / 16f
                            "1:1" -> 1f
                            else -> 16f / 9f
                        }

                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(ObsidianCard)
                                .border(0.8.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = activeProject.title,
                                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                IconButton(onClick = { isPlaying = !isPlaying }) {
                                    Icon(
                                        imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                        contentDescription = null,
                                        tint = GoldPrimary,
                                    )
                                }
                            }

                            YMotionAssetLoaderWebView(
                                projectPayloadJson = payloadJson,
                                isPlaying = isPlaying,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .aspectRatio(stageRatio.coerceIn(0.65f, 1.8f))
                                    .clip(RoundedCornerShape(10.dp)),
                            )
                        }
                    }
                }
            }
        }
    }

    // Unified PR #73 Summary Bottom Sheet
    if (showSummarySheet && activeProject != null) {
        val steps = TimelineAccumulator.decodeSteps(activeProject.timelineStepsJson)
        TimelineSummaryBottomSheet(
            steps = steps,
            sources = emptyList(),
            languageCode = lang,
            onDismiss = { showSummarySheet = false },
        )
    }

    // 1-Tap Import from My Stories Dialog
    if (showStoryImportDialog) {
        AlertDialog(
            onDismissRequest = { showStoryImportDialog = false },
            title = { Text(tr("استيراد من قصصي", "Importer depuis Mes Histoires", "Import from My Stories")) },
            text = {
                if (stories.isEmpty()) {
                    Text(tr("لا توجد قصص محفوظة حالياً.", "Aucune histoire enregistrée.", "No saved stories yet."))
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        stories.take(8).forEach { st ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianRaised)
                                    .clickable {
                                        showStoryImportDialog = false
                                        scope.launch {
                                            val now = System.currentTimeMillis()
                                            val prjId = "ym_story_${UUID.randomUUID().toString().take(8)}"
                                            val scenes = List(st.targetSceneCount.coerceIn(2, 40)) { idx ->
                                                StudioScenePayload(
                                                    caption = "${st.title} · #${idx + 1}",
                                                    narration = st.topic,
                                                    durationSec = 10,
                                                    engine = selectedEngine,
                                                    accentColor = "#f59e0b",
                                                    audioCue = if (idx == 0) "hit" else "whoosh",
                                                )
                                            }
                                            val steps = listOf(
                                                TimelineStep(
                                                    id = "ym_imp_$now",
                                                    kind = "story",
                                                    title = "Imported « ${st.title} » (${scenes.size} scenes)",
                                                    status = "done",
                                                ),
                                            )
                                            batch4Repository.upsertYMotion(
                                                YMotionEntity(
                                                    id = prjId,
                                                    title = st.title,
                                                    topic = st.topic,
                                                    track = "storyboard",
                                                    aspectRatio = "16:9",
                                                    language = st.language,
                                                    stage = "ready",
                                                    scenesJson = studioJson.encodeToString(scenes),
                                                    engine = selectedEngine,
                                                    audioPresetId = "emotional_story",
                                                    timelineStepsJson = TimelineAccumulator.encodeSteps(steps),
                                                    createdAt = now,
                                                    updatedAt = now,
                                                ),
                                            )
                                            batch4Repository.upsertYMotionVideo(
                                                YMotionVideoEntity(
                                                    id = "proj_$prjId",
                                                    kind = "project",
                                                    title = st.title,
                                                    projectId = prjId,
                                                    durationSec = scenes.size * 10,
                                                    aspectRatio = "16:9",
                                                    engine = selectedEngine,
                                                    mimeType = "application/json",
                                                    sizeBytes = 0L,
                                                    createdAt = now,
                                                    updatedAt = now,
                                                ),
                                            )
                                            activeProjectId = prjId
                                            statusBanner = tr("تم استيراد القصة بنجاح", "Histoire importée dans YMotion", "Story imported into YMotion")
                                        }
                                    }
                                    .padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(st.title, color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                Text("${st.targetSceneCount} sc.", color = GoldPrimary, style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showStoryImportDialog = false }) {
                    Text(tr("إغلاق", "Fermer", "Close"))
                }
            },
        )
    }

    // In-App Video Player Dialog
    playingVideoEntity?.let { vid ->
        val filePath = vid.filePath
        if (!filePath.isNullOrBlank() && File(filePath).exists()) {
            AlertDialog(
                onDismissRequest = { playingVideoEntity = null },
                title = { Text(vid.title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                text = {
                    AndroidView(
                        factory = { ctx ->
                            VideoView(ctx).apply {
                                val controller = MediaController(ctx)
                                controller.setAnchorView(this)
                                setMediaController(controller)
                                setVideoURI(Uri.fromFile(File(filePath)))
                                start()
                            }
                        },
                        modifier = Modifier.fillMaxWidth().height(240.dp),
                    )
                },
                confirmButton = {
                    TextButton(onClick = { playingVideoEntity = null }) {
                        Text(tr("إغلاق", "Fermer", "Close"))
                    }
                },
            )
        }
    }

    // Rename Dialog
    renamingVideoEntity?.let { item ->
        AlertDialog(
            onDismissRequest = { renamingVideoEntity = null },
            title = { Text(tr("إعادة تسمية", "Renommer", "Rename")) },
            text = {
                OutlinedTextField(
                    value = renameText,
                    onValueChange = { renameText = it },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val target = item.id
                        val nextTitle = renameText.trim()
                        renamingVideoEntity = null
                        if (nextTitle.isNotEmpty()) {
                            scope.launch { batch4Repository.renameYMotionVideo(target, nextTitle) }
                        }
                    },
                ) {
                    Text(tr("حفظ", "Enregistrer", "Save"))
                }
            },
            dismissButton = {
                TextButton(onClick = { renamingVideoEntity = null }) {
                    Text(tr("إلغاء", "Annuler", "Cancel"))
                }
            },
        )
    }

    // Explicit Delete Confirmation Dialog (NEVER auto-deleted)
    deletingVideoEntity?.let { item ->
        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
            title = tr("حذف «${item.title}»؟", "Supprimer « ${item.title} » ?", "Delete \"${item.title}\"?"),
            message = tr("سيتم حذف هذا العنصر نهائياً من مكتبة الفيديوهات.", "Cet élément sera supprimé définitivement de Mes Vidéos.", "This item will be permanently deleted from My Videos."),
            onDismiss = { deletingVideoEntity = null },
            onConfirm = {
                val target = item
                deletingVideoEntity = null
                scope.launch {
                    YMotionVideoStorage.deletePermanentFile(target.filePath)
                    batch4Repository.deleteYMotionVideo(target.id)
                    if (target.kind == "project" && !target.projectId.isNullOrBlank()) {
                        batch4Repository.deleteYMotion(target.projectId)
                    }
                }
            },
        )
    }
}

@Composable
private fun SmallActionPill(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    highlight: Boolean = false,
    danger: Boolean = false,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(
                when {
                    highlight -> GoldPrimary
                    danger -> StatusRed.copy(alpha = 0.14f)
                    else -> ObsidianRaised
                },
            )
            .border(
                0.7.dp,
                when {
                    highlight -> GoldPrimary
                    danger -> StatusRed.copy(alpha = 0.45f)
                    else -> ObsidianBorder
                },
                RoundedCornerShape(10.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = when {
                highlight -> OnGold
                danger -> StatusRed
                else -> GoldPrimary
            },
            modifier = Modifier.size(15.dp),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
            color = when {
                highlight -> OnGold
                danger -> StatusRed
                else -> TextPrimary
            },
        )
    }
}

/**
 * Embedded YMotion Studio stage served via AndroidX [WebViewAssetLoader]
 * (`https://appassets.androidplatform.net/assets/ymotion/index.html`) — NEVER `file://`, zero black screens.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun YMotionAssetLoaderWebView(
    projectPayloadJson: String,
    isPlaying: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val assetLoader = remember(context) {
        WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
            .build()
    }
    val escapedJson = remember(projectPayloadJson) {
        studioJson.encodeToString(projectPayloadJson)
    }

    AndroidView(
        modifier = modifier.background(ObsidianBg),
        factory = { ctx ->
            WebView(ctx).apply {
                setBackgroundColor(android.graphics.Color.parseColor("#090A0F"))
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.mediaPlaybackRequiresUserGesture = false
                settings.cacheMode = WebSettings.LOAD_DEFAULT
                webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(
                        view: WebView,
                        request: WebResourceRequest,
                    ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

                    override fun onPageFinished(view: WebView?, url: String?) {
                        super.onPageFinished(view, url)
                        view?.evaluateJavascript(
                            "window.loadYMotionProject && window.loadYMotionProject($escapedJson); window.setYMotionPlaying && window.setYMotionPlaying($isPlaying);",
                            null,
                        )
                    }
                }
                loadUrl("https://appassets.androidplatform.net/assets/ymotion/index.html")
            }
        },
        update = { webView ->
            webView.evaluateJavascript(
                "window.loadYMotionProject && window.loadYMotionProject($escapedJson); window.setYMotionPlaying && window.setYMotionPlaying($isPlaying);",
                null,
            )
        },
    )
}
