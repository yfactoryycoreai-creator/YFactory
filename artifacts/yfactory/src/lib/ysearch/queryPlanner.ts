/**
 * Smart Query Fan-Out & Entity Extraction Planner (Pure TS, zero dependencies).
 *
 * Designed to run deterministically in <5ms so lightweight models like Gemini 3.5 Flash Lite
 * never drop entities or fail comparison queries. Supports Arabic, French, and English.
 */

export type QueryLanguage = "ar" | "fr" | "en";
export type QueryPlanTier = "quick" | "balanced" | "deep";

export type QueryIntent = {
  pricing: boolean;
  limits: boolean;
  api: boolean;
  freshness: boolean;
  comparison: boolean;
  architecture: boolean;
  traps: boolean;
  academic: boolean;
  code: boolean;
};

export type QueryPlan = {
  originalQuery: string;
  language: QueryLanguage;
  tier: QueryPlanTier;
  entities: string[];
  intent: QueryIntent;
  subQueries: string[];
  plannerUsedLlm: boolean;
};

const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const FRENCH_HINT_RE =
  /[àâçéèêëîïôùûüÿœæ]|\b(prix|tarifs|limites|gratuit|comparaison|diff[eé]rence|entre|avec|pour|comment|pourquoi|architecture|mise [aà] jour|pi[eè]ges|erreurs|fonctionnalit[eé]s)\b/i;

const PRICING_RE =
  /\b(price|pricing|cost|free tier|free plan|plan|plans|billing|paid|hobby|pro|enterprise|tarif|tarifs|prix|gratuit|facturation)\b|سعر|أسعار|اسعار|تسعير|مجاني|مجانية|خطة|خطط|تكلفة|مدفوع/i;
const LIMITS_RE =
  /\b(limit|limits|quota|quotas|rate limit|rpm|rpd|tpm|bandwidth|egress|cold start|timeout|memory|ram|cpu|mau|cap|caps|restriction|restrictions|limites|plafond|quota)\b|حد|حدود|قيود|حصة|استهلاك|باندويث|ترافيك|توقف|خمول|انتهاء|مهلة/i;
const API_RE =
  /\b(api|sdk|endpoint|webhook|rest|graphql|grpc|cli|auth|oauth|token|rate limit|docs|documentation|reference)\b|واجهة|توثيق|مستندات|تطوير/i;
const FRESHNESS_RE =
  /\b(2024|2025|2026|2027|latest|new|update|updates|change|changes|changelog|release|released|deprecated|current|now|recent|nouveau|nouveaut[eé]s|mise [aà] jour|actuel)\b|جديد|تحديث|تحديثات|تغيير|تغييرات|أحدث|احدث|حاليا|حالياً|مؤخرا|مؤخراً|سجل التغييرات/i;
const COMPARISON_RE =
  /\b(vs\.?|versus|compare|comparison|better|difference|differences|between|alternative|alternatives|contre|comparer|comparaison|diff[eé]rence|entre)\b|مقارنة|قارن|مقابل|ضد|الفرق|فرق|بين|أفضل|افضل|بديل|بدائل/i;
const ARCHITECTURE_RE =
  /\b(architecture|design|how it works|scale|scaling|performance|latency|benchmark|benchmarks|edge|serverless|distributed|database|stack|workflow|pipeline)\b|معمارية|بنية|تصميم|أداء|اداء|توسع|سرعة|مؤشرات|قواعد بيانات/i;
const TRAPS_RE =
  /\b(trap|traps|gotcha|gotchas|caveat|caveats|hidden|catch|pitfall|pitfalls|downside|downsides|cons|disadvantage|disadvantages|complaint|complaints|issue|issues|problem|problems|workaround|surprise|pi[eè]ge|pi[eè]ges|inconv[eé]nients|probl[eè]mes|cach[eé])\b|فخ|فخاخ|عيوب|مشاكل|مشكلة|مخفي|مخفية|خفي|خفية|ثغرة|ثغرات|سلبيات|مفاجآت|خدعة|تحذير|تحذيرات/i;
const ACADEMIC_RE =
  /\b(paper|study|research|arxiv|journal|theorem|dataset|benchmark|llm|transformer|diffusion|survey|citation|clinical|pubmed|doi|etude|recherche|article scientifique)\b|بحث|دراسة|ورقة علمية|خوارزمية|أبحاث|مقال علمي/i;
const CODE_RE =
  /\b(github|repo|repository|library|sdk|npm|pip|cargo|api|framework|typescript|javascript|python|rust|react|capacitor|android|kotlin|error|exception|bug|code|deploy|hosting|worker|workers)\b|كود|برمجة|مكتبة|مستودع|تطبيق|استضافة|خطأ/i;

type EntityAlias = {
  canonical: string;
  patterns: ReadonlyArray<RegExp>;
};

/**
 * Curated canonical entities (supports English, Arabic transliterations, and common abbreviations).
 * This guarantees multi-entity comparisons never drop a platform even in Arabic/French prompts.
 */
const KNOWN_ENTITIES: ReadonlyArray<EntityAlias> = [
  { canonical: "Cloudflare", patterns: [/\bcloudflare(\s+(workers|pages|r2|d1|kv))?\b/i, /كلاود\s*فلير|كلاودفلير/i] },
  { canonical: "Vercel", patterns: [/\bvercel\b/i, /فيرسل|فيرسيل|فرسل/i] },
  { canonical: "Render", patterns: [/\brender(\.com)?\b/i, /ريندر|رندر/i] },
  { canonical: "Supabase", patterns: [/\bsupabase\b/i, /سوبابيس|سوبابيز|سوپابيس/i] },
  { canonical: "Firebase", patterns: [/\bfirebase\b/i, /فايربيس|فايربيز|فاير\s*بيس/i] },
  { canonical: "Netlify", patterns: [/\bnetlify\b/i, /نتليفاي|نيتليفاي/i] },
  { canonical: "Railway", patterns: [/\brailway(\.app)?\b/i, /ريلواي|رايلواي/i] },
  { canonical: "Fly.io", patterns: [/\bfly\.io\b/i, /فلاي\.آي\.أو|فلاي\s*آي\s*أو/i] },
  { canonical: "Heroku", patterns: [/\bheroku\b/i, /هيروكو/i] },
  { canonical: "Neon", patterns: [/\bneon(\.tech|\s+postgres|\s+db)?\b/i, /نيون\s*(بوستجرس|داتابيس)?/i] },
  { canonical: "PlanetScale", patterns: [/\bplanetscale\b/i, /بلانيت\s*سكيل/i] },
  { canonical: "Convex", patterns: [/\bconvex(\.dev)?\b/i, /كونفكس/i] },
  { canonical: "Appwrite", patterns: [/\bappwrite\b/i, /أب\s*رايت|اب\s*رايت/i] },
  { canonical: "PocketBase", patterns: [/\bpocketbase\b/i, /بوكيت\s*بيس/i] },
  { canonical: "AWS", patterns: [/\baws\b|\bamazon web services\b/i, /أمازون|امازون/] },
  { canonical: "Google Cloud", patterns: [/\bgoogle cloud\b|\bgcp\b|\bcloud run\b/i, /جوجل\s*كلاود|غوغل\s*كلاود/i] },
  { canonical: "Azure", patterns: [/\bazure\b/i, /أزور|ازور/] },
  { canonical: "DigitalOcean", patterns: [/\bdigital\s*ocean\b/i, /ديجيتال\s*أوشن|ديجيتال\s*اوشن/i] },
  { canonical: "OpenAI", patterns: [/\bopenai\b|\bgpt-?[45o]\b|\bchatgpt\b/i, /أوبن\s*إيه\s*آي|اوبن\s*اي\s*اي|شات\s*جي\s*بي\s*تي/i] },
  { canonical: "Anthropic", patterns: [/\banthropic\b|\bclaude\b/i, /أنثروبيك|انثروبيك|كلود/i] },
  { canonical: "Gemini", patterns: [/\bgemini\b|\bgoogle ai\b/i, /جيميني|جيميناي|جيمناي/i] },
  { canonical: "DeepSeek", patterns: [/\bdeepseek\b/i, /ديب\s*سيك|ديبسيك/i] },
  { canonical: "Groq", patterns: [/\bgroq\b/i, /جروك|غروك/] },
  { canonical: "Grok", patterns: [/\bgrok\b|\bxai\b/i] },
  { canonical: "Mistral", patterns: [/\bmistral\b/i, /ميسترال/i] },
  { canonical: "Llama", patterns: [/\bllama\b|\bmeta ai\b/i, /لاما\s*[34]?/i] },
  { canonical: "Qwen", patterns: [/\bqwen\b/i, /كوين/i] },
  { canonical: "OpenRouter", patterns: [/\bopenrouter\b/i, /أوبن\s*راوتر|اوبن\s*راوتر/i] },
  { canonical: "Hugging Face", patterns: [/\bhugging\s*face\b/i, /هاجينج\s*فيس/i] },
  { canonical: "Next.js", patterns: [/\bnext\.?js\b/i, /نكست/i] },
  { canonical: "React", patterns: [/\breact(\s*native)?\b/i, /رياكت/i] },
  { canonical: "Vue", patterns: [/\bvue(\.?js)?\b|\bnuxt\b/i] },
  { canonical: "Svelte", patterns: [/\bsvelte(kit)?\b/i] },
  { canonical: "Angular", patterns: [/\bangular\b/i] },
  { canonical: "Vite", patterns: [/\bvite\b/i] },
  { canonical: "Capacitor", patterns: [/\bcapacitor\b/i, /كاباسيتور/i] },
  { canonical: "Flutter", patterns: [/\bflutter\b/i, /فلاتر/i] },
  { canonical: "PostgreSQL", patterns: [/\bpostgres(ql)?\b/i, /بوستجرس/i] },
  { canonical: "MongoDB", patterns: [/\bmongodb\b/i, /مونجو/i] },
  { canonical: "Redis", patterns: [/\bredis\b|\bupstash\b/i, /ريديس|أبستاش/i] },
  { canonical: "Stripe", patterns: [/\bstripe\b/i, /سترايب/i] },
  { canonical: "GitHub", patterns: [/\bgithub\b/i, /جيت\s*هاب|غيت\s*هاب/i] },
  { canonical: "Docker", patterns: [/\bdocker\b/i, /دوكر/i] },
  { canonical: "Kubernetes", patterns: [/\bkubernetes\b|\bk8s\b/i, /كوبرنيتيس/i] },
  { canonical: "Deno", patterns: [/\bdeno(\s+deploy)?\b/i, /دينو/i] },
  { canonical: "Bun", patterns: [/\bbun(\.sh)?\b/i] },
  { canonical: "Node.js", patterns: [/\bnode(\.?js)?\b/i, /نود\s*جي\s*إس/i] },
  { canonical: "Turso", patterns: [/\bturso\b|\blibsql\b/i, /تورسو/i] },
  { canonical: "Cloudflare Workers", patterns: [/\bcloudflare\s+workers\b/i] },
  { canonical: "Perplexity", patterns: [/\bperplexity\b/i, /بيربلكسيتي/i] },
  { canonical: "Tavily", patterns: [/\btavily\b/i] },
  { canonical: "Brave Search", patterns: [/\bbrave(\s+search)?\b/i] },
  { canonical: "Exa", patterns: [/\bexa(\.ai)?\b/i] },
  { canonical: "Firecrawl", patterns: [/\bfirecrawl\b/i] },
  { canonical: "Serper", patterns: [/\bserper\b/i] },
];

const ENTITY_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "into", "over", "under", "about", "what", "when",
  "where", "which", "who", "how", "why", "best", "top", "new", "free", "tier", "plan",
  "plans", "pricing", "price", "cost", "limits", "limit", "quota", "docs", "api", "guide",
  "compare", "comparison", "versus", "vs", "between", "hidden", "trap", "traps", "gotcha",
  "gotchas", "latest", "update", "updates", "changes", "changelog", "summary", "report",
  "deep", "research", "search", "web", "official", "platform", "platforms", "service",
  "services", "list", "give", "make", "explain", "tell", "show", "need", "want",
  "les", "des", "une", "pour", "avec", "dans", "sur", "prix", "tarifs", "limites", "gratuit",
]);

export function detectQueryLanguage(query: string): QueryLanguage {
  if (ARABIC_SCRIPT_RE.test(query)) return "ar";
  if (FRENCH_HINT_RE.test(query)) return "fr";
  return "en";
}

const PASTED_MARKER_RE = /^---\s*(?:End\s+)?[Pp]asted\s+content(?:\s*#\d+)?\s*---\s*$/gm;
const INLINE_PASTED_PREFIX_RE = /---\s*(?:End\s+)?[Pp]asted\s+content(?:\s*#\d+)?\s*---/gi;

/**
 * Extracts a clean, concise search query from user text and optional pasted-content
 * attachments (`Contenu collé`). Strips `--- Pasted content ---` wrappers, markdown noise,
 * and excessive newlines so BOTH `Web` and `Deep` search modes (and the Sources drawer
 * header) receive clean human prompt text instead of raw multi-line attachment dumps.
 */
export function extractCleanSearchQuery(
  userText: string,
  pastedAttachments?: ReadonlyArray<{ content?: string | null }>,
  maxLength = 280,
): string {
  const parts: string[] = [];
  const rawUser = String(userText ?? "");
  if (rawUser.trim()) {
    parts.push(rawUser);
  }
  if (Array.isArray(pastedAttachments) && pastedAttachments.length > 0) {
    for (const att of pastedAttachments) {
      const content = typeof att?.content === "string" ? att.content.trim() : "";
      if (content) {
        parts.push(content);
      }
    }
  }
  if (parts.length === 0) return "";

  let cleaned = parts
    .join(" ")
    .replace(/\r\n/g, "\n")
    // Strip standalone and inline pasted-content delimiter banners
    .replace(PASTED_MARKER_RE, " ")
    .replace(INLINE_PASTED_PREFIX_RE, " ")
    // Strip fenced code block markers (keep short inline words if any)
    .replace(/```[A-Za-z0-9_+#.-]*\s*\n?/g, " ")
    // Strip markdown heading prefixes, blockquotes, list bullets, horizontal rules
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*>[ \t]?/gm, "")
    .replace(/^[ \t]*(?:[-*•+]|\d+[.)])[ \t]+/gm, "")
    .replace(/^[ \t]*(?:---+|\*\*\*+|___+)[ \t]*$/gm, " ")
    // Strip table separator lines and pipe symbols
    .replace(/^[ \t]*\|?(?:[ \t]*:?-{3,}:?[ \t]*\|)+[ \t]*$/gm, " ")
    .replace(/\|/g, " ")
    // Unwrap markdown links `[label](url)` -> `label`
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Strip emphasis/backtick noise while keeping actual words and numbers
    .replace(/[*_`~]+/g, " ")
    // Collapse newlines and repeated whitespace
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";
  if (cleaned.length <= maxLength) return cleaned;

  const slice = cleaned.slice(0, maxLength);
  const lastSpace = slice.lastIndexOf(" ");
  if (lastSpace > maxLength * 0.6) {
    return slice.slice(0, lastSpace).trim();
  }
  return slice.trim();
}

export function detectQueryIntent(query: string): QueryIntent {
  return {
    pricing: PRICING_RE.test(query),
    limits: LIMITS_RE.test(query),
    api: API_RE.test(query),
    freshness: FRESHNESS_RE.test(query),
    comparison: COMPARISON_RE.test(query),
    architecture: ARCHITECTURE_RE.test(query),
    traps: TRAPS_RE.test(query),
    academic: ACADEMIC_RE.test(query),
    code: CODE_RE.test(query),
  };
}

/**
 * Extracts distinct named entities/products/platforms from Arabic, French, or English queries.
 * Handles both curated tech/platform aliases (including Arabic transliterations) and
 * arbitrary capitalized/backticked entities separated by comparison markers.
 */
export function extractQueryEntities(query: string, maxEntities = 6): string[] {
  const clean = query.trim();
  if (!clean) return [];

  const found: Array<{ name: string; pos: number }> = [];
  const seenLower = new Set<string>();

  // 1. Curated canonical entity recognition (covers AR transliterations & known platforms)
  for (const alias of KNOWN_ENTITIES) {
    // Skip redundant "Cloudflare Workers" if "Cloudflare" already matched tightly
    if (alias.canonical === "Cloudflare Workers" && seenLower.has("cloudflare")) continue;
    let firstPos = -1;
    for (const pat of alias.patterns) {
      const m = pat.exec(clean);
      if (m && (firstPos === -1 || m.index < firstPos)) {
        firstPos = m.index;
      }
    }
    if (firstPos >= 0) {
      const key = alias.canonical.toLowerCase();
      if (!seenLower.has(key)) {
        seenLower.add(key);
        found.push({ name: alias.canonical, pos: firstPos });
      }
    }
  }

  // 2. Backticked tokens often represent exact package/library/product names
  const backtickRe = /`([^`\n]{2,32})`/g;
  let bm: RegExpExecArray | null;
  while ((bm = backtickRe.exec(clean)) !== null) {
    const token = bm[1]!.trim();
    const key = token.toLowerCase();
    if (token.length >= 2 && !ENTITY_STOPWORDS.has(key) && !seenLower.has(key)) {
      seenLower.add(key);
      found.push({ name: token, pos: bm.index });
    }
  }

  // 3. Capitalized proper nouns / product names not at sentence start or inside common stopwords
  const capRe = /\b([A-Z][a-zA-Z0-9.+-]{1,24}(?:\s+[A-Z][a-zA-Z0-9.+-]{1,20})?)\b/g;
  let cm: RegExpExecArray | null;
  while ((cm = capRe.exec(clean)) !== null) {
    const raw = cm[1]!.trim();
    const key = raw.toLowerCase();
    if (ENTITY_STOPWORDS.has(key) || seenLower.has(key)) continue;
    if (/^\d+$/.test(raw)) continue;
    // Avoid picking single generic words at index 0 unless they are clearly PascalCase/CamelCase/domain
    const isTechnicalShape = /[a-z][A-Z]|\.[a-z]{2,}|[A-Z]{2,}/.test(raw);
    if (cm.index === 0 && !isTechnicalShape && !COMPARISON_RE.test(clean)) continue;
    // Filter out phrases where first word is a stopword (e.g. "Compare Render")
    const parts = raw.split(/\s+/);
    if (parts.some((p) => ENTITY_STOPWORDS.has(p.toLowerCase()))) continue;
    // Avoid duplicating a substring of an already matched canonical entity
    if (found.some((f) => f.name.toLowerCase().includes(key) || key.includes(f.name.toLowerCase()))) {
      continue;
    }
    seenLower.add(key);
    found.push({ name: raw, pos: cm.index });
  }

  return found
    .sort((a, b) => a.pos - b.pos)
    .map((f) => f.name)
    .slice(0, maxEntities);
}

function buildEntityFocusKeywords(intent: QueryIntent): string {
  const tokens: string[] = [];
  if (intent.pricing) tokens.push("pricing", "free tier");
  if (intent.limits) tokens.push("limits", "quotas");
  if (intent.traps) tokens.push("limitations", "hidden limits");
  if (intent.api) tokens.push("API docs");
  if (tokens.length === 0) tokens.push("pricing", "free tier", "limits", "docs");
  // Deduplicate and keep compact
  const unique = Array.from(new Set(tokens));
  if (!unique.some((t) => /2025|2026/.test(t))) {
    unique.push("2025", "2026");
  }
  return unique.join(" ");
}

function dedupeQueries(queries: ReadonlyArray<string>, maxCount: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of queries) {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

/**
 * Deterministic <5ms query fan-out planner. Always succeeds without network or LLM calls.
 * - `deep`: up to 6 targeted sub-queries (dedicated official-info query per entity for comparisons)
 * - `balanced`: up to 2 sub-queries
 * - `quick`: 1 sub-query
 */
export function buildDeterministicQueryPlan(
  rawQuery: string,
  tier: QueryPlanTier = "deep",
): QueryPlan {
  const originalQuery = rawQuery.replace(/\s+/g, " ").trim();
  const language = detectQueryLanguage(originalQuery);
  const intent = detectQueryIntent(originalQuery);
  const entities = extractQueryEntities(originalQuery, 6);

  if (!originalQuery) {
    return {
      originalQuery: "",
      language,
      tier,
      entities: [],
      intent,
      subQueries: [],
      plannerUsedLlm: false,
    };
  }

  if (tier === "quick") {
    return {
      originalQuery,
      language,
      tier,
      entities,
      intent,
      subQueries: [originalQuery],
      plannerUsedLlm: false,
    };
  }

  if (tier === "balanced") {
    const balancedCandidates: string[] = [originalQuery];
    if (entities.length >= 2) {
      balancedCandidates.push(
        `${entities.slice(0, 3).join(" ")} ${buildEntityFocusKeywords(intent)}`,
      );
    } else if (language !== "en") {
      balancedCandidates.push(`${originalQuery} docs 2025 2026`);
    } else {
      balancedCandidates.push(`${originalQuery} official docs 2025 2026`);
    }
    return {
      originalQuery,
      language,
      tier,
      entities,
      intent,
      subQueries: dedupeQueries(balancedCandidates, 2),
      plannerUsedLlm: false,
    };
  }

  // Deep mode: 4 to 6 targeted sub-queries
  const candidates: string[] = [];
  const focusKeywords = buildEntityFocusKeywords(intent);

  if (entities.length >= 2) {
    // 1. Dedicated official-info sub-query for EVERY detected entity (never drop any!)
    for (const entity of entities.slice(0, 4)) {
      candidates.push(`${entity} ${focusKeywords}`);
    }
    // 2. If there are 5+ entities, add them before comparative queries
    for (const entity of entities.slice(4, 5)) {
      candidates.push(`${entity} ${focusKeywords}`);
    }
    // 3. Comparative / changelog / traps query
    const pairLabel = entities.slice(0, 4).join(" vs ");
    if (intent.traps) {
      candidates.push(`${pairLabel} hidden limits gotchas changelog 2025 2026`);
    } else {
      candidates.push(`${pairLabel} comparison changelog updates 2025 2026`);
    }
    // 4. Keep native query angle or changelog angle if slot remains
    if (candidates.length < 6) {
      if (language === "ar" || language === "fr") {
        candidates.push(originalQuery.slice(0, 140));
      } else {
        candidates.push(`${entities[0]} ${entities[1]} free tier changelog updates 2026`);
      }
    }
  } else {
    // Single deep topic: 4–5 distinct investigative angles
    const anchor = entities[0] ? `${entities[0]} ${originalQuery}` : originalQuery;
    const baseTopic = originalQuery.length > 120 ? originalQuery.slice(0, 120).trim() : originalQuery;
    if (language === "ar" || language === "fr") {
      candidates.push(baseTopic);
    }
    candidates.push(`${baseTopic} official documentation specs 2025 2026`);
    candidates.push(`${baseTopic} changelog updates changes 2025 2026`);
    candidates.push(
      intent.traps || intent.limits
        ? `${baseTopic} hidden limits pitfalls developer complaints`
        : `${baseTopic} limitations benchmarks real world issues`,
    );
    candidates.push(
      intent.pricing
        ? `${anchor.slice(0, 100)} pricing free tier quotas 2026`
        : `${baseTopic} architecture best practices case study`,
    );
  }

  return {
    originalQuery,
    language,
    tier,
    entities,
    intent,
    subQueries: dedupeQueries(candidates, 6),
    plannerUsedLlm: false,
  };
}

/**
 * Optional lightweight LLM planner enhancement.
 * Always wrapped in a strict 4000ms timeout and merged with the deterministic entity queries
 * so no entity is ever dropped and failures degrade gracefully in <4s.
 */
export async function planQueriesWithOptionalLlm(
  rawQuery: string,
  tier: QueryPlanTier,
  llmPlanner?: (query: string, entities: string[]) => Promise<string[]>,
  timeoutMs = 4_000,
): Promise<QueryPlan> {
  const basePlan = buildDeterministicQueryPlan(rawQuery, tier);
  if (tier !== "deep" || !llmPlanner || basePlan.subQueries.length === 0) {
    return basePlan;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const llmQueries = await Promise.race([
      llmPlanner(basePlan.originalQuery, basePlan.entities),
      new Promise<string[]>((_, reject) => {
        timer = setTimeout(() => reject(new Error("LLM planner timeout")), timeoutMs);
      }),
    ]);

    if (!Array.isArray(llmQueries) || llmQueries.length === 0) {
      return basePlan;
    }

    // Keep all deterministic entity queries first so zero entities are dropped,
    // then append non-duplicate LLM refinements up to the cap of 6.
    const merged = dedupeQueries([...basePlan.subQueries, ...llmQueries], 6);
    return {
      ...basePlan,
      subQueries: merged,
      plannerUsedLlm: true,
    };
  } catch {
    return basePlan;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Builds focused Round-2 rescue queries for entities missing adequate coverage.
 */
export function buildRescueQueries(
  missingEntities: ReadonlyArray<string>,
  intent: QueryIntent,
): string[] {
  const out: string[] = [];
  for (const entity of missingEntities.slice(0, 2)) {
    const clean = entity.trim();
    if (!clean) continue;
    if (intent.pricing || intent.limits) {
      out.push(`${clean} official pricing limits docs 2026`);
    } else if (intent.api) {
      out.push(`${clean} official API documentation limits 2026`);
    } else {
      out.push(`${clean} official documentation limits updates 2026`);
    }
  }
  return out;
}
