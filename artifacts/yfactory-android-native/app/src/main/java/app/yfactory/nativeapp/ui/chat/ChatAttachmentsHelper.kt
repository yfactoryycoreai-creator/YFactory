package app.yfactory.nativeapp.ui.chat

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.remote.ChatAttachment
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID

/**
 * Converts Android Photo Picker, Camera captures, document URIs, and video clips
 * into lightweight multimodal ChatAttachment objects without blocking the UI thread.
 */
object ChatAttachmentsHelper {

    private const val MAX_IMAGE_DIM = 1280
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

    suspend fun loadImageAttachment(context: Context, uri: Uri): ChatAttachment? =
        withContext(Dispatchers.IO) {
            runCatching {
                val cr = context.contentResolver
                val mime = cr.getType(uri)?.takeIf { it.startsWith("image/") } ?: "image/jpeg"
                val name = queryDisplayName(context, uri) ?: "photo.jpg"
                val rawBytes = cr.openInputStream(uri)?.use { it.readBytes() } ?: return@runCatching null
                val bitmap = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size)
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
                    return@runCatching ChatAttachment(
                        id = UUID.randomUUID().toString(),
                        kind = "video",
                        name = name,
                        mimeType = mime,
                        localPath = uri.toString(),
                    )
                }

                val rawBytes = cr.openInputStream(uri)?.use { it.readBytes() } ?: return@runCatching null
                val text = if (mime == "application/pdf" || lowerName.endsWith(".pdf")) {
                    extractBestEffortPdfText(rawBytes)
                } else {
                    rawBytes.toString(Charsets.UTF_8)
                }.trim().take(MAX_TEXT_CHARS)

                ChatAttachment(
                    id = UUID.randomUUID().toString(),
                    kind = "file",
                    name = name,
                    mimeType = mime.ifBlank { "text/plain" },
                    textContent = text.ifBlank { "[Contenu binaire non lisible directement : $name (${rawBytes.size} octets)]" },
                    sizeBytes = rawBytes.size.toLong(),
                )
            }.getOrNull()
        }

    fun loadVideoReference(context: Context, uri: Uri): ChatAttachment {
        val name = queryDisplayName(context, uri) ?: "video.mp4"
        val mime = context.contentResolver.getType(uri) ?: "video/mp4"
        return ChatAttachment(
            id = UUID.randomUUID().toString(),
            kind = "video",
            name = name,
            mimeType = mime,
            localPath = uri.toString(),
        )
    }

    private fun queryDisplayName(context: Context, uri: Uri): String? =
        runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        }.getOrNull()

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
