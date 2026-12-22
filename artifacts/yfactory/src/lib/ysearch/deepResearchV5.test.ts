import assert from "node:assert/strict";
import test from "node:test";
import {
  chunkStructuredText,
  DEEP_READ_CHUNK_OVERLAP,
  DEEP_READ_CHUNK_SIZE,
  DEEP_READ_MAX_HTML_BYTES,
  DEEP_READ_TOTAL_EVIDENCE_BUDGET,
  extractCompanionInternalLinks,
  extractCompactFactPreview,
  rankPassagesWithBm25,
  selectBackfillTargets,
} from "./deepReader.ts";
import {
  auditEvidenceWithLlm,
  extractRequestedDimensions,
} from "./llmResearchPlanner.ts";
import type { DiscoveryCandidate } from "./sourceDiscovery.ts";

test("Batch 14.2: deep reader constants match full-page stratified spec", () => {
  assert.equal(DEEP_READ_MAX_HTML_BYTES, 500_000);
  assert.ok(DEEP_READ_CHUNK_SIZE >= 1_100 && DEEP_READ_CHUNK_SIZE <= 1_300);
  assert.equal(DEEP_READ_CHUNK_OVERLAP, 150);
  assert.ok(
    DEEP_READ_TOTAL_EVIDENCE_BUDGET >= 32_000 && DEEP_READ_TOTAL_EVIDENCE_BUDGET <= 36_000,
  );
});

test("Batch 14.2: stratified Top/Middle/Bottom extraction preserves paid tiers & bottom overage tables", () => {
  const filler = (label: string, n: number) =>
    Array.from(
      { length: n },
      (_, i) => `Overview paragraph ${label} ${i + 1}: general platform information for modern workloads and teams.`,
    ).join("\n");

  const doc = [
    "# Platform Pricing & Plans 2026",
    "Free Plan: $0/mo, includes 500 MB storage and 100k requests/month for hobby projects.",
    filler("top", 35),
    "## Paid & Pro Plans",
    "| Tier | Monthly Base Fee | Included Storage | Throughput |",
    "| --- | --- | --- | --- |",
    "| Starter | $19/mo | 10 GB | 500 RPM |",
    "| Pro | $49/mo | 100 GB | 2,500 RPM |",
    "| Enterprise | $299/mo | 2 TB | 25,000 RPM |",
    filler("middle", 35),
    "## Overage Rates & Add-ons",
    "| Resource | Overage Rate | Max Limit |",
    "| --- | --- | --- |",
    "| Extra Storage | $0.25 per GB/mo | 10 TB |",
    "| Extra Reads | $0.40 per million | 50 billion |",
    "| Dedicated Node | $75/mo base add-on | 99.99% SLA |",
    filler("bottom", 15),
  ].join("\n\n");

  assert.ok(doc.length > 6_000, `Expected long doc > 6000 chars, got ${doc.length}`);

  const passages = rankPassagesWithBm25(doc, "free plan paid pro pricing overage limits 2026", {
    isPrimaryOfficial: true,
    maxPassages: 5,
    maxCharsPerPage: 4_800,
  });

  const combined = passages.map((p) => p.text).join("\n\n");
  assert.ok(passages.length >= 3, `Expected >=3 passages, got ${passages.length}`);
  assert.ok(passages.some((p) => p.band === "top"), "Must include top band");
  assert.ok(passages.some((p) => p.band === "middle"), "Must include middle band");
  assert.ok(passages.some((p) => p.band === "bottom"), "Must include bottom band");
  assert.ok(combined.includes("$19/mo") && combined.includes("$49/mo"), "Middle paid tier table must be preserved");
  assert.ok(combined.includes("$0.25 per GB/mo") && combined.includes("$0.40 per million"), "Bottom overage table must be preserved");
});

test("Batch 14.2: chunkStructuredText keeps table rows intact without slicing mid-row", () => {
  const intro = "Intro line. ".repeat(85);
  const table = [
    "| Plan | Price | Storage | Bandwidth |",
    "| --- | --- | --- | --- |",
    "| Free | $0/mo | 1 GB | 10 GB |",
    "| Starter | $15/mo | 20 GB | 200 GB |",
    "| Pro | $59/mo | 250 GB | 2 TB |",
    "| Scale | $199/mo | 1 TB | 10 TB |",
  ].join("\n");
  const full = `${intro}\n\n${table}\n\n${"Closing note. ".repeat(60)}`;
  const chunks = chunkStructuredText(full, 1_200, 150);

  for (const chunk of chunks) {
    for (const line of chunk.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("|")) {
        assert.ok(trimmed.endsWith("|"), `Table row was sliced mid-row: ${trimmed}`);
      }
    }
  }
});

test("Batch 14.2: extractCompanionInternalLinks discovers up to 2 same-origin intent links only", () => {
  const html = `
    <html><body>
      <a href="/docs/billing/overages">Billing &amp; Overage Rates</a>
      <a href="https://vendor-alpha.example/platform/limits">Quotas and Limits</a>
      <a href="https://other-site.example/pricing">External Pricing</a>
      <a href="/assets/datasheet.pdf">Pricing PDF</a>
      <a href="/pricing#faq">Self hash</a>
      <a href="/about">About Us</a>
    </body></html>
  `;
  const links = extractCompanionInternalLinks(html, "https://vendor-alpha.example/pricing", {
    maxLinks: 2,
  });
  assert.equal(links.length, 2);
  assert.ok(links.every((u) => u.startsWith("https://vendor-alpha.example/")));
  assert.ok(links.some((u) => u.includes("/docs/billing/overages")));
  assert.ok(links.some((u) => u.includes("/platform/limits")));

  const md = `Read our [Plans & Limits](/docs/limits) or [External](https://elsewhere.example/pricing).`;
  const mdLinks = extractCompanionInternalLinks(md, "https://vendor-alpha.example/pricing", {
    maxLinks: 2,
    isMarkdown: true,
  });
  assert.deepEqual(mdLinks, ["https://vendor-alpha.example/docs/limits"]);
});

test("Batch 14.2: selectBackfillTargets backfills failed read slots from same entity candidates", () => {
  const entities = ["AlphaService", "BetaEngine"];
  const failed: DiscoveryCandidate[] = [
    {
      title: "AlphaService Pricing",
      url: "https://alpha.example/pricing",
      domain: "alpha.example",
      snippet: "AlphaService pricing",
      source: "duckduckgo",
      isOfficial: true,
    },
  ];
  const candidates: DiscoveryCandidate[] = [
    ...failed,
    {
      title: "AlphaService Docs Limits",
      url: "https://alpha.example/docs/limits",
      domain: "alpha.example",
      snippet: "AlphaService quotas and limits 2026",
      source: "bing_rss",
      isOfficial: true,
      score: 1.5,
    },
    {
      title: "AlphaService Review",
      url: "https://reviews.example/alpha",
      domain: "reviews.example",
      snippet: "AlphaService pricing analysis",
      source: "bing_rss",
      score: 1.2,
    },
    {
      title: "BetaEngine Pricing",
      url: "https://beta.example/pricing",
      domain: "beta.example",
      snippet: "BetaEngine plans",
      source: "duckduckgo",
      isOfficial: true,
      score: 1.9,
    },
  ];
  const attempted = new Set<string>(["https://alpha.example/pricing"]);
  const picked = selectBackfillTargets(candidates, failed, attempted, entities, {
    maxPerEntity: 2,
    maxTotal: 2,
  });
  assert.equal(picked.length, 1);
  assert.equal(picked[0]?.url, "https://alpha.example/docs/limits");
});

test("Batch 14.2: Fact Inventory & Wave-3 auditor surface missing sub-dimensions and emit up to 5 rescue queries", async () => {
  const freeOnlyText = "Free Plan: $0/mo, 100 MB storage, 10k requests per month. Updated 2026-02-01.";
  const fact = extractCompactFactPreview(freeOnlyText, 300);
  assert.equal(fact.hasFreeTierTerms, true);
  assert.equal(fact.hasPaidOrTierTerms, false);
  assert.equal(fact.hasOverageOrAddonTerms, false);
  assert.ok(fact.dateSamples.includes("2026-02-01"));

  const dims = extractRequestedDimensions(
    "مقارنة عميقة للباقة المجانية، أسعار الباقة المدفوعة، التكلفة الإضافية، الحدود القصوى والتحديثات لعام 2026",
  );
  assert.ok(dims.length >= 4, `Expected >=4 requested dimensions, got ${JSON.stringify(dims)}`);

  let capturedPrompt = "";
  const audit = await auditEvidenceWithLlm({
    originalQuery: "Compare AlphaService free tier, paid tier monthly fee, overage rate, and 2026 limits",
    domainContext: "cloud infrastructure services",
    entitySummaries: [
      {
        entity: "AlphaService",
        candidateCount: 6,
        deepReadCount: 2,
        numericFigureCount: 3,
        hasFreshDate: true,
        readUrls: ["https://alpha.example/overview", "https://alpha.example/free"],
        excerptSample: freeOnlyText,
        factPreview: fact.preview,
        hasTable: fact.hasTable,
        hasFreeTierTerms: fact.hasFreeTierTerms,
        hasPaidOrTierTerms: fact.hasPaidOrTierTerms,
        hasOverageOrAddonTerms: fact.hasOverageOrAddonTerms,
        hasBaseFeeOrSubscription: fact.hasBaseFeeOrSubscription,
        metricSamples: fact.metricSamples,
        dateSamples: fact.dateSamples,
      },
    ],
    deterministicGaps: [],
    deterministicConflicts: [],
    alreadyReadUrls: ["https://alpha.example/overview", "https://alpha.example/free"],
    discoveredCompanionLinks: [
      { entity: "AlphaService", url: "https://alpha.example/docs/billing" },
    ],
    caller: async (p) => {
      capturedPrompt = p.userPrompt;
      return JSON.stringify({
        missingFacts: [
          { entity: "AlphaService", gap: "missing paid Pro tier monthly fee and overage rates" },
        ],
        followUpQueries: [
          { entity: "AlphaService", query: "AlphaService pro plan monthly fee pricing 2026" },
          { entity: "AlphaService", query: "AlphaService overage rates per GB per million" },
          { entity: "AlphaService", query: "AlphaService enterprise limits quotas docs" },
          { entity: "AlphaService", query: "AlphaService billing add-on pricing 2026" },
          { entity: "AlphaService", query: "AlphaService changelog pricing update 2026" },
          { entity: "AlphaService", query: "AlphaService extra query beyond cap" },
        ],
        officialUrlsToRead: [
          { entity: "AlphaService", url: "https://alpha.example/docs/billing" },
        ],
      });
    },
  });

  assert.equal(audit.usedLlm, true);
  assert.ok(capturedPrompt.includes("factInventory"), "Must pass compact factInventory");
  assert.ok(capturedPrompt.includes("requestedDimensions"), "Must pass requestedDimensions");
  assert.ok(capturedPrompt.includes("paid/pro:no"), "Must expose missing paid/pro tier flag");
  assert.ok(capturedPrompt.includes("discoveredCompanionLinks"), "Must include companion links");
  assert.equal(audit.followUpQueries.length, 5, "Must cap rescue queries at 5");
  assert.equal(audit.officialUrlsToRead[0]?.url, "https://alpha.example/docs/billing");
});
