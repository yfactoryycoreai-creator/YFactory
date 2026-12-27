/**
 * Provider-agnostic Claude-style Thinking & Activity Timeline Normalizer for React YFactory.
 *
 * Normalizes EVERY provider stream into:
 * - `ThinkingDelta`
 * - `ToolStart`
 * - `ToolEnd`
 * - `AnswerDelta`
 *
 * Includes a split-chunk-safe `<think>...</think>` parser for DeepSeek/Qwen/Custom models,
 * consecutive & prefix deduplication for thinking lines, and Strict Truth Row hiding
 * (0 steps => hide Summary trigger completely; never invent fake steps).
 */

export type TimelineStepKind =
  | "thinking"
  | "search"
  | "file"
  | "video"
  | "book"
  | "notes"
  | "image"
  | "tool";

export type TimelineStepStatus = "running" | "done" | "error";

export type TimelineStep = {
  id: string;
  kind: TimelineStepKind;
  title: string;
  status: TimelineStepStatus;
  inputSummary?: string;
  outputSummary?: string;
  toolName?: string;
  timestamp: number;
};

export type NormalizedStreamEvent =
  | { type: "ThinkingDelta"; text: string }
  | {
      type: "ToolStart";
      id: string;
      toolName: string;
      title: string;
      category?: TimelineStepKind | string;
      inputSummary?: string;
    }
  | {
      type: "ToolEnd";
      id: string;
      toolName: string;
      title?: string;
      category?: TimelineStepKind | string;
      outputSummary?: string;
      isError?: boolean;
    }
  | { type: "AnswerDelta"; text: string };

const OPEN_TAG = "<think>";
const CLOSE_TAG = "</think>";

function partialSuffixMatchLength(haystackLower: string, needleLower: string): number {
  const maxCheck = Math.min(haystackLower.length, needleLower.length - 1);
  for (let len = maxCheck; len >= 1; len -= 1) {
    if (haystackLower.endsWith(needleLower.slice(0, len))) {
      return len;
    }
  }
  return 0;
}

/**
 * Split-chunk-safe incremental parser for `<think>...</think>` blocks.
 * Handles tags split arbitrarily across SSE chunks without ever leaking partial tags
 * into visible output.
 */
export class ThinkTagStreamParser {
  private insideThink = false;
  private pending = "";

  push(chunk: string): NormalizedStreamEvent[] {
    if (!chunk) return [];
    this.pending += chunk;
    const events: NormalizedStreamEvent[] = [];

    while (this.pending.length > 0) {
      const lower = this.pending.toLowerCase();
      if (!this.insideThink) {
        const openIdx = lower.indexOf(OPEN_TAG);
        if (openIdx >= 0) {
          if (openIdx > 0) {
            events.push({ type: "AnswerDelta", text: this.pending.slice(0, openIdx) });
          }
          this.pending = this.pending.slice(openIdx + OPEN_TAG.length);
          this.insideThink = true;
          continue;
        }
        const holdLen = partialSuffixMatchLength(lower, OPEN_TAG);
        const emitLen = this.pending.length - holdLen;
        if (emitLen > 0) {
          events.push({ type: "AnswerDelta", text: this.pending.slice(0, emitLen) });
          this.pending = this.pending.slice(emitLen);
        }
        break;
      } else {
        const closeIdx = lower.indexOf(CLOSE_TAG);
        if (closeIdx >= 0) {
          if (closeIdx > 0) {
            events.push({ type: "ThinkingDelta", text: this.pending.slice(0, closeIdx) });
          }
          this.pending = this.pending.slice(closeIdx + CLOSE_TAG.length);
          this.insideThink = false;
          continue;
        }
        const holdLen = partialSuffixMatchLength(lower, CLOSE_TAG);
        const emitLen = this.pending.length - holdLen;
        if (emitLen > 0) {
          events.push({ type: "ThinkingDelta", text: this.pending.slice(0, emitLen) });
          this.pending = this.pending.slice(emitLen);
        }
        break;
      }
    }

    return events;
  }

  flush(): NormalizedStreamEvent[] {
    if (!this.pending) return [];
    const leftover = this.pending;
    this.pending = "";
    return [
      this.insideThink
        ? { type: "ThinkingDelta", text: leftover }
        : { type: "AnswerDelta", text: leftover },
    ];
  }
}

export function normalizeTimelineCategory(
  category?: string,
  toolName?: string,
): TimelineStepKind {
  const cat = (category ?? "").trim().toLowerCase();
  if (
    cat === "thinking" ||
    cat === "search" ||
    cat === "file" ||
    cat === "video" ||
    cat === "book" ||
    cat === "notes" ||
    cat === "image" ||
    cat === "tool"
  ) {
    return cat;
  }
  const tool = (toolName ?? "").trim().toLowerCase();
  if (tool.includes("search") || tool.includes("ysearch") || tool.includes("web")) return "search";
  if (tool.includes("motion") || tool.includes("video") || tool.includes("higgsfield")) return "video";
  if (tool.includes("story") || tool.includes("stories") || tool.includes("book")) return "book";
  if (tool.includes("note") || tool.includes("task")) return "notes";
  if (tool.includes("image")) return "image";
  if (tool.includes("file") || tool.includes("export") || tool.includes("yapp") || tool.includes("miniapp")) {
    return "file";
  }
  return "tool";
}

function cleanThinkingSentence(raw: string): string {
  return raw
    .replace(/^[\-*•#>\s]+/, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeForDedup(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s.,!?:;…"'«»]+/g, " ")
    .trim();
}

function isDuplicateOrPrefix(a: string, b: string): boolean {
  const na = normalizeForDedup(a);
  const nb = normalizeForDedup(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const shorter = na.length <= nb.length ? na : nb;
  const longer = na.length <= nb.length ? nb : na;
  return shorter.length >= 8 && longer.startsWith(shorter);
}

/** Strict Truth Rule: return false when 0 real reasoning/tool steps occurred. */
export function shouldShowSummaryRow(steps: ReadonlyArray<TimelineStep> | undefined | null): boolean {
  return Array.isArray(steps) && steps.length > 0;
}

export function deduplicateTimelineSteps(raw: ReadonlyArray<TimelineStep>): TimelineStep[] {
  if (!raw.length) return [];
  const out: TimelineStep[] = [];
  for (const step of raw) {
    const cleanTitle = step.title.trim();
    if (!cleanTitle) continue;
    const normalized: TimelineStep = { ...step, title: cleanTitle };
    const prev = out[out.length - 1];
    if (prev && prev.kind === "thinking" && normalized.kind === "thinking") {
      if (isDuplicateOrPrefix(prev.title, normalized.title)) {
        if (normalizeForDedup(normalized.title).length >= normalizeForDedup(prev.title).length) {
          out[out.length - 1] = normalized;
        }
        continue;
      }
    }
    if (
      normalized.kind === "thinking" &&
      out.some((s) => s.kind === "thinking" && normalizeForDedup(s.title) === normalizeForDedup(normalized.title))
    ) {
      continue;
    }
    out.push(normalized);
  }
  return out;
}

export function serializeTimelineSteps(steps: ReadonlyArray<TimelineStep>): string | undefined {
  const clean = deduplicateTimelineSteps(steps);
  if (clean.length === 0) return undefined;
  return JSON.stringify(clean);
}

export function deserializeTimelineSteps(rawJson: string | undefined | null): TimelineStep[] {
  if (!rawJson || !rawJson.trim()) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    const valid: TimelineStep[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const title = typeof o.title === "string" ? o.title.trim() : "";
      if (!title) continue;
      valid.push({
        id: typeof o.id === "string" && o.id ? o.id : `step_${valid.length + 1}`,
        kind: normalizeTimelineCategory(
          typeof o.kind === "string" ? o.kind : undefined,
          typeof o.toolName === "string" ? o.toolName : undefined,
        ),
        title,
        status: o.status === "running" || o.status === "error" ? o.status : "done",
        ...(typeof o.inputSummary === "string" && o.inputSummary.trim()
          ? { inputSummary: o.inputSummary.trim() }
          : {}),
        ...(typeof o.outputSummary === "string" && o.outputSummary.trim()
          ? { outputSummary: o.outputSummary.trim() }
          : {}),
        ...(typeof o.toolName === "string" && o.toolName.trim() ? { toolName: o.toolName.trim() } : {}),
        timestamp: typeof o.timestamp === "number" ? o.timestamp : Date.now(),
      });
    }
    return deduplicateTimelineSteps(valid);
  } catch {
    return [];
  }
}

export class TimelineAccumulator {
  private steps: TimelineStep[] = [];
  private thinkingBuffer = "";
  private activeThinkingId: string | null = null;
  private seq = 0;

  ingest(event: NormalizedStreamEvent): void {
    switch (event.type) {
      case "ThinkingDelta":
        this.ingestThinking(event.text);
        break;
      case "ToolStart": {
        this.finalizeActiveThinking();
        const next: TimelineStep = {
          id: event.id,
          kind: normalizeTimelineCategory(event.category, event.toolName),
          title: event.title.trim() || event.toolName,
          status: "running",
          ...(event.inputSummary?.trim()
            ? { inputSummary: event.inputSummary.trim().slice(0, 1800) }
            : {}),
          toolName: event.toolName,
          timestamp: Date.now(),
        };
        const idx = this.steps.findIndex((s) => s.id === event.id);
        if (idx >= 0) this.steps[idx] = next;
        else this.steps.push(next);
        break;
      }
      case "ToolEnd": {
        const status: TimelineStepStatus = event.isError ? "error" : "done";
        const idx = this.steps.findIndex((s) => s.id === event.id);
        if (idx >= 0) {
          const prev = this.steps[idx]!;
          this.steps[idx] = {
            ...prev,
            title: event.title?.trim() || prev.title,
            status,
            ...(event.outputSummary?.trim()
              ? { outputSummary: event.outputSummary.trim().slice(0, 2400) }
              : {}),
          };
        } else {
          this.steps.push({
            id: event.id,
            kind: normalizeTimelineCategory(event.category, event.toolName),
            title: event.title?.trim() || event.toolName,
            status,
            ...(event.outputSummary?.trim()
              ? { outputSummary: event.outputSummary.trim().slice(0, 2400) }
              : {}),
            toolName: event.toolName,
            timestamp: Date.now(),
          });
        }
        break;
      }
      case "AnswerDelta":
        if (event.text.trim()) {
          this.finalizeActiveThinking();
        }
        break;
    }
  }

  private ingestThinking(delta: string): void {
    if (!delta) return;
    this.thinkingBuffer += delta;
    this.extractCompletedSentences(false);
  }

  private finalizeActiveThinking(): void {
    this.extractCompletedSentences(true);
    this.activeThinkingId = null;
  }

  finalizeAll(): TimelineStep[] {
    this.finalizeActiveThinking();
    this.steps = this.steps.map((s) => (s.status === "running" ? { ...s, status: "done" } : s));
    return this.snapshot();
  }

  snapshot(): TimelineStep[] {
    return deduplicateTimelineSteps(this.steps);
  }

  hasRealActivity(): boolean {
    return this.steps.length > 0;
  }

  private extractCompletedSentences(flushAll: boolean): void {
    if (!this.thinkingBuffer) return;
    const raw = this.thinkingBuffer;
    const parts: string[] = [];
    let cur = "";
    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw[i]!;
      cur += ch;
      const isBreak =
        ch === "\n" ||
        ((ch === "." || ch === "!" || ch === "?" || ch === "؟" || ch === "。") &&
          (i + 1 >= raw.length || /\s/.test(raw[i + 1]!)));
      if (isBreak) {
        const cleaned = cleanThinkingSentence(cur);
        if (cleaned) parts.push(cleaned);
        cur = "";
      }
    }

    if (flushAll) {
      const tail = cleanThinkingSentence(cur);
      if (tail) parts.push(tail);
      this.thinkingBuffer = "";
      for (const s of parts) this.addOrMergeThinking(s, true);
    } else {
      this.thinkingBuffer = cur;
      for (const s of parts) this.addOrMergeThinking(s, true);
      const liveTail = cleanThinkingSentence(cur);
      if (liveTail.length >= 12) {
        this.addOrMergeThinking(liveTail, false);
      }
    }
  }

  private addOrMergeThinking(sentence: string, isFinal: boolean): void {
    const clean = sentence.slice(0, 220).trim();
    if (clean.length < 3) return;
    const normNew = normalizeForDedup(clean);

    if (this.activeThinkingId) {
      const liveIdx = this.steps.findIndex((s) => s.id === this.activeThinkingId);
      if (liveIdx >= 0) {
        const prevBefore = liveIdx > 0 ? this.steps[liveIdx - 1] : null;
        if (prevBefore && prevBefore.kind === "thinking" && isDuplicateOrPrefix(prevBefore.title, clean)) {
          if (normNew.length > normalizeForDedup(prevBefore.title).length) {
            this.steps[liveIdx - 1] = {
              ...prevBefore,
              title: clean,
              status: isFinal ? "done" : "running",
            };
          }
          this.steps.splice(liveIdx, 1);
          if (isFinal) this.activeThinkingId = null;
          return;
        }
        this.steps[liveIdx] = {
          ...this.steps[liveIdx]!,
          title: clean,
          status: isFinal ? "done" : "running",
        };
        if (isFinal) this.activeThinkingId = null;
        return;
      }
    }

    const last = this.steps[this.steps.length - 1];
    if (last && last.kind === "thinking" && isDuplicateOrPrefix(last.title, clean)) {
      if (normNew.length > normalizeForDedup(last.title).length) {
        this.steps[this.steps.length - 1] = {
          ...last,
          title: clean,
          status: isFinal ? "done" : "running",
        };
      } else if (isFinal && last.status === "running") {
        this.steps[this.steps.length - 1] = { ...last, status: "done" };
      }
      return;
    }

    if (this.steps.some((s) => s.kind === "thinking" && normalizeForDedup(s.title) === normNew)) {
      return;
    }

    const id = `think_${++this.seq}`;
    this.steps.push({
      id,
      kind: "thinking",
      title: clean,
      status: isFinal ? "done" : "running",
      timestamp: Date.now(),
    });
    if (!isFinal) {
      this.activeThinkingId = id;
    }
  }
}
