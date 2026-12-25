package app.yfactory.nativeapp.ui.tools

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Animation
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Public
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
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.local.YMotionEntity
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.ymotion.FreeMediaClient
import app.yfactory.nativeapp.data.ymotion.MediaCandidate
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
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import java.util.UUID

private val ymJson = Json { ignoreUnknownKeys = true }

enum class YMotionTrack(val id: String, val label: String, val desc: String) {
    DOCUMENTARY("documentary", "Documentaire", "Wikimedia · NASA · Archive.org · Pexels"),
    EXPLAINER("explainer", "Explicatif animé", "SVG / HTML / Canvas interactif"),
    STORYBOARD("storyboard", "Storyboard ciné", "Google Flow MCP · Higgsfield");

    companion object {
        fun fromId(id: String?): YMotionTrack = entries.firstOrNull { it.id == id } ?: DOCUMENTARY
    }
}

@Serializable
data class YMotionSceneItem(
    val index: Int,
    val title: String,
    val narration: String,
    val visualQuery: String = "",
    val cameraPrompt: String = "",
    val lightingPrompt: String = "",
    val mediaCandidates: List<MediaCandidate> = emptyList(),
)

/**
 * YMotion — 3-Track Motion & Storyboard Studio.
 * STRICTLY ZERO built-in/server-side video rendering engines.
 * Uses free archival public-domain APIs, client-side animated SVG/HTML explainers,
 * and external Google Flow MCP / Higgsfield storyboard bridges.
 */
@Composable
fun YMotionScreen(
    settings: AppSettings,
    batch4Repository: Batch4Repository,
    vaultManager: VaultManager,
    providerRouter: AiProviderRouter,
    freeMediaClient: FreeMediaClient,
    onOpenConnectors: () -> Unit,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val projects by batch4Repository.observeYMotions().collectAsState(initial = emptyList())
    var activeId by remember { mutableStateOf<String?>(null) }
    var showCreator by remember { mutableStateOf(false) }
    var showPexelsDialog by remember { mutableStateOf(false) }
    var isGenerating by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var statusError by remember { mutableStateOf(false) }

    val active = remember(projects, activeId) { projects.firstOrNull { it.id == activeId } }

    if (active != null) {
        var confirmDeleteActiveMotion by remember(active.id) { mutableStateOf(false) }
        YMotionDetailScreen(
            item = active,
            settings = settings,
            higgsfieldUrl = settings.higgsfieldWorkspaceUrl,
            onOpenConnectors = onOpenConnectors,
            onDelete = { confirmDeleteActiveMotion = true },
            onBack = { activeId = null },
        )
        if (confirmDeleteActiveMotion) {
            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                title = "Supprimer « ${active.title} » ?",
                message = "Ce projet YMotion sera définitivement supprimé.",
                onDismiss = { confirmDeleteActiveMotion = false },
                onConfirm = {
                    confirmDeleteActiveMotion = false
                    val id = active.id
                    activeId = null
                    scope.launch { batch4Repository.deleteYMotion(id) }
                },
            )
        }
        return
    }

    Column(modifier = Modifier.fillMaxSize().background(ObsidianBg)) {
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
                Text("YMotion", style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                Text("3 pistes · Zéro rendu serveur", style = MaterialTheme.typography.labelSmall, color = TextTertiary)
            }
            IconButton(onClick = { showPexelsDialog = true }) {
                Icon(Icons.Rounded.Key, "Clé Pexels (optionnelle)", tint = if (vaultManager.hasKey(Batch4Repository.PEXELS_VAULT_KEY)) StatusGreen else TextSecondary, modifier = Modifier.size(19.dp))
            }
            Row(
                modifier = Modifier
                    .padding(end = 6.dp)
                    .clip(RoundedCornerShape(100.dp))
                    .background(GoldPrimary)
                    .clickable(enabled = !isGenerating) { showCreator = true }
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(16.dp))
                Text("Créer", style = MaterialTheme.typography.labelMedium, color = OnGold, fontWeight = FontWeight.SemiBold)
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        if (isGenerating) {
            Row(
                modifier = Modifier.fillMaxWidth().background(GoldContainer).padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = GoldPrimary)
                Text(statusText ?: "Création du projet YMotion…", style = MaterialTheme.typography.labelMedium, color = TextPrimary)
            }
        } else if (!statusText.isNullOrBlank()) {
            Text(
                text = statusText.orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = if (statusError) StatusRed else StatusGreen,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
            )
        }

        if (projects.isEmpty()) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item(key = "ym_intro") {
                    Text(
                        text = "Choisissez une piste de création :",
                        style = MaterialTheme.typography.labelMedium,
                        color = TextSecondary,
                    )
                }
                items(YMotionTrack.entries) { tr ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .clickable { showCreator = true }
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)).background(GoldContainer),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                when (tr) {
                                    YMotionTrack.DOCUMENTARY -> Icons.Rounded.Public
                                    YMotionTrack.EXPLAINER -> Icons.Rounded.Animation
                                    YMotionTrack.STORYBOARD -> Icons.Rounded.Movie
                                },
                                null,
                                tint = GoldPrimary,
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(tr.label, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                            Text(tr.desc, style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                        }
                    }
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(projects, key = { it.id }) { proj ->
                    val tr = YMotionTrack.fromId(proj.track)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .clickable { activeId = proj.id }
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)).background(GoldContainer),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Rounded.Animation, null, tint = GoldPrimary, modifier = Modifier.size(20.dp))
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(proj.title, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${tr.label} · ${proj.aspectRatio}", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                        }
                        var confirmDeleteProj by remember(proj.id) { mutableStateOf(false) }
                        IconButton(onClick = { confirmDeleteProj = true }) {
                            Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = TextTertiary, modifier = Modifier.size(18.dp))
                        }
                        if (confirmDeleteProj) {
                            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                title = "Supprimer « ${proj.title} » ?",
                                message = "Ce projet YMotion sera définitivement supprimé.",
                                onDismiss = { confirmDeleteProj = false },
                                onConfirm = {
                                    confirmDeleteProj = false
                                    scope.launch { batch4Repository.deleteYMotion(proj.id) }
                                },
                            )
                        }
                    }
                }
            }
        }
    }

    if (showCreator) {
        YMotionCreatorSheet(
            onDismiss = { showCreator = false },
            onCreate = { topic, track, aspectRatio, lang ->
                showCreator = false
                isGenerating = true
                statusError = false
                statusText = "Génération ${track.label}…"
                scope.launch {
                    val target = providerRouter.resolveBestChatTarget(settings)
                    if (target == null) {
                        statusError = true
                        statusText = "Configurez d'abord une clé API dans Clés API."
                        isGenerating = false
                        return@launch
                    }
                    val now = System.currentTimeMillis()
                    if (track == YMotionTrack.EXPLAINER) {
                        val html = providerRouter.completeJson(
                            provider = target.first,
                            modelId = target.second,
                            settings = settings,
                            systemPrompt = "Create a sleek interactive animated SVG/HTML/Canvas explainer with Play/Pause and Next/Prev scene controls, dark obsidian (#0B0B0E) & warm gold (#D4AF37) palette, responsive ${if (aspectRatio == "9:16") "9:16 vertical" else "16:9 widescreen"} stage. Output ONLY a single self-contained <!DOCTYPE html> document.",
                            userPrompt = "Topic ($lang): $topic",
                            temperature = 0.5,
                            maxTokens = 4096,
                            timeoutMs = 75_000L,
                        )
                        if (!html.isNullOrBlank()) {
                            val cleanHtml = extractExplainerHtml(html)
                            val entity = YMotionEntity(
                                id = "ym_${UUID.randomUUID().toString().take(8)}",
                                title = topic.take(64),
                                topic = topic,
                                track = track.id,
                                aspectRatio = aspectRatio,
                                language = lang,
                                stage = "ready",
                                scenesJson = "[]",
                                htmlExplainer = cleanHtml,
                                createdAt = now,
                                updatedAt = now,
                            )
                            batch4Repository.upsertYMotion(entity)
                            activeId = entity.id
                            statusText = null
                        } else {
                            statusError = true
                            statusText = "Échec de génération de l'explicatif animé."
                        }
                    } else {
                        val promptSystem = if (track == YMotionTrack.DOCUMENTARY) {
                            "Return ONLY valid JSON: {\"title\":\"...\",\"scenes\":[{\"title\":\"...\",\"narration\":\"...\",\"visualQuery\":\"english archival search keywords\"}]}. Generate 4 concise documentary scenes in $lang."
                        } else {
                            "Return ONLY valid JSON: {\"title\":\"...\",\"scenes\":[{\"title\":\"...\",\"narration\":\"voiceover\",\"cameraPrompt\":\"camera movement & angle\",\"lightingPrompt\":\"lighting & mood\"}]}. Generate 4 cinematic storyboard shots in $lang."
                        }
                        val raw = providerRouter.completeJson(
                            provider = target.first,
                            modelId = target.second,
                            settings = settings,
                            systemPrompt = promptSystem,
                            userPrompt = topic,
                            temperature = 0.45,
                            maxTokens = 1800,
                            timeoutMs = 45_000L,
                        )
                        val scenes = parseScenesJson(raw.orEmpty()).toMutableList()
                        if (scenes.isEmpty()) {
                            statusError = true
                            statusText = "Impossible de parser les scènes générées."
                        } else {
                            if (track == YMotionTrack.DOCUMENTARY) {
                                val pexelsKey = vaultManager.getApiKey(Batch4Repository.PEXELS_VAULT_KEY)
                                scenes.forEachIndexed { idx, s ->
                                    statusText = "Recherche archives scène ${idx + 1}/${scenes.size}…"
                                    val q = s.visualQuery.ifBlank { topic }
                                    val hits = freeMediaClient.searchAll(q, pexelsApiKey = pexelsKey, limitPerSource = 2)
                                    scenes[idx] = s.copy(mediaCandidates = hits)
                                }
                            }
                            val entity = YMotionEntity(
                                id = "ym_${UUID.randomUUID().toString().take(8)}",
                                title = topic.take(64),
                                topic = topic,
                                track = track.id,
                                aspectRatio = aspectRatio,
                                language = lang,
                                stage = "ready",
                                scenesJson = ymJson.encodeToString(scenes),
                                createdAt = now,
                                updatedAt = now,
                            )
                            batch4Repository.upsertYMotion(entity)
                            activeId = entity.id
                            statusText = null
                        }
                    }
                    isGenerating = false
                }
            },
        )
    }

    if (showPexelsDialog) {
        var keyDraft by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showPexelsDialog = false },
            shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
            containerColor = ObsidianCard,
            titleContentColor = TextPrimary,
            title = { Text("Clé API Pexels (optionnelle)") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "Wikimedia Commons, NASA et Internet Archive fonctionnent sans clé. Ajoutez optionnellement votre clé Pexels chiffrée localement.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                    )
                    OutlinedTextField(
                        value = keyDraft,
                        onValueChange = { keyDraft = it },
                        label = { Text("Clé Pexels") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        vaultManager.saveApiKey(Batch4Repository.PEXELS_VAULT_KEY, keyDraft.trim())
                        showPexelsDialog = false
                    },
                ) { Text("Enregistrer", color = GoldPrimary) }
            },
            dismissButton = {
                TextButton(onClick = { showPexelsDialog = false }) { Text("Fermer", color = TextSecondary) }
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun YMotionCreatorSheet(
    onDismiss: () -> Unit,
    onCreate: (String, YMotionTrack, String, String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    var topic by remember { mutableStateOf("") }
    var track by remember { mutableStateOf(YMotionTrack.DOCUMENTARY) }
    var aspectRatio by remember { mutableStateOf("9:16") }
    var lang by remember { mutableStateOf("fr") }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = app.yfactory.nativeapp.theme.YFShapes.Sheet,
        containerColor = app.yfactory.nativeapp.theme.SheetSurface,
        scrimColor = app.yfactory.nativeapp.theme.ScrimColor,
        dragHandle = { app.yfactory.nativeapp.ui.components.YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Nouveau projet YMotion", style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                YMotionTrack.entries.forEach { tr ->
                    val sel = track == tr
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(if (sel) GoldContainer else ObsidianCard)
                            .border(1.dp, if (sel) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                            .clickable { track = tr }
                            .padding(horizontal = 11.dp, vertical = 6.dp),
                    ) {
                        Text(tr.label, style = MaterialTheme.typography.labelSmall, color = if (sel) GoldPrimary else TextSecondary)
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("9:16" to "9:16 Reels", "16:9" to "16:9 YouTube").forEach { (ratio, label) ->
                    val sel = aspectRatio == ratio
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (sel) GoldContainer else ObsidianCard)
                            .border(1.dp, if (sel) GoldPrimary else ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable { aspectRatio = ratio }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(label, style = MaterialTheme.typography.labelMedium, color = if (sel) GoldPrimary else TextSecondary)
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("fr" to "Français", "ar" to "العربية", "en" to "English").forEach { (code, label) ->
                    val sel = lang == code
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(if (sel) GoldPrimary else ObsidianCard)
                            .clickable { lang = code }
                            .padding(horizontal = 12.dp, vertical = 5.dp),
                    ) {
                        Text(label, style = MaterialTheme.typography.labelSmall, color = if (sel) OnGold else TextSecondary)
                    }
                }
            }
            OutlinedTextField(
                value = topic,
                onValueChange = { topic = it },
                label = { Text("Sujet ou idée de vidéo") },
                minLines = 3,
                maxLines = 5,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (topic.isBlank()) GoldPrimary.copy(alpha = 0.5f) else GoldPrimary)
                    .clickable(enabled = topic.isNotBlank()) { onCreate(topic.trim(), track, aspectRatio, lang) },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                Icon(Icons.Rounded.AutoAwesome, null, tint = OnGold, modifier = Modifier.size(17.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text("Générer (${track.label})", style = MaterialTheme.typography.labelLarge, color = OnGold, fontWeight = FontWeight.SemiBold)
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun YMotionDetailScreen(
    item: YMotionEntity,
    settings: AppSettings,
    higgsfieldUrl: String,
    onOpenConnectors: () -> Unit,
    onDelete: () -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val track = YMotionTrack.fromId(item.track)
    val scenes = remember(item.scenesJson) {
        runCatching { ymJson.decodeFromString<List<YMotionSceneItem>>(item.scenesJson) }.getOrDefault(emptyList())
    }

    Column(modifier = Modifier.fillMaxSize().background(ObsidianBg)) {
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
            Column(modifier = Modifier.weight(1f)) {
                Text(item.title, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("${track.label} · ${item.aspectRatio}", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
            }
            if (item.htmlExplainer.isNotBlank()) {
                IconButton(onClick = { shareExplainerHtml(context, item.title, item.htmlExplainer) }) {
                    Icon(Icons.Rounded.Share, "Exporter .html", tint = GoldPrimary, modifier = Modifier.size(18.dp))
                }
            }
            IconButton(onClick = onDelete) {
                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(18.dp))
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        if (track == YMotionTrack.EXPLAINER && item.htmlExplainer.isNotBlank()) {
            var webViewRef by remember { mutableStateOf<WebView?>(null) }
            DisposableEffect(Unit) {
                onDispose {
                    webViewRef?.apply {
                        runCatching { stopLoading() }
                        runCatching { onPause() }
                        runCatching { loadUrl("about:blank") }
                        runCatching { clearHistory() }
                        runCatching { removeAllViews() }
                        runCatching { destroy() }
                    }
                    webViewRef = null
                }
            }
            AndroidView(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        setBackgroundColor(android.graphics.Color.parseColor("#0B0B0E"))
                        this.settings.javaScriptEnabled = true
                        this.settings.domStorageEnabled = true
                        this.settings.allowFileAccess = false
                        this.settings.allowContentAccess = false
                        this.settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                        webViewClient = WebViewClient()
                        loadDataWithBaseURL("about:blank", item.htmlExplainer, "text/html", "UTF-8", null)
                        webViewRef = this
                    }
                },
            )
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (track == YMotionTrack.STORYBOARD) {
                    item(key = "bridge_row") {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(GoldContainer)
                                    .border(1.dp, GoldPrimary, RoundedCornerShape(10.dp))
                                    .clickable {
                                        val promptAll = scenes.joinToString("\n\n") { "Shot ${it.index}: ${it.cameraPrompt} | ${it.lightingPrompt}" }
                                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                        cm?.setPrimaryClip(ClipData.newPlainText("Higgsfield Storyboard", promptAll))
                                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(higgsfieldUrl))) }
                                    }
                                    .padding(vertical = 10.dp),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Rounded.OpenInNew, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Higgsfield", style = MaterialTheme.typography.labelMedium, color = GoldPrimary, fontWeight = FontWeight.SemiBold)
                            }
                            Row(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianCard)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .clickable { onOpenConnectors() }
                                    .padding(vertical = 10.dp),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Rounded.Movie, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Google Flow MCP", style = MaterialTheme.typography.labelMedium, color = TextPrimary, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
                items(scenes, key = { it.index }) { scene ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Scène ${scene.index} · ${scene.title}", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary, modifier = Modifier.weight(1f))
                            IconButton(
                                onClick = {
                                    val txt = "${scene.narration}\n${scene.cameraPrompt} ${scene.lightingPrompt}".trim()
                                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                    cm?.setPrimaryClip(ClipData.newPlainText("Scène ${scene.index}", txt))
                                },
                                modifier = Modifier.size(28.dp),
                            ) {
                                Icon(Icons.Rounded.ContentCopy, "Copier", tint = TextSecondary, modifier = Modifier.size(15.dp))
                            }
                        }
                        Text(scene.narration, style = MaterialTheme.typography.bodySmall, color = TextPrimary)
                        if (scene.cameraPrompt.isNotBlank()) {
                            Text("Caméra : ${scene.cameraPrompt}", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                        }
                        if (scene.lightingPrompt.isNotBlank()) {
                            Text("Lumière : ${scene.lightingPrompt}", style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                        }
                        if (scene.mediaCandidates.isNotEmpty()) {
                            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                            Text("${scene.mediaCandidates.size} source(s) archive libre :", style = MaterialTheme.typography.labelSmall, color = StatusGreen)
                            scene.mediaCandidates.take(4).forEach { cand ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(ObsidianRaised)
                                        .clickable {
                                            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(cand.url))) }
                                        }
                                        .padding(horizontal = 9.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(cand.title, style = MaterialTheme.typography.labelSmall, color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(cand.credit.ifBlank { cand.source }, style = MaterialTheme.typography.labelSmall, color = TextTertiary, maxLines = 1)
                                    }
                                    Icon(Icons.Rounded.OpenInNew, null, tint = GoldPrimary, modifier = Modifier.size(14.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun parseScenesJson(raw: String): List<YMotionSceneItem> {
    val clean = raw.trim().removePrefix("```json").removePrefix("```").removeSuffix("```").trim()
    val start = clean.indexOf('{')
    val end = clean.lastIndexOf('}')
    if (start < 0 || end <= start) return emptyList()
    return runCatching {
        val obj = ymJson.parseToJsonElement(clean.substring(start, end + 1)).jsonObject
        obj["scenes"]?.jsonArray?.mapIndexed { idx, el ->
            val s = el.jsonObject
            YMotionSceneItem(
                index = idx + 1,
                title = s["title"]?.jsonPrimitive?.contentOrNull ?: "Scène ${idx + 1}",
                narration = s["narration"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                visualQuery = s["visualQuery"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                cameraPrompt = s["cameraPrompt"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                lightingPrompt = s["lightingPrompt"]?.jsonPrimitive?.contentOrNull.orEmpty(),
            )
        }.orEmpty()
    }.getOrDefault(emptyList())
}

private fun extractExplainerHtml(raw: String): String {
    val trimmed = raw.trim()
    val fenced = Regex("```(?:html)?\\s*([\\s\\S]*?)```", RegexOption.IGNORE_CASE).find(trimmed)
    val candidate = fenced?.groupValues?.get(1)?.trim() ?: trimmed
    val docStart = candidate.indexOf("<!DOCTYPE", ignoreCase = true)
    return if (docStart >= 0) candidate.substring(docStart) else candidate
}

private fun shareExplainerHtml(context: Context, title: String, html: String) {
    val safeName = title.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').take(36).ifEmpty { "ymotion" }
    runCatching {
        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        val file = File(dir, "$safeName.html")
        file.writeText(html, Charsets.UTF_8)
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/html"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Exporter explicatif HTML"))
    }
}
