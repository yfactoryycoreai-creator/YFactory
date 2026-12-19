import { Capacitor, CapacitorHttp } from "@capacitor/core";

export const YSEARCH_MAX_RESPONSE_BYTES = 1_500_000; // ~1.5 MB cap for low-RAM Android
export const YSEARCH_DEFAULT_TIMEOUT_MS = 12_000;

export type YSearchHttpMethod = "GET" | "POST";

export type YSearchHttpRequestOptions = {
  method?: YSearchHttpMethod;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxBytes?: number;
  signal?: AbortSignal;
};

export type YSearchHttpResponse = {
  ok: boolean;
  status: number;
  url: string;
  text: string;
  contentType: string;
  truncated: boolean;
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
 * Strictly validates an external URL for client-side fetching.
 * Allows only `http:` and `https:`, and blocks loopback, link-local,
 * metadata endpoints, and private LAN IP ranges to prevent SSRF.
 */
export function validateExternalUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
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
export function sanitizeExternalUrl(rawUrl: string): string | null {
  try {
    return validateExternalUrl(rawUrl).toString();
  } catch {
    return null;
  }
}

export function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

function capTextSize(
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

/**
 * Reads a fetch Response body up to `maxBytes` without buffering unbounded HTML in memory.
 */
async function readResponseWithCap(
  response: Response,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  if (!response.body || typeof response.body.getReader !== "function") {
    const raw = await response.text();
    return capTextSize(raw, maxBytes);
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

function isNativeCapacitor(): boolean {
  try {
    return typeof Capacitor?.isNativePlatform === "function" && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Performs a CORS-free HTTP request on native Android via `CapacitorHttp.request`,
 * falling back cleanly to browser `fetch` on web preview with AbortSignal timeout.
 */
export async function ysearchHttpRequest(
  rawUrl: string,
  options: YSearchHttpRequestOptions = {},
): Promise<YSearchHttpResponse> {
  const safeUrl = validateExternalUrl(rawUrl);
  const urlString = safeUrl.toString();
  const method: YSearchHttpMethod = options.method ?? "GET";
  const timeoutMs = options.timeoutMs ?? YSEARCH_DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? YSEARCH_MAX_RESPONSE_BYTES;
  const headers: Record<string, string> = {
    Accept: "text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8",
    ...(options.headers ?? {}),
  };

  if (options.signal?.aborted) {
    throw new DOMException("Request aborted.", "AbortError");
  }

  if (isNativeCapacitor()) {
    const reqPromise = CapacitorHttp.request({
      url: urlString,
      method,
      headers,
      data: options.body,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      responseType: "text",
    });

    const nativeRes = await new Promise<Awaited<typeof reqPromise>>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`));
        }
      }, timeoutMs + 1000);

      const onAbort = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new DOMException("Request aborted.", "AbortError"));
        }
      };

      options.signal?.addEventListener("abort", onAbort, { once: true });

      reqPromise.then(
        (res) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            options.signal?.removeEventListener("abort", onAbort);
            resolve(res);
          }
        },
        (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            options.signal?.removeEventListener("abort", onAbort);
            reject(err);
          }
        },
      );
    });

    const rawText =
      typeof nativeRes.data === "string"
        ? nativeRes.data
        : nativeRes.data != null
          ? JSON.stringify(nativeRes.data)
          : "";
    const capped = capTextSize(rawText, maxBytes);
    const finalUrl = sanitizeExternalUrl(nativeRes.url || urlString) ?? urlString;

    return {
      ok: nativeRes.status >= 200 && nativeRes.status < 300,
      status: nativeRes.status,
      url: finalUrl,
      text: capped.text,
      contentType: getHeaderValue(nativeRes.headers, "content-type"),
      truncated: capped.truncated,
    };
  }

  // Web preview fallback using browser fetch with AbortSignal timeout
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const response = await fetch(urlString, {
      method,
      headers,
      body: method === "POST" ? options.body : undefined,
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });

    const capped = await readResponseWithCap(response, maxBytes);
    const finalUrl = sanitizeExternalUrl(response.url || urlString) ?? urlString;

    return {
      ok: response.ok,
      status: response.status,
      url: finalUrl,
      text: capped.text,
      contentType: response.headers.get("content-type") ?? "",
      truncated: capped.truncated,
    };
  } catch (err) {
    if (options.signal?.aborted) {
      throw new DOMException("Request aborted.", "AbortError");
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
    }
    throw new Error(
      err instanceof Error ? err.message : "Network request failed (possible CORS restriction).",
    );
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onParentAbort);
  }
}
