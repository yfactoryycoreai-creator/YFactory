---
name: yfactory-byok-security
description: Client-side Direct-BYOK security checklist for YFactory covering XSS-safe Markdown/HTML rendering, owner-scoped firestore.rules, zero secret leakage, and mandatory typecheck and build verification. Use whenever modifying rendering, authentication, Firestore rules, vault handling, logging, or shipping any code change in YFactory.
---

# YFactory Direct-BYOK Security Checklist

Because YFactory decrypts user-owned API keys inside the browser (Direct-BYOK), any client-side XSS vulnerability, secret leak, or overly permissive Firestore rule directly compromises user credentials.

## 1. Prevent XSS in Markdown & HTML Rendering

- Treat all LLM outputs, user prompts, story text, custom skills, and remote metadata as **untrusted input**.
- Never render untrusted Markdown or HTML with raw `dangerouslySetInnerHTML`, `innerHTML`, or `document.write`.
- When HTML rendering is required (e.g., formatted Markdown, previews, exports):
  - Sanitize strictly with an allowlist of safe tags/attributes, stripping `<script>`, `<iframe>`, `<object>`, `<embed>`, `<svg>` event handlers, and all `on*` attributes.
  - Validate link (`href`) and media (`src`) protocols: allow only `https:`, `http:`, `mailto:`, and safe image `data:image/(png|jpeg|webp|gif);base64,` where explicitly expected; **block** `javascript:`, `vbscript:`, and `data:text/html`.
  - Add `rel="noopener noreferrer"` on external `target="_blank"` links.
- Prefer structured React rendering (escaped text nodes) over HTML string interpolation.

## 2. Keep `firestore.rules` Strictly Owner-Scoped

- Every user collection under `/users/{userId}/...` must enforce `ownsUser()` (`request.auth != null && request.auth.uid == userId`).
- Never relax rules to `if request.auth != null` (cross-user access) or `if true`.
- Preserve `e2eeVault/{keyId}` schema validation (`isValidE2eeVaultDoc`):
  - Require encrypted fields (`iv`, `ciphertext`, `maskedValue`) and reject any plaintext secret keys (`value`, `apiKey`, `secret`, `plaintext`).
- Keep legacy `/users/{userId}/providerKeys/{document=**}` and `downloadTokens/{tokenId}` locked (`allow read, write: if false`) and block legacy plaintext key fields (`zsky_keys`, `agnes_keys`, `glm_keys`) on user documents.
- Preserve account-deletion safety: if Firebase Auth deletion fails after removing the Firestore user document, restore the document cleanly.

## 3. Never Log or Leak API Keys or Secrets

- Never pass raw API keys, Authorization headers, decrypted `BrowserDecryptedKey.value`, vault passphrases, or backup plaintext to:
  - `console.log`, `console.warn`, `console.error`, or toast notifications.
  - Firestore `providerDiagnostics`, error messages, URL query strings (except where a provider API strictly mandates a query param like Gemini, and never log that URL), or `localStorage`/`sessionStorage`.
- Display and log only `maskedValue`, key IDs, provider IDs, and sanitized HTTP status / error codes.
- Scrub sensitive strings before surfacing upstream provider error bodies to the UI.
- Clear temporary plaintext references promptly and avoid exposing decrypted keys on `window` or global debug objects.

## 4. Mandatory Verification Before Completion

Before finishing **any** code change in YFactory, run and confirm zero errors for:

```bash
pnpm run typecheck
pnpm run build
```

- For scoped frontend-only iterations during development, `pnpm --filter @workspace/yfactory run typecheck` and `pnpm --filter @workspace/yfactory run build` may be used iteratively, but run the workspace `pnpm run typecheck` and `pnpm run build` before finalizing.
- Do not bypass TypeScript checks with `@ts-ignore` or `as any` to hide security-relevant type errors.

## Security Sign-Off

- [ ] No unsanitized HTML or unsafe URL schemes in Markdown/preview rendering.
- [ ] `firestore.rules` remains owner-scoped with plaintext secret fields rejected.
- [ ] Zero raw keys, tokens, or passphrases in logs, diagnostics, URLs, or storage.
- [ ] `pnpm run typecheck` and `pnpm run build` pass cleanly.
