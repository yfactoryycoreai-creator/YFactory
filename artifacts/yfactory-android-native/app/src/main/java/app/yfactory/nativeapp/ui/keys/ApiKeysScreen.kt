package app.yfactory.nativeapp.ui.keys

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.NetworkCheck
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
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
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.CustomEndpointEntity
import app.yfactory.nativeapp.data.local.PingHistoryEntity
import app.yfactory.nativeapp.data.local.ProviderKeyEntity
import app.yfactory.nativeapp.data.local.ProviderRepository
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.model.CatalogProtocol
import app.yfactory.nativeapp.data.model.CatalogProvider
import app.yfactory.nativeapp.data.model.ProviderCatalog
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.ConnectionTestResult
import app.yfactory.nativeapp.data.remote.FailoverChainEntry
import app.yfactory.nativeapp.data.remote.ProviderRouter
import app.yfactory.nativeapp.data.remote.ProviderRoutingConfig
import app.yfactory.nativeapp.data.remote.RoutingTaskType
import app.yfactory.nativeapp.data.remote.TaskRouteTarget
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.LocalUiStrings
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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private enum class ProviderTab { OFFICIAL, CUSTOM, ROUTING }
private enum class CapFilter(val label: String) { ALL("Tous"), CHAT("Chat"), CODE("Code"), IMAGE("Image") }
private enum class StatusFilter(val label: String) { NONE("Tous"), FREE("Free"), PAID("Paid"), CHAT_ON("Enabled In Chat") }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ApiKeysScreen(
    settings: AppSettings,
    configuredProviders: Set<String>,
    vaultManager: VaultManager,
    providerRepository: ProviderRepository? = null,
    providerRouter: AiProviderRouter? = null,
    onSaveKey: (AiProvider, String) -> Unit,
    onDeleteKey: (AiProvider) -> Unit,
    onSaveBaseUrl: (AiProvider, String) -> Unit,
    onAddCustomModel: (AiProvider, String) -> Unit,
    onSaveRoutingConfig: (ProviderRoutingConfig) -> Unit = {},
    onActivateModel: (AiProvider, String) -> Unit = { _, _ -> },
    onTestConnection: suspend (AiProvider, String?, String) -> ConnectionTestResult,
    onLoadLiveModels: suspend (AiProvider, String?, String) -> Result<Int>,
    onBack: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    var activeTab by rememberSaveable { mutableStateOf(ProviderTab.OFFICIAL) }
    var searchQuery by remember { mutableStateOf("") }
    var capFilter by remember { mutableStateOf(CapFilter.ALL) }
    var statusFilter by remember { mutableStateOf(StatusFilter.NONE) }
    var advancedView by rememberSaveable { mutableStateOf(false) }
    var expandedProviderId by remember { mutableStateOf<String?>(null) }
    var showHowItConnects by rememberSaveable { mutableStateOf(false) }

    var syncingAll by remember { mutableStateOf(false) }
    var syncNotice by remember { mutableStateOf<String?>(null) }
    var showPingSheet by remember { mutableStateOf(false) }
    var pingRunning by remember { mutableStateOf(false) }

    var showEndpointDialog by remember { mutableStateOf(false) }
    var editingEndpoint by remember { mutableStateOf<CustomEndpointEntity?>(null) }

    val dbKeys by (providerRepository?.observeAllProviderKeys()?.collectAsState(initial = emptyList())
        ?: remember { mutableStateOf(emptyList()) })
    val customEndpoints by (providerRepository?.observeCustomEndpoints()?.collectAsState(initial = emptyList())
        ?: remember { mutableStateOf(emptyList()) })
    val pingHistory by (providerRepository?.observePingHistory()?.collectAsState(initial = emptyList())
        ?: remember { mutableStateOf(emptyList()) })

    val keysByProvider = remember(dbKeys) { dbKeys.groupBy { ProviderCatalog.normalizeId(it.providerId) } }
    val allConfiguredIds = remember(configuredProviders, dbKeys) {
        val fromLegacy = configuredProviders.map { ProviderCatalog.normalizeId(it) }.toSet()
        val fromDb = dbKeys.filter { it.isEnabled }.map { ProviderCatalog.normalizeId(it.providerId) }.toSet()
        fromLegacy + fromDb
    }
    val avgLatencyByProvider = remember(pingHistory) {
        pingHistory.filter { it.success && it.latencyMs > 0L }
            .groupBy { ProviderCatalog.normalizeId(it.providerId) }
            .mapValues { (_, list) -> list.map { it.latencyMs }.average().toLong() }
    }
    val recommendations = remember(allConfiguredIds, avgLatencyByProvider) {
        ProviderRouter.recommendProviders(allConfiguredIds, avgLatencyByProvider)
    }

    val filteredProviders = remember(searchQuery, capFilter, statusFilter, keysByProvider, allConfiguredIds) {
        val q = searchQuery.trim().lowercase()
        ProviderCatalog.ALL_PROVIDERS.filter { p ->
            if (q.isNotEmpty()) {
                val hay = "${p.name} ${p.id} ${p.shortDescription} ${p.capabilities.joinToString(" ")}".lowercase()
                if (!hay.contains(q)) return@filter false
            }
            when (capFilter) {
                CapFilter.CHAT -> if (!p.supportsChat) return@filter false
                CapFilter.CODE -> if (!p.supportsCode) return@filter false
                CapFilter.IMAGE -> if (!p.supportsImage) return@filter false
                CapFilter.ALL -> Unit
            }
            when (statusFilter) {
                StatusFilter.FREE -> if (!p.hasFreeTier) return@filter false
                StatusFilter.PAID -> if (!p.isPaid) return@filter false
                StatusFilter.CHAT_ON -> {
                    val hasChatKey = keysByProvider[p.id].orEmpty().any { it.isEnabled && it.isEnabledInChat } ||
                        (p.id in allConfiguredIds && p.supportsChat)
                    if (!hasChatKey) return@filter false
                }
                StatusFilter.NONE -> Unit
            }
            true
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        // Header with live catalog counters
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp)
                .background(ObsidianSurface)
                .border(0.5.dp, ObsidianBorder)
                .padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, strings.back, tint = TextPrimary)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = strings.providerCenter,
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    maxLines = 1,
                )
                Text(
                    text = "${ProviderCatalog.TOTAL_PROVIDERS} fournisseurs · ${ProviderCatalog.TOTAL_MODELS} modèles · ${allConfiguredIds.size} actif(s)",
                    style = MaterialTheme.typography.labelSmall,
                    color = GoldPrimary,
                    maxLines = 1,
                )
            }
            IconButton(
                onClick = { showPingSheet = true },
            ) {
                Icon(Icons.Rounded.Speed, "Ping & Historique", tint = GoldPrimary)
            }
        }

        // 3 Exact Tabs: Officiels | URL perso | Routage
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            listOf(
                ProviderTab.OFFICIAL to strings.tabOfficial,
                ProviderTab.CUSTOM to strings.tabCustomUrl,
                ProviderTab.ROUTING to strings.tabRouting,
            ).forEach { (tab, label) ->
                val selected = activeTab == tab
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (selected) GoldPrimary else ObsidianCard)
                        .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(10.dp))
                        .clickable { activeTab = tab }
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = label,
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = if (selected) OnGold else TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        when (activeTab) {
            ProviderTab.OFFICIAL -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    // Collapsible Zero-Server BYOK info card matching original YFactory
                    item(key = "how_it_connects") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp)),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { showHowItConnects = !showHowItConnects }
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(28.dp)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(GoldContainer),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Rounded.Security, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                                }
                                Text(
                                    text = "Comment YFactory se connecte (Zero-Server BYOK)",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Icon(
                                    imageVector = if (showHowItConnects) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                    contentDescription = null,
                                    tint = TextTertiary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            AnimatedVisibility(visible = showHowItConnects) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(ObsidianSurface)
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Text(
                                        text = "• Appels HTTPS directs depuis votre téléphone vers le fournisseur (aucun serveur relais YFactory).",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = TextSecondary,
                                    )
                                    Text(
                                        text = "• Clés chiffrées localement en AES-256-GCM via AndroidKeyStore (Coffre v2).",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = TextSecondary,
                                    )
                                    Text(
                                        text = "• Google et Gemini sont unifiés dans une seule carte « Google Gemini » : toute clé existante reste active automatiquement.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = GoldPrimary.copy(alpha = 0.9f),
                                    )
                                }
                            }
                        }
                    }

                    // Action strip: Sync All Models + Basic/Advanced toggle + Ping button
                    item(key = "actions") {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(GoldContainer)
                                    .border(1.dp, GoldPrimary.copy(alpha = 0.45f), RoundedCornerShape(10.dp))
                                    .clickable(enabled = !syncingAll) {
                                        syncingAll = true
                                        syncNotice = null
                                        scope.launch {
                                            var okCount = 0
                                            var totalLoaded = 0
                                            var failCount = 0
                                            for (pId in allConfiguredIds) {
                                                val aiP = ProviderCatalog.resolveAiProvider(pId) ?: continue
                                                if (!aiP.supportsLiveModelFetch) continue
                                                val res = onLoadLiveModels(aiP, null, settings.effectiveBaseUrl(aiP))
                                                res.onSuccess { c -> okCount++; totalLoaded += c }
                                                    .onFailure { failCount++ }
                                            }
                                            syncNotice = if (allConfiguredIds.isEmpty()) {
                                                "Ajoutez d'abord une clé API pour synchroniser les modèles."
                                            } else {
                                                "$totalLoaded modèle(s) synchronisés sur $okCount fournisseur(s)" +
                                                    if (failCount > 0) " ($failCount ignoré(s))" else "."
                                            }
                                            syncingAll = false
                                        }
                                    }
                                    .padding(horizontal = 10.dp, vertical = 9.dp),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                if (syncingAll) {
                                    CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp, color = GoldPrimary)
                                } else {
                                    Icon(Icons.Rounded.Refresh, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
                                }
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Sync All Models", style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary, maxLines = 1)
                            }
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianCard)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .clickable { advancedView = !advancedView }
                                    .padding(horizontal = 12.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Icon(Icons.Rounded.Tune, null, tint = if (advancedView) GoldPrimary else TextSecondary, modifier = Modifier.size(15.dp))
                                Text(
                                    text = if (advancedView) "Advanced" else "Basic",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (advancedView) GoldPrimary else TextSecondary,
                                )
                            }
                        }
                        syncNotice?.let { msg ->
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(msg, style = MaterialTheme.typography.labelSmall, color = StatusGreen)
                        }
                    }

                    // Smart Provider Recommendation card
                    item(key = "smart_rec") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(ObsidianCard)
                                .border(1.dp, GoldPrimary.copy(alpha = 0.25f), RoundedCornerShape(14.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(Icons.Rounded.AutoAwesome, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                                Text("Recommandation intelligente", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                                Spacer(modifier = Modifier.weight(1f))
                                Text("Ping", style = MaterialTheme.typography.labelSmall, color = GoldPrimary, modifier = Modifier.clickable { showPingSheet = true })
                            }
                            if (recommendations.isEmpty()) {
                                Text(
                                    text = "Ajoutez une clé Gemini, OpenRouter ou Groq (Free Tier) pour activer le classement par latence et disponibilité.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextSecondary,
                                )
                            } else {
                                Row(
                                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    recommendations.forEach { rec ->
                                        Column(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(ObsidianSurface)
                                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                                .clickable { expandedProviderId = rec.providerId }
                                                .padding(horizontal = 10.dp, vertical = 7.dp),
                                        ) {
                                            Text(rec.providerName, style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)
                                            Text(rec.modelId.take(22), style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp), color = TextPrimary, maxLines = 1)
                                            Text(rec.reason, style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp), color = TextTertiary)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Search + Filter Chips
                    item(key = "filters") {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = searchQuery,
                                onValueChange = { searchQuery = it },
                                placeholder = { Text("Rechercher parmi ${ProviderCatalog.TOTAL_PROVIDERS} fournisseurs...", color = TextTertiary) },
                                leadingIcon = { Icon(Icons.Rounded.Search, null, tint = TextTertiary, modifier = Modifier.size(18.dp)) },
                                trailingIcon = {
                                    if (searchQuery.isNotEmpty()) {
                                        IconButton(onClick = { searchQuery = "" }) {
                                            Icon(Icons.Rounded.Close, null, tint = TextTertiary, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(12.dp),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = GoldPrimary,
                                    unfocusedBorderColor = ObsidianBorder,
                                    focusedContainerColor = ObsidianCard,
                                    unfocusedContainerColor = ObsidianCard,
                                    cursorColor = GoldPrimary,
                                ),
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                CapFilter.entries.forEach { cf ->
                                    SmallChip(cf.label, capFilter == cf) { capFilter = cf }
                                }
                                Spacer(modifier = Modifier.width(6.dp))
                                StatusFilter.entries.filter { it != StatusFilter.NONE }.forEach { sf ->
                                    SmallChip(sf.label, statusFilter == sf) {
                                        statusFilter = if (statusFilter == sf) StatusFilter.NONE else sf
                                    }
                                }
                            }
                        }
                    }

                    items(filteredProviders, key = { it.id }) { provider ->
                        val pKeys = keysByProvider[provider.id].orEmpty()
                        val isConfigured = provider.id in allConfiguredIds || pKeys.isNotEmpty()
                        val avgLat = avgLatencyByProvider[provider.id]
                        OfficialProviderCard(
                            provider = provider,
                            keys = pKeys,
                            isConfigured = isConfigured,
                            avgLatencyMs = avgLat,
                            advancedView = advancedView,
                            expanded = expandedProviderId == provider.id,
                            settings = settings,
                            vaultManager = vaultManager,
                            providerRepository = providerRepository,
                            providerRouter = providerRouter,
                            onToggleExpand = {
                                expandedProviderId = if (expandedProviderId == provider.id) null else provider.id
                            },
                            onSaveLegacyKey = { aiP, key -> onSaveKey(aiP, key) },
                            onDeleteLegacyKey = { aiP -> onDeleteKey(aiP) },
                            onSaveBaseUrl = onSaveBaseUrl,
                            onAddCustomModel = onAddCustomModel,
                            onActivateModel = onActivateModel,
                            onTestConnection = onTestConnection,
                            onLoadLiveModels = onLoadLiveModels,
                            onOpenDocs = { url ->
                                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                            },
                        )
                    }
                }
            }

            ProviderTab.CUSTOM -> {
                CustomEndpointsTab(
                    endpoints = customEndpoints,
                    vaultManager = vaultManager,
                    providerRepository = providerRepository,
                    providerRouter = providerRouter,
                    onCreate = { editingEndpoint = null; showEndpointDialog = true },
                    onEdit = { editingEndpoint = it; showEndpointDialog = true },
                )
            }

            ProviderTab.ROUTING -> {
                RoutingTab(
                    config = settings.routingConfig,
                    configuredIds = allConfiguredIds,
                    onSave = onSaveRoutingConfig,
                )
            }
        }
    }

    if (showEndpointDialog && providerRepository != null) {
        CustomEndpointDialog(
            existing = editingEndpoint,
            vaultManager = vaultManager,
            providerRepository = providerRepository,
            onDismiss = { showEndpointDialog = false },
        )
    }

    if (showPingSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showPingSheet = false },
            sheetState = sheetState,
            containerColor = ObsidianSurface,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.NetworkCheck, null, tint = GoldPrimary)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Comparaison Ping & Historique", style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold), modifier = Modifier.weight(1f))
                    TextButton(
                        enabled = !pingRunning && allConfiguredIds.isNotEmpty() && providerRouter != null && providerRepository != null,
                        onClick = {
                            val router = providerRouter ?: return@TextButton
                            val repo = providerRepository ?: return@TextButton
                            pingRunning = true
                            scope.launch {
                                for (pId in allConfiguredIds) {
                                    val cat = ProviderCatalog.findProvider(pId) ?: continue
                                    val baseUrl = cat.apiBaseUrl ?: continue
                                    val key = repo.getDecryptedKeysInOrder(pId, chatOnly = false).firstOrNull()
                                        ?: vaultManager.getApiKey(ProviderCatalog.toCanonicalStorageId(pId))
                                    val (ok, latency, codeMsg) = router.pingEndpoint(
                                        providerName = cat.name,
                                        baseUrl = baseUrl,
                                        protocol = cat.protocol.id,
                                        apiKey = key,
                                    )
                                    repo.recordPing(
                                        providerId = cat.id,
                                        providerName = cat.name,
                                        endpoint = baseUrl,
                                        latencyMs = latency,
                                        statusCode = codeMsg.first,
                                        success = ok,
                                        message = codeMsg.second,
                                    )
                                }
                                pingRunning = false
                            }
                        },
                    ) {
                        if (pingRunning) CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = GoldPrimary)
                        else Text("Tester tout", color = GoldPrimary)
                    }
                }
                if (pingHistory.isEmpty()) {
                    Text("Aucun ping enregistré pour le moment.", style = MaterialTheme.typography.bodySmall, color = TextSecondary, modifier = Modifier.padding(vertical = 16.dp))
                } else {
                    val fmt = remember { SimpleDateFormat("HH:mm:ss", Locale.getDefault()) }
                    Column(
                        modifier = Modifier.fillMaxWidth().height(300.dp).verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        pingHistory.forEach { rec ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianCard)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(
                                    modifier = Modifier.size(8.dp).clip(CircleShape).background(if (rec.success) StatusGreen else StatusRed),
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(rec.providerName, style = MaterialTheme.typography.labelLarge, color = TextPrimary)
                                    Text("${rec.message} · ${fmt.format(Date(rec.testedAt))}", style = MaterialTheme.typography.labelSmall, color = TextTertiary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                Text(
                                    text = "${rec.latencyMs}ms",
                                    style = MaterialTheme.typography.labelMedium.copy(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold),
                                    color = if (rec.success) GoldPrimary else StatusRed,
                                )
                            }
                        }
                    }
                    TextButton(onClick = { scope.launch { providerRepository?.clearPingHistory() } }) {
                        Text("Vider l'historique", color = TextSecondary)
                    }
                }
                Spacer(modifier = Modifier.height(14.dp))
            }
        }
    }
}

private fun providerMonogram(id: String, name: String): String = when (id.lowercase()) {
    "gemini", "google" -> "GE"
    "openai" -> "OA"
    "anthropic" -> "AN"
    "deepseek" -> "DS"
    "openrouter" -> "OR"
    "mistral-ai", "mistral" -> "MI"
    "cloudflare" -> "CF"
    "cloudinary" -> "CL"
    "groq" -> "GQ"
    "xai" -> "XA"
    "perplexity" -> "PX"
    "together-ai", "together" -> "TG"
    "fireworks-ai", "fireworks" -> "FW"
    "alibaba" -> "QW"
    "black-forest-labs" -> "BF"
    "stability-ai" -> "ST"
    "huggingface" -> "HF"
    "nvidia" -> "NV"
    "z-ai", "zhipu-ai" -> "GL"
    "agnes" -> "AG"
    else -> {
        val parts = name.replace(Regex("[^A-Za-z0-9\\s]"), " ").trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (parts.size >= 2) "${parts[0][0]}${parts[1][0]}".uppercase()
        else name.take(2).uppercase()
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OfficialProviderCard(
    provider: CatalogProvider,
    keys: List<ProviderKeyEntity>,
    isConfigured: Boolean,
    avgLatencyMs: Long?,
    advancedView: Boolean,
    expanded: Boolean,
    settings: AppSettings,
    vaultManager: VaultManager,
    providerRepository: ProviderRepository?,
    providerRouter: AiProviderRouter?,
    onToggleExpand: () -> Unit,
    onSaveLegacyKey: (AiProvider, String) -> Unit,
    onDeleteLegacyKey: (AiProvider) -> Unit,
    onSaveBaseUrl: (AiProvider, String) -> Unit,
    onAddCustomModel: (AiProvider, String) -> Unit,
    onActivateModel: (AiProvider, String) -> Unit,
    onTestConnection: suspend (AiProvider, String?, String) -> ConnectionTestResult,
    onLoadLiveModels: suspend (AiProvider, String?, String) -> Result<Int>,
    onOpenDocs: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val aiProvider = remember(provider.id) { ProviderCatalog.resolveAiProvider(provider.id) }
    val models = remember(provider.id) {
        ProviderCatalog.modelsFor(provider.id).distinctBy { it.modelId.lowercase() }
    }
    val monogram = remember(provider.id, provider.name) { providerMonogram(provider.id, provider.name) }

    var newKeyLabel by remember { mutableStateOf("") }
    var newKeySecret by remember { mutableStateOf("") }
    var revealNewKey by remember { mutableStateOf(false) }
    var baseUrlDraft by remember(provider.id, settings.customBaseUrls) {
        mutableStateOf(aiProvider?.let { settings.effectiveBaseUrl(it) } ?: provider.apiBaseUrl.orEmpty())
    }
    var customModelDraft by remember { mutableStateOf("") }
    var statusMsg by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var busy by remember { mutableStateOf(false) }

    val pricingLabel = when {
        provider.hasFreeTier && provider.isPaid -> "Freemium"
        provider.hasFreeTier -> "Gratuit"
        provider.isPaid -> "Payant"
        else -> null
    }
    val pricingColor = when {
        provider.hasFreeTier -> StatusGreen
        provider.isPaid -> GoldPrimary
        else -> TextTertiary
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(ObsidianCard)
            .border(1.dp, if (isConfigured) GoldPrimary.copy(alpha = 0.45f) else ObsidianBorder, RoundedCornerShape(14.dp)),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { onToggleExpand() }
                .padding(horizontal = 12.dp, vertical = 12.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(11.dp),
        ) {
            // Rounded square 2-letter monogram badge
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(11.dp))
                    .background(if (isConfigured) GoldContainer else ObsidianRaised)
                    .border(
                        width = 1.dp,
                        color = if (isConfigured) GoldPrimary.copy(alpha = 0.5f) else ObsidianBorder,
                        shape = RoundedCornerShape(11.dp),
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = monogram,
                    style = MaterialTheme.typography.labelLarge.copy(
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.5.sp,
                    ),
                    color = if (isConfigured) GoldPrimary else TextPrimary,
                    maxLines = 1,
                )
            }

            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = provider.name,
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (isConfigured) {
                        Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(StatusGreen),
                        )
                    }
                }
                Text(
                    text = provider.shortDescription,
                    style = MaterialTheme.typography.labelSmall,
                    color = TextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    if (isConfigured) {
                        TagBadge(
                            label = if (keys.isNotEmpty()) "Configuré (${keys.size})" else "Configuré",
                            color = StatusGreen,
                        )
                    }
                    if (provider.supportsChat) TagBadge("Chat", TextSecondary)
                    if (provider.supportsCode) TagBadge("Code", TextSecondary)
                    if (provider.supportsImage) TagBadge("Image", GoldPrimary)
                    if (provider.supportsStorage) TagBadge("Storage", GoldPrimary)
                    pricingLabel?.let { TagBadge(it, pricingColor) }
                    if (avgLatencyMs != null) TagBadge("${avgLatencyMs}ms", TextTertiary)
                }
            }
            Icon(
                imageVector = if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                contentDescription = null,
                tint = TextTertiary,
                modifier = Modifier.padding(top = 6.dp),
            )
        }

        AnimatedVisibility(visible = expanded) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ObsidianSurface)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(provider.shortDescription, style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                if (!provider.apiKeyUrl.isNullOrBlank()) {
                    Row(
                        modifier = Modifier.clickable { onOpenDocs(provider.apiKeyUrl) },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.OpenInNew, null, tint = GoldPrimary, modifier = Modifier.size(13.dp))
                        Text("Obtenir une clé API (${provider.name})", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                    }
                }

                // Saved multi-keys list
                if (keys.isNotEmpty()) {
                    Text("Clés enregistrées (AES-256-GCM)", style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                    keys.forEachIndexed { idx, keyEntity ->
                        val masked = vaultManager.getMaskedSecretByAlias(keyEntity.vaultAlias) ?: "••••"
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "#${idx + 1} · ${keyEntity.label}",
                                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                    color = if (keyEntity.isEnabled) TextPrimary else TextTertiary,
                                )
                                Text(
                                    text = "$masked" + (keyEntity.lastLatencyMs?.let { " · ${it}ms" } ?: ""),
                                    style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace, fontSize = 10.5.sp),
                                    color = when (keyEntity.lastStatusOk) {
                                        true -> StatusGreen
                                        false -> StatusRed
                                        null -> TextTertiary
                                    },
                                )
                            }
                            if (idx > 0 && providerRepository != null) {
                                IconButton(
                                    onClick = { scope.launch { providerRepository.moveKeyUp(keyEntity) } },
                                    modifier = Modifier.size(28.dp),
                                ) { Icon(Icons.Rounded.ArrowUpward, "Monter", tint = TextSecondary, modifier = Modifier.size(16.dp)) }
                            }
                            if (providerRepository != null) {
                                IconButton(
                                    onClick = {
                                        busy = true
                                        scope.launch {
                                            val raw = vaultManager.getSecretByAlias(keyEntity.vaultAlias)
                                            val res = if (aiProvider != null) {
                                                onTestConnection(aiProvider, raw, baseUrlDraft)
                                            } else if (providerRouter != null && provider.apiBaseUrl != null) {
                                                val (ok, lat, cm) = providerRouter.pingEndpoint(provider.name, provider.apiBaseUrl, provider.protocol.id, raw)
                                                ConnectionTestResult(ok, cm.second)
                                            } else {
                                                ConnectionTestResult(raw?.isNotBlank() == true, "Clé enregistrée localement.")
                                            }
                                            providerRepository.recordKeyTestResult(keyEntity, res.success, res.latencyMs, if (res.success) null else res.message)
                                            statusMsg = res.success to res.message
                                            busy = false
                                        }
                                    },
                                    modifier = Modifier.size(28.dp),
                                ) { Icon(Icons.Rounded.CheckCircle, "Tester", tint = GoldPrimary, modifier = Modifier.size(16.dp)) }
                                IconButton(
                                    onClick = { scope.launch { providerRepository.deleteProviderKey(keyEntity) } },
                                    modifier = Modifier.size(28.dp),
                                ) { Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(16.dp)) }
                            }
                        }
                    }
                }

                // Add new key form
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = newKeyLabel,
                        onValueChange = { newKeyLabel = it },
                        label = { Text("Nom (opt.)") },
                        singleLine = true,
                        modifier = Modifier.weight(0.4f),
                        shape = RoundedCornerShape(10.dp),
                    )
                    OutlinedTextField(
                        value = newKeySecret,
                        onValueChange = { newKeySecret = it },
                        label = { Text("Nouvelle clé") },
                        placeholder = { Text(provider.keyPlaceholder, fontSize = 11.sp) },
                        singleLine = true,
                        visualTransformation = if (revealNewKey) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { revealNewKey = !revealNewKey }) {
                                Icon(if (revealNewKey) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility, null, modifier = Modifier.size(16.dp))
                            }
                        },
                        modifier = Modifier.weight(0.6f),
                        shape = RoundedCornerShape(10.dp),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(GoldPrimary)
                            .clickable(enabled = newKeySecret.isNotBlank()) {
                                val raw = newKeySecret.trim()
                                val label = newKeyLabel.trim()
                                newKeySecret = ""
                                newKeyLabel = ""
                                if (providerRepository != null) {
                                    scope.launch {
                                        providerRepository.addProviderKey(provider.id, label, raw, isEnabledInChat = provider.supportsChat)
                                        statusMsg = true to "Clé chiffrée et ajoutée au pool de secours."
                                    }
                                } else if (aiProvider != null) {
                                    onSaveLegacyKey(aiProvider, raw)
                                    statusMsg = true to "Clé enregistrée."
                                }
                            }
                            .padding(vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("+ Ajouter la clé", style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
                    }
                    if (aiProvider != null) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .clickable(enabled = !busy) {
                                    busy = true
                                    scope.launch {
                                        val res = onLoadLiveModels(aiProvider, null, baseUrlDraft)
                                        statusMsg = res.fold(
                                            onSuccess = { c -> true to "$c modèle(s) récupérés." },
                                            onFailure = { e -> false to (e.message ?: "Erreur") },
                                        )
                                        busy = false
                                    }
                                }
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                        ) {
                            Text("Sync", style = MaterialTheme.typography.labelMedium, color = GoldPrimary)
                        }
                    }
                }

                // Advanced controls: custom Base URL + manual model ID
                if (advancedView || aiProvider != null) {
                    if (aiProvider != null) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = customModelDraft,
                                onValueChange = { customModelDraft = it },
                                label = { Text("ID modèle manuel") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(10.dp),
                            )
                            TextButton(
                                enabled = customModelDraft.isNotBlank(),
                                onClick = {
                                    onAddCustomModel(aiProvider, customModelDraft.trim())
                                    statusMsg = true to "Modèle ajouté : ${customModelDraft.trim()}"
                                    customModelDraft = ""
                                },
                            ) { Text("Ajouter", color = GoldPrimary) }
                        }
                    }
                    if (advancedView && aiProvider != null) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = baseUrlDraft,
                                onValueChange = { baseUrlDraft = it },
                                label = { Text("Base URL personnalisée") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(10.dp),
                            )
                            TextButton(onClick = {
                                onSaveBaseUrl(aiProvider, baseUrlDraft)
                                statusMsg = true to "Base URL sauvegardée."
                            }) { Text("OK", color = GoldPrimary) }
                        }
                    }
                }

                statusMsg?.let { (ok, msg) ->
                    Text(msg, style = MaterialTheme.typography.labelSmall, color = if (ok) StatusGreen else StatusRed)
                }

                // Clean vertical selectable model rows (zero clipped single-line gray text!)
                if (models.isNotEmpty()) {
                    HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                    Text(
                        text = "Modèles disponibles (${models.size})",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        models.forEach { m ->
                            val isActiveModel = aiProvider != null &&
                                settings.activeProvider == aiProvider &&
                                settings.activeModelId.equals(m.modelId, ignoreCase = true)
                            val canActivateInChat = aiProvider != null && aiProvider.supportsChat && "chat" in m.capabilities
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(if (isActiveModel) GoldContainer else ObsidianCard)
                                    .border(
                                        1.dp,
                                        if (isActiveModel) GoldPrimary.copy(alpha = 0.55f) else ObsidianBorder,
                                        RoundedCornerShape(10.dp),
                                    )
                                    .clickable(enabled = canActivateInChat) {
                                        aiProvider?.let {
                                            onActivateModel(it, m.modelId)
                                            statusMsg = true to "Modèle actif : ${m.modelId}"
                                        }
                                    }
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        text = m.modelName,
                                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Medium),
                                        color = if (isActiveModel) GoldPrimary else TextPrimary,
                                    )
                                    Text(
                                        text = m.modelId,
                                        style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace, fontSize = 10.5.sp),
                                        color = TextTertiary,
                                    )
                                }
                                if (m.isFree) {
                                    TagBadge("Gratuit", StatusGreen)
                                } else if ("image_generation" in m.capabilities) {
                                    TagBadge("Image", GoldPrimary)
                                }
                                if (isActiveModel) {
                                    Icon(Icons.Rounded.CheckCircle, "Actif", tint = GoldPrimary, modifier = Modifier.size(16.dp))
                                } else if (canActivateInChat) {
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(7.dp))
                                            .background(GoldContainer)
                                            .padding(horizontal = 8.dp, vertical = 4.dp),
                                    ) {
                                        Text(
                                            text = "Activer",
                                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                            color = GoldPrimary,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CustomEndpointsTab(
    endpoints: List<CustomEndpointEntity>,
    vaultManager: VaultManager,
    providerRepository: ProviderRepository?,
    providerRouter: AiProviderRouter?,
    onCreate: () -> Unit,
    onEdit: (CustomEndpointEntity) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var testNotice by remember { mutableStateOf<Pair<Boolean, String>?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(GoldPrimary)
                    .clickable { onCreate() }
                    .padding(vertical = 12.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("Nouvel endpoint personnalisé", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
            }
            testNotice?.let { (ok, msg) ->
                Spacer(modifier = Modifier.height(6.dp))
                Text(msg, style = MaterialTheme.typography.labelSmall, color = if (ok) StatusGreen else StatusRed)
            }
        }

        if (endpoints.isEmpty()) {
            item {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text("Aucune URL personnalisée", style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                    Text("Ajoutez vos passerelles OpenAI, Anthropic ou Gemini (LiteLLM, vLLM, Ollama, proxy privé) avec en-têtes HTTP chiffrés.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                }
            }
        }

        items(endpoints, key = { it.id }) { ep ->
            val models = providerRepository?.decodeStringList(ep.modelIdsJson).orEmpty()
            val headerNames = providerRepository?.decodeStringList(ep.headerNamesJson).orEmpty()
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Column(modifier = Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(ep.name, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                            TagBadge(ep.protocol.uppercase(), GoldPrimary)
                        }
                        Text(ep.baseUrl, style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace), color = TextSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    IconButton(onClick = { onEdit(ep) }, modifier = Modifier.size(30.dp)) {
                        Icon(Icons.Rounded.Edit, "Modifier", tint = TextSecondary, modifier = Modifier.size(16.dp))
                    }
                    IconButton(
                        onClick = { scope.launch { providerRepository?.deleteCustomEndpoint(ep.id) } },
                        modifier = Modifier.size(30.dp),
                    ) { Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(16.dp)) }
                }
                if (models.isNotEmpty() || headerNames.isNotEmpty()) {
                    Text(
                        text = buildList {
                            if (models.isNotEmpty()) add("Modèles: ${models.joinToString(", ")}")
                            if (headerNames.isNotEmpty()) add("Headers: ${headerNames.joinToString(", ")}")
                        }.joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall,
                        color = TextTertiary,
                    )
                }
                TextButton(
                    onClick = {
                        if (providerRouter == null) return@TextButton
                        scope.launch {
                            val secret = vaultManager.getGatewaySecret(ep.id)
                            val (ok, lat, cm) = providerRouter.pingEndpoint(ep.name, ep.baseUrl, ep.protocol, secret.apiKey, secret.customHeaders)
                            providerRepository?.recordPing(ep.id, ep.name, ep.baseUrl, lat, cm.first, ok, cm.second)
                            testNotice = ok to "${ep.name} : ${cm.second}"
                        }
                    },
                ) { Text("Tester l'endpoint", color = GoldPrimary) }
            }
        }
    }
}

@Composable
private fun CustomEndpointDialog(
    existing: CustomEndpointEntity?,
    vaultManager: VaultManager,
    providerRepository: ProviderRepository,
    onDismiss: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val existingSecret = remember(existing?.id) {
        existing?.let { vaultManager.getGatewaySecret(it.id) }
    }
    var name by remember { mutableStateOf(existing?.name.orEmpty()) }
    var baseUrl by remember { mutableStateOf(existing?.baseUrl.orEmpty()) }
    var protocol by remember { mutableStateOf(CatalogProtocol.fromId(existing?.protocol)) }
    var modelsCsv by remember { mutableStateOf(existing?.let { providerRepository.decodeStringList(it.modelIdsJson).joinToString(", ") }.orEmpty()) }
    var apiKey by remember { mutableStateOf("") }
    val headers = remember {
        mutableStateListOf<Pair<String, String>>().apply {
            existingSecret?.customHeaders?.forEach { (k, v) -> add(k to v) }
        }
    }
    var newHeaderKey by remember { mutableStateOf("") }
    var newHeaderVal by remember { mutableStateOf("") }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = ObsidianSurface,
        title = { Text(if (existing == null) "Nouvel endpoint" else "Modifier l'endpoint") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nom") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = baseUrl, onValueChange = { baseUrl = it }, label = { Text("Base URL (https://...)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CatalogProtocol.entries.forEach { p ->
                        SmallChip(p.label, protocol == p) { protocol = p }
                    }
                }
                OutlinedTextField(value = modelsCsv, onValueChange = { modelsCsv = it }, label = { Text("IDs modèles (séparés par virgule)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(
                    value = apiKey,
                    onValueChange = { apiKey = it },
                    label = { Text(if (existing == null) "Clé API" else "Nouvelle clé API (opt.)") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Text("En-têtes HTTP chiffrés", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = TextSecondary)
                headers.forEachIndexed { idx, (k, v) ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("$k: ••••", style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace), modifier = Modifier.weight(1f))
                        IconButton(onClick = { headers.removeAt(idx) }, modifier = Modifier.size(24.dp)) {
                            Icon(Icons.Rounded.Close, null, tint = StatusRed, modifier = Modifier.size(14.dp))
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(value = newHeaderKey, onValueChange = { newHeaderKey = it }, placeholder = { Text("X-Header") }, singleLine = true, modifier = Modifier.weight(0.45f))
                    OutlinedTextField(value = newHeaderVal, onValueChange = { newHeaderVal = it }, placeholder = { Text("Valeur") }, singleLine = true, modifier = Modifier.weight(0.45f))
                    IconButton(onClick = {
                        if (newHeaderKey.isNotBlank() && newHeaderVal.isNotBlank()) {
                            headers.add(newHeaderKey.trim() to newHeaderVal.trim())
                            newHeaderKey = ""; newHeaderVal = ""
                        }
                    }) { Icon(Icons.Rounded.Add, null, tint = GoldPrimary) }
                }
                errorMsg?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = StatusRed) }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                scope.launch {
                    val res = providerRepository.saveCustomEndpoint(
                        existingId = existing?.id,
                        name = name,
                        baseUrl = baseUrl,
                        protocol = protocol.id,
                        modelIds = modelsCsv.split(",").map { it.trim() }.filter { it.isNotEmpty() },
                        apiKey = apiKey.takeIf { it.isNotBlank() },
                        customHeaders = headers.toMap(),
                    )
                    res.onSuccess { onDismiss() }.onFailure { errorMsg = it.message }
                }
            }) { Text("Enregistrer", color = GoldPrimary) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Annuler", color = TextSecondary) }
        },
    )
}

@Composable
private fun RoutingTab(
    config: ProviderRoutingConfig,
    configuredIds: Set<String>,
    onSave: (ProviderRoutingConfig) -> Unit,
) {
    var addProviderId by remember { mutableStateOf(configuredIds.firstOrNull() ?: "gemini") }
    var addModelId by remember { mutableStateOf(ProviderCatalog.modelsFor(addProviderId).firstOrNull()?.modelId.orEmpty()) }
    var providerMenuOpen by remember { mutableStateOf(false) }

    val chatProviders = remember { ProviderCatalog.ALL_PROVIDERS.filter { it.chatAdapterReady } }
    val activeCooldowns = remember(config) { ProviderRouter.activeCooldowns() }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Manual Lock
        item {
            SectionCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Verrouillage manuel", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                        Text("Force les requêtes strictement sur le fournisseur/modèle choisi (désactive le basculement automatique).", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                    }
                    Switch(
                        checked = config.manualLock,
                        onCheckedChange = { onSave(config.copy(manualLock = it)) },
                        colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
                    )
                }
            }
        }

        // Cooldown Selector
        item {
            SectionCard {
                Text("Pause après erreur (Cooldown)", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                Text("Met temporairement en pause une clé/modèle après HTTP 429, 402 ou 5xx.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    ProviderRoutingConfig.COOLDOWN_OPTIONS_MINUTES.forEach { min ->
                        SmallChip("${min}m", config.cooldownMinutes == min) {
                            onSave(config.copy(cooldownMinutes = min))
                        }
                    }
                }
                if (activeCooldowns.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(6.dp))
                    Text("Modèles en pause (${activeCooldowns.size})", style = MaterialTheme.typography.labelSmall, color = StatusRed)
                    activeCooldowns.forEach { cd ->
                        Text("${cd.providerId} / ${cd.modelId} — ${ProviderRouter.formatCooldownRemaining(cd.untilMs)} (${cd.reason})", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                    }
                    TextButton(onClick = { ProviderRouter.clearAllCooldowns(); onSave(config.copy()) }) {
                        Text("Réinitialiser les pauses", color = GoldPrimary)
                    }
                }
            }
        }

        // Failover Chain
        item {
            SectionCard {
                Text("Chaîne de secours (max ${ProviderRoutingConfig.MAX_FAILOVER_HOPS} sauts)", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                Text("Bascule automatiquement sur HTTP 429, 402 ou 5xx après rotation des clés du même fournisseur.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                config.failoverChain.forEachIndexed { idx, entry ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianSurface)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("#${idx + 1}", style = MaterialTheme.typography.labelSmall, color = GoldPrimary, fontWeight = FontWeight.Bold)
                        Spacer(modifier = Modifier.width(8.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(entry.providerId, style = MaterialTheme.typography.labelMedium, color = TextPrimary)
                            Text(entry.modelId, style = MaterialTheme.typography.labelSmall, color = TextSecondary, maxLines = 1)
                        }
                        IconButton(
                            onClick = {
                                val next = config.failoverChain.toMutableList().also { it.removeAt(idx) }
                                onSave(config.copy(failoverChain = next))
                            },
                            modifier = Modifier.size(28.dp),
                        ) { Icon(Icons.Rounded.DeleteOutline, "Retirer", tint = StatusRed, modifier = Modifier.size(16.dp)) }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box {
                        SmallChip(addProviderId, true) { providerMenuOpen = true }
                        DropdownMenu(expanded = providerMenuOpen, onDismissRequest = { providerMenuOpen = false }, containerColor = ObsidianRaised) {
                            chatProviders.forEach { cp ->
                                DropdownMenuItem(
                                    text = { Text(cp.name, color = TextPrimary) },
                                    onClick = {
                                        providerMenuOpen = false
                                        addProviderId = cp.id
                                        addModelId = ProviderCatalog.modelsFor(cp.id).firstOrNull()?.modelId.orEmpty()
                                    },
                                )
                            }
                        }
                    }
                    OutlinedTextField(
                        value = addModelId,
                        onValueChange = { addModelId = it },
                        placeholder = { Text("model-id") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(10.dp),
                    )
                    IconButton(onClick = {
                        if (addModelId.isNotBlank()) {
                            val next = config.failoverChain + FailoverChainEntry(addProviderId, addModelId.trim(), true)
                            onSave(config.copy(failoverChain = next.distinctBy { "${it.providerId}::${it.modelId}" }))
                        }
                    }) { Icon(Icons.Rounded.Add, "Ajouter", tint = GoldPrimary) }
                }
            }
        }

        // Task-Based Routing
        item {
            SectionCard {
                Text("Routage par tâche", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                Text("Associez un modèle dédié à chaque type de tâche (Chat, YSearch, Vision).", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                RoutingTaskType.entries.forEach { task ->
                    TaskRouteRow(
                        task = task,
                        current = config.targetFor(task),
                        providers = chatProviders,
                        onSelect = { target -> onSave(config.withTarget(task, target)) },
                    )
                }
            }
        }
    }
}

@Composable
private fun TaskRouteRow(
    task: RoutingTaskType,
    current: TaskRouteTarget?,
    providers: List<CatalogProvider>,
    onSelect: (TaskRouteTarget?) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(ObsidianSurface)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
            .clickable { open = true }
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(task.label, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary, modifier = Modifier.width(90.dp))
        Text(
            text = current?.let { "${it.providerId} · ${it.modelId}" } ?: "Auto (modèle actif)",
            style = MaterialTheme.typography.bodySmall,
            color = if (current != null) TextPrimary else TextTertiary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }, containerColor = ObsidianRaised) {
            DropdownMenuItem(
                text = { Text("Auto (modèle actif)", color = TextSecondary) },
                onClick = { open = false; onSelect(null) },
            )
            providers.forEach { p ->
                val defaultModel = ProviderCatalog.modelsFor(p.id).firstOrNull()?.modelId ?: return@forEach
                DropdownMenuItem(
                    text = { Text("${p.name} · $defaultModel", color = TextPrimary, maxLines = 1) },
                    onClick = { open = false; onSelect(TaskRouteTarget(p.id, defaultModel)) },
                )
            }
        }
    }
}

@Composable
private fun SectionCard(content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) { content() }
}

@Composable
private fun TagBadge(label: String, color: Color) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(color.copy(alpha = 0.14f))
            .padding(horizontal = 6.dp, vertical = 2.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold), color = color)
    }
}

@Composable
private fun SmallChip(label: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(100.dp))
            .background(if (selected) GoldPrimary else ObsidianSurface)
            .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
            .clickable { onClick() }
            .padding(horizontal = 11.dp, vertical = 6.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium), color = if (selected) OnGold else TextSecondary, maxLines = 1)
    }
}
