import {
  addBrowserVaultKey,
  deleteBrowserVaultKey,
  getDefaultBrowserKeySecret,
  listBrowserProviderKeys,
  updateBrowserVaultKey,
} from "@/lib/e2eeBrowserVault";

export type YSearchComposerMode = "off" | "web" | "deep";
export type YSearchDefaultMode = "auto" | "web" | "deep";
export type YSearchFreeSourceId = "duckduckgo" | "wikipedia" | "github" | "arxiv";
export type YSearchByokSourceId = "tavily" | "brave" | "serper" | "exa";

export type YSearchPreferences = {
  enabled: boolean;
  defaultMode: YSearchDefaultMode;
  enabledFreeSources: YSearchFreeSourceId[];
};

const PREFS_STORAGE_KEY = "yfactory_ysearch_prefs_v1";

export const ALL_FREE_SOURCES: ReadonlyArray<YSearchFreeSourceId> = [
  "duckduckgo",
  "wikipedia",
  "github",
  "arxiv",
];

export const ALL_BYOK_SOURCES: ReadonlyArray<YSearchByokSourceId> = [
  "tavily",
  "brave",
  "serper",
  "exa",
];

export const YSEARCH_BYOK_META: Record<
  YSearchByokSourceId,
  { label: string; vaultProviderId: string; docsUrl: string; placeholder: string }
> = {
  tavily: {
    label: "Tavily",
    vaultProviderId: "ysearch-tavily",
    docsUrl: "https://tavily.com",
    placeholder: "tvly-...",
  },
  brave: {
    label: "Brave Search",
    vaultProviderId: "ysearch-brave",
    docsUrl: "https://api.search.brave.com",
    placeholder: "BSA...",
  },
  serper: {
    label: "Serper (Google)",
    vaultProviderId: "ysearch-serper",
    docsUrl: "https://serper.dev",
    placeholder: "serper key...",
  },
  exa: {
    label: "Exa",
    vaultProviderId: "ysearch-exa",
    docsUrl: "https://exa.ai",
    placeholder: "exa key...",
  },
};

export const DEFAULT_YSEARCH_PREFS: YSearchPreferences = {
  enabled: true,
  defaultMode: "auto",
  enabledFreeSources: ["duckduckgo", "wikipedia", "github", "arxiv"],
};

function sanitizePrefs(raw: unknown): YSearchPreferences {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_YSEARCH_PREFS };
  const obj = raw as Record<string, unknown>;
  const enabled = typeof obj.enabled === "boolean" ? obj.enabled : DEFAULT_YSEARCH_PREFS.enabled;
  const defaultMode: YSearchDefaultMode =
    obj.defaultMode === "auto" || obj.defaultMode === "web" || obj.defaultMode === "deep"
      ? obj.defaultMode
      : DEFAULT_YSEARCH_PREFS.defaultMode;
  const validSet = new Set<YSearchFreeSourceId>(ALL_FREE_SOURCES);
  const enabledFreeSources = Array.isArray(obj.enabledFreeSources)
    ? obj.enabledFreeSources.filter(
        (s): s is YSearchFreeSourceId => typeof s === "string" && validSet.has(s as YSearchFreeSourceId),
      )
    : [...DEFAULT_YSEARCH_PREFS.enabledFreeSources];

  return {
    enabled,
    defaultMode,
    enabledFreeSources,
  };
}

export function loadYSearchPreferences(): YSearchPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_YSEARCH_PREFS };
    return sanitizePrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_YSEARCH_PREFS };
  }
}

export function saveYSearchPreferences(next: YSearchPreferences): YSearchPreferences {
  const clean = sanitizePrefs(next);
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors in restricted webviews.
  }
  return clean;
}

export type YSearchByokKeySummary = {
  source: YSearchByokSourceId;
  configured: boolean;
  keyId: string | null;
  maskedValue: string | null;
};

/**
 * Lists masked metadata for configured BYOK search provider keys stored in
 * YFactory's E2EE browser vault. Never returns or logs raw secrets.
 */
export async function listYSearchByokKeySummaries(): Promise<YSearchByokKeySummary[]> {
  const out: YSearchByokKeySummary[] = [];
  for (const source of ALL_BYOK_SOURCES) {
    const meta = YSEARCH_BYOK_META[source];
    try {
      const keys = await listBrowserProviderKeys(meta.vaultProviderId);
      const primary = keys[0];
      out.push({
        source,
        configured: Boolean(primary),
        keyId: primary?.id ?? null,
        maskedValue: primary?.maskedValue ?? null,
      });
    } catch {
      out.push({
        source,
        configured: false,
        keyId: null,
        maskedValue: null,
      });
    }
  }
  return out;
}

/**
 * Saves or updates a BYOK search API key inside YFactory's E2EE browser vault
 * (AES-256-GCM encrypted in Firestore `e2eeVault`). Never writes plaintext keys
 * to localStorage, memories, or logs.
 */
export async function saveYSearchByokKey(
  source: YSearchByokSourceId,
  rawKey: string,
): Promise<{ keyId: string; maskedValue: string }> {
  const clean = rawKey.trim();
  if (!clean) {
    throw new Error("Enter a valid API key.");
  }
  const meta = YSEARCH_BYOK_META[source];
  const existing = await listBrowserProviderKeys(meta.vaultProviderId);
  if (existing[0]) {
    const updated = await updateBrowserVaultKey(
      meta.vaultProviderId,
      existing[0].id,
      {
        value: clean,
        label: `YSearch ${meta.label}`,
        isDefault: true,
      },
    );
    if (!updated) {
      throw new Error("Could not update existing vault key.");
    }
    return { keyId: updated.id, maskedValue: updated.maskedValue };
  }
  const created = await addBrowserVaultKey(meta.vaultProviderId, {
    label: `YSearch ${meta.label}`,
    value: clean,
    makeDefault: true,
  });
  return { keyId: created.id, maskedValue: created.maskedValue };
}

export async function clearYSearchByokKey(source: YSearchByokSourceId): Promise<void> {
  const meta = YSEARCH_BYOK_META[source];
  const existing = await listBrowserProviderKeys(meta.vaultProviderId);
  for (const key of existing) {
    await deleteBrowserVaultKey(meta.vaultProviderId, key.id);
  }
}

/**
 * Loads decrypted BYOK search API keys into memory for the current search call only.
 * Never logs or persists returned values.
 */
export async function getActiveYSearchByokKeys(): Promise<
  Partial<Record<YSearchByokSourceId, string>>
> {
  const map: Partial<Record<YSearchByokSourceId, string>> = {};
  const tasks = ALL_BYOK_SOURCES.map(async (source) => {
    try {
      const secret = await getDefaultBrowserKeySecret(
        YSEARCH_BYOK_META[source].vaultProviderId,
      );
      if (secret?.value) {
        map[source] = secret.value;
      }
    } catch {
      // Unauthenticated or locked vault — free built-in sources still work.
    }
  });
  await Promise.all(tasks);
  return map;
}
