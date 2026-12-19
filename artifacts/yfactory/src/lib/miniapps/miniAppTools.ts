import type {
  UnifiedToolCall,
  UnifiedToolDefinition,
  UnifiedToolResult,
} from "../ai/toolProtocol.ts";
import type { MiniAppCategory, MiniAppRecord } from "./db.ts";
import { createMiniApp, updateMiniApp } from "./miniAppService.ts";

export const CREATE_MINI_APP_TOOL_NAME = "create_mini_app";
export const UPDATE_MINI_APP_TOOL_NAME = "update_mini_app";

export const LOCAL_MINIAPP_TOOLS: ReadonlyArray<UnifiedToolDefinition> = [
  {
    name: CREATE_MINI_APP_TOOL_NAME,
    description:
      "Save a new self-contained interactive mobile mini-app (single HTML/CSS/JS document) to the user's offline YApps shelf. Use `await window.YApp.get(key)` and `await window.YApp.set(key, value)` for persistent offline data storage (never localStorage).",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Short display title of the mini-app (e.g. 'Daily Expense Tracker').",
        },
        description: {
          type: "string",
          description: "One-line description of what the mini-app does.",
        },
        icon: {
          type: "string",
          description: "Single emoji icon representing the mini-app (e.g. '💰', '✅', '🧠', '🧾').",
        },
        category: {
          type: "string",
          enum: ["productivity", "finance", "study", "utility", "creative", "other"],
          description: "Category of the mini-app.",
        },
        htmlCode: {
          type: "string",
          description:
            "Complete self-contained HTML5 document (inline CSS + inline JS, zero external CDNs or network calls) designed mobile-first with RTL/LTR support and offline persistence via window.YApp.get/set/remove/keys/toast.",
        },
      },
      required: ["title", "description", "icon", "category", "htmlCode"],
    },
    source: "local",
  },
  {
    name: UPDATE_MINI_APP_TOOL_NAME,
    description:
      "Update an existing mini-app's HTML code or metadata on the user's YApps shelf while preserving all saved user offline data (appData).",
    parameters: {
      type: "object",
      properties: {
        appId: {
          type: "string",
          description: "The ID of the existing mini-app to update.",
        },
        title: {
          type: "string",
          description: "Optional updated title.",
        },
        description: {
          type: "string",
          description: "Optional updated description.",
        },
        icon: {
          type: "string",
          description: "Optional updated emoji icon.",
        },
        category: {
          type: "string",
          enum: ["productivity", "finance", "study", "utility", "creative", "other"],
          description: "Optional updated category.",
        },
        htmlCode: {
          type: "string",
          description: "Complete updated self-contained HTML5 document.",
        },
      },
      required: ["appId", "htmlCode"],
    },
    source: "local",
  },
];

export function isLocalMiniAppTool(toolName: string): boolean {
  return (
    toolName === CREATE_MINI_APP_TOOL_NAME ||
    toolName === UPDATE_MINI_APP_TOOL_NAME
  );
}

export type MiniAppToolEvent = {
  id: string;
  op: "created" | "updated";
  appId: string;
  title: string;
  description: string;
  icon: string;
  category: MiniAppCategory;
  version: number;
};

function makeEventId(): string {
  return `yappevt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const VALID_CATEGORIES = new Set<MiniAppCategory>([
  "productivity",
  "finance",
  "study",
  "utility",
  "creative",
  "other",
]);

function coerceCategory(raw: unknown): MiniAppCategory {
  if (typeof raw === "string" && VALID_CATEGORIES.has(raw as MiniAppCategory)) {
    return raw as MiniAppCategory;
  }
  return "utility";
}

/**
 * Concise 3-line system hint guiding the model to build offline, self-contained,
 * mobile-first RTL/LTR-aware mini-apps using `window.YApp` and saving via `create_mini_app`.
 */
export function buildMiniAppsSystemPrompt(editingApp?: MiniAppRecord | null): string {
  const lines = [
    "[YApps Mini-Apps Builder]",
    "Whenever the user asks to build/create a mini-app, personal tool, tracker, calculator, flashcards, timer, or interactive utility, generate ONE self-contained mobile-first RTL/LTR-aware HTML/CSS/JS document (zero external CDNs/fetches, calm dark theme matching #1B1B1A), persist offline data exclusively via `await window.YApp.get(key)` / `await window.YApp.set(key, val)` (never `localStorage`), and save it using `create_mini_app`.",
    "When modifying an existing mini-app, use `update_mini_app` with the provided `appId` so saved user data is preserved.",
  ];
  if (editingApp) {
    lines.push(
      `[Active Mini-App Edit Context] appId="${editingApp.id}" title="${editingApp.title}" v${editingApp.version}. Update this app in place using \`${UPDATE_MINI_APP_TOOL_NAME}\`.`,
    );
  }
  return lines.join("\n");
}

export async function executeLocalMiniAppTool(
  call: UnifiedToolCall,
): Promise<{ result: UnifiedToolResult; event?: MiniAppToolEvent }> {
  try {
    if (call.name === CREATE_MINI_APP_TOOL_NAME) {
      const title = typeof call.parsedArgs.title === "string" ? call.parsedArgs.title : "Mini-App";
      const description =
        typeof call.parsedArgs.description === "string" ? call.parsedArgs.description : "";
      const icon = typeof call.parsedArgs.icon === "string" ? call.parsedArgs.icon : "🧩";
      const category = coerceCategory(call.parsedArgs.category);
      const htmlCode =
        typeof call.parsedArgs.htmlCode === "string" ? call.parsedArgs.htmlCode : "";

      const saved = await createMiniApp({
        title,
        description,
        icon,
        category,
        htmlCode,
      });

      const event: MiniAppToolEvent = {
        id: makeEventId(),
        op: "created",
        appId: saved.id,
        title: saved.title,
        description: saved.description,
        icon: saved.icon,
        category: saved.category,
        version: saved.version,
      };

      return {
        result: {
          toolCallId: call.id,
          name: call.name,
          outputText: JSON.stringify({
            appId: saved.id,
            title: saved.title,
            status: "saved",
            version: saved.version,
          }),
          isError: false,
          meta: { miniAppEvent: event },
        },
        event,
      };
    }

    if (call.name === UPDATE_MINI_APP_TOOL_NAME) {
      const appId = typeof call.parsedArgs.appId === "string" ? call.parsedArgs.appId.trim() : "";
      const title = typeof call.parsedArgs.title === "string" ? call.parsedArgs.title : undefined;
      const description =
        typeof call.parsedArgs.description === "string"
          ? call.parsedArgs.description
          : undefined;
      const icon = typeof call.parsedArgs.icon === "string" ? call.parsedArgs.icon : undefined;
      const category =
        call.parsedArgs.category !== undefined
          ? coerceCategory(call.parsedArgs.category)
          : undefined;
      const htmlCode =
        typeof call.parsedArgs.htmlCode === "string" ? call.parsedArgs.htmlCode : "";

      const updated = await updateMiniApp({
        appId,
        title,
        description,
        icon,
        category,
        htmlCode,
      });

      const event: MiniAppToolEvent = {
        id: makeEventId(),
        op: "updated",
        appId: updated.id,
        title: updated.title,
        description: updated.description,
        icon: updated.icon,
        category: updated.category,
        version: updated.version,
      };

      return {
        result: {
          toolCallId: call.id,
          name: call.name,
          outputText: JSON.stringify({
            appId: updated.id,
            title: updated.title,
            status: "saved",
            version: updated.version,
          }),
          isError: false,
          meta: { miniAppEvent: event },
        },
        event,
      };
    }

    return {
      result: {
        toolCallId: call.id,
        name: call.name,
        outputText: JSON.stringify({
          ok: false,
          error: `Unknown mini-app tool: ${call.name}`,
        }),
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
          error: err instanceof Error ? err.message : "Failed to save mini-app.",
        }),
        isError: true,
      },
    };
  }
}
