import { isNativePlatform } from "./isNative";
import { peekTopBackEntry } from "./backStack";
import {
  BACK_EXIT_TOAST_EVENT,
  dispatchBackNavigation,
} from "../navigation/backStack";

export const NATIVE_BG_COLOR = "#0a0a0c";

/** Wait before releasing the cancelled-gesture pose so the spring-back can finish. */
const PB_SETTLE_MS = 260;

let trackedEl: Element | null = null;

function clearTrackedSurface(): void {
  trackedEl?.removeAttribute("data-pb-top");
  trackedEl = null;
}

/** Marks the DOM surface of the top back entry so CSS can bind it to --pb-progress. */
function markTrackedSurface(): void {
  clearTrackedSurface();
  const kind = peekTopBackEntry()?.kind;
  if (!kind) return;
  const all = document.querySelectorAll(`[data-pb-surface="${kind}"]`);
  // Skip surfaces inside hidden (keep-alive) tabs.
  let el: Element | undefined;
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].getClientRects().length > 0) {
      el = all[i];
      break;
    }
  }
  if (el) {
    el.setAttribute("data-pb-top", "");
    trackedEl = el;
  }
}

function releaseTracking(): void {
  const root = document.documentElement;
  delete root.dataset.pbSettling;
  delete root.dataset.pbActive;
  root.style.setProperty("--pb-active", "0");
  root.style.setProperty("--pb-progress", "0");
  clearTrackedSurface();
}

function endBackTracking(mode: "cancel" | "commit"): void {
  if (mode === "cancel") {
    // Spring back via CSS transition, then release.
    document.documentElement.dataset.pbSettling = "1";
    document.documentElement.style.setProperty("--pb-progress", "0");
    window.setTimeout(releaseTracking, PB_SETTLE_MS);
    return;
  }
  // Commit: let the close transition start from the finger-driven pose first.
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(releaseTracking),
  );
}

function emitBackExitToast(message: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(BACK_EXIT_TOAST_EVENT, { detail: { message } }),
  );
}

function applySafeAreaFallbackIfNeeded(): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top, 0px);";
  document.body.appendChild(probe);
  const measured = parseFloat(window.getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  if (measured <= 0) {
    document.documentElement.style.setProperty("--yf-safe-top", "28px");
  }
}

let initialized = false;

/** Safe no-op on the web. */
export async function initNativeLifecycle(): Promise<void> {
  if (initialized || !isNativePlatform()) return;
  initialized = true;
  try {
    const [{ App }, { StatusBar, Style }, { NativeMotion }] =
      await Promise.all([
        import("@capacitor/app"),
        import("@capacitor/status-bar"),
        import("./nativeMotion"),
      ]);
    await StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
    await StatusBar.setBackgroundColor({ color: NATIVE_BG_COLOR }).catch(
      () => undefined,
    );
    let overlayDisabled = true;
    await StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {
      overlayDisabled = false;
    });
    if (!overlayDisabled) {
      applySafeAreaFallbackIfNeeded();
    }

    const runBackDispatch = () => {
      dispatchBackNavigation("native", {
        locale: document.documentElement.lang,
        onToast: emitBackExitToast,
        onExit: () => void App.exitApp(),
      });
    };

    let nativeReady = false;
    try {
      await NativeMotion.addListener("backStarted", markTrackedSurface);
      await NativeMotion.addListener("backCancelled", () =>
        endBackTracking("cancel"),
      );
      await NativeMotion.addListener("backCommitted", () => {
        runBackDispatch();
        endBackTracking("commit");
      });
      // Keep back interception enabled so root double-back exit guard works cleanly.
      // markTrackedSurface() already no-ops when the stack is empty.
      await NativeMotion.setBackInterceptionEnabled({ enabled: true }).catch(
        () => undefined,
      );
      nativeReady = true;
    } catch {
      nativeReady = false;
    }

    if (!nativeReady) {
      // Shell without the local plugin: pop the stack, otherwise require double-back to exit.
      await App.addListener("backButton", () => {
        runBackDispatch();
      });
    }
  } catch {
    initialized = false;
  }
}
