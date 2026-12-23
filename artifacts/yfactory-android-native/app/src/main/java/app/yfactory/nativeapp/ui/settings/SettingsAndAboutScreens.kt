package app.yfactory.nativeapp.ui.settings

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Cloud
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.FormatSize
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Palette
import androidx.compose.material.icons.rounded.Psychology
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Storage
import androidx.compose.material.icons.rounded.Upload
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.yfactory.nativeapp.BuildConfig
import app.yfactory.nativeapp.data.local.AppLocalization
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.LocalStorageStats
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.SettingsBackupManager
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.local.VaultV2Crypto
import app.yfactory.nativeapp.data.local.YFactoryDatabase
import app.yfactory.nativeapp.data.model.ProviderCatalog
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.LocalUiStrings
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.ui.components.YFactoryLogoBadge
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(
    settings: AppSettings,
    vaultManager: VaultManager? = null,
    database: YFactoryDatabase? = null,
    preferencesManager: PreferencesManager? = null,
    onSaveSystemPrompt: (String) -> Unit,
    onOpenApiKeys: () -> Unit,
    onOpenMemory: () -> Unit = {},
    onOpenProfile: () -> Unit = {},
    onOpenAbout: () -> Unit = {},
    onBack: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var notice by remember { mutableStateOf<Pair<Boolean, String>?>(null) }

    // Vault v2 Recovery Key state
    var recoveryKey by remember {
        mutableStateOf(vaultManager?.getOrCreateVaultV2RecoveryKey().orEmpty())
    }
    var revealRecovery by remember { mutableStateOf(false) }
    var showRegenConfirm by remember { mutableStateOf(false) }

    // Expandable sections
    var showLanguages by remember { mutableStateOf(false) }
    var showAiPrefs by remember { mutableStateOf(false) }
    var showProSearchKeys by remember { mutableStateOf(false) }
    var promptDraft by remember(settings.systemPrompt) { mutableStateOf(settings.systemPrompt) }
    var tempDraft by remember(settings.temperature) { mutableFloatStateOf(settings.temperature) }

    // Live storage stats
    var storageStats by remember { mutableStateOf<LocalStorageStats?>(null) }
    val cloudinaryCred = remember { vaultManager?.parseCloudinaryCredential() }

    LaunchedEffect(database) {
        if (database != null) {
            storageStats = SettingsBackupManager.computeStats(context, database)
        }
    }

    // Export recovery key (.txt)
    val exportKeyLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("text/plain"),
    ) { uri ->
        if (uri != null && recoveryKey.isNotBlank()) {
            runCatching {
                val doc = VaultV2Crypto.buildExportDocument(recoveryKey, BuildConfig.VERSION_NAME)
                context.contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(doc.toByteArray(Charsets.UTF_8))
                }
                notice = true to "Clé de récupération exportée (.txt)."
            }.onFailure {
                notice = false to "Échec de l'export : ${it.message}"
            }
        }
    }

    // Export JSON Backup
    val exportBackupLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json"),
    ) { uri ->
        if (uri != null && database != null) {
            scope.launch {
                runCatching {
                    val json = SettingsBackupManager.exportBackupJson(database, settings)
                    context.contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(json.toByteArray(Charsets.UTF_8))
                    }
                    notice = true to "Sauvegarde JSON exportée (sans clés API brutes)."
                }.onFailure {
                    notice = false to "Échec de l'export JSON : ${it.message}"
                }
            }
        }
    }

    // Import JSON Backup
    val importBackupLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null && database != null && preferencesManager != null) {
            scope.launch {
                runCatching {
                    val raw = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
                    val res = SettingsBackupManager.importBackupJson(raw, database, preferencesManager)
                    res.fold(
                        onSuccess = { count ->
                            notice = true to "$count élément(s) restaurés depuis la sauvegarde."
                            storageStats = SettingsBackupManager.computeStats(context, database)
                        },
                        onFailure = { e -> notice = false to (e.message ?: "Import invalide.") },
                    )
                }.onFailure {
                    notice = false to "Erreur de lecture : ${it.message}"
                }
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        SubScreenTopBar(title = strings.settings, onBack = onBack)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            notice?.let { (ok, msg) ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (ok) StatusGreen.copy(alpha = 0.14f) else StatusRed.copy(alpha = 0.14f))
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(msg, style = MaterialTheme.typography.labelMedium, color = if (ok) StatusGreen else StatusRed, modifier = Modifier.weight(1f))
                    Text("OK", style = MaterialTheme.typography.labelSmall, color = TextSecondary, modifier = Modifier.clickable { notice = null })
                }
            }

            // 1. Profil et compte shortcut
            SettingsCard(
                modifier = Modifier.clickable { onOpenProfile() },
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(
                        modifier = Modifier
                            .size(42.dp)
                            .clip(CircleShape)
                            .background(GoldContainer),
                        contentAlignment = Alignment.Center,
                    ) {
                        val initials = settings.userDisplayName.split(" ").mapNotNull { it.firstOrNull()?.uppercaseChar() }.take(2).joinToString("").ifEmpty { "YF" }
                        Text(initials, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold), color = GoldPrimary)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(settings.userDisplayName, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                        Text(
                            text = if (settings.authMode == "google") {
                                settings.profileEmail.ifBlank { "Compte Google connecté" }
                            } else {
                                strings.localProfile
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = if (settings.authMode == "google") StatusGreen else GoldPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Icon(Icons.Rounded.ChevronRight, null, tint = TextTertiary)
                }
            }

            // 2. Provider Center shortcut
            SettingsCard(modifier = Modifier.clickable { onOpenApiKeys() }) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Icon(Icons.Rounded.Key, null, tint = GoldPrimary, modifier = Modifier.size(22.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(strings.providerCenter, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)
                        Text("${ProviderCatalog.TOTAL_PROVIDERS} fournisseurs · ${ProviderCatalog.TOTAL_MODELS} modèles · URL perso · Routage", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                    }
                    Icon(Icons.Rounded.ChevronRight, null, tint = TextTertiary)
                }
            }

            // 3. Sécurité du coffre (non-clipped 2x2 action grid)
            SettingsCard {
                SectionHeader(Icons.Rounded.Shield, strings.vaultSecurityTitle)
                Text(
                    text = "Protection locale chiffrée AES-256 avec clé de récupération personnelle.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary,
                )
                if (recoveryKey.isNotBlank()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianSurface)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                    ) {
                        Text(
                            text = if (revealRecovery) recoveryKey else VaultV2Crypto.maskRecoveryKey(recoveryKey),
                            style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold, letterSpacing = 0.6.sp),
                            color = GoldPrimary,
                        )
                    }
                    // 2x2 equal-width button grid — zero clipping or horizontal scroll on 360dp screens
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            GridActionButton(
                                icon = if (revealRecovery) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                label = if (revealRecovery) "Masquer" else "Afficher",
                                modifier = Modifier.weight(1f),
                            ) { revealRecovery = !revealRecovery }
                            GridActionButton(
                                icon = Icons.Rounded.ContentCopy,
                                label = "Copier",
                                modifier = Modifier.weight(1f),
                            ) {
                                val cb = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                cb.setPrimaryClip(ClipData.newPlainText("YFactory Recovery Key", recoveryKey))
                                notice = true to "Clé de récupération copiée."
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            GridActionButton(
                                icon = Icons.Rounded.Download,
                                label = "Télécharger (.txt)",
                                modifier = Modifier.weight(1f),
                            ) {
                                runCatching { exportKeyLauncher.launch("yfactory-recovery-key.txt") }.onFailure {
                                    val sendIntent = Intent(Intent.ACTION_SEND).apply {
                                        type = "text/plain"
                                        putExtra(Intent.EXTRA_TEXT, VaultV2Crypto.buildExportDocument(recoveryKey, BuildConfig.VERSION_NAME))
                                    }
                                    context.startActivity(Intent.createChooser(sendIntent, "Exporter la clé"))
                                }
                            }
                            GridActionButton(
                                icon = Icons.Rounded.Refresh,
                                label = "Régénérer",
                                modifier = Modifier.weight(1f),
                            ) { showRegenConfirm = true }
                        }
                    }
                }
                HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                ToggleRow(
                    icon = Icons.Rounded.Fingerprint,
                    title = "Verrouillage biométrique / PIN",
                    subtitle = "Protège l'ouverture de l'application localement.",
                    checked = settings.biometricLockEnabled,
                    onChange = { enabled ->
                        scope.launch { preferencesManager?.setBiometricLockEnabled(enabled) }
                    },
                )
            }

            // 4. Langue (16 Languages + Reactive RTL)
            val currentLang = AppLocalization.find(settings.languageCode)
            SettingsCard {
                Row(
                    modifier = Modifier.fillMaxWidth().clickable { showLanguages = !showLanguages },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Rounded.Language, null, tint = GoldPrimary, modifier = Modifier.size(20.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(strings.languageTitle, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                        Text("${currentLang.nativeName} (${currentLang.englishName})${if (currentLang.isRtl) " · RTL" else ""}", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                    }
                    Icon(if (showLanguages) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore, null, tint = TextTertiary)
                }
                AnimatedVisibility(visible = showLanguages) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Spacer(modifier = Modifier.height(6.dp))
                        AppLocalization.LANGUAGES.chunked(2).forEach { pair ->
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                pair.forEach { lang ->
                                    val selected = lang.code == currentLang.code
                                    Row(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(if (selected) GoldContainer else ObsidianSurface)
                                            .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(10.dp))
                                            .clickable {
                                                scope.launch { preferencesManager?.setLanguageCode(lang.code) }
                                            }
                                            .padding(horizontal = 10.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = lang.nativeName,
                                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal),
                                            color = if (selected) GoldPrimary else TextPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f),
                                        )
                                        if (lang.isRtl) {
                                            Text("RTL", style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.sp), color = GoldPrimary)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 5. Taille du texte (Live Preview + 5 Exact Sizes)
            SettingsCard {
                SectionHeader(Icons.Rounded.FormatSize, strings.textSizeTitle)
                // Live preview chat bubbles
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(ObsidianSurface)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                        .padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.End)
                            .clip(RoundedCornerShape(12.dp))
                            .background(GoldContainer)
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Text(strings.previewSampleUser, fontSize = settings.chatFontSizeSp.sp, color = TextPrimary)
                    }
                    Box(
                        modifier = Modifier
                            .align(Alignment.Start)
                            .clip(RoundedCornerShape(12.dp))
                            .background(ObsidianCard)
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Text(
                            text = strings.previewSampleAssistant,
                            fontSize = settings.chatFontSizeSp.sp,
                            lineHeight = (settings.chatFontSizeSp * 1.45f).sp,
                            color = TextPrimary,
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    AppSettings.TEXT_SIZE_OPTIONS.forEach { size ->
                        val selected = settings.chatFontSizeSp == size
                        val label = if (size % 1f == 0f) "${size.toInt()}px" else "${size}px"
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(9.dp))
                                .background(if (selected) GoldPrimary else ObsidianSurface)
                                .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(9.dp))
                                .clickable { scope.launch { preferencesManager?.setChatFontSizeSp(size) } }
                                .padding(vertical = 8.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(label, style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold), color = if (selected) OnGold else TextSecondary, maxLines = 1)
                        }
                    }
                }
            }

            // 6. Écran par défaut
            SettingsCard {
                SectionHeader(Icons.Rounded.Home, strings.defaultScreenTitle)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    AppSettings.DEFAULT_SCREEN_OPTIONS.forEach { (id, label) ->
                        val selected = settings.defaultStartScreen == id
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (selected) GoldPrimary else ObsidianSurface)
                                .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(10.dp))
                                .clickable { scope.launch { preferencesManager?.setDefaultStartScreen(id) } }
                                .padding(vertical = 9.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(label, style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = if (selected) OnGold else TextSecondary, maxLines = 1)
                        }
                    }
                }
            }

            // 7. Apparence et préférences IA
            SettingsCard {
                SectionHeader(Icons.Rounded.Palette, strings.appearanceTitle)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                    AppSettings.THEME_OPTIONS.forEach { (id, label) ->
                        val selected = settings.themeMode == id
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (selected) GoldContainer else ObsidianSurface)
                                .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(10.dp))
                                .clickable { scope.launch { preferencesManager?.setThemeMode(id) } }
                                .padding(vertical = 9.dp, horizontal = 4.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(label, style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, fontWeight = FontWeight.SemiBold), color = if (selected) GoldPrimary else TextSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
                ToggleRow(title = "Auto-navigate", subtitle = "Ouvre automatiquement les résultats générés.", checked = settings.autoNavigate) {
                    scope.launch { preferencesManager?.setAutoNavigate(it) }
                }
                ToggleRow(title = "Retour haptique", subtitle = "Vibrations subtiles sur les actions clés.", checked = settings.hapticsEnabled) {
                    scope.launch { preferencesManager?.setHapticsEnabled(it) }
                }
                ToggleRow(title = "Voix TTS", subtitle = "Active la lecture vocale des réponses.", checked = settings.ttsVoiceEnabled) {
                    scope.launch { preferencesManager?.setTtsVoiceEnabled(it) }
                }
                HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                Row(
                    modifier = Modifier.fillMaxWidth().clickable { showAiPrefs = !showAiPrefs },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Préférences IA (Prompt, Température, Tokens)", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary, modifier = Modifier.weight(1f))
                    Icon(if (showAiPrefs) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore, null, tint = TextTertiary)
                }
                AnimatedVisibility(visible = showAiPrefs) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = promptDraft,
                            onValueChange = { promptDraft = it },
                            label = { Text("System Prompt / Persona") },
                            modifier = Modifier.fillMaxWidth(),
                            minLines = 3,
                            maxLines = 5,
                            shape = RoundedCornerShape(10.dp),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = GoldPrimary,
                                unfocusedBorderColor = ObsidianBorder,
                                focusedContainerColor = ObsidianSurface,
                                unfocusedContainerColor = ObsidianSurface,
                            ),
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ActionPill(null, "Enregistrer") {
                                onSaveSystemPrompt(promptDraft)
                                notice = true to "Prompt système enregistré."
                            }
                            ActionPill(null, "Réinitialiser") {
                                promptDraft = AppSettings.DEFAULT_SYSTEM_PROMPT
                                onSaveSystemPrompt(AppSettings.DEFAULT_SYSTEM_PROMPT)
                            }
                        }
                        Text("Température : %.2f".format(tempDraft), style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                        Slider(
                            value = tempDraft,
                            onValueChange = { tempDraft = it },
                            onValueChangeFinished = { scope.launch { preferencesManager?.setTemperature(tempDraft) } },
                            valueRange = 0f..1.5f,
                            colors = SliderDefaults.colors(thumbColor = GoldPrimary, activeTrackColor = GoldPrimary),
                        )
                        Text("Max Tokens : ${settings.maxTokens}", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(2048, 4096, 8192, 16384).forEach { tk ->
                                val selected = settings.maxTokens == tk
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(if (selected) GoldPrimary else ObsidianSurface)
                                        .clickable { scope.launch { preferencesManager?.setMaxTokens(tk) } }
                                        .padding(vertical = 6.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text("$tk", style = MaterialTheme.typography.labelSmall, color = if (selected) OnGold else TextSecondary)
                                }
                            }
                        }
                    }
                }
            }

            // 8. Paramètres YSearch
            SettingsCard {
                SectionHeader(Icons.Rounded.Search, strings.ysearchSettingsTitle)
                Text("Sources gratuites (sans clé API par défaut).", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                listOf(
                    "duckduckgo" to "DuckDuckGo",
                    "wikipedia" to "Wikipédia",
                    "github" to "GitHub",
                    "arxiv" to "arXiv",
                ).forEach { (id, label) ->
                    ToggleRow(
                        title = label,
                        checked = id in settings.ysearchEnabledSources,
                        onChange = { enabled ->
                            scope.launch { preferencesManager?.toggleYSearchSource(id, enabled) }
                        },
                    )
                }
                if (vaultManager != null) {
                    HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                    Row(
                        modifier = Modifier.fillMaxWidth().clickable { showProSearchKeys = !showProSearchKeys },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Clés Pro Search (optionnelles, chiffrées)", style = MaterialTheme.typography.labelMedium, color = GoldPrimary, modifier = Modifier.weight(1f))
                        Icon(if (showProSearchKeys) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore, null, tint = TextTertiary)
                    }
                    AnimatedVisibility(visible = showProSearchKeys) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("tavily" to "Tavily", "brave" to "Brave Search", "serper" to "Serper", "exa" to "Exa").forEach { (sid, label) ->
                                ProSearchKeyRow(sourceId = sid, label = label, vaultManager = vaultManager) {
                                    notice = true to "Clé $label mise à jour."
                                }
                            }
                        }
                    }
                }
            }

            // 9. Mémoire locale quick link + Auto-Memory toggle
            SettingsCard {
                Row(
                    modifier = Modifier.fillMaxWidth().clickable { onOpenMemory() },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Rounded.Psychology, null, tint = GoldPrimary, modifier = Modifier.size(22.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(strings.localMemory, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                        Text("Gérer les faits locaux et points de contrôle.", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                    }
                    Icon(Icons.Rounded.ChevronRight, null, tint = TextTertiary)
                }
                ToggleRow(
                    title = "Auto-Memory",
                    subtitle = "Mémorise automatiquement vos préférences durables.",
                    checked = settings.autoMemoryEnabled,
                    onChange = { scope.launch { preferencesManager?.setAutoMemoryEnabled(it) } },
                )
            }

            // 10. Stockage, Cloudinary, Backup JSON & À propos
            SettingsCard {
                SectionHeader(Icons.Rounded.Storage, strings.storageAboutTitle)
                storageStats?.let { st ->
                    Text(
                        text = "${st.conversations} discussions · ${st.messages} messages · ${st.images} images · ${st.stories} histoires\n" +
                            "${st.notes} notes · ${st.yapps} YApps · ${st.ymotion} YMotion · ${st.memories} mémoires\n" +
                            "Cache : ${SettingsBackupManager.formatBytes(st.cacheBytes)} · Base SQLite : ${SettingsBackupManager.formatBytes(st.dbBytes)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                    )
                }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        GridActionButton(
                            icon = Icons.Rounded.Download,
                            label = "Backup .json",
                            modifier = Modifier.weight(1f),
                        ) {
                            runCatching { exportBackupLauncher.launch("yfactory-backup.json") }
                        }
                        GridActionButton(
                            icon = Icons.Rounded.Upload,
                            label = "Restaurer .json",
                            modifier = Modifier.weight(1f),
                        ) {
                            runCatching { importBackupLauncher.launch(arrayOf("application/json")) }
                        }
                    }
                    GridActionButton(
                        icon = Icons.Rounded.Refresh,
                        label = "Vider le cache",
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        scope.launch {
                            val freed = SettingsBackupManager.clearCache(context)
                            database?.let { storageStats = SettingsBackupManager.computeStats(context, it) }
                            notice = true to "Cache vidé (${SettingsBackupManager.formatBytes(freed)} libérés)."
                        }
                    }
                }
                HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                // Cloudinary status card
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(ObsidianSurface)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                        .clickable { onOpenApiKeys() }
                        .padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Rounded.Cloud, null, tint = if (cloudinaryCred != null) StatusGreen else TextTertiary)
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Cloudinary Media Storage", style = MaterialTheme.typography.labelLarge, color = TextPrimary)
                        Text(
                            text = if (cloudinaryCred != null) {
                                "Cloud : ${cloudinaryCred.cloudName} · ${storageStats?.images ?: 0} média(s) locaux"
                            } else {
                                "Non configuré · Optionnel via Provider Center"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = if (cloudinaryCred != null) StatusGreen else TextTertiary,
                        )
                    }
                }
                HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                Row(
                    modifier = Modifier.fillMaxWidth().clickable { onOpenAbout() },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Rounded.Info, null, tint = GoldPrimary)
                    Column(modifier = Modifier.weight(1f)) {
                        Text("À propos de YFactory", style = MaterialTheme.typography.labelLarge, color = TextPrimary)
                        Text("Version ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                    }
                    Icon(Icons.Rounded.ChevronRight, null, tint = TextTertiary)
                }
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }

    if (showRegenConfirm && vaultManager != null) {
        AlertDialog(
            onDismissRequest = { showRegenConfirm = false },
            containerColor = ObsidianSurface,
            title = { Text("Régénérer la clé de récupération ?") },
            text = { Text("L'ancienne clé YF-... ne sera plus affichée. Sauvegardez la nouvelle clé dans un endroit sûr.") },
            confirmButton = {
                TextButton(onClick = {
                    recoveryKey = vaultManager.regenerateVaultV2RecoveryKey()
                    revealRecovery = true
                    showRegenConfirm = false
                    notice = true to "Nouvelle clé de récupération générée."
                }) { Text("Régénérer", color = GoldPrimary) }
            },
            dismissButton = {
                TextButton(onClick = { showRegenConfirm = false }) { Text("Annuler", color = TextSecondary) }
            },
        )
    }
}

@Composable
private fun ProSearchKeyRow(
    sourceId: String,
    label: String,
    vaultManager: VaultManager,
    onSaved: () -> Unit,
) {
    var draft by remember { mutableStateOf("") }
    var configured by remember { mutableStateOf(vaultManager.hasSecretAlias("ysearch-$sourceId")) }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        OutlinedTextField(
            value = draft,
            onValueChange = { draft = it },
            label = { Text(if (configured) "$label (configurée)" else "$label (opt.)") },
            visualTransformation = PasswordVisualTransformation(),
            singleLine = true,
            modifier = Modifier.weight(1f),
            shape = RoundedCornerShape(10.dp),
        )
        TextButton(onClick = {
            if (draft.isNotBlank()) {
                vaultManager.saveYSearchByokKey(sourceId, draft.trim())
                draft = ""
                configured = true
                onSaved()
            } else if (configured) {
                vaultManager.deleteYSearchByokKey(sourceId)
                configured = false
                onSaved()
            }
        }) { Text(if (draft.isNotBlank()) "OK" else if (configured) "Effacer" else "OK", color = GoldPrimary) }
    }
}

@Composable
fun AboutScreen(
    onBack: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        SubScreenTopBar(title = "À propos de YFactory", onBack = onBack)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Spacer(modifier = Modifier.height(10.dp))
            YFactoryLogoBadge(size = 64.dp)
            Text("YFactory", style = MaterialTheme.typography.headlineMedium, color = TextPrimary)
            Text(
                text = "Version ${BuildConfig.VERSION_NAME}",
                style = MaterialTheme.typography.labelMedium,
                color = GoldPrimary,
            )

            InfoCard(
                title = "Confidentialité & exécution directe",
                body = "Aucun serveur intermédiaire, aucune télémétrie, aucune clé intégrée. " +
                    "Vos requêtes partent directement depuis votre appareil vers les ${ProviderCatalog.TOTAL_PROVIDERS} fournisseurs IA pris en charge.",
            )
            InfoCard(
                title = "Coffre sécurisé",
                body = "Vos clés d'accès, en-têtes personnalisés et jetons sont chiffrés sur votre appareil " +
                    "et protégés par votre clé de récupération YF-XXXX-XXXX-XXXX-XXXX.",
            )
            InfoCard(
                title = "Suites intégrées",
                body = "Agent IA, YSearch (Off / Web / Deep), Projets, Studio Image (Créer, Pollinations, Modifier, Caméra), " +
                    "Mes histoires (5 à 100 scènes, ZIP, Higgsfield), PDF Book Publisher (10 modèles), YApps, YNotes, YMotion, Connecteurs, Compétences et Mémoire locale.",
            )
        }
    }
}

@Composable
private fun SettingsCard(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) { content() }
}

@Composable
private fun SectionHeader(icon: ImageVector, title: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(icon, null, tint = GoldPrimary, modifier = Modifier.size(19.dp))
        Text(title, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
    }
}

@Composable
private fun ToggleRow(
    title: String,
    checked: Boolean,
    icon: ImageVector? = null,
    subtitle: String? = null,
    onChange: (Boolean) -> Unit,
) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        if (icon != null) {
            Icon(icon, null, tint = GoldPrimary, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(8.dp))
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyMedium, color = TextPrimary)
            if (!subtitle.isNullOrBlank()) {
                Text(subtitle, style = MaterialTheme.typography.labelSmall, color = TextTertiary)
            }
        }
        Switch(
            checked = checked,
            onCheckedChange = onChange,
            colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
        )
    }
}

@Composable
private fun GridActionButton(
    icon: ImageVector?,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier = modifier
            .height(42.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(ObsidianSurface)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
            .clickable { onClick() }
            .padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
            Spacer(modifier = Modifier.width(6.dp))
        }
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
            color = GoldPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun ActionPill(icon: ImageVector?, label: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(ObsidianSurface)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
            .clickable { onClick() }
            .padding(horizontal = 10.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        if (icon != null) Icon(icon, null, tint = GoldPrimary, modifier = Modifier.size(14.dp))
        Text(label, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium), color = GoldPrimary, maxLines = 1)
    }
}

@Composable
private fun InfoCard(title: String, body: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(ObsidianCard)
            .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(title, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
        Text(body, style = MaterialTheme.typography.bodySmall, color = TextSecondary)
    }
}

@Composable
private fun SubScreenTopBar(
    title: String,
    onBack: () -> Unit,
) {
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
            Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Retour", tint = TextPrimary)
        }
        Text(title, style = MaterialTheme.typography.titleMedium, color = TextPrimary)
    }
}
