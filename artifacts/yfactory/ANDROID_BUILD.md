# YFactory Android APK (Capacitor)

The web app is wrapped as a native Android app (`com.yfactory.app`) with Capacitor. The web build (Cloudflare Pages / Render) is unchanged; all native code is guarded by `Capacitor.isNativePlatform()`.

## Local commands (from `artifacts/yfactory`)

```bash
pnpm run build:android:web   # CAPACITOR_BUILD=1 → relative base, outputs dist/public
pnpm run cap:sync            # build + `cap sync android`
cd android && ./gradlew assembleDebug   # needs JDK 21 + Android SDK
```

## Automated build & release

`.github/workflows/android-apk.yml` runs on every push to `main` touching `artifacts/yfactory/**`, `package.json`, `pnpm-lock.yaml` or the workflow, and manually via **Actions → Android APK → Run workflow** (optional `release_notes`).

It uploads `YFactory-latest.apk` as an Actions artifact and attaches it to the rolling release **`android-latest`** ("YFactory Android Latest APK"). On your phone open **GitHub → Releases → YFactory Android Latest APK → Assets → `YFactory-latest.apk`** and tap to install (allow "Install unknown apps" for your browser once).

Without signing secrets the APK is a debug-signed build, so the first run works on day 1. Note that debug and release signatures differ: uninstall the debug build before installing a release-signed one, and keep using one signing key afterwards.

## GitHub Secrets (Settings → Secrets and variables → Actions)

| Secret | Purpose |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 release.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Key alias |
| `ANDROID_KEY_PASSWORD` | Key password |
| `ANDROID_GOOGLE_SERVICES_JSON_BASE64` | `base64 -w0 google-services.json` (optional until Google Sign-In is set up) |
| `NEXT_PUBLIC_FIREBASE_*` | Same Firebase web config as the web deploy (API_KEY, AUTH_DOMAIN, PROJECT_ID, STORAGE_BUCKET, MESSAGING_SENDER_ID, APP_ID, MEASUREMENT_ID). Required for sign-in inside the APK. |

Create a keystore once:

```bash
keytool -genkeypair -v -keystore release.jks -alias yfactory -keyalg RSA -keysize 2048 -validity 10000
```

## Google Sign-In on Android

Google blocks popup/redirect OAuth inside WebView (`403 disallowed_useragent`), so the APK uses native Google Sign-In through `@capacitor-firebase/authentication` and passes the ID token to Firebase JS Auth (`signInWithCredential`). The web keeps `signInWithPopup`.

1. Firebase Console → Project settings → **Add app → Android**, package name `com.yfactory.app`.
2. Add the **SHA-1** (and SHA-256) fingerprints:
   - Release key: `keytool -list -v -keystore release.jks -alias yfactory`
   - Debug-signed CI builds: the SHA-1 of the debug keystore used on the runner changes between runs. Use a release keystore for stable sign-in.
3. Authentication → Sign-in method → make sure **Google** is enabled. Re-download `google-services.json` after adding SHA-1.
4. Store it as the `ANDROID_GOOGLE_SERVICES_JSON_BASE64` secret (or place it locally at `android/app/google-services.json`; it is git-ignored).

Until `google-services.json` is present the app still builds; tapping Google Sign-In shows a clear "Native Google Sign-In is not available in this build" message.

## Native bridges

- `src/lib/platform/nativeDownload.ts`: web keeps `<a download>`; on Android writes to the cache (chunked Base64) and opens the native Share/Save sheet. Used by the export sheet (images, videos, PDFs, ZIPs) and the Vault Recovery Key `.txt` backup.
- `src/lib/platform/nativeLifecycle.ts`: dark status bar and hardware back button (closes modals via browser history, otherwise double-press to exit).
