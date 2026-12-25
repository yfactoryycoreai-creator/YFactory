package app.yfactory.nativeapp.ui.tools

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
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
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Animation
import androidx.compose.material.icons.rounded.Apps
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Campaign
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.MiniAppEntity
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.theme.CodeBlockBg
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
import java.io.File
import java.util.UUID

enum class YAppMode(val id: String, val label: String, val icon: ImageVector) {
    APP("app", "Mini-App", Icons.Rounded.Apps),
    AD("ad", "Pub HTML", Icons.Rounded.Campaign),
    MOTION("motion", "Motion HTML", Icons.Rounded.Animation);

    companion object {
        fun fromId(id: String?): YAppMode = entries.firstOrNull { it.id == id } ?: APP
    }
}

private data class YAppStarter(
    val title: String,
    val mode: YAppMode,
    val prompt: String,
)

private val STARTER_TEMPLATES = listOf(
    YAppStarter(
        "Suivi des dépenses",
        YAppMode.APP,
        "Crée une mini-application mobile de suivi des dépenses quotidiennes avec ajout rapide (montant, catégorie, note, date), totaux jour/mois, répartition par catégorie et sauvegarde localStorage.",
    ),
    YAppStarter(
        "Habitudes & Tâches",
        YAppMode.APP,
        "Crée une mini-application de suivi des habitudes et des tâches avec séries (streaks), liste de tâches rapide, barre de progression et sauvegarde localStorage.",
    ),
    YAppStarter(
        "Flashcards",
        YAppMode.APP,
        "Crée une mini-application de cartes mémoire (Flashcards) avec paquets, ajout de questions/réponses, retournement animé au toucher, auto-évaluation (À revoir / Bien / Facile) et sauvegarde localStorage.",
    ),
    YAppStarter(
        "Générateur de factures",
        YAppMode.APP,
        "Crée une mini-application de création rapide de factures freelance avec infos client, lignes (description, quantité, prix), calcul automatique HT/TVA/remise/TTC, historique localStorage et vue imprimable propre.",
    ),
    YAppStarter(
        "Publicité HTML (Ads en HTML)",
        YAppMode.AD,
        "Crée une publicité HTML interactive premium mobile-first (format story/vertical) avec typographie élégante noir et or, compte à rebours, bénéfices clés et bouton CTA animé.",
    ),
)

@Composable
fun YAppsScreen(
    settings: AppSettings,
    studioRepository: StudioRepository,
    providerRouter: AiProviderRouter,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val apps by studioRepository.observeMiniApps().collectAsState(initial = emptyList())
    var filterMode by remember { mutableStateOf<YAppMode?>(null) }
    var activeAppId by remember { mutableStateOf<String?>(null) }
    var showCreator by remember { mutableStateOf(false) }
    var isGenerating by remember { mutableStateOf(false) }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var statusError by remember { mutableStateOf(false) }

    val activeApp = remember(apps, activeAppId) { apps.firstOrNull { it.id == activeAppId } }
    val filtered = remember(apps, filterMode) {
        if (filterMode == null) apps else apps.filter { it.mode == filterMode!!.id }
    }

    if (activeApp != null) {
        var confirmDeleteActiveApp by remember(activeApp.id) { mutableStateOf(false) }
        YAppDetailScreen(
            app = activeApp,
            settings = settings,
            studioRepository = studioRepository,
            providerRouter = providerRouter,
            onBack = { activeAppId = null },
            onDelete = { confirmDeleteActiveApp = true },
        )
        if (confirmDeleteActiveApp) {
            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                title = "Supprimer « ${activeApp.title} » ?",
                message = "Cette mini-application YApps sera définitivement supprimée.",
                onDismiss = { confirmDeleteActiveApp = false },
                onConfirm = {
                    confirmDeleteActiveApp = false
                    val id = activeApp.id
                    activeAppId = null
                    scope.launch { studioRepository.deleteMiniApp(id) }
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
                    text = "YApps",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                Text(
                    text = "Mini-Apps · Ads HTML · Motion SVG",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                )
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

        // Filter pills (FlowRow prevents horizontal clipping of "Motion HTML" on 360dp viewports)
        @OptIn(ExperimentalLayoutApi::class)
        FlowRow(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            YAppFilterPill("Tous (${apps.size})", filterMode == null) { filterMode = null }
            YAppMode.entries.forEach { m ->
                val count = apps.count { it.mode == m.id }
                YAppFilterPill("${m.label} ($count)", filterMode == m) { filterMode = m }
            }
        }

        if (isGenerating) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(GoldContainer)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = GoldPrimary)
                Text("Génération de l'artefact HTML en cours…", style = MaterialTheme.typography.labelMedium, color = TextPrimary)
            }
        }

        if (!statusMessage.isNullOrBlank()) {
            Text(
                text = statusMessage.orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = if (statusError) StatusRed else StatusGreen,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
            )
        }

        if (filtered.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize().padding(20.dp), contentAlignment = Alignment.Center) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(18.dp))
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Rounded.Apps, null, tint = GoldPrimary, modifier = Modifier.size(32.dp))
                    Text("Aucune YApp enregistrée", style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                    Text(
                        text = "Créez une mini-app interactive, une publicité HTML ou une animation SVG exécutée dans une sandbox isolée à la demande.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                    )
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(12.dp))
                            .background(GoldPrimary)
                            .clickable { showCreator = true }
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(16.dp))
                        Text("Nouvelle YApp", style = MaterialTheme.typography.labelLarge, color = OnGold, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(filtered, key = { it.id }) { item ->
                    val mode = YAppMode.fromId(item.mode)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .clickable { activeAppId = item.id }
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(GoldContainer),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(mode.icon, null, tint = GoldPrimary, modifier = Modifier.size(20.dp))
                        }
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = item.title,
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = "${mode.label} · ${item.description.ifBlank { item.prompt }}",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        var confirmDeleteItem by remember(item.id) { mutableStateOf(false) }
                        IconButton(
                            onClick = { confirmDeleteItem = true },
                            modifier = Modifier.size(34.dp),
                        ) {
                            Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = TextTertiary, modifier = Modifier.size(18.dp))
                        }
                        if (confirmDeleteItem) {
                            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                title = "Supprimer « ${item.title} » ?",
                                message = "Cette mini-application YApps sera définitivement supprimée.",
                                onDismiss = { confirmDeleteItem = false },
                                onConfirm = {
                                    confirmDeleteItem = false
                                    scope.launch { studioRepository.deleteMiniApp(item.id) }
                                },
                            )
                        }
                    }
                }
                item(key = "yapps_bottom") { Spacer(modifier = Modifier.height(20.dp)) }
            }
        }
    }

    if (showCreator) {
        YAppCreatorSheet(
            onDismiss = { showCreator = false },
            onCreate = { title, mode, prompt ->
                showCreator = false
                isGenerating = true
                statusMessage = null
                scope.launch {
                    val target = providerRouter.resolveBestChatTarget(settings)
                    if (target == null) {
                        statusError = true
                        statusMessage = "Configurez d'abord une clé API dans Provider Center."
                        isGenerating = false
                        return@launch
                    }
                    val html = providerRouter.completeJson(
                        provider = target.first,
                        modelId = target.second,
                        settings = settings,
                        systemPrompt = buildYAppSystemPrompt(mode),
                        userPrompt = prompt,
                        temperature = 0.55,
                        maxTokens = 4096,
                        timeoutMs = 75_000L,
                    )
                    if (!html.isNullOrBlank()) {
                        val cleaned = extractHtmlDocument(html)
                        val now = System.currentTimeMillis()
                        val entity = MiniAppEntity(
                            id = UUID.randomUUID().toString(),
                            title = title.ifBlank { mode.label },
                            description = prompt.take(120),
                            mode = mode.id,
                            htmlCode = cleaned,
                            prompt = prompt,
                            isPinned = false,
                            createdAt = now,
                            updatedAt = now,
                        )
                        studioRepository.upsertMiniApp(entity)
                        activeAppId = entity.id
                        statusError = false
                        statusMessage = null
                    } else {
                        statusError = true
                        statusMessage = "Échec de génération HTML (${target.first.shortName})."
                    }
                    isGenerating = false
                }
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun YAppCreatorSheet(
    onDismiss: () -> Unit,
    onCreate: (String, YAppMode, String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    var title by remember { mutableStateOf("") }
    var mode by remember { mutableStateOf(YAppMode.APP) }
    var prompt by remember { mutableStateOf("") }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = app.yfactory.nativeapp.theme.YFShapes.Sheet,
        containerColor = app.yfactory.nativeapp.theme.SheetSurface,
        scrimColor = app.yfactory.nativeapp.theme.ScrimColor,
        dragHandle = { app.yfactory.nativeapp.ui.components.YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Nouvelle YApp / Artefact HTML",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
            )

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                YAppMode.entries.forEach { m ->
                    YAppFilterPill(m.label, mode == m) { mode = m }
                }
            }

            Text("Modèles rapides", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                STARTER_TEMPLATES.forEach { tpl ->
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable {
                                title = tpl.title
                                mode = tpl.mode
                                prompt = tpl.prompt
                            }
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                    ) {
                        Text(tpl.title, style = MaterialTheme.typography.labelSmall, color = TextPrimary)
                    }
                }
            }

            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                label = { Text("Titre") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
            )

            OutlinedTextField(
                value = prompt,
                onValueChange = { prompt = it },
                label = { Text("Décrivez la mini-app, pub HTML ou animation…") },
                minLines = 3,
                maxLines = 6,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (prompt.isBlank()) GoldPrimary.copy(alpha = 0.5f) else GoldPrimary)
                    .clickable(enabled = prompt.isNotBlank()) { onCreate(title.trim(), mode, prompt.trim()) },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                Icon(Icons.Rounded.AutoAwesome, null, tint = OnGold, modifier = Modifier.size(17.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text("Générer avec l'IA", style = MaterialTheme.typography.labelLarge, color = OnGold, fontWeight = FontWeight.SemiBold)
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
private fun YAppDetailScreen(
    app: MiniAppEntity,
    settings: AppSettings,
    studioRepository: StudioRepository,
    providerRouter: AiProviderRouter,
    onBack: () -> Unit,
    onDelete: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var showCodeTab by remember { mutableStateOf(false) }
    var htmlCode by remember(app.id, app.htmlCode) { mutableStateOf(app.htmlCode) }
    var editPrompt by remember { mutableStateOf("") }
    var isUpdating by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var statusError by remember { mutableStateOf(false) }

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
                text = app.title,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            IconButton(onClick = {
                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                cm?.setPrimaryClip(ClipData.newPlainText(app.title, htmlCode))
                statusError = false
                statusText = "HTML copié."
            }) {
                Icon(Icons.Rounded.ContentCopy, "Copier HTML", tint = TextSecondary, modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = { exportHtmlFile(context, app.title, htmlCode) }) {
                Icon(Icons.Rounded.Share, "Exporter .html", tint = GoldPrimary, modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = onDelete) {
                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(18.dp))
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Aperçu | Code switcher
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .padding(horizontal = 14.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            listOf(false to ("Aperçu" to Icons.Rounded.Visibility), true to ("Code" to Icons.Rounded.Code)).forEach { (isCode, meta) ->
                val selected = showCodeTab == isCode
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (selected) GoldContainer else ObsidianCard)
                        .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(10.dp))
                        .clickable { showCodeTab = isCode }
                        .padding(vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(meta.second, null, tint = if (selected) GoldPrimary else TextSecondary, modifier = Modifier.size(15.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = meta.first,
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium),
                        color = if (selected) GoldPrimary else TextSecondary,
                    )
                }
            }
        }

        if (!statusText.isNullOrBlank()) {
            Text(
                text = statusText.orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = if (statusError) StatusRed else StatusGreen,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp),
            )
        }

        // Main viewport: isolated WebView ONLY mounted while Aperçu tab is active
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            if (showCodeTab) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(CodeBlockBg)
                        .verticalScroll(rememberScrollState())
                        .horizontalScroll(rememberScrollState())
                        .padding(12.dp),
                ) {
                    Text(
                        text = htmlCode,
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontFamily = FontFamily.Monospace,
                            color = TextPrimary,
                        ),
                    )
                }
            } else {
                SandboxedHtmlPreview(
                    html = htmlCode,
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }

        // AI follow-up iteration bar
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = editPrompt,
                onValueChange = { editPrompt = it },
                placeholder = { Text("Modifier avec l'IA…", style = MaterialTheme.typography.bodySmall) },
                singleLine = true,
                modifier = Modifier.weight(1f),
                shape = RoundedCornerShape(12.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = GoldPrimary,
                    unfocusedBorderColor = ObsidianBorder,
                    focusedContainerColor = ObsidianCard,
                    unfocusedContainerColor = ObsidianCard,
                    cursorColor = GoldPrimary,
                ),
            )
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (isUpdating || editPrompt.isBlank()) ObsidianRaised else GoldPrimary)
                    .clickable(enabled = !isUpdating && editPrompt.isNotBlank()) {
                        val instruction = editPrompt.trim()
                        editPrompt = ""
                        isUpdating = true
                        statusText = "Mise à jour IA en cours…"
                        statusError = false
                        scope.launch {
                            val target = providerRouter.resolveBestChatTarget(settings)
                            if (target == null) {
                                statusError = true
                                statusText = "Configurez une clé API dans Provider Center."
                            } else {
                                val updated = providerRouter.completeJson(
                                    provider = target.first,
                                    modelId = target.second,
                                    settings = settings,
                                    systemPrompt = "You are updating a single self-contained HTML/CSS/JS artifact. Return ONLY the complete updated HTML document starting with <!DOCTYPE html>.",
                                    userPrompt = "Current HTML:\n```html\n$htmlCode\n```\n\nRequested change: $instruction",
                                    temperature = 0.45,
                                    maxTokens = 4096,
                                    timeoutMs = 75_000L,
                                )
                                if (!updated.isNullOrBlank()) {
                                    val cleaned = extractHtmlDocument(updated)
                                    htmlCode = cleaned
                                    studioRepository.upsertMiniApp(
                                        app.copy(htmlCode = cleaned, updatedAt = System.currentTimeMillis()),
                                    )
                                    statusError = false
                                    statusText = "YApp mise à jour (${target.first.shortName})."
                                } else {
                                    statusError = true
                                    statusText = "Échec de la mise à jour."
                                }
                            }
                            isUpdating = false
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                if (isUpdating) {
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = GoldPrimary)
                } else {
                    Icon(
                        Icons.AutoMirrored.Rounded.Send,
                        "Appliquer",
                        tint = if (editPrompt.isBlank()) TextTertiary else OnGold,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun SandboxedHtmlPreview(
    html: String,
    modifier: Modifier = Modifier,
) {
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
        modifier = modifier,
        factory = { ctx ->
            WebView(ctx).apply {
                setBackgroundColor(android.graphics.Color.parseColor("#0B0B0E"))
                settings.apply {
                    javaScriptEnabled = true
                    domStorageEnabled = true
                    allowFileAccess = false
                    allowContentAccess = false
                    @Suppress("DEPRECATION")
                    allowFileAccessFromFileURLs = false
                    @Suppress("DEPRECATION")
                    allowUniversalAccessFromFileURLs = false
                    mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    loadWithOverviewMode = true
                    useWideViewPort = true
                    builtInZoomControls = false
                }
                webViewClient = WebViewClient()
                tag = html.hashCode()
                loadDataWithBaseURL("about:blank", html, "text/html", "UTF-8", null)
                webViewRef = this
            }
        },
        update = { wv ->
            if (wv.tag != html.hashCode()) {
                wv.tag = html.hashCode()
                wv.loadDataWithBaseURL("about:blank", html, "text/html", "UTF-8", null)
            }
        },
    )
}

@Composable
private fun YAppFilterPill(label: String, selected: Boolean, onClick: () -> Unit) {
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

private fun buildYAppSystemPrompt(mode: YAppMode): String {
    val specific = when (mode) {
        YAppMode.APP -> "Create a polished, interactive, mobile-first single-file HTML/CSS/JS mini-app that works completely offline using localStorage for persistence if needed."
        YAppMode.AD -> "Create a stunning, high-converting interactive HTML product ad / promotional banner designed for mobile screens with clean typography, subtle CSS motion, and an engaging CTA."
        YAppMode.MOTION -> "Create a smooth 60fps looping HTML/CSS/SVG motion graphic animation with crisp dark obsidian + warm gold styling, responsive centered layout, and zero external CDN dependencies."
    }
    return "$specific Output ONLY a single self-contained HTML document starting with <!DOCTYPE html>. Zero external scripts, zero markdown fences, zero explanations."
}

private fun extractHtmlDocument(raw: String): String {
    val trimmed = raw.trim()
    val fenced = Regex("```(?:html)?\\s*([\\s\\S]*?)```", RegexOption.IGNORE_CASE).find(trimmed)
    val candidate = fenced?.groupValues?.get(1)?.trim() ?: trimmed
    val docStart = candidate.indexOf("<!DOCTYPE", ignoreCase = true)
        .takeIf { it >= 0 } ?: candidate.indexOf("<html", ignoreCase = true)
    return if (docStart >= 0) candidate.substring(docStart).trim() else candidate
}

private fun exportHtmlFile(context: Context, title: String, html: String) {
    val safeName = title.lowercase()
        .replace(Regex("[^a-z0-9\\u0600-\\u06FF]+"), "-")
        .trim('-')
        .take(40)
        .ifEmpty { "yapp" }
    runCatching {
        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        val file = File(dir, "$safeName.html")
        file.writeText(html, Charsets.UTF_8)
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/html"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(send, "Exporter HTML (.html)"))
    }.onFailure {
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, html)
        }
        context.startActivity(Intent.createChooser(send, "Partager code HTML"))
    }
}
