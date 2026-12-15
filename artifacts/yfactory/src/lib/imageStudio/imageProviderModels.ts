import {
  findCatalogProvider,
  MODEL_REGISTRY,
} from "../browserProviderCatalog";
import { isProviderCorsBlocked } from "../directAiTransport";
import type { BrowserVaultKeyMetadata } from "../e2eeBrowserVault";
import { normalizeKeyStatusWithExpiry } from "../modelKeyResolver";

export type ImageStudioModelStatus = "auto" | "ready" | "cooldown" | "free";

export type ImageStudioModelOption = {
  /** Select value: "auto", "pollinations", or "pc:<providerId>::<keyId>::<modelId>" */
  value: string;
  providerId: string;
  providerName: string;
  modelId?: string;
  keyId?: string;
  label: string;
  status: ImageStudioModelStatus;
  supportsCreate: boolean;
  supportsEdit: boolean;
};

export type ParsedImageModelSelection = {
  isAuto: boolean;
  providerId: string;
  keyId?: string;
  modelId?: string;
};

const SELECTION_PREFIX = "pc:";

const KNOWN_CREATE_IMAGE_PROVIDERS = new Set([
  "agnes",
  "openai",
  "gemini",
  "google",
  "together-ai",
  "xai",
  "openrouter",
  "cloudflare",
  "z-ai",
  "zhipu-ai",
  "glm",
  "alibaba",
  "fireworks-ai",
]);

const KNOWN_EDIT_IMAGE_PROVIDERS = new Set([
  "agnes",
  "openai",
  "gemini",
  "google",
]);

const DEFAULT_CREATE_MODELS: Record<string, string> = {
  agnes: "agnes-image-2.5-flash",
  openai: "gpt-image-1",
  gemini: "gemini-2.5-flash-image",
  google: "gemini-2.5-flash-image",
  xai: "grok-2-image",
  "together-ai": "black-forest-labs/FLUX.1-schnell",
  cloudflare: "@cf/black-forest-labs/flux-1-schnell",
  "z-ai": "glm-image",
  "zhipu-ai": "glm-image",
  glm: "glm-image",
};

const DEFAULT_EDIT_MODELS: Record<string, string> = {
  agnes: "agnes-image-2.0-flash",
  openai: "gpt-image-1",
  gemini: "gemini-2.5-flash-image",
  google: "gemini-2.5-flash-image",
};

const IMAGE_MODEL_ID_PATTERN =
  /(?:image|imagen|flux|dall-e|dalle|banana|sdxl|stable-diffusion|recraft|ideogram|photon|cogview|wanx|seedream|midjourney|kandinsky|playground-v|kolors|hunyuan-image|qwen-image|grok-2-image|glm-image|agnes-image)/i;

const NON_IMAGE_MODEL_ID_PATTERN =
  /(?:whisper|tts|embedding|rerank|moderation|transcribe|audio|realtime|veo|sora|kling|runway|luma-ray)/i;

function norm(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function formatImageModelSelection(
  providerId: string,
  keyId: string,
  modelId: string,
): string {
  return `${SELECTION_PREFIX}${norm(providerId)}::${keyId.trim()}::${modelId.trim()}`;
}

export function parseImageModelSelection(
  value: string | null | undefined,
): ParsedImageModelSelection {
  const raw = (value ?? "").trim();
  if (!raw || raw.toLowerCase() === "auto") {
    return { isAuto: true, providerId: "auto" };
  }
  if (raw.startsWith(SELECTION_PREFIX)) {
    const rest = raw.slice(SELECTION_PREFIX.length);
    const parts = rest.split("::");
    const providerId = norm(parts[0]);
    const keyId = (parts[1] ?? "").trim() || undefined;
    const modelId = parts.slice(2).join("::").trim() || undefined;
    if (!providerId) {
      return { isAuto: true, providerId: "auto" };
    }
    return {
      isAuto: false,
      providerId,
      keyId,
      modelId,
    };
  }
  return {
    isAuto: false,
    providerId: norm(raw),
  };
}

export function isImageCapableModelId(
  modelId: string,
  providerId?: string,
): boolean {
  const clean = modelId.trim();
  if (!clean) return false;
  if (NON_IMAGE_MODEL_ID_PATTERN.test(clean)) return false;

  const lowerId = clean.toLowerCase();
  const lowerProvider = norm(providerId);

  const catalogMatch = MODEL_REGISTRY.find(
    (entry) =>
      entry.modelId.toLowerCase() === lowerId &&
      (!lowerProvider || entry.providerId.toLowerCase() === lowerProvider),
  );
  if (catalogMatch) {
    return (
      catalogMatch.category === "image_generation" ||
      catalogMatch.capabilities.includes("image_generation") ||
      catalogMatch.capabilities.includes("image_editing")
    );
  }

  return IMAGE_MODEL_ID_PATTERN.test(clean);
}

function providerSupportsCreate(
  providerId: string,
  hasCustomBaseUrl: boolean,
  hasExplicitImageModels: boolean,
): boolean {
  if (isProviderCorsBlocked(providerId) && !hasCustomBaseUrl) {
    return false;
  }
  if (KNOWN_CREATE_IMAGE_PROVIDERS.has(providerId)) return true;
  if (hasCustomBaseUrl && hasExplicitImageModels) return true;
  const catalog = findCatalogProvider(providerId);
  if (
    catalog &&
    (catalog.capabilities.includes("image_generation") ||
      catalog.capabilities.includes("image_editing"))
  ) {
    return Boolean(hasCustomBaseUrl || catalog.connectionDetails.apiBaseUrl);
  }
  return false;
}

function providerSupportsEdit(
  providerId: string,
  hasCustomBaseUrl: boolean,
): boolean {
  if (isProviderCorsBlocked(providerId) && !hasCustomBaseUrl) {
    return false;
  }
  if (KNOWN_EDIT_IMAGE_PROVIDERS.has(providerId)) return true;
  if (hasCustomBaseUrl) return true;
  return false;
}

function resolveProviderDisplayName(
  key: Pick<BrowserVaultKeyMetadata, "provider" | "providerName">,
): string {
  const custom = (key.providerName ?? "").trim();
  if (custom) return custom;
  const providerId = norm(key.provider);
  if (providerId === "agnes") return "Agnes AI";
  if (providerId === "glm") return "GLM";
  const catalog = findCatalogProvider(providerId);
  if (catalog?.name) return catalog.name;
  return key.provider.trim() || "Custom";
}

function priorityScore(key: BrowserVaultKeyMetadata): number {
  let score = 0;
  if (key.status === "ready") score += 100;
  else if (key.status === "cooldown") score += 20;
  if (key.isDefault) score += 10;
  return score;
}

export function buildImageStudioModelOptions(
  keys: ReadonlyArray<BrowserVaultKeyMetadata>,
  options: {
    autoLabel?: string;
    mode?: "create" | "edit";
    now?: number;
  } = {},
): ImageStudioModelOption[] {
  const mode = options.mode ?? "create";
  const now = options.now ?? Date.now();
  const autoOption: ImageStudioModelOption = {
    value: "auto",
    providerId: "auto",
    providerName: "Auto",
    label: options.autoLabel?.trim() || "Auto",
    status: "auto",
    supportsCreate: true,
    supportsEdit: true,
  };

  // Normalize cooldown expiries and keep only enabled, non-failing, unlocked keys
  const usableKeys = keys
    .map((k) => normalizeKeyStatusWithExpiry(k, now).key)
    .filter((k) => k.enabled !== false && k.status !== "failing" && k.status !== "locked")
    .sort((a, b) => {
      const diff = priorityScore(b) - priorityScore(a);
      if (diff !== 0) return diff;
      return a.createdAt - b.createdAt;
    });

  const dynamicOptions: ImageStudioModelOption[] = [];
  const seen = new Set<string>();

  for (const key of usableKeys) {
    const providerId = norm(key.provider);
    if (!providerId) continue;

    const hasCustomBaseUrl = Boolean(key.customBaseUrl && key.customBaseUrl.trim());
    const explicitImageModels = (Array.isArray(key.models) ? key.models : [])
      .map((m) => m.trim())
      .filter((m) => isImageCapableModelId(m, providerId));

    const canCreate = providerSupportsCreate(
      providerId,
      hasCustomBaseUrl,
      explicitImageModels.length > 0,
    );
    const canEdit = providerSupportsEdit(providerId, hasCustomBaseUrl);

    if (mode === "create" && !canCreate) continue;
    if (mode === "edit" && !canEdit) continue;

    const providerName = resolveProviderDisplayName(key);
    const status: ImageStudioModelStatus =
      key.status === "cooldown" ? "cooldown" : "ready";

    const modelsToExpose: string[] = [...explicitImageModels];
    if (modelsToExpose.length === 0) {
      const fallbackModel =
        mode === "edit"
          ? DEFAULT_EDIT_MODELS[providerId]
          : DEFAULT_CREATE_MODELS[providerId];
      if (fallbackModel) {
        modelsToExpose.push(fallbackModel);
      } else if (hasCustomBaseUrl && key.models.length > 0) {
        // Custom OpenAI-compatible provider with user-specified models
        modelsToExpose.push(key.models[0]!.trim());
      }
    }

    for (const modelId of modelsToExpose) {
      if (!modelId) continue;
      // In edit mode, skip Imagen-only models that don't support reference-image editing
      if (mode === "edit" && /^imagen-/i.test(modelId)) continue;

      const dedupeKey = `${providerId}::${modelId.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      dynamicOptions.push({
        value: formatImageModelSelection(providerId, key.id, modelId),
        providerId,
        providerName,
        modelId,
        keyId: key.id,
        label: `${providerName} · ${modelId}`,
        status,
        supportsCreate: canCreate,
        supportsEdit: canEdit && !/^imagen-/i.test(modelId),
      });
    }
  }

  const result: ImageStudioModelOption[] = [autoOption, ...dynamicOptions];

  if (mode === "create") {
    result.push({
      value: "pollinations",
      providerId: "pollinations",
      providerName: "Pollinations",
      modelId: "flux",
      label: "Pollinations",
      status: "free",
      supportsCreate: true,
      supportsEdit: false,
    });
  }

  return result;
}

export function resolveSelectedImageModelValue(
  currentValue: string | null | undefined,
  options: ReadonlyArray<ImageStudioModelOption>,
): string {
  const raw = (currentValue ?? "").trim();
  if (!raw || raw === "auto") return "auto";

  const exact = options.find((opt) => opt.value === raw);
  if (exact) return exact.value;

  const parsed = parseImageModelSelection(raw);
  if (parsed.isAuto) return "auto";

  // Match by provider + modelId if keyId rotated
  if (parsed.modelId) {
    const byModel = options.find(
      (opt) =>
        opt.providerId === parsed.providerId &&
        opt.modelId?.toLowerCase() === parsed.modelId?.toLowerCase(),
    );
    if (byModel) return byModel.value;
  }

  // Match legacy provider-only values (e.g. "agnes", "openai") to the first matching Provider Center entry
  const byProvider = options.find((opt) => opt.providerId === parsed.providerId);
  if (byProvider) return byProvider.value;

  return "auto";
}
