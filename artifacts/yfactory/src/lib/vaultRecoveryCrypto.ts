/**
 * Zero-Knowledge v2 Recovery Key cryptography for YFactory Browser Vault.
 *
 * Pure Web Crypto API (HKDF-SHA256 + AES-256-GCM) with Crockford Base32 encoding.
 * Never logs or persists plaintext secrets outside the caller's explicit local storage.
 */

export const RECOVERY_KEY_PREFIX = "YF";
export const RECOVERY_KEY_BYTE_LENGTH = 32; // 256-bit entropy
export const RECOVERY_KEY_CHAR_LENGTH = 52; // ceil(256 / 5) = 52 Base32 chars
export const VAULT_V2_CANARY_PLAINTEXT = "yfactory-vault-v2";
const VAULT_V2_HKDF_INFO = "yfactory-vault-v2-aes-gcm-256";

/**
 * Crockford Base32 alphabet (32 unambiguous characters: excludes I, L, O, U).
 * Uses 0-9 and A-Z minus I, L, O, U.
 */
export const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const CROCKFORD_DECODE_MAP: ReadonlyMap<string, number> = (() => {
  const map = new Map<string, number>();
  for (let i = 0; i < CROCKFORD_ALPHABET.length; i += 1) {
    map.set(CROCKFORD_ALPHABET[i]!, i);
  }
  return map;
})();

export type VaultV2CanaryMetadata = {
  vaultVersion: 2;
  salt: string;
  canaryCiphertext: string;
  canaryIv: string;
  createdAt: number;
  updatedAt: number;
};

export type NormalizedRecoveryKey = {
  /** Canonical formatted key: `YF-XXXX-XXXX-...` */
  formatted: string;
  /** Raw 52-character Crockford Base32 body without prefix or hyphens */
  rawChars: string;
  /** Decoded 32-byte (256-bit) high-entropy key material */
  bytes: Uint8Array<ArrayBuffer>;
};

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === "function") {
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }
  return Buffer.from(bytes).toString("base64");
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  if (typeof atob === "function") {
    const binary = atob(base64);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  const buf = Buffer.from(base64, "base64");
  const ab = new ArrayBuffer(buf.byteLength);
  const out = new Uint8Array(ab);
  out.set(buf);
  return out;
}

/**
 * Encodes 32 random bytes into a 52-character Crockford Base32 string
 * formatted as `YF-XXXX-XXXX-...` (13 groups of 4 chars).
 */
export function encodeRecoveryKey(bytes: Uint8Array): string {
  if (bytes.byteLength !== RECOVERY_KEY_BYTE_LENGTH) {
    throw new Error(
      `Recovery key must be exactly ${RECOVERY_KEY_BYTE_LENGTH} bytes.`,
    );
  }

  let bits = 0;
  let value = 0;
  let chars = "";

  for (let i = 0; i < bytes.length; i += 1) {
    value = (value << 8) | bytes[i]!;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      chars += CROCKFORD_ALPHABET[(value >>> bits) & 31]!;
    }
  }

  if (bits > 0) {
    chars += CROCKFORD_ALPHABET[(value << (5 - bits)) & 31]!;
  }

  const groups: string[] = [];
  for (let i = 0; i < chars.length; i += 4) {
    groups.push(chars.slice(i, i + 4));
  }
  return `${RECOVERY_KEY_PREFIX}-${groups.join("-")}`;
}

/**
 * Generates a fresh 256-bit cryptographically random Recovery Key.
 */
export function generateRecoveryKey(): NormalizedRecoveryKey {
  const buf = new ArrayBuffer(RECOVERY_KEY_BYTE_LENGTH);
  const bytes = new Uint8Array(buf);
  crypto.getRandomValues(bytes);
  const formatted = encodeRecoveryKey(bytes);
  const rawChars = formatted.slice(RECOVERY_KEY_PREFIX.length + 1).replace(/-/g, "");
  return { formatted, rawChars, bytes };
}

/**
 * Normalizes a pasted or typed Recovery Key:
 * - trims whitespace, ignores hyphens/spaces/underscores/newlines, uppercases
 * - accepts with or without the `YF-` prefix
 * - strictly validates exact 52-char length, Crockford Base32 alphabet, and zero padding bits
 * Returns `null` if invalid.
 */
export function normalizeRecoveryKey(input: string): NormalizedRecoveryKey | null {
  if (typeof input !== "string") return null;
  const cleaned = input.trim().toUpperCase().replace(/[\s\-_]+/g, "");
  if (!cleaned) return null;

  let body = cleaned;
  if (
    body.length === RECOVERY_KEY_CHAR_LENGTH + RECOVERY_KEY_PREFIX.length &&
    body.startsWith(RECOVERY_KEY_PREFIX)
  ) {
    body = body.slice(RECOVERY_KEY_PREFIX.length);
  }

  if (body.length !== RECOVERY_KEY_CHAR_LENGTH) {
    return null;
  }

  const outBuf = new ArrayBuffer(RECOVERY_KEY_BYTE_LENGTH);
  const out = new Uint8Array(outBuf);
  let bits = 0;
  let value = 0;
  let offset = 0;

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]!;
    const digit = CROCKFORD_DECODE_MAP.get(ch);
    if (digit === undefined) return null;
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      if (offset >= RECOVERY_KEY_BYTE_LENGTH) return null;
      out[offset] = (value >>> bits) & 0xff;
      offset += 1;
    }
  }

  // Remaining 4 bits must be zero (canonical encoding check)
  if (offset !== RECOVERY_KEY_BYTE_LENGTH) return null;
  if (bits > 0 && (value & ((1 << bits) - 1)) !== 0) {
    return null;
  }

  const groups: string[] = [];
  for (let i = 0; i < body.length; i += 4) {
    groups.push(body.slice(i, i + 4));
  }

  return {
    formatted: `${RECOVERY_KEY_PREFIX}-${groups.join("-")}`,
    rawChars: body,
    bytes: out,
  };
}

/**
 * Masks a Recovery Key for safe display in Settings when hidden.
 */
export function maskRecoveryKey(formatted: string): string {
  const parsed = normalizeRecoveryKey(formatted);
  if (!parsed) return "YF-••••-••••-••••-••••";
  const tail = parsed.rawChars.slice(-4);
  return `YF-••••-••••-••••-••••-••••-••••-${tail}`;
}

export function generateVaultSalt(): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(16);
  const salt = new Uint8Array(buf);
  crypto.getRandomValues(salt);
  return salt;
}

/**
 * Derives a non-extractable AES-256-GCM CryptoKey from Recovery Key bytes
 * and a per-user random salt using HKDF-SHA256.
 */
export async function deriveVaultV2Key(
  recoveryKeyBytes: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const hkdfKey = await crypto.subtle.importKey(
    "raw",
    recoveryKeyBytes,
    "HKDF",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info: new TextEncoder().encode(VAULT_V2_HKDF_INFO),
    },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypts a UTF-8 plaintext string with an AES-256-GCM vault key.
 */
export async function encryptWithVaultKey(
  vaultKey: CryptoKey,
  plaintext: string,
): Promise<{ iv: string; ciphertext: string }> {
  const ivBuf = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuf);
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    vaultKey,
    encoded,
  );
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

/**
 * Decrypts a Base64 AES-256-GCM ciphertext string with a vault key.
 * Returns `null` on decryption failure.
 */
export async function decryptWithVaultKey(
  vaultKey: CryptoKey,
  ivBase64: string,
  ciphertextBase64: string,
): Promise<string | null> {
  try {
    const iv = base64ToBytes(ivBase64);
    const ciphertext = base64ToBytes(ciphertextBase64);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      vaultKey,
      ciphertext,
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

/**
 * Creates the Firestore verification canary metadata for a new or rotated v2 vault.
 */
export async function createVaultV2Metadata(
  vaultKey: CryptoKey,
  salt: Uint8Array<ArrayBuffer>,
  now = Date.now(),
): Promise<VaultV2CanaryMetadata> {
  const canary = await encryptWithVaultKey(vaultKey, VAULT_V2_CANARY_PLAINTEXT);
  return {
    vaultVersion: 2,
    salt: bytesToBase64(salt),
    canaryCiphertext: canary.ciphertext,
    canaryIv: canary.iv,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Verifies a derived AES-GCM vault key against Firestore canary metadata.
 */
export async function verifyVaultV2Canary(
  vaultKey: CryptoKey,
  meta: Pick<VaultV2CanaryMetadata, "canaryIv" | "canaryCiphertext">,
): Promise<boolean> {
  if (!meta.canaryIv || !meta.canaryCiphertext) return false;
  const decrypted = await decryptWithVaultKey(
    vaultKey,
    meta.canaryIv,
    meta.canaryCiphertext,
  );
  return decrypted === VAULT_V2_CANARY_PLAINTEXT;
}

/**
 * Parses and validates `vaultMeta` loaded from a Firestore user document.
 */
export function parseVaultV2Metadata(raw: unknown): VaultV2CanaryMetadata | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (
    obj.vaultVersion !== 2 ||
    typeof obj.salt !== "string" ||
    !obj.salt.trim() ||
    typeof obj.canaryCiphertext !== "string" ||
    !obj.canaryCiphertext.trim() ||
    typeof obj.canaryIv !== "string" ||
    !obj.canaryIv.trim()
  ) {
    return null;
  }
  return {
    vaultVersion: 2,
    salt: obj.salt,
    canaryCiphertext: obj.canaryCiphertext,
    canaryIv: obj.canaryIv,
    createdAt: typeof obj.createdAt === "number" ? obj.createdAt : Date.now(),
    updatedAt: typeof obj.updatedAt === "number" ? obj.updatedAt : Date.now(),
  };
}

/**
 * Builds the downloadable `.txt` backup content for a user's Recovery Key.
 */
export function buildRecoveryKeyBackupText(
  recoveryKey: string,
  accountHint?: string | null,
): string {
  const dateIso = new Date().toISOString();
  return [
    "YFactory Zero-Knowledge Vault Recovery Key",
    "==========================================",
    "",
    accountHint ? `Account: ${accountHint}` : null,
    `Generated: ${dateIso}`,
    "",
    "Recovery Key:",
    recoveryKey,
    "",
    "IMPORTANT:",
    "- YFactory cannot see, store, or recover this key.",
    "- Keep it in a password manager or secure offline backup.",
    "- Use this key to unlock your encrypted API keys if you clear browser data or switch devices.",
    "",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}
