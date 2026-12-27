package app.yfactory.nativeapp.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary

@androidx.compose.runtime.Immutable
private data class ModelRowItem(
    val provider: AiProvider,
    val modelId: String,
    val isCustom: Boolean,
    val hasKey: Boolean,
    val capabilities: List<String>,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ModelPickerSheet(
    settings: AppSettings,
    configuredProviders: Set<String>,
    onSelectModel: (AiProvider, String) -> Unit,
    onAddCustomModel: (AiProvider, String) -> Unit,
    onRemoveCustomModel: (AiProvider, String) -> Unit,
    onOpenApiKeys: () -> Unit,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    // null = show ALL configured providers (or ALL providers if none configured)
    var selectedProvider by remember { mutableStateOf<AiProvider?>(null) }
    var searchQuery by remember { mutableStateOf("") }
    var customModelInput by remember { mutableStateOf("") }

    val targetCustomProvider = selectedProvider ?: settings.activeProvider

    val allRows = remember(settings, configuredProviders, selectedProvider, searchQuery) {
        val q = searchQuery.trim().lowercase()
        val normalizedConfigured = configuredProviders
            .map { app.yfactory.nativeapp.data.model.ProviderCatalog.toCanonicalStorageId(it) }
            .toSet()
        val providers = when {
            selectedProvider != null -> listOf(selectedProvider!!)
            q.isNotEmpty() -> AiProvider.chatProviders
            normalizedConfigured.isNotEmpty() -> AiProvider.chatProviders.filter {
                it.id in normalizedConfigured || it == settings.activeProvider
            }
            else -> AiProvider.chatProviders
        }
        val seenCanonical = HashSet<String>()
        val rows = ArrayList<ModelRowItem>()
        for (provider in providers) {
            val aliasKeys = (listOf(provider.id) + provider.legacyAliases).distinct()
            val customSet = aliasKeys.flatMap { settings.customModels[it].orEmpty() }.map { it.lowercase() }.toSet()
            val hasKey = provider.id in normalizedConfigured ||
                app.yfactory.nativeapp.data.model.ProviderCatalog.legacyKeyIdsFor(provider.id).any { it in configuredProviders }
            val filteredModels = settings.modelsFor(provider)
            for (model in filteredModels) {
                if (!app.yfactory.nativeapp.data.model.ChatModelFilter.isChatCompatible(model)) continue
                if (q.isNotEmpty() &&
                    !model.lowercase().contains(q) &&
                    !provider.displayName.lowercase().contains(q) &&
                    !provider.shortName.lowercase().contains(q)
                ) continue
                val canonical = app.yfactory.nativeapp.data.model.ChatModelFilter.canonicalKey(model)
                val dedupeKey = if (selectedProvider != null) "${provider.id.lowercase()}::$canonical" else canonical
                if (!seenCanonical.add(dedupeKey)) continue
                rows.add(
                    ModelRowItem(
                        provider = provider,
                        modelId = model,
                        isCustom = model.lowercase() in customSet,
                        hasKey = hasKey,
                        capabilities = app.yfactory.nativeapp.data.model.ChatModelFilter.inferCapabilities(model),
                    ),
                )
            }
        }
        rows
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = app.yfactory.nativeapp.theme.YFShapes.Sheet,
        containerColor = app.yfactory.nativeapp.theme.SheetSurface,
        contentColor = TextPrimary,
        scrimColor = app.yfactory.nativeapp.theme.ScrimColor,
        dragHandle = { app.yfactory.nativeapp.ui.components.YFactoryDragHandle() },
    ) {
        val strings = app.yfactory.nativeapp.theme.LocalUiStrings.current
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(bottom = 14.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "Choisir un modèle",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                )
                TextButton(
                    onClick = {
                        onDismiss()
                        onOpenApiKeys()
                    },
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Key,
                        contentDescription = null,
                        tint = GoldPrimary,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(strings.providerCenter, color = GoldPrimary)
                }
            }

            // Fast search bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 6.dp)
                    .height(40.dp)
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
                            text = "Rechercher un modèle ou fournisseur…",
                            style = MaterialTheme.typography.bodySmall,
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
                            .size(16.dp)
                            .clickable { searchQuery = "" },
                    )
                }
            }

            Spacer(modifier = Modifier.height(6.dp))

            // Horizontal provider filter chips
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp),
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                val allSelected = selectedProvider == null
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(if (allSelected) GoldContainer else ObsidianCard)
                        .border(
                            1.dp,
                            if (allSelected) GoldPrimary else ObsidianBorder,
                            RoundedCornerShape(100.dp),
                        )
                        .clickable { selectedProvider = null }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = if (configuredProviders.isNotEmpty()) "Actifs" else "Tous",
                        style = MaterialTheme.typography.labelMedium.copy(
                            fontWeight = if (allSelected) FontWeight.SemiBold else FontWeight.Medium,
                        ),
                        color = if (allSelected) GoldPrimary else TextPrimary,
                    )
                }

                AiProvider.canonicalEntries.forEach { provider ->
                    val isSelected = selectedProvider == provider
                    val hasKey = app.yfactory.nativeapp.data.model.ProviderCatalog.legacyKeyIdsFor(provider.id).any { it in configuredProviders }
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(if (isSelected) GoldContainer else ObsidianCard)
                            .border(
                                width = 1.dp,
                                color = if (isSelected) GoldPrimary else ObsidianBorder,
                                shape = RoundedCornerShape(100.dp),
                            )
                            .clickable { selectedProvider = provider }
                            .padding(horizontal = 11.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(if (hasKey) StatusGreen else TextTertiary),
                        )
                        Text(
                            text = provider.shortName,
                            style = MaterialTheme.typography.labelMedium,
                            color = if (isSelected) GoldPrimary else TextPrimary,
                            maxLines = 1,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            HorizontalDivider(color = ObsidianBorder, thickness = 0.5.dp)
            Spacer(modifier = Modifier.height(10.dp))

            // Add custom model input
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = customModelInput,
                    onValueChange = { customModelInput = it },
                    modifier = Modifier.weight(1f),
                    placeholder = {
                        Text(
                            text = "ID personnalisé pour ${targetCustomProvider.shortName}…",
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
                        .background(if (customModelInput.isNotBlank()) GoldPrimary else ObsidianRaised)
                        .clickable(enabled = customModelInput.isNotBlank()) {
                            onAddCustomModel(targetCustomProvider, customModelInput)
                            customModelInput = ""
                            onDismiss()
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = "Ajouter",
                        tint = if (customModelInput.isNotBlank()) OnGold else TextTertiary,
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            if (allRows.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 24.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = if (searchQuery.isNotBlank()) {
                            "Aucun modèle trouvé pour « $searchQuery »."
                        } else {
                            "Ajoutez un ID de modèle ci-dessus ou chargez la liste depuis Provider Center."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                    )
                }
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 360.dp)
                        .padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    items(allRows, key = { "${it.provider.id}_${it.modelId}" }) { row ->
                        val isActive = settings.activeProvider == row.provider && settings.activeModelId == row.modelId
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (isActive) GoldContainer else ObsidianCard.copy(alpha = 0.65f))
                                .clickable {
                                    onSelectModel(row.provider, row.modelId)
                                    onDismiss()
                                }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = row.modelId,
                                    style = MaterialTheme.typography.bodyMedium.copy(
                                        fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Normal,
                                        fontFamily = FontFamily.Monospace,
                                    ),
                                    color = if (isActive) GoldPrimary else TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(5.dp)
                                            .clip(CircleShape)
                                            .background(if (row.hasKey) StatusGreen else TextTertiary),
                                    )
                                    Text(
                                        text = buildString {
                                            append(row.provider.shortName)
                                            if (row.isCustom) append(" · Personnalisé")
                                        },
                                        style = MaterialTheme.typography.labelSmall,
                                        color = TextTertiary,
                                    )
                                    row.capabilities.take(3).forEach { cap ->
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(6.dp))
                                                .background(
                                                    if (cap == "Reasoning") GoldContainer.copy(alpha = 0.7f)
                                                    else ObsidianRaised,
                                                )
                                                .padding(horizontal = 5.dp, vertical = 1.dp),
                                        ) {
                                            Text(
                                                text = cap,
                                                style = MaterialTheme.typography.labelSmall.copy(
                                                    fontSize = androidx.compose.ui.unit.TextUnit(9.5f, androidx.compose.ui.unit.TextUnitType.Sp),
                                                    fontWeight = FontWeight.Medium,
                                                ),
                                                color = if (cap == "Reasoning") GoldPrimary else TextSecondary,
                                                maxLines = 1,
                                            )
                                        }
                                    }
                                }
                            }
                            if (row.isCustom) {
                                var confirmRemoveModel by remember(row.provider, row.modelId) { mutableStateOf(false) }
                                IconButton(
                                    onClick = { confirmRemoveModel = true },
                                    modifier = Modifier.size(30.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.DeleteOutline,
                                        contentDescription = "Supprimer",
                                        tint = TextTertiary,
                                        modifier = Modifier.size(17.dp),
                                    )
                                }
                                if (confirmRemoveModel) {
                                    app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                        title = "Supprimer ce modèle personnalisé ?",
                                        message = "Le modèle « ${row.modelId} » sera retiré de votre liste.",
                                        onDismiss = { confirmRemoveModel = false },
                                        onConfirm = {
                                            confirmRemoveModel = false
                                            onRemoveCustomModel(row.provider, row.modelId)
                                        },
                                    )
                                }
                            }
                            if (isActive) {
                                Icon(
                                    imageVector = Icons.Rounded.CheckCircle,
                                    contentDescription = "Actif",
                                    tint = GoldPrimary,
                                    modifier = Modifier.size(19.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
