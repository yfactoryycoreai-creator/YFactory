/**
 * Unified back-navigation stack & Android root double-back exit guard.
 *
 * Re-exports the priority LIFO stack from `../platform/backStack` using a
 * relative import so unit tests run directly under Node (`tsx --test`).
 */
export {
  BACK_PRIORITY,
  registerBackEntry,
  peekTopBackEntry,
  getBackStackDepth,
  handleBack,
  subscribeBackStack,
  __resetBackStack,
  type BackSurfaceKind,
  type BackSource,
  type BackEntry,
} from "../platform/backStack";

import { handleBack, type BackSource } from "../platform/backStack";

export const DOUBLE_BACK_EXIT_WINDOW_MS = 2000;
export const BACK_EXIT_TOAST_EVENT = "yfactory:back-exit-toast";

export type BackNavigationOutcome = "closed" | "toast" | "exit";

export interface RootBackExitOptions {
  now?: number;
  windowMs?: number;
  locale?: string;
  onToast?: (message: string) => void;
  onExit?: () => void;
}

let lastRootBackAt: number | null = null;

export function getDoubleBackExitToastMessage(locale?: string): string {
  const lower = (locale ?? "").toLowerCase();
  if (lower.startsWith("ar")) return "اضغط مرة أخرى للخروج";
  if (lower.startsWith("fr")) return "Appuyez à nouveau pour quitter";
  return "Press back again to exit";
}

export function resetRootBackExitState(): void {
  lastRootBackAt = null;
}

/**
 * First root back press emits a subtle toast and arms a 2-second exit window.
 * A second back press within the window calls `onExit()`.
 */
export function handleRootBackExit(
  opts: RootBackExitOptions = {},
): "toast" | "exit" {
  const now = opts.now ?? Date.now();
  const windowMs = opts.windowMs ?? DOUBLE_BACK_EXIT_WINDOW_MS;

  if (lastRootBackAt !== null && now - lastRootBackAt <= windowMs) {
    lastRootBackAt = null;
    opts.onExit?.();
    return "exit";
  }

  lastRootBackAt = now;
  opts.onToast?.(getDoubleBackExitToastMessage(opts.locale));
  return "toast";
}

/**
 * Dispatches a back action through the unified LIFO stack first:
 *   Priority 1: Popovers / Sheets / Modals
 *   Priority 2: Drawers
 *   Priority 3: Sub-views / non-root tabs
 *   Priority 4: Root screen double-back exit guard
 */
export function dispatchBackNavigation(
  source: BackSource,
  opts: RootBackExitOptions = {},
): BackNavigationOutcome {
  if (handleBack(source)) {
    lastRootBackAt = null;
    return "closed";
  }
  return handleRootBackExit(opts);
}
