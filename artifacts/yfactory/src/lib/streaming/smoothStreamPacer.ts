/**
 * SmoothStreamPacer
 *
 * Decouples uneven network SSE chunk arrivals (or single-shot non-streaming
 * responses) from visual React rendering using a requestAnimationFrame queue.
 *
 * Key guarantees:
 * - Always releases text on whole-word / grapheme-safe boundaries so Arabic
 *   cursive ligatures, diacritics, and multi-codepoint emojis are never split.
 * - Adapts reveal speed smoothly to backlog size: calm and rhythmic during
 *   normal streaming, accelerating smoothly when backlog grows so rendering
 *   never falls far behind the network.
 * - `stop()` freezes `displayedText` immediately without losing already-
 *   rendered text or dumping unrendered buffered tokens.
 */

export type PacerFrameScheduler = {
  requestFrame: (cb: (timestamp: number) => void) => number;
  cancelFrame: (id: number) => void;
  now: () => number;
};

export type SmoothStreamPacerOptions = {
  onUpdate: (displayedText: string) => void;
  /** Optional custom frame scheduler (useful for deterministic unit tests). */
  scheduler?: PacerFrameScheduler;
  /** If true (e.g. prefers-reduced-motion), release chunks faster without artificial lag. */
  reducedMotion?: boolean;
};

const defaultScheduler: PacerFrameScheduler = {
  requestFrame: (cb) => {
    if (typeof requestAnimationFrame === "function") {
      return requestAnimationFrame(cb);
    }
    return setTimeout(() => cb(Date.now()), 16) as unknown as number;
  },
  cancelFrame: (id) => {
    if (typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(id);
    } else {
      clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
    }
  },
  now: () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
};

let cachedGraphemeSegmenter: Intl.Segmenter | null | undefined;

function getGraphemeSegmenter(): Intl.Segmenter | null {
  if (cachedGraphemeSegmenter !== undefined) return cachedGraphemeSegmenter;
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    try {
      cachedGraphemeSegmenter = new Intl.Segmenter(undefined, {
        granularity: "grapheme",
      });
      return cachedGraphemeSegmenter;
    } catch {
      cachedGraphemeSegmenter = null;
      return null;
    }
  }
  cachedGraphemeSegmenter = null;
  return null;
}

/**
 * Splits a very long unbroken token (such as a long URL or minified code line)
 * on safe punctuation or grapheme boundaries so it never splits a surrogate
 * pair, combining mark, or ZWJ emoji sequence.
 */
function sliceLongTokenSafely(token: string, maxGraphemes = 32): string[] {
  const segmenter = getGraphemeSegmenter();
  if (segmenter) {
    const graphemes: string[] = [];
    for (const seg of segmenter.segment(token)) {
      graphemes.push(seg.segment);
    }
    if (graphemes.length <= maxGraphemes) return [token];
    const parts: string[] = [];
    for (let i = 0; i < graphemes.length; i += maxGraphemes) {
      parts.push(graphemes.slice(i, i + maxGraphemes).join(""));
    }
    return parts;
  }
  // Fallback: Array.from respects UTF-16 surrogate pairs.
  const chars = Array.from(token);
  if (chars.length <= maxGraphemes) return [token];
  const parts: string[] = [];
  for (let i = 0; i < chars.length; i += maxGraphemes) {
    parts.push(chars.slice(i, i + maxGraphemes).join(""));
  }
  return parts;
}

/**
 * Tokenizes text into whole-word segments (each word + its following horizontal
 * whitespace, or standalone newlines). Arabic words with diacritics/harakat
 * stay completely intact as single indivisible tokens so cursive joining never
 * breaks.
 */
export function tokenizeSafeWordUnits(text: string): string[] {
  if (!text) return [];
  const units: string[] = [];
  // Matches either:
  // 1) A newline run (\r?\n+)
  // 2) Non-whitespace word run + optional trailing horizontal spaces/tabs
  // 3) Leading horizontal spaces/tabs
  const regex = /(\r?\n+|[^\s]+[^\S\r\n]*|[^\S\r\n]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const token = match[0];
    if (!token) continue;
    // Only sub-slice exceptionally long unbroken non-Arabic-like tokens (e.g. URLs/base64)
    if (token.length > 48 && !/\s/.test(token)) {
      const subParts = sliceLongTokenSafely(token, 32);
      for (const part of subParts) units.push(part);
    } else {
      units.push(token);
    }
  }
  return units;
}

/**
 * Computes the end offsets (in UTF-16 code units) of each safe word unit inside
 * `text` starting from `startOffset`.
 */
function computeUnitEndOffsets(text: string, startOffset: number): number[] {
  if (startOffset >= text.length) return [];
  const slice = text.slice(startOffset);
  const units = tokenizeSafeWordUnits(slice);
  const offsets: number[] = [];
  let cursor = startOffset;
  for (const unit of units) {
    cursor += unit.length;
    offsets.push(cursor);
  }
  return offsets;
}

export class SmoothStreamPacer {
  private rawBuffer = "";
  private displayedIndex = 0;
  private displayedText = "";
  private streamComplete = false;
  private stopped = false;
  private frameId: number | null = null;
  private lastEmitTs = 0;
  private drainResolvers: Array<(text: string) => void> = [];

  private readonly onUpdate: (displayedText: string) => void;
  private readonly scheduler: PacerFrameScheduler;
  private readonly reducedMotion: boolean;

  constructor(options: SmoothStreamPacerOptions) {
    this.onUpdate = options.onUpdate;
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.reducedMotion = Boolean(options.reducedMotion);
  }

  /** Appends an incremental network delta to the raw buffer. */
  push(delta: string): void {
    if (this.stopped || !delta) return;
    this.rawBuffer += delta;
    this.scheduleTick();
  }

  /**
   * Replaces the full target visible text (useful when stripping internal
   * action blocks from the accumulated stream). Preserves already-displayed
   * progress whenever the prefix matches.
   */
  setTarget(fullText: string): void {
    if (this.stopped) return;
    if (fullText === this.rawBuffer) return;

    this.rawBuffer = fullText;

    // If the target shrank (e.g., an action block was stripped), clamp safely.
    if (this.displayedIndex > this.rawBuffer.length) {
      this.displayedIndex = this.rawBuffer.length;
      this.displayedText = this.rawBuffer;
      this.onUpdate(this.displayedText);
      return;
    }

    // If the already-displayed prefix changed (e.g., stripped block in middle),
    // re-sync displayedText up to displayedIndex without jumping ahead.
    const currentPrefix = this.rawBuffer.slice(0, this.displayedIndex);
    if (currentPrefix !== this.displayedText) {
      this.displayedText = currentPrefix;
      this.onUpdate(this.displayedText);
    }

    if (this.displayedIndex < this.rawBuffer.length) {
      this.scheduleTick();
    }
  }

  /**
   * Signals that the network stream has finished. Any remaining buffered text
   * drains smoothly before the returned promise resolves.
   */
  markComplete(): Promise<string> {
    this.streamComplete = true;
    if (this.stopped || this.displayedIndex >= this.rawBuffer.length) {
      this.resolveDrain();
      return Promise.resolve(this.displayedText);
    }
    this.scheduleTick();
    return new Promise<string>((resolve) => {
      this.drainResolvers.push(resolve);
    });
  }

  /** Immediately flushes all remaining buffered text and stops the pacer. */
  flush(): string {
    this.cancelScheduledFrame();
    this.streamComplete = true;
    if (!this.stopped && this.displayedIndex < this.rawBuffer.length) {
      this.displayedIndex = this.rawBuffer.length;
      this.displayedText = this.rawBuffer;
      this.onUpdate(this.displayedText);
    }
    this.resolveDrain();
    return this.displayedText;
  }

  /**
   * Immediately freezes `displayedText` at its exact current position without
   * losing already-rendered text or revealing unrendered buffered tokens.
   */
  stop(): string {
    this.stopped = true;
    this.cancelScheduledFrame();
    this.resolveDrain();
    return this.displayedText;
  }

  getDisplayedText(): string {
    return this.displayedText;
  }

  getRawBuffer(): string {
    return this.rawBuffer;
  }

  isStopped(): boolean {
    return this.stopped;
  }

  isDraining(): boolean {
    return !this.stopped && this.displayedIndex < this.rawBuffer.length;
  }

  private scheduleTick(): void {
    if (this.stopped || this.frameId !== null) return;
    if (this.displayedIndex >= this.rawBuffer.length) {
      if (this.streamComplete) this.resolveDrain();
      return;
    }
    this.frameId = this.scheduler.requestFrame((ts) => {
      this.frameId = null;
      this.tick(ts);
    });
  }

  private cancelScheduledFrame(): void {
    if (this.frameId !== null) {
      this.scheduler.cancelFrame(this.frameId);
      this.frameId = null;
    }
  }

  private resolveDrain(): void {
    if (this.drainResolvers.length === 0) return;
    const resolvers = this.drainResolvers.splice(0, this.drainResolvers.length);
    for (const resolve of resolvers) {
      resolve(this.displayedText);
    }
  }

  private tick(timestamp: number): void {
    if (this.stopped) return;

    if (this.displayedIndex >= this.rawBuffer.length) {
      if (this.streamComplete) this.resolveDrain();
      return;
    }

    if (this.reducedMotion) {
      this.displayedIndex = this.rawBuffer.length;
      this.displayedText = this.rawBuffer;
      this.onUpdate(this.displayedText);
      if (this.streamComplete) this.resolveDrain();
      return;
    }

    const now = Number.isFinite(timestamp) ? timestamp : this.scheduler.now();
    // Cap per-tick lookahead window (1024 chars) so huge streaming code blocks stay O(1) per frame (120fps)
    const remainingChars = this.rawBuffer.length - this.displayedIndex;
    const windowEnd = Math.min(this.rawBuffer.length, this.displayedIndex + 1024);
    const pendingOffsets = computeUnitEndOffsets(
      this.rawBuffer.slice(0, windowEnd),
      this.displayedIndex,
    );
    const backlogUnits = pendingOffsets.length;

    if (backlogUnits === 0) {
      this.displayedIndex = this.rawBuffer.length;
      this.displayedText = this.rawBuffer;
      this.onUpdate(this.displayedText);
      if (this.streamComplete) this.resolveDrain();
      return;
    }

    // Adaptive 120fps-friendly interval (16ms cadence) & smooth backlog scaling:
    let minIntervalMs: number;
    let unitsToRelease: number;

    if (this.streamComplete) {
      minIntervalMs = 16;
      unitsToRelease = Math.max(3, Math.min(28, Math.ceil(backlogUnits / 5)));
    } else if (remainingChars > 900) {
      minIntervalMs = 16;
      unitsToRelease = Math.min(backlogUnits, Math.max(12, Math.ceil(backlogUnits / 4)));
    } else if (backlogUnits <= 4) {
      minIntervalMs = 24;
      unitsToRelease = 1;
    } else if (backlogUnits <= 14) {
      minIntervalMs = 18;
      unitsToRelease = 2;
    } else if (backlogUnits <= 35) {
      minIntervalMs = 16;
      unitsToRelease = 5;
    } else if (backlogUnits <= 80) {
      minIntervalMs = 16;
      unitsToRelease = 8;
    } else {
      minIntervalMs = 16;
      unitsToRelease = Math.min(22, Math.ceil(backlogUnits / 8));
    }

    if (this.lastEmitTs > 0 && now - this.lastEmitTs < minIntervalMs) {
      this.scheduleTick();
      return;
    }

    this.lastEmitTs = now;

    // Never leave an isolated partial markdown marker like "**" or "`" alone
    // at the trailing edge if the very next unit is already buffered.
    let takeCount = Math.min(unitsToRelease, backlogUnits);
    const candidateEnd = pendingOffsets[takeCount - 1]!;
    const slice = this.rawBuffer.slice(this.displayedIndex, candidateEnd);
    if (
      takeCount < backlogUnits &&
      /(?:\*{1,2}|`|~~|#)$/.test(slice.trimEnd())
    ) {
      takeCount += 1;
    }

    const nextEnd = pendingOffsets[Math.min(takeCount, backlogUnits) - 1]!;
    if (nextEnd > this.displayedIndex) {
      this.displayedIndex = nextEnd;
      this.displayedText = this.rawBuffer.slice(0, this.displayedIndex);
      this.onUpdate(this.displayedText);
    }

    if (this.displayedIndex < this.rawBuffer.length) {
      this.scheduleTick();
    } else if (this.streamComplete) {
      this.resolveDrain();
    }
  }
}
