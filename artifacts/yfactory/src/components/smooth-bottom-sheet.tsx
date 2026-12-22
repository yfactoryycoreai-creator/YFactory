import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useModalHistory } from "@/hooks/use-modal-history";
import { BACK_PRIORITY } from "@/lib/platform/backStack";

export type SmoothBottomSheetProps = {
  open: boolean;
  title: string;
  subtitle?: string;
  dir?: "rtl" | "ltr";
  locale?: string;
  testId?: string;
  initialHeight?: "compact" | "tall";
  hideHeader?: boolean;
  headerActions?: ReactNode;
  backPriority?: number;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
};

const OPEN_MS = 220;
const CLOSE_MS = 190;
const DISMISS_DISTANCE_PX = 85;
const DISMISS_VELOCITY_PX_MS = 0.45;
const MAX_UPWARD_RUBBERBAND_PX = 12;

function resolveHandleLabel(locale?: string): string {
  const raw = (
    locale ||
    (typeof document !== "undefined" ? document.documentElement.lang : "") ||
    "en"
  )
    .trim()
    .toLowerCase();
  if (raw.startsWith("fr")) return "Glisser vers le bas pour fermer";
  if (raw.startsWith("ar")) return "اسحب للأسفل للإغلاق";
  return "Drag down to close";
}

/**
 * Unified GPU-Accelerated Bottom Sheet:
 * - Animates ONLY transform: translate3d(0, Y, 0) and opacity (no height reflows, no backdrop-filter blur).
 * - Crisp native easing: cubic-bezier(0.32, 0.72, 0, 1), 220ms open / 190ms close.
 * - Clean swipe-to-dismiss from handle/header OR scrollable body when scrollTop <= 0.
 * - Clamps upward drag to <= 12px rubber-band so the sheet never stretches awkwardly upward.
 * - Synced with browser history via useModalHistory for Android edge back-swipe support.
 */
export default function SmoothBottomSheet({
  open,
  title,
  subtitle,
  dir = "ltr",
  locale,
  testId,
  initialHeight = "compact",
  hideHeader = false,
  headerActions,
  backPriority = BACK_PRIORITY.sheet,
  onClose,
  children,
  footer,
}: SmoothBottomSheetProps) {
  const [rendered, setRendered] = useState(open);
  const [phase, setPhase] = useState<"entering" | "open" | "closing">(
    open ? "entering" : "closing",
  );

  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  // Pointer drag state (handle/header + top-of-scroll body)
  const dragActiveRef = useRef(false);
  const dragSourceRef = useRef<"header" | "body" | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const lastYRef = useRef(0);
  const lastTimeRef = useRef(0);
  const velocityRef = useRef(0);
  const dragOffsetRef = useRef(0);

  const clearPendingTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const applyTransform = useCallback((offsetY: number, isDragging: boolean) => {
    const panel = panelRef.current;
    const backdrop = backdropRef.current;
    if (panel) {
      panel.classList.toggle("is-dragging", isDragging);
      panel.style.transform = `translate3d(0, ${Math.round(offsetY)}px, 0)`;
    }
    if (backdrop && isDragging) {
      const progress = Math.max(0, Math.min(1, offsetY / 320));
      backdrop.style.opacity = String(1 - progress * 0.65);
    } else if (backdrop && !isDragging) {
      backdrop.style.opacity = "";
    }
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    clearPendingTimers();
    setPhase("closing");

    const panel = panelRef.current;
    const backdrop = backdropRef.current;
    if (panel) {
      panel.classList.remove("is-dragging");
      panel.style.transform = "translate3d(0, 100%, 0)";
    }
    if (backdrop) {
      backdrop.style.opacity = "0";
    }

    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setRendered(false);
      onCloseRef.current();
    }, CLOSE_MS);
  }, [clearPendingTimers]);

  // Android edge back-swipe & browser Back support
  useModalHistory(open, requestClose, { priority: backPriority, kind: "sheet" });

  // Sync mount & open/close transitions
  useEffect(() => {
    if (open) {
      clearPendingTimers();
      closingRef.current = false;
      dragOffsetRef.current = 0;
      setRendered(true);
      setPhase("entering");

      // Trigger GPU slide-up on the next animation frame
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          setPhase("open");
          const panel = panelRef.current;
          const backdrop = backdropRef.current;
          if (panel) {
            panel.classList.remove("is-dragging");
            panel.style.transform = "translate3d(0, 0, 0)";
          }
          if (backdrop) {
            backdrop.style.opacity = "1";
          }
        });
      });
    } else if (rendered && !closingRef.current) {
      // Closed externally via prop change
      closingRef.current = true;
      clearPendingTimers();
      setPhase("closing");
      const panel = panelRef.current;
      const backdrop = backdropRef.current;
      if (panel) {
        panel.classList.remove("is-dragging");
        panel.style.transform = "translate3d(0, 100%, 0)";
      }
      if (backdrop) {
        backdrop.style.opacity = "0";
      }
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        setRendered(false);
      }, CLOSE_MS);
    }
  }, [open, rendered, clearPendingTimers]);

  // Escape key dismissal
  useEffect(() => {
    if (!rendered) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        requestClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [rendered, requestClose]);

  useEffect(() => {
    return () => clearPendingTimers();
  }, [clearPendingTimers]);

  const flushDragFrame = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      applyTransform(dragOffsetRef.current, true);
    });
  }, [applyTransform]);

  const beginDrag = (
    e: React.PointerEvent<HTMLElement>,
    source: "header" | "body",
  ) => {
    if (closingRef.current) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (
      source === "header" &&
      e.target instanceof HTMLElement &&
      e.target.closest("button, a, input, textarea, select")
    ) {
      return;
    }

    if (source === "body") {
      const body = bodyRef.current;
      if (!body || body.scrollTop > 0) return;
      // Don't hijack interactive controls inside the body on initial touch
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("input, textarea, select")
      ) {
        return;
      }
    }

    pointerIdRef.current = e.pointerId;
    dragSourceRef.current = source;
    dragActiveRef.current = source === "header";
    startYRef.current = e.clientY;
    lastYRef.current = e.clientY;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
    dragOffsetRef.current = 0;

    if (source === "header") {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      panelRef.current?.classList.add("is-dragging");
    }
  };

  const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (pointerIdRef.current !== e.pointerId || closingRef.current) return;

    const rawDelta = e.clientY - startYRef.current;

    if (dragSourceRef.current === "body" && !dragActiveRef.current) {
      const body = bodyRef.current;
      // Only engage downward sheet drag if inner scrollTop <= 0 and user drags downward
      if (rawDelta > 8 && (!body || body.scrollTop <= 0)) {
        dragActiveRef.current = true;
        startYRef.current = e.clientY;
        lastYRef.current = e.clientY;
        lastTimeRef.current = performance.now();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        panelRef.current?.classList.add("is-dragging");
      } else if (rawDelta < -4 || (body && body.scrollTop > 0)) {
        // User is scrolling the content upward — release drag tracking
        pointerIdRef.current = null;
        dragSourceRef.current = null;
        return;
      } else {
        return;
      }
    }

    if (!dragActiveRef.current) return;

    const now = performance.now();
    const dt = Math.max(1, now - lastTimeRef.current);
    velocityRef.current = (e.clientY - lastYRef.current) / dt;
    lastYRef.current = e.clientY;
    lastTimeRef.current = now;

    const delta = e.clientY - startYRef.current;
    // Clamp upward drag to tiny <= 12px rubber-band; never stretch awkwardly upward
    dragOffsetRef.current =
      delta < 0
        ? Math.max(-MAX_UPWARD_RUBBERBAND_PX, delta * 0.14)
        : delta;

    flushDragFrame();
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    const wasDragging = dragActiveRef.current;
    pointerIdRef.current = null;
    dragActiveRef.current = false;
    dragSourceRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (!wasDragging || closingRef.current) return;

    const offsetY = dragOffsetRef.current;
    const velocity = velocityRef.current;

    if (
      offsetY > DISMISS_DISTANCE_PX ||
      (velocity > DISMISS_VELOCITY_PX_MS && offsetY > 18)
    ) {
      requestClose();
    } else {
      dragOffsetRef.current = 0;
      applyTransform(0, false);
    }
  };

  if (!rendered) return null;

  const isAr = (
    locale ||
    (typeof document !== "undefined" ? document.documentElement.lang : "")
  )
    .toLowerCase()
    .startsWith("ar");

  const handleLabel = resolveHandleLabel(locale);

  const sheetNode = (
    <div
      ref={backdropRef}
      className={`yf-dsheet-backdrop yf-ssheet-backdrop is-${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      dir={dir}
      data-testid={testId}
      style={{
        transitionDuration: `${phase === "closing" ? CLOSE_MS : OPEN_MS}ms`,
        pointerEvents: phase === "closing" ? "none" : "auto",
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          requestClose();
        }
      }}
      onClick={(e) => {
        e.stopPropagation();
      }}
    >
      <section
        ref={panelRef}
        data-pb-surface="sheet"
        className={`yf-dsheet-panel yf-ssheet-panel is-${phase} is-${initialHeight}`}
        style={{
          transitionDuration: `${phase === "closing" ? CLOSE_MS : OPEN_MS}ms`,
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="yf-dsheet-grab-zone yf-ssheet-grab-zone"
          role="button"
          tabIndex={0}
          aria-label={handleLabel}
          onPointerDown={(e) => beginDrag(e, "header")}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
              e.preventDefault();
              requestClose();
            }
          }}
          data-testid="sheet-drag-handle"
        >
          <span className="yf-dsheet-pill yf-ssheet-pill" aria-hidden="true" />
        </div>

        {!hideHeader && (
          <header
            className="yf-dsheet-head yf-ssheet-head"
            onPointerDown={(e) => beginDrag(e, "header")}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <div className="yf-dsheet-title-wrap">
              <h2>{title}</h2>
              {subtitle && <small>{subtitle}</small>}
            </div>
            <div className="yf-dsheet-head-right">
              {headerActions}
              <button
                type="button"
                className="yf-dsheet-close"
                onClick={requestClose}
                aria-label={isAr ? "إغلاق" : "Close"}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </header>
        )}

        <div
          ref={bodyRef}
          className="yf-dsheet-body yf-ssheet-body"
          onPointerDown={(e) => beginDrag(e, "body")}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {children}
        </div>

        {footer && (
          <footer className="yf-dsheet-footer yf-ssheet-footer">{footer}</footer>
        )}
      </section>
    </div>
  );

  if (typeof document !== "undefined" && document.body) {
    return createPortal(sheetNode, document.body);
  }
  return sheetNode;
}
