package app.yfactory.nativeapp.data.model

import kotlinx.serialization.Serializable

@Serializable
enum class CatalogProtocol(val id: String, val label: String) {
    OPENAI("openai", "OpenAI"),
    ANTHROPIC("anthropic", "Anthropic"),
    GEMINI("gemini", "Gemini");

    companion object {
        fun fromId(id: String?): CatalogProtocol =
            entries.firstOrNull { it.id.equals(id?.trim(), ignoreCase = true) } ?: OPENAI
    }
}

data class CatalogProvider(
    val id: String,
    val name: String,
    val shortDescription: String,
    val role: String,
    val capabilities: List<String>,
    val accessTypes: List<String>,
    val chatAdapterReady: Boolean,
    val apiBaseUrl: String?,
    val chatEndpoint: String?,
    val authMethod: String?,
    val apiKeyUrl: String?,
    val docsUrl: String?,
    val pricingSummary: String,
    val verifiedOfficial: Boolean,
) {
    val supportsChat: Boolean get() = "chat" in capabilities
    val supportsCode: Boolean get() = "code" in capabilities
    val supportsImage: Boolean get() = "image_generation" in capabilities || "image_editing" in capabilities
    val supportsStorage: Boolean get() = "storage" in capabilities
    val hasFreeTier: Boolean get() = "free" in accessTypes || "free_tier" in accessTypes
    val isPaid: Boolean get() = "paid" in accessTypes || "paid_open_weights" in accessTypes
    val protocol: CatalogProtocol
        get() = when (id) {
            "gemini", "google" -> CatalogProtocol.GEMINI
            "anthropic" -> CatalogProtocol.ANTHROPIC
            else -> CatalogProtocol.OPENAI
        }
    val keyPlaceholder: String
        get() = when (id) {
            "gemini", "google" -> "AIza..."
            "openai" -> "sk-..."
            "anthropic" -> "sk-ant-..."
            "openrouter" -> "sk-or-v1-..."
            "groq" -> "gsk_..."
            "xai" -> "xai-..."
            "perplexity" -> "pplx-..."
            "cloudflare" -> "accountId:apiToken"
            "cloudinary" -> "cloud_name:api_key:api_secret"
            "nvidia" -> "nvapi-..."
            "huggingface" -> "hf_..."
            "fireworks-ai" -> "fw_..."
            "replicate" -> "r8_..."
            "fal" -> "key_id:key_secret"
            else -> "Clé API $name..."
        }
}

data class CatalogModel(
    val id: String,
    val providerId: String,
    val modelName: String,
    val modelId: String,
    val category: String,
    val capabilities: List<String>,
    val accessType: String,
    val availability: String,
) {
    val isFree: Boolean get() = accessType == "free" || accessType == "free_tier"
    val isActive: Boolean get() = availability == "active" || availability == "pending_verification"
}

/**
 * Exact 1:1 non-video Provider Center catalog mirrored from
 * artifacts/yfactory/src/lib/browserProviderCatalog.ts (READ-ONLY blueprint).
 * Zero video-generation-only providers included.
 */
object ProviderCatalog {

    val ALL_PROVIDERS: List<CatalogProvider> = listOf(
        CatalogProvider(id = "cloudinary", name = "Cloudinary", shortDescription = "Cloud media storage for My Stories scenes, book assets, and direct uploads.", role = "first_party_api", capabilities = listOf("storage"), accessTypes = listOf("free_tier", "paid"), chatAdapterReady = false, apiBaseUrl = "https://api.cloudinary.com/v1_1", chatEndpoint = null, authMethod = "cloud_name:api_key:api_secret or cloudinary:// URL", apiKeyUrl = "https://console.cloudinary.com/settings/api-keys", docsUrl = "https://cloudinary.com/documentation", pricingSummary = "Free tier with monthly credits; pay-as-you-grow storage & CDN.", verifiedOfficial = true),
        CatalogProvider(id = "cloudflare", name = "Cloudflare Workers AI", shortDescription = "Workers AI text chat (Llama 3.3 70B) and FLUX.1 Schnell image generation.", role = "first_party_api", capabilities = listOf("chat", "code", "image_generation"), accessTypes = listOf("free_tier", "paid"), chatAdapterReady = true, apiBaseUrl = "https://api.cloudflare.com/client/v4", chatEndpoint = "https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/v1/chat/completions", authMethod = "accountId:apiToken", apiKeyUrl = "https://dash.cloudflare.com/profile/api-tokens", docsUrl = "https://developers.cloudflare.com/workers-ai/", pricingSummary = "Daily free Neurons allowance on Cloudflare Workers AI.", verifiedOfficial = true),
        CatalogProvider(id = "agnes", name = "Agnes AI", shortDescription = "High-speed image generation and reference-based image editing.", role = "first_party_api", capabilities = listOf("image_generation", "image_editing"), accessTypes = listOf("paid", "free_tier"), chatAdapterReady = false, apiBaseUrl = "https://apihub.agnes-ai.com/v1", chatEndpoint = null, authMethod = "Bearer Token", apiKeyUrl = "https://apihub.agnes-ai.com/", docsUrl = "https://apihub.agnes-ai.com/", pricingSummary = "Billed via Agnes AI API balance.", verifiedOfficial = true),
        CatalogProvider(id = "gemini", name = "Google Gemini", shortDescription = "Official Google Gemini provider for chat, code, image generation, editing & vision.", role = "first_party_api", capabilities = listOf("chat", "code", "image_editing", "image_generation", "image_understanding"), accessTypes = listOf("free_tier", "paid"), chatAdapterReady = true, apiBaseUrl = "https://generativelanguage.googleapis.com/v1beta", chatEndpoint = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", authMethod = "API Key Header (x-goog-api-key)", apiKeyUrl = "https://aistudio.google.com/apikey", docsUrl = "https://ai.google.dev/gemini-api/docs", pricingSummary = "Paid API with documented free tier on select Gemini Flash models via Google AI Studio.", verifiedOfficial = true),
        CatalogProvider(id = "openai", name = "OpenAI", shortDescription = "Official OpenAI provider for chat, code, image editing.", role = "first_party_api", capabilities = listOf("chat", "code", "image_editing", "image_generation", "image_understanding"), accessTypes = listOf("no_public_api", "open_weights_hosted", "paid"), chatAdapterReady = true, apiBaseUrl = "https://api.openai.com/v1", chatEndpoint = "https://api.openai.com/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://platform.openai.com/api-keys", docsUrl = "https://platform.openai.com/docs/overview", pricingSummary = "Pay-as-you-go API billing per token / image.", verifiedOfficial = true),
        CatalogProvider(id = "anthropic", name = "Anthropic", shortDescription = "Official Anthropic provider for chat, code, image understanding.", role = "first_party_api", capabilities = listOf("chat", "code", "image_understanding"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.anthropic.com/v1", chatEndpoint = "https://api.anthropic.com/v1/messages", authMethod = "API Key Header (x-api-key + anthropic-version)", apiKeyUrl = "https://console.anthropic.com/settings/keys", docsUrl = "https://docs.anthropic.com/", pricingSummary = "Paid API billed per input/output token.", verifiedOfficial = true),
        CatalogProvider(id = "openrouter", name = "OpenRouter", shortDescription = "Unified API router for chat and coding models (up to 5 keys in YFactory).", role = "model_host", capabilities = listOf("chat", "code"), accessTypes = listOf("free_tier"), chatAdapterReady = true, apiBaseUrl = "https://openrouter.ai/api/v1", chatEndpoint = "https://openrouter.ai/api/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://openrouter.ai/keys", docsUrl = "https://openrouter.ai/docs", pricingSummary = "Unified router offering paid models and select rate-limited free-tier routes.", verifiedOfficial = true),
        CatalogProvider(id = "xai", name = "xAI", shortDescription = "Official xAI provider for chat, code, image to video.", role = "first_party_api", capabilities = listOf("chat", "code"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.x.ai/v1", chatEndpoint = "https://api.x.ai/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://console.x.ai/", docsUrl = "https://docs.x.ai/", pricingSummary = "Paid API billed per token / media request.", verifiedOfficial = true),
        CatalogProvider(id = "deepseek", name = "DeepSeek", shortDescription = "Official DeepSeek provider for chat, code.", role = "first_party_api", capabilities = listOf("chat", "code"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.deepseek.com", chatEndpoint = "https://api.deepseek.com/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://platform.deepseek.com/api_keys", docsUrl = "https://api-docs.deepseek.com/", pricingSummary = "Paid token-based API.", verifiedOfficial = true),
        CatalogProvider(id = "mistral-ai", name = "Mistral AI", shortDescription = "Official Mistral AI provider for chat, code.", role = "first_party_api", capabilities = listOf("chat", "code"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.mistral.ai/v1", chatEndpoint = "https://api.mistral.ai/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://console.mistral.ai/api-keys/", docsUrl = "https://docs.mistral.ai/", pricingSummary = "Paid API (La Plateforme) with open-weight and commercial models.", verifiedOfficial = true),
        CatalogProvider(id = "groq", name = "Groq", shortDescription = "Hosted API platform offering inference for open-weight and partner models.", role = "model_host", capabilities = listOf("chat"), accessTypes = listOf("free_tier"), chatAdapterReady = true, apiBaseUrl = "https://api.groq.com/openai/v1", chatEndpoint = "https://api.groq.com/openai/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://console.groq.com/keys", docsUrl = "https://console.groq.com/docs", pricingSummary = "Paid API with documented rate-limited Free Tier.", verifiedOfficial = true),
        CatalogProvider(id = "alibaba", name = "Alibaba", shortDescription = "Official Alibaba provider for chat, code, image generation.", role = "first_party_api", capabilities = listOf("chat", "code", "image_generation", "image_understanding"), accessTypes = listOf("open_weights_hosted", "paid"), chatAdapterReady = true, apiBaseUrl = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", chatEndpoint = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://modelstudio.console.alibabacloud.com/", docsUrl = "https://help.aliyun.com/zh/model-studio/", pricingSummary = "Paid Model Studio API + open-weight Qwen & Wan models.", verifiedOfficial = true),
        CatalogProvider(id = "black-forest-labs", name = "Black Forest Labs", shortDescription = "Official Black Forest Labs provider for image editing, image generation.", role = "first_party_api", capabilities = listOf("image_editing", "image_generation"), accessTypes = listOf("paid", "paid_open_weights"), chatAdapterReady = false, apiBaseUrl = "https://api.bfl.ai/v1", chatEndpoint = null, authMethod = "API Key Header (x-key)", apiKeyUrl = "https://api.bfl.ai/", docsUrl = "https://docs.bfl.ai/", pricingSummary = "Paid FLUX API + select open-weight models hosted on third-party platforms.", verifiedOfficial = true),
        CatalogProvider(id = "stability-ai", name = "Stability AI", shortDescription = "Official Stability AI provider for image generation, image to video, video generation.", role = "first_party_api", capabilities = listOf("image_generation"), accessTypes = listOf("open_weights_hosted", "paid", "paid_open_weights"), chatAdapterReady = false, apiBaseUrl = "https://api.stability.ai/v2beta", chatEndpoint = null, authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://platform.stability.ai/account/keys", docsUrl = "https://platform.stability.ai/docs/api-reference", pricingSummary = "Paid credit-based image & video API + open-weight releases.", verifiedOfficial = true),
        CatalogProvider(id = "fal", name = "fal", shortDescription = "Hosted API platform offering inference for open-weight and partner models.", role = "model_host", capabilities = listOf("chat", "image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = "https://queue.fal.run", chatEndpoint = null, authMethod = "Key Header (Authorization: Key <API_KEY>)", apiKeyUrl = "https://fal.ai/dashboard/keys", docsUrl = "https://docs.fal.ai/", pricingSummary = "Paid hosting platform for image, video, and chat models.", verifiedOfficial = true),
        CatalogProvider(id = "replicate", name = "Replicate", shortDescription = "Hosted API platform offering inference for open-weight and partner models.", role = "model_host", capabilities = listOf("chat", "image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = "https://api.replicate.com/v1", chatEndpoint = null, authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://replicate.com/account/api-tokens", docsUrl = "https://replicate.com/docs", pricingSummary = "Paid cloud hosting platform for open-weight & proprietary models.", verifiedOfficial = true),
        CatalogProvider(id = "together-ai", name = "Together AI", shortDescription = "Hosted API platform offering inference for open-weight and partner models.", role = "model_host", capabilities = listOf("chat", "image_generation"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.together.xyz/v1", chatEndpoint = "https://api.together.xyz/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://api.together.ai/settings/api-keys", docsUrl = "https://docs.together.ai/", pricingSummary = "Paid serverless & dedicated hosting for open-weight models.", verifiedOfficial = true),
        CatalogProvider(id = "fireworks-ai", name = "Fireworks AI", shortDescription = "Hosted API platform offering inference for open-weight and partner models.", role = "model_host", capabilities = listOf("chat"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.fireworks.ai/inference/v1", chatEndpoint = "https://api.fireworks.ai/inference/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://fireworks.ai/account/api-keys", docsUrl = "https://docs.fireworks.ai/", pricingSummary = "Paid inference platform for open-weight models.", verifiedOfficial = true),
        CatalogProvider(id = "01-ai", name = "01.AI", shortDescription = "Official 01.AI provider for chat.", role = "first_party_api", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = true, apiBaseUrl = "https://api.01.ai/v1", chatEndpoint = "https://api.01.ai/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://www.01.ai/", docsUrl = "https://www.01.ai/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "adobe", name = "Adobe", shortDescription = "Official Adobe provider for image editing, image generation, image to video.", role = "first_party_api", capabilities = listOf("image_editing", "image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://www.adobe.com/", docsUrl = "https://www.adobe.com/products/firefly.html", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "ai21-labs", name = "AI21 Labs", shortDescription = "Official AI21 Labs provider for chat.", role = "first_party_api", capabilities = listOf("chat"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.ai21.com/studio/v1", chatEndpoint = "https://api.ai21.com/studio/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://docs.ai21.com/", docsUrl = "https://docs.ai21.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "allenai", name = "Allen Institute for AI", shortDescription = "Model creator publishing open-weight models; API access is usually via hosted platforms.", role = "open_weights_creator", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://allenai.org/", docsUrl = "https://allenai.org/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "amazon", name = "Amazon", shortDescription = "Official Amazon provider for chat.", role = "first_party_api", capabilities = listOf("chat"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://docs.aws.amazon.com/", docsUrl = "https://docs.aws.amazon.com/bedrock/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "baidu", name = "Baidu", shortDescription = "Official Baidu provider for chat, image generation.", role = "first_party_api", capabilities = listOf("chat", "image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://cloud.baidu.com/", docsUrl = "https://cloud.baidu.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "bria", name = "Bria", shortDescription = "Official Bria provider for image generation.", role = "first_party_api", capabilities = listOf("image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://bria.ai/", docsUrl = "https://bria.ai/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "bytedance", name = "ByteDance", shortDescription = "Official ByteDance provider for chat, image generation, image to video.", role = "first_party_api", capabilities = listOf("chat", "image_generation"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://ark.ap-southeast.bytepluses.com/api/v3", chatEndpoint = "https://ark.ap-southeast.bytepluses.com/api/v3/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://www.volcengine.com/", docsUrl = "https://www.volcengine.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "cohere", name = "Cohere", shortDescription = "Official Cohere provider for chat, code.", role = "first_party_api", capabilities = listOf("chat", "code"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.cohere.com/compatibility/v1", chatEndpoint = "https://api.cohere.com/compatibility/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://dashboard.cohere.com/api-keys", docsUrl = "https://docs.cohere.com/", pricingSummary = "Paid production API with rate-limited trial keys.", verifiedOfficial = true),
        CatalogProvider(id = "databricks", name = "Databricks", shortDescription = "Model creator publishing open-weight models; API access is usually via hosted platforms.", role = "open_weights_creator", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://www.databricks.com/", docsUrl = "https://www.databricks.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "freepik", name = "Freepik", shortDescription = "Official Freepik provider for image generation.", role = "first_party_api", capabilities = listOf("image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://docs.freepik.com/", docsUrl = "https://docs.freepik.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "g42-inception", name = "G42 / Inception", shortDescription = "Model creator publishing open-weight models; API access is usually via hosted platforms.", role = "open_weights_creator", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://inceptioniai.ai/", docsUrl = "https://inceptioniai.ai/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "getty-images", name = "Getty Images", shortDescription = "Official Getty Images provider for image generation.", role = "first_party_api", capabilities = listOf("image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://www.gettyimages.com/", docsUrl = "https://www.gettyimages.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "huggingface", name = "Hugging Face", shortDescription = "Model creator publishing open-weight models; API access is usually via hosted platforms.", role = "open_weights_creator", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://huggingface.co/", docsUrl = "https://huggingface.co/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "ibm", name = "IBM", shortDescription = "Official IBM provider for chat.", role = "first_party_api", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://www.ibm.com/", docsUrl = "https://www.ibm.com/products/watsonx", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "ideogram", name = "Ideogram", shortDescription = "Official Ideogram provider for image editing, image generation.", role = "first_party_api", capabilities = listOf("image_editing", "image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://docs.ideogram.ai/", docsUrl = "https://docs.ideogram.ai/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "krea", name = "Krea", shortDescription = "Official Krea provider for image generation.", role = "first_party_api", capabilities = listOf("image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://www.krea.ai/", docsUrl = "https://www.krea.ai/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "krutrim", name = "Krutrim", shortDescription = "Official Krutrim provider for chat.", role = "first_party_api", capabilities = listOf("chat"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://cloud.olakrutrim.com/v1", chatEndpoint = "https://cloud.olakrutrim.com/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://krutrim.cloud/", docsUrl = "https://krutrim.cloud/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "leonardo-ai", name = "Leonardo AI", shortDescription = "Official Leonardo AI provider for image generation.", role = "first_party_api", capabilities = listOf("image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://docs.leonardo.ai/", docsUrl = "https://docs.leonardo.ai/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "mage", name = "Mage", shortDescription = "Official Mage provider for image generation.", role = "first_party_api", capabilities = listOf("image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://www.mage.space/", docsUrl = "https://www.mage.space/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "meta", name = "Meta", shortDescription = "Model creator publishing open-weight models; API access is usually via hosted platforms.", role = "open_weights_creator", capabilities = listOf("chat", "code"), accessTypes = listOf("open_weights_hosted", "research_limited"), chatAdapterReady = true, apiBaseUrl = "https://api.llama.com/compat/v1", chatEndpoint = "https://api.llama.com/compat/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://www.llama.com/", docsUrl = "https://www.llama.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "microsoft", name = "Microsoft", shortDescription = "Official Microsoft provider for chat.", role = "first_party_api", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://learn.microsoft.com/", docsUrl = "https://learn.microsoft.com/azure/ai-foundry/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "midjourney", name = "Midjourney", shortDescription = "Image generation platform with no official public API.", role = "no_public_api", capabilities = emptyList(), accessTypes = listOf("no_public_api"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = "No official public API", apiKeyUrl = "https://www.midjourney.com/", docsUrl = "https://docs.midjourney.com/", pricingSummary = "Subscription web/Discord product; no official public API.", verifiedOfficial = false),
        CatalogProvider(id = "minimax", name = "MiniMax", shortDescription = "Official MiniMax provider for chat, code, image to video.", role = "first_party_api", capabilities = listOf("chat", "code"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.minimax.io/v1", chatEndpoint = "https://api.minimax.io/v1/text/chatcompletion_v2", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://platform.minimax.io/", docsUrl = "https://platform.minimax.io/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "moonshot-ai", name = "Moonshot AI", shortDescription = "Official Moonshot AI provider for chat, code.", role = "first_party_api", capabilities = listOf("chat", "code"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.moonshot.ai/v1", chatEndpoint = "https://api.moonshot.ai/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://platform.moonshot.ai/", docsUrl = "https://platform.moonshot.ai/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "mosaicml", name = "MosaicML", shortDescription = "Model creator publishing open-weight models; API access is usually via hosted platforms.", role = "open_weights_creator", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://www.databricks.com/", docsUrl = "https://www.databricks.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "nvidia", name = "NVIDIA", shortDescription = "Official NVIDIA provider for chat, image to video, video generation.", role = "first_party_api", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = true, apiBaseUrl = "https://integrate.api.nvidia.com/v1", chatEndpoint = "https://integrate.api.nvidia.com/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://build.nvidia.com/", docsUrl = "https://docs.api.nvidia.com/", pricingSummary = "Hosted NIM API & open-weight models.", verifiedOfficial = true),
        CatalogProvider(id = "perplexity", name = "Perplexity", shortDescription = "Official Perplexity provider for chat.", role = "first_party_api", capabilities = listOf("chat"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.perplexity.ai", chatEndpoint = "https://api.perplexity.ai/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://www.perplexity.ai/settings/api", docsUrl = "https://docs.perplexity.ai/", pricingSummary = "Paid search-grounded Sonar API.", verifiedOfficial = true),
        CatalogProvider(id = "recraft", name = "Recraft", shortDescription = "Official Recraft provider for image generation.", role = "first_party_api", capabilities = listOf("image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://docs.recraft.ai/", docsUrl = "https://docs.recraft.ai/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "sarvam-ai", name = "Sarvam AI", shortDescription = "Official Sarvam AI provider for chat.", role = "first_party_api", capabilities = listOf("chat"), accessTypes = listOf("paid"), chatAdapterReady = true, apiBaseUrl = "https://api.sarvam.ai/v1", chatEndpoint = "https://api.sarvam.ai/v1/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://docs.sarvam.ai/", docsUrl = "https://docs.sarvam.ai/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "sdaia", name = "SDAIA", shortDescription = "Model creator publishing open-weight models; API access is usually via hosted platforms.", role = "open_weights_creator", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://allam.ai/", docsUrl = "https://allam.ai/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "shutterstock", name = "Shutterstock", shortDescription = "Official Shutterstock provider for image generation.", role = "first_party_api", capabilities = listOf("image_generation"), accessTypes = listOf("paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://www.shutterstock.com/", docsUrl = "https://www.shutterstock.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "snowflake", name = "Snowflake", shortDescription = "Model creator publishing open-weight models; API access is usually via hosted platforms.", role = "open_weights_creator", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://www.snowflake.com/", docsUrl = "https://www.snowflake.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "tencent", name = "Tencent", shortDescription = "Official Tencent provider for chat, image generation, image to video.", role = "first_party_api", capabilities = listOf("chat", "image_generation"), accessTypes = listOf("open_weights_hosted", "paid"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://cloud.tencent.com/", docsUrl = "https://cloud.tencent.com/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "tii", name = "TII", shortDescription = "Model creator publishing open-weight models; API access is usually via hosted platforms.", role = "open_weights_creator", capabilities = listOf("chat"), accessTypes = listOf("open_weights_hosted"), chatAdapterReady = false, apiBaseUrl = null, chatEndpoint = null, authMethod = null, apiKeyUrl = "https://falconllm.tii.ae/", docsUrl = "https://falconllm.tii.ae/", pricingSummary = "See official provider documentation for current API pricing.", verifiedOfficial = false),
        CatalogProvider(id = "z-ai", name = "Z.ai (Zhipu GLM)", shortDescription = "Official Z.ai / Zhipu AI provider for GLM & ChatGLM chat, code, and images.", role = "first_party_api", capabilities = listOf("chat", "code", "image_generation"), accessTypes = listOf("free_tier", "paid"), chatAdapterReady = true, apiBaseUrl = "https://open.bigmodel.cn/api/paas/v4", chatEndpoint = "https://open.bigmodel.cn/api/paas/v4/chat/completions", authMethod = "Bearer Token (Authorization: Bearer <API_KEY>)", apiKeyUrl = "https://open.bigmodel.cn/", docsUrl = "https://docs.z.ai/", pricingSummary = "Paid API with free Flash models via Zhipu / Z.ai platform.", verifiedOfficial = true),
        CatalogProvider(id = "pollinations", name = "Pollinations AI", shortDescription = "Free open-access AI gateway for text chat and FLUX/Turbo image generation (API key optional).", role = "model_host", capabilities = listOf("chat", "code", "image_generation"), accessTypes = listOf("free", "free_tier"), chatAdapterReady = true, apiBaseUrl = "https://text.pollinations.ai/openai", chatEndpoint = "https://text.pollinations.ai/openai/chat/completions", authMethod = "Optional Bearer Token (free keyless mode supported)", apiKeyUrl = "https://auth.pollinations.ai/", docsUrl = "https://pollinations.ai/", pricingSummary = "Free community tier with optional API key for higher limits.", verifiedOfficial = true),
    )

    val ALL_MODELS: List<CatalogModel> = listOf(
        CatalogModel(id = "yf_pollinations_openai", providerId = "pollinations", modelName = "Pollinations OpenAI", modelId = "openai", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free", availability = "active"),
        CatalogModel(id = "yf_pollinations_flux", providerId = "pollinations", modelName = "Pollinations FLUX", modelId = "flux", category = "image_generation", capabilities = listOf("image_generation"), accessType = "free", availability = "active"),
        CatalogModel(id = "yf_gemini_25_flash", providerId = "gemini", modelName = "Gemini 2.5 Flash", modelId = "gemini-2.5-flash", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_gemini_25_pro", providerId = "gemini", modelName = "Gemini 2.5 Pro", modelId = "gemini-2.5-pro", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "yf_gemini_25_flash_lite", providerId = "gemini", modelName = "Gemini 2.5 Flash-Lite", modelId = "gemini-2.5-flash-lite", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_openai_gpt4o", providerId = "openai", modelName = "GPT-4o", modelId = "gpt-4o", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "yf_openai_gpt4o_mini", providerId = "openai", modelName = "GPT-4o mini", modelId = "gpt-4o-mini", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "yf_openrouter_auto", providerId = "openrouter", modelName = "OpenRouter Auto Router", modelId = "openrouter/auto", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "csv_000_openai_gpt-6-astra", providerId = "openai", modelName = "GPT-6 Astra", modelId = "gpt-6-astra", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_001_openai_gpt-6.1-sol", providerId = "openai", modelName = "GPT-6.1 Sol", modelId = "gpt-6.1-sol", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_002_openai_gpt-6.1-terra", providerId = "openai", modelName = "GPT-6.1 Terra", modelId = "gpt-6.1-terra", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_003_openai_gpt-6-luna", providerId = "openai", modelName = "GPT-6 Luna", modelId = "gpt-6-luna", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_004_openai_gpt-oss", providerId = "openai", modelName = "gpt-oss", modelId = "gpt-oss", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_005_anthropic_claude-fable-5-2", providerId = "anthropic", modelName = "Claude Fable 5.2", modelId = "claude-fable-5-2", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_006_anthropic_claude-opus-5-5", providerId = "anthropic", modelName = "Claude Opus 5.5", modelId = "claude-opus-5-5", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_007_anthropic_claude-sonnet-5-5", providerId = "anthropic", modelName = "Claude Sonnet 5.5", modelId = "claude-sonnet-5-5", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_008_anthropic_claude-haiku-5-5", providerId = "anthropic", modelName = "Claude Haiku 5.5", modelId = "claude-haiku-5-5", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_009_anthropic_claude-mythos-5-2", providerId = "anthropic", modelName = "Claude Mythos 5.2", modelId = "claude-mythos-5-2", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_010_anthropic_claude-sonnet-4", providerId = "anthropic", modelName = "Claude Sonnet 4", modelId = "claude-sonnet-4", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_011_anthropic_claude-haiku-4-5", providerId = "anthropic", modelName = "Claude Haiku 4.5", modelId = "claude-haiku-4-5", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_012_google_gemini-4-argon", providerId = "google", modelName = "Gemini 4 Argon", modelId = "gemini-4-argon", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_013_google_gemini-4-hydrogen", providerId = "google", modelName = "Gemini 4 Hydrogen", modelId = "gemini-4-hydrogen", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_014_google_gemini-flash", providerId = "google", modelName = "Gemini Flash", modelId = "gemini-flash", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "free_tier", availability = "pending_verification"),
        CatalogModel(id = "csv_015_google_gemini-flash-lite", providerId = "google", modelName = "Gemini Flash Lite", modelId = "gemini-flash-lite", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "free_tier", availability = "pending_verification"),
        CatalogModel(id = "csv_016_google_gemma", providerId = "google", modelName = "Gemma", modelId = "gemma", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_017_xai_grok", providerId = "xai", modelName = "Grok", modelId = "grok", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_018_meta_llama", providerId = "meta", modelName = "Llama", modelId = "llama", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_019_deepseek_deepseek-v4", providerId = "deepseek", modelName = "DeepSeek V4", modelId = "deepseek-v4", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_020_deepseek_deepseek-v4-pro", providerId = "deepseek", modelName = "DeepSeek V4 Pro", modelId = "deepseek-v4-pro", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_021_deepseek_deepseek-v4-1-flash-1017", providerId = "deepseek", modelName = "DeepSeek V4.1 Flash", modelId = "deepseek-v4-1-flash-1017", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_022_alibaba_qwen-max", providerId = "alibaba", modelName = "Qwen Max", modelId = "qwen-max", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_023_alibaba_qwen-plus", providerId = "alibaba", modelName = "Qwen Plus", modelId = "qwen-plus", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_024_alibaba_qwen-flash", providerId = "alibaba", modelName = "Qwen Flash", modelId = "qwen-flash", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_025_alibaba_qwen3.8-omni-flash", providerId = "alibaba", modelName = "Qwen3.8 Omni Flash", modelId = "qwen3.8-omni-flash", category = "text_chat", capabilities = listOf("chat", "code", "image_understanding"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_026_mistral-ai_mistral-large-4", providerId = "mistral-ai", modelName = "Mistral Large 4", modelId = "mistral-large-4", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_027_mistral-ai_mistral-small-4", providerId = "mistral-ai", modelName = "Mistral Small 4", modelId = "mistral-small-4", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_028_mistral-ai_ministral", providerId = "mistral-ai", modelName = "Ministral", modelId = "ministral", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_029_mistral-ai_codestral", providerId = "mistral-ai", modelName = "Codestral", modelId = "codestral", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_030_cohere_command", providerId = "cohere", modelName = "Command", modelId = "command", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_031_cohere_command-a-plus", providerId = "cohere", modelName = "Command A+", modelId = "command-a-plus", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_032_amazon_nova", providerId = "amazon", modelName = "Nova", modelId = "nova", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_033_microsoft_phi", providerId = "microsoft", modelName = "Phi", modelId = "phi", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_034_ibm_granite", providerId = "ibm", modelName = "Granite", modelId = "granite", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_035_nvidia_nemotron", providerId = "nvidia", modelName = "Nemotron", modelId = "nemotron", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_036_ai21-labs_jamba", providerId = "ai21-labs", modelName = "Jamba", modelId = "jamba", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_037_z-ai_glm", providerId = "z-ai", modelName = "GLM", modelId = "glm", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_038_minimax_minimax-m", providerId = "minimax", modelName = "MiniMax M", modelId = "minimax-m", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_039_moonshot-ai_kimi-k3.1-pro", providerId = "moonshot-ai", modelName = "Kimi K3.1 Pro", modelId = "kimi-k3.1-pro", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_040_bytedance_doubao", providerId = "bytedance", modelName = "Doubao", modelId = "doubao", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_041_bytedance_seed", providerId = "bytedance", modelName = "Seed", modelId = "seed", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_042_baidu_ernie", providerId = "baidu", modelName = "ERNIE", modelId = "ernie", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_043_tencent_hunyuan", providerId = "tencent", modelName = "Hunyuan", modelId = "hunyuan", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_044_01-ai_yi", providerId = "01-ai", modelName = "Yi", modelId = "yi", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_045_zhipu-ai_chatglm", providerId = "zhipu-ai", modelName = "ChatGLM", modelId = "chatglm", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_046_snowflake_arctic", providerId = "snowflake", modelName = "Arctic", modelId = "arctic", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_047_databricks_dbrx", providerId = "databricks", modelName = "DBRX", modelId = "dbrx", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_048_huggingface_smollm", providerId = "huggingface", modelName = "SmolLM", modelId = "smollm", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_049_allenai_olmo", providerId = "allenai", modelName = "OLMo", modelId = "olmo", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_050_mosaicml_mpt", providerId = "mosaicml", modelName = "MPT", modelId = "mpt", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_051_together-ai_various", providerId = "together-ai", modelName = "Together hosted models", modelId = "various", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "dynamic_host"),
        CatalogModel(id = "csv_052_replicate_various", providerId = "replicate", modelName = "Replicate hosted models", modelId = "various", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "dynamic_host"),
        CatalogModel(id = "csv_053_fal_various", providerId = "fal", modelName = "fal hosted models", modelId = "various", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "dynamic_host"),
        CatalogModel(id = "csv_054_fireworks-ai_various", providerId = "fireworks-ai", modelName = "Fireworks hosted models", modelId = "various", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "dynamic_host"),
        CatalogModel(id = "csv_055_groq_various", providerId = "groq", modelName = "Groq hosted models", modelId = "various", category = "text_chat", capabilities = listOf("chat"), accessType = "free_tier", availability = "dynamic_host"),
        CatalogModel(id = "csv_056_perplexity_sonar", providerId = "perplexity", modelName = "Sonar", modelId = "sonar", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_057_sarvam-ai_sarvam", providerId = "sarvam-ai", modelName = "Sarvam", modelId = "sarvam", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_058_krutrim_krutrim", providerId = "krutrim", modelName = "Krutrim", modelId = "krutrim", category = "text_chat", capabilities = listOf("chat"), accessType = "paid", availability = "pending_verification"),
        CatalogModel(id = "csv_059_tii_falcon", providerId = "tii", modelName = "Falcon", modelId = "falcon", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_060_g42-inception_jais", providerId = "g42-inception", modelName = "Jais", modelId = "jais", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_061_sdaia_allam", providerId = "sdaia", modelName = "ALLaM", modelId = "allam", category = "text_chat", capabilities = listOf("chat"), accessType = "open_weights_hosted", availability = "pending_verification"),
        CatalogModel(id = "csv_062_openai_gpt-image-2.6-sunburst", providerId = "openai", modelName = "GPT Image 2.6 Sunburst", modelId = "gpt-image-2.6-sunburst", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_063_openai_gpt-image-2.6-flare", providerId = "openai", modelName = "GPT Image 2.6 Flare", modelId = "gpt-image-2.6-flare", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_064_openai_gpt-image-2.5-sunburst", providerId = "openai", modelName = "GPT Image 2.5 Sunburst", modelId = "gpt-image-2.5-sunburst", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_065_openai_gpt-image-2.5-flare", providerId = "openai", modelName = "GPT Image 2.5 Flare", modelId = "gpt-image-2.5-flare", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_066_openai_gpt-image-2", providerId = "openai", modelName = "GPT Image 2", modelId = "gpt-image-2", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_067_openai_gpt-image-1.5", providerId = "openai", modelName = "GPT Image 1.5", modelId = "gpt-image-1.5", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_068_openai_gpt-image-1-mini", providerId = "openai", modelName = "GPT Image 1 Mini", modelId = "gpt-image-1-mini", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_069_openai_chatgpt-image-latest", providerId = "openai", modelName = "ChatGPT Image Latest", modelId = "chatgpt-image-latest", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_070_google_nano-banana", providerId = "google", modelName = "Nano Banana", modelId = "nano-banana", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "free_tier", availability = "pending_verification"),
        CatalogModel(id = "csv_071_google_nano-banana-2", providerId = "google", modelName = "Nano Banana 2", modelId = "nano-banana-2", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "free_tier", availability = "pending_verification"),
        CatalogModel(id = "csv_072_google_nano-banana-2.1", providerId = "google", modelName = "Nano Banana 2.1", modelId = "nano-banana-2.1", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "free_tier", availability = "pending_verification"),
        CatalogModel(id = "csv_073_google_nano-banana-pro", providerId = "google", modelName = "Nano Banana Pro", modelId = "nano-banana-pro", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "free_tier", availability = "pending_verification"),
        CatalogModel(id = "csv_075_black-forest-labs_flux.1", providerId = "black-forest-labs", modelName = "FLUX 1", modelId = "flux.1", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid_open_weights", availability = "active"),
        CatalogModel(id = "csv_076_black-forest-labs_flux.2", providerId = "black-forest-labs", modelName = "FLUX 2", modelId = "flux.2", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid_open_weights", availability = "active"),
        CatalogModel(id = "csv_077_black-forest-labs_flux.2-pro", providerId = "black-forest-labs", modelName = "FLUX 2 Pro", modelId = "flux.2-pro", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_078_black-forest-labs_flux-3-image", providerId = "black-forest-labs", modelName = "FLUX 3 Image", modelId = "flux-3-image", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_079_stability-ai_stable-image-ultra", providerId = "stability-ai", modelName = "Stable Image Ultra", modelId = "stable-image-ultra", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_080_stability-ai_stable-diffusion-3.5", providerId = "stability-ai", modelName = "Stable Diffusion 3.5", modelId = "stable-diffusion-3.5", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid_open_weights", availability = "active"),
        CatalogModel(id = "csv_081_stability-ai_sdxl", providerId = "stability-ai", modelName = "SDXL", modelId = "sdxl", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid_open_weights", availability = "active"),
        CatalogModel(id = "csv_082_stability-ai_stable-diffusion-1.5", providerId = "stability-ai", modelName = "Stable Diffusion 1.5", modelId = "stable-diffusion-1.5", category = "image_generation", capabilities = listOf("image_generation"), accessType = "open_weights_hosted", availability = "active"),
        CatalogModel(id = "csv_083_ideogram_ideogram-3.0", providerId = "ideogram", modelName = "Ideogram 3.0", modelId = "ideogram-3.0", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_084_ideogram_ideogram-4.5", providerId = "ideogram", modelName = "Ideogram 4.5", modelId = "ideogram-4.5", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_085_recraft_recraft-v3", providerId = "recraft", modelName = "Recraft V3", modelId = "recraft-v3", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_086_recraft_recraft-v4.1", providerId = "recraft", modelName = "Recraft V4.1", modelId = "recraft-v4.1", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_087_adobe_firefly", providerId = "adobe", modelName = "Firefly", modelId = "firefly", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_088_leonardo-ai_phoenix", providerId = "leonardo-ai", modelName = "Phoenix", modelId = "phoenix", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_092_bytedance_seedream", providerId = "bytedance", modelName = "Seedream", modelId = "seedream", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_093_bytedance_seedream-4.5", providerId = "bytedance", modelName = "Seedream 4.5", modelId = "seedream-4.5", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_094_alibaba_qwen-image", providerId = "alibaba", modelName = "Qwen Image", modelId = "qwen-image", category = "image_generation", capabilities = listOf("image_generation"), accessType = "open_weights_hosted", availability = "active"),
        CatalogModel(id = "csv_095_alibaba_tongyi-wanxiang", providerId = "alibaba", modelName = "Tongyi Wanxiang", modelId = "tongyi-wanxiang", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_096_tencent_hunyuan-dit", providerId = "tencent", modelName = "Hunyuan DiT", modelId = "hunyuan-dit", category = "image_generation", capabilities = listOf("image_generation"), accessType = "open_weights_hosted", availability = "active"),
        CatalogModel(id = "csv_097_baidu_ernie-vilg", providerId = "baidu", modelName = "ERNIE ViLG", modelId = "ernie-vilg", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_098_krea_krea", providerId = "krea", modelName = "Krea", modelId = "krea", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_099_freepik_freepik-ai", providerId = "freepik", modelName = "Freepik AI", modelId = "freepik-ai", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_100_mage_mango-3", providerId = "mage", modelName = "Mango 3", modelId = "mango-3", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_101_getty-images_generative-ai-by-getty-images", providerId = "getty-images", modelName = "Generative AI by Getty Images", modelId = "generative-ai-by-getty-images", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_102_shutterstock_ai-image-generator", providerId = "shutterstock", modelName = "AI Image Generator", modelId = "ai-image-generator", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "csv_103_bria_bria", providerId = "bria", modelName = "Bria", modelId = "bria", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "yf_cloudinary_image_upload", providerId = "cloudinary", modelName = "Cloudinary Image Upload & CDN", modelId = "cloudinary-image-upload", category = "media_storage", capabilities = listOf("storage"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_cloudinary_media_transform", providerId = "cloudinary", modelName = "Cloudinary Auto-Optimize & WebP", modelId = "cloudinary-media-transform", category = "media_storage", capabilities = listOf("storage"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_cf_flux_1_schnell", providerId = "cloudflare", modelName = "FLUX.1 Schnell (Workers AI)", modelId = "@cf/black-forest-labs/flux-1-schnell", category = "image_generation", capabilities = listOf("image_generation"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_cf_sdxl_base", providerId = "cloudflare", modelName = "Stable Diffusion XL Base 1.0", modelId = "@cf/stabilityai/stable-diffusion-xl-base-1.0", category = "image_generation", capabilities = listOf("image_generation"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_cf_sdxl_lightning", providerId = "cloudflare", modelName = "SDXL Lightning (Workers AI)", modelId = "@cf/bytedance/stable-diffusion-xl-lightning", category = "image_generation", capabilities = listOf("image_generation"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_cf_lucid_origin", providerId = "cloudflare", modelName = "Leonardo Lucid Origin", modelId = "@cf/leonardo/lucid-origin", category = "image_generation", capabilities = listOf("image_generation"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_cf_llama_33_70b", providerId = "cloudflare", modelName = "Llama 3.3 70B Instruct FP8 Fast", modelId = "@cf/meta/llama-3.3-70b-instruct-fp8-fast", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_cf_deepseek_r1", providerId = "cloudflare", modelName = "DeepSeek R1 Distill Qwen 32B", modelId = "@cf/deepseek-ai/deepseek-r1-distill-qwen-32b", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_agnes_image_25_flash", providerId = "agnes", modelName = "Agnes Image 2.5 Flash", modelId = "agnes-image-2.5-flash", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "yf_agnes_image_20_flash", providerId = "agnes", modelName = "Agnes Image 2.0 Flash (Edit)", modelId = "agnes-image-2.0-flash", category = "image_generation", capabilities = listOf("image_generation", "image_editing"), accessType = "paid", availability = "active"),
        CatalogModel(id = "yf_zai_glm_image", providerId = "z-ai", modelName = "GLM Image", modelId = "glm-image", category = "image_generation", capabilities = listOf("image_generation"), accessType = "paid", availability = "active"),
        CatalogModel(id = "yf_zai_glm_47_flash", providerId = "z-ai", modelName = "GLM-4.7 Flash", modelId = "glm-4.7-flash", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_zai_glm_45_air", providerId = "z-ai", modelName = "GLM-4.5 Air", modelId = "glm-4.5-air", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "yf_or_free", providerId = "openrouter", modelName = "OpenRouter Free", modelId = "openrouter/free", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free", availability = "active"),
        CatalogModel(id = "yf_or_deepseek_free", providerId = "openrouter", modelName = "DeepSeek V3 0324 (Free)", modelId = "deepseek/deepseek-chat-v3-0324:free", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free", availability = "active"),
        CatalogModel(id = "yf_or_llama33_free", providerId = "openrouter", modelName = "Llama 3.3 70B Instruct (Free)", modelId = "meta-llama/llama-3.3-70b-instruct:free", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free", availability = "active"),
        CatalogModel(id = "yf_groq_llama33", providerId = "groq", modelName = "Llama 3.3 70B Versatile", modelId = "llama-3.3-70b-versatile", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_groq_llama31_8b", providerId = "groq", modelName = "Llama 3.1 8B Instant", modelId = "llama-3.1-8b-instant", category = "text_chat", capabilities = listOf("chat"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_groq_qwq_32b", providerId = "groq", modelName = "Qwen QwQ 32B", modelId = "qwen-qwq-32b", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_together_llama33", providerId = "together-ai", modelName = "Llama 3.3 70B Instruct Turbo", modelId = "meta-llama/Llama-3.3-70B-Instruct-Turbo", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "yf_fw_deepseek_v3", providerId = "fireworks-ai", modelName = "DeepSeek V3 (Fireworks)", modelId = "accounts/fireworks/models/deepseek-v3", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "paid", availability = "active"),
        CatalogModel(id = "yf_nv_llama33", providerId = "nvidia", modelName = "Llama 3.3 70B Instruct (NIM)", modelId = "meta/llama-3.3-70b-instruct", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free_tier", availability = "active"),
        CatalogModel(id = "yf_hf_deepseek_v3", providerId = "huggingface", modelName = "DeepSeek V3 (HF Router)", modelId = "deepseek-ai/DeepSeek-V3", category = "text_chat", capabilities = listOf("chat", "code"), accessType = "free_tier", availability = "active"),
    )

    val TOTAL_PROVIDERS: Int get() = ALL_PROVIDERS.size
    val TOTAL_MODELS: Int get() = ALL_MODELS.size

    private val LEGACY_ALIASES: Map<String, String> = mapOf(
        "google" to "gemini",
        "zhipu-ai" to "z-ai",
        "mistral" to "mistral-ai",
        "together" to "together-ai",
        "fireworks" to "fireworks-ai",
    )

    private val providerById: Map<String, CatalogProvider> =
        ALL_PROVIDERS.distinctBy { it.id.lowercase() }.associateBy { it.id.lowercase() }

    private val modelsByProvider: Map<String, List<CatalogModel>> =
        ALL_MODELS
            .groupBy { normalizeId(it.providerId) }
            .mapValues { (_, list) -> list.distinctBy { it.modelId.lowercase() } }

    fun normalizeId(rawId: String?): String {
        val clean = rawId?.trim()?.lowercase().orEmpty()
        return LEGACY_ALIASES[clean] ?: clean
    }

    /**
     * Returns canonical + legacy key storage IDs for transparent fallback so users
     * never lose an existing key saved under "google" vs "gemini", "zhipu-ai" vs "z-ai", etc.
     */
    fun legacyKeyIdsFor(providerId: String?): List<String> {
        val clean = providerId?.trim()?.lowercase().orEmpty()
        val norm = normalizeId(clean)
        val storage = toCanonicalStorageId(norm)
        val aliases = LEGACY_ALIASES.entries.filter { it.value == norm }.map { it.key }
        return (listOf(clean, norm, storage) + aliases)
            .filter { it.isNotEmpty() }
            .distinct()
    }

    fun findProvider(id: String?): CatalogProvider? =
        providerById[normalizeId(id)]

    fun modelsFor(providerId: String?): List<CatalogModel> =
        modelsByProvider[normalizeId(providerId)].orEmpty()

    fun toCanonicalStorageId(catalogId: String): String = when (catalogId.lowercase()) {
        "google" -> "gemini"
        "zhipu-ai" -> "z-ai"
        "mistral-ai" -> "mistral"
        "together-ai" -> "together"
        "fireworks-ai" -> "fireworks"
        else -> catalogId.lowercase()
    }

    fun resolveAiProvider(catalogId: String): AiProvider? {
        val norm = normalizeId(catalogId)
        val storage = toCanonicalStorageId(norm)
        return AiProvider.canonicalEntries.firstOrNull {
            it.id == storage || it.id == norm || norm in it.legacyAliases
        }
    }

    /**
     * Validates a custom gateway Base URL mirroring customGateways.ts SSRF rules.
     */
    fun validateCustomGatewayUrl(rawUrl: String): Pair<Boolean, String> {
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty()) return false to "URL de base requise."
        val parsed = runCatching { java.net.URI(trimmed) }.getOrNull()
            ?: return false to "Format d'URL invalide."
        val scheme = parsed.scheme?.lowercase().orEmpty()
        val host = parsed.host?.lowercase().orEmpty()
        val isLocal = host == "localhost" || host == "127.0.0.1"
        if (scheme != "https" && !(scheme == "http" && isLocal)) {
            return false to "Seules les URLs https:// sont autorisées (ou http://localhost)."
        }
        if (host.isEmpty()) return false to "Nom d'hôte manquant."
        val blockedHosts = setOf("localhost.localdomain", "ip6-localhost", "ip6-loopback", "0.0.0.0", "metadata.google.internal", "metadata.goog")
        if (host in blockedHosts || host.endsWith(".local")) {
            return false to "Hôte interne ou métadonnées bloqué."
        }
        if (!isLocal && isPrivateIpv4(host)) {
            return false to "Adresses IP LAN privées ou réservées bloquées."
        }
        val cleaned = trimmed.substringBefore('#').substringBefore('?').trimEnd('/')
        return true to cleaned
    }

    private fun isPrivateIpv4(host: String): Boolean {
        val parts = host.split(".")
        if (parts.size != 4) return false
        val nums = parts.map { it.toIntOrNull() ?: return false }
        if (nums.any { it !in 0..255 }) return false
        val (a, b) = nums[0] to nums[1]
        return a == 0 || a == 10 || a == 127 ||
            (a == 169 && b == 254) ||
            (a == 172 && b in 16..31) ||
            (a == 192 && b == 168) ||
            (a == 100 && b in 64..127)
    }
}
