package app.yfactory.nativeapp

import androidx.activity.BackEventCompat
import app.yfactory.nativeapp.data.agent.AgentOrchestrator
import app.yfactory.nativeapp.data.local.AppLocalization
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.theme.GoldBadgeBg
import app.yfactory.nativeapp.theme.GoldDeep
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.ui.components.PredictiveBackMath
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FinalPolishParityTest {

    @Test
    fun warmObsidianAndRichAmberGoldPaletteMatchesExactSpec() {
        assertEquals(0xFF0E0E11.toInt(), ObsidianBg.value.shr(32).toInt())
        assertEquals(0xFF16161A.toInt(), ObsidianCard.value.shr(32).toInt())
        assertEquals(0xFF1B1A1E.toInt(), ObsidianRaised.value.shr(32).toInt())
        assertEquals(0xFF26252B.toInt(), ObsidianBorder.value.shr(32).toInt())
        assertEquals(0xFFE5A93B.toInt(), GoldPrimary.value.shr(32).toInt())
        assertEquals(0xFFD99B26.toInt(), GoldDeep.value.shr(32).toInt())
        assertEquals(0xFF241F14.toInt(), GoldBadgeBg.value.shr(32).toInt())
    }

    @Test
    fun freshLaunchTriggersAuthGateByDefault() {
        val fresh = AppSettings()
        assertEquals("local", fresh.authMode)
        assertFalse(fresh.hasCompletedAuthGate)
        assertFalse(fresh.isGoogleSignedIn)
        assertTrue(fresh.requiresAuthGate)

        // Legacy persisted local bypass flag must NOT bypass the Google auth gate
        val legacyLocalBypass = AppSettings(authMode = "local", hasCompletedAuthGate = true)
        assertFalse(legacyLocalBypass.isGoogleSignedIn)
        assertTrue(legacyLocalBypass.requiresAuthGate)

        // Only Google sign-in unlocks the main tabs (matching React ProtectedHome)
        val googleSignedIn = AppSettings(authMode = "google", hasCompletedAuthGate = true)
        assertTrue(googleSignedIn.isGoogleSignedIn)
        assertFalse(googleSignedIn.requiresAuthGate)
    }

    @Test
    fun agentCapabilityPermissionsEnforceImageStoriesVideoAndSearchGranularly() {
        val restricted = AppSettings(
            agentEnabled = true,
            searchMode = SearchMode.DEEP,
            agentFullAccess = false,
            agentAllowImage = true,
            agentConnectStories = false,
            agentAllowVideo = true,
            agentAllowSearch = false,
            agentAllowYApps = false,
            agentAllowYNotes = false,
            agentAllowConnectors = false,
        )

        // Agent IA + Deep remain independent
        assertTrue(restricted.agentEnabled)
        assertEquals(SearchMode.DEEP, restricted.searchMode)

        // Granular permission enforcement
        assertTrue(AgentOrchestrator.isToolPermitted("generate_image", restricted))
        assertTrue(AgentOrchestrator.isToolPermitted("edit_image", restricted))
        assertFalse(AgentOrchestrator.isToolPermitted("create_story", restricted))
        assertFalse(AgentOrchestrator.isToolPermitted("read_stories", restricted))
        assertTrue(AgentOrchestrator.isToolPermitted("create_ymotion_storyboard", restricted))
        assertTrue(AgentOrchestrator.isToolPermitted("launch_higgsfield_video", restricted))
        assertFalse(AgentOrchestrator.isToolPermitted("web_search", restricted))
        assertFalse(AgentOrchestrator.isToolPermitted("create_yapp", restricted))
        assertFalse(AgentOrchestrator.isToolPermitted("save_note", restricted))
        assertFalse(AgentOrchestrator.isToolPermitted("save_memory", restricted))

        // Master agentFullAccess enables all domains
        val full = restricted.copy(agentFullAccess = true)
        assertTrue(AgentOrchestrator.isToolPermitted("create_story", full))
        assertTrue(AgentOrchestrator.isToolPermitted("web_search", full))
        assertTrue(AgentOrchestrator.isToolPermitted("create_yapp", full))
        assertTrue(AgentOrchestrator.isToolPermitted("save_note", full))
    }

    @Test
    fun predictiveBackMathProducesSmoothClaudeStyleScaleAndCornerRadius() {
        val rest = PredictiveBackMath.compute(0f, BackEventCompat.EDGE_LEFT)
        assertEquals(1f, rest.scale, 0.0001f)
        assertEquals(0f, rest.cornerRadiusDp, 0.0001f)
        assertEquals(0f, rest.translationXFactor, 0.0001f)

        val midLeft = PredictiveBackMath.compute(0.5f, BackEventCompat.EDGE_LEFT)
        assertTrue(midLeft.scale in 0.90f..0.99f)
        assertTrue(midLeft.cornerRadiusDp > 10f)
        assertTrue(midLeft.translationXFactor > 0f)

        val midRight = PredictiveBackMath.compute(0.5f, BackEventCompat.EDGE_RIGHT)
        assertTrue(midRight.translationXFactor < 0f)

        val committed = PredictiveBackMath.compute(1f, BackEventCompat.EDGE_LEFT)
        assertEquals(0.90f, committed.scale, 0.001f)
        assertEquals(28f, committed.cornerRadiusDp, 0.001f)
    }

    @Test
    fun localizationRenamesDrawerToClesApiAndProvidesLoginStringsAcrossLanguages() {
        val fr = AppLocalization.strings("fr")
        assertEquals("Clés API", fr.providerCenter)
        assertEquals("Continuer avec Google", fr.continueWithGoogle)
        assertEquals("Bienvenue sur YFactory", fr.loginWelcome)
        assertFalse(fr.isRtl)

        val ar = AppLocalization.strings("ar")
        assertEquals("مفاتيح API", ar.providerCenter)
        assertEquals("المتابعة باستخدام Google", ar.continueWithGoogle)
        assertTrue(ar.isRtl)

        val en = AppLocalization.strings("en")
        assertEquals("API Keys", en.providerCenter)
        assertEquals("Continue with Google", en.continueWithGoogle)
        assertFalse(en.isRtl)

        val de = AppLocalization.strings("de")
        assertEquals("API-Schlüssel", de.providerCenter)
        assertEquals("Mit Google fortfahren", de.continueWithGoogle)
    }
}
