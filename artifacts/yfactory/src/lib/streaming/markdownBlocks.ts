/**
 * Streaming Markdown helpers for zero-lag block memoization, graceful unclosed
 * syntax stabilization, and Arabic-safe whole-word fade-in tokenization.
 */

export type MarkdownBlockSegment = {
  /** Raw markdown text for this top-level block. */
  raw: string;
  /** True if this block is the live trailing block currently receiving tokens. */
  isActive: boolean;
};

/**
 * Splits a Markdown document into top-level raw block chunks so settled blocks
 * remain referentially stable strings while only the final trailing block
 * updates during streaming.
 *
 * Respects fenced code blocks (```) and display math blocks ($$) so blank lines
 * inside code/math never split a block prematurely.
 */
export function splitMarkdownIntoBlockChunks(
  raw: string,
  streaming: boolean,
): MarkdownBlockSegment[] {
  if (!raw) return [];
  const normalized = raw.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const rawChunks: string[] = [];

  let currentLines: string[] = [];
  let inCodeFence = false;
  let inMathBlock = false;

  const flush = () => {
    if (currentLines.length === 0) return;
    const joined = currentLines.join("\n");
    if (joined.trim().length > 0) {
      rawChunks.push(joined);
    }
    currentLines = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (inCodeFence) {
      currentLines.push(line);
      if (/^```\s*$/.test(trimmed)) {
        inCodeFence = false;
        flush();
      }
      continue;
    }

    if (inMathBlock) {
      currentLines.push(line);
      if (trimmed.endsWith("$$")) {
        inMathBlock = false;
        flush();
      }
      continue;
    }

    // Blank line ends the current normal block
    if (!trimmed) {
      flush();
      continue;
    }

    // Opening code fence starts a dedicated block
    if (/^```[A-Za-z0-9_+#.-]*\s*$/.test(trimmed)) {
      flush();
      inCodeFence = true;
      currentLines.push(line);
      continue;
    }

    // Opening display math block
    if (trimmed.startsWith("$$")) {
      flush();
      currentLines.push(line);
      if (trimmed.length > 4 && trimmed.endsWith("$$")) {
        flush();
      } else {
        inMathBlock = true;
      }
      continue;
    }

    // Headings and horizontal rules are standalone blocks
    if (/^#{1,4}\s+/.test(trimmed) || /^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      flush();
      rawChunks.push(line);
      continue;
    }

    currentLines.push(line);
  }

  flush();

  // While streaming, hide an incomplete bare opening fence ("`" or "``") on the
  // very last block so it doesn't flicker before "```" completes.
  if (streaming && rawChunks.length > 0) {
    const lastIdx = rawChunks.length - 1;
    const last = rawChunks[lastIdx]!.trim();
    if (last === "`" || last === "``") {
      rawChunks.pop();
    }
  }

  return rawChunks.map((chunk, idx) => ({
    raw: chunk,
    isActive: streaming && idx === rawChunks.length - 1,
  }));
}

/**
 * Stabilizes unclosed inline Markdown markers on an actively streaming line
 * so raw syntax symbols (like trailing `**`, `*`, `` ` ``, `~~`, or half-typed
 * links) don't flicker awkwardly before their closing token arrives.
 */
export function stabilizeStreamingInlineSyntax(line: string): string {
  if (!line) return line;

  let text = line;

  // 1. Strip a trailing incomplete markdown link like "[Title](https://..."
  //    or "[Title](" so only the readable label shows until ")" arrives.
  text = text.replace(/\[([^\]\n]+)\]\([^)\n]*$/, "$1");

  // 2. Remove dangling opening emphasis/code markers at the very end of the line
  //    with no word after them yet (e.g., "hello **" -> "hello ").
  text = text.replace(/(?:^|(\s))(\*\*|~~|`|\*)$/, "$1");

  // 3. Auto-close unclosed inline code backtick (odd count of single backticks)
  const backticks = text.match(/`/g);
  if (backticks && backticks.length % 2 === 1) {
    const lastTick = text.lastIndexOf("`");
    if (lastTick >= 0 && lastTick < text.length - 1) {
      text += "`";
    } else if (lastTick === text.length - 1) {
      text = text.slice(0, -1);
    }
  }

  // Split by inline code segments so we never alter markers inside `code`.
  const parts = text.split(/(`[^`]*`)/g);
  const lastPartIdx = parts.length - 1;
  // Only balance formatting in non-code segments (specifically accumulated open markers)
  let boldCount = 0;
  let strikeCount = 0;
  let italicCount = 0;

  for (let i = 0; i < parts.length; i += 2) {
    const seg = parts[i] ?? "";
    const boldMatches = seg.match(/\*\*/g);
    if (boldMatches) boldCount += boldMatches.length;

    const strikeMatches = seg.match(/~~/g);
    if (strikeMatches) strikeCount += strikeMatches.length;

    // Count standalone single asterisks (not part of **)
    const withoutBold = seg.replace(/\*\*/g, "");
    const singleStars = withoutBold.match(/\*/g);
    if (singleStars) italicCount += singleStars.length;
  }

  // Append virtual closing markers to the final non-code segment if unclosed
  const targetIdx = lastPartIdx % 2 === 0 ? lastPartIdx : lastPartIdx - 1;
  if (targetIdx >= 0) {
    let suffix = "";
    if (italicCount % 2 === 1) suffix += "*";
    if (boldCount % 2 === 1) suffix += "**";
    if (strikeCount % 2 === 1) suffix += "~~";
    if (suffix) {
      const seg = parts[targetIdx] ?? "";
      // Trim trailing whitespace before closing marker so regex matches cleanly
      const trailingSpace = seg.match(/\s+$/)?.[0] ?? "";
      const core = trailingSpace ? seg.slice(0, -trailingSpace.length) : seg;
      if (core.length > 0) {
        parts[targetIdx] = `${core}${suffix}${trailingSpace}`;
      }
    }
  }

  return parts.join("");
}

/**
 * Splits a plain text segment into alternating whole-word and whitespace runs.
 * Never splits mid-word so Arabic cursive joining remains 100% intact when
 * wrapping words in opacity fade-in spans.
 */
export function splitIntoFadeWordParts(
  text: string,
): Array<{ text: string; isWord: boolean }> {
  if (!text) return [];
  const parts: Array<{ text: string; isWord: boolean }> = [];
  const regex = /(\S+|\s+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const token = match[0];
    if (!token) continue;
    parts.push({ text: token, isWord: !/^\s+$/.test(token) });
  }
  return parts;
}
