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
        super.onCreate(savedInstanceState);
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
}
