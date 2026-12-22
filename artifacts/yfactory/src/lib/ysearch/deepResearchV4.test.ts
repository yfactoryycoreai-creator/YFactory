import assert from "node:assert/strict";
import test from "node:test";
import { selectDeepReadTargets } from "./deepReader.ts";
import {
  auditEvidenceWithLlm,
  extractJsonObjectFromText,
  getDeterministicOfficialUrls,
  LLM_PLANNER_MAX_TOKENS,
  LLM_PLANNER_TEMPERATURE,
  LLM_PLANNER_TIMEOUT_MS,
  planResearchWithLlm,
} from "./llmResearchPlanner.ts";
import {
  extractCleanSearchQuery,
  extractQueryEntities,
} from "./queryPlanner.ts";
import {
  isLikelyOffTopicHomonym,
  isOfficialSourceUrl,
  matchEntitiesInCandidate,
  rankAndDiversifyCandidates,
  type DiscoveryCandidate,
} from "./sourceDiscovery.ts";
import { DEEP_RESEARCH_BUDGET_MS, type YSearchResponse } from "./sources.ts";
import { formatYSearchFallbackContext } from "./ysearchTools.ts";

const ARABIC_4_DB_BENCHMARK_PROMPT = `أريد مقارنة عميقة ودقيقة جداً لعام 2026 بين 4 قواعد بيانات سحابية بدون خادم (Serverless Cloud Databases) من حيث الباقة المجانية، الأسعار الرسمية، حدود القراءة والكتابة والتخزين، التغييرات الأخيرة والاستحواذات، والفخاخ المخفية لكل منصة مع المصادر الرسمية:
1. Neon Serverless Postgres (التسعير حسب CU-hour وتحديثات الاستحواذ)
2. Supabase (إيقاف المشاريع المجانية، حدود MAU و bandwidth والتخزين)
3. Turso libSQL (حدود الصفوف المقروءة والمكتوبة والتسعير الرسمي 2026)
4. Cloudflare D1 (الباقة المجانية اليومية، التكلفة لكل مليون صف، والقيود الرسمية)
أضف جدول مقارنة شامل في النهاية مع ذكر 3 فخاخ تقنية أو مالية لكل منصة.`;

test("Batch 14.1: long 4-entity Arabic numbered list preserves ALL 4 entities without truncation", () => {
  const cleaned = extractCleanSearchQuery(ARABIC_4_DB_BENCHMARK_PROMPT);
  assert.ok(cleaned.length > 280, "Should not truncate valid multi-entity prompts at 280 chars");
  assert.ok(cleaned.includes("Neon"), "Neon preserved");
  assert.ok(cleaned.includes("Supabase"), "Supabase preserved");
  assert.ok(cleaned.includes("Turso"), "Turso preserved");
  assert.ok(cleaned.includes("Cloudflare D1"), "Cloudflare D1 preserved");

  const entities = extractQueryEntities(cleaned, 6);
  const lower = entities.map((e) => e.toLowerCase());
  assert.ok(lower.includes("neon"), `Missing Neon in ${JSON.stringify(entities)}`);
  assert.ok(lower.includes("supabase"), `Missing Supabase in ${JSON.stringify(entities)}`);
  assert.ok(lower.includes("turso"), `Missing Turso in ${JSON.stringify(entities)}`);
  assert.ok(lower.includes("cloudflare d1"), `Missing Cloudflare D1 in ${JSON.stringify(entities)}`);
  assert.ok(!lower.includes("cloudflare"), "Generic Cloudflare should not swallow Cloudflare D1");
  assert.ok(!lower.includes("postgresql"), "Generic PostgreSQL should not duplicate Neon Postgres");
});

test("Batch 14.1: planner constants and DEEP_RESEARCH_BUDGET_MS match spec", () => {
  assert.equal(DEEP_RESEARCH_BUDGET_MS, 120_000);
  assert.equal(LLM_PLANNER_TIMEOUT_MS, 12_000);
  assert.equal(LLM_PLANNER_TEMPERATURE, 0.1);
  assert.equal(LLM_PLANNER_MAX_TOKENS, 700);
});

test("Batch 14.1: extractJsonObjectFromText strips think blocks and markdown fences safely", () => {
  const raw = `<think>Extracting 4 database vendors</think>\n\`\`\`json\n{"domainContext":"serverless cloud databases","entities":["Neon","Supabase"]}\n\`\`\``;
  const parsed = extractJsonObjectFromText(raw);
  assert.ok(parsed);
  assert.equal(parsed.domainContext, "serverless cloud databases");
  assert.deepEqual(parsed.entities, ["Neon", "Supabase"]);
  assert.equal(extractJsonObjectFromText("not json at all"), null);
});

test("Batch 14.1: planResearchWithLlm parses LLM plan, sanitizes unsafe URLs, and guarantees equal queries per entity", async () => {
  let receivedTemp = -1;
  let receivedMaxTokens = -1;
  const plan = await planResearchWithLlm(
    ARABIC_4_DB_BENCHMARK_PROMPT,
    async (params) => {
      receivedTemp = params.temperature;
      receivedMaxTokens = params.maxTokens;
      return JSON.stringify({
        domainContext: "serverless cloud databases",
        entities: ["Neon Serverless Postgres", "Supabase", "Turso libSQL", "Cloudflare D1"],
        // Intentionally supply ONLY Neon query to verify equal-quota backfill!
        wave1Queries: [
          {
            entity: "Neon Serverless Postgres",
            query: "Neon Postgres official pricing free tier CU-hour 2026",
            angle: "pricing",
          },
        ],
        officialUrls: [
          { entity: "Neon Serverless Postgres", url: "https://neon.com/pricing" },
          { entity: "Bad Localhost", url: "http://127.0.0.1:8080/secret" },
          { entity: "Bad Scheme", url: "javascript:alert(1)" },
          { entity: "Supabase", url: "https://supabase.com/pricing" },
          { entity: "Turso libSQL", url: "https://turso.tech/pricing" },
          { entity: "Cloudflare D1", url: "https://developers.cloudflare.com/d1/platform/pricing/" },
        ],
      });
    },
    { tier: "deep", timeoutMs: 2_000 },
  );

  assert.equal(receivedTemp, 0.1);
  assert.equal(receivedMaxTokens, 700);
  assert.equal(plan.usedLlm, true);
  assert.equal(plan.domainContext, "serverless cloud databases");
  assert.equal(plan.entities.length, 4);

  // Every entity MUST have at least 2 queries even when LLM only gave 1 for Neon
  for (const entity of plan.entities) {
    const count = plan.wave1Queries.filter(
      (q) => q.entity.toLowerCase() === entity.toLowerCase(),
    ).length;
    assert.ok(count >= 2, `Expected >=2 queries for ${entity}, got ${count}`);
  }

  // Unsafe URLs stripped; all 4 official pricing URLs kept
  const urls = plan.officialUrls.map((u) => u.url);
  assert.ok(urls.includes("https://neon.com/pricing"));
  assert.ok(urls.includes("https://supabase.com/pricing"));
  assert.ok(urls.includes("https://turso.tech/pricing"));
  assert.ok(urls.includes("https://developers.cloudflare.com/d1/platform/pricing/"));
  assert.ok(!urls.some((u) => u.includes("127.0.0.1") || u.startsWith("javascript:")));
});

test("Batch 14.1: planResearchWithLlm silently falls back to deterministic planner + curated official URLs on failure/timeout", async () => {
  const broken = await planResearchWithLlm(
    ARABIC_4_DB_BENCHMARK_PROMPT,
    async () => "<<<INVALID JSON>>>",
    { tier: "deep", timeoutMs: 1_000 },
  );
  assert.equal(broken.usedLlm, false);
  assert.ok(broken.entities.length >= 4);
  assert.ok(broken.wave1Queries.length >= 8);
  const fallbackUrls = broken.officialUrls.map((u) => u.url);
  assert.ok(fallbackUrls.some((u) => u.includes("neon.com/pricing")));
  assert.ok(fallbackUrls.some((u) => u.includes("turso.tech/pricing")));
  assert.ok(fallbackUrls.some((u) => u.includes("developers.cloudflare.com/d1/platform/pricing")));

  const timedOut = await planResearchWithLlm(
    ARABIC_4_DB_BENCHMARK_PROMPT,
    () => new Promise<string>(() => {}),
    { tier: "deep", timeoutMs: 60 },
  );
  assert.equal(timedOut.usedLlm, false);
  assert.ok(timedOut.entities.length >= 4);

  const hints = getDeterministicOfficialUrls(
    ["Neon Serverless Postgres", "Turso libSQL"],
    { pricing: true },
  );
  assert.ok(hints.some((h) => h.url === "https://neon.com/pricing"));
  assert.ok(hints.some((h) => h.url === "https://turso.tech/pricing"));
});

test("Batch 14.1: anti-homonym filter blocks Canadian sneaker shop 'NEON ($96.99)' while keeping official DB pages", () => {
  const entities = ["Neon Serverless Postgres", "Supabase", "Turso libSQL", "Cloudflare D1"];
  const domainContext = "serverless cloud databases";

  const sneakerShop: DiscoveryCandidate = {
    title: "NEON — Classic Canvas Sneakers",
    url: "https://shopneon.ca/products/classic-sneaker",
    domain: "shopneon.ca",
    snippet: "NEON footwear $96.99 CAD. Free shipping across Canada. Add to cart, size chart available.",
    source: "bing_rss",
  };
  const officialNeon: DiscoveryCandidate = {
    title: "Neon Serverless Postgres Pricing",
    url: "https://neon.com/pricing",
    domain: "neon.com",
    snippet: "Free tier 0.5 GB storage, CU-hour compute pricing 2026.",
    source: "duckduckgo",
  };

  assert.equal(isLikelyOffTopicHomonym(sneakerShop, domainContext), true);
  assert.equal(isLikelyOffTopicHomonym(officialNeon, domainContext), false);
  assert.deepEqual(matchEntitiesInCandidate(sneakerShop, entities, domainContext), []);
  assert.deepEqual(matchEntitiesInCandidate(officialNeon, entities, domainContext), [
    "Neon Serverless Postgres",
  ]);
  assert.equal(isOfficialSourceUrl("https://shopneon.ca/products/sneaker", "shopneon.ca", entities), false);
  assert.equal(isOfficialSourceUrl("https://neon.com/pricing", "neon.com", entities), true);
  assert.equal(isOfficialSourceUrl("https://turso.tech/pricing", "turso.tech", entities), true);

  const ranked = rankAndDiversifyCandidates([sneakerShop, officialNeon], {
    entities,
    intent: { pricing: true },
    maxResults: 10,
    domainContext,
    dropZeroRelevanceWhenEntitiesPresent: true,
  });
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0]?.url, "https://neon.com/pricing");
});

test("Batch 14.1: strict equal per-entity quotas prevent Entity #1/#2 from starving Turso & Cloudflare D1", () => {
  const entities = ["Neon Serverless Postgres", "Supabase", "Turso libSQL", "Cloudflare D1"];
  const domainContext = "serverless cloud databases";
  const pool: DiscoveryCandidate[] = [];

  // Flood pool with 10 Neon & 10 Supabase pages, only 3 Turso & 3 Cloudflare D1 pages
  for (let i = 1; i <= 10; i += 1) {
    pool.push({
      title: `Neon Postgres Article ${i}`,
      url: `https://neon-blog-${i}.example/post`,
      domain: `neon-blog-${i}.example`,
      snippet: `Neon serverless postgres database pricing $${i}/mo 2026`,
      source: "bing_rss",
      score: 1.5 - i * 0.01,
    });
    pool.push({
      title: `Supabase Article ${i}`,
      url: `https://supa-blog-${i}.example/post`,
      domain: `supa-blog-${i}.example`,
      snippet: `Supabase postgres database pricing $${i}/mo 2026`,
      source: "bing_rss",
      score: 1.5 - i * 0.01,
    });
  }
  const tursoOfficial: DiscoveryCandidate = {
    title: "Turso libSQL — Official Pricing & Limits",
    url: "https://turso.tech/pricing",
    domain: "turso.tech",
    snippet: "Turso libSQL official pricing free tier rows read 2026",
    source: "duckduckgo",
    isOfficial: true,
    score: 1.95,
  };
  const d1Official: DiscoveryCandidate = {
    title: "Cloudflare D1 — Official Pricing & Limits",
    url: "https://developers.cloudflare.com/d1/platform/pricing/",
    domain: "developers.cloudflare.com",
    snippet: "Cloudflare D1 official pricing rows read and written 2026",
    source: "duckduckgo",
    isOfficial: true,
    score: 1.95,
  };
  pool.push(
    tursoOfficial,
    {
      title: "Turso libSQL limits docs",
      url: "https://docs.turso.tech/limits",
      domain: "docs.turso.tech",
      snippet: "Turso libSQL database limits 2026",
      source: "bing_rss",
      isOfficial: true,
      score: 1.4,
    },
    {
      title: "Turso review 2026",
      url: "https://db-review.example/turso",
      domain: "db-review.example",
      snippet: "Turso libSQL pricing review 2026",
      source: "bing_rss",
      score: 1.1,
    },
    d1Official,
    {
      title: "Cloudflare D1 limits docs",
      url: "https://developers.cloudflare.com/d1/platform/limits/",
      domain: "developers.cloudflare.com",
      snippet: "Cloudflare D1 limits quotas 2026",
      source: "bing_rss",
      isOfficial: true,
      score: 1.4,
    },
    {
      title: "Cloudflare D1 review 2026",
      url: "https://edge-review.example/d1",
      domain: "edge-review.example",
      snippet: "Cloudflare D1 SQLite database review 2026",
      source: "bing_rss",
      score: 1.1,
    },
  );

  // Wave 2 picks 12 pages across 4 entities => EXACTLY 3 pages per entity!
  const targets = selectDeepReadTargets(pool, entities, 12, domainContext);
  assert.equal(targets.length, 12);
  for (const entity of entities) {
    const count = targets.filter(
      (t) => matchEntitiesInCandidate(t, [entity], domainContext).length > 0,
    ).length;
    assert.ok(count >= 3, `Expected >=3 deep-read slots for ${entity}, got ${count}`);
  }
  // Both official /pricing URLs MUST be selected
  assert.ok(targets.some((t) => t.url === "https://turso.tech/pricing"));
  assert.ok(targets.some((t) => t.url === "https://developers.cloudflare.com/d1/platform/pricing/"));
});

test("Batch 14.1: Wave-3 LLM gap auditor parses follow-ups, filters read/unsafe URLs, and falls back silently", async () => {
  const res = await auditEvidenceWithLlm({
    originalQuery: ARABIC_4_DB_BENCHMARK_PROMPT,
    domainContext: "serverless cloud databases",
    entitySummaries: [
      {
        entity: "Turso libSQL",
        candidateCount: 2,
        deepReadCount: 0,
        numericFigureCount: 0,
        hasFreshDate: false,
        readUrls: [],
        excerptSample: "",
      },
    ],
    deterministicGaps: [],
    deterministicConflicts: [],
    alreadyReadUrls: ["https://neon.com/pricing"],
    caller: async () =>
      JSON.stringify({
        missingFacts: [{ entity: "Turso libSQL", gap: "missing free tier row limits" }],
        followUpQueries: [
          { entity: "Turso libSQL", query: "Turso libSQL free tier rows read written 2026" },
        ],
        officialUrlsToRead: [
          { entity: "Neon", url: "https://neon.com/pricing" }, // already read -> filtered out
          { entity: "Evil", url: "http://localhost:3000/admin" }, // unsafe -> filtered out
          { entity: "Turso libSQL", url: "https://turso.tech/pricing" },
        ],
      }),
  });

  assert.equal(res.usedLlm, true);
  assert.equal(res.followUpQueries.length, 1);
  assert.deepEqual(res.officialUrlsToRead, [
    { entity: "Turso libSQL", url: "https://turso.tech/pricing" },
  ]);

  const badRes = await auditEvidenceWithLlm({
    originalQuery: "test",
    domainContext: "databases",
    entitySummaries: [
      {
        entity: "Turso",
        candidateCount: 1,
        deepReadCount: 0,
        numericFigureCount: 0,
        hasFreshDate: false,
        readUrls: [],
        excerptSample: "",
      },
    ],
    deterministicGaps: [],
    deterministicConflicts: [],
    alreadyReadUrls: [],
    caller: async () => {
      throw new Error("429 rate limited");
    },
  });
  assert.equal(badRes.usedLlm, false);
  assert.equal(badRes.followUpQueries.length, 0);
});

test("Batch 14.1: formatYSearchFallbackContext includes domainContext and LLM planner/auditor stats", () => {
  const response: YSearchResponse = {
    query: "Compare Neon, Supabase, Turso, Cloudflare D1",
    mode: "deep",
    domainContext: "serverless cloud databases",
    results: [
      {
        title: "Turso Pricing",
        url: "https://turso.tech/pricing",
        domain: "turso.tech",
        snippet: "Free tier 500M rows read.",
        source: "duckduckgo",
        isOfficial: true,
      },
    ],
    pages: [],
    diagnostics: [],
    totalLatencyMs: 5200,
    waveStats: {
      wave1Sources: 32,
      wave2Pages: 12,
      wave3Queries: 3,
      wave3Pages: 2,
      conflictsFound: 0,
      totalScannedSources: 32,
      totalDeepReadPages: 14,
      reusedMemoryPages: 0,
      plannerUsedLlm: true,
      auditorUsedLlm: true,
      officialUrlsSeeded: 6,
    },
  };
  const ctx = formatYSearchFallbackContext(response);
  assert.ok(ctx.includes("Domain: serverless cloud databases"));
  assert.ok(ctx.includes("Planner: LLM"));
  assert.ok(ctx.includes("Auditor: LLM"));
  assert.ok(ctx.includes("+6 official"));
});
