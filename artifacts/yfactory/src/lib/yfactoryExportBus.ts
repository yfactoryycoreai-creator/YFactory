import { createDownloadDeps, downloadBlob } from "./platform/nativeDownload";
export type ExportSummaryMeta = {
  messageCount?: number;
  pageCount?: number;
  wordCount?: number;
  detailLines?: string[];
};

export type YFactoryPreparedExport = {
  blob: Blob;
  filename?: string;
  mimeType?: string;
  textPreview?: string;
  copyableText?: string;
  summaryMeta?: ExportSummaryMeta;
};

export type YFactoryExportRequest = {
  title: string;
  baseFilename: string;
  extension: string;
  formatBadge: string;
  mimeType: string;
  prepare: () => Promise<YFactoryPreparedExport> | YFactoryPreparedExport;
};

type ExportSheetListener = (request: YFactoryExportRequest) => void;

const listeners = new Set<ExportSheetListener>();
let lastStampKey = "";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Produces a clean unique timestamped filename (e.g. `how-about-20261214-1423.md`)
 * so mobile Chrome never triggers the duplicate-download confirmation dialog.
 */
export function buildUniqueExportFilename(rawBase: string, ext: string): string {
  const cleanExt = ext.replace(/^\.+/, "").trim().toLowerCase() || "bin";
  const withoutExt = rawBase.replace(new RegExp(`\\.${cleanExt}$`, "i"), "");
  const slug = withoutExt
    .trim()
    .replace(/[\\/:*?"<>|\r\n]+/g, " ")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 52);

  const now = new Date();
  const baseStamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}-${pad2(now.getHours())}${pad2(now.getMinutes())}`;
  const key = `${slug || "yfactory-export"}::${cleanExt}::${baseStamp}`;
  let stamp = baseStamp;
  if (key === lastStampKey) {
    stamp = `${baseStamp}${pad2(now.getSeconds())}`;
  }
  lastStampKey = key;

  return `${slug || "yfactory-export"}-${stamp}.${cleanExt}`;
}

export function formatExportBytes(bytes: number, locale = "en"): string {
  const isAr = locale.startsWith("ar");
  const isFr = locale.startsWith("fr");
  const units = isAr
    ? ["بايت", "ك.ب", "م.ب", "ج.ب"]
    : isFr
      ? ["o", "Ko", "Mo", "Go"]
      : ["B", "KB", "MB", "GB"];

  if (!Number.isFinite(bytes) || bytes <= 0) {
    return `0 ${units[0]}`;
  }
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const formatted = idx === 0 ? String(Math.round(value)) : value >= 10 ? value.toFixed(1) : value.toFixed(2);
  return `${formatted} ${units[idx]}`;
}

export function triggerCleanBlobDownload(blob: Blob, filename: string): void {
  // Web: unchanged <a download>. Native Android: Filesystem + Share sheet.
  // The caller (export sheet) already shows its own confirmation toast.
  void downloadBlob(blob, filename, {
    ...createDownloadDeps(),
    notify: () => undefined,
  }).catch(() => undefined);
}

export function openYFactoryExportSheet(request: YFactoryExportRequest): void {
  if (listeners.size === 0) {
    // Fallback if host is not mounted yet
    void Promise.resolve(request.prepare())
      .then((prepared) => {
        const filename =
          prepared.filename ||
          buildUniqueExportFilename(request.baseFilename, request.extension);
        triggerCleanBlobDownload(prepared.blob, filename);
      })
      .catch(() => undefined);
    return;
  }
  for (const listener of listeners) {
    listener(request);
  }
}

export function subscribeYFactoryExportSheet(
  listener: ExportSheetListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
