import type {
  ChatImageAttachment,
  StoredChatAttachmentMeta,
} from '@/lib/chatApi';
import type { StoryRecord } from '@/lib/stories';

export type PendingAttachmentStatus = 'processing' | 'uploading' | 'ready' | 'error';

export type PendingAttachmentKind = 'image' | 'file' | 'audio' | 'video';

export type PendingAttachment = {
  id: string;
  kind: PendingAttachmentKind;
  name: string;
  mimeType: string;
  sizeBytes: number;
  status: PendingAttachmentStatus;
  progress: number;
  uploadedBytes: number;
  error?: string;
  file: File;
  uploadId?: string;
  attachmentId?: string;
  remoteUrl?: string;
  image?: ChatImageAttachment;
  previewUrl?: string;
  textContent?: string;
  textPreview?: string;
  modelReadable?: boolean;
};

export type UploadedAttachmentResult = {
  id: string;
  name: string;
  kind: PendingAttachmentKind;
  mimeType: string;
  sizeBytes: number;
  url: string;
  textPreview: string | null;
  extractedText: string | null;
  modelReadable: boolean;
};

export type AttachmentLimitsConfig = {
  maxFileBytes: number;
  chunkSizeBytes: number;
  maxChunks: number;
  storageMode: string;
  persistentNote: string;
};

export const MAX_PENDING_ATTACHMENTS = 4;
export const DEFAULT_MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_RAW_IMAGE_VISION_BYTES = 25 * 1024 * 1024;
const MAX_ENCODED_IMAGE_CHARS = 3_200_000;
const MAX_TEXT_FILE_FALLBACK_BYTES = 4 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 14_000;

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'xml',
  'yaml',
  'yml',
  'html',
  'htm',
  'css',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'java',
  'c',
  'cpp',
  'h',
  'go',
  'rs',
  'php',
  'rb',
  'sh',
  'sql',
  'log',
  'ini',
  'env',
  'srt',
  'vtt',
]);

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp']);
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv', '3gp', 'mkv']);

export function makeAttachmentId(): string {
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${Math.round(bytes)} B`;
}

export function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') return true;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return IMAGE_EXTENSIONS.has(ext);
}

export function detectAttachmentKind(
  file: File,
  forcedKind?: PendingAttachmentKind,
): PendingAttachmentKind {
  if (forcedKind) return forcedKind;
  if (isImageFile(file)) return 'image';
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (file.type.startsWith('video/') || VIDEO_EXTENSIONS.has(ext)) return 'video';
  if (file.type.startsWith('audio/') || AUDIO_EXTENSIONS.has(ext)) return 'audio';
  return 'file';
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('read_failed'));
    };
    reader.readAsDataURL(blob);
  });
}

export async function processImageAttachment(
  file: File,
  signal?: AbortSignal,
): Promise<{ image: ChatImageAttachment; previewUrl: string }> {
  if (signal?.aborted) throw new Error('aborted');
  if (file.size <= 0 || file.size > MAX_RAW_IMAGE_VISION_BYTES) {
    throw new Error('image_too_large');
  }

  const objectUrl = URL.createObjectURL(file);
  let bitmap: ImageBitmap | null = null;
  try {
    let source: CanvasImageSource;
    let width = 0;
    let height = 0;
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    } else {
      const img = new Image();
      img.src = objectUrl;
      await img.decode();
      source = img;
      width = img.naturalWidth;
      height = img.naturalHeight;
    }
    if (signal?.aborted) throw new Error('aborted');
    if (!width || !height) throw new Error('invalid_image');

    let maxEdge = 1280;
    let quality = 0.84;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (signal?.aborted) throw new Error('aborted');
      const scale = Math.min(1, maxEdge / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas_unavailable');
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality),
      );
      if (blob && blob.size > 0) {
        const dataUrl = await readBlobAsDataUrl(blob);
        if (signal?.aborted) throw new Error('aborted');
        if (dataUrl.length <= MAX_ENCODED_IMAGE_CHARS) {
          return {
            image: { mimeType: 'image/jpeg', dataUrl },
            previewUrl: dataUrl,
          };
        }
      }
      maxEdge = Math.max(480, Math.floor(maxEdge * 0.78));
      quality = Math.max(0.45, quality - 0.1);
    }
    throw new Error('image_too_large');
  } finally {
    bitmap?.close();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function processFileAttachment(
  file: File,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) throw new Error('aborted');
  if (file.size <= 0 || file.size > MAX_TEXT_FILE_FALLBACK_BYTES) {
    throw new Error('file_too_large');
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isTextMime =
    file.type.startsWith('text/') ||
    file.type === 'application/json' ||
    file.type === 'application/xml' ||
    file.type === 'application/javascript';

  if (!isTextMime && !TEXT_EXTENSIONS.has(ext)) {
    throw new Error('unsupported_file_type');
  }

  const rawText = await file.text();
  if (signal?.aborted) throw new Error('aborted');
  const trimmed = rawText.replace(/\u0000/g, '').trim();
  if (!trimmed) throw new Error('empty_file');

  if (trimmed.length > MAX_EXTRACTED_CHARS) {
    return `${trimmed.slice(0, MAX_EXTRACTED_CHARS)}\n[...truncated]`;
  }
  return trimmed;
}

/* ==================== CHUNKED RESUMABLE UPLOAD (UP TO 100 MB) ==================== */

export async function fetchAttachmentLimitsConfig(
  idToken: string,
): Promise<AttachmentLimitsConfig | null> {
  try {
    const resp = await fetch('/api/chat/attachments/config', {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (!resp.ok) return null;
    return (await resp.json()) as AttachmentLimitsConfig;
  } catch {
    return null;
  }
}

export async function cancelServerUploadSession(
  idToken: string,
  uploadId: string,
): Promise<void> {
  try {
    await fetch(`/api/chat/attachments/upload/${encodeURIComponent(uploadId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    });
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Streams a file in 2 MB slices (using File.slice so 100 MB never sits in memory),
 * supports automatic per-chunk retries on transient network failure, reports real
 * upload progress, and cancels cleanly via AbortSignal.
 */
export async function uploadChatAttachmentChunked(options: {
  file: File;
  getIdToken: () => Promise<string>;
  conversationId?: string | null;
  signal?: AbortSignal;
  onSessionCreated?: (uploadId: string) => void;
  onProgress?: (pct: number, uploadedBytes: number, totalBytes: number) => void;
}): Promise<UploadedAttachmentResult> {
  const { file, getIdToken, conversationId, signal, onSessionCreated, onProgress } = options;
  if (signal?.aborted) throw new Error('aborted');
  if (file.size <= 0) throw new Error('empty_file');
  if (file.size > DEFAULT_MAX_ATTACHMENT_BYTES) {
    throw new Error('file_too_large');
  }

  let token = await getIdToken();
  const initResp = await fetch('/api/chat/attachments/init', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fileName: file.name || 'attachment',
      mimeType: file.type || undefined,
      sizeBytes: file.size,
      conversationId: conversationId ?? null,
    }),
    signal,
  });

  const initPayload = (await initResp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!initResp.ok) {
    throw new Error(
      typeof initPayload.code === 'string'
        ? initPayload.code
        : 'upload_init_failed',
    );
  }

  const uploadId = String(initPayload.uploadId ?? '');
  const chunkSizeBytes =
    typeof initPayload.chunkSizeBytes === 'number' && initPayload.chunkSizeBytes > 0
      ? initPayload.chunkSizeBytes
      : 2 * 1024 * 1024;
  const totalChunks =
    typeof initPayload.totalChunks === 'number' && initPayload.totalChunks > 0
      ? initPayload.totalChunks
      : Math.max(1, Math.ceil(file.size / chunkSizeBytes));

  if (!uploadId) throw new Error('upload_init_failed');
  onSessionCreated?.(uploadId);

  let uploadedBytes = 0;
  onProgress?.(2, 0, file.size);

  try {
    for (let idx = 0; idx < totalChunks; idx += 1) {
      if (signal?.aborted) throw new Error('aborted');
      const start = idx * chunkSizeBytes;
      const end = Math.min(file.size, start + chunkSizeBytes);
      const sliceBlob = file.slice(start, end);

      let chunkUploaded = false;
      let lastErrCode = 'network_error';
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (signal?.aborted) throw new Error('aborted');
        try {
          if (attempt > 0) {
            token = await getIdToken();
            await new Promise((r) => window.setTimeout(r, 450 * attempt));
          }
          const chunkResp = await fetch(
            `/api/chat/attachments/chunk/${encodeURIComponent(uploadId)}/${idx}`,
            {
              method: 'PUT',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/octet-stream',
              },
              body: sliceBlob,
              signal,
            },
          );
          if (chunkResp.ok) {
            chunkUploaded = true;
            break;
          }
          const errBody = (await chunkResp.json().catch(() => ({}))) as Record<string, unknown>;
          lastErrCode =
            typeof errBody.code === 'string' ? errBody.code : 'chunk_write_failed';
          if (chunkResp.status >= 400 && chunkResp.status < 500 && chunkResp.status !== 401) {
            break;
          }
        } catch (err) {
          if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
            throw new Error('aborted');
          }
          lastErrCode = 'network_error';
        }
      }

      if (!chunkUploaded) {
        throw new Error(lastErrCode);
      }

      uploadedBytes = end;
      const pct = Math.min(95, Math.max(5, Math.round((uploadedBytes / file.size) * 95)));
      onProgress?.(pct, uploadedBytes, file.size);
    }

    if (signal?.aborted) throw new Error('aborted');
    token = await getIdToken();
    const completeResp = await fetch(
      `/api/chat/attachments/complete/${encodeURIComponent(uploadId)}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        signal,
      },
    );
    const completePayload = (await completeResp.json().catch(() => ({}))) as {
      attachment?: UploadedAttachmentResult;
      code?: string;
    };
    if (!completeResp.ok || !completePayload.attachment) {
      throw new Error(completePayload.code || 'upload_complete_failed');
    }
    onProgress?.(100, file.size, file.size);
    return completePayload.attachment;
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.message === 'aborted')) {
      void getIdToken()
        .then((tok) => cancelServerUploadSession(tok, uploadId))
        .catch(() => undefined);
      throw new Error('aborted');
    }
    throw err;
  }
}

export async function requestAttachmentAccessTicket(
  idToken: string,
  attachmentId: string,
): Promise<{
  ticket: string;
  expiresAt: number;
  streamUrl: string;
  downloadUrl: string;
}> {
  const resp = await fetch(
    `/api/chat/attachments/${encodeURIComponent(attachmentId)}/ticket`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    },
  );
  if (!resp.ok) {
    throw new Error('attachment_unavailable');
  }
  return (await resp.json()) as {
    ticket: string;
    expiresAt: number;
    streamUrl: string;
    downloadUrl: string;
  };
}

export async function fetchAttachmentBlob(
  idToken: string,
  url: string,
): Promise<{ blob: Blob; contentType: string }> {
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
    cache: 'no-store',
  });
  if (!resp.ok) {
    throw new Error('attachment_unavailable');
  }
  const contentType = resp.headers.get('content-type') || 'application/octet-stream';
  const blob = await resp.blob();
  return { blob, contentType };
}

export function extractAttachmentIdFromMeta(
  att: StoredChatAttachmentMeta,
): string | null {
  if (att.id && /^[A-Za-z0-9_-]{4,128}$/.test(att.id)) return att.id;
  if (att.url) {
    const m = /\/api\/chat\/attachments\/([A-Za-z0-9_-]{4,128})\/content/.exec(
      att.url,
    );
    if (m?.[1]) return m[1];
  }
  return null;
}

export function buildStorySystemPrompt(story: StoryRecord): string {
  const lines: string[] = [
    `The user attached one of their saved YFactory stories for context.`,
    `Story Title: ${story.storyName || 'Untitled Story'}`,
    `Aspect Ratio: ${story.aspectRatio}`,
    `Saved Scenes/Images: ${story.imageCount} / ${story.targetCount}`,
  ];
  if (story.characterTraits.length > 0) {
    lines.push(`Character Traits: ${story.characterTraits.join(', ')}`);
  }
  if (story.script.trim()) {
    const scriptText = story.script.trim().slice(0, 10_000);
    lines.push(`Story Script:`, scriptText);
  } else {
    lines.push(`(This story does not have a written script yet.)`);
  }
  lines.push(
    `Use this story context naturally when answering the user's request.`,
  );
  return lines.join('\n');
}

/**
 * Builds truthful attachment context for the AI model:
 * - Includes extracted text from text/code/DOCX/XLSX/PPTX/text-PDF files.
 * - Explicitly notifies the model when an attached binary/audio/video/scanned PDF
 *   could NOT be extracted so the model never claims to have read it.
 */
export function buildFileContextSuffix(files: PendingAttachment[]): string {
  const readyNonImages = files.filter(
    (a) => a.status === 'ready' && a.kind !== 'image',
  );
  if (readyNonImages.length === 0) return '';

  const parts: string[] = [];
  for (const f of readyNonImages) {
    if (f.textContent && f.textContent.trim()) {
      parts.push(
        `\n\n--- Attached file: ${f.name} (${formatFileSize(f.sizeBytes)}) ---\n${f.textContent}`,
      );
    } else {
      parts.push(
        `\n\n--- Attached file: ${f.name} (${f.mimeType || f.kind}, ${formatFileSize(f.sizeBytes)}) ---\n` +
          `[System note: This file is stored and previewable in the chat, but its raw binary/media content was not directly extracted for this model. Be honest with the user and do not pretend you read unextracted contents.]`,
      );
    }
  }
  return parts.join('');
}

/* ==================== Browser Speech-to-Text Helper ==================== */

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isVoiceInputSupported(): boolean {
  return getSpeechCtor() !== null;
}

const SPEECH_LOCALE_MAP: Record<string, string> = {
  ar: 'ar-SA',
  en: 'en-US',
  fr: 'fr-FR',
  es: 'es-ES',
  de: 'de-DE',
  it: 'it-IT',
  pt: 'pt-BR',
  tr: 'tr-TR',
  ru: 'ru-RU',
  ur: 'ur-PK',
  fa: 'fa-IR',
  'zh-cn': 'zh-CN',
  'zh-tw': 'zh-TW',
  zh: 'zh-CN',
  ja: 'ja-JP',
  ko: 'ko-KR',
  hi: 'hi-IN',
  id: 'id-ID',
  bn: 'bn-BD',
};

export function resolveSpeechLocale(lang: string, sampleText?: string): string {
  const lower = lang.trim().toLowerCase();
  const base = lower.split('-')[0] ?? 'en';
  if (sampleText) {
    if (/[\u0600-\u06FF]/.test(sampleText)) {
      if (base === 'ur') return 'ur-PK';
      if (base === 'fa') return 'fa-IR';
      return 'ar-SA';
    }
    if (/[\u3040-\u30FF]/.test(sampleText)) return 'ja-JP';
    if (/[\uAC00-\uD7AF]/.test(sampleText)) return 'ko-KR';
    if (/[\u4E00-\u9FFF]/.test(sampleText)) {
      return lower === 'zh-tw' ? 'zh-TW' : 'zh-CN';
    }
    if (/[\u0900-\u097F]/.test(sampleText)) return 'hi-IN';
    if (/[\u0980-\u09FF]/.test(sampleText)) return 'bn-BD';
    if (/[\u0400-\u04FF]/.test(sampleText)) return 'ru-RU';
  }
  return SPEECH_LOCALE_MAP[lower] ?? SPEECH_LOCALE_MAP[base] ?? 'en-US';
}

export function startVoiceRecognition(options: {
  lang: string;
  onTranscript: (text: string, isFinal: boolean) => void;
  onEnd: () => void;
  onError: (code: string) => void;
}): (() => void) | null {
  const Ctor = getSpeechCtor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = resolveSpeechLocale(options.lang);
  recognition.continuous = false;
  recognition.interimResults = true;

  recognition.onresult = (event) => {
    let finalText = '';
    let interimText = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const res = event.results[i];
      const part = res?.[0]?.transcript ?? '';
      if (res?.isFinal) finalText += part;
      else interimText += part;
    }
    if (finalText.trim()) {
      options.onTranscript(finalText.trim(), true);
    } else if (interimText.trim()) {
      options.onTranscript(interimText.trim(), false);
    }
  };

  recognition.onerror = (ev) => {
    options.onError(ev.error ?? 'speech_error');
  };

  recognition.onend = () => {
    options.onEnd();
  };

  try {
    recognition.start();
  } catch {
    options.onError('speech_start_failed');
    return null;
  }

  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}