/**
 * Unified layered back stack. Every dismissible layer registers an entry; a
 * back request (Android Predictive Back commit, browser popstate) closes the
 * highest-priority, most recently registered one.
 *
 * Priorities: popover 50 > bottom-sheet 40 > drawer 30 > sub-view 20 > non-root tab 10.
 */
export const BACK_PRIORITY = {
  popover: 50,
  sheet: 40,
  drawer: 30,
  subView: 20,
  tab: 10,
} as const;

export type BackSurfaceKind = "popover" | "sheet" | "drawer" | "view";
export type BackSource = "native" | "history";

export interface BackEntry {
  id: string;
  priority: number;
  /** Which DOM surface (`[data-pb-surface=kind]`) follows the back gesture. */
  kind?: BackSurfaceKind;
  /** True when the entry owns a pushed history state (popstate may close it). */
  viaHistory: boolean;
  close: (source: BackSource) => void;
}

type InternalEntry = BackEntry & { seq: number };

const entries: InternalEntry[] = [];
const listeners = new Set<(depth: number) => void>();
let seqCounter = 0;

function emit(): void {
  for (const l of listeners) l(entries.length);
}

export function registerBackEntry(entry: BackEntry): () => void {
  const internal: InternalEntry = { ...entry, seq: seqCounter++ };
  entries.push(internal);
  emit();
  return () => {
    const idx = entries.indexOf(internal);
    if (idx !== -1) {
      entries.splice(idx, 1);
      emit();
    }
  };
}

function pickTop(onlyHistory: boolean): InternalEntry | undefined {
  let best: InternalEntry | undefined;
  for (const e of entries) {
    if (onlyHistory && !e.viaHistory) continue;
    if (
      !best ||
      e.priority > best.priority ||
      (e.priority === best.priority && e.seq > best.seq)
    ) {
      best = e;
    }
  }
  return best;
}

export function peekTopBackEntry(): BackEntry | undefined {
  return pickTop(false);
}

export function getBackStackDepth(): number {
  return entries.length;
}

/** Closes the top entry. Returns false when there was nothing to close. */
export function handleBack(source: BackSource): boolean {
  const top = pickTop(source === "history");
  if (!top) return false;
  const idx = entries.indexOf(top);
  if (idx !== -1) entries.splice(idx, 1);
  emit();
  top.close(source);
  return true;
}

export function subscribeBackStack(fn: (depth: number) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Test helper. */
export function __resetBackStack(): void {
  entries.length = 0;
  listeners.clear();
  seqCounter = 0;
}
