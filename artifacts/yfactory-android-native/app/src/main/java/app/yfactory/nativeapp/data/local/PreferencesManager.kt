package app.yfactory.nativeapp.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.remote.ProviderRoutingConfig
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "yfactory_native_prefs")

data class AppSettings(
    val activeProviderId: String = AiProvider.GEMINI.id,
    val activeModelId: String = "gemini-2.5-flash",
    val searchMode: SearchMode = SearchMode.OFF,
    /** Independent `Agent IA` toggle (React `permissions.agent`), combinable with Off / Web / Deep. */
    val agentEnabled: Boolean = false,
    val customBaseUrls: Map<String, String> = emptyMap(),
    val customModels: Map<String, List<String>> = emptyMap(),
    val fetchedModels: Map<String, List<String>> = emptyMap(),
    val systemPrompt: String = DEFAULT_SYSTEM_PROMPT,
    val imageProviderId: String = "",
    val imageModelId: String = "",
    val higgsfieldWorkspaceUrl: String = DEFAULT_HIGGSFIELD_URL,
    val higgsfieldAccountLabel: String = "",
    val agentFullAccess: Boolean = true,
    val agentAllowImage: Boolean = true,
    val agentConnectStories: Boolean = true,
    val agentAllowVideo: Boolean = true,
    val agentAllowSearch: Boolean = true,
    val agentAllowYApps: Boolean = true,
    val agentAllowYNotes: Boolean = true,
    val agentAllowConnectors: Boolean = true,
    val autoMemoryEnabled: Boolean = true,
    val userDisplayName: String = "Utilisateur local",
    // --- Batch 4B Settings & Account ---
    val languageCode: String = "fr",
    val chatFontSizeSp: Float = 14.5f,
    val defaultStartScreen: String = "agent",
    val themeMode: String = "obsidian_gold",
    val autoNavigate: Boolean = true,
    val hapticsEnabled: Boolean = true,
    val biometricLockEnabled: Boolean = false,
    val temperature: Float = 0.7f,
    val maxTokens: Int = 4096,
    val ttsVoiceEnabled: Boolean = false,
    val ysearchEnabledSources: Set<String> = DEFAULT_YSEARCH_SOURCES,
    val routingConfigJson: String = "",
    val profileEmail: String = "",
    val profileBio: String = "",
    val profileAvatarColorHex: String = "#E5A93B",
    val authMode: String = "local",
    val hasCompletedAuthGate: Boolean = false,
    val authServerUrl: String = "",
    val profilePhotoUrl: String = "",
    val chatDraftText: String = "",
    val lastActiveConversationId: String = "",
    val lastScrollIndex: Int = 0,
    val lastScrollOffset: Int = 0,
    val composerImageMode: Boolean = false,
    val composerStoriesMode: Boolean = false,
    val composerConnectorsMode: Boolean = false,
) {
    val activeProvider: AiProvider get() = AiProvider.fromId(activeProviderId)
    val routingConfig: ProviderRoutingConfig get() = ProviderRoutingConfig.fromJson(routingConfigJson)
    val isRtl: Boolean get() = AppLocalization.isRtl(languageCode)
    val isGoogleSignedIn: Boolean get() = authMode == "google"
    val requiresAuthGate: Boolean get() = !isGoogleSignedIn

    val effectiveAgentCanImage: Boolean get() = agentFullAccess || agentAllowImage
    val effectiveAgentCanStories: Boolean get() = agentFullAccess || agentConnectStories
    val effectiveAgentCanVideo: Boolean get() = agentFullAccess || agentAllowVideo
    val effectiveAgentCanSearch: Boolean get() = agentFullAccess || agentAllowSearch
    val effectiveAgentCanYApps: Boolean get() = agentFullAccess || agentAllowYApps
    val effectiveAgentCanYNotes: Boolean get() = agentFullAccess || agentAllowYNotes
    val effectiveAgentCanConnectors: Boolean get() = agentFullAccess || agentAllowConnectors
    val hasAnyAgentCapability: Boolean
        get() = effectiveAgentCanImage || effectiveAgentCanStories || effectiveAgentCanVideo ||
            effectiveAgentCanSearch || effectiveAgentCanYApps || effectiveAgentCanYNotes ||
            effectiveAgentCanConnectors

    fun effectiveBaseUrl(provider: AiProvider): String {
        val custom = customBaseUrls[provider.id]?.trim().orEmpty()
        return custom.ifEmpty { provider.defaultBaseUrl }
    }

    fun modelsFor(provider: AiProvider): List<String> {
        val aliasKeys = (listOf(provider.id) + provider.legacyAliases).distinct()
        val custom = aliasKeys.flatMap { customModels[it].orEmpty() }
        val fetched = aliasKeys.flatMap { fetchedModels[it].orEmpty() }
        // Prefer live discovered models whenever synced; keep static defaults only as offline fallback
        val primaryPool = if (fetched.isNotEmpty()) custom + fetched else custom + provider.defaultModels
        return app.yfactory.nativeapp.data.model.ChatModelFilter.filterAndDeduplicate(primaryPool)
    }

    companion object {
        const val DEFAULT_SYSTEM_PROMPT =
            "Tu es YFactory, un assistant IA rapide, précis et direct. " +
                "Réponds dans la langue de l'utilisateur (français, arabe ou anglais) " +
                "avec une mise en forme Markdown propre et structurée."
        const val DEFAULT_HIGGSFIELD_URL = "https://higgsfield.ai/create/video"
        val TEXT_SIZE_OPTIONS: List<Float> = listOf(13f, 14.5f, 16f, 17.5f, 19f)
        val DEFAULT_YSEARCH_SOURCES: Set<String> = setOf("duckduckgo", "wikipedia", "github", "arxiv")
        val THEME_OPTIONS: List<Pair<String, String>> = listOf(
            "obsidian_gold" to "Obsidian Gold",
            "amoled_black" to "AMOLED Pure",
            "light" to "Clair",
        )
        val DEFAULT_SCREEN_OPTIONS: List<Pair<String, String>> = listOf(
            "agent" to "Agent",
            "images" to "Images",
            "stories" to "Mes histoires",
        )
    }
}

class PreferencesManager(private val context: Context) {

    private val json = Json { ignoreUnknownKeys = true }

    val settingsFlow: Flow<AppSettings> = context.dataStore.data.map { prefs ->
        val providerId = prefs[KEY_PROVIDER] ?: AiProvider.GEMINI.id
        val provider = AiProvider.fromId(providerId)
        val modelId = prefs[KEY_MODEL] ?: provider.defaultModels.firstOrNull().orEmpty()
        val rawSearchMode = SearchMode.fromId(prefs[KEY_SEARCH_MODE])
        // Legacy builds stored "agent" as a 4th search mode; React keeps Agent IA independent.
        val searchMode = if (rawSearchMode == SearchMode.AGENT) SearchMode.OFF else rawSearchMode
        val agentEnabled = prefs[KEY_AGENT_ENABLED] ?: (rawSearchMode == SearchMode.AGENT)
        val baseUrls = decodeStringMap(prefs[KEY_BASE_URLS])
        val customModels = decodeStringListMap(prefs[KEY_CUSTOM_MODELS])
        val fetchedModels = decodeStringListMap(prefs[KEY_FETCHED_MODELS])
        val systemPrompt = prefs[KEY_SYSTEM_PROMPT] ?: AppSettings.DEFAULT_SYSTEM_PROMPT
        val rawSize = prefs[KEY_FONT_SIZE_SP] ?: 14.5f
        val safeSize = if (rawSize in AppSettings.TEXT_SIZE_OPTIONS) rawSize else 14.5f
        AppSettings(
            activeProviderId = provider.id,
            activeModelId = modelId,
            searchMode = searchMode,
            agentEnabled = agentEnabled,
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
            agentAllowImage = prefs[KEY_AGENT_ALLOW_IMAGE] ?: true,
            agentConnectStories = prefs[KEY_AGENT_CONNECT_STORIES] ?: true,
            agentAllowVideo = prefs[KEY_AGENT_ALLOW_VIDEO] ?: true,
            agentAllowSearch = prefs[KEY_AGENT_ALLOW_SEARCH] ?: true,
            agentAllowYApps = prefs[KEY_AGENT_ALLOW_YAPPS] ?: true,
            agentAllowYNotes = prefs[KEY_AGENT_ALLOW_YNOTES] ?: true,
            agentAllowConnectors = prefs[KEY_AGENT_ALLOW_CONNECTORS] ?: true,
            autoMemoryEnabled = prefs[KEY_AUTO_MEMORY] ?: true,
            userDisplayName = prefs[KEY_USER_DISPLAY_NAME]?.ifBlank { "Utilisateur local" } ?: "Utilisateur local",
            languageCode = prefs[KEY_LANGUAGE_CODE]?.ifBlank { "fr" } ?: "fr",
            chatFontSizeSp = safeSize,
            defaultStartScreen = prefs[KEY_DEFAULT_START_SCREEN]?.takeIf { it in setOf("agent", "images", "stories") } ?: "agent",
            themeMode = prefs[KEY_THEME_MODE]?.takeIf { it in setOf("obsidian_gold", "amoled_black", "light") } ?: "obsidian_gold",
            autoNavigate = prefs[KEY_AUTO_NAVIGATE] ?: true,
            hapticsEnabled = prefs[KEY_HAPTICS_ENABLED] ?: true,
            biometricLockEnabled = prefs[KEY_BIOMETRIC_LOCK] ?: false,
            temperature = (prefs[KEY_TEMPERATURE] ?: 0.7f).coerceIn(0f, 2f),
            maxTokens = (prefs[KEY_MAX_TOKENS] ?: 4096).coerceIn(256, 32768),
            ttsVoiceEnabled = prefs[KEY_TTS_VOICE_ENABLED] ?: false,
            ysearchEnabledSources = prefs[KEY_YSEARCH_SOURCES] ?: AppSettings.DEFAULT_YSEARCH_SOURCES,
            routingConfigJson = prefs[KEY_ROUTING_CONFIG_JSON].orEmpty(),
            profileEmail = prefs[KEY_PROFILE_EMAIL].orEmpty(),
            profileBio = prefs[KEY_PROFILE_BIO].orEmpty(),
            profileAvatarColorHex = prefs[KEY_PROFILE_AVATAR_COLOR]?.ifBlank { "#E5A93B" } ?: "#E5A93B",
            authMode = if (prefs[KEY_AUTH_MODE] == "google") "google" else "local",
            hasCompletedAuthGate = prefs[KEY_AUTH_MODE] == "google",
            authServerUrl = "",
            profilePhotoUrl = prefs[KEY_PROFILE_PHOTO_URL].orEmpty(),
            chatDraftText = prefs[KEY_CHAT_DRAFT].orEmpty(),
            lastActiveConversationId = prefs[KEY_LAST_CONVERSATION_ID].orEmpty(),
            lastScrollIndex = prefs[KEY_LAST_SCROLL_INDEX] ?: 0,
            lastScrollOffset = prefs[KEY_LAST_SCROLL_OFFSET] ?: 0,
            composerImageMode = prefs[KEY_COMPOSER_IMAGE_MODE] ?: false,
            composerStoriesMode = prefs[KEY_COMPOSER_STORIES_MODE] ?: false,
            composerConnectorsMode = prefs[KEY_COMPOSER_CONNECTORS_MODE] ?: false,
        )
    }

    /**
     * Durable non-cancellable DataStore write on Dispatchers.IO so settings, language,
     * model selection, and toggles NEVER drop on rapid navigation or app kill.
     */
    private suspend fun safeEdit(block: (androidx.datastore.preferences.core.MutablePreferences) -> Unit) {
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO + kotlinx.coroutines.NonCancellable) {
            context.dataStore.edit { prefs -> block(prefs) }
        }
    }

    suspend fun setActiveModel(provider: AiProvider, modelId: String) {
        safeEdit { prefs ->
            prefs[KEY_PROVIDER] = provider.id
            prefs[KEY_MODEL] = modelId.trim()
        }
    }

    suspend fun setActiveImageModel(providerId: String, modelId: String) {
        safeEdit { prefs ->
            prefs[KEY_IMAGE_PROVIDER] = providerId.trim()
            prefs[KEY_IMAGE_MODEL] = modelId.trim()
        }
    }

    suspend fun setHiggsfieldLink(accountLabel: String, workspaceUrl: String) {
        val cleanedUrl = workspaceUrl.trim()
        val safeUrl = if (cleanedUrl.startsWith("https://")) cleanedUrl else AppSettings.DEFAULT_HIGGSFIELD_URL
        safeEdit { prefs ->
            prefs[KEY_HIGGSFIELD_LABEL] = accountLabel.trim().take(80)
            prefs[KEY_HIGGSFIELD_URL] = safeUrl
        }
    }

    suspend fun clearHiggsfieldLink() {
        safeEdit { prefs ->
            prefs.remove(KEY_HIGGSFIELD_LABEL)
            prefs[KEY_HIGGSFIELD_URL] = AppSettings.DEFAULT_HIGGSFIELD_URL
        }
    }

    suspend fun setSearchMode(mode: SearchMode) {
        safeEdit { prefs ->
            if (mode == SearchMode.AGENT) {
                prefs[KEY_AGENT_ENABLED] = true
            } else {
                prefs[KEY_SEARCH_MODE] = mode.id
            }
        }
    }

    suspend fun setAgentEnabled(enabled: Boolean) {
        safeEdit { prefs ->
            prefs[KEY_AGENT_ENABLED] = enabled
            if (prefs[KEY_SEARCH_MODE] == SearchMode.AGENT.id) prefs[KEY_SEARCH_MODE] = SearchMode.OFF.id
        }
    }

    suspend fun setComposerImageMode(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_COMPOSER_IMAGE_MODE] = enabled }
    }

    suspend fun setComposerStoriesMode(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_COMPOSER_STORIES_MODE] = enabled }
    }

    suspend fun setComposerConnectorsMode(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_COMPOSER_CONNECTORS_MODE] = enabled }
    }

    suspend fun setLastActiveConversation(conversationId: String?) {
        safeEdit { prefs ->
            val clean = conversationId?.trim().orEmpty()
            if (clean.isEmpty()) prefs.remove(KEY_LAST_CONVERSATION_ID) else prefs[KEY_LAST_CONVERSATION_ID] = clean
        }
    }

    suspend fun setLastScrollPosition(index: Int, offset: Int) {
        safeEdit { prefs ->
            prefs[KEY_LAST_SCROLL_INDEX] = index.coerceAtLeast(0)
            prefs[KEY_LAST_SCROLL_OFFSET] = offset.coerceAtLeast(0)
        }
    }

    suspend fun setCustomBaseUrl(providerId: String, baseUrl: String) {
        safeEdit { prefs ->
            val current = decodeStringMap(prefs[KEY_BASE_URLS]).toMutableMap()
            val cleaned = baseUrl.trim().trimEnd('/')
            if (cleaned.isEmpty()) current.remove(providerId) else current[providerId] = cleaned
            prefs[KEY_BASE_URLS] = json.encodeToString(current)
        }
    }

    suspend fun addCustomModel(providerId: String, modelId: String) {
        val cleaned = modelId.trim()
        if (cleaned.isEmpty()) return
        safeEdit { prefs ->
            val current = decodeStringListMap(prefs[KEY_CUSTOM_MODELS]).toMutableMap()
            val list = (listOf(cleaned) + current[providerId].orEmpty()).distinct()
            current[providerId] = list
            prefs[KEY_CUSTOM_MODELS] = json.encodeToString(current)
        }
    }

    suspend fun removeCustomModel(providerId: String, modelId: String) {
        safeEdit { prefs ->
            val current = decodeStringListMap(prefs[KEY_CUSTOM_MODELS]).toMutableMap()
            val list = current[providerId].orEmpty().filterNot { it == modelId }
            if (list.isEmpty()) current.remove(providerId) else current[providerId] = list
            prefs[KEY_CUSTOM_MODELS] = json.encodeToString(current)
        }
    }

    suspend fun setFetchedModels(providerId: String, models: List<String>) {
        safeEdit { prefs ->
            val current = decodeStringListMap(prefs[KEY_FETCHED_MODELS]).toMutableMap()
            current[providerId] = app.yfactory.nativeapp.data.model.ChatModelFilter
                .filterAndDeduplicate(models)
                .take(350)
            prefs[KEY_FETCHED_MODELS] = json.encodeToString(current)
        }
    }

    suspend fun setSystemPrompt(prompt: String) {
        safeEdit { prefs ->
            prefs[KEY_SYSTEM_PROMPT] = prompt.trim().ifEmpty { AppSettings.DEFAULT_SYSTEM_PROMPT }
        }
    }

    suspend fun setAgentFullAccess(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_AGENT_FULL_ACCESS] = enabled }
    }

    suspend fun setAgentAllowImage(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_AGENT_ALLOW_IMAGE] = enabled }
    }

    suspend fun setAgentConnectStories(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_AGENT_CONNECT_STORIES] = enabled }
    }

    suspend fun setAgentAllowVideo(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_AGENT_ALLOW_VIDEO] = enabled }
    }

    suspend fun setAgentAllowSearch(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_AGENT_ALLOW_SEARCH] = enabled }
    }

    suspend fun setAgentAllowYApps(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_AGENT_ALLOW_YAPPS] = enabled }
    }

    suspend fun setAgentAllowYNotes(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_AGENT_ALLOW_YNOTES] = enabled }
    }

    suspend fun setAgentAllowConnectors(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_AGENT_ALLOW_CONNECTORS] = enabled }
    }

    suspend fun setAutoMemoryEnabled(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_AUTO_MEMORY] = enabled }
    }

    suspend fun setUserDisplayName(name: String) {
        safeEdit { prefs ->
            prefs[KEY_USER_DISPLAY_NAME] = name.trim().take(60).ifEmpty { "Utilisateur local" }
        }
    }

    // --- Batch 4B setters ---
    suspend fun setLanguageCode(code: String) {
        val valid = AppLocalization.find(code).code
        safeEdit { prefs -> prefs[KEY_LANGUAGE_CODE] = valid }
    }

    suspend fun setChatFontSizeSp(sizeSp: Float) {
        val safe = if (sizeSp in AppSettings.TEXT_SIZE_OPTIONS) sizeSp else 14.5f
        safeEdit { prefs -> prefs[KEY_FONT_SIZE_SP] = safe }
    }

    suspend fun setDefaultStartScreen(screen: String) {
        val safe = screen.takeIf { it in setOf("agent", "images", "stories") } ?: "agent"
        safeEdit { prefs -> prefs[KEY_DEFAULT_START_SCREEN] = safe }
    }

    suspend fun setThemeMode(mode: String) {
        val safe = mode.takeIf { it in setOf("obsidian_gold", "amoled_black", "light") } ?: "obsidian_gold"
        safeEdit { prefs -> prefs[KEY_THEME_MODE] = safe }
    }

    suspend fun setAutoNavigate(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_AUTO_NAVIGATE] = enabled }
    }

    suspend fun setHapticsEnabled(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_HAPTICS_ENABLED] = enabled }
    }

    suspend fun setBiometricLockEnabled(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_BIOMETRIC_LOCK] = enabled }
    }

    suspend fun setTemperature(value: Float) {
        safeEdit { prefs -> prefs[KEY_TEMPERATURE] = value.coerceIn(0f, 2f) }
    }

    suspend fun setMaxTokens(tokens: Int) {
        safeEdit { prefs -> prefs[KEY_MAX_TOKENS] = tokens.coerceIn(256, 32768) }
    }

    suspend fun setTtsVoiceEnabled(enabled: Boolean) {
        safeEdit { prefs -> prefs[KEY_TTS_VOICE_ENABLED] = enabled }
    }

    suspend fun toggleYSearchSource(sourceId: String, enabled: Boolean) {
        val allowed = AppSettings.DEFAULT_YSEARCH_SOURCES
        if (sourceId !in allowed) return
        safeEdit { prefs ->
            val current = (prefs[KEY_YSEARCH_SOURCES] ?: allowed).toMutableSet()
            if (enabled) current.add(sourceId) else current.remove(sourceId)
            prefs[KEY_YSEARCH_SOURCES] = current
        }
    }

    suspend fun setRoutingConfig(config: ProviderRoutingConfig) {
        safeEdit { prefs ->
            prefs[KEY_ROUTING_CONFIG_JSON] = config.toJson()
        }
    }

    suspend fun setLocalProfile(
        displayName: String,
        email: String,
        bio: String,
        avatarColorHex: String,
    ) {
        safeEdit { prefs ->
            prefs[KEY_USER_DISPLAY_NAME] = displayName.trim().take(60).ifEmpty { "Utilisateur local" }
            prefs[KEY_PROFILE_EMAIL] = email.trim().take(120)
            prefs[KEY_PROFILE_BIO] = bio.trim().take(180)
            prefs[KEY_PROFILE_AVATAR_COLOR] = avatarColorHex.trim().ifEmpty { "#E5A93B" }
        }
    }

    /** Google-only account state (mirrors React Firebase Auth `onAuthStateChanged` user). */
    suspend fun setGoogleAccount(displayName: String?, email: String?, photoUrl: String?) {
        safeEdit { prefs ->
            prefs[KEY_AUTH_MODE] = "google"
            prefs[KEY_AUTH_GATE_COMPLETED] = true
            prefs.remove(KEY_AUTH_SERVER_URL)
            if (!displayName.isNullOrBlank()) prefs[KEY_USER_DISPLAY_NAME] = displayName.trim().take(60)
            if (email != null) prefs[KEY_PROFILE_EMAIL] = email.trim().take(120)
            prefs[KEY_PROFILE_PHOTO_URL] = photoUrl?.trim()?.takeIf { it.startsWith("https://") }.orEmpty()
        }
    }

    suspend fun signOutAccount() {
        safeEdit { prefs ->
            prefs[KEY_AUTH_MODE] = "local"
            prefs[KEY_AUTH_GATE_COMPLETED] = false
            prefs.remove(KEY_AUTH_SERVER_URL)
            prefs.remove(KEY_PROFILE_EMAIL)
            prefs.remove(KEY_PROFILE_PHOTO_URL)
        }
    }

    suspend fun setChatDraftText(draft: String) {
        safeEdit { prefs ->
            val trimmed = draft.take(8_000)
            if (trimmed.isEmpty()) prefs.remove(KEY_CHAT_DRAFT) else prefs[KEY_CHAT_DRAFT] = trimmed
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
        private val KEY_AGENT_ALLOW_IMAGE = booleanPreferencesKey("agent_allow_image")
        private val KEY_AGENT_CONNECT_STORIES = booleanPreferencesKey("agent_connect_stories")
        private val KEY_AGENT_ALLOW_VIDEO = booleanPreferencesKey("agent_allow_video")
        private val KEY_AGENT_ALLOW_SEARCH = booleanPreferencesKey("agent_allow_search")
        private val KEY_AGENT_ALLOW_YAPPS = booleanPreferencesKey("agent_allow_yapps")
        private val KEY_AGENT_ALLOW_YNOTES = booleanPreferencesKey("agent_allow_ynotes")
        private val KEY_AGENT_ALLOW_CONNECTORS = booleanPreferencesKey("agent_allow_connectors")
        private val KEY_AUTO_MEMORY = booleanPreferencesKey("auto_memory_enabled")
        private val KEY_USER_DISPLAY_NAME = stringPreferencesKey("user_display_name")
        private val KEY_LANGUAGE_CODE = stringPreferencesKey("app_language_code")
        private val KEY_FONT_SIZE_SP = floatPreferencesKey("chat_font_size_sp")
        private val KEY_DEFAULT_START_SCREEN = stringPreferencesKey("default_start_screen")
        private val KEY_THEME_MODE = stringPreferencesKey("app_theme_mode")
        private val KEY_AUTO_NAVIGATE = booleanPreferencesKey("auto_navigate")
        private val KEY_HAPTICS_ENABLED = booleanPreferencesKey("haptics_enabled")
        private val KEY_BIOMETRIC_LOCK = booleanPreferencesKey("biometric_lock_enabled")
        private val KEY_TEMPERATURE = floatPreferencesKey("ai_temperature")
        private val KEY_MAX_TOKENS = intPreferencesKey("ai_max_tokens")
        private val KEY_TTS_VOICE_ENABLED = booleanPreferencesKey("tts_voice_enabled")
        private val KEY_YSEARCH_SOURCES = stringSetPreferencesKey("ysearch_enabled_sources")
        private val KEY_ROUTING_CONFIG_JSON = stringPreferencesKey("provider_routing_config_json")
        private val KEY_PROFILE_EMAIL = stringPreferencesKey("profile_email")
        private val KEY_PROFILE_BIO = stringPreferencesKey("profile_bio")
        private val KEY_PROFILE_AVATAR_COLOR = stringPreferencesKey("profile_avatar_color")
        private val KEY_AUTH_MODE = stringPreferencesKey("auth_mode")
        private val KEY_AUTH_GATE_COMPLETED = booleanPreferencesKey("auth_gate_completed")
        private val KEY_AUTH_SERVER_URL = stringPreferencesKey("auth_server_url")
        private val KEY_AGENT_ENABLED = booleanPreferencesKey("agent_ia_enabled")
        private val KEY_PROFILE_PHOTO_URL = stringPreferencesKey("profile_photo_url")
        private val KEY_CHAT_DRAFT = stringPreferencesKey("chat_draft_text")
        private val KEY_LAST_CONVERSATION_ID = stringPreferencesKey("last_active_conversation_id")
        private val KEY_LAST_SCROLL_INDEX = intPreferencesKey("last_scroll_index")
        private val KEY_LAST_SCROLL_OFFSET = intPreferencesKey("last_scroll_offset")
        private val KEY_COMPOSER_IMAGE_MODE = booleanPreferencesKey("composer_image_mode")
        private val KEY_COMPOSER_STORIES_MODE = booleanPreferencesKey("composer_stories_mode")
        private val KEY_COMPOSER_CONNECTORS_MODE = booleanPreferencesKey("composer_connectors_mode")
    }
}
