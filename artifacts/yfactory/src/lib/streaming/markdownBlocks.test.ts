import assert from "node:assert/strict";
import test from "node:test";
import {
  splitIntoFadeWordParts,
  splitMarkdownIntoBlockChunks,
  stabilizeStreamingInlineSyntax,
} from "./markdownBlocks.ts";

test("splitMarkdownIntoBlockChunks keeps settled blocks stable and preserves fenced code blocks with blank lines", () => {
  const md = [
    "# العنوان الأول",
    "",
    "الفقرة الأولى من القصة العربية.",
    "",
    "```ts",
    "const a = 1;",
    "",
    "const b = 2;",
    "```",
    "",
    "الفقرة الجارية الآن",
  ].join("\n");

  const segments = splitMarkdownIntoBlockChunks(md, true);
  assert.equal(segments.length, 4);
  assert.equal(segments[0]!.isActive, false);
  assert.equal(segments[1]!.isActive, false);
  assert.equal(segments[2]!.isActive, false);
  assert.ok(segments[2]!.raw.includes("const a = 1;\n\nconst b = 2;"));
  assert.equal(segments[3]!.isActive, true);
  assert.equal(segments[3]!.raw, "الفقرة الجارية الآن");
});

test("stabilizeStreamingInlineSyntax closes partial bold, code, and links cleanly", () => {
  assert.equal(
    stabilizeStreamingInlineSyntax("هذه كلمة **مهمة جداً"),
    "هذه كلمة **مهمة جداً**",
  );
  assert.equal(
    stabilizeStreamingInlineSyntax("استخدم `const x = 1"),
    "استخدم `const x = 1`",
  );
  assert.equal(
    stabilizeStreamingInlineSyntax("اقرأ [التوثيق](https://exam"),
    "اقرأ التوثيق",
  );
  assert.equal(
    stabilizeStreamingInlineSyntax("نص عادي **"),
    "نص عادي ",
  );
});

test("splitIntoFadeWordParts keeps Arabic words unbroken", () => {
  const parts = splitIntoFadeWordParts("القصيدةُ العربيةُ الأصيلةُ");
  const words = parts.filter((p) => p.isWord).map((p) => p.text);
  assert.deepEqual(words, ["القصيدةُ", "العربيةُ", "الأصيلةُ"]);
  assert.equal(parts.map((p) => p.text).join(""), "القصيدةُ العربيةُ الأصيلةُ");
});
