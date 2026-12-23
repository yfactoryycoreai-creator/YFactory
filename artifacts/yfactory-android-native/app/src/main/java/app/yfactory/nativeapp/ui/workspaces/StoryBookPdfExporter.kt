package app.yfactory.nativeapp.ui.workspaces

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import app.yfactory.nativeapp.data.local.LocalImageStorage
import app.yfactory.nativeapp.data.local.StoryEntity
import app.yfactory.nativeapp.data.model.StoryChapter
import app.yfactory.nativeapp.data.model.StoryLanguage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Native Illustrated PDF Book Publisher using off-screen WebView + Android PrintManager.
 * Embeds local JPEG-compressed data URIs safely with allowFileAccess = false so Arabic RTL
 * glyph shaping, cover artwork, Table of Contents, page breaks, and page numbers render crisply.
 */
object StoryBookPdfExporter {
    private var activeWebView: WebView? = null

    suspend fun exportStoryBookPdf(
        context: Context,
        story: StoryEntity,
        chapters: List<StoryChapter>,
    ) {
        val html = withContext(Dispatchers.IO) {
            buildBookHtml(story, chapters)
        }
        val safeName = story.title
            .replace(Regex("[^a-zA-Z0-9\\u0600-\\u06FF _-]"), "")
            .trim()
            .take(48)
            .ifEmpty { "YFactory Book" }

        withContext(Dispatchers.Main) {
            val webView = WebView(context).apply {
                settings.javaScriptEnabled = false
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String?) {
                        val pm = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return
                        val adapter = view.createPrintDocumentAdapter(safeName)
                        val attrs = PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                            .build()
                        pm.print(safeName, adapter, attrs)
                    }
                }
            }
            activeWebView = webView
            webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
        }
    }

    private fun escape(raw: String): String = raw
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&#39;")

    private fun buildBookHtml(story: StoryEntity, chapters: List<StoryChapter>): String {
        val lang = StoryLanguage.fromId(story.language)
        val dir = if (lang.isRtl) "rtl" else "ltr"
        val dateStr = SimpleDateFormat("dd MMM yyyy", Locale.getDefault()).format(Date(story.createdAt))
        val coverDataUri = LocalImageStorage.loadFileAsDataUri(story.coverImagePath, maxDim = 1200, quality = 84)

        val tocLabel = when (lang) {
            StoryLanguage.AR -> "فهرس الفصول"
            StoryLanguage.FR -> "Table des matières"
            StoryLanguage.EN -> "Table of Contents"
        }
        val chapterWord = when (lang) {
            StoryLanguage.AR -> "الفصل"
            StoryLanguage.FR -> "Chapitre"
            StoryLanguage.EN -> "Chapter"
        }

        val tocItems = chapters.joinToString("\n") { ch ->
            "<li><span class=\"toc-num\">$chapterWord ${ch.index}</span><span class=\"toc-title\">${escape(ch.title)}</span></li>"
        }

        val chaptersHtml = chapters.joinToString("\n") { ch ->
            val imgUri = LocalImageStorage.loadFileAsDataUri(ch.imagePath, maxDim = 1100, quality = 82)
            val imgBlock = if (imgUri != null) {
                "<div class=\"chapter-art\"><img src=\"$imgUri\" alt=\"${escape(ch.title)}\"/></div>"
            } else ""
            val paragraphs = ch.text
                .split(Regex("\\n\\s*\\n|\\n"))
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .joinToString("\n") { "<p>${escape(it)}</p>" }
            """
            <section class="chapter page-break">
              <div class="chapter-kicker">$chapterWord ${ch.index}</div>
              <h2>${escape(ch.title)}</h2>
              $imgBlock
              <div class="chapter-body">
                $paragraphs
              </div>
            </section>
            """.trimIndent()
        }

        val coverImgHtml = if (coverDataUri != null) {
            "<div class=\"cover-img\"><img src=\"$coverDataUri\" alt=\"Cover\"/></div>"
        } else ""

        return """
            <!DOCTYPE html>
            <html dir="$dir" lang="${lang.id}">
            <head>
              <meta charset="utf-8"/>
              <style>
                @page {
                  size: A4;
                  margin: 18mm 18mm 20mm 18mm;
                  @bottom-center {
                    content: counter(page);
                    font-size: 9pt;
                    color: #71717a;
                  }
                }
                @page :first {
                  margin: 0;
                  @bottom-center { content: none; }
                }
                * { box-sizing: border-box; }
                body {
                  font-family: Georgia, "Times New Roman", "Noto Naskh Arabic", "Noto Sans Arabic", serif;
                  color: #1c1917;
                  background: #ffffff;
                  margin: 0;
                  padding: 0;
                  line-height: 1.72;
                  font-size: 11.5pt;
                }
                .cover {
                  min-height: 296mm;
                  padding: 26mm 22mm;
                  display: flex;
                  flex-direction: column;
                  justify-content: space-between;
                  align-items: center;
                  text-align: center;
                  background: linear-gradient(160deg, #121216 0%, #1d1a14 60%, #0b0b0e 100%);
                  color: #f4f1ea;
                }
                .cover-badge {
                  font-family: -apple-system, Roboto, sans-serif;
                  font-size: 9pt;
                  letter-spacing: 1.5px;
                  text-transform: uppercase;
                  color: #e5b84b;
                  border: 1px solid rgba(229,184,75,0.45);
                  padding: 6px 16px;
                  border-radius: 999px;
                }
                .cover h1 {
                  font-size: 28pt;
                  line-height: 1.25;
                  margin: 18px 0 8px;
                  color: #faf7f0;
                }
                .cover-img {
                  width: 100%;
                  max-width: 135mm;
                  border-radius: 12px;
                  overflow: hidden;
                  border: 1px solid rgba(229,184,75,0.35);
                  margin: 14px auto;
                }
                .cover-img img {
                  width: 100%;
                  max-height: 145mm;
                  object-fit: cover;
                  display: block;
                }
                .cover-footer {
                  font-family: -apple-system, Roboto, sans-serif;
                  font-size: 9.5pt;
                  color: #b7b1a5;
                }
                .page-break {
                  page-break-before: always;
                  break-before: page;
                }
                .toc {
                  padding: 22mm 8mm;
                }
                .toc h2 {
                  font-size: 20pt;
                  color: #1c1917;
                  border-bottom: 2px solid #d4af37;
                  padding-bottom: 8px;
                  margin-bottom: 18px;
                }
                .toc ul {
                  list-style: none;
                  padding: 0;
                  margin: 0;
                }
                .toc li {
                  display: flex;
                  gap: 14px;
                  padding: 10px 0;
                  border-bottom: 1px solid #e7e5e4;
                  align-items: baseline;
                }
                .toc-num {
                  font-family: -apple-system, Roboto, sans-serif;
                  font-size: 9.5pt;
                  font-weight: 600;
                  color: #9f7a1c;
                  min-width: 78px;
                }
                .toc-title { font-size: 12pt; font-weight: 600; }
                .chapter {
                  padding: 8mm 4mm;
                }
                .chapter-kicker {
                  font-family: -apple-system, Roboto, sans-serif;
                  font-size: 9pt;
                  font-weight: 700;
                  letter-spacing: 1px;
                  text-transform: uppercase;
                  color: #9f7a1c;
                  margin-bottom: 4px;
                }
                .chapter h2 {
                  font-size: 20pt;
                  margin: 0 0 14px;
                  line-height: 1.3;
                  border-bottom: 1px solid #e7e5e4;
                  padding-bottom: 8px;
                }
                .chapter-art {
                  margin: 12px 0 18px;
                  text-align: center;
                }
                .chapter-art img {
                  max-width: 100%;
                  max-height: 105mm;
                  border-radius: 10px;
                  object-fit: cover;
                  border: 1px solid #e7e5e4;
                }
                .chapter-body p {
                  margin: 0 0 12px;
                  text-align: start;
                }
              </style>
            </head>
            <body>
              <section class="cover">
                <div class="cover-badge">${escape(story.genre)}</div>
                <div>
                  <h1>${escape(story.title)}</h1>
                </div>
                $coverImgHtml
                <div class="cover-footer">YFactory Book Publisher · ${escape(dateStr)}</div>
              </section>

              <section class="toc page-break">
                <h2>$tocLabel</h2>
                <ul>$tocItems</ul>
              </section>

              $chaptersHtml
            </body>
            </html>
        """.trimIndent()
    }
}
