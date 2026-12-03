import { PROVIDER_CATALOG_DATA } from "./providerCatalogData";
import { MODEL_REGISTRY_DATA } from "./providerModelsData";

export type ProviderCapability =
  | "chat"
  | "code"
  | "image_generation"
  | "image_editing"
  | "image_understanding"
  | "video_generation"
  | "image_to_video"
  | "audio"
  | "embeddings"
  | "storage";

export type ProviderRole =
  | "first_party_api"
  | "model_host"
  | "open_weights_creator"
  | "no_public_api";

export type ModelCategory =
  | "text_chat"
  | "image_generation"
  | "video_generation"
  | "media_storage";

export type ModelAccessType =
  | "paid"
  | "free"
  | "free_tier"
  | "open_weights_hosted"
  | "paid_open_weights"
  | "legacy_shutting_down"
  | "shut_down"
  | "research_limited"
  | "no_public_api";

export type ModelAvailability =
  | "active"
  | "pending_verification"
  | "dynamic_host"
  | "legacy"
  | "shut_down"
  | "unavailable";

export type EndpointVerificationStatus =
  | "verified_official"
  | "pending_verification"
  | "no_public_api";

export type ProviderOfficialLinks = {
  website: string | null;
  apiPlatform: string | null;
  docsUrl: string | null;
  apiKeyPage: string | null;
  usageDashboard: string | null;
  billingDashboard: string | null;
  modelsDocsUrl: string | null;
};

export type ProviderConnectionDetails = {
  apiBaseUrl: string | null;
  chatEndpoint: string | null;
  authMethod: string | null;
  passesThroughBackend: boolean;
  externalProxy: string | null;
  verificationStatus: EndpointVerificationStatus;
};

export type ProviderCatalogEntry = {
  id: string;
  name: string;
  shortDescription: string;
  role: ProviderRole;
  inOriginalProject: boolean;
  inCsvCatalog: boolean;
  capabilities: ProviderCapability[];
  accessTypes: ModelAccessType[];
  maxKeys: number | null;
  chatAdapterReady: boolean;
  officialLinks: ProviderOfficialLinks;
  connectionDetails: ProviderConnectionDetails;
  pricingSummary: string;
  usageLimitsNote: string;
};

export type ModelRegistryEntry = {
  id: string;
  providerId: string;
  creatorName: string;
  apiHosts: string[];
  modelName: string;
  modelId: string;
  category: ModelCategory;
  capabilities: ProviderCapability[];
  accessType: ModelAccessType;
  rawAccessType: string;
  availability: ModelAvailability;
  docsUrl: string;
  notes: string;
  lastVerifiedAt: string;
};

export type CatalogAuditSummary = {
  existingProjectProviders: number;
  csvProviderNames: number;
  totalCatalogProviders: number;
  verifiedOfficialProviders: number;
  chatAdapterReadyProviders: number;
  csvTotalModels: number;
  verifiedActiveModels: number;
  dynamicHostPlaceholders: number;
  pendingVerificationModels: number;
  legacyModels: number;
  shutDownModels: number;
  unavailableModels: number;
};

const EXTRA_MIGRATED_PROVIDERS: ReadonlyArray<ProviderCatalogEntry> = [
  {
    id: "cloudinary",
    name: "Cloudinary",
    shortDescription:
      "Cloud media storage for My Stories scenes, book assets, and direct browser uploads.",
    role: "first_party_api",
    inOriginalProject: true,
    inCsvCatalog: false,
    capabilities: ["storage"],
    accessTypes: ["free_tier", "paid"],
    maxKeys: null,
    chatAdapterReady: false,
    officialLinks: {
      website: "https://cloudinary.com/",
      apiPlatform: "https://console.cloudinary.com/",
      docsUrl: "https://cloudinary.com/documentation",
      apiKeyPage: "https://console.cloudinary.com/settings/api-keys",
      usageDashboard: "https://console.cloudinary.com/pm/",
      billingDashboard: "https://console.cloudinary.com/settings/billing",
      modelsDocsUrl: "https://cloudinary.com/documentation/upload_images",
    },
    connectionDetails: {
      apiBaseUrl: "https://api.cloudinary.com/v1_1",
      chatEndpoint: null,
      authMethod: "Cloudinary URL (cloudinary://api_key:api_secret@cloud_name)",
      passesThroughBackend: true,
      externalProxy: null,
      verificationStatus: "verified_official",
    },
    pricingSummary: "Free tier available with monthly credits; pay-as-you-grow storage & bandwidth.",
    usageLimitsNote:
      "Unlimited credentials supported in YFactory Vault. API Secret stays on backend; direct browser uploads use short-lived signed signatures.",
  },
  {
    id: "cloudflare",
    name: "Cloudflare Workers AI",
    shortDescription:
      "Cloudflare Workers AI image generation (FLUX.1 Schnell) powered by your own Account ID and API Token.",
    role: "first_party_api",
    inOriginalProject: true,
    inCsvCatalog: false,
    capabilities: ["image_generation"],
    accessTypes: ["free_tier", "paid"],
    maxKeys: null,
    chatAdapterReady: false,
    officialLinks: {
      website: "https://www.cloudflare.com/",
      apiPlatform: "https://dash.cloudflare.com/",
      docsUrl: "https://developers.cloudflare.com/workers-ai/",
      apiKeyPage: "https://dash.cloudflare.com/profile/api-tokens",
      usageDashboard: "https://dash.cloudflare.com/",
      billingDashboard: "https://dash.cloudflare.com/",
      modelsDocsUrl: "https://developers.cloudflare.com/workers-ai/models/",
    },
    connectionDetails: {
      apiBaseUrl: "https://api.cloudflare.com/client/v4",
      chatEndpoint: null,
      authMethod: "Account ID + API Token (account_id:api_token)",
      passesThroughBackend: true,
      externalProxy: null,
      verificationStatus: "verified_official",
    },
    pricingSummary: "Daily free Neurons allowance on Cloudflare Workers AI, then pay-per-use.",
    usageLimitsNote:
      "Unlimited Account ID + API Token pairs supported with automatic failover across keys. Tokens stay encrypted on backend.",
  },
  {
    id: "agnes",
    name: "Agnes AI",
    shortDescription:
      "High-speed image generation and reference-based image editing for Image Studio and My Stories.",
    role: "first_party_api",
    inOriginalProject: true,
    inCsvCatalog: false,
    capabilities: ["image_generation", "image_editing"],
    accessTypes: ["paid", "free_tier"],
    maxKeys: null,
    chatAdapterReady: false,
    officialLinks: {
      website: "https://agnes-ai.com/",
      apiPlatform: "https://apihub.agnes-ai.com/",
      docsUrl: "https://apihub.agnes-ai.com/",
      apiKeyPage: "https://apihub.agnes-ai.com/",
      usageDashboard: "https://apihub.agnes-ai.com/",
      billingDashboard: "https://apihub.agnes-ai.com/",
      modelsDocsUrl: "https://apihub.agnes-ai.com/",
    },
    connectionDetails: {
      apiBaseUrl: "https://apihub.agnes-ai.com/v1",
      chatEndpoint: null,
      authMethod: "Bearer Token (Authorization: Bearer <API_KEY>)",
      passesThroughBackend: true,
      externalProxy: null,
      verificationStatus: "verified_official",
    },
    pricingSummary: "Billed via your Agnes AI API account balance.",
    usageLimitsNote:
      "Unlimited API keys supported in YFactory Vault with automatic rotation & failover.",
  },
];

// Unified catalog:
// - Unlimited API keys per provider (maxKeys = null)
// - Enrich existing Z.ai & Zhipu AI (GLM) with image_generation WITHOUT creating a duplicate GLM provider
// - Register Cloudinary, Cloudflare Workers AI, and Agnes AI officially
const BASE_CATALOG_IDS = new Set(PROVIDER_CATALOG_DATA.map((entry) => entry.id));

export const PROVIDER_CATALOG: ReadonlyArray<ProviderCatalogEntry> = [
  ...EXTRA_MIGRATED_PROVIDERS.filter((entry) => !BASE_CATALOG_IDS.has(entry.id)),
  ...PROVIDER_CATALOG_DATA.map((entry) => {
    const capabilities =
      (entry.id === "z-ai" || entry.id === "zhipu-ai") &&
      !entry.capabilities.includes("image_generation")
        ? ([...entry.capabilities, "image_generation"] as ProviderCapability[])
        : entry.capabilities;
    return {
      ...entry,
      capabilities,
      maxKeys: null,
    };
  }),
];

const EXTRA_MIGRATED_MODELS: ReadonlyArray<ModelRegistryEntry> = [
  // Cloudinary (Media Storage & Delivery)
  {
    id: "yf_cloudinary_image_upload",
    providerId: "cloudinary",
    creatorName: "Cloudinary",
    apiHosts: ["api.cloudinary.com", "res.cloudinary.com"],
    modelName: "Cloudinary Image Upload & CDN",
    modelId: "cloudinary-image-upload",
    category: "media_storage",
    capabilities: ["storage"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://cloudinary.com/documentation/image_upload_api_reference",
    notes: "Signed & direct cloud image storage for My Stories scenes and temporary image-edit references.",
    lastVerifiedAt: "2026-12-03",
  },
  {
    id: "yf_cloudinary_media_transform",
    providerId: "cloudinary",
    creatorName: "Cloudinary",
    apiHosts: ["api.cloudinary.com", "res.cloudinary.com"],
    modelName: "Cloudinary Auto-Optimize & WebP Transform",
    modelId: "cloudinary-media-transform",
    category: "media_storage",
    capabilities: ["storage", "image_editing"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://cloudinary.com/documentation/image_transformations",
    notes: "Automatic WebP conversion, thumbnail generation (w_400,q_auto,f_auto), and CDN asset delivery.",
    lastVerifiedAt: "2026-12-03",
  },
  // Cloudflare Workers AI
  {
    id: "yf_cf_flux_1_schnell",
    providerId: "cloudflare",
    creatorName: "Black Forest Labs / Cloudflare",
    apiHosts: ["api.cloudflare.com"],
    modelName: "FLUX.1 Schnell (Workers AI)",
    modelId: "@cf/black-forest-labs/flux-1-schnell",
    category: "image_generation",
    capabilities: ["image_generation"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/",
    notes: "Primary fast image generation model on Cloudflare Workers AI used by YFactory Image Studio & My Stories.",
    lastVerifiedAt: "2026-12-03",
  },
  {
    id: "yf_cf_sdxl_base",
    providerId: "cloudflare",
    creatorName: "Stability AI / Cloudflare",
    apiHosts: ["api.cloudflare.com"],
    modelName: "Stable Diffusion XL Base 1.0",
    modelId: "@cf/stabilityai/stable-diffusion-xl-base-1.0",
    category: "image_generation",
    capabilities: ["image_generation"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://developers.cloudflare.com/workers-ai/models/stable-diffusion-xl-base-1.0/",
    notes: "High-detail text-to-image diffusion model hosted on Cloudflare Workers AI.",
    lastVerifiedAt: "2026-12-03",
  },
  {
    id: "yf_cf_sdxl_lightning",
    providerId: "cloudflare",
    creatorName: "ByteDance / Cloudflare",
    apiHosts: ["api.cloudflare.com"],
    modelName: "SDXL Lightning (Workers AI)",
    modelId: "@cf/bytedance/stable-diffusion-xl-lightning",
    category: "image_generation",
    capabilities: ["image_generation"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://developers.cloudflare.com/workers-ai/models/stable-diffusion-xl-lightning/",
    notes: "Ultra-fast few-step SDXL image generation on Cloudflare Workers AI.",
    lastVerifiedAt: "2026-12-03",
  },
  {
    id: "yf_cf_lucid_origin",
    providerId: "cloudflare",
    creatorName: "Leonardo / Cloudflare",
    apiHosts: ["api.cloudflare.com"],
    modelName: "Leonardo Lucid Origin (Workers AI)",
    modelId: "@cf/leonardo/lucid-origin",
    category: "image_generation",
    capabilities: ["image_generation"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://developers.cloudflare.com/workers-ai/models/",
    notes: "Sharp photorealistic and illustrative image generation on Cloudflare Workers AI.",
    lastVerifiedAt: "2026-12-03",
  },
  {
    id: "yf_cf_llama_33_70b",
    providerId: "cloudflare",
    creatorName: "Meta / Cloudflare",
    apiHosts: ["api.cloudflare.com"],
    modelName: "Llama 3.3 70B Instruct FP8 Fast",
    modelId: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    category: "text_chat",
    capabilities: ["chat", "code"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/",
    notes: "Fast quantized Llama 3.3 70B text & coding model on Cloudflare Workers AI.",
    lastVerifiedAt: "2026-12-03",
  },
  // Agnes AI
  {
    id: "yf_agnes_image_25_flash",
    providerId: "agnes",
    creatorName: "Agnes AI",
    apiHosts: ["apihub.agnes-ai.com"],
    modelName: "Agnes Image 2.5 Flash",
    modelId: "agnes-image-2.5-flash",
    category: "image_generation",
    capabilities: ["image_generation"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://apihub.agnes-ai.com/",
    notes: "Primary high-speed text-to-image model used by YFactory Image Studio and My Stories (native 16:9, 9:16, 1:1).",
    lastVerifiedAt: "2026-12-03",
  },
  {
    id: "yf_agnes_image_20_flash",
    providerId: "agnes",
    creatorName: "Agnes AI",
    apiHosts: ["apihub.agnes-ai.com"],
    modelName: "Agnes Image 2.0 Flash (Image Edit)",
    modelId: "agnes-image-2.0-flash",
    category: "image_generation",
    capabilities: ["image_generation", "image_editing"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://apihub.agnes-ai.com/",
    notes: "Reference-based image editing model powering YFactory Image Edit.",
    lastVerifiedAt: "2026-12-03",
  },
  // Z.ai (GLM) — enrich existing Z.ai catalog with its real active image & flash models
  {
    id: "yf_zai_glm_image",
    providerId: "z-ai",
    creatorName: "Z.ai / Zhipu AI",
    apiHosts: ["open.bigmodel.cn"],
    modelName: "GLM Image",
    modelId: "glm-image",
    category: "image_generation",
    capabilities: ["image_generation"],
    accessType: "paid",
    rawAccessType: "Paid API",
    availability: "active",
    docsUrl: "https://open.bigmodel.cn/",
    notes: "Official GLM image generation model (1280x1280) used in YFactory Image Studio & My Stories.",
    lastVerifiedAt: "2026-12-03",
  },
  {
    id: "yf_zai_glm_47_flash",
    providerId: "z-ai",
    creatorName: "Z.ai / Zhipu AI",
    apiHosts: ["open.bigmodel.cn"],
    modelName: "GLM-4.7 Flash",
    modelId: "glm-4.7-flash",
    category: "text_chat",
    capabilities: ["chat", "code"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://open.bigmodel.cn/",
    notes: "Fast GLM text model used for chat and My Stories scene motion prompts & narration.",
    lastVerifiedAt: "2026-12-03",
  },
  {
    id: "yf_zai_glm_45_air",
    providerId: "z-ai",
    creatorName: "Z.ai / Zhipu AI",
    apiHosts: ["open.bigmodel.cn"],
    modelName: "GLM-4.5 Air",
    modelId: "glm-4.5-air",
    category: "text_chat",
    capabilities: ["chat", "code"],
    accessType: "free_tier",
    rawAccessType: "Free Tier / Paid",
    availability: "active",
    docsUrl: "https://open.bigmodel.cn/",
    notes: "Lightweight high-speed GLM model for chat and coding.",
    lastVerifiedAt: "2026-12-03",
  },
];

const EXISTING_MODEL_KEYS = new Set(
  MODEL_REGISTRY_DATA.map((m) => `${m.providerId}::${m.modelId}`),
);

export const MODEL_REGISTRY: ReadonlyArray<ModelRegistryEntry> = [
  ...EXTRA_MIGRATED_MODELS.filter(
    (m) => !EXISTING_MODEL_KEYS.has(`${m.providerId}::${m.modelId}`),
  ),
  ...MODEL_REGISTRY_DATA,
];

const PROVIDER_BY_ID = new Map<string, ProviderCatalogEntry>(
  PROVIDER_CATALOG.map((entry) => [entry.id, entry]),
);

export function findCatalogProvider(
  providerId: string,
): ProviderCatalogEntry | null {
  const normalized = providerId.trim().toLowerCase();
  return PROVIDER_BY_ID.get(normalized) ?? null;
}

export function getCatalogProviderKeyLimit(_providerId: string): number | null {
  // Unlimited API keys per provider across YFactory.
  return null;
}

export function getModelsForProvider(
  providerId: string,
  includeInactive = false,
): ModelRegistryEntry[] {
  const normalized = providerId.trim().toLowerCase();
  return MODEL_REGISTRY.filter((model) => {
    if (model.providerId !== normalized) return false;
    if (!includeInactive) {
      return (
        model.availability === "active" ||
        model.availability === "pending_verification" ||
        model.availability === "dynamic_host"
      );
    }
    return true;
  });
}

export function isModelActiveForExecution(model: ModelRegistryEntry): boolean {
  return (
    model.availability === "active" ||
    model.availability === "pending_verification"
  );
}

export function queryModelRegistry(filters: {
  providerId?: string;
  category?: ModelCategory;
  capability?: ProviderCapability;
  accessType?: ModelAccessType;
  query?: string;
  includeInactive?: boolean;
}): ModelRegistryEntry[] {
  const q = filters.query?.trim().toLowerCase() ?? "";
  return MODEL_REGISTRY.filter((model) => {
    if (filters.providerId && model.providerId !== filters.providerId.toLowerCase()) {
      return false;
    }
    if (filters.category && model.category !== filters.category) {
      return false;
    }
    if (filters.capability && !model.capabilities.includes(filters.capability)) {
      return false;
    }
    if (filters.accessType && model.accessType !== filters.accessType) {
      return false;
    }
    if (!filters.includeInactive) {
      if (
        model.availability === "shut_down" ||
        model.availability === "legacy" ||
        model.availability === "unavailable"
      ) {
        return false;
      }
    }
    if (q) {
      const hay = [
        model.modelName,
        model.modelId,
        model.creatorName,
        model.providerId,
        ...model.apiHosts,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getCatalogAuditSummary(): CatalogAuditSummary {
  const csvModels = MODEL_REGISTRY.filter((m) => m.id.startsWith("csv_"));
  return {
    existingProjectProviders: PROVIDER_CATALOG.filter((p) => p.inOriginalProject).length,
    csvProviderNames: PROVIDER_CATALOG.filter((p) => p.inCsvCatalog).length,
    totalCatalogProviders: PROVIDER_CATALOG.length,
    verifiedOfficialProviders: PROVIDER_CATALOG.filter(
      (p) => p.connectionDetails.verificationStatus === "verified_official",
    ).length,
    chatAdapterReadyProviders: PROVIDER_CATALOG.filter((p) => p.chatAdapterReady).length,
    csvTotalModels: csvModels.length,
    verifiedActiveModels: MODEL_REGISTRY.filter((m) => m.availability === "active").length,
    dynamicHostPlaceholders: csvModels.filter((m) => m.availability === "dynamic_host").length,
    pendingVerificationModels: csvModels.filter((m) => m.availability === "pending_verification").length,
    legacyModels: csvModels.filter((m) => m.availability === "legacy").length,
    shutDownModels: csvModels.filter((m) => m.availability === "shut_down").length,
    unavailableModels: csvModels.filter((m) => m.availability === "unavailable").length,
  };
}