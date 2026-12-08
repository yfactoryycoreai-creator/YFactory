import { createHash } from "node:crypto";
import {
  clearChatVaultKeyFailure,
  listUserDecryptedProviderSecrets,
  parseCloudinaryCredential,
  recordChatVaultKeyFailure,
  type ParsedCloudinaryCredential,
} from "./apiKeyVault";

type CloudinaryCredentialEntry = ParsedCloudinaryCredential & {
  keyId: string;
  providerId: string;
};

type CloudinaryUploadResult = {
  secureUrl: string;
  publicId: string;
  bytes: number;
  format: string;
};

export type DirectCloudinaryUploadSignature = {
  uploadUrl: string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  overwrite: "false";
};

async function listUserCloudinaryCredentials(
  uid: string,
): Promise<CloudinaryCredentialEntry[]> {
  const entries = await listUserDecryptedProviderSecrets(uid, ["cloudinary"]);
  const parsed: CloudinaryCredentialEntry[] = [];
  for (const entry of entries) {
    const cred = parseCloudinaryCredential(entry.value);
    if (cred) {
      parsed.push({
        ...cred,
        keyId: entry.id,
        providerId: entry.provider,
      });
    }
  }
  return parsed;
}

function signParameters(
  params: Record<string, string | number | boolean>,
  apiSecret: string,
): string {
  const canonical = Object.entries(params)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${String(value)}`)
    .join("&");
  return createHash("sha1").update(`${canonical}${apiSecret}`).digest("hex");
}

export function cloudinaryThumbnailUrl(url: string): string {
  return url.replace("/image/upload/", "/image/upload/w_400,q_auto,f_auto/");
}

export function cloudinaryWebpUrl(url: string): string {
  return url.replace("/image/upload/", "/image/upload/f_webp/");
}

export async function hasCloudinaryCredentials(uid: string): Promise<boolean> {
  const creds = await listUserCloudinaryCredentials(uid);
  return creds.length > 0;
}

/**
 * Generates a short-lived signed upload payload so the browser can upload
 * image bytes DIRECTLY to Cloudinary without routing heavy files through Replit
 * and without ever exposing the user's Cloudinary API Secret to the frontend.
 */
export async function createDirectCloudinaryUploadSignature(
  uid: string,
  folder: string,
  publicId: string,
): Promise<DirectCloudinaryUploadSignature | null> {
  const creds = await listUserCloudinaryCredentials(uid);
  const chosen = creds[0];
  if (!chosen) return null;

  const timestamp = Math.floor(Date.now() / 1000);
  const signedParams = { folder, overwrite: false, public_id: publicId, timestamp };
  const signature = signParameters(signedParams, chosen.apiSecret);

  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(chosen.cloudName)}/image/upload`,
    cloudName: chosen.cloudName,
    apiKey: chosen.apiKey,
    timestamp,
    signature,
    folder,
    publicId,
    overwrite: "false",
  };
}

export async function uploadStoryImage(
  uid: string,
  folder: string,
  publicId: string,
  bytes: Buffer,
  mimeType: string,
): Promise<CloudinaryUploadResult | null> {
  const creds = await listUserCloudinaryCredentials(uid);
  if (creds.length === 0) return null;

  let lastError: Error | null = null;
  for (const credentials of creds) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signed = { folder, overwrite: false, public_id: publicId, timestamp };
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(bytes)], { type: mimeType }));
    form.set("api_key", credentials.apiKey);
    form.set("folder", folder);
    form.set("public_id", publicId);
    form.set("overwrite", "false");
    form.set("timestamp", String(timestamp));
    form.set("signature", signParameters(signed, credentials.apiSecret));

    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloudName)}/image/upload`,
        { method: "POST", body: form, signal: AbortSignal.timeout(40_000) },
      );
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok || !payload || typeof payload !== "object") {
        if (response.status === 401 || response.status === 403 || response.status === 429) {
          await recordChatVaultKeyFailure(uid, credentials.providerId, credentials.keyId, response.status).catch(() => undefined);
        }
        lastError = new Error(`Cloudinary upload failed (HTTP ${response.status}).`);
        continue;
      }
      const record = payload as Record<string, unknown>;
      if (typeof record.secure_url !== "string" || typeof record.public_id !== "string") {
        lastError = new Error("Cloudinary returned an incomplete upload result.");
        continue;
      }
      await clearChatVaultKeyFailure(uid, credentials.providerId, credentials.keyId).catch(() => undefined);
      return {
        secureUrl: record.secure_url,
        publicId: record.public_id,
        bytes: typeof record.bytes === "number" ? record.bytes : bytes.length,
        format: typeof record.format === "string" ? record.format : "image",
      };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error("Cloudinary upload failed.");
    }
  }

  throw lastError ?? new Error("Cloudinary upload failed.");
}

export async function deleteCloudinaryImage(
  uid: string,
  publicId: string,
): Promise<void> {
  const creds = await listUserCloudinaryCredentials(uid);
  if (creds.length === 0) return;

  let lastError: Error | null = null;
  for (const credentials of creds) {
    const timestamp = Math.floor(Date.now() / 1000);
    const params = { public_id: publicId, timestamp };
    const form = new FormData();
    form.set("public_id", publicId);
    form.set("timestamp", String(timestamp));
    form.set("api_key", credentials.apiKey);
    form.set("signature", signParameters(params, credentials.apiSecret));

    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloudName)}/image/destroy`,
        { method: "POST", body: form, signal: AbortSignal.timeout(20_000) },
      );
      if (response.ok) return;
      lastError = new Error(`Cloudinary delete failed (HTTP ${response.status}).`);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error("Cloudinary delete failed.");
    }
  }
  if (lastError) throw lastError;
}

export async function getCloudinaryUsage(uid: string): Promise<{
  configured: boolean;
  usedBytes: number | null;
  limitBytes: number | null;
}> {
  const creds = await listUserCloudinaryCredentials(uid);
  const credentials = creds[0];
  if (!credentials) return { configured: false, usedBytes: null, limitBytes: null };
  const basic = Buffer.from(`${credentials.apiKey}:${credentials.apiSecret}`).toString("base64");
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloudName)}/usage`,
    {
      headers: { Authorization: `Basic ${basic}` },
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!response.ok) throw new Error(`Cloudinary usage request failed (HTTP ${response.status}).`);
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== "object") {
    throw new Error("Cloudinary returned invalid usage information.");
  }
  const root = payload as Record<string, unknown>;
  const storage = typeof root.storage === "object" && root.storage !== null
    ? root.storage as Record<string, unknown>
    : {};
  const used = typeof storage.usage === "number" ? storage.usage
    : typeof root.storage_usage === "number" ? root.storage_usage : null;
  const limit = typeof storage.limit === "number" ? storage.limit
    : typeof root.storage_limit === "number" ? root.storage_limit : null;
  return { configured: true, usedBytes: used, limitBytes: limit };
}