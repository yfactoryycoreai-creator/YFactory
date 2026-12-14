import type { CodeVideoPalette } from "./types";

export type ProceduralDrawState = {
  t: number;
  progress: number;
  width: number;
  height: number;
  palette: CodeVideoPalette;
};

export type CompiledProceduralScript = {
  draw: (ctx: CanvasRenderingContext2D, state: ProceduralDrawState) => void;
  errorCount: number;
  disabled: boolean;
  lastError?: string;
};

const FORBIDDEN_PATTERNS: RegExp[] = [
  /\bwindow\b/,
  /\bdocument\b/,
  /\bglobalThis\b/,
  /\bself\b/,
  /\bfetch\b/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bindexedDB\b/,
  /\bnavigator\b/,
  /\blocation\b/,
  /\bhistory\b/,
  /\beval\b/,
  /\bFunction\b/,
  /\bimport\b/,
  /\bWorker\b/,
  /\bpostMessage\b/,
  /\bconstructor\b/,
  /\b__proto__\b/,
  /\bprototype\b/,
  /\bReflect\b/,
  /\bProxy\b/,
];

const MAX_SCRIPT_ERRORS = 3;

/**
 * Compiles an optional procedural canvas drawing script into a strictly guarded
 * callback `draw(ctx, { t, progress, width, height, palette })`.
 * Rejects any DOM/window/network/storage/reflection tokens and shadows globals.
 */
export function compileProceduralScript(
  rawCode: string,
): CompiledProceduralScript {
  const code = rawCode.trim();
  if (!code) {
    return {
      draw: () => undefined,
      errorCount: 0,
      disabled: true,
      lastError: "Empty script",
    };
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(code)) {
      return {
        draw: () => undefined,
        errorCount: MAX_SCRIPT_ERRORS,
        disabled: true,
        lastError: `Disallowed identifier in customScript (${pattern.source})`,
      };
    }
  }

  try {
    // Allow either a direct body using (ctx, state) or `function draw(ctx, state) { ... }`
    const wrappedBody = `"use strict";
const window = undefined, document = undefined, globalThis = undefined, self = undefined, fetch = undefined, localStorage = undefined, sessionStorage = undefined, indexedDB = undefined, navigator = undefined, location = undefined, XMLHttpRequest = undefined, WebSocket = undefined, Function = undefined;
const { t, progress, width, height, palette } = state;
${code}
if (typeof draw === "function") {
  draw(ctx, state);
}`;

    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const compiled = new Function("ctx", "state", wrappedBody) as (
      ctx: CanvasRenderingContext2D,
      state: ProceduralDrawState,
    ) => void;

    const entry: CompiledProceduralScript = {
      draw: (ctx, state) => {
        if (entry.disabled) return;
        ctx.save();
        try {
          compiled(ctx, state);
        } catch (err) {
          entry.errorCount += 1;
          entry.lastError = err instanceof Error ? err.message : "Script error";
          if (entry.errorCount >= MAX_SCRIPT_ERRORS) {
            entry.disabled = true;
          }
        } finally {
          ctx.restore();
        }
      },
      errorCount: 0,
      disabled: false,
    };
    return entry;
  } catch (err) {
    return {
      draw: () => undefined,
      errorCount: MAX_SCRIPT_ERRORS,
      disabled: true,
      lastError: err instanceof Error ? err.message : "Compile error",
    };
  }
}
