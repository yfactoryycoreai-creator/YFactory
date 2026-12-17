import { isNativePlatform } from "./isNative";
import {
  getBackStackDepth,
  handleBack,
  peekTopBackEntry,
  subscribeBackStack,
} from "./backStack";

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
    await StatusBar.setOverlaysWebView({ overlay: false }).catch(
      () => undefined,
    );

    let nativeReady = false;
    try {
      await NativeMotion.addListener("backStarted", markTrackedSurface);
      await NativeMotion.addListener("backCancelled", () =>
        endBackTracking("cancel"),
      );
      await NativeMotion.addListener("backCommitted", () => {
        handleBack("native");
        endBackTracking("commit");
      });
      // Native only intercepts back while something can be dismissed; at the
      // root the system plays the real back-to-home animation.
      const sync = (depth: number) =>
        void NativeMotion.setBackInterceptionEnabled({
          enabled: depth > 0,
        }).catch(() => undefined);
      subscribeBackStack(sync);
      sync(getBackStackDepth());
      nativeReady = true;
    } catch {
      nativeReady = false;
    }

    if (!nativeReady) {
      // Shell without the local plugin: pop the stack, otherwise exit.
      await App.addListener("backButton", () => {
        if (!handleBack("native")) void App.exitApp();
      });
    }
  } catch {
    initialized = false;
  }
}
