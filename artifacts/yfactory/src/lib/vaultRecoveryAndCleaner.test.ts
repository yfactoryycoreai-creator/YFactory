import assert from "node:assert/strict";
import test from "node:test";
import {
  CROCKFORD_ALPHABET,
  RECOVERY_KEY_BYTE_LENGTH,
  RECOVERY_KEY_CHAR_LENGTH,
  base64ToBytes,
  createVaultV2Metadata,
  decryptWithVaultKey,
  deriveVaultV2Key,
  encodeRecoveryKey,
  encryptWithVaultKey,
  generateRecoveryKey,
  generateVaultSalt,
  maskRecoveryKey,
  normalizeRecoveryKey,
  verifyVaultV2Canary,
  type VaultV2CanaryMetadata,
} from "./vaultRecoveryCrypto.ts";
import {
  ensureVaultV2Initialized,
  inspectVaultStatus,
  resetVaultV2,
  rotateVaultV2RecoveryKey,
  unlockVaultV2WithRecoveryKey,
  type LocalVaultKeyStore,
  type LocalVaultRecord,
  type RemoteVaultStore,
  type StoredKeyDocMinimal,
} from "./vaultV2Engine.ts";
import {
  IMAGE_STUDIO_IDB_NAME,
  IMAGE_STUDIO_IDB_STORE,
  LEGACY_IMAGE_HISTORY_LS_KEY,
  PROTECTED_IDB_DATABASES,
  assertUnprotectedDatabase,
  clearImageStudioHistory,
  clearTemporaryMediaCache,
  getBrowserStorageSummary,
  type StorageCleanerAdapter,
} from "./storageCleaner.ts";

/* -------------------------------------------------------------------------- */
/* In-memory test doubles for LocalVaultKeyStore and RemoteVaultStore         */
/* -------------------------------------------------------------------------- */

function createInMemoryLocalStore() {
  const v2Map = new Map<string, LocalVaultRecord>();
  const legacyMap = new Map<string, CryptoKey>();

  const store: LocalVaultKeyStore & {
    wipeAllBrowserStorage(): void;
    seedLegacyDeviceKey(uid: string, key: CryptoKey): void;
  } = {
    async getV2Record(uid) {
      return v2Map.get(uid) ?? null;
    },
    async setV2Record(uid, record) {
      v2Map.set(uid, record);
    },
    async deleteV2Record(uid) {
      v2Map.delete(uid);
    },
    async getLegacyDeviceKey(uid) {
      return legacyMap.get(uid) ?? null;
    },
    async deleteLegacyDeviceKey(uid) {
      legacyMap.delete(uid);
    },
    wipeAllBrowserStorage() {
      v2Map.clear();
      legacyMap.clear();
    },
    seedLegacyDeviceKey(uid, key) {
      legacyMap.set(uid, key);
    },
  };

  return store;
}

function createInMemoryRemoteStore() {
  const metaMap = new Map<string, VaultV2CanaryMetadata>();
  const docsMap = new Map<string, Map<string, StoredKeyDocMinimal>>();

  const getUserDocs = (uid: string) => {
    let col = docsMap.get(uid);
    if (!col) {
      col = new Map<string, StoredKeyDocMinimal>();
      docsMap.set(uid, col);
    }
    return col;
  };

  const store: RemoteVaultStore & {
    putKeyDoc(uid: string, doc: StoredKeyDocMinimal): void;
    getKeyDoc(uid: string, id: string): StoredKeyDocMinimal | undefined;
  } = {
    async getVaultMeta(uid) {
      return metaMap.get(uid) ?? null;
    },
    async setVaultMeta(uid, meta) {
      metaMap.set(uid, meta);
    },
    async listRawKeyDocs(uid) {
      return [...getUserDocs(uid).values()];
    },
    async updateKeyDocCiphertext(uid, keyId, payload) {
      const col = getUserDocs(uid);
      const existing = col.get(keyId);
      if (!existing) return;
      col.set(keyId, {
        ...existing,
        iv: payload.iv,
        salt: payload.salt,
        ciphertext: payload.ciphertext,
        cryptoMode: payload.cryptoMode,
        vaultVersion: payload.vaultVersion,
      });
    },
    async deleteAllKeyDocs(uid) {
      const col = getUserDocs(uid);
      const count = col.size;
      col.clear();
      return count;
    },
    putKeyDoc(uid, doc) {
      getUserDocs(uid).set(doc.id, doc);
    },
    getKeyDoc(uid, id) {
      return getUserDocs(uid).get(id);
    },
  };

  return store;
}

/* -------------------------------------------------------------------------- */
/* Test 1: Recovery Key Generation, Crockford Base32 & Paste Normalization    */
/* -------------------------------------------------------------------------- */

test("1. Recovery Key generation, Crockford Base32 encoding, paste normalization, and invalid-format rejection", () => {
  const generated = generateRecoveryKey();
  assert.equal(generated.bytes.byteLength, RECOVERY_KEY_BYTE_LENGTH);
  assert.equal(generated.rawChars.length, RECOVERY_KEY_CHAR_LENGTH);
  assert.ok(generated.formatted.startsWith("YF-"));

  // Must strictly use Crockford Base32 alphabet (no O, I, L, U)
  for (const ch of generated.rawChars) {
    assert.ok(CROCKFORD_ALPHABET.includes(ch), `Unexpected char ${ch}`);
    assert.ok(!"OILU".includes(ch), `Ambiguous char ${ch} must not appear`);
  }

  // Round-trip encode/decode exact byte equality
  const reencoded = encodeRecoveryKey(generated.bytes);
  assert.equal(reencoded, generated.formatted);

  // Paste normalization: lowercase, extra spaces, newlines, missing hyphens, missing prefix
  const messyPaste = `  \n ${generated.formatted.toLowerCase().replace(/-/g, "  ")} \t\n`;
  const normalized1 = normalizeRecoveryKey(messyPaste);
  assert.ok(normalized1);
  assert.equal(normalized1.formatted, generated.formatted);
  assert.deepEqual([...normalized1.bytes], [...generated.bytes]);

  // Without YF- prefix
  const withoutPrefix = generated.rawChars.toLowerCase();
  const normalized2 = normalizeRecoveryKey(withoutPrefix);
  assert.ok(normalized2);
  assert.equal(normalized2.formatted, generated.formatted);

  // Masking hides key body while keeping prefix and tail
  const masked = maskRecoveryKey(generated.formatted);
  assert.ok(masked.startsWith("YF-••••"));
  assert.ok(masked.endsWith(generated.rawChars.slice(-4)));
  assert.ok(!masked.includes(generated.rawChars.slice(0, 8)));

  // Invalid format rejections
  assert.equal(normalizeRecoveryKey(""), null);
  assert.equal(normalizeRecoveryKey("YF-1234-5678"), null);
  assert.equal(
    normalizeRecoveryKey(`YF-${"O".repeat(RECOVERY_KEY_CHAR_LENGTH)}`),
    null,
  );
  assert.equal(
    normalizeRecoveryKey(`YF-${"I".repeat(RECOVERY_KEY_CHAR_LENGTH)}`),
    null,
  );
  assert.equal(
    normalizeRecoveryKey(`YF-${"L".repeat(RECOVERY_KEY_CHAR_LENGTH)}`),
    null,
  );
  assert.equal(
    normalizeRecoveryKey(`YF-${"U".repeat(RECOVERY_KEY_CHAR_LENGTH)}`),
    null,
  );
  // Non-canonical trailing 4 padding bits (last char 'Z' = 31 has low 4 bits 1111 != 0)
  assert.equal(
    normalizeRecoveryKey(`YF-${"0".repeat(RECOVERY_KEY_CHAR_LENGTH - 1)}Z`),
    null,
  );
});

/* -------------------------------------------------------------------------- */
/* Test 2: HKDF-SHA256 + AES-GCM v2 Round-Trip & Canary Verification          */
/* -------------------------------------------------------------------------- */

test("2. HKDF-SHA256 + AES-GCM v2 encrypt/decrypt round-trip and canary verification", async () => {
  const validKey = generateRecoveryKey();
  const wrongKey = generateRecoveryKey();
  const salt = generateVaultSalt();

  const aesKey = await deriveVaultV2Key(validKey.bytes, salt);
  const wrongAesKey = await deriveVaultV2Key(wrongKey.bytes, salt);

  const meta = await createVaultV2Metadata(aesKey, salt);
  assert.equal(meta.vaultVersion, 2);

  // Canary verification passes for valid key and rejects wrong key cleanly
  assert.equal(await verifyVaultV2Canary(aesKey, meta), true);
  assert.equal(await verifyVaultV2Canary(wrongAesKey, meta), false);

  // Encrypt/decrypt round-trip for provider API key
  const secretApiKey = "sk-live-test-provider-key-987654321";
  const enc = await encryptWithVaultKey(aesKey, secretApiKey);
  assert.notEqual(enc.ciphertext, secretApiKey);

  // Re-derive key from normalized pasted Recovery Key + stored Firestore salt
  const reparsed = normalizeRecoveryKey(validKey.formatted.toLowerCase());
  assert.ok(reparsed);
  const rederivedKey = await deriveVaultV2Key(reparsed.bytes, base64ToBytes(meta.salt));
  const decrypted = await decryptWithVaultKey(rederivedKey, enc.iv, enc.ciphertext);
  assert.equal(decrypted, secretApiKey);

  // Wrong key returns null cleanly (no uncaught exception)
  const wrongDecrypted = await decryptWithVaultKey(wrongAesKey, enc.iv, enc.ciphertext);
  assert.equal(wrongDecrypted, null);
});

/* -------------------------------------------------------------------------- */
/* Test 3: Browser Storage Wipe -> Vault Locked -> Restore via Recovery Key   */
/* -------------------------------------------------------------------------- */

test("3. Simulated browser storage wipe sets vaultState='locked' and Recovery Key restores all provider keys", async () => {
  const uid = "user-wipe-test-1";
  const local = createInMemoryLocalStore();
  const remote = createInMemoryRemoteStore();

  // 1. New account auto-initializes v2 vault + Recovery Key
  const init = await ensureVaultV2Initialized(uid, local, remote);
  assert.equal(init.newlyCreated, true);
  assert.equal(init.state, "unlocked");
  assert.ok(init.recoveryKey);
  const savedRecoveryKey = init.recoveryKey;

  // 2. Encrypt two provider API keys into Firestore
  const localRec = await local.getV2Record(uid);
  assert.ok(localRec);
  const encGemini = await encryptWithVaultKey(localRec.aesKey, "AIzaSy-GEMINI-KEY-1");
  const encOpenRouter = await encryptWithVaultKey(localRec.aesKey, "sk-or-v1-OPENROUTER-KEY-2");

  remote.putKeyDoc(uid, {
    id: "key-gemini",
    iv: encGemini.iv,
    salt: null,
    ciphertext: encGemini.ciphertext,
    cryptoMode: "recovery_v2",
    vaultVersion: 2,
  });
  remote.putKeyDoc(uid, {
    id: "key-openrouter",
    iv: encOpenRouter.iv,
    salt: null,
    ciphertext: encOpenRouter.ciphertext,
    cryptoMode: "recovery_v2",
    vaultVersion: 2,
  });

  // 3. Simulate clearing browser data (Android Chrome "Clear site data")
  local.wipeAllBrowserStorage();

  const lockedStatus = await inspectVaultStatus(uid, local, remote);
  assert.equal(lockedStatus.state, "locked");
  assert.equal(lockedStatus.vaultVersion, 2);
  assert.equal(lockedStatus.isLegacyLocked, false);
  assert.equal(lockedStatus.lockedKeyCount, 2);

  // Re-running ensureVaultV2Initialized must NOT overwrite the locked vault
  const initWhileLocked = await ensureVaultV2Initialized(uid, local, remote);
  assert.equal(initWhileLocked.state, "locked");
  assert.equal(initWhileLocked.newlyCreated, false);

  // 4. Wrong Recovery Key rejects cleanly
  const wrongAttempt = await unlockVaultV2WithRecoveryKey(
    uid,
    generateRecoveryKey().formatted,
    local,
    remote,
  );
  assert.equal(wrongAttempt.ok, false);
  if (!wrongAttempt.ok) assert.equal(wrongAttempt.code, "wrong_recovery_key");

  // 5. Correct Recovery Key unlocks vault and restores all provider keys
  const unlockRes = await unlockVaultV2WithRecoveryKey(
    uid,
    savedRecoveryKey.toLowerCase().replace(/-/g, " "),
    local,
    remote,
  );
  assert.equal(unlockRes.ok, true);

  const unlockedStatus = await inspectVaultStatus(uid, local, remote);
  assert.equal(unlockedStatus.state, "unlocked");
  assert.equal(unlockedStatus.lockedKeyCount, 0);

  const restoredRec = await local.getV2Record(uid);
  assert.ok(restoredRec);
  const restoredGemini = await decryptWithVaultKey(
    restoredRec.aesKey,
    encGemini.iv,
    encGemini.ciphertext,
  );
  const restoredOpenRouter = await decryptWithVaultKey(
    restoredRec.aesKey,
    encOpenRouter.iv,
    encOpenRouter.ciphertext,
  );
  assert.equal(restoredGemini, "AIzaSy-GEMINI-KEY-1");
  assert.equal(restoredOpenRouter, "sk-or-v1-OPENROUTER-KEY-2");

  // 6. Rotate Recovery Key re-encrypts both keys cleanly under new key
  const rotateRes = await rotateVaultV2RecoveryKey(uid, local, remote);
  assert.equal(rotateRes.reencryptedCount, 2);
  assert.notEqual(rotateRes.recoveryKey, savedRecoveryKey);

  // Wipe again and verify old key fails while new rotated key unlocks both keys
  local.wipeAllBrowserStorage();
  const oldKeyRes = await unlockVaultV2WithRecoveryKey(uid, savedRecoveryKey, local, remote);
  assert.equal(oldKeyRes.ok, false);
  const newKeyRes = await unlockVaultV2WithRecoveryKey(uid, rotateRes.recoveryKey, local, remote);
  assert.equal(newKeyRes.ok, true);

  const rotatedRec = await local.getV2Record(uid);
  assert.ok(rotatedRec);
  const doc1 = remote.getKeyDoc(uid, "key-gemini");
  assert.ok(doc1 && typeof doc1.iv === "string" && typeof doc1.ciphertext === "string");
  assert.equal(
    await decryptWithVaultKey(rotatedRec.aesKey, doc1.iv, doc1.ciphertext),
    "AIzaSy-GEMINI-KEY-1",
  );
});

/* -------------------------------------------------------------------------- */
/* Test 4: Reset Vault Clears Unreadable Legacy v1 & Creates New v2 Vault     */
/* -------------------------------------------------------------------------- */

test("4. Reset Vault clears unreadable legacy v1 records and initializes a new v2 vault + Recovery Key", async () => {
  const uid = "user-legacy-v1-reset";
  const local = createInMemoryLocalStore();
  const remote = createInMemoryRemoteStore();

  // Seed a legacy v1 device_idb encrypted key whose local browser key was wiped
  const legacyKey = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const legacyEnc = await encryptWithVaultKey(legacyKey, "sk-legacy-v1-secret");
  remote.putKeyDoc(uid, {
    id: "legacy-key-1",
    iv: legacyEnc.iv,
    salt: null,
    ciphertext: legacyEnc.ciphertext,
    cryptoMode: "device_idb",
  });

  // No local legacy key -> detected as legacy locked
  const statusBefore = await inspectVaultStatus(uid, local, remote);
  assert.equal(statusBefore.state, "locked");
  assert.equal(statusBefore.vaultVersion, 1);
  assert.equal(statusBefore.isLegacyLocked, true);
  assert.equal(statusBefore.lockedKeyCount, 1);

  // Attempting to unlock legacy v1 with a Recovery Key returns accurate error code
  const unlockLegacy = await unlockVaultV2WithRecoveryKey(
    uid,
    generateRecoveryKey().formatted,
    local,
    remote,
  );
  assert.equal(unlockLegacy.ok, false);
  if (!unlockLegacy.ok) assert.equal(unlockLegacy.code, "legacy_v1_no_recovery_key");

  // Reset Vault deletes unreadable legacy docs and initializes a fresh v2 vault
  const resetRes = await resetVaultV2(uid, local, remote);
  assert.equal(resetRes.deletedKeyCount, 1);
  assert.ok(normalizeRecoveryKey(resetRes.recoveryKey));

  const statusAfter = await inspectVaultStatus(uid, local, remote);
  assert.equal(statusAfter.state, "unlocked");
  assert.equal(statusAfter.vaultVersion, 2);
  assert.equal(statusAfter.isLegacyLocked, false);
  assert.equal(statusAfter.totalKeyCount, 0);
  assert.equal(statusAfter.hasLocalRecoveryKey, true);
});

/* -------------------------------------------------------------------------- */
/* Test 5: Protected Storage Cleaner Preserves Local E2EE Vault Key           */
/* -------------------------------------------------------------------------- */

test("5. Storage Cleaner removes heavy media caches while strictly preserving the E2EE Vault Key", async () => {
  // Simulated IndexedDB databases including the protected E2EE keystore
  const fakeIdb = new Map<string, Map<string, unknown[]>>([
    [
      "yfactory_e2ee_keystore_v1",
      new Map([["keys", [{ uid: "u1", recoveryKey: "YF-PROTECTED-KEY" }]]]),
    ],
    [
      IMAGE_STUDIO_IDB_NAME,
      new Map([
        [
          IMAGE_STUDIO_IDB_STORE,
          [
            { id: "img1", sizeBytes: 512_000 },
            { id: "img2", sizeBytes: 768_000 },
          ],
        ],
      ]),
    ],
    [
      "yfactory_agent_media_v1",
      new Map([["assets", [{ id: "vid1", sizeBytes: 2_048_000 }]]]),
    ],
    [
      "yfactory_pasted_content_v1",
      new Map([["pastes", [{ id: "p1", content: "x".repeat(4000) }]]]),
    ],
  ]);

  const fakeLocalStorage = new Map<string, string>([
    [LEGACY_IMAGE_HISTORY_LS_KEY, JSON.stringify([{ id: "old-img" }])],
    ["yfactory.locale", "ar"],
  ]);

  let studioNotified = false;
  const touchedDatabases: string[] = [];

  const adapter: StorageCleanerAdapter = {
    async estimateStorage() {
      return { supported: true, usageBytes: 4_000_000, quotaBytes: 100_000_000 };
    },
    async inspectIdbStore(dbName, storeName) {
      const rows = fakeIdb.get(dbName)?.get(storeName) ?? [];
      const bytes = rows.reduce<number>((sum, r) => {
        const obj = r as { sizeBytes?: number; content?: string };
        return sum + (obj.sizeBytes ?? (obj.content ? obj.content.length * 2 : 0));
      }, 0);
      return { count: rows.length, bytes };
    },
    async clearIdbStore(dbName, storeName) {
      assertUnprotectedDatabase(dbName);
      touchedDatabases.push(dbName);
      const store = fakeIdb.get(dbName);
      const existing = store?.get(storeName)?.length ?? 0;
      store?.set(storeName, []);
      return existing;
    },
    getLocalStorageItem(key) {
      return fakeLocalStorage.get(key) ?? null;
    },
    removeLocalStorageItem(key) {
      fakeLocalStorage.delete(key);
    },
    notifyImageStudioCleared() {
      studioNotified = true;
    },
  };

  // Hard guard rejects any attempt to clear protected databases
  for (const protectedDb of PROTECTED_IDB_DATABASES) {
    assert.throws(() => assertUnprotectedDatabase(protectedDb), /protected database/i);
  }

  // Inspect initial summary
  const before = await getBrowserStorageSummary(adapter);
  assert.equal(before.estimateSupported, true);
  assert.equal(before.imageStudio.count, 3); // 2 IDB + 1 legacy localStorage
  assert.equal(before.tempMedia.count, 2); // 1 agent media + 1 paste

  // Clear Image Studio History
  const clearedImages = await clearImageStudioHistory(adapter);
  assert.equal(clearedImages.clearedCount, 3);
  assert.equal(studioNotified, true);
  assert.equal(fakeLocalStorage.has(LEGACY_IMAGE_HISTORY_LS_KEY), false);

  // Clear Temporary Media & Video Cache
  const clearedTemp = await clearTemporaryMediaCache(adapter);
  assert.equal(clearedTemp.clearedCount, 2);

  // Verify media caches are empty
  const after = await getBrowserStorageSummary(adapter);
  assert.equal(after.imageStudio.count, 0);
  assert.equal(after.tempMedia.count, 0);

  // Verify E2EE Vault Keystore and user preferences are 100% untouched!
  assert.equal(touchedDatabases.includes("yfactory_e2ee_keystore_v1"), false);
  const vaultEntries = fakeIdb.get("yfactory_e2ee_keystore_v1")?.get("keys") ?? [];
  assert.equal(vaultEntries.length, 1);
  assert.equal(fakeLocalStorage.get("yfactory.locale"), "ar");
});
