package app.yfactory.nativeapp.data.remote

import android.content.Context
import android.util.Base64
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.LocalImageStorage
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.model.AiProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.URLEncoder
import java.util.UUID
import java.util.concurrent.TimeUnit

data class ImageModelOption(
    val provider: AiProvider,
    val modelId: String,
    val label: String,
)

data class GeneratedImageResult(
    val id: String,
    val filePath: String,
    val width: Int,
    val height: Int,
    val providerId: String,
    val modelId: String,
)

enum class ImageAspectRatio(val id: String, val label: String, val openAiSize: String, val width: Int, val height: Int) {
    SQUARE("1:1", "1:1", "1024x1024", 1024, 1024),
    LANDSCAPE("16:9", "16:9", "1536x1024", 1344, 768),
    PORTRAIT("9:16", "9:16", "1024x1536", 768, 1344),
    STANDARD("4:3", "4:3", "1536x1024", 1152, 896),
    TALL("3:4", "3:4", "1024x1536", 896, 1152),
}

enum class ImageStylePreset(val id: String, val label: String, val promptSuffix: String) {
    NONE("none", "Libre", ""),
    PHOTOREALISTIC("photo", "Photorealiste", "photorealistic photography, natural lighting, ultra detailed, 8k, crisp focus"),
    CINEMATIC("cinematic", "Cinématique", "cinematic film still, dramatic lighting, shallow depth of field, color graded"),
    ILLUSTRATION("illustration", "Illustration", "editorial book illustration, rich colors, clean brushwork, expressive composition"),
    ANIME("anime", "Anime", "high-quality anime art style, vibrant lighting, crisp linework"),
    RENDER_3D("3d", "3D Render", "octane 3D render, soft global illumination, stylized materials, clean depth"),
    MINIMALIST("minimalist", "Minimaliste", "clean minimalist aesthetic, balanced negative space, refined modern palette"),
}

/**
 * Direct Zero-Server BYOK image generator running via OkHttp straight from Android.
 * Supports Gemini native image generation, Imagen :predict, OpenAI /images/generations,
 * OpenRouter multimodal chat/images, Cloudflare Workers AI, Stability AI, BFL,
 * and OpenAI-compatible image gateways.
 */
class ImageGenerationClient(
    private val context: Context,
    private val vaultManager: VaultManager,
    private val providerRouter: AiProviderRouter,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val imageHttp: OkHttpClient = providerRouter.httpClient.newBuilder()
        .callTimeout(90, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .build()

    fun availableImageModels(
        settings: AppSettings,
        configuredProviders: Set<String>,
    ): List<ImageModelOption> {
        val options = mutableListOf<ImageModelOption>()
        AiProvider.imageProviders.forEach { provider ->
            val hasKey = provider.id in configuredProviders ||
                (provider == AiProvider.CUSTOM && settings.effectiveBaseUrl(provider).isNotBlank())
            if (!hasKey) return@forEach

            val customImageModels = settings.customModels[provider.id].orEmpty()
                .filter { isLikelyImageModel(it) }
            val defaults = provider.defaultImageModels
            val models = (customImageModels + defaults).distinct()
            models.forEach { modelId ->
                options += ImageModelOption(
                    provider = provider,
                    modelId = modelId,
                    label = "${provider.shortName} · $modelId",
                )
            }
        }
        return options
    }

    fun isLikelyImageModel(modelId: String): Boolean {
        val lower = modelId.lowercase()
        return listOf("image", "imagen", "flux", "dall-e", "dalle", "sd", "seedream", "cogview", "wanx", "banana")
            .any { it in lower }
    }

    suspend fun generateImage(
        provider: AiProvider,
        modelId: String,
        prompt: String,
        aspectRatio: ImageAspectRatio,
        style: ImageStylePreset,
        settings: AppSettings,
        targetDir: String = LocalImageStorage.IMAGES_DIR,
    ): Result<GeneratedImageResult> = withContext(Dispatchers.IO) {
        val apiKey = vaultManager.getApiKey(provider.id)
        if (apiKey.isNullOrBlank() && provider != AiProvider.CUSTOM) {
            return@withContext Result.failure(
                IllegalStateException("Aucune clé API configurée pour ${provider.displayName}. Ouvrez Provider Center."),
            )
        }
        val cleanModel = modelId.trim().ifEmpty { provider.defaultImageModels.firstOrNull().orEmpty() }
        if (cleanModel.isEmpty()) {
            return@withContext Result.failure(
                IllegalStateException("Aucun modèle image sélectionné pour ${provider.displayName}."),
            )
        }
        val fullPrompt = buildPrompt(prompt, style, aspectRatio)
        val baseUrl = settings.effectiveBaseUrl(provider).trim().trimEnd('/')

        val bytesResult = when (provider) {
            AiProvider.GEMINI, AiProvider.GOOGLE -> generateViaGeminiOrImagen(
                baseUrl = baseUrl.ifEmpty { provider.defaultBaseUrl },
                apiKey = apiKey.orEmpty(),
                modelId = cleanModel,
                prompt = fullPrompt,
                aspectRatio = aspectRatio,
            )
            AiProvider.OPENAI -> generateViaOpenAiCompatible(
                providerName = provider.displayName,
                baseUrl = baseUrl.ifEmpty { provider.defaultBaseUrl },
                apiKey = apiKey,
                modelId = cleanModel,
                prompt = fullPrompt,
                aspectRatio = aspectRatio,
                isOpenAi = true,
            )
            AiProvider.OPENROUTER -> generateViaOpenRouter(
                baseUrl = baseUrl.ifEmpty { provider.defaultBaseUrl },
                apiKey = apiKey.orEmpty(),
                modelId = cleanModel,
                prompt = fullPrompt,
                aspectRatio = aspectRatio,
            )
            AiProvider.CLOUDFLARE -> generateViaCloudflare(
                baseUrl = baseUrl.ifEmpty { provider.defaultBaseUrl },
                rawKey = apiKey.orEmpty(),
                modelId = cleanModel,
                prompt = fullPrompt,
            )
            AiProvider.STABILITY_AI -> generateViaStability(
                apiKey = apiKey.orEmpty(),
                prompt = fullPrompt,
                aspectRatio = aspectRatio,
            )
            else -> generateViaOpenAiCompatible(
                providerName = provider.displayName,
                baseUrl = baseUrl.ifEmpty { provider.defaultBaseUrl },
                apiKey = apiKey,
                modelId = cleanModel,
                prompt = fullPrompt,
                aspectRatio = aspectRatio,
                isOpenAi = false,
            )
        }

        bytesResult.mapCatching { (bytes, ext) ->
            val id = UUID.randomUUID().toString()
            val (path, dims) = LocalImageStorage.saveImageBytes(context, targetDir, id, bytes, ext)
            GeneratedImageResult(
                id = id,
                filePath = path,
                width = dims.first,
                height = dims.second,
                providerId = provider.id,
                modelId = cleanModel,
            )
        }
    }

    private fun buildPrompt(prompt: String, style: ImageStylePreset, aspectRatio: ImageAspectRatio): String {
        val parts = mutableListOf(prompt.trim())
        if (style.promptSuffix.isNotBlank()) parts += style.promptSuffix
        parts += "aspect ratio ${aspectRatio.id}, single cohesive scene, no collage, no watermark"
        return parts.joinToString(", ")
    }

    private fun generateViaGeminiOrImagen(
        baseUrl: String,
        apiKey: String,
        modelId: String,
        prompt: String,
        aspectRatio: ImageAspectRatio,
    ): Result<Pair<ByteArray, String>> {
        val isImagen = modelId.lowercase().startsWith("imagen")
        val primary = if (isImagen) {
            callImagenPredict(baseUrl, apiKey, modelId, prompt, aspectRatio)
        } else {
            callGeminiNativeImage(baseUrl, apiKey, modelId, prompt)
        }
        if (primary.isSuccess) return primary

        // Clean fallback between Imagen and Gemini native image model
        val fallback = if (isImagen) {
            callGeminiNativeImage(baseUrl, apiKey, "gemini-2.5-flash-image", prompt)
        } else {
            callImagenPredict(baseUrl, apiKey, "imagen-3.0-generate-002", prompt, aspectRatio)
        }
        return if (fallback.isSuccess) fallback else primary
    }

    private fun callGeminiNativeImage(
        baseUrl: String,
        apiKey: String,
        modelId: String,
        prompt: String,
    ): Result<Pair<ByteArray, String>> = runCatching {
        val encodedModel = URLEncoder.encode(modelId.removePrefix("models/").trim(), "UTF-8")
        val encodedKey = URLEncoder.encode(apiKey.trim(), "UTF-8")
        val url = "$baseUrl/models/$encodedModel:generateContent?key=$encodedKey"
        val body = buildJsonObject {
            put(
                "contents",
                buildJsonArray {
                    addJsonObject {
                        put("role", "user")
                        put(
                            "parts",
                            buildJsonArray {
                                addJsonObject { put("text", prompt) }
                            },
                        )
                    }
                },
            )
            put(
                "generationConfig",
                buildJsonObject {
                    put(
                        "responseModalities",
                        buildJsonArray {
                            add("TEXT")
                            add("IMAGE")
                        },
                    )
                },
            )
        }.toString()

        val req = Request.Builder().url(url).post(body.toRequestBody(jsonMedia)).build()
        imageHttp.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                error(HttpErrorFormatter.formatHttpError("Google Gemini", resp.code, text))
            }
            val root = json.parseToJsonElement(text).jsonObject
            val parts = root["candidates"]?.jsonArray
                ?.firstOrNull()?.jsonObject
                ?.get("content")?.jsonObject
                ?.get("parts")?.jsonArray
                ?: error("Aucune image retournée par Gemini ($modelId).")
            for (part in parts) {
                val inline = part.jsonObject["inlineData"]?.jsonObject ?: part.jsonObject["inline_data"]?.jsonObject
                val b64 = inline?.get("data")?.jsonPrimitive?.contentOrNull
                if (!b64.isNullOrBlank()) {
                    val mime = inline["mimeType"]?.jsonPrimitive?.contentOrNull.orEmpty()
                    val ext = if (mime.contains("jpeg") || mime.contains("jpg")) "jpg" else "png"
                    return@runCatching Base64.decode(b64, Base64.DEFAULT) to ext
                }
            }
            error("Le modèle $modelId n'a pas renvoyé de données image.")
        }
    }

    private fun callImagenPredict(
        baseUrl: String,
        apiKey: String,
        modelId: String,
        prompt: String,
        aspectRatio: ImageAspectRatio,
    ): Result<Pair<ByteArray, String>> = runCatching {
        val encodedModel = URLEncoder.encode(modelId.removePrefix("models/").trim(), "UTF-8")
        val encodedKey = URLEncoder.encode(apiKey.trim(), "UTF-8")
        val url = "$baseUrl/models/$encodedModel:predict?key=$encodedKey"
        val body = buildJsonObject {
            put(
                "instances",
                buildJsonArray {
                    addJsonObject { put("prompt", prompt) }
                },
            )
            put(
                "parameters",
                buildJsonObject {
                    put("sampleCount", 1)
                    put("aspectRatio", aspectRatio.id)
                },
            )
        }.toString()

        val req = Request.Builder().url(url).post(body.toRequestBody(jsonMedia)).build()
        imageHttp.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                error(HttpErrorFormatter.formatHttpError("Google Imagen", resp.code, text))
            }
            val root = json.parseToJsonElement(text).jsonObject
            val pred = root["predictions"]?.jsonArray?.firstOrNull()?.jsonObject
                ?: error("Aucune image retournée par Imagen.")
            val b64 = pred["bytesBase64Encoded"]?.jsonPrimitive?.contentOrNull
                ?: error("Image Imagen vide.")
            val mime = pred["mimeType"]?.jsonPrimitive?.contentOrNull.orEmpty()
            val ext = if (mime.contains("jpeg") || mime.contains("jpg")) "jpg" else "png"
            Base64.decode(b64, Base64.DEFAULT) to ext
        }
    }

    private fun generateViaOpenAiCompatible(
        providerName: String,
        baseUrl: String,
        apiKey: String?,
        modelId: String,
        prompt: String,
        aspectRatio: ImageAspectRatio,
        isOpenAi: Boolean,
    ): Result<Pair<ByteArray, String>> = runCatching {
        if (baseUrl.isBlank()) error("URL de base manquante pour $providerName.")
        val url = "${baseUrl.trimEnd('/')}/images/generations"
        val body = buildJsonObject {
            put("model", modelId)
            put("prompt", prompt)
            put("n", 1)
            val size = if (isOpenAi && modelId.startsWith("dall-e-3")) {
                when (aspectRatio) {
                    ImageAspectRatio.LANDSCAPE, ImageAspectRatio.STANDARD -> "1792x1024"
                    ImageAspectRatio.PORTRAIT, ImageAspectRatio.TALL -> "1024x1792"
                    ImageAspectRatio.SQUARE -> "1024x1024"
                }
            } else {
                aspectRatio.openAiSize
            }
            put("size", size)
            if (!isOpenAi || !modelId.startsWith("gpt-image")) {
                put("response_format", "b64_json")
            }
        }.toString()

        val reqBuilder = Request.Builder().url(url).post(body.toRequestBody(jsonMedia))
        if (!apiKey.isNullOrBlank()) {
            reqBuilder.header("Authorization", "Bearer ${apiKey.trim()}")
        }
        imageHttp.newCall(reqBuilder.build()).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                error(HttpErrorFormatter.formatHttpError(providerName, resp.code, text))
            }
            val root = json.parseToJsonElement(text).jsonObject
            val item = root["data"]?.jsonArray?.firstOrNull()?.jsonObject
                ?: error("Aucune image retournée par $providerName.")
            val b64 = item["b64_json"]?.jsonPrimitive?.contentOrNull
            if (!b64.isNullOrBlank()) {
                return@runCatching Base64.decode(b64, Base64.DEFAULT) to "png"
            }
            val imageUrl = item["url"]?.jsonPrimitive?.contentOrNull
            if (!imageUrl.isNullOrBlank()) {
                return@runCatching downloadBytes(imageUrl)
            }
            error("Réponse image vide depuis $providerName.")
        }
    }

    private fun generateViaOpenRouter(
        baseUrl: String,
        apiKey: String,
        modelId: String,
        prompt: String,
        aspectRatio: ImageAspectRatio,
    ): Result<Pair<ByteArray, String>> {
        val chatTry = runCatching {
            val url = "${baseUrl.trimEnd('/')}/chat/completions"
            val body = buildJsonObject {
                put("model", modelId)
                put("modalities", buildJsonArray { add("image"); add("text") })
                put(
                    "messages",
                    buildJsonArray {
                        addJsonObject {
                            put("role", "user")
                            put("content", prompt)
                        }
                    },
                )
            }.toString()
            val req = Request.Builder()
                .url(url)
                .post(body.toRequestBody(jsonMedia))
                .header("Authorization", "Bearer ${apiKey.trim()}")
                .header("HTTP-Referer", "https://yfactory.app")
                .header("X-Title", "YFactory Android")
                .build()
            imageHttp.newCall(req).execute().use { resp ->
                val text = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) error(HttpErrorFormatter.formatHttpError("OpenRouter", resp.code, text))
                val root = json.parseToJsonElement(text).jsonObject
                val msg = root["choices"]?.jsonArray?.firstOrNull()?.jsonObject?.get("message")?.jsonObject
                val imagesArr = msg?.get("images")?.jsonArray
                val dataUrl = imagesArr?.firstOrNull()?.jsonObject
                    ?.get("image_url")?.jsonObject
                    ?.get("url")?.jsonPrimitive?.contentOrNull
                    ?: msg?.get("content")?.jsonPrimitive?.contentOrNull?.let { extractDataUrl(it) }
                    ?: error("Aucune image retournée par OpenRouter.")
                decodeDataUrl(dataUrl)
            }
        }
        if (chatTry.isSuccess) return chatTry
        return generateViaOpenAiCompatible("OpenRouter", baseUrl, apiKey, modelId, prompt, aspectRatio, false)
    }

    private fun generateViaCloudflare(
        baseUrl: String,
        rawKey: String,
        modelId: String,
        prompt: String,
    ): Result<Pair<ByteArray, String>> = runCatching {
        val cf = providerRouter.parseCloudflareCredential(rawKey)
            ?: error("Format Cloudflare invalide. Utilisez accountId:apiToken.")
        val root = baseUrl.removeSuffix("/ai/v1").trimEnd('/')
        val url = "$root/accounts/${cf.accountId}/ai/run/$modelId"
        val body = buildJsonObject { put("prompt", prompt) }.toString()
        val req = Request.Builder()
            .url(url)
            .post(body.toRequestBody(jsonMedia))
            .header("Authorization", "Bearer ${cf.apiToken}")
            .build()
        imageHttp.newCall(req).execute().use { resp ->
            val contentType = resp.header("Content-Type").orEmpty().lowercase()
            if (!resp.isSuccessful) {
                error(HttpErrorFormatter.formatHttpError("Cloudflare", resp.code, resp.body?.string()))
            }
            if (contentType.startsWith("image/")) {
                val bytes = resp.body?.bytes() ?: error("Image Cloudflare vide.")
                val ext = if (contentType.contains("jpeg")) "jpg" else "png"
                return@runCatching bytes to ext
            }
            val text = resp.body?.string().orEmpty()
            val b64 = json.parseToJsonElement(text).jsonObject["result"]?.jsonObject
                ?.get("image")?.jsonPrimitive?.contentOrNull
                ?: error("Réponse Cloudflare sans image.")
            Base64.decode(b64, Base64.DEFAULT) to "png"
        }
    }

    private fun generateViaStability(
        apiKey: String,
        prompt: String,
        aspectRatio: ImageAspectRatio,
    ): Result<Pair<ByteArray, String>> = runCatching {
        val form = okhttp3.MultipartBody.Builder()
            .setType(okhttp3.MultipartBody.FORM)
            .addFormDataPart("prompt", prompt)
            .addFormDataPart("aspect_ratio", aspectRatio.id)
            .addFormDataPart("output_format", "png")
            .build()
        val req = Request.Builder()
            .url("https://api.stability.ai/v2beta/stable-image/generate/core")
            .header("Authorization", "Bearer ${apiKey.trim()}")
            .header("Accept", "image/*")
            .post(form)
            .build()
        imageHttp.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                error(HttpErrorFormatter.formatHttpError("Stability AI", resp.code, resp.body?.string()))
            }
            val bytes = resp.body?.bytes() ?: error("Image Stability vide.")
            bytes to "png"
        }
    }

    private fun downloadBytes(url: String): Pair<ByteArray, String> {
        val req = Request.Builder().url(url).get().build()
        imageHttp.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) error("Impossible de télécharger l'image (HTTP ${resp.code}).")
            val ct = resp.header("Content-Type").orEmpty().lowercase()
            val ext = if (ct.contains("jpeg") || ct.contains("jpg")) "jpg" else "png"
            val bytes = resp.body?.bytes() ?: error("Téléchargement image vide.")
            return bytes to ext
        }
    }

    private fun extractDataUrl(text: String): String? {
        val match = Regex("data:image/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+").find(text)
        return match?.value
    }

    private fun decodeDataUrl(dataUrl: String): Pair<ByteArray, String> {
        val comma = dataUrl.indexOf(',')
        if (comma < 0) error("Data URL image invalide.")
        val header = dataUrl.substring(0, comma).lowercase()
        val ext = if (header.contains("jpeg") || header.contains("jpg")) "jpg" else "png"
        val b64 = dataUrl.substring(comma + 1)
        return Base64.decode(b64, Base64.DEFAULT) to ext
    }
}
