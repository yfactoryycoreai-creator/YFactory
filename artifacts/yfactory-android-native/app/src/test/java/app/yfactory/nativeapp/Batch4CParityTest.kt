package app.yfactory.nativeapp

import app.yfactory.nativeapp.data.local.PublishedBookEntity
import app.yfactory.nativeapp.data.local.StoryEntity
import app.yfactory.nativeapp.data.model.BookChapterData
import app.yfactory.nativeapp.data.model.BookLicenseType
import app.yfactory.nativeapp.data.model.BookPageSize
import app.yfactory.nativeapp.data.model.BookTemplate
import app.yfactory.nativeapp.data.model.DEFAULT_NEGATIVE_PROMPT
import app.yfactory.nativeapp.data.model.MOTION_PROMPT_SUFFIX
import app.yfactory.nativeapp.data.model.StoryChapter
import app.yfactory.nativeapp.data.model.withMotionSuffix
import app.yfactory.nativeapp.data.remote.ImageAspectRatio
import app.yfactory.nativeapp.data.remote.ImageGenerationClient
import app.yfactory.nativeapp.data.remote.StoryGenerator
import app.yfactory.nativeapp.ui.workspaces.StoryBookPdfExporter
import app.yfactory.nativeapp.ui.workspaces.StoryZipExporter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.util.zip.ZipInputStream

class Batch4CParityTest {

    @Test
    fun `pollinations URL encodes prompt, dimensions, nologo, and positive seed`() {
        val url = ImageGenerationClient.buildPollinationsUrl(
            prompt = "A golden lantern in Tunis medina",
            aspectRatio = ImageAspectRatio.LANDSCAPE,
            seed = -42,
        )
        assertTrue(url.startsWith("https://image.pollinations.ai/prompt/"))
        assertTrue(url.contains("A%20golden%20lantern"))
        assertTrue(url.contains("width=1344"))
        assertTrue(url.contains("height=768"))
        assertTrue(url.contains("nologo=true"))
        assertFalse(url.contains("seed=-"))
    }

    @Test
    fun `auto and pollinations free image options require zero API keys`() {
        assertTrue(ImageGenerationClient.AUTO_OPTION.isAuto)
        assertTrue(ImageGenerationClient.AUTO_OPTION.isFree)
        assertTrue(ImageGenerationClient.POLLINATIONS_OPTION.isFree)
        assertEquals("pollinations", ImageGenerationClient.POLLINATIONS_OPTION.id)
        assertFalse(ImageGenerationClient.POLLINATIONS_OPTION.supportsEdit)
    }

    @Test
    fun `story batch ranges cover 5 to 100 scenes without overlap or truncation`() {
        val r5 = StoryGenerator.computeBatchRanges(5)
        assertEquals(listOf(1..5), r5)

        val r25 = StoryGenerator.computeBatchRanges(25, batchSize = 12)
        assertEquals(listOf(1..12, 13..24, 25..25), r25)

        val r100 = StoryGenerator.computeBatchRanges(100, batchSize = 12)
        assertEquals(1, r100.first().first)
        assertEquals(100, r100.last().last)
        assertEquals(100, r100.sumOf { it.last - it.first + 1 })

        // Clamping checks
        assertEquals(5, StoryGenerator.computeBatchRanges(2).last().last)
        assertEquals(100, StoryGenerator.computeBatchRanges(200).last().last)
    }

    @Test
    fun `motion prompt suffix is idempotent and negative prompt defaults cleanly`() {
        val once = withMotionSuffix("Slow dolly-in over desert dunes.")
        assertTrue(once.endsWith(MOTION_PROMPT_SUFFIX))
        val twice = withMotionSuffix(once)
        assertEquals(once, twice)

        val ch = StoryChapter(index = 1, title = "Ouverture", text = "Il était une fois…")
        assertEquals(DEFAULT_NEGATIVE_PROMPT, ch.negativePrompt)
        assertEquals(1, ch.effectiveOrder)
    }

    @Test
    fun `story zip exporter bundles narration, motion prompts, and metadata JSON`() {
        val story = StoryEntity(
            id = "story_test_1",
            title = "Le Voyage de Yassine",
            topic = "Une traversée du désert étoilé",
            genre = "Aventure",
            language = "fr",
            chaptersJson = "[]",
            coverImagePath = null,
            createdAt = 1_700_000_000_000L,
            updatedAt = 1_700_000_000_000L,
            targetSceneCount = 5,
            visualStyle = "cinematic",
        )
        val scenes = listOf(
            StoryChapter(
                index = 1,
                sceneOrder = 1,
                title = "Départ à l'aube",
                text = "Les dunes s'éveillent sous une lumière dorée.",
                imagePrompt = "Golden sunrise over Sahara dunes, lone traveler",
                negativePrompt = "text, watermark",
                motionPrompt = withMotionSuffix("Slow tracking shot across dunes"),
            ),
            StoryChapter(
                index = 2,
                sceneOrder = 2,
                title = "L'oasis secrète",
                text = "Des palmiers se dessinent à l'horizon.",
                imagePrompt = "Hidden desert oasis glowing in twilight",
                negativePrompt = "blurry, collage",
                motionPrompt = withMotionSuffix("Gentle dolly-in toward the water"),
            ),
        )

        val bytes = StoryZipExporter.buildZipBytes(story, scenes)
        assertTrue(bytes.isNotEmpty())

        val entries = mutableMapOf<String, String>()
        ZipInputStream(ByteArrayInputStream(bytes)).use { zis ->
            var entry = zis.nextEntry
            while (entry != null) {
                entries[entry.name] = zis.readBytes().toString(Charsets.UTF_8)
                zis.closeEntry()
                entry = zis.nextEntry
            }
        }

        assertTrue(entries.containsKey("narration.md"))
        assertTrue(entries.containsKey("narration.txt"))
        assertTrue(entries.containsKey("motion_prompts.txt"))
        assertTrue(entries.containsKey("story_metadata.json"))
        assertTrue(entries["narration.md"]!!.contains("Le Voyage de Yassine"))
        assertTrue(entries["motion_prompts.txt"]!!.contains("NEGATIVE PROMPT:"))
        assertTrue(entries["story_metadata.json"]!!.contains("\"totalScenes\": 2"))
        assertTrue(entries["story_metadata.json"]!!.contains("\"app\": \"YFactory\""))
    }

    @Test
    fun `pdf book publisher defines exactly 10 editorial templates and renders Arabic RTL HTML`() {
        assertEquals(10, BookTemplate.entries.size)
        val ids = BookTemplate.entries.map { it.id }.toSet()
        assertEquals(10, ids.size)
        assertEquals(4, BookLicenseType.entries.size)
        assertEquals(5, BookPageSize.entries.size)

        val book = PublishedBookEntity(
            id = "book_1",
            sourceStoryId = "story_1",
            title = "رحلة النور",
            subtitle = "رواية مصورة",
            authorName = "أحمد",
            language = "ar",
            templateId = BookTemplate.MAGAZINE_FEATURE.id,
            pageSize = BookPageSize.TRADE_6X9.id,
            fontFamily = "default",
            coverImagePath = null,
            prefaceTitle = "مقدمة",
            prefaceText = "مرحباً بكم في هذا الكتاب.",
            backCoverTitle = "عن الكتاب",
            backCoverSynopsis = "قصة ملهمة عن البحث عن الحقيقة.",
            authorBio = "كاتب ومصمم قصص.",
            editionIsbn = "ISBN 978-0-00-000000-1",
            publisherName = "YFactory Editions",
            copyrightYear = 2026,
            copyrightNotice = "© 2026 جميع الحقوق محفوظة",
            licenseType = BookLicenseType.CC_BY_4.id,
            chaptersJson = "[]",
            accountSyncStatus = "synced",
            lastExportedAt = null,
            createdAt = 1_700_000_000_000L,
            updatedAt = 1_700_000_000_000L,
        )
        val chapters = listOf(
            BookChapterData(
                index = 1,
                title = "البداية",
                subtitle = "فجر جديد",
                quote = "كل رحلة عظيمة تبدأ بخطوة.",
                body = "كان الفجر هادئاً.\n\n".repeat(30),
            ),
        )

        val html = StoryBookPdfExporter.buildPublishedBookHtml(book, chapters, embedImages = false)
        assertTrue(html.contains("dir=\"rtl\""))
        assertTrue(html.contains("lang=\"ar\""))
        assertTrue(html.contains("رحلة النور"))
        assertTrue(html.contains("ISBN 978-0-00-000000-1"))
        assertTrue(html.contains("CC BY 4.0"))
        assertTrue(html.contains("two-col")) // Magazine Feature 2-column layout
        assertTrue(html.contains("كل رحلة عظيمة تبدأ بخطوة."))
        assertTrue(html.contains("عن الكتاب"))
    }
}
