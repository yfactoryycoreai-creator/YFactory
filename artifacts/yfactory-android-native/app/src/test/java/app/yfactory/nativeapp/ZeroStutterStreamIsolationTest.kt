package app.yfactory.nativeapp

import app.yfactory.nativeapp.data.ymotion.YMotionVideoStorage
import app.yfactory.nativeapp.ui.chat.ActiveStreamSession
import app.yfactory.nativeapp.ui.chat.ActiveStreamUiState
import app.yfactory.nativeapp.ui.chat.FinalizedStreamPayload
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ZeroStutterStreamIsolationTest {

    @Test
    fun activeStreamingUpdatesInMemoryStateFlowWithoutRoomWritesAndPersistsExactlyOnce() = runTest {
        var fakeClockMs = 1_000L
        val uiEmissions = mutableListOf<ActiveStreamUiState>()
        val dbWrites = mutableListOf<FinalizedStreamPayload>()

        val session = ActiveStreamSession(
            messageId = "msg_stream_1",
            conversationId = "conv_1",
            initialProviderId = "openai",
            initialModelId = "gpt-4o",
            searchMode = null,
            isCodeVideo = false,
            throttleMs = 50L,
            nowMs = { fakeClockMs },
            onEmitUi = { state -> uiEmissions.add(state) },
            onPersistOnce = { payload -> dbWrites.add(payload) },
        )

        session.emitInitial(searching = false)

        // Simulate 40 rapid thinking + content chunks spaced 10ms apart (400ms total)
        for (i in 1..10) {
            fakeClockMs += 10L
            session.onThinkingDelta("Analyzing step $i. ")
        }
        for (i in 1..30) {
            fakeClockMs += 10L
            session.onContentDelta("token$i ")
        }

        // CRITICAL: Zero Room DB writes during active streaming!
        assertEquals("Room DB must receive ZERO writes during active streaming", 0, dbWrites.size)
        // Throttled at 50ms: far fewer UI emissions than 40 raw chunks
        assertTrue(
            "UI emissions (${uiEmissions.size}) should be throttled well below raw chunk count (40)",
            uiEmissions.size in 2..12,
        )

        // Flush final frame & persist ONCE upon completion
        session.flushUi(force = true)
        val firstPersist = session.finalizeAndPersistOnce(
            finalContent = session.rawText(),
            isError = false,
        )
        // Guard against duplicate writes (e.g. cancellation race)
        val duplicatePersist = session.finalizeAndPersistOnce(
            finalContent = session.rawText(),
            isError = false,
        )

        assertTrue(firstPersist)
        assertFalse(duplicatePersist)
        assertEquals("Room DB must receive EXACTLY ONE write upon completion", 1, dbWrites.size)
        assertTrue(dbWrites.first().content.contains("token30"))
        assertTrue(dbWrites.first().timelineSteps.isNotEmpty())
    }

    @Test
    fun chatScreenIsolatesActiveStreamAndRemovesAnimateContentSize() {
        val chatScreenFile = listOf(
            File("src/main/java/app/yfactory/nativeapp/ui/chat/ChatScreen.kt"),
            File("app/src/main/java/app/yfactory/nativeapp/ui/chat/ChatScreen.kt"),
        ).firstOrNull { it.exists() } ?: error("ChatScreen.kt not found")

        val source = chatScreenFile.readText()
        assertFalse("ChatScreen must NOT use animateContentSize inside LazyColumn", source.contains("animateContentSize"))
        assertTrue("ChatScreen must isolate active streaming in item(key = \"active_stream\")", source.contains("key = \"active_stream\""))
        assertEquals("ymotion_videos", YMotionVideoStorage.DIR_NAME)
    }
}
