package app.yfactory.nativeapp.ui.account

import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.remote.BetterAuthClient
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
import kotlinx.coroutines.launch

private val AVATAR_COLORS = listOf("#D4AF37", "#38BDF8", "#34D399", "#F472B6", "#A78BFA", "#FB923C")

@Composable
fun AccountScreen(
    settings: AppSettings,
    preferencesManager: PreferencesManager,
    vaultManager: VaultManager,
    authClient: BetterAuthClient,
    onBack: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var displayName by remember(settings.userDisplayName) { mutableStateOf(settings.userDisplayName) }
    var email by remember(settings.profileEmail) { mutableStateOf(settings.profileEmail) }
    var bio by remember(settings.profileBio) { mutableStateOf(settings.profileBio) }
    var avatarColorHex by remember(settings.profileAvatarColorHex) { mutableStateOf(settings.profileAvatarColorHex) }

    var isSignUp by remember { mutableStateOf(false) }
    var authEmail by remember { mutableStateOf("") }
    var authPassword by remember { mutableStateOf("") }
    var authName by remember { mutableStateOf("") }
    var authServerUrl by remember(settings.authServerUrl) { mutableStateOf(settings.authServerUrl) }
    var showServerConfig by remember { mutableStateOf(settings.authServerUrl.isBlank()) }

    var busy by remember { mutableStateOf(false) }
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
            Text(strings.profileAccount, style = MaterialTheme.typography.titleMedium, color = TextPrimary, modifier = Modifier.weight(1f))
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(100.dp))
                    .background(if (settings.authMode == "better_auth") StatusGreen.copy(alpha = 0.16f) else GoldContainer)
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            ) {
                Text(
                    text = if (settings.authMode == "better_auth") "Connecté" else strings.localProfile,
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = if (settings.authMode == "better_auth") StatusGreen else GoldPrimary,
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
                Text(
                    text = msg,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (ok) StatusGreen else StatusRed,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (ok) StatusGreen.copy(alpha = 0.14f) else StatusRed.copy(alpha = 0.14f))
                        .padding(10.dp),
                )
            }

            // 1. Local Profile Card (Default, Instant, Zero Blocking)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(
                        modifier = Modifier
                            .size(56.dp)
                            .clip(CircleShape)
                            .background(avatarColor.copy(alpha = 0.2f))
                            .border(2.dp, avatarColor, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(initials, style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold), color = avatarColor)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(displayName, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                        Text(
                            text = email.ifBlank { "Aucun e-mail · Mode 100% local" },
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondary,
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AVATAR_COLORS.forEach { hex ->
                        val c = Color(android.graphics.Color.parseColor(hex))
                        Box(
                            modifier = Modifier
                                .size(28.dp)
                                .clip(CircleShape)
                                .background(c)
                                .border(if (avatarColorHex == hex) 2.5.dp else 0.dp, Color.White, CircleShape)
                                .clickable { avatarColorHex = hex },
                        )
                    }
                }
                OutlinedTextField(value = displayName, onValueChange = { displayName = it }, label = { Text("Nom affiché") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(10.dp))
                OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("E-mail / Identifiant") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(10.dp))
                OutlinedTextField(value = bio, onValueChange = { bio = it }, label = { Text("Rôle / Bio") }, maxLines = 2, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(10.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(GoldPrimary)
                        .clickable {
                            scope.launch {
                                preferencesManager.setLocalProfile(displayName, email, bio, avatarColorHex)
                                notice = true to "Profil local enregistré."
                            }
                        }
                        .padding(vertical = 10.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(strings.save, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
                }
            }

            // 2. Better Auth / Cloudflare Workers Account (Zero Firebase!)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(if (settings.authMode == "better_auth") Icons.Rounded.VerifiedUser else Icons.Rounded.Lock, null, tint = GoldPrimary)
                    Text(strings.signInTitle, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary, modifier = Modifier.weight(1f))
                }
                Text(
                    text = "Authentification Zero-Firebase compatible Better Auth / Cloudflare Workers. Les jetons sont chiffrés dans AndroidKeyStore.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary,
                )

                if (settings.authMode == "better_auth") {
                    Text("Connecté à : ${settings.authServerUrl}", style = MaterialTheme.typography.labelSmall, color = StatusGreen)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(StatusRed.copy(alpha = 0.14f))
                            .clickable {
                                scope.launch {
                                    authClient.signOut(settings.authServerUrl, vaultManager.getAuthToken())
                                    vaultManager.clearAuthToken()
                                    preferencesManager.setAuthState("local", settings.authServerUrl)
                                    notice = true to "Déconnecté — retour au Profil local."
                                }
                            }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.Logout, null, tint = StatusRed, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Se déconnecter", style = MaterialTheme.typography.labelLarge, color = StatusRed)
                    }
                } else {
                    // Prominent Continuer avec Google button (OAuth Custom Tabs)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color.White)
                            .clickable {
                                val oauthUrl = BetterAuthClient.buildGoogleOAuthUrl(authServerUrl)
                                if (oauthUrl == null) {
                                    showServerConfig = true
                                    notice = false to "Configurez d'abord l'URL HTTPS de votre Worker Better Auth ci-dessous, ou continuez avec le Profil local."
                                } else {
                                    runCatching {
                                        scope.launch { preferencesManager.setAuthState("local", authServerUrl) }
                                        CustomTabsIntent.Builder().build().launchUrl(context, Uri.parse(oauthUrl))
                                    }.onFailure {
                                        notice = false to "Impossible d'ouvrir le navigateur : ${it.message}"
                                    }
                                }
                            }
                            .padding(vertical = 12.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Rounded.AccountCircle, null, tint = Color(0xFF1F1F1F), modifier = Modifier.size(20.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(strings.continueWithGoogle, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = Color(0xFF1F1F1F))
                    }

                    HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(onClick = { isSignUp = false }) {
                            Text("Connexion", color = if (!isSignUp) GoldPrimary else TextSecondary, fontWeight = if (!isSignUp) FontWeight.Bold else FontWeight.Normal)
                        }
                        TextButton(onClick = { isSignUp = true }) {
                            Text("Créer un compte", color = if (isSignUp) GoldPrimary else TextSecondary, fontWeight = if (isSignUp) FontWeight.Bold else FontWeight.Normal)
                        }
                    }
                    if (isSignUp) {
                        OutlinedTextField(value = authName, onValueChange = { authName = it }, label = { Text("Nom") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(10.dp))
                    }
                    OutlinedTextField(value = authEmail, onValueChange = { authEmail = it }, label = { Text("E-mail") }, singleLine = true, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(10.dp))
                    OutlinedTextField(
                        value = authPassword,
                        onValueChange = { authPassword = it },
                        label = { Text("Mot de passe") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(10.dp),
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(GoldContainer)
                            .border(1.dp, GoldPrimary.copy(alpha = 0.5f), RoundedCornerShape(10.dp))
                            .clickable(enabled = !busy && authEmail.isNotBlank() && authPassword.isNotBlank()) {
                                val validBase = BetterAuthClient.validateAuthServerUrl(authServerUrl)
                                if (validBase == null) {
                                    showServerConfig = true
                                    notice = false to "Aucun serveur Better Auth configuré. Entrez votre URL Cloudflare Workers ou utilisez le Profil local."
                                    return@clickable
                                }
                                busy = true
                                scope.launch {
                                    val res = if (isSignUp) {
                                        authClient.signUpEmail(validBase, authName, authEmail, authPassword)
                                    } else {
                                        authClient.signInEmail(validBase, authEmail, authPassword)
                                    }
                                    if (res.success && res.session != null) {
                                        val s = res.session
                                        if (s.token.isNotBlank()) vaultManager.saveAuthToken(s.token)
                                        preferencesManager.setAuthState("better_auth", validBase, s.name, s.email)
                                        displayName = s.name
                                        email = s.email
                                        notice = true to "Authentification réussie (${s.email})."
                                    } else {
                                        notice = false to (res.error ?: "Échec de connexion.")
                                    }
                                    busy = false
                                }
                            }
                            .padding(vertical = 11.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (busy) CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = GoldPrimary)
                        else Text(if (isSignUp) "Créer le compte" else "Se connecter", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = GoldPrimary)
                    }

                    // Expandable Auth Server URL Config
                    Row(
                        modifier = Modifier.fillMaxWidth().clickable { showServerConfig = !showServerConfig },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Serveur d'authentification (Cloudflare Workers / Better Auth)", style = MaterialTheme.typography.labelSmall, color = TextSecondary, modifier = Modifier.weight(1f))
                        Icon(if (showServerConfig) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore, null, tint = TextTertiary)
                    }
                    AnimatedVisibility(visible = showServerConfig) {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedTextField(
                                value = authServerUrl,
                                onValueChange = { authServerUrl = it },
                                label = { Text("URL HTTPS du Worker Better Auth") },
                                placeholder = { Text("https://auth.mondomaine.com") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(10.dp),
                            )
                            Text(
                                text = "Callback OAuth : yfactory://auth/callback (déjà enregistré dans AndroidManifest.xml).",
                                style = MaterialTheme.typography.labelSmall,
                                color = TextTertiary,
                            )
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(14.dp))
        }
    }
}
