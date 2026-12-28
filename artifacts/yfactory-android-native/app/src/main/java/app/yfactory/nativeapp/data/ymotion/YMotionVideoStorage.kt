package app.yfactory.nativeapp.data.ymotion

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File
import java.util.UUID

/**
 * Durable non-cache video storage for YMotion Studio on Android.
 * ALWAYS writes to `context.filesDir/ymotion_videos/` — NEVER `cacheDir` where Android evicts files on exit.
 */
object YMotionVideoStorage {

    const val DIR_NAME = "ymotion_videos"

    fun videosDir(context: Context): File {
        val dir = File(context.filesDir, DIR_NAME)
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    fun resolvePermanentFile(context: Context, fileName: String): File =
        File(videosDir(context), fileName)

    fun saveVideoBytes(
        context: Context,
        bytes: ByteArray,
        extension: String = "mp4",
    ): File {
        val safeExt = extension.lowercase().filter { it.isLetterOrDigit() }.ifBlank { "mp4" }
        val file = File(videosDir(context), "ym_${UUID.randomUUID().toString().take(12)}.$safeExt")
        file.writeBytes(bytes)
        return file
    }

    fun saveHtmlMotion(
        context: Context,
        html: String,
        idPrefix: String = "ym",
    ): File {
        val file = File(videosDir(context), "${idPrefix}_${UUID.randomUUID().toString().take(12)}.html")
        file.writeText(html, Charsets.UTF_8)
        return file
    }

    fun readHtmlFile(filePath: String?): String? {
        if (filePath.isNullOrBlank()) return null
        return runCatching {
            val f = File(filePath)
            if (f.exists() && f.isFile) f.readText(Charsets.UTF_8) else null
        }.getOrNull()
    }

    fun importVideoFromUri(
        context: Context,
        sourceUri: Uri,
        extension: String = "mp4",
    ): File? {
        return runCatching {
            val safeExt = extension.lowercase().filter { it.isLetterOrDigit() }.ifBlank { "mp4" }
            val dest = File(videosDir(context), "imp_${UUID.randomUUID().toString().take(12)}.$safeExt")
            context.contentResolver.openInputStream(sourceUri)?.use { input ->
                dest.outputStream().use { output ->
                    input.copyTo(output)
                }
            } ?: return null
            dest
        }.getOrNull()
    }

    /**
     * Optional 1-tap Save to Gallery into `Movies/YFactory` via MediaStore.
     */
    fun saveToGallery(
        context: Context,
        sourceFile: File,
        displayTitle: String,
        mimeType: String = "video/mp4",
    ): Uri? {
        if (!sourceFile.exists()) return null
        val safeName = displayTitle
            .replace(Regex("[^a-zA-Z0-9\\u0600-\\u06FF_-]+"), "_")
            .trim('_')
            .take(48)
            .ifBlank { "YMotion_Video" }
        val ext = if (mimeType.contains("webm", ignoreCase = true)) "webm" else "mp4"
        val values = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, "$safeName.$ext")
            put(MediaStore.Video.Media.MIME_TYPE, mimeType)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/YFactory")
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
        }
        val resolver = context.contentResolver
        val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: return null
        return runCatching {
            resolver.openOutputStream(uri)?.use { out ->
                sourceFile.inputStream().use { inp -> inp.copyTo(out) }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val done = ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }
                resolver.update(uri, done, null, null)
            }
            uri
        }.getOrElse {
            resolver.delete(uri, null, null)
            null
        }
    }

    fun buildShareIntent(context: Context, file: File, mimeType: String = "video/mp4", title: String = "YMotion"): Intent {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        return Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

    fun deletePermanentFile(filePath: String?) {
        if (filePath.isNullOrBlank()) return
        runCatching {
            val f = File(filePath)
            if (f.exists()) f.delete()
        }
    }
}
