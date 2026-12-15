import {
  clearBrowserKeyFailure,
  listAllBrowserVaultKeysWithSecrets,
  listDecryptedBrowserProviderKeys,
  recordBrowserKeyFailure,
  type BrowserDecryptedKey,
} from "@/lib/e2eeBrowserVault";
import { loadChatModels, sendChatCompletion } from "@/lib/chatApi";
import {
  buildCloudflareEndpoints,
  DIRECT_PROVIDER_ROUTES,
  isProviderCorsBlocked,
  parseCloudflareCredential,
  stripTrailingClientV4ForRelay,
  type ParsedCloudflareCredential,
} from "@/lib/directAiTransport";
import { parseImageModelSelection } from "@/lib/imageStudio/imageProviderModels";

export type BrowserImageAspectRatio = "16:9" | "9:16" | "1:1" | "3:4";

export type BrowserGeneratedImageAsset = {
  dataUrl: string;
  mimeType: string;
  provider: string;
  sourceUrl?: string;
  sizeBytes: number;
};

export type ParsedCloudinaryCred = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
};

export type ParsedCloudflareCred = ParsedCloudflareCredential;

export type BrowserCloudinaryUploadResult = {
  secureUrl: string;
  thumbnailUrl: string;
  publicId: string;
  bytes: number;
  format: string;
  folder: string;
};

export type BrowserImageFailureCode =
  | "missing_key"
  | "rate_limited"
  | "auth_failed"
  | "timeout"
  | "bad_prompt"
  | "network_error";

export class BrowserImageEngineError extends Error {
  constructor(
    message: string,
    public readonly code: BrowserImageFailureCode,
  ) {
    super(message);
    this.name = "BrowserImageEngineError";
  }
}

const SINGLE_IMAGE_RESTRICTION =
  "single image, one scene only, no grid, no collage, no panels, no text overlay";

const POLLINATIONS_SIZES: Record<
  BrowserImageAspectRatio,
  { width: number; height: number }
> = {
  "16:9": { width: 1344, height: 756 },
  "9:16": { width: 756, height: 1344 },
  "1:1": { width: 1024, height: 1024 },
  "3:4": { width: 896, height: 1152 },
};

export function parseCloudinaryCredentialBrowser(
  raw: string | undefined | null,
): ParsedCloudinaryCred | null {
  const clean = String(raw ?? "").trim();
  if (!clean) return null;
  if (clean.startsWith("{")) {
    try {
      const obj = JSON.parse(clean) as Record<string, unknown>;
      const cloudName = String(obj.cloudName ?? obj.cloud_name ?? "").trim();
      const apiKey = String(obj.apiKey ?? obj.api_key ?? "").trim();
      const apiSecret = String(obj.apiSecret ?? obj.api_secret ?? "").trim();
      if (cloudName && apiKey && apiSecret) {
        return { cloudName, apiKey, apiSecret };
      }
    } catch {
      return null;
    }
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === "cloudinary:") {
      const cloudName = parsed.hostname.trim();
      const apiKey = decodeURIComponent(parsed.username).trim();
      const apiSecret = decodeURIComponent(parsed.password).trim();
      if (cloudName && apiKey && apiSecret) {
        return { cloudName, apiKey, apiSecret };
      }
    }
  } catch {
    // fallback to colon-separated format
  }
  const parts = clean.split(":");
  if (parts.length === 3 && parts[0]?.trim() && parts[1]?.trim() && parts[2]?.trim()) {
    return {
      cloudName: parts[0].trim(),
      apiKey: parts[1].trim(),
      apiSecret: parts[2].trim(),
    };
  }
  return null;
}

export function parseCloudflareCredentialBrowser(
  raw: string | undefined | null,
): ParsedCloudflareCred | null {
  return parseCloudflareCredential(raw);
}

export function cloudinaryThumbnailUrl(url: string): string {
  return url.includes("/image/upload/")
    ? url.replace("/image/upload/", "/image/upload/w_400,q_auto,f_auto/")
    : url;
}

async function sha1Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-1", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function createTimedSignal(
  timeoutMs: number,
  external?: AbortSignal,
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener("abort", onAbort, { once: true });
  }
  return {
    controller,
    cleanup: () => {
      clearTimeout(timer);
      if (external) external.removeEventListener("abort", onAbort);
    },
  };
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image blob."));
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Invalid image reader output."));
    };
    reader.readAsDataURL(blob);
  });
}

export async function compressImageDataUrl(
  imageDataOrUrl: string,
  maxEdge = 1024,
  quality = 0.8,
): Promise<{ dataUrl: string; blob: Blob; sizeBytes: number }> {
  const resp = await fetch(imageDataOrUrl);
  if (!resp.ok) throw new Error("Image source could not be read.");
  const originalBlob = await resp.blob();
  let outputBlob = originalBlob;

  try {
    const bitmap = await createImageBitmap(originalBlob);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      outputBlob =
        (await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/webp", quality),
        )) ?? originalBlob;
    }
    bitmap.close();
  } catch {
    outputBlob = originalBlob;
  }

  const dataUrl = await blobToDataUrl(outputBlob);
  return { dataUrl, blob: outputBlob, sizeBytes: outputBlob.size };
}

export async function uploadImageToCloudinaryDirect(
  imageDataOrUrl: string,
  folder: string,
  publicId: string,
  signal?: AbortSignal,
): Promise<BrowserCloudinaryUploadResult | null> {
  const entries = await listDecryptedBrowserProviderKeys(["cloudinary"], {
    includeCooldown: false,
  });
  for (const entry of entries) {
    const cred = parseCloudinaryCredentialBrowser(entry.value);
    if (!cred) {
      void recordBrowserKeyFailure(entry.id, 401);
      continue;
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const params: Record<string, string> = {
      folder,
      overwrite: "false",
      public_id: publicId,
      timestamp: String(timestamp),
    };
    const canonical = Object.entries(params)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join("&");
    const signature = await sha1Hex(`${canonical}${cred.apiSecret}`);

    const form = new FormData();
    form.append("file", imageDataOrUrl);
    form.append("api_key", cred.apiKey);
    form.append("timestamp", String(timestamp));
    form.append("folder", folder);
    form.append("public_id", publicId);
    form.append("overwrite", "false");
    form.append("signature", signature);

    const { controller, cleanup } = createTimedSignal(45_000, signal);
    try {
      const resp = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cred.cloudName)}/image/upload`,
        { method: "POST", body: form, signal: controller.signal },
      );
      if (!resp.ok) {
        if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
          void recordBrowserKeyFailure(entry.id, resp.status);
          continue;
        }
        continue;
      }
      const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
      const secureUrl = typeof json?.secure_url === "string" ? json.secure_url : "";
      if (!secureUrl) continue;
      void clearBrowserKeyFailure(entry.id);
      return {
        secureUrl,
        thumbnailUrl: cloudinaryThumbnailUrl(secureUrl),
        publicId: typeof json?.public_id === "string" ? json.public_id : `${folder}/${publicId}`,
        bytes: typeof json?.bytes === "number" ? json.bytes : 0,
        format: typeof json?.format === "string" ? json.format : "webp",
        folder,
      };
    } catch {
      if (signal?.aborted) throw new Error("Upload aborted.");
      continue;
    } finally {
      cleanup();
    }
  }
  return null;
}

async function fetchImageUrlAsAsset(
  url: string,
  provider: string,
  signal?: AbortSignal,
): Promise<BrowserGeneratedImageAsset> {
  try {
    const resp = await fetch(url, { signal });
    if (resp.ok) {
      const contentType = resp.headers.get("content-type") ?? "image/png";
      if (contentType.toLowerCase().startsWith("image/")) {
        const blob = await resp.blob();
        const dataUrl = await blobToDataUrl(blob);
        return {
          dataUrl,
          mimeType: blob.type || contentType,
          provider,
          sourceUrl: url,
          sizeBytes: blob.size,
        };
      }
    }
  } catch {
    // Some CDNs block fetch CORS while allowing direct <img> display & Cloudinary URL ingestion
  }
  return {
    dataUrl: url,
    mimeType: "image/png",
    provider,
    sourceUrl: url,
    sizeBytes: 0,
  };
}

async function parseJsonImageResponse(
  response: Response,
  provider: string,
  signal?: AbortSignal,
): Promise<BrowserGeneratedImageAsset> {
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.startsWith("image/")) {
    const blob = await response.blob();
    const dataUrl = await blobToDataUrl(blob);
    return {
      dataUrl,
      mimeType: blob.type || contentType,
      provider,
      sizeBytes: blob.size,
    };
  }

  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!payload) {
    throw new BrowserImageEngineError("Provider returned an invalid response.", "timeout");
  }
  const first =
    Array.isArray(payload.data) && payload.data[0] && typeof payload.data[0] === "object"
      ? (payload.data[0] as Record<string, unknown>)
      : {};
  const b64 =
    (typeof first.b64_json === "string" && first.b64_json) ||
    (typeof first.base64 === "string" && first.base64) ||
    (typeof payload.b64_json === "string" && payload.b64_json) ||
    (typeof payload.base64 === "string" && payload.base64) ||
    (typeof (payload.result as Record<string, unknown> | undefined)?.image === "string" &&
      String((payload.result as Record<string, unknown>).image)) ||
    "";

  if (b64) {
    const cleanDataUrl = b64.startsWith("data:image/")
      ? b64
      : `data:image/png;base64,${b64}`;
    return {
      dataUrl: cleanDataUrl,
      mimeType: "image/png",
      provider,
      sizeBytes: Math.round((b64.length * 3) / 4),
    };
  }

  const url =
    (typeof first.url === "string" && first.url) ||
    (typeof payload.url === "string" && payload.url) ||
    "";
  if (url && url.startsWith("https://")) {
    return fetchImageUrlAsAsset(url, provider, signal);
  }
  throw new BrowserImageEngineError("Provider returned no usable image.", "timeout");
}

function mapImageHttpFailureCode(status: number): BrowserImageFailureCode {
  if (status === 401 || status === 403) return "auth_failed";
  if (status === 429) return "rate_limited";
  if (status === 400) return "bad_prompt";
  return "timeout";
}

function parseDataUrlParts(
  dataUrl: string,
): { mimeType: string; base64: string } | null {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  return { mimeType: match[1]!, base64: match[2]! };
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const resp = await fetch(dataUrl);
  return resp.blob();
}

async function requestAgnesDirect(
  apiKey: string,
  prompt: string,
  aspectRatio: BrowserImageAspectRatio,
  customBaseUrl?: string | null,
  signal?: AbortSignal,
  modelId = "agnes-image-2.5-flash",
): Promise<BrowserGeneratedImageAsset> {
  const base = (customBaseUrl?.trim() || "https://apihub.agnes-ai.com/v1").replace(/\/+$/, "");
  const { controller, cleanup } = createTimedSignal(40_000, signal);
  try {
    const resp = await fetch(`${base}/images/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modelId || "agnes-image-2.5-flash",
        prompt,
        n: 1,
        size: "1K",
        ratio: aspectRatio,
        extra_body: { response_format: "url" },
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new BrowserImageEngineError(
        `Agnes AI returned HTTP ${resp.status}.`,
        mapImageHttpFailureCode(resp.status),
      );
    }
    return parseJsonImageResponse(resp, "agnes", controller.signal);
  } finally {
    cleanup();
  }
}

async function requestOpenAiImageDirect(
  apiKey: string,
  prompt: string,
  aspectRatio: BrowserImageAspectRatio,
  customBaseUrl?: string | null,
  signal?: AbortSignal,
  modelId = "gpt-image-1",
): Promise<BrowserGeneratedImageAsset> {
  const base = (customBaseUrl?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
  const cleanModel = modelId || "gpt-image-1";
  const isDalle3 = cleanModel.toLowerCase().includes("dall-e-3");
  const size = isDalle3
    ? aspectRatio === "16:9"
      ? "1792x1024"
      : aspectRatio === "9:16" || aspectRatio === "3:4"
        ? "1024x1792"
        : "1024x1024"
    : aspectRatio === "16:9"
      ? "1536x1024"
      : aspectRatio === "9:16" || aspectRatio === "3:4"
        ? "1024x1536"
        : "1024x1024";
  const { controller, cleanup } = createTimedSignal(45_000, signal);
  try {
    const resp = await fetch(`${base}/images/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: cleanModel,
        prompt,
        n: 1,
        size,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new BrowserImageEngineError(
        `OpenAI Image returned HTTP ${resp.status}.`,
        mapImageHttpFailureCode(resp.status),
      );
    }
    return parseJsonImageResponse(resp, "openai", controller.signal);
  } finally {
    cleanup();
  }
}

async function requestGeminiImageDirect(
  providerId: string,
  apiKey: string,
  prompt: string,
  aspectRatio: BrowserImageAspectRatio,
  modelId: string,
  customBaseUrl?: string | null,
  referenceImageDataUrl?: string,
  signal?: AbortSignal,
): Promise<BrowserGeneratedImageAsset> {
  const base = (
    customBaseUrl?.trim() || "https://generativelanguage.googleapis.com/v1beta"
  ).replace(/\/+$/, "");
  const cleanModel = (modelId || "gemini-2.5-flash-image").replace(/^models\//i, "");
  const { controller, cleanup } = createTimedSignal(50_000, signal);

  try {
    if (/^imagen-/i.test(cleanModel) && !referenceImageDataUrl) {
      const resp = await fetch(
        `${base}/models/${encodeURIComponent(cleanModel)}:predict`,
        {
          method: "POST",
          headers: {
            "x-goog-api-key": apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            instances: [{ prompt }],
            parameters: {
              sampleCount: 1,
              aspectRatio,
            },
          }),
          signal: controller.signal,
        },
      );
      if (!resp.ok) {
        throw new BrowserImageEngineError(
          `Gemini Imagen returned HTTP ${resp.status}.`,
          mapImageHttpFailureCode(resp.status),
        );
      }
      const payload = (await resp.json().catch(() => null)) as {
        predictions?: Array<{
          bytesBase64Encoded?: string;
          mimeType?: string;
        }>;
      } | null;
      const pred = payload?.predictions?.[0];
      if (!pred?.bytesBase64Encoded) {
        throw new BrowserImageEngineError("Gemini Imagen returned no image data.", "timeout");
      }
      const mimeType = pred.mimeType || "image/png";
      return {
        dataUrl: `data:${mimeType};base64,${pred.bytesBase64Encoded}`,
        mimeType,
        provider: providerId,
        sizeBytes: Math.round((pred.bytesBase64Encoded.length * 3) / 4),
      };
    }

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (referenceImageDataUrl) {
      const parsed = parseDataUrlParts(referenceImageDataUrl);
      if (parsed) {
        parts.unshift({
          inlineData: {
            mimeType: parsed.mimeType,
            data: parsed.base64,
          },
        });
      }
    }

    const resp = await fetch(
      `${base}/models/${encodeURIComponent(cleanModel)}:generateContent`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseModalities: ["TEXT", "IMAGE"],
          },
        }),
        signal: controller.signal,
      },
    );
    if (!resp.ok) {
      throw new BrowserImageEngineError(
        `Gemini Image returned HTTP ${resp.status}.`,
        mapImageHttpFailureCode(resp.status),
      );
    }

    const payload = (await resp.json().catch(() => null)) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
            inline_data?: { mime_type?: string; data?: string };
          }>;
        };
      }>;
    } | null;
    const responseParts = payload?.candidates?.[0]?.content?.parts ?? [];
    for (const part of responseParts) {
      const inline = part.inlineData ?? part.inline_data;
      const data = inline?.data;
      if (data) {
        const mimeType =
          (part.inlineData?.mimeType ?? part.inline_data?.mime_type) || "image/png";
        return {
          dataUrl: `data:${mimeType};base64,${data}`,
          mimeType,
          provider: providerId,
          sizeBytes: Math.round((data.length * 3) / 4),
        };
      }
    }
    throw new BrowserImageEngineError("Gemini returned no image output.", "timeout");
  } finally {
    cleanup();
  }
}

async function requestOpenRouterImageDirect(
  apiKey: string,
  prompt: string,
  modelId: string,
  customBaseUrl?: string | null,
  signal?: AbortSignal,
): Promise<BrowserGeneratedImageAsset> {
  const base = (customBaseUrl?.trim() || "https://openrouter.ai/api/v1").replace(/\/+$/, "");
  const { controller, cleanup } = createTimedSignal(50_000, signal);
  try {
    const resp = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: "user", content: prompt }],
        modalities: ["image", "text"],
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new BrowserImageEngineError(
        `OpenRouter Image returned HTTP ${resp.status}.`,
        mapImageHttpFailureCode(resp.status),
      );
    }
    const payload = (await resp.json().catch(() => null)) as {
      choices?: Array<{
        message?: {
          images?: Array<{ image_url?: { url?: string }; url?: string }>;
        };
      }>;
    } | null;
    const firstImg = payload?.choices?.[0]?.message?.images?.[0];
    const imageUrl = firstImg?.image_url?.url || firstImg?.url || "";
    if (imageUrl.startsWith("data:image/")) {
      const mime = parseDataUrlParts(imageUrl)?.mimeType || "image/png";
      return {
        dataUrl: imageUrl,
        mimeType: mime,
        provider: "openrouter",
        sizeBytes: Math.round((imageUrl.length * 3) / 4),
      };
    }
    if (imageUrl.startsWith("https://")) {
      return fetchImageUrlAsAsset(imageUrl, "openrouter", controller.signal);
    }
    throw new BrowserImageEngineError("OpenRouter returned no usable image.", "timeout");
  } finally {
    cleanup();
  }
}

async function requestOpenAiCompatibleImageDirect(
  providerId: string,
  apiKey: string,
  prompt: string,
  modelId: string,
  baseUrl: string,
  aspectRatio: BrowserImageAspectRatio,
  signal?: AbortSignal,
): Promise<BrowserGeneratedImageAsset> {
  const base = baseUrl.trim().replace(/\/+$/, "");
  const { width, height } = POLLINATIONS_SIZES[aspectRatio];
  const { controller, cleanup } = createTimedSignal(45_000, signal);
  try {
    const resp = await fetch(`${base}/images/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modelId,
        prompt,
        n: 1,
        size: `${width}x${height}`,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new BrowserImageEngineError(
        `${providerId} returned HTTP ${resp.status}.`,
        mapImageHttpFailureCode(resp.status),
      );
    }
    return parseJsonImageResponse(resp, providerId, controller.signal);
  } finally {
    cleanup();
  }
}

async function requestGlmRelayDirect(
  apiKey: string,
  prompt: string,
  customBaseUrl: string,
  signal?: AbortSignal,
  modelId = "glm-image",
): Promise<BrowserGeneratedImageAsset> {
  const base = customBaseUrl.trim().replace(/\/+$/, "");
  const { controller, cleanup } = createTimedSignal(40_000, signal);
  try {
    const resp = await fetch(`${base}/images/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modelId || "glm-image",
        prompt,
        n: 1,
        size: "1280x1280",
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new BrowserImageEngineError(
        `GLM returned HTTP ${resp.status}.`,
        mapImageHttpFailureCode(resp.status),
      );
    }
    return parseJsonImageResponse(resp, "glm", controller.signal);
  } finally {
    cleanup();
  }
}

async function requestCloudflareRelayDirect(
  cred: ParsedCloudflareCred,
  prompt: string,
  customBaseUrl: string,
  signal?: AbortSignal,
): Promise<BrowserGeneratedImageAsset> {
  const cfEndpoints = buildCloudflareEndpoints(customBaseUrl, cred.accountId);
  const { controller, cleanup } = createTimedSignal(35_000, signal);
  const init: RequestInit = {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cred.apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prompt }),
    signal: controller.signal,
  };
  try {
    let resp = await fetch(cfEndpoints.imageUrl(), init);
    if (resp.status === 404) {
      const strippedBase = stripTrailingClientV4ForRelay(cfEndpoints.rootBase);
      if (strippedBase) {
        resp = await fetch(
          buildCloudflareEndpoints(strippedBase, cred.accountId).imageUrl(),
          init,
        );
      }
    }
    if (!resp.ok) {
      throw new BrowserImageEngineError(
        `Cloudflare AI returned HTTP ${resp.status}.`,
        mapImageHttpFailureCode(resp.status),
      );
    }
    return parseJsonImageResponse(resp, "cloudflare", controller.signal);
  } finally {
    cleanup();
  }
}

async function requestPollinationsDirect(
  prompt: string,
  aspectRatio: BrowserImageAspectRatio,
  signal?: AbortSignal,
): Promise<BrowserGeneratedImageAsset> {
  const seed = Math.floor(Math.random() * 2_147_483_647);
  const { width, height } = POLLINATIONS_SIZES[aspectRatio];
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?width=${width}&height=${height}&seed=${seed}&nologo=true`;
  const { controller, cleanup } = createTimedSignal(40_000, signal);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) {
      throw new BrowserImageEngineError(
        `Pollinations returned HTTP ${resp.status}.`,
        resp.status === 429 ? "rate_limited" : "timeout",
      );
    }
    const blob = await resp.blob();
    if (!blob.size || !blob.type.startsWith("image/")) {
      throw new BrowserImageEngineError("Pollinations returned non-image data.", "timeout");
    }
    const dataUrl = await blobToDataUrl(blob);
    return {
      dataUrl,
      mimeType: blob.type || "image/jpeg",
      provider: "pollinations",
      sourceUrl: url,
      sizeBytes: blob.size,
    };
  } finally {
    cleanup();
  }
}

function wrapKeyAttempt(
  keyId: string,
  fn: () => Promise<BrowserGeneratedImageAsset>,
): () => Promise<BrowserGeneratedImageAsset> {
  return async () => {
    try {
      const res = await fn();
      void clearBrowserKeyFailure(keyId);
      return res;
    } catch (err) {
      if (err instanceof BrowserImageEngineError) {
        if (err.code === "auth_failed") void recordBrowserKeyFailure(keyId, 401);
        else if (err.code === "rate_limited") void recordBrowserKeyFailure(keyId, 429);
      }
      throw err;
    }
  };
}

function buildCreateAttemptForKey(
  key: BrowserDecryptedKey,
  fullPrompt: string,
  aspectRatio: BrowserImageAspectRatio,
  selectedModelId?: string,
  signal?: AbortSignal,
): { provider: string; keyId: string; run: () => Promise<BrowserGeneratedImageAsset> } | null {
  const providerId = key.provider.trim().toLowerCase();
  const hasCustomBase = Boolean(key.customBaseUrl && key.customBaseUrl.trim());
  if (isProviderCorsBlocked(providerId) && !hasCustomBase) return null;

  if (providerId === "agnes") {
    return {
      provider: "agnes",
      keyId: key.id,
      run: wrapKeyAttempt(key.id, () =>
        requestAgnesDirect(
          key.value,
          fullPrompt,
          aspectRatio,
          key.customBaseUrl,
          signal,
          selectedModelId || "agnes-image-2.5-flash",
        ),
      ),
    };
  }

  if (providerId === "openai") {
    return {
      provider: "openai",
      keyId: key.id,
      run: wrapKeyAttempt(key.id, () =>
        requestOpenAiImageDirect(
          key.value,
          fullPrompt,
          aspectRatio,
          key.customBaseUrl,
          signal,
          selectedModelId || "gpt-image-1",
        ),
      ),
    };
  }

  if (providerId === "gemini" || providerId === "google") {
    return {
      provider: providerId,
      keyId: key.id,
      run: wrapKeyAttempt(key.id, () =>
        requestGeminiImageDirect(
          providerId,
          key.value,
          fullPrompt,
          aspectRatio,
          selectedModelId || "gemini-2.5-flash-image",
          key.customBaseUrl,
          undefined,
          signal,
        ),
      ),
    };
  }

  if (providerId === "cloudflare" && hasCustomBase) {
    const parsed = parseCloudflareCredentialBrowser(key.value);
    if (!parsed) return null;
    return {
      provider: "cloudflare",
      keyId: key.id,
      run: wrapKeyAttempt(key.id, () =>
        requestCloudflareRelayDirect(parsed, fullPrompt, key.customBaseUrl!, signal),
      ),
    };
  }

  if (
    (providerId === "z-ai" || providerId === "zhipu-ai" || providerId === "glm") &&
    hasCustomBase
  ) {
    return {
      provider: providerId,
      keyId: key.id,
      run: wrapKeyAttempt(key.id, () =>
        requestGlmRelayDirect(
          key.value,
          fullPrompt,
          key.customBaseUrl!,
          signal,
          selectedModelId || "glm-image",
        ),
      ),
    };
  }

  if (providerId === "openrouter" && selectedModelId) {
    return {
      provider: "openrouter",
      keyId: key.id,
      run: wrapKeyAttempt(key.id, () =>
        requestOpenRouterImageDirect(
          key.value,
          fullPrompt,
          selectedModelId,
          key.customBaseUrl,
          signal,
        ),
      ),
    };
  }

  const route = DIRECT_PROVIDER_ROUTES[providerId];
  const baseUrl = key.customBaseUrl?.trim() || route?.baseUrl;
  const fallbackModel =
    selectedModelId ||
    key.models[0] ||
    (providerId === "xai"
      ? "grok-2-image"
      : providerId === "together-ai"
        ? "black-forest-labs/FLUX.1-schnell"
        : "");
  if (baseUrl && fallbackModel) {
    return {
      provider: providerId,
      keyId: key.id,
      run: wrapKeyAttempt(key.id, () =>
        requestOpenAiCompatibleImageDirect(
          providerId,
          key.value,
          fullPrompt,
          fallbackModel,
          baseUrl,
          aspectRatio,
          signal,
        ),
      ),
    };
  }

  return null;
}

async function loadUsableDecryptedVaultKeys(): Promise<BrowserDecryptedKey[]> {
  try {
    const allKeys = await listAllBrowserVaultKeysWithSecrets();
    return allKeys.filter(
      (k): k is BrowserDecryptedKey =>
        k.enabled !== false &&
        k.status !== "failing" &&
        k.status !== "locked" &&
        typeof k.value === "string" &&
        k.value.trim().length > 0,
    );
  } catch {
    return [];
  }
}

export async function generateImageDirectBrowser(
  prompt: string,
  options: {
    aspectRatio?: BrowserImageAspectRatio;
    preferredProvider?: string;
    signal?: AbortSignal;
  } = {},
): Promise<BrowserGeneratedImageAsset> {
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) {
    throw new BrowserImageEngineError("Enter a prompt to generate an image.", "bad_prompt");
  }
  const aspectRatio = options.aspectRatio ?? "1:1";
  const fullPrompt = cleanPrompt.includes(SINGLE_IMAGE_RESTRICTION)
    ? cleanPrompt
    : `${cleanPrompt} ${SINGLE_IMAGE_RESTRICTION}`;

  const parsedSelection = parseImageModelSelection(options.preferredProvider);
  const usableKeys = await loadUsableDecryptedVaultKeys();

  const attempts: Array<{
    provider: string;
    keyId?: string;
    run: () => Promise<BrowserGeneratedImageAsset>;
  }> = [];

  if (!parsedSelection.isAuto && parsedSelection.providerId !== "pollinations") {
    // Prioritize exact Provider Center selected (providerId, keyId, modelId)
    const matchingKeys = usableKeys
      .filter((k) => k.provider.trim().toLowerCase() === parsedSelection.providerId)
      .sort((a, b) => {
        if (parsedSelection.keyId) {
          if (a.id === parsedSelection.keyId && b.id !== parsedSelection.keyId) return -1;
          if (b.id === parsedSelection.keyId && a.id !== parsedSelection.keyId) return 1;
        }
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        return a.createdAt - b.createdAt;
      });

    for (const key of matchingKeys) {
      const attempt = buildCreateAttemptForKey(
        key,
        fullPrompt,
        aspectRatio,
        parsedSelection.modelId,
        options.signal,
      );
      if (attempt) attempts.push(attempt);
    }
  }

  // Standard ordered fallback pool (Agnes -> OpenAI -> Gemini/Google -> Cloudflare/GLM relays -> Pollinations)
  const usedKeyIds = new Set(attempts.map((a) => a.keyId).filter(Boolean));
  const autoOrder = ["agnes", "openai", "gemini", "google", "cloudflare", "z-ai", "zhipu-ai", "glm"];
  for (const prov of autoOrder) {
    const keysForProv = usableKeys.filter(
      (k) => k.provider.trim().toLowerCase() === prov && !usedKeyIds.has(k.id),
    );
    for (const key of keysForProv) {
      const attempt = buildCreateAttemptForKey(
        key,
        fullPrompt,
        aspectRatio,
        undefined,
        options.signal,
      );
      if (attempt) {
        attempts.push(attempt);
        usedKeyIds.add(key.id);
      }
    }
  }

  // Always include Pollinations free browser-direct fallback
  const pollinationsAttempt = {
    provider: "pollinations",
    run: () => requestPollinationsDirect(fullPrompt, aspectRatio, options.signal),
  };

  const orderedAttempts =
    !parsedSelection.isAuto && parsedSelection.providerId === "pollinations"
      ? [pollinationsAttempt, ...attempts]
      : [...attempts, pollinationsAttempt];

  let lastError: BrowserImageEngineError | null = null;
  for (const { run: runAttempt } of orderedAttempts) {
    if (options.signal?.aborted) {
      throw new BrowserImageEngineError("Generation cancelled.", "timeout");
    }
    try {
      return await runAttempt();
    } catch (err) {
      if (options.signal?.aborted) {
        throw new BrowserImageEngineError("Generation cancelled.", "timeout");
      }
      if (err instanceof BrowserImageEngineError && err.code === "bad_prompt") {
        throw err;
      }
      lastError =
        err instanceof BrowserImageEngineError
          ? err
          : new BrowserImageEngineError(
              err instanceof Error ? err.message : "Image provider request failed.",
              "timeout",
            );
    }
  }

  throw (
    lastError ??
    new BrowserImageEngineError(
      "All image providers failed. Add an image provider key in Provider Center.",
      "missing_key",
    )
  );
}

async function requestOpenAiImageEditDirect(
  apiKey: string,
  prompt: string,
  referenceImageDataUrl: string,
  modelId = "gpt-image-1",
  customBaseUrl?: string | null,
  signal?: AbortSignal,
): Promise<BrowserGeneratedImageAsset> {
  const base = (customBaseUrl?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
  const imageBlob = await dataUrlToBlob(referenceImageDataUrl);
  const form = new FormData();
  form.append("model", modelId || "gpt-image-1");
  form.append("prompt", prompt);
  form.append("image", imageBlob, "reference.jpg");

  const { controller, cleanup } = createTimedSignal(60_000, signal);
  try {
    const resp = await fetch(`${base}/images/edits`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new BrowserImageEngineError(
        `OpenAI Image Edit returned HTTP ${resp.status}.`,
        mapImageHttpFailureCode(resp.status),
      );
    }
    return parseJsonImageResponse(resp, "openai", controller.signal);
  } finally {
    cleanup();
  }
}

async function requestAgnesImageEditDirect(
  apiKey: string,
  prompt: string,
  referenceImageDataUrl: string,
  modelId = "agnes-image-2.0-flash",
  customBaseUrl?: string | null,
  signal?: AbortSignal,
): Promise<BrowserGeneratedImageAsset> {
  // Upload temporary reference image directly to Cloudinary if configured so Agnes receives an HTTPS URL
  let referenceUrl = referenceImageDataUrl;
  if (!referenceUrl.startsWith("https://")) {
    const uploaded = await uploadImageToCloudinaryDirect(
      referenceImageDataUrl,
      "yfactory_tmp_refs",
      `ref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      signal,
    );
    if (uploaded?.secureUrl) {
      referenceUrl = uploaded.secureUrl;
    }
  }

  const base = (customBaseUrl?.trim() || "https://apihub.agnes-ai.com/v1").replace(/\/+$/, "");
  const { controller, cleanup } = createTimedSignal(60_000, signal);
  try {
    const resp = await fetch(`${base}/images/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modelId || "agnes-image-2.0-flash",
        prompt,
        size: "1024x1024",
        extra_body: {
          image: [referenceUrl],
          response_format: "b64_json",
        },
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new BrowserImageEngineError(
        `Agnes edit returned HTTP ${resp.status}.`,
        mapImageHttpFailureCode(resp.status),
      );
    }
    return parseJsonImageResponse(resp, "agnes", controller.signal);
  } finally {
    cleanup();
  }
}

export async function editImageWithReferenceDirect(
  prompt: string,
  referenceImageDataUrl: string,
  signal?: AbortSignal,
  options?: { preferredProvider?: string },
): Promise<{ imageData: string; provider: string }> {
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) {
    throw new BrowserImageEngineError("Describe how you want to edit the image.", "bad_prompt");
  }

  const parsedSelection = parseImageModelSelection(options?.preferredProvider);
  const usableKeys = await loadUsableDecryptedVaultKeys();

  const editAttempts: Array<{
    provider: string;
    keyId: string;
    run: () => Promise<BrowserGeneratedImageAsset>;
  }> = [];

  const pushEditAttempt = (key: BrowserDecryptedKey, selectedModelId?: string) => {
    const providerId = key.provider.trim().toLowerCase();
    if (providerId === "agnes") {
      editAttempts.push({
        provider: "agnes",
        keyId: key.id,
        run: wrapKeyAttempt(key.id, () =>
          requestAgnesImageEditDirect(
            key.value,
            cleanPrompt,
            referenceImageDataUrl,
            selectedModelId || "agnes-image-2.0-flash",
            key.customBaseUrl,
            signal,
          ),
        ),
      });
    } else if (providerId === "openai") {
      editAttempts.push({
        provider: "openai",
        keyId: key.id,
        run: wrapKeyAttempt(key.id, () =>
          requestOpenAiImageEditDirect(
            key.value,
            cleanPrompt,
            referenceImageDataUrl,
            selectedModelId || "gpt-image-1",
            key.customBaseUrl,
            signal,
          ),
        ),
      });
    } else if (providerId === "gemini" || providerId === "google") {
      editAttempts.push({
        provider: providerId,
        keyId: key.id,
        run: wrapKeyAttempt(key.id, () =>
          requestGeminiImageDirect(
            providerId,
            key.value,
            cleanPrompt,
            "1:1",
            selectedModelId || "gemini-2.5-flash-image",
            key.customBaseUrl,
            referenceImageDataUrl,
            signal,
          ),
        ),
      });
    } else if (key.customBaseUrl) {
      editAttempts.push({
        provider: providerId,
        keyId: key.id,
        run: wrapKeyAttempt(key.id, () =>
          requestOpenAiImageEditDirect(
            key.value,
            cleanPrompt,
            referenceImageDataUrl,
            selectedModelId || key.models[0] || "gpt-image-1",
            key.customBaseUrl,
            signal,
          ),
        ),
      });
    }
  };

  const usedKeyIds = new Set<string>();
  if (!parsedSelection.isAuto) {
    const matching = usableKeys
      .filter((k) => k.provider.trim().toLowerCase() === parsedSelection.providerId)
      .sort((a, b) => {
        if (parsedSelection.keyId) {
          if (a.id === parsedSelection.keyId && b.id !== parsedSelection.keyId) return -1;
          if (b.id === parsedSelection.keyId && a.id !== parsedSelection.keyId) return 1;
        }
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        return a.createdAt - b.createdAt;
      });
    for (const key of matching) {
      pushEditAttempt(key, parsedSelection.modelId);
      usedKeyIds.add(key.id);
    }
  }

  for (const prov of ["agnes", "openai", "gemini", "google"]) {
    const keysForProv = usableKeys.filter(
      (k) => k.provider.trim().toLowerCase() === prov && !usedKeyIds.has(k.id),
    );
    for (const key of keysForProv) {
      pushEditAttempt(key);
      usedKeyIds.add(key.id);
    }
  }

  if (editAttempts.length === 0) {
    throw new BrowserImageEngineError(
      "Add an Agnes AI, OpenAI, or Gemini key in Provider Center to use Reference Image Edit.",
      "missing_key",
    );
  }

  let lastErr: BrowserImageEngineError | null = null;
  for (const attempt of editAttempts) {
    if (signal?.aborted) {
      throw new BrowserImageEngineError("Edit cancelled.", "timeout");
    }
    try {
      const asset = await attempt.run();
      return { imageData: asset.dataUrl, provider: asset.provider };
    } catch (err) {
      if (signal?.aborted) {
        throw new BrowserImageEngineError("Edit cancelled.", "timeout");
      }
      lastErr =
        err instanceof BrowserImageEngineError
          ? err
          : new BrowserImageEngineError("Image editing request failed.", "network_error");
    }
  }

  throw (
    lastErr ??
    new BrowserImageEngineError("The image could not be edited.", "network_error")
  );
}

/* ==================== BROWSER STORY SCENE PLANNER ==================== */

const STYLE_CUES =
  /\b(?:style|visual|aesthetic|palette|lighting|cinematic|illustrated|art direction|tone|look|grain|colour|color|rendering|mood|photorealistic|storybook)\b/iu;
const SCENE_HEADING =
  /^\s*(?:#{1,6}\s*)?(?:(?:scene|chapter)\s+(?:\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\b|(?:\d{1,3})\s*[.):\-])\s*[:.)\-]?\s*(.*)$/iu;

function parseStoryStructure(scenario: string): { styleNotes: string; storyText: string } {
  const lines = scenario.trim().split(/\r?\n/u);
  const headings = lines
    .map((line, index) => ({ line, index, match: SCENE_HEADING.exec(line) }))
    .filter((item): item is typeof item & { match: RegExpExecArray } => Boolean(item.match));

  if (headings.length) {
    const styleNotes = lines.slice(0, headings[0]!.index).join(" ").trim();
    const sceneBodies = headings
      .map((heading, index) => {
        const nextStart = headings[index + 1]?.index ?? lines.length;
        const headingText = heading.match[1]?.trim() ?? "";
        const followingLines = lines.slice(heading.index + 1, nextStart).join(" ").trim();
        return [headingText, followingLines].filter(Boolean).join(" ");
      })
      .filter(Boolean);
    return { styleNotes, storyText: sceneBodies.join(" ") };
  }

  const paragraphs = scenario
    .split(/\r?\n\s*\r?\n/u)
    .map((p) => p.trim())
    .filter(Boolean);
  const firstWords = (paragraphs[0] ?? "").match(/\S+/gu) ?? [];
  if (paragraphs.length > 1 && firstWords.length >= 22 && STYLE_CUES.test(paragraphs[0] ?? "")) {
    return {
      styleNotes: paragraphs[0] ?? "",
      storyText: paragraphs.slice(1).join("\n"),
    };
  }
  return { styleNotes: "", storyText: scenario.trim() };
}

function splitStorySegments(storyText: string, count: number): string[] {
  const units = storyText
    .split(/(?:\r?\n+|(?<=[.!?؟。])\s+)/u)
    .map((u) => u.trim())
    .filter(Boolean);
  if (units.length >= count) {
    return Array.from({ length: count }, (_, idx) => {
      const start = Math.floor((idx * units.length) / count);
      const end = Math.max(start + 1, Math.floor(((idx + 1) * units.length) / count));
      return units.slice(start, end).join(" ");
    });
  }
  const words = storyText.match(/\S+/gu) ?? [];
  if (!words.length) return Array.from({ length: count }, () => "");
  if (words.length >= count) {
    return Array.from({ length: count }, (_, idx) => {
      const start = Math.floor((idx * words.length) / count);
      const end = Math.max(start + 1, Math.floor(((idx + 1) * words.length) / count));
      return words.slice(start, end).join(" ");
    });
  }
  return Array.from(
    { length: count },
    (_, idx) => words[Math.min(words.length - 1, Math.floor((idx * words.length) / count))] ?? "",
  );
}

export function planStoryScenePromptsBrowser(params: {
  scenario: string;
  count: number;
  characterTraits?: string[];
}): string[] {
  const { scenario, count, characterTraits = [] } = params;
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    throw new RangeError("Scene count must be from 1 to 100.");
  }
  const parsed = parseStoryStructure(scenario);
  const storyText = parsed.storyText || scenario.trim();
  const moments = splitStorySegments(storyText, count);
  const characterDetails = scenario
    .split(/(?:\r?\n+|(?<=[.!?؟。])\s+|(?<=[,،;؛])\s+)/u)
    .map((p) => p.trim())
    .filter((part) =>
      /(?:\b(?:hair|eyes?|skin|clothes|clothing|shirt|jacket|dress|coat|uniform|beard|glasses)\b|(?:شعر|عيون|عين|ملابس|معطف|قميص|فستان|لحية|نظارة|الملابس)|(?:cheveux|yeux|vêtements|veste|robe|manteau|barbe|lunettes))/iu.test(
        part,
      ),
    )
    .slice(0, 8)
    .map((p) => p.slice(0, 240))
    .join("; ")
    .slice(0, 1200);

  const bible = [
    "Shared style + character bible: create a cohesive illustrated storybook image with cinematic composition, clear subject focus, consistent rendering, lighting, color treatment, and visual language throughout this story.",
    parsed.styleNotes ? `Visual style direction: ${parsed.styleNotes}` : "",
    characterDetails
      ? `Recurring character appearance details from the full story: ${characterDetails}.`
      : "Keep every recurring character's face, age, hair, clothing, proportions, and distinguishing features consistent throughout the story.",
  ]
    .filter(Boolean)
    .join(" ");

  const traits = characterTraits.map((t) => t.trim()).filter(Boolean).slice(0, 3);
  const traitPrefix = traits.length
    ? `Character traits to keep consistent: ${traits.join("; ")}.\n`
    : "";

  return moments.map((moment, idx) => {
    const focus =
      count === 1
        ? "Choose the single defining moment that best represents the complete story."
        : count === 2
          ? idx === 0
            ? "Choose the most important opening moment from the first part of the story."
            : "Choose the most important climax or resolution moment from the final part of the story."
          : "Choose one important moment from this chronological portion of the full story.";
    return `${traitPrefix}${bible}\nScene ${idx + 1} of ${count}: ${focus} Depict one frozen visual moment from this story segment: ${moment}. ${SINGLE_IMAGE_RESTRICTION}.`;
  });
}

/* ==================== BROWSER SCENE MOTION & NARRATION ==================== */

export async function generateSceneTextBrowser(params: {
  scenePrompt: string;
  sceneNumber: number;
  totalScenes: number;
  storyName: string;
}): Promise<{
  motionPrompt: string;
  narration: string;
  motionPromptSource: "glm" | "template";
  narrationSource: "glm" | "template";
}> {
  const cleanSnippet = params.scenePrompt
    .replace(/Character traits to keep consistent:[^\n]*\n?/gi, "")
    .replace(/Shared style \+ character bible:[^\n]*\n?/gi, "")
    .replace(/single image, one scene only.*$/gi, "")
    .trim()
    .slice(0, 320);

  const templateMotion = `Slow cinematic camera push-in on Scene ${params.sceneNumber}: gentle ambient lighting shift, subtle character expression and hair/cloth motion, stable framing, high-detail storybook atmosphere.`;
  const templateNarration =
    cleanSnippet.slice(0, 220) ||
    `Scene ${params.sceneNumber} of ${params.storyName}.`;

  try {
    const models = await loadChatModels("");
    const chosen =
      models.find((m) => m.provider === "gemini") ??
      models.find((m) => m.provider === "openrouter") ??
      models.find((m) => m.provider === "groq") ??
      models[0];
    if (!chosen) {
      return {
        motionPrompt: templateMotion,
        narration: templateNarration,
        motionPromptSource: "template",
        narrationSource: "template",
      };
    }

    const reply = await sendChatCompletion("", {
      provider: chosen.provider,
      keyId: chosen.id,
      modelName: chosen.modelName,
      messages: [
        {
          role: "system",
          content:
            'You are a storyboard video director. Return STRICT JSON only: {"motionPrompt":"<concise 1-2 sentence image-to-video camera & subject motion prompt in English>","narration":"<evocative 1-2 sentence voiceover narration matching the story language>"}.',
        },
        {
          role: "user",
          content: `Story: ${params.storyName}\nScene ${params.sceneNumber} of ${params.totalScenes}\nScene description: ${cleanSnippet}`,
        },
      ],
    });

    const jsonMatch = reply.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as {
        motionPrompt?: unknown;
        narration?: unknown;
      };
      const mp =
        typeof parsed.motionPrompt === "string" && parsed.motionPrompt.trim()
          ? parsed.motionPrompt.trim().slice(0, 600)
          : templateMotion;
      const nar =
        typeof parsed.narration === "string" && parsed.narration.trim()
          ? parsed.narration.trim().slice(0, 600)
          : templateNarration;
      return {
        motionPrompt: mp,
        narration: nar,
        motionPromptSource: "glm",
        narrationSource: "glm",
      };
    }
  } catch {
    // Fallback to clean template
  }

  return {
    motionPrompt: templateMotion,
    narration: templateNarration,
    motionPromptSource: "template",
    narrationSource: "template",
  };
}

/* ==================== PURE BROWSER ZIP BUILDER (ZERO DEPENDENCIES) ==================== */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBlob(
  entries: Array<{ name: string; bytes: Uint8Array }>,
): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.bytes;
    const crc = crc32(data);
    const size = data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob(
    [
      ...localParts.map((p) => p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength) as ArrayBuffer),
      ...centralParts.map((p) => p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength) as ArrayBuffer),
      eocd.buffer as ArrayBuffer,
    ],
    { type: "application/zip" },
  );
}