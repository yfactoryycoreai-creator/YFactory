package app.yfactory.nativeapp

import app.yfactory.nativeapp.data.agent.AgentOrchestrator
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.MessageEntity
import app.yfactory.nativeapp.data.local.YFactoryDatabase
import app.yfactory.nativeapp.data.model.ChatModelFilter
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.remote.NormalizedStreamEvent
import app.yfactory.nativeapp.data.remote.ThinkTagStreamParser
import app.yfactory.nativeapp.data.remote.TimelineAccumulator
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class Batch1BehaviorsTest {

    @Test
    fun test1_timelineNormalizerDeduplicationAndStrictTruthHiding() {
        // Strict Truth Rule: plain chat with 0 thinking & 0 tools hides Summary row completely
        val plain = TimelineAccumulator()
        plain.ingest(NormalizedStreamEvent.AnswerDelta("Bonjour !"))
        plain.finalizeAll()
        assertTrue(plain.snapshot().isEmpty())
        assertFalse(TimelineAccumulator.shouldShowSummaryRow(plain.snapshot()))

        // Split-chunk <think>...</think> parser + consecutive deduplication + ToolStart/ToolEnd
        val parser = ThinkTagStreamParser()
        val chunks = listOf(
            "<thi",
            "nk>Evaluating the request carefully.\n",
            "Evaluating the request carefully.\n", // exact duplicate
            "Searching live web documentation.\n",
            "</th",
            "ink>Final verified answer.",
        )
        val events = mutableListOf<NormalizedStreamEvent>()
        chunks.forEach { events.addAll(parser.push(it)) }
        events.addAll(parser.flush())

        val acc = TimelineAccumulator()
        events.forEach { acc.ingest(it) }
        acc.ingest(
            NormalizedStreamEvent.ToolStart(
                id = "search_1",
                toolName = "web_search",
                title = "Searching live docs",
                category = "search",
                inputSummary = "query=compose 120hz",
            ),
        )
        acc.ingest(
            NormalizedStreamEvent.ToolEnd(
                id = "search_1",
                toolName = "web_search",
                title = "Searched live docs",
                category = "search",
                outputSummary = "5 sources retrieved",
                isError = false,
            ),
        )
        acc.finalizeAll()

        val steps = acc.snapshot()
        assertTrue(TimelineAccumulator.shouldShowSummaryRow(steps))
        val thinkSteps = steps.filter { it.isThinking }
        assertEquals(2, thinkSteps.size)
        assertEquals("Evaluating the request carefully.", thinkSteps[0].title)
        assertEquals("Searching live web documentation.", thinkSteps[1].title)

        val searchStep = steps.firstOrNull { it.id == "search_1" }
        assertNotNull(searchStep)
        assertEquals("search", searchStep?.kind)
        assertEquals("done", searchStep?.status)
        assertEquals("5 sources retrieved", searchStep?.outputSummary)

        val answer = events.filterIsInstance<NormalizedStreamEvent.AnswerDelta>().joinToString("") { it.text }
        assertEquals("Final verified answer.", answer)
        assertFalse(answer.contains("<think>"))
        assertFalse(answer.contains("</think>"))
    }

    @Test
    fun test2_realAgentToolExecutionLoopEmitsTimelineEvents() = runBlocking {
        val settings = AppSettings(
            agentEnabled = true,
            agentFullAccess = true,
            languageCode = "fr",
        )
        val prompt = AgentOrchestrator.buildMobileAgentSystemPrompt("fr")
        assertTrue(prompt.contains("create_or_update_yapp"))
        assertTrue(prompt.contains("create_motion_project"))
        assertTrue(prompt.contains("C:\\Windows") || prompt.contains("motion_ad.py"))

        val plannedTools = listOf(
            Triple("web_search", buildJsonObject { put("query", "AI news") }, "Web search"),
            Triple("create_or_update_yapp", buildJsonObject { put("title", "Timer App") }, "Create YApp"),
            Triple("create_motion_project", buildJsonObject { put("title", "Promo Ad") }, "Create YMotion project"),
            Triple("manage_ynotes", buildJsonObject { put("action", "create"); put("title", "Note") }, "Save YNote"),
        )
        val executed = mutableListOf<String>()
        val emittedEvents = mutableListOf<NormalizedStreamEvent>()

        val logs = AgentOrchestrator.runPluggableToolLoop(
            settings = settings,
            decideNext = { step, _ -> plannedTools.getOrNull(step - 1) },
            executor = { toolName, _ ->
                executed.add(toolName)
                "Executed $toolName successfully" to false
            },
            onTimelineEvent = { ev -> emittedEvents.add(ev) },
        )

        assertEquals(4, logs.size)
        assertEquals(
            listOf("web_search", "create_or_update_yapp", "create_motion_project", "manage_ynotes"),
            executed,
        )
        assertEquals(4, emittedEvents.count { it is NormalizedStreamEvent.ToolStart })
        assertEquals(4, emittedEvents.count { it is NormalizedStreamEvent.ToolEnd })
        assertTrue(logs.all { it.status == "done" })
    }

    @Test
    fun test3_modelPickerFilterExcludesTtsAndDeduplicates() {
        val raw = listOf(
            "gemini-4-helium",
            "models/gemini-4-helium",
            "GEMINI-4-HELIUM",
            "gemini-3.8-flash-lite-tts",
            "gpt-4o-mini-tts",
            "gpt-4o-transcribe",
            "whisper-large-v3",
            "text-embedding-3-small",
            "imagen-3.0-generate-002",
            "claude-sonnet-4-5",
            "deepseek-r1",
        )

        assertFalse(ChatModelFilter.isChatCompatible("gemini-3.8-flash-lite-tts"))
        assertFalse(ChatModelFilter.isChatCompatible("gpt-4o-transcribe"))
        assertFalse(ChatModelFilter.isChatCompatible("text-embedding-3-small"))
        assertTrue(ChatModelFilter.isChatCompatible("gemini-4-helium"))

        val filtered = ChatModelFilter.filterAndDeduplicate(raw)
        assertEquals(
            listOf("gemini-4-helium", "claude-sonnet-4-5", "deepseek-r1"),
            filtered,
        )

        val caps = ChatModelFilter.inferCapabilities("deepseek-r1")
        assertTrue(caps.contains("Reasoning"))
        assertTrue(caps.contains("Chat"))
    }

    @Test
    fun test4_mainScreenCleanupRemovesVideoChipsFromAndroidChatScreen() {
        val candidates = listOf(
            File("src/main/java/app/yfactory/nativeapp/ui/chat/ChatScreen.kt"),
            File("app/src/main/java/app/yfactory/nativeapp/ui/chat/ChatScreen.kt"),
        )
        val chatScreenFile = candidates.firstOrNull { it.exists() }
        assertNotNull("ChatScreen.kt should exist in project tree", chatScreenFile)
        val content = chatScreenFile!!.readText()

        assertFalse(
            "Main chat composer must not contain Montage vidéo chip",
            content.contains("\"Montage vidéo\""),
        )
        assertFalse(
            "Main chat composer must not contain Vidéo par code chip",
            content.contains("\"Vidéo par code\""),
        )
        assertTrue(
            "Home screen must retain YMotion quick-launch pill",
            content.contains("label = \"YMotion\""),
        )
    }

    @Test
    fun test5_settingsStateAndDbMigrationTimelinePersistence() {
        // Verify non-destructive Room migration v6 -> v7 exists (preserves chats, stories, notes, encrypted keys)
        assertEquals(6, YFactoryDatabase.MIGRATION_6_7.startVersion)
        assertEquals(7, YFactoryDatabase.MIGRATION_6_7.endVersion)

        // Verify AppSettings holds durable language, selected model, composer toggles, and last active conversation
        val persisted = AppSettings(
            languageCode = "ar",
            activeProviderId = "google",
            activeModelId = "gemini-2.5-flash",
            searchMode = SearchMode.DEEP,
            agentEnabled = true,
            composerImageMode = true,
            composerStoriesMode = false,
            composerConnectorsMode = true,
            lastActiveConversationId = "conv_42",
            lastScrollIndex = 12,
            lastScrollOffset = 48,
        )
        assertEquals("ar", persisted.languageCode)
        assertEquals("google", persisted.activeProviderId)
        assertEquals("gemini-2.5-flash", persisted.activeModelId)
        assertEquals(SearchMode.DEEP, persisted.searchMode)
        assertTrue(persisted.agentEnabled)
        assertTrue(persisted.composerImageMode)
        assertTrue(persisted.composerConnectorsMode)
        assertEquals("conv_42", persisted.lastActiveConversationId)

        // Verify timelineStepsJson round-trip on MessageEntity
        val acc = TimelineAccumulator()
        acc.ingest(NormalizedStreamEvent.ThinkingDelta("Planning the architecture."))
        acc.ingest(
            NormalizedStreamEvent.ToolStart(
                id = "yapp_1",
                toolName = "create_or_update_yapp",
                title = "Creating Calculator YApp",
                category = "file",
                inputSummary = "title=Calculator",
            ),
        )
        acc.ingest(
            NormalizedStreamEvent.ToolEnd(
                id = "yapp_1",
                toolName = "create_or_update_yapp",
                title = "Created Calculator YApp",
                category = "file",
                outputSummary = "Saved index.html",
                isError = false,
            ),
        )
        acc.finalizeAll()

        val encoded = TimelineAccumulator.encodeSteps(acc.snapshot())
        val msg = MessageEntity(
            id = "m_1",
            conversationId = "conv_42",
            role = "assistant",
            content = "Done!",
            timelineStepsJson = encoded,
        )
        val decoded = TimelineAccumulator.decodeSteps(msg.timelineStepsJson)
        assertEquals(2, decoded.size)
        assertEquals("thinking", decoded[0].kind)
        assertEquals("file", decoded[1].kind)
        assertEquals("Saved index.html", decoded[1].outputSummary)
    }
}
