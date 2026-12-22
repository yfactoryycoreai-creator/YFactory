import { Capacitor, CapacitorHttp } from "@capacitor/core";

export const NATIVE_SEARCH_TIMEOUT_MS = 10_000;
export const NATIVE_PAGE_READ_TIMEOUT_MS = 12_000;
export const NATIVE_SEARCH_MAX_BYTES = 1_500_000; // ~1.5 MB cap for low-RAM Android

export const DEFAULT_MOBILE_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

export const WIKIPEDIA_USER_AGENT =
  "YFactoryResearch/1.0 (https://yfactory.app; mobile-research-client)";

export type NativeSearchFetchOptions = {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  signal?: AbortSignal;
  /**
   * On non-native Web browsers, if direct `fetch` fails (typically CORS),
   * optionally fall back to `https://r.jina.ai/<url>` with `Accept: text/plain`.
   * Leave `false` for CORS-enabled JSON/API endpoints.
   */
  allowJinaFallback?: boolean;
};

export type NativeSearchFetchResponse = {
  ok: boolean;
  status: number;
  url: string;
  text: string;
  contentType: string;
  truncated: boolean;
  transport: "capacitor-http" | "web-fetch" | "jina-fallback";
};

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "0.0.0.0",
  "127.0.0.1",
  "::1",
  "[::1]",
  "metadata.google.internal",
  "metadata.goog",
]);

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;
  const [a, b] = nums as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

function isPrivateIpv6(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (clean === "::1" || clean === "::") return true;
  if (clean.startsWith("fe80:") || clean.startsWith("fc") || clean.startsWith("fd")) {
    return true;
  }
  const v4Mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(clean);
  if (v4Mapped && v4Mapped[1]) {
    return isPrivateIpv4(v4Mapped[1]);
  }
  return false;
}

/**
 * Strictly validates an external URL for client-side search & page reads.
 * Allows only `https://` and `http://` for public hosts; blocks `javascript:`,
 * `file:`, `data:`, `blob:`, loopback, link-local, metadata, and private LAN IPs.
 */
export function validatePublicSearchUrl(rawUrl: string): URL {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) {
    throw new Error("URL is empty.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid URL format.");
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== "https:" && protocol !== "http:") {
    throw new Error(`Blocked URL protocol "${protocol}". Only http/https are allowed.`);
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    throw new Error("URL is missing a hostname.");
  }
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new Error("Access to local or internal hosts is blocked.");
  }
  if (isPrivateIpv4(host) || isPrivateIpv6(host)) {
    throw new Error("Access to private or loopback IP addresses is blocked.");
  }

  return parsed;
}

/**
 * Safe variant returning `null` instead of throwing.
 */
export function sanitizePublicSearchUrl(rawUrl: string): string | null {
  try {
    return validatePublicSearchUrl(rawUrl).toString();
  } catch {
    return null;
  }
}

export function extractSearchDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function coerceResponseDataToString(data: unknown): string {
  if (typeof data === "string") return data;
  if (data == null) return "";
  try {
    return JSON.stringify(data);
  } catch {
    return String(data);
  }
}

export function capResponseText(
  text: string,
  maxBytes: number,
): { text: string; truncated: boolean } {
  if (text.length <= maxBytes) {
    return { text, truncated: false };
  }
  return { text: text.slice(0, maxBytes), truncated: true };
}

function getHeaderValue(
  headers: Record<string, string> | undefined,
  name: string,
): string {
  if (!headers) return "";
  const lower = name.toLowerCase();
  for (const [key, val] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return String(val ?? "");
  }
  return "";
}

function createAbortError(): Error {
  if (typeof DOMException !== "undefined") {
    return new DOMException("Request aborted.", "AbortError");
  }
  const err = new Error("Request aborted.");
  err.name = "AbortError";
  return err;
}

async function readFetchResponseWithCap(
  response: Response,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  if (!response.body || typeof response.body.getReader !== "function") {
    const raw = await response.text();
    return capResponseText(raw, maxBytes);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let totalBytes = 0;
  let truncated = false;
  const parts: string[] = [];

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (totalBytes + value.byteLength > maxBytes) {
        const remaining = Math.max(0, maxBytes - totalBytes);
        if (remaining > 0) {
          parts.push(decoder.decode(value.subarray(0, remaining), { stream: false }));
          totalBytes += remaining;
        }
        truncated = true;
        try {
          await reader.cancel();
        } catch {
          // ignore cancel errors
        }
        break;
      }
      totalBytes += value.byteLength;
      parts.push(decoder.decode(value, { stream: true }));
    }
    if (!truncated) {
      parts.push(decoder.decode());
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  return { text: parts.join(""), truncated };
}

export function isNativeCapacitorRuntime(): boolean {
  try {
    return typeof Capacitor?.isNativePlatform === "function" && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

async function raceWithAbortAndTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;

  try {
    const raceEntries: Promise<T>[] = [
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`));
        }, timeoutMs);
      }),
    ];

    if (signal) {
      raceEntries.push(
        new Promise<T>((_, reject) => {
          onAbort = () => reject(createAbortError());
          signal.addEventListener("abort", onAbort, { once: true });
        }),
      );
    }

    return await Promise.race(raceEntries);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
}

async function webFetchGet(
  urlString: string,
  headers: Record<string, string>,
  timeoutMs: number,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<Omit<NativeSearchFetchResponse, "transport">> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const response = await fetch(urlString, {
      method: "GET",
      headers,
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });

    const capped = await readFetchResponseWithCap(response, maxBytes);
    const finalUrl = sanitizePublicSearchUrl(response.url || urlString) ?? urlString;

    return {
      ok: response.ok,
      status: response.status,
      url: finalUrl,
      text: capped.text,
      contentType: response.headers.get("content-type") ?? "",
      truncated: capped.truncated,
    };
  } catch (err) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
    }
    throw new Error(
      err instanceof Error ? err.message : "Network request failed (possible CORS restriction).",
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

/**
 * Dedicated Zero-CORS HTTP GET helper for YSearch.
 *
 * - On native Android/iOS (`Capacitor.isNativePlatform()`), calls `CapacitorHttp.get`
 *   directly WITHOUT patching global `window.fetch`, preserving SSE streaming in Chat & MCP.
 * - On Web browsers, uses standard `fetch` with AbortController timeout and optionally
 *   falls back to `https://r.jina.ai/<url>` for CORS-blocked page deep-reads.
 */
export async function nativeSearchGet(
  rawUrl: string,
  options: NativeSearchFetchOptions = {},
): Promise<NativeSearchFetchResponse> {
  const safeUrl = validatePublicSearchUrl(rawUrl);
  const urlString = safeUrl.toString();
  const timeoutMs = Math.max(1_000, options.timeoutMs ?? NATIVE_SEARCH_TIMEOUT_MS);
  const maxBytes = Math.max(1_024, options.maxBytes ?? NATIVE_SEARCH_MAX_BYTES);

  if (options.signal?.aborted) {
    throw createAbortError();
  }

  const isWikipediaHost = /(^|\.)wikipedia\.org$/i.test(safeUrl.hostname);
  const nativeHeaders: Record<string, string> = {
    "User-Agent": isWikipediaHost ? WIKIPEDIA_USER_AGENT : DEFAULT_MOBILE_USER_AGENT,
    ...(isWikipediaHost ? { "Api-User-Agent": WIKIPEDIA_USER_AGENT } : {}),
    Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9,ar;q=0.8,fr;q=0.7",
    ...(options.headers ?? {}),
  };

  if (isNativeCapacitorRuntime()) {
    const reqPromise = CapacitorHttp.get({
      url: urlString,
      headers: nativeHeaders,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      responseType: "text",
    });

    const nativeRes = await raceWithAbortAndTimeout(reqPromise, timeoutMs + 500, options.signal);
    const rawText = coerceResponseDataToString(nativeRes?.data);
    const capped = capResponseText(rawText, maxBytes);
    const status = typeof nativeRes?.status === "number" ? nativeRes.status : 0;
    const finalUrl = sanitizePublicSearchUrl(nativeRes?.url || urlString) ?? urlString;

    return {
      ok: status >= 200 && status < 300,
      status,
      url: finalUrl,
      text: capped.text,
      contentType: getHeaderValue(nativeRes?.headers, "content-type"),
      truncated: capped.truncated,
      transport: "capacitor-http",
    };
  }

  // Web browser fallback (note: User-Agent is a forbidden header in browser fetch)
  const webHeaders: Record<string, string> = {
    Accept: "text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8",
    ...(options.headers ?? {}),
  };
  delete webHeaders["User-Agent"];
  delete webHeaders["user-agent"];

  try {
    const direct = await webFetchGet(urlString, webHeaders, timeoutMs, maxBytes, options.signal);
    if (direct.ok || !options.allowJinaFallback || options.signal?.aborted) {
      return { ...direct, transport: "web-fetch" };
    }
    // Non-OK response on a page read (e.g. 403 anti-bot) — try Jina reader fallback.
    throw new Error(`Direct fetch HTTP ${direct.status}`);
  } catch (directErr) {
    if (options.signal?.aborted || !options.allowJinaFallback) {
      throw directErr;
    }
    const jinaUrl = `https://r.jina.ai/${urlString}`;
    const jinaRes = await webFetchGet(
      jinaUrl,
      { Accept: "text/plain" },
      Math.min(timeoutMs, NATIVE_PAGE_READ_TIMEOUT_MS),
      maxBytes,
      options.signal,
    );
    return {
      ...jinaRes,
      url: urlString,
      transport: "jina-fallback",
    };
  }
}
