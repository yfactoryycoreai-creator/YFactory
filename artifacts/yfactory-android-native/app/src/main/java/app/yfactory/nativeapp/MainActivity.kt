package app.yfactory.nativeapp

import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewTreeObserver
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.lifecycleScope
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.YFactoryTheme
import app.yfactory.nativeapp.ui.chat.ChatViewModel
import app.yfactory.nativeapp.ui.navigation.MainShell
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class MainActivity : FragmentActivity() {

    private var unlocked by mutableStateOf(false)
    private var settingsLoaded by mutableStateOf(false)

    private val chatViewModel: ChatViewModel by viewModels {
        val app = application as YFactoryApp
        ChatViewModel.Factory(
            repository = app.repository,
            preferencesManager = app.preferencesManager,
            vaultManager = app.vaultManager,
            providerRouter = app.providerRouter,
            ySearchEngine = app.ySearchEngine,
            batch4Repository = app.batch4Repository,
            agentOrchestrator = app.agentOrchestrator,
            providerRepository = app.providerRepository,
        )
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false)
        enableHighRefreshRateMode()

        // Hold the system SplashScreen until persisted DataStore auth state finishes hydrating
        // so the login screen never flashes before the real auth state is known.
        val contentView: View = findViewById(android.R.id.content)
        contentView.viewTreeObserver.addOnPreDrawListener(
            object : ViewTreeObserver.OnPreDrawListener {
                override fun onPreDraw(): Boolean {
                    return if (settingsLoaded) {
                        contentView.viewTreeObserver.removeOnPreDrawListener(this)
                        true
                    } else {
                        false
                    }
                }
            },
        )

        handleAuthRedirectIntent(intent)

        lifecycleScope.launch {
            val s = chatViewModel.loadedSettings.filterNotNull().first()
            if (!s.biometricLockEnabled) {
                unlocked = true
            }
            settingsLoaded = true
            if (s.biometricLockEnabled) {
                promptBiometricUnlock()
            }
        }

        setContent {
            val hydratedSettings by chatViewModel.loadedSettings.collectAsState()
            val themeSettings = hydratedSettings ?: AppSettings()
            val yFactoryApp = application as YFactoryApp
            val isLightTheme = themeSettings.themeMode == "light"

            androidx.compose.runtime.LaunchedEffect(isLightTheme) {
                if (isLightTheme) {
                    enableEdgeToEdge(
                        statusBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                        navigationBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                    )
                } else {
                    enableEdgeToEdge(
                        statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
                        navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
                    )
                }
            }

            YFactoryTheme(
                themeMode = themeSettings.themeMode,
                chatFontSizeSp = themeSettings.chatFontSizeSp,
                languageCode = themeSettings.languageCode,
            ) {
                when {
                    !settingsLoaded || hydratedSettings == null -> {
                        Box(
                            modifier = Modifier.fillMaxSize().background(ObsidianBg),
                            contentAlignment = Alignment.Center,
                        ) {
                            app.yfactory.nativeapp.ui.components.YFactoryFramedSplashLogo(size = 88.dp)
                        }
                    }

                    hydratedSettings!!.biometricLockEnabled && !unlocked -> {
                        Box(
                            modifier = Modifier.fillMaxSize().background(ObsidianBg),
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                app.yfactory.nativeapp.ui.components.YFactoryFramedSplashLogo(size = 76.dp)
                                Text("YFactory", style = MaterialTheme.typography.headlineSmall, color = TextPrimary)
                                Text("Authentifiez-vous pour déverrouiller.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(100.dp))
                                        .background(GoldPrimary)
                                        .clickable { promptBiometricUnlock() }
                                        .padding(horizontal = 24.dp, vertical = 12.dp),
                                ) {
                                    Text("Déverrouiller", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
                                }
                            }
                        }
                    }

                    else -> {
                        val currentSettings = hydratedSettings!!
                        val needsAuthGate = currentSettings.requiresAuthGate
                        androidx.compose.animation.Crossfade(
                            targetState = needsAuthGate,
                            animationSpec = androidx.compose.animation.core.tween(240),
                            label = "auth_gate_crossfade",
                        ) { showLogin ->
                            if (showLogin) {
                                app.yfactory.nativeapp.ui.account.LoginScreen(
                                    settings = currentSettings,
                                    preferencesManager = yFactoryApp.preferencesManager,
                                    vaultManager = yFactoryApp.vaultManager,
                                    googleAuthClient = yFactoryApp.googleAuthClient,
                                )
                            } else {
                                MainShell(viewModel = chatViewModel)
                            }
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleAuthRedirectIntent(intent)
    }

    private fun handleAuthRedirectIntent(intent: Intent?) {
        val uri: Uri = intent?.data ?: return
        if (uri.scheme != "yfactory" || uri.host != "auth") return
        val app = application as YFactoryApp
        lifecycleScope.launch {
            val res = app.googleAuthClient.handleAuthCallbackUri(uri)
            if (res is app.yfactory.nativeapp.data.remote.GoogleSignInResult.Success) {
                res.account.refreshToken?.let { app.vaultManager.saveAuthToken(it) }
                app.preferencesManager.setGoogleAccount(
                    displayName = res.account.displayName,
                    email = res.account.email,
                    photoUrl = res.account.photoUrl,
                )
            }
        }
    }

    private fun promptBiometricUnlock() {
        val bm = BiometricManager.from(this)
        val authenticators = BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        if (bm.canAuthenticate(authenticators) != BiometricManager.BIOMETRIC_SUCCESS) {
            unlocked = true
            return
        }
        val executor = ContextCompat.getMainExecutor(this)
        val prompt = BiometricPrompt(
            this,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    unlocked = true
                }
            },
        )
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Déverrouiller YFactory")
            .setSubtitle("Protection locale du coffre v2")
            .setAllowedAuthenticators(authenticators)
            .build()
        prompt.authenticate(info)
    }

    /**
     * Enables high-refresh-rate rendering (90Hz / 120Hz) on Android displays that expose
     * multiple refresh modes at the current physical resolution, giving 120fps scrolling and streaming.
     */
    private fun enableHighRefreshRateMode() {
        runCatching {
            val activeDisplay = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
                display
            } else {
                @Suppress("DEPRECATION")
                windowManager.defaultDisplay
            } ?: return
            val currentMode = activeDisplay.mode
            val bestMode = activeDisplay.supportedModes
                .filter { it.physicalWidth == currentMode.physicalWidth && it.physicalHeight == currentMode.physicalHeight }
                .maxByOrNull { it.refreshRate }
            if (bestMode != null && bestMode.refreshRate > currentMode.refreshRate) {
                val lp = window.attributes
                lp.preferredDisplayModeId = bestMode.modeId
                window.attributes = lp
            }
        }
    }
}
