package com.yfactory.app;

import android.Manifest;
import android.os.Bundle;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import android.content.pm.PackageManager;
import com.getcapacitor.BridgeActivity;

/**
 * Capacitor's BridgeWebChromeClient already forwards WebView camera/microphone
 * permission requests (getUserMedia) to Android runtime permissions and grants
 * them once approved. We additionally ask for CAMERA + RECORD_AUDIO on first
 * launch so In-App Camera and Voice Chat work without a failed first attempt.
 */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Local plugins must be registered before super.onCreate() loads the bridge.
        registerPlugin(NativeMotionPlugin.class);
        registerPlugin(OtaUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        disableAppPluginBackCallback();
        OtaUpdaterPlugin.applyStartupBundle(this, getBridge());
        String[] wanted = {Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO};
        java.util.ArrayList<String> missing = new java.util.ArrayList<>();
        for (String p : wanted) {
            if (ContextCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                missing.add(p);
            }
        }
        if (!missing.isEmpty()) {
            ActivityCompat.requestPermissions(this, missing.toArray(new String[0]), 7001);
        }
    }

    /**
     * AppPlugin registers an always-enabled OnBackPressedCallback(true) unless
     * disabled in capacitor.config.json, which shadows NativeMotionPlugin and
     * breaks Android 14+ Predictive Back-to-home. Disable only that callback
     * while leaving appStateChange / appUrlOpen / lifecycle listeners intact.
     */
    private void disableAppPluginBackCallback() {
        try {
            if (getBridge() == null) return;
            com.getcapacitor.PluginHandle appHandle = getBridge().getPlugin("App");
            if (appHandle == null) return;
            com.getcapacitor.Plugin appPlugin = appHandle.getInstance();
            if (appPlugin == null) return;
            java.lang.reflect.Field field = appPlugin.getClass().getDeclaredField("onBackPressedCallback");
            field.setAccessible(true);
            Object cb = field.get(appPlugin);
            if (cb instanceof androidx.activity.OnBackPressedCallback) {
                ((androidx.activity.OnBackPressedCallback) cb).setEnabled(false);
            }
        } catch (Exception ignored) {
            // capacitor.config.ts also sets App.disableBackButtonHandler = true.
        }
    }
}
