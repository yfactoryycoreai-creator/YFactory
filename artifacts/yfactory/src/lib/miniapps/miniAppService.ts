import {
  getMiniAppsDb,
  makeAppDataPk,
  MINIAPP_MAX_DATA_BYTES_PER_APP,
  MINIAPP_MAX_KEYS_PER_APP,
  type MiniAppCategory,
  type MiniAppRecord,
} from "./db.ts";

export type CreateMiniAppInput = {
  title: string;
  description?: string;
  icon?: string;
  category?: MiniAppCategory;
  htmlCode: string;
  pinned?: boolean;
};

export type UpdateMiniAppInput = {
  appId: string;
  title?: string;
  description?: string;
  icon?: string;
  category?: MiniAppCategory;
  htmlCode?: string;
};

const VALID_CATEGORIES = new Set<MiniAppCategory>([
  "productivity",
  "finance",
  "study",
  "utility",
  "creative",
  "other",
]);

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `yapp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function generateBridgeNonce(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
}

function normalizeCategory(raw: unknown): MiniAppCategory {
  if (typeof raw === "string" && VALID_CATEGORIES.has(raw as MiniAppCategory)) {
    return raw as MiniAppCategory;
  }
  return "utility";
}

function sanitizeText(raw: string | undefined, maxLen: number, fallback = ""): string {
  const cleaned = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  return text.length * 2;
}

function validateHtmlCode(rawHtml: string): string {
  const trimmed = (rawHtml ?? "").trim();
  if (!trimmed) {
    throw new Error("Mini-app HTML code cannot be empty.");
  }
  if (!/<[a-z][\s\S]*>/i.test(trimmed)) {
    throw new Error("Mini-app content must contain valid HTML markup.");
  }
  return trimmed;
}

/* ==================== CRUD ==================== */

export async function createMiniApp(input: CreateMiniAppInput): Promise<MiniAppRecord> {
  const db = getMiniAppsDb();
  const now = Date.now();
  const htmlCode = validateHtmlCode(input.htmlCode);
  const record: MiniAppRecord = {
    id: generateId(),
    title: sanitizeText(input.title, 80, "Mini-App"),
    description: sanitizeText(input.description, 280, ""),
    icon: sanitizeText(input.icon, 16, "🧩"),
    category: normalizeCategory(input.category),
    htmlCode,
    version: 1,
    pinned: input.pinned ? 1 : 0,
    createdAt: now,
    updatedAt: now,
  };
  await db.apps.put(record);
  return record;
}

export async function updateMiniApp(input: UpdateMiniAppInput): Promise<MiniAppRecord> {
  const db = getMiniAppsDb();
  const existing = await db.apps.get(input.appId);
  if (!existing) {
    throw new Error(`Mini-app "${input.appId}" not found.`);
  }
  const updated: MiniAppRecord = {
    ...existing,
    title:
      input.title !== undefined
        ? sanitizeText(input.title, 80, existing.title)
        : existing.title,
    description:
      input.description !== undefined
        ? sanitizeText(input.description, 280, existing.description)
        : existing.description,
    icon:
      input.icon !== undefined
        ? sanitizeText(input.icon, 16, existing.icon)
        : existing.icon,
    category:
      input.category !== undefined
        ? normalizeCategory(input.category)
        : existing.category,
    htmlCode:
      input.htmlCode !== undefined
        ? validateHtmlCode(input.htmlCode)
        : existing.htmlCode,
    version: existing.version + 1,
    updatedAt: Date.now(),
  };
  await db.apps.put(updated);
  return updated;
}

export async function getMiniApp(appId: string): Promise<MiniAppRecord | undefined> {
  if (!appId) return undefined;
  return getMiniAppsDb().apps.get(appId);
}

export async function listMiniApps(): Promise<MiniAppRecord[]> {
  const rows = await getMiniAppsDb().apps.toArray();
  return rows.sort((a, b) => {
    if (a.pinned !== b.pinned) return b.pinned - a.pinned;
    return b.updatedAt - a.updatedAt;
  });
}

export async function togglePinMiniApp(appId: string): Promise<MiniAppRecord> {
  const db = getMiniAppsDb();
  const existing = await db.apps.get(appId);
  if (!existing) {
    throw new Error(`Mini-app "${appId}" not found.`);
  }
  const updated: MiniAppRecord = {
    ...existing,
    pinned: existing.pinned === 1 ? 0 : 1,
    updatedAt: Date.now(),
  };
  await db.apps.put(updated);
  return updated;
}

export async function deleteMiniApp(appId: string): Promise<void> {
  const db = getMiniAppsDb();
  await db.transaction("rw", db.apps, db.appData, async () => {
    await db.appData.where("appId").equals(appId).delete();
    await db.apps.delete(appId);
  });
}

export async function clearMiniAppData(appId: string): Promise<number> {
  const db = getMiniAppsDb();
  return db.appData.where("appId").equals(appId).delete();
}

export async function exportMiniAppHtml(appId: string): Promise<{ filename: string; content: string }> {
  const app = await getMiniApp(appId);
  if (!app) {
    throw new Error(`Mini-app "${appId}" not found.`);
  }
  const safeSlug =
    app.title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "yapp";
  const content = /<!doctype\s+html/i.test(app.htmlCode)
    ? app.htmlCode
    : `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />\n<title>${escapeHtmlAttr(app.title)}</title>\n</head>\n<body>\n${app.htmlCode}\n</body>\n</html>`;
  return {
    filename: `${safeSlug}-v${app.version}.html`,
    content,
  };
}

export function triggerHtmlDownload(filename: string, content: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const blob = new Blob([content], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ==================== SCOPED OFFLINE KEY-VALUE STORAGE ==================== */

export async function getAppDataValue(appId: string, key: string): Promise<unknown> {
  if (!appId || !key) return null;
  const row = await getMiniAppsDb().appData.get(makeAppDataPk(appId, key));
  if (!row) return null;
  try {
    return JSON.parse(row.valueJson) as unknown;
  } catch {
    return row.valueJson;
  }
}

export async function setAppDataValue(
  appId: string,
  key: string,
  value: unknown,
): Promise<void> {
  if (!appId || !key || typeof key !== "string") {
    throw new Error("Invalid app data key.");
  }
  const cleanKey = key.trim().slice(0, 128);
  if (!cleanKey) {
    throw new Error("App data key cannot be empty.");
  }
  const valueJson = JSON.stringify(value === undefined ? null : value);
  const newEntryBytes = utf8ByteLength(valueJson);

  const db = getMiniAppsDb();
  const pk = makeAppDataPk(appId, cleanKey);

  await db.transaction("rw", db.appData, async () => {
    const rows = await db.appData.where("appId").equals(appId).toArray();
    const existing = rows.find((r) => r.pk === pk);

    if (!existing && rows.length >= MINIAPP_MAX_KEYS_PER_APP) {
      throw new Error(
        `Storage limit reached: maximum ${MINIAPP_MAX_KEYS_PER_APP} keys per mini-app.`,
      );
    }

    let totalBytes = newEntryBytes;
    for (const row of rows) {
      if (row.pk !== pk) {
        totalBytes += utf8ByteLength(row.valueJson);
      }
    }

    if (totalBytes > MINIAPP_MAX_DATA_BYTES_PER_APP) {
      throw new Error(
        `Storage quota exceeded: maximum ${Math.round(MINIAPP_MAX_DATA_BYTES_PER_APP / 1024)} KB per mini-app.`,
      );
    }

    await db.appData.put({
      pk,
      appId,
      key: cleanKey,
      valueJson,
      updatedAt: Date.now(),
    });
  });
}

export async function deleteAppDataValue(appId: string, key: string): Promise<void> {
  if (!appId || !key) return;
  await getMiniAppsDb().appData.delete(makeAppDataPk(appId, key.trim()));
}

export async function listAppDataKeys(appId: string): Promise<string[]> {
  if (!appId) return [];
  const rows = await getMiniAppsDb().appData.where("appId").equals(appId).toArray();
  return rows.map((r) => r.key).sort();
}

export async function getAppDataUsage(
  appId: string,
): Promise<{ keyCount: number; bytes: number }> {
  if (!appId) return { keyCount: 0, bytes: 0 };
  const rows = await getMiniAppsDb().appData.where("appId").equals(appId).toArray();
  let bytes = 0;
  for (const row of rows) {
    bytes += utf8ByteLength(row.valueJson);
  }
  return { keyCount: rows.length, bytes };
}

/* ==================== SANDBOXED RUNTIME & BRIDGE ==================== */

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Strictly blocks unexpected external beacons/scripts/connects while permitting
 * self-contained inline CSS, inline JS, SVG, Canvas, and data URLs for media.
 */
const SANDBOX_CSP_CONTENT = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "media-src data: blob:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

export const YAPP_BRIDGE_TYPE = "yfactory:yapp-bridge";
export const YAPP_BRIDGE_REPLY_TYPE = "yfactory:yapp-bridge-reply";

function buildYAppSdkScript(appId: string, nonce: string): string {
  const safeAppId = JSON.stringify(appId);
  const safeNonce = JSON.stringify(nonce);
  return `<script>
(function(){
  "use strict";
  var APP_ID = ${safeAppId};
  var NONCE = ${safeNonce};
  var MSG_TYPE = ${JSON.stringify(YAPP_BRIDGE_TYPE)};
  var REPLY_TYPE = ${JSON.stringify(YAPP_BRIDGE_REPLY_TYPE)};
  var seq = 0;
  var pending = Object.create(null);

  window.addEventListener("message", function(event){
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || data.type !== REPLY_TYPE || data.nonce !== NONCE) return;
    var entry = pending[data.reqId];
    if (!entry) return;
    delete pending[data.reqId];
    if (data.error) entry.reject(new Error(String(data.error)));
    else entry.resolve(data.result);
  });

  function invoke(action, payload){
    return new Promise(function(resolve, reject){
      var reqId = "r" + (++seq) + "_" + Date.now();
      var timer = setTimeout(function(){
        if (pending[reqId]) {
          delete pending[reqId];
          reject(new Error("YApp bridge timeout"));
        }
      }, 6000);
      pending[reqId] = {
        resolve: function(val){ clearTimeout(timer); resolve(val); },
        reject: function(err){ clearTimeout(timer); reject(err); }
      };
      try {
        window.parent.postMessage({
          type: MSG_TYPE,
          appId: APP_ID,
          nonce: NONCE,
          reqId: reqId,
          action: action,
          payload: payload || {}
        }, "*");
      } catch (err) {
        clearTimeout(timer);
        delete pending[reqId];
        reject(err);
      }
    });
  }

  window.YApp = Object.freeze({
    appId: APP_ID,
    get: function(key){ return invoke("get", { key: String(key) }); },
    set: function(key, value){ return invoke("set", { key: String(key), value: value }); },
    remove: function(key){ return invoke("remove", { key: String(key) }); },
    keys: function(){ return invoke("keys", {}); },
    toast: function(message){ return invoke("toast", { message: String(message || "") }); }
  });
})();
</script>`;
}

const DEFAULT_MOBILE_STYLE = `<style data-yapp-defaults>
  html, body {
    margin: 0;
    padding: 0;
    max-width: 100%;
    overflow-x: hidden;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    box-sizing: border-box;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  }
  *, *::before, *::after { box-sizing: border-box; }
  button, a, input, select, textarea { touch-action: manipulation; }
</style>`;

export function buildSandboxedHtml(
  appId: string,
  rawHtml: string,
  nonce: string,
): { srcDoc: string; nonce: string } {
  const headInjection = [
    `<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP_CONTENT}" />`,
    `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />`,
    DEFAULT_MOBILE_STYLE,
    buildYAppSdkScript(appId, nonce),
  ].join("\n");

  const trimmed = (rawHtml ?? "").trim();

  // If the AI produced a full HTML document, inject our CSP + mobile defaults + YApp SDK at top of <head>
  if (/<head[\s>]/i.test(trimmed)) {
    const srcDoc = trimmed.replace(/<head([^>]*)>/i, `<head$1>\n${headInjection}`);
    return { srcDoc, nonce };
  }

  if (/<html[\s>]/i.test(trimmed)) {
    const srcDoc = trimmed.replace(
      /<html([^>]*)>/i,
      `<html$1>\n<head>\n<meta charset="utf-8" />\n${headInjection}\n</head>`,
    );
    return { srcDoc, nonce };
  }

  // Otherwise wrap the HTML fragment in a complete mobile-first document
  const srcDoc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
${headInjection}
</head>
<body>
${trimmed}
</body>
</html>`;
  return { srcDoc, nonce };
}

/**
 * Heuristic check to detect whether a raw HTML code block looks like a standalone
 * or runnable mini-app so non-tool models get a 1-tap "Save as Mini-App" button.
 */
export function isSaveableMiniAppHtml(language: string, code: string): boolean {
  const lang = language.trim().toLowerCase();
  if (lang !== "html" && lang !== "htm") return false;
  const trimmed = code.trim();
  if (trimmed.length < 40) return false;
  return /<!doctype\s+html|<html[\s>]|<body[\s>]|<script[\s>]/i.test(trimmed);
}

/**
 * Extracts a clean display title from an HTML document's `<title>` tag if present.
 */
export function extractHtmlTitle(code: string, fallback = "My Mini-App"): string {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(code);
  if (!match?.[1]) return fallback;
  const decoded = match[1]
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return decoded ? decoded.slice(0, 80) : fallback;
}
