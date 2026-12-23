package app.yfactory.nativeapp

import android.app.Application
import app.yfactory.nativeapp.data.local.ChatRepository
import app.yfactory.nativeapp.data.local.PreferencesManager
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.local.YFactoryDatabase
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.ImageGenerationClient
import app.yfactory.nativeapp.data.ysearch.YSearchEngine

class YFactoryApp : Application() {
    val database: YFactoryDatabase by lazy { YFactoryDatabase.getInstance(this) }
    val repository: ChatRepository by lazy { ChatRepository(database.chatDao()) }
    val studioRepository: StudioRepository by lazy { StudioRepository(database.studioDao()) }
    val vaultManager: VaultManager by lazy { VaultManager(this) }
    val preferencesManager: PreferencesManager by lazy { PreferencesManager(this) }
    val providerRouter: AiProviderRouter by lazy { AiProviderRouter(vaultManager) }
    val imageClient: ImageGenerationClient by lazy {
        ImageGenerationClient(this, vaultManager, providerRouter)
    }
    val ySearchEngine: YSearchEngine by lazy { YSearchEngine(providerRouter.httpClient) }
}
