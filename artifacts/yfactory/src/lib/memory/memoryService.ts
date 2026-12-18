import {
  MEMORY_DB_NAME,
  isMemoryDbAvailable,
  memoryDb,
  type CheckpointRecord,
  type CheckpointStatus,
  type CheckpointTaskType,
  type MemoryImportance,
  type MemoryKind,
  type MemoryRecord,
  type MemoryScope,
  type RemoteJobRecord,
  type RemoteJobStatus,
  type RemoteJobType,
  type StyleSheetRecord,
  type StyleSheetSourceType,
  type VideoProjectRecord,
  type VideoProjectStatus,
} from "./db";
import {
  indexMemoryRecord,
  isSearchIndexReady,
  removeMemoryRecord,
  searchLocalMemories,
  type LocalMemorySearchOptions,
} from "./searchIndex";

export const AUTO_MEMORY_INJECT_LS_KEY = "yfactory_local_memory_inject_enabled";

function createId(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// ---------------------------------------------------------------------------
// Auto-Inject Setting (localStorage boolean, default: true)
// ---------------------------------------------------------------------------

export function getAutoMemoryEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(AUTO_MEMORY_INJECT_LS_KEY);
    if (raw === null) return true;
    return raw === "1" || raw === "true";
  } catch {
    return true;
  }
}

export function setAutoMemoryEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTO_MEMORY_INJECT_LS_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage quota/access errors.
  }
}

// ---------------------------------------------------------------------------
// Memories
// ---------------------------------------------------------------------------

export interface SaveMemoryInput {
  id?: string;
  scope?: MemoryScope;
  scopeId?: string;
  kind?: MemoryKind;
  title: string;
  content: string;
  tags?: string[];
  importance?: MemoryImportance;
}

export interface UpdateMemoryPatch {
  scope?: MemoryScope;
  scopeId?: string;
  kind?: MemoryKind;
  title?: string;
  content?: string;
  tags?: string[];
  importance?: MemoryImportance;
}

export async function saveMemory(input: SaveMemoryInput): Promise<MemoryRecord> {
  const now = Date.now();
  const title = input.title.trim();
  const content = input.content.trim();
  const record: MemoryRecord = {
    id: input.id?.trim() || createId("mem"),
    scope: input.scope ?? "global",
    scopeId: input.scopeId ?? "",
    kind: input.kind ?? "note",
    title,
    content,
    tags: Array.isArray(input.tags)
      ? input.tags.map((t) => t.trim()).filter(Boolean)
      : [],
    importance: input.importance ?? 2,
    createdAt: now,
    updatedAt: now,
  };

  if (memoryDb) {
    await memoryDb.memories.put(record);
  }
  await indexMemoryRecord(record);
  return record;
}

export async function updateMemory(
  id: string,
  patch: UpdateMemoryPatch,
): Promise<MemoryRecord | null> {
  if (!memoryDb) return null;
  const existing = await memoryDb.memories.get(id);
  if (!existing) return null;

  const updated: MemoryRecord = {
    ...existing,
    ...patch,
    title: patch.title !== undefined ? patch.title.trim() : existing.title,
    content: patch.content !== undefined ? patch.content.trim() : existing.content,
    tags:
      patch.tags !== undefined
        ? patch.tags.map((t) => t.trim()).filter(Boolean)
        : existing.tags,
    updatedAt: Date.now(),
  };

  await memoryDb.memories.put(updated);
  await indexMemoryRecord(updated);
  return updated;
}

export async function deleteMemory(id: string): Promise<void> {
  if (memoryDb) {
    await memoryDb.memories.delete(id);
  }
  await removeMemoryRecord(id);
}

export async function listMemories(options?: {
  scope?: MemoryScope;
  scopeId?: string;
  kind?: MemoryKind;
  limit?: number;
}): Promise<MemoryRecord[]> {
  if (!memoryDb) return [];
  let rows = await memoryDb.memories.orderBy("updatedAt").reverse().toArray();
  if (options?.scope) {
    rows = rows.filter((r) => r.scope === options.scope);
  }
  if (options?.scopeId !== undefined) {
    rows = rows.filter((r) => r.scopeId === options.scopeId);
  }
  if (options?.kind) {
    rows = rows.filter((r) => r.kind === options.kind);
  }
  if (options?.limit && options.limit > 0) {
    rows = rows.slice(0, options.limit);
  }
  return rows;
}

export async function searchMemories(
  query: string,
  options?: LocalMemorySearchOptions,
): Promise<MemoryRecord[]> {
  return searchLocalMemories(query, options);
}

export interface BuildMemoryContextOptions {
  scope?: MemoryScope;
  scopeId?: string;
  maxChars?: number;
  limit?: number;
}

/**
 * Formats relevant local memories into a compact context string for prompt injection.
 * Never throws; returns `""` when disabled, empty, or on any error.
 */
export async function buildMemoryContextForPrompt(
  query: string,
  options?: BuildMemoryContextOptions,
): Promise<string> {
  try {
    if (!getAutoMemoryEnabled()) return "";
    const trimmed = query.trim();
    if (!trimmed) return "";

    const maxChars = Math.max(120, options?.maxChars ?? 900);
    const matches = await searchLocalMemories(trimmed, {
      scope: options?.scope,
      scopeId: options?.scopeId,
      limit: options?.limit ?? 6,
    });
    if (matches.length === 0) return "";

    const header = "[Local Memory Context — user-saved notes & facts]\n";
    let body = "";
    for (const mem of matches) {
      const line = `- (${mem.kind}) ${mem.title}: ${mem.content.replace(/\s+/g, " ").trim()}\n`;
      if (header.length + body.length + line.length > maxChars) {
        const remaining = maxChars - header.length - body.length - 4;
        if (remaining > 32) {
          body += `${line.slice(0, remaining).trimEnd()}...\n`;
        }
        break;
      }
      body += line;
    }

    return body ? `${header}${body.trimEnd()}` : "";
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------
// Checkpoints
// ---------------------------------------------------------------------------

export interface SaveCheckpointInput {
  id?: string;
  threadId: string;
  taskType: CheckpointTaskType;
  status?: CheckpointStatus;
  stepIndex: number;
  summary: string;
  stateJson: string;
}

export async function saveCheckpoint(
  input: SaveCheckpointInput,
): Promise<CheckpointRecord> {
  const now = Date.now();
  const record: CheckpointRecord = {
    id: input.id?.trim() || createId("chk"),
    threadId: input.threadId,
    taskType: input.taskType,
    status: input.status ?? "running",
    stepIndex: input.stepIndex,
    summary: input.summary,
    stateJson: input.stateJson,
    createdAt: now,
    updatedAt: now,
  };
  if (memoryDb) {
    await memoryDb.checkpoints.put(record);
  }
  return record;
}

export async function getLatestCheckpoint(
  threadId: string,
): Promise<CheckpointRecord | null> {
  if (!memoryDb) return null;
  const rows = await memoryDb.checkpoints
    .where("threadId")
    .equals(threadId)
    .toArray();
  if (rows.length === 0) return null;
  rows.sort((a, b) => b.updatedAt - a.updatedAt);
  return rows[0] ?? null;
}

export async function listActiveCheckpoints(): Promise<CheckpointRecord[]> {
  if (!memoryDb) return [];
  const rows = await memoryDb.checkpoints
    .where("status")
    .anyOf(["running", "paused"])
    .toArray();
  rows.sort((a, b) => b.updatedAt - a.updatedAt);
  return rows;
}

export async function markCheckpointStatus(
  id: string,
  status: CheckpointStatus,
): Promise<void> {
  if (!memoryDb) return;
  await memoryDb.checkpoints.update(id, {
    status,
    updatedAt: Date.now(),
  });
}

export async function deleteCheckpoint(id: string): Promise<void> {
  if (!memoryDb) return;
  await memoryDb.checkpoints.delete(id);
}

// ---------------------------------------------------------------------------
// Remote Async Jobs (BYOK provider polling tracker)
// ---------------------------------------------------------------------------

export interface UpsertRemoteJobInput {
  id?: string;
  provider: string;
  jobType: RemoteJobType;
  externalJobId: string;
  status?: RemoteJobStatus;
  payloadJson: string;
  resultJson?: string;
  error?: string;
}

export async function upsertRemoteJob(
  input: UpsertRemoteJobInput,
): Promise<RemoteJobRecord> {
  const now = Date.now();
  const id = input.id?.trim() || createId("job");
  const existing = memoryDb ? await memoryDb.remoteJobs.get(id) : undefined;
  const record: RemoteJobRecord = {
    id,
    provider: input.provider,
    jobType: input.jobType,
    externalJobId: input.externalJobId,
    status: input.status ?? existing?.status ?? "queued",
    payloadJson: input.payloadJson,
    resultJson: input.resultJson ?? existing?.resultJson,
    error: input.error ?? existing?.error,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  if (memoryDb) {
    await memoryDb.remoteJobs.put(record);
  }
  return record;
}

export async function listPendingRemoteJobs(): Promise<RemoteJobRecord[]> {
  if (!memoryDb) return [];
  const rows = await memoryDb.remoteJobs
    .where("status")
    .anyOf(["queued", "processing"])
    .toArray();
  rows.sort((a, b) => b.updatedAt - a.updatedAt);
  return rows;
}

export async function updateRemoteJobStatus(
  id: string,
  status: RemoteJobStatus,
  resultJson?: string,
  error?: string,
): Promise<void> {
  if (!memoryDb) return;
  await memoryDb.remoteJobs.update(id, {
    status,
    ...(resultJson !== undefined ? { resultJson } : {}),
    ...(error !== undefined ? { error } : {}),
    updatedAt: Date.now(),
  });
}

export async function deleteRemoteJob(id: string): Promise<void> {
  if (!memoryDb) return;
  await memoryDb.remoteJobs.delete(id);
}

// ---------------------------------------------------------------------------
// Style Sheets
// ---------------------------------------------------------------------------

export interface SaveStyleSheetInput {
  id?: string;
  name: string;
  sourceType?: StyleSheetSourceType;
  styleJson: string;
}

export async function saveStyleSheet(
  input: SaveStyleSheetInput,
): Promise<StyleSheetRecord> {
  const now = Date.now();
  const id = input.id?.trim() || createId("sty");
  const existing = memoryDb ? await memoryDb.styleSheets.get(id) : undefined;
  const record: StyleSheetRecord = {
    id,
    name: input.name.trim(),
    sourceType: input.sourceType ?? "custom",
    styleJson: input.styleJson,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  if (memoryDb) {
    await memoryDb.styleSheets.put(record);
  }
  return record;
}

export async function listStyleSheets(): Promise<StyleSheetRecord[]> {
  if (!memoryDb) return [];
  return memoryDb.styleSheets.orderBy("updatedAt").reverse().toArray();
}

export async function deleteStyleSheet(id: string): Promise<void> {
  if (!memoryDb) return;
  await memoryDb.styleSheets.delete(id);
}

// ---------------------------------------------------------------------------
// Video Projects
// ---------------------------------------------------------------------------

export interface SaveVideoProjectInput {
  id?: string;
  title: string;
  storyId?: string;
  styleSheetId?: string;
  sceneJson: string;
  status?: VideoProjectStatus;
}

export async function saveVideoProject(
  input: SaveVideoProjectInput,
): Promise<VideoProjectRecord> {
  const now = Date.now();
  const id = input.id?.trim() || createId("vid");
  const existing = memoryDb ? await memoryDb.videoProjects.get(id) : undefined;
  const record: VideoProjectRecord = {
    id,
    title: input.title.trim(),
    storyId: input.storyId,
    styleSheetId: input.styleSheetId,
    sceneJson: input.sceneJson,
    status: input.status ?? existing?.status ?? "draft",
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  if (memoryDb) {
    await memoryDb.videoProjects.put(record);
  }
  return record;
}

export async function listVideoProjects(): Promise<VideoProjectRecord[]> {
  if (!memoryDb) return [];
  return memoryDb.videoProjects.orderBy("updatedAt").reverse().toArray();
}

export async function deleteVideoProject(id: string): Promise<void> {
  if (!memoryDb) return;
  await memoryDb.videoProjects.delete(id);
}

// ---------------------------------------------------------------------------
// Diagnostics & Backup Snapshot
// ---------------------------------------------------------------------------

export interface MemoryStats {
  dbName: string;
  available: boolean;
  indexReady: boolean;
  memoriesCount: number;
  checkpointsCount: number;
  activeCheckpointsCount: number;
  remoteJobsCount: number;
  pendingJobsCount: number;
  styleSheetsCount: number;
  videoProjectsCount: number;
}

export async function getMemoryStats(): Promise<MemoryStats> {
  if (!memoryDb) {
    return {
      dbName: MEMORY_DB_NAME,
      available: isMemoryDbAvailable(),
      indexReady: isSearchIndexReady(),
      memoriesCount: 0,
      checkpointsCount: 0,
      activeCheckpointsCount: 0,
      remoteJobsCount: 0,
      pendingJobsCount: 0,
      styleSheetsCount: 0,
      videoProjectsCount: 0,
    };
  }

  try {
    const [
      memoriesCount,
      checkpointsCount,
      activeCheckpointsCount,
      remoteJobsCount,
      pendingJobsCount,
      styleSheetsCount,
      videoProjectsCount,
    ] = await Promise.all([
      memoryDb.memories.count(),
      memoryDb.checkpoints.count(),
      memoryDb.checkpoints.where("status").anyOf(["running", "paused"]).count(),
      memoryDb.remoteJobs.count(),
      memoryDb.remoteJobs.where("status").anyOf(["queued", "processing"]).count(),
      memoryDb.styleSheets.count(),
      memoryDb.videoProjects.count(),
    ]);

    return {
      dbName: MEMORY_DB_NAME,
      available: true,
      indexReady: isSearchIndexReady(),
      memoriesCount,
      checkpointsCount,
      activeCheckpointsCount,
      remoteJobsCount,
      pendingJobsCount,
      styleSheetsCount,
      videoProjectsCount,
    };
  } catch {
    return {
      dbName: MEMORY_DB_NAME,
      available: false,
      indexReady: isSearchIndexReady(),
      memoriesCount: 0,
      checkpointsCount: 0,
      activeCheckpointsCount: 0,
      remoteJobsCount: 0,
      pendingJobsCount: 0,
      styleSheetsCount: 0,
      videoProjectsCount: 0,
    };
  }
}

export async function exportMemorySnapshotJson(): Promise<string> {
  if (!memoryDb) {
    return JSON.stringify(
      {
        version: 1,
        dbName: MEMORY_DB_NAME,
        exportedAt: new Date().toISOString(),
        memories: [],
        checkpoints: [],
        remoteJobs: [],
        styleSheets: [],
        videoProjects: [],
      },
      null,
      2,
    );
  }

  const [memories, checkpoints, remoteJobs, styleSheets, videoProjects] =
    await Promise.all([
      memoryDb.memories.toArray(),
      memoryDb.checkpoints.toArray(),
      memoryDb.remoteJobs.toArray(),
      memoryDb.styleSheets.toArray(),
      memoryDb.videoProjects.toArray(),
    ]);

  return JSON.stringify(
    {
      version: 1,
      dbName: MEMORY_DB_NAME,
      exportedAt: new Date().toISOString(),
      memories,
      checkpoints,
      remoteJobs,
      styleSheets,
      videoProjects,
    },
    null,
    2,
  );
}
