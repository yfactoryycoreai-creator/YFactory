import { useMemo, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import DraggableBottomSheet from "@/components/draggable-bottom-sheet";
import "./app-select.css";

export type AppSelectOption = {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: "default" | "ok";
  imageUrl?: string;
  disabled?: boolean;
};

type AppSelectProps = {
  id?: string;
  title: string;
  value: string;
  options: ReadonlyArray<AppSelectOption>;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  dir?: "rtl" | "ltr";
  valueDir?: "rtl" | "ltr" | "auto";
  testId?: string;
  onChange: (value: string) => void;
};

export default function AppSelect({
  id,
  title,
  value,
  options,
  placeholder = "Select...",
  searchable,
  searchPlaceholder = "Search...",
  emptyText = "No matching options",
  disabled = false,
  dir = "ltr",
  valueDir = "auto",
  testId,
  onChange,
}: AppSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value],
  );

  const showSearch = searchable ?? options.length >= 7;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subtitle && o.subtitle.toLowerCase().includes(q)) ||
        (o.badge && o.badge.toLowerCase().includes(q)),
    );
  }, [options, query]);

  return (
    <>
      <button
        id={id}
        type="button"
        className="yf-select-trigger"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid={testId}
        onClick={() => {
          setQuery("");
          setOpen(true);
        }}
      >
        <span className="yf-select-trigger-main">
          {selected?.imageUrl && (
            <img
              className="yf-select-trigger-thumb"
              src={selected.imageUrl}
              alt=""
            />
          )}
          <span
            className={`yf-select-trigger-label${selected ? "" : " is-placeholder"}`}
            dir={valueDir}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown size={16} className="yf-select-chevron" aria-hidden="true" />
      </button>

      <DraggableBottomSheet
        open={open}
        title={title}
        dir={dir}
        onClose={() => setOpen(false)}
      >
        {showSearch && (
          <div className="yf-select-search" style={{ marginBottom: 12 }}>
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
            />
            {query && (
              <button
                type="button"
                className="yf-select-search-clear"
                onClick={() => setQuery("")}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}

        <div className="yf-select-list" role="listbox" aria-label={title}>
          {filtered.length === 0 ? (
            <div className="yf-select-empty">{emptyText}</div>
          ) : (
            filtered.map((opt) => {
              const isSel = opt.value === value;
              return (
                <button
                  key={`${opt.value}-${opt.label}`}
                  type="button"
                  role="option"
                  aria-selected={isSel}
                  disabled={opt.disabled}
                  className={`yf-select-option${isSel ? " is-selected" : ""}`}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <span className="yf-select-opt-left">
                    {opt.imageUrl && (
                      <img
                        className="yf-select-opt-thumb"
                        src={opt.imageUrl}
                        alt=""
                        loading="lazy"
                      />
                    )}
                    <span className="yf-select-opt-copy">
                      <strong dir={valueDir}>{opt.label}</strong>
                      {opt.subtitle && (
                        <small dir={valueDir}>{opt.subtitle}</small>
                      )}
                    </span>
                  </span>
                  <span className="yf-select-opt-right">
                    {opt.badge && (
                      <span
                        className={`yf-select-badge${
                          opt.badgeTone === "ok" ? " is-ok" : ""
                        }`}
                      >
                        {opt.badge}
                      </span>
                    )}
                    <span
                      className={`yf-select-radio${isSel ? " is-selected" : ""}`}
                      aria-hidden="true"
                    >
                      {isSel && <Check size={12} strokeWidth={3} />}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </DraggableBottomSheet>
    </>
  );
}