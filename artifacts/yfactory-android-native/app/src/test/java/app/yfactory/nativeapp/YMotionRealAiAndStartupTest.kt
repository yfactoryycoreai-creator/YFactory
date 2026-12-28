package app.yfactory.nativeapp

import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.remote.StreamEvent
import app.yfactory.nativeapp.data.remote.TimelineStep
import app.yfactory.nativeapp.data.ymotion.YMotionAiGenerator
import app.yfactory.nativeapp.data.ymotion.YMotionStreamTransport
import app.yfactory.nativeapp.data.ymotion.YMotionTool
import app.yfactory.nativeapp.data.ymotion.YMotionVideoStorage
import app.yfactory.nativeapp.ui.chat.ChatViewModel
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class YMotionRealAiAndStartupTest {

    @Test
    fun androidColdLaunchAlwaysDefaultsToFreshNewChat() {
        // Even when an old conversation ID was persisted in DataStore, cold launch starts on null (fresh chat)
        assertNull(ChatViewModel.initialColdLaunchConversationId("conv_months_old_42"))
        assertNull(ChatViewModel.initialColdLaunchConversationId(""))
        assertNull(ChatViewModel.initialColdLaunchConversationId(null))
    }

    @Test
    fun multiSelectToolChipsCanCombineMultipleToolsSimultaneously() {
        var selected = setOf(YMotionTool.AUTO)

        selected = YMotionAiGenerator.toggleTool(selected, YMotionTool.THREE_3D)
        assertEquals(setOf(YMotionTool.THREE_3D), selected)

        selected = YMotionAiGenerator.toggleTool(selected, YMotionTool.ANIME_FX)
        selected = YMotionAiGenerator.toggleTool(selected, YMotionTool.AUDIO_SFX)
        assertEquals(
            setOf(YMotionTool.THREE_3D, YMotionTool.ANIME_FX, YMotionTool.AUDIO_SFX),
            selected,
        )

        // Toggling off one specific tool preserves the remaining selected tools
        selected = YMotionAiGenerator.toggleTool(selected, YMotionTool.ANIME_FX)
        assertEquals(setOf(YMotionTool.THREE_3D, YMotionTool.AUDIO_SFX), selected)

        // Toggling Auto resets back to {AUTO}
        assertEquals(setOf(YMotionTool.AUTO), YMotionAiGenerator.toggleTool(selected, YMotionTool.AUTO))

        // Unselecting the last specific tool falls back to {AUTO}
        val single = setOf(YMotionTool.CANVAS_2D)
        assertEquals(setOf(YMotionTool.AUTO), YMotionAiGenerator.toggleTool(single, YMotionTool.CANVAS_2D))
    }

    @Test
    fun ymotionGenerationCallsRealProviderTransportAndExtractsRunnableHtml() = runTest {
        var transportCalled = false
        var capturedSystemPrompt = ""
        var capturedUserPrompt = ""
        val timelineUpdates = mutableListOf<List<TimelineStep>>()

        val fakeRealTransport = YMotionStreamTransport { _, _, history, _, systemPrompt ->
            transportCalled = true
            capturedSystemPrompt = systemPrompt
            capturedUserPrompt = history.lastOrNull()?.content.orEmpty()
            flow {
                emit(StreamEvent.ThinkingDelta("Designing Naruto vs Saitama fight choreography"))
                emit(
                    StreamEvent.Delta(
                        """
                        ```html
                        <!DOCTYPE html>
                        <html>
                        <body style="margin:0;background:#090A0F;">
                          <canvas id="c"></canvas>
                          <script>
                            window.__YMOTION_API__ = { play(){}, pause(){}, restart(){}, seek(t){} };
                          </script>
                        </body>
                        </html>
                        ```
                        """.trimIndent(),
                    ),
                )
                emit(StreamEvent.Completed)
            }
        }

        val result = YMotionAiGenerator.generateMotionHtml(
            prompt = "Naruto vs Saitama anime fight",
            aspectRatio = "9:16",
            tools = setOf(YMotionTool.THREE_3D, YMotionTool.ANIME_FX, YMotionTool.AUDIO_SFX),
            settings = AppSettings(languageCode = "en"),
            provider = AiProvider.GEMINI,
            modelId = "gemini-2.5-flash",
            transport = fakeRealTransport,
            onTimelineUpdate = { steps -> timelineUpdates += steps },
        )

        assertTrue("Must call the real AI provider transport", transportCalled)
        assertTrue(capturedUserPrompt.contains("Naruto vs Saitama anime fight"))
        assertTrue(capturedUserPrompt.contains("9:16"))
        assertTrue(capturedSystemPrompt.contains("Three.js 3D"))
        assertTrue(capturedSystemPrompt.contains("Anime FX"))
        assertTrue(capturedSystemPrompt.contains("Audio SFX"))
        assertTrue(result.html.contains("<!DOCTYPE html>"))
        assertTrue(result.html.contains("__YMOTION_API__"))
        assertTrue("Must stream real timeline steps", timelineUpdates.size >= 2)
        assertTrue(result.steps.any { it.status == "done" })
    }

    @Test(expected = IllegalStateException::class)
    fun extractRunnableMotionHtmlThrowsInsteadOfReturningDummyTemplate() {
        YMotionAiGenerator.extractRunnableMotionHtml("No HTML here, just plain text.")
    }

    @Test
    fun deletingSavedMotionFilePermanentlyRemovesItFromDisk() {
        val tempFile = File.createTempFile("ymotion_delete_test_", ".html")
        tempFile.writeText("<!DOCTYPE html><html><body><canvas></canvas></body></html>")
        assertTrue(tempFile.exists())

        YMotionVideoStorage.deletePermanentFile(tempFile.absolutePath)
        assertFalse("Saved motion file must be permanently deleted from disk", tempFile.exists())
    }
}
