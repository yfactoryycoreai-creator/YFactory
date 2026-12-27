/**
 * Real Full-Permission Agent IA Executable Tool Registry & Multi-Step Executor for React YFactory.
 *
 * When `Agent IA` ("Accès complet à l'agent") is enabled, these explicit JSON tool schemas are
 * sent directly to the active AI provider (OpenAI / OpenRouter / Anthropic / Gemini / compatible)
 * and executed inside the browser against YFactory's real in-app workspaces:
 * - `web_search` / `deep_search` (real YSearch multi-source search)
 * - `create_or_update_yapp` (writes HTML/CSS/JS mini-app to YApps + 1-tap Open in YApps card)
 * - `create_motion_project` (hands off motion scenes/scripts to YMotion + 1-tap Open in YMotion card)
 * - `manage_ynotes` (create / read / search notes in YNotes)
 * - `manage_my_stories` (list / create / update scenes in My Stories)
 * - `generate_image` (triggers the configured browser image engine)
 * - `call_mcp_tool` (invokes any connected remote MCP connector tool)
 */

import type {
  UnifiedToolCall,
  UnifiedToolDefinition,
  UnifiedToolResult,
} from "../ai/toolProtocol.ts";
import type { NormalizedStreamEvent } from "../streaming/timelineNormalizer.ts";

export type AgentActionCard = {
  id: string;
  kind: "yapp" | "ymotion" | "ynote" | "story" | "image";
  targetId: string;
  title: string;
  subtitle?: string;
};

export type NativeAgentToolHandlers = {
  webSearch: (query: string, deep: boolean) => Promise<{ summary: string; sourceCount: number }>;
  createOrUpdateYApp: (args: {
    appId?: string;
    title: string;
    description?: string;
    html: string;
  }) => Promise<{ id: string; title: string; op: "created" | "updated" }>;
  createMotionProject: (args: {
    title: string;
    topic: string;
    track?: "documentary" | "explainer" | "storyboard";
    aspectRatio?: "9:16" | "16:9";
    language?: string;
    scenes?: Array<{
      title: string;
      narration: string;
      visualQuery?: string;
      cameraPrompt?: string;
      durationSec?: number;
    }>;
    scriptCode?: string;
  }) => Promise<{ id: string; title: string; sceneCount: number }>;
  manageYNotes: (args: {
    action: "create" | "read" | "list" | "search";
    title?: string;
    content?: string;
    query?: string;
  }) => Promise<{ id?: string; summary: string }>;
  manageMyStories: (args: {
    action: "list" | "create" | "update_scene";
    storyId?: string;
    title?: string;
    topic?: string;
    narration?: string;
    sceneTitle?: string;
    imagePrompt?: string;
    motionPrompt?: string;
  }) => Promise<{ id?: string; title?: string; summary: string }>;
  generateImage: (args: {
    prompt: string;
    aspectRatio?: string;
    style?: string;
  }) => Promise<{ url?: string; provider?: string; summary: string }>;
  callMcpTool: (args: {
    serverName?: string;
    toolName: string;
    arguments?: Record<string, unknown>;
  }) => Promise<{ output: string; isError?: boolean }>;
};

export const NATIVE_AGENT_TOOL_NAMES = new Set<string>([
  "web_search",
  "deep_search",
  "create_or_update_yapp",
  "create_motion_project",
  "manage_ynotes",
  "manage_my_stories",
  "generate_image",
  "call_mcp_tool",
]);

export function isNativeAgentTool(name: string): boolean {
  return NATIVE_AGENT_TOOL_NAMES.has(name.trim());
}

export const NATIVE_AGENT_TOOL_DEFINITIONS: UnifiedToolDefinition[] = [
  {
    name: "web_search",
    description:
      "Execute a real YSearch multi-source web search and return fresh verified sources, snippets, and URLs.",
    source: "local",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Clean search query in the user's language or English." },
      },
      required: ["query"],
    },
  },
  {
    name: "deep_search",
    description:
      "Execute a deeper multi-wave YSearch research lookup with page reading for complex comparisons, pricing, or technical research.",
    source: "local",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Focused deep research query." },
      },
      required: ["query"],
    },
  },
  {
    name: "create_or_update_yapp",
    description:
      "Create or update a real interactive self-contained HTML/CSS/JS mini-app inside YFactory YApps and show a 1-tap Open in YApps card.",
    source: "local",
    parameters: {
      type: "object",
      properties: {
        app_id: { type: "string", description: "Optional existing YApp ID to update." },
        title: { type: "string", description: "Short clear title of the mini-app." },
        description: { type: "string", description: "One-line summary of what the app does." },
        html: {
          type: "string",
          description: "Complete self-contained HTML document including inline <style> and <script>.",
        },
      },
      required: ["title", "html"],
    },
  },
  {
    name: "create_motion_project",
    description:
      "Create a motion graphics / video storyboard or animated code project directly inside YFactory YMotion and show a 1-tap Open in YMotion card. NEVER tell the user to run Python or desktop commands.",
    source: "local",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Project title." },
        topic: { type: "string", description: "Core subject or creative brief." },
        track: {
          type: "string",
          enum: ["storyboard", "explainer", "documentary"],
          description: "YMotion track type.",
        },
        aspect_ratio: { type: "string", enum: ["9:16", "16:9"] },
        language: { type: "string", description: "ISO code (ar, fr, en)." },
        scenes: {
          type: "array",
          description: "Ordered motion scenes with narration and camera/visual prompts.",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              narration: { type: "string" },
              visual_query: { type: "string" },
              camera_prompt: { type: "string" },
              duration_sec: { type: "number" },
            },
          },
        },
        script_code: {
          type: "string",
          description: "Optional interactive HTML/Canvas/SVG motion graphics script for YMotion.",
        },
      },
      required: ["title", "topic"],
    },
  },
  {
    name: "manage_ynotes",
    description: "Create, read, list, or search personal notes inside YFactory YNotes.",
    source: "local",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["create", "read", "list", "search"] },
        title: { type: "string", description: "Note title (for create)." },
        content: { type: "string", description: "Note body text (for create)." },
        query: { type: "string", description: "Search keyword (for search/read)." },
      },
      required: ["action"],
    },
  },
  {
    name: "manage_my_stories",
    description: "List, create, or update story chapters and scenes inside YFactory My Stories.",
    source: "local",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "create", "update_scene"] },
        story_id: { type: "string" },
        title: { type: "string" },
        topic: { type: "string" },
        scene_title: { type: "string" },
        narration: { type: "string" },
        image_prompt: { type: "string" },
        motion_prompt: { type: "string" },
      },
      required: ["action"],
    },
  },
  {
    name: "generate_image",
    description: "Generate a real visual using the user's configured image provider and display it inline in chat.",
    source: "local",
    parameters: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Detailed visual prompt describing the image." },
        aspect_ratio: { type: "string", enum: ["1:1", "16:9", "9:16", "4:3", "3:4"] },
        style: { type: "string", description: "Optional visual style (photo, cinematic, illustration, minimalist)." },
      },
      required: ["prompt"],
    },
  },
  {
    name: "call_mcp_tool",
    description:
      "Invoke a tool exposed by any connected MCP connector (GitHub, Higgsfield, Cloudflare, etc.).",
    source: "local",
    parameters: {
      type: "object",
      properties: {
        server_name: { type: "string", description: "Connected MCP server name (optional if tool_name is unique)." },
        tool_name: { type: "string", description: "Exact MCP tool name to invoke." },
        arguments: { type: "object", description: "JSON arguments for the MCP tool." },
      },
      required: ["tool_name"],
    },
  },
];

export function buildMobileYFactoryAgentSystemPrompt(locale = "fr"): string {
  const lower = locale.toLowerCase();
  const langRule = lower.startsWith("ar")
    ? "Respond in Arabic unless the user writes in another language."
    : lower.startsWith("en")
      ? "Respond in English unless the user writes in another language."
      : "Respond in French unless the user writes in another language.";

  return [
    "YFACTORY MOBILE FULL-PERMISSION AGENT RUNTIME (MANDATORY):",
    "You are running inside YFactory (mobile & web AI studio) with REAL, DIRECT executable tools.",
    "Available native tools:",
    "- `web_search` / `deep_search`: Run live YSearch multi-source search for fresh facts & citations.",
    "- `create_or_update_yapp`: Write real interactive HTML/CSS/JS mini-apps directly into YApps.",
    "- `create_motion_project`: Create motion graphics scripts/scenes directly inside YMotion Studio.",
    "- `manage_ynotes`: Create, read, list, and search the user's notes inside YNotes.",
    "- `manage_my_stories`: List, create, and update chapters/scenes inside My Stories.",
    "- `generate_image`: Generate visuals with the user's configured image provider.",
    "- `call_mcp_tool`: Invoke connected MCP connectors (GitHub, Higgsfield, Cloudflare, etc.).",
    "STRICT EXECUTION RULES:",
    "1. ALWAYS execute user requests directly via tool calls instead of writing passive manual instructions.",
    "2. NEVER tell the user to run desktop terminal commands or Python scripts (such as `python motion_ad.py`, `ffmpeg`, or Windows paths like `C:\\Windows\\Fonts`). The user is on YFactory mobile — use `create_motion_project` or `create_or_update_yapp` directly instead.",
    "3. When a tool succeeds, summarize clearly what was created/found and point the user to the 1-tap open card.",
    `4. ${langRule}`,
  ].join("\n");
}

function summarizeInputForTimeline(args: Record<string, unknown>): string {
  const entries = Object.entries(args).slice(0, 5);
  if (entries.length === 0) return "";
  return entries
    .map(([k, v]) => {
      const s = typeof v === "string" ? v : JSON.stringify(v);
      return `${k}: ${s.length > 140 ? `${s.slice(0, 140)}…` : s}`;
    })
    .join("\n");
}

export async function executeNativeAgentTool(
  toolCall: UnifiedToolCall,
  handlers: NativeAgentToolHandlers,
  options?: {
    locale?: string;
    onTimelineEvent?: (event: NormalizedStreamEvent) => void;
    onActionCard?: (card: AgentActionCard) => void;
  },
): Promise<UnifiedToolResult> {
  const name = toolCall.name.trim();
  const args = toolCall.parsedArgs ?? {};
  const lower = (options?.locale ?? "fr").toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  const tr = (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en);

  const stepId = `agent_${toolCall.id}`;
  const inputSummary = summarizeInputForTimeline(args);

  const startTitleAndCategory = (): { title: string; category: string } => {
    switch (name) {
      case "web_search": {
        const q = String(args.query ?? "").trim();
        return {
          title: q ? tr(`البحث عن «${q.slice(0, 52)}»`, `Recherche « ${q.slice(0, 52)} »`, `Searching «${q.slice(0, 52)}»`) : tr("بحث الويب", "Recherche Web", "Web Search"),
          category: "search",
        };
      }
      case "deep_search": {
        const q = String(args.query ?? "").trim();
        return {
          title: q ? tr(`بحث عميق عن «${q.slice(0, 48)}»`, `Recherche approfondie « ${q.slice(0, 48)} »`, `Deep search «${q.slice(0, 48)}»`) : tr("بحث عميق", "Recherche approfondie", "Deep Search"),
          category: "search",
        };
      }
      case "create_or_update_yapp": {
        const t = String(args.title ?? "YApp").trim();
        return {
          title: tr(`إنشاء تطبيق YApps: ${t}`, `Création YApp : ${t}`, `Building YApp: ${t}`),
          category: "file",
        };
      }
      case "create_motion_project": {
        const t = String(args.title ?? "YMotion").trim();
        return {
          title: tr(`تجهيز مشروع YMotion: ${t}`, `Projet YMotion : ${t}`, `Creating YMotion project: ${t}`),
          category: "video",
        };
      }
      case "manage_ynotes": {
        const act = String(args.action ?? "list");
        return {
          title: tr(`إدارة ملاحظات YNotes (${act})`, `YNotes (${act})`, `Managing YNotes (${act})`),
          category: "notes",
        };
      }
      case "manage_my_stories": {
        const act = String(args.action ?? "list");
        return {
          title: tr(`إدارة قصصي (${act})`, `Mes histoires (${act})`, `Managing My Stories (${act})`),
          category: "book",
        };
      }
      case "generate_image": {
        const p = String(args.prompt ?? "").trim();
        return {
          title: tr(`توليد صورة: ${p.slice(0, 44)}`, `Génération d'image : ${p.slice(0, 44)}`, `Generating image: ${p.slice(0, 44)}`),
          category: "image",
        };
      }
      case "call_mcp_tool": {
        const tn = String(args.tool_name ?? "tool").trim();
        return {
          title: tr(`استدعاء MCP: ${tn}`, `Appel MCP : ${tn}`, `Calling MCP tool: ${tn}`),
          category: "tool",
        };
      }
      default:
        return { title: name, category: "tool" };
    }
  };

  const { title: startTitle, category } = startTitleAndCategory();
  options?.onTimelineEvent?.({
    type: "ToolStart",
    id: stepId,
    toolName: name,
    title: startTitle,
    category,
    inputSummary,
  });

  try {
    let outputText = "";
    let doneTitle = startTitle;
    let isError = false;

    switch (name) {
      case "web_search":
      case "deep_search": {
        const query = String(args.query ?? "").trim();
        if (!query) throw new Error("Search query is required.");
        const deep = name === "deep_search";
        const res = await handlers.webSearch(query, deep);
        outputText = res.summary;
        doneTitle = tr(
          `نتائج البحث (${res.sourceCount}): ${query.slice(0, 44)}`,
          `Recherche (${res.sourceCount} sources) : ${query.slice(0, 44)}`,
          `Searched (${res.sourceCount} sources): ${query.slice(0, 44)}`,
        );
        break;
      }

      case "create_or_update_yapp": {
        const title = String(args.title ?? "").trim() || "YApp";
        const html = String(args.html ?? "").trim();
        if (!html) throw new Error("HTML code is required for create_or_update_yapp.");
        const saved = await handlers.createOrUpdateYApp({
          appId: typeof args.app_id === "string" ? args.app_id : undefined,
          title,
          description: typeof args.description === "string" ? args.description : undefined,
          html,
        });
        options?.onActionCard?.({
          id: `card_yapp_${saved.id}`,
          kind: "yapp",
          targetId: saved.id,
          title: saved.title,
          subtitle: saved.op === "updated" ? "Updated in YApps" : "Saved in YApps",
        });
        doneTitle = tr(
          `تطبيق YApps جاهز: ${saved.title}`,
          `YApp prête : ${saved.title}`,
          `YApp ready: ${saved.title}`,
        );
        outputText = JSON.stringify({
          ok: true,
          appId: saved.id,
          title: saved.title,
          op: saved.op,
          action: "Open in YApps card displayed to user.",
        });
        break;
      }

      case "create_motion_project": {
        const title = String(args.title ?? "").trim() || "YMotion Project";
        const topic = String(args.topic ?? title).trim();
        const rawScenes = Array.isArray(args.scenes) ? args.scenes : undefined;
        const scenes = rawScenes?.map((s, idx) => {
          const obj = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
          return {
            title: String(obj.title ?? `Scene ${idx + 1}`),
            narration: String(obj.narration ?? ""),
            visualQuery: typeof obj.visual_query === "string" ? obj.visual_query : undefined,
            cameraPrompt: typeof obj.camera_prompt === "string" ? obj.camera_prompt : undefined,
            durationSec: typeof obj.duration_sec === "number" ? obj.duration_sec : undefined,
          };
        });
        const created = await handlers.createMotionProject({
          title,
          topic,
          track:
            args.track === "documentary" || args.track === "explainer" || args.track === "storyboard"
              ? args.track
              : "storyboard",
          aspectRatio: args.aspect_ratio === "16:9" ? "16:9" : "9:16",
          language: typeof args.language === "string" ? args.language : options?.locale,
          scenes,
          scriptCode: typeof args.script_code === "string" ? args.script_code : undefined,
        });
        options?.onActionCard?.({
          id: `card_ymotion_${created.id}`,
          kind: "ymotion",
          targetId: created.id,
          title: created.title,
          subtitle: `${created.sceneCount} scenes · YMotion Studio`,
        });
        doneTitle = tr(
          `مشروع YMotion جاهز: ${created.title}`,
          `Projet YMotion prêt : ${created.title}`,
          `YMotion project ready: ${created.title}`,
        );
        outputText = JSON.stringify({
          ok: true,
          projectId: created.id,
          title: created.title,
          sceneCount: created.sceneCount,
          action: "Open in YMotion card displayed to user.",
        });
        break;
      }

      case "manage_ynotes": {
        const rawAct = String(args.action ?? "list").toLowerCase();
        const action: "create" | "read" | "list" | "search" =
          rawAct === "create" || rawAct === "read" || rawAct === "search" ? rawAct : "list";
        const res = await handlers.manageYNotes({
          action,
          title: typeof args.title === "string" ? args.title : undefined,
          content: typeof args.content === "string" ? args.content : undefined,
          query: typeof args.query === "string" ? args.query : undefined,
        });
        doneTitle = tr(
          `YNotes (${action}) تم التنفيذ`,
          `YNotes (${action}) terminé`,
          `YNotes (${action}) completed`,
        );
        outputText = res.summary;
        break;
      }

      case "manage_my_stories": {
        const rawAct = String(args.action ?? "list").toLowerCase();
        const action: "list" | "create" | "update_scene" =
          rawAct === "create" || rawAct === "update_scene" ? rawAct : "list";
        const res = await handlers.manageMyStories({
          action,
          storyId: typeof args.story_id === "string" ? args.story_id : undefined,
          title: typeof args.title === "string" ? args.title : undefined,
          topic: typeof args.topic === "string" ? args.topic : undefined,
          sceneTitle: typeof args.scene_title === "string" ? args.scene_title : undefined,
          narration: typeof args.narration === "string" ? args.narration : undefined,
          imagePrompt: typeof args.image_prompt === "string" ? args.image_prompt : undefined,
          motionPrompt: typeof args.motion_prompt === "string" ? args.motion_prompt : undefined,
        });
        doneTitle = tr(
          `قصصي (${action}): ${res.title ?? "تم"}`,
          `Mes histoires (${action}) : ${res.title ?? "OK"}`,
          `My Stories (${action}): ${res.title ?? "Done"}`,
        );
        outputText = res.summary;
        break;
      }

      case "generate_image": {
        const prompt = String(args.prompt ?? "").trim();
        if (!prompt) throw new Error("Image prompt is required.");
        const res = await handlers.generateImage({
          prompt,
          aspectRatio: typeof args.aspect_ratio === "string" ? args.aspect_ratio : undefined,
          style: typeof args.style === "string" ? args.style : undefined,
        });
        doneTitle = tr(
          `تم توليد الصورة (${res.provider ?? "Image"})`,
          `Image générée (${res.provider ?? "Image"})`,
          `Generated image (${res.provider ?? "Image"})`,
        );
        outputText = res.summary;
        break;
      }

      case "call_mcp_tool": {
        const toolName = String(args.tool_name ?? "").trim();
        if (!toolName) throw new Error("tool_name is required.");
        const res = await handlers.callMcpTool({
          serverName: typeof args.server_name === "string" ? args.server_name : undefined,
          toolName,
          arguments:
            args.arguments && typeof args.arguments === "object" && !Array.isArray(args.arguments)
              ? (args.arguments as Record<string, unknown>)
              : {},
        });
        isError = Boolean(res.isError);
        doneTitle = `MCP · ${toolName}`;
        outputText = res.output;
        break;
      }

      default:
        throw new Error(`Unknown native agent tool: ${name}`);
    }

    options?.onTimelineEvent?.({
      type: "ToolEnd",
      id: stepId,
      toolName: name,
      title: doneTitle,
      category,
      outputSummary: outputText.slice(0, 1200),
      isError,
    });

    return {
      toolCallId: toolCall.id,
      name,
      outputText,
      isError,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    options?.onTimelineEvent?.({
      type: "ToolEnd",
      id: stepId,
      toolName: name,
      title: startTitle,
      category,
      outputSummary: errMsg,
      isError: true,
    });
    return {
      toolCallId: toolCall.id,
      name,
      outputText: `Error executing ${name}: ${errMsg}`,
      isError: true,
    };
  }
}

/**
 * Multi-step tool-calling loop runner that repeatedly invokes `callModel`, executes any returned
 * tool calls against `handlers`, emits real `ToolStart` / `ToolEnd` timeline events, and stops
 * once the model produces a final answer or reaches `maxRounds`.
 */
export async function runNativeAgentToolLoop(params: {
  initialMessages: Array<{ role: string; content: string; toolCallId?: string; toolName?: string }>;
  tools?: UnifiedToolDefinition[];
  handlers: NativeAgentToolHandlers;
  callModel: (
    messages: Array<{ role: string; content: string; toolCallId?: string; toolName?: string }>,
    tools: UnifiedToolDefinition[],
  ) => Promise<{ text: string; toolCalls: UnifiedToolCall[] }>;
  locale?: string;
  maxRounds?: number;
  onTimelineEvent?: (event: NormalizedStreamEvent) => void;
  onActionCard?: (card: AgentActionCard) => void;
}): Promise<{
  finalText: string;
  executedTools: string[];
  actionCards: AgentActionCard[];
}> {
  const tools = params.tools ?? NATIVE_AGENT_TOOL_DEFINITIONS;
  const maxRounds = params.maxRounds ?? 6;
  const messages = [...params.initialMessages];
  const executedTools: string[] = [];
  const actionCards: AgentActionCard[] = [];
  let finalText = "";

  for (let round = 0; round < maxRounds; round += 1) {
    const response = await params.callModel(messages, tools);
    if (response.text) finalText = response.text;
    const calls = response.toolCalls ?? [];
    if (calls.length === 0) break;

    messages.push({
      role: "assistant",
      content: response.text || "",
    });

    for (const tc of calls) {
      executedTools.push(tc.name);
      const res = await executeNativeAgentTool(tc, params.handlers, {
        locale: params.locale,
        onTimelineEvent: params.onTimelineEvent,
        onActionCard: (card) => {
          actionCards.push(card);
          params.onActionCard?.(card);
        },
      });
      messages.push({
        role: "tool",
        toolCallId: tc.id,
        toolName: tc.name,
        content: res.outputText,
      });
    }
  }

  return { finalText, executedTools, actionCards };
}
