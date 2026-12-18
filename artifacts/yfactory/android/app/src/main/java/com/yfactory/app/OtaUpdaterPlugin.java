package com.yfactory.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Self-hosted silent OTA web-bundle updater using Capacitor's built-in
 * Bridge.setServerBasePath() with:
 *  - Zero external dependencies (standard HttpURLConnection + ZipInputStream)
 *  - Strict Zip-Slip path traversal protection and uncompressed size limits
 *  - App-private storage under filesDir/ota/ (never external Downloads)
 *  - Immediate deletion of tmp.zip and stale bundles after notifyAppReady()
 *  - Automatic rollback watchdog if a pending bundle fails to confirm ready
 *  - Automatic reset to built-in APK assets when a newer APK is installed
 */
@CapacitorPlugin(name = "OtaUpdater")
public class OtaUpdaterPlugin extends Plugin {
    private static final String TAG = "YFactoryOta";
    private static final String PREFS_NAME = "YFactoryOtaPrefs";
    private static final String KEY_ACTIVE_BUILD = "activeBuild";
    private static final String KEY_ACTIVE_COMMIT_SHA = "activeCommitSha";
    private static final String KEY_ACTIVE_PATH = "activePath";
    private static final String KEY_PENDING_BUILD = "pendingBuild";
    private static final String KEY_LAST_APK_VERSION_CODE = "lastApkVersionCode";

    private static final String OTA_ROOT_DIR = "ota";
    private static final String BUNDLES_DIR = "bundles";
    private static final String TMP_ZIP_NAME = "tmp.zip";

    private static final int CONNECT_TIMEOUT_MS = 15_000;
    private static final int READ_TIMEOUT_MS = 60_000;
    private static final int MAX_REDIRECTS = 5;
    private static final int MAX_ZIP_ENTRIES = 5_000;
    private static final long MAX_UNCOMPRESSED_BYTES = 150L * 1024L * 1024L;
    private static final int BUFFER_SIZE = 8192;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        executor.shutdownNow();
    }

    /**
     * Called from MainActivity.onCreate() AFTER super.onCreate() so the
     * Capacitor Bridge and WebViewLocalServer are fully initialized.
     *
     * Handles:
     *  1. Resetting OTA state if a newer APK versionCode was installed.
     *  2. Rolling back to built-in APK assets if a previous pending OTA bundle
     *     never called notifyAppReady().
     *  3. Applying the healthy active OTA bundle via bridge.setServerBasePath().
     */
    public static void applyStartupBundle(Context context, Bridge bridge) {
        if (context == null || bridge == null || bridge.getLocalServer() == null) {
            return;
        }
        SharedPreferences prefs = getPrefs(context);
        long currentApkVersionCode = getInstalledApkVersionCode(context);
        long lastApkVersionCode = prefs.getLong(KEY_LAST_APK_VERSION_CODE, 0L);

        // 1. Newer APK installed -> wipe OTA cache so older web bundle never shadows new APK.
        if (lastApkVersionCode > 0L && currentApkVersionCode > lastApkVersionCode) {
            Log.i(TAG, "Newer APK detected (" + lastApkVersionCode + " -> " + currentApkVersionCode + "); clearing OTA cache.");
            clearAllOtaState(context, prefs, currentApkVersionCode);
            return;
        }
        if (lastApkVersionCode != currentApkVersionCode) {
            prefs.edit().putLong(KEY_LAST_APK_VERSION_CODE, currentApkVersionCode).commit();
        }

        int pendingBuild = prefs.getInt(KEY_PENDING_BUILD, 0);
        int activeBuild = prefs.getInt(KEY_ACTIVE_BUILD, 0);
        String activePath = prefs.getString(KEY_ACTIVE_PATH, "");

        // 2. Rollback watchdog -> pending bundle never confirmed ready on last launch.
        if (pendingBuild > 0) {
            Log.w(TAG, "Pending OTA build #" + pendingBuild + " was not confirmed ready; rolling back to bundled APK assets.");
            File faultyDir = new File(getBundlesDir(context), String.valueOf(pendingBuild));
            deleteRecursively(faultyDir);
            deleteFileQuietly(getTmpZipFile(context));
            clearActiveBundlePrefs(prefs);
            return;
        }

        // 3. Apply confirmed healthy OTA bundle if present and valid.
        if (activeBuild > 0 && activePath != null && !activePath.isEmpty()) {
            // Safety guard: never allow an older OTA build to shadow a newer APK.
            if (currentApkVersionCode > 0 && activeBuild < currentApkVersionCode) {
                Log.i(TAG, "Active OTA build #" + activeBuild + " is older than APK versionCode " + currentApkVersionCode + "; resetting.");
                clearAllOtaState(context, prefs, currentApkVersionCode);
                return;
            }
            File bundleDir = new File(activePath);
            if (isValidBundleDir(context, bundleDir)) {
                Log.i(TAG, "Loading active OTA bundle #" + activeBuild + " from " + bundleDir.getAbsolutePath());
                bridge.setServerBasePath(bundleDir.getAbsolutePath());
            } else {
                Log.w(TAG, "Active OTA bundle dir invalid or missing index.html; resetting to bundled APK assets.");
                clearAllOtaState(context, prefs, currentApkVersionCode);
            }
        }
    }

    @PluginMethod
    public void applyUpdate(final PluginCall call) {
        final String url = call.getString("url", "");
        final Integer buildNumberObj = call.getInt("buildNumber", 0);
        final int buildNumber = buildNumberObj != null ? buildNumberObj : 0;
        final String rawSha = call.getString("commitSha", "");
        final String commitSha = rawSha != null ? rawSha.trim() : "";

        if (url == null || !url.startsWith("https://")) {
            call.reject("Invalid OTA bundle URL: must start with https://");
            return;
        }
        if (buildNumber <= 0) {
            call.reject("Invalid OTA buildNumber: must be > 0");
            return;
        }

        final Context appContext = getContext().getApplicationContext();
        executor.execute(() -> {
            File tmpZip = getTmpZipFile(appContext);
            File bundlesDir = getBundlesDir(appContext);
            File targetDir = new File(bundlesDir, String.valueOf(buildNumber));

            try {
                if (!bundlesDir.exists() && !bundlesDir.mkdirs()) {
                    throw new IOException("Unable to create OTA bundles directory");
                }

                // Clean any previous partial extraction for this same build number.
                deleteRecursively(targetDir);
                deleteFileQuietly(tmpZip);

                downloadFile(url, tmpZip);
                extractZipSafely(tmpZip, targetDir);

                File indexFile = new File(targetDir, "index.html");
                if (!indexFile.exists() || !indexFile.isFile() || indexFile.length() == 0L) {
                    throw new IOException("Extracted OTA bundle is missing a valid index.html");
                }

                // Persist state synchronously before switching WebView base path so
                // the rollback watchdog catches crashes immediately on next launch.
                SharedPreferences prefs = getPrefs(appContext);
                long apkVersionCode = getInstalledApkVersionCode(appContext);
                boolean saved = prefs.edit()
                    .putInt(KEY_PENDING_BUILD, buildNumber)
                    .putInt(KEY_ACTIVE_BUILD, buildNumber)
                    .putString(KEY_ACTIVE_COMMIT_SHA, commitSha.length() > 7 ? commitSha.substring(0, 7) : commitSha)
                    .putString(KEY_ACTIVE_PATH, targetDir.getAbsolutePath())
                    .putLong(KEY_LAST_APK_VERSION_CODE, apkVersionCode)
                    .commit();
                if (!saved) {
                    throw new IOException("Failed to persist OTA preferences");
                }

                final String resolvedPath = targetDir.getAbsolutePath();
                getActivity().runOnUiThread(() -> {
                    Bridge bridge = getBridge();
                    if (bridge == null || bridge.getLocalServer() == null) {
                        call.reject("Capacitor Bridge is not ready");
                        return;
                    }
                    JSObject ret = new JSObject();
                    ret.put("applied", true);
                    ret.put("buildNumber", buildNumber);
                    ret.put("commitSha", commitSha.length() > 7 ? commitSha.substring(0, 7) : commitSha);
                    call.resolve(ret);
                    bridge.setServerBasePath(resolvedPath);
                });
            } catch (Exception e) {
                Log.e(TAG, "OTA update failed for build #" + buildNumber, e);
                deleteRecursively(targetDir);
                call.reject("OTA update failed: " + (e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName()));
            } finally {
                // Always delete tmp.zip immediately whether extraction succeeded or failed.
                deleteFileQuietly(tmpZip);
            }
        });
    }

    @PluginMethod
    public void notifyAppReady(final PluginCall call) {
        Context appContext = getContext().getApplicationContext();
        SharedPreferences prefs = getPrefs(appContext);

        int activeBuild = prefs.getInt(KEY_ACTIVE_BUILD, 0);
        int pendingBuild = prefs.getInt(KEY_PENDING_BUILD, 0);
        String activePath = prefs.getString(KEY_ACTIVE_PATH, "");

        if (pendingBuild > 0) {
            prefs.edit().remove(KEY_PENDING_BUILD).commit();
        }

        // Clean up tmp.zip and all older bundle directories so only 1 active bundle remains.
        deleteFileQuietly(getTmpZipFile(appContext));
        File bundlesDir = getBundlesDir(appContext);
        File activeDir = (activeBuild > 0 && activePath != null && !activePath.isEmpty())
            ? new File(activePath)
            : null;
        cleanupOldBundles(bundlesDir, activeDir);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("activeBuild", activeBuild);
        ret.put("isOtaActive", activeBuild > 0 && activeDir != null && isValidBundleDir(appContext, activeDir));
        call.resolve(ret);
    }

    @PluginMethod
    public void getActiveOtaInfo(final PluginCall call) {
        Context appContext = getContext().getApplicationContext();
        SharedPreferences prefs = getPrefs(appContext);

        int activeBuild = prefs.getInt(KEY_ACTIVE_BUILD, 0);
        String activeCommitSha = prefs.getString(KEY_ACTIVE_COMMIT_SHA, "");
        String activePath = prefs.getString(KEY_ACTIVE_PATH, "");
        int pendingBuild = prefs.getInt(KEY_PENDING_BUILD, 0);
        long apkVersionCode = getInstalledApkVersionCode(appContext);

        boolean isOtaActive = activeBuild > 0
            && activePath != null
            && !activePath.isEmpty()
            && isValidBundleDir(appContext, new File(activePath));

        long otaStorageBytes = computeDirectorySize(getOtaRootDir(appContext));

        JSObject ret = new JSObject();
        ret.put("isOtaActive", isOtaActive);
        ret.put("activeBuild", isOtaActive ? activeBuild : 0);
        ret.put("activeCommitSha", isOtaActive && activeCommitSha != null ? activeCommitSha : "");
        ret.put("pendingBuild", pendingBuild);
        ret.put("apkVersionCode", apkVersionCode);
        ret.put("otaStorageBytes", otaStorageBytes);
        call.resolve(ret);
    }

    @PluginMethod
    public void resetToBundled(final PluginCall call) {
        Context appContext = getContext().getApplicationContext();
        SharedPreferences prefs = getPrefs(appContext);
        long apkVersionCode = getInstalledApkVersionCode(appContext);
        clearAllOtaState(appContext, prefs, apkVersionCode);

        getActivity().runOnUiThread(() -> {
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
            Bridge bridge = getBridge();
            if (bridge != null && bridge.getLocalServer() != null) {
                bridge.setServerAssetPath(Bridge.DEFAULT_WEB_ASSET_DIR);
            }
        });
    }

    private static SharedPreferences getPrefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private static File getOtaRootDir(Context context) {
        return new File(context.getFilesDir(), OTA_ROOT_DIR);
    }

    private static File getBundlesDir(Context context) {
        return new File(getOtaRootDir(context), BUNDLES_DIR);
    }

    private static File getTmpZipFile(Context context) {
        return new File(getOtaRootDir(context), TMP_ZIP_NAME);
    }

    private static void clearActiveBundlePrefs(SharedPreferences prefs) {
        prefs.edit()
            .remove(KEY_ACTIVE_BUILD)
            .remove(KEY_ACTIVE_COMMIT_SHA)
            .remove(KEY_ACTIVE_PATH)
            .remove(KEY_PENDING_BUILD)
            .commit();
    }

    private static void clearAllOtaState(Context context, SharedPreferences prefs, long apkVersionCode) {
        deleteRecursively(getOtaRootDir(context));
        prefs.edit()
            .remove(KEY_ACTIVE_BUILD)
            .remove(KEY_ACTIVE_COMMIT_SHA)
            .remove(KEY_ACTIVE_PATH)
            .remove(KEY_PENDING_BUILD)
            .putLong(KEY_LAST_APK_VERSION_CODE, apkVersionCode)
            .commit();
    }

    private static boolean isValidBundleDir(Context context, File bundleDir) {
        if (bundleDir == null || !bundleDir.exists() || !bundleDir.isDirectory()) {
            return false;
        }
        try {
            String bundlesCanonical = getBundlesDir(context).getCanonicalPath();
            String bundleCanonical = bundleDir.getCanonicalPath();
            if (!bundleCanonical.startsWith(bundlesCanonical + File.separator)) {
                return false;
            }
        } catch (IOException e) {
            return false;
        }
        File indexFile = new File(bundleDir, "index.html");
        return indexFile.exists() && indexFile.isFile() && indexFile.length() > 0L;
    }

    private static long getInstalledApkVersionCode(Context context) {
        try {
            PackageManager pm = context.getPackageManager();
            PackageInfo info = pm.getPackageInfo(context.getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return info.getLongVersionCode();
            }
            @SuppressWarnings("deprecation")
            long legacyCode = info.versionCode;
            return legacyCode;
        } catch (Exception e) {
            return 0L;
        }
    }

    private static void downloadFile(String urlString, File destFile) throws IOException {
        File parent = destFile.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) {
            throw new IOException("Unable to create OTA download directory");
        }

        String currentUrl = urlString;
        HttpURLConnection conn = null;
        try {
            for (int redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
                if (!currentUrl.startsWith("https://")) {
                    throw new SecurityException("Blocked non-HTTPS OTA redirect");
                }
                conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                conn.setReadTimeout(READ_TIMEOUT_MS);
                conn.setRequestMethod("GET");
                conn.setRequestProperty("Accept", "application/zip, application/octet-stream");
                conn.setRequestProperty("Cache-Control", "no-cache");

                int code = conn.getResponseCode();
                if (code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308) {
                    String location = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (location == null || location.isEmpty()) {
                        throw new IOException("Redirect without Location header");
                    }
                    currentUrl = location;
                    continue;
                }
                if (code < 200 || code >= 300) {
                    throw new IOException("HTTP " + code + " while downloading OTA bundle");
                }

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(destFile))) {
                    byte[] buffer = new byte[BUFFER_SIZE];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                    }
                    out.flush();
                }
                return;
            }
            throw new IOException("Too many redirects downloading OTA bundle");
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static void extractZipSafely(File zipFile, File destDir) throws IOException {
        if (!destDir.exists() && !destDir.mkdirs()) {
            throw new IOException("Unable to create target bundle directory");
        }
        String canonicalDest = destDir.getCanonicalPath();
        String canonicalPrefix = canonicalDest.endsWith(File.separator)
            ? canonicalDest
            : canonicalDest + File.separator;

        int entryCount = 0;
        long totalBytes = 0L;
        byte[] buffer = new byte[BUFFER_SIZE];

        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                entryCount++;
                if (entryCount > MAX_ZIP_ENTRIES) {
                    throw new IOException("OTA zip exceeded maximum entry count");
                }
                String name = entry.getName();
                if (name == null || name.isEmpty() || name.startsWith("/") || name.startsWith("\\")) {
                    throw new SecurityException("Zip-Slip blocked: invalid entry name");
                }

                File outFile = new File(destDir, name).getCanonicalFile();
                String canonicalOut = outFile.getPath();
                if (!canonicalOut.equals(canonicalDest) && !canonicalOut.startsWith(canonicalPrefix)) {
                    throw new SecurityException("Zip-Slip path traversal blocked: " + name);
                }

                if (entry.isDirectory()) {
                    if (!outFile.exists() && !outFile.mkdirs()) {
                        throw new IOException("Unable to create directory: " + name);
                    }
                } else {
                    File parent = outFile.getParentFile();
                    if (parent != null && !parent.exists() && !parent.mkdirs()) {
                        throw new IOException("Unable to create parent directory for: " + name);
                    }
                    try (BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(outFile))) {
                        int read;
                        while ((read = zis.read(buffer)) != -1) {
                            totalBytes += read;
                            if (totalBytes > MAX_UNCOMPRESSED_BYTES) {
                                throw new IOException("OTA zip exceeded maximum uncompressed size");
                            }
                            out.write(buffer, 0, read);
                        }
                        out.flush();
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private static void cleanupOldBundles(File bundlesDir, File keepDir) {
        if (bundlesDir == null || !bundlesDir.exists() || !bundlesDir.isDirectory()) {
            return;
        }
        String keepCanonical = null;
        if (keepDir != null) {
            try {
                keepCanonical = keepDir.getCanonicalPath();
            } catch (IOException ignored) {
                keepCanonical = null;
            }
        }
        File[] children = bundlesDir.listFiles();
        if (children == null) return;
        for (File child : children) {
            try {
                if (keepCanonical != null && child.getCanonicalPath().equals(keepCanonical)) {
                    continue;
                }
            } catch (IOException ignored) {
                // Fall through and delete stale/unresolvable entry.
            }
            deleteRecursively(child);
        }
    }

    private static long computeDirectorySize(File file) {
        if (file == null || !file.exists()) return 0L;
        if (file.isFile()) return file.length();
        File[] children = file.listFiles();
        if (children == null) return 0L;
        long total = 0L;
        for (File child : children) {
            total += computeDirectorySize(child);
        }
        return total;
    }

    private static void deleteFileQuietly(File file) {
        if (file != null && file.exists()) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }

    private static void deleteRecursively(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursively(child);
                }
            }
        }
        //noinspection ResultOfMethodCallIgnored
        file.delete();
    }
}
