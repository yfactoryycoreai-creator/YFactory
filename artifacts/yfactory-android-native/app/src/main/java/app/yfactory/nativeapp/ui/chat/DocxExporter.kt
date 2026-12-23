package app.yfactory.nativeapp.ui.chat

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.ysearch.SafeUrlUtils
import app.yfactory.nativeapp.data.ysearch.TurnSource
import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/**
 * Pure-Kotlin lightweight OOXML (.docx) exporter using ZipOutputStream.
 * ZERO Apache POI dependency. Generates a valid Word document supporting:
 *   - Headings (H1–H4), Paragraphs, Bullets, Numbered lists, Blockquotes, Code blocks, Tables
 *   - Inline Bold, Italic, Code, Strikethrough
 *   - Full UTF-8 Arabic RTL (<w:bidi/> + <w:rtl/> + right alignment) & French LTR
 *   - Appended Sources section when present
 */
object DocxExporter {

    private const val DOCX_MIME =
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    fun shareDocxFile(
        context: Context,
        title: String,
        markdown: String,
        sources: List<TurnSource> = emptyList(),
    ) {
        val safeName = title.lowercase()
            .replace(Regex("[^a-z0-9\\u0600-\\u06FF]+"), "-")
            .trim('-')
            .take(40)
            .ifEmpty { "yfactory-document" }

        runCatching {
            val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
            val file = File(exportDir, "$safeName.docx")
            writeDocx(file, title.ifBlank { "YFactory Document" }, markdown, sources)
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = DOCX_MIME
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, title.ifBlank { "Document YFactory" })
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "Exporter en Word (.docx)"))
        }.onFailure {
            // Fallback: share plain text if Zip export fails on restricted device
            val fallback = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, "$title\n\n$markdown".trim())
            }
            context.startActivity(Intent.createChooser(fallback, "Partager le document"))
        }
    }

    fun writeDocx(
        outputFile: File,
        title: String,
        markdown: String,
        sources: List<TurnSource>,
    ) {
        val documentXml = buildDocumentXml(title, markdown, sources)
        ZipOutputStream(FileOutputStream(outputFile)).use { zip ->
            addEntry(zip, "[Content_Types].xml", CONTENT_TYPES_XML)
            addEntry(zip, "_rels/.rels", ROOT_RELS_XML)
            addEntry(zip, "word/_rels/document.xml.rels", DOC_RELS_XML)
            addEntry(zip, "word/styles.xml", STYLES_XML)
            addEntry(zip, "word/document.xml", documentXml)
        }
    }

    private fun addEntry(zip: ZipOutputStream, path: String, content: String) {
        val entry = ZipEntry(path)
        zip.putNextEntry(entry)
        zip.write(content.toByteArray(Charsets.UTF_8))
        zip.closeEntry()
    }

    private fun escapeXml(raw: String): String = raw
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&apos;")
        .filter { ch ->
            // Strip illegal XML 1.0 control characters
            ch == '\t' || ch == '\n' || ch == '\r' || ch.code >= 0x20
        }

    fun buildDocumentXml(
        title: String,
        markdown: String,
        sources: List<TurnSource>,
    ): String {
        val blocks = MarkdownParser.parseBlocks(markdown)
        val body = buildString {
            // Title header paragraph
            val titleRtl = MarkdownParser.isRtlText(title)
            append(buildParagraphXml(title, style = "Title", isRtl = titleRtl, boldAll = true, sizeHalfPts = 36, colorHex = "8C6D1F"))

            blocks.forEach { block ->
                when (block) {
                    is MarkdownBlock.Heading -> {
                        val size = when (block.level) {
                            1 -> 32
                            2 -> 28
                            3 -> 24
                            else -> 22
                        }
                        append(
                            buildInlineParagraphXml(
                                text = block.text,
                                style = "Heading${block.level.coerceIn(1, 3)}",
                                isRtl = MarkdownParser.isRtlText(block.text),
                                forceBold = true,
                                sizeHalfPts = size,
                                colorHex = if (block.level <= 2) "18181B" else "3F3F46",
                            ),
                        )
                    }

                    is MarkdownBlock.Paragraph -> {
                        val isRtl = MarkdownParser.isRtlText(block.text)
                        block.text.lines().forEach { line ->
                            append(buildInlineParagraphXml(line, isRtl = isRtl))
                        }
                    }

                    is MarkdownBlock.BulletItem -> {
                        val isRtl = MarkdownParser.isRtlText(block.text)
                        append(buildInlineParagraphXml("•  ${block.text}", isRtl = isRtl, indentLeft = 360))
                    }

                    is MarkdownBlock.NumberedItem -> {
                        val isRtl = MarkdownParser.isRtlText(block.text)
                        append(buildInlineParagraphXml("${block.number}.  ${block.text}", isRtl = isRtl, indentLeft = 360))
                    }

                    is MarkdownBlock.BlockQuote -> {
                        val isRtl = MarkdownParser.isRtlText(block.text)
                        append(buildInlineParagraphXml(block.text, isRtl = isRtl, indentLeft = 420, colorHex = "52525B", shadingHex = "F4F4F5"))
                    }

                    is MarkdownBlock.CodeBlock -> {
                        block.code.lines().forEach { codeLine ->
                            append(
                                buildParagraphXml(
                                    text = codeLine.ifEmpty { " " },
                                    isRtl = false,
                                    fontName = "Courier New",
                                    sizeHalfPts = 18,
                                    shadingHex = "F4F4F5",
                                    colorHex = "18181B",
                                ),
                            )
                        }
                    }

                    is MarkdownBlock.Table -> {
                        append(buildTableXml(block))
                    }

                    MarkdownBlock.HorizontalRule -> {
                        append(buildParagraphXml("────────────────────────────────", isRtl = false, colorHex = "D4D4D8", sizeHalfPts = 16))
                    }
                }
            }

            if (sources.isNotEmpty()) {
                append(buildParagraphXml("Sources (${sources.size})", style = "Heading2", isRtl = false, boldAll = true, sizeHalfPts = 26, colorHex = "8C6D1F"))
                sources.forEach { s ->
                    val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(s.url) ?: s.url
                    val officialTag = if (s.isOfficial) " [Officiel]" else ""
                    append(buildParagraphXml("${s.index}. ${s.title}$officialTag — ${s.domain} ($safeUrl)", isRtl = false, sizeHalfPts = 19, colorHex = "3F3F46", indentLeft = 240))
                }
            }
        }

        return """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    $body
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/>
    </w:sectPr>
  </w:body>
</w:document>"""
    }

    private fun buildInlineParagraphXml(
        text: String,
        style: String? = null,
        isRtl: Boolean = false,
        forceBold: Boolean = false,
        sizeHalfPts: Int = 22,
        colorHex: String = "18181B",
        indentLeft: Int = 0,
        shadingHex: String? = null,
    ): String {
        val spans = MarkdownParser.parseInline(text)
        val runs = buildString {
            if (spans.isEmpty()) {
                append(runXml("", bold = forceBold, italic = false, strike = false, isCode = false, isRtl = isRtl, sizeHalfPts = sizeHalfPts, colorHex = colorHex))
            } else {
                spans.forEach { span ->
                    when (span) {
                        is InlineSpan.Plain -> append(runXml(span.text, forceBold, false, false, false, isRtl, sizeHalfPts, colorHex))
                        is InlineSpan.Bold -> append(runXml(span.text, true, false, false, false, isRtl, sizeHalfPts, colorHex))
                        is InlineSpan.Italic -> append(runXml(span.text, forceBold, true, false, false, isRtl, sizeHalfPts, colorHex))
                        is InlineSpan.BoldItalic -> append(runXml(span.text, true, true, false, false, isRtl, sizeHalfPts, colorHex))
                        is InlineSpan.Code -> append(runXml(span.text, forceBold, false, false, true, false, (sizeHalfPts - 2).coerceAtLeast(16), "8C6D1F"))
                        is InlineSpan.Strike -> append(runXml(span.text, forceBold, false, true, false, isRtl, sizeHalfPts, "71717A"))
                        is InlineSpan.Link -> append(runXml(span.label, forceBold, false, false, false, isRtl, sizeHalfPts, "8C6D1F"))
                    }
                }
            }
        }
        return wrapParagraph(runs, style, isRtl, indentLeft, shadingHex)
    }

    private fun buildParagraphXml(
        text: String,
        style: String? = null,
        isRtl: Boolean = false,
        boldAll: Boolean = false,
        fontName: String = "Calibri",
        sizeHalfPts: Int = 22,
        colorHex: String = "18181B",
        indentLeft: Int = 0,
        shadingHex: String? = null,
    ): String {
        val run = runXml(
            text = text,
            bold = boldAll,
            italic = false,
            strike = false,
            isCode = fontName == "Courier New",
            isRtl = isRtl,
            sizeHalfPts = sizeHalfPts,
            colorHex = colorHex,
            fontOverride = fontName,
        )
        return wrapParagraph(run, style, isRtl, indentLeft, shadingHex)
    }

    private fun wrapParagraph(
        runsXml: String,
        style: String?,
        isRtl: Boolean,
        indentLeft: Int,
        shadingHex: String?,
    ): String {
        val pPr = buildString {
            if (!style.isNullOrBlank()) append("<w:pStyle w:val=\"$style\"/>")
            if (isRtl) {
                append("<w:bidi/>")
                append("<w:jc w:val=\"right\"/>")
            }
            if (indentLeft > 0) {
                if (isRtl) append("<w:ind w:right=\"$indentLeft\"/>")
                else append("<w:ind w:left=\"$indentLeft\"/>")
            }
            if (!shadingHex.isNullOrBlank()) {
                append("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"$shadingHex\"/>")
            }
            append("<w:spacing w:after=\"100\" w:line=\"276\" w:lineRule=\"auto\"/>")
        }
        return "<w:p><w:pPr>$pPr</w:pPr>$runsXml</w:p>"
    }

    private fun runXml(
        text: String,
        bold: Boolean,
        italic: Boolean,
        strike: Boolean,
        isCode: Boolean,
        isRtl: Boolean,
        sizeHalfPts: Int,
        colorHex: String,
        fontOverride: String? = null,
    ): String {
        val font = fontOverride ?: if (isCode) "Courier New" else "Calibri"
        val rPr = buildString {
            append("<w:rFonts w:ascii=\"$font\" w:hAnsi=\"$font\" w:cs=\"$font\"/>")
            if (bold) append("<w:b/><w:bCs/>")
            if (italic) append("<w:i/><w:iCs/>")
            if (strike) append("<w:strike/>")
            if (isRtl) append("<w:rtl/>")
            append("<w:color w:val=\"$colorHex\"/>")
            append("<w:sz w:val=\"$sizeHalfPts\"/><w:szCs w:val=\"$sizeHalfPts\"/>")
        }
        return "<w:r><w:rPr>$rPr</w:rPr><w:t xml:space=\"preserve\">${escapeXml(text)}</w:t></w:r>"
    }

    private fun buildTableXml(table: MarkdownBlock.Table): String {
        val isRtl = MarkdownParser.isRtlText(table.headers.joinToString(" "))
        val tblPr = buildString {
            append("<w:tblW w:w=\"0\" w:type=\"auto\"/>")
            if (isRtl) append("<w:bidiVisual/>")
            append(
                "<w:tblBorders>" +
                    "<w:top w:val=\"single\" w:sz=\"4\" w:color=\"D4D4D8\"/>" +
                    "<w:left w:val=\"single\" w:sz=\"4\" w:color=\"D4D4D8\"/>" +
                    "<w:bottom w:val=\"single\" w:sz=\"4\" w:color=\"D4D4D8\"/>" +
                    "<w:right w:val=\"single\" w:sz=\"4\" w:color=\"D4D4D8\"/>" +
                    "<w:insideH w:val=\"single\" w:sz=\"4\" w:color=\"D4D4D8\"/>" +
                    "<w:insideV w:val=\"single\" w:sz=\"4\" w:color=\"D4D4D8\"/>" +
                    "</w:tblBorders>",
            )
        }
        val headerRow = buildString {
            append("<w:tr>")
            table.headers.forEach { cell ->
                append("<w:tc><w:tcPr><w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"F4F4F5\"/></w:tcPr>")
                append(buildInlineParagraphXml(cell, isRtl = MarkdownParser.isRtlText(cell), forceBold = true, sizeHalfPts = 20))
                append("</w:tc>")
            }
            append("</w:tr>")
        }
        val dataRows = table.rows.joinToString("") { row ->
            buildString {
                append("<w:tr>")
                row.forEach { cell ->
                    append("<w:tc>")
                    append(buildInlineParagraphXml(cell, isRtl = MarkdownParser.isRtlText(cell), sizeHalfPts = 20))
                    append("</w:tc>")
                }
                append("</w:tr>")
            }
        }
        return "<w:tbl><w:tblPr>$tblPr</w:tblPr>$headerRow$dataRows</w:tbl>"
    }

    private const val CONTENT_TYPES_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>"""

    private const val ROOT_RELS_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""

    private const val DOC_RELS_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"""

    private const val STYLES_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/></w:style>
</w:styles>"""
}
