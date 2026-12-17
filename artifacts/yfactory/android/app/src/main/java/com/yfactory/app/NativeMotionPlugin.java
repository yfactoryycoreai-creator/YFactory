package com.yfactory.app;

import android.view.View;
import android.webkit.WebView;
import androidx.activity.BackEventCompat;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsAnimationCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;
import java.util.Locale;

/**
 * Local Capacitor plugin (no extra dependencies) that provides:
 *  - Dynamic Android 14+ Predictive Back. The callback is only enabled while the
 *    web layer reports that something can be dismissed (overlay, sub-view, tab).
 *    When disabled, the system performs its native back-to-home animation.
 *    While enabled, gesture progress is streamed into CSS custom properties
 *    (--pb-progress, --pb-edge, --pb-touch-y, --pb-active) with no React work.
 *  - Frame-synchronised IME height streamed into --ime-height (CSS px).
 */
@CapacitorPlugin(name = "NativeMotion")
public class NativeMotionPlugin extends Plugin {
    private OnBackPressedCallback backCallback;
    private int lastImePx = -1;

    @Override
    public void load() {
        final androidx.appcompat.app.AppCompatActivity activity = getActivity();
        backCallback = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackStarted(@NonNull BackEventCompat backEvent) {
                applyBackVars(backEvent, true);
                notifyListeners("backStarted", new JSObject());
            }

            @Override
            public void handleOnBackProgressed(@NonNull BackEventCompat backEvent) {
                applyBackVars(backEvent, true);
            }

            @Override
            public void handleOnBackCancelled() {
                notifyListeners("backCancelled", new JSObject());
            }

            @Override
            public void handleOnBackPressed() {
                // Also reached by 3-button navigation, without a preceding gesture.
                notifyListeners("backCommitted", new JSObject());
            }
        };
        activity.getOnBackPressedDispatcher().addCallback(activity, backCallback);
        attachImeCallback(activity.getWindow().getDecorView());
    }

    @PluginMethod
    public void setBackInterceptionEnabled(final PluginCall call) {
        final boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity().runOnUiThread(() -> {
            if (backCallback != null) backCallback.setEnabled(enabled);
            call.resolve();
        });
    }

    private void applyBackVars(BackEventCompat e, boolean active) {
        final String js = String.format(Locale.US,
            "(function(s){s.setProperty('--pb-progress','%.4f');s.setProperty('--pb-edge','%d');"
                + "s.setProperty('--pb-touch-y','%.1f');s.setProperty('--pb-active','%d');"
                + "document.documentElement.dataset.pbActive='%d';})(document.documentElement.style)",
            e.getProgress(), e.getSwipeEdge() == BackEventCompat.EDGE_RIGHT ? 1 : 0,
            e.getTouchY(), active ? 1 : 0, active ? 1 : 0);
        evalJs(js);
    }

    private void evalJs(final String js) {
        if (getBridge() == null) return;
        final WebView webView = getBridge().getWebView();
        if (webView == null) return;
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void attachImeCallback(final View root) {
        ViewCompat.setWindowInsetsAnimationCallback(
            root,
            new WindowInsetsAnimationCompat.Callback(
                WindowInsetsAnimationCompat.Callback.DISPATCH_MODE_CONTINUE_ON_SUBTREE) {
                @NonNull
                @Override
                public WindowInsetsCompat onProgress(
                    @NonNull WindowInsetsCompat insets,
                    @NonNull List<WindowInsetsAnimationCompat> running) {
                    boolean hasIme = false;
                    for (WindowInsetsAnimationCompat a : running) {
                        if ((a.getTypeMask() & WindowInsetsCompat.Type.ime()) != 0) hasIme = true;
                    }
                    if (hasIme) publishIme(insets.getInsets(WindowInsetsCompat.Type.ime()), false);
                    return insets;
                }

                @Override
                public void onEnd(@NonNull WindowInsetsAnimationCompat animation) {
                    if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) == 0) return;
                    // Safe fallback: settle on the real final inset so the composer is never
                    // left hidden or overlapped by a stale mid-animation value.
                    WindowInsetsCompat root_ = ViewCompat.getRootWindowInsets(root);
                    Insets ime = root_ == null ? Insets.NONE : root_.getInsets(WindowInsetsCompat.Type.ime());
                    publishIme(ime, true);
                }
            });
    }

    private void publishIme(Insets ime, boolean force) {
        if (getBridge() == null) return;
        final float density = getContext().getResources().getDisplayMetrics().density;
        final int px = Math.max(0, ime.bottom);
        if (!force && px == lastImePx) return;
        lastImePx = px;
        final float css = density > 0 ? px / density : px;
        evalJs(String.format(Locale.US,
            "document.documentElement.style.setProperty('--ime-height','%.1fpx')", css));
    }
}
