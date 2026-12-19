import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Pin,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteMiniApp,
  listMiniApps,
  MINIAPP_STARTER_PROMPTS,
  pickStarterPrompt,
  togglePinMiniApp,
  type MiniAppCategory,
  type MiniAppRecord,
} from "@/lib/miniapps";

export type MiniAppsShelfProps = {
  locale: string;
  onBack: () => void;
  onLaunchApp: (app: MiniAppRecord) => void;
  onEditAppWithAi: (app: MiniAppRecord) => void;
  onCreateWithPrompt: (prompt: string) => void;
  refreshSignal?: number;
};

function categoryLabel(category: MiniAppCategory, locale: string): string {
  const lower = locale.toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  switch (category) {
    case "finance":
      return isAr ? "مالية" : isFr ? "Finance" : "Finance";
    case "productivity":
      return isAr ? "إنتاجية" : isFr ? "Productivité" : "Productivity";
    case "study":
      return isAr ? "دراسة" : isFr ? "Études" : "Study";
    case "creative":
      return isAr ? "إبداع" : isFr ? "Créatif" : "Creative";
    case "utility":
      return isAr ? "أداة" : isFr ? "Utilitaire" : "Utility";
    default:
      return isAr ? "أخرى" : isFr ? "Autre" : "Other";
  }
}

function formatUpdatedTime(ts: number, locale: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const lower = locale.toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  if (diffSec < 60) return isAr ? "الآن" : isFr ? "À l’instant" : "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return isAr ? `منذ ${diffMin} د` : isFr ? `il y a ${diffMin} min` : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return isAr ? `منذ ${diffHr} س` : isFr ? `il y a ${diffHr} h` : `${diffHr}h ago`;
  }
  const diffDay = Math.floor(diffHr / 24);
  return isAr ? `منذ ${diffDay} ي` : isFr ? `il y a ${diffDay} j` : `${diffDay}d ago`;
}

export default function MiniAppsShelf({
  locale,
  onBack,
  onLaunchApp,
  onEditAppWithAi,
  onCreateWithPrompt,
  refreshSignal = 0,
}: MiniAppsShelfProps) {
  const [apps, setApps] = useState<MiniAppRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [newIdea, setNewIdea] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const lower = locale.toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  const dir = isAr ? "rtl" : "ltr";

  const tr = (ar: string, fr: string, en: string) =>
    isAr ? ar : isFr ? fr : en;

  const loadApps = useCallback(async () => {
    try {
      const rows = await listMiniApps();
      setApps(rows);
    } catch {
      setApps([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApps();
  }, [loadApps, refreshSignal]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (app) =>
        app.title.toLowerCase().includes(q) ||
        app.description.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q),
    );
  }, [apps, query]);

  const handleTogglePin = async (app: MiniAppRecord) => {
    try {
      await togglePinMiniApp(app.id);
      await loadApps();
    } catch {
      // ignore
    }
  };

  const handleDelete = async (app: MiniAppRecord) => {
    try {
      await deleteMiniApp(app.id);
      setDeletingId(null);
      await loadApps();
    } catch {
      // ignore
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newIdea.trim();
    if (!cleaned) return;
    setNewIdea("");
    const prefix = tr(
      "أنشئ لي تطبيقاً مصغّراً (Mini-App) تفاعلياً يعمل أوفلاين باللغة العربية RTL باستخدام window.YApp:\n",
      "Crée une mini-application mobile interactive hors ligne utilisant window.YApp :\n",
      "Build me a mobile-first offline interactive mini-app using window.YApp.get/set:\n",
    );
    onCreateWithPrompt(`${prefix}${cleaned}`);
  };

  return (
    <div
      dir={dir}
      data-testid="miniapps-shelf-view"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        maxWidth: "100%",
        minWidth: 0,
        background: "#1B1B1A",
        color: "#f4f4f5",
        overflowY: "auto",
        overflowX: "hidden",
      }}
    >
      {/* Header */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          display: "flex",
          alignItems: "center",
          gap: 10,
          paddingTop: "calc(10px + var(--yf-safe-top, env(safe-area-inset-top, 0px)))",
          paddingRight: 14,
          paddingBottom: 10,
          paddingLeft: 14,
          background: "#1B1B1A",
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
        }}
      >
        <button
          type="button"
          onClick={onBack}
          aria-label={tr("رجوع إلى المحادثة", "Retour au chat", "Back to chat")}
          data-testid="miniapps-shelf-back"
          style={{
            minWidth: 40,
            minHeight: 40,
            borderRadius: 10,
            border: "1px solid rgba(255, 255, 255, 0.1)",
            background: "rgba(255, 255, 255, 0.04)",
            color: "#f4f4f5",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          <ArrowLeft
            size={18}
            className="rtl:rotate-180"
            aria-hidden="true"
          />
        </button>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1
            style={{
              margin: 0,
              fontSize: 16,
              fontWeight: 600,
              lineHeight: 1.2,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {tr("تطبيقاتي المصغّرة (YApps)", "Mes mini-apps (YApps)", "My Mini-Apps (YApps)")}
          </h1>
          <p
            style={{
              margin: "2px 0 0",
              fontSize: 12,
              color: "rgba(255, 255, 255, 0.58)",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {tr(
              "تطبيقات شخصية أوفلاين ومعزولة بالكامل على جهازك",
              "Mini-apps personnelles hors ligne et isolées",
              "Offline, sandboxed personal tools on your device",
            )}
          </p>
        </div>
        <span
          style={{
            fontSize: 12,
            padding: "4px 9px",
            borderRadius: 999,
            border: "1px solid rgba(255, 255, 255, 0.12)",
            color: "rgba(255, 255, 255, 0.78)",
            flexShrink: 0,
          }}
        >
          {apps.length}
        </span>
      </header>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 16,
          padding: "14px",
          paddingBottom: "max(28px, env(safe-area-inset-bottom))",
          maxWidth: 900,
          width: "100%",
          marginInline: "auto",
          minWidth: 0,
        }}
      >
        {/* Quick Create New Mini-App */}
        <section
          style={{
            borderRadius: 14,
            border: "1px solid rgba(255, 255, 255, 0.1)",
            background: "rgba(255, 255, 255, 0.03)",
            padding: 12,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <form
            onSubmit={handleCreateSubmit}
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "stretch",
            }}
          >
            <input
              type="text"
              value={newIdea}
              onChange={(e) => setNewIdea(e.target.value)}
              dir="auto"
              placeholder={tr(
                "صف أي أداة تريد بناءها (مثال: حاسبة ميزانية، مؤقت دراسة...)",
                "Décris un mini-outil (ex: budget, minuteur d’étude…)",
                "Describe a mini-app to build (e.g. budget tracker, study timer…)",
              )}
              data-testid="input-new-miniapp-idea"
              style={{
                flex: "1 1 200px",
                minWidth: 0,
                minHeight: 42,
                borderRadius: 10,
                border: "1px solid rgba(255, 255, 255, 0.12)",
                background: "rgba(0, 0, 0, 0.25)",
                color: "#f4f4f5",
                paddingInline: 12,
                fontSize: 16,
              }}
            />
            <button
              type="submit"
              disabled={!newIdea.trim()}
              data-testid="button-create-new-miniapp"
              style={{
                minHeight: 42,
                paddingInline: 14,
                borderRadius: 10,
                border: 0,
                background: newIdea.trim() ? "#eab32e" : "rgba(255,255,255,0.08)",
                color: newIdea.trim() ? "#1B1B1A" : "rgba(255,255,255,0.45)",
                fontSize: 13.5,
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                cursor: newIdea.trim() ? "pointer" : "not-allowed",
                flexShrink: 0,
                touchAction: "manipulation",
              }}
            >
              <Plus size={16} aria-hidden="true" />
              <span>{tr("إنشاء تطبيق", "Créer l’app", "Create Mini-App")}</span>
            </button>
          </form>

          {/* Starter Prompt Chips */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            {MINIAPP_STARTER_PROMPTS.map((starter) => {
              const localized = pickStarterPrompt(starter, locale);
              return (
                <button
                  key={starter.id}
                  type="button"
                  onClick={() => onCreateWithPrompt(localized.prompt)}
                  data-testid={`miniapp-starter-${starter.id}`}
                  style={{
                    minHeight: 40,
                    paddingInline: 11,
                    borderRadius: 999,
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    background: "rgba(255, 255, 255, 0.04)",
                    color: "#e4e4e7",
                    fontSize: 12.5,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    cursor: "pointer",
                    touchAction: "manipulation",
                  }}
                >
                  <span aria-hidden="true">{starter.icon}</span>
                  <span>{localized.title}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Search Bar */}
        {apps.length > 0 && (
          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
            }}
          >
            <Search
              size={16}
              aria-hidden="true"
              style={{
                position: "absolute",
                insetInlineStart: 12,
                color: "rgba(255, 255, 255, 0.5)",
                pointerEvents: "none",
              }}
            />
            <input
              type="search"
              inputMode="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              dir="auto"
              placeholder={tr("ابحث في تطبيقاتك...", "Rechercher…", "Search your mini-apps…")}
              data-testid="input-search-miniapps"
              style={{
                width: "100%",
                minHeight: 42,
                borderRadius: 10,
                border: "1px solid rgba(255, 255, 255, 0.1)",
                background: "rgba(255, 255, 255, 0.04)",
                color: "#f4f4f5",
                paddingInlineStart: 38,
                paddingInlineEnd: query ? 38 : 12,
                fontSize: 16,
              }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={tr("مسح البحث", "Effacer", "Clear search")}
                style={{
                  position: "absolute",
                  insetInlineEnd: 4,
                  minWidth: 36,
                  minHeight: 36,
                  borderRadius: 8,
                  border: 0,
                  background: "transparent",
                  color: "rgba(255, 255, 255, 0.65)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Shelf Grid */}
        {loading ? (
          <div
            role="status"
            style={{
              padding: 32,
              textAlign: "center",
              color: "rgba(255, 255, 255, 0.55)",
              fontSize: 13.5,
            }}
          >
            {tr("جارٍ تحميل التطبيقات...", "Chargement…", "Loading mini-apps…")}
          </div>
        ) : filteredApps.length === 0 ? (
          <div
            style={{
              borderRadius: 14,
              border: "1px dashed rgba(255, 255, 255, 0.14)",
              padding: "32px 18px",
              textAlign: "center",
              color: "rgba(255, 255, 255, 0.62)",
              fontSize: 13.5,
              lineHeight: 1.5,
            }}
          >
            {query
              ? tr(
                  "لا توجد تطبيقات مطابقة لبحثك.",
                  "Aucune mini-application correspondante.",
                  "No mini-apps match your search.",
                )
              : tr(
                  "رفّ تطبيقاتك فارغ الآن. اكتب فكرتك أعلاه أو اختر قالباً جاهزاً ليقوم YFactory ببنائه وحفظه أوفلاين.",
                  "Aucune mini-application encore. Décris ton idée ou choisis un modèle ci-dessus.",
                  "No saved mini-apps yet. Describe a tool above or tap a starter chip to build one offline.",
                )}
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
              gap: 12,
            }}
          >
            {filteredApps.map((app) => {
              const isConfirmDelete = deletingId === app.id;
              return (
                <article
                  key={app.id}
                  data-testid={`miniapp-card-${app.id}`}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                    padding: 14,
                    borderRadius: 14,
                    border:
                      app.pinned === 1
                        ? "1px solid rgba(234, 179, 46, 0.36)"
                        : "1px solid rgba(255, 255, 255, 0.1)",
                    background: "rgba(255, 255, 255, 0.03)",
                    minWidth: 0,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
                    <div
                      aria-hidden="true"
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: "rgba(255, 255, 255, 0.06)",
                        border: "1px solid rgba(255, 255, 255, 0.08)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 22,
                        flexShrink: 0,
                      }}
                    >
                      {app.icon || "🧩"}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          minWidth: 0,
                        }}
                      >
                        <h2
                          dir="auto"
                          style={{
                            margin: 0,
                            fontSize: 15,
                            fontWeight: 600,
                            lineHeight: 1.25,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            minWidth: 0,
                            flex: 1,
                          }}
                        >
                          {app.title}
                        </h2>
                        <button
                          type="button"
                          onClick={() => void handleTogglePin(app)}
                          aria-label={
                            app.pinned === 1
                              ? tr("إلغاء التثبيت", "Désépingler", "Unpin")
                              : tr("تثبيت", "Épingler", "Pin")
                          }
                          style={{
                            minWidth: 36,
                            minHeight: 36,
                            borderRadius: 8,
                            border: 0,
                            background: "transparent",
                            color:
                              app.pinned === 1
                                ? "#eab32e"
                                : "rgba(255, 255, 255, 0.45)",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        >
                          <Pin size={14} aria-hidden="true" />
                        </button>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: 6,
                          marginTop: 4,
                          fontSize: 11.5,
                          color: "rgba(255, 255, 255, 0.56)",
                        }}
                      >
                        <span
                          style={{
                            padding: "2px 7px",
                            borderRadius: 999,
                            border: "1px solid rgba(255, 255, 255, 0.12)",
                            color: "rgba(255, 255, 255, 0.78)",
                          }}
                        >
                          {categoryLabel(app.category, locale)}
                        </span>
                        <span>v{app.version}</span>
                        <span>· {formatUpdatedTime(app.updatedAt, locale)}</span>
                      </div>
                    </div>
                  </div>

                  {app.description && (
                    <p
                      dir="auto"
                      style={{
                        margin: 0,
                        fontSize: 12.5,
                        lineHeight: 1.45,
                        color: "rgba(255, 255, 255, 0.68)",
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {app.description}
                    </p>
                  )}

                  {isConfirmDelete ? (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginTop: "auto",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setDeletingId(null)}
                        style={{
                          flex: 1,
                          minHeight: 40,
                          borderRadius: 10,
                          border: "1px solid rgba(255, 255, 255, 0.14)",
                          background: "transparent",
                          color: "#f4f4f5",
                          fontSize: 12.5,
                          cursor: "pointer",
                        }}
                      >
                        {tr("إلغاء", "Annuler", "Cancel")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(app)}
                        data-testid={`miniapp-confirm-delete-${app.id}`}
                        style={{
                          flex: 1,
                          minHeight: 40,
                          borderRadius: 10,
                          border: 0,
                          background: "#dc2626",
                          color: "#ffffff",
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {tr("تأكيد الحذف", "Supprimer", "Delete")}
                      </button>
                    </div>
                  ) : (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginTop: "auto",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onLaunchApp(app)}
                        data-testid={`miniapp-launch-${app.id}`}
                        style={{
                          flex: 1,
                          minHeight: 40,
                          borderRadius: 10,
                          border: 0,
                          background: "#eab32e",
                          color: "#1B1B1A",
                          fontSize: 13,
                          fontWeight: 600,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          cursor: "pointer",
                          touchAction: "manipulation",
                        }}
                      >
                        <Play size={14} aria-hidden="true" />
                        <span>{tr("تشغيل", "Ouvrir", "Launch")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditAppWithAi(app)}
                        aria-label={tr("تعديل بالذكاء", "Modifier avec l’IA", "Edit with AI")}
                        title={tr("تعديل بالذكاء", "Modifier avec l’IA", "Edit with AI")}
                        data-testid={`miniapp-edit-${app.id}`}
                        style={{
                          minWidth: 40,
                          minHeight: 40,
                          borderRadius: 10,
                          border: "1px solid rgba(255, 255, 255, 0.12)",
                          background: "rgba(255, 255, 255, 0.04)",
                          color: "#e4e4e7",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        <Sparkles size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingId(app.id)}
                        aria-label={tr("حذف", "Supprimer", "Delete")}
                        title={tr("حذف", "Supprimer", "Delete")}
                        data-testid={`miniapp-delete-${app.id}`}
                        style={{
                          minWidth: 40,
                          minHeight: 40,
                          borderRadius: 10,
                          border: "1px solid rgba(255, 255, 255, 0.12)",
                          background: "rgba(255, 255, 255, 0.04)",
                          color: "#f87171",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
