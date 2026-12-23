package app.yfactory.nativeapp

import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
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
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.YFactoryTheme
import app.yfactory.nativeapp.ui.chat.ChatViewModel
import app.yfactory.nativeapp.ui.navigation.MainShell
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class MainActivity : FragmentActivity() {

    private var unlocked by mutableStateOf(false)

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
        handleOAuthCallback(intent)

        lifecycleScope.launch {
            val s = (application as YFactoryApp).preferencesManager.settingsFlow.first()
            if (!s.biometricLockEnabled) {
                unlocked = true
            } else {
                promptBiometricUnlock()
            }
        }

        setContent {
            val settings by chatViewModel.settings.collectAsState()
            YFactoryTheme(
                themeMode = settings.themeMode,
                chatFontSizeSp = settings.chatFontSizeSp,
                languageCode = settings.languageCode,
            ) {
                if (settings.biometricLockEnabled && !unlocked) {
                    Box(
                        modifier = Modifier.fillMaxSize().background(ObsidianBg),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text("YFactory Vault v2", style = MaterialTheme.typography.headlineSmall, color = TextPrimary)
                            Text("Authentifiez-vous pour déverrouiller.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(GoldPrimary)
                                    .clickable { promptBiometricUnlock() }
                                    .padding(horizontal = 24.dp, vertical = 12.dp),
                            ) {
                                Text("Déverrouiller", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), color = OnGold)
                            }
                        }
                    }
                } else {
                    MainShell(viewModel = chatViewModel)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleOAuthCallback(intent)
    }

    private fun handleOAuthCallback(intent: Intent?) {
        val data: Uri = intent?.data ?: return
        if (data.scheme != "yfactory" || data.host != "auth") return
        val token = data.getQueryParameter("token") ?: data.getQueryParameter("session_token")
        val app = application as YFactoryApp
        lifecycleScope.launch {
            val settings = app.preferencesManager.settingsFlow.first()
            if (!token.isNullOrBlank()) {
                app.vaultManager.saveAuthToken(token)
                val verified = app.authClient.getSession(settings.authServerUrl, token)
                if (verified.success && verified.session != null) {
                    val s = verified.session
                    app.preferencesManager.setAuthState("better_auth", settings.authServerUrl, s.name, s.email)
                    chatViewModel.showBanner("Connecté en tant que ${s.email}")
                }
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
}
