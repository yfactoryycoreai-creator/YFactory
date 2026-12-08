import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

type DraggableBottomSheetProps = {
  open: boolean;
  title: string;
  subtitle?: string;
  dir?: "rtl" | "ltr";
  locale?: string;
  testId?: string;
  initialHeight?: "compact" | "tall";
  hideHeader?: boolean;
  headerActions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
};

let activeSheetLocks = 0;
let prevHtmlOverflow = "";
let prevBodyOverflow = "";
let prevBodyTouchAction = "";

function lockBackgroundScroll(): void {
  if (typeof document === "undefined") return;
  if (activeSheetLocks === 0) {
    prevHtmlOverflow = document.documentElement.style.overflow;
    prevBodyOverflow = document.body.style.overflow;
    prevBodyTouchAction = document.body.style.touchAction;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "none";
  }
  activeSheetLocks += 1;
}

function unlockBackgroundScroll(): void {
  if (typeof document === "undefined") return;
  activeSheetLocks = Math.max(0, activeSheetLocks - 1);
  if (activeSheetLocks === 0) {
    document.documentElement.style.overflow = prevHtmlOverflow;
    document.body.style.overflow = prevBodyOverflow;
    document.body.style.touchAction = prevBodyTouchAction;
  }
}

function resolveHandleTooltip(locale?: string): string {
  const raw = (
    locale ||
    (typeof document !== "undefined" ? document.documentElement.lang : "") ||
    "en"
  )
    .trim()
    .toLowerCase();
  if (raw.startsWith("fr")) return "Poignée de déplacement";
  if (raw.startsWith("ar")) return "مقبض السحب";
  if (raw.startsWith("es")) return "Controlador de arrastre";
  if (raw.startsWith("de")) return "Ziehgriff";
  if (raw.startsWith("it")) return "Maniglia di trascinamento";
  if (raw.startsWith("pt")) return "Alça de arrastar";
  if (raw.startsWith("tr")) return "Sürükleme tutamacı";
  return "Drag handle";
}

function getSnapHeights(initialHeight: "compact" | "tall") {
  const vh = typeof window !== "undefined" ? window.innerHeight : 760;
  const compact = Math.round(
    Math.max(320, Math.min(vh * (initialHeight === "tall" ? 0.74 : 0.56), vh - 110)),
  );
  const expanded = Math.round(Math.min(vh * 0.96, vh - 18));
  const minDrag = Math.round(Math.max(220, vh * 0.34));
  return { vh, compact, expanded, minDrag };
}

/**
 * Native-grade 60fps Resizable & Draggable Bottom Sheet:
 * - Real 1:1 LIVE HEIGHT STRETCHING under the user's finger from compact (~56dvh) up to full screen (~96dvh).
 * - Dragging down shrinks smoothly and dismisses cleanly when swiped past threshold.
 * - Long-pressing the grabber pill displays the crisp tooltip ("Poignée de déplacement" / "مقبض السحب" / "Drag handle").
 * - 100% solid opaque backdrop with zero blur and full background scroll/touch lock.
 */
export default function DraggableBottomSheet({
  open,
  title,
  subtitle,
  dir = "ltr",
  locale,
  testId,
  initialHeight = "compact",
  hideHeader = false,
  headerActions,
  onClose,
  children,
  footer,
}: DraggableBottomSheetProps) {
  const [expanded, setExpanded] = useState(initialHeight === "tall");
  const [tooltipVisible, setTooltipVisible] = useState(false);

  const panelRef = useRef<HTMLElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const startHeightRef = useRef(440);
  const currentHeightRef = useRef(440);
  const currentTranslateRef = useRef(0);
  const lastYRef = useRef(0);
  const lastTimeRef = useRef(0);
  const velocityRef = useRef(0);
  const movedRef = useRef(false);
  const closingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const hideTooltipTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (hideTooltipTimerRef.current !== null) {
      window.clearTimeout(hideTooltipTimerRef.current);
      hideTooltipTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const snapToHeight = (targetExpanded: boolean) => {
    const snaps = getSnapHeights(initialHeight);
    const targetH = targetExpanded ? snaps.expanded : snaps.compact;
    currentHeightRef.current = targetH;
    currentTranslateRef.current = 0;
    setExpanded(targetExpanded);
    const panel = panelRef.current;
    if (panel) {
      panel.classList.remove("is-dragging", "is-closing");
      panel.style.height = `${targetH}px`;
      panel.style.transform = "translate3d(0, 0, 0)";
    }
  };

  useEffect(() => {
    if (!open) return;
    closingRef.current = false;
    setTooltipVisible(false);
    lockBackgroundScroll();

    const snaps = getSnapHeights(initialHeight);
    const startH = initialHeight === "tall" ? snaps.compact : snaps.compact;
    currentHeightRef.current = startH;
    currentTranslateRef.current = 0;
    setExpanded(false);

    const panel = panelRef.current;
    if (panel) {
      panel.classList.remove("is-dragging", "is-closing");
      panel.style.height = `${startH}px`;
      panel.style.transform = "translate3d(0, 0, 0)";
    }

    const onResize = () => {
      const nextSnaps = getSnapHeights(initialHeight);
      const nextH = expanded ? nextSnaps.expanded : nextSnaps.compact;
      currentHeightRef.current = nextH;
      if (panelRef.current) {
        panelRef.current.style.height = `${nextH}px`;
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimers();
      unlockBackgroundScroll();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, initialHeight, onClose]);

  if (!open) return null;

  const tooltipText = resolveHandleTooltip(locale);
  const isAr = (
    locale ||
    (typeof document !== "undefined" ? document.documentElement.lang : "")
  )
    .toLowerCase()
    .startsWith("ar");

  const smoothClose = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setTooltipVisible(false);
    const panel = panelRef.current;
    if (panel) {
      panel.classList.remove("is-dragging");
      panel.classList.add("is-closing");
      panel.style.transform = "translate3d(0, 105%, 0)";
      closeTimerRef.current = window.setTimeout(() => {
        onClose();
      }, 175);
    } else {
      onClose();
    }
  };

  const flushFrame = () => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const panel = panelRef.current;
      if (!panel) return;
      panel.style.height = `${Math.round(currentHeightRef.current)}px`;
      panel.style.transform = `translate3d(0, ${Math.round(currentTranslateRef.current)}px, 0)`;
    });
  };

  const handleDragStart = (
    e: React.PointerEvent<HTMLElement>,
    allowLongPressTooltip: boolean,
  ) => {
    if (closingRef.current) return;
    if (
      e.target instanceof HTMLElement &&
      e.target.closest("button, a, input, textarea")
    ) {
      return;
    }
    e.stopPropagation();
    pointerIdRef.current = e.pointerId;
    startYRef.current = e.clientY;
    lastYRef.current = e.clientY;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
    movedRef.current = false;

    const panel = panelRef.current;
    const measuredH = panel
      ? panel.getBoundingClientRect().height
      : getSnapHeights(initialHeight).compact;
    startHeightRef.current = measuredH;
    currentHeightRef.current = measuredH;
    currentTranslateRef.current = 0;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (panel) {
      panel.classList.add("is-dragging");
    }

    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (hideTooltipTimerRef.current !== null) {
      window.clearTimeout(hideTooltipTimerRef.current);
      hideTooltipTimerRef.current = null;
    }

    if (allowLongPressTooltip) {
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        if (!movedRef.current && pointerIdRef.current !== null) {
          setTooltipVisible(true);
          try {
            navigator.vibrate?.(12);
          } catch {
            // ignore
          }
        }
      }, 280);
    }
  };

  const handleDragMove = (e: React.PointerEvent<HTMLElement>) => {
    if (pointerIdRef.current !== e.pointerId || closingRef.current) return;
    e.stopPropagation();

    const now = performance.now();
    const rawDelta = e.clientY - startYRef.current;
    const dt = Math.max(1, now - lastTimeRef.current);
    velocityRef.current = (e.clientY - lastYRef.current) / dt;
    lastYRef.current = e.clientY;
    lastTimeRef.current = now;

    if (Math.abs(rawDelta) > 6) {
      movedRef.current = true;
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (tooltipVisible) setTooltipVisible(false);
    }

    const snaps = getSnapHeights(initialHeight);
    // Live 1:1 height stretching upward and shrinking downward
    const desiredHeight = startHeightRef.current - rawDelta;

    if (desiredHeight >= snaps.minDrag) {
      currentHeightRef.current = Math.min(snaps.expanded, desiredHeight);
      currentTranslateRef.current = 0;
    } else {
      // Below minDrag height, smoothly slide panel downward toward dismissal
      currentHeightRef.current = snaps.minDrag;
      currentTranslateRef.current = Math.min(
        snaps.vh,
        snaps.minDrag - desiredHeight,
      );
    }
    flushFrame();
  };

  const handleDragEnd = (
    e: React.PointerEvent<HTMLElement>,
    isGrabberTap: boolean,
  ) => {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const panel = panelRef.current;
    if (panel) {
      panel.classList.remove("is-dragging");
    }

    const vel = velocityRef.current;
    const wasMoved = movedRef.current;
    const snaps = getSnapHeights(initialHeight);
    const totalDelta = lastYRef.current - startYRef.current;

    if (!wasMoved && tooltipVisible) {
      snapToHeight(expanded);
      hideTooltipTimerRef.current = window.setTimeout(() => {
        setTooltipVisible(false);
      }, 1400);
      return;
    }

    if (!wasMoved) {
      if (isGrabberTap) {
        snapToHeight(!expanded);
      } else {
        snapToHeight(expanded);
      }
      return;
    }

    // Fast downward flick or pulled below dismiss threshold
    if (
      currentTranslateRef.current > 68 ||
      (vel > 0.65 && totalDelta > 48 && !expanded) ||
      (vel > 1.15 && totalDelta > 95)
    ) {
      smoothClose();
      return;
    }

    // Fast upward flick or stretched past midpoint -> snap to Full Extended (96dvh)
    const midpoint = (snaps.compact + snaps.expanded) / 2;
    if ((vel < -0.35 && totalDelta < -20) || currentHeightRef.current >= midpoint) {
      snapToHeight(true);
      return;
    }

    // Fast downward flick while expanded -> snap down to compact height first
    if (expanded && vel > 0.4 && totalDelta > 30) {
      snapToHeight(false);
      return;
    }

    snapToHeight(false);
  };

  return (
    <div
      className="yf-dsheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      dir={dir}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          smoothClose();
        }
      }}
      onTouchMove={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
        }
      }}
      onWheel={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
        }
      }}
      data-testid={testId}
    >
      <section
        ref={panelRef}
        className={`yf-dsheet-panel${expanded ? " is-expanded" : ""}`}
      >
        <div
          className="yf-dsheet-grab-zone"
          role="slider"
          tabIndex={0}
          aria-label={tooltipText}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={expanded ? 100 : 50}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => handleDragStart(e, true)}
          onPointerMove={handleDragMove}
          onPointerUp={(e) => handleDragEnd(e, true)}
          onPointerCancel={(e) => handleDragEnd(e, false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") {
              e.preventDefault();
              snapToHeight(true);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              if (expanded) snapToHeight(false);
              else smoothClose();
            }
          }}
          data-testid="sheet-drag-handle"
        >
          {tooltipVisible && (
            <div
              className="yf-dsheet-tooltip"
              role="tooltip"
              data-testid="sheet-drag-tooltip"
            >
              {tooltipText}
            </div>
          )}
          <span className="yf-dsheet-pill" aria-hidden="true" />
        </div>

        {!hideHeader && (
          <header
            className="yf-dsheet-head"
            onPointerDown={(e) => handleDragStart(e, false)}
            onPointerMove={handleDragMove}
            onPointerUp={(e) => handleDragEnd(e, false)}
            onPointerCancel={(e) => handleDragEnd(e, false)}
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
                onClick={smoothClose}
                aria-label={isAr ? "إغلاق" : "Close"}
              >
                <X size={17} aria-hidden="true" />
              </button>
            </div>
          </header>
        )}

        <div className="yf-dsheet-body">{children}</div>

        {footer && <footer className="yf-dsheet-footer">{footer}</footer>}
      </section>
    </div>
  );
}