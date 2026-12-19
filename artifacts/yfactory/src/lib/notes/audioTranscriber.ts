import {
  listAllBrowserVaultKeysWithSecrets,
  type BrowserDecryptedKey,
} from "../e2eeBrowserVault";
import {
  decodeGatewayVaultSecret,
  getCustomGatewayByProviderId,
  isCustomGatewayProviderId,
} from "../providers/customGateways";
import type { VoiceNoteLanguage } from "./db";

export const MAX_AUDIO_FILE_BYTES = 20 * 1024 * 1024; // 20 MB safe client cap

export type AudioLanguageHint = "auto" | "ar" | "en";

export type TranscriptionProviderKind = "groq" | "openai" | "gemini" | "custom";

export type TranscriptionProviderOption = {
  /** Unique selector id (e.g. "groq", "openai", "gemini", or custom gateway id). */
  id: string;
  kind: TranscriptionProviderKind;
  label: string;
  model: string;
  baseUrl: string;
  keyId: string;
  maskedValue: string;
};

type ResolvedTranscriptionProvider = TranscriptionProviderOption & {
  apiKey: string;
};

export type TranscriptionResult = {
  transcript: string;
  detectedLanguage: VoiceNoteLanguage;
  providerUsed: string;
};

export class AudioTranscriptionError extends Error {
  readonly code:
    | "file_too_large"
    | "missing_provider"
    | "aborted"
    | "http_error"
    | "empty_transcript"
    | "network_error";
  readonly httpStatus: number | null;

  constructor(
    code: AudioTranscriptionError["code"],
    message: string,
    httpStatus: number | null = null,
  ) {
    super(message);
    this.name = "AudioTranscriptionError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function scrubSecretFromText(text: string, secret: string): string {
  if (!text) return "";
  let out = text;
  if (secret && secret.length >= 6) {
    out = out.split(secret).join("[redacted]");
  }
  return out
    .replace(/\b(sk-[a-zA-Z0-9_-]{8,})\b/g, "[redacted]")
    .replace(/\b(AIza[0-9A-Za-z_-]{10,})\b/g, "[redacted]")
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, "$1[redacted]")
    .slice(0, 260);
}

/**
 * Safely encodes an ArrayBuffer to base64 in chunks to avoid call-stack overflows
 * on multi-megabyte mobile recordings.
 */
export function arrayBufferToBase64Chunked(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000; // 32 KiB
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let binary = "";
    for (let j = 0; j < slice.length; j++) {
      binary += String.fromCharCode(slice[j]!);
    }
    parts.push(binary);
  }
  return btoa(parts.join(""));
}

export function detectTranscriptLanguage(
  text: string,
  hint: AudioLanguageHint,
): VoiceNoteLanguage {
  if (!text.trim()) return hint;
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latinChars = (text.match(/[A-Za-z]/g) ?? []).length;
  const total = arabicChars + latinChars;
  if (total === 0) return hint;
  const arRatio = arabicChars / total;
  if (arRatio >= 0.72) return "ar";
  if (arRatio <= 0.18) return "en";
  return "mixed";
}

function guessAudioMimeType(audio: File | Blob): string {
  if (audio.type && audio.type.startsWith("audio/")) {
    return audio.type.split(";")[0]!.trim();
  }
  const name = audio instanceof File ? audio.name.toLowerCase() : "";
  if (name.endsWith(".mp3")) return "audio/mpeg";
  if (name.endsWith(".m4a")) return "audio/mp4";
  if (name.endsWith(".wav")) return "audio/wav";
  if (name.endsWith(".ogg")) return "audio/ogg";
  if (name.endsWith(".opus")) return "audio/ogg";
  if (name.endsWith(".webm")) return "audio/webm";
  if (name.endsWith(".aac")) return "audio/aac";
  if (name.endsWith(".flac")) return "audio/flac";
  return "audio/webm";
}

function guessAudioFileName(audio: File | Blob): string {
  if (audio instanceof File && audio.name.trim()) {
    return audio.name.trim();
  }
  const mime = guessAudioMimeType(audio);
  if (mime.includes("mpeg")) return "recording.mp3";
  if (mime.includes("mp4")) return "recording.m4a";
  if (mime.includes("wav")) return "recording.wav";
  if (mime.includes("ogg")) return "recording.ogg";
  return "recording.webm";
}

async function resolveInternalProviders(): Promise<ResolvedTranscriptionProvider[]> {
  const vaultKeys = await listAllBrowserVaultKeysWithSecrets().catch(
    (): BrowserDecryptedKey[] => [],
  );
  const options: ResolvedTranscriptionProvider[] = [];
  const seenIds = new Set<string>();

  const activeKeys = vaultKeys.filter(
    (k) =>
      k.enabled &&
      Boolean(k.value?.trim()) &&
      k.status !== "failing" &&
      k.status !== "locked",
  );

  // Preference order: Groq Whisper (fastest & free-tier friendly), Gemini Audio, OpenAI Whisper, Custom Gateway.
  const groqKey = activeKeys.find((k) => k.provider.toLowerCase() === "groq");
  if (groqKey && groqKey.value) {
    options.push({
      id: "groq",
      kind: "groq",
      label: "Groq Whisper",
      model: "whisper-large-v3-turbo",
      baseUrl: normalizeBaseUrl(
        groqKey.customBaseUrl?.trim() || "https://api.groq.com/openai/v1",
      ),
      keyId: groqKey.id,
      maskedValue: groqKey.maskedValue || "****",
      apiKey: groqKey.value.trim(),
    });
    seenIds.add("groq");
  }

  const geminiKey = activeKeys.find((k) => {
    const p = k.provider.toLowerCase();
    return p === "gemini" || p === "google";
  });
  if (geminiKey && geminiKey.value) {
    const geminiModelFromKey = (geminiKey.models ?? []).find((m) =>
      m.toLowerCase().includes("gemini"),
    );
    const customModel = geminiModelFromKey?.trim() || "gemini-2.5-flash";
    options.push({
      id: "gemini",
      kind: "gemini",
      label: "Gemini Audio",
      model: customModel,
      baseUrl: normalizeBaseUrl(
        geminiKey.customBaseUrl?.trim() ||
          "https://generativelanguage.googleapis.com/v1beta",
      ),
      keyId: geminiKey.id,
      maskedValue: geminiKey.maskedValue || "****",
      apiKey: geminiKey.value.trim(),
    });
    seenIds.add("gemini");
  }

  const openAiKey = activeKeys.find((k) => k.provider.toLowerCase() === "openai");
  if (openAiKey && openAiKey.value) {
    options.push({
      id: "openai",
      kind: "openai",
      label: "OpenAI Whisper",
      model: "whisper-1",
      baseUrl: normalizeBaseUrl(
        openAiKey.customBaseUrl?.trim() || "https://api.openai.com/v1",
      ),
      keyId: openAiKey.id,
      maskedValue: openAiKey.maskedValue || "****",
      apiKey: openAiKey.value.trim(),
    });
    seenIds.add("openai");
  }

  // Also include user-configured OpenAI-compatible custom gateways.
  for (const key of activeKeys) {
    const p = key.provider.toLowerCase();
    if (seenIds.has(p) || !isCustomGatewayProviderId(p) || !key.value) continue;
    const gw = getCustomGatewayByProviderId(p);
    const decoded = decodeGatewayVaultSecret(key.value);
    const baseUrl = normalizeBaseUrl(gw?.baseUrl || key.customBaseUrl || "");
    const apiKey = decoded.apiKey?.trim() || key.value.trim();
    if (!baseUrl || !apiKey) continue;
    if (gw?.protocol === "anthropic") continue;

    options.push({
      id: p,
      kind: "custom",
      label: gw?.name || "Custom Gateway",
      model: "whisper-1",
      baseUrl,
      keyId: key.id,
      maskedValue: key.maskedValue || "****",
      apiKey,
    });
    seenIds.add(p);
  }

  return options;
}

/**
 * Returns non-secret metadata for available BYOK transcription providers so the UI
 * can render a provider badge/selector without ever holding raw API keys in React state.
 */
export async function listTranscriptionProviders(): Promise<
  TranscriptionProviderOption[]
> {
  const internal = await resolveInternalProviders();
  return internal.map(({ apiKey: _unused, ...safe }) => safe);
}

async function transcribeViaWhisper(params: {
  audio: File | Blob;
  language: AudioLanguageHint;
  provider: ResolvedTranscriptionProvider;
  signal?: AbortSignal;
}): Promise<TranscriptionResult> {
  const { audio, language, provider, signal } = params;
  const endpoint = `${provider.baseUrl}/audio/transcriptions`;
  const fileName = guessAudioFileName(audio);
  const mimeType = guessAudioMimeType(audio);

  const form = new FormData();
  const filePart =
    audio instanceof File
      ? audio
      : new File([audio], fileName, { type: mimeType });
  form.append("file", filePart, fileName);
  form.append("model", provider.model);
  form.append("response_format", "json");
  if (language === "ar" || language === "en") {
    form.append("language", language);
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body: form,
      signal,
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
      throw new AudioTranscriptionError("aborted", "Transcription cancelled.");
    }
    throw new AudioTranscriptionError(
      "network_error",
      "Network error while contacting the transcription provider.",
    );
  }

  if (!res.ok) {
    const rawBody = await res.text().catch(() => "");
    const safeMsg = scrubSecretFromText(rawBody, provider.apiKey);
    throw new AudioTranscriptionError(
      "http_error",
      safeMsg
        ? `${provider.label} error (${res.status}): ${safeMsg}`
        : `${provider.label} returned HTTP ${res.status}.`,
      res.status,
    );
  }

  const data = (await res.json().catch(() => ({}))) as { text?: unknown };
  const transcript = typeof data.text === "string" ? data.text.trim() : "";
  if (!transcript) {
    throw new AudioTranscriptionError(
      "empty_transcript",
      "The provider returned an empty transcript. Try a clearer recording or switch provider.",
    );
  }

  return {
    transcript,
    detectedLanguage: detectTranscriptLanguage(transcript, language),
    providerUsed: `${provider.label} (${provider.model})`,
  };
}

async function loadNativeCapacitorHttp() {
  try {
    const cap = await import("@capacitor/core");
    if (
      cap?.Capacitor &&
      typeof cap.Capacitor.isNativePlatform === "function" &&
      cap.Capacitor.isNativePlatform() &&
      cap.CapacitorHttp
    ) {
      return cap.CapacitorHttp;
    }
  } catch {
    // Web/non-native environment
  }
  return null;
}

async function transcribeViaGemini(params: {
  audio: File | Blob;
  language: AudioLanguageHint;
  provider: ResolvedTranscriptionProvider;
  signal?: AbortSignal;
}): Promise<TranscriptionResult> {
  const { audio, language, provider, signal } = params;
  const buffer = await audio.arrayBuffer();
  if (signal?.aborted) {
    throw new AudioTranscriptionError("aborted", "Transcription cancelled.");
  }

  const base64Data = arrayBufferToBase64Chunked(buffer);
  const mimeType = guessAudioMimeType(audio);
  const languageDirective =
    language === "ar"
      ? "The audio is primarily in Arabic (MSA or dialect). Transcribe accurately in Arabic."
      : language === "en"
        ? "The audio is primarily in English. Transcribe accurately in English."
        : "Auto-detect the spoken language (Arabic, English, or mixed) and transcribe faithfully in the original language(s).";

  const prompt = [
    "Transcribe the attached audio verbatim.",
    languageDirective,
    "Rules:",
    "- Output ONLY the clean transcript text.",
    "- Preserve the original spoken language (do NOT translate).",
    "- Add natural punctuation and paragraph breaks for readability.",
    "- Do NOT invent details, summarize, or add commentary.",
  ].join("\n");

  const endpoint = `${provider.baseUrl}/models/${encodeURIComponent(provider.model)}:generateContent`;
  const payload = {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
    },
  };

  let status = 0;
  let jsonBody: unknown = null;
  let errorText = "";

  const nativeHttp = await loadNativeCapacitorHttp();
  if (nativeHttp) {
    if (signal?.aborted) {
      throw new AudioTranscriptionError("aborted", "Transcription cancelled.");
    }
    try {
      const response = await nativeHttp.request({
        url: endpoint,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": provider.apiKey,
        },
        data: payload,
        connectTimeout: 20_000,
        readTimeout: 120_000,
        responseType: "json",
      });
      status = response.status;
      if (status >= 200 && status < 300) {
        jsonBody = response.data;
      } else {
        errorText =
          typeof response.data === "string"
            ? response.data
            : JSON.stringify(response.data ?? "");
      }
    } catch {
      if (signal?.aborted) {
        throw new AudioTranscriptionError("aborted", "Transcription cancelled.");
      }
      throw new AudioTranscriptionError(
        "network_error",
        "Network error while contacting Gemini Audio.",
      );
    }
  } else {
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": provider.apiKey,
        },
        body: JSON.stringify(payload),
        signal,
      });
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
        throw new AudioTranscriptionError("aborted", "Transcription cancelled.");
      }
      throw new AudioTranscriptionError(
        "network_error",
        "Network error while contacting Gemini Audio.",
      );
    }
    status = res.status;
    if (res.ok) {
      jsonBody = await res.json().catch(() => ({}));
    } else {
      errorText = await res.text().catch(() => "");
    }
  }

  if (status < 200 || status >= 300) {
    const safeMsg = scrubSecretFromText(errorText, provider.apiKey);
    throw new AudioTranscriptionError(
      "http_error",
      safeMsg
        ? `Gemini Audio error (${status}): ${safeMsg}`
        : `Gemini Audio returned HTTP ${status}.`,
      status,
    );
  }

  const parsed = jsonBody as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const transcript = (parsed.candidates?.[0]?.content?.parts ?? [])
    .map((p) => (typeof p.text === "string" ? p.text : ""))
    .join("")
    .trim();

  if (!transcript) {
    throw new AudioTranscriptionError(
      "empty_transcript",
      "Gemini returned an empty transcript. Try a clearer recording or switch provider.",
    );
  }

  return {
    transcript,
    detectedLanguage: detectTranscriptLanguage(transcript, language),
    providerUsed: `${provider.label} (${provider.model})`,
  };
}

/**
 * Transcribes an audio File/Blob directly from the browser/WebView using the user's BYOK key.
 * Supports OpenAI/Groq/compatible Whisper endpoints and Google Gemini Audio.
 */
export async function transcribeAudioFile(params: {
  audio: File | Blob;
  language?: AudioLanguageHint;
  preferredProviderId?: string;
  signal?: AbortSignal;
}): Promise<TranscriptionResult> {
  const { audio, language = "auto", preferredProviderId, signal } = params;

  if (audio.size > MAX_AUDIO_FILE_BYTES) {
    throw new AudioTranscriptionError(
      "file_too_large",
      `Audio file exceeds the 20 MB client limit (${(audio.size / (1024 * 1024)).toFixed(1)} MB). Trim or compress the file first.`,
    );
  }

  const providers = await resolveInternalProviders();
  if (providers.length === 0) {
    throw new AudioTranscriptionError(
      "missing_provider",
      "No compatible BYOK key found. Add a Groq, Gemini, or OpenAI key in Provider Center.",
    );
  }

  const selected =
    (preferredProviderId
      ? providers.find((p) => p.id === preferredProviderId)
      : undefined) ?? providers[0]!;

  if (selected.kind === "gemini") {
    return transcribeViaGemini({ audio, language, provider: selected, signal });
  }

  return transcribeViaWhisper({ audio, language, provider: selected, signal });
}
