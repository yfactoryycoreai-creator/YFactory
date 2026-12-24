package app.yfactory.nativeapp.ui.account

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import app.yfactory.nativeapp.data.local.AppLocalization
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
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.ui.components.YFactoryFramedSplashLogo
import app.yfactory.nativeapp.ui.components.pressScale
import kotlinx.coroutines.launch

private tailrec fun Context.findActivityForLogin(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivityForLogin()
    else -> null
}

/**
 * Exact 1:1 mirror of YFactory React `pages/login.tsx`:
 * Matte obsidian (#0E0E11), refined 88dp framed gold Y logo, YFactory wordmark,
 * welcome copy matching React, prominent `Continuer avec Google` CTA (1-tap Credential Manager
 * + Chrome Custom Tabs fallback, ZERO developer configuration dialogs).
 */
@Composable
fun LoginScreen(
    settings: AppSettings,
    preferencesManager: PreferencesManager,
    vaultManager: VaultManager,
    googleAuthClient: GoogleAuthClient,
) {
    val strings = LocalUiStrings.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var loading by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var showLanguageDialog by remember { mutableStateOf(false) }

    val isAr = settings.languageCode == "ar"
    val isEn = settings.languageCode == "en"

    fun onGoogleSignIn() {
        val activity = context.findActivityForLogin()
        if (activity == null) {
            errorMessage = strings.loginSignInError
            return
        }
        loading = true
        errorMessage = null
        scope.launch {
            when (val res = googleAuthClient.signIn(activity)) {
                is GoogleSignInResult.Success -> {
                    res.account.refreshToken?.let { vaultManager.saveAuthToken(it) }
                    preferencesManager.setGoogleAccount(
                        displayName = res.account.displayName,
                        email = res.account.email,
                        photoUrl = res.account.photoUrl,
                    )
                }

                GoogleSignInResult.PendingBrowser -> {
                    // Chrome Custom Tabs opened; callback intent completes sign-in automatically.
                }

                GoogleSignInResult.Cancelled -> Unit

                GoogleSignInResult.NotConfigured -> {
                    errorMessage = strings.loginConfigError
                }

                is GoogleSignInResult.Failure -> {
                    errorMessage = when (res.reason) {
                        GoogleSignInResult.Reason.NO_ACCOUNT ->
                            if (isAr) "لم يتم العثور على حساب Google على هذا الجهاز."
                            else if (isEn) "No Google account found on this device."
                            else "Aucun compte Google détecté sur cet appareil."

                        GoogleSignInResult.Reason.NETWORK ->
                            if (isAr) "تعذّر الاتصال بالشبكة. تحقق من الإنترنت وحاول مجدداً."
                            else if (isEn) "Network error. Check your connection and try again."
                            else "Erreur réseau. Vérifiez votre connexion et réessayez."

                        else -> strings.loginSignInError
                    }
                }
            }
            loading = false
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        // Subtle top-end language globe pill so RTL/LTR & language work right on the Login gate
        Row(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(horizontal = 16.dp, vertical = 14.dp)
                .clip(RoundedCornerShape(100.dp))
                .background(ObsidianCard)
                .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                .clickable { showLanguageDialog = true }
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(
                imageVector = Icons.Rounded.Language,
                contentDescription = strings.languageTitle,
                tint = GoldPrimary,
                modifier = Modifier.size(16.dp),
            )
            Text(
                text = AppLocalization.find(settings.languageCode).nativeName,
                style = MaterialTheme.typography.labelMedium,
                color = TextPrimary,
            )
        }

        // Centered React login card
        Column(
            modifier = Modifier
                .align(Alignment.Center)
                .widthIn(max = 420.dp)
                .fillMaxWidth()
                .padding(horizontal = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            YFactoryFramedSplashLogo(size = 88.dp)

            Spacer(modifier = Modifier.height(18.dp))

            // Wordmark: gold "Y" + crisp white "Factory"
            Text(
                text = buildAnnotatedString {
                    withStyle(SpanStyle(color = GoldPrimary, fontWeight = FontWeight.Bold)) {
                        append("Y")
                    }
                    withStyle(SpanStyle(color = TextPrimary, fontWeight = FontWeight.SemiBold)) {
                        append("Factory")
                    }
                },
                fontSize = 32.sp,
                letterSpacing = (-0.5).sp,
                textAlign = TextAlign.Center,
            )

            Spacer(modifier = Modifier.height(14.dp))

            Text(
                text = strings.loginWelcome,
                style = MaterialTheme.typography.titleLarge.copy(
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 20.sp,
                ),
                color = TextPrimary,
                textAlign = TextAlign.Center,
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = strings.loginTagline,
                style = MaterialTheme.typography.bodyMedium,
                color = TextSecondary,
                textAlign = TextAlign.Center,
            )

            AnimatedVisibility(
                visible = !errorMessage.isNullOrBlank(),
                enter = fadeIn(),
                exit = fadeOut(),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 18.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(1.dp, StatusRed.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                ) {
                    Text(
                        text = errorMessage.orEmpty(),
                        style = MaterialTheme.typography.bodySmall,
                        color = StatusRed,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            Spacer(modifier = Modifier.height(28.dp))

            // Exact React `.google-signin-button` (white surface, crisp 4-color G mark, 52dp pill)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
                    .pressScale(0.97f)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color.White)
                    .border(1.dp, Color(0x1F000000), RoundedCornerShape(14.dp))
                    .clickable(enabled = !loading) { onGoogleSignIn() }
                    .padding(horizontal = 20.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                if (loading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(19.dp),
                        strokeWidth = 2.dp,
                        color = Color(0xFF202124),
                    )
                    Spacer(modifier = Modifier.width(12.dp))
                    Text(
                        text = strings.loginSigningIn,
                        style = MaterialTheme.typography.titleSmall.copy(
                            fontWeight = FontWeight.Medium,
                            fontSize = 15.5.sp,
                        ),
                        color = Color(0xFF202124),
                    )
                } else {
                    GoogleGMark(modifier = Modifier.size(20.dp))
                    Spacer(modifier = Modifier.width(12.dp))
                    Text(
                        text = strings.continueWithGoogle,
                        style = MaterialTheme.typography.titleSmall.copy(
                            fontWeight = FontWeight.Medium,
                            fontSize = 15.5.sp,
                        ),
                        color = Color(0xFF202124),
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // Discreet local BYOK workspace option so offline/local testing is never blocked
            Text(
                text = strings.loginContinueLocally,
                style = MaterialTheme.typography.labelMedium,
                color = TextTertiary,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(enabled = !loading) {
                        scope.launch { preferencesManager.continueAsLocalUser() }
                    }
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            )
        }

        // Studio footer note matching React `.auth-corner-note`
        Text(
            text = strings.loginStudioTagline,
            style = MaterialTheme.typography.labelSmall.copy(
                fontSize = 10.sp,
                letterSpacing = 1.4.sp,
            ),
            color = TextTertiary.copy(alpha = 0.7f),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 20.dp),
        )
    }

    if (showLanguageDialog) {
        Dialog(onDismissRequest = { showLanguageDialog = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(18.dp))
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = strings.languageTitle,
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(ObsidianRaised)
                            .clickable { showLanguageDialog = false },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Rounded.Close, strings.cancel, tint = TextSecondary, modifier = Modifier.size(16.dp))
                    }
                }
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 340.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    items(AppLocalization.LANGUAGES, key = { it.code }) { lang ->
                        val active = lang.code.equals(settings.languageCode, ignoreCase = true)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (active) GoldContainer else Color.Transparent)
                                .clickable {
                                    showLanguageDialog = false
                                    scope.launch { preferencesManager.setLanguageCode(lang.code) }
                                }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = lang.nativeName,
                                    style = MaterialTheme.typography.bodyMedium.copy(
                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                    ),
                                    color = if (active) GoldPrimary else TextPrimary,
                                )
                                Text(
                                    text = lang.englishName,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = TextTertiary,
                                )
                            }
                            if (active) {
                                Icon(Icons.Rounded.Check, null, tint = GoldPrimary, modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Crisp vector 4-color Google "G" emblem matching React `login.tsx`. */
@Composable
fun GoogleGMark(modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val strokeWidth = size.minDimension * 0.21f
        val inset = strokeWidth / 2f
        val arcSize = Size(size.width - strokeWidth, size.height - strokeWidth)
        val topLeft = Offset(inset, inset)
        val stroke = Stroke(width = strokeWidth, cap = StrokeCap.Butt)

        // Red (top)
        drawArc(
            color = Color(0xFFEA4335),
            startAngle = 215f,
            sweepAngle = 100f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
        // Yellow (left)
        drawArc(
            color = Color(0xFFFBBC05),
            startAngle = 145f,
            sweepAngle = 70f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
        // Green (bottom)
        drawArc(
            color = Color(0xFF34A853),
            startAngle = 45f,
            sweepAngle = 100f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
        // Blue (right arc + horizontal bar)
        drawArc(
            color = Color(0xFF4285F4),
            startAngle = -5f,
            sweepAngle = 55f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
        val midY = size.height * 0.51f
        drawLine(
            color = Color(0xFF4285F4),
            start = Offset(size.width * 0.52f, midY),
            end = Offset(size.width - inset * 0.4f, midY),
            strokeWidth = strokeWidth * 0.96f,
            cap = StrokeCap.Butt,
        )
    }
}
