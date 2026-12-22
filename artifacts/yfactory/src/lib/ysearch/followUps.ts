/**
 * Zero-leakage streaming & final parser for YSearch follow-up question markers.
 *
 * Format appended by the model in Web & Deep modes:
 *   <!--YSEARCH_FOLLOWUPS
 *   ["Question 1?", "Question 2?", "Question 3?"]
 *   YSEARCH_FOLLOWUPS-->
 *
 * Strips both completed blocks AND any partial trailing marker prefix during
 * live token streaming so raw delimiter text never flashes in the chat bubble.
 */

const FOLLOWUP_OPEN_MARKER = "<!--YSEARCH_FOLLOWUPS";
const FOLLOWUP_BLOCK_RE = /<!--\s*YSEARCH_FOLLOWUPS\s*([\s\S]*?)\s*YSEARCH_FOLLOWUPS\s*-->/gi;
const FOLLOWUP_OPEN_RE = /<!--\s*YSEARCH_FOLLOWUPS\b/i;

/**
 * Finds the start index of a trailing partial prefix of `<!--YSEARCH_FOLLOWUPS`
 * (e.g., `<!--`, `<!--Y`, `<!--YS`, `<!--YSEARCH`) so streaming hides it cleanly
 * without hiding unrelated text.
 */
function findPartialOpeningMarkerIndex(text: string): number {
  const maxCheck = Math.min(text.length, FOLLOWUP_OPEN_MARKER.length + 4);
  const tailStart = text.length - maxCheck;
  const tail = text.slice(tailStart);

  // First check exact `<!--` followed by whitespace and prefix of `YSEARCH_FOLLOWUPS`
  const commentStart = tail.lastIndexOf("<!--");
  if (commentStart < 0) return -1;

  const afterOpen = tail.slice(commentStart + 4).replace(/^\s+/, "");
  if (afterOpen.length === 0) {
    return tailStart + commentStart;
  }
  const targetWord = "YSEARCH_FOLLOWUPS";
  const upperAfter = afterOpen.toUpperCase();
  if (targetWord.startsWith(upperAfter) || upperAfter.startsWith(targetWord)) {
    return tailStart + commentStart;
  }
  return -1;
}

/**
 * Strips completed and in-flight partial `<!--YSEARCH_FOLLOWUPS...` blocks
 * during live streaming.
 */
export function stripFollowUpMarkerStreaming(raw: string): string {
  if (!raw) return "";
  let out = raw.replace(FOLLOWUP_BLOCK_RE, "");

  const openIdx = out.search(FOLLOWUP_OPEN_RE);
  if (openIdx >= 0) {
    out = out.slice(0, openIdx);
  } else {
    const partialIdx = findPartialOpeningMarkerIndex(out);
    if (partialIdx >= 0) {
      out = out.slice(0, partialIdx);
    }
  }

  return out.replace(/\s+$/, "");
}

function parseFollowUpPayload(payload: string): string[] {
  const clean = payload
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  if (!clean) return [];

  try {
    const parsed: unknown = JSON.parse(clean);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => (typeof item === "string" ? item.replace(/\s+/g, " ").trim() : ""))
        .filter((q) => q.length >= 6 && q.length <= 220)
        .slice(0, 3);
    }
  } catch {
    // Fallback: extract quoted lines if model emitted minor formatting noise
    const matches = clean.match(/"([^"\n]{6,220})"/g);
    if (matches && matches.length > 0) {
      return matches
        .map((m) => m.slice(1, -1).replace(/\s+/g, " ").trim())
        .filter((q) => q.length >= 6)
        .slice(0, 3);
    }
  }

  return [];
}

/**
 * Extracts up to 3 follow-up questions from a completed assistant response and
 * returns the clean visible Markdown without any marker residue.
 */
export function extractFollowUpsAndCleanText(raw: string): {
  cleanText: string;
  followUps: string[];
} {
  if (!raw) return { cleanText: "", followUps: [] };

  let followUps: string[] = [];
  FOLLOWUP_BLOCK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FOLLOWUP_BLOCK_RE.exec(raw)) !== null) {
    const parsed = parseFollowUpPayload(match[1] ?? "");
    if (parsed.length > 0) {
      followUps = parsed;
    }
  }

  // Handle rare case where model opened the marker and hit max_tokens before closing
  if (followUps.length === 0) {
    const openMatch = FOLLOWUP_OPEN_RE.exec(raw);
    if (openMatch) {
      const remainder = raw.slice(openMatch.index + openMatch[0].length);
      followUps = parseFollowUpPayload(remainder);
    }
  }

  const cleanText = stripFollowUpMarkerStreaming(raw).trim();
  const deduped = Array.from(new Set(followUps)).slice(0, 3);

  return { cleanText, followUps: deduped };
}
