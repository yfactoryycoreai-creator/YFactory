package app.yfactory.nativeapp

import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.model.StoryLanguage
import app.yfactory.nativeapp.ui.tools.YAppMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Batch3ParityTest {

    @Test
    fun providerCatalogHasFullNonVideoParityAndLegacyAliases() {
        assertTrue("Expected at least 30 providers, found ${AiProvider.entries.size}", AiProvider.entries.size >= 30)

        // Ensure zero video-only providers leaked in
        val forbidden = setOf("runway", "luma-ai", "pika", "kuaishou", "hailuo", "higgsfield", "heygen", "d-id")
        AiProvider.entries.forEach { provider ->
            assertFalse("Forbidden video provider found: ${provider.id}", provider.id in forbidden)
        }

        // Legacy ID aliases from Batch 1/2 and web catalog resolve cleanly
        assertEquals(AiProvider.MISTRAL, AiProvider.fromId("mistral"))
        assertEquals(AiProvider.MISTRAL, AiProvider.fromId("mistral-ai"))
        assertEquals(AiProvider.TOGETHER, AiProvider.fromId("together"))
        assertEquals(AiProvider.TOGETHER, AiProvider.fromId("together-ai"))
        assertEquals(AiProvider.FIREWORKS, AiProvider.fromId("fireworks"))
        assertEquals(AiProvider.FIREWORKS, AiProvider.fromId("fireworks-ai"))

        // Chat providers exclude image-only providers
        assertFalse(AiProvider.BLACK_FOREST_LABS in AiProvider.chatProviders)
        assertFalse(AiProvider.STABILITY_AI in AiProvider.chatProviders)
        assertTrue(AiProvider.GEMINI in AiProvider.imageProviders)
        assertTrue(AiProvider.OPENAI in AiProvider.imageProviders)
        assertTrue(AiProvider.OPENROUTER in AiProvider.imageProviders)
        assertTrue(AiProvider.CLOUDFLARE in AiProvider.imageProviders)
    }

    @Test
    fun storyLanguageAndYAppModeResolveProperly() {
        assertTrue(StoryLanguage.fromId("ar").isRtl)
        assertFalse(StoryLanguage.fromId("fr").isRtl)
        assertFalse(StoryLanguage.fromId("en").isRtl)

        assertEquals(YAppMode.APP, YAppMode.fromId("app"))
        assertEquals(YAppMode.AD, YAppMode.fromId("ad"))
        assertEquals(YAppMode.MOTION, YAppMode.fromId("motion"))
        assertEquals(YAppMode.APP, YAppMode.fromId("unknown"))
    }
}
