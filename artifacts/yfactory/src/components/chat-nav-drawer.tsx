import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import {
  ChevronDown,
  Clapperboard,
  FolderKanban,
  KeyRound,
  LayoutGrid,
  MessageSquare,
  Mic,
  MoreVertical,
  Pin,
  Plus,
  Search,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { useModalHistory } from "@/hooks/use-modal-history";
import { BACK_PRIORITY } from "@/lib/platform/backStack";
import type { ChatConversationSummary } from "@/lib/chatApi";
import type { ChatUiStrings } from "@/lib/chatUiStrings";
import { UserAvatar } from "@/components/user-avatar";
import "./chat-nav-drawer.css";

export type ChatNavView = "chat" | "projects" | "yapps" | "ynotes" | "ymotion";

export type ChatNavDrawerProps = {
  open: boolean;
  dir: "rtl" | "ltr";
  locale: string;
  activeView: ChatNavView;
  projectsCount: number;
  miniAppsCount?: number;
  notesCount?: number;
  ymotionCount?: number;
  conversations: ChatConversationSummary[];
  loadingConvs: boolean;
  activeConvId: string | null;
  ui: ChatUiStrings;
  userDisplayName: string;
  userEmail: string;
  userPhotoUrl?: string | null;
  formatRelTime: (ts: number) => string;
  onClose: () => void;
  onSelectConversations: () => void;
  onSelectProjects: () => void;
  onSelectYApps?: () => void;
  onSelectYNotes?: () => void;
  onSelectYMotion?: () => void;
  onOpenSettings?: () => void;
  onOpenApiKeys?: () => void;
  onOpenSkills?: () => void;
  shellRef?: RefObject<HTMLElement | null>;
  onSelectConversation: (convId: string) => void;
  onOpenConvMenu: (e: ReactMouseEvent<HTMLButtonElement>, convId: string) => void;
  onNewConversation: () => void;
};

const OPEN_MS = 240;
const CLOSE_MS = 220;
const DISMISS_DISTANCE_PX = 84;
const DISMISS_VELOCITY_PX_MS = 0.42;
const PUSH_FACTOR = 0.24;

type DrawerConvRowProps = {
  conv: ChatConversationSummary;
  isActive: boolean;
  timeLabel: string;
  moreOptsLabel: string;
  onOpen: (convId: string) => void;
  onOpenMenu: (e: ReactMouseEvent<HTMLButtonElement>, convId: string) => void;
};

const DrawerConvRow = memo(function DrawerConvRow({
  conv,
  isActive,
  timeLabel,
  moreOptsLabel,
  onOpen,
  onOpenMenu,
}: DrawerConvRowProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      className={`yf-drawer-conv-row ${isActive ? "is-active" : ""}`}
      onClick={() => onOpen(conv.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(conv.id);
        }
      }}
      data-testid={`drawer-conv-${conv.id}`}
    >
      <div className="yf-drawer-conv-main">
        <span className="yf-drawer-conv-title" dir="auto">
          {conv.title}
        </span>
        <span className="yf-drawer-conv-meta">
          {conv.projectName && (
            <span className="yf-drawer-conv-project" dir="auto">
              {conv.projectName}
            </span>
          )}
          <span className="yf-drawer-conv-time">{timeLabel}</span>
        </span>
      </div>
      <button
        type="button"
        className="yf-drawer-conv-more"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onOpenMenu(e, conv.id);
        }}
        aria-label={moreOptsLabel}
        data-testid={`drawer-conv-more-${conv.id}`}
      >
        <MoreVertical size={16} aria-hidden="true" />
      </button>
    </div>
  );
});

export default function ChatNavDrawer({
  open,
  dir,
  locale,
  activeView,
  projectsCount,
  miniAppsCount = 0,
  notesCount = 0,
  ymotionCount = 0,
  conversations,
  loadingConvs,
  activeConvId,
  ui,
  userDisplayName,
  userEmail,
  userPhotoUrl,
  formatRelTime,
  onClose,
  onSelectConversations,
  onSelectProjects,
  onSelectYApps,
  onSelectYNotes,
  onSelectYMotion,
  onOpenSettings,
  onOpenApiKeys,
  onOpenSkills,
  shellRef,
  onSelectConversation,
  onOpenConvMenu,
  onNewConversation,
}: ChatNavDrawerProps) {
  const isRtl = dir === "rtl";
  const normLocale = locale.toLowerCase();
  const isAr = normLocale.startsWith("ar");
  const isFr = normLocale.startsWith("fr");
  const tr = useCallback(
    (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en),
    [isAr, isFr],
  );

  const [rendered, setRendered] = useState(open);
  const [phase, setPhase] = useState<"entering" | "open" | "closing">(
    open ? "entering" : "closing",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [pinnedExpanded, setPinnedExpanded] = useState(true);

  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  // Horizontal swipe-to-dismiss state
  const pointerIdRef = useRef<number | null>(null);
  const dragActiveRef = useRef(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const lastXRef = useRef(0);
  const lastTimeRef = useRef(0);
  const velocityRef = useRef(0);
  const dragOffsetRef = useRef(0);

  const closedTransform = isRtl
    ? "translate3d(100%, 0, 0)"
    : "translate3d(-100%, 0, 0)";

  const clearTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const applyShellPush = useCallback(
    (progressOpen: number, isDragging: boolean) => {
      const shell = shellRef?.current;
      if (!shell) return;
      if (progressOpen <= 0.001) {
        shell.style.transition = isDragging
          ? "none"
          : `transform ${CLOSE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        shell.style.transform = "";
        return;
      }
      const width = panelRef.current?.offsetWidth || 300;
      const pushPx = Math.round(width * PUSH_FACTOR * progressOpen * (isRtl ? -1 : 1));
      shell.style.transition = isDragging
        ? "none"
        : `transform ${OPEN_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      shell.style.transform = `translate3d(${pushPx}px, 0, 0)`;
    },
    [isRtl, shellRef],
  );

  const applyDragTransform = useCallback(
    (offsetX: number, isDragging: boolean) => {
      const panel = panelRef.current;
      const backdrop = backdropRef.current;
      const width = panel?.offsetWidth || 300;
      const progress = Math.max(0, Math.min(1, Math.abs(offsetX) / width));
      if (panel) {
        panel.classList.toggle("is-dragging", isDragging);
        panel.style.transform = `translate3d(${Math.round(offsetX)}px, 0, 0)`;
      }
      if (backdrop && isDragging) {
        backdrop.style.opacity = String(1 - progress * 0.72);
      } else if (backdrop && !isDragging) {
        backdrop.style.opacity = "";
      }
      applyShellPush(1 - progress, isDragging);
    },
    [applyShellPush],
  );

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    clearTimers();
    setPhase("closing");

    const panel = panelRef.current;
    const backdrop = backdropRef.current;
    if (panel) {
      panel.classList.remove("is-dragging");
      panel.style.transform = closedTransform;
    }
    if (backdrop) {
      backdrop.style.opacity = "0";
    }
    applyShellPush(0, false);

    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      const shell = shellRef?.current;
      if (shell) {
        shell.style.transition = "";
        shell.style.transform = "";
      }
      setRendered(false);
      onCloseRef.current();
    }, CLOSE_MS);
  }, [applyShellPush, clearTimers, closedTransform, shellRef]);

  useModalHistory(open, requestClose, { priority: BACK_PRIORITY.drawer, kind: "drawer" });

  useEffect(() => {
    if (open) {
      clearTimers();
      closingRef.current = false;
      dragOffsetRef.current = 0;
      setRendered(true);
      setPhase("entering");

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
          applyShellPush(1, false);
        });
      });
    } else if (rendered && !closingRef.current) {
      closingRef.current = true;
      clearTimers();
      setPhase("closing");
      const panel = panelRef.current;
      const backdrop = backdropRef.current;
      if (panel) {
        panel.classList.remove("is-dragging");
        panel.style.transform = closedTransform;
      }
      if (backdrop) {
        backdrop.style.opacity = "0";
      }
      applyShellPush(0, false);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        const shell = shellRef?.current;
        if (shell) {
          shell.style.transition = "";
          shell.style.transform = "";
        }
        setRendered(false);
      }, CLOSE_MS);
    }
  }, [open, rendered, applyShellPush, clearTimers, closedTransform, shellRef]);

  useEffect(() => {
    if (!rendered) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        requestClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rendered, requestClose]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const onPanelPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (closingRef.current) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (
      e.target instanceof HTMLElement &&
      e.target.closest("input, textarea, select")
    ) {
      return;
    }
    pointerIdRef.current = e.pointerId;
    dragActiveRef.current = false;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    lastXRef.current = e.clientX;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
    dragOffsetRef.current = 0;
  };

  const onPanelPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (pointerIdRef.current !== e.pointerId || closingRef.current) return;
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    // Closing direction: LTR swipes left (dx < 0), RTL swipes right (dx > 0)
    const closingDelta = isRtl ? dx : -dx;

    if (!dragActiveRef.current) {
      if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
        pointerIdRef.current = null;
        return;
      }
      if (closingDelta > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        dragActiveRef.current = true;
        startXRef.current = e.clientX;
        lastXRef.current = e.clientX;
        lastTimeRef.current = performance.now();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      } else {
        return;
      }
    }

    const now = performance.now();
    const dt = Math.max(1, now - lastTimeRef.current);
    const step = isRtl ? e.clientX - lastXRef.current : lastXRef.current - e.clientX;
    velocityRef.current = step / dt;
    lastXRef.current = e.clientX;
    lastTimeRef.current = now;

    const rawDelta = e.clientX - startXRef.current;
    const clamped = isRtl ? Math.max(0, rawDelta) : Math.min(0, rawDelta);
    dragOffsetRef.current = clamped;
    applyDragTransform(clamped, true);
  };

  const onPanelPointerEnd = (e: ReactPointerEvent<HTMLElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    const wasDragging = dragActiveRef.current;
    pointerIdRef.current = null;
    dragActiveRef.current = false;

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (!wasDragging || closingRef.current) return;

    const dist = Math.abs(dragOffsetRef.current);
    if (
      dist > DISMISS_DISTANCE_PX ||
      (velocityRef.current > DISMISS_VELOCITY_PX_MS && dist > 24)
    ) {
      requestClose();
    } else {
      dragOffsetRef.current = 0;
      applyDragTransform(0, false);
    }
  };

  const filteredConvs = useMemo(() => {
    const q = deferredSearchQuery.trim().toLocaleLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLocaleLowerCase().includes(q) ||
        c.lastMessagePreview.toLocaleLowerCase().includes(q) ||
        (c.projectName ?? "").toLocaleLowerCase().includes(q),
    );
  }, [conversations, deferredSearchQuery]);

  const pinnedConvs = useMemo(
    () => filteredConvs.filter((c) => c.pinned),
    [filteredConvs],
  );
  const recentConvs = useMemo(
    () => filteredConvs.filter((c) => !c.pinned),
    [filteredConvs],
  );

  const handleOpenConv = useCallback(
    (convId: string) => {
      onSelectConversation(convId);
      requestClose();
    },
    [onSelectConversation, requestClose],
  );

  if (!rendered) return null;

  const primaryName = userDisplayName.trim() || userEmail.split("@")[0] || "YFactory";

  return (
    <div
      ref={backdropRef}
      className={`yf-nav-drawer-backdrop is-${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label={tr("قائمة التنقل", "Menu de navigation", "Navigation menu")}
      dir={dir}
      data-testid="chat-nav-drawer"
      style={{
        transitionDuration: `${phase === "closing" ? CLOSE_MS : OPEN_MS}ms`,
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          requestClose();
        }
      }}
    >
      <aside
        ref={panelRef}
        data-pb-surface="drawer"
        className={`yf-nav-drawer-panel is-${phase} ${isRtl ? "is-rtl" : "is-ltr"}`}
        style={{
          transitionDuration: `${phase === "closing" ? CLOSE_MS : OPEN_MS}ms`,
        }}
        onPointerDown={onPanelPointerDown}
        onPointerMove={onPanelPointerMove}
        onPointerUp={onPanelPointerEnd}
        onPointerCancel={onPanelPointerEnd}
      >
        <div className="yf-drawer-header">
          <div className="yf-drawer-brand">
            <span className="yf-drawer-brand-mark" aria-hidden="true">
              Y
            </span>
            <span className="yf-drawer-brand-name">YFactory</span>
          </div>
          <button
            type="button"
            className="yf-drawer-close-btn"
            onClick={requestClose}
            aria-label={tr("إغلاق القائمة", "Fermer le menu", "Close menu")}
            data-testid="button-close-nav-drawer"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="yf-drawer-top-cta-wrap">
          <button
            type="button"
            className="yf-drawer-new-btn"
            onClick={() => {
              onNewConversation();
              requestClose();
            }}
            data-testid="button-drawer-new-conversation"
          >
            <Plus size={17} aria-hidden="true" />
            <span>
              {tr("محادثة جديدة", "Nouvelle discussion", "New chat")}
            </span>
          </button>
        </div>

        <nav className="yf-drawer-nav" aria-label={tr("التنقل الرئيسي", "Navigation principale", "Main navigation")}>
          <button
            type="button"
            className={`yf-drawer-nav-item ${activeView === "chat" ? "is-active" : ""}`}
            onClick={() => {
              onSelectConversations();
              requestClose();
            }}
            data-testid="drawer-nav-conversations"
          >
            <MessageSquare size={18} aria-hidden="true" />
            <span className="yf-drawer-nav-label">
              {tr("المحادثات", "Conversations", "Conversations")}
            </span>
          </button>

          <button
            type="button"
            className={`yf-drawer-nav-item ${activeView === "projects" ? "is-active" : ""}`}
            onClick={() => {
              onSelectProjects();
              requestClose();
            }}
            data-testid="drawer-nav-projects"
          >
            <FolderKanban size={18} aria-hidden="true" />
            <span className="yf-drawer-nav-label">
              {tr("المشاريع", "Projets", "Projects")}
            </span>
            <span className="yf-drawer-nav-badge" data-testid="drawer-projects-count">
              {projectsCount}
            </span>
          </button>

          {onSelectYApps && (
            <button
              type="button"
              className={`yf-drawer-nav-item ${activeView === "yapps" ? "is-active" : ""}`}
              onClick={() => {
                onSelectYApps();
                requestClose();
              }}
              data-testid="drawer-nav-yapps"
            >
              <LayoutGrid size={18} aria-hidden="true" />
              <span className="yf-drawer-nav-label">
                {tr("تطبيقاتي (YApps)", "Mes mini-apps (YApps)", "My Mini-Apps (YApps)")}
              </span>
              <span className="yf-drawer-nav-badge" data-testid="drawer-yapps-count">
                {miniAppsCount}
              </span>
            </button>
          )}

          {onSelectYNotes && (
            <button
              type="button"
              className={`yf-drawer-nav-item ${activeView === "ynotes" ? "is-active" : ""}`}
              onClick={() => {
                onSelectYNotes();
                requestClose();
              }}
              data-testid="drawer-nav-ynotes"
            >
              <Mic size={18} aria-hidden="true" />
              <span className="yf-drawer-nav-label">
                {tr("الملاحظات الصوتية (YNotes)", "Notes vocales (YNotes)", "Voice & Notes (YNotes)")}
              </span>
              <span className="yf-drawer-nav-badge" data-testid="drawer-ynotes-count">
                {notesCount}
              </span>
            </button>
          )}

          {onSelectYMotion && (
            <button
              type="button"
              className={`yf-drawer-nav-item ${activeView === "ymotion" ? "is-active" : ""}`}
              onClick={() => {
                onSelectYMotion();
                requestClose();
              }}
              data-testid="drawer-nav-ymotion"
            >
              <Clapperboard size={18} aria-hidden="true" />
              <span className="yf-drawer-nav-label">
                {tr("استوديو الفيديو (YMotion)", "Studio vidéo (YMotion)", "Video Studio (YMotion)")}
              </span>
              <span className="yf-drawer-nav-badge" data-testid="drawer-ymotion-count">
                {ymotionCount}
              </span>
            </button>
          )}
        </nav>

        <div className="yf-drawer-search-wrap">
          <div className="yf-drawer-search-box">
            <Search size={15} className="yf-drawer-search-icon" aria-hidden="true" />
            <input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={ui.searchConvs}
              aria-label={ui.searchConvs}
              data-testid="input-drawer-search"
            />
            {searchQuery && (
              <button
                type="button"
                className="yf-drawer-search-clear"
                onClick={() => setSearchQuery("")}
                aria-label={ui.cancel}
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="yf-drawer-scroll">
          {loadingConvs && conversations.length === 0 ? (
            <div className="yf-drawer-empty" role="status">
              <span>{ui.loadingConvs}</span>
            </div>
          ) : filteredConvs.length === 0 ? (
            <div className="yf-drawer-empty">
              <span>{searchQuery.trim() ? ui.noResults : ui.noConvs}</span>
            </div>
          ) : (
            <>
              {pinnedConvs.length > 0 && (
                <section className="yf-drawer-section">
                  <button
                    type="button"
                    className="yf-drawer-section-toggle"
                    onClick={() => setPinnedExpanded((prev) => !prev)}
                    aria-expanded={pinnedExpanded}
                    data-testid="drawer-pinned-toggle"
                  >
                    <span className="yf-drawer-section-title">
                      <Pin size={12} aria-hidden="true" />
                      <span>{tr("مثبّتة", "Épinglés", "Pinned")}</span>
                      <span className="yf-drawer-section-count">{pinnedConvs.length}</span>
                    </span>
                    <ChevronDown
                      size={14}
                      className={`yf-drawer-section-chevron ${pinnedExpanded ? "is-open" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                  {pinnedExpanded && (
                    <div className="yf-drawer-conv-list">
                      {pinnedConvs.map((conv) => (
                        <DrawerConvRow
                          key={conv.id}
                          conv={conv}
                          isActive={activeView === "chat" && conv.id === activeConvId}
                          timeLabel={formatRelTime(conv.updatedAt)}
                          moreOptsLabel={ui.moreOpts}
                          onOpen={handleOpenConv}
                          onOpenMenu={onOpenConvMenu}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}

              {recentConvs.length > 0 && (
                <section className="yf-drawer-section">
                  <div className="yf-drawer-section-head">
                    <span>{tr("الأخيرة", "Récents", "Recent")}</span>
                  </div>
                  <div className="yf-drawer-conv-list">
                    {recentConvs.map((conv) => (
                      <DrawerConvRow
                        key={conv.id}
                        conv={conv}
                        isActive={activeView === "chat" && conv.id === activeConvId}
                        timeLabel={formatRelTime(conv.updatedAt)}
                        moreOptsLabel={ui.moreOpts}
                        onOpen={handleOpenConv}
                        onOpenMenu={onOpenConvMenu}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        <footer className="yf-drawer-footer">
          {(onOpenSettings || onOpenApiKeys || onOpenSkills) && (
            <div
              className="yf-drawer-footer-links"
              role="group"
              aria-label={tr("الإعدادات والأدوات", "Paramètres et outils", "Settings and tools")}
            >
              {onOpenSettings && (
                <button
                  type="button"
                  className="yf-drawer-footer-link"
                  onClick={() => {
                    onOpenSettings();
                    requestClose();
                  }}
                  data-testid="drawer-footer-settings"
                >
                  <Settings size={15} aria-hidden="true" />
                  <span>{tr("الإعدادات", "Paramètres", "Settings")}</span>
                </button>
              )}
              {onOpenApiKeys && (
                <button
                  type="button"
                  className="yf-drawer-footer-link"
                  onClick={() => {
                    onOpenApiKeys();
                    requestClose();
                  }}
                  data-testid="drawer-footer-apikeys"
                >
                  <KeyRound size={15} aria-hidden="true" />
                  <span>{tr("مفاتيح API", "Clés API", "API Keys")}</span>
                </button>
              )}
              {onOpenSkills && (
                <button
                  type="button"
                  className="yf-drawer-footer-link"
                  onClick={() => {
                    onOpenSkills();
                    requestClose();
                  }}
                  data-testid="drawer-footer-skills"
                >
                  <Sparkles size={15} aria-hidden="true" />
                  <span>{tr("المهارات", "Skills", "Skills")}</span>
                </button>
              )}
            </div>
          )}

          <div className="yf-drawer-user">
            <UserAvatar
              photoURL={userPhotoUrl}
              displayName={userDisplayName}
              email={userEmail}
              imgClassName="yf-drawer-avatar-img"
              fallbackClassName="yf-drawer-avatar-fallback"
            />
            <div className="yf-drawer-user-meta">
              <strong dir="auto">{primaryName}</strong>
              {userEmail && <small dir="ltr">{userEmail}</small>}
            </div>
          </div>
        </footer>
      </aside>
    </div>
  );
}
