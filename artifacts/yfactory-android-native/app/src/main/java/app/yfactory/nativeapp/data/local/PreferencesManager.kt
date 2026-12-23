package app.yfactory.nativeapp.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.model.SearchMode
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "yfactory_native_prefs")

data class AppSettings(
    val activeProviderId: String = AiProvider.GEMINI.id,
    val activeModelId: String = "gemini-2.5-flash",
    val searchMode: SearchMode = SearchMode.OFF,
    val customBaseUrls: Map<String, String> = emptyMap(),
    val customModels: Map<String, List<String>> = emptyMap(),
    val fetchedModels: Map<String, List<String>> = emptyMap(),
    val systemPrompt: String = DEFAULT_SYSTEM_PROMPT,
    val imageProviderId: String = "",
    val imageModelId: String = "",
    val higgsfieldWorkspaceUrl: String = "https://higgsfield.ai/create/video",
    val higgsfieldAccountLabel: String = "",
    val agentFullAccess: Boolean = true,
    val agentConnectStories: Boolean = false,
    val autoMemoryEnabled: Boolean = true,
    val userDisplayName: String = "Utilisateur local",
) {
    val activeProvider: AiProvider get() = AiProvider.fromId(activeProviderId)

    fun effectiveBaseUrl(provider: AiProvider): String {
        val custom = customBaseUrls[provider.id]?.trim().orEmpty()
        return custom.ifEmpty { provider.defaultBaseUrl }
    }

    fun modelsFor(provider: AiProvider): List<String> {
        val custom = customModels[provider.id].orEmpty()
        val fetched = fetchedModels[provider.id].orEmpty()
        return (custom + provider.defaultModels + fetched)
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinct()
    }

    companion object {
        const val DEFAULT_SYSTEM_PROMPT =
            "Tu es YFactory, un assistant IA rapide, précis et direct. " +
                "Réponds dans la langue de l'utilisateur (français, arabe ou anglais) " +
                "avec une mise en forme Markdown propre et structurée."
        const val DEFAULT_HIGGSFIELD_URL = "https://higgsfield.ai/create/video"
    }
}

class PreferencesManager(private val context: Context) {

    private val json = Json { ignoreUnknownKeys = true }

    val settingsFlow: Flow<AppSettings> = context.dataStore.data.map { prefs ->
        val providerId = prefs[KEY_PROVIDER] ?: AiProvider.GEMINI.id
        val provider = AiProvider.fromId(providerId)
        val modelId = prefs[KEY_MODEL] ?: provider.defaultModels.firstOrNull().orEmpty()
        val searchMode = SearchMode.fromId(prefs[KEY_SEARCH_MODE])
        val baseUrls = decodeStringMap(prefs[KEY_BASE_URLS])
        val customModels = decodeStringListMap(prefs[KEY_CUSTOM_MODELS])
        val fetchedModels = decodeStringListMap(prefs[KEY_FETCHED_MODELS])
        val systemPrompt = prefs[KEY_SYSTEM_PROMPT] ?: AppSettings.DEFAULT_SYSTEM_PROMPT
        AppSettings(
            activeProviderId = provider.id,
            activeModelId = modelId,
            searchMode = searchMode,
            customBaseUrls = baseUrls,
            customModels = customModels,
            fetchedModels = fetchedModels,
            systemPrompt = systemPrompt,
            imageProviderId = prefs[KEY_IMAGE_PROVIDER].orEmpty(),
            imageModelId = prefs[KEY_IMAGE_MODEL].orEmpty(),
            higgsfieldWorkspaceUrl = prefs[KEY_HIGGSFIELD_URL]
                ?.takeIf { it.startsWith("https://") }
                ?: AppSettings.DEFAULT_HIGGSFIELD_URL,
            higgsfieldAccountLabel = prefs[KEY_HIGGSFIELD_LABEL].orEmpty(),
            agentFullAccess = prefs[KEY_AGENT_FULL_ACCESS] ?: true,
            agentConnectStories = prefs[KEY_AGENT_CONNECT_STORIES] ?: false,
            autoMemoryEnabled = prefs[KEY_AUTO_MEMORY] ?: true,
            userDisplayName = prefs[KEY_USER_DISPLAY_NAME]?.ifBlank { "Utilisateur local" } ?: "Utilisateur local",
        )
    }

    suspend fun setActiveModel(provider: AiProvider, modelId: String) {
        context.dataStore.edit { prefs ->
            prefs[KEY_PROVIDER] = provider.id
            prefs[KEY_MODEL] = modelId.trim()
        }
    }

    suspend fun setActiveImageModel(providerId: String, modelId: String) {
        context.dataStore.edit { prefs ->
            prefs[KEY_IMAGE_PROVIDER] = providerId.trim()
            prefs[KEY_IMAGE_MODEL] = modelId.trim()
        }
    }

    suspend fun setHiggsfieldLink(accountLabel: String, workspaceUrl: String) {
        val cleanedUrl = workspaceUrl.trim()
        val safeUrl = if (cleanedUrl.startsWith("https://")) cleanedUrl else AppSettings.DEFAULT_HIGGSFIELD_URL
        context.dataStore.edit { prefs ->
            prefs[KEY_HIGGSFIELD_LABEL] = accountLabel.trim().take(80)
            prefs[KEY_HIGGSFIELD_URL] = safeUrl
        }
    }

    suspend fun clearHiggsfieldLink() {
        context.dataStore.edit { prefs ->
            prefs.remove(KEY_HIGGSFIELD_LABEL)
            prefs[KEY_HIGGSFIELD_URL] = AppSettings.DEFAULT_HIGGSFIELD_URL
        }
    }

    suspend fun setSearchMode(mode: SearchMode) {
        context.dataStore.edit { prefs ->
            prefs[KEY_SEARCH_MODE] = mode.id
        }
    }

    suspend fun setCustomBaseUrl(providerId: String, baseUrl: String) {
        context.dataStore.edit { prefs ->
            val current = decodeStringMap(prefs[KEY_BASE_URLS]).toMutableMap()
            val cleaned = baseUrl.trim().trimEnd('/')
            if (cleaned.isEmpty()) current.remove(providerId) else current[providerId] = cleaned
            prefs[KEY_BASE_URLS] = json.encodeToString(current)
        }
    }

    suspend fun addCustomModel(providerId: String, modelId: String) {
        val cleaned = modelId.trim()
        if (cleaned.isEmpty()) return
        context.dataStore.edit { prefs ->
            val current = decodeStringListMap(prefs[KEY_CUSTOM_MODELS]).toMutableMap()
            val list = (listOf(cleaned) + current[providerId].orEmpty()).distinct()
            current[providerId] = list
            prefs[KEY_CUSTOM_MODELS] = json.encodeToString(current)
        }
    }

    suspend fun removeCustomModel(providerId: String, modelId: String) {
        context.dataStore.edit { prefs ->
            val current = decodeStringListMap(prefs[KEY_CUSTOM_MODELS]).toMutableMap()
            val list = current[providerId].orEmpty().filterNot { it == modelId }
            if (list.isEmpty()) current.remove(providerId) else current[providerId] = list
            prefs[KEY_CUSTOM_MODELS] = json.encodeToString(current)
        }
    }

    suspend fun setFetchedModels(providerId: String, models: List<String>) {
        context.dataStore.edit { prefs ->
            val current = decodeStringListMap(prefs[KEY_FETCHED_MODELS]).toMutableMap()
            current[providerId] = models.map { it.trim() }.filter { it.isNotEmpty() }.distinct().take(120)
            prefs[KEY_FETCHED_MODELS] = json.encodeToString(current)
        }
    }

    suspend fun setSystemPrompt(prompt: String) {
        context.dataStore.edit { prefs ->
            prefs[KEY_SYSTEM_PROMPT] = prompt.trim().ifEmpty { AppSettings.DEFAULT_SYSTEM_PROMPT }
        }
    }

    suspend fun setAgentFullAccess(enabled: Boolean) {
        context.dataStore.edit { prefs -> prefs[KEY_AGENT_FULL_ACCESS] = enabled }
    }

    suspend fun setAgentConnectStories(enabled: Boolean) {
        context.dataStore.edit { prefs -> prefs[KEY_AGENT_CONNECT_STORIES] = enabled }
    }

    suspend fun setAutoMemoryEnabled(enabled: Boolean) {
        context.dataStore.edit { prefs -> prefs[KEY_AUTO_MEMORY] = enabled }
    }

    suspend fun setUserDisplayName(name: String) {
        context.dataStore.edit { prefs ->
            prefs[KEY_USER_DISPLAY_NAME] = name.trim().take(60).ifEmpty { "Utilisateur local" }
        }
    }

    private fun decodeStringMap(raw: String?): Map<String, String> =
        if (raw.isNullOrBlank()) emptyMap()
        else runCatching { json.decodeFromString<Map<String, String>>(raw) }.getOrDefault(emptyMap())

    private fun decodeStringListMap(raw: String?): Map<String, List<String>> =
        if (raw.isNullOrBlank()) emptyMap()
        else runCatching { json.decodeFromString<Map<String, List<String>>>(raw) }.getOrDefault(emptyMap())

    companion object {
        private val KEY_PROVIDER = stringPreferencesKey("active_provider_id")
        private val KEY_MODEL = stringPreferencesKey("active_model_id")
        private val KEY_SEARCH_MODE = stringPreferencesKey("search_mode")
        private val KEY_BASE_URLS = stringPreferencesKey("custom_base_urls_json")
        private val KEY_CUSTOM_MODELS = stringPreferencesKey("custom_models_json")
        private val KEY_FETCHED_MODELS = stringPreferencesKey("fetched_models_json")
        private val KEY_SYSTEM_PROMPT = stringPreferencesKey("system_prompt")
        private val KEY_IMAGE_PROVIDER = stringPreferencesKey("image_provider_id")
        private val KEY_IMAGE_MODEL = stringPreferencesKey("image_model_id")
        private val KEY_HIGGSFIELD_URL = stringPreferencesKey("higgsfield_workspace_url")
        private val KEY_HIGGSFIELD_LABEL = stringPreferencesKey("higgsfield_account_label")
        private val KEY_AGENT_FULL_ACCESS = booleanPreferencesKey("agent_full_access")
        private val KEY_AGENT_CONNECT_STORIES = booleanPreferencesKey("agent_connect_stories")
        private val KEY_AUTO_MEMORY = booleanPreferencesKey("auto_memory_enabled")
        private val KEY_USER_DISPLAY_NAME = stringPreferencesKey("user_display_name")
    }
}
