/**
 * Zero-Knowledge v2 Vault Engine.
 *
 * Encapsulates vault initialization, lock-state detection, Recovery Key unlock,
 * key rotation, and vault reset using abstract local/remote storage adapters so
 * both the browser (IndexedDB + Firestore) and deterministic Node unit tests
 * execute the exact same cryptographic state machine.
 */

import {
  base64ToBytes,
  createVaultV2Metadata,
  decryptWithVaultKey,
  deriveVaultV2Key,
  encryptWithVaultKey,
  generateRecoveryKey,
  generateVaultSalt,
  normalizeRecoveryKey,
  verifyVaultV2Canary,
  type VaultV2CanaryMetadata,
} from "./vaultRecoveryCrypto.ts";

export type VaultState = "uninitialized" | "unlocked" | "locked";

export type VaultStatusSnapshot = {
  state: VaultState;
  vaultVersion: 1 | 2 | null;
  /** True when Firestore holds legacy v1 keys with no v2 Recovery Key metadata and local key was lost. */
  isLegacyLocked: boolean;
  lockedKeyCount: number;
  totalKeyCount: number;
  hasLocalRecoveryKey: boolean;
  updatedAt: number | null;
};

export type StoredKeyDocMinimal = {
  id: string;
  iv?: unknown;
  salt?: unknown;
  ciphertext?: unknown;
  cryptoMode?: unknown;
  vaultVersion?: unknown;
  failureStatus?: unknown;
};

export type LocalVaultRecord = {
  aesKey: CryptoKey;
  salt: string;
  recoveryKey: string;
  acknowledged?: boolean;
};

export interface LocalVaultKeyStore {
  getV2Record(uid: string): Promise<LocalVaultRecord | null>;
  setV2Record(uid: string, record: LocalVaultRecord): Promise<void>;
  deleteV2Record(uid: string): Promise<void>;
  getLegacyDeviceKey(uid: string): Promise<CryptoKey | null>;
  deleteLegacyDeviceKey(uid: string): Promise<void>;
}

export interface RemoteVaultStore {
  getVaultMeta(uid: string): Promise<VaultV2CanaryMetadata | null>;
  setVaultMeta(uid: string, meta: VaultV2CanaryMetadata): Promise<void>;
  listRawKeyDocs(uid: string): Promise<StoredKeyDocMinimal[]>;
  updateKeyDocCiphertext(
    uid: string,
    keyId: string,
    payload: {
      iv: string;
      salt: string | null;
      ciphertext: string;
      cryptoMode: "recovery_v2";
      vaultVersion: 2;
    },
  ): Promise<void>;
  deleteAllKeyDocs(uid: string): Promise<number>;
}

export type VaultUnlockResult =
  | { ok: true; formattedRecoveryKey: string }
  | {
      ok: false;
      code:
        | "invalid_format"
        | "legacy_v1_no_recovery_key"
        | "wrong_recovery_key"
        | "vault_not_initialized";
    };

export type VaultInitResult = {
  newlyCreated: boolean;
  state: VaultState;
  recoveryKey: string | null;
  shouldPromptBackup: boolean;
};

export type VaultResetResult = {
  recoveryKey: string;
  deletedKeyCount: number;
};

export type VaultRotateResult = {
  recoveryKey: string;
  reencryptedCount: number;
};

/**
 * Evaluates the current vault status for `uid` without mutating remote state.
 */
export async function inspectVaultStatus(
  uid: string,
  localStore: LocalVaultKeyStore,
  remoteStore: RemoteVaultStore,
): Promise<VaultStatusSnapshot> {
  const [meta, localV2, rawDocs] = await Promise.all([
    remoteStore.getVaultMeta(uid),
    localStore.getV2Record(uid),
    remoteStore.listRawKeyDocs(uid),
  ]);

  const totalKeyCount = rawDocs.length;

  // Case 1: Account has v2 metadata in Firestore
  if (meta) {
    if (localV2 && localV2.salt === meta.salt) {
      const valid = await verifyVaultV2Canary(localV2.aesKey, meta);
      if (valid) {
        return {
          state: "unlocked",
          vaultVersion: 2,
          isLegacyLocked: false,
          lockedKeyCount: 0,
          totalKeyCount,
          hasLocalRecoveryKey: Boolean(localV2.recoveryKey),
          updatedAt: meta.updatedAt,
        };
      }
    }
    return {
      state: "locked",
      vaultVersion: 2,
      isLegacyLocked: false,
      lockedKeyCount: totalKeyCount,
      totalKeyCount,
      hasLocalRecoveryKey: false,
      updatedAt: meta.updatedAt,
    };
  }

  // Case 2: No v2 metadata yet, check if legacy v1 keys exist
  if (totalKeyCount > 0) {
    const legacyKey = await localStore.getLegacyDeviceKey(uid);
    if (!legacyKey) {
      return {
        state: "locked",
        vaultVersion: 1,
        isLegacyLocked: true,
        lockedKeyCount: totalKeyCount,
        totalKeyCount,
        hasLocalRecoveryKey: false,
        updatedAt: null,
      };
    }

    // Verify at least one legacy device_idb doc can be decrypted
    let unreadableCount = 0;
    for (const d of rawDocs) {
      if (d.cryptoMode === "passphrase_pbkdf2") continue;
      if (typeof d.iv !== "string" || typeof d.ciphertext !== "string") {
        unreadableCount += 1;
        continue;
      }
      const plain = await decryptWithVaultKey(legacyKey, d.iv, d.ciphertext);
      if (plain === null) unreadableCount += 1;
    }

    if (unreadableCount === totalKeyCount) {
      return {
        state: "locked",
        vaultVersion: 1,
        isLegacyLocked: true,
        lockedKeyCount: totalKeyCount,
        totalKeyCount,
        hasLocalRecoveryKey: false,
        updatedAt: null,
      };
    }

    return {
      state: "unlocked",
      vaultVersion: 1,
      isLegacyLocked: false,
      lockedKeyCount: unreadableCount,
      totalKeyCount,
      hasLocalRecoveryKey: false,
      updatedAt: null,
    };
  }

  // Case 3: Brand new account with no vaultMeta and no keys
  return {
    state: "uninitialized",
    vaultVersion: null,
    isLegacyLocked: false,
    lockedKeyCount: 0,
    totalKeyCount: 0,
    hasLocalRecoveryKey: false,
    updatedAt: null,
  };
}

/**
 * Ensures a signed-in account has an initialized v2 vault if it is either:
 * - Brand new (`uninitialized`), OR
 * - An existing v1 account whose local device key is still intact (migrates readable v1 keys to v2).
 *
 * If the account is already `locked` (browser data cleared on v2 or legacy v1),
 * it does NOT overwrite anything and returns `state: "locked"`.
 */
export async function ensureVaultV2Initialized(
  uid: string,
  localStore: LocalVaultKeyStore,
  remoteStore: RemoteVaultStore,
): Promise<VaultInitResult> {
  const status = await inspectVaultStatus(uid, localStore, remoteStore);

  if (status.state === "locked") {
    return {
      newlyCreated: false,
      state: "locked",
      recoveryKey: null,
      shouldPromptBackup: false,
    };
  }

  if (status.state === "unlocked" && status.vaultVersion === 2) {
    const localV2 = await localStore.getV2Record(uid);
    return {
      newlyCreated: false,
      state: "unlocked",
      recoveryKey: localV2?.recoveryKey ?? null,
      shouldPromptBackup: Boolean(localV2?.recoveryKey && localV2.acknowledged !== true),
    };
  }

  // Initialize a fresh v2 vault (either brand new OR smooth upgrade from intact v1)
  const generated = generateRecoveryKey();
  const saltBytes = generateVaultSalt();
  const vaultKey = await deriveVaultV2Key(generated.bytes, saltBytes);
  const meta = await createVaultV2Metadata(vaultKey, saltBytes);

  // If upgrading from intact v1, re-encrypt readable v1 keys into v2
  if (status.vaultVersion === 1 && status.totalKeyCount > 0) {
    const legacyKey = await localStore.getLegacyDeviceKey(uid);
    if (legacyKey) {
      const rawDocs = await remoteStore.listRawKeyDocs(uid);
      for (const d of rawDocs) {
        if (d.cryptoMode === "passphrase_pbkdf2") continue;
        if (typeof d.iv !== "string" || typeof d.ciphertext !== "string") continue;
        const plain = await decryptWithVaultKey(legacyKey, d.iv, d.ciphertext);
        if (!plain) continue;
        const enc = await encryptWithVaultKey(vaultKey, plain);
        await remoteStore.updateKeyDocCiphertext(uid, d.id, {
          iv: enc.iv,
          salt: null,
          ciphertext: enc.ciphertext,
          cryptoMode: "recovery_v2",
          vaultVersion: 2,
        });
      }
    }
  }

  await remoteStore.setVaultMeta(uid, meta);
  await localStore.setV2Record(uid, {
    aesKey: vaultKey,
    salt: meta.salt,
    recoveryKey: generated.formatted,
    acknowledged: false,
  });

  return {
    newlyCreated: true,
    state: "unlocked",
    recoveryKey: generated.formatted,
    shouldPromptBackup: true,
  };
}

/**
 * Unlocks a locked v2 vault by verifying the user's pasted or autofilled Recovery Key
 * against the Firestore canary before caching the derived AES-GCM key locally.
 */
export async function unlockVaultV2WithRecoveryKey(
  uid: string,
  input: string,
  localStore: LocalVaultKeyStore,
  remoteStore: RemoteVaultStore,
): Promise<VaultUnlockResult> {
  const normalized = normalizeRecoveryKey(input);
  if (!normalized) {
    return { ok: false, code: "invalid_format" };
  }

  const meta = await remoteStore.getVaultMeta(uid);
  if (!meta) {
    const rawDocs = await remoteStore.listRawKeyDocs(uid);
    if (rawDocs.length > 0) {
      return { ok: false, code: "legacy_v1_no_recovery_key" };
    }
    return { ok: false, code: "vault_not_initialized" };
  }

  const saltBytes = base64ToBytes(meta.salt);
  const derivedKey = await deriveVaultV2Key(normalized.bytes, saltBytes);
  const valid = await verifyVaultV2Canary(derivedKey, meta);
  if (!valid) {
    return { ok: false, code: "wrong_recovery_key" };
  }

  await localStore.setV2Record(uid, {
    aesKey: derivedKey,
    salt: meta.salt,
    recoveryKey: normalized.formatted,
    acknowledged: true,
  });

  return { ok: true, formattedRecoveryKey: normalized.formatted };
}

/**
 * Rotates the Recovery Key for an unlocked v2 vault:
 * generates a new Recovery Key + salt, re-encrypts all readable provider keys,
 * updates Firestore canary metadata, and stores the new local vault key.
 */
export async function rotateVaultV2RecoveryKey(
  uid: string,
  localStore: LocalVaultKeyStore,
  remoteStore: RemoteVaultStore,
): Promise<VaultRotateResult> {
  const currentLocal = await localStore.getV2Record(uid);
  const currentMeta = await remoteStore.getVaultMeta(uid);
  if (!currentLocal || !currentMeta) {
    throw new Error("Unlock your vault before rotating your Recovery Key.");
  }

  const verified = await verifyVaultV2Canary(currentLocal.aesKey, currentMeta);
  if (!verified) {
    throw new Error("Current vault key could not be verified.");
  }

  const rawDocs = await remoteStore.listRawKeyDocs(uid);
  const legacyKey = await localStore.getLegacyDeviceKey(uid);
  const decryptedEntries: Array<{ id: string; plaintext: string }> = [];

  for (const d of rawDocs) {
    if (typeof d.iv !== "string" || typeof d.ciphertext !== "string") continue;
    let plain: string | null = null;
    if (d.cryptoMode === "recovery_v2" || d.vaultVersion === 2) {
      plain = await decryptWithVaultKey(currentLocal.aesKey, d.iv, d.ciphertext);
    } else if (d.cryptoMode !== "passphrase_pbkdf2" && legacyKey) {
      plain = await decryptWithVaultKey(legacyKey, d.iv, d.ciphertext);
    }
    if (plain !== null) {
      decryptedEntries.push({ id: d.id, plaintext: plain });
    }
  }

  const nextRecovery = generateRecoveryKey();
  const nextSalt = generateVaultSalt();
  const nextVaultKey = await deriveVaultV2Key(nextRecovery.bytes, nextSalt);
  const nextMeta = await createVaultV2Metadata(nextVaultKey, nextSalt);

  for (const entry of decryptedEntries) {
    const enc = await encryptWithVaultKey(nextVaultKey, entry.plaintext);
    await remoteStore.updateKeyDocCiphertext(uid, entry.id, {
      iv: enc.iv,
      salt: null,
      ciphertext: enc.ciphertext,
      cryptoMode: "recovery_v2",
      vaultVersion: 2,
    });
  }

  await remoteStore.setVaultMeta(uid, nextMeta);
  await localStore.setV2Record(uid, {
    aesKey: nextVaultKey,
    salt: nextMeta.salt,
    recoveryKey: nextRecovery.formatted,
    acknowledged: false,
  });

  return {
    recoveryKey: nextRecovery.formatted,
    reencryptedCount: decryptedEntries.length,
  };
}

/**
 * Resets a locked or broken vault:
 * deletes all unreadable encrypted key docs in Firestore, clears old local keys,
 * and initializes a brand-new v2 vault with a fresh Recovery Key.
 */
export async function resetVaultV2(
  uid: string,
  localStore: LocalVaultKeyStore,
  remoteStore: RemoteVaultStore,
): Promise<VaultResetResult> {
  const deletedKeyCount = await remoteStore.deleteAllKeyDocs(uid);
  await localStore.deleteV2Record(uid);
  await localStore.deleteLegacyDeviceKey(uid);

  const generated = generateRecoveryKey();
  const saltBytes = generateVaultSalt();
  const vaultKey = await deriveVaultV2Key(generated.bytes, saltBytes);
  const meta = await createVaultV2Metadata(vaultKey, saltBytes);

  await remoteStore.setVaultMeta(uid, meta);
  await localStore.setV2Record(uid, {
    aesKey: vaultKey,
    salt: meta.salt,
    recoveryKey: generated.formatted,
    acknowledged: false,
  });

  return {
    recoveryKey: generated.formatted,
    deletedKeyCount,
  };
}
