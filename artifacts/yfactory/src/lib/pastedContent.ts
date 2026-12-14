export type PastedContentItem = {
  id: string;
  content: string;
  charCount: number;
  lineCount: number;
  createdAt: number;
  /** True when the full text was offloaded to IndexedDB to stay under Firestore's 1 MiB document limit. */
  storedLocally?: boolean;
};

export const PASTED_CONTENT_CHAR_THRESHOLD = 1200;
export const PASTED_CONTENT_LINE_THRESHOLD = 18;

export function makePastedContentId(): string {
  return `paste_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function countTextLines(text: string): number {
  if (!text) return 0;
  return text.split(/\r?\n/).length;
}

export function shouldConvertToPastedCard(text: string): boolean {
  if (!text) return false;
  if (text.length >= PASTED_CONTENT_CHAR_THRESHOLD) return true;
  return countTextLines(text) >= PASTED_CONTENT_LINE_THRESHOLD;
}

export function createPastedContentItem(content: string): PastedContentItem {
  return {
    id: makePastedContentId(),
    content,
    charCount: content.length,
    lineCount: countTextLines(content),
    createdAt: Date.now(),
  };
}

/**
 * Extracts the newly inserted block when a mobile keyboard (e.g. Android Gboard/Samsung
 * clipboard chip) inserts large text via `onChange` without firing a populated `onPaste`.
 * Returns `null` if the delta does not meet the pasted-content threshold.
 */
export function extractLargeInsertedPaste(
  prevValue: string,
  nextValue: string,
): { pastedText: string; remainingText: string } | null {
  if (nextValue.length <= prevValue.length) return null;

  let prefixLen = 0;
  const maxPrefix = Math.min(prevValue.length, nextValue.length);
  while (
    prefixLen < maxPrefix &&
    prevValue.charCodeAt(prefixLen) === nextValue.charCodeAt(prefixLen)
  ) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  const maxSuffix = Math.min(
    prevValue.length - prefixLen,
    nextValue.length - prefixLen,
  );
  while (
    suffixLen < maxSuffix &&
    prevValue.charCodeAt(prevValue.length - 1 - suffixLen) ===
      nextValue.charCodeAt(nextValue.length - 1 - suffixLen)
  ) {
    suffixLen += 1;
  }

  const inserted = nextValue.slice(prefixLen, nextValue.length - suffixLen);
  if (!shouldConvertToPastedCard(inserted)) {
    return null;
  }

  const remainingText =
    nextValue.slice(0, prefixLen) +
    nextValue.slice(nextValue.length - suffixLen);

  return { pastedText: inserted, remainingText };
}

/**
 * Heuristic to detect whether pasted text is likely source code, config, JSON,
 * SQL, or logs so the full-screen preview modal can render it in crisp LTR monospace.
 */
export function detectLikelyCode(text: string): boolean {
  if (!text) return false;
  const sample = text.slice(0, 4000);
  const lines = sample.split(/\r?\n/);

  let codeSignals = 0;
  if (
    /^\s*(?:import\s+[\s\S]*?\s+from\s+|export\s+(?:default\s+|type\s+|interface\s+|const\s+|function\s+|class\s+)|const\s+\w+\s*=|let\s+\w+\s*=|function\s+\w+\s*\(|class\s+\w+|def\s+\w+\s*\(|package\s+\w+|#include\s+<|SELECT\s+.+\s+FROM\s+|CREATE\s+TABLE\s+|<!DOCTYPE\s+html|<html\b|<div\b)/im.test(
      sample,
    )
  ) {
    codeSignals += 3;
  }
  if (/^\s*[\{\[]\s*[\r\n]+\s*"[^"]+"\s*:/m.test(sample)) {
    codeSignals += 3;
  }
  if (/[{};]\s*$/m.test(sample)) {
    codeSignals += 1;
  }
  if (/=>|===|!==|\breturn\b|\basync\b|\bawait\b/.test(sample)) {
    codeSignals += 1;
  }
  const indentedLines = lines.filter((l) => /^(?: {2,}|\t+)\S/.test(l)).length;
  if (lines.length >= 6 && indentedLines / lines.length >= 0.3) {
    codeSignals += 1;
  }

  return codeSignals >= 2;
}

/**
 * Combines the user's typed prompt and the COMPLETE, UNTRUNCATED text of all
 * attached Pasted Content cards for delivery to the AI model.
 */
export function buildFullUserMessageForModel(
  promptText: string,
  pastedContents?: readonly PastedContentItem[],
): string {
  const trimmedPrompt = promptText.trim();
  const items = (pastedContents ?? []).filter((item) => item.content.length > 0);
  if (items.length === 0) return promptText;

  const blocks = items.map((item, idx) => {
    const header =
      items.length === 1
        ? '--- Pasted content ---'
        : `--- Pasted content #${idx + 1} ---`;
    return `${header}\n${item.content}\n--- End pasted content ---`;
  });

  if (!trimmedPrompt) {
    return blocks.join('\n\n');
  }
  return `${trimmedPrompt}\n\n${blocks.join('\n\n')}`;
}

export function formatPastedCardMeta(
  item: Pick<PastedContentItem, 'charCount' | 'lineCount'>,
  locale: string,
): string {
  const lower = (locale || 'en').toLowerCase();
  const chars =
    item.charCount >= 1000
      ? `${(item.charCount / 1000).toFixed(item.charCount >= 10_000 ? 0 : 1)}K`
      : String(item.charCount);
  if (lower.startsWith('ar')) {
    return `${item.lineCount} سطر · ${chars} حرف`;
  }
  if (lower.startsWith('fr')) {
    return `${item.lineCount} lignes · ${chars} car.`;
  }
  return `${item.lineCount} lines · ${chars} chars`;
}

/* ==================== IndexedDB Overflow Store (No-Crash Persistence) ==================== */

const PASTE_DB_NAME = 'yfactory_pasted_content_v1';
const PASTE_STORE_NAME = 'pastes';

function openPasteDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(PASTE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PASTE_STORE_NAME)) {
          db.createObjectStore(PASTE_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePastedContentLocally(
  id: string,
  content: string,
): Promise<boolean> {
  const db = await openPasteDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PASTE_STORE_NAME, 'readwrite');
      tx.objectStore(PASTE_STORE_NAME).put({
        id,
        content,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadPastedContentLocally(
  id: string,
): Promise<string | null> {
  const db = await openPasteDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PASTE_STORE_NAME, 'readonly');
      const req = tx.objectStore(PASTE_STORE_NAME).get(id);
      req.onsuccess = () => {
        const rec = req.result as { content?: unknown } | undefined;
        db.close();
        resolve(typeof rec?.content === 'string' ? rec.content : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}
