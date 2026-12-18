import {
  create,
  insert,
  insertMultiple,
  remove,
  search,
  type AnyOrama,
} from "@orama/orama";
import { normalizeSearchText } from "./arabicNormalize";
import { memoryDb, type MemoryRecord, type MemoryScope } from "./db";

const memorySchema = {
  id: "string",
  title: "string",
  content: "string",
  normalizedText: "string",
  scope: "string",
  scopeId: "string",
  kind: "string",
  tagsText: "string",
} as const;

type MemorySearchDoc = {
  id: string;
  title: string;
  content: string;
  normalizedText: string;
  scope: string;
  scopeId: string;
  kind: string;
  tagsText: string;
};

export interface LocalMemorySearchOptions {
  scope?: MemoryScope;
  scopeId?: string;
  limit?: number;
  tolerance?: number;
}

let oramaDb: AnyOrama | null = null;
let initPromise: Promise<AnyOrama> | null = null;
let indexReady = false;
const recordCache = new Map<string, MemoryRecord>();

function toSearchDoc(record: MemoryRecord): MemorySearchDoc {
  const tagsText = Array.isArray(record.tags) ? record.tags.join(" ") : "";
  const combined = `${record.title} ${record.content} ${tagsText} ${record.kind}`;
  return {
    id: record.id,
    title: record.title,
    content: record.content,
    normalizedText: normalizeSearchText(combined),
    scope: record.scope,
    scopeId: record.scopeId,
    kind: record.kind,
    tagsText,
  };
}

function createEmptyIndex(): AnyOrama {
  return create({
    schema: memorySchema,
  });
}

async function ensureIndexInitialized(): Promise<AnyOrama> {
  if (oramaDb && indexReady) return oramaDb;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const db = createEmptyIndex();
    recordCache.clear();

    if (memoryDb) {
      try {
        const rows = await memoryDb.memories.toArray();
        if (rows.length > 0) {
          const docs = rows.map((row) => {
            recordCache.set(row.id, row);
            return toSearchDoc(row);
          });
          await insertMultiple(db, docs);
        }
      } catch {
        // Degrade cleanly to an empty in-memory index if IndexedDB is unavailable/blocked.
      }
    }

    oramaDb = db;
    indexReady = true;
    return db;
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

export function isSearchIndexReady(): boolean {
  return indexReady;
}

export async function rebuildMemoryIndex(): Promise<void> {
  oramaDb = null;
  indexReady = false;
  initPromise = null;
  await ensureIndexInitialized();
}

export async function indexMemoryRecord(record: MemoryRecord): Promise<void> {
  const db = await ensureIndexInitialized();
  const existed = recordCache.has(record.id);
  recordCache.set(record.id, record);

  if (existed) {
    try {
      await remove(db, record.id);
    } catch {
      // Ignore if the document was not yet present in the Orama store.
    }
  }

  try {
    await insert(db, toSearchDoc(record));
  } catch {
    // If insert collides for any reason, rebuild once to keep index consistent.
    await rebuildMemoryIndex();
  }
}

export async function removeMemoryRecord(id: string): Promise<void> {
  const db = await ensureIndexInitialized();
  recordCache.delete(id);
  try {
    await remove(db, id);
  } catch {
    // Safe no-op if already absent.
  }
}

function matchesScope(
  record: MemoryRecord,
  scope?: MemoryScope,
  scopeId?: string,
): boolean {
  if (scope && record.scope !== scope) return false;
  if (scopeId !== undefined && record.scopeId !== scopeId) return false;
  return true;
}

function importanceBoost(importance: MemoryRecord["importance"]): number {
  if (importance === 3) return 1.3;
  if (importance === 2) return 1.12;
  return 1.0;
}

export async function searchLocalMemories(
  query: string,
  options?: LocalMemorySearchOptions,
): Promise<MemoryRecord[]> {
  const db = await ensureIndexInitialized();
  const limit = Math.max(1, options?.limit ?? 10);
  const tolerance = options?.tolerance ?? 1;
  const scope = options?.scope;
  const scopeId = options?.scopeId;

  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) {
    return Array.from(recordCache.values())
      .filter((rec) => matchesScope(rec, scope, scopeId))
      .sort((a, b) => b.importance - a.importance || b.updatedAt - a.updatedAt)
      .slice(0, limit);
  }

  const where: Record<string, string> = {};
  if (scope) where.scope = scope;
  if (scopeId !== undefined) where.scopeId = scopeId;

  const result = await search(db, {
    term: normalizedQuery,
    properties: ["normalizedText", "title", "content", "tagsText"],
    tolerance,
    limit: Math.max(limit * 2, 16),
    ...(Object.keys(where).length > 0 ? { where } : {}),
  });

  const ranked: Array<{ record: MemoryRecord; boostedScore: number }> = [];
  for (const hit of result.hits) {
    const rec = recordCache.get(hit.id);
    if (!rec) continue;
    if (!matchesScope(rec, scope, scopeId)) continue;
    ranked.push({
      record: rec,
      boostedScore: (typeof hit.score === "number" ? hit.score : 1) * importanceBoost(rec.importance),
    });
  }

  ranked.sort(
    (a, b) =>
      b.boostedScore - a.boostedScore || b.record.updatedAt - a.record.updatedAt,
  );

  return ranked.slice(0, limit).map((item) => item.record);
}
