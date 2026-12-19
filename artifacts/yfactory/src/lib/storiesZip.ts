import { CapacitorHttp } from '@capacitor/core';
import { isNativePlatform } from '@/lib/platform/isNative';

export type ZipEntryInput = {
  name: string;
  bytes: Uint8Array;
};

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeU16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value & 0xffff, true);
}

function writeU32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, true);
}

/**
 * Builds a standards-compliant STORE-mode (uncompressed) ZIP archive with zero
 * external dependencies. Ideal for already-compressed image assets (WebP/PNG/JPEG)
 * on mobile WebViews where fast, low-memory, offline packing matters.
 */
export function createStoreZipBlob(entries: ZipEntryInput[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.bytes;
    const checksum = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    writeU32(lv, 0, 0x04034b50); // Local file header signature
    writeU16(lv, 4, 20); // Version needed to extract (2.0)
    writeU16(lv, 6, 0x0800); // UTF-8 filename flag
    writeU16(lv, 8, 0); // Method: STORE (0)
    writeU16(lv, 10, 0); // Mod time
    writeU16(lv, 12, 0); // Mod date
    writeU32(lv, 14, checksum);
    writeU32(lv, 18, data.length);
    writeU32(lv, 22, data.length);
    writeU16(lv, 26, nameBytes.length);
    writeU16(lv, 28, 0); // Extra length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    writeU32(cv, 0, 0x02014b50); // Central directory header signature
    writeU16(cv, 4, 20); // Version made by
    writeU16(cv, 6, 20); // Version needed
    writeU16(cv, 8, 0x0800); // UTF-8 filename flag
    writeU16(cv, 10, 0); // Method: STORE (0)
    writeU16(cv, 12, 0); // Mod time
    writeU16(cv, 14, 0); // Mod date
    writeU32(cv, 16, checksum);
    writeU32(cv, 20, data.length);
    writeU32(cv, 24, data.length);
    writeU16(cv, 28, nameBytes.length);
    writeU16(cv, 30, 0); // Extra length
    writeU16(cv, 32, 0); // Comment length
    writeU16(cv, 34, 0); // Disk number
    writeU16(cv, 36, 0); // Internal attrs
    writeU32(cv, 38, 0); // External attrs
    writeU32(cv, 42, offset); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  writeU32(ev, 0, 0x06054b50); // End of central directory signature
  writeU16(ev, 4, 0); // Disk number
  writeU16(ev, 6, 0); // Start disk
  writeU16(ev, 8, entries.length);
  writeU16(ev, 10, entries.length);
  writeU32(ev, 12, centralSize);
  writeU32(ev, 16, offset);
  writeU16(ev, 20, 0); // Comment length

  const parts: BlobPart[] = [...localParts, ...centralParts, endRecord].map(
    (part) => new Uint8Array(part),
  );
  return new Blob(parts, { type: 'application/zip' });
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const clean = b64.includes(',') ? (b64.split(',')[1] ?? '') : b64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function inferImageExtension(url: string, contentType?: string): string {
  const ct = (contentType ?? '').toLowerCase();
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('png')) return 'png';
  if (ct.includes('jpeg') || ct.includes('jpg')) return 'jpg';
  if (ct.includes('gif')) return 'gif';
  const match = /\.(webp|png|jpe?g|gif)(?:[?#]|$)/i.exec(url);
  if (match?.[1]) {
    const ext = match[1].toLowerCase();
    return ext === 'jpeg' ? 'jpg' : ext;
  }
  return 'webp';
}

/**
 * Fetches binary image bytes reliably on both web and native Android WebView.
 * Uses CapacitorHttp on native to avoid WebView CORS errors dropping scenes.
 */
export async function fetchImageBytesForZip(
  url: string,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; extension: string }> {
  if (url.startsWith('data:')) {
    const mimeMatch = /^data:([^;,]+)/i.exec(url);
    return {
      bytes: decodeBase64ToBytes(url),
      extension: inferImageExtension(url, mimeMatch?.[1]),
    };
  }

  if (isNativePlatform() && /^https?:\/\//i.test(url)) {
    try {
      const resp = await CapacitorHttp.request({
        url,
        method: 'GET',
        responseType: 'arraybuffer',
      });
      if (resp.status >= 200 && resp.status < 300 && resp.data) {
        const headerCt =
          resp.headers?.['content-type'] ?? resp.headers?.['Content-Type'];
        if (resp.data instanceof ArrayBuffer) {
          return {
            bytes: new Uint8Array(resp.data),
            extension: inferImageExtension(url, headerCt),
          };
        }
        if (typeof resp.data === 'string') {
          return {
            bytes: decodeBase64ToBytes(resp.data),
            extension: inferImageExtension(url, headerCt),
          };
        }
      }
    } catch {
      // Fall through to standard fetch as fallback
    }
  }

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const buf = await response.arrayBuffer();
  return {
    bytes: new Uint8Array(buf),
    extension: inferImageExtension(url, response.headers.get('content-type') ?? undefined),
  };
}
