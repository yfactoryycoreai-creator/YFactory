/**
 * Lightweight Arabic & Latin text normalizer for offline Orama full-text search.
 *
 * Strips Arabic diacritics (tashkeel) and tatweel, folds common alef variants,
 * teh marbuta, and alef maksura, and lowercases Latin text so Arabic and English
 * queries match reliably with zero external tokenizer dependencies.
 */

const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ARABIC_TATWEEL_RE = /\u0640/g;
const ALEF_VARIANTS_RE = /[أإآٱ]/g;
const TEH_MARBUTA_RE = /ة/g;
const ALEF_MAKSURA_RE = /ى/g;
const MULTI_SPACE_RE = /\s+/g;

export function normalizeSearchText(input: string): string {
  if (!input) return "";
  return input
    .toLowerCase()
    .replace(ARABIC_DIACRITICS_RE, "")
    .replace(ARABIC_TATWEEL_RE, "")
    .replace(ALEF_VARIANTS_RE, "ا")
    .replace(TEH_MARBUTA_RE, "ه")
    .replace(ALEF_MAKSURA_RE, "ي")
    .replace(MULTI_SPACE_RE, " ")
    .trim();
}
