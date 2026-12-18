import Dexie, { type Table } from "dexie";

export const MEMORY_DB_NAME = "yfactory_memory_v1";

export type MemoryScope = "global" | "story" | "chat" | "style";
export type MemoryKind =
  | "fact"
  | "character"
  | "preference"
  | "story_bible"
  | "note";
export type MemoryImportance = 1 | 2 | 3;

export interface MemoryRecord {
  id: string;
  scope: MemoryScope;
  scopeId: string;
  kind: MemoryKind;
  title: string;
  content: string;
  tags: string[];
  importance: MemoryImportance;
  createdAt: number;
  updatedAt: number;
}

export type CheckpointTaskType = "chat" | "story" | "agent" | "export";
export type CheckpointStatus = "running" | "paused" | "completed" | "failed";

export interface CheckpointRecord {
  id: string;
  threadId: string;
  taskType: CheckpointTaskType;
  status: CheckpointStatus;
  stepIndex: number;
  summary: string;
  stateJson: string;
  createdAt: number;
  updatedAt: number;
}

export type RemoteJobType = "video" | "image" | "response" | "ffmpeg" | "other";
export type RemoteJobStatus = "queued" | "processing" | "succeeded" | "failed";

export interface RemoteJobRecord {
  id: string;
  provider: string;
  jobType: RemoteJobType;
  externalJobId: string;
  status: RemoteJobStatus;
  payloadJson: string;
  resultJson?: string;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export type StyleSheetSourceType = "cloned" | "preset" | "custom";

export interface StyleSheetRecord {
  id: string;
  name: string;
  sourceType: StyleSheetSourceType;
  styleJson: string;
  createdAt: number;
  updatedAt: number;
}

export type VideoProjectStatus = "draft" | "rendering" | "done";

export interface VideoProjectRecord {
  id: string;
  title: string;
  storyId?: string;
  styleSheetId?: string;
  sceneJson: string;
  status: VideoProjectStatus;
  createdAt: number;
  updatedAt: number;
}

export class YFactoryMemoryDB extends Dexie {
  memories!: Table<MemoryRecord, string>;
  checkpoints!: Table<CheckpointRecord, string>;
  remoteJobs!: Table<RemoteJobRecord, string>;
  styleSheets!: Table<StyleSheetRecord, string>;
  videoProjects!: Table<VideoProjectRecord, string>;

  constructor() {
    super(MEMORY_DB_NAME);
    this.version(1).stores({
      memories: "id, scope, scopeId, kind, importance, updatedAt, *tags",
      checkpoints: "id, threadId, taskType, status, updatedAt",
      remoteJobs: "id, provider, jobType, externalJobId, status, updatedAt",
      styleSheets: "id, name, sourceType, updatedAt",
      videoProjects: "id, storyId, styleSheetId, status, updatedAt",
    });
  }
}

export function isMemoryDbAvailable(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

function createMemoryDbSafe(): YFactoryMemoryDB | null {
  if (!isMemoryDbAvailable()) return null;
  try {
    return new YFactoryMemoryDB();
  } catch {
    return null;
  }
}

/**
 * Isolated local-first Dexie database singleton (`yfactory_memory_v1`).
 * Will be `null` in SSR or restricted environments without IndexedDB so callers
 * can degrade gracefully without crashing the app.
 */
export const memoryDb: YFactoryMemoryDB | null = createMemoryDbSafe();
