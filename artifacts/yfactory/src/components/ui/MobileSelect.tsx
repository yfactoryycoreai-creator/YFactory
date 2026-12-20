import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useBackEntry } from "@/hooks/use-back-entry";
import { BACK_PRIORITY } from "@/lib/platform/backStack";

export interface MobileSelectOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
  disabled?: boolean;
  /** Optional text direction override for technical values (e.g. model IDs). */
  dir?: "ltr" | "rtl" | "auto";
}

export interface MobileSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: MobileSelectOption[];
  placeholder?: string;
  title?: string;
  emptyMessage?: string;
  noResultsMessage?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  "data-testid"?: string;
  className?: string;
  style?: React.CSSProperties;
  dir?: "ltr" | "rtl" | "auto";
  /** Compact trigger styling for inline toolbars on mobile (still >= 40px tap target). */
  compact?: boolean;
}

export function MobileSelect({
  value,
  onChange,
  options,
  placeholder = "Select...",
  title,
  emptyMessage = "No options available yet.",
  noResultsMessage = "No matching options.",
  searchPlaceholder = "Search...",
  searchable,
  disabled = false,
  id,
  "aria-label": ariaLabel,
  "data-testid": testId,
  className,
  style,
  dir,
  compact = false,
}: MobileSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const showSearch = searchable ?? options.length > 7;

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.description ?? ""} ${opt.badge ?? ""} ${opt.value}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  const handleClose = () => {
    setOpen(false);
    setQuery("");
  };

  useBackEntry(open, handleClose, {
    priority: BACK_PRIORITY.popover,
    kind: "popover",
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const sheetTitle = title || ariaLabel || placeholder;

  const triggerText = selectedOption ? selectedOption.label : placeholder;
  const triggerIsPlaceholder = !selectedOption || (value === "" && !selectedOption.label);

  const handleSelect = (opt: MobileSelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    handleClose();
  };

  return (
    <>
      <button
        type="button"
        id={id}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid={testId}
        dir={dir}
        onClick={() => {
          if (!disabled) setOpen(true);
        }}
        className={[
          "w-full rounded-xl border text-start flex items-center justify-between gap-2 touch-manipulation transition-colors min-w-0",
          compact ? "min-h-10 px-2.5 text-xs" : "min-h-[46px] px-3.5 text-[15px]",
          disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer active:opacity-85",
          className ?? "",
        ]
          .filter(Boolean)
          .join(" ")}
        style={{
          background: "var(--app-surface, #1A1A1D)",
          borderColor: open
            ? "var(--app-accent, #F0B24A)"
            : "var(--app-separator, rgba(255, 255, 255, 0.14))",
          color: triggerIsPlaceholder
            ? "var(--app-secondary, #9A9AA3)"
            : "var(--app-text, #F2F2F4)",
          ...style,
        }}
      >
        <span
          className="truncate min-w-0 flex-1"
          dir={selectedOption?.dir ?? dir ?? "auto"}
        >
          {triggerText}
        </span>
        <ChevronDown
          size={compact ? 14 : 16}
          aria-hidden="true"
          className={`shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          style={{ color: "var(--app-secondary, #9A9AA3)" }}
        />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="presentation"
            onClick={handleClose}
            className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center bg-black/65"
            style={{
              touchAction: "none",
              overscrollBehavior: "contain",
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={sheetTitle}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-[460px] rounded-t-2xl sm:rounded-2xl border flex flex-col overflow-hidden"
              style={{
                background: "var(--app-surface, #1A1A1D)",
                borderColor: "var(--app-separator, rgba(255, 255, 255, 0.14))",
                color: "var(--app-text, #F2F2F4)",
                maxHeight: "82dvh",
                touchAction: "auto",
                boxShadow: "0 -12px 40px rgba(0, 0, 0, 0.45)",
              }}
            >
              {/* Drag handle (mobile) */}
              <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
                <div
                  className="h-1 w-10 rounded-full"
                  style={{ background: "var(--app-separator, rgba(255, 255, 255, 0.2))" }}
                />
              </div>

              {/* Header */}
              <div
                className="flex items-center justify-between gap-3 px-4 py-3 border-b"
                style={{ borderColor: "var(--app-separator, rgba(255, 255, 255, 0.1))" }}
              >
                <h3
                  className="text-[15px] font-semibold truncate min-w-0 flex-1 m-0"
                  style={{ color: "var(--app-text, #F2F2F4)" }}
                >
                  {sheetTitle}
                </h3>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close"
                  className="inline-flex items-center justify-center min-h-10 min-w-10 rounded-full border shrink-0 touch-manipulation cursor-pointer"
                  style={{
                    borderColor: "var(--app-separator, rgba(255, 255, 255, 0.14))",
                    color: "var(--app-secondary, #9A9AA3)",
                    background: "transparent",
                  }}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              {/* Optional auto-search */}
              {showSearch && (
                <div
                  className="px-4 py-2.5 border-b"
                  style={{ borderColor: "var(--app-separator, rgba(255, 255, 255, 0.08))" }}
                >
                  <div
                    className="flex items-center gap-2 rounded-xl border px-3 min-h-[42px]"
                    style={{
                      background: "var(--app-bg, #0E0E10)",
                      borderColor: "var(--app-separator, rgba(255, 255, 255, 0.14))",
                    }}
                  >
                    <Search
                      size={15}
                      aria-hidden="true"
                      className="shrink-0"
                      style={{ color: "var(--app-secondary, #9A9AA3)" }}
                    />
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.currentTarget.value)}
                      placeholder={searchPlaceholder}
                      dir="auto"
                      className="w-full min-w-0 bg-transparent border-0 outline-none text-[16px]"
                      style={{ color: "var(--app-text, #F2F2F4)" }}
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery("")}
                        aria-label="Clear search"
                        className="inline-flex items-center justify-center h-7 w-7 rounded-full shrink-0"
                        style={{ color: "var(--app-secondary, #9A9AA3)" }}
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Options list */}
              <div
                role="listbox"
                aria-label={sheetTitle}
                className="flex-1 min-h-0 max-h-[60dvh] overflow-y-auto overscroll-contain px-2.5 py-2 pb-[calc(16px+env(safe-area-inset-bottom,0px))]"
              >
                {options.length === 0 ? (
                  <p
                    className="text-center text-sm py-8 px-4 m-0"
                    style={{ color: "var(--app-secondary, #9A9AA3)" }}
                  >
                    {emptyMessage}
                  </p>
                ) : filteredOptions.length === 0 ? (
                  <p
                    className="text-center text-sm py-8 px-4 m-0"
                    style={{ color: "var(--app-secondary, #9A9AA3)" }}
                  >
                    {noResultsMessage}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1">
                    {filteredOptions.map((opt) => {
                      const isSelected = opt.value === value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={opt.disabled}
                          onClick={() => handleSelect(opt)}
                          className={[
                            "w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border text-start flex items-center justify-between gap-3 touch-manipulation transition-colors",
                            opt.disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer",
                          ].join(" ")}
                          style={{
                            background: isSelected
                              ? "color-mix(in srgb, var(--app-accent, #F0B24A) 14%, transparent)"
                              : "transparent",
                            borderColor: isSelected
                              ? "color-mix(in srgb, var(--app-accent, #F0B24A) 45%, transparent)"
                              : "transparent",
                            color: isSelected
                              ? "var(--app-text, #F2F2F4)"
                              : "var(--app-text, #F2F2F4)",
                          }}
                        >
                          <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0 flex-wrap">
                              <span
                                className="text-[14.5px] font-medium break-words min-w-0"
                                dir={opt.dir ?? dir ?? "auto"}
                              >
                                {opt.label}
                              </span>
                              {opt.badge && (
                                <span
                                  className="text-[11px] font-medium px-2 py-0.5 rounded-full border shrink-0"
                                  dir="ltr"
                                  style={{
                                    borderColor: "var(--app-separator, rgba(255, 255, 255, 0.14))",
                                    color: "var(--app-secondary, #9A9AA3)",
                                    background: "var(--app-bg, #0E0E10)",
                                  }}
                                >
                                  {opt.badge}
                                </span>
                              )}
                            </div>
                            {opt.description && (
                              <span
                                className="text-[12px] leading-snug break-words"
                                style={{ color: "var(--app-secondary, #9A9AA3)" }}
                              >
                                {opt.description}
                              </span>
                            )}
                          </div>
                          {isSelected && (
                            <span
                              className="inline-flex items-center justify-center h-6 w-6 rounded-full shrink-0"
                              style={{
                                color: "var(--app-accent-text, #F0B24A)",
                              }}
                              aria-hidden="true"
                            >
                              <Check size={17} strokeWidth={2.5} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export default MobileSelect;
