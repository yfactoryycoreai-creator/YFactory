package app.yfactory.nativeapp.data.local

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.util.LruCache
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream

/**
 * Manages generated images stored directly under context.filesDir/yfactory_images/
 * and story illustrations under context.filesDir/yfactory_stories/.
 * Never stores Base64 blobs in Room — only file paths.
 */
object LocalImageStorage {
    const val IMAGES_DIR = "yfactory_images"
    const val STORIES_DIR = "yfactory_stories"

    private val memoryCache = object : LruCache<String, Bitmap>(
        (Runtime.getRuntime().maxMemory() / 1024L / 10L).toInt().coerceAtLeast(4 * 1024),
    ) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount / 1024
    }

    fun saveImageBytes(context: Context, dirName: String, id: String, bytes: ByteArray, ext: String = "png"): Pair<String, Pair<Int, Int>> {
        val dir = File(context.filesDir, dirName).apply { mkdirs() }
        val safeId = id.replace(Regex("[^a-zA-Z0-9_-]"), "_")
        val file = File(dir, "$safeId.$ext")
        FileOutputStream(file).use { out -> out.write(bytes) }

        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        val w = bounds.outWidth.coerceAtLeast(0)
        val h = bounds.outHeight.coerceAtLeast(0)
        return file.absolutePath to (w to h)
    }

    fun deleteFileSafely(path: String?) {
        if (path.isNullOrBlank()) return
        val prefix = "$path@"
        memoryCache.snapshot().keys
            .filter { it == path || it.startsWith(prefix) }
            .forEach { memoryCache.remove(it) }
        runCatching { File(path).takeIf { it.exists() }?.delete() }
    }

    suspend fun loadBitmap(path: String?, maxDim: Int = 1024): Bitmap? = withContext(Dispatchers.IO) {
        if (path.isNullOrBlank()) return@withContext null
        val cacheKey = "$path@$maxDim"
        memoryCache.get(cacheKey)?.let { if (!it.isRecycled) return@withContext it }

        val file = File(path)
        if (!file.exists()) return@withContext null
        runCatching {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(file.absolutePath, bounds)
            var sample = 1
            val largest = maxOf(bounds.outWidth, bounds.outHeight)
            while (largest / sample > maxDim * 2 && sample < 16) {
                sample *= 2
            }
            val opts = BitmapFactory.Options().apply {
                inSampleSize = sample
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            val bmp = BitmapFactory.decodeFile(file.absolutePath, opts) ?: return@runCatching null
            memoryCache.put(cacheKey, bmp)
            bmp
        }.getOrNull()
    }

    fun loadFileAsDataUri(path: String?, maxDim: Int = 960, quality: Int = 82): String? {
        if (path.isNullOrBlank()) return null
        val file = File(path)
        if (!file.exists()) return null
        return runCatching {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(file.absolutePath, bounds)
            var sample = 1
            val largest = maxOf(bounds.outWidth, bounds.outHeight)
            while (largest / sample > maxDim && sample < 16) {
                sample *= 2
            }
            val opts = BitmapFactory.Options().apply { inSampleSize = sample }
            val bmp = BitmapFactory.decodeFile(file.absolutePath, opts) ?: return null
            val baos = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.JPEG, quality, baos)
            val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
            if (!bmp.isRecycled) bmp.recycle()
            "data:image/jpeg;base64,$b64"
        }.getOrNull()
    }

    suspend fun saveToGallery(context: Context, filePath: String, displayName: String): Result<String> =
        withContext(Dispatchers.IO) {
            runCatching {
                val src = File(filePath)
                require(src.exists()) { "Fichier image introuvable." }
                val mime = if (src.extension.lowercase() == "jpg" || src.extension.lowercase() == "jpeg") {
                    "image/jpeg"
                } else {
                    "image/png"
                }
                val safeName = displayName.replace(Regex("[^a-zA-Z0-9_-]"), "_").take(40).ifEmpty { "yfactory" }
                val values = ContentValues().apply {
                    put(MediaStore.Images.Media.DISPLAY_NAME, "$safeName.${src.extension.ifEmpty { "png" }}")
                    put(MediaStore.Images.Media.MIME_TYPE, mime)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/YFactory")
                        put(MediaStore.Images.Media.IS_PENDING, 1)
                    }
                }
                val resolver = context.contentResolver
                val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                    ?: error("Impossible de créer l'entrée dans la galerie.")
                resolver.openOutputStream(uri)?.use { out ->
                    src.inputStream().use { input -> input.copyTo(out) }
                } ?: error("Impossible d'écrire l'image.")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    values.clear()
                    values.put(MediaStore.Images.Media.IS_PENDING, 0)
                    resolver.update(uri, values, null, null)
                }
                "Enregistrée dans Pictures/YFactory"
            }
        }

    fun shareImage(context: Context, filePath: String, prompt: String? = null) {
        val file = File(filePath)
        if (!file.exists()) return
        runCatching {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val mime = if (file.extension.lowercase() == "jpg" || file.extension.lowercase() == "jpeg") {
                "image/jpeg"
            } else {
                "image/png"
            }
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = mime
                putExtra(Intent.EXTRA_STREAM, uri)
                if (!prompt.isNullOrBlank()) putExtra(Intent.EXTRA_TEXT, prompt)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "Partager l'image"))
        }
    }

    suspend fun copyUriToLocalImage(
        context: Context,
        uri: android.net.Uri,
        dirName: String = IMAGES_DIR,
        prefix: String = "picked",
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val dir = File(context.filesDir, dirName).apply { mkdirs() }
            val name = "${prefix}_${System.currentTimeMillis()}.jpg"
            val dest = File(dir, name)
            context.contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(dest).use { out -> input.copyTo(out) }
            } ?: error("Impossible de lire l'image sélectionnée.")
            require(dest.length() > 0L) { "Fichier image vide." }
            dest.absolutePath
        }
    }

    fun computeDirectoryBytes(context: Context, vararg dirNames: String): Long {
        var total = 0L
        dirNames.forEach { name ->
            val dir = File(context.filesDir, name)
            if (dir.exists()) {
                dir.walkTopDown().filter { it.isFile }.forEach { total += it.length() }
            }
        }
        return total
    }

    fun formatBytes(bytes: Long): String {
        val kb = 1024.0
        val mb = kb * 1024.0
        val gb = mb * 1024.0
        return when {
            bytes >= gb -> String.format(java.util.Locale.US, "%.2f Go", bytes / gb)
            bytes >= mb -> String.format(java.util.Locale.US, "%.1f Mo", bytes / mb)
            bytes >= kb -> String.format(java.util.Locale.US, "%.0f Ko", bytes / kb)
            else -> "$bytes o"
        }
    }
}
