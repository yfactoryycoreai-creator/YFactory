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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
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
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.remote.GoogleAuthClient
import app.yfactory.nativeapp.data.remote.GoogleSignInResult
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.LocalUiStrings
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.YFShapes
import app.yfactory.nativeapp.ui.components.YFactoryFramedSplashLogo
import app.yfactory.nativeapp.ui.components.pressScale
import kotlinx.coroutines.launch

private tailrec fun Context.findActivityForLogin(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivityForLogin()
    else -> null
}

/**
 * Clean 1:1 React Login screen:
 * Centered gold `Y` logo, `YFactory` wordmark, `Bienvenue sur YFactory`, and crisp white
 * `Continuer avec Google` pill CTA — zero footer clutter or marketing taglines.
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
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 400.dp)
                .fillMaxWidth()
                .padding(horizontal = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            YFactoryFramedSplashLogo(size = 86.dp)

            Spacer(modifier = Modifier.height(20.dp))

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

            Spacer(modifier = Modifier.height(10.dp))

            Text(
                text = strings.loginWelcome,
                style = MaterialTheme.typography.titleMedium.copy(
                    fontWeight = FontWeight.Medium,
                    fontSize = 18.sp,
                ),
                color = TextPrimary,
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
                        .clip(YFShapes.Control)
                        .background(ObsidianCard)
                        .border(0.6.dp, StatusRed.copy(alpha = 0.38f), YFShapes.Control)
                        .padding(horizontal = 14.dp, vertical = 11.dp),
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

            Spacer(modifier = Modifier.height(30.dp))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(54.dp)
                    .pressScale(0.97f)
                    .clip(RoundedCornerShape(100.dp))
                    .background(Color.White)
                    .border(0.6.dp, Color(0x1F000000), RoundedCornerShape(100.dp))
                    .clickable(enabled = !loading) { onGoogleSignIn() }
                    .padding(horizontal = 22.dp),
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

        drawArc(
            color = Color(0xFFEA4335),
            startAngle = 215f,
            sweepAngle = 100f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
        drawArc(
            color = Color(0xFFFBBC05),
            startAngle = 145f,
            sweepAngle = 70f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
        drawArc(
            color = Color(0xFF34A853),
            startAngle = 45f,
            sweepAngle = 100f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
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
