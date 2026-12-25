package app.yfactory.nativeapp.ui.chat

import android.content.Context
import android.content.Intent
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.ysearch.SafeUrlUtils
import app.yfactory.nativeapp.data.ysearch.TurnSource
import java.io.File

/**
 * Native report exporter supporting:
 *   1. Markdown (`.md`) file export via FileProvider + Android ShareSheet
 *   2. Vector PDF export/print via off-screen WebView + Android PrintManager
 *      (preserves GFM tables, citations, code blocks, and Arabic RTL crisply!)
 * Strictly escapes all HTML entities before rendering into the print WebView.
 */
object ReportExporter {

    private fun buildFullMarkdown(title: String, markdown: String, sources: List<TurnSource>): String = buildString {
        if (title.isNotBlank()) {
            appendLine("# $title")
            appendLine()
        }
        appendLine(markdown.trim())
        if (sources.isNotEmpty()) {
            appendLine()
            appendLine("---")
            appendLine()
            appendLine("## Sources")
            appendLine()
            sources.forEach { s ->
                val safeUrl = SafeUrlUtils.sanitizePublicSearchUrl(s.url) ?: return@forEach
                val badge = if (s.isOfficial) " · Officiel" else ""
                val date = (s.updatedDate ?: s.publishedDate)?.let { " · $it" }.orEmpty()
                appendLine("${s.index}. [${s.title}]($safeUrl) — `${s.domain}`$badge$date")
            }
        }
    }.trim()

    fun shareMarkdownFile(context: Context, title: String, markdown: String, sources: List<TurnSource>) {
        val fullMd = buildFullMarkdown(title, markdown, sources)
        val safeName = title.lowercase()
            .replace(Regex("[^a-z0-9\\u0600-\\u06FF]+"), "-")
            .trim('-')
            .take(40)
            .ifEmpty { "yfactory-report" }

        runCatching {
            val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
            val file = File(exportDir, "$safeName.md")
            file.writeText(fullMd, Charsets.UTF_8)
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/markdown"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, title.ifBlank { "Rapport YFactory" })
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(sendIntent, "Exporter en Markdown (.md)"))
        }.onFailure {
            val fallback = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, fullMd)
            }
            context.startActivity(Intent.createChooser(fallback, "Partager en Markdown"))
        }
    }

    // Hold reference only while PrintManager is actively rendering, then destroy & release in onFinish()
    private var activePrintWebView: WebView? = null

    private fun releasePrintWebView(target: WebView? = activePrintWebView) {
        if (target == null) return
        if (activePrintWebView === target) {
            activePrintWebView = null
        }
        runCatching {
            target.stopLoading()
            target.onPause()
            target.loadUrl("about:blank")
            target.clearHistory()
            target.removeAllViews()
            target.destroy()
        }
    }

    fun printAsPdf(context: Context, title: String, markdown: String, sources: List<TurnSource>) {
        val html = renderMarkdownToPrintHtml(title, markdown, sources)
        val safeJobName = title.replace(Regex("[^a-zA-Z0-9\\u0600-\\u06FF _-]"), "").trim().take(48).ifEmpty { "YFactory Report" }

        releasePrintWebView()
        val webView = WebView(context).apply {
            settings.javaScriptEnabled = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String?) {
                    val printManager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager
                        ?: run {
                            releasePrintWebView(view)
                            return
                        }
                    val delegate = view.createPrintDocumentAdapter(safeJobName)
                    val cleanupAdapter = object : android.print.PrintDocumentAdapter() {
                        override fun onStart() = delegate.onStart()
                        override fun onLayout(
                            oldAttributes: PrintAttributes?,
                            newAttributes: PrintAttributes?,
                            cancellationSignal: android.os.CancellationSignal?,
                            callback: LayoutResultCallback?,
                            extras: android.os.Bundle?,
                        ) = delegate.onLayout(oldAttributes, newAttributes, cancellationSignal, callback, extras)

                        override fun onWrite(
                            pages: Array<out android.print.PageRange>?,
                            destination: android.os.ParcelFileDescriptor?,
                            cancellationSignal: android.os.CancellationSignal?,
                            callback: WriteResultCallback?,
                        ) = delegate.onWrite(pages, destination, cancellationSignal, callback)

                        override fun onFinish() {
                            try {
                                delegate.onFinish()
                            } finally {
                                releasePrintWebView(view)
                            }
                        }
                    }
                    val attrs = PrintAttributes.Builder()
                        .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                        .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                        .build()
                    printManager.print(safeJobName, cleanupAdapter, attrs)
                }
            }
        }
        activePrintWebView = webView
        webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }

    private fun escapeHtml(raw: String): String = raw
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&#39;")

    private fun formatInlineHtml(text: String): String {
        val spans = MarkdownParser.parseInline(text)
        return buildString {
            spans.forEach { span ->
                when (span) {
                    is InlineSpan.Plain -> append(escapeHtml(span.text))
                    is InlineSpan.Bold -> append("<strong>${escapeHtml(span.text)}</strong>")
                    is InlineSpan.Italic -> append("<em>${escapeHtml(span.text)}</em>")
                    is InlineSpan.BoldItalic -> append("<strong><em>${escapeHtml(span.text)}</em></strong>")
                    is InlineSpan.Code -> append("<code>${escapeHtml(span.text)}</code>")
                    is InlineSpan.Strike -> append("<del>${escapeHtml(span.text)}</del>")
                    is InlineSpan.Link -> {
                        val safe = SafeUrlUtils.sanitizePublicSearchUrl(span.url)
                        if (safe != null) {
                            append("<a href=\"${escapeHtml(safe)}\">${escapeHtml(span.label)}</a>")
                        } else {
                            append(escapeHtml(span.label))
                        }
                    }
                }
            }
        }
    }

    private fun renderMarkdownToPrintHtml(title: String, markdown: String, sources: List<TurnSource>): String {
        val isDocRtl = MarkdownParser.isRtlText(markdown)
        val blocks = MarkdownParser.parseBlocks(markdown)
        val bodyHtml = buildString {
            blocks.forEach { block ->
                when (block) {
                    is MarkdownBlock.Heading -> {
                        val tag = "h${block.level.coerceIn(1, 4)}"
                        val dir = if (MarkdownParser.isRtlText(block.text)) "rtl" else "ltr"
                        append("<$tag dir=\"$dir\">${formatInlineHtml(block.text)}</$tag>\n")
                    }
                    is MarkdownBlock.Paragraph -> {
                        val dir = if (MarkdownParser.isRtlText(block.text)) "rtl" else "ltr"
                        append("<p dir=\"$dir\">${formatInlineHtml(block.text).replace("\n", "<br/>")}</p>\n")
                    }
                    is MarkdownBlock.BulletItem -> {
                        val dir = if (MarkdownParser.isRtlText(block.text)) "rtl" else "ltr"
                        append("<div class=\"li\" dir=\"$dir\"><span class=\"dot\">•</span><span>${formatInlineHtml(block.text)}</span></div>\n")
                    }
                    is MarkdownBlock.NumberedItem -> {
                        val dir = if (MarkdownParser.isRtlText(block.text)) "rtl" else "ltr"
                        append("<div class=\"li\" dir=\"$dir\"><span class=\"num\">${escapeHtml(block.number)}.</span><span>${formatInlineHtml(block.text)}</span></div>\n")
                    }
                    is MarkdownBlock.BlockQuote -> {
                        val dir = if (MarkdownParser.isRtlText(block.text)) "rtl" else "ltr"
                        append("<blockquote dir=\"$dir\">${formatInlineHtml(block.text).replace("\n", "<br/>")}</blockquote>\n")
                    }
                    is MarkdownBlock.CodeBlock -> {
                        append("<pre dir=\"ltr\"><code>${escapeHtml(block.code)}</code></pre>\n")
                    }
                    is MarkdownBlock.Table -> {
                        val dir = if (MarkdownParser.isRtlText(block.headers.joinToString(" "))) "rtl" else "ltr"
                        append("<table dir=\"$dir\"><thead><tr>")
                        block.headers.forEach { h -> append("<th>${formatInlineHtml(h)}</th>") }
                        append("</tr></thead><tbody>")
                        block.rows.forEach { row ->
                            append("<tr>")
                            row.forEach { cell -> append("<td>${formatInlineHtml(cell)}</td>") }
                            append("</tr>")
                        }
                        append("</tbody></table>\n")
                    }
                    MarkdownBlock.HorizontalRule -> append("<hr/>\n")
                }
            }
            if (sources.isNotEmpty()) {
                append("<section class=\"sources\"><h2>Sources (${sources.size})</h2><ol>")
                sources.forEach { s ->
                    val safe = SafeUrlUtils.sanitizePublicSearchUrl(s.url) ?: return@forEach
                    val tag = if (s.isOfficial) " <span class=\"official\">Officiel</span>" else ""
                    val date = (s.updatedDate ?: s.publishedDate)?.let { " · ${escapeHtml(it)}" }.orEmpty()
                    append("<li><a href=\"${escapeHtml(safe)}\">${escapeHtml(s.title)}</a>$tag<div class=\"meta\">${escapeHtml(s.domain)}$date</div></li>")
                }
                append("</ol></section>")
            }
        }

        val dirAttr = if (isDocRtl) "rtl" else "ltr"
        return """
            <!DOCTYPE html>
            <html dir="$dirAttr">
            <head>
              <meta charset="utf-8"/>
              <style>
                body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #18181b; line-height: 1.55; padding: 18px 22px; font-size: 11pt; }
                .brand { font-size: 9pt; color: #8c6d1f; font-weight: 600; letter-spacing: 0.4px; margin-bottom: 10px; border-bottom: 1px solid #e4e4e7; padding-bottom: 6px; }
                h1 { font-size: 18pt; margin: 14px 0 8px; }
                h2 { font-size: 14pt; margin: 14px 0 6px; color: #18181b; border-bottom: 1px solid #e4e4e7; padding-bottom: 3px; }
                h3 { font-size: 12pt; margin: 10px 0 4px; }
                p { margin: 6px 0; }
                .li { display: flex; gap: 8px; margin: 4px 0; }
                .dot, .num { color: #b5891b; font-weight: 600; }
                blockquote { border-inline-start: 3px solid #d4af37; background: #fafaf9; margin: 8px 0; padding: 6px 12px; color: #3f3f46; }
                pre { background: #f4f4f5; border: 1px solid #e4e4e7; border-radius: 6px; padding: 10px; overflow-x: auto; font-size: 9pt; font-family: monospace; }
                code { font-family: monospace; background: #f4f4f5; padding: 1px 4px; border-radius: 3px; font-size: 9.5pt; }
                pre code { background: none; padding: 0; }
                table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 9.5pt; }
                th, td { border: 1px solid #d4d4d8; padding: 6px 8px; text-align: start; }
                th { background: #f4f4f5; font-weight: 600; }
                hr { border: none; border-top: 1px solid #e4e4e7; margin: 14px 0; }
                a { color: #8c6d1f; text-decoration: none; }
                .sources { margin-top: 18px; page-break-inside: auto; }
                .sources ol { padding-inline-start: 20px; }
                .sources li { margin: 5px 0; font-size: 9.5pt; }
                .sources .meta { color: #71717a; font-size: 8.5pt; }
                .official { background: #fef3c7; color: #92400e; padding: 1px 5px; border-radius: 4px; font-size: 8pt; font-weight: 600; }
              </style>
            </head>
            <body>
              <div class="brand">YFactory · ${escapeHtml(title.ifBlank { "Rapport de recherche" })}</div>
              $bodyHtml
            </body>
            </html>
        """.trimIndent()
    }
}
