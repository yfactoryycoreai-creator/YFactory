package app.yfactory.nativeapp.ui.chat

/**
 * Pure-Kotlin Markdown block parser built for zero-flicker streaming rendering.
 * - Handles headings (#..###), fenced code blocks (even unclosed mid-stream),
 *   bullet & numbered lists, blockquotes, horizontal rules, and GFM tables.
 * - Strictly treats currency strings like "$25", "$30–$35", "$100" as plain text
 *   (no LaTeX math mangling).
 * - Provides fast per-block RTL detection for Arabic/Hebrew mixed with French/English.
 */
@androidx.compose.runtime.Immutable
sealed interface MarkdownBlock {
    @androidx.compose.runtime.Immutable
    data class Heading(val level: Int, val text: String) : MarkdownBlock
    @androidx.compose.runtime.Immutable
    data class Paragraph(val text: String) : MarkdownBlock
    @androidx.compose.runtime.Immutable
    data class CodeBlock(val language: String, val code: String, val isClosed: Boolean) : MarkdownBlock
    @androidx.compose.runtime.Immutable
    data class BulletItem(val text: String, val indent: Int = 0) : MarkdownBlock
    @androidx.compose.runtime.Immutable
    data class NumberedItem(val number: String, val text: String) : MarkdownBlock
    @androidx.compose.runtime.Immutable
    data class BlockQuote(val text: String) : MarkdownBlock
    @androidx.compose.runtime.Immutable
    data class Table(val headers: List<String>, val rows: List<List<String>>) : MarkdownBlock
    @androidx.compose.runtime.Immutable
    data object HorizontalRule : MarkdownBlock
}

@androidx.compose.runtime.Immutable
sealed interface InlineSpan {
    @androidx.compose.runtime.Immutable
    data class Plain(val text: String) : InlineSpan
    @androidx.compose.runtime.Immutable
    data class Bold(val text: String) : InlineSpan
    @androidx.compose.runtime.Immutable
    data class Italic(val text: String) : InlineSpan
    @androidx.compose.runtime.Immutable
    data class BoldItalic(val text: String) : InlineSpan
    @androidx.compose.runtime.Immutable
    data class Code(val text: String) : InlineSpan
    @androidx.compose.runtime.Immutable
    data class Strike(val text: String) : InlineSpan
    @androidx.compose.runtime.Immutable
    data class Link(val label: String, val url: String) : InlineSpan
}

object MarkdownParser {

    private val headingRegex = Regex("^(#{1,4})\\s+(.*)$")
    private val bulletRegex = Regex("^(\\s*)[-*+•]\\s+(.*)$")
    private val numberedRegex = Regex("^\\s*(\\d+)[.)]\\s+(.*)$")
    private val hrRegex = Regex("^\\s*([-*_])(\\s*\\1){2,}\\s*$")
    private val tableDividerRegex = Regex("^\\s*\\|?(\\s*:?-+:?\\s*\\|)+\\s*:?-+:?\\s*\\|?\\s*$")

    /** Returns true if the first strong directional character in [text] is RTL (Arabic, Hebrew, etc.). */
    fun isRtlText(text: String): Boolean {
        for (ch in text) {
            val type = Character.getDirectionality(ch)
            if (type == Character.DIRECTIONALITY_RIGHT_TO_LEFT ||
                type == Character.DIRECTIONALITY_RIGHT_TO_LEFT_ARABIC
            ) {
                return true
            }
            if (type == Character.DIRECTIONALITY_LEFT_TO_RIGHT) {
                return false
            }
        }
        return false
    }

    fun parseBlocks(raw: String): List<MarkdownBlock> {
        if (raw.isEmpty()) return emptyList()
        val normalized = raw.replace("\r\n", "\n")
        val lines = normalized.split('\n')
        val blocks = mutableListOf<MarkdownBlock>()
        val paragraphBuf = mutableListOf<String>()

        fun flushParagraph() {
            if (paragraphBuf.isNotEmpty()) {
                val joined = paragraphBuf.joinToString("\n").trimEnd()
                if (joined.isNotBlank()) {
                    blocks.add(MarkdownBlock.Paragraph(joined))
                }
                paragraphBuf.clear()
            }
        }

        var i = 0
        while (i < lines.size) {
            val line = lines[i]
            val trimmed = line.trim()

            // Fenced code block (```lang ... ```), handles unclosed blocks cleanly while streaming
            if (trimmed.startsWith("```")) {
                flushParagraph()
                val lang = trimmed.removePrefix("```").trim()
                val codeLines = mutableListOf<String>()
                var closed = false
                i++
                while (i < lines.size) {
                    if (lines[i].trim().startsWith("```")) {
                        closed = true
                        i++
                        break
                    }
                    codeLines.add(lines[i])
                    i++
                }
                blocks.add(MarkdownBlock.CodeBlock(lang, codeLines.joinToString("\n"), closed))
                continue
            }

            if (trimmed.isEmpty()) {
                flushParagraph()
                i++
                continue
            }

            // Horizontal rule
            if (hrRegex.matches(trimmed)) {
                flushParagraph()
                blocks.add(MarkdownBlock.HorizontalRule)
                i++
                continue
            }

            // GFM Table detection: header line with | followed by divider line
            if (trimmed.contains('|') && i + 1 < lines.size && tableDividerRegex.matches(lines[i + 1].trim())) {
                flushParagraph()
                val headers = splitTableRow(trimmed)
                i += 2
                val rows = mutableListOf<List<String>>()
                while (i < lines.size) {
                    val rowTrim = lines[i].trim()
                    if (rowTrim.isEmpty() || !rowTrim.contains('|')) break
                    rows.add(splitTableRow(rowTrim, headers.size))
                    i++
                }
                blocks.add(MarkdownBlock.Table(headers, rows))
                continue
            }

            // Heading
            val headingMatch = headingRegex.matchEntire(trimmed)
            if (headingMatch != null) {
                flushParagraph()
                blocks.add(
                    MarkdownBlock.Heading(
                        headingMatch.groupValues[1].length,
                        headingMatch.groupValues[2].trim(),
                    ),
                )
                i++
                continue
            }

            // Blockquote
            if (trimmed.startsWith(">")) {
                flushParagraph()
                val quoteLines = mutableListOf<String>()
                while (i < lines.size && lines[i].trim().startsWith(">")) {
                    quoteLines.add(lines[i].trim().removePrefix(">").removePrefix(" "))
                    i++
                }
                blocks.add(MarkdownBlock.BlockQuote(quoteLines.joinToString("\n")))
                continue
            }

            // Bullet list item
            val bulletMatch = bulletRegex.matchEntire(line)
            if (bulletMatch != null) {
                flushParagraph()
                val indentLevel = (bulletMatch.groupValues[1].length / 2).coerceAtMost(3)
                blocks.add(MarkdownBlock.BulletItem(bulletMatch.groupValues[2], indentLevel))
                i++
                continue
            }

            // Numbered list item
            val numberedMatch = numberedRegex.matchEntire(line)
            if (numberedMatch != null) {
                flushParagraph()
                blocks.add(
                    MarkdownBlock.NumberedItem(
                        numberedMatch.groupValues[1],
                        numberedMatch.groupValues[2],
                    ),
                )
                i++
                continue
            }

            paragraphBuf.add(line)
            i++
        }

        flushParagraph()
        return blocks
    }

    private fun splitTableRow(line: String, targetSize: Int = -1): List<String> {
        val cleaned = line.trim().removePrefix("|").removeSuffix("|")
        val cells = cleaned.split('|').map { it.trim() }
        if (targetSize <= 0) return cells
        return if (cells.size >= targetSize) cells.take(targetSize)
        else cells + List(targetSize - cells.size) { "" }
    }

    /**
     * Parses inline Markdown spans (code, bold+italic, bold, italic, strike, link).
     * Never interprets `$` currency symbols (e.g. "$25", "$30–$35") as LaTeX math.
     */
    fun parseInline(text: String): List<InlineSpan> {
        if (text.isEmpty()) return emptyList()
        val spans = mutableListOf<InlineSpan>()
        val plain = StringBuilder()
        var i = 0
        val n = text.length

        fun flushPlain() {
            if (plain.isNotEmpty()) {
                spans.add(InlineSpan.Plain(plain.toString()))
                plain.clear()
            }
        }

        while (i < n) {
            val ch = text[i]

            // Inline code `...`
            if (ch == '`') {
                val end = text.indexOf('`', i + 1)
                if (end > i + 1) {
                    flushPlain()
                    spans.add(InlineSpan.Code(text.substring(i + 1, end)))
                    i = end + 1
                    continue
                }
            }

            // Bold+Italic ***...***
            if (ch == '*' && text.startsWith("***", i)) {
                val end = text.indexOf("***", i + 3)
                if (end > i + 3) {
                    flushPlain()
                    spans.add(InlineSpan.BoldItalic(text.substring(i + 3, end)))
                    i = end + 3
                    continue
                }
            }

            // Bold **...** or __...__
            if ((ch == '*' && text.startsWith("**", i)) || (ch == '_' && text.startsWith("__", i))) {
                val marker = text.substring(i, i + 2)
                val end = text.indexOf(marker, i + 2)
                if (end > i + 2) {
                    flushPlain()
                    spans.add(InlineSpan.Bold(text.substring(i + 2, end)))
                    i = end + 2
                    continue
                }
            }

            // Strikethrough ~~...~~
            if (ch == '~' && text.startsWith("~~", i)) {
                val end = text.indexOf("~~", i + 2)
                if (end > i + 2) {
                    flushPlain()
                    spans.add(InlineSpan.Strike(text.substring(i + 2, end)))
                    i = end + 2
                    continue
                }
            }

            // Italic *...* (only if not followed by space so math/bullets stay intact)
            if (ch == '*' && i + 1 < n && !text[i + 1].isWhitespace()) {
                val end = findClosingSingleStar(text, i + 1)
                if (end > i + 1) {
                    flushPlain()
                    spans.add(InlineSpan.Italic(text.substring(i + 1, end)))
                    i = end + 1
                    continue
                }
            }

            // Link [label](https://...)
            if (ch == '[') {
                val closeBracket = text.indexOf(']', i + 1)
                if (closeBracket > i + 1 && closeBracket + 1 < n && text[closeBracket + 1] == '(') {
                    val closeParen = text.indexOf(')', closeBracket + 2)
                    if (closeParen > closeBracket + 2) {
                        val label = text.substring(i + 1, closeBracket)
                        val url = text.substring(closeBracket + 2, closeParen).trim()
                        if (url.startsWith("https://") || url.startsWith("http://")) {
                            flushPlain()
                            spans.add(InlineSpan.Link(label, url))
                            i = closeParen + 1
                            continue
                        }
                    }
                }
            }

            // Note: '$' is intentionally appended verbatim so "$25" and "$30–$35" never break.
            plain.append(ch)
            i++
        }

        flushPlain()
        return spans
    }

    private fun findClosingSingleStar(text: String, start: Int): Int {
        var idx = start
        while (idx < text.length) {
            if (text[idx] == '*' && !text[idx - 1].isWhitespace()) {
                val nextIsStar = idx + 1 < text.length && text[idx + 1] == '*'
                if (!nextIsStar) return idx
            }
            if (text[idx] == '\n') return -1
            idx++
        }
        return -1
    }
}
