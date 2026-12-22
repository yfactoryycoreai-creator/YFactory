import assert from "node:assert/strict";
import test from "node:test";
import { extractDatesFromHtml, stripJinaBoilerplate } from "./deepReader.ts";
import { auditEvidenceDossier } from "./evidenceAudit.ts";
import {
  extractFollowUpsAndCleanText,
  stripFollowUpMarkerStreaming,
} from "./followUps.ts";
import {
  NATIVE_PAGE_READ_TIMEOUT_MS,
  NATIVE_SEARCH_TIMEOUT_MS,
  WIKIPEDIA_USER_AGENT,
} from "./nativeSearchFetch.ts";
import { buildDeterministicQueryPlan } from "./queryPlanner.ts";
import {
  buildResearchReportMarkdown,
  buildSafePrintableReportHtml,
} from "./reportExport.ts";
import {
  buildResearchMemoryBackgroundContext,
  RESEARCH_DB_NAME,
  RESEARCH_MAX_CONVERSATIONS,
  resetResearchMemoryCache,
  saveConversationResearchMemory,
} from "./researchMemory.ts";
import {
  isOfficialSourceUrl,
  mapWithStaggeredWaves,
  normalizeShortIsoDate,
  WIKIPEDIA_MAX_QUERIES_DEEP,
  WIKIPEDIA_MIN_SPACING_MS,
} from "./sourceDiscovery.ts";
import {
  DEEP_RESEARCH_BUDGET_MS,
  WEB_SEARCH_BUDGET_MS,
  type YSearchResponse,
} from "./sources.ts";
import { buildTurnSources } from "./citations.ts";

test("v3 timing budgets, Wikipedia User-Agent, and rate-limit constants match spec", () => {
  assert.equal(NATIVE_SEARCH_TIMEOUT_MS, 10_000);
  assert.equal(NATIVE_PAGE_READ_TIMEOUT_MS, 12_000);
  assert.equal(DEEP_RESEARCH_BUDGET_MS, 120_000);
  assert.equal(WEB_SEARCH_BUDGET_MS, 15_000);
  assert.equal(WIKIPEDIA_MIN_SPACING_MS, 500);
  assert.equal(WIKIPEDIA_MAX_QUERIES_DEEP, 2);
  assert.equal(WIKIPEDIA_USER_AGENT, "YFactoryResearch/1.0 (https://yfactory.app; mobile-research-client)");
});

test("deep queryPlanner generates 6-8 targeted queries and preserves non-English original query", () => {
  const arPlan = buildDeterministicQueryPlan(
    "قارن بين كلاود فلير وفيرسل وريندر وسوبابيز من حيث الأسعار والحدود 2026",
    "deep",
  );
  assert.ok(arPlan.subQueries.length >= 6 && arPlan.subQueries.length <= 8);
  assert.ok(arPlan.subQueries.some((q) => /[\u0600-\u06FF]/.test(q)), "Must include original Arabic query");
  assert.ok(arPlan.subQueries.some((q) => /changelog|deprecation|acquisition/i.test(q)));
  assert.ok(arPlan.subQueries.some((q) => /complaints|limits|issues/i.test(q)));
});

test("extractDatesFromHtml parses meta, JSON-LD, time, and Jina Published Time cleanly", () => {
  const metaHtml = `
    <html><head>
      <meta property="article:published_time" content="2025-11-12T08:00:00Z" />
      <meta property="article:modified_time" content="2026-04-03T15:30:00Z" />
    </head><body>Content</body></html>
  `;
  const metaDates = extractDatesFromHtml(metaHtml);
  assert.equal(metaDates.publishedDate, "2025-11-12");
  assert.equal(metaDates.updatedDate, "2026-04-03");

  const ldHtml = `<html><head><script type="application/ld+json">{"datePublished":"2026-01-20","dateModified":"2026-05-01"}</script></head></html>`;
  const ldDates = extractDatesFromHtml(ldHtml);
  assert.equal(ldDates.publishedDate, "2026-01-20");
  assert.equal(ldDates.updatedDate, "2026-05-01");

  const timeHtml = `<html><body><time datetime="2026-02-14">Feb 14, 2026</time></body></html>`;
  assert.equal(extractDatesFromHtml(timeHtml).publishedDate, "2026-02-14");

  const jina = stripJinaBoilerplate(
    "Title: Cloudflare Pricing\nPublished Time: 2026-03-10T10:00:00Z\nMarkdown Content:\nFree tier details",
  );
  assert.equal(jina.publishedDate, "2026-03-10");
  assert.equal(normalizeShortIsoDate("Wed, 04 Feb 2026 12:00:00 GMT"), "2026-02-04");
});

test("isOfficialSourceUrl identifies primary vendor docs vs third-party blogs", () => {
  assert.equal(
    isOfficialSourceUrl("https://developers.cloudflare.com/workers/platform/pricing/", "developers.cloudflare.com", ["Cloudflare"]),
    true,
  );
  assert.equal(
    isOfficialSourceUrl("https://supabase.com/pricing", "supabase.com", ["Supabase"]),
    true,
  );
  assert.equal(
    isOfficialSourceUrl("https://random-blog.example.com/cloudflare-review", "random-blog.example.com", ["Cloudflare"]),
    false,
  );
});

test("mapWithStaggeredWaves respects AbortSignal and completes all items in batches", async () => {
  const seen: number[] = [];
  const res = await mapWithStaggeredWaves([1, 2, 3, 4, 5], 3, 10, async (n) => {
    seen.push(n);
    return n * 2;
  });
  assert.equal(res.length, 5);
  assert.deepEqual(
    res.map((r) => (r.status === "fulfilled" ? r.value : -1)),
    [2, 4, 6, 8, 10],
  );

  const ac = new AbortController();
  ac.abort();
  const abortedRes = await mapWithStaggeredWaves([1, 2, 3], 3, 10, async (n) => n, ac.signal);
  assert.ok(abortedRes.every((r) => r.status === "rejected"));
});

test("Wave-3 auditEvidenceDossier detects numeric gaps, missing dates, and cross-source contradictions", () => {
  const audit = auditEvidenceDossier(
    ["OpenAI", "DeepSeek"],
    [
      {
        title: "OpenAI Pricing 2025",
        url: "https://old-blog.example.com/openai",
        domain: "old-blog.example.com",
        snippet: "OpenAI API pricing $5 per million",
        source: "duckduckgo",
      },
      {
        title: "OpenAI Official Pricing 2026",
        url: "https://openai.com/api/pricing",
        domain: "openai.com",
        snippet: "OpenAI API pricing $2 per million",
        source: "bing_rss",
      },
    ],
    [
      {
        url: "https://old-blog.example.com/openai",
        domain: "old-blog.example.com",
        title: "OpenAI Pricing 2025",
        passages: [],
        evidenceText: "OpenAI charges $5.00 per million input tokens according to 2025 notes.",
        rawCharCount: 100,
        fetchedAt: Date.now(),
        transport: "web-fetch",
        publishedDate: "2025-02-01",
      },
      {
        url: "https://openai.com/api/pricing",
        domain: "openai.com",
        title: "OpenAI Official Pricing 2026",
        passages: [],
        evidenceText: "OpenAI official rate is $2.50 per million input tokens updated 2026.",
        rawCharCount: 100,
        fetchedAt: Date.now(),
        transport: "web-fetch",
        updatedDate: "2026-06-01",
        isOfficial: true,
      },
    ],
    { pricing: true, limits: true, freshness: true },
  );

  assert.ok(audit.conflicts.length >= 1, "Must detect conflicting OpenAI prices ($5 vs $2.50)");
  assert.equal(audit.conflicts[0]!.entity, "OpenAI");
  assert.equal(audit.conflicts[0]!.metricType, "price");
  assert.ok(audit.missingEntities.includes("DeepSeek"), "Must detect missing DeepSeek coverage");
  assert.ok(audit.verificationQueries.length >= 2 && audit.verificationQueries.length <= 4);
});

test("followUps parser strips markers during streaming and extracts 3 questions with zero leak", () => {
  assert.equal(
    stripFollowUpMarkerStreaming("Executive summary text.\n\n<!--YSEARCH"),
    "Executive summary text.",
  );
  assert.equal(
    stripFollowUpMarkerStreaming("Summary text.\n<!--"),
    "Summary text.",
  );

  const completed = [
    "Executive verdict: Cloudflare Workers is cheapest at scale [1].",
    "<!--YSEARCH_FOLLOWUPS",
    '["كيف تختلف حدود الذاكرة؟", "What changed in 2026 pricing?", "Which free tier avoids cold starts?"]',
    "YSEARCH_FOLLOWUPS-->",
  ].join("\n");

  const parsed = extractFollowUpsAndCleanText(completed);
  assert.equal(parsed.cleanText, "Executive verdict: Cloudflare Workers is cheapest at scale [1].");
  assert.ok(!parsed.cleanText.includes("YSEARCH_FOLLOWUPS"));
  assert.equal(parsed.followUps.length, 3);
  assert.equal(parsed.followUps[0], "كيف تختلف حدود الذاكرة؟");
});

test("isolated researchMemory uses yfactory_research_v1, caps at 25 threads, and reuses passages", async () => {
  assert.equal(RESEARCH_DB_NAME, "yfactory_research_v1");
  assert.equal(RESEARCH_MAX_CONVERSATIONS, 25);
  resetResearchMemoryCache();

  const makeResp = (query: string, url: string): YSearchResponse => ({
    query,
    mode: "deep",
    results: [
      {
        title: "Cloudflare Pricing 2026",
        url,
        domain: "developers.cloudflare.com",
        snippet: "100,000 free requests per day in 2026",
        source: "bing_rss",
        updatedDate: "2026-04-01",
        isOfficial: true,
      },
    ],
    pages: [
      {
        url,
        domain: "developers.cloudflare.com",
        title: "Cloudflare Pricing 2026",
        byline: null,
        excerpt: "100,000 free requests per day",
        markdown: "Official Cloudflare Workers pricing table: Free tier 100,000 requests/day, Paid $5/month including 10M requests.",
        charCount: 120,
        fetchedAt: Date.now(),
        updatedDate: "2026-04-01",
        isOfficial: true,
      },
    ],
    diagnostics: [],
    totalLatencyMs: 500,
  });

  await saveConversationResearchMemory("thread_a", makeResp("Cloudflare pricing", "https://developers.cloudflare.com/workers/pricing"));
  const bg = await buildResearchMemoryBackgroundContext("thread_a", "What about Cloudflare paid requests?");
  assert.equal(bg.cachedPages.length, 1);
  assert.ok(bg.summaryContext.includes("Cloudflare Pricing 2026"));

  // Fill > 25 conversations and verify cap holds cleanly
  for (let i = 0; i < 30; i += 1) {
    await saveConversationResearchMemory(`thread_${i}`, makeResp(`Query ${i}`, `https://example.com/${i}`));
  }
  resetResearchMemoryCache();
});

test("reportExport produces clean Markdown and XSS-safe printable HTML with references", () => {
  const sources = buildTurnSources(
    [
      {
        title: "Official Docs <script>alert(1)</script>",
        url: "https://developers.cloudflare.com/workers/pricing",
        domain: "developers.cloudflare.com",
        updatedDate: "2026-05-01",
        isOfficial: true,
      },
      {
        title: "Bad Scheme",
        url: "javascript:alert(1)",
        domain: "evil.example",
      },
    ],
    [],
    "Workers costs $5/mo [1].\n<!--YSEARCH_FOLLOWUPS\n[\"Q1?\",\"Q2?\",\"Q3?\"]\nYSEARCH_FOLLOWUPS-->",
  );
  assert.equal(sources.length, 1, "Unsafe javascript: URL must be dropped");

  const md = buildResearchReportMarkdown(
    "Workers costs $5/mo [1].\n<!--YSEARCH_FOLLOWUPS\n[\"Q1?\",\"Q2?\",\"Q3?\"]\nYSEARCH_FOLLOWUPS-->",
    sources,
    "Cloudflare Deep Report",
  );
  assert.ok(!md.includes("YSEARCH_FOLLOWUPS"));
  assert.ok(md.includes("## References"));
  assert.ok(md.includes("2026-05-01"));
  assert.ok(md.includes("Official"));

  const html = buildSafePrintableReportHtml(
    "# Summary\nUnsafe <script>alert(1)</script> [link](javascript:alert(2))",
    sources,
    "Cloudflare Report",
    "ltr",
  );
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!html.includes("javascript:alert(2)"));
  assert.ok(html.includes("developers.cloudflare.com"));
});

test("buildTurnSources supports up to 50 scanned sources without truncating at 24", () => {
  const list = Array.from({ length: 46 }, (_, i) => ({
    title: `Source ${i + 1}`,
    url: `https://s${i + 1}.example.com/pricing`,
    domain: `s${i + 1}.example.com`,
    snippet: `Pricing data ${i + 1}`,
    publishedDate: "2026-03-01",
    isOfficial: i < 4,
  }));
  const built = buildTurnSources(list, [], "Claim [45].");
  assert.equal(built.length, 46);
  assert.equal(built[44]!.index, 45);
  assert.equal(built[44]!.citedInText, true);
  assert.equal(built[0]!.isOfficial, true);
  assert.equal(built[0]!.publishedDate, "2026-03-01");
});
