import {
  addBrowserVaultKey,
  deleteBrowserVaultKey,
  getDefaultBrowserKeySecret,
  listBrowserProviderKeys,
  updateBrowserVaultKey,
} from "@/lib/e2eeBrowserVault";

export type McpServerVaultPayload = {
  authToken?: string;
  customHeaderName?: string;
  customHeaderValue?: string;
};

export type SavedMcpVaultMeta = {
  keyId: string;
  maskedValue: string;
};

function vaultProviderIdForServer(serverId: string): string {
  const safeId = serverId
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `mcp-${safeId || "server"}`;
}

function encodeMcpSecretPayload(payload: McpServerVaultPayload): string {
  const clean: McpServerVaultPayload = {};
  if (payload.authToken?.trim()) clean.authToken = payload.authToken.trim();
  if (payload.customHeaderName?.trim() && payload.customHeaderValue?.trim()) {
    clean.customHeaderName = payload.customHeaderName.trim();
    clean.customHeaderValue = payload.customHeaderValue.trim();
  }
  return JSON.stringify(clean);
}

function decodeMcpSecretPayload(raw: string): McpServerVaultPayload {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      return {
        authToken: typeof parsed.authToken === "string" ? parsed.authToken.trim() : undefined,
        customHeaderName:
          typeof parsed.customHeaderName === "string"
            ? parsed.customHeaderName.trim()
            : undefined,
        customHeaderValue:
          typeof parsed.customHeaderValue === "string"
            ? parsed.customHeaderValue.trim()
            : undefined,
      };
    } catch {
      return {};
    }
  }
  return { authToken: trimmed };
}

function hasAnySecret(payload: McpServerVaultPayload): boolean {
  return Boolean(
    payload.authToken?.trim() ||
      (payload.customHeaderName?.trim() && payload.customHeaderValue?.trim()),
  );
}

/**
 * Encrypts and stores MCP server auth headers/tokens inside YFactory's
 * existing E2EE browser vault. Never logs or stores plaintext secrets in localStorage.
 */
export async function saveMcpServerSecretsToVault(
  serverId: string,
  serverName: string,
  payload: McpServerVaultPayload,
): Promise<SavedMcpVaultMeta | null> {
  if (!hasAnySecret(payload)) {
    await deleteMcpServerSecretsFromVault(serverId);
    return null;
  }
  const providerId = vaultProviderIdForServer(serverId);
  const encoded = encodeMcpSecretPayload(payload);
  const existing = await listBrowserProviderKeys(providerId);
  if (existing[0]) {
    const updated = await updateBrowserVaultKey(providerId, existing[0].id, {
      value: encoded,
      label: `MCP · ${serverName}`.slice(0, 60),
      isDefault: true,
    });
    if (!updated) {
      throw new Error("Could not update encrypted MCP credentials.");
    }
    return { keyId: updated.id, maskedValue: updated.maskedValue };
  }
  const created = await addBrowserVaultKey(providerId, {
    label: `MCP · ${serverName}`.slice(0, 60),
    value: encoded,
    makeDefault: true,
  });
  return { keyId: created.id, maskedValue: created.maskedValue };
}

/**
 * Loads decrypted MCP auth headers into memory for the active request only.
 * Never logs or persists returned plaintext values.
 */
export async function resolveMcpServerSecrets(
  serverId: string,
  fallback?: {
    authToken?: string;
    customHeaderName?: string;
    customHeaderValue?: string;
  },
): Promise<{ authToken?: string; customHeaders?: Record<string, string> }> {
  let payload: McpServerVaultPayload = {};
  try {
    const secret = await getDefaultBrowserKeySecret(vaultProviderIdForServer(serverId));
    if (secret?.value) {
      payload = decodeMcpSecretPayload(secret.value);
    }
  } catch {
    // Vault locked or unavailable — fall back only to any already-present in-memory fields.
  }

  const authToken = payload.authToken || fallback?.authToken?.trim() || undefined;
  const hName = payload.customHeaderName || fallback?.customHeaderName?.trim() || "";
  const hVal = payload.customHeaderValue || fallback?.customHeaderValue?.trim() || "";
  const customHeaders = hName && hVal ? { [hName]: hVal } : undefined;
  return { authToken, customHeaders };
}

/**
 * Deletes encrypted MCP server credentials from the E2EE browser vault.
 */
export async function deleteMcpServerSecretsFromVault(serverId: string): Promise<void> {
  try {
    const providerId = vaultProviderIdForServer(serverId);
    const existing = await listBrowserProviderKeys(providerId);
    for (const key of existing) {
      await deleteBrowserVaultKey(providerId, key.id);
    }
  } catch {
    // Non-fatal if vault is unavailable or already cleared.
  }
}
