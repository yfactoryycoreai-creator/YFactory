/**
 * Provider-agnostic native tool calling protocol & schema translators for
 * OpenAI/OpenRouter (and compatible gateways), Anthropic, and Google Gemini.
 *
 * Pure module with zero network or React dependencies so it can be unit tested
 * directly under Node.
 */

export type UnifiedToolSource = "local" | "mcp";

export type UnifiedToolDefinition = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  source: UnifiedToolSource;
  serverId?: string;
  serverName?: string;
  originalName?: string;
};

export type UnifiedToolCall = {
  id: string;
  name: string;
  argumentsJson: string;
  parsedArgs: Record<string, unknown>;
};

export type UnifiedToolResult = {
  toolCallId: string;
  name: string;
  outputText: string;
  isError: boolean;
  meta?: Record<string, unknown>;
};

export function safeParseToolArgs(
  raw: string | Record<string, unknown> | undefined | null,
): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw !== "string") return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function normalizeBaseParametersSchema(
  schema: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return { type: "object", properties: {} };
  }
  if (!schema.type) {
    return {
      type: "object",
      properties: {},
      ...schema,
    };
  }
  return schema;
}

/* ==================== OPENAI / OPENROUTER ==================== */

export function toOpenAiTools(
  tools: ReadonlyArray<UnifiedToolDefinition>,
): Array<{
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}> {
  return tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: normalizeBaseParametersSchema(tool.parameters),
    },
  }));
}

type OpenAiPartialToolCall = {
  id: string;
  name: string;
  argumentsText: string;
};

export function createOpenAiToolCallAccumulator(): {
  ingestDelta: (chunk: Record<string, unknown>) => void;
  finalize: () => UnifiedToolCall[];
} {
  const byIndex = new Map<number, OpenAiPartialToolCall>();

  const ingestDelta = (chunk: Record<string, unknown>) => {
    const choices = chunk.choices as
      | Array<{
          delta?: {
            tool_calls?: Array<{
              index?: number;
              id?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>
      | undefined;
    const toolCalls = choices?.[0]?.delta?.tool_calls;
    if (!Array.isArray(toolCalls)) return;

    for (let i = 0; i < toolCalls.length; i += 1) {
      const tc = toolCalls[i];
      if (!tc || typeof tc !== "object") continue;
      const idx =
        typeof tc.index === "number" && Number.isFinite(tc.index)
          ? tc.index
          : i;
      const existing = byIndex.get(idx) ?? {
        id: "",
        name: "",
        argumentsText: "",
      };
      if (typeof tc.id === "string" && tc.id) {
        existing.id = tc.id;
      }
      if (typeof tc.function?.name === "string" && tc.function.name) {
        existing.name += tc.function.name;
      }
      if (typeof tc.function?.arguments === "string") {
        existing.argumentsText += tc.function.arguments;
      }
      byIndex.set(idx, existing);
    }
  };

  const finalize = (): UnifiedToolCall[] => {
    const entries = Array.from(byIndex.entries()).sort((a, b) => a[0] - b[0]);
    const out: UnifiedToolCall[] = [];
    for (const [idx, entry] of entries) {
      const name = entry.name.trim();
      if (!name) continue;
      const argumentsJson = entry.argumentsText.trim() || "{}";
      out.push({
        id: entry.id.trim() || `call_${idx}_${name}`,
        name,
        argumentsJson,
        parsedArgs: safeParseToolArgs(argumentsJson),
      });
    }
    return out;
  };

  return { ingestDelta, finalize };
}

export function extractOpenAiToolCallsFromJson(
  json: Record<string, unknown>,
): UnifiedToolCall[] {
  const choices = json.choices as
    | Array<{
        message?: {
          tool_calls?: Array<{
            id?: string;
            function?: { name?: string; arguments?: string | Record<string, unknown> };
          }>;
        };
      }>
    | undefined;
  const rawCalls = choices?.[0]?.message?.tool_calls;
  if (!Array.isArray(rawCalls)) return [];

  const out: UnifiedToolCall[] = [];
  for (let i = 0; i < rawCalls.length; i += 1) {
    const tc = rawCalls[i];
    if (!tc || typeof tc !== "object") continue;
    const name = typeof tc.function?.name === "string" ? tc.function.name.trim() : "";
    if (!name) continue;
    const rawArgs = tc.function?.arguments;
    const argumentsJson =
      typeof rawArgs === "string"
        ? rawArgs.trim() || "{}"
        : rawArgs && typeof rawArgs === "object"
          ? JSON.stringify(rawArgs)
          : "{}";
    out.push({
      id: typeof tc.id === "string" && tc.id.trim() ? tc.id.trim() : `call_${i}_${name}`,
      name,
      argumentsJson,
      parsedArgs: safeParseToolArgs(rawArgs),
    });
  }
  return out;
}

/* ==================== ANTHROPIC ==================== */

export function toAnthropicTools(
  tools: ReadonlyArray<UnifiedToolDefinition>,
): Array<{
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}> {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: normalizeBaseParametersSchema(tool.parameters),
  }));
}

type AnthropicPartialToolUse = {
  id: string;
  name: string;
  initialInput?: Record<string, unknown>;
  inputJson: string;
};

export function createAnthropicToolCallAccumulator(): {
  ingestEvent: (event: Record<string, unknown>) => void;
  finalize: () => UnifiedToolCall[];
} {
  const byIndex = new Map<number, AnthropicPartialToolUse>();

  const ingestEvent = (event: Record<string, unknown>) => {
    const eventType = event.type;
    const idx =
      typeof event.index === "number" && Number.isFinite(event.index)
        ? event.index
        : byIndex.size;

    if (eventType === "content_block_start") {
      const block = event.content_block as
        | { type?: unknown; id?: unknown; name?: unknown; input?: unknown }
        | undefined;
      if (block?.type === "tool_use") {
        const name = typeof block.name === "string" ? block.name.trim() : "";
        const id = typeof block.id === "string" ? block.id.trim() : "";
        const initialInput =
          block.input && typeof block.input === "object" && !Array.isArray(block.input)
            ? (block.input as Record<string, unknown>)
            : undefined;
        byIndex.set(idx, {
          id,
          name,
          initialInput,
          inputJson: "",
        });
      }
      return;
    }

    if (eventType === "content_block_delta") {
      const delta = event.delta as { type?: unknown; partial_json?: unknown } | undefined;
      if (delta?.type === "input_json_delta" && typeof delta.partial_json === "string") {
        const existing = byIndex.get(idx);
        if (existing) {
          existing.inputJson += delta.partial_json;
        }
      }
    }
  };

  const finalize = (): UnifiedToolCall[] => {
    const entries = Array.from(byIndex.entries()).sort((a, b) => a[0] - b[0]);
    const out: UnifiedToolCall[] = [];
    for (const [idx, entry] of entries) {
      const name = entry.name.trim();
      if (!name) continue;
      let argumentsJson = entry.inputJson.trim();
      if (!argumentsJson) {
        argumentsJson =
          entry.initialInput && Object.keys(entry.initialInput).length > 0
            ? JSON.stringify(entry.initialInput)
            : "{}";
      }
      out.push({
        id: entry.id || `toolu_${idx}_${name}`,
        name,
        argumentsJson,
        parsedArgs: safeParseToolArgs(argumentsJson),
      });
    }
    return out;
  };

  return { ingestEvent, finalize };
}

export function extractAnthropicToolCallsFromJson(
  json: Record<string, unknown>,
): UnifiedToolCall[] {
  const blocks = json.content;
  if (!Array.isArray(blocks)) return [];

  const out: UnifiedToolCall[] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i] as
      | { type?: unknown; id?: unknown; name?: unknown; input?: unknown }
      | undefined;
    if (!block || block.type !== "tool_use") continue;
    const name = typeof block.name === "string" ? block.name.trim() : "";
    if (!name) continue;
    const parsedArgs =
      block.input && typeof block.input === "object" && !Array.isArray(block.input)
        ? (block.input as Record<string, unknown>)
        : {};
    out.push({
      id: typeof block.id === "string" && block.id.trim() ? block.id.trim() : `toolu_${i}_${name}`,
      name,
      argumentsJson: JSON.stringify(parsedArgs),
      parsedArgs,
    });
  }
  return out;
}

/* ==================== GOOGLE GEMINI ==================== */

const GEMINI_UNSUPPORTED_SCHEMA_KEYS = new Set([
  "$schema",
  "additionalProperties",
  "$defs",
  "definitions",
  "default",
  "examples",
  "$id",
  "const",
  "patternProperties",
  "minProperties",
  "maxProperties",
  "propertyNames",
]);

function sanitizeSchemaNodeForGemini(node: unknown): Record<string, unknown> {
  if (!node || typeof node !== "object" || Array.isArray(node)) {
    return {};
  }
  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(src)) {
    if (GEMINI_UNSUPPORTED_SCHEMA_KEYS.has(key)) continue;

    if (key === "type") {
      if (Array.isArray(value)) {
        const firstNonNull = value.find(
          (item): item is string => typeof item === "string" && item !== "null",
        );
        if (firstNonNull) out.type = firstNonNull;
      } else if (typeof value === "string") {
        out.type = value;
      }
      continue;
    }

    if (key === "properties") {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const cleanProps: Record<string, unknown> = {};
        for (const [propKey, propVal] of Object.entries(value as Record<string, unknown>)) {
          cleanProps[propKey] = sanitizeSchemaNodeForGemini(propVal);
        }
        out.properties = cleanProps;
      }
      continue;
    }

    if (key === "items") {
      if (Array.isArray(value)) {
        if (value.length > 0) {
          out.items = sanitizeSchemaNodeForGemini(value[0]);
        }
      } else if (value && typeof value === "object") {
        out.items = sanitizeSchemaNodeForGemini(value);
      }
      continue;
    }

    if (key === "anyOf" || key === "oneOf") {
      if (Array.isArray(value) && value.length > 0) {
        const nonNull = value.find(
          (v) =>
            v &&
            typeof v === "object" &&
            !Array.isArray(v) &&
            (v as Record<string, unknown>).type !== "null",
        );
        const picked = sanitizeSchemaNodeForGemini(nonNull ?? value[0]);
        for (const [pk, pv] of Object.entries(picked)) {
          if (!(pk in out)) out[pk] = pv;
        }
      }
      continue;
    }

    out[key] = value;
  }

  return out;
}

export function sanitizeSchemaForGemini(schema: unknown): Record<string, unknown> {
  const sanitized = sanitizeSchemaNodeForGemini(schema);
  if (!sanitized.type) {
    sanitized.type = "object";
  }
  if (sanitized.type === "object" && !sanitized.properties) {
    sanitized.properties = {};
  }
  return sanitized;
}

export function toGeminiTools(
  tools: ReadonlyArray<UnifiedToolDefinition>,
): Array<{
  functionDeclarations: Array<{
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }>;
}> {
  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: sanitizeSchemaForGemini(tool.parameters),
      })),
    },
  ];
}

export function extractGeminiToolCalls(
  json: Record<string, unknown>,
  indexOffset = 0,
): UnifiedToolCall[] {
  const candidates = json.candidates as
    | Array<{
        content?: {
          parts?: Array<{
            functionCall?: {
              id?: string;
              name?: string;
              args?: Record<string, unknown> | string;
            };
          }>;
        };
      }>
    | undefined;
  const parts = candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return [];

  const out: UnifiedToolCall[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const fc = parts[i]?.functionCall;
    if (!fc || typeof fc !== "object") continue;
    const name = typeof fc.name === "string" ? fc.name.trim() : "";
    if (!name) continue;
    const parsedArgs = safeParseToolArgs(fc.args);
    const id =
      typeof fc.id === "string" && fc.id.trim()
        ? fc.id.trim()
        : `gemini_tc_${indexOffset + out.length}_${name}`;
    out.push({
      id,
      name,
      argumentsJson: JSON.stringify(parsedArgs),
      parsedArgs,
    });
  }
  return out;
}

/* ==================== SESSION CAPABILITY CACHE ==================== */

const unsupportedToolsModels = new Set<string>();

function capabilityKey(providerId: string, model: string): string {
  return `${providerId.trim().toLowerCase()}::${model.trim().toLowerCase()}`;
}

export function isModelToolsUnsupported(providerId: string, model: string): boolean {
  return unsupportedToolsModels.has(capabilityKey(providerId, model));
}

export function markModelToolsUnsupported(providerId: string, model: string): void {
  unsupportedToolsModels.add(capabilityKey(providerId, model));
}

/**
 * Only for unit tests or explicit manual resets.
 */
export function clearModelToolsCapabilityCache(): void {
  unsupportedToolsModels.clear();
}

const TOOLS_UNSUPPORTED_RE =
  /\b(tool|tools|tool_use|tool_choice|function_call|function calling|functions|functionDeclarations)\b.*(not support|unsupported|not allowed|unknown|unrecognized|invalid|not enabled|does not support)|unknown field|extra inputs are not permitted|does not support (tool|function)/i;

export function isToolsUnsupportedHttpError(
  status: number | null,
  message: string,
  options?: { isThirdPartyEndpoint?: boolean },
): boolean {
  if (status !== 400 && status !== 422) return false;
  if (TOOLS_UNSUPPORTED_RE.test(message)) return true;
  if (options?.isThirdPartyEndpoint) return true;
  return false;
}
