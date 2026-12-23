package app.yfactory.nativeapp.ui.workspaces

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.local.StoryEntity
import app.yfactory.nativeapp.data.model.StoryChapter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import java.nio.charset.StandardCharsets
import java.util.Locale
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

@Serializable
private data class StoryZipSceneMeta(
    val sceneNumber: Int,
    val title: String,
    val narration: String,
    val imagePrompt: String,
    val negativePrompt: String,
    val motionPrompt: String,
    val imageFile: String? = null,
)

@Serializable
private data class StoryZipManifest(
    val app: String = "YFactory",
    val storyId: String,
    val title: String,
    val topic: String,
    val genre: String,
    val language: String,
    val visualStyle: String,
    val totalScenes: Int,
    val createdAt: Long,
    val scenes: List<StoryZipSceneMeta>,
)

/**
 * Pure Kotlin ZIP packager using java.util.zip.ZipOutputStream.
 * Bundles:
 *  - images/scene_001.png (or .jpg/.webp), images/cover.*
 *  - narration.md
 *  - narration.txt (UTF-8)
 *  - motion_prompts.txt
 *  - story_metadata.json
 */
object StoryZipExporter {
    private val json = Json { prettyPrint = true; encodeDefaults = true }

    fun safeZipFilename(title: String): String {
        val base = title
            .replace(Regex("[^a-zA-Z0-9\\u0600-\\u06FF_-]+"), "_")
            .trim('_')
            .take(40)
            .ifBlank { "yfactory_story" }
        return "${base}.zip"
    }

    fun writeStoryZip(
        story: StoryEntity,
        chapters: List<StoryChapter>,
        output: OutputStream,
        onProgress: (completed: Int, total: Int) -> Unit = { _, _ -> },
    ) {
        val total = chapters.size.coerceAtLeast(1)
        val sorted = chapters.sortedBy { it.effectiveOrder }
        val metaScenes = mutableListOf<StoryZipSceneMeta>()

        ZipOutputStream(output).use { zip ->
            // Optional cover artwork
            story.coverImagePath?.let { coverPath ->
                val f = File(coverPath)
                if (f.exists() && f.length() > 0L) {
                    val ext = f.extension.lowercase(Locale.US).ifBlank { "png" }
                    zip.putNextEntry(ZipEntry("images/cover.$ext"))
                    f.inputStream().use { it.copyTo(zip) }
                    zip.closeEntry()
                }
            }

            // Scene images
            sorted.forEachIndexed { idx, ch ->
                val num = String.format(Locale.US, "%03d", idx + 1)
                var imageEntryName: String? = null
                ch.imagePath?.let { path ->
                    val f = File(path)
                    if (f.exists() && f.length() > 0L) {
                        val ext = f.extension.lowercase(Locale.US).ifBlank { "png" }
                        imageEntryName = "images/scene_$num.$ext"
                        zip.putNextEntry(ZipEntry(imageEntryName))
                        f.inputStream().use { it.copyTo(zip) }
                        zip.closeEntry()
                    }
                }
                metaScenes += StoryZipSceneMeta(
                    sceneNumber = idx + 1,
                    title = ch.title,
                    narration = ch.text,
                    imagePrompt = ch.imagePrompt,
                    negativePrompt = ch.negativePrompt,
                    motionPrompt = ch.motionPrompt,
                    imageFile = imageEntryName,
                )
                onProgress(idx + 1, total)
            }

            // narration.md
            val md = buildNarrationMarkdown(story, sorted)
            zip.putNextEntry(ZipEntry("narration.md"))
            zip.write(md.toByteArray(StandardCharsets.UTF_8))
            zip.closeEntry()

            // narration.txt
            val txt = buildNarrationPlainText(story, sorted)
            zip.putNextEntry(ZipEntry("narration.txt"))
            zip.write(txt.toByteArray(StandardCharsets.UTF_8))
            zip.closeEntry()

            // motion_prompts.txt
            val motion = buildMotionPromptsText(story, sorted)
            zip.putNextEntry(ZipEntry("motion_prompts.txt"))
            zip.write(motion.toByteArray(StandardCharsets.UTF_8))
            zip.closeEntry()

            // story_metadata.json
            val manifest = StoryZipManifest(
                storyId = story.id,
                title = story.title,
                topic = story.topic,
                genre = story.genre,
                language = story.language,
                visualStyle = story.visualStyle,
                totalScenes = sorted.size,
                createdAt = story.createdAt,
                scenes = metaScenes,
            )
            zip.putNextEntry(ZipEntry("story_metadata.json"))
            zip.write(json.encodeToString(manifest).toByteArray(StandardCharsets.UTF_8))
            zip.closeEntry()
        }
    }

    /** Pure JVM helper for unit tests. */
    fun buildZipBytes(story: StoryEntity, chapters: List<StoryChapter>): ByteArray {
        val baos = ByteArrayOutputStream()
        writeStoryZip(story, chapters, baos)
        return baos.toByteArray()
    }

    fun buildNarrationMarkdown(story: StoryEntity, chapters: List<StoryChapter>): String = buildString {
        appendLine("# ${story.title}")
        appendLine()
        appendLine("- Genre : ${story.genre}")
        appendLine("- Langue : ${story.language}")
        appendLine("- Scènes : ${chapters.size}")
        appendLine()
        appendLine("---")
        appendLine()
        chapters.forEachIndexed { idx, ch ->
            val num = String.format(Locale.US, "%03d", idx + 1)
            appendLine("## Scène $num — ${ch.title}")
            appendLine()
            appendLine(ch.text.trim())
            appendLine()
        }
    }

    fun buildNarrationPlainText(story: StoryEntity, chapters: List<StoryChapter>): String = buildString {
        appendLine(story.title)
        appendLine("=".repeat(story.title.length.coerceIn(10, 48)))
        appendLine()
        chapters.forEachIndexed { idx, ch ->
            val num = String.format(Locale.US, "%03d", idx + 1)
            appendLine("[$num] ${ch.title}")
            appendLine(ch.text.trim())
            appendLine()
        }
    }

    fun buildMotionPromptsText(story: StoryEntity, chapters: List<StoryChapter>): String = buildString {
        appendLine("YFactory — Motion & Negative Prompts")
        appendLine("Story: ${story.title}")
        appendLine("Total scenes: ${chapters.size}")
        appendLine()
        chapters.forEachIndexed { idx, ch ->
            val num = String.format(Locale.US, "%03d", idx + 1)
            appendLine("--- Scene $num: ${ch.title} ---")
            appendLine("IMAGE PROMPT: ${ch.imagePrompt}")
            appendLine("NEGATIVE PROMPT: ${ch.negativePrompt}")
            appendLine("MOTION PROMPT: ${ch.motionPrompt}")
            appendLine()
        }
    }

    suspend fun exportToUri(
        context: Context,
        story: StoryEntity,
        chapters: List<StoryChapter>,
        uri: Uri,
        onProgress: (completed: Int, total: Int) -> Unit = { _, _ -> },
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            context.contentResolver.openOutputStream(uri)?.use { out ->
                writeStoryZip(story, chapters, out, onProgress)
            } ?: error("Impossible d'ouvrir la destination ZIP.")
            safeZipFilename(story.title)
        }
    }

    suspend fun createShareableZipAndShare(
        context: Context,
        story: StoryEntity,
        chapters: List<StoryChapter>,
        onProgress: (completed: Int, total: Int) -> Unit = { _, _ -> },
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
            val filename = safeZipFilename(story.title)
            val dest = File(exportDir, filename)
            FileOutputStream(dest).use { out ->
                writeStoryZip(story, chapters, out, onProgress)
            }
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", dest)
            withContext(Dispatchers.Main) {
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "application/zip"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_TITLE, filename)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                context.startActivity(Intent.createChooser(intent, "Exporter l'histoire en ZIP"))
            }
            filename
        }
    }
}
