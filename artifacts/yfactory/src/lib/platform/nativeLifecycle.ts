import { isNativePlatform } from "./isNative";

export const NATIVE_BG_COLOR = "#0a0a0c";
export const EXIT_CONFIRM_WINDOW_MS = 2000;

export interface BackButtonDeps {
  canGoBack: () => boolean;
  goBack: () => void;
  exitApp: () => void;
  notify: (message: string) => void;
  now: () => number;
}

/**
 * Creates the hardware back-button handler. Modals registered through
 * useModalHistory push a history entry, so history.back() closes the top-most
 * overlay. On the root screen a quick double press exits the app.
 */
export function createBackButtonHandler(deps: BackButtonDeps) {
  let lastBackAt = Number.NEGATIVE_INFINITY;
  return function onBack(): void {
    if (deps.canGoBack()) {
      deps.goBack();
      return;
    }
    const now = deps.now();
    if (now - lastBackAt <= EXIT_CONFIRM_WINDOW_MS) {
      deps.exitApp();
      return;
    }
    lastBackAt = now;
    deps.notify("Press back again to exit");
  };
}

let initialized = false;

/** Safe no-op on the web. */
export async function initNativeLifecycle(): Promise<void> {
  if (initialized || !isNativePlatform()) return;
  initialized = true;
  try {
    const [{ App }, { StatusBar, Style }] = await Promise.all([
      import("@capacitor/app"),
      import("@capacitor/status-bar"),
    ]);
    await StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
    await StatusBar.setBackgroundColor({ color: NATIVE_BG_COLOR }).catch(
      () => undefined,
    );
    await StatusBar.setOverlaysWebView({ overlay: false }).catch(
      () => undefined,
    );

    const handler = createBackButtonHandler({
      canGoBack: () => window.history.length > 1 && hasBackableState(),
      goBack: () => window.history.back(),
      exitApp: () => void App.exitApp(),
      notify: (message) => {
        void import("@/hooks/use-toast").then(({ toast }) =>
          toast({ description: message, duration: EXIT_CONFIRM_WINDOW_MS }),
        );
      },
      now: () => Date.now(),
    });
    await App.addListener("backButton", handler);
  } catch {
    initialized = false;
  }
}

function hasBackableState(): boolean {
  // Modals push a state tagged with __yfModalId; other in-app navigation is
  // also history based. Only treat history as backable when length > 1.
  return window.history.length > 1;
}
