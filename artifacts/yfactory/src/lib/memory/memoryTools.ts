import type {
  UnifiedToolCall,
  UnifiedToolDefinition,
  UnifiedToolResult,
} from "../ai/toolProtocol.ts";
import type { MemoryImportance, MemoryKind, MemoryRecord } from "./db.ts";
import { forgetMatchingMemory, upsertAutoMemory } from "./memoryService.ts";

export const SAVE_USER_MEMORY_TOOL_NAME = "save_user_memory";
export const FORGET_USER_MEMORY_TOOL_NAME = "forget_user_memory";

export const LOCAL_MEMORY_TOOLS: ReadonlyArray<UnifiedToolDefinition> = [
  {
    name: SAVE_USER_MEMORY_TOOL_NAME,
    description:
      "Save or update a durable fact or preference about the user in local device memory. Use ONLY for lasting personal details (name, language, profession, style/preferences, ongoing projects/story facts). NEVER store secrets, API keys, tokens, passwords, or temporary questions.",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Short descriptive label (2-6 words), e.g. 'User Name' or 'Preferred Language'.",
        },
        content: {
          type: "string",
          description: "Concise durable fact to remember.",
        },
        kind: {
          type: "string",
          enum: ["fact", "preference", "character", "story_bible", "note"],
          description: "Category of memory.",
        },
        importance: {
          type: "integer",
          enum: [1, 2, 3],
          description: "3 for Core Profile identity/preferences always loaded on every chat, 2 for topical facts, 1 for minor notes.",
        },
      },
      required: ["title", "content", "kind", "importance"],
    },
    source: "local",
  },
  {
    name: FORGET_USER_MEMORY_TOOL_NAME,
    description:
      "Delete a previously saved local memory when the user explicitly asks you to forget something.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Keywords describing the memory to remove.",
        },
      },
      required: ["query"],
    },
    source: "local",
  },
];

export function isLocalMemoryTool(toolName: string): boolean {
  return (
    toolName === SAVE_USER_MEMORY_TOOL_NAME ||
    toolName === FORGET_USER_MEMORY_TOOL_NAME
  );
}

export type MemoryToolEvent = {
  id: string;
  op: "created" | "updated" | "deleted";
  title: string;
  content: string;
  recordId: string;
  previousRecord?: MemoryRecord;
  deletedRecord?: MemoryRecord;
  undone?: boolean;
};

const VALID_KINDS = new Set<MemoryKind>([
  "fact",
  "preference",
  "character",
  "story_bible",
  "note",
]);

function coerceKind(raw: unknown): MemoryKind {
  if (typeof raw === "string" && VALID_KINDS.has(raw as MemoryKind)) {
    return raw as MemoryKind;
  }
  return "fact";
}

function coerceImportance(raw: unknown, kind: MemoryKind): MemoryImportance {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (num === 1 || num === 2 || num === 3) return num;
  return kind === "preference" ? 3 : 2;
}

function makeEventId(): string {
  return `memevt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Concise auto-learning system instruction appended only when auto-learn memory is enabled.
 * Includes the invisible `<yfactory_memory_op>` tag format solely as a fallback for models
 * that do not support native `tool_calls`.
 */
export function buildAutoMemorySystemPrompt(useTagFallback: boolean): string {
  const core = [
    "[Automatic Memory Policy]",
    `Use \`${SAVE_USER_MEMORY_TOOL_NAME}\` ONLY when the user shares durable personal details (name, language, profession, permanent style/preferences, ongoing projects/story facts). Use importance=3 for core identity/preferences and importance=2 for topical facts.`,
    `NEVER save temporary questions, chit-chat, passwords, API keys, tokens, or secrets. Use \`${FORGET_USER_MEMORY_TOOL_NAME}\` when the user explicitly asks to forget a saved detail.`,
  ];
  if (useTagFallback) {
    core.push(
      `If native tool calls are unavailable, you may emit at the end of your reply: <yfactory_memory_op>{"op":"save","title":"...","content":"...","kind":"preference","importance":3}</yfactory_memory_op> or <yfactory_memory_op>{"op":"forget","query":"..."}</yfactory_memory_op> (it will be hidden from the user).`,
    );
  }
  return core.join("\n");
}

/**
 * Executes a single local memory tool call (`save_user_memory` or `forget_user_memory`)
 * against the local Dexie + Orama engine. Never throws.
 */
export async function executeLocalMemoryTool(
  call: UnifiedToolCall,
): Promise<{ result: UnifiedToolResult; event?: MemoryToolEvent }> {
  try {
    if (call.name === SAVE_USER_MEMORY_TOOL_NAME) {
      const title = typeof call.parsedArgs.title === "string" ? call.parsedArgs.title : "";
      const content =
        typeof call.parsedArgs.content === "string" ? call.parsedArgs.content : "";
      const kind = coerceKind(call.parsedArgs.kind);
      const importance = coerceImportance(call.parsedArgs.importance, kind);

      const res = await upsertAutoMemory({ title, content, kind, importance });
      if (res.action === "skipped" || !res.record) {
        return {
          result: {
            toolCallId: call.id,
            name: call.name,
            outputText: JSON.stringify({
              ok: res.reason === "duplicate",
              action: "skipped",
              reason: res.reason ?? "invalid",
            }),
            isError: res.reason === "secret_detected" || res.reason === "empty_fields",
          },
        };
      }

      const event: MemoryToolEvent = {
        id: makeEventId(),
        op: res.action,
        title: res.record.title,
        content: res.record.content,
        recordId: res.record.id,
        ...(res.previousRecord ? { previousRecord: res.previousRecord } : {}),
      };
      return {
        result: {
          toolCallId: call.id,
          name: call.name,
          outputText: JSON.stringify({
            ok: true,
            action: res.action,
            id: res.record.id,
            title: res.record.title,
          }),
          isError: false,
          meta: { memoryEvent: event },
        },
        event,
      };
    }

    if (call.name === FORGET_USER_MEMORY_TOOL_NAME) {
      const query = typeof call.parsedArgs.query === "string" ? call.parsedArgs.query : "";
      const { deleted } = await forgetMatchingMemory(query);
      if (!deleted) {
        return {
          result: {
            toolCallId: call.id,
            name: call.name,
            outputText: JSON.stringify({ ok: false, action: "not_found" }),
            isError: false,
          },
        };
      }
      const event: MemoryToolEvent = {
        id: makeEventId(),
        op: "deleted",
        title: deleted.title,
        content: deleted.content,
        recordId: deleted.id,
        deletedRecord: deleted,
      };
      return {
        result: {
          toolCallId: call.id,
          name: call.name,
          outputText: JSON.stringify({
            ok: true,
            action: "deleted",
            title: deleted.title,
          }),
          isError: false,
          meta: { memoryEvent: event },
        },
        event,
      };
    }

    return {
      result: {
        toolCallId: call.id,
        name: call.name,
        outputText: JSON.stringify({ ok: false, error: `Unknown local tool: ${call.name}` }),
        isError: true,
      },
    };
  } catch (err) {
    return {
      result: {
        toolCallId: call.id,
        name: call.name,
        outputText: JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : "Local memory tool failed.",
        }),
        isError: true,
      },
    };
  }
}

const MEMORY_OP_TAG_RE = /<yfactory_memory_op\b[^>]*>([\s\S]*?)<\/yfactory_memory_op>/gi;

/**
 * Pure parser that extracts and completely strips all `<yfactory_memory_op>` fallback tags
 * from assistant text so raw tags are never rendered in the chat UI.
 */
export function parseAndStripFallbackMemoryOps(rawText: string): {
  cleanText: string;
  ops: Array<
    | {
        op: "save";
        title: string;
        content: string;
        kind: MemoryKind;
        importance: MemoryImportance;
      }
    | { op: "forget"; query: string }
  >;
} {
  if (!rawText || !/<yfactory_memory_op\b/i.test(rawText)) {
    return { cleanText: rawText, ops: [] };
  }

  const ops: Array<
    | {
        op: "save";
        title: string;
        content: string;
        kind: MemoryKind;
        importance: MemoryImportance;
      }
    | { op: "forget"; query: string }
  > = [];

  const cleanText = rawText
    .replace(MEMORY_OP_TAG_RE, (_full, inner: string) => {
      try {
        const parsed = JSON.parse(inner.trim()) as Record<string, unknown>;
        if (parsed.op === "save") {
          const title = typeof parsed.title === "string" ? parsed.title.trim() : "";
          const content = typeof parsed.content === "string" ? parsed.content.trim() : "";
          if (title && content) {
            const kind = coerceKind(parsed.kind);
            const importance = coerceImportance(parsed.importance, kind);
            ops.push({ op: "save", title, content, kind, importance });
          }
        } else if (parsed.op === "forget") {
          const query = typeof parsed.query === "string" ? parsed.query.trim() : "";
          if (query) {
            ops.push({ op: "forget", query });
          }
        }
      } catch {
        // Malformed tag is still stripped cleanly so raw JSON never leaks.
      }
      return "";
    })
    .replace(/<yfactory_memory_op\b[\s\S]*$/i, "")
    .trim();

  return { cleanText, ops };
}

/**
 * Fallback zero-extra-cost executor for non-tool models: parses, strips, and executes
 * any `<yfactory_memory_op>` tags emitted inside the assistant's reply.
 */
export async function extractAndExecuteFallbackMemoryOps(
  rawText: string,
): Promise<{ cleanText: string; events: MemoryToolEvent[] }> {
  const { cleanText, ops } = parseAndStripFallbackMemoryOps(rawText);
  if (ops.length === 0) return { cleanText, events: [] };

  const events: MemoryToolEvent[] = [];
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i]!;
    if (op.op === "save") {
      const { event } = await executeLocalMemoryTool({
        id: `fallback_save_${i}`,
        name: SAVE_USER_MEMORY_TOOL_NAME,
        argumentsJson: JSON.stringify(op),
        parsedArgs: op,
      });
      if (event) events.push(event);
    } else if (op.op === "forget") {
      const { event } = await executeLocalMemoryTool({
        id: `fallback_forget_${i}`,
        name: FORGET_USER_MEMORY_TOOL_NAME,
        argumentsJson: JSON.stringify(op),
        parsedArgs: op,
      });
      if (event) events.push(event);
    }
  }
  return { cleanText, events };
}
