package app.yfactory.nativeapp.ui.workspaces

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import app.yfactory.nativeapp.data.local.LocalImageStorage
import app.yfactory.nativeapp.data.local.PublishedBookEntity
import app.yfactory.nativeapp.data.local.StoryEntity
import app.yfactory.nativeapp.data.model.BookChapterData
import app.yfactory.nativeapp.data.model.BookLicenseType
import app.yfactory.nativeapp.data.model.BookPageSize
import app.yfactory.nativeapp.data.model.BookTemplate
import app.yfactory.nativeapp.data.model.StoryChapter
import app.yfactory.nativeapp.data.model.StoryLanguage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.Calendar

/**
 * Full Editorial PDF Book Publisher engine using off-screen WebView + Android PrintManager.
 * Supports all 10 editorial templates, Front Cover, Title & Copyright page, Table of Contents,
 * Preface, Formatted Chapters with illustrations & pull quotes, Back Cover, page numbers,
 * and flawless Arabic RTL + French/English typography.
 */
object StoryBookPdfExporter {
    private var activeWebView: WebView? = null

    suspend fun exportStoryBookPdf(
        context: Context,
        story: StoryEntity,
        chapters: List<StoryChapter>,
    ) {
        val now = System.currentTimeMillis()
        val year = Calendar.getInstance().get(Calendar.YEAR)
        val book = PublishedBookEntity(
            id = "tmp_${story.id}",
            sourceStoryId = story.id,
            title = story.title,
            subtitle = story.genre,
            authorName = "YFactory Author",
            language = story.language,
            templateId = BookTemplate.MINIMALIST_GOLD.id,
            pageSize = BookPageSize.A4.id,
            fontFamily = "default",
            coverImagePath = story.coverImagePath,
            prefaceTitle = "",
            prefaceText = "",
            backCoverTitle = "",
            backCoverSynopsis = story.topic,
            authorBio = "",
            editionIsbn = "",
            publisherName = "YFactory Editions",
            copyrightYear = year,
            copyrightNotice = "© $year · Tous droits réservés",
            licenseType = BookLicenseType.ALL_RIGHTS_RESERVED.id,
            chaptersJson = "[]",
            accountSyncStatus = "local",
            lastExportedAt = now,
            createdAt = story.createdAt,
            updatedAt = now,
        )
        val bookChapters = chapters.mapIndexed { idx, ch ->
            BookChapterData(
                index = idx + 1,
                title = ch.title,
                body = ch.text,
                imagePath = ch.imagePath,
                layout = if (idx == 0) "chapter_opener" else "image_top_text_bottom",
            )
        }
        exportPublishedBookPdf(context, book, bookChapters)
    }

    suspend fun exportPublishedBookPdf(
        context: Context,
        book: PublishedBookEntity,
        chapters: List<BookChapterData>,
    ) {
        val html = withContext(Dispatchers.IO) {
            buildPublishedBookHtml(book, chapters, embedImages = true)
        }
        val safeName = book.title
            .replace(Regex("[^a-zA-Z0-9\\u0600-\\u06FF _-]"), "")
            .trim()
            .take(48)
            .ifEmpty { "YFactory Book" }

        val mediaSize = when (BookPageSize.fromId(book.pageSize)) {
            BookPageSize.LETTER -> PrintAttributes.MediaSize.NA_LETTER
            BookPageSize.A5 -> PrintAttributes.MediaSize.ISO_A5
            BookPageSize.TRADE_6X9 -> PrintAttributes.MediaSize("TRADE_6X9", "Trade 6x9", 6000, 9000)
            BookPageSize.SQUARE_8X8 -> PrintAttributes.MediaSize("SQUARE_8X8", "Square 8x8", 8000, 8000)
            BookPageSize.A4 -> PrintAttributes.MediaSize.ISO_A4
        }

        withContext(Dispatchers.Main) {
            releaseWebView()
            val webView = WebView(context).apply {
                settings.javaScriptEnabled = false
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String?) {
                        val pm = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager
                            ?: run {
                                releaseWebView(view)
                                return
                            }
                        val delegate = view.createPrintDocumentAdapter(safeName)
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
                                    releaseWebView(view)
                                }
                            }
                        }
                        val attrs = PrintAttributes.Builder()
                            .setMediaSize(mediaSize)
                            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                            .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                            .build()
                        pm.print(safeName, cleanupAdapter, attrs)
                    }
                }
            }
            activeWebView = webView
            webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
        }
    }

    private fun releaseWebView(target: WebView? = activeWebView) {
        if (target == null) return
        if (activeWebView === target) {
            activeWebView = null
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

    private fun escape(raw: String): String = raw
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&#39;")

    /**
     * Pure JVM HTML renderer supporting all 10 editorial templates, Cover, Title/Copyright,
     * TOC, Preface, Chapters with pull-quotes & artwork, and Back Cover.
     */
    fun buildPublishedBookHtml(
        book: PublishedBookEntity,
        chapters: List<BookChapterData>,
        embedImages: Boolean = false,
    ): String {
        val lang = StoryLanguage.fromId(book.language)
        val template = BookTemplate.fromId(book.templateId)
        val pageSize = BookPageSize.fromId(book.pageSize)
        val license = BookLicenseType.fromId(book.licenseType)
        val dir = if (lang.isRtl) "rtl" else "ltr"
        val bodyFont = if (lang.isRtl) template.fontRtl else template.fontLtr

        val coverDataUri = if (embedImages) {
            LocalImageStorage.loadFileAsDataUri(book.coverImagePath, maxDim = 1200, quality = 85)
        } else null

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
        val copyrightHeading = when (lang) {
            StoryLanguage.AR -> "بيانات النشر والحقوق"
            StoryLanguage.FR -> "Mentions légales & droits"
            StoryLanguage.EN -> "Copyright & Edition"
        }
        val authorLabel = when (lang) {
            StoryLanguage.AR -> "تأليف"
            StoryLanguage.FR -> "Par"
            StoryLanguage.EN -> "By"
        }
        val aboutAuthorLabel = when (lang) {
            StoryLanguage.AR -> "عن المؤلف"
            StoryLanguage.FR -> "À propos de l'auteur"
            StoryLanguage.EN -> "About the Author"
        }

        val frameCss = when (template.borderStyle) {
            "collector" -> "border: 3px double ${template.accentHex}; padding: 14mm;"
            "ornate", "gold" -> "border: 1.5px solid ${template.accentHex}; padding: 12mm;"
            "children" -> "border: 4px solid ${template.accentHex}; border-radius: 18px; padding: 10mm;"
            "storyboard" -> "border-top: 6px solid ${template.accentHex}; border-bottom: 2px solid ${template.accentHex}; padding: 10mm 8mm;"
            else -> ""
        }

        val tocItems = chapters.joinToString("\n") { ch ->
            "<li><span class=\"toc-num\">$chapterWord ${ch.index}</span><span class=\"toc-title\">${escape(ch.title)}</span></li>"
        }

        val prefaceHtml = if (book.prefaceText.isNotBlank()) {
            val heading = book.prefaceTitle.ifBlank {
                when (lang) {
                    StoryLanguage.AR -> "مقدمة"
                    StoryLanguage.FR -> "Préface"
                    StoryLanguage.EN -> "Preface"
                }
            }
            val paras = book.prefaceText.split(Regex("\\n\\s*\\n|\\n"))
                .map { it.trim() }.filter { it.isNotEmpty() }
                .joinToString("\n") { "<p>${escape(it)}</p>" }
            """
            <section class="editorial-page page-break">
              <div class="page-frame">
                <div class="kicker">${escape(heading)}</div>
                <h2>${escape(heading)}</h2>
                <div class="chapter-body">$paras</div>
              </div>
            </section>
            """.trimIndent()
        } else ""

        val chaptersHtml = chapters.joinToString("\n") { ch ->
            val imgUri = if (embedImages) {
                LocalImageStorage.loadFileAsDataUri(ch.imagePath, maxDim = 1100, quality = 82)
            } else null
            val imgBlock = if (imgUri != null) {
                "<div class=\"chapter-art\"><img src=\"$imgUri\" alt=\"${escape(ch.title)}\"/></div>"
            } else ""
            val subtitleBlock = if (ch.subtitle.isNotBlank()) {
                "<p class=\"chapter-subtitle\">${escape(ch.subtitle)}</p>"
            } else ""
            val quoteBlock = if (ch.quote.isNotBlank()) {
                "<blockquote class=\"pull-quote\">“${escape(ch.quote)}”</blockquote>"
            } else ""
            val bodyClass = if (template.twoColumn && ch.body.length > 400) "chapter-body two-col" else "chapter-body"
            val paragraphs = ch.body
                .split(Regex("\\n\\s*\\n|\\n"))
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .joinToString("\n") { "<p>${escape(it)}</p>" }
            """
            <section class="chapter page-break">
              <div class="page-frame">
                <div class="kicker">$chapterWord ${ch.index}</div>
                <h2>${escape(ch.title)}</h2>
                $subtitleBlock
                $imgBlock
                $quoteBlock
                <div class="$bodyClass">$paragraphs</div>
              </div>
            </section>
            """.trimIndent()
        }

        val backCoverHtml = if (book.backCoverSynopsis.isNotBlank() || book.authorBio.isNotBlank()) {
            val backTitle = book.backCoverTitle.ifBlank {
                when (lang) {
                    StoryLanguage.AR -> "عن هذا الكتاب"
                    StoryLanguage.FR -> "À propos du livre"
                    StoryLanguage.EN -> "About This Book"
                }
            }
            val bioBlock = if (book.authorBio.isNotBlank()) {
                """
                <div class="back-bio">
                  <div class="kicker">$aboutAuthorLabel</div>
                  <p>${escape(book.authorBio)}</p>
                </div>
                """.trimIndent()
            } else ""
            val isbnBlock = if (book.editionIsbn.isNotBlank()) {
                "<div class=\"isbn\">${escape(book.editionIsbn)}</div>"
            } else ""
            """
            <section class="back-cover page-break">
              <div class="back-inner">
                <div class="cover-badge">${escape(template.label)}</div>
                <h2>${escape(backTitle)}</h2>
                <p class="synopsis">${escape(book.backCoverSynopsis)}</p>
                $bioBlock
                <div class="back-footer">
                  $isbnBlock
                  <div>${escape(book.publisherName.ifBlank { "YFactory Editions" })} · ${book.copyrightYear}</div>
                </div>
              </div>
            </section>
            """.trimIndent()
        } else ""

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
                  size: ${pageSize.cssSize};
                  margin: 16mm 16mm 18mm 16mm;
                  @bottom-center {
                    content: counter(page);
                    font-size: 9pt;
                    color: #6b7280;
                  }
                }
                @page :first {
                  margin: 0;
                  @bottom-center { content: none; }
                }
                * { box-sizing: border-box; }
                body {
                  font-family: $bodyFont;
                  color: ${template.textHex};
                  background: ${template.paperHex};
                  margin: 0;
                  padding: 0;
                  line-height: 1.72;
                  font-size: 11.2pt;
                }
                .page-break {
                  page-break-before: always;
                  break-before: page;
                }
                .page-frame { $frameCss }
                .cover {
                  min-height: 295mm;
                  padding: 26mm 22mm;
                  display: flex;
                  flex-direction: column;
                  justify-content: space-between;
                  align-items: center;
                  text-align: center;
                  background: linear-gradient(160deg, ${template.coverBgHex} 0%, ${template.coverBgEndHex} 100%);
                  color: ${template.coverTextHex};
                }
                .cover-badge {
                  font-family: -apple-system, Roboto, sans-serif;
                  font-size: 8.5pt;
                  letter-spacing: 1.6px;
                  text-transform: uppercase;
                  color: ${template.accentHex};
                  border: 1px solid ${template.accentHex};
                  padding: 5px 16px;
                  border-radius: 999px;
                }
                .cover h1 {
                  font-size: 28pt;
                  line-height: 1.24;
                  margin: 18px 0 8px;
                  color: ${template.coverTextHex};
                }
                .cover-sub {
                  font-size: 13pt;
                  opacity: 0.85;
                  margin: 0 0 8px;
                }
                .cover-author {
                  font-family: -apple-system, Roboto, sans-serif;
                  font-size: 11pt;
                  letter-spacing: 0.6px;
                  color: ${template.accentHex};
                  margin-top: 10px;
                }
                .cover-img {
                  width: 100%;
                  max-width: 132mm;
                  border-radius: 12px;
                  overflow: hidden;
                  border: 1.5px solid ${template.accentHex};
                  margin: 14px auto;
                }
                .cover-img img {
                  width: 100%;
                  max-height: 142mm;
                  object-fit: cover;
                  display: block;
                }
                .cover-footer {
                  font-family: -apple-system, Roboto, sans-serif;
                  font-size: 9pt;
                  opacity: 0.78;
                }
                .copyright-page {
                  padding: 28mm 14mm;
                  display: flex;
                  flex-direction: column;
                  justify-content: space-between;
                  min-height: 250mm;
                }
                .copyright-page h1 {
                  font-size: 22pt;
                  margin: 0 0 6px;
                }
                .copyright-box {
                  border-top: 1.5px solid ${template.accentHex};
                  padding-top: 14px;
                  font-size: 9.5pt;
                  color: #52525b;
                  line-height: 1.65;
                }
                .editorial-page, .toc, .chapter {
                  padding: 8mm 2mm;
                }
                .kicker {
                  font-family: -apple-system, Roboto, sans-serif;
                  font-size: 8.5pt;
                  font-weight: 700;
                  letter-spacing: 1.2px;
                  text-transform: uppercase;
                  color: ${template.accentHex};
                  margin-bottom: 4px;
                }
                h2 {
                  font-size: 20pt;
                  margin: 0 0 12px;
                  line-height: 1.28;
                  border-bottom: 1.5px solid ${template.accentHex};
                  padding-bottom: 6px;
                }
                .chapter-subtitle {
                  font-style: italic;
                  color: #57534e;
                  margin: 0 0 12px;
                }
                .pull-quote {
                  margin: 14px 0;
                  padding: 10px 16px;
                  border-inline-start: 3px solid ${template.accentHex};
                  font-style: italic;
                  font-size: 11.5pt;
                  color: ${template.textHex};
                  background: rgba(0, 0, 0, 0.03);
                }
                .toc ul { list-style: none; padding: 0; margin: 0; }
                .toc li {
                  display: flex;
                  gap: 14px;
                  padding: 9px 0;
                  border-bottom: 1px solid #e5e7eb;
                  align-items: baseline;
                }
                .toc-num {
                  font-family: -apple-system, Roboto, sans-serif;
                  font-size: 9pt;
                  font-weight: 600;
                  color: ${template.accentHex};
                  min-width: 82px;
                }
                .toc-title { font-size: 11.5pt; font-weight: 600; }
                .chapter-art { margin: 10px 0 16px; text-align: center; }
                .chapter-art img {
                  max-width: 100%;
                  max-height: 106mm;
                  border-radius: 10px;
                  object-fit: cover;
                  border: 1px solid ${template.accentHex};
                }
                .chapter-body p { margin: 0 0 11px; text-align: start; }
                .chapter-body.two-col { column-count: 2; column-gap: 7mm; }
                .back-cover {
                  min-height: 260mm;
                  padding: 24mm 18mm;
                  background: linear-gradient(160deg, ${template.coverBgHex} 0%, ${template.coverBgEndHex} 100%);
                  color: ${template.coverTextHex};
                  border-radius: 6px;
                }
                .back-inner {
                  display: flex;
                  flex-direction: column;
                  justify-content: space-between;
                  min-height: 210mm;
                }
                .back-cover h2 {
                  color: ${template.coverTextHex};
                  border-bottom-color: ${template.accentHex};
                }
                .synopsis { font-size: 12pt; line-height: 1.75; }
                .back-bio {
                  margin-top: 20px;
                  padding: 14px;
                  border: 1px solid ${template.accentHex};
                  border-radius: 10px;
                  font-size: 10pt;
                }
                .back-footer {
                  font-family: -apple-system, Roboto, sans-serif;
                  font-size: 9pt;
                  opacity: 0.82;
                  margin-top: 24px;
                }
                .isbn { font-weight: 700; letter-spacing: 0.8px; margin-bottom: 4px; }
              </style>
            </head>
            <body>
              <section class="cover">
                <div class="cover-badge">${escape(book.publisherName.ifBlank { "YFactory Editions" })}</div>
                <div>
                  <h1>${escape(book.title)}</h1>
                  ${if (book.subtitle.isNotBlank()) "<p class=\"cover-sub\">${escape(book.subtitle)}</p>" else ""}
                  ${if (book.authorName.isNotBlank()) "<div class=\"cover-author\">$authorLabel ${escape(book.authorName)}</div>" else ""}
                </div>
                $coverImgHtml
                <div class="cover-footer">${escape(template.label)} · ${book.copyrightYear}</div>
              </section>

              <section class="copyright-page page-break">
                <div>
                  <div class="kicker">$copyrightHeading</div>
                  <h1>${escape(book.title)}</h1>
                  ${if (book.subtitle.isNotBlank()) "<p class=\"chapter-subtitle\">${escape(book.subtitle)}</p>" else ""}
                  ${if (book.authorName.isNotBlank()) "<p><strong>$authorLabel</strong> ${escape(book.authorName)}</p>" else ""}
                </div>
                <div class="copyright-box">
                  <p><strong>${escape(book.publisherName.ifBlank { "YFactory Editions" })}</strong> · ${book.copyrightYear}</p>
                  <p>${escape(book.copyrightNotice.ifBlank { "© ${book.copyrightYear} · ${license.label}" })}</p>
                  <p>Licence : ${escape(license.label)}</p>
                  ${if (book.editionIsbn.isNotBlank()) "<p>Édition / ISBN : ${escape(book.editionIsbn)}</p>" else ""}
                </div>
              </section>

              <section class="toc page-break">
                <div class="page-frame">
                  <div class="kicker">$tocLabel</div>
                  <h2>$tocLabel</h2>
                  <ul>$tocItems</ul>
                </div>
              </section>

              $prefaceHtml
              $chaptersHtml
              $backCoverHtml
            </body>
            </html>
        """.trimIndent()
    }
}
