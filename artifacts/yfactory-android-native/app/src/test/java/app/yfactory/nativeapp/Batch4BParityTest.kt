package app.yfactory.nativeapp

import app.yfactory.nativeapp.data.local.AppLocalization
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.local.VaultV2Crypto
import app.yfactory.nativeapp.data.model.ProviderCatalog
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.remote.GoogleAuthClient
import app.yfactory.nativeapp.data.remote.ChatTurn
import app.yfactory.nativeapp.data.remote.FailoverChainEntry
import app.yfactory.nativeapp.data.remote.ProviderRouter
import app.yfactory.nativeapp.data.remote.ProviderRoutingConfig
import app.yfactory.nativeapp.data.remote.RoutingTaskType
import app.yfactory.nativeapp.data.remote.TaskRouteTarget
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class Batch4BParityTest {

    @Test
    fun providerCatalogDeduplicatesProvidersAndModelsWhilePreservingAliases() {
        assertEquals("Expected exact 55 unique deduplicated non-video providers (including Pollinations)", 55, ProviderCatalog.TOTAL_PROVIDERS)
        assertTrue("Expected Pollinations provider in catalog", ProviderCatalog.ALL_PROVIDERS.any { it.id == "pollinations" })
        assertTrue("Expected at least 127 models, found ${ProviderCatalog.TOTAL_MODELS}", ProviderCatalog.TOTAL_MODELS >= 127)

        val videoOnlyForbidden = setOf("runway", "runway-dev", "luma-ai", "pika", "kuaishou", "higgsfield", "hailuo", "heygen", "d-id")
        ProviderCatalog.ALL_PROVIDERS.forEach { p ->
            assertFalse("Forbidden video-only provider leaked: ${p.id}", p.id in videoOnlyForbidden)
        }

        // Zero duplicate non-null apiBaseUrls and zero duplicate IDs
        val ids = ProviderCatalog.ALL_PROVIDERS.map { it.id.lowercase() }
        assertEquals("Duplicate provider IDs found", ids.size, ids.toSet().size)
        val nonNullUrls = ProviderCatalog.ALL_PROVIDERS.mapNotNull { it.apiBaseUrl?.lowercase() }
        assertEquals("Duplicate apiBaseUrls found", nonNullUrls.size, nonNullUrls.toSet().size)

        // Zero duplicate modelIds inside any single provider
        ProviderCatalog.ALL_PROVIDERS.forEach { p ->
            val pModels = ProviderCatalog.modelsFor(p.id).map { it.modelId.lowercase() }
            assertEquals("Duplicate models inside ${p.id}", pModels.size, pModels.toSet().size)
        }

        // Core providers & merged aliases resolve to ONE canonical entry
        assertNotNull(ProviderCatalog.findProvider("gemini"))
        assertEquals("Google Gemini", ProviderCatalog.findProvider("gemini")?.name)
        assertEquals(ProviderCatalog.findProvider("gemini"), ProviderCatalog.findProvider("google"))
        assertTrue("google" in ProviderCatalog.legacyKeyIdsFor("gemini"))
        assertTrue("gemini" in ProviderCatalog.legacyKeyIdsFor("google"))
        assertEquals(ProviderCatalog.findProvider("z-ai"), ProviderCatalog.findProvider("zhipu-ai"))
        assertEquals(app.yfactory.nativeapp.data.model.AiProvider.GEMINI, app.yfactory.nativeapp.data.model.AiProvider.fromId("google"))
        assertEquals(app.yfactory.nativeapp.data.model.AiProvider.Z_AI, app.yfactory.nativeapp.data.model.AiProvider.fromId("zhipu-ai"))
        assertEquals(
            app.yfactory.nativeapp.data.model.AiProvider.canonicalEntries.size,
            app.yfactory.nativeapp.data.model.AiProvider.canonicalEntries.map { it.id }.toSet().size,
        )

        assertNotNull(ProviderCatalog.findProvider("openai"))
        assertNotNull(ProviderCatalog.findProvider("anthropic"))
        assertNotNull(ProviderCatalog.findProvider("openrouter"))
        assertNotNull(ProviderCatalog.findProvider("deepseek"))
        assertNotNull(ProviderCatalog.findProvider("groq"))
        assertNotNull(ProviderCatalog.findProvider("mistral-ai"))
        assertNotNull(ProviderCatalog.findProvider("mistral"))
        assertNotNull(ProviderCatalog.findProvider("cloudflare"))
        assertNotNull(ProviderCatalog.findProvider("cloudinary"))
        assertNotNull(ProviderCatalog.findProvider("agnes"))
    }

    @Test
    fun customGatewayUrlValidationBlocksPrivateIpsAndInvalidSchemes() {
        assertTrue(ProviderCatalog.validateCustomGatewayUrl("https://api.example.com/v1").first)
        assertTrue(ProviderCatalog.validateCustomGatewayUrl("http://localhost:11434/v1").first)
        assertTrue(ProviderCatalog.validateCustomGatewayUrl("http://127.0.0.1:8000/v1").first)

        assertFalse(ProviderCatalog.validateCustomGatewayUrl("http://api.example.com/v1").first)
        assertFalse(ProviderCatalog.validateCustomGatewayUrl("https://192.168.1.10/v1").first)
        assertFalse(ProviderCatalog.validateCustomGatewayUrl("https://10.0.0.5/v1").first)
        assertFalse(ProviderCatalog.validateCustomGatewayUrl("https://169.254.169.254/latest").first)
        assertFalse(ProviderCatalog.validateCustomGatewayUrl("javascript:alert(1)").first)
    }

    @Test
    fun gatewaySecretEnvelopeRoundTripsKeyAndHeaders() {
        val packed = VaultManager.encodeGatewaySecret(
            apiKey = "sk-test-12345",
            customHeaders = mapOf("X-Custom-Auth" to "abc", "Host" to "evil.com"),
        )
        val decoded = VaultManager.decodeGatewaySecret(packed)
        assertEquals("sk-test-12345", decoded.apiKey)
        assertEquals("abc", decoded.customHeaders["X-Custom-Auth"])
        assertNull(decoded.customHeaders["Host"])

        val plainDecoded = VaultManager.decodeGatewaySecret("sk-plain-key")
        assertEquals("sk-plain-key", plainDecoded.apiKey)
        assertTrue(plainDecoded.customHeaders.isEmpty())
    }

    @Test
    fun providerRouterHonorsManualLockMax3HopsCooldownAndTaskRouting() {
        ProviderRouter.clearAllCooldowns()
        val now = 1_000_000L

        val cfg = ProviderRoutingConfig(
            manualLock = false,
            cooldownMinutes = 10,
            failoverChain = listOf(
                FailoverChainEntry("groq", "llama-3.3-70b-versatile", true),
                FailoverChainEntry("openrouter", "openrouter/free", true),
                FailoverChainEntry("deepseek", "deepseek-chat", true),
                FailoverChainEntry("openai", "gpt-4.1-mini", true),
            ),
            fastTarget = TaskRouteTarget("groq", "llama-3.1-8b-instant"),
        )

        val plan = ProviderRouter.buildAttemptPlan(cfg, "gemini", "gemini-2.5-flash", RoutingTaskType.FAST, now)
        assertEquals("groq" to "llama-3.1-8b-instant", plan.first())
        // Task target + primary + max 3 failover hops = 5 max
        assertTrue(plan.size <= 5)

        val lockedPlan = ProviderRouter.buildAttemptPlan(cfg.copy(manualLock = true), "gemini", "gemini-2.5-flash", RoutingTaskType.FAST, now)
        assertEquals(listOf("gemini" to "gemini-2.5-flash"), lockedPlan)

        ProviderRouter.recordCooldown("groq", "llama-3.3-70b-versatile", "429", 10, now)
        assertTrue(ProviderRouter.isOnCooldown("groq", "llama-3.3-70b-versatile", now + 1000L))
        assertFalse(ProviderRouter.isOnCooldown("groq", "llama-3.3-70b-versatile", now + 11 * 60_000L))

        assertTrue(ProviderRouter.isRecoverableError(429).first)
        assertTrue(ProviderRouter.isRecoverableError(402).first)
        assertTrue(ProviderRouter.isRecoverableError(503).first)
        assertFalse(ProviderRouter.isRecoverableError(401).first)

        assertEquals(
            RoutingTaskType.FAST,
            ProviderRouter.detectTaskType(listOf(ChatTurn("user", "Bonjour !"))),
        )
        assertEquals(
            RoutingTaskType.DEEP,
            ProviderRouter.detectTaskType(listOf(ChatTurn("user", "Compare tout")), isDeepSearch = true),
        )
        ProviderRouter.clearAllCooldowns()
    }

    @Test
    fun vaultV2RecoveryKeyFormatNormalizationAndMasking() {
        val key = VaultV2Crypto.generateRecoveryKey()
        assertTrue("Key must start with YF-, got $key", key.startsWith("YF-"))
        assertEquals(22, key.length) // YF-XXXX-XXXX-XXXX-XXXX

        val normalized = VaultV2Crypto.normalizeRecoveryKey(key.lowercase().replace("-", " "))
        assertEquals(key, normalized)
        assertNull(VaultV2Crypto.normalizeRecoveryKey("YF-INVALID-KEY"))

        val masked = VaultV2Crypto.maskRecoveryKey(key)
        assertTrue(masked.startsWith("YF-••••-••••-••••-"))
        assertTrue(masked.endsWith(key.takeLast(4)))
    }

    @Test
    fun all16LanguagesPresentWithArabicRtlAnd5TextSizes() {
        assertEquals(16, AppLocalization.LANGUAGES.size)
        assertTrue(AppLocalization.isRtl("ar"))
        assertFalse(AppLocalization.isRtl("fr"))
        assertFalse(AppLocalization.isRtl("en"))
        assertTrue(AppLocalization.strings("ar").isRtl)

        assertEquals(listOf(13f, 14.5f, 16f, 17.5f, 19f), AppSettings.TEXT_SIZE_OPTIONS)
        assertEquals(setOf("duckduckgo", "wikipedia", "github", "arxiv"), AppSettings.DEFAULT_YSEARCH_SOURCES)
    }

    @Test
    fun googleAuthClientValidatesWebClientIdAndDecodesClaims() {
        assertTrue(GoogleAuthClient.isValidWebClientId("1234567890-abc.apps.googleusercontent.com"))
        assertFalse(GoogleAuthClient.isValidWebClientId(""))
        assertFalse(GoogleAuthClient.isValidWebClientId("https://example.com"))
        assertFalse(GoogleAuthClient.isValidWebClientId("invalid client id.apps.googleusercontent.com"))

        // Synthetic unsigned JWT payload: {"sub":"u1","name":"Yassine","email":"y@example.com"}
        val payload = java.util.Base64.getUrlEncoder().withoutPadding()
            .encodeToString("""{"sub":"u1","name":"Yassine","email":"y@example.com"}""".toByteArray())
        val claims = GoogleAuthClient.decodeIdTokenClaims("eyJhbGciOiJub25lIn0.$payload.sig")
        assertEquals("u1", claims["sub"])
        assertEquals("Yassine", claims["name"])
        assertEquals("y@example.com", claims["email"])
    }

    @Test
    fun agentIaToggleIsIndependentOfSearchMode() {
        val combined = AppSettings(searchMode = SearchMode.DEEP, agentEnabled = true)
        assertEquals(SearchMode.DEEP, combined.searchMode)
        assertTrue(combined.agentEnabled)

        val searchOnly = AppSettings(searchMode = SearchMode.WEB, agentEnabled = false)
        assertEquals(SearchMode.WEB, searchOnly.searchMode)
        assertFalse(searchOnly.agentEnabled)
    }
}
