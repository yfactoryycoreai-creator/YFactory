import { useEffect, useRef, useState } from "react";
import { GripVertical, Search } from "lucide-react";
import {
  clampFloatingHandlePosition,
  readFloatingHandlePosition,
  writeFloatingHandlePosition,
  type FloatingHandlePosition,
} from "@/lib/appPreferences";

type CircularConvSearchButtonProps = {
  locale: string;
  onOpenConversationSearch: () => void;
};

/**
 * Circular Search Button whose ONLY function is opening Conversation Search.
 * Never opens a browser, external URL, or unrelated tool.
 */
export function CircularConvSearchButton({
  locale,
  onOpenConversationSearch,
}: CircularConvSearchButtonProps) {
  const isAr = locale.toLowerCase().startsWith("ar");
  const isFr = locale.toLowerCase().startsWith("fr");
  const label = isAr
    ? "بحث المحادثات"
    : isFr
      ? "Rechercher dans les discussions"
      : "Search conversations";

  return (
    <button
      type="button"
      className="yf-circular-search-btn"
      onClick={onOpenConversationSearch}
      aria-label={label}
      title={label}
      data-testid="button-chat-search-circle"
    >
      <Search size={17} aria-hidden="true" />
    </button>
  );
}

type FloatingDragHandleProps = {
  locale: string;
};

/**
 * Independent Floating Drag Handle:
 * - Drag-ONLY utility (never opens browser, never triggers search or any tool).
 * - Persists its docked edge position across sessions.
 * - Snaps cleanly to the left/right safe edge so it never covers content or buttons.
 * - Uses touch-action: none ONLY on the handle itself so page scrolling and long-press
 *   text selection everywhere else remain 100% unaffected.
 */
export function FloatingDragHandle({ locale }: FloatingDragHandleProps) {
  const isAr = locale.toLowerCase().startsWith("ar");
  const [pos, setPos] = useState<FloatingHandlePosition>(readFloatingHandlePosition);
  const [dragging, setDragging] = useState(false);
  const pointerIdRef = useRef<number | null>(null);
  const startOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  useEffect(() => {
    const onResize = () => {
      setPos((cur) => clampFloatingHandlePosition(cur));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    startOffsetRef.current = {
      dx: e.clientX - (rect.left + rect.width / 2),
      dy: e.clientY - (rect.top + rect.height / 2),
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(480, window.innerHeight);
    const nextX = (e.clientX - startOffsetRef.current.dx) / vw;
    const nextY = (e.clientY - startOffsetRef.current.dy) / vh;
    setPos(clampFloatingHandlePosition({ xRatio: nextX, yRatio: nextY }));
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setDragging(false);
    setPos((cur) => {
      // Dock cleanly to nearest horizontal edge so center content is never blocked
      const dockedX = cur.xRatio < 0.5 ? 0.04 : 0.96;
      return writeFloatingHandlePosition({ xRatio: dockedX, yRatio: cur.yRatio });
    });
  };

  const label = isAr ? "مقبض سحب قابل للتحريك" : "Draggable handle";

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pos.yRatio * 100)}
      title={label}
      className={`yf-floating-drag-handle${dragging ? " is-dragging" : ""}`}
      style={{
        left: `calc(${(pos.xRatio * 100).toFixed(2)}vw - 14px)`,
        top: `calc(${(pos.yRatio * 100).toFixed(2)}dvh - 24px)`,
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setPos((c) => writeFloatingHandlePosition({ xRatio: c.xRatio, yRatio: c.yRatio - 0.05 }));
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          setPos((c) => writeFloatingHandlePosition({ xRatio: c.xRatio, yRatio: c.yRatio + 0.05 }));
        }
      }}
      data-testid="floating-drag-handle"
    >
      <GripVertical size={15} aria-hidden="true" />
    </div>
  );
}