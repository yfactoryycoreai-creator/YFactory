package app.yfactory.nativeapp

import app.yfactory.nativeapp.ui.chat.InlineSpan
import app.yfactory.nativeapp.ui.chat.MarkdownBlock
import app.yfactory.nativeapp.ui.chat.MarkdownParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MarkdownParserTest {

    @Test
    fun preservesCurrencyStringsWithoutLatexMangling() {
        val spans = MarkdownParser.parseInline("Le prix est entre \$30–\$35, ou \$25 en promo.")
        assertEquals(1, spans.size)
        assertEquals(InlineSpan.Plain("Le prix est entre \$30–\$35, ou \$25 en promo."), spans[0])
    }

    @Test
    fun parsesHeadingsCodeListsAndTables() {
        val md = """
            # Titre
            Voici du **gras** et `code`.
            - Item 1
            1. Étape 1
            ```kotlin
            val x = 42
            ```
            | Nom | Prix |
            | --- | --- |
            | Plan | ${'$'}30 |
        """.trimIndent()

        val blocks = MarkdownParser.parseBlocks(md)
        assertTrue(blocks[0] is MarkdownBlock.Heading)
        assertTrue(blocks[1] is MarkdownBlock.Paragraph)
        assertTrue(blocks[2] is MarkdownBlock.BulletItem)
        assertTrue(blocks[3] is MarkdownBlock.NumberedItem)
        val code = blocks[4] as MarkdownBlock.CodeBlock
        assertEquals("kotlin", code.language)
        assertTrue(code.isClosed)
        val table = blocks[5] as MarkdownBlock.Table
        assertEquals(listOf("Nom", "Prix"), table.headers)
        assertEquals(listOf(listOf("Plan", "\$30")), table.rows)
    }

    @Test
    fun handlesUnclosedCodeBlockDuringStreaming() {
        val blocks = MarkdownParser.parseBlocks("```python\nprint('hi')")
        assertEquals(1, blocks.size)
        val code = blocks[0] as MarkdownBlock.CodeBlock
        assertEquals("python", code.language)
        assertFalse(code.isClosed)
        assertEquals("print('hi')", code.code)
    }

    @Test
    fun detectsRtlArabicVsLtrFrench() {
        assertTrue(MarkdownParser.isRtlText("مرحبا بك في YFactory"))
        assertFalse(MarkdownParser.isRtlText("Bonjour depuis YFactory"))
    }
}
