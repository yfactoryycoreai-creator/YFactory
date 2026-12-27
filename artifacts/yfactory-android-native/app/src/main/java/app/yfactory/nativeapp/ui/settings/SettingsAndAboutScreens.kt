package app.yfactory.nativeapp.ui.settings

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Cloud
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.FormatSize
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Psychology
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Storage
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Upload
import androidx.compose.material.icons.rounded.VerifiedUser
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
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
import app.yfactory.nativeapp.theme.GoldSatin
import app.yfactory.nativeapp.theme.InputSurface
import app.yfactory.nativeapp.theme.LocalUiStrings
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.OnGoldSatin
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.theme.YFShapes
import app.yfactory.nativeapp.ui.components.AutoSaveEffect
import app.yfactory.nativeapp.ui.components.RoundedBackButton
import app.yfactory.nativeapp.ui.components.UserAccountAvatar
import app.yfactory.nativeapp.ui.components.YFIcons
import app.yfactory.nativeapp.ui.components.YFactoryLogoBadge
import app.yfactory.nativeapp.ui.components.pressScale
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class SettingsSubview {
    HUB,
    VAULT_SECURITY,
    LANGUAGE,
    FONT_SIZE,
    DEFAULT_SCREEN,
    PREFERENCES,
    STORAGE_ABOUT,
}

/**
 * Strict 1:1 mirror of React `artifacts/yfactory/src/pages/settings.tsx`:
 * - Hub screen with `← | Paramètres | [sign-out]` top bar, Profile summary card, and exact 3 grouped sections.
 * - Dedicated sub-screens for Vault Security, Language (with sticky Confirm & Save footer),
 *   Text Size, Default Screen, Appearance & Preferences, and Storage & About.
 */
@Composable
fun SettingsScreen(
    settings: AppSettings,
    vaultManager: VaultManager? = null,
    database: YFactoryDatabase? = null,
    preferencesManager: PreferencesManager? = null,
    activeSkillCount: Int = 0,
    onSaveSystemPrompt: (String) -> Unit,
    onOpenSkills: () -> Unit = {},
    onOpenApiKeys: () -> Unit,
    onOpenMemory: () -> Unit = {},
    onOpenProfile: () -> Unit = {},
    onOpenAbout: () -> Unit = {},
    onBack: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isAr = settings.languageCode == "ar"
    val isEn = settings.languageCode == "en"

    var subview by rememberSaveable { mutableStateOf(SettingsSubview.HUB) }
    var notice by remember { mutableStateOf<Pair<Boolean, String>?>(null) }
    var showSignOutDialog by remember { mutableStateOf(false) }

    // Vault v2 Recovery Key state
    var recoveryKey by remember {
        mutableStateOf(vaultManager?.getOrCreateVaultV2RecoveryKey().orEmpty())
    }
    var revealRecovery by remember { mutableStateOf(false) }
    var showRegenConfirm by remember { mutableStateOf(false) }

    // Language sub-screen state
    var langSearch by remember { mutableStateOf("") }
    var pendingLangCode by remember(settings.languageCode) { mutableStateOf(settings.languageCode) }

    // AI Preferences & YSearch expandable sections
    var showAiPrefs by remember { mutableStateOf(false) }
    var showProSearchKeys by remember { mutableStateOf(false) }
    var promptDraft by remember(settings.systemPrompt) { mutableStateOf(settings.systemPrompt) }
    var tempDraft by remember(settings.temperature) { mutableFloatStateOf(settings.temperature) }

    // Live storage stats
    var storageStats by remember { mutableStateOf<LocalStorageStats?>(null) }
    val cloudinaryCred = remember { vaultManager?.parseCloudinaryCredential() }

    // Auto-dismiss transient notice cleanly
    LaunchedEffect(notice) {
        if (notice != null) {
            delay(3200)
            notice = null
        }
    }

    // Global Auto-Save for AI Preferences (System Prompt & Temperature) on debounce, ON_PAUSE, ON_STOP, and Back exit
    AutoSaveEffect(
        value = promptDraft.trim(),
        savedValue = settings.systemPrompt.trim(),
        debounceMs = 650L,
        enabled = promptDraft.trim().isNotEmpty(),
    ) { updatedPrompt ->
        onSaveSystemPrompt(updatedPrompt)
    }
    AutoSaveEffect(
        value = tempDraft,
        savedValue = settings.temperature,
        debounceMs = 350L,
    ) { updatedTemp ->
        scope.launch { preferencesManager?.setTemperature(updatedTemp) }
    }

    LaunchedEffect(database, subview) {
        if (database != null && subview == SettingsSubview.STORAGE_ABOUT) {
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

    val topTitle = when (subview) {
        SettingsSubview.HUB -> strings.settings
        SettingsSubview.VAULT_SECURITY -> strings.vaultSecurityTitle
        SettingsSubview.LANGUAGE -> strings.languageTitle
        SettingsSubview.FONT_SIZE -> strings.textSizeTitle
        SettingsSubview.DEFAULT_SCREEN -> strings.defaultScreenTitle
        SettingsSubview.PREFERENCES -> strings.appearanceTitle
        SettingsSubview.STORAGE_ABOUT -> strings.storageAboutTitle
    }

    val currentLang = AppLocalization.find(settings.languageCode)
    val currentFontLabel = remember(settings.chatFontSizeSp, isAr, isEn) {
        val px = if (settings.chatFontSizeSp % 1f == 0f) "${settings.chatFontSizeSp.toInt()}px" else "${settings.chatFontSizeSp}px"
        when (settings.chatFontSizeSp) {
            13f -> if (isAr) "صغير ($px)" else if (isEn) "Small ($px)" else "Petit ($px)"
            14.5f -> if (isAr) "عادي ($px)" else if (isEn) "Normal ($px)" else "Normal ($px)"
            16f -> if (isAr) "متوسط ($px)" else if (isEn) "Medium ($px)" else "Moyen ($px)"
            17.5f -> if (isAr) "كبير ($px)" else if (isEn) "Large ($px)" else "Grand ($px)"
            else -> if (isAr) "كبير جداً ($px)" else if (isEn) "Extra Large ($px)" else "Très grand ($px)"
        }
    }
    val currentDefaultLabel = when (settings.defaultStartScreen) {
        "images" -> strings.tabImages
        "stories" -> strings.tabStories
        else -> strings.tabAgent
    }
    val currentThemeLabel = when (settings.themeMode) {
        "amoled_black" -> "AMOLED Pure"
        "light" -> if (isAr) "فاتح" else if (isEn) "Light" else "Clair"
        else -> "Obsidian Gold"
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        // Exact React Settings top bar: rounded-square <- | Title | [sign-out icon on HUB]
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp)
                .background(ObsidianBg)
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            RoundedBackButton(
                contentDescription = strings.back,
                onClick = {
                    if (subview == SettingsSubview.HUB) onBack() else {
                        subview = SettingsSubview.HUB
                        notice = null
                    }
                },
            )
            Text(
                text = topTitle,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold, fontSize = 17.sp),
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (subview == SettingsSubview.HUB) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .pressScale(0.95f)
                        .clip(RoundedCornerShape(12.dp))
                        .background(ObsidianCard)
                        .border(0.5.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                        .clickable {
                            if (settings.authMode == "google") showSignOutDialog = true else onOpenProfile()
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = YFIcons.LogOut,
                        contentDescription = if (isAr) "تسجيل الخروج" else if (isEn) "Sign out" else "Se déconnecter",
                        tint = TextSecondary,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        app.yfactory.nativeapp.ui.components.PredictiveBackContainer(
            enabled = subview != SettingsSubview.HUB,
            screenKey = subview,
            surfaceColor = ObsidianBg,
            onBack = {
                subview = SettingsSubview.HUB
                notice = null
            },
            modifier = Modifier.weight(1f).fillMaxWidth(),
        ) {
            when (subview) {
                SettingsSubview.HUB -> {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(20.dp),
                    ) {
                        // Profile summary card (Real Avatar + Display Name + Email + >)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .pressScale(0.98f)
                                .clip(YFShapes.Card)
                                .background(ObsidianCard)
                                .border(0.5.dp, ObsidianBorder, YFShapes.Card)
                                .clickable { onOpenProfile() }
                                .padding(horizontal = 16.dp, vertical = 15.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            UserAccountAvatar(
                                photoUrl = settings.profilePhotoUrl,
                                size = 46.dp,
                            )
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = settings.userDisplayName.ifBlank { strings.localProfile },
                                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = if (settings.isGoogleSignedIn) {
                                        settings.profileEmail.ifBlank {
                                            if (isAr) "حساب Google"
                                            else if (isEn) "Google Account"
                                            else "Compte Google"
                                        }
                                    } else {
                                        strings.localProfile
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Icon(YFIcons.ChevronRight, null, tint = TextTertiary, modifier = Modifier.size(18.dp))
                        }

                        // Group 1: IA et fournisseurs (exact React — NO invented 7/7 permissions row!)
                        SettingsGroupSection(
                            label = if (isAr) "الذكاء الاصطناعي والمزودون" else if (isEn) "AI & Providers" else "IA et fournisseurs",
                        ) {
                            SettingsHubRow(
                                icon = YFIcons.Sparkles,
                                title = if (isAr) "المهارات (Skills)" else "Skills",
                                subtitle = if (isAr) "تخصيص أسلوب وقواعد الذكاء الاصطناعي" else "Manage custom AI behaviors",
                                badge = if (activeSkillCount > 0) "$activeSkillCount" else null,
                                onClick = onOpenSkills,
                            )
                            SettingsRowDivider()
                            SettingsHubRow(
                                icon = YFIcons.Lock,
                                title = strings.providerCenter,
                                subtitle = if (isAr) "أدر مفاتيح API بأمان." else if (isEn) "Manage your API keys securely." else "Gérez vos clés API en toute sécurité.",
                                onClick = onOpenApiKeys,
                            )
                            SettingsRowDivider()
                            SettingsHubRow(
                                icon = YFIcons.Key,
                                title = strings.vaultSecurityTitle,
                                subtitle = if (isAr) "مفتوح · v2 Zero-Knowledge" else if (isEn) "Unlocked · v2 Zero-Knowledge" else "Déverrouillé · v2 Zero-Knowledge",
                                onClick = { subview = SettingsSubview.VAULT_SECURITY },
                            )
                        }

                        // Group 2: Personnalisation
                        SettingsGroupSection(
                            label = if (isAr) "التخصيص والتجربة" else if (isEn) "Personalization" else "Personnalisation",
                        ) {
                            SettingsHubRow(
                                icon = YFIcons.Globe,
                                title = strings.languageTitle,
                                subtitle = currentLang.nativeName,
                                onClick = {
                                    pendingLangCode = settings.languageCode
                                    langSearch = ""
                                    subview = SettingsSubview.LANGUAGE
                                },
                            )
                            SettingsRowDivider()
                            SettingsHubRow(
                                icon = YFIcons.TypeIcon,
                                title = strings.textSizeTitle,
                                subtitle = currentFontLabel,
                                onClick = { subview = SettingsSubview.FONT_SIZE },
                            )
                            SettingsRowDivider()
                            SettingsHubRow(
                                icon = YFIcons.Home,
                                title = strings.defaultScreenTitle,
                                subtitle = currentDefaultLabel,
                                onClick = { subview = SettingsSubview.DEFAULT_SCREEN },
                            )
                            SettingsRowDivider()
                            SettingsHubRow(
                                icon = YFIcons.Sliders,
                                title = strings.appearanceTitle,
                                subtitle = "$currentThemeLabel · ${if (settings.autoNavigate) "Auto-navigate" else "Manuel"}",
                                onClick = { subview = SettingsSubview.PREFERENCES },
                            )
                        }

                        // Group 3: Application
                        SettingsGroupSection(
                            label = if (isAr) "التطبيق والتخزين" else if (isEn) "App & Storage" else "Application",
                        ) {
                            SettingsHubRow(
                                icon = YFIcons.HardDrive,
                                title = strings.storageAboutTitle,
                                subtitle = if (isAr) "التخزين وحول YFactory" else if (isEn) "Storage usage & app info" else "Utilisation du stockage et infos",
                                onClick = { subview = SettingsSubview.STORAGE_ABOUT },
                            )
                        }

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 4.dp, bottom = 16.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("YFactory", style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                            Text("  ·  ", style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                            Text(
                                text = if (isAr) "مساحة المبدع" else if (isEn) "Creator Workspace" else "Espace créateur",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextTertiary,
                            )
                        }
                    }
                }

                SettingsSubview.VAULT_SECURITY -> {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        NoticeBanner(notice) { notice = null }

                        SettingsCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = if (isAr) "حالة الخزنة" else if (isEn) "Vault Status" else "Statut du coffre",
                                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                )
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(100.dp))
                                        .background(StatusGreen.copy(alpha = 0.14f))
                                        .padding(horizontal = 10.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Icon(Icons.Rounded.VerifiedUser, null, tint = StatusGreen, modifier = Modifier.size(13.dp))
                                    Text(
                                        text = "v2 Zero-Knowledge",
                                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                        color = StatusGreen,
                                    )
                                }
                            }

                            Text(
                                text = if (isAr) "مفتاح الاسترداد الشخصي" else if (isEn) "Personal Recovery Key" else "Clé de récupération personnelle",
                                style = MaterialTheme.typography.labelMedium,
                                color = TextSecondary,
                            )

                            if (recoveryKey.isNotBlank()) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(ObsidianSurface)
                                        .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                                        .padding(horizontal = 12.dp, vertical = 12.dp),
                                ) {
                                    Text(
                                        text = if (revealRecovery) recoveryKey else VaultV2Crypto.maskRecoveryKey(recoveryKey),
                                        style = MaterialTheme.typography.bodySmall.copy(
                                            fontFamily = FontFamily.Monospace,
                                            fontWeight = FontWeight.SemiBold,
                                            letterSpacing = 0.6.sp,
                                        ),
                                        color = TextPrimary,
                                    )
                                }

                                // Non-clipped 2x2 action grid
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
                                            isGold = true,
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
                                            label = "Télécharger",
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

                            Text(
                                text = "Chiffrement local AES-256-GCM. Vos clés API ne quittent jamais votre appareil en clair.",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary,
                            )
                        }

                        SettingsCard {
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
                    }
                }

                SettingsSubview.LANGUAGE -> {
                    val filteredLangs = remember(langSearch) {
                        val q = langSearch.trim().lowercase()
                        if (q.isEmpty()) AppLocalization.LANGUAGES
                        else AppLocalization.LANGUAGES.filter {
                            it.nativeName.lowercase().contains(q) ||
                                it.englishName.lowercase().contains(q) ||
                                it.code.lowercase().contains(q)
                        }
                    }
                    Column(modifier = Modifier.fillMaxSize()) {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .verticalScroll(rememberScrollState())
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            NoticeBanner(notice) { notice = null }

                            // Search box
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(44.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(ObsidianCard)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                                    .padding(horizontal = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(Icons.Rounded.Search, null, tint = TextTertiary, modifier = Modifier.size(18.dp))
                                Box(modifier = Modifier.weight(1f)) {
                                    if (langSearch.isEmpty()) {
                                        Text(
                                            text = if (isAr) "ابحث عن لغة..." else if (isEn) "Search languages..." else "Rechercher une langue...",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = TextTertiary,
                                        )
                                    }
                                    BasicTextField(
                                        value = langSearch,
                                        onValueChange = { langSearch = it },
                                        singleLine = true,
                                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = TextPrimary),
                                        cursorBrush = SolidColor(GoldPrimary),
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                                if (langSearch.isNotEmpty()) {
                                    Icon(
                                        Icons.Rounded.Close,
                                        "Effacer",
                                        tint = TextTertiary,
                                        modifier = Modifier.size(16.dp).clickable { langSearch = "" },
                                    )
                                }
                            }

                            filteredLangs.forEach { lang ->
                                val selected = lang.code.equals(pendingLangCode, ignoreCase = true)
                                RadioOptionCard(
                                    title = lang.nativeName,
                                    subtitle = if (lang.isRtl) "${lang.englishName} · RTL" else lang.englishName,
                                    selected = selected,
                                    onClick = {
                                        pendingLangCode = lang.code
                                        scope.launch {
                                            preferencesManager?.setLanguageCode(lang.code)
                                        }
                                    },
                                )
                            }
                        }

                        // Sticky bottom Confirm & Save footer matching React .yf-stg-fixed-footer
                        HorizontalDivider(thickness = 1.dp, color = ObsidianBorder)
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(ObsidianSurface)
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                        ) {
                            val changed = !pendingLangCode.equals(settings.languageCode, ignoreCase = true)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(46.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(if (changed) GoldPrimary else GoldPrimary.copy(alpha = 0.45f))
                                    .clickable(enabled = changed) {
                                        scope.launch {
                                            preferencesManager?.setLanguageCode(pendingLangCode)
                                            notice = true to (
                                                if (pendingLangCode == "ar") "تم تطبيق اللغة وحفظها بنجاح."
                                                else if (pendingLangCode == "en") "Language saved & applied."
                                                else "Langue enregistrée et appliquée."
                                                )
                                        }
                                    },
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.Center,
                            ) {
                                Icon(Icons.Rounded.Check, null, tint = OnGold, modifier = Modifier.size(17.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = if (isAr) "تأكيد وحفظ اللغة" else if (isEn) "Confirm & Save Language" else "Confirmer et enregistrer",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = OnGold,
                                )
                            }
                        }
                    }
                }

                SettingsSubview.FONT_SIZE -> {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        SettingsCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = if (isAr) "معاينة فورية" else if (isEn) "Live Chat Preview" else "Aperçu en direct",
                                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                )
                                Text(currentFontLabel, style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(ObsidianSurface)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                                    .padding(12.dp),
                            ) {
                                Text(
                                    text = strings.previewSampleAssistant,
                                    fontSize = settings.chatFontSizeSp.sp,
                                    lineHeight = (settings.chatFontSizeSp * 1.48f).sp,
                                    color = TextPrimary,
                                )
                            }
                            val currentIdx = AppSettings.TEXT_SIZE_OPTIONS.indexOf(settings.chatFontSizeSp).coerceAtLeast(0)
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text("A", fontSize = 12.sp, color = TextSecondary)
                                Slider(
                                    value = currentIdx.toFloat(),
                                    onValueChange = { idx ->
                                        val next = AppSettings.TEXT_SIZE_OPTIONS[idx.toInt().coerceIn(0, AppSettings.TEXT_SIZE_OPTIONS.lastIndex)]
                                        scope.launch { preferencesManager?.setChatFontSizeSp(next) }
                                    },
                                    valueRange = 0f..(AppSettings.TEXT_SIZE_OPTIONS.lastIndex).toFloat(),
                                    steps = AppSettings.TEXT_SIZE_OPTIONS.size - 2,
                                    modifier = Modifier.weight(1f),
                                    colors = SliderDefaults.colors(thumbColor = GoldPrimary, activeTrackColor = GoldPrimary),
                                )
                                Text("A", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = TextPrimary)
                            }
                        }

                        AppSettings.TEXT_SIZE_OPTIONS.forEach { size ->
                            val selected = settings.chatFontSizeSp == size
                            val px = if (size % 1f == 0f) "${size.toInt()}px" else "${size}px"
                            val pct = ((size / 14.5f) * 100).toInt()
                            val label = when (size) {
                                13f -> if (isAr) "صغير" else if (isEn) "Small" else "Petit"
                                14.5f -> if (isAr) "عادي" else if (isEn) "Normal" else "Normal"
                                16f -> if (isAr) "متوسط" else if (isEn) "Medium" else "Moyen"
                                17.5f -> if (isAr) "كبير" else if (isEn) "Large" else "Grand"
                                else -> if (isAr) "كبير جداً" else if (isEn) "Extra Large" else "Très grand"
                            }
                            RadioOptionCard(
                                title = label,
                                subtitle = "$px · $pct%",
                                selected = selected,
                                onClick = { scope.launch { preferencesManager?.setChatFontSizeSp(size) } },
                            )
                        }
                    }
                }

                SettingsSubview.DEFAULT_SCREEN -> {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text(
                            text = if (isAr) "اختر القسم الذي يفتح تلقائياً عند تشغيل التطبيق."
                            else if (isEn) "Choose which workspace opens automatically when you launch YFactory AI."
                            else "Choisissez l'espace de travail qui s'ouvre automatiquement au lancement.",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondary,
                        )
                        val options = listOf(
                            Triple(
                                "agent",
                                Icons.Rounded.ChatBubbleOutline,
                                (if (isAr) "الوكيل (Agent)" else "Agent") to (
                                    if (isAr) "ابدأ مباشرةً بمحادثة جديدة ونظيفة مع الوكيل"
                                    else if (isEn) "Open directly into a clean new AI Agent workspace on launch"
                                    else "Ouvrir directement une nouvelle session Agent au lancement"
                                    ),
                            ),
                            Triple(
                                "images",
                                Icons.Rounded.Image,
                                strings.tabImages to (
                                    if (isAr) "افتح توليد وتعديل الصور كواجهة رئيسية"
                                    else if (isEn) "Launch straight into image generation and editing"
                                    else "Ouvrir directement la génération et retouche d'images"
                                    ),
                            ),
                            Triple(
                                "stories",
                                Icons.Rounded.AutoStories,
                                strings.tabStories to (
                                    if (isAr) "افتح مصنع القصص المصوّرة وناشر كتب PDF مباشرةً"
                                    else if (isEn) "Launch into Story Factory & PDF Book Publisher"
                                    else "Ouvrir Mes histoires et PDF Book Publisher"
                                    ),
                            ),
                        )
                        options.forEach { (id, icon, copy) ->
                            RadioOptionCard(
                                icon = icon,
                                title = copy.first,
                                subtitle = copy.second,
                                selected = settings.defaultStartScreen == id,
                                onClick = { scope.launch { preferencesManager?.setDefaultStartScreen(id) } },
                            )
                        }
                    }
                }

                SettingsSubview.PREFERENCES -> {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        NoticeBanner(notice) { notice = null }

                        SettingsCard {
                            Text(
                                text = if (isAr) "مظهر التطبيق" else if (isEn) "App Theme" else "Thème de l'application",
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                            )
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(ObsidianSurface)
                                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                    .padding(3.dp),
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                AppSettings.THEME_OPTIONS.forEach { (id, label) ->
                                    val selected = settings.themeMode == id
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(if (selected) ObsidianRaised else Color.Transparent)
                                            .border(
                                                1.dp,
                                                if (selected) ObsidianBorder else Color.Transparent,
                                                RoundedCornerShape(8.dp),
                                            )
                                            .clickable { scope.launch { preferencesManager?.setThemeMode(id) } }
                                            .padding(vertical = 8.dp, horizontal = 4.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = label,
                                            style = MaterialTheme.typography.labelSmall.copy(
                                                fontSize = 10.5.sp,
                                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                            ),
                                            color = if (selected) TextPrimary else TextSecondary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                            ToggleRow(
                                title = "Auto-navigate",
                                subtitle = "Ouvre automatiquement les résultats générés.",
                                checked = settings.autoNavigate,
                            ) { scope.launch { preferencesManager?.setAutoNavigate(it) } }
                            ToggleRow(
                                title = "Retour haptique",
                                subtitle = "Vibrations subtiles sur les actions clés.",
                                checked = settings.hapticsEnabled,
                            ) { scope.launch { preferencesManager?.setHapticsEnabled(it) } }
                            ToggleRow(
                                title = "Voix TTS",
                                subtitle = "Active la lecture vocale des réponses.",
                                checked = settings.ttsVoiceEnabled,
                            ) { scope.launch { preferencesManager?.setTtsVoiceEnabled(it) } }
                        }

                        // AI Preferences (expandable)
                        SettingsCard {
                            Row(
                                modifier = Modifier.fillMaxWidth().clickable { showAiPrefs = !showAiPrefs },
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "Préférences IA (Prompt, Température, Tokens)",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                    modifier = Modifier.weight(1f),
                                )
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
                                        GridActionButton(null, "Enregistrer", isGold = true, modifier = Modifier.weight(1f)) {
                                            onSaveSystemPrompt(promptDraft)
                                            notice = true to "Prompt système enregistré."
                                        }
                                        GridActionButton(null, "Réinitialiser", modifier = Modifier.weight(1f)) {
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
                                                    .background(if (selected) ObsidianRaised else ObsidianSurface)
                                                    .border(
                                                        1.dp,
                                                        if (selected) GoldPrimary.copy(alpha = 0.6f) else ObsidianBorder,
                                                        RoundedCornerShape(8.dp),
                                                    )
                                                    .clickable { scope.launch { preferencesManager?.setMaxTokens(tk) } }
                                                    .padding(vertical = 7.dp),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Text(
                                                    text = "$tk",
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = if (selected) GoldPrimary else TextSecondary,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // YSearch Settings
                        SettingsCard {
                            Text(
                                text = strings.ysearchSettingsTitle,
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                            )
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
                                    Text("Clés Pro Search (optionnelles, chiffrées)", style = MaterialTheme.typography.labelMedium, color = TextPrimary, modifier = Modifier.weight(1f))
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

                        // Local Memory
                        SettingsCard {
                            Row(
                                modifier = Modifier.fillMaxWidth().clickable { onOpenMemory() },
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Icon(Icons.Rounded.Psychology, null, tint = TextSecondary, modifier = Modifier.size(20.dp))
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
                    }
                }

                SettingsSubview.STORAGE_ABOUT -> {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        NoticeBanner(notice) { notice = null }

                        SettingsCard {
                            Text(
                                text = if (isAr) "التخزين المحلي" else if (isEn) "Local Storage" else "Stockage local",
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                            )
                            storageStats?.let { st ->
                                Text(
                                    text = "${st.conversations} discussions · ${st.messages} messages · ${st.images} images · ${st.stories} histoires\n" +
                                        "${st.notes} notes · ${st.yapps} YApps · ${st.ymotion} YMotion · ${st.memories} mémoires\n" +
                                        "Cache : ${SettingsBackupManager.formatBytes(st.cacheBytes)} · SQLite : ${SettingsBackupManager.formatBytes(st.dbBytes)}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextSecondary,
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                GridActionButton(Icons.Rounded.Download, "Backup .json", modifier = Modifier.weight(1f)) {
                                    runCatching { exportBackupLauncher.launch("yfactory-backup.json") }
                                }
                                GridActionButton(Icons.Rounded.Upload, "Restaurer .json", modifier = Modifier.weight(1f)) {
                                    runCatching { importBackupLauncher.launch(arrayOf("application/json")) }
                                }
                            }
                            GridActionButton(Icons.Rounded.Refresh, "Vider le cache temporaire", modifier = Modifier.fillMaxWidth()) {
                                scope.launch {
                                    val freed = SettingsBackupManager.clearCache(context)
                                    database?.let { storageStats = SettingsBackupManager.computeStats(context, it) }
                                    notice = true to "Cache vidé (${SettingsBackupManager.formatBytes(freed)} libérés)."
                                }
                            }
                        }

                        SettingsCard {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onOpenApiKeys() },
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Icon(Icons.Rounded.Cloud, null, tint = if (cloudinaryCred != null) StatusGreen else TextSecondary)
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Cloudinary Media Storage", style = MaterialTheme.typography.labelLarge, color = TextPrimary)
                                    Text(
                                        text = if (cloudinaryCred != null) {
                                            "Cloud : ${cloudinaryCred.cloudName}"
                                        } else {
                                            "Non configuré · Optionnel via Clés API"
                                        },
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (cloudinaryCred != null) StatusGreen else TextTertiary,
                                    )
                                }
                                Icon(Icons.Rounded.ChevronRight, null, tint = TextTertiary)
                            }
                        }

                        // About YFactory card (mirrors React .settings-info-card)
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                                .clickable { onOpenAbout() }
                                .padding(18.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            YFactoryLogoBadge(size = 44.dp)
                            Text(
                                text = if (isAr) "حول YFactory" else if (isEn) "About YFactory" else "À propos de YFactory",
                                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                            )
                            Text(
                                text = "Studio IA unifié (Agent, Image, Mes histoires, PDF Book Publisher) propulsé par vos clés chiffrées (BYOK).",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(100.dp))
                                        .background(ObsidianRaised)
                                        .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                                        .padding(horizontal = 10.dp, vertical = 4.dp),
                                ) {
                                    Text("YFactory AI · Native", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                                }
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(100.dp))
                                        .background(ObsidianRaised)
                                        .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                                        .padding(horizontal = 10.dp, vertical = 4.dp),
                                ) {
                                    Text(
                                        text = "v${BuildConfig.VERSION_NAME}",
                                        style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                                        color = TextPrimary,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showRegenConfirm && vaultManager != null) {
        AlertDialog(
            onDismissRequest = { showRegenConfirm = false },
            shape = YFShapes.Dialog,
            containerColor = ObsidianCard,
            title = { Text("Régénérer la clé de récupération ?", color = TextPrimary) },
            text = { Text("L'ancienne clé YF-... ne sera plus affichée. Sauvegardez la nouvelle clé dans un endroit sûr.", color = TextSecondary) },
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

    if (showSignOutDialog) {
        AlertDialog(
            onDismissRequest = { showSignOutDialog = false },
            shape = YFShapes.Dialog,
            containerColor = ObsidianCard,
            title = { Text(if (isAr) "تسجيل الخروج؟" else if (isEn) "Sign out?" else "Se déconnecter ?", color = TextPrimary) },
            text = { Text("Vous reviendrez à l'écran de connexion. Vos discussions et clés API restent enregistrées sur cet appareil.", color = TextSecondary) },
            confirmButton = {
                TextButton(onClick = {
                    showSignOutDialog = false
                    scope.launch {
                        vaultManager?.clearAuthToken()
                        preferencesManager?.signOutAccount()
                    }
                }) { Text(if (isAr) "تسجيل الخروج" else if (isEn) "Sign out" else "Se déconnecter", color = StatusRed) }
            },
            dismissButton = {
                TextButton(onClick = { showSignOutDialog = false }) { Text(strings.cancel, color = TextSecondary) }
            },
        )
    }
}

@Composable
private fun SettingsGroupSection(
    label: String,
    content: @Composable () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium.copy(
                fontWeight = FontWeight.Medium,
                letterSpacing = 0.2.sp,
            ),
            color = TextSecondary,
            modifier = Modifier.padding(horizontal = 6.dp),
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(YFShapes.Card)
                .background(ObsidianCard)
                .border(0.5.dp, ObsidianBorder, YFShapes.Card),
        ) {
            content()
        }
    }
}

@Composable
private fun SettingsHubRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    badge: String? = null,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .pressScale(0.99f)
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 15.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(13.dp),
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(11.dp))
                .background(ObsidianRaised)
                .border(0.5.dp, ObsidianBorder, RoundedCornerShape(11.dp)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = TextSecondary,
                modifier = Modifier.size(18.dp),
            )
        }
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.labelSmall,
                color = TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (!badge.isNullOrBlank()) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(100.dp))
                    .background(GoldContainer)
                    .padding(horizontal = 8.dp, vertical = 2.dp),
            ) {
                Text(badge, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)
            }
        }
        Icon(YFIcons.ChevronRight, null, tint = TextTertiary, modifier = Modifier.size(18.dp))
    }
}

@Composable
private fun SettingsRowDivider() {
    HorizontalDivider(
        thickness = 0.5.dp,
        color = ObsidianBorder,
        modifier = Modifier.padding(start = 64.dp),
    )
}

@Composable
private fun RadioOptionCard(
    title: String,
    subtitle: String,
    selected: Boolean,
    icon: ImageVector? = null,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .pressScale(0.98f)
            .clip(YFShapes.CardCompact)
            .background(ObsidianCard)
            .border(
                width = if (selected) 0.9.dp else 0.5.dp,
                color = if (selected) GoldPrimary.copy(alpha = 0.65f) else ObsidianBorder,
                shape = YFShapes.CardCompact,
            )
            .clickable { onClick() }
            .padding(horizontal = 15.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (icon != null) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(RoundedCornerShape(11.dp))
                    .background(if (selected) GoldContainer else ObsidianRaised),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, null, tint = if (selected) GoldPrimary else TextSecondary, modifier = Modifier.size(18.dp))
            }
        }
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                color = TextPrimary,
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.labelSmall,
                color = TextSecondary,
            )
        }
        Box(
            modifier = Modifier
                .size(20.dp)
                .clip(CircleShape)
                .border(1.8.dp, if (selected) GoldPrimary else TextTertiary, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            if (selected) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(GoldPrimary),
                )
            }
        }
    }
}

@Composable
private fun NoticeBanner(
    notice: Pair<Boolean, String>?,
    onDismiss: () -> Unit,
) {
    notice?.let { (ok, msg) ->
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(YFShapes.Control)
                .background(if (ok) StatusGreen.copy(alpha = 0.14f) else StatusRed.copy(alpha = 0.14f))
                .border(0.5.dp, (if (ok) StatusGreen else StatusRed).copy(alpha = 0.35f), YFShapes.Control)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(msg, style = MaterialTheme.typography.labelMedium, color = if (ok) StatusGreen else StatusRed, modifier = Modifier.weight(1f))
            Text("OK", style = MaterialTheme.typography.labelSmall, color = TextSecondary, modifier = Modifier.clickable { onDismiss() })
        }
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
    var confirmClearKey by remember(sourceId) { mutableStateOf(false) }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        OutlinedTextField(
            value = draft,
            onValueChange = { draft = it },
            label = { Text(if (configured) "$label (configurée)" else "$label (opt.)") },
            visualTransformation = PasswordVisualTransformation(),
            singleLine = true,
            modifier = Modifier.weight(1f),
            shape = YFShapes.Control,
        )
        TextButton(onClick = {
            if (draft.isNotBlank()) {
                vaultManager.saveYSearchByokKey(sourceId, draft.trim())
                draft = ""
                configured = true
                onSaved()
            } else if (configured) {
                confirmClearKey = true
            }
        }) { Text(if (draft.isNotBlank()) "OK" else if (configured) "Effacer" else "OK", color = GoldPrimary) }
    }
    if (confirmClearKey) {
        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
            title = "Supprimer la clé $label ?",
            message = "Cette clé API YSearch sera supprimée du coffre chiffré local.",
            onDismiss = { confirmClearKey = false },
            onConfirm = {
                confirmClearKey = false
                vaultManager.deleteYSearchByokKey(sourceId)
                configured = false
                onSaved()
            },
        )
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
                body = "Agent IA, YSearch (Off / Web / Deep), Projets, Image (Créer, Pollinations, Modifier, Caméra), " +
                    "Mes histoires (5 à 100 scènes, ZIP, Higgsfield), PDF Book Publisher, YApps, YNotes, YMotion, Connecteurs, Skills et Mémoire locale.",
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
            .clip(YFShapes.Card)
            .background(ObsidianCard)
            .border(0.5.dp, ObsidianBorder, YFShapes.Card)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) { content() }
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
            Icon(icon, null, tint = TextSecondary, modifier = Modifier.size(18.dp))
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
    isGold: Boolean = false,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier = modifier
            .height(44.dp)
            .pressScale(0.97f)
            .clip(YFShapes.Control)
            .background(if (isGold) GoldSatin else ObsidianRaised)
            .border(0.5.dp, if (isGold) GoldSatin else ObsidianBorder, YFShapes.Control)
            .clickable { onClick() }
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = if (isGold) OnGoldSatin else TextPrimary, modifier = Modifier.size(15.dp))
            Spacer(modifier = Modifier.width(6.dp))
        }
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
            color = if (isGold) OnGoldSatin else TextPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun InfoCard(title: String, body: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(YFShapes.Card)
            .background(ObsidianCard)
            .border(0.5.dp, ObsidianBorder, YFShapes.Card)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(5.dp),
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
            .height(58.dp)
            .background(ObsidianBg)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        RoundedBackButton(contentDescription = "Retour", onClick = onBack)
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold, fontSize = 17.sp),
            color = TextPrimary,
        )
    }
    HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
}
