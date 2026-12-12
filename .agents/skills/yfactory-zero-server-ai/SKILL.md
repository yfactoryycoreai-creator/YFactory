---
name: yfactory-zero-server-ai
description: Enforces YFactory's Zero Server AI Architecture for browser-direct inference, client-side E2EE vault storage, Firestore europe-west8 state sync, and CORS-blocked provider handling. Use whenever adding or modifying AI providers, chat/image generation flows, vault encryption, Firestore persistence, or API routes in YFactory.
---

# YFactory Zero Server AI Architecture

YFactory executes AI inference directly from the user's browser using user-supplied keys (Direct-BYOK). Never route user prompts, generated outputs, or decrypted provider API keys through a YFactory backend server.

## Core Architecture Rules

1. **Browser-Direct Inference Only**
   - Route all text/chat and model-discovery requests through `artifacts/yfactory/src/lib/directAiTransport.ts` (`DIRECT_PROVIDER_ROUTES`).
   - Route all image generation and Cloudinary/image asset operations through `artifacts/yfactory/src/lib/browserImageEngine.ts`.
   - Keep provider endpoints registry-controlled in `DIRECT_PROVIDER_ROUTES` unless the user explicitly provides a `customBaseUrl`.
   - Keep Chat model IDs manual when a provider does not officially document a live model-listing endpoint.

2. **No New Server-Side AI Routes**
   - Do **not** add new AI inference, chat completion, image generation, or provider proxy endpoints to `artifacts/api-server`.
   - Do **not** introduce server-side relays to work around browser networking or CORS limitations.

3. **Client-Side E2EE Vault (`e2eeBrowserVault.ts`)**
   - All user API keys must be encrypted and decrypted exclusively in the browser via `artifacts/yfactory/src/lib/e2eeBrowserVault.ts`.
   - Use **AES-256-GCM** with non-extractable keys stored in IndexedDB (`yfactory_e2ee_keystore_v1` / `keys` store) or passphrase-derived PBKDF2 keys (250,000 iterations) for cross-device sync.
   - Persist only ciphertext, IV, salt (when PBKDF2), and masked display metadata (`maskedValue`) to Firestore under `users/{uid}/e2eeVault/{keyId}`.
   - Treat model type and description as organizational metadata only; runtime routing is governed by `DIRECT_PROVIDER_ROUTES`.

4. **Firestore State Sync Only (`europe-west8`)**
   - Preserve YFactory's existing default Firestore database in `europe-west8` (Milan, Production mode). Never change the database ID or migrate regions without an explicit user request.
   - Use Firestore strictly for owner-scoped application state sync (stories metadata, conversations, encrypted vault docs, diagnostics metadata, student workspace, custom skills, agent tasks).
   - Keep story metadata in Firestore and image bytes in Cloudinary; label storage quotas as estimates.

5. **Handling the 6 CORS-Blocked Providers**
   - The following 6 providers are marked `corsBlocked: true` in `DIRECT_PROVIDER_ROUTES`:
     `z-ai`, `zhipu-ai`, `cloudflare`, `nvidia`, `bytedance`, `krutrim`.
   - For these providers, allow **only**:
     1. **OpenRouter fallback** using the user's own OpenRouter key and `openRouterModelPrefix` (when supported), or
     2. A **user-owned `customBaseUrl`** (e.g., the user's own Cloudflare Worker or self-hosted gateway).
   - **NEVER** route requests through public/third-party CORS proxies (`cors-anywhere`, `allorigins`, `thingproxy`, etc.).
   - When neither OpenRouter fallback nor `customBaseUrl` is configured, fail cleanly with `DirectTransportError(..., "cors_blocked_no_fallback", ...)`.

## Verification Checklist

- [ ] No new AI or proxy routes added under `artifacts/api-server`.
- [ ] All chat/text calls go through `directAiTransport.ts`; image flows go through `browserImageEngine.ts`.
- [ ] Keys remain encrypted client-side via `e2eeBrowserVault.ts` (AES-256-GCM + IndexedDB/PBKDF2).
- [ ] Firestore uses the default `europe-west8` database with no plaintext key fields.
- [ ] CORS-blocked providers only use OpenRouter fallback or user-owned `customBaseUrl`—never public CORS proxies.
