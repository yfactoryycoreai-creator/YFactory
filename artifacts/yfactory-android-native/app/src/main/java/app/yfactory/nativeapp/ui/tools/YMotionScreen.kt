package app.yfactory.nativeapp.ui.tools

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.view.View
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.MediaController
import android.widget.VideoView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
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
import app.yfactory.nativeapp.data.ymotion.YMotionAiGenerator
import app.yfactory.nativeapp.data.ymotion.YMotionTool
import app.yfactory.nativeapp.data.ymotion.YMotionVideoStorage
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
import app.yfactory.nativeapp.ui.chat.TimelineSummaryBottomSheet
import app.yfactory.nativeapp.ui.chat.TimelineSummaryTriggerRow
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

private val ASPECT_RATIOS = listOf("9:16", "16:9", "1:1")

@kotlinx.serialization.Serializable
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

@OptIn(ExperimentalLayoutApi::class)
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
    // Keep signature compatibility with MainShell
    @Suppress("UNUSED_VARIABLE")
    val unusedCompat = listOf(freeMediaClient, onOpenConnectors, stories)

    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val lang = settings.languageCode.lowercase()
    fun tr(ar: String, fr: String, en: String) = when (lang) {
        "ar" -> ar
        "fr" -> fr
        else -> en
    }

    val savedVideos by batch4Repository.observeYMotionVideos().collectAsState(initial = emptyList())
    val legacyProjects by batch4Repository.observeYMotions().collectAsState(initial = emptyList())

    // Merge saved videos with any legacy YMotionEntity records so users can view/delete both new and legacy items
    val libraryVideos = remember(savedVideos, legacyProjects) {
        val existingProjectIds = savedVideos.mapNotNull { it.projectId }.toSet()
        val legacyExtras = legacyProjects
            .filter { it.id !in existingProjectIds }
            .map { prj ->
                YMotionVideoEntity(
                    id = "legacy_${prj.id}",
                    kind = "project",
                    title = prj.title.ifBlank { prj.topic.ifBlank { "YMotion Video" } },
                    projectId = prj.id,
                    filePath = null,
                    durationSec = 15,
                    aspectRatio = prj.aspectRatio.ifBlank { "16:9" },
                    engine = prj.engine.ifBlank { "canvas2d" },
                    mimeType = if (prj.htmlExplainer.isNotBlank()) "text/html" else "application/json",
                    sizeBytes = prj.htmlExplainer.length.toLong(),
                    createdAt = prj.createdAt,
                    updatedAt = prj.updatedAt,
                )
            }
        (savedVideos + legacyExtras).sortedByDescending { it.updatedAt }
    }

    var activeTab by remember { mutableStateOf("studio") } // "studio" | "library"

    // Creation controls
    var promptInput by remember { mutableStateOf("") }
    var selectedTools by remember { mutableStateOf(setOf(YMotionTool.AUTO)) }
    var aspectRatio by remember { mutableStateOf("16:9") }

    // Real AI generation state + Summary timeline
    var isGenerating by remember { mutableStateOf(false) }
    var generationJob by remember { mutableStateOf<Job?>(null) }
    var timelineSteps by remember { mutableStateOf<List<TimelineStep>>(emptyList()) }
    var showSummarySheet by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    // Active live preview state
    var activeVideo by remember { mutableStateOf<YMotionVideoEntity?>(null) }
    var activeHtml by remember { mutableStateOf<String?>(null) }
    var isPlaying by remember { mutableStateOf(true) }
    var showFullScreen by remember { mutableStateOf(false) }
    var stageWebView by remember { mutableStateOf<WebView?>(null) }
    var fullScreenWebView by remember { mutableStateOf<WebView?>(null) }

    // Legacy binary MP4/WebM player dialog & delete confirmation dialog
    var playingBinaryVideo by remember { mutableStateOf<YMotionVideoEntity?>(null) }
    var deletingVideo by remember { mutableStateOf<YMotionVideoEntity?>(null) }

    val activeProviderPair = remember(settings, vaultManager.configuredProviders.collectAsState().value) {
        YMotionAiGenerator.resolveProviderAndModel(settings, vaultManager)
    }

    fun evaluateOnWebViews(js: String) {
        stageWebView?.evaluateJavascript(js, null)
        fullScreenWebView?.evaluateJavascript(js, null)
    }

    fun togglePlayPause() {
        val next = !isPlaying
        isPlaying = next
        val fn = if (next) "play" else "pause"
        evaluateOnWebViews("window.__YMOTION_API__ && window.__YMOTION_API__.$fn();")
    }

    fun restartAnimation() {
        isPlaying = true
        evaluateOnWebViews("window.__YMOTION_API__ && window.__YMOTION_API__.restart();")
    }

    fun openSavedVideo(item: YMotionVideoEntity) {
        errorMessage = null
        // 1. Check HTML file on disk
        val htmlFromDisk = if (item.mimeType.contains("html", ignoreCase = true) ||
            item.filePath?.endsWith(".html", ignoreCase = true) == true
        ) {
            YMotionVideoStorage.readHtmlFile(item.filePath)
        } else {
            null
        }
        // 2. Fallback to YMotionEntity.htmlExplainer in DB
        val htmlFromProject = item.projectId?.let { pid ->
            legacyProjects.firstOrNull { it.id == pid }?.htmlExplainer?.takeIf { it.isNotBlank() }
        }
        val resolvedHtml = htmlFromDisk ?: htmlFromProject

        if (!resolvedHtml.isNullOrBlank()) {
            activeVideo = item
            activeHtml = resolvedHtml
            aspectRatio = item.aspectRatio.ifBlank { "16:9" }
            isPlaying = true
            val prj = item.projectId?.let { pid -> legacyProjects.firstOrNull { it.id == pid } }
            timelineSteps = prj?.timelineStepsJson?.let { TimelineAccumulator.decodeSteps(it) } ?: emptyList()
            activeTab = "studio"
            return
        }

        // 3. Legacy binary MP4/WebM video file
        val path = item.filePath
        if (!path.isNullOrBlank() && File(path).exists()) {
            playingBinaryVideo = item
            return
        }

        errorMessage = tr(
            "هذا العنصر القديم لا يحتوي على ملف قابل للتشغيل. يمكنك حذفه أو توليد فيديو جديد.",
            "Cet ancien élément ne contient pas de fichier lisible. Vous pouvez le supprimer ou en générer un nouveau.",
            "This legacy item has no playable file. You can delete it or generate a new animation.",
        )
    }

    fun startGeneration() {
        val cleanPrompt = promptInput.trim()
        if (cleanPrompt.isEmpty() || isGenerating) return

        generationJob?.cancel()
        errorMessage = null
        timelineSteps = emptyList()
        isGenerating = true

        val (provider, modelId) = YMotionAiGenerator.resolveProviderAndModel(settings, vaultManager)

        generationJob = scope.launch {
            try {
                val result = YMotionAiGenerator.generateMotionHtml(
                    prompt = cleanPrompt,
                    aspectRatio = aspectRatio,
                    tools = selectedTools,
                    settings = settings,
                    provider = provider,
                    modelId = modelId,
                    transport = YMotionAiGenerator.routerTransport(providerRouter),
                    onTimelineUpdate = { updated -> timelineSteps = updated },
                )

                val savedFile = YMotionVideoStorage.saveHtmlMotion(context, result.html)
                val now = System.currentTimeMillis()
                val projectId = "ym_${UUID.randomUUID().toString().take(10)}"
                val videoId = "vid_${UUID.randomUUID().toString().take(10)}"
                val toolsSummary = selectedTools.joinToString(",") { it.id }

                val projectEntity = YMotionEntity(
                    id = projectId,
                    title = cleanPrompt.take(80),
                    topic = cleanPrompt,
                    track = "ai_motion",
                    aspectRatio = aspectRatio,
                    language = lang,
                    stage = "ready",
                    scenesJson = "[]",
                    htmlExplainer = result.html,
                    engine = toolsSummary,
                    audioPresetId = if (YMotionTool.AUDIO_SFX in selectedTools) "audio_sfx" else "auto",
                    timelineStepsJson = TimelineAccumulator.encodeSteps(result.steps),
                    createdAt = now,
                    updatedAt = now,
                )

                val videoEntity = YMotionVideoEntity(
                    id = videoId,
                    kind = "exported",
                    title = cleanPrompt.take(80),
                    projectId = projectId,
                    filePath = savedFile.absolutePath,
                    durationSec = 15,
                    aspectRatio = aspectRatio,
                    engine = toolsSummary,
                    mimeType = "text/html",
                    sizeBytes = savedFile.length(),
                    createdAt = now,
                    updatedAt = now,
                )

                batch4Repository.upsertYMotion(projectEntity)
                batch4Repository.upsertYMotionVideo(videoEntity)

                activeVideo = videoEntity
                activeHtml = result.html
                isPlaying = true
                timelineSteps = result.steps
            } catch (_: CancellationException) {
                errorMessage = tr("تم إلغاء التوليد.", "Génération annulée.", "Generation cancelled.")
            } catch (err: Throwable) {
                errorMessage = err.message ?: tr(
                    "تعذّر توليد الحركة عبر مزوّد الذكاء الاصطناعي.",
                    "Échec de la génération avec le fournisseur IA.",
                    "AI motion generation failed.",
                )
            } finally {
                isGenerating = false
                generationJob = null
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
                    text = "YMotion",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = "${activeProviderPair.first.displayName} · ${activeProviderPair.second.ifBlank { "AI" }}",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            // Segmented Studio / My Videos tabs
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
                    "library" to "${tr("فيديوهاتي", "Mes Vidéos", "My Videos")} (${libraryVideos.size})",
                ).forEach { (id, label) ->
                    val selected = activeTab == id
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (selected) GoldPrimary else ObsidianRaised)
                            .clickable { activeTab = id }
                            .padding(horizontal = 10.dp, vertical = 7.dp),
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

        if (activeTab == "library") {
            // MY VIDEOS LIBRARY TAB
            if (libraryVideos.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(20.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(ObsidianCard)
                            .border(0.8.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                            .padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Rounded.Movie, null, tint = GoldPrimary, modifier = Modifier.size(30.dp))
                        Text(
                            text = tr("لا توجد فيديوهات محفوظة بعد", "Aucune vidéo enregistrée", "No saved videos yet"),
                            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = TextPrimary,
                        )
                        Text(
                            text = tr(
                                "كل فيديو تقوم بتوليده يُحفظ هنا بشكل دائم في ملفات التطبيق.",
                                "Chaque vidéo générée reste sauvegardée durablement ici.",
                                "Every motion video you generate is saved permanently here.",
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondary,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(libraryVideos, key = { it.id }) { item ->
                        val dateStr = remember(item.updatedAt) {
                            SimpleDateFormat("dd MMM yyyy", Locale.getDefault()).format(Date(item.updatedAt))
                        }
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(ObsidianCard)
                                .border(0.8.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                                .clickable { openSavedVideo(item) }
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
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
                                        text = "${item.aspectRatio} · $dateStr",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = TextTertiary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                            ) {
                                ActionPill(
                                    icon = Icons.Rounded.PlayArrow,
                                    label = tr("تشغيل", "Lire", "Play"),
                                    highlight = true,
                                    onClick = { openSavedVideo(item) },
                                )
                                ActionPill(
                                    icon = Icons.Rounded.DeleteOutline,
                                    label = tr("حذف", "Supprimer", "Delete"),
                                    danger = true,
                                    onClick = { deletingVideo = item },
                                )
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
                // TOP: Live Preview Stage (or clean native empty state — NEVER a dead black box)
                item {
                    val html = activeHtml
                    val current = activeVideo
                    if (!html.isNullOrBlank() && current != null) {
                        val stageRatio = when (current.aspectRatio) {
                            "9:16" -> 9f / 16f
                            "1:1" -> 1f
                            else -> 16f / 9f
                        }
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(ObsidianCard)
                                .border(0.8.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = current.title,
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )

                            YMotionDirectHtmlWebView(
                                html = html,
                                onWebViewReady = { stageWebView = it },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .aspectRatio(stageRatio.coerceIn(0.65f, 1.8f))
                                    .clip(RoundedCornerShape(12.dp)),
                            )

                            FlowRow(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                ActionPill(
                                    icon = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                    label = if (isPlaying) tr("إيقاف", "Pause", "Pause") else tr("تشغيل", "Lire", "Play"),
                                    highlight = true,
                                    onClick = { togglePlayPause() },
                                )
                                ActionPill(
                                    icon = Icons.Rounded.Refresh,
                                    label = tr("إعادة", "Redémarrer", "Restart"),
                                    onClick = { restartAnimation() },
                                )
                                ActionPill(
                                    icon = Icons.Rounded.Fullscreen,
                                    label = tr("ملء الشاشة", "Plein écran", "Full Screen"),
                                    onClick = { showFullScreen = true },
                                )
                                val shareFile = current.filePath?.let { File(it) }?.takeIf { it.exists() }
                                if (shareFile != null) {
                                    ActionPill(
                                        icon = Icons.Rounded.Share,
                                        label = tr("تصدير", "Exporter", "Export"),
                                        onClick = {
                                            val intent = YMotionVideoStorage.buildShareIntent(
                                                context = context,
                                                file = shareFile,
                                                mimeType = "text/html",
                                                title = current.title,
                                            )
                                            context.startActivity(Intent.createChooser(intent, current.title))
                                        },
                                    )
                                }
                            }
                        }
                    } else {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(ObsidianCard)
                                .border(0.8.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                                .padding(horizontal = 20.dp, vertical = 24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(46.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(ObsidianRaised),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Movie, null, tint = GoldPrimary, modifier = Modifier.size(24.dp))
                            }
                            Text(
                                text = tr(
                                    "صف مشهد الموشن واضغط «توليد»",
                                    "Décrivez votre animation et appuyez sur Générer",
                                    "Describe your motion animation and tap Generate",
                                ),
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                                textAlign = TextAlign.Center,
                            )
                            Text(
                                text = tr(
                                    "يولّد YMotion رسوم HTML5 متحركة حقيقية بسرعة 60fps باستخدام مزوّد الذكاء الاصطناعي الخاص بك.",
                                    "YMotion génère une vraie animation HTML5 à 60fps via votre fournisseur IA.",
                                    "YMotion calls your configured AI provider to generate a live 60fps HTML5 animation.",
                                ),
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }

                // Real Summary Timeline Trigger Row
                if (isGenerating || timelineSteps.isNotEmpty()) {
                    item {
                        TimelineSummaryTriggerRow(
                            steps = timelineSteps,
                            isRunning = isGenerating,
                            languageCode = lang,
                            onOpenSheet = { showSummarySheet = true },
                        )
                    }
                }

                // Error banner
                if (!errorMessage.isNullOrBlank()) {
                    item {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(StatusRed.copy(alpha = 0.14f))
                                .border(0.8.dp, StatusRed.copy(alpha = 0.4f), RoundedCornerShape(12.dp))
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = errorMessage.orEmpty(),
                                style = MaterialTheme.typography.bodySmall,
                                color = TextPrimary,
                                modifier = Modifier.weight(1f),
                            )
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = null,
                                tint = StatusRed,
                                modifier = Modifier
                                    .size(18.dp)
                                    .clickable { errorMessage = null },
                            )
                        }
                    }
                }

                // MIDDLE: Prompt Box + Multi-Select Tool Pills + Aspect Ratio Pills + Generate Button
                item {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(ObsidianCard)
                            .border(0.8.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        OutlinedTextField(
                            value = promptInput,
                            onValueChange = { promptInput = it },
                            placeholder = {
                                Text(
                                    text = tr(
                                        "مثال: قتال أنمي ملحمي بين ناروتو وسايتاما مع مؤثرات طاقة وصوت…",
                                        "Ex. : Combat anime Naruto vs Saitama avec effets et audio…",
                                        "e.g. Naruto vs Saitama anime fight with aura clashes and SFX…",
                                    ),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextTertiary,
                                )
                            },
                            minLines = 3,
                            maxLines = 5,
                            modifier = Modifier.fillMaxWidth(),
                        )

                        // Multi-Select Tool Chips
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                text = tr("الأدوات (يمكنك دمج أكثر من أداة)", "Outils (multi-sélection)", "Tools (combine any)"),
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary,
                            )
                            FlowRow(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                YMotionTool.entries.forEach { tool ->
                                    val selected = tool in selectedTools
                                    Box(
                                        modifier = Modifier
                                            .heightIn(min = 38.dp)
                                            .clip(RoundedCornerShape(100.dp))
                                            .background(if (selected) GoldContainer else ObsidianRaised)
                                            .border(
                                                0.8.dp,
                                                if (selected) GoldPrimary else ObsidianBorder,
                                                RoundedCornerShape(100.dp),
                                            )
                                            .clickable {
                                                selectedTools = YMotionAiGenerator.toggleTool(selectedTools, tool)
                                            }
                                            .padding(horizontal = 13.dp, vertical = 8.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = tool.labelFor(lang),
                                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                                            color = if (selected) GoldPrimary else TextSecondary,
                                        )
                                    }
                                }
                            }
                        }

                        // Aspect Ratio Pills + Primary Generate CTA
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianRaised)
                                    .border(0.6.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .padding(3.dp),
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                ASPECT_RATIOS.forEach { ratio ->
                                    val active = aspectRatio == ratio
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(if (active) GoldPrimary else ObsidianRaised)
                                            .clickable { aspectRatio = ratio }
                                            .padding(horizontal = 11.dp, vertical = 8.dp),
                                    ) {
                                        Text(
                                            text = ratio,
                                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                            color = if (active) OnGold else TextSecondary,
                                        )
                                    }
                                }
                            }

                            if (isGenerating) {
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(StatusRed.copy(alpha = 0.16f))
                                        .border(0.8.dp, StatusRed.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
                                        .clickable { generationJob?.cancel() }
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(14.dp),
                                        strokeWidth = 2.dp,
                                        color = StatusRed,
                                    )
                                    Text(
                                        text = tr("إلغاء", "Annuler", "Cancel"),
                                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                        color = StatusRed,
                                    )
                                }
                            } else {
                                val enabled = promptInput.isNotBlank()
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(if (enabled) GoldPrimary else ObsidianRaised)
                                        .clickable(enabled = enabled) { startGeneration() }
                                        .padding(horizontal = 16.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.AutoAwesome,
                                        contentDescription = null,
                                        tint = if (enabled) OnGold else TextTertiary,
                                        modifier = Modifier.size(16.dp),
                                    )
                                    Text(
                                        text = tr("توليد", "Générer", "Generate"),
                                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                        color = if (enabled) OnGold else TextTertiary,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Real Summary Timeline Bottom Sheet
    if (showSummarySheet && timelineSteps.isNotEmpty()) {
        TimelineSummaryBottomSheet(
            steps = timelineSteps,
            sources = emptyList(),
            languageCode = lang,
            onDismiss = { showSummarySheet = false },
        )
    }

    // Full-Screen Live Motion Preview Dialog
    val fsHtml = activeHtml
    val fsVideo = activeVideo
    if (showFullScreen && !fsHtml.isNullOrBlank() && fsVideo != null) {
        Dialog(
            onDismissRequest = {
                showFullScreen = false
                fullScreenWebView = null
            },
            properties = DialogProperties(usePlatformDefaultWidth = false),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(ObsidianBg),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(ObsidianSurface)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = fsVideo.title,
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    ActionPill(
                        icon = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                        label = if (isPlaying) tr("إيقاف", "Pause", "Pause") else tr("تشغيل", "Lire", "Play"),
                        highlight = true,
                        onClick = { togglePlayPause() },
                    )
                    ActionPill(
                        icon = Icons.Rounded.Refresh,
                        label = tr("إعادة", "Restart", "Restart"),
                        onClick = { restartAnimation() },
                    )
                    ActionPill(
                        icon = Icons.Rounded.FullscreenExit,
                        label = tr("إغلاق", "Fermer", "Close"),
                        onClick = {
                            showFullScreen = false
                            fullScreenWebView = null
                        },
                    )
                }
                YMotionDirectHtmlWebView(
                    html = fsHtml,
                    onWebViewReady = { fullScreenWebView = it },
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                )
            }
        }
    }

    // Legacy Binary Video Player Dialog (for imported/legacy MP4/WebM files)
    playingBinaryVideo?.let { vid ->
        val path = vid.filePath
        if (!path.isNullOrBlank() && File(path).exists()) {
            AlertDialog(
                onDismissRequest = { playingBinaryVideo = null },
                title = { Text(vid.title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                text = {
                    AndroidView(
                        factory = { ctx ->
                            VideoView(ctx).apply {
                                val controller = MediaController(ctx)
                                controller.setAnchorView(this)
                                setMediaController(controller)
                                setVideoURI(Uri.fromFile(File(path)))
                                start()
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(240.dp),
                    )
                },
                confirmButton = {
                    TextButton(onClick = { playingBinaryVideo = null }) {
                        Text(tr("إغلاق", "Fermer", "Close"))
                    }
                },
            )
        }
    }

    // Permanent Delete Confirmation Dialog (works on BOTH new and legacy videos)
    deletingVideo?.let { target ->
        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
            title = tr("حذف «${target.title}»؟", "Supprimer « ${target.title} » ?", "Delete \"${target.title}\"?"),
            message = tr(
                "سيتم حذف هذا الفيديو نهائياً من قاعدة البيانات وملفات التطبيق.",
                "Cette vidéo sera supprimée définitivement de la base de données et du stockage.",
                "This video will be permanently deleted from the database and device storage.",
            ),
            onDismiss = { deletingVideo = null },
            onConfirm = {
                val item = target
                deletingVideo = null
                scope.launch {
                    YMotionVideoStorage.deletePermanentFile(item.filePath)
                    batch4Repository.deleteYMotionVideo(item.id)
                    if (!item.projectId.isNullOrBlank()) {
                        batch4Repository.deleteYMotion(item.projectId)
                    }
                    if (item.id.startsWith("legacy_")) {
                        batch4Repository.deleteYMotion(item.id.removePrefix("legacy_"))
                    }
                    if (activeVideo?.id == item.id) {
                        activeVideo = null
                        activeHtml = null
                        stageWebView = null
                    }
                }
            },
        )
    }
}

@Composable
private fun ActionPill(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    highlight: Boolean = false,
    danger: Boolean = false,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .heightIn(min = 38.dp)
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
            .padding(horizontal = 11.dp, vertical = 8.dp),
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
            modifier = Modifier.size(16.dp),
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
 * Renders generated motion HTML directly inside Android WebView via `loadDataWithBaseURL`
 * with hardware acceleration and full JS/DOM/media support (eliminates broken asset-bundle black screens).
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun YMotionDirectHtmlWebView(
    html: String,
    onWebViewReady: (WebView) -> Unit,
    modifier: Modifier = Modifier,
) {
    AndroidView(
        modifier = modifier.background(ObsidianBg),
        factory = { ctx ->
            WebView(ctx).apply {
                setBackgroundColor(android.graphics.Color.parseColor("#090A0F"))
                setLayerType(View.LAYER_TYPE_HARDWARE, null)
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.mediaPlaybackRequiresUserGesture = false
                settings.cacheMode = WebSettings.LOAD_DEFAULT
                webViewClient = WebViewClient()
                tag = html.hashCode()
                loadDataWithBaseURL("https://ymotion.local/", html, "text/html", "UTF-8", null)
                onWebViewReady(this)
            }
        },
        update = { webView ->
            onWebViewReady(webView)
            val hash = html.hashCode()
            if (webView.tag != hash) {
                webView.tag = hash
                webView.loadDataWithBaseURL("https://ymotion.local/", html, "text/html", "UTF-8", null)
            }
        },
    )
}
