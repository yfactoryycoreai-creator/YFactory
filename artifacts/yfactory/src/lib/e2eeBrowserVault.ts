import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import { auth, firestore } from "@/lib/firebase";
import { findCatalogProvider } from "@/lib/browserProviderCatalog";

export type BrowserVaultKeyStatus = "ready" | "failing" | "cooldown";

export type BrowserVaultKeyMetadata = {
  id: string;
  provider: string;
  providerName: string | null;
  label: string;
  maskedValue: string;
  enabled: boolean;
  isDefault: boolean;
  createdAt: number;
  status: BrowserVaultKeyStatus;
  cooldownUntil?: number;
  models: string[];
  customBaseUrl?: string | null;
  cryptoMode: "device_idb" | "passphrase_pbkdf2";
};

export type BrowserDecryptedKey = BrowserVaultKeyMetadata & {
  value: string;
};

export type VaultBackupEntry = {
  provider: string;
  label: string;
  value: string;
  isDefault?: boolean;
  models?: string[];
  customBaseUrl?: string | null;
};

type EncryptedBackupPayload = {
  v: 1;
  alg: "AES-GCM";
  iv: string;
  ciphertext: string;
};

type EncryptedVaultBackupFile = {
  format: "yfactory-e2ee-vault-backup";
  version: 1;
  exportedAt: string;
  salt: string;
  iterations: number;
  payload: EncryptedBackupPayload;
};

type StoredE2eeDoc = DocumentData & {
  provider?: unknown;
  providerName?: unknown;
  label?: unknown;
  iv?: unknown;
  salt?: unknown;
  ciphertext?: unknown;
  maskedValue?: unknown;
  enabled?: unknown;
  isDefault?: unknown;
  models?: unknown;
  customBaseUrl?: unknown;
  failureStatus?: unknown;
  cooldownUntil?: unknown;
  cryptoMode?: unknown;
  createdAt?: unknown;
};

const IDB_NAME = "yfactory_e2ee_keystore_v1";
const IDB_STORE = "keys";
const PBKDF2_ITERATIONS = 250_000;

export const E2EE_VAULT_UPDATED_EVENT = "yfactory:e2ee-vault-updated";

function notifyVaultUpdated(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(E2EE_VAULT_UPDATED_EVENT));
  } catch {
    // ignore event dispatch errors in non-browser runtimes
  }
}

let activePassphrase: string | null = null;

export function setVaultSyncPassphrase(passphrase: string | null): void {
  activePassphrase = passphrase && passphrase.trim() ? passphrase.trim() : null;
}

export function hasVaultSyncPassphrase(): boolean {
  return Boolean(activePassphrase);
}

export function requireSignedInUid(): string {
  const uid = auth?.currentUser?.uid;
  if (!uid) {
    throw new Error("Sign in to access your encrypted Provider Vault.");
  }
  return uid;
}

function vaultCollection(uid: string) {
  if (!firestore) {
    throw new Error("Firebase Firestore is not configured.");
  }
  return collection(firestore, "users", uid, "e2eeVault");
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function maskApiKey(value: string): string {
  const clean = value.trim();
  return clean.length > 4 ? `••••••${clean.slice(-4)}` : "••••";
}

export function isValidBrowserVaultModelId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= 200 &&
    !/\s/.test(value.trim())
  );
}

function sanitizeCustomBaseUrl(raw?: string | null): string | null {
  const clean = (raw ?? "").trim().replace(/\/+$/, "");
  if (!clean) return null;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  return Date.now();
}

function toOptionalMillis(val: unknown): number | undefined {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  return undefined;
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB unavailable."));
  });
}

async function getOrCreateDeviceAesKey(uid: string): Promise<CryptoKey> {
  const db = await openKeyDb();
  const recordKey = `device_aes_${uid}`;
  try {
    const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(recordKey);
      req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
      req.onerror = () => reject(req.error);
    });
    if (existing) return existing;

    const generated = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false, // Non-extractable key stays inside browser WebCrypto storage
      ["encrypt", "decrypt"],
    );

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(generated, recordKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return generated;
  } finally {
    db.close();
  }
}

async function derivePassphraseKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const clean = passphrase.trim();
  if (clean.length < 8) {
    throw new Error("Vault passphrase must be at least 8 characters.");
  }
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(clean),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptSecretForBrowser(
  uid: string,
  plaintext: string,
): Promise<{
  iv: string;
  salt: string | null;
  ciphertext: string;
  cryptoMode: "device_idb" | "passphrase_pbkdf2";
}> {
  const ivBuf = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuf);
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(plaintext.trim());

  if (activePassphrase) {
    const saltBuf = new ArrayBuffer(16);
    const salt = new Uint8Array(saltBuf);
    crypto.getRandomValues(salt);
    const key = await derivePassphraseKey(activePassphrase, salt);
    const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
    return {
      iv: bytesToBase64(iv),
      salt: bytesToBase64(salt),
      ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
      cryptoMode: "passphrase_pbkdf2",
    };
  }

  const deviceKey = await getOrCreateDeviceAesKey(uid);
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, deviceKey, encoded);
  return {
    iv: bytesToBase64(iv),
    salt: null,
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    cryptoMode: "device_idb",
  };
}

async function tryDecryptStoredDoc(
  uid: string,
  data: StoredE2eeDoc,
): Promise<string | null> {
  if (typeof data.iv !== "string" || typeof data.ciphertext !== "string") {
    return null;
  }
  try {
    const iv = base64ToBytes(data.iv);
    const ciphertext = base64ToBytes(data.ciphertext);
    let key: CryptoKey;
    if (data.cryptoMode === "passphrase_pbkdf2") {
      if (!activePassphrase || typeof data.salt !== "string") return null;
      key = await derivePassphraseKey(activePassphrase, base64ToBytes(data.salt));
    } else {
      key = await getOrCreateDeviceAesKey(uid);
    }
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext,
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

async function docToMetadata(
  uid: string,
  id: string,
  data: StoredE2eeDoc,
  now = Date.now(),
): Promise<{ meta: BrowserVaultKeyMetadata; secret: string | null }> {
  const provider = typeof data.provider === "string" ? data.provider.trim().toLowerCase() : "";
  const secret = await tryDecryptStoredDoc(uid, data);
  const cooldownUntil = toOptionalMillis(data.cooldownUntil);
  if (cooldownUntil !== undefined && cooldownUntil <= now && firestore) {
    // Auto-clear expired cooldown timestamps so stale cooldowns never linger in Firestore.
    void updateDoc(doc(vaultCollection(uid), id), { cooldownUntil: null }).catch(
      () => undefined,
    );
  }
  const status: BrowserVaultKeyStatus =
    secret === null || data.failureStatus === "failing"
      ? "failing"
      : cooldownUntil && cooldownUntil > now
        ? "cooldown"
        : "ready";

  const models = Array.isArray(data.models)
    ? [...new Set(data.models.filter(isValidBrowserVaultModelId).map((m) => m.trim()))]
    : [];

  const catalogProvider = findCatalogProvider(provider);
  const meta: BrowserVaultKeyMetadata = {
    id,
    provider,
    providerName:
      typeof data.providerName === "string" && data.providerName.trim()
        ? data.providerName
        : catalogProvider?.name ?? null,
    label: typeof data.label === "string" && data.label.trim() ? data.label : "API Key",
    maskedValue:
      secret === null
        ? "•••• (unlock or re-enter on this device)"
        : typeof data.maskedValue === "string" && data.maskedValue.trim()
          ? data.maskedValue
          : maskApiKey(secret),
    enabled: data.enabled !== false,
    isDefault: data.isDefault === true,
    createdAt: toMillis(data.createdAt),
    status,
    ...(status === "cooldown" && cooldownUntil ? { cooldownUntil } : {}),
    models,
    customBaseUrl: typeof data.customBaseUrl === "string" ? data.customBaseUrl : null,
    cryptoMode:
      data.cryptoMode === "passphrase_pbkdf2" ? "passphrase_pbkdf2" : "device_idb",
  };

  return { meta, secret };
}

export type BrowserVaultKeyWithOptionalSecret = BrowserVaultKeyMetadata & {
  value?: string;
};

/**
 * Reads and decrypts all keys in the signed-in user's E2EE vault directly from
 * Firestore + WebCrypto (no stale in-memory cache), auto-clearing expired cooldowns.
 */
export async function listAllBrowserVaultKeysWithSecrets(): Promise<
  BrowserVaultKeyWithOptionalSecret[]
> {
  const uid = requireSignedInUid();
  const snap = await getDocs(vaultCollection(uid));
  const now = Date.now();
  const resolved = await Promise.all(
    snap.docs.map((d) => docToMetadata(uid, d.id, d.data() as StoredE2eeDoc, now)),
  );
  return resolved
    .map(({ meta, secret }) => ({
      ...meta,
      ...(secret && secret.trim() ? { value: secret.trim() } : {}),
    }))
    .sort((a, b) => {
      if (a.provider !== b.provider) return a.provider.localeCompare(b.provider);
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
}

export async function listBrowserVaultKeys(): Promise<BrowserVaultKeyMetadata[]> {
  const uid = requireSignedInUid();
  const snap = await getDocs(vaultCollection(uid));
  const now = Date.now();
  const resolved = await Promise.all(
    snap.docs.map((d) => docToMetadata(uid, d.id, d.data() as StoredE2eeDoc, now)),
  );
  return resolved
    .map((r) => r.meta)
    .sort((a, b) => {
      if (a.provider !== b.provider) return a.provider.localeCompare(b.provider);
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
}

export async function listBrowserProviderKeys(
  providerId: string,
): Promise<BrowserVaultKeyMetadata[]> {
  const uid = requireSignedInUid();
  const normalized = providerId.trim().toLowerCase();
  const snap = await getDocs(
    query(vaultCollection(uid), where("provider", "==", normalized)),
  );
  const now = Date.now();
  const resolved = await Promise.all(
    snap.docs.map((d) => docToMetadata(uid, d.id, d.data() as StoredE2eeDoc, now)),
  );
  return resolved
    .map((r) => r.meta)
    .sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
}

export async function listDecryptedBrowserProviderKeys(
  providerIds: ReadonlyArray<string>,
  options: { preferredKeyId?: string; includeCooldown?: boolean } = {},
): Promise<BrowserDecryptedKey[]> {
  const uid = requireSignedInUid();
  const normalizedSet = new Set(providerIds.map((p) => p.trim().toLowerCase()));
  const snap = await getDocs(vaultCollection(uid));
  const now = Date.now();
  const entries: BrowserDecryptedKey[] = [];

  for (const d of snap.docs) {
    const raw = d.data() as StoredE2eeDoc;
    const prov = typeof raw.provider === "string" ? raw.provider.trim().toLowerCase() : "";
    if (!normalizedSet.has(prov)) continue;
    const { meta, secret } = await docToMetadata(uid, d.id, raw, now);
    if (!meta.enabled || !secret || !secret.trim()) continue;
    if (meta.status === "failing") continue;
    if (meta.status === "cooldown" && !options.includeCooldown) continue;
    entries.push({ ...meta, value: secret.trim() });
  }

  return entries.sort((a, b) => {
    if (options.preferredKeyId) {
      if (a.id === options.preferredKeyId && b.id !== options.preferredKeyId) return -1;
      if (b.id === options.preferredKeyId && a.id !== options.preferredKeyId) return 1;
    }
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    if (a.status !== b.status) return a.status === "ready" ? -1 : 1;
    return a.createdAt - b.createdAt;
  });
}

export async function getDecryptedBrowserKeyById(
  keyId: string,
): Promise<BrowserDecryptedKey | null> {
  const uid = requireSignedInUid();
  const snap = await getDoc(doc(vaultCollection(uid), keyId));
  if (!snap.exists()) return null;
  const { meta, secret } = await docToMetadata(
    uid,
    snap.id,
    snap.data() as StoredE2eeDoc,
  );
  if (!secret) return null;
  return { ...meta, value: secret };
}

export async function getDefaultBrowserKeySecret(
  providerId: string,
  preferredKeyId?: string,
): Promise<{ id: string; value: string; customBaseUrl: string | null } | null> {
  const decrypted = await listDecryptedBrowserProviderKeys([providerId], {
    preferredKeyId,
    includeCooldown: true,
  });
  const chosen = decrypted[0];
  if (!chosen) return null;
  return {
    id: chosen.id,
    value: chosen.value,
    customBaseUrl: chosen.customBaseUrl ?? null,
  };
}

export async function addBrowserVaultKey(
  providerId: string,
  input: {
    label?: string;
    value: string;
    makeDefault?: boolean;
    models?: string[];
    customBaseUrl?: string | null;
  },
): Promise<BrowserVaultKeyMetadata> {
  const uid = requireSignedInUid();
  if (!firestore) throw new Error("Firebase Firestore is not configured.");
  const normalized = providerId.trim().toLowerCase();
  const cleanVal = input.value.trim();
  if (!cleanVal) throw new Error("Enter a valid API key value.");

  const existingSnap = await getDocs(
    query(vaultCollection(uid), where("provider", "==", normalized)),
  );
  const existingCount = existingSnap.size;
  const shouldBeDefault = input.makeDefault === true || existingCount === 0;
  const catalogProvider = findCatalogProvider(normalized);
  const cleanLabel =
    input.label?.trim().slice(0, 80) ||
    `${catalogProvider?.name ?? normalized} Key ${existingCount + 1}`;
  const cleanModels = Array.isArray(input.models)
    ? [...new Set(input.models.filter(isValidBrowserVaultModelId).map((m) => m.trim()))]
    : [];

  const encrypted = await encryptSecretForBrowser(uid, cleanVal);
  const col = vaultCollection(uid);
  const keyRef = doc(col);
  const now = Date.now();

  const batch = writeBatch(firestore);
  if (shouldBeDefault) {
    for (const d of existingSnap.docs) {
      if ((d.data() as StoredE2eeDoc).isDefault === true) {
        batch.update(d.ref, { isDefault: false });
      }
    }
  }

  const newDoc: Record<string, unknown> = {
    provider: normalized,
    providerName: catalogProvider?.name ?? null,
    label: cleanLabel,
    iv: encrypted.iv,
    salt: encrypted.salt,
    ciphertext: encrypted.ciphertext,
    cryptoMode: encrypted.cryptoMode,
    maskedValue: maskApiKey(cleanVal),
    enabled: true,
    isDefault: shouldBeDefault,
    models: cleanModels,
    customBaseUrl: sanitizeCustomBaseUrl(input.customBaseUrl),
    failureStatus: null,
    cooldownUntil: null,
    createdAt: now,
    updatedAt: serverTimestamp(),
  };

  batch.set(keyRef, newDoc);
  await batch.commit();
  notifyVaultUpdated();

  return {
    id: keyRef.id,
    provider: normalized,
    providerName: catalogProvider?.name ?? null,
    label: cleanLabel,
    maskedValue: maskApiKey(cleanVal),
    enabled: true,
    isDefault: shouldBeDefault,
    createdAt: now,
    status: "ready",
    models: cleanModels,
    customBaseUrl: sanitizeCustomBaseUrl(input.customBaseUrl),
    cryptoMode: encrypted.cryptoMode,
  };
}

export async function updateBrowserVaultKey(
  providerId: string,
  keyId: string,
  input: {
    label?: string;
    value?: string;
    isDefault?: boolean;
    customBaseUrl?: string | null;
    provider?: string;
  },
): Promise<BrowserVaultKeyMetadata | null> {
  const uid = requireSignedInUid();
  if (!firestore) throw new Error("Firebase Firestore is not configured.");
  const col = vaultCollection(uid);
  const keyRef = doc(col, keyId);
  const snap = await getDoc(keyRef);
  if (!snap.exists()) return null;

  const targetProvider = (input.provider ?? providerId).trim().toLowerCase();
  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (input.provider) {
    const catalogProvider = findCatalogProvider(targetProvider);
    updates.provider = targetProvider;
    updates.providerName = catalogProvider?.name ?? null;
  }
  if (typeof input.label === "string" && input.label.trim()) {
    updates.label = input.label.trim().slice(0, 80);
  }
  if (input.customBaseUrl !== undefined) {
    updates.customBaseUrl = sanitizeCustomBaseUrl(input.customBaseUrl);
  }
  if (typeof input.value === "string" && input.value.trim()) {
    const cleanVal = input.value.trim();
    const encrypted = await encryptSecretForBrowser(uid, cleanVal);
    updates.iv = encrypted.iv;
    updates.salt = encrypted.salt;
    updates.ciphertext = encrypted.ciphertext;
    updates.cryptoMode = encrypted.cryptoMode;
    updates.maskedValue = maskApiKey(cleanVal);
    updates.enabled = true;
    updates.failureStatus = null;
    updates.cooldownUntil = null;
  }

  if (input.isDefault === true) {
    const prevSnap = await getDocs(
      query(col, where("provider", "==", targetProvider)),
    );
    const batch = writeBatch(firestore);
    for (const d of prevSnap.docs) {
      if (d.id !== keyId && (d.data() as StoredE2eeDoc).isDefault === true) {
        batch.update(d.ref, { isDefault: false });
      }
    }
    batch.update(keyRef, { ...updates, isDefault: true });
    await batch.commit();
  } else {
    await updateDoc(keyRef, updates);
  }

  notifyVaultUpdated();
  const refreshed = await getDoc(keyRef);
  if (!refreshed.exists()) return null;
  const { meta } = await docToMetadata(
    uid,
    refreshed.id,
    refreshed.data() as StoredE2eeDoc,
  );
  return meta;
}

export async function setDefaultBrowserVaultKey(
  providerId: string,
  keyId: string,
): Promise<BrowserVaultKeyMetadata | null> {
  return updateBrowserVaultKey(providerId, keyId, { isDefault: true });
}

export async function deleteBrowserVaultKey(
  providerId: string,
  keyId: string,
): Promise<boolean> {
  const uid = requireSignedInUid();
  const col = vaultCollection(uid);
  const keyRef = doc(col, keyId);
  const snap = await getDoc(keyRef);
  if (!snap.exists()) return false;
  const wasDefault = (snap.data() as StoredE2eeDoc).isDefault === true;
  await deleteDoc(keyRef);

  if (wasDefault) {
    const normalized = providerId.trim().toLowerCase();
    const remaining = await getDocs(
      query(col, where("provider", "==", normalized)),
    );
    const first = remaining.docs[0];
    if (first) {
      await updateDoc(first.ref, { isDefault: true });
    }
  }
  notifyVaultUpdated();
  return true;
}

export async function addBrowserVaultKeyModel(
  keyId: string,
  modelId: string,
): Promise<BrowserVaultKeyMetadata | null> {
  const uid = requireSignedInUid();
  const cleanModel = modelId.trim();
  if (!isValidBrowserVaultModelId(cleanModel)) return null;
  const keyRef = doc(vaultCollection(uid), keyId);
  const snap = await getDoc(keyRef);
  if (!snap.exists()) return null;
  const data = snap.data() as StoredE2eeDoc;
  const existing = Array.isArray(data.models)
    ? data.models.filter(isValidBrowserVaultModelId).map((m) => m.trim())
    : [];
  const nextModels = [...new Set([...existing, cleanModel])].slice(0, 100);
  await updateDoc(keyRef, { models: nextModels, updatedAt: serverTimestamp() });
  notifyVaultUpdated();
  const refreshed = await getDoc(keyRef);
  if (!refreshed.exists()) return null;
  return (await docToMetadata(uid, refreshed.id, refreshed.data() as StoredE2eeDoc)).meta;
}

export async function removeBrowserVaultKeyModel(
  keyId: string,
  modelId: string,
): Promise<BrowserVaultKeyMetadata | null> {
  const uid = requireSignedInUid();
  const cleanModel = modelId.trim();
  const keyRef = doc(vaultCollection(uid), keyId);
  const snap = await getDoc(keyRef);
  if (!snap.exists()) return null;
  const data = snap.data() as StoredE2eeDoc;
  const existing = Array.isArray(data.models)
    ? data.models.filter(isValidBrowserVaultModelId).map((m) => m.trim())
    : [];
  const nextModels = existing.filter((m) => m !== cleanModel);
  await updateDoc(keyRef, { models: nextModels, updatedAt: serverTimestamp() });
  notifyVaultUpdated();
  const refreshed = await getDoc(keyRef);
  if (!refreshed.exists()) return null;
  return (await docToMetadata(uid, refreshed.id, refreshed.data() as StoredE2eeDoc)).meta;
}

export async function recordBrowserKeyFailure(
  keyId: string,
  status: number | null,
): Promise<void> {
  const uid = requireSignedInUid();
  const keyRef = doc(vaultCollection(uid), keyId);
  if (status === 401 || status === 403) {
    await updateDoc(keyRef, { failureStatus: "failing", cooldownUntil: null }).catch(
      () => undefined,
    );
    return;
  }
  if (status === 429) {
    await updateDoc(keyRef, { cooldownUntil: Date.now() + 60_000 }).catch(
      () => undefined,
    );
    return;
  }
  if (status === null || status >= 500) {
    await updateDoc(keyRef, { cooldownUntil: Date.now() + 30_000 }).catch(
      () => undefined,
    );
  }
}

export async function clearBrowserKeyFailure(keyId: string): Promise<void> {
  const uid = requireSignedInUid();
  const keyRef = doc(vaultCollection(uid), keyId);
  await updateDoc(keyRef, { failureStatus: null, cooldownUntil: null }).catch(
    () => undefined,
  );
}

export async function exportEncryptedVaultBackup(
  passphrase: string,
): Promise<string> {
  const uid = requireSignedInUid();
  const snap = await getDocs(vaultCollection(uid));
  const entries: VaultBackupEntry[] = [];
  for (const d of snap.docs) {
    const { meta, secret } = await docToMetadata(uid, d.id, d.data() as StoredE2eeDoc);
    if (!secret) continue;
    entries.push({
      provider: meta.provider,
      label: meta.label,
      value: secret,
      isDefault: meta.isDefault,
      models: meta.models,
      customBaseUrl: meta.customBaseUrl ?? null,
    });
  }

  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  crypto.getRandomValues(salt);
  const ivBuf = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuf);
  crypto.getRandomValues(iv);

  const key = await derivePassphraseKey(passphrase, salt, PBKDF2_ITERATIONS);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(entries)),
  );

  const file: EncryptedVaultBackupFile = {
    format: "yfactory-e2ee-vault-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    salt: bytesToBase64(salt),
    iterations: PBKDF2_ITERATIONS,
    payload: {
      v: 1,
      alg: "AES-GCM",
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    },
  };
  return JSON.stringify(file, null, 2);
}

export async function importEncryptedVaultBackup(
  passphrase: string,
  jsonText: string,
): Promise<{ imported: number }> {
  const parsed = JSON.parse(jsonText) as Partial<EncryptedVaultBackupFile>;
  if (
    parsed.format !== "yfactory-e2ee-vault-backup" ||
    parsed.version !== 1 ||
    typeof parsed.salt !== "string" ||
    !parsed.payload
  ) {
    throw new Error("Invalid YFactory encrypted vault backup file.");
  }

  const key = await derivePassphraseKey(
    passphrase,
    base64ToBytes(parsed.salt),
    typeof parsed.iterations === "number" ? parsed.iterations : PBKDF2_ITERATIONS,
  );
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(parsed.payload.iv) },
    key,
    base64ToBytes(parsed.payload.ciphertext),
  );
  const entries = JSON.parse(new TextDecoder().decode(plainBuf));
  if (!Array.isArray(entries)) {
    throw new Error("Decrypted backup does not contain a valid key list.");
  }

  let imported = 0;
  for (const item of entries as VaultBackupEntry[]) {
    if (!item?.provider || !item?.value) continue;
    await addBrowserVaultKey(item.provider, {
      label: item.label,
      value: item.value,
      makeDefault: item.isDefault,
      models: Array.isArray(item.models) ? item.models : [],
      customBaseUrl: item.customBaseUrl ?? null,
    });
    imported += 1;
  }
  return { imported };
}