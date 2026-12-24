package app.yfactory.nativeapp

import android.app.Application
import app.yfactory.nativeapp.data.agent.AgentOrchestrator
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.ChatRepository
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.ProviderRepository
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.local.YFactoryDatabase
import app.yfactory.nativeapp.data.mcp.McpClient
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.GoogleAuthClient
import app.yfactory.nativeapp.data.remote.ImageGenerationClient
import app.yfactory.nativeapp.data.ymotion.FreeMediaClient
import app.yfactory.nativeapp.data.ysearch.YSearchEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class YFactoryApp : Application() {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val database: YFactoryDatabase by lazy { YFactoryDatabase.getInstance(this) }
    val repository: ChatRepository by lazy { ChatRepository(database.chatDao()) }
    val studioRepository: StudioRepository by lazy { StudioRepository(database.studioDao()) }
    val vaultManager: VaultManager by lazy { VaultManager(this) }
    val providerRepository: ProviderRepository by lazy { ProviderRepository(database.providerDao(), vaultManager) }
    val batch4Repository: Batch4Repository by lazy { Batch4Repository(database.batch4Dao(), vaultManager) }
    val preferencesManager: PreferencesManager by lazy { PreferencesManager(this) }
    val providerRouter: AiProviderRouter by lazy { AiProviderRouter(vaultManager) }
    val googleAuthClient: GoogleAuthClient by lazy { GoogleAuthClient(providerRouter.httpClient, this) }
    val imageClient: ImageGenerationClient by lazy {
        ImageGenerationClient(this, vaultManager, providerRouter)
    }
    val ySearchEngine: YSearchEngine by lazy { YSearchEngine(providerRouter.httpClient) }
    val mcpClient: McpClient by lazy { McpClient(providerRouter.httpClient) }
    val freeMediaClient: FreeMediaClient by lazy { FreeMediaClient(providerRouter.httpClient) }
    val storyGenerator: app.yfactory.nativeapp.data.remote.StoryGenerator by lazy {
        app.yfactory.nativeapp.data.remote.StoryGenerator(providerRouter)
    }
    val agentOrchestrator: AgentOrchestrator by lazy {
        AgentOrchestrator(
            providerRouter = providerRouter,
            ySearchEngine = ySearchEngine,
            studioRepository = studioRepository,
            batch4Repository = batch4Repository,
            mcpClient = mcpClient,
            imageClient = imageClient,
            storyGenerator = storyGenerator,
            vaultManager = vaultManager,
        )
    }

    override fun onCreate() {
        super.onCreate()
        // Pre-seed built-in skills and migrate any legacy single API keys into multi-key pool
        appScope.launch {
            runCatching { batch4Repository.ensureBuiltInSkillsSeeded() }
            runCatching { providerRepository.migrateLegacyVaultKeysIfNeeded() }
        }
    }
}
