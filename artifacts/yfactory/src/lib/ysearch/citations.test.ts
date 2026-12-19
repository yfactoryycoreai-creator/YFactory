import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTurnSources,
  derivePublisherLabel,
  extractCitedIndicesFromText,
  formatActivitySummaryHeadline,
  normalizeStoredSources,
  parseCitationCluster,
  type TurnActivityStep,
} from "./citations.ts";

test("derivePublisherLabel extracts clean concise domain names", () => {
  assert.equal(derivePublisherLabel("en.wikipedia.org"), "wikipedia");
  assert.equal(derivePublisherLabel("www.github.com"), "github");
  assert.equal(derivePublisherLabel("", "https://aitrendsmag.io/post"), "aitrendsmag");
});

test("parseCitationCluster handles single, comma-separated, and range-free clusters", () => {
  assert.deepEqual(parseCitationCluster("[1]"), [1]);
  assert.deepEqual(parseCitationCluster("[1, 2]"), [1, 2]);
  assert.deepEqual(parseCitationCluster("[2][4]"), [2, 4]);
  assert.deepEqual(parseCitationCluster("[3, 3, 1]"), [3, 1]);
  assert.deepEqual(parseCitationCluster("plain text"), []);
});

test("extractCitedIndicesFromText finds all inline markers across markdown prose", () => {
  const md = "First claim [1]. Second claim [2, 3]. Repeated [1] and clustered [4][5].";
  const cited = extractCitedIndicesFromText(md);
  assert.deepEqual(Array.from(cited).sort((a, b) => a - b), [1, 2, 3, 4, 5]);
});

test("buildTurnSources deduplicates, assigns 1-based indices, marks cited vs explored, and rejects unsafe URLs", () => {
  const sources = buildTurnSources(
    [
      {
        title: "Wikipedia AI",
        url: "https://en.wikipedia.org/wiki/AI",
        snippet: "Overview of AI.",
      },
      {
        title: "Duplicate Wikipedia AI",
        url: "https://en.wikipedia.org/wiki/AI",
        snippet: "Duplicate should be skipped.",
      },
      {
        title: "GitHub Docs",
        url: "https://docs.github.com/en",
        snippet: "GitHub documentation.",
      },
      {
        title: "Unsafe JS URL",
        url: "javascript:alert(1)",
        snippet: "Must be rejected.",
      },
      {
        title: "Unsafe Data URL",
        url: "data:text/html,<h1>x</h1>",
        snippet: "Must be rejected.",
      },
    ],
    [],
    "See [1] for the overview.",
  );

  assert.equal(sources.length, 2);
  assert.equal(sources[0]!.index, 1);
  assert.equal(sources[0]!.publisherLabel, "wikipedia");
  assert.equal(sources[0]!.citedInText, true);
  assert.equal(sources[1]!.index, 2);
  assert.equal(sources[1]!.publisherLabel, "github");
  assert.equal(sources[1]!.citedInText, false);
});

test("normalizeStoredSources preserves existing indices and marks cited text", () => {
  const normalized = normalizeStoredSources(
    [
      { title: "One", url: "https://example.com/1" },
      { title: "Two", url: "https://other.org/2" },
    ],
    "Supported by [2].",
  );
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0]!.citedInText, false);
  assert.equal(normalized[1]!.citedInText, true);
  assert.equal(normalized[1]!.index, 2);
});

test("formatActivitySummaryHeadline returns localized concise summaries", () => {
  const steps: TurnActivityStep[] = [
    {
      id: "ws-1",
      type: "web_search",
      label: "Searching AI news",
      query: "AI news",
      status: "done",
      results: [],
    },
    {
      id: "ws-2",
      type: "web_search",
      label: "Searching regulation",
      query: "regulation",
      status: "done",
      results: [],
    },
    {
      id: "pr-1",
      type: "page_read",
      label: "Reading example.com",
      status: "done",
    },
  ];

  const en = formatActivitySummaryHeadline(steps, "en");
  assert.equal(en, "Searched 2 queries · Read 1 page");

  const ar = formatActivitySummaryHeadline(steps, "ar");
  assert.equal(ar, "بحث في استعلامين · قرأ صفحة واحدة");

  const fr = formatActivitySummaryHeadline(steps, "fr");
  assert.equal(fr, "2 recherches · 1 page lue");

  const running: TurnActivityStep[] = [
    {
      id: "th-1",
      type: "thinking",
      label: "Thinking...",
      status: "running",
    },
  ];
  assert.equal(formatActivitySummaryHeadline(running, "en"), "Thought process");
});
