import { useEffect, useRef } from "react";
import {
  BACK_PRIORITY,
  handleBack,
  registerBackEntry,
  type BackSurfaceKind,
} from "@/lib/platform/backStack";

export type ModalHistoryOptions = {
  /** Back-stack priority (popover 50 > sheet 40 > drawer 30 > sub-view 20). */
  priority?: number;
  /** DOM surface kind (`data-pb-surface`) that tracks the back gesture. */
  kind?: BackSurfaceKind;
};

let listenerAttached = false;
let ignoredPopCount = 0;
let nextModalSeq = 1;

function handleGlobalPopState(): void {
  if (ignoredPopCount > 0) {
    ignoredPopCount -= 1;
    return;
  }
  handleBack("history");
}

function ensurePopStateListener(): void {
  if (listenerAttached || typeof window === "undefined") return;
  window.addEventListener("popstate", handleGlobalPopState);
  listenerAttached = true;
}

/**
 * Syncs an open overlay (bottom sheet, modal, or drawer) with browser history
 * so Android edge back-swipe and browser Back cleanly dismiss the top-most
 * overlay without double-popping or exiting the app.
 */
export function useModalHistory(
  isOpen: boolean,
  onClose: () => void,
  options: ModalHistoryOptions = {},
): void {
  const priority = options.priority ?? BACK_PRIORITY.subView;
  const kind = options.kind;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const entryIdRef = useRef<string | null>(null);
  const closedByPopRef = useRef(false);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;

    ensurePopStateListener();

    const id = `yf-modal-${nextModalSeq++}`;
    entryIdRef.current = id;
    closedByPopRef.current = false;

    const unregister = registerBackEntry({
      id,
      priority,
      kind,
      viaHistory: true,
      close: (source) => {
        // A history pop already consumed the pushed state; a native back did not.
        if (source === "history") closedByPopRef.current = true;
        onCloseRef.current();
      },
    });

    try {
      const currentState =
        window.history.state && typeof window.history.state === "object"
          ? window.history.state
          : {};
      window.history.pushState(
        { ...currentState, __yfModalId: id },
        "",
      );
    } catch {
      // Ignore history pushState failures in restricted contexts
    }

    return () => {
      unregister();

      const wasPopped = closedByPopRef.current;
      entryIdRef.current = null;

      if (!wasPopped) {
        try {
          const state = window.history.state as
            | { __yfModalId?: string }
            | null
            | undefined;
          if (state && state.__yfModalId === id) {
            ignoredPopCount += 1;
            window.history.back();
          }
        } catch {
          // Ignore history back failures
        }
      }
    };
  }, [isOpen, priority, kind]);
}
