import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { inflateRawSync, inflateSync } from "node:zlib";
import { FieldValue } from "firebase-admin/firestore";
import { getFirebaseAdmin, requireEncryptionKey } from "./firebaseAdmin";

export type AttachmentKind = "image" | "file" | "audio" | "video";

export type AttachmentStorageConfig = {
  maxFileBytes: number;
  chunkSizeBytes: number;
  maxChunks: number;
  storageMode: "server_chunked_disk";
  persistentNote: string;
  supportedCategories: string[];
};

export type UploadSessionInitInput = {
  fileName: string;
  mimeType?: string;
  sizeBytes: number;
  conversationId?: string | null;
};

export type UploadSessionInfo = {
  uploadId: string;
  chunkSizeBytes: number;
  totalChunks: number;
  expiresAt: number;
  maxFileBytes: number;
  kind: AttachmentKind;
  safeName: string;
};

export type StoredChatAttachmentRecord = {
  id: string;
  uid: string;
  conversationId: string | null;
  name: string;
  kind: AttachmentKind;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  url: string;
  textPreview: string | null;
  extractedText: string | null;
  modelReadable: boolean;
  createdAt: number;
};

export class ChatAttachmentError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const DEFAULT_MAX_BYTES = 100 * 1024 * 1024; // 100 MB
const CHUNK_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB chunks (safe for proxies & mobile RAM)
const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes
const TICKET_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_EXTRACTED_TEXT_CHARS = 18_000;
const MAX_PREVIEW_TEXT_CHARS = 1_200;
const MAX_PARSE_BYTES = 25 * 1024 * 1024;
const MAX_ZIP_XML_BYTES = 4 * 1024 * 1024;

function getMaxFileBytes(): number {
  const raw = Number(process.env.CHAT_ATTACHMENT_MAX_BYTES ?? "");
  if (Number.isFinite(raw) && raw >= 1024 * 1024 && raw <= DEFAULT_MAX_BYTES) {
    return Math.floor(raw);
  }
  return DEFAULT_MAX_BYTES;
}

function getStorageRoot(): string {
  const custom = process.env.CHAT_ATTACHMENTS_DIR?.trim();
  if (custom) return path.resolve(custom);
  return path.resolve(process.cwd(), "data", "chat-attachments");
}

function getTempUploadRoot(): string {
  return path.join(getStorageRoot(), "_uploads");
}

const BLOCKED_EXTENSIONS = new Set([
  "exe",
  "msi",
  "bat",
  "cmd",
  "sh",
  "bash",
  "zsh",
  "ps1",
  "vbs",
  "vbe",
  "js",
  "jse",
  "wsf",
  "wsh",
  "scr",
  "pif",
  "com",
  "dll",
  "so",
  "dylib",
  "sys",
  "drv",
  "apk",
  "ipa",
  "deb",
  "rpm",
  "dmg",
  "pkg",
  "jar",
  "hta",
  "reg",
  "lnk",
]);

// Code files like .js/.sh are allowed as plain-text attachments ONLY when never executed
// (served strictly with nosniff + sandbox + attachment/text content-type).
const SAFE_CODE_TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "csv",
  "tsv",
  "json",
  "xml",
  "yaml",
  "yml",
  "html",
  "htm",
  "css",
  "js",
  "jsx",
  "ts",
  "tsx",
  "mjs",
  "cjs",
  "py",
  "java",
  "c",
  "cpp",
  "h",
  "hpp",
  "cs",
  "go",
  "rs",
  "php",
  "rb",
  "sh",
  "sql",
  "log",
  "ini",
  "toml",
  "env",
  "srt",
  "vtt",
  "rtf",
]);

const IMAGE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "avif",
  "bmp",
]);

const AUDIO_EXTENSIONS = new Set([
  "mp3",
  "wav",
  "ogg",
  "m4a",
  "aac",
  "flac",
  "webm",
  "opus",
]);

const VIDEO_EXTENSIONS = new Set([
  "mp4",
  "webm",
  "mov",
  "m4v",
  "ogv",
  "3gp",
  "mkv",
]);

const DOCUMENT_EXTENSIONS = new Set([
  "pdf",
  "docx",
  "xlsx",
  "pptx",
  "doc",
  "xls",
  "ppt",
  "odt",
  "ods",
  "odp",
  "epub",
  "zip",
]);

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  json: "application/json; charset=utf-8",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  m4v: "video/mp4",
  zip: "application/zip",
};

type ActiveUploadSession = {
  uploadId: string;
  uid: string;
  conversationId: string | null;
  safeName: string;
  ext: string;
  mimeType: string;
  kind: AttachmentKind;
  sizeBytes: number;
  chunkSizeBytes: number;
  totalChunks: number;
  receivedChunks: Set<number>;
  tempFilePath: string;
  createdAt: number;
  expiresAt: number;
};

const activeSessions = new Map<string, ActiveUploadSession>();

export function getAttachmentStorageConfig(): AttachmentStorageConfig {
  const maxFileBytes = getMaxFileBytes();
  return {
    maxFileBytes,
    chunkSizeBytes: CHUNK_SIZE_BYTES,
    maxChunks: Math.ceil(maxFileBytes / CHUNK_SIZE_BYTES),
    storageMode: "server_chunked_disk",
    persistentNote:
      "Chunked 2 MB streaming uploads up to 100 MB with user-scoped auth and zero full-file RAM buffering.",
    supportedCategories: [
      "image",
      "pdf",
      "docx",
      "xlsx",
      "pptx",
      "text",
      "code",
      "audio",
      "video",
    ],
  };
}

/**
 * Preserves Arabic & Unicode filenames cleanly while stripping path traversal
 * characters, control bytes, and excessively long names.
 */
export function sanitizeAttachmentFilename(raw: string): string {
  const base = String(raw || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]+/g, "_")
    .replace(/\.{2,}/g, ".")
    .trim();
  if (!base) return "attachment";
  const lastDot = base.lastIndexOf(".");
  if (lastDot > 0 && lastDot < base.length - 1) {
    const ext = base.slice(lastDot + 1).replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
    const stem = base
      .slice(0, lastDot)
      .replace(/[<>:"|?*]/g, "_")
      .trim()
      .slice(0, 140);
    return `${stem || "file"}.${ext}`;
  }
  return base.replace(/[<>:"|?*]/g, "_").slice(0, 150) || "attachment";
}

export function extractFileExtension(fileName: string): string {
  const clean = sanitizeAttachmentFilename(fileName);
  const dot = clean.lastIndexOf(".");
  if (dot <= 0 || dot >= clean.length - 1) return "";
  return clean.slice(dot + 1).toLowerCase();
}

export function classifyAndValidateFile(
  fileName: string,
  rawMime?: string,
  sizeBytes?: number,
): {
  safeName: string;
  ext: string;
  mimeType: string;
  kind: AttachmentKind;
} {
  const maxBytes = getMaxFileBytes();
  if (typeof sizeBytes !== "number" || !Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new ChatAttachmentError("File is empty or invalid.", "empty_file", 400);
  }
  if (sizeBytes > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new ChatAttachmentError(
      `File exceeds the ${maxMb} MB limit.`,
      "file_too_large",
      413,
    );
  }

  const safeName = sanitizeAttachmentFilename(fileName);
  const ext = extractFileExtension(safeName);
  const mime = (rawMime ?? "").trim().toLowerCase().split(";")[0] ?? "";

  // Strictly block binary executables / installers
  if (BLOCKED_EXTENSIONS.has(ext) && !SAFE_CODE_TEXT_EXTENSIONS.has(ext)) {
    throw new ChatAttachmentError(
      "Executable or unsafe file types are not permitted.",
      "unsafe_file_type",
      400,
    );
  }
  if (
    mime === "application/x-msdownload" ||
    mime === "application/x-dosexec" ||
    mime === "application/x-executable" ||
    mime === "application/vnd.android.package-archive"
  ) {
    throw new ChatAttachmentError(
      "Executable file types are not permitted.",
      "unsafe_file_type",
      400,
    );
  }

  // Classify attachment kind & normalized safe MIME
  if (IMAGE_EXTENSIONS.has(ext) || (mime.startsWith("image/") && mime !== "image/svg+xml")) {
    return {
      safeName,
      ext,
      mimeType: mime && mime.startsWith("image/") && mime !== "image/svg+xml"
        ? mime
        : EXT_TO_MIME[ext] ?? "image/jpeg",
      kind: "image",
    };
  }

  if (VIDEO_EXTENSIONS.has(ext) || mime.startsWith("video/")) {
    return {
      safeName,
      ext,
      mimeType: mime.startsWith("video/") ? mime : EXT_TO_MIME[ext] ?? "video/mp4",
      kind: "video",
    };
  }

  if (AUDIO_EXTENSIONS.has(ext) || mime.startsWith("audio/")) {
    return {
      safeName,
      ext,
      mimeType: mime.startsWith("audio/") ? mime : EXT_TO_MIME[ext] ?? "audio/mpeg",
      kind: "audio",
    };
  }

  if (
    SAFE_CODE_TEXT_EXTENSIONS.has(ext) ||
    DOCUMENT_EXTENSIONS.has(ext) ||
    mime === "application/pdf" ||
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    mime.includes("officedocument") ||
    mime === "application/msword" ||
    mime === "application/vnd.ms-excel" ||
    mime === "application/vnd.ms-powerpoint"
  ) {
    // Serve HTML/JS/SVG-like code as text/plain on download/preview so browsers never execute scripts
    const safeMime =
      ext === "html" || ext === "htm" || ext === "js" || ext === "mjs" || ext === "sh" || ext === "xml"
        ? "text/plain; charset=utf-8"
        : EXT_TO_MIME[ext] || (mime && mime !== "text/html" ? mime : "application/octet-stream");
    return {
      safeName,
      ext,
      mimeType: safeMime,
      kind: "file",
    };
  }

  throw new ChatAttachmentError(
    "This file type is not supported for chat attachments.",
    "unsupported_file_type",
    400,
  );
}

async function cleanupExpiredSessions(): Promise<void> {
  const now = Date.now();
  for (const [id, session] of activeSessions.entries()) {
    if (session.expiresAt <= now) {
      activeSessions.delete(id);
      await fs.unlink(session.tempFilePath).catch(() => undefined);
    }
  }
}

export async function initAttachmentUpload(
  uid: string,
  input: UploadSessionInitInput,
): Promise<UploadSessionInfo> {
  await cleanupExpiredSessions();
  const validated = classifyAndValidateFile(
    input.fileName,
    input.mimeType,
    input.sizeBytes,
  );

  const uploadId = `upl_${Date.now().toString(36)}_${randomBytes(8).toString("hex")}`;
  const totalChunks = Math.max(1, Math.ceil(input.sizeBytes / CHUNK_SIZE_BYTES));
  const tempDir = getTempUploadRoot();
  await fs.mkdir(tempDir, { recursive: true });
  const tempFilePath = path.join(tempDir, `${uploadId}.part`);

  // Pre-create empty temp file so random-access chunk writes work on retries
  const handle = await fs.open(tempFilePath, "w");
  await handle.close();

  const now = Date.now();
  const session: ActiveUploadSession = {
    uploadId,
    uid,
    conversationId:
      typeof input.conversationId === "string" && input.conversationId.trim()
        ? input.conversationId.trim().slice(0, 128)
        : null,
    safeName: validated.safeName,
    ext: validated.ext,
    mimeType: validated.mimeType,
    kind: validated.kind,
    sizeBytes: Math.round(input.sizeBytes),
    chunkSizeBytes: CHUNK_SIZE_BYTES,
    totalChunks,
    receivedChunks: new Set<number>(),
    tempFilePath,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  activeSessions.set(uploadId, session);

  return {
    uploadId,
    chunkSizeBytes: CHUNK_SIZE_BYTES,
    totalChunks,
    expiresAt: session.expiresAt,
    maxFileBytes: getMaxFileBytes(),
    kind: session.kind,
    safeName: session.safeName,
  };
}

export async function writeAttachmentChunk(
  uid: string,
  uploadId: string,
  chunkIndex: number,
  chunkBuffer: Buffer,
): Promise<{
  uploadId: string;
  chunkIndex: number;
  receivedCount: number;
  totalChunks: number;
}> {
  const session = activeSessions.get(uploadId);
  if (!session) {
    throw new ChatAttachmentError(
      "Upload session expired or not found. Please retry.",
      "upload_session_expired",
      410,
    );
  }
  if (session.uid !== uid) {
    throw new ChatAttachmentError("Forbidden upload session.", "forbidden", 403);
  }
  if (session.expiresAt <= Date.now()) {
    activeSessions.delete(uploadId);
    await fs.unlink(session.tempFilePath).catch(() => undefined);
    throw new ChatAttachmentError(
      "Upload session expired. Please retry.",
      "upload_session_expired",
      410,
    );
  }
  if (
    !Number.isInteger(chunkIndex) ||
    chunkIndex < 0 ||
    chunkIndex >= session.totalChunks
  ) {
    throw new ChatAttachmentError("Invalid chunk index.", "invalid_chunk", 400);
  }

  const offset = chunkIndex * session.chunkSizeBytes;
  const expectedLen = Math.min(session.chunkSizeBytes, session.sizeBytes - offset);
  if (chunkBuffer.length <= 0 || chunkBuffer.length > expectedLen + 64) {
    throw new ChatAttachmentError(
      "Chunk size mismatch.",
      "invalid_chunk_size",
      400,
    );
  }

  const handle = await fs.open(session.tempFilePath, "r+");
  try {
    await handle.write(chunkBuffer, 0, chunkBuffer.length, offset);
  } finally {
    await handle.close();
  }

  session.receivedChunks.add(chunkIndex);
  session.expiresAt = Date.now() + SESSION_TTL_MS;

  return {
    uploadId,
    chunkIndex,
    receivedCount: session.receivedChunks.size,
    totalChunks: session.totalChunks,
  };
}

export async function cancelAttachmentUpload(
  uid: string,
  uploadId: string,
): Promise<void> {
  const session = activeSessions.get(uploadId);
  if (!session) return;
  if (session.uid !== uid) {
    throw new ChatAttachmentError("Forbidden upload session.", "forbidden", 403);
  }
  activeSessions.delete(uploadId);
  await fs.unlink(session.tempFilePath).catch(() => undefined);
}

/* ==================== ZERO-DEPENDENCY TEXT EXTRACTION (TXT, DOCX, XLSX, PPTX, PDF) ==================== */

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(parseInt(dec, 10)),
    );
}

/**
 * Safely reads selected XML entries from an Office OpenXML ZIP archive (DOCX/XLSX/PPTX)
 * using Node's built-in zlib without extracting to disk or trusting paths.
 */
function extractZipXmlEntries(
  buf: Buffer,
  matcher: (entryName: string) => boolean,
): Array<{ name: string; content: string }> {
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  const searchStart = Math.max(0, buf.length - 65_557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= searchStart; i -= 1) {
    if (
      buf[i] === 0x50 &&
      buf[i + 1] === 0x4b &&
      buf[i + 2] === 0x05 &&
      buf[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return [];

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (cdOffset >= buf.length) return [];

  const entries: Array<{ name: string; content: string }> = [];
  let cursor = cdOffset;
  let totalInflated = 0;

  for (let idx = 0; idx < Math.min(totalEntries, 400); idx += 1) {
    if (cursor + 46 > buf.length) break;
    if (buf.readUInt32LE(cursor) !== 0x02014b50) break;

    const method = buf.readUInt16LE(cursor + 10);
    const compSize = buf.readUInt32LE(cursor + 20);
    const uncompSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const name = buf
      .subarray(cursor + 46, cursor + 46 + nameLen)
      .toString("utf8");
    cursor += 46 + nameLen + extraLen + commentLen;

    if (!matcher(name)) continue;
    if (uncompSize > MAX_ZIP_XML_BYTES || totalInflated + uncompSize > MAX_ZIP_XML_BYTES) {
      continue;
    }
    if (localHeaderOffset + 30 > buf.length) continue;
    if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buf.length) continue;

    const slice = buf.subarray(dataStart, dataEnd);
    try {
      let raw: Buffer;
      if (method === 0) {
        raw = slice;
      } else if (method === 8) {
        raw = inflateRawSync(slice, { maxOutputLength: MAX_ZIP_XML_BYTES });
      } else {
        continue;
      }
      totalInflated += raw.length;
      entries.push({ name, content: raw.toString("utf8") });
    } catch {
      // Skip malformed entry gracefully
    }
  }

  return entries;
}

function extractTextFromOfficeBuffer(buf: Buffer, ext: string): string | null {
  if (ext === "docx") {
    const docs = extractZipXmlEntries(buf, (n) => n === "word/document.xml");
    if (docs.length === 0) return null;
    const xml = docs[0]!.content;
    const text = decodeXmlEntities(
      xml
        .replace(/<\/w:p>/gi, "\n")
        .replace(/<w:tab[^>]*\/>/gi, "\t")
        .replace(/<w:br[^>]*\/>/gi, "\n")
        .replace(/<[^>]+>/g, ""),
    )
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return text || null;
  }

  if (ext === "pptx") {
    const slides = extractZipXmlEntries(buf, (n) =>
      /^ppt\/slides\/slide\d+\.xml$/i.test(n),
    ).sort((a, b) => {
      const na = parseInt(a.name.replace(/\D+/g, ""), 10) || 0;
      const nb = parseInt(b.name.replace(/\D+/g, ""), 10) || 0;
      return na - nb;
    });
    if (slides.length === 0) return null;
    const blocks = slides.map((s, idx) => {
      const body = decodeXmlEntities(
        s.content
          .replace(/<\/a:p>/gi, "\n")
          .replace(/<[^>]+>/g, ""),
      )
        .replace(/\n{2,}/g, "\n")
        .trim();
      return body ? `[Slide ${idx + 1}]\n${body}` : "";
    });
    const combined = blocks.filter(Boolean).join("\n\n").trim();
    return combined || null;
  }

  if (ext === "xlsx") {
    const parts = extractZipXmlEntries(
      buf,
      (n) =>
        n === "xl/sharedStrings.xml" ||
        /^xl\/worksheets\/sheet\d+\.xml$/i.test(n),
    );
    const sharedEntry = parts.find((p) => p.name === "xl/sharedStrings.xml");
    const sharedStrings: string[] = [];
    if (sharedEntry) {
      const siMatches = sharedEntry.content.match(/<si>[\s\S]*?<\/si>/gi) ?? [];
      for (const si of siMatches) {
        const val = decodeXmlEntities(si.replace(/<[^>]+>/g, "")).trim();
        sharedStrings.push(val);
      }
    }
    const sheets = parts
      .filter((p) => p.name !== "xl/sharedStrings.xml")
      .slice(0, 5);
    const lines: string[] = [];
    for (const sheet of sheets) {
      const rowMatches = sheet.content.match(/<row\b[^>]*>[\s\S]*?<\/row>/gi) ?? [];
      for (const row of rowMatches.slice(0, 120)) {
        const cellMatches = row.match(/<c\b[^>]*>[\s\S]*?<\/c>/gi) ?? [];
        const vals: string[] = [];
        for (const c of cellMatches) {
          const isShared = /\bt="s"/.test(c);
          const vMatch = /<v>([\s\S]*?)<\/v>/i.exec(c);
          const tMatch = /<t[^>]*>([\s\S]*?)<\/t>/i.exec(c);
          if (isShared && vMatch) {
            const idx = parseInt(vMatch[1]!, 10);
            vals.push(sharedStrings[idx] ?? "");
          } else if (vMatch) {
            vals.push(decodeXmlEntities(vMatch[1]!));
          } else if (tMatch) {
            vals.push(decodeXmlEntities(tMatch[1]!));
          }
        }
        const rowLine = vals.filter(Boolean).join(" | ");
        if (rowLine) lines.push(rowLine);
      }
    }
    if (lines.length === 0 && sharedStrings.length > 0) {
      return sharedStrings.slice(0, 300).join(" | ").trim() || null;
    }
    return lines.join("\n").trim() || null;
  }

  return null;
}

/**
 * Best-effort lightweight text extractor for text-based PDFs (ASCII/UTF-8 streams).
 * Returns null cleanly for scanned/image-only PDFs so the model never claims it read them.
 */
function extractTextFromPdfBuffer(buf: Buffer): string | null {
  const latin = buf.toString("latin1");
  const pieces: string[] = [];

  const pullTextOperators = (streamStr: string) => {
    const blocks = streamStr.match(/BT[\s\S]{1,20000}?ET/g) ?? [];
    for (const blk of blocks) {
      const litMatches = blk.match(/\((?:\\.|[^\\()]){1,400}\)/g) ?? [];
      const line = litMatches
        .map((m) =>
          m
            .slice(1, -1)
            .replace(/\\n/g, "\n")
            .replace(/\\r/g, "")
            .replace(/\\t/g, " ")
            .replace(/\\([()\\])/g, "$1"),
        )
        .join("");
      if (line.trim().length >= 2) pieces.push(line.trim());
    }
  };

  // Try raw PDF text blocks first
  pullTextOperators(latin);

  // Also try inflating small FlateDecode streams if raw yielded very little
  if (pieces.join(" ").length < 80) {
    let cursor = 0;
    let streamsChecked = 0;
    while (cursor < latin.length && streamsChecked < 40) {
      const sIdx = latin.indexOf("stream", cursor);
      if (sIdx < 0) break;
      const eIdx = latin.indexOf("endstream", sIdx + 6);
      if (eIdx < 0) break;
      cursor = eIdx + 9;
      streamsChecked += 1;
      let start = sIdx + 6;
      if (buf[start] === 0x0d && buf[start + 1] === 0x0a) start += 2;
      else if (buf[start] === 0x0a) start += 1;
      const rawStream = buf.subarray(start, eIdx);
      if (rawStream.length === 0 || rawStream.length > 2 * 1024 * 1024) continue;
      try {
        const inflated = inflateSync(rawStream, { maxOutputLength: 2 * 1024 * 1024 });
        pullTextOperators(inflated.toString("latin1"));
      } catch {
        // Not a zlib stream or unsupported filter
      }
    }
  }

  const joined = pieces
    .join("\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .replace(/\s{3,}/g, " ")
    .trim();

  // Require meaningful readable ratio so garbled font maps aren't passed as fake text
  if (joined.length < 24) return null;
  const readable = (joined.match(/[\p{L}\p{N}\s.,;:!?()\-_'"/%]/gu) ?? []).length;
  if (readable / joined.length < 0.72) return null;
  return joined.slice(0, MAX_EXTRACTED_TEXT_CHARS);
}

export async function extractReadableTextFromFile(
  filePath: string,
  ext: string,
  sizeBytes: number,
): Promise<string | null> {
  if (sizeBytes <= 0 || sizeBytes > MAX_PARSE_BYTES) return null;

  if (SAFE_CODE_TEXT_EXTENSIONS.has(ext)) {
    const readCap = Math.min(sizeBytes, 2 * 1024 * 1024);
    const handle = await fs.open(filePath, "r");
    try {
      const buf = Buffer.alloc(readCap);
      const { bytesRead } = await handle.read(buf, 0, readCap, 0);
      const text = buf
        .subarray(0, bytesRead)
        .toString("utf8")
        .replace(/\u0000/g, "")
        .trim();
      if (!text) return null;
      return text.length > MAX_EXTRACTED_TEXT_CHARS
        ? `${text.slice(0, MAX_EXTRACTED_TEXT_CHARS)}\n[...truncated]`
        : text;
    } finally {
      await handle.close();
    }
  }

  if (ext === "docx" || ext === "xlsx" || ext === "pptx") {
    const buf = await fs.readFile(filePath);
    const extracted = extractTextFromOfficeBuffer(buf, ext);
    if (!extracted) return null;
    return extracted.length > MAX_EXTRACTED_TEXT_CHARS
      ? `${extracted.slice(0, MAX_EXTRACTED_TEXT_CHARS)}\n[...truncated]`
      : extracted;
  }

  if (ext === "pdf") {
    const buf = await fs.readFile(filePath);
    return extractTextFromPdfBuffer(buf);
  }

  return null;
}

/* ==================== COMPLETE, STORE & RETRIEVE (OWNER-SCOPED) ==================== */

function attachmentsCollection(uid: string) {
  return getFirebaseAdmin()
    .db.collection("users")
    .doc(uid)
    .collection("chatAttachments");
}

function userStorageDir(uid: string): string {
  const safeUid = uid.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 128);
  return path.join(getStorageRoot(), safeUid);
}

export async function completeAttachmentUpload(
  uid: string,
  uploadId: string,
  options?: { persistToFirestore?: boolean },
): Promise<StoredChatAttachmentRecord> {
  const session = activeSessions.get(uploadId);
  if (!session) {
    throw new ChatAttachmentError(
      "Upload session expired or not found.",
      "upload_session_expired",
      410,
    );
  }
  if (session.uid !== uid) {
    throw new ChatAttachmentError("Forbidden upload session.", "forbidden", 403);
  }
  if (session.receivedChunks.size < session.totalChunks) {
    throw new ChatAttachmentError(
      `Missing chunks (${session.receivedChunks.size}/${session.totalChunks}).`,
      "incomplete_upload",
      400,
    );
  }

  const stat = await fs.stat(session.tempFilePath).catch(() => null);
  if (!stat || stat.size <= 0 || stat.size > getMaxFileBytes()) {
    activeSessions.delete(uploadId);
    await fs.unlink(session.tempFilePath).catch(() => undefined);
    throw new ChatAttachmentError(
      "Uploaded file size validation failed.",
      "invalid_file_size",
      400,
    );
  }

  const attachmentId = `att_${Date.now().toString(36)}_${randomBytes(6).toString("hex")}`;
  const destDir = userStorageDir(uid);
  await fs.mkdir(destDir, { recursive: true });
  const safeExt = session.ext ? `.${session.ext}` : "";
  const finalPath = path.join(destDir, `${attachmentId}${safeExt}`);

  await fs.rename(session.tempFilePath, finalPath);
  activeSessions.delete(uploadId);

  const extractedText = await extractReadableTextFromFile(
    finalPath,
    session.ext,
    stat.size,
  ).catch(() => null);
  const textPreview = extractedText
    ? extractedText.slice(0, MAX_PREVIEW_TEXT_CHARS)
    : null;
  const modelReadable =
    session.kind === "image" || Boolean(extractedText && extractedText.length > 0);

  const now = Date.now();
  const relStoragePath = path.relative(getStorageRoot(), finalPath);
  const record: StoredChatAttachmentRecord = {
    id: attachmentId,
    uid,
    conversationId: session.conversationId,
    name: session.safeName,
    kind: session.kind,
    mimeType: session.mimeType,
    sizeBytes: stat.size,
    storagePath: relStoragePath,
    url: `/api/chat/attachments/${attachmentId}/content`,
    textPreview,
    extractedText,
    modelReadable,
    createdAt: now,
  };

  if (options?.persistToFirestore !== false) {
    await attachmentsCollection(uid)
      .doc(attachmentId)
      .set({
        id: record.id,
        conversationId: record.conversationId,
        name: record.name,
        kind: record.kind,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        storagePath: record.storagePath,
        url: record.url,
        textPreview: record.textPreview,
        modelReadable: record.modelReadable,
        createdAt: record.createdAt,
        serverCreatedAt: FieldValue.serverTimestamp(),
      });
  }

  return record;
}

export async function getOwnedAttachmentMetadata(
  uid: string,
  attachmentId: string,
): Promise<StoredChatAttachmentRecord | null> {
  const snap = await attachmentsCollection(uid).doc(attachmentId).get();
  if (!snap.exists) return null;
  const d = snap.data() ?? {};
  const storagePath = typeof d.storagePath === "string" ? d.storagePath : "";
  if (!storagePath) return null;

  return {
    id: snap.id,
    uid,
    conversationId: typeof d.conversationId === "string" ? d.conversationId : null,
    name: typeof d.name === "string" ? d.name : "attachment",
    kind: (typeof d.kind === "string" ? d.kind : "file") as AttachmentKind,
    mimeType:
      typeof d.mimeType === "string" ? d.mimeType : "application/octet-stream",
    sizeBytes: typeof d.sizeBytes === "number" ? d.sizeBytes : 0,
    storagePath,
    url: `/api/chat/attachments/${snap.id}/content`,
    textPreview: typeof d.textPreview === "string" ? d.textPreview : null,
    extractedText: null,
    modelReadable: d.modelReadable === true,
    createdAt: typeof d.createdAt === "number" ? d.createdAt : Date.now(),
  };
}

export async function resolveOwnedAttachmentFile(
  uid: string,
  attachmentId: string,
): Promise<{
  record: StoredChatAttachmentRecord;
  absolutePath: string;
  sizeBytes: number;
} | null> {
  const record = await getOwnedAttachmentMetadata(uid, attachmentId);
  if (!record) return null;

  const root = getStorageRoot();
  const abs = path.resolve(root, record.storagePath);
  const expectedPrefix = `${userStorageDir(uid)}${path.sep}`;
  if (!abs.startsWith(expectedPrefix)) {
    return null;
  }

  const stat = await fs.stat(abs).catch(() => null);
  if (!stat || !stat.isFile()) return null;

  return {
    record,
    absolutePath: abs,
    sizeBytes: stat.size,
  };
}

export async function deleteOwnedAttachment(
  uid: string,
  attachmentId: string,
): Promise<boolean> {
  const resolved = await resolveOwnedAttachmentFile(uid, attachmentId);
  const docRef = attachmentsCollection(uid).doc(attachmentId);
  const snap = await docRef.get();
  if (!snap.exists) return false;
  await docRef.delete();
  if (resolved) {
    await fs.unlink(resolved.absolutePath).catch(() => undefined);
  }
  return true;
}

export function createAttachmentReadStream(
  absolutePath: string,
  range?: { start: number; end: number },
) {
  return range
    ? createReadStream(absolutePath, { start: range.start, end: range.end })
    : createReadStream(absolutePath);
}

/* ==================== SHORT-LIVED OWNER-BOUND SIGNED ACCESS TICKETS ==================== */

function ticketSigningSecret(): Buffer {
  try {
    return requireEncryptionKey();
  } catch {
    const fallback = process.env.FIREBASE_SERVICE_ACCOUNT || "yfactory-local-ticket-fallback";
    return createHmac("sha256", "yfactory-attachment-ticket").update(fallback).digest();
  }
}

export function createAttachmentAccessTicket(
  uid: string,
  attachmentId: string,
  ttlMs = TICKET_TTL_MS,
): { ticket: string; expiresAt: number } {
  const expiresAt = Date.now() + ttlMs;
  const payload = Buffer.from(
    JSON.stringify({ u: uid, a: attachmentId, e: expiresAt }),
    "utf8",
  ).toString("base64url");
  const sig = createHmac("sha256", ticketSigningSecret())
    .update(payload)
    .digest("base64url");
  return {
    ticket: `${payload}.${sig}`,
    expiresAt,
  };
}

export function verifyAttachmentAccessTicket(
  ticket: string,
  expectedAttachmentId: string,
): { uid: string; attachmentId: string } | null {
  const parts = String(ticket || "").split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = createHmac("sha256", ticketSigningSecret())
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { u?: unknown; a?: unknown; e?: unknown };
    if (
      typeof parsed.u !== "string" ||
      typeof parsed.a !== "string" ||
      typeof parsed.e !== "number"
    ) {
      return null;
    }
    if (parsed.a !== expectedAttachmentId) return null;
    if (parsed.e <= Date.now()) return null;
    return { uid: parsed.u, attachmentId: parsed.a };
  } catch {
    return null;
  }
}

export function buildContentDispositionHeader(
  fileName: string,
  asDownload: boolean,
): string {
  const safe = sanitizeAttachmentFilename(fileName);
  const asciiFallback = safe.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(safe);
  const mode = asDownload ? "attachment" : "inline";
  return `${mode}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}