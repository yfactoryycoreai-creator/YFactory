import assert from "node:assert/strict";
import test from "node:test";
import {
  extractStructuredTextFromHtml,
  rankPassagesWithBm25,
  selectDeepReadTargets,
  tokenizeBm25,
} from "./deepReader.ts";
import {
  coerceResponseDataToString,
  sanitizePublicSearchUrl,
  validatePublicSearchUrl,
} from "./nativeSearchFetch.ts";
import {
  buildDeterministicQueryPlan,
  buildRescueQueries,
  detectQueryLanguage,
  extractQueryEntities,
  planQueriesWithOptionalLlm,
} from "./queryPlanner.ts";
import {
  decodeDuckDuckGoUrl,
  detectMissingEntities,
  normalizeCanonicalUrl,
  parseDuckDuckGoHtml,
  parseDuckDuckGoLite,
  rankAndDiversifyCandidates,
  scoreCandidateAuthority,
  type DiscoveryCandidate,
} from "./sourceDiscovery.ts";
import { buildTurnSources, extractCitedIndicesFromText, parseCitationCluster } from "./citations.ts";

/* ==================== nativeSearchFetch SSRF & coercion ==================== */

test("validatePublicSearchUrl blocks unsafe schemes and private/loopback hosts", () => {
  const blocked = [
    "javascript:alert(1)",
    "file:///etc/passwd",
    "data:text/html,<h1>x</h1>",
    "blob:https://example.com/123",
    "http://localhost:8080/api",
    "http://127.0.0.1/secret",
    "http://0.0.0.0/",
    "http://10.0.0.1/admin",
    "http://192.168.1.10/",
    "http://169.254.169.254/latest/meta-data",
    "http://172.16.0.5/",
    "http://172.31.255.254/",
  ];
  for (const url of blocked) {
    assert.equal(sanitizePublicSearchUrl(url), null, `Expected blocked: ${url}`);
    assert.throws(() => validatePublicSearchUrl(url), `Expected throw: ${url}`);
  }

  assert.equal(
    sanitizePublicSearchUrl("https://developers.cloudflare.com/workers/platform/pricing/"),
    "https://developers.cloudflare.com/workers/platform/pricing/",
  );
  assert.equal(sanitizePublicSearchUrl("http://172.32.0.1/ok"), "http://172.32.0.1/ok");
});

test("coerceResponseDataToString safely handles string, object, null, undefined", () => {
  assert.equal(coerceResponseDataToString("hello"), "hello");
  assert.equal(coerceResponseDataToString({ ok: true }), '{"ok":true}');
  assert.equal(coerceResponseDataToString(null), "");
  assert.equal(coerceResponseDataToString(undefined), "");
});

/* ==================== queryPlanner ==================== */

test("queryPlanner detects AR/FR/EN languages and extracts Arabic/English platform entities", () => {
  assert.equal(detectQueryLanguage("مقارنة بين كلاود فلير وفيرسل وريندر وسوبابيز"), "ar");
  assert.equal(detectQueryLanguage("Comparaison des tarifs et limites gratuites"), "fr");
  assert.equal(detectQueryLanguage("Cloudflare Workers vs Vercel pricing 2026"), "en");

  const arEntities = extractQueryEntities(
    "قارن بين كلاود فلير وفيرسل وRender وسوبابيز من حيث الأسعار والحدود المخفية 2026",
  );
  assert.ok(arEntities.includes("Cloudflare"));
  assert.ok(arEntities.includes("Vercel"));
  assert.ok(arEntities.includes("Render"));
  assert.ok(arEntities.includes("Supabase"));
});

test("buildDeterministicQueryPlan generates dedicated per-entity queries capped by tier", () => {
  const deep = buildDeterministicQueryPlan(
    "Compare Cloudflare, Vercel, Render, and Supabase pricing free tier traps 2026",
    "deep",
  );
  assert.equal(deep.tier, "deep");
  assert.ok(deep.subQueries.length >= 4 && deep.subQueries.length <= 6);
  for (const entity of ["Cloudflare", "Vercel", "Render", "Supabase"]) {
    assert.ok(
      deep.subQueries.some((q) => q.toLowerCase().includes(entity.toLowerCase())),
      `Missing dedicated query for ${entity}: ${JSON.stringify(deep.subQueries)}`,
    );
  }

  const balanced = buildDeterministicQueryPlan("Cloudflare vs Vercel", "balanced");
  assert.ok(balanced.subQueries.length <= 2);

  const quick = buildDeterministicQueryPlan("Cloudflare vs Vercel", "quick");
  assert.equal(quick.subQueries.length, 1);
});

test("planQueriesWithOptionalLlm falls back gracefully on timeout without dropping entities", async () => {
  const plan = await planQueriesWithOptionalLlm(
    "Cloudflare vs Supabase limits 2026",
    "deep",
    () => new Promise<string[]>((resolve) => setTimeout(() => resolve(["extra query"]), 250)),
    40,
  );
  assert.equal(plan.plannerUsedLlm, false);
  assert.ok(plan.entities.includes("Cloudflare"));
  assert.ok(plan.entities.includes("Supabase"));
  assert.ok(plan.subQueries.length >= 3);
});

/* ==================== sourceDiscovery ==================== */

test("decodeDuckDuckGoUrl unwraps /l/?uddg= redirects and blocks internal/unsafe URLs", () => {
  assert.equal(
    decodeDuckDuckGoUrl(
      "//duckduckgo.com/l/?uddg=https%3A%2F%2Fsupabase.com%2Fpricing&rut=abc123",
    ),
    "https://supabase.com/pricing",
  );
  assert.equal(
    decodeDuckDuckGoUrl("/l/?uddg=https%3A%2F%2Fdocs.render.com%2Ffree"),
    "https://docs.render.com/free",
  );
  assert.equal(decodeDuckDuckGoUrl("https://duckduckgo.com/?q=test"), null);
  assert.equal(decodeDuckDuckGoUrl("/l/?uddg=javascript%3Aalert(1)"), null);
});

test("parseDuckDuckGoHtml and parseDuckDuckGoLite extract results safely even without DOMParser", () => {
  const sampleHtml = `
    <div class="result">
      <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fsupabase.com%2Fdocs%2Fguides%2Fplatform%2Fbilling">Supabase Pricing Docs</a>
      <a class="result__snippet">Free tier includes 500MB database and 50,000 MAU in 2026.</a>
    </div>
  `;
  const parsedHtml = parseDuckDuckGoHtml(sampleHtml, 5);
  assert.equal(parsedHtml.length, 1);
  assert.equal(parsedHtml[0]!.url, "https://supabase.com/docs/guides/platform/billing");
  assert.match(parsedHtml[0]!.snippet, /500MB/);

  const sampleLite = `
    <tr><td><a class="result-link" href="/l/?uddg=https%3A%2F%2Frender.com%2Fpricing">Render Pricing</a></td></tr>
    <tr><td class="result-snippet">Free web services spin down after 15 minutes of inactivity.</td></tr>
  `;
  const parsedLite = parseDuckDuckGoLite(sampleLite, 5);
  assert.equal(parsedLite.length, 1);
  assert.equal(parsedLite[0]!.url, "https://render.com/pricing");
});

test("authority scoring, dedup, domain diversity, and Round-2 gap detection work together", () => {
  assert.equal(
    normalizeCanonicalUrl("https://www.supabase.com/pricing/?utm_source=google&ref=x#top"),
    "supabase.com/pricing",
  );

  const official: DiscoveryCandidate = {
    title: "Cloudflare Workers Pricing 2026",
    url: "https://developers.cloudflare.com/workers/platform/pricing/",
    domain: "developers.cloudflare.com",
    snippet: "Free tier: 100,000 requests per day, 10ms CPU time in 2026.",
    source: "duckduckgo",
    score: 0.9,
  };
  const spam: DiscoveryCandidate = {
    title: "Pinterest pins about cloud",
    url: "https://www.pinterest.com/pin/12345",
    domain: "pinterest.com",
    snippet: "Short",
    source: "duckduckgo",
    score: 0.9,
  };

  assert.ok(
    scoreCandidateAuthority(official, ["Cloudflare"]) >
      scoreCandidateAuthority(spam, ["Cloudflare"]),
  );

  // Max 2 per hostname diversity check
  const manySameHost: DiscoveryCandidate[] = [1, 2, 3, 4].map((n) => ({
    title: `Cloudflare Doc ${n}`,
    url: `https://developers.cloudflare.com/workers/doc-${n}`,
    domain: "developers.cloudflare.com",
    snippet: "Workers docs limit details 2026 with concrete 100,000 req numbers.",
    source: "duckduckgo",
    score: 0.95 - n * 0.01,
  }));
  const diverse = rankAndDiversifyCandidates(
    [
      ...manySameHost,
      {
        title: "Render Docs Free",
        url: "https://docs.render.com/free",
        domain: "docs.render.com",
        snippet: "Free tier spins down after 15 minutes.",
        source: "duckduckgo",
        score: 0.85,
      },
      {
        title: "Vercel Limits",
        url: "https://vercel.com/docs/limits",
        domain: "vercel.com",
        snippet: "Hobby plan limits 100GB bandwidth.",
        source: "duckduckgo",
        score: 0.86,
      },
    ],
    { entities: ["Cloudflare", "Render", "Vercel", "Supabase"], maxResults: 12 },
  );

  const cfCount = diverse.filter((c) => c.domain === "developers.cloudflare.com").length;
  assert.ok(cfCount <= 2, `Expected max 2 per domain, got ${cfCount}`);

  // Round-2 gap detection catches missing Supabase!
  const missing = detectMissingEntities(
    ["Cloudflare", "Render", "Vercel", "Supabase"],
    diverse,
    new Set(["https://developers.cloudflare.com/workers/doc-1"]),
    2,
  );
  assert.ok(missing.includes("Supabase"));
  const rescue = buildRescueQueries(missing, {
    pricing: true,
    limits: true,
    api: false,
    freshness: true,
    comparison: true,
    architecture: false,
    traps: true,
    academic: false,
    code: false,
  });
  assert.ok(rescue.some((q) => /pricing limits docs 2026/i.test(q)));
});

/* ==================== deepReader (HTML table extractor + AR/EN BM25) ==================== */

test("extractStructuredTextFromHtml preserves tables, headings, and survives malformed HTML", () => {
  const messyHtml = `
    <html>
      <head><title>Pricing &amp; Limits 2026</title><style>.x{color:red}</style></head>
      <body>
        <nav>Home | Docs | Login</nav>
        <script>console.log("ignore me")</script>
        <h1>Free Tier Limits</h1>
        <table>
          <tr><th>Plan</th><th>Requests</th><th>Price</th></tr>
          <tr><td>Free</td><td>100,000 / day</td><td>$0</td></tr>
          <tr><td>Paid</td><td>10M / month</td><td>$5</td></tr>
        </table>
        <ul><li>CPU limit: 10ms on Free</li><li>Paused after 7 days</li></ul>
        <div class="unclosed">Broken markup <b>still works
        <footer>Copyright 2026</footer>
      </body>
    </html>
  `;
  const { title, text } = extractStructuredTextFromHtml(messyHtml, "fallback");
  assert.equal(title, "Pricing & Limits 2026");
  assert.ok(!text.includes("ignore me"));
  assert.ok(!text.includes("color:red"));
  assert.ok(text.includes("# Free Tier Limits"));
  assert.ok(text.includes("| Plan | Requests | Price |"));
  assert.ok(text.includes("| Free | 100,000 / day | $0 |"));
  assert.ok(text.includes("- CPU limit: 10ms on Free"));
});

test("tokenizeBm25 normalizes Arabic and preserves numeric/unit tokens", () => {
  const tokens = tokenizeBm25("الإصدار المحدّث لخطة مجانية 2026 بحد 100,000 RPM وسعر $5!");
  assert.ok(tokens.includes("الاصدار"));
  assert.ok(tokens.includes("المحدث"));
  assert.ok(tokens.includes("لخطه"));
  assert.ok(tokens.includes("2026"));
  assert.ok(tokens.includes("rpm"));
  assert.ok(tokens.includes("$5"));
});

test("rankPassagesWithBm25 elevates concrete pricing/limit table chunks", () => {
  const filler = "General marketing introduction about cloud infrastructure. ".repeat(16);
  const pricingSection =
    "## Pricing Table 2026\n| Tier | Requests | Price |\n| Free | 100,000 RPM | $0 |\n| Pro | 10M | $25 |\nFree tier database pauses after 7 days of inactivity.";
  const doc = `${filler}\n\n${pricingSection}\n\n${filler}`;

  const top = rankPassagesWithBm25(doc, "free tier pricing limits 2026 RPM", {
    maxPassages: 2,
    maxCharsPerPage: 2000,
  });
  assert.ok(top.length >= 1);
  assert.ok(top.some((p) => p.text.includes("100,000 RPM") && p.text.includes("$0")));
});

test("selectDeepReadTargets balances across distinct entities", () => {
  const cands: DiscoveryCandidate[] = [
    { title: "CF 1", url: "https://developers.cloudflare.com/1", domain: "developers.cloudflare.com", snippet: "Cloudflare", source: "duckduckgo", score: 2 },
    { title: "CF 2", url: "https://blog.cloudflare.com/2", domain: "blog.cloudflare.com", snippet: "Cloudflare", source: "duckduckgo", score: 1.9 },
    { title: "Vercel", url: "https://vercel.com/pricing", domain: "vercel.com", snippet: "Vercel", source: "duckduckgo", score: 1.5 },
    { title: "Supabase", url: "https://supabase.com/pricing", domain: "supabase.com", snippet: "Supabase", source: "duckduckgo", score: 1.4 },
    { title: "Render", url: "https://render.com/pricing", domain: "render.com", snippet: "Render", source: "duckduckgo", score: 1.3 },
  ];
  const targets = selectDeepReadTargets(cands, ["Cloudflare", "Vercel", "Supabase", "Render"], 5);
  const domains = targets.map((t) => t.domain);
  assert.ok(domains.includes("developers.cloudflare.com"));
  assert.ok(domains.includes("vercel.com"));
  assert.ok(domains.includes("supabase.com"));
  assert.ok(domains.includes("render.com"));
});

/* ==================== Citation Integrity for 12–18 Sources ==================== */

test("citations handle 18 numbered deep-research sources accurately", () => {
  const list = Array.from({ length: 18 }, (_, i) => ({
    title: `Source ${i + 1}`,
    url: `https://source-${i + 1}.example.com/docs`,
    snippet: `Evidence ${i + 1}`,
  }));
  const md = "ادعاء أول [1]، ادعاء ثانٍ [12, 18]، وادعاء ثالث [2][17].";
  const cited = extractCitedIndicesFromText(md);
  assert.deepEqual(Array.from(cited).sort((a, b) => a - b), [1, 2, 12, 17, 18]);
  assert.deepEqual(parseCitationCluster("[12, 18]"), [12, 18]);
  assert.deepEqual(parseCitationCluster("[2][17]"), [2, 17]);

  const built = buildTurnSources(list, [], md);
  assert.equal(built.length, 18);
  assert.equal(built[17]!.index, 18);
  assert.equal(built[17]!.citedInText, true);
  assert.equal(built[11]!.index, 12);
  assert.equal(built[11]!.citedInText, true);
  assert.equal(built[4]!.citedInText, false);
});
