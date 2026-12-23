package app.yfactory.nativeapp.ui.keys

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CloudDownload
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.NetworkCheck
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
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
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.remote.ConnectionTestResult
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Search
import androidx.compose.ui.graphics.SolidColor
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import kotlinx.coroutines.launch

private enum class ProviderFilter(val label: String) {
    ALL("Tous"),
    ACTIVE("Configurés"),
    FREE("Gratuit"),
    IMAGE("Image"),
}

@Composable
fun ApiKeysScreen(
    settings: AppSettings,
    configuredProviders: Set<String>,
    vaultManager: VaultManager,
    onSaveKey: (AiProvider, String) -> Unit,
    onDeleteKey: (AiProvider) -> Unit,
    onSaveBaseUrl: (AiProvider, String) -> Unit,
    onAddCustomModel: (AiProvider, String) -> Unit,
    onTestConnection: suspend (AiProvider, String?, String) -> ConnectionTestResult,
    onLoadLiveModels: suspend (AiProvider, String?, String) -> Result<Int>,
    onBack: () -> Unit,
) {
    var activeFilter by remember { mutableStateOf(ProviderFilter.ALL) }
    var searchQuery by remember { mutableStateOf("") }
    var expandedProviderId by remember {
        mutableStateOf<String?>(settings.activeProvider.id)
    }

    val filteredProviders = remember(activeFilter, configuredProviders, searchQuery) {
        val base = when (activeFilter) {
            ProviderFilter.ALL -> AiProvider.entries
            ProviderFilter.ACTIVE -> AiProvider.entries.filter { it.id in configuredProviders }
            ProviderFilter.FREE -> AiProvider.entries.filter { it.hasFreeTier }
            ProviderFilter.IMAGE -> AiProvider.entries.filter { it.supportsImage }
        }
        val q = searchQuery.trim().lowercase()
        if (q.isEmpty()) base
        else base.filter { p ->
            p.displayName.lowercase().contains(q) ||
                p.shortName.lowercase().contains(q) ||
                p.id.lowercase().contains(q) ||
                p.docsHint.lowercase().contains(q) ||
                p.defaultModels.any { it.lowercase().contains(q) }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        // Slim top header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
                .background(ObsidianSurface)
                .padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = "Retour",
                    tint = TextPrimary,
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Provider Center",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                Text(
                    text = "${AiProvider.entries.size} fournisseurs · BYOK local",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                )
            }
            if (configuredProviders.isNotEmpty()) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(StatusGreen.copy(alpha = 0.14f))
                        .border(1.dp, StatusGreen.copy(alpha = 0.35f), RoundedCornerShape(100.dp))
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Text(
                        text = "${configuredProviders.size} actif${if (configuredProviders.size > 1) "s" else ""}",
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = StatusGreen,
                    )
                }
            }
            Icon(
                imageVector = Icons.Rounded.Lock,
                contentDescription = "Chiffré AES-256-GCM",
                tint = GoldPrimary,
                modifier = Modifier
                    .padding(horizontal = 10.dp)
                    .size(18.dp),
            )
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item(key = "vault_notice") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(GoldContainer)
                        .border(1.dp, GoldPrimary.copy(alpha = 0.25f), RoundedCornerShape(14.dp))
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Lock,
                        contentDescription = null,
                        tint = GoldPrimary,
                        modifier = Modifier.size(17.dp),
                    )
                    Text(
                        text = "Coffre matériel AES-256-GCM (AndroidKeyStore). Vos clés sont envoyées uniquement au fournisseur choisi.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextPrimary,
                    )
                }
            }

            item(key = "search_bar") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(42.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Search,
                        contentDescription = null,
                        tint = TextTertiary,
                        modifier = Modifier.size(18.dp),
                    )
                    Box(modifier = Modifier.weight(1f)) {
                        if (searchQuery.isEmpty()) {
                            Text(
                                text = "Rechercher un fournisseur...",
                                style = MaterialTheme.typography.bodyMedium,
                                color = TextTertiary,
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
                            imageVector = Icons.Rounded.Close,
                            contentDescription = "Effacer",
                            tint = TextTertiary,
                            modifier = Modifier
                                .size(18.dp)
                                .clickable { searchQuery = "" },
                        )
                    }
                }
            }

            item(key = "filter_chips") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(vertical = 2.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    ProviderFilter.entries.forEach { filter ->
                        val selected = activeFilter == filter
                        val count = when (filter) {
                            ProviderFilter.ALL -> AiProvider.entries.size
                            ProviderFilter.ACTIVE -> AiProvider.entries.count { it.id in configuredProviders }
                            ProviderFilter.FREE -> AiProvider.entries.count { it.hasFreeTier }
                            ProviderFilter.IMAGE -> AiProvider.entries.count { it.supportsImage }
                        }
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(if (selected) GoldContainer else ObsidianCard)
                                .border(
                                    1.dp,
                                    if (selected) GoldPrimary else ObsidianBorder,
                                    RoundedCornerShape(100.dp),
                                )
                                .clickable { activeFilter = filter }
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Text(
                                text = "${filter.label} ($count)",
                                style = MaterialTheme.typography.labelMedium.copy(
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                ),
                                color = if (selected) GoldPrimary else TextSecondary,
                            )
                        }
                    }
                }
            }

            if (filteredProviders.isEmpty()) {
                item(key = "empty_filter") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                            .padding(24.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = if (searchQuery.isNotBlank()) {
                                "Aucun fournisseur pour « $searchQuery »."
                            } else {
                                "Aucun fournisseur configuré pour le moment. Touchez « Tous » pour ajouter une clé API."
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondary,
                        )
                    }
                }
            } else {
                items(filteredProviders, key = { it.id }) { provider ->
                    val isExpanded = expandedProviderId == provider.id
                    ProviderKeyCard(
                        provider = provider,
                        hasSavedKey = provider.id in configuredProviders,
                        isCurrentActive = settings.activeProvider == provider,
                        isExpanded = isExpanded,
                        initialBaseUrl = settings.effectiveBaseUrl(provider),
                        availableModels = settings.modelsFor(provider),
                        vaultManager = vaultManager,
                        onToggleExpand = {
                            expandedProviderId = if (isExpanded) null else provider.id
                        },
                        onSaveKey = { onSaveKey(provider, it) },
                        onDeleteKey = { onDeleteKey(provider) },
                        onSaveBaseUrl = { onSaveBaseUrl(provider, it) },
                        onAddCustomModel = { onAddCustomModel(provider, it) },
                        onTestConnection = { key, base -> onTestConnection(provider, key, base) },
                        onLoadLiveModels = { key, base -> onLoadLiveModels(provider, key, base) },
                    )
                }
            }

            item(key = "bottom_spacer") { Spacer(modifier = Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun ProviderKeyCard(
    provider: AiProvider,
    hasSavedKey: Boolean,
    isCurrentActive: Boolean,
    isExpanded: Boolean,
    initialBaseUrl: String,
    availableModels: List<String>,
    vaultManager: VaultManager,
    onToggleExpand: () -> Unit,
    onSaveKey: (String) -> Unit,
    onDeleteKey: () -> Unit,
    onSaveBaseUrl: (String) -> Unit,
    onAddCustomModel: (String) -> Unit,
    onTestConnection: suspend (String?, String) -> ConnectionTestResult,
    onLoadLiveModels: suspend (String?, String) -> Result<Int>,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var keyDraft by remember(provider.id, hasSavedKey) {
        mutableStateOf(vaultManager.getApiKey(provider.id).orEmpty())
    }
    var baseUrlDraft by remember(provider.id, initialBaseUrl) {
        mutableStateOf(initialBaseUrl)
    }
    var customModelDraft by remember(provider.id) { mutableStateOf("") }
    var revealKey by remember { mutableStateOf(false) }
    var showBaseUrlField by remember { mutableStateOf(provider == AiProvider.CUSTOM) }
    var testing by remember { mutableStateOf(false) }
    var loadingModels by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var statusSuccess by remember { mutableStateOf<Boolean?>(null) }

    val cardBorder = when {
        isCurrentActive -> GoldPrimary.copy(alpha = 0.45f)
        hasSavedKey -> StatusGreen.copy(alpha = 0.28f)
        else -> ObsidianBorder
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(ObsidianCard)
            .border(1.dp, cardBorder, RoundedCornerShape(16.dp)),
    ) {
        // Scannable compact header row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { onToggleExpand() }
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(9.dp)
                    .clip(CircleShape)
                    .background(if (hasSavedKey) StatusGreen else TextTertiary),
            )
            Spacer(modifier = Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = provider.displayName,
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (hasSavedKey) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(StatusGreen.copy(alpha = 0.14f))
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                        ) {
                            Text(
                                text = "Actif",
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = StatusGreen,
                            )
                        }
                    } else if (provider.hasFreeTier) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(GoldContainer)
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                        ) {
                            Text(
                                text = "Gratuit",
                                style = MaterialTheme.typography.labelSmall,
                                color = GoldPrimary,
                            )
                        }
                    }
                    if (provider.supportsImage) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(ObsidianRaised)
                                .padding(horizontal = 6.dp, vertical = 2.dp),
                        ) {
                            Text(
                                text = if (provider.supportsChat) "IMG" else "IMAGE",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary,
                            )
                        }
                    }
                }
                Text(
                    text = "${provider.docsHint} · ${availableModels.size} modèle${if (availableModels.size > 1) "s" else ""}",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Icon(
                imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                contentDescription = if (isExpanded) "Réduire" else "Configurer",
                tint = TextSecondary,
                modifier = Modifier.size(20.dp),
            )
        }

        AnimatedVisibility(
            visible = isExpanded,
            enter = expandVertically() + fadeIn(),
            exit = shrinkVertically() + fadeOut(),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 14.dp, end = 14.dp, bottom = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

                // API key input
                OutlinedTextField(
                    value = keyDraft,
                    onValueChange = { keyDraft = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(provider.keyPlaceholder) },
                    singleLine = true,
                    visualTransformation = if (revealKey) VisualTransformation.None else PasswordVisualTransformation(),
                    trailingIcon = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(
                                onClick = { revealKey = !revealKey },
                                modifier = Modifier.size(34.dp),
                            ) {
                                Icon(
                                    imageVector = if (revealKey) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                    contentDescription = "Afficher/Masquer",
                                    tint = TextSecondary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            if (hasSavedKey) {
                                IconButton(
                                    onClick = {
                                        onDeleteKey()
                                        keyDraft = ""
                                        statusText = "Clé supprimée du coffre."
                                        statusSuccess = null
                                    },
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.DeleteOutline,
                                        contentDescription = "Supprimer",
                                        tint = StatusRed,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        }
                    },
                    textStyle = MaterialTheme.typography.bodyMedium.copy(
                        fontFamily = FontFamily.Monospace,
                        color = TextPrimary,
                    ),
                    shape = RoundedCornerShape(12.dp),
                    colors = vaultFieldColors(),
                )

                // Base URL field (always visible for Custom, toggleable for others)
                if (showBaseUrlField || provider == AiProvider.CUSTOM) {
                    OutlinedTextField(
                        value = baseUrlDraft,
                        onValueChange = { baseUrlDraft = it },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("URL de base (ex: https://api.groq.com/openai/v1)") },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodySmall.copy(
                            fontFamily = FontFamily.Monospace,
                            color = TextPrimary,
                        ),
                        shape = RoundedCornerShape(12.dp),
                        colors = vaultFieldColors(),
                    )
                }

                // Primary action row: Save + Test
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(GoldPrimary)
                            .clickable {
                                onSaveKey(keyDraft)
                                if (showBaseUrlField || provider == AiProvider.CUSTOM) {
                                    onSaveBaseUrl(baseUrlDraft)
                                }
                                statusText = if (keyDraft.isBlank()) "Clé effacée." else "Enregistrée dans AndroidKeyStore."
                                statusSuccess = true
                            },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Save,
                            contentDescription = null,
                            tint = OnGold,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Enregistrer",
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                            color = OnGold,
                        )
                    }

                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(ObsidianRaised)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                            .clickable(enabled = !testing) {
                                testing = true
                                statusText = null
                                scope.launch {
                                    if (showBaseUrlField || provider == AiProvider.CUSTOM) {
                                        onSaveBaseUrl(baseUrlDraft)
                                    }
                                    val res = onTestConnection(keyDraft, baseUrlDraft)
                                    statusSuccess = res.success
                                    statusText = res.message
                                    testing = false
                                }
                            },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        if (testing) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(15.dp),
                                strokeWidth = 2.dp,
                                color = GoldPrimary,
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.NetworkCheck,
                                contentDescription = null,
                                tint = GoldPrimary,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Tester",
                            style = MaterialTheme.typography.labelLarge,
                            color = TextPrimary,
                        )
                    }
                }

                // Secondary actions row: Load live models + optional endpoint/docs links
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (provider.supportsLiveModelFetch) {
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .height(36.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianSurface)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .clickable(enabled = !loadingModels) {
                                    loadingModels = true
                                    statusText = null
                                    scope.launch {
                                        val res = onLoadLiveModels(keyDraft, baseUrlDraft)
                                        res.onSuccess { count ->
                                            statusSuccess = true
                                            statusText = "$count modèles chargés depuis ${provider.shortName}."
                                        }.onFailure { err ->
                                            statusSuccess = false
                                            statusText = err.message ?: "Impossible de charger les modèles."
                                        }
                                        loadingModels = false
                                    }
                                },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            if (loadingModels) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(13.dp),
                                    strokeWidth = 1.8.dp,
                                    color = GoldPrimary,
                                )
                            } else {
                                Icon(
                                    imageVector = Icons.Rounded.CloudDownload,
                                    contentDescription = null,
                                    tint = TextSecondary,
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                            Spacer(modifier = Modifier.width(5.dp))
                            Text(
                                text = "Charger les modèles",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary,
                            )
                        }
                    }

                    if (provider != AiProvider.CUSTOM) {
                        Box(
                            modifier = Modifier
                                .height(36.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianSurface)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .clickable { showBaseUrlField = !showBaseUrlField }
                                .padding(horizontal = 10.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "URL",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (showBaseUrlField) GoldPrimary else TextTertiary,
                            )
                        }
                    }

                    if (provider.apiKeyUrl.isNotBlank()) {
                        Box(
                            modifier = Modifier
                                .height(36.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(ObsidianSurface)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                .clickable {
                                    runCatching {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(provider.apiKeyUrl)))
                                    }
                                }
                                .padding(horizontal = 10.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.OpenInNew,
                                contentDescription = "Obtenir une clé API",
                                tint = TextSecondary,
                                modifier = Modifier.size(15.dp),
                            )
                        }
                    }
                }

                // Quick model preview chips
                if (availableModels.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        availableModels.take(8).forEach { model ->
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(ObsidianSurface)
                                    .border(0.5.dp, ObsidianBorder, RoundedCornerShape(8.dp))
                                    .padding(horizontal = 8.dp, vertical = 4.dp),
                            ) {
                                Text(
                                    text = model,
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        fontFamily = FontFamily.Monospace,
                                    ),
                                    color = TextSecondary,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                }

                // Manual custom model ID input
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(
                        value = customModelDraft,
                        onValueChange = { customModelDraft = it },
                        modifier = Modifier.weight(1f),
                        placeholder = {
                            Text(
                                text = "ID modèle (ex: gemini-4-helium)…",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextTertiary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodySmall.copy(
                            fontFamily = FontFamily.Monospace,
                            color = TextPrimary,
                        ),
                        shape = RoundedCornerShape(12.dp),
                        colors = vaultFieldColors(),
                    )
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (customModelDraft.isNotBlank()) GoldContainer else ObsidianRaised)
                            .border(
                                1.dp,
                                if (customModelDraft.isNotBlank()) GoldPrimary else ObsidianBorder,
                                RoundedCornerShape(12.dp),
                            )
                            .clickable(enabled = customModelDraft.isNotBlank()) {
                                val added = customModelDraft.trim()
                                onAddCustomModel(added)
                                customModelDraft = ""
                                statusSuccess = true
                                statusText = "Modèle ajouté et activé : $added"
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = "Ajouter le modèle",
                            tint = if (customModelDraft.isNotBlank()) GoldPrimary else TextTertiary,
                        )
                    }
                }

                // Status feedback banner
                if (!statusText.isNullOrBlank()) {
                    val tint: Color = when (statusSuccess) {
                        true -> StatusGreen
                        false -> StatusRed
                        null -> TextSecondary
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(tint.copy(alpha = 0.1f))
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            imageVector = if (statusSuccess == true) Icons.Rounded.CheckCircle else Icons.Rounded.ErrorOutline,
                            contentDescription = null,
                            tint = tint,
                            modifier = Modifier.size(15.dp),
                        )
                        Text(
                            text = statusText.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = tint,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun vaultFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = GoldPrimary,
    unfocusedBorderColor = ObsidianBorder,
    focusedContainerColor = ObsidianSurface,
    unfocusedContainerColor = ObsidianSurface,
    focusedLabelColor = GoldPrimary,
    unfocusedLabelColor = TextTertiary,
    cursorColor = GoldPrimary,
)
