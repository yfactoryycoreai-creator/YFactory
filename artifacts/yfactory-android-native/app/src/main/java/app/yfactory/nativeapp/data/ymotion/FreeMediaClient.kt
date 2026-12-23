package app.yfactory.nativeapp.data.ymotion

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

@Serializable
data class MediaCandidate(
    val url: String,
    val thumbUrl: String,
    val title: String,
    val source: String, // "wikimedia" | "nasa" | "archive" | "pexels"
    val credit: String = "",
)

/**
 * Zero-server public-domain media searcher for YMotion Documentary track.
 * Queries Wikimedia Commons, NASA Image/Video Library, Internet Archive,
 * and optionally Pexels (when user saves their own key in VaultManager).
 */
class FreeMediaClient(baseHttpClient: OkHttpClient) {
    private val json = Json { ignoreUnknownKeys = true }
    private val client: OkHttpClient = baseHttpClient.newBuilder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    suspend fun searchAll(
        query: String,
        pexelsApiKey: String? = null,
        limitPerSource: Int = 4,
    ): List<MediaCandidate> = withContext(Dispatchers.IO) {
        val clean = query.trim()
        if (clean.isEmpty()) return@withContext emptyList()
        val results = mutableListOf<MediaCandidate>()

        runCatching { searchWikimedia(clean, limitPerSource) }.onSuccess { results.addAll(it) }
        runCatching { searchNasa(clean, limitPerSource) }.onSuccess { results.addAll(it) }
        runCatching { searchInternetArchive(clean, limitPerSource) }.onSuccess { results.addAll(it) }
        if (!pexelsApiKey.isNullOrBlank()) {
            runCatching { searchPexels(clean, pexelsApiKey.trim(), limitPerSource) }.onSuccess { results.addAll(it) }
        }
        results.distinctBy { it.url }
    }

    private fun searchWikimedia(query: String, limit: Int): List<MediaCandidate> {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val url = "https://commons.wikimedia.org/w/api.php?action=query&generator=search" +
            "&gsrnamespace=6&gsrlimit=${limit * 2}&gsrsearch=$encoded" +
            "&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=1024&format=json"
        val body = getJson(url) ?: return emptyList()
        val root = json.parseToJsonElement(body).jsonObject
        val pages = root["query"]?.jsonObject?.get("pages")?.jsonObject ?: return emptyList()
        val out = mutableListOf<MediaCandidate>()
        for ((_, value) in pages) {
            if (out.size >= limit) break
            val obj = value.jsonObject
            val info = obj["imageinfo"]?.jsonArray?.firstOrNull()?.jsonObject ?: continue
            val mime = info["mime"]?.jsonPrimitive?.contentOrNull?.lowercase().orEmpty()
            if (mime.isNotEmpty() && mime != "image/jpeg" && mime != "image/png" && mime != "image/webp") continue
            val imgUrl = (info["thumburl"]?.jsonPrimitive?.contentOrNull ?: info["url"]?.jsonPrimitive?.contentOrNull)
                ?.takeIf { it.startsWith("https://") } ?: continue
            val title = obj["title"]?.jsonPrimitive?.contentOrNull
                ?.removePrefix("File:")?.replace(Regex("\\.[^.]+$"), "")?.take(80) ?: query
            val license = info["extmetadata"]?.jsonObject?.get("LicenseShortName")
                ?.jsonObject?.get("value")?.jsonPrimitive?.contentOrNull?.replace(Regex("<[^>]*>"), "").orEmpty()
            val credit = listOf("Wikimedia Commons", license).filter { it.isNotBlank() }.joinToString(" · ")
            out.add(MediaCandidate(imgUrl, imgUrl, title, "wikimedia", credit))
        }
        return out
    }

    private fun searchNasa(query: String, limit: Int): List<MediaCandidate> {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val url = "https://images-api.nasa.gov/search?q=$encoded&media_type=image&page_size=${limit.coerceAtLeast(4)}"
        val body = getJson(url) ?: return emptyList()
        val items = json.parseToJsonElement(body).jsonObject["collection"]
            ?.jsonObject?.get("items")?.jsonArray ?: return emptyList()
        val out = mutableListOf<MediaCandidate>()
        for (item in items) {
            if (out.size >= limit) break
            val obj = item.jsonObject
            val href = obj["links"]?.jsonArray?.firstOrNull {
                val r = it.jsonObject["render"]?.jsonPrimitive?.contentOrNull
                r == "image" || it.jsonObject["rel"]?.jsonPrimitive?.contentOrNull == "preview"
            }?.jsonObject?.get("href")?.jsonPrimitive?.contentOrNull
                ?.replace(Regex("^http://"), "https://")
                ?.takeIf { it.startsWith("https://") } ?: continue
            val meta = obj["data"]?.jsonArray?.firstOrNull()?.jsonObject
            val title = meta?.get("title")?.jsonPrimitive?.contentOrNull?.take(80) ?: query
            val center = meta?.get("center")?.jsonPrimitive?.contentOrNull.orEmpty()
            val credit = listOf("NASA", center).filter { it.isNotBlank() }.joinToString(" · ")
            out.add(MediaCandidate(href, href, title, "nasa", credit))
        }
        return out
    }

    private fun searchInternetArchive(query: String, limit: Int): List<MediaCandidate> {
        val safeQ = query.replace(Regex("[()\"]"), " ").trim()
        val encoded = URLEncoder.encode("($safeQ) AND mediatype:image", "UTF-8")
        val url = "https://archive.org/advancedsearch.php?q=$encoded&fl[]=identifier&fl[]=title&fl[]=creator&rows=$limit&page=1&output=json"
        val body = getJson(url) ?: return emptyList()
        val docs = json.parseToJsonElement(body).jsonObject["response"]
            ?.jsonObject?.get("docs")?.jsonArray ?: return emptyList()
        val out = mutableListOf<MediaCandidate>()
        for (doc in docs) {
            if (out.size >= limit) break
            val obj = doc.jsonObject
            val id = obj["identifier"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
            if (id.isEmpty()) continue
            val imgUrl = "https://archive.org/services/img/${URLEncoder.encode(id, "UTF-8")}"
            val title = obj["title"]?.let { el ->
                runCatching { el.jsonPrimitive.contentOrNull }.getOrNull()
                    ?: runCatching { el.jsonArray.firstOrNull()?.jsonPrimitive?.contentOrNull }.getOrNull()
            }?.take(80) ?: id
            out.add(MediaCandidate(imgUrl, imgUrl, title, "archive", "Internet Archive"))
        }
        return out
    }

    private fun searchPexels(query: String, apiKey: String, limit: Int): List<MediaCandidate> {
        val encoded = URLEncoder.encode(query, "UTF-8")
        val url = "https://api.pexels.com/v1/search?query=$encoded&per_page=$limit"
        val req = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .header("Authorization", apiKey)
            .get()
            .build()
        val body = runCatching {
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) null else resp.body?.string()
            }
        }.getOrNull() ?: return emptyList()
        val photos = json.parseToJsonElement(body).jsonObject["photos"]?.jsonArray ?: return emptyList()
        return photos.take(limit).mapNotNull { el ->
            val obj = el.jsonObject
            val src = obj["src"]?.jsonObject ?: return@mapNotNull null
            val full = (src["large"]?.jsonPrimitive?.contentOrNull ?: src["medium"]?.jsonPrimitive?.contentOrNull)
                ?.takeIf { it.startsWith("https://") } ?: return@mapNotNull null
            val thumb = src["medium"]?.jsonPrimitive?.contentOrNull?.takeIf { it.startsWith("https://") } ?: full
            val title = obj["alt"]?.jsonPrimitive?.contentOrNull?.take(80) ?: query
            val photog = obj["photographer"]?.jsonPrimitive?.contentOrNull.orEmpty()
            MediaCandidate(full, thumb, title, "pexels", if (photog.isNotBlank()) "Pexels · $photog" else "Pexels")
        }
    }

    private fun getJson(url: String): String? {
        val req = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .header("User-Agent", "YFactoryAndroid/4.0 (https://yfactory.app)")
            .get()
            .build()
        return runCatching {
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) null else resp.body?.string()
            }
        }.getOrNull()
    }
}
