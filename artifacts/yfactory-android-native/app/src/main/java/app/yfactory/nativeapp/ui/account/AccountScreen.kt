package app.yfactory.nativeapp.ui.account

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.remote.GoogleAuthClient
import app.yfactory.nativeapp.data.remote.GoogleSignInResult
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

private val AVATAR_COLORS = listOf("#D4AF37", "#38BDF8", "#34D399", "#F472B6", "#A78BFA", "#FB923C")

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

/**
 * 1:1 mirror of React's Profile & Account screen (`pages/settings.tsx` profile subview + `pages/login.tsx`):
 * Google Sign-In ONLY (zero Email/Password forms, zero developer/server URL settings).
 */
@Composable
fun AccountScreen(
    settings: AppSettings,
    preferencesManager: PreferencesManager,
    vaultManager: VaultManager,
    googleAuthClient: GoogleAuthClient,
    onBack: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isSignedIn = settings.authMode == "google"
    val isAr = settings.languageCode == "ar"
    val isEn = settings.languageCode == "en"

    var displayName by remember(settings.userDisplayName) { mutableStateOf(settings.userDisplayName) }
    var bio by remember(settings.profileBio) { mutableStateOf(settings.profileBio) }
    var avatarColorHex by remember(settings.profileAvatarColorHex) { mutableStateOf(settings.profileAvatarColorHex) }
    var busy by remember { mutableStateOf(false) }
    var showSignOutConfirm by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<Pair<Boolean, String>?>(null) }

    val avatarColor = remember(avatarColorHex) {
        runCatching { Color(android.graphics.Color.parseColor(avatarColorHex)) }.getOrDefault(GoldPrimary)
    }
    val initials = displayName.split(" ")
        .mapNotNull { it.firstOrNull()?.uppercaseChar() }
        .take(2)
        .joinToString("")
        .ifEmpty { "YF" }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        // Top header bar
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
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, strings.back, tint = TextPrimary)
            }
            Text(
                text = strings.profileAccount,
                style = MaterialTheme.typography.titleMedium,
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(100.dp))
                    .background(if (isSignedIn) StatusGreen.copy(alpha = 0.16f) else GoldContainer)
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            ) {
                Text(
                    text = if (isSignedIn) {
                        if (isAr) "متصل" else if (isEn) "Signed in" else "Connecté"
                    } else {
                        strings.localProfile
                    },
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = if (isSignedIn) StatusGreen else GoldPrimary,
                    maxLines = 1,
                )
            }
        }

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
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = msg,
                        style = MaterialTheme.typography.labelMedium,
                        color = if (ok) StatusGreen else StatusRed,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        text = "OK",
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = TextSecondary,
                        modifier = Modifier
                            .clickable { notice = null }
                            .padding(start = 8.dp),
                    )
                }
            }

            // 1. Profile Hero + Display Name Editor (mirrors React yf-stg-profile-hero + yf-profile-edit-row)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(58.dp)
                            .clip(CircleShape)
                            .background(avatarColor.copy(alpha = 0.22f))
                            .border(2.dp, avatarColor, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = initials,
                            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                            color = avatarColor,
                        )
                    }
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = displayName.ifBlank { strings.localProfile },
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (settings.profileEmail.isNotBlank()) {
                            Text(
                                text = settings.profileEmail,
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                imageVector = if (isSignedIn) Icons.Rounded.VerifiedUser else Icons.Rounded.CheckCircle,
                                contentDescription = null,
                                tint = if (isSignedIn) StatusGreen else GoldPrimary,
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                text = if (isSignedIn) {
                                    if (isAr) "مسجل بحساب Google" else if (isEn) "Signed in with Google" else "Connecté avec Google"
                                } else {
                                    if (isAr) "ملف محلي على جهازك" else if (isEn) "Local profile on this device" else "Profil local sur cet appareil"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = if (isSignedIn) StatusGreen else GoldPrimary,
                            )
                        }
                    }
                }

                // Avatar accent selector
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    AVATAR_COLORS.forEach { hex ->
                        val c = runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(GoldPrimary)
                        val selected = avatarColorHex.equals(hex, ignoreCase = true)
                        Box(
                            modifier = Modifier
                                .size(28.dp)
                                .clip(CircleShape)
                                .background(c)
                                .border(
                                    width = if (selected) 2.5.dp else 1.dp,
                                    color = if (selected) TextPrimary else ObsidianBorder,
                                    shape = CircleShape,
                                )
                                .clickable { avatarColorHex = hex },
                        )
                    }
                }

                HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(Icons.Rounded.Edit, null, tint = GoldPrimary, modifier = Modifier.size(14.dp))
                    Text(
                        text = if (isAr) {
                            "اسم العرض (لا يغيّر البريد أو تسجيل Google)"
                        } else if (isEn) {
                            "Display name (keeps your email & Google login intact)"
                        } else {
                            "Nom d'affichage (conserve votre e-mail et connexion Google)"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = TextSecondary,
                    )
                }

                OutlinedTextField(
                    value = displayName,
                    onValueChange = { if (it.length <= 60) displayName = it },
                    label = { Text(if (isAr) "اسم العرض" else if (isEn) "Display name" else "Nom d'affichage") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = GoldPrimary,
                        unfocusedBorderColor = ObsidianBorder,
                        focusedContainerColor = ObsidianSurface,
                        unfocusedContainerColor = ObsidianSurface,
                        cursorColor = GoldPrimary,
                    ),
                )

                OutlinedTextField(
                    value = bio,
                    onValueChange = { if (it.length <= 180) bio = it },
                    label = { Text(if (isAr) "نبذة قصيرة (اختياري)" else if (isEn) "Short bio (optional)" else "Bio courte (optionnel)") },
                    minLines = 2,
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = GoldPrimary,
                        unfocusedBorderColor = ObsidianBorder,
                        focusedContainerColor = ObsidianSurface,
                        unfocusedContainerColor = ObsidianSurface,
                        cursorColor = GoldPrimary,
                    ),
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(44.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(GoldPrimary)
                        .clickable {
                            scope.launch {
                                preferencesManager.setLocalProfile(
                                    displayName = displayName,
                                    email = settings.profileEmail,
                                    bio = bio,
                                    avatarColorHex = avatarColorHex,
                                )
                                notice = true to (
                                    if (isAr) "تم حفظ الملف الشخصي."
                                    else if (isEn) "Profile saved."
                                    else "Profil enregistré."
                                    )
                            }
                        },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(Icons.Rounded.Save, null, tint = OnGold, modifier = Modifier.size(17.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = if (isAr) "حفظ الملف الشخصي" else if (isEn) "Save profile" else "Enregistrer le profil",
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                        color = OnGold,
                    )
                }
            }

            // 2. Google Sign-In ONLY Card (mirrors React login.tsx & settings.tsx account card)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = if (isAr) "حساب Google" else if (isEn) "Google Account" else "Compte Google",
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )

                if (isSignedIn) {
                    Text(
                        text = if (isAr) {
                            "أنت متصل بحسابك على Google. تبقى مفاتيح API الخاصة بك مشفّرة ومحفوظة بأمان على جهازك."
                        } else if (isEn) {
                            "You are signed in with your Google account. Your API keys remain encrypted and stored privately on your device."
                        } else {
                            "Vous êtes connecté avec votre compte Google. Vos clés API restent chiffrées en sécurité sur votre appareil."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(44.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(StatusRed.copy(alpha = 0.14f))
                            .border(1.dp, StatusRed.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                            .clickable(enabled = !busy) { showSignOutConfirm = true },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.Logout, null, tint = StatusRed, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = if (isAr) "تسجيل الخروج" else if (isEn) "Sign out" else "Se déconnecter",
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                            color = StatusRed,
                        )
                    }
                } else {
                    Text(
                        text = if (isAr) {
                            "سجّل الدخول بحساب Google فقط لربط ملفك الشخصي. يمكنك أيضاً مواصلة استخدام YFactory محلياً بدون حساب."
                        } else if (isEn) {
                            "Sign in with Google to link your profile. You can also continue using YFactory locally without signing in."
                        } else {
                            "Connectez-vous avec Google pour associer votre profil. Vous pouvez aussi continuer à utiliser YFactory librement en local."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                    )

                    // Primary Google-only button (matches React `button-google-sign-in`)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianRaised)
                            .border(1.dp, GoldPrimary.copy(alpha = 0.55f), RoundedCornerShape(14.dp))
                            .clickable(enabled = !busy) {
                                val activity = context.findActivity()
                                if (activity == null) {
                                    notice = false to (
                                        if (isAr) "تعذّر بدء تسجيل الدخول بحساب Google."
                                        else if (isEn) "Unable to start Google sign-in."
                                        else "Impossible de lancer la connexion Google."
                                        )
                                    return@clickable
                                }
                                busy = true
                                notice = null
                                scope.launch {
                                    when (val res = googleAuthClient.signIn(activity)) {
                                        is GoogleSignInResult.Success -> {
                                            res.account.refreshToken?.let { vaultManager.saveAuthToken(it) }
                                            preferencesManager.setGoogleAccount(
                                                displayName = res.account.displayName,
                                                email = res.account.email,
                                                photoUrl = res.account.photoUrl,
                                            )
                                            displayName = res.account.displayName.ifBlank { displayName }
                                            notice = true to (
                                                if (isAr) "تم تسجيل الدخول بنجاح (${res.account.email})."
                                                else if (isEn) "Signed in as ${res.account.email}."
                                                else "Connecté en tant que ${res.account.email}."
                                                )
                                        }
                                        GoogleSignInResult.Cancelled -> {
                                            // User closed the account picker; no error banner needed.
                                        }
                                        GoogleSignInResult.NotConfigured -> {
                                            notice = false to (
                                                if (isAr) "تسجيل الدخول عبر Google غير مفعّل في هذا الإصدار. ملفك المحلي يعمل بكامل الميزات."
                                                else if (isEn) "Google sign-in is not enabled in this build. Your local profile works with full features."
                                                else "La connexion Google n'est pas activée dans cette version. Votre profil local reste pleinement fonctionnel."
                                                )
                                        }
                                        is GoogleSignInResult.Failure -> {
                                            notice = false to when (res.reason) {
                                                GoogleSignInResult.Reason.NO_ACCOUNT ->
                                                    if (isAr) "لم يتم العثور على حساب Google على هذا الجهاز."
                                                    else if (isEn) "No Google account found on this device."
                                                    else "Aucun compte Google détecté sur cet appareil."
                                                GoogleSignInResult.Reason.NETWORK ->
                                                    if (isAr) "تعذّر الاتصال بالشبكة. تحقق من الإنترنت وحاول مجدداً."
                                                    else if (isEn) "Network error. Check your connection and try again."
                                                    else "Erreur réseau. Vérifiez votre connexion et réessayez."
                                                else ->
                                                    if (isAr) "تعذّر تسجيل الدخول بحساب Google. حاول مرة أخرى."
                                                    else if (isEn) "Google sign-in failed. Please try again."
                                                    else "Échec de la connexion Google. Veuillez réessayer."
                                            }
                                        }
                                    }
                                    busy = false
                                }
                            }
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        if (busy) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = GoldPrimary,
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = if (isAr) "جارٍ تسجيل الدخول…" else if (isEn) "Signing in…" else "Connexion en cours…",
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                            )
                        } else {
                            // Crisp Google "G" emblem
                            Box(
                                modifier = Modifier
                                    .size(24.dp)
                                    .clip(CircleShape)
                                    .background(Color.White),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = "G",
                                    style = MaterialTheme.typography.labelLarge.copy(
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 14.sp,
                                    ),
                                    color = Color(0xFF4285F4),
                                )
                            }
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = if (isAr) "المتابعة باستخدام Google" else if (isEn) "Continue with Google" else "Continuer avec Google",
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(14.dp))
        }
    }

    if (showSignOutConfirm) {
        AlertDialog(
            onDismissRequest = { showSignOutConfirm = false },
            containerColor = ObsidianSurface,
            title = {
                Text(
                    if (isAr) "تسجيل الخروج؟" else if (isEn) "Sign out?" else "Se déconnecter ?",
                    color = TextPrimary,
                )
            },
            text = {
                Text(
                    if (isAr) "ستعود إلى ملفك المحلي. تبقى محادثاتك ومفاتيحك محفوظة على جهازك."
                    else if (isEn) "You will switch back to your local profile. Your conversations and keys stay on your device."
                    else "Vous reviendrez à votre profil local. Vos discussions et clés API restent enregistrées sur votre appareil.",
                    color = TextSecondary,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showSignOutConfirm = false
                        busy = true
                        scope.launch {
                            context.findActivity()?.let { googleAuthClient.signOut(it) }
                            vaultManager.clearAuthToken()
                            preferencesManager.signOutAccount()
                            busy = false
                            notice = true to (
                                if (isAr) "تم تسجيل الخروج والعودة إلى الملف المحلي."
                                else if (isEn) "Signed out. Local profile is active."
                                else "Déconnecté. Le profil local est actif."
                                )
                        }
                    },
                ) {
                    Text(
                        if (isAr) "تسجيل الخروج" else if (isEn) "Sign out" else "Déconnexion",
                        color = StatusRed,
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { showSignOutConfirm = false }) {
                    Text(if (isAr) "إلغاء" else if (isEn) "Cancel" else "Annuler", color = TextSecondary)
                }
            },
        )
    }
}
