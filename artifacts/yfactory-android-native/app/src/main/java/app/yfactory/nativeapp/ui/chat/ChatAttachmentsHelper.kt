package app.yfactory.nativeapp.ui.chat

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.remote.ChatAttachment
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import java.util.zip.ZipInputStream

/**
 * Converts Android Photo Picker, In-App Camera captures, document URIs, and video clips
 * into lightweight multimodal ChatAttachment objects (with live thumbnails & durations)
 * without blocking the UI thread.
 */
object ChatAttachmentsHelper {

    private const val MAX_IMAGE_DIM = 1280
    private const val MAX_VIDEO_THUMB_DIM = 420
    private const val MAX_TEXT_CHARS = 24_000

    fun createCameraImageUri(context: Context): Pair<Uri, File> {
        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
        val file = File(dir, "capture_${System.currentTimeMillis()}.jpg")
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        return uri to file
    }

    fun createCameraVideoUri(context: Context): Pair<Uri, File> {
        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
        val file = File(dir, "video_${System.currentTimeMillis()}.mp4")
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        return uri to file
    }

    private fun decodeSampledBytes(rawBytes: ByteArray, maxDim: Int): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        val largest = maxOf(bounds.outWidth, bounds.outHeight)
        while (largest / sample > maxDim * 2 && sample < 16) {
            sample *= 2
        }
        val opts = BitmapFactory.Options().apply { inSampleSize = sample }
        return BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, opts)
    }

    suspend fun loadImageFromPath(filePath: String): ChatAttachment? =
        withContext(Dispatchers.IO) {
            runCatching {
                val file = File(filePath)
                if (!file.exists()) return@runCatching null
                val rawBytes = file.readBytes()
                val bitmap = decodeSampledBytes(rawBytes, MAX_IMAGE_DIM)
                    ?: return@runCatching null
                val scaled = scaleBitmapIfNeeded(bitmap, MAX_IMAGE_DIM)
                val out = ByteArrayOutputStream()
                scaled.compress(Bitmap.CompressFormat.JPEG, 84, out)
                val jpegBytes = out.toByteArray()
                if (scaled !== bitmap) scaled.recycle()
                bitmap.recycle()
                ChatAttachment(
                    id = UUID.randomUUID().toString(),
                    kind = "image",
                    name = file.name,
                    mimeType = "image/jpeg",
                    base64Data = Base64.encodeToString(jpegBytes, Base64.NO_WRAP),
                    localPath = file.absolutePath,
                    sizeBytes = jpegBytes.size.toLong(),
                )
            }.getOrNull()
        }

    suspend fun loadVideoFromPath(filePath: String): ChatAttachment? =
        withContext(Dispatchers.IO) {
            runCatching {
                val file = File(filePath)
                if (!file.exists()) return@runCatching null
                val (thumbB64, durationMs) = extractVideoMetaFromPath(file.absolutePath)
                ChatAttachment(
                    id = UUID.randomUUID().toString(),
                    kind = "video",
                    name = file.name,
                    mimeType = "video/mp4",
                    localPath = file.absolutePath,
                    sizeBytes = file.length(),
                    thumbnailBase64 = thumbB64,
                    durationMs = durationMs,
                )
            }.getOrNull()
        }

    suspend fun loadImageAttachment(context: Context, uri: Uri): ChatAttachment? =
        withContext(Dispatchers.IO) {
            runCatching {
                val cr = context.contentResolver
                val mime = cr.getType(uri).orEmpty()
                if (mime.startsWith("video/")) {
                    return@runCatching loadVideoAttachment(context, uri)
                }
                val name = queryDisplayName(context, uri) ?: "photo.jpg"
                val rawBytes = cr.openInputStream(uri)?.use { it.readBytes() } ?: return@runCatching null
                val bitmap = decodeSampledBytes(rawBytes, MAX_IMAGE_DIM)
                    ?: return@runCatching null
                val scaled = scaleBitmapIfNeeded(bitmap, MAX_IMAGE_DIM)
                val out = ByteArrayOutputStream()
                scaled.compress(Bitmap.CompressFormat.JPEG, 82, out)
                val jpegBytes = out.toByteArray()
                if (scaled !== bitmap) scaled.recycle()
                bitmap.recycle()
                val b64 = Base64.encodeToString(jpegBytes, Base64.NO_WRAP)
                ChatAttachment(
                    id = UUID.randomUUID().toString(),
                    kind = "image",
                    name = name,
                    mimeType = "image/jpeg",
                    base64Data = b64,
                    sizeBytes = jpegBytes.size.toLong(),
                )
            }.getOrNull()
        }

    suspend fun loadVideoAttachment(context: Context, uri: Uri): ChatAttachment =
        withContext(Dispatchers.IO) {
            val cr = context.contentResolver
            val name = queryDisplayName(context, uri) ?: "video.mp4"
            val mime = cr.getType(uri)?.takeIf { it.startsWith("video/") } ?: "video/mp4"
            val size = queryFileSize(context, uri)
            val (thumbB64, durationMs) = extractVideoMetaFromUri(context, uri)
            ChatAttachment(
                id = UUID.randomUUID().toString(),
                kind = "video",
                name = name,
                mimeType = mime,
                localPath = uri.toString(),
                sizeBytes = size,
                thumbnailBase64 = thumbB64,
                durationMs = durationMs,
            )
        }

    suspend fun loadFileAttachment(context: Context, uri: Uri): ChatAttachment? =
        withContext(Dispatchers.IO) {
            runCatching {
                val cr = context.contentResolver
                val mime = cr.getType(uri).orEmpty()
                val name = queryDisplayName(context, uri) ?: "document"
                val lowerName = name.lowercase()

                if (mime.startsWith("image/")) {
                    return@runCatching loadImageAttachment(context, uri)
                }
                if (mime.startsWith("video/")) {
                    return@runCatching loadVideoAttachment(context, uri)
                }

                val rawBytes = cr.openInputStream(uri)?.use { it.readBytes() } ?: return@runCatching null
                val text = when {
                    mime == "application/pdf" || lowerName.endsWith(".pdf") ->
                        extractBestEffortPdfText(rawBytes)
                    lowerName.endsWith(".docx") ||
                        mime == "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ->
                        extractDocxText(rawBytes)
                    mime.startsWith("audio/") ||
                        lowerName.endsWith(".mp3") || lowerName.endsWith(".wav") ||
                        lowerName.endsWith(".m4a") || lowerName.endsWith(".ogg") ->
                        "[Fichier audio joint : $name (${formatFileSize(rawBytes.size.toLong())})]"
                    else ->
                        rawBytes.toString(Charsets.UTF_8)
                }.trim().take(MAX_TEXT_CHARS)

                ChatAttachment(
                    id = UUID.randomUUID().toString(),
                    kind = "file",
                    name = name,
                    mimeType = mime.ifBlank { "text/plain" },
                    textContent = text.ifBlank {
                        "[Contenu binaire non lisible directement : $name (${formatFileSize(rawBytes.size.toLong())})]"
                    },
                    localPath = uri.toString(),
                    sizeBytes = rawBytes.size.toLong(),
                )
            }.getOrNull()
        }

    fun loadVideoReference(context: Context, uri: Uri): ChatAttachment {
        val name = queryDisplayName(context, uri) ?: "video.mp4"
        val mime = context.contentResolver.getType(uri) ?: "video/mp4"
        val size = queryFileSize(context, uri)
        val (thumbB64, durationMs) = extractVideoMetaFromUri(context, uri)
        return ChatAttachment(
            id = UUID.randomUUID().toString(),
            kind = "video",
            name = name,
            mimeType = mime,
            localPath = uri.toString(),
            sizeBytes = size,
            thumbnailBase64 = thumbB64,
            durationMs = durationMs,
        )
    }

    fun createPastedTextAttachment(text: String, index: Int = 1): ChatAttachment {
        val bytes = text.toByteArray(Charsets.UTF_8)
        return ChatAttachment(
            id = UUID.randomUUID().toString(),
            kind = "file",
            name = "texte_colle_$index.txt",
            mimeType = "text/plain",
            textContent = text.take(MAX_TEXT_CHARS),
            sizeBytes = bytes.size.toLong(),
        )
    }

    fun formatFileSize(bytes: Long): String {
        if (bytes <= 0L) return ""
        return when {
            bytes < 1024L -> "$bytes o"
            bytes < 1024L * 1024L -> "${bytes / 1024L} Ko"
            else -> String.format("%.1f Mo", bytes / (1024.0 * 1024.0))
        }
    }

    fun formatDuration(durationMs: Long): String {
        if (durationMs <= 0L) return ""
        val totalSec = (durationMs / 1000L).coerceAtLeast(1L)
        val mins = totalSec / 60L
        val secs = totalSec % 60L
        return String.format("%d:%02d", mins, secs)
    }

    fun fileExtensionLabel(name: String, mimeType: String): String {
        val ext = name.substringAfterLast('.', "").uppercase().take(5)
        if (ext.isNotBlank() && ext != name.uppercase()) return ext
        return when {
            mimeType.contains("pdf") -> "PDF"
            mimeType.contains("word") -> "DOCX"
            mimeType.contains("audio") -> "AUDIO"
            mimeType.contains("video") -> "VIDEO"
            mimeType.contains("json") -> "JSON"
            else -> "TXT"
        }
    }

    private fun extractVideoMetaFromUri(context: Context, uri: Uri): Pair<String?, Long> {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(context, uri)
            extractMetaFromRetriever(retriever)
        } catch (_: Throwable) {
            null to 0L
        } finally {
            runCatching { retriever.release() }
        }
    }

    private fun extractVideoMetaFromPath(path: String): Pair<String?, Long> {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(path)
            extractMetaFromRetriever(retriever)
        } catch (_: Throwable) {
            null to 0L
        } finally {
            runCatching { retriever.release() }
        }
    }

    private fun extractMetaFromRetriever(retriever: MediaMetadataRetriever): Pair<String?, Long> {
        val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
            ?.toLongOrNull() ?: 0L
        val frame = runCatching {
            retriever.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        }.getOrNull()
        val thumbB64 = frame?.let { bmp ->
            val scaled = scaleBitmapIfNeeded(bmp, MAX_VIDEO_THUMB_DIM)
            val out = ByteArrayOutputStream()
            scaled.compress(Bitmap.CompressFormat.JPEG, 76, out)
            if (scaled !== bmp) scaled.recycle()
            bmp.recycle()
            Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        }
        return thumbB64 to durationMs
    }

    private fun extractDocxText(bytes: ByteArray): String = runCatching {
        val sb = StringBuilder()
        ZipInputStream(ByteArrayInputStream(bytes)).use { zis ->
            var entry = zis.nextEntry
            while (entry != null) {
                if (entry.name == "word/document.xml") {
                    val xml = zis.readBytes().toString(Charsets.UTF_8)
                    val clean = xml
                        .replace(Regex("</w:p>"), "\n")
                        .replace(Regex("<[^>]+>"), " ")
                        .replace(Regex("[ \\t]+"), " ")
                        .replace(Regex("\\n{3,}"), "\n\n")
                        .trim()
                    sb.append(clean)
                    break
                }
                entry = zis.nextEntry
            }
        }
        sb.toString().ifBlank { "Document DOCX joint (${formatFileSize(bytes.size.toLong())})." }
    }.getOrDefault("Document DOCX joint (${formatFileSize(bytes.size.toLong())}).")

    private fun queryDisplayName(context: Context, uri: Uri): String? =
        runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        }.getOrNull()

    private fun queryFileSize(context: Context, uri: Uri): Long =
        runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else 0L
            } ?: 0L
        }.getOrDefault(0L)

    private fun scaleBitmapIfNeeded(src: Bitmap, maxDim: Int): Bitmap {
        val w = src.width
        val h = src.height
        if (w <= maxDim && h <= maxDim) return src
        val ratio = maxDim.toFloat() / maxOf(w, h).toFloat()
        val nw = (w * ratio).toInt().coerceAtLeast(1)
        val nh = (h * ratio).toInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(src, nw, nh, true)
    }

    /**
     * Lightweight fallback text extractor for uncompressed PDF text strings (Tj/TJ)
     * without adding heavy PDFBox dependencies.
     */
    private fun extractBestEffortPdfText(bytes: ByteArray): String {
        val latin = bytes.toString(Charsets.ISO_8859_1)
        val matches = Regex("\\(([^()\\\\]{2,120})\\)\\s*Tj").findAll(latin)
            .map { it.groupValues[1].trim() }
            .filter { it.any { ch -> ch.isLetterOrDigit() } }
            .take(500)
            .toList()
        return if (matches.isNotEmpty()) {
            matches.joinToString(" ")
        } else {
            "Document PDF joint (${bytes.size / 1024} Ko). Le texte compressé nécessite un modèle multimodal ou un copier-coller."
        }
    }
}
