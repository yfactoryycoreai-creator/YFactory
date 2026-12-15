import {
  BrowserImageEngineError,
  compressImageDataUrl,
  editImageWithReferenceDirect,
  generateImageDirectBrowser,
} from "@/lib/browserImageEngine";
import { requireSignedInUid } from "@/lib/e2eeBrowserVault";
import { saveImageToStory } from "@/lib/stories";

export type ImageProvider = string;

export type GeneratedImage = {
  imageData: string;
  provider: ImageProvider;
  savedToFactory?: boolean;
  sizeBytes?: number;
  thumbnailUrl?: string;
};

export type EditedImage = {
  imageData: string;
  provider: string;
};

export const MAX_IMAGE_REFERENCE_FILE_BYTES = 10 * 1024 * 1024;
const MAX_RESIZED_REFERENCE_BYTES = 5 * 1024 * 1024;

export class ImageEditError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = "ImageEditError";
  }
}

export async function prepareImageReference(file: File): Promise<string> {
  const extension = file.name.split(".").pop()?.toLowerCase();
  const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
  const inferredType =
    file.type ||
    (extension === "jpg" || extension === "jpeg"
      ? "image/jpeg"
      : extension === "png"
        ? "image/png"
        : extension === "webp"
          ? "image/webp"
          : "");
  if (!allowedTypes.has(inferredType)) {
    throw new ImageEditError("Choose a JPG, PNG, or WEBP image.", "invalid_reference");
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_REFERENCE_FILE_BYTES) {
    throw new ImageEditError(
      "The source image must be 10 MB or smaller.",
      "reference_too_large",
    );
  }

  const objectUrl = URL.createObjectURL(file);
  let bitmap: ImageBitmap | null = null;
  try {
    let source: CanvasImageSource;
    let width: number;
    let height: number;
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    } else {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      source = image;
      width = image.naturalWidth;
      height = image.naturalHeight;
    }
    if (!width || !height) throw new Error("invalid_image_dimensions");

    let edge = 1536;
    let quality = 0.86;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const scale = Math.min(1, edge / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("image_canvas_unavailable");
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (blob && blob.size > 0 && blob.size <= MAX_RESIZED_REFERENCE_BYTES) {
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error("image_reference_read_failed"));
          reader.onload = () => {
            if (typeof reader.result === "string") resolve(reader.result);
            else reject(new Error("image_reference_read_failed"));
          };
          reader.readAsDataURL(blob);
        });
      }
      edge = Math.max(512, Math.floor(edge * 0.82));
      quality = Math.max(0.5, quality - 0.08);
    }
    throw new ImageEditError(
      "The resized image is still too large.",
      "reference_too_large",
    );
  } catch (error) {
    if (error instanceof ImageEditError) throw error;
    throw new ImageEditError(
      "The reference image could not be prepared.",
      "invalid_reference",
    );
  } finally {
    bitmap?.close();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function editImageFromReference(
  _idToken: string,
  prompt: string,
  referenceImage: string,
  options?: { preferredProvider?: string },
): Promise<EditedImage> {
  try {
    return await editImageWithReferenceDirect(prompt, referenceImage, undefined, {
      preferredProvider:
        options?.preferredProvider && options.preferredProvider !== "auto"
          ? options.preferredProvider
          : undefined,
    });
  } catch (error) {
    if (error instanceof BrowserImageEngineError) {
      throw new ImageEditError(error.message, error.code);
    }
    throw new ImageEditError(
      error instanceof Error ? error.message : "The image could not be edited.",
      "image_edit_failed",
    );
  }
}

export class ImageGenerationError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly failedCount = 0,
    public readonly skippedCount = 0,
  ) {
    super(message);
    this.name = "ImageGenerationError";
  }
}

type GenerationResponse = {
  images: GeneratedImage[];
  failedCount: number;
  skippedCount: number;
};

export async function generateImages(
  idToken: string,
  storyId: string | null,
  prompt: string,
  count: number,
  signal?: AbortSignal,
  options?: {
    aspectRatio?: "1:1" | "9:16" | "16:9" | "3:4";
    preferredProvider?: string;
  },
): Promise<GenerationResponse> {
  const safeCount = Math.min(8, Math.max(1, Math.floor(count) || 1));
  const images: GeneratedImage[] = [];
  let failedCount = 0;
  let lastErrorCode = "generation_failed";
  let lastErrorMessage =
    "Image generation failed. Check enabled provider keys and try again.";

  for (let i = 0; i < safeCount; i += 1) {
    if (signal?.aborted) break;
    try {
      const asset = await generateImageDirectBrowser(prompt, {
        aspectRatio: options?.aspectRatio ?? "1:1",
        preferredProvider:
          options?.preferredProvider && options.preferredProvider !== "auto"
            ? options.preferredProvider
            : undefined,
        signal,
      });

      let preparedUrl = asset.dataUrl;
      let sizeBytes = asset.sizeBytes;
      if (!preparedUrl.startsWith("https://")) {
        const compressed = await compressImageDataUrl(preparedUrl, 1024, 0.8).catch(
          () => null,
        );
        if (compressed) {
          preparedUrl = compressed.dataUrl;
          sizeBytes = compressed.sizeBytes;
        }
      }

      if (storyId) {
        try {
          const uid = requireSignedInUid();
          const saved = await saveImageToStory(
            uid,
            storyId,
            preparedUrl,
            prompt,
            idToken,
            asset.provider,
            signal,
          );
          images.push({
            imageData: saved.url || preparedUrl,
            provider: asset.provider,
            savedToFactory: true,
            sizeBytes: saved.sizeBytes || sizeBytes,
            ...(saved.thumbnailUrl ? { thumbnailUrl: saved.thumbnailUrl } : {}),
          });
          continue;
        } catch {
          // Return generated image even if auto-save to story failed
        }
      }

      images.push({
        imageData: preparedUrl,
        provider: asset.provider,
        sizeBytes,
      });
    } catch (err) {
      failedCount += 1;
      if (err instanceof BrowserImageEngineError) {
        lastErrorCode = err.code;
        lastErrorMessage = err.message;
      } else if (err instanceof Error) {
        lastErrorMessage = err.message;
      }
    }
  }

  if (!images.length) {
    throw new ImageGenerationError(
      lastErrorMessage,
      lastErrorCode,
      failedCount,
      0,
    );
  }

  return {
    images,
    failedCount,
    skippedCount: 0,
  };
}