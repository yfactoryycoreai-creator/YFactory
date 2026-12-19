import {
  addProviderKey,
  deleteProviderKey,
  fetchProviderDetails,
} from '@/lib/providerCenterApi';
import { syncProviderModels } from '@/lib/providers/modelDiscovery';

export const OPENROUTER_PKCE_PENDING_KEY = 'yfactory_openrouter_pkce_pending';
export const OPENROUTER_AUTH_MODE_KEY = 'yfactory_openrouter_auth_mode';
export const OPENROUTER_OAUTH_CONNECTED_AT_KEY = 'yfactory_openrouter_oauth_connected_at';
export const OPENROUTER_OAUTH_UPDATED_EVENT = 'yfactory:openrouter-oauth-updated';

export const OPENROUTER_AUTH_URL = 'https://openrouter.ai/auth';
export const OPENROUTER_KEY_EXCHANGE_URL = 'https://openrouter.ai/api/v1/auth/keys';
export const OPENROUTER_OAUTH_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const OPENROUTER_OAUTH_KEY_LABEL = 'OpenRouter Account (OAuth)';

const EXCHANGE_TIMEOUT_MS = 15_000;

export type PendingOpenRouterPkce = {
  verifier: string;
  createdAt: number;
  callbackUrl: string;
};

export type OpenRouterOAuthStatus = {
  connected: boolean;
  connectedAt: number | null;
  pending: boolean;
  pendingCreatedAt: number | null;
  callbackUrl: string | null;
};

export type OpenRouterOAuthCompleteResult = {
  ok: boolean;
  syncedModelsCount?: number;
  error?: string;
};

function canUseStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

function notifyOpenRouterOAuthUpdated(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(OPENROUTER_OAUTH_UPDATED_EVENT));
    }
  } catch {
    // Non-browser environment
  }
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Generates a cryptographically secure 48-byte PKCE code verifier (base64url).
 */
export function generateCodeVerifier(): string {
  const bytes = new Uint8Array(48);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/**
 * Derives the SHA-256 (S256) PKCE code challenge from a verifier (base64url).
 */
export async function deriveCodeChallengeS256(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return base64UrlEncode(new Uint8Array(digest));
}

export function clearPendingOpenRouterOAuth(): void {
  if (!canUseStorage()) return;
  try {
    localStorage.removeItem(OPENROUTER_PKCE_PENDING_KEY);
  } catch {
    // Ignore storage errors
  }
  notifyOpenRouterOAuthUpdated();
}

export function readPendingOpenRouterOAuth(): PendingOpenRouterPkce | null {
  if (!canUseStorage()) return null;
  try {
    const raw = localStorage.getItem(OPENROUTER_PKCE_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingOpenRouterPkce> | null;
    if (
      !parsed ||
      typeof parsed.verifier !== 'string' ||
      parsed.verifier.length < 32 ||
      typeof parsed.createdAt !== 'number' ||
      typeof parsed.callbackUrl !== 'string'
    ) {
      localStorage.removeItem(OPENROUTER_PKCE_PENDING_KEY);
      return null;
    }
    if (Date.now() - parsed.createdAt > OPENROUTER_OAUTH_TTL_MS) {
      localStorage.removeItem(OPENROUTER_PKCE_PENDING_KEY);
      return null;
    }
    return {
      verifier: parsed.verifier,
      createdAt: parsed.createdAt,
      callbackUrl: parsed.callbackUrl,
    };
  } catch {
    try {
      localStorage.removeItem(OPENROUTER_PKCE_PENDING_KEY);
    } catch {
      // Ignore storage errors
    }
    return null;
  }
}

export function hasPendingOpenRouterOAuth(): boolean {
  return readPendingOpenRouterOAuth() !== null;
}

export function isOpenRouterOAuthConnected(): boolean {
  if (!canUseStorage()) return false;
  try {
    return localStorage.getItem(OPENROUTER_AUTH_MODE_KEY) === 'oauth_pkce';
  } catch {
    return false;
  }
}

export function getOpenRouterOAuthStatus(): OpenRouterOAuthStatus {
  const pending = readPendingOpenRouterOAuth();
  let connected = false;
  let connectedAt: number | null = null;
  if (canUseStorage()) {
    try {
      connected = localStorage.getItem(OPENROUTER_AUTH_MODE_KEY) === 'oauth_pkce';
      const rawTs = localStorage.getItem(OPENROUTER_OAUTH_CONNECTED_AT_KEY);
      if (rawTs) {
        const parsedTs = Number(rawTs);
        if (Number.isFinite(parsedTs) && parsedTs > 0) {
          connectedAt = parsedTs;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return {
    connected,
    connectedAt,
    pending: pending !== null,
    pendingCreatedAt: pending?.createdAt ?? null,
    callbackUrl: pending?.callbackUrl ?? null,
  };
}

/**
 * Extracts the OAuth authorization code from either a raw code string
 * or a full callback URL containing `?code=...`.
 */
export function extractOpenRouterOAuthCode(codeOrCallbackUrl: string): string | null {
  const trimmed = codeOrCallbackUrl.trim();
  if (!trimmed) return null;

  // Check if input looks like a URL or query string containing code=.
  if (trimmed.includes('://') || trimmed.includes('?') || trimmed.startsWith('code=')) {
    try {
      if (trimmed.includes('://')) {
        const url = new URL(trimmed);
        const queryCode = url.searchParams.get('code')?.trim();
        if (queryCode) return queryCode;
        if (url.hash && url.hash.includes('code=')) {
          const hashQuery = url.hash.slice(url.hash.indexOf('?') + 1 || url.hash.indexOf('code='));
          const hashCode = new URLSearchParams(hashQuery).get('code')?.trim();
          if (hashCode) return hashCode;
        }
        return null;
      }
      const queryPart = trimmed.includes('?')
        ? trimmed.slice(trimmed.indexOf('?') + 1)
        : trimmed;
      const params = new URLSearchParams(queryPart);
      const paramCode = params.get('code')?.trim();
      return paramCode || null;
    } catch {
      return null;
    }
  }

  // Raw authorization code token (reject strings containing whitespace).
  if (/\s/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Starts the official OpenRouter OAuth PKCE (S256) flow.
 * Persists the short-lived verifier (15 min TTL) before navigating or opening.
 */
export async function startOpenRouterOAuthFlow(options?: {
  openMode?: 'same-window' | 'external';
  launch?: boolean;
}): Promise<{ authUrl: string; callbackUrl: string }> {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://localhost';
  const callbackUrl = `${origin}/oauth/openrouter`;

  const verifier = generateCodeVerifier();
  const challenge = await deriveCodeChallengeS256(verifier);

  const authUrl =
    `${OPENROUTER_AUTH_URL}?callback_url=${encodeURIComponent(callbackUrl)}` +
    `&code_challenge=${encodeURIComponent(challenge)}` +
    `&code_challenge_method=S256`;

  if (canUseStorage()) {
    const pending: PendingOpenRouterPkce = {
      verifier,
      createdAt: Date.now(),
      callbackUrl,
    };
    localStorage.setItem(OPENROUTER_PKCE_PENDING_KEY, JSON.stringify(pending));
  }
  notifyOpenRouterOAuthUpdated();

  const shouldLaunch = options?.launch !== false;
  const openMode = options?.openMode ?? 'same-window';

  if (shouldLaunch && typeof window !== 'undefined') {
    if (openMode === 'external') {
      let openedNatively = false;
      try {
        const capMod = await import('@capacitor/core');
        if (capMod?.Capacitor?.isNativePlatform?.()) {
          const browserMod = await import('@capacitor/browser');
          if (browserMod?.Browser?.open) {
            await browserMod.Browser.open({ url: authUrl });
            openedNatively = true;
          }
        }
      } catch {
        // Fall through to standard window.open
      }
      if (!openedNatively) {
        window.open(authUrl, '_blank', 'noopener,noreferrer');
      }
    } else {
      window.location.assign(authUrl);
    }
  }

  return { authUrl, callbackUrl };
}

async function postKeyExchange(payload: {
  code: string;
  code_verifier: string;
  code_challenge_method: 'S256';
}): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  // Prefer CapacitorHttp on native Android APK to bypass WebView CORS restrictions.
  try {
    const capMod = await import('@capacitor/core');
    if (
      capMod?.Capacitor &&
      typeof capMod.Capacitor.isNativePlatform === 'function' &&
      capMod.Capacitor.isNativePlatform() &&
      capMod.CapacitorHttp
    ) {
      const nativeRes = await capMod.CapacitorHttp.request({
        url: OPENROUTER_KEY_EXCHANGE_URL,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        data: payload,
        connectTimeout: EXCHANGE_TIMEOUT_MS,
        readTimeout: EXCHANGE_TIMEOUT_MS,
        responseType: 'text',
      });
      const status = typeof nativeRes.status === 'number' ? nativeRes.status : 0;
      let parsed: unknown = nativeRes.data;
      if (typeof parsed === 'string') {
        try {
          parsed = JSON.parse(parsed);
        } catch {
          parsed = null;
        }
      }
      return {
        ok: status >= 200 && status < 300,
        status,
        data: parsed,
      };
    }
  } catch {
    // Fall through to standard fetch on web.
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EXCHANGE_TIMEOUT_MS);
  try {
    const resp = await fetch(OPENROUTER_KEY_EXCHANGE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await resp.text().catch(() => '');
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    return { ok: resp.ok, status: resp.status, data: parsed };
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      data: null,
      error: isTimeout
        ? 'Connection to OpenRouter timed out. Please try again.'
        : 'Network error while connecting to OpenRouter. Please check your internet connection.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Exchanges the authorization code + stored PKCE verifier for an OpenRouter API key,
 * encrypts it into YFactory's existing vault, and triggers model sync.
 *
 * SECURITY: Never logs code, code_verifier, or the returned API key.
 */
export async function completeOpenRouterOAuth(
  codeOrCallbackUrl: string,
): Promise<OpenRouterOAuthCompleteResult> {
  const code = extractOpenRouterOAuthCode(codeOrCallbackUrl);
  if (!code) {
    return {
      ok: false,
      error: 'No valid authorization code found. Paste the full callback URL or the code parameter.',
    };
  }

  const pending = readPendingOpenRouterOAuth();
  if (!pending) {
    return {
      ok: false,
      error:
        'Your OpenRouter sign-in session expired or was not started on this device. Tap "Connect OpenRouter Account" again.',
    };
  }

  const exchange = await postKeyExchange({
    code,
    code_verifier: pending.verifier,
    code_challenge_method: 'S256',
  });

  if (!exchange.ok) {
    if (exchange.error) {
      return { ok: false, error: exchange.error };
    }
    if (exchange.status === 400 || exchange.status === 401 || exchange.status === 403) {
      clearPendingOpenRouterOAuth();
      return {
        ok: false,
        error:
          'OpenRouter rejected the authorization code (it may have expired or already been used). Please start the connection again.',
      };
    }
    return {
      ok: false,
      error: `OpenRouter returned HTTP ${exchange.status || 'error'} during key exchange. Please try again.`,
    };
  }

  const keyRaw =
    exchange.data && typeof exchange.data === 'object'
      ? (exchange.data as Record<string, unknown>).key
      : undefined;
  const exchangedKey = typeof keyRaw === 'string' ? keyRaw.trim() : '';
  if (!exchangedKey) {
    return {
      ok: false,
      error: 'OpenRouter did not return an API key. Please try connecting again.',
    };
  }

  try {
    await addProviderKey('', 'openrouter', {
      label: OPENROUTER_OAUTH_KEY_LABEL,
      value: exchangedKey,
      makeDefault: true,
    });
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Could not save the OpenRouter key to your encrypted vault. Please unlock your vault and try again.';
    return { ok: false, error: message };
  }

  if (canUseStorage()) {
    try {
      localStorage.setItem(OPENROUTER_AUTH_MODE_KEY, 'oauth_pkce');
      localStorage.setItem(OPENROUTER_OAUTH_CONNECTED_AT_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors
    }
  }

  // Always clear pending PKCE verifier immediately after successful exchange.
  clearPendingOpenRouterOAuth();

  // Trigger Batch 4 model discovery sync (non-fatal if slow or offline).
  let syncedModelsCount: number | undefined;
  try {
    const syncResult = await syncProviderModels({
      providerId: 'openrouter',
      apiKey: exchangedKey,
      forceRefresh: true,
    });
    syncedModelsCount = syncResult.models.length;
  } catch {
    // Model sync failure should never fail the account connection.
  }

  notifyOpenRouterOAuthUpdated();
  return { ok: true, syncedModelsCount };
}

/**
 * Disconnects OpenRouter OAuth cleanly by removing the stored OAuth key
 * via the existing vault helper and clearing OAuth metadata/pending state.
 */
export async function disconnectOpenRouterOAuth(): Promise<void> {
  try {
    const detail = await fetchProviderDetails('', 'openrouter');
    const oauthKeys = detail.keys.filter((k) => k.label === OPENROUTER_OAUTH_KEY_LABEL);
    const targets = oauthKeys.length > 0 ? oauthKeys : detail.keys;
    for (const key of targets) {
      try {
        await deleteProviderKey('', 'openrouter', key.id);
      } catch {
        // Continue clearing metadata even if one key fails to delete
      }
    }
  } catch {
    // Still clear metadata & pending state below
  }

  if (canUseStorage()) {
    try {
      localStorage.removeItem(OPENROUTER_AUTH_MODE_KEY);
      localStorage.removeItem(OPENROUTER_OAUTH_CONNECTED_AT_KEY);
      localStorage.removeItem(OPENROUTER_PKCE_PENDING_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  notifyOpenRouterOAuthUpdated();
}
