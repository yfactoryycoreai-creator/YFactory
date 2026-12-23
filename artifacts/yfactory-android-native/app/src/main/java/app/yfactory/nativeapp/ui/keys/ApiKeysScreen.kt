package app.yfactory.nativeapp.ui.keys

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CloudDownload
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.NetworkCheck
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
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
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import kotlinx.coroutines.launch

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
                .border(0.5.dp, ObsidianBorder)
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
            Text(
                text = "Clés API (Coffre local)",
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.weight(1f),
            )
            Icon(
                imageVector = Icons.Rounded.Lock,
                contentDescription = "Chiffré AES-256-GCM",
                tint = GoldPrimary,
                modifier = Modifier
                    .padding(end = 12.dp)
                    .size(18.dp),
            )
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(GoldContainer)
                        .border(1.dp, GoldPrimary.copy(alpha = 0.28f), RoundedCornerShape(14.dp))
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Lock,
                        contentDescription = null,
                        tint = GoldPrimary,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = "Chiffrement matériel AndroidKeyStore AES-256-GCM. " +
                            "100% Zero-Server : vos clés ne quittent jamais votre appareil sauf vers le fournisseur IA choisi.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextPrimary,
                    )
                }
            }

            items(AiProvider.entries, key = { it.id }) { provider ->
                ProviderKeyCard(
                    provider = provider,
                    hasSavedKey = provider.id in configuredProviders,
                    initialBaseUrl = settings.effectiveBaseUrl(provider),
                    modelsCount = settings.modelsFor(provider).size,
                    vaultManager = vaultManager,
                    onSaveKey = { onSaveKey(provider, it) },
                    onDeleteKey = { onDeleteKey(provider) },
                    onSaveBaseUrl = { onSaveBaseUrl(provider, it) },
                    onAddCustomModel = { onAddCustomModel(provider, it) },
                    onTestConnection = { key, base -> onTestConnection(provider, key, base) },
                    onLoadLiveModels = { key, base -> onLoadLiveModels(provider, key, base) },
                )
            }

            item { Spacer(modifier = Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun ProviderKeyCard(
    provider: AiProvider,
    hasSavedKey: Boolean,
    initialBaseUrl: String,
    modelsCount: Int,
    vaultManager: VaultManager,
    onSaveKey: (String) -> Unit,
    onDeleteKey: () -> Unit,
    onSaveBaseUrl: (String) -> Unit,
    onAddCustomModel: (String) -> Unit,
    onTestConnection: suspend (String?, String) -> ConnectionTestResult,
    onLoadLiveModels: suspend (String?, String) -> Result<Int>,
) {
    val scope = rememberCoroutineScope()
    var keyDraft by remember(provider.id, hasSavedKey) {
        mutableStateOf(vaultManager.getApiKey(provider.id).orEmpty())
    }
    var baseUrlDraft by remember(provider.id, initialBaseUrl) {
        mutableStateOf(initialBaseUrl)
    }
    var customModelDraft by remember(provider.id) { mutableStateOf("") }
    var revealKey by remember { mutableStateOf(false) }
    var testing by remember { mutableStateOf(false) }
    var loadingModels by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var statusSuccess by remember { mutableStateOf<Boolean?>(null) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(18.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // Header row
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(9.dp)
                    .clip(CircleShape)
                    .background(if (hasSavedKey) StatusGreen else TextTertiary),
            )
            Spacer(modifier = Modifier.width(8.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = provider.displayName,
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                )
                Text(
                    text = "${provider.docsHint} · $modelsCount modèles",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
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
                        contentDescription = "Supprimer la clé",
                        tint = StatusRed,
                        modifier = Modifier.size(19.dp),
                    )
                }
            }
        }

        // Custom Base URL (required for CUSTOM, optional override for others)
        if (provider == AiProvider.CUSTOM) {
            OutlinedTextField(
                value = baseUrlDraft,
                onValueChange = { baseUrlDraft = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("URL de base (ex: https://api.groq.com/openai/v1)") },
                singleLine = true,
                textStyle = MaterialTheme.typography.bodyMedium.copy(
                    fontFamily = FontFamily.Monospace,
                    color = TextPrimary,
                ),
                shape = RoundedCornerShape(12.dp),
                colors = vaultFieldColors(),
            )
        }

        // API key input
        OutlinedTextField(
            value = keyDraft,
            onValueChange = { keyDraft = it },
            modifier = Modifier.fillMaxWidth(),
            label = { Text(provider.keyPlaceholder) },
            singleLine = true,
            visualTransformation = if (revealKey) VisualTransformation.None else PasswordVisualTransformation(),
            trailingIcon = {
                IconButton(onClick = { revealKey = !revealKey }) {
                    Icon(
                        imageVector = if (revealKey) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                        contentDescription = "Afficher/Masquer",
                        tint = TextSecondary,
                    )
                }
            },
            textStyle = MaterialTheme.typography.bodyMedium.copy(
                fontFamily = FontFamily.Monospace,
                color = TextPrimary,
            ),
            shape = RoundedCornerShape(12.dp),
            colors = vaultFieldColors(),
        )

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
                        if (provider == AiProvider.CUSTOM) {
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
                            if (provider == AiProvider.CUSTOM) {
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

        // Load live models button (Gemini / OpenAI / DeepSeek / OpenRouter / Custom)
        if (provider.supportsLiveModelFetch) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(38.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(ObsidianSurface)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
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
                        modifier = Modifier.size(14.dp),
                        strokeWidth = 2.dp,
                        color = GoldPrimary,
                    )
                } else {
                    Icon(
                        imageVector = Icons.Rounded.CloudDownload,
                        contentDescription = null,
                        tint = TextSecondary,
                        modifier = Modifier.size(16.dp),
                    )
                }
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "Charger les modèles",
                    style = MaterialTheme.typography.labelMedium,
                    color = TextSecondary,
                )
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
                        text = "Ajouter un modèle manuel…",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextTertiary,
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

        // Connection / action status feedback
        if (!statusText.isNullOrBlank()) {
            val tint = when (statusSuccess) {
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
