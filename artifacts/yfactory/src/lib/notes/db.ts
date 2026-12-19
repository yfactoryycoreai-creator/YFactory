import Dexie, { type Table } from "dexie";

export const NOTES_DB_NAME = "yfactory_notes_v1";

export type VoiceNoteSourceType = "recorded" | "imported" | "pasted";
export type VoiceNoteLanguage = "auto" | "ar" | "en" | "mixed";

export type VoiceNoteActionItem = {
  id: string;
  text: string;
  done: boolean;
  dueHint?: string;
};

export type VoiceNoteRecord = {
  id: string;
  title: string;
  sourceType: VoiceNoteSourceType;
  fileName?: string;
  durationSec?: number;
  language: VoiceNoteLanguage;
  transcript: string;
  summary: string;
  keyPoints: string[];
  decisions: string[];
  actionItems: VoiceNoteActionItem[];
  tags: string[];
  providerUsed?: string;
  savedToMemory: boolean;
  createdAt: number;
  updatedAt: number;
};

export class YFactoryNotesDB extends Dexie {
  voiceNotes!: Table<VoiceNoteRecord, string>;

  constructor() {
    super(NOTES_DB_NAME);
    this.version(1).stores({
      voiceNotes: "id, sourceType, language, createdAt, updatedAt, *tags",
    });
  }
}

let dbInstance: YFactoryNotesDB | null = null;

export function isNotesDbAvailable(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

export function getNotesDb(): YFactoryNotesDB | null {
  if (!isNotesDbAvailable()) return null;
  if (!dbInstance) {
    dbInstance = new YFactoryNotesDB();
  }
  return dbInstance;
}
