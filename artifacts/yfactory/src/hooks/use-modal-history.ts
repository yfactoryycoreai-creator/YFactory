import { useEffect, useRef } from "react";

type ModalStackEntry = {
  id: string;
  close: () => void;
  markPopped: () => void;
};

const modalStack: ModalStackEntry[] = [];
let listenerAttached = false;
let ignoredPopCount = 0;
let nextModalSeq = 1;

function handleGlobalPopState(): void {
  if (ignoredPopCount > 0) {
    ignoredPopCount -= 1;
    return;
  }
  const top = modalStack.pop();
  if (!top) return;
  top.markPopped();
  top.close();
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
export function useModalHistory(isOpen: boolean, onClose: () => void): void {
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

    const entry: ModalStackEntry = {
      id,
      close: () => onCloseRef.current(),
      markPopped: () => {
        closedByPopRef.current = true;
      },
    };
    modalStack.push(entry);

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
      const idx = modalStack.findIndex((item) => item.id === id);
      if (idx !== -1) {
        modalStack.splice(idx, 1);
      }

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
  }, [isOpen]);
}
