/**
 * Deterministic Wave-3 Evidence Audit (Pure TS, zero dependencies, zero extra LLM calls).
 *
 * Inspects the Wave-2 deep-read dossier to detect:
 *   1. Evidence Gaps: entities missing concrete numeric figures or 2025/2026 dates.
 *   2. Metric/Date Contradictions: conflicting prices, quotas/limits, or deprecation years
 *      reported across different sources / publication dates for the same entity.
 *   3. Surgical Verification Queries: 2–4 targeted follow-up queries to resolve gaps & conflicts.
 */

import { countNumericPricingEvidence, type DeepReadPageResult } from "./deepReader";
import type { QueryIntent } from "./queryPlanner";
import {
  matchEntitiesInCandidate,
  normalizeCanonicalUrl,
  type DiscoveryCandidate,
} from "./sourceDiscovery";

export type EvidenceGap = {
  entity: string;
  reason: "missing_coverage" | "missing_numbers" | "missing_fresh_date";
  missingTopic: string;
};

export type EvidenceConflict = {
  entity: string;
  metricType: "price" | "limit" | "deprecation_date";
  summary: string;
  sources: Array<{
    url: string;
    domain: string;
    date?: string;
    value: string;
    excerpt: string;
  }>;
};

export type EvidenceAuditResult = {
  gaps: EvidenceGap[];
  conflicts: EvidenceConflict[];
  verificationQueries: string[];
  missingEntities: string[];
};

const FRESH_DATE_RE = /\b(2025|2026|2027)\b/;
const DEPRECATION_RE = /\b(deprecat\w*|discontinu\w*|shut\s*down|sunset\w*|end[- ]of[- ]life|eol|removed|pricing\s+change|price\s+increase|rebrand\w*)\b/i;
const PRICE_VALUE_RE = /\$\s*(\d+(?:[.,]\d{1,4})?)(?:\s*(?:\/|per\s+)(?:1m|m|million|mo|month|gb|req|k|token))?/gi;
const LIMIT_VALUE_RE = /\b(\d+(?:[.,]\d+)?)\s*(rpm|rpd|tpm|gb|mb|tb|ms|mau)\b/gi;

function extractMetricMentions(
  text: string,
  re: RegExp,
  limit = 4,
): Array<{ raw: string; normalizedKey: string; excerpt: string }> {
  const out: Array<{ raw: string; normalizedKey: string; excerpt: string }> = [];
  const seen = new Set<string>();
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null && out.length < limit) {
    const raw = (m[0] ?? "").replace(/\s+/g, " ").trim();
    const num = (m[1] ?? "").replace(/,/g, "");
    if (!num || num === "0" || num === "0.0" || num === "0.00") continue;
    const unitHint = (m[2] ?? "").toLowerCase();
    const normalizedKey = unitHint ? `${num}:${unitHint}` : `${num}:${/mo|month/i.test(raw) ? "mo" : /1m|million|\/m\b/i.test(raw) ? "1m" : "usd"}`;
    if (seen.has(normalizedKey)) continue;
    seen.add(normalizedKey);
    const start = Math.max(0, m.index - 45);
    const end = Math.min(text.length, m.index + raw.length + 55);
    const excerpt = text.slice(start, end).replace(/\s+/g, " ").trim();
    out.push({ raw, normalizedKey, excerpt });
  }
  return out;
}

function getBestDate(page: DeepReadPageResult): string | undefined {
  return page.updatedDate || page.publishedDate;
}

function sameMetricBucket(a: string, b: string): boolean {
  const unitA = a.split(":")[1] ?? "";
  const unitB = b.split(":")[1] ?? "";
  return Boolean(unitA && unitB && unitA === unitB);
}

/**
 * Audits Wave-2 pages & candidates to uncover missing numbers, stale dates, and
 * cross-source contradictions, then builds 2–4 surgical Wave-3 verification queries.
 */
export function auditEvidenceDossier(
  entities: ReadonlyArray<string>,
  candidates: ReadonlyArray<DiscoveryCandidate>,
  pages: ReadonlyArray<DeepReadPageResult>,
  intent: Partial<QueryIntent>,
  options: { maxQueries?: number; originalQuery?: string } = {},
): EvidenceAuditResult {
  const maxQueries = Math.max(2, Math.min(4, options.maxQueries ?? 4));
  const gaps: EvidenceGap[] = [];
  const conflicts: EvidenceConflict[] = [];
  const missingEntitySet = new Set<string>();
  const readKeys = new Set(pages.map((p) => normalizeCanonicalUrl(p.url)));

  const targetEntities = entities.length > 0 ? entities : [];

  for (const entity of targetEntities) {
    const entityCandidates = candidates.filter(
      (c) => matchEntitiesInCandidate(c, [entity]).length > 0,
    );
    const entityPages = pages.filter(
      (p) =>
        matchEntitiesInCandidate(
          { title: p.title, url: p.url, domain: p.domain, snippet: p.evidenceText },
          [entity],
        ).length > 0,
    );
    const hasReadPage = entityCandidates.some((c) => readKeys.has(normalizeCanonicalUrl(c.url))) || entityPages.length > 0;

    if (entityCandidates.length < 2 || !hasReadPage) {
      gaps.push({
        entity,
        reason: "missing_coverage",
        missingTopic: intent.pricing ? "official pricing" : "official docs",
      });
      missingEntitySet.add(entity);
    }

    const combinedFigures = entityPages.reduce(
      (sum, p) => sum + countNumericPricingEvidence(p.evidenceText),
      0,
    );
    if ((intent.pricing || intent.limits) && combinedFigures < 2) {
      gaps.push({
        entity,
        reason: "missing_numbers",
        missingTopic: intent.pricing ? "pricing table 2026" : "rate limits quota",
      });
      missingEntitySet.add(entity);
    }

    const hasFreshDate = entityPages.some((p) => {
      const d = getBestDate(p) ?? "";
      return FRESH_DATE_RE.test(d) || FRESH_DATE_RE.test(p.evidenceText);
    });
    if (!hasFreshDate && (intent.freshness || intent.pricing || intent.limits)) {
      gaps.push({
        entity,
        reason: "missing_fresh_date",
        missingTopic: intent.pricing ? "pricing change 2025 2026" : "changelog 2026",
      });
      missingEntitySet.add(entity);
    }

    // Contradiction detection across >= 2 distinct pages for the same entity
    if (entityPages.length >= 2) {
      // 1) Price conflicts (same bucket, distinct non-zero values)
      const priceClaims: Array<{
        page: DeepReadPageResult;
        raw: string;
        normalizedKey: string;
        excerpt: string;
      }> = [];
      for (const p of entityPages) {
        for (const m of extractMetricMentions(p.evidenceText, PRICE_VALUE_RE, 3)) {
          priceClaims.push({ page: p, ...m });
        }
      }
      const priceByDomain = new Map<string, (typeof priceClaims)[number]>();
      for (const claim of priceClaims) {
        if (!priceByDomain.has(claim.page.domain)) {
          priceByDomain.set(claim.page.domain, claim);
        }
      }
      const distinctPriceEntries = Array.from(priceByDomain.values());
      outerPrice: for (let i = 0; i < distinctPriceEntries.length; i += 1) {
        for (let j = i + 1; j < distinctPriceEntries.length; j += 1) {
          const a = distinctPriceEntries[i]!;
          const b = distinctPriceEntries[j]!;
          if (sameMetricBucket(a.normalizedKey, b.normalizedKey)) {
            const numA = Number.parseFloat(a.normalizedKey.split(":")[0] ?? "");
            const numB = Number.parseFloat(b.normalizedKey.split(":")[0] ?? "");
            if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
              const ratio = Math.max(numA, numB) / Math.max(0.0001, Math.min(numA, numB));
              // Only flag meaningful discrepancies (>= 15% difference)
              if (ratio >= 1.15) {
                const dateA = getBestDate(a.page);
                const dateB = getBestDate(b.page);
                conflicts.push({
                  entity,
                  metricType: "price",
                  summary: `${entity}: conflicting pricing reported (${a.raw} on ${a.page.domain}${dateA ? ` [${dateA}]` : ""} vs ${b.raw} on ${b.page.domain}${dateB ? ` [${dateB}]` : ""})`,
                  sources: [
                    {
                      url: a.page.url,
                      domain: a.page.domain,
                      ...(dateA ? { date: dateA } : {}),
                      value: a.raw,
                      excerpt: a.excerpt,
                    },
                    {
                      url: b.page.url,
                      domain: b.page.domain,
                      ...(dateB ? { date: dateB } : {}),
                      value: b.raw,
                      excerpt: b.excerpt,
                    },
                  ],
                });
                break outerPrice;
              }
            }
          }
        }
      }

      // 2) Limit / quota conflicts (same unit, different value)
      const limitClaims: Array<{
        page: DeepReadPageResult;
        raw: string;
        normalizedKey: string;
        excerpt: string;
      }> = [];
      for (const p of entityPages) {
        for (const m of extractMetricMentions(p.evidenceText, LIMIT_VALUE_RE, 3)) {
          limitClaims.push({ page: p, ...m });
        }
      }
      outerLimit: for (let i = 0; i < limitClaims.length; i += 1) {
        for (let j = i + 1; j < limitClaims.length; j += 1) {
          const a = limitClaims[i]!;
          const b = limitClaims[j]!;
          if (a.page.domain === b.page.domain) continue;
          if (sameMetricBucket(a.normalizedKey, b.normalizedKey)) {
            const numA = Number.parseFloat(a.normalizedKey.split(":")[0] ?? "");
            const numB = Number.parseFloat(b.normalizedKey.split(":")[0] ?? "");
            if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
              const ratio = Math.max(numA, numB) / Math.max(0.0001, Math.min(numA, numB));
              if (ratio >= 1.25) {
                const dateA = getBestDate(a.page);
                const dateB = getBestDate(b.page);
                conflicts.push({
                  entity,
                  metricType: "limit",
                  summary: `${entity}: conflicting limit reported (${a.raw} on ${a.page.domain}${dateA ? ` [${dateA}]` : ""} vs ${b.raw} on ${b.page.domain}${dateB ? ` [${dateB}]` : ""})`,
                  sources: [
                    {
                      url: a.page.url,
                      domain: a.page.domain,
                      ...(dateA ? { date: dateA } : {}),
                      value: a.raw,
                      excerpt: a.excerpt,
                    },
                    {
                      url: b.page.url,
                      domain: b.page.domain,
                      ...(dateB ? { date: dateB } : {}),
                      value: b.raw,
                      excerpt: b.excerpt,
                    },
                  ],
                });
                break outerLimit;
              }
            }
          }
        }
      }

      // 3) Conflicting deprecation / pricing-change years (e.g., 2025 vs 2026)
      const depPages = entityPages
        .filter((p) => DEPRECATION_RE.test(p.evidenceText))
        .map((p) => {
          const yearMatch = /\b(2024|2025|2026|2027)\b/.exec(getBestDate(p) || p.evidenceText);
          return yearMatch?.[1] ? { page: p, year: yearMatch[1] } : null;
        })
        .filter((x): x is { page: DeepReadPageResult; year: string } => x !== null);

      const distinctDepYears = new Set(depPages.map((d) => d.year));
      if (distinctDepYears.size >= 2) {
        const first = depPages[0]!;
        const second = depPages.find((d) => d.year !== first.year)!;
        conflicts.push({
          entity,
          metricType: "deprecation_date",
          summary: `${entity}: differing change/deprecation dates across sources (${first.year} on ${first.page.domain} vs ${second.year} on ${second.page.domain})`,
          sources: [
            {
              url: first.page.url,
              domain: first.page.domain,
              date: getBestDate(first.page) ?? first.year,
              value: first.year,
              excerpt: first.page.evidenceText.slice(0, 140),
            },
            {
              url: second.page.url,
              domain: second.page.domain,
              date: getBestDate(second.page) ?? second.year,
              value: second.year,
              excerpt: second.page.evidenceText.slice(0, 140),
            },
          ],
        });
      }
    }
  }

  // Build 2 to 4 surgical follow-up verification queries
  const queries: string[] = [];
  const seenQ = new Set<string>();
  const pushQ = (q: string) => {
    const clean = q.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seenQ.has(key) || queries.length >= maxQueries) return;
    seenQ.add(key);
    queries.push(clean);
  };

  // Prioritize conflicts first — verify newest official vendor truth!
  for (const conflict of conflicts) {
    if (conflict.metricType === "price") {
      pushQ(`${conflict.entity} official pricing 2026`);
    } else if (conflict.metricType === "limit") {
      pushQ(`${conflict.entity} official rate limits quotas 2026`);
    } else {
      pushQ(`${conflict.entity} pricing change changelog 2025 2026`);
    }
  }

  // Then target gaps (missing numbers / coverage / fresh dates)
  for (const gap of gaps) {
    if (gap.reason === "missing_numbers") {
      pushQ(`${gap.entity} official pricing 2026`);
    } else if (gap.reason === "missing_fresh_date") {
      pushQ(`${gap.entity} pricing change 2025 2026`);
    } else {
      pushQ(`${gap.entity} ${gap.missingTopic} docs`);
    }
  }

  // If no explicit entity gaps/conflicts were found yet and topic is broad, run 2 sharpening queries
  if (queries.length < 2 && options.originalQuery) {
    const base = options.originalQuery.slice(0, 80).trim();
    if (targetEntities.length > 0) {
      pushQ(`${targetEntities[0]} official changelog updates 2026`);
      if (targetEntities[1]) {
        pushQ(`${targetEntities[1]} pricing change 2025 2026`);
      } else {
        pushQ(`${base} limitations benchmarks 2026`);
      }
    } else {
      pushQ(`${base} latest updates 2026`);
      pushQ(`${base} official specs verification 2026`);
    }
  }

  return {
    gaps,
    conflicts,
    verificationQueries: queries.slice(0, maxQueries),
    missingEntities: Array.from(missingEntitySet),
  };
}
