import { useEffect, useId, useRef } from "react";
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
  options: { priority?: number; kind?: BackSurfaceKind; id?: string } = {},
): void {
  const autoId = useId();
  const ref = useRef(onBack);
  ref.current = onBack;
  const priority = options.priority ?? BACK_PRIORITY.subView;
  const kind = options.kind;
  const entryId = options.id ?? `yf-back-${priority}-${autoId}`;
  useEffect(() => {
    if (!active) return;
    return registerBackEntry({
      id: entryId,
      priority,
      kind,
      viaHistory: false,
      close: () => ref.current(),
    });
  }, [active, priority, kind, entryId]);
}
