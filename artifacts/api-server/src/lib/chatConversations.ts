import {
  FieldValue,
  Timestamp,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase-admin/firestore";
import { getFirebaseAdmin } from "./firebaseAdmin";

export type StoredChatRole = "user" | "assistant";
export type StoredChatFeedback = "like" | "dislike" | null;

export type StoredChatAttachmentMeta = {
  id?: string;
  name: string;
  kind: "image" | "file" | "story" | "audio" | "video";
  mimeType?: string;
  sizeBytes?: number;
  url?: string;
  storagePath?: string;
  provider?: string;
  textPreview?: string;
};

export type StoredGeneratedImageRef = {
  url: string;
  provider: string;
};

export type StoredGeneratedFileRef = {
  id: string;
  name: string;
  format: string;
  mimeType: string;
  sizeBytes: number;
  url?: string;
  contentText?: string;
};

export type StoredChatSource = {
  title: string;
  url: string;
  domain?: string;
};

export type StoredChatProgressStep = {
  id: string;
  label: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  kind?: "think" | "file" | "tool" | "search" | "build" | "review";
  detail?: string;
};

export type StoredChatMessage = {
  id: string;
  role: StoredChatRole;
  text: string;
  modelName?: string;
  feedback?: StoredChatFeedback;
  bookmarked?: boolean;
  stopped?: boolean;
  attachments?: StoredChatAttachmentMeta[];
  generatedImages?: StoredGeneratedImageRef[];
  generatedFiles?: StoredGeneratedFileRef[];
  sources?: StoredChatSource[];
  progressSteps?: StoredChatProgressStep[];
  createdAt: number;
};

export type ChatConversationSummary = {
  id: string;
  title: string;
  pinned: boolean;
  projectName: string | null;
  modelProvider: string | null;
  modelKeyId: string | null;
  modelName: string | null;
  messageCount: number;
  lastMessagePreview: string;
  createdAt: number;
  updatedAt: number;
};

export type ChatConversationDetail = ChatConversationSummary & {
  messages: StoredChatMessage[];
};

export type ChatConversationSearchResult = {
  id: string;
  title: string;
  pinned: boolean;
  projectName: string | null;
  messageCount: number;
  snippet: string;
  matchedIn: "title" | "message";
  updatedAt: number;
};

const MAX_CONVERSATIONS_LIST = 200;
const MAX_MESSAGES_PER_CONVERSATION = 200;
const MAX_MESSAGE_TEXT_LENGTH = 32_000;
const MAX_TITLE_LENGTH = 120;
const MAX_PROJECT_NAME_LENGTH = 80;
const MAX_ATTACHMENTS_PER_MESSAGE = 10;
const MAX_SOURCES_PER_MESSAGE = 24;
const MAX_GENERATED_FILES_PER_MESSAGE = 6;
const MAX_FILE_INLINE_CHARS = 18_000;

const VALID_ATT_KINDS = new Set(["image", "file", "story", "audio", "video"]);

function conversationsCollection(uid: string) {
  const { db } = getFirebaseAdmin();
  return db.collection("users").doc(uid).collection("conversations");
}

function toMillis(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value instanceof Timestamp) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return fallback;
}

function sanitizeTitle(value: unknown, fallback = "New chat"): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, MAX_TITLE_LENGTH);
}

function sanitizeOptionalString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLength);
}

function sanitizeSafeUrl(value: unknown, allowRelativeApi = false): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (allowRelativeApi && trimmed.startsWith("/api/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeAttachments(raw: unknown): StoredChatAttachmentMeta[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredChatAttachmentMeta[] = [];
  for (const item of raw.slice(0, MAX_ATTACHMENTS_PER_MESSAGE)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name = sanitizeOptionalString(rec.name, 220);
    const kind =
      typeof rec.kind === "string" && VALID_ATT_KINDS.has(rec.kind)
        ? (rec.kind as StoredChatAttachmentMeta["kind"])
        : null;
    if (!name || !kind) continue;
    const id = sanitizeOptionalString(rec.id, 128);
    const mimeType = sanitizeOptionalString(rec.mimeType, 120);
    const url = sanitizeSafeUrl(rec.url, true);
    const storagePath = sanitizeOptionalString(rec.storagePath, 400);
    const provider = sanitizeOptionalString(rec.provider, 64);
    const textPreview =
      typeof rec.textPreview === "string"
        ? rec.textPreview.slice(0, 1200)
        : null;
    const sizeBytes =
      typeof rec.sizeBytes === "number" &&
      Number.isFinite(rec.sizeBytes) &&
      rec.sizeBytes >= 0
        ? Math.round(rec.sizeBytes)
        : undefined;

    out.push({
      ...(id ? { id } : {}),
      name,
      kind,
      ...(mimeType ? { mimeType } : {}),
      ...(sizeBytes !== undefined ? { sizeBytes } : {}),
      ...(url ? { url } : {}),
      ...(storagePath ? { storagePath } : {}),
      ...(provider ? { provider } : {}),
      ...(textPreview ? { textPreview } : {}),
    });
  }
  return out;
}

function sanitizeGeneratedImages(raw: unknown): StoredGeneratedImageRef[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredGeneratedImageRef[] = [];
  for (const item of raw.slice(0, 8)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const url = sanitizeSafeUrl(rec.url, true);
    if (!url) continue;
    const provider = sanitizeOptionalString(rec.provider, 80) ?? "YFactory";
    out.push({ url, provider });
  }
  return out;
}

function sanitizeGeneratedFiles(raw: unknown): StoredGeneratedFileRef[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredGeneratedFileRef[] = [];
  for (let i = 0; i < Math.min(raw.length, MAX_GENERATED_FILES_PER_MESSAGE); i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name = sanitizeOptionalString(rec.name, 180);
    const format = sanitizeOptionalString(rec.format, 24);
    const mimeType = sanitizeOptionalString(rec.mimeType, 120);
    if (!name || !format || !mimeType) continue;
    const id = sanitizeOptionalString(rec.id, 128) ?? `file_${i + 1}`;
    const sizeBytes =
      typeof rec.sizeBytes === "number" &&
      Number.isFinite(rec.sizeBytes) &&
      rec.sizeBytes >= 0
        ? Math.round(rec.sizeBytes)
        : 0;
    const url = sanitizeSafeUrl(rec.url, true);
    const contentText =
      typeof rec.contentText === "string"
        ? rec.contentText.slice(0, MAX_FILE_INLINE_CHARS)
        : undefined;
    out.push({
      id,
      name,
      format,
      mimeType,
      sizeBytes,
      ...(url ? { url } : {}),
      ...(contentText !== undefined ? { contentText } : {}),
    });
  }
  return out;
}

function sanitizeSources(raw: unknown): StoredChatSource[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: StoredChatSource[] = [];
  for (const item of raw) {
    if (out.length >= MAX_SOURCES_PER_MESSAGE) break;
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const url = sanitizeSafeUrl(rec.url, false);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    let fallbackDomain = "";
    try {
      fallbackDomain = new URL(url).hostname.replace(/^www\./i, "");
    } catch {
      fallbackDomain = "";
    }
    const title = sanitizeOptionalString(rec.title, 180) ?? (fallbackDomain || url);
    const domain = sanitizeOptionalString(rec.domain, 120) ?? (fallbackDomain || undefined);
    out.push({
      title,
      url,
      ...(domain ? { domain } : {}),
    });
  }
  return out;
}

const VALID_STEP_STATUSES = new Set([
  "pending",
  "running",
  "completed",
  "failed",
  "cancelled",
]);
const VALID_STEP_KINDS = new Set([
  "think",
  "file",
  "tool",
  "search",
  "build",
  "review",
]);

function sanitizeProgressSteps(raw: unknown): StoredChatProgressStep[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredChatProgressStep[] = [];
  for (let i = 0; i < Math.min(raw.length, 16); i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const label = sanitizeOptionalString(rec.label, 180);
    if (!label) continue;
    const id = sanitizeOptionalString(rec.id, 64) ?? `step_${i + 1}`;
    const status =
      typeof rec.status === "string" && VALID_STEP_STATUSES.has(rec.status)
        ? (rec.status as StoredChatProgressStep["status"])
        : "completed";
    const kind =
      typeof rec.kind === "string" && VALID_STEP_KINDS.has(rec.kind)
        ? (rec.kind as StoredChatProgressStep["kind"])
        : undefined;
    const detail = sanitizeOptionalString(rec.detail, 500);
    out.push({
      id,
      label,
      status,
      ...(kind ? { kind } : {}),
      ...(detail ? { detail } : {}),
    });
  }
  return out;
}

export function sanitizeMessages(raw: unknown): StoredChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  const result: StoredChatMessage[] = [];
  for (let i = 0; i < raw.length && result.length < MAX_MESSAGES_PER_CONVERSATION; i += 1) {
    const item = raw[i];
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const role = record.role === "user" || record.role === "assistant" ? record.role : null;
    const text =
      typeof record.text === "string"
        ? record.text.slice(0, MAX_MESSAGE_TEXT_LENGTH)
        : null;
    if (!role || text === null) continue;
    const rawId = record.id;
    const id =
      typeof rawId === "string" && rawId.trim()
        ? rawId.trim().slice(0, 64)
        : typeof rawId === "number" && Number.isFinite(rawId)
          ? String(rawId)
          : `msg_${now}_${i}`;
    const modelName = sanitizeOptionalString(record.modelName, 200);
    const feedback: StoredChatFeedback =
      record.feedback === "like" || record.feedback === "dislike" ? record.feedback : null;
    const bookmarked = record.bookmarked === true;
    const stopped = record.stopped === true;
    const attachments = sanitizeAttachments(record.attachments);
    const generatedImages = sanitizeGeneratedImages(record.generatedImages);
    const generatedFiles = sanitizeGeneratedFiles(record.generatedFiles);
    const sources = sanitizeSources(record.sources);
    const progressSteps = sanitizeProgressSteps(record.progressSteps);
    const createdAt = toMillis(record.createdAt, now);

    result.push({
      id,
      role,
      text,
      ...(modelName ? { modelName } : {}),
      feedback,
      ...(bookmarked ? { bookmarked: true } : {}),
      ...(stopped ? { stopped: true } : {}),
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(generatedImages.length > 0 ? { generatedImages } : {}),
      ...(generatedFiles.length > 0 ? { generatedFiles } : {}),
      ...(sources.length > 0 ? { sources } : {}),
      ...(progressSteps.length > 0 ? { progressSteps } : {}),
      createdAt,
    });
  }
  return result;
}

function summaryFromData(id: string, data: DocumentData): ChatConversationSummary {
  const now = Date.now();
  const messages = sanitizeMessages(data.messages);
  const lastMessage = messages[messages.length - 1];
  const preview =
    typeof data.lastMessagePreview === "string" && data.lastMessagePreview.trim()
      ? data.lastMessagePreview.trim().slice(0, 160)
      : lastMessage
        ? lastMessage.text.replace(/\s+/g, " ").trim().slice(0, 160)
        : "";
  return {
    id,
    title: sanitizeTitle(data.title),
    pinned: data.pinned === true,
    projectName: sanitizeOptionalString(data.projectName, MAX_PROJECT_NAME_LENGTH),
    modelProvider: sanitizeOptionalString(data.modelProvider, 64),
    modelKeyId: sanitizeOptionalString(data.modelKeyId, 128),
    modelName: sanitizeOptionalString(data.modelName, 200),
    messageCount:
      typeof data.messageCount === "number" && Number.isFinite(data.messageCount)
        ? data.messageCount
        : messages.length,
    lastMessagePreview: preview,
    createdAt: toMillis(data.createdAt, now),
    updatedAt: toMillis(data.updatedAt, now),
  };
}

function detailFromData(id: string, data: DocumentData): ChatConversationDetail {
  const summary = summaryFromData(id, data);
  return {
    ...summary,
    messages: sanitizeMessages(data.messages),
  };
}

export async function listChatConversations(uid: string): Promise<ChatConversationSummary[]> {
  const snapshot = await conversationsCollection(uid)
    .orderBy("updatedAt", "desc")
    .limit(MAX_CONVERSATIONS_LIST)
    .get();
  const items = snapshot.docs.map((doc: QueryDocumentSnapshot) =>
    summaryFromData(doc.id, doc.data()),
  );
  return items.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
}

function extractMatchSnippet(text: string, needleLower: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const idx = clean.toLocaleLowerCase().indexOf(needleLower);
  if (idx < 0) return clean.slice(0, 140);
  const start = Math.max(0, idx - 42);
  const end = Math.min(clean.length, idx + needleLower.length + 88);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

export async function searchChatConversations(
  uid: string,
  rawQuery: string,
  limitCount = 40,
): Promise<ChatConversationSearchResult[]> {
  const needle = rawQuery.trim().slice(0, 120);
  if (!needle) return [];
  const needleLower = needle.toLocaleLowerCase();

  const snapshot = await conversationsCollection(uid)
    .orderBy("updatedAt", "desc")
    .limit(MAX_CONVERSATIONS_LIST)
    .get();

  const matches: ChatConversationSearchResult[] = [];
  for (const doc of snapshot.docs) {
    if (matches.length >= limitCount) break;
    const data = doc.data();
    const summary = summaryFromData(doc.id, data);
    const titleMatch =
      summary.title.toLocaleLowerCase().includes(needleLower) ||
      (summary.projectName ?? "").toLocaleLowerCase().includes(needleLower);

    const messages = sanitizeMessages(data.messages);
    let matchedMessageText: string | null = null;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m && m.text.toLocaleLowerCase().includes(needleLower)) {
        matchedMessageText = m.text;
        break;
      }
    }

    if (!titleMatch && !matchedMessageText) continue;

    matches.push({
      id: summary.id,
      title: summary.title,
      pinned: summary.pinned,
      projectName: summary.projectName,
      messageCount: summary.messageCount,
      snippet: matchedMessageText
        ? extractMatchSnippet(matchedMessageText, needleLower)
        : summary.lastMessagePreview || summary.title,
      matchedIn: titleMatch ? "title" : "message",
      updatedAt: summary.updatedAt,
    });
  }

  return matches.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
}

export async function getChatConversation(
  uid: string,
  conversationId: string,
): Promise<ChatConversationDetail | null> {
  const snapshot = await conversationsCollection(uid).doc(conversationId).get();
  if (!snapshot.exists) return null;
  return detailFromData(snapshot.id, snapshot.data() ?? {});
}

export async function createChatConversation(
  uid: string,
  input: {
    title?: string;
    pinned?: boolean;
    projectName?: string | null;
    modelProvider?: string | null;
    modelKeyId?: string | null;
    modelName?: string | null;
    messages?: StoredChatMessage[];
  } = {},
): Promise<ChatConversationDetail> {
  const now = Date.now();
  const messages = sanitizeMessages(input.messages ?? []);
  const firstUserMessage = messages.find((item) => item.role === "user");
  const fallbackTitle = firstUserMessage
    ? firstUserMessage.text.replace(/\s+/g, " ").trim().slice(0, 60)
    : "New chat";
  const title = sanitizeTitle(input.title, fallbackTitle || "New chat");
  const lastMessage = messages[messages.length - 1];
  const lastMessagePreview = lastMessage
    ? lastMessage.text.replace(/\s+/g, " ").trim().slice(0, 160)
    : "";
  const docRef = conversationsCollection(uid).doc();
  const payload: DocumentData = {
    title,
    pinned: input.pinned === true,
    projectName: sanitizeOptionalString(input.projectName, MAX_PROJECT_NAME_LENGTH),
    modelProvider: sanitizeOptionalString(input.modelProvider, 64),
    modelKeyId: sanitizeOptionalString(input.modelKeyId, 128),
    modelName: sanitizeOptionalString(input.modelName, 200),
    messages,
    messageCount: messages.length,
    lastMessagePreview,
    createdAt: now,
    updatedAt: now,
    serverUpdatedAt: FieldValue.serverTimestamp(),
  };
  await docRef.set(payload);
  return detailFromData(docRef.id, payload);
}

export async function updateChatConversation(
  uid: string,
  conversationId: string,
  patch: {
    title?: string;
    pinned?: boolean;
    projectName?: string | null;
    modelProvider?: string | null;
    modelKeyId?: string | null;
    modelName?: string | null;
    messages?: StoredChatMessage[];
  },
): Promise<ChatConversationDetail | null> {
  const docRef = conversationsCollection(uid).doc(conversationId);
  const existing = await docRef.get();
  if (!existing.exists) return null;

  const now = Date.now();
  const updates: DocumentData = {
    updatedAt: now,
    serverUpdatedAt: FieldValue.serverTimestamp(),
  };

  if (patch.title !== undefined) {
    updates.title = sanitizeTitle(patch.title);
  }
  if (patch.pinned !== undefined) {
    updates.pinned = patch.pinned === true;
  }
  if (patch.projectName !== undefined) {
    updates.projectName = sanitizeOptionalString(patch.projectName, MAX_PROJECT_NAME_LENGTH);
  }
  if (patch.modelProvider !== undefined) {
    updates.modelProvider = sanitizeOptionalString(patch.modelProvider, 64);
  }
  if (patch.modelKeyId !== undefined) {
    updates.modelKeyId = sanitizeOptionalString(patch.modelKeyId, 128);
  }
  if (patch.modelName !== undefined) {
    updates.modelName = sanitizeOptionalString(patch.modelName, 200);
  }
  if (patch.messages !== undefined) {
    const messages = sanitizeMessages(patch.messages);
    const lastMessage = messages[messages.length - 1];
    updates.messages = messages;
    updates.messageCount = messages.length;
    updates.lastMessagePreview = lastMessage
      ? lastMessage.text.replace(/\s+/g, " ").trim().slice(0, 160)
      : "";
  }

  await docRef.update(updates);
  const updated = await docRef.get();
  if (!updated.exists) return null;
  return detailFromData(updated.id, updated.data() ?? {});
}

export async function deleteChatConversation(
  uid: string,
  conversationId: string,
): Promise<boolean> {
  const docRef = conversationsCollection(uid).doc(conversationId);
  const existing = await docRef.get();
  if (!existing.exists) return false;
  await docRef.delete();
  return true;
}