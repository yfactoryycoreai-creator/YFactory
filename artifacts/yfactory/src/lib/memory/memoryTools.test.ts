import test from "node:test";
import assert from "node:assert/strict";
import { containsSensitiveSecret, upsertAutoMemory } from "./memoryService.ts";
import { parseAndStripFallbackMemoryOps } from "./memoryTools.ts";

test("containsSensitiveSecret detects API keys and bearer tokens while allowing normal facts", () => {
  assert.equal(containsSensitiveSecret("sk-proj1234567890abcdef123456"), true);
  assert.equal(containsSensitiveSecret("AIzaSyA1234567890abcdef123456"), true);
  assert.equal(containsSensitiveSecret("ghp_1234567890abcdefghijklmnop"), true);
  assert.equal(containsSensitiveSecret("Bearer abcdefghijklmnopqrstuvwxyz1234"), true);

  assert.equal(containsSensitiveSecret("User prefers concise Arabic explanations"), false);
  assert.equal(containsSensitiveSecret("المستخدم يفضل الكتابة باللغة العربية الفصحى"), false);
  assert.equal(containsSensitiveSecret("Main novel protagonist is named Tariq"), false);
});

test("upsertAutoMemory skips secrets without storing them", async () => {
  const res = await upsertAutoMemory({
    title: "OpenAI key",
    content: "sk-1234567890abcdefghijklmnopqrstuv",
    kind: "note",
  });
  assert.equal(res.action, "skipped");
  assert.equal(res.reason, "secret_detected");
  assert.equal(res.record, null);
});

test("parseAndStripFallbackMemoryOps parses save/forget ops and completely strips raw & malformed tags", () => {
  const raw = [
    "Sure, I will remember that!",
    '<yfactory_memory_op>{"op":"save","title":"Preferred Language","content":"Arabic","kind":"preference","importance":3}</yfactory_memory_op>',
    '<yfactory_memory_op>{"op":"forget","query":"old city"}</yfactory_memory_op>',
    "<yfactory_memory_op>{not valid json}</yfactory_memory_op>",
  ].join("\n");

  const { cleanText, ops } = parseAndStripFallbackMemoryOps(raw);
  assert.equal(cleanText.includes("<yfactory_memory_op"), false);
  assert.equal(cleanText.includes("Preferred Language"), false);
  assert.equal(cleanText.includes("not valid json"), false);
  assert.equal(cleanText, "Sure, I will remember that!");
  assert.equal(ops.length, 2);
  assert.deepEqual(ops[0], {
    op: "save",
    title: "Preferred Language",
    content: "Arabic",
    kind: "preference",
    importance: 3,
  });
  assert.deepEqual(ops[1], {
    op: "forget",
    query: "old city",
  });
});
