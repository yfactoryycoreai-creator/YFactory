import { CapacitorHttp } from "@capacitor/core";
import {
  capResponseText,
  coerceResponseDataToString,
  extractSearchDomain,
  isNativeCapacitorRuntime,
  NATIVE_SEARCH_MAX_BYTES,
  nativeSearchGet,
  sanitizePublicSearchUrl,
  validatePublicSearchUrl,
} from "./nativeSearchFetch";

export const YSEARCH_MAX_RESPONSE_BYTES = NATIVE_SEARCH_MAX_BYTES;
export const YSEARCH_DEFAULT_TIMEOUT_MS = 12_000;

export type YSearchHttpMethod = "GET" | "POST";

export type YSearchHttpRequestOptions = {
  method?: YSearchHttpMethod;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxBytes?: number;
  signal?: AbortSignal;
  allowJinaFallback?: boolean;
};

export type YSearchHttpResponse = {
  ok: boolean;
  status: number;
  url: string;
  text: string;
  contentType: string;
  truncated: boolean;
};

export const validateExternalUrl = validatePublicSearchUrl;
export const sanitizeExternalUrl = sanitizePublicSearchUrl;
export const extractDomain = extractSearchDomain;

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
 * Reads a fetch Response body up to `maxBytes` without buffering unbounded data in memory.
 */
async function readResponseWithCap(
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

/**
 * Performs a CORS-free HTTP request for YSearch.
 * GET requests always delegate to `nativeSearchGet` (`nativeSearchFetch.ts`).
 * POST requests (used by BYOK APIs like Tavily/Serper/Exa/Firecrawl) use
 * `CapacitorHttp.post` on native Android and `fetch` on web preview.
 */
export async function ysearchHttpRequest(
  rawUrl: string,
  options: YSearchHttpRequestOptions = {},
): Promise<YSearchHttpResponse> {
  const method: YSearchHttpMethod = options.method ?? "GET";
  if (method === "GET") {
    const res = await nativeSearchGet(rawUrl, {
      headers: options.headers,
      timeoutMs: options.timeoutMs ?? YSEARCH_DEFAULT_TIMEOUT_MS,
      maxBytes: options.maxBytes ?? YSEARCH_MAX_RESPONSE_BYTES,
      signal: options.signal,
      allowJinaFallback: options.allowJinaFallback,
    });
    return {
      ok: res.ok,
      status: res.status,
      url: res.url,
      text: res.text,
      contentType: res.contentType,
      truncated: res.truncated,
    };
  }

  const safeUrl = validatePublicSearchUrl(rawUrl);
  const urlString = safeUrl.toString();
  const timeoutMs = options.timeoutMs ?? YSEARCH_DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? YSEARCH_MAX_RESPONSE_BYTES;
  const headers: Record<string, string> = {
    Accept: "application/json,text/plain;q=0.9,*/*;q=0.8",
    ...(options.headers ?? {}),
  };

  if (options.signal?.aborted) {
    throw new DOMException("Request aborted.", "AbortError");
  }

  if (isNativeCapacitorRuntime()) {
    const reqPromise = CapacitorHttp.post({
      url: urlString,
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
      }, timeoutMs + 500);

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
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const response = await fetch(urlString, {
      method: "POST",
      headers,
      body: options.body,
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });

    const capped = await readResponseWithCap(response, maxBytes);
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
