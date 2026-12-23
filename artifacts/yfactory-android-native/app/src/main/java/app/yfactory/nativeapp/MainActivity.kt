package app.yfactory.nativeapp

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import app.yfactory.nativeapp.theme.YFactoryTheme
import app.yfactory.nativeapp.ui.chat.ChatViewModel
import app.yfactory.nativeapp.ui.navigation.MainShell

class MainActivity : ComponentActivity() {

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
        )
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        setContent {
            YFactoryTheme {
                MainShell(viewModel = chatViewModel)
            }
        }
    }
}
