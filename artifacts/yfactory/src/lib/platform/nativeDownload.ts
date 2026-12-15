import { isNativePlatform } from "./isNative";

/** 3 MiB: divisible by 3 so each chunk's Base64 concatenates cleanly. */
export const NATIVE_WRITE_CHUNK_BYTES = 3 * 1024 * 1024;

export interface NativeSaveDeps {
  /** Writes the blob to the native cache and returns a file:// URI. */
  writeFile(blob: Blob, filename: string): Promise<string>;
  /** Opens the native Share/Save sheet for the file URI. */
  share(uri: string, filename: string): Promise<void>;
}

export interface DownloadDeps {
  isNative: () => boolean;
  webDownload: (blob: Blob, filename: string) => void;
  native: NativeSaveDeps;
  notify: (message: string) => void;
}

/** Original browser behavior: hidden <a download> click. Unchanged. */
export function webAnchorDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function sanitizeFilename(filename: string): string {
  const clean = filename.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim();
  return clean || "yfactory-file";
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

/** Real Capacitor Filesystem + Share implementation (native only). */
export const capacitorNativeDeps: NativeSaveDeps = {
  async writeFile(blob, filename) {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    const path = `yfactory-exports/${Date.now()}-${sanitizeFilename(filename)}`;
    const buffer = new Uint8Array(await blob.arrayBuffer());
    if (buffer.length === 0) {
      await Filesystem.writeFile({
        path,
        data: "",
        directory: Directory.Cache,
        recursive: true,
      });
    }
    for (let offset = 0; offset < buffer.length; offset += NATIVE_WRITE_CHUNK_BYTES) {
      const data = uint8ToBase64(
        buffer.subarray(offset, offset + NATIVE_WRITE_CHUNK_BYTES),
      );
      if (offset === 0) {
        await Filesystem.writeFile({
          path,
          data,
          directory: Directory.Cache,
          recursive: true,
        });
      } else {
        await Filesystem.appendFile({ path, data, directory: Directory.Cache });
      }
    }
    const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache });
    return uri;
  },
  async share(uri, filename) {
    const { Share } = await import("@capacitor/share");
    await Share.share({
      title: filename,
      url: uri,
      dialogTitle: "Save or share",
    });
  },
};

function defaultNotify(message: string): void {
  void import("@/hooks/use-toast")
    .then(({ toast }) => {
      toast({ description: message });
    })
    .catch(() => undefined);
}

export function createDownloadDeps(): DownloadDeps {
  return {
    isNative: isNativePlatform,
    webDownload: webAnchorDownload,
    native: capacitorNativeDeps,
    notify: defaultNotify,
  };
}

/**
 * Downloads a Blob. Web: unchanged <a download>. Native Android: writes to
 * cache via Capacitor Filesystem and opens the native Share/Save sheet.
 */
export async function downloadBlob(
  blob: Blob,
  filename: string,
  deps: DownloadDeps = createDownloadDeps(),
): Promise<void> {
  if (!deps.isNative()) {
    deps.webDownload(blob, filename);
    return;
  }
  try {
    const uri = await deps.native.writeFile(blob, filename);
    await deps.native.share(uri, filename);
    deps.notify(`Saved ${filename}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // User dismissing the share sheet is not an error.
    if (/cancel/i.test(message)) return;
    deps.notify(`Could not save ${filename}`);
    throw error;
  }
}

export async function downloadText(
  text: string,
  filename: string,
  mimeType = "text/plain;charset=utf-8",
  deps?: DownloadDeps,
): Promise<void> {
  return downloadBlob(new Blob([text], { type: mimeType }), filename, deps);
}

export async function downloadDataUrl(
  dataUrl: string,
  filename: string,
  deps?: DownloadDeps,
): Promise<void> {
  return downloadBlob(await dataUrlToBlob(dataUrl), filename, deps);
}
