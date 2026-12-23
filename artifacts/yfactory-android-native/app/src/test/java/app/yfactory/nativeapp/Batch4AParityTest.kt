package app.yfactory.nativeapp

import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.mcp.McpCategory
import app.yfactory.nativeapp.data.mcp.McpPresetsCatalog
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.ysearch.TurnSource
import app.yfactory.nativeapp.ui.chat.DocxExporter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Batch4AParityTest {

    @Test
    fun `exactly 8 built-in skills match blueprint without academic or students skills`() {
        val skills = Batch4Repository.BUILTIN_SKILLS
        assertEquals(8, skills.size)
        val names = skills.map { it.name }.toSet()
        assertTrue(names.contains("Polished Arabic & Clarity"))
        assertTrue(names.contains("Executive Concise Output"))
        assertTrue(names.contains("Cinematic Photo Director"))
        assertTrue(names.contains("Commercial Product Studio"))
        assertTrue(names.contains("Principal Tech & Product Advisor"))
        assertTrue(names.contains("Pro Context Translator (AR/EN/FR)"))
        assertTrue(names.contains("Master Storyboard & Consistency"))
        assertTrue(names.contains("Higgsfield Motion Director"))

        assertTrue(skills.none { it.scope.equals("students", ignoreCase = true) })
        assertTrue(skills.none { it.name.contains("Exam", ignoreCase = true) || it.name.contains("Socratic", ignoreCase = true) })
        assertTrue(skills.all { it.isBuiltIn })
    }

    @Test
    fun `mcp catalog covers all 5 functional categories without proprietary cli names`() {
        val categories = McpPresetsCatalog.ALL.map { it.category }.toSet()
        assertTrue(McpCategory.DEV_CLOUD in categories)
        assertTrue(McpCategory.AI_AGENTS in categories)
        assertTrue(McpCategory.PRODUCTIVITY in categories)
        assertTrue(McpCategory.DESIGN_MEDIA in categories)
        assertTrue(McpCategory.WEB_SEARCH in categories)

        val joined = McpPresetsCatalog.ALL.joinToString(" ") { "${it.id} ${it.name} ${it.description}" }.lowercase()
        assertFalse(joined.contains("claude code"))
    }

    @Test
    fun `docx exporter emits valid UTF-8 OOXML with Arabic RTL and sources`() {
        val xml = DocxExporter.buildDocumentXml(
            title = "تقرير تجريبي",
            markdown = "# عنوان\n\nمرحبا بكم في **YFactory**\n\n- عنصر أول\n\n| A | B |\n|---|---|\n| 1 | 2 |",
            sources = listOf(
                TurnSource(
                    id = "s1",
                    index = 1,
                    title = "Official Docs",
                    url = "https://example.com/docs",
                    domain = "example.com",
                    publisherLabel = "Example",
                    isOfficial = true,
                ),
            ),
        )
        assertTrue(xml.startsWith("<?xml version=\"1.0\" encoding=\"UTF-8\""))
        assertTrue(xml.contains("<w:bidi/>"))
        assertTrue(xml.contains("<w:rtl/>"))
        assertTrue(xml.contains("<w:tbl>"))
        assertTrue(xml.contains("Official Docs"))
        assertTrue(xml.contains("YFactory"))
    }

    @Test
    fun `search mode enum persists Agent IA cleanly`() {
        assertEquals(SearchMode.AGENT, SearchMode.fromId("agent"))
        assertEquals("Agent IA", SearchMode.AGENT.label)
        assertEquals(SearchMode.OFF, SearchMode.fromId("unknown"))
    }
}
