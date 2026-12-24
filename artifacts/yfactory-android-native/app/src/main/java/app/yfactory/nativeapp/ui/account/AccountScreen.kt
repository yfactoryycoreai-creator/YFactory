package app.yfactory.nativeapp.ui.account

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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.yfactory.nativeapp.YFactoryApp
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.remote.GoogleAuthClient
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.GoldSatin
import app.yfactory.nativeapp.theme.InputSurface
import app.yfactory.nativeapp.theme.LocalUiStrings
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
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
import app.yfactory.nativeapp.ui.components.pressScale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Exact 1:1 mirror of YFactory React `Profil et compte`:
 * - Clean header: rounded-square `<-` back button + centered `Profil et compte`.
 * - Card 1: Real Google avatar (or gold Y emblem fallback), display name + email + green verified shield,
 *   hairline divider, thin pencil label, horizontal row with text input + compact satin-gold `Save` button.
 * - Card 2: Single clean tappable row `[-> Se déconnecter`.
 * - Card 3: `Zone de danger`, description, compact red-outlined `Supprimer le compte` button with confirmation.
 */
@Composable
fun AccountScreen(
    settings: AppSettings,
    preferencesManager: PreferencesManager,
    vaultManager: VaultManager,
    googleAuthClient: GoogleAuthClient,
    onBack: () -> Unit,
) {
    val _keepAuthClientRef = googleAuthClient
    val strings = LocalUiStrings.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isAr = settings.languageCode == "ar"
    val isEn = settings.languageCode == "en"

    var displayName by remember(settings.userDisplayName) { mutableStateOf(settings.userDisplayName) }
    var showSignOutConfirm by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<Pair<Boolean, String>?>(null) }

    // Auto-dismiss transient notice cleanly
    LaunchedEffect(notice) {
        if (notice != null) {
            delay(3200)
            notice = null
        }
    }

    // Global Auto-Save: persists display name edits on debounce, ON_PAUSE, ON_STOP, and Back exit
    AutoSaveEffect(
        value = displayName.trim(),
        savedValue = settings.userDisplayName.trim(),
        debounceMs = 800L,
        enabled = displayName.trim().isNotEmpty(),
    ) { cleaned ->
        scope.launch {
            preferencesManager.setUserDisplayName(cleaned)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        // Exact React header: rounded-square <- back button on left + centered title
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp)
                .background(ObsidianBg)
                .padding(horizontal = 14.dp),
        ) {
            RoundedBackButton(
                contentDescription = strings.back,
                onClick = onBack,
                modifier = Modifier.align(Alignment.CenterStart),
            )
            Text(
                text = strings.profileAccount,
                style = MaterialTheme.typography.titleMedium.copy(
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 17.sp,
                ),
                color = TextPrimary,
                textAlign = TextAlign.Center,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(horizontal = 48.dp),
            )
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            notice?.let { (ok, msg) ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(YFShapes.Control)
                        .background(if (ok) StatusGreen.copy(alpha = 0.14f) else StatusRed.copy(alpha = 0.14f))
                        .border(
                            0.5.dp,
                            (if (ok) StatusGreen else StatusRed).copy(alpha = 0.35f),
                            YFShapes.Control,
                        )
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = msg,
                        style = MaterialTheme.typography.labelMedium,
                        color = if (ok) StatusGreen else StatusRed,
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            // Card 1: Profile identity + compact horizontal Display Name editor + satin-gold Save
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(YFShapes.Card)
                    .background(ObsidianCard)
                    .border(0.5.dp, ObsidianBorder, YFShapes.Card)
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    UserAccountAvatar(
                        photoUrl = settings.profilePhotoUrl,
                        size = 56.dp,
                    )
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Text(
                            text = displayName.ifBlank { strings.localProfile },
                            style = MaterialTheme.typography.titleMedium.copy(
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 18.sp,
                            ),
                            color = TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (settings.profileEmail.isNotBlank()) {
                            Text(
                                text = settings.profileEmail,
                                style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.5.sp),
                                color = TextSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (settings.isGoogleSignedIn) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 2.dp),
                                horizontalArrangement = Arrangement.End,
                            ) {
                                Icon(
                                    imageVector = YFIcons.ShieldCheck,
                                    contentDescription = "Verified Google Account",
                                    tint = StatusGreen,
                                    modifier = Modifier.size(16.dp),
                                )
                            }
                        }
                    }
                }

                HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = YFIcons.Pencil,
                        contentDescription = null,
                        tint = TextSecondary,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = if (isAr) {
                            "اسم العرض (يحافظ على بريدك الإلكتروني وتسجيل الدخول بـ Google)"
                        } else if (isEn) {
                            "Display name (keeps your email & Google login intact)"
                        } else {
                            "Nom d'affichage (conserve votre e-mail et connexion Google)"
                        },
                        style = MaterialTheme.typography.labelMedium.copy(lineHeight = 18.sp),
                        color = TextSecondary,
                    )
                }

                // Exact React horizontal row: dark input + compact satin-gold Save button
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(46.dp)
                            .clip(YFShapes.Control)
                            .background(InputSurface)
                            .border(0.5.dp, ObsidianBorder, YFShapes.Control)
                            .padding(horizontal = 14.dp),
                        contentAlignment = Alignment.CenterStart,
                    ) {
                        if (displayName.isEmpty()) {
                            Text(
                                text = if (isAr) "اسم العرض" else if (isEn) "Display name" else "Nom d'affichage",
                                style = MaterialTheme.typography.bodyMedium,
                                color = TextTertiary,
                            )
                        }
                        BasicTextField(
                            value = displayName,
                            onValueChange = { if (it.length <= 60) displayName = it },
                            singleLine = true,
                            textStyle = MaterialTheme.typography.bodyMedium.copy(
                                color = TextPrimary,
                                fontSize = 15.sp,
                            ),
                            cursorBrush = SolidColor(GoldPrimary),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }

                    Row(
                        modifier = Modifier
                            .height(46.dp)
                            .pressScale(0.96f)
                            .clip(YFShapes.Control)
                            .background(GoldSatin)
                            .clickable {
                                val cleaned = displayName.trim()
                                if (cleaned.isNotEmpty()) {
                                    scope.launch {
                                        preferencesManager.setUserDisplayName(cleaned)
                                        notice = true to (
                                            if (isAr) "تم حفظ اسم العرض."
                                            else if (isEn) "Display name saved."
                                            else "Nom d'affichage enregistré."
                                            )
                                    }
                                }
                            }
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            imageVector = YFIcons.Save,
                            contentDescription = null,
                            tint = OnGoldSatin,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = if (isAr) "حفظ" else "Save",
                            style = MaterialTheme.typography.labelLarge.copy(
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 14.sp,
                            ),
                            color = OnGoldSatin,
                        )
                    }
                }
            }

            // Card 2: Single clean tappable `[-> Se déconnecter` row
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .pressScale(0.98f)
                    .clip(YFShapes.Card)
                    .background(ObsidianCard)
                    .border(0.5.dp, ObsidianBorder, YFShapes.Card)
                    .clickable { showSignOutConfirm = true }
                    .padding(horizontal = 18.dp, vertical = 18.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Icon(
                    imageVector = YFIcons.LogOut,
                    contentDescription = null,
                    tint = TextPrimary,
                    modifier = Modifier.size(19.dp),
                )
                Text(
                    text = if (isAr) "تسجيل الخروج" else if (isEn) "Sign out" else "Se déconnecter",
                    style = MaterialTheme.typography.bodyLarge.copy(
                        fontWeight = FontWeight.Medium,
                        fontSize = 15.5.sp,
                    ),
                    color = TextPrimary,
                )
            }

            // Card 3: `Zone de danger` + compact red-outlined `Supprimer le compte` button
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(YFShapes.Card)
                    .background(ObsidianCard)
                    .border(0.5.dp, ObsidianBorder, YFShapes.Card)
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = if (isAr) "منطقة الخطر" else if (isEn) "Danger zone" else "Zone de danger",
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 17.sp,
                    ),
                    color = TextPrimary,
                )
                Text(
                    text = if (isAr) {
                        "احذف حسابك ومفاتيح API المحفوظة نهائياً."
                    } else if (isEn) {
                        "Permanently delete your account and saved API keys."
                    } else {
                        "Supprimez définitivement votre compte et vos clés API enregistrées."
                    },
                    style = MaterialTheme.typography.bodySmall.copy(
                        fontSize = 13.5.sp,
                        lineHeight = 20.sp,
                    ),
                    color = TextSecondary,
                )
                Spacer(modifier = Modifier.height(4.dp))
                Row(
                    modifier = Modifier
                        .pressScale(0.97f)
                        .clip(YFShapes.Control)
                        .background(ObsidianRaised)
                        .border(0.75.dp, StatusRed.copy(alpha = 0.42f), YFShapes.Control)
                        .clickable { showDeleteConfirm = true }
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = YFIcons.Trash2,
                        contentDescription = null,
                        tint = StatusRed,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = if (isAr) "حذف الحساب" else if (isEn) "Delete account" else "Supprimer le compte",
                        style = MaterialTheme.typography.labelLarge.copy(
                            fontWeight = FontWeight.Medium,
                            fontSize = 14.sp,
                        ),
                        color = StatusRed,
                    )
                }
            }
        }
    }

    if (showSignOutConfirm) {
        AlertDialog(
            onDismissRequest = { showSignOutConfirm = false },
            shape = YFShapes.Dialog,
            containerColor = ObsidianCard,
            title = {
                Text(
                    text = if (isAr) "تسجيل الخروج؟" else if (isEn) "Sign out?" else "Se déconnecter ?",
                    color = TextPrimary,
                )
            },
            text = {
                Text(
                    text = if (isAr) {
                        "سيتم تسجيل خروجك من حساب Google على هذا الجهاز. تبقى مفاتيح API ومحادثاتك محفوظة محلياً."
                    } else if (isEn) {
                        "You will be signed out of your Google account on this device. Your local chats and API keys remain safely stored."
                    } else {
                        "Vous serez déconnecté de votre compte Google sur cet appareil. Vos discussions et clés API restent enregistrées localement."
                    },
                    color = TextSecondary,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showSignOutConfirm = false
                        scope.launch {
                            vaultManager.clearAuthToken()
                            preferencesManager.signOutAccount()
                        }
                    },
                ) {
                    Text(
                        text = if (isAr) "تسجيل الخروج" else if (isEn) "Sign out" else "Se déconnecter",
                        color = StatusRed,
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { showSignOutConfirm = false }) {
                    Text(strings.cancel, color = TextSecondary)
                }
            },
        )
    }

    if (showDeleteConfirm) {
        AlertDialog(
            onDismissRequest = { showDeleteConfirm = false },
            shape = YFShapes.Dialog,
            containerColor = ObsidianCard,
            title = {
                Text(
                    text = if (isAr) "حذف الحساب نهائياً؟" else if (isEn) "Delete account permanently?" else "Supprimer le compte définitivement ?",
                    color = TextPrimary,
                )
            },
            text = {
                Text(
                    text = if (isAr) {
                        "سيتم مسح جميع مفاتيح API والبيانات المحلية المخزنة على هذا الجهاز وتسجيل خروجك نهائياً. لا يمكن التراجع عن هذا الإجراء."
                    } else if (isEn) {
                        "All saved API keys and local workspace data on this device will be permanently erased and you will be signed out. This cannot be undone."
                    } else {
                        "Toutes vos clés API enregistrées et vos données locales seront définitivement effacées de cet appareil et vous serez déconnecté. Cette action est irréversible."
                    },
                    color = TextSecondary,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showDeleteConfirm = false
                        scope.launch {
                            val app = context.applicationContext as? YFactoryApp
                            withContext(Dispatchers.IO) {
                                vaultManager.clearAllSecrets()
                                runCatching { app?.database?.clearAllTables() }
                            }
                            preferencesManager.signOutAccount()
                        }
                    },
                ) {
                    Text(
                        text = if (isAr) "حذف نهائي" else if (isEn) "Delete permanently" else "Supprimer définitivement",
                        color = StatusRed,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteConfirm = false }) {
                    Text(strings.cancel, color = TextSecondary)
                }
            },
        )
    }
}
