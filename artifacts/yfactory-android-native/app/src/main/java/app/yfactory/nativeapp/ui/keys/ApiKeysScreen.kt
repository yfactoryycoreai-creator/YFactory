package app.yfactory.nativeapp.ui.keys

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.ShowChart
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.SolidColor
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
import app.yfactory.nativeapp.theme.ObsidianCardDark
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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private enum class ProviderTab { OFFICIAL, CUSTOM, ROUTING }
private enum class ProviderListFilter(val label: String) {
    ALL("All"),
    CONNECTED("Connected"),
    CHAT("Chat"),
    CODE("Code"),
    IMAGE("Image"),
}
private enum class ModelDetailFilter(val label: String) {
    ALL("All"),
    FREE("Free"),
    PAID("Paid"),
    ENABLED("Enabled in Chat"),
}

private val CORS_BLOCKED_IDS = setOf("z-ai", "zhipu-ai", "cloudflare", "nvidia", "bytedance", "krutrim")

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
    val isAr = settings.languageCode == "ar"
    val isEn = settings.languageCode == "en"

    var activeTab by rememberSaveable { mutableStateOf(ProviderTab.OFFICIAL) }
    var searchQuery by remember { mutableStateOf("") }
    var listFilter by remember { mutableStateOf(ProviderListFilter.ALL) }
    var advancedView by rememberSaveable { mutableStateOf(false) }
    var selectedProviderId by rememberSaveable { mutableStateOf<String?>(null) }

    // Both diagnostic panels COLLAPSED by default (1:1 React ProviderDiagnosticsBar)
    var smartRecExpanded by rememberSaveable { mutableStateOf(false) }
    var pingHistoryExpanded by rememberSaveable { mutableStateOf(false) }
    var pingRunning by remember { mutableStateOf(false) }

    var syncingAll by remember { mutableStateOf(false) }
    var syncNotice by remember { mutableStateOf<String?>(null) }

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

    val selectedProvider = remember(selectedProviderId) {
        selectedProviderId?.let { ProviderCatalog.findProvider(it) }
    }

    val filteredProviders = remember(searchQuery, listFilter, allConfiguredIds) {
        val q = searchQuery.trim().lowercase()
        ProviderCatalog.ALL_PROVIDERS.filter { p ->
            if (q.isNotEmpty()) {
                val hay = "${p.name} ${p.id} ${p.shortDescription} ${p.capabilities.joinToString(" ")}".lowercase()
                if (!hay.contains(q)) return@filter false
            }
            when (listFilter) {
                ProviderListFilter.ALL -> true
                ProviderListFilter.CONNECTED -> p.id in allConfiguredIds
                ProviderListFilter.CHAT -> p.supportsChat
                ProviderListFilter.CODE -> p.supportsCode
                ProviderListFilter.IMAGE -> p.supportsImage
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        // Exact React Top Bar: ← | Clés API
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp)
                .background(ObsidianBg)
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            app.yfactory.nativeapp.ui.components.RoundedBackButton(
                onClick = {
                    if (selectedProvider != null) selectedProviderId = null else onBack()
                },
                contentDescription = strings.back,
            )
            Text(
                text = selectedProvider?.name ?: strings.providerCenter,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
                maxLines = 1,
            )
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        if (selectedProvider != null) {
            // Dedicated Provider Detail View with Claude-style Predictive Back
            val pKeys = keysByProvider[selectedProvider.id].orEmpty()
            val isConnected = selectedProvider.id in allConfiguredIds || pKeys.isNotEmpty()
            app.yfactory.nativeapp.ui.components.PredictiveBackContainer(
                enabled = true,
                screenKey = selectedProvider.id,
                onBack = { selectedProviderId = null },
                modifier = Modifier.weight(1f).fillMaxWidth(),
            ) {
                ProviderDetailView(
                    provider = selectedProvider,
                    keys = pKeys,
                    isConnected = isConnected,
                    advancedView = advancedView,
                    onToggleAdvanced = { advancedView = it },
                    settings = settings,
                    vaultManager = vaultManager,
                    providerRepository = providerRepository,
                    providerRouter = providerRouter,
                    onBackToCenter = { selectedProviderId = null },
                    onSaveLegacyKey = onSaveKey,
                    onDeleteLegacyKey = onDeleteKey,
                    onSaveBaseUrl = onSaveBaseUrl,
                    onAddCustomModel = onAddCustomModel,
                    onActivateModel = onActivateModel,
                    onTestConnection = onTestConnection,
                    onLoadLiveModels = onLoadLiveModels,
                    onOpenUrl = { url ->
                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                    },
                )
            }
            return
        }

        // Main Provider Center List View
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // 1. Header Block: Provider Center + subtitle
            item(key = "header_block") {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        text = "Provider Center",
                        style = MaterialTheme.typography.headlineSmall.copy(
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = (-0.3).sp,
                        ),
                        color = TextPrimary,
                    )
                    Text(
                        text = "All AI companies, encrypted API keys, and free & paid models in one unified center.",
                        style = MaterialTheme.typography.bodySmall.copy(lineHeight = 18.sp),
                        color = TextSecondary,
                    )
                }
            }

            // 2. Action Bar ABOVE the tabs: [🔄 Sync All Models] + [Basic | Advanced]
            if (activeTab == ProviderTab.OFFICIAL) {
                item(key = "top_actions") {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(38.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianCard)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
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
                                                "Add an API key first to sync live models."
                                            } else {
                                                "$totalLoaded model(s) synced across $okCount provider(s)" +
                                                    if (failCount > 0) " ($failCount skipped)" else "."
                                            }
                                            syncingAll = false
                                        }
                                    }
                                    .padding(horizontal = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.Center,
                            ) {
                                if (syncingAll) {
                                    CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp, color = TextPrimary)
                                } else {
                                    Icon(Icons.Rounded.Refresh, null, tint = TextSecondary, modifier = Modifier.size(15.dp))
                                }
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = if (syncingAll) "Syncing..." else "Sync All Models",
                                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium),
                                    color = TextPrimary,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }

                            BasicAdvancedToggle(
                                advanced = advancedView,
                                onToggle = { advancedView = it },
                            )
                        }

                        syncNotice?.let { msg ->
                            Text(msg, style = MaterialTheme.typography.labelSmall, color = StatusGreen)
                        }
                    }
                }
            }

            // 3. Exact 3 Tabs: [Officiels | URL perso | Routage]
            item(key = "primary_tabs") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(ObsidianCardDark)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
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
                                .height(36.dp)
                                .clip(RoundedCornerShape(9.dp))
                                .background(if (selected) ObsidianRaised else Color.Transparent)
                                .border(
                                    1.dp,
                                    if (selected) ObsidianBorder else Color.Transparent,
                                    RoundedCornerShape(9.dp),
                                )
                                .clickable { activeTab = tab },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = label,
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

            when (activeTab) {
                ProviderTab.OFFICIAL -> {
                    // 4. Compact stats strip BELOW the tabs: 54 Providers · X Connected · Y Catalog models
                    item(key = "stats_strip") {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(ObsidianCardDark)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                                .padding(horizontal = 14.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            StatStripItem("${ProviderCatalog.TOTAL_PROVIDERS}", "Providers")
                            Text("  ·  ", style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                            StatStripItem("${allConfiguredIds.size}", "Connected")
                            Text("  ·  ", style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                            StatStripItem("${ProviderCatalog.TOTAL_MODELS}", "Catalog models")
                        }
                    }

                    // 5. Two sleek COLLAPSED-by-default expandable rows
                    item(key = "diag_smart_rec") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(ObsidianCardDark)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp)),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { smartRecExpanded = !smartRecExpanded }
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(Icons.Rounded.AutoAwesome, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                                Text(
                                    text = "Smart Provider Recommendation",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Medium),
                                    color = TextPrimary,
                                    modifier = Modifier.weight(1f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Icon(
                                    imageVector = if (smartRecExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                    contentDescription = null,
                                    tint = TextSecondary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            AnimatedVisibility(visible = smartRecExpanded) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(start = 14.dp, end = 14.dp, bottom = 12.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                                    if (recommendations.isEmpty()) {
                                        Text(
                                            text = "Add a Gemini, OpenRouter, or Groq key to rank connected providers by latency and availability.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = TextSecondary,
                                        )
                                    } else {
                                        recommendations.forEach { rec ->
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clip(RoundedCornerShape(10.dp))
                                                    .background(ObsidianCard)
                                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                                    .clickable { selectedProviderId = rec.providerId }
                                                    .padding(horizontal = 12.dp, vertical = 9.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Column(modifier = Modifier.weight(1f)) {
                                                    Text(rec.providerName, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                                                    Text("${rec.modelId} · ${rec.reason}", style = MaterialTheme.typography.labelSmall, color = TextSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                }
                                                Text("Open", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    item(key = "diag_ping_history") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(ObsidianCardDark)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp)),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { pingHistoryExpanded = !pingHistoryExpanded }
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(Icons.Rounded.ShowChart, null, tint = TextSecondary, modifier = Modifier.size(16.dp))
                                Text(
                                    text = "Provider Ping Comparison & History",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Medium),
                                    color = TextPrimary,
                                    modifier = Modifier.weight(1f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Icon(
                                    imageVector = if (pingHistoryExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                                    contentDescription = null,
                                    tint = TextSecondary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            AnimatedVisibility(visible = pingHistoryExpanded) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(start = 14.dp, end = 14.dp, bottom = 12.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = "Recent Connection Test Log",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = TextSecondary,
                                        )
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            if (pingHistory.isNotEmpty()) {
                                                var confirmClearPing by remember { mutableStateOf(false) }
                                                Text(
                                                    text = "Clear",
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = TextTertiary,
                                                    modifier = Modifier.clickable { confirmClearPing = true },
                                                )
                                                if (confirmClearPing) {
                                                    app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                                        title = "Effacer l'historique des pings ?",
                                                        message = "Cette action supprimera les journaux récents de tests de connexion.",
                                                        onConfirm = {
                                                            confirmClearPing = false
                                                            scope.launch { providerRepository?.clearPingHistory() }
                                                        },
                                                        onDismiss = { confirmClearPing = false },
                                                    )
                                                }
                                            }
                                            Text(
                                                text = if (pingRunning) "Testing..." else "Test All",
                                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                                color = if (allConfiguredIds.isNotEmpty()) GoldPrimary else TextTertiary,
                                                modifier = Modifier.clickable(enabled = !pingRunning && allConfiguredIds.isNotEmpty() && providerRouter != null && providerRepository != null) {
                                                    val router = providerRouter ?: return@clickable
                                                    val repo = providerRepository ?: return@clickable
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
                                                            repo.recordPing(cat.id, cat.name, baseUrl, latency, codeMsg.first, ok, codeMsg.second)
                                                        }
                                                        pingRunning = false
                                                    }
                                                },
                                            )
                                        }
                                    }
                                    if (pingHistory.isEmpty()) {
                                        Text(
                                            text = "No connection tests recorded yet. Open any provider and tap Test Official API Connection.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = TextTertiary,
                                        )
                                    } else {
                                        val fmt = remember { SimpleDateFormat("HH:mm", Locale.getDefault()) }
                                        pingHistory.take(10).forEach { rec ->
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clip(RoundedCornerShape(9.dp))
                                                    .background(ObsidianCard)
                                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(7.dp)
                                                        .clip(CircleShape)
                                                        .background(if (rec.success) StatusGreen else StatusRed),
                                                )
                                                Spacer(modifier = Modifier.width(8.dp))
                                                Column(modifier = Modifier.weight(1f)) {
                                                    Text(rec.providerName, style = MaterialTheme.typography.labelMedium, color = TextPrimary)
                                                    Text("${rec.message} · ${fmt.format(Date(rec.testedAt))}", style = MaterialTheme.typography.labelSmall, color = TextTertiary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                }
                                                Text(
                                                    text = "${rec.latencyMs} ms",
                                                    style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                                                    color = if (rec.success) StatusGreen else StatusRed,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // 6. Search Input + Filter Pills (All | Connected | Chat | Code | Image)
                    item(key = "search_and_filters") {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(44.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(ObsidianCardDark)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                                    .padding(horizontal = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(Icons.Rounded.Search, null, tint = TextTertiary, modifier = Modifier.size(18.dp))
                                Box(modifier = Modifier.weight(1f)) {
                                    if (searchQuery.isEmpty()) {
                                        Text(
                                            text = "Search providers, models, endpoints...",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = TextTertiary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    BasicTextField(
                                        value = searchQuery,
                                        onValueChange = { searchQuery = it },
                                        singleLine = true,
                                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = TextPrimary),
                                        cursorBrush = SolidColor(GoldPrimary),
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                                if (searchQuery.isNotEmpty()) {
                                    Icon(
                                        Icons.Rounded.Close,
                                        "Clear",
                                        tint = TextTertiary,
                                        modifier = Modifier.size(16.dp).clickable { searchQuery = "" },
                                    )
                                }
                            }

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(7.dp),
                            ) {
                                ProviderListFilter.entries.forEach { f ->
                                    val selected = listFilter == f
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(100.dp))
                                            .background(if (selected) ObsidianRaised else ObsidianCardDark)
                                            .border(
                                                1.dp,
                                                if (selected) GoldPrimary.copy(alpha = 0.6f) else ObsidianBorder,
                                                RoundedCornerShape(100.dp),
                                            )
                                            .clickable { listFilter = f }
                                            .padding(horizontal = 13.dp, vertical = 7.dp),
                                    ) {
                                        Text(
                                            text = f.label,
                                            style = MaterialTheme.typography.labelSmall.copy(
                                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                            ),
                                            color = if (selected) GoldPrimary else TextSecondary,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // 7. Exact React Provider Cards with inline `Tester la connexion` & live model counts
                    items(filteredProviders, key = { it.id }) { provider ->
                        val pKeys = keysByProvider[provider.id].orEmpty()
                        val aiP = remember(provider.id) { ProviderCatalog.resolveAiProvider(provider.id) }
                        val isConnected = provider.id in allConfiguredIds || pKeys.isNotEmpty() || provider.id == "pollinations"
                        val liveCount = remember(provider.id, settings.fetchedModels, settings.customModels) {
                            val storageId = ProviderCatalog.toCanonicalStorageId(provider.id)
                            val liveIds = (settings.fetchedModels[storageId].orEmpty() + settings.fetchedModels[provider.id].orEmpty()).distinct()
                            val catalogIds = ProviderCatalog.modelsFor(provider.id).map { it.modelId }
                            (liveIds + catalogIds).distinctBy { it.lowercase() }.size
                        }
                        ReactProviderCard(
                            provider = provider,
                            keyCount = if (pKeys.isNotEmpty()) pKeys.size else if (provider.id in allConfiguredIds) 1 else 0,
                            modelCount = liveCount,
                            isConnected = isConnected,
                            advancedView = advancedView,
                            canTestInline = aiP != null && (isConnected || provider.id == "pollinations"),
                            onTestInline = {
                                val target = aiP
                                if (target != null) {
                                    val firstKey = pKeys.firstOrNull()
                                    val rawKey = firstKey?.let { vaultManager.getSecretByAlias(it.vaultAlias) }
                                        ?: vaultManager.getApiKey(ProviderCatalog.toCanonicalStorageId(provider.id))
                                    val res = onTestConnection(target, rawKey, settings.effectiveBaseUrl(target))
                                    if (firstKey != null && providerRepository != null) {
                                        providerRepository.recordKeyTestResult(firstKey, res.success, res.latencyMs, if (res.success) null else res.message)
                                    }
                                    if (providerRepository != null && provider.apiBaseUrl != null) {
                                        providerRepository.recordPing(provider.id, provider.name, provider.apiBaseUrl, res.latencyMs, if (res.success) 200 else 0, res.success, res.message)
                                    }
                                    res
                                } else {
                                    ConnectionTestResult(false, "Aucun endpoint public configuré.")
                                }
                            },
                            onClick = { selectedProviderId = provider.id },
                        )
                    }
                }

                ProviderTab.CUSTOM -> {
                    item(key = "custom_tab") {
                        CustomEndpointsTabContent(
                            endpoints = customEndpoints,
                            vaultManager = vaultManager,
                            providerRepository = providerRepository,
                            providerRouter = providerRouter,
                            onCreate = { editingEndpoint = null; showEndpointDialog = true },
                            onEdit = { editingEndpoint = it; showEndpointDialog = true },
                        )
                    }
                }

                ProviderTab.ROUTING -> {
                    item(key = "routing_tab") {
                        RoutingTabContent(
                            config = settings.routingConfig,
                            configuredIds = allConfiguredIds,
                            onSave = onSaveRoutingConfig,
                        )
                    }
                }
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
}

@Composable
private fun StatStripItem(number: String, label: String) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = number,
            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
            color = TextPrimary,
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = TextSecondary,
            maxLines = 1,
        )
    }
}

@Composable
private fun BasicAdvancedToggle(
    advanced: Boolean,
    onToggle: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier
            .height(38.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(ObsidianCardDark)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
            .padding(3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        listOf(false to "Basic", true to "Advanced").forEach { (isAdv, lbl) ->
            val active = advanced == isAdv
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(7.dp))
                    .background(if (active) ObsidianRaised else Color.Transparent)
                    .clickable { onToggle(isAdv) }
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = lbl,
                    style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                    ),
                    color = if (active) TextPrimary else TextSecondary,
                    maxLines = 1,
                    softWrap = false,
                )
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
    "perplexity" -> "PE"
    "replicate" -> "RE"
    "together-ai", "together" -> "TG"
    "fireworks-ai", "fireworks" -> "FW"
    "alibaba" -> "AL"
    "black-forest-labs" -> "BF"
    "stability-ai" -> "ST"
    "huggingface" -> "HF"
    "nvidia" -> "NV"
    "z-ai", "zhipu-ai" -> "ZA"
    "agnes" -> "AG"
    "pollinations" -> "PO"
    else -> {
        val parts = name.replace(Regex("[^A-Za-z0-9\\s]"), " ").trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (parts.size >= 2) "${parts[0][0]}${parts[1][0]}".uppercase()
        else name.take(2).uppercase()
    }
}

/**
 * Strict 1:1 mirror of React `pc-card`:
 * - Dark flat card (#141418, 1.dp #27272E border)
 * - Rounded square monogram + Provider name + verified shield + Connected (green) / Not configured (dark) pill under name
 * - Concise description
 * - Muted dark capability tags (Chat, Image, Code, Storage, Free Tier, CORS-blocked — ZERO yellow Payant/Freemium tags!)
 * - Clean footer row: "X models" left | inline `Tester la connexion` button | "Y keys · ∞" right
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReactProviderCard(
    provider: CatalogProvider,
    keyCount: Int,
    modelCount: Int,
    isConnected: Boolean,
    advancedView: Boolean,
    canTestInline: Boolean = false,
    onTestInline: (suspend () -> ConnectionTestResult)? = null,
    onClick: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val monogram = remember(provider.id, provider.name) { providerMonogram(provider.id, provider.name) }
    val isCorsBlocked = provider.id.lowercase() in CORS_BLOCKED_IDS
    val maxKeysLabel = if (provider.id == "openrouter") "$keyCount / 5 keys" else "$keyCount keys · ∞"
    var testingInline by remember(provider.id) { mutableStateOf(false) }
    var inlineTestResult by remember(provider.id) { mutableStateOf<ConnectionTestResult?>(null) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(ObsidianCardDark)
            .border(
                width = 1.dp,
                color = if (isConnected) StatusGreen.copy(alpha = 0.38f) else ObsidianBorder,
                shape = RoundedCornerShape(14.dp),
            )
            .clickable { onClick() }
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // Head: Monogram + Name/Verified + Status pill directly under name
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(11.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(ObsidianRaised)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = monogram,
                    style = MaterialTheme.typography.labelLarge.copy(
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.4.sp,
                    ),
                    color = TextPrimary,
                    maxLines = 1,
                )
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text(
                        text = provider.name,
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (provider.verifiedOfficial) {
                        Icon(
                            imageVector = Icons.Rounded.VerifiedUser,
                            contentDescription = "Verified Official",
                            tint = StatusGreen,
                            modifier = Modifier.size(14.dp),
                        )
                    }
                }

                // Connected (green pill) / Not configured (dark pill) right under the name
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(if (isConnected) StatusGreen.copy(alpha = 0.14f) else ObsidianRaised)
                        .border(
                            1.dp,
                            if (isConnected) StatusGreen.copy(alpha = 0.35f) else ObsidianBorder,
                            RoundedCornerShape(100.dp),
                        )
                        .padding(horizontal = 8.dp, vertical = 2.dp),
                ) {
                    Text(
                        text = if (isConnected) "Connected" else "Not configured",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.Medium,
                        ),
                        color = if (isConnected) StatusGreen else TextSecondary,
                        maxLines = 1,
                    )
                }
            }
        }

        // Concise description
        Text(
            text = provider.shortDescription,
            style = MaterialTheme.typography.bodySmall.copy(lineHeight = 18.sp),
            color = TextSecondary,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )

        // Muted dark capability tags (ZERO yellow Payant/Freemium chips!)
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (provider.supportsChat) MutedCapTag("Chat")
            if (provider.supportsCode) MutedCapTag("Code")
            if (provider.supportsImage) MutedCapTag("Image")
            if (provider.supportsStorage) MutedCapTag("Storage")
            if (provider.hasFreeTier) {
                MutedCapTag("Free Tier", tint = StatusGreen, bg = StatusGreen.copy(alpha = 0.11f), border = StatusGreen.copy(alpha = 0.25f))
            }
            if (isCorsBlocked) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(7.dp))
                        .background(StatusAmber.copy(alpha = 0.10f))
                        .border(1.dp, StatusAmber.copy(alpha = 0.25f), RoundedCornerShape(7.dp))
                        .padding(horizontal = 7.dp, vertical = 3.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Icon(Icons.Rounded.WarningAmber, null, tint = StatusAmber, modifier = Modifier.size(11.dp))
                    Text(
                        text = "CORS-blocked",
                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, fontWeight = FontWeight.Medium),
                        color = StatusAmber,
                        maxLines = 1,
                    )
                }
            }
        }

        if (advancedView && !provider.apiBaseUrl.isNullOrBlank()) {
            Text(
                text = provider.apiBaseUrl,
                style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace, fontSize = 10.5.sp),
                color = TextTertiary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        inlineTestResult?.let { res ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(9.dp))
                    .background(if (res.success) StatusGreen.copy(alpha = 0.11f) else StatusRed.copy(alpha = 0.11f))
                    .border(
                        0.6.dp,
                        (if (res.success) StatusGreen else StatusRed).copy(alpha = 0.35f),
                        RoundedCornerShape(9.dp),
                    )
                    .padding(horizontal = 10.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = res.message,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (res.success) StatusGreen else StatusRed,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (res.latencyMs > 0L) {
                    Text(
                        text = "${res.latencyMs} ms",
                        style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace, fontSize = 10.sp),
                        color = if (res.success) StatusGreen else StatusRed,
                    )
                }
            }
        }

        // Clean footer row: "X models" left | inline `Tester la connexion` | "Y keys · ∞" right
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "$modelCount models · $maxKeysLabel",
                style = MaterialTheme.typography.labelSmall,
                color = TextTertiary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (canTestInline && onTestInline != null) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(9.dp))
                        .background(GoldContainer)
                        .border(0.6.dp, GoldPrimary.copy(alpha = 0.45f), RoundedCornerShape(9.dp))
                        .clickable(enabled = !testingInline) {
                            testingInline = true
                            scope.launch {
                                inlineTestResult = onTestInline()
                                testingInline = false
                            }
                        }
                        .padding(horizontal = 9.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    if (testingInline) {
                        CircularProgressIndicator(modifier = Modifier.size(11.dp), strokeWidth = 1.5.dp, color = GoldPrimary)
                    } else {
                        Icon(Icons.Rounded.Bolt, null, tint = GoldPrimary, modifier = Modifier.size(13.dp))
                    }
                    Text(
                        text = if (testingInline) "Test..." else "Tester la connexion",
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold, fontSize = 10.5.sp),
                        color = GoldPrimary,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}

@Composable
private fun MutedCapTag(
    label: String,
    tint: Color = TextSecondary,
    bg: Color = ObsidianRaised,
    border: Color = ObsidianBorder,
) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(7.dp))
            .background(bg)
            .border(1.dp, border, RoundedCornerShape(7.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp, fontWeight = FontWeight.Medium),
            color = tint,
            maxLines = 1,
        )
    }
}

/**
 * Exact React Provider Detail View (`provider-center.tsx` selectedId branch + `ProviderConnectionTester`):
 * - Back to Provider Center + Basic/Advanced toggle
 * - Provider Summary Card
 * - API Keys panel (saved keys + collapsible + Add API Key form)
 * - Official API Connection & Ping Test (`✓ Verified Official Endpoint`, `How YFactory Connects` with endpoint URL, full-width gold `⚡ Test Official API Connection`)
 * - `Available Models (Free & Paid)` card with search + `All | Free | Paid | Enabled in Chat` filter chips
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ProviderDetailView(
    provider: CatalogProvider,
    keys: List<ProviderKeyEntity>,
    isConnected: Boolean,
    advancedView: Boolean,
    onToggleAdvanced: (Boolean) -> Unit,
    settings: AppSettings,
    vaultManager: VaultManager,
    providerRepository: ProviderRepository?,
    providerRouter: AiProviderRouter?,
    onBackToCenter: () -> Unit,
    onSaveLegacyKey: (AiProvider, String) -> Unit,
    onDeleteLegacyKey: (AiProvider) -> Unit,
    onSaveBaseUrl: (AiProvider, String) -> Unit,
    onAddCustomModel: (AiProvider, String) -> Unit,
    onActivateModel: (AiProvider, String) -> Unit,
    onTestConnection: suspend (AiProvider, String?, String) -> ConnectionTestResult,
    onLoadLiveModels: suspend (AiProvider, String?, String) -> Result<Int>,
    onOpenUrl: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val aiProvider = remember(provider.id) { ProviderCatalog.resolveAiProvider(provider.id) }
    val storageId = remember(provider.id) { ProviderCatalog.toCanonicalStorageId(provider.id) }
    val liveFetchedIds = remember(provider.id, storageId, settings.fetchedModels) {
        (settings.fetchedModels[storageId].orEmpty() + settings.fetchedModels[provider.id].orEmpty())
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinctBy { it.lowercase() }
    }
    val customModelIds = remember(provider.id, storageId, settings.customModels) {
        (settings.customModels[storageId].orEmpty() + settings.customModels[provider.id].orEmpty())
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinctBy { it.lowercase() }
    }
    val liveIdSet = remember(liveFetchedIds) { liveFetchedIds.map { it.lowercase() }.toSet() }
    val catalogModels = remember(provider.id, liveFetchedIds, customModelIds) {
        val staticById = ProviderCatalog.modelsFor(provider.id)
            .associateBy { it.modelId.lowercase() }
        val merged = mutableListOf<app.yfactory.nativeapp.data.model.CatalogModel>()
        val seen = mutableSetOf<String>()

        // 1. Live discovered models first (no stale hardcoded list when online)
        for (id in liveFetchedIds) {
            val k = id.lowercase()
            if (!seen.add(k)) continue
            val existing = staticById[k]
            merged.add(
                existing ?: app.yfactory.nativeapp.data.model.CatalogModel(
                    id = "live_${provider.id}_$k",
                    providerId = provider.id,
                    modelName = id,
                    modelId = id,
                    category = "text_chat",
                    capabilities = listOf("chat", "code"),
                    accessType = if (id.endsWith(":free", true) || id.contains("flash", true) || provider.id == "groq" || provider.id == "pollinations") "free_tier" else "paid",
                    availability = "active",
                ),
            )
        }
        // 2. Manual custom models
        for (id in customModelIds) {
            val k = id.lowercase()
            if (!seen.add(k)) continue
            merged.add(
                app.yfactory.nativeapp.data.model.CatalogModel(
                    id = "custom_${provider.id}_$k",
                    providerId = provider.id,
                    modelName = id,
                    modelId = id,
                    category = "text_chat",
                    capabilities = listOf("chat", "code"),
                    accessType = "paid",
                    availability = "active",
                ),
            )
        }
        // 3. Offline static fallback models
        if (liveFetchedIds.isEmpty()) {
            for (m in ProviderCatalog.modelsFor(provider.id)) {
                val k = m.modelId.lowercase()
                if (seen.add(k)) merged.add(m)
            }
        }
        merged
    }
    val monogram = remember(provider.id, provider.name) { providerMonogram(provider.id, provider.name) }

    var addKeyFormOpen by remember { mutableStateOf(false) }
    var newKeyLabel by remember { mutableStateOf("") }
    var newKeySecret by remember { mutableStateOf("") }
    var revealNewKey by remember { mutableStateOf(false) }
    var baseUrlDraft by remember(provider.id, settings.customBaseUrls) {
        mutableStateOf(aiProvider?.let { settings.effectiveBaseUrl(it) } ?: provider.apiBaseUrl.orEmpty())
    }
    var customModelDraft by remember { mutableStateOf("") }

    var testingOfficial by remember { mutableStateOf(false) }
    var lastTestResult by remember { mutableStateOf<ConnectionTestResult?>(null) }
    var syncingModels by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var pendingDeleteKey by remember { mutableStateOf<ProviderKeyEntity?>(null) }
    var confirmDeleteLegacyKey by remember { mutableStateOf(false) }

    var modelSearch by remember { mutableStateOf("") }
    var modelFilter by remember { mutableStateOf(ModelDetailFilter.ALL) }

    val filteredModels = remember(catalogModels, modelSearch, modelFilter, settings.activeProvider, settings.activeModelId) {
        val q = modelSearch.trim().lowercase()
        catalogModels.filter { m ->
            val enabledInChat = aiProvider != null &&
                settings.activeProvider == aiProvider &&
                settings.activeModelId.equals(m.modelId, ignoreCase = true)
            val passFilter = when (modelFilter) {
                ModelDetailFilter.ALL -> true
                ModelDetailFilter.FREE -> m.isFree
                ModelDetailFilter.PAID -> !m.isFree
                ModelDetailFilter.ENABLED -> enabledInChat
            }
            if (!passFilter) return@filter false
            if (q.isEmpty()) true
            else m.modelName.lowercase().contains(q) || m.modelId.lowercase().contains(q)
        }
    }

    if (pendingDeleteKey != null && providerRepository != null) {
        val target = pendingDeleteKey!!
        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
            title = "Supprimer cette clé API ?",
            message = "La clé « ${target.label} » pour ${provider.name} sera supprimée du coffre chiffré local.",
            onConfirm = {
                pendingDeleteKey = null
                scope.launch {
                    providerRepository.deleteProviderKey(target)
                    notice = true to "Clé API supprimée."
                }
            },
            onDismiss = { pendingDeleteKey = null },
        )
    }

    if (confirmDeleteLegacyKey && aiProvider != null) {
        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
            title = "Supprimer la clé ${provider.name} ?",
            message = "Cette clé sera retirée du coffre local de l'appareil.",
            onConfirm = {
                confirmDeleteLegacyKey = false
                onDeleteLegacyKey(aiProvider)
                notice = true to "Clé API supprimée."
            },
            onDismiss = { confirmDeleteLegacyKey = false },
        )
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Detail Top Row: ← Back to Provider Center + Basic | Advanced
        item(key = "detail_head") {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                        .clickable { onBackToCenter() }
                        .padding(horizontal = 11.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, null, tint = TextPrimary, modifier = Modifier.size(15.dp))
                    Text("Provider Center", style = MaterialTheme.typography.labelMedium, color = TextPrimary)
                }
                BasicAdvancedToggle(advanced = advancedView, onToggle = onToggleAdvanced)
            }
        }

        // Provider Identity Summary Panel
        item(key = "detail_identity") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(ObsidianCardDark)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .clip(RoundedCornerShape(11.dp))
                            .background(ObsidianRaised)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(11.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(monogram, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold), color = TextPrimary)
                    }
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(provider.name, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                            if (provider.verifiedOfficial) {
                                Icon(Icons.Rounded.VerifiedUser, null, tint = StatusGreen, modifier = Modifier.size(15.dp))
                            }
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(if (isConnected) StatusGreen.copy(alpha = 0.14f) else ObsidianRaised)
                                .border(1.dp, if (isConnected) StatusGreen.copy(alpha = 0.35f) else ObsidianBorder, RoundedCornerShape(100.dp))
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text(
                                text = if (isConnected) "Connected" else "Not configured",
                                style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp),
                                color = if (isConnected) StatusGreen else TextSecondary,
                            )
                        }
                    }
                }
                Text(provider.shortDescription, style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (provider.supportsChat) MutedCapTag("Chat")
                    if (provider.supportsCode) MutedCapTag("Code")
                    if (provider.supportsImage) MutedCapTag("Image")
                    if (provider.supportsStorage) MutedCapTag("Storage")
                    if (provider.hasFreeTier) MutedCapTag("Free Tier", tint = StatusGreen, bg = StatusGreen.copy(alpha = 0.11f), border = StatusGreen.copy(alpha = 0.25f))
                }
            }
        }

        // Feedback banner
        notice?.let { (ok, msg) ->
            item(key = "detail_notice") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (ok) StatusGreen.copy(alpha = 0.12f) else StatusRed.copy(alpha = 0.12f))
                        .border(1.dp, (if (ok) StatusGreen else StatusRed).copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(msg, style = MaterialTheme.typography.labelSmall, color = if (ok) StatusGreen else StatusRed, modifier = Modifier.weight(1f))
                    Icon(Icons.Rounded.Close, null, tint = TextSecondary, modifier = Modifier.size(15.dp).clickable { notice = null })
                }
            }
        }

        // API Keys Management Panel
        item(key = "detail_keys") {
            SectionCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("API Keys", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                        Text(
                            text = if (provider.id == "openrouter") "${keys.size} / 5 keys stored" else "${keys.size} key(s) · AES-256-GCM",
                            style = MaterialTheme.typography.labelSmall,
                            color = TextSecondary,
                        )
                    }
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(GoldPrimary)
                            .clickable { addKeyFormOpen = !addKeyFormOpen }
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(15.dp))
                        Text("Add Key", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
                    }
                }

                if (!provider.apiKeyUrl.isNullOrBlank()) {
                    Row(
                        modifier = Modifier.clickable { onOpenUrl(provider.apiKeyUrl) },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.OpenInNew, null, tint = GoldPrimary, modifier = Modifier.size(13.dp))
                        Text("Get API Key (${provider.name})", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                    }
                }

                AnimatedVisibility(visible = addKeyFormOpen) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = newKeyLabel,
                            onValueChange = { newKeyLabel = it },
                            label = { Text("Label (optional)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(10.dp),
                        )
                        OutlinedTextField(
                            value = newKeySecret,
                            onValueChange = { newKeySecret = it },
                            label = { Text("API Key") },
                            placeholder = { Text(provider.keyPlaceholder, fontSize = 12.sp) },
                            singleLine = true,
                            visualTransformation = if (revealNewKey) VisualTransformation.None else PasswordVisualTransformation(),
                            trailingIcon = {
                                IconButton(onClick = { revealNewKey = !revealNewKey }) {
                                    Icon(if (revealNewKey) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility, null, modifier = Modifier.size(16.dp))
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(10.dp),
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(42.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(if (newKeySecret.isNotBlank()) GoldPrimary else GoldPrimary.copy(alpha = 0.4f))
                                    .clickable(enabled = newKeySecret.isNotBlank()) {
                                        val raw = newKeySecret.trim()
                                        val label = newKeyLabel.trim()
                                        newKeySecret = ""
                                        newKeyLabel = ""
                                        addKeyFormOpen = false
                                        scope.launch {
                                            if (providerRepository != null) {
                                                providerRepository.addProviderKey(provider.id, label, raw, isEnabledInChat = provider.supportsChat)
                                            } else if (aiProvider != null) {
                                                onSaveLegacyKey(aiProvider, raw)
                                            }
                                            // Live dynamic auto-discovery immediately upon saving/updating API key
                                            if (aiProvider != null && aiProvider.supportsLiveModelFetch) {
                                                syncingModels = true
                                                val res = onLoadLiveModels(aiProvider, raw, baseUrlDraft)
                                                syncingModels = false
                                                notice = res.fold(
                                                    onSuccess = { c -> true to "Clé chiffrée enregistrée · $c modèle(s) découverts en direct." },
                                                    onFailure = { true to "Clé chiffrée enregistrée (liste locale conservée hors-ligne)." },
                                                )
                                            } else {
                                                notice = true to "Clé API chiffrée et enregistrée."
                                            }
                                        }
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("Save Key", style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
                            }
                            Box(
                                modifier = Modifier
                                    .height(42.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianRaised)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .clickable { addKeyFormOpen = false }
                                    .padding(horizontal = 14.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("Cancel", style = MaterialTheme.typography.labelMedium, color = TextSecondary)
                            }
                        }
                    }
                }

                if (keys.isEmpty()) {
                    Text(
                        text = if (isConnected && aiProvider != null) {
                            "Key stored in legacy vault slot. You can test connection or add extra failover keys."
                        } else {
                            "No API key configured yet for ${provider.name}."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = TextTertiary,
                    )
                    if (isConnected && aiProvider != null && provider.id != "pollinations") {
                        TextButton(onClick = { confirmDeleteLegacyKey = true }) {
                            Text("Supprimer la clé", color = StatusRed)
                        }
                    }
                } else {
                    keys.forEachIndexed { idx, keyEntity ->
                        val masked = vaultManager.getMaskedSecretByAlias(keyEntity.vaultAlias) ?: "••••"
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianSurface)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .padding(horizontal = 10.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "#${idx + 1} · ${keyEntity.label}",
                                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                )
                                Text(
                                    text = masked + (keyEntity.lastLatencyMs?.let { " · ${it}ms" } ?: ""),
                                    style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace, fontSize = 10.5.sp),
                                    color = when (keyEntity.lastStatusOk) {
                                        true -> StatusGreen
                                        false -> StatusRed
                                        null -> TextTertiary
                                    },
                                )
                            }
                            if (idx > 0 && providerRepository != null) {
                                IconButton(onClick = { scope.launch { providerRepository.moveKeyUp(keyEntity) } }, modifier = Modifier.size(28.dp)) {
                                    Icon(Icons.Rounded.ArrowUpward, "Move up", tint = TextSecondary, modifier = Modifier.size(15.dp))
                                }
                            }
                            if (providerRepository != null) {
                                IconButton(onClick = { pendingDeleteKey = keyEntity }, modifier = Modifier.size(28.dp)) {
                                    Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                }
            }
        }

        // Exact React Official API Verification & Ping Test Card
        item(key = "detail_connection_tester") {
            SectionCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = "Official API Connection & Ping Test",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                }

                // ✓ Verified Official Endpoint badge
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(if (provider.verifiedOfficial) StatusGreen.copy(alpha = 0.14f) else ObsidianRaised)
                        .border(
                            1.dp,
                            if (provider.verifiedOfficial) StatusGreen.copy(alpha = 0.35f) else ObsidianBorder,
                            RoundedCornerShape(100.dp),
                        )
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.VerifiedUser,
                        contentDescription = null,
                        tint = if (provider.verifiedOfficial) StatusGreen else TextSecondary,
                        modifier = Modifier.size(13.dp),
                    )
                    Text(
                        text = if (provider.verifiedOfficial) "✓ Verified Official Endpoint" else "Verification Pending",
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = if (provider.verifiedOfficial) StatusGreen else TextSecondary,
                    )
                }

                // How YFactory Connects info card with endpoint URL
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(11.dp))
                        .background(ObsidianSurface)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(11.dp))
                        .padding(11.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text(
                        text = "How YFactory Connects",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                    Text(
                        text = "Requests run directly from your device using locally decrypted AES-256-GCM keys — never through any YFactory backend or third-party proxy.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                    )
                    if (!provider.apiBaseUrl.isNullOrBlank()) {
                        Text(
                            text = buildString {
                                append(provider.apiBaseUrl)
                                if (!provider.authMethod.isNullOrBlank()) {
                                    append(" · ")
                                    append(provider.authMethod)
                                }
                            },
                            style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace, fontSize = 10.5.sp),
                            color = GoldPrimary.copy(alpha = 0.9f),
                        )
                    }
                }

                // Full-width gold [⚡ Tester la connexion] button
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(46.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (testingOfficial) GoldPrimary.copy(alpha = 0.55f) else GoldPrimary)
                        .clickable(enabled = !testingOfficial) {
                            testingOfficial = true
                            notice = null
                            scope.launch {
                                val firstKey = keys.firstOrNull()
                                val rawKey = firstKey?.let { vaultManager.getSecretByAlias(it.vaultAlias) }
                                    ?: vaultManager.getApiKey(ProviderCatalog.toCanonicalStorageId(provider.id))
                                val res = if (aiProvider != null) {
                                    onTestConnection(aiProvider, rawKey, baseUrlDraft)
                                } else if (providerRouter != null && provider.apiBaseUrl != null) {
                                    val (ok, lat, cm) = providerRouter.pingEndpoint(
                                        provider.name,
                                        provider.apiBaseUrl,
                                        provider.protocol.id,
                                        rawKey,
                                    )
                                    ConnectionTestResult(ok, cm.second, latencyMs = lat)
                                } else {
                                    ConnectionTestResult(false, "No public endpoint configured for ${provider.name}.")
                                }
                                lastTestResult = res
                                if (firstKey != null && providerRepository != null) {
                                    providerRepository.recordKeyTestResult(firstKey, res.success, res.latencyMs, if (res.success) null else res.message)
                                }
                                if (providerRepository != null && provider.apiBaseUrl != null) {
                                    providerRepository.recordPing(provider.id, provider.name, provider.apiBaseUrl, res.latencyMs, if (res.success) 200 else 0, res.success, res.message)
                                }
                                testingOfficial = false
                            }
                        },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    if (testingOfficial) {
                        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = OnGold)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Test en cours...", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
                    } else {
                        Icon(Icons.Rounded.Bolt, null, tint = OnGold, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Tester la connexion", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
                    }
                }

                lastTestResult?.let { res ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (res.success) StatusGreen.copy(alpha = 0.12f) else StatusRed.copy(alpha = 0.12f))
                            .padding(horizontal = 11.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = res.message,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (res.success) StatusGreen else StatusRed,
                            modifier = Modifier.weight(1f),
                        )
                        if (res.latencyMs > 0L) {
                            Text(
                                text = "${res.latencyMs} ms",
                                style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold),
                                color = if (res.success) StatusGreen else StatusRed,
                            )
                        }
                    }
                }
            }
        }

        // Available Models (Free & Paid) Card with Live Sync badge + search + All | Free | Paid | Enabled in Chat
        item(key = "detail_models") {
            SectionCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Available Models (Free & Paid)",
                            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = TextPrimary,
                        )
                        Text(
                            text = if (liveFetchedIds.isNotEmpty()) {
                                "${liveFetchedIds.size} live model(s) synced"
                            } else {
                                "${catalogModels.size} offline fallback model(s)"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = if (liveFetchedIds.isNotEmpty()) StatusGreen else TextSecondary,
                        )
                    }
                    if (aiProvider != null) {
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(9.dp))
                                .background(ObsidianRaised)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(9.dp))
                                .clickable(enabled = !syncingModels) {
                                    syncingModels = true
                                    scope.launch {
                                        val firstKey = keys.firstOrNull()
                                        val rawKey = firstKey?.let { vaultManager.getSecretByAlias(it.vaultAlias) }
                                            ?: vaultManager.getApiKey(storageId)
                                        val res = onLoadLiveModels(aiProvider, rawKey, baseUrlDraft)
                                        notice = res.fold(
                                            onSuccess = { c -> true to "$c modèle(s) chargés en direct depuis ${provider.name}." },
                                            onFailure = { e -> false to (e.message ?: "Impossible d'actualiser les modèles.") },
                                        )
                                        syncingModels = false
                                    }
                                }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            if (syncingModels) {
                                CircularProgressIndicator(modifier = Modifier.size(12.dp), strokeWidth = 1.6.dp, color = GoldPrimary)
                            } else {
                                Icon(Icons.Rounded.Refresh, null, tint = TextSecondary, modifier = Modifier.size(14.dp))
                            }
                            Text(if (syncingModels) "..." else "Refresh", style = MaterialTheme.typography.labelSmall, color = TextPrimary)
                        }
                    }
                }

                // Search input
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(40.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(ObsidianSurface)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                        .padding(horizontal = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Rounded.Search, null, tint = TextTertiary, modifier = Modifier.size(16.dp))
                    Box(modifier = Modifier.weight(1f)) {
                        if (modelSearch.isEmpty()) {
                            Text("Search models...", style = MaterialTheme.typography.bodySmall, color = TextTertiary)
                        }
                        BasicTextField(
                            value = modelSearch,
                            onValueChange = { modelSearch = it },
                            singleLine = true,
                            textStyle = MaterialTheme.typography.bodySmall.copy(color = TextPrimary),
                            cursorBrush = SolidColor(GoldPrimary),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (modelSearch.isNotEmpty()) {
                        Icon(Icons.Rounded.Close, null, tint = TextTertiary, modifier = Modifier.size(15.dp).clickable { modelSearch = "" })
                    }
                }

                // Filter chips: All | Free | Paid | Enabled in Chat
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    ModelDetailFilter.entries.forEach { mf ->
                        val active = modelFilter == mf
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(if (active) ObsidianRaised else ObsidianSurface)
                                .border(1.dp, if (active) GoldPrimary.copy(alpha = 0.6f) else ObsidianBorder, RoundedCornerShape(100.dp))
                                .clickable { modelFilter = mf }
                                .padding(horizontal = 11.dp, vertical = 6.dp),
                        ) {
                            Text(
                                text = mf.label,
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium),
                                color = if (active) GoldPrimary else TextSecondary,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                    }
                }

                if (filteredModels.isEmpty()) {
                    Text("No models match this filter.", style = MaterialTheme.typography.bodySmall, color = TextTertiary, modifier = Modifier.padding(vertical = 8.dp))
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                        filteredModels.forEach { m ->
                            val isActiveModel = aiProvider != null &&
                                settings.activeProvider == aiProvider &&
                                settings.activeModelId.equals(m.modelId, ignoreCase = true)
                            val canEnable = aiProvider != null && aiProvider.supportsChat && "chat" in m.capabilities
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(ObsidianSurface)
                                    .border(
                                        1.dp,
                                        if (isActiveModel) GoldPrimary.copy(alpha = 0.55f) else ObsidianBorder,
                                        RoundedCornerShape(11.dp),
                                    )
                                    .padding(horizontal = 11.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(m.modelName, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Medium), color = TextPrimary)
                                    Text(
                                        text = m.modelId,
                                        style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace, fontSize = 10.5.sp),
                                        color = TextTertiary,
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                        if (m.modelId.lowercase() in liveIdSet) {
                                            MutedCapTag("Live", tint = GoldPrimary, bg = GoldContainer, border = GoldPrimary.copy(alpha = 0.35f))
                                        }
                                        if (m.isFree) {
                                            MutedCapTag("Free", tint = StatusGreen, bg = StatusGreen.copy(alpha = 0.11f), border = StatusGreen.copy(alpha = 0.25f))
                                        } else {
                                            MutedCapTag("Paid")
                                        }
                                        if ("image_generation" in m.capabilities) MutedCapTag("Image")
                                    }
                                }
                                if (canEnable) {
                                    Row(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(9.dp))
                                            .background(if (isActiveModel) GoldContainer else ObsidianRaised)
                                            .border(
                                                1.dp,
                                                if (isActiveModel) GoldPrimary.copy(alpha = 0.6f) else ObsidianBorder,
                                                RoundedCornerShape(9.dp),
                                            )
                                            .clickable {
                                                aiProvider?.let {
                                                    onActivateModel(it, m.modelId)
                                                    notice = true to "Enabled in Chat: ${m.modelId}"
                                                }
                                            }
                                            .padding(horizontal = 10.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Icon(
                                            imageVector = if (isActiveModel) Icons.Rounded.Check else Icons.Rounded.Add,
                                            contentDescription = null,
                                            tint = if (isActiveModel) GoldPrimary else TextPrimary,
                                            modifier = Modifier.size(13.dp),
                                        )
                                        Text(
                                            text = if (isActiveModel) "Enabled" else "Enable",
                                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                            color = if (isActiveModel) GoldPrimary else TextPrimary,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Advanced Mode: Manual Model + Custom Base URL + Official Docs/Transparency
        if (advancedView) {
            item(key = "detail_advanced") {
                SectionCard {
                    Text("Advanced & API Transparency", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                    if (aiProvider != null) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = customModelDraft,
                                onValueChange = { customModelDraft = it },
                                label = { Text("Manual Model ID") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(10.dp),
                            )
                            TextButton(
                                enabled = customModelDraft.isNotBlank(),
                                onClick = {
                                    onAddCustomModel(aiProvider, customModelDraft.trim())
                                    notice = true to "Added model: ${customModelDraft.trim()}"
                                    customModelDraft = ""
                                },
                            ) { Text("Add", color = GoldPrimary) }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = baseUrlDraft,
                                onValueChange = { baseUrlDraft = it },
                                label = { Text("Custom Base URL / Relay") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(10.dp),
                            )
                            TextButton(onClick = {
                                onSaveBaseUrl(aiProvider, baseUrlDraft)
                                notice = true to "Base URL saved."
                            }) { Text("Save", color = GoldPrimary) }
                        }
                    }
                    TechMetaRow("Base URL", provider.apiBaseUrl ?: "Not available")
                    TechMetaRow("Chat Endpoint", provider.chatEndpoint ?: "Not available")
                    TechMetaRow("Auth Method", provider.authMethod ?: "Not available")
                    TechMetaRow("Pricing", provider.pricingSummary)
                    if (!provider.docsUrl.isNullOrBlank()) {
                        Row(
                            modifier = Modifier.clickable { onOpenUrl(provider.docsUrl) },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.OpenInNew, null, tint = GoldPrimary, modifier = Modifier.size(13.dp))
                            Text("Official Documentation", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TechMetaRow(label: String, value: String) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = TextTertiary)
        Text(value, style = MaterialTheme.typography.bodySmall, color = TextSecondary)
    }
}

@Composable
private fun CustomEndpointsTabContent(
    endpoints: List<CustomEndpointEntity>,
    vaultManager: VaultManager,
    providerRepository: ProviderRepository?,
    providerRouter: AiProviderRouter?,
    onCreate: () -> Unit,
    onEdit: (CustomEndpointEntity) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var testNotice by remember { mutableStateOf<Pair<Boolean, String>?>(null) }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(44.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(GoldPrimary)
                .clickable { onCreate() },
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(6.dp))
            Text("Nouvel endpoint personnalisé", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
        }
        testNotice?.let { (ok, msg) ->
            Text(msg, style = MaterialTheme.typography.labelSmall, color = if (ok) StatusGreen else StatusRed)
        }

        if (endpoints.isEmpty()) {
            SectionCard {
                Text("Aucune URL personnalisée", style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                Text("Ajoutez vos passerelles OpenAI, Anthropic ou Gemini (LiteLLM, vLLM, Ollama, proxy privé) avec en-têtes HTTP chiffrés.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
            }
        } else {
            var pendingDeleteEndpoint by remember { mutableStateOf<CustomEndpointEntity?>(null) }
            if (pendingDeleteEndpoint != null) {
                val target = pendingDeleteEndpoint!!
                app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                    title = "Supprimer cet endpoint ?",
                    message = "L'endpoint « ${target.name} » (${target.baseUrl}) et sa clé chiffrée seront supprimés.",
                    onConfirm = {
                        pendingDeleteEndpoint = null
                        scope.launch { providerRepository?.deleteCustomEndpoint(target.id) }
                    },
                    onDismiss = { pendingDeleteEndpoint = null },
                )
            }
            endpoints.forEach { ep ->
                val models = providerRepository?.decodeStringList(ep.modelIdsJson).orEmpty()
                val headerNames = providerRepository?.decodeStringList(ep.headerNamesJson).orEmpty()
                SectionCard {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(modifier = Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(ep.name, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                                MutedCapTag(ep.protocol.uppercase())
                            }
                            Text(ep.baseUrl, style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace), color = TextSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        IconButton(onClick = { onEdit(ep) }, modifier = Modifier.size(30.dp)) {
                            Icon(Icons.Rounded.Edit, "Modifier", tint = TextSecondary, modifier = Modifier.size(16.dp))
                        }
                        IconButton(
                            onClick = { pendingDeleteEndpoint = ep },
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
                    ) { Text("Tester la connexion", color = GoldPrimary) }
                }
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
        shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
        containerColor = ObsidianCard,
        title = { Text(if (existing == null) "Nouvel endpoint" else "Modifier l'endpoint", color = TextPrimary) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nom") }, singleLine = true, shape = app.yfactory.nativeapp.theme.YFShapes.Control, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = baseUrl, onValueChange = { baseUrl = it }, label = { Text("Base URL (https://...)") }, singleLine = true, shape = app.yfactory.nativeapp.theme.YFShapes.Control, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CatalogProtocol.entries.forEach { p ->
                        SmallChip(p.label, protocol == p) { protocol = p }
                    }
                }
                OutlinedTextField(value = modelsCsv, onValueChange = { modelsCsv = it }, label = { Text("IDs modèles (séparés par virgule)") }, singleLine = true, shape = app.yfactory.nativeapp.theme.YFShapes.Control, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(
                    value = apiKey,
                    onValueChange = { apiKey = it },
                    label = { Text(if (existing == null) "Clé API" else "Nouvelle clé API (opt.)") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    modifier = Modifier.fillMaxWidth(),
                )
                Text("En-têtes HTTP chiffrés", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = TextSecondary)
                headers.forEachIndexed { idx, (k, _) ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("$k: ••••", style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace), modifier = Modifier.weight(1f))
                        IconButton(onClick = { headers.removeAt(idx) }, modifier = Modifier.size(24.dp)) {
                            Icon(Icons.Rounded.Close, null, tint = StatusRed, modifier = Modifier.size(14.dp))
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(value = newHeaderKey, onValueChange = { newHeaderKey = it }, placeholder = { Text("X-Header") }, singleLine = true, shape = app.yfactory.nativeapp.theme.YFShapes.Control, modifier = Modifier.weight(0.45f))
                    OutlinedTextField(value = newHeaderVal, onValueChange = { newHeaderVal = it }, placeholder = { Text("Valeur") }, singleLine = true, shape = app.yfactory.nativeapp.theme.YFShapes.Control, modifier = Modifier.weight(0.45f))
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
private fun RoutingTabContent(
    config: ProviderRoutingConfig,
    configuredIds: Set<String>,
    onSave: (ProviderRoutingConfig) -> Unit,
) {
    var addProviderId by remember { mutableStateOf(configuredIds.firstOrNull() ?: "gemini") }
    var addModelId by remember { mutableStateOf(ProviderCatalog.modelsFor(addProviderId).firstOrNull()?.modelId.orEmpty()) }
    var providerMenuOpen by remember { mutableStateOf(false) }

    val chatProviders = remember { ProviderCatalog.ALL_PROVIDERS.filter { it.chatAdapterReady } }
    val activeCooldowns = remember(config) { ProviderRouter.activeCooldowns() }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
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

        SectionCard {
            Text("Chaîne de secours (max ${ProviderRoutingConfig.MAX_FAILOVER_HOPS} sauts)", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
            Text("Bascule automatiquement sur HTTP 429, 402 ou 5xx après rotation des clés du même fournisseur.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
            var pendingRemoveFailoverIdx by remember { mutableStateOf<Int?>(null) }
            if (pendingRemoveFailoverIdx != null) {
                val idx = pendingRemoveFailoverIdx!!
                val item = config.failoverChain.getOrNull(idx)
                app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                    title = "Retirer de la chaîne de secours ?",
                    message = "Le modèle « ${item?.modelId.orEmpty()} » sera retiré de la chaîne de basculement.",
                    onConfirm = {
                        pendingRemoveFailoverIdx = null
                        if (idx in config.failoverChain.indices) {
                            val next = config.failoverChain.toMutableList().also { it.removeAt(idx) }
                            onSave(config.copy(failoverChain = next))
                        }
                    },
                    onDismiss = { pendingRemoveFailoverIdx = null },
                )
            }
            config.failoverChain.forEachIndexed { idx, entry ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(ObsidianSurface)
                        .border(0.5.dp, ObsidianBorder, RoundedCornerShape(12.dp))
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
                        onClick = { pendingRemoveFailoverIdx = idx },
                        modifier = Modifier.size(28.dp),
                    ) { Icon(Icons.Rounded.DeleteOutline, "Retirer", tint = StatusRed, modifier = Modifier.size(16.dp)) }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Box {
                    SmallChip(addProviderId, true) { providerMenuOpen = true }
                    DropdownMenu(
                        expanded = providerMenuOpen,
                        onDismissRequest = { providerMenuOpen = false },
                        shape = app.yfactory.nativeapp.theme.YFShapes.Menu,
                        containerColor = app.yfactory.nativeapp.theme.MenuSurface,
                    ) {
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
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                )
                IconButton(onClick = {
                    if (addModelId.isNotBlank()) {
                        val next = config.failoverChain + FailoverChainEntry(addProviderId, addModelId.trim(), true)
                        onSave(config.copy(failoverChain = next.distinctBy { "${it.providerId}::${it.modelId}" }))
                    }
                }) { Icon(Icons.Rounded.Add, "Ajouter", tint = GoldPrimary) }
            }
        }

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
            .clip(RoundedCornerShape(12.dp))
            .background(ObsidianSurface)
            .border(0.5.dp, ObsidianBorder, RoundedCornerShape(12.dp))
            .clickable { open = true }
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(task.label, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary, modifier = Modifier.width(90.dp))
        Text(
            text = current?.let { "${it.providerId} · ${it.modelId}" } ?: "Auto (modèle actif)",
            style = MaterialTheme.typography.bodySmall,
            color = if (current != null) TextPrimary else TextTertiary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            shape = app.yfactory.nativeapp.theme.YFShapes.Menu,
            containerColor = app.yfactory.nativeapp.theme.MenuSurface,
        ) {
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
            .clip(RoundedCornerShape(14.dp))
            .background(ObsidianCardDark)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) { content() }
}

@Composable
private fun SmallChip(label: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(100.dp))
            .background(if (selected) ObsidianRaised else ObsidianSurface)
            .border(1.dp, if (selected) GoldPrimary.copy(alpha = 0.6f) else ObsidianBorder, RoundedCornerShape(100.dp))
            .clickable { onClick() }
            .padding(horizontal = 11.dp, vertical = 6.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
            color = if (selected) GoldPrimary else TextSecondary,
            maxLines = 1,
        )
    }
}
