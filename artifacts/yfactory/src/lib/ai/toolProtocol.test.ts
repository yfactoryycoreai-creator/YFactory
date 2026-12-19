import test from "node:test";
import assert from "node:assert/strict";
import {
  clearModelToolsCapabilityCache,
  createAnthropicToolCallAccumulator,
  createOpenAiToolCallAccumulator,
  extractAnthropicToolCallsFromJson,
  extractGeminiToolCalls,
  extractOpenAiToolCallsFromJson,
  isModelToolsUnsupported,
  isToolsUnsupportedHttpError,
  markModelToolsUnsupported,
  sanitizeSchemaForGemini,
  toAnthropicTools,
  toGeminiTools,
  toOpenAiTools,
  type UnifiedToolDefinition,
} from "./toolProtocol.ts";

const SAMPLE_TOOL: UnifiedToolDefinition = {
  name: "save_user_memory",
  description: "Save a durable user fact",
  parameters: {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    additionalProperties: false,
    $defs: { foo: { type: "string" } },
    properties: {
      title: { type: "string", default: "Note" },
      note: {
        type: ["string", "null"],
        additionalProperties: false,
        examples: ["hi"],
      },
      tags: {
        type: "array",
        items: { type: "string", default: "" },
      },
    },
    required: ["title"],
  },
  source: "local",
};

test("toOpenAiTools wraps definition cleanly", () => {
  const out = toOpenAiTools([SAMPLE_TOOL]);
  assert.equal(out.length, 1);
  assert.equal(out[0]?.type, "function");
  assert.equal(out[0]?.function.name, "save_user_memory");
  assert.equal(out[0]?.function.description, "Save a durable user fact");
});

test("toAnthropicTools maps parameters to input_schema", () => {
  const out = toAnthropicTools([SAMPLE_TOOL]);
  assert.equal(out.length, 1);
  assert.equal(out[0]?.name, "save_user_memory");
  assert.ok(out[0]?.input_schema);
});

test("toGeminiTools sanitizes unsupported JSON Schema keywords and nullable types", () => {
  const out = toGeminiTools([SAMPLE_TOOL]);
  assert.equal(out.length, 1);
  const decl = out[0]?.functionDeclarations[0];
  assert.ok(decl);
  const params = decl.parameters as Record<string, unknown>;
  assert.equal("$schema" in params, false);
  assert.equal("additionalProperties" in params, false);
  assert.equal("$defs" in params, false);
  const props = params.properties as Record<string, Record<string, unknown>>;
  assert.equal("default" in (props.title ?? {}), false);
  assert.equal(props.note?.type, "string");
  assert.equal("additionalProperties" in (props.note ?? {}), false);
  assert.equal("examples" in (props.note ?? {}), false);
  assert.equal("default" in ((props.tags?.items as Record<string, unknown>) ?? {}), false);

  const emptySanitized = sanitizeSchemaForGemini({});
  assert.equal(emptySanitized.type, "object");
  assert.deepEqual(emptySanitized.properties, {});
});

test("createOpenAiToolCallAccumulator merges chunked streaming tool_calls", () => {
  const acc = createOpenAiToolCallAccumulator();
  acc.ingestDelta({
    choices: [
      {
        delta: {
          tool_calls: [
            { index: 0, id: "call_abc", function: { name: "save_user_", arguments: '{"ti' } },
          ],
        },
      },
    ],
  });
  acc.ingestDelta({
    choices: [
      {
        delta: {
          tool_calls: [
            { index: 0, function: { name: "memory", arguments: 'tle":"Name","content":"Ali"}' } },
          ],
        },
      },
    ],
  });
  const finalized = acc.finalize();
  assert.equal(finalized.length, 1);
  assert.equal(finalized[0]?.id, "call_abc");
  assert.equal(finalized[0]?.name, "save_user_memory");
  assert.deepEqual(finalized[0]?.parsedArgs, { title: "Name", content: "Ali" });
});

test("extractOpenAiToolCallsFromJson parses non-streaming tool_calls", () => {
  const calls = extractOpenAiToolCallsFromJson({
    choices: [
      {
        message: {
          tool_calls: [
            { id: "call_1", function: { name: "forget_user_memory", arguments: '{"query":"old"}' } },
          ],
        },
      },
    ],
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.name, "forget_user_memory");
  assert.deepEqual(calls[0]?.parsedArgs, { query: "old" });
});

test("createAnthropicToolCallAccumulator merges content_block_start and input_json_delta", () => {
  const acc = createAnthropicToolCallAccumulator();
  acc.ingestEvent({
    type: "content_block_start",
    index: 1,
    content_block: { type: "tool_use", id: "toolu_99", name: "save_user_memory", input: {} },
  });
  acc.ingestEvent({
    type: "content_block_delta",
    index: 1,
    delta: { type: "input_json_delta", partial_json: '{"title":"Lang",' },
  });
  acc.ingestEvent({
    type: "content_block_delta",
    index: 1,
    delta: { type: "input_json_delta", partial_json: '"content":"Arabic"}' },
  });
  const calls = acc.finalize();
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.id, "toolu_99");
  assert.deepEqual(calls[0]?.parsedArgs, { title: "Lang", content: "Arabic" });

  const jsonCalls = extractAnthropicToolCallsFromJson({
    content: [
      { type: "text", text: "Saving..." },
      { type: "tool_use", id: "toolu_100", name: "forget_user_memory", input: { query: "city" } },
    ],
  });
  assert.equal(jsonCalls.length, 1);
  assert.equal(jsonCalls[0]?.id, "toolu_100");
  assert.deepEqual(jsonCalls[0]?.parsedArgs, { query: "city" });
});

test("extractGeminiToolCalls parses functionCall parts", () => {
  const calls = extractGeminiToolCalls({
    candidates: [
      {
        content: {
          parts: [
            { text: "Sure" },
            { functionCall: { name: "save_user_memory", args: { title: "Name", content: "Sara" } } },
          ],
        },
      },
    ],
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.name, "save_user_memory");
  assert.equal(calls[0]?.id, "gemini_tc_0_save_user_memory");
  assert.deepEqual(calls[0]?.parsedArgs, { title: "Name", content: "Sara" });
});

test("isToolsUnsupportedHttpError and capability cache work cleanly", () => {
  clearModelToolsCapabilityCache();
  assert.equal(isModelToolsUnsupported("custom", "my-model"), false);
  markModelToolsUnsupported("custom", "my-model");
  assert.equal(isModelToolsUnsupported("CUSTOM", "MY-MODEL"), true);

  assert.equal(isToolsUnsupportedHttpError(400, "tools are not supported by this model"), true);
  assert.equal(isToolsUnsupportedHttpError(422, "extra inputs are not permitted"), true);
  assert.equal(isToolsUnsupportedHttpError(400, "bad request", { isThirdPartyEndpoint: true }), true);
  assert.equal(isToolsUnsupportedHttpError(401, "invalid api key"), false);
  clearModelToolsCapabilityCache();
});
