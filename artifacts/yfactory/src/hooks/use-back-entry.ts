import { useEffect, useRef } from "react";
import {
  BACK_PRIORITY,
  registerBackEntry,
  type BackSurfaceKind,
} from "@/lib/platform/backStack";

/**
 * Registers a non-history back-stack entry (non-root tab, sub-view) while
 * `active`. Native back closes it through `onBack`; browsers are unaffected.
 */
export function useBackEntry(
  active: boolean,
  onBack: () => void,
  options: { priority?: number; kind?: BackSurfaceKind } = {},
): void {
  const ref = useRef(onBack);
  ref.current = onBack;
  const priority = options.priority ?? BACK_PRIORITY.subView;
  const kind = options.kind;
  useEffect(() => {
    if (!active) return;
    return registerBackEntry({
      id: `yf-back-${priority}`,
      priority,
      kind,
      viaHistory: false,
      close: () => ref.current(),
    });
  }, [active, priority, kind]);
}
