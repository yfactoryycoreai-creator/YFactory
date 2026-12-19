import {
  create,
  insert,
  insertMultiple,
  remove,
  search,
  type AnyOrama,
} from "@orama/orama";
import { normalizeSearchText } from "../memory/arabicNormalize";
import { upsertAutoMemory } from "../memory/memoryService";
import {
  getNotesDb,
  type VoiceNoteActionItem,
  type VoiceNoteLanguage,
  type VoiceNoteRecord,
  type VoiceNoteSourceType,
} from "./db";

const notesSearchSchema = {
  id: "string",
  title: "string",
  summary: "string",
  normalizedText: "string",
  tagsText: "string",
  hasOpenTasks: "boolean",
} as const;

type NoteSearchDoc = {
  id: string;
  title: string;
  summary: string;
  normalizedText: string;
  tagsText: string;
  hasOpenTasks: boolean;
};

let oramaIndex: AnyOrama | null = null;
let initPromise: Promise<AnyOrama> | null = null;
const recordCache = new Map<string, VoiceNoteRecord>();

function createNoteId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function toSearchDoc(note: VoiceNoteRecord): NoteSearchDoc {
  const tagsText = note.tags.join(" ");
  const actionText = note.actionItems.map((a) => a.text).join(" ");
  const combined = [
    note.title,
    note.summary,
    note.transcript,
    note.keyPoints.join(" "),
    note.decisions.join(" "),
    actionText,
    tagsText,
  ].join(" ");
  return {
    id: note.id,
    title: note.title,
    summary: note.summary,
    normalizedText: normalizeSearchText(combined),
    tagsText: normalizeSearchText(tagsText),
    hasOpenTasks: note.actionItems.some((item) => !item.done),
  };
}

async function ensureSearchIndex(): Promise<AnyOrama> {
  if (oramaIndex) return oramaIndex;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const idx = create({ schema: notesSearchSchema });
    recordCache.clear();
    const db = getNotesDb();
    if (db) {
      try {
        const rows = await db.voiceNotes.toArray();
        if (rows.length > 0) {
          const docs = rows.map((row) => {
            recordCache.set(row.id, row);
            return toSearchDoc(row);
          });
          await insertMultiple(idx, docs);
        }
      } catch {
        // Degrade cleanly if IndexedDB is unavailable.
      }
    }
    oramaIndex = idx;
    return idx;
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

async function upsertIndexDoc(note: VoiceNoteRecord): Promise<void> {
  const idx = await ensureSearchIndex();
  const existed = recordCache.has(note.id);
  recordCache.set(note.id, note);
  if (existed) {
    try {
      await remove(idx, note.id);
    } catch {
      // ignore
    }
  }
  await insert(idx, toSearchDoc(note));
}

async function removeIndexDoc(id: string): Promise<void> {
  const idx = await ensureSearchIndex();
  recordCache.delete(id);
  try {
    await remove(idx, id);
  } catch {
    // ignore
  }
}

export interface CreateVoiceNoteInput {
  id?: string;
  title: string;
  sourceType: VoiceNoteSourceType;
  fileName?: string;
  durationSec?: number;
  language: VoiceNoteLanguage;
  transcript: string;
  summary: string;
  keyPoints?: string[];
  decisions?: string[];
  actionItems?: VoiceNoteActionItem[];
  tags?: string[];
  providerUsed?: string;
  savedToMemory?: boolean;
}

export type UpdateVoiceNotePatch = Partial<
  Pick<
    VoiceNoteRecord,
    | "title"
    | "language"
    | "transcript"
    | "summary"
    | "keyPoints"
    | "decisions"
    | "actionItems"
    | "tags"
    | "savedToMemory"
  >
>;

export async function createVoiceNote(
  input: CreateVoiceNoteInput,
): Promise<VoiceNoteRecord> {
  const now = Date.now();
  const record: VoiceNoteRecord = {
    id: input.id?.trim() || createNoteId(),
    title: input.title.trim() || "Untitled Note",
    sourceType: input.sourceType,
    fileName: input.fileName,
    durationSec: input.durationSec,
    language: input.language,
    transcript: input.transcript,
    summary: input.summary,
    keyPoints: input.keyPoints ?? [],
    decisions: input.decisions ?? [],
    actionItems: input.actionItems ?? [],
    tags: (input.tags ?? []).map((t) => t.trim()).filter(Boolean),
    providerUsed: input.providerUsed,
    savedToMemory: input.savedToMemory ?? false,
    createdAt: now,
    updatedAt: now,
  };

  const db = getNotesDb();
  if (db) {
    await db.voiceNotes.put(record);
  }
  await upsertIndexDoc(record);
  return record;
}

export async function getVoiceNote(id: string): Promise<VoiceNoteRecord | null> {
  const db = getNotesDb();
  if (!db) return recordCache.get(id) ?? null;
  return (await db.voiceNotes.get(id)) ?? null;
}

export async function listVoiceNotes(): Promise<VoiceNoteRecord[]> {
  const db = getNotesDb();
  if (!db) {
    return Array.from(recordCache.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );
  }
  return db.voiceNotes.orderBy("updatedAt").reverse().toArray();
}

export async function updateVoiceNote(
  id: string,
  patch: UpdateVoiceNotePatch,
): Promise<VoiceNoteRecord | null> {
  const existing = await getVoiceNote(id);
  if (!existing) return null;

  const updated: VoiceNoteRecord = {
    ...existing,
    ...patch,
    title: patch.title !== undefined ? patch.title.trim() || existing.title : existing.title,
    tags:
      patch.tags !== undefined
        ? patch.tags.map((t) => t.trim()).filter(Boolean)
        : existing.tags,
    updatedAt: Date.now(),
  };

  const db = getNotesDb();
  if (db) {
    await db.voiceNotes.put(updated);
  }
  await upsertIndexDoc(updated);
  return updated;
}

export async function deleteVoiceNote(id: string): Promise<void> {
  const db = getNotesDb();
  if (db) {
    await db.voiceNotes.delete(id);
  }
  await removeIndexDoc(id);
}

export async function toggleActionItem(
  noteId: string,
  itemId: string,
): Promise<VoiceNoteRecord | null> {
  const note = await getVoiceNote(noteId);
  if (!note) return null;
  const nextItems = note.actionItems.map((item) =>
    item.id === itemId ? { ...item, done: !item.done } : item,
  );
  return updateVoiceNote(noteId, { actionItems: nextItems });
}

export async function searchVoiceNotes(
  query: string,
  options?: { onlyOpenTasks?: boolean; limit?: number },
): Promise<VoiceNoteRecord[]> {
  const normalized = normalizeSearchText(query);
  if (!normalized) {
    const all = await listVoiceNotes();
    const filtered = options?.onlyOpenTasks
      ? all.filter((n) => n.actionItems.some((a) => !a.done))
      : all;
    return options?.limit ? filtered.slice(0, options.limit) : filtered;
  }

  const idx = await ensureSearchIndex();
  const result = await search(idx, {
    term: normalized,
    properties: ["normalizedText", "title", "summary", "tagsText"],
    tolerance: 1,
    limit: options?.limit ?? 50,
    ...(options?.onlyOpenTasks ? { where: { hasOpenTasks: true } } : {}),
  });

  const hits: VoiceNoteRecord[] = [];
  for (const hit of result.hits) {
    const rec = recordCache.get(hit.id);
    if (rec) hits.push(rec);
  }
  return hits;
}

export async function exportNoteMarkdown(noteId: string): Promise<string> {
  const note = await getVoiceNote(noteId);
  if (!note) return "";

  const lines: string[] = [
    `# ${note.title}`,
    "",
    `- **Source:** ${note.sourceType}${note.fileName ? ` (${note.fileName})` : ""}`,
    `- **Language:** ${note.language}`,
    `- **Date:** ${new Date(note.createdAt).toLocaleString()}`,
  ];
  if (note.tags.length > 0) {
    lines.push(`- **Tags:** ${note.tags.map((t) => `#${t}`).join(" ")}`);
  }
  if (note.summary.trim()) {
    lines.push("", "## Summary", "", note.summary.trim());
  }
  if (note.keyPoints.length > 0) {
    lines.push("", "## Key Points", "");
    for (const p of note.keyPoints) lines.push(`- ${p}`);
  }
  if (note.decisions.length > 0) {
    lines.push("", "## Decisions", "");
    for (const d of note.decisions) lines.push(`- ${d}`);
  }
  if (note.actionItems.length > 0) {
    lines.push("", "## Action Items", "");
    for (const item of note.actionItems) {
      const due = item.dueHint ? ` _(${item.dueHint})_` : "";
      lines.push(`- [${item.done ? "x" : " "}] ${item.text}${due}`);
    }
  }
  if (note.transcript.trim()) {
    lines.push("", "## Full Transcript", "", note.transcript.trim());
  }
  return lines.join("\n");
}

/**
 * Bridges a note's concise summary and key decisions into Batch 1's local Orama memory.
 */
export async function saveNoteHighlightsToMemory(noteId: string): Promise<{
  ok: boolean;
  action?: "created" | "updated" | "skipped";
  reason?: string;
}> {
  const note = await getVoiceNote(noteId);
  if (!note) return { ok: false, reason: "note_not_found" };

  const decisionLines =
    note.decisions.length > 0
      ? `\nDecisions: ${note.decisions.slice(0, 4).join("; ")}`
      : "";
  const content = `${note.summary.trim() || note.transcript.slice(0, 320)}${decisionLines}`.trim();

  const res = await upsertAutoMemory({
    title: note.title,
    content,
    kind: "note",
    importance: 2,
    tags: Array.from(new Set(["ynotes", ...note.tags])).slice(0, 6),
  });

  if (res.action === "created" || res.action === "updated" || res.reason === "duplicate") {
    await updateVoiceNote(noteId, { savedToMemory: true });
    return { ok: true, action: res.action, reason: res.reason };
  }
  return { ok: false, action: res.action, reason: res.reason };
}

export function formatNoteContextForChat(note: VoiceNoteRecord): string {
  const parts: string[] = [
    `[YNotes Context: "${note.title}"]`,
    note.summary.trim() ? `Summary: ${note.summary.trim()}` : "",
    note.decisions.length > 0 ? `Decisions:\n- ${note.decisions.join("\n- ")}` : "",
    note.actionItems.length > 0
      ? `Action Items:\n- ${note.actionItems.map((a) => `[${a.done ? "x" : " "}] ${a.text}${a.dueHint ? ` (${a.dueHint})` : ""}`).join("\n- ")}`
      : "",
    note.transcript.trim()
      ? `Transcript:\n${note.transcript.trim().slice(0, 6000)}`
      : "",
  ];
  return parts.filter(Boolean).join("\n\n");
}
