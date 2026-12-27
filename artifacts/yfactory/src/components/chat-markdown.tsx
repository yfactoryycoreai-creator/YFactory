import { Fragment, memo, useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { AppWindow, Check, Copy, ExternalLink, Link2, X } from "lucide-react";
import {
  CodeVideoPlayerCard,
  CodeVideoStreamingCard,
} from "@/components/code-video-player-card";
import { VideoEditSummaryCard } from "@/components/videoEdit";
import {
  isFallbackCodeVideoJson,
  isLikelyStreamingCodeVideoJson,
  type CodeVideoClipDescriptor,
  type CodeVideoMediaAsset,
} from "@/lib/codeVideo";
import type {
  AiVideoEditPlan,
  ChatVideoEditMediaSource,
  VideoEditProject,
} from "@/lib/videoEdit";
import { isSafeExternalUrl } from "@/lib/chatMessageUtils";
import { isSaveableMiniAppHtml } from "@/lib/miniapps";
import {
  derivePublisherLabel,
  parseCitationCluster,
  type TurnSource,
} from "@/lib/ysearch/citations";
import { normalizeUrlForDedup } from "@/lib/ysearch/sources";
import {
  splitIntoFadeWordParts,
  splitMarkdownIntoBlockChunks,
  stabilizeStreamingInlineSyntax,
} from "@/lib/streaming/markdownBlocks";

type ChatMarkdownProps = {
  content: string;
  copyLabel?: string;
  copiedLabel?: string;
  streaming?: boolean;
  locale?: string;
  sources?: TurnSource[];
  onSelectCitation?: (sources: TurnSource[]) => void;
  onCopyLink?: (url: string) => void;
  codeVideoAssets?: CodeVideoMediaAsset[];
  videoEditSources?: ChatVideoEditMediaSource[];
  allowCodeVideoJsonFallback?: boolean;
  onSendCodeVideoToEdit?: (clip: CodeVideoClipDescriptor) => void;
  onOpenVideoEditPlan?: (plan: AiVideoEditPlan, project?: VideoEditProject) => void;
  onSaveMiniApp?: (htmlCode: string) => void;
};

type MarkdownBlock =
  | { type: "code"; language: string; code: string; open?: boolean }
  | { type: "math"; expression: string }
  | { type: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "blockquote"; lines: string[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "hr" }
  | { type: "paragraph"; lines: string[] };

const TRAILING_LINK_PUNCT = new Set([".", ",", ";", ":", "!", "?", ")", "]", "}", "'", '"', "»", "”"]);

function trimLinkPunct(raw: string): { cleaned: string; trailing: string } {
  let end = raw.length;
  while (end > 0 && TRAILING_LINK_PUNCT.has(raw[end - 1]!)) {
    end -= 1;
  }
  return { cleaned: raw.slice(0, end), trailing: raw.slice(end) };
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !trimmed.includes("-")) return false;
  const cleaned = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  const cells = cleaned.split("|").map((cell) => cell.trim());
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function parseBlocks(raw: string): MarkdownBlock[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      index += 1;
      continue;
    }

    const fenceMatch = /^```([A-Za-z0-9_+#.-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const language = fenceMatch[1] ?? "";
      const codeLines: string[] = [];
      let closed = false;
      index += 1;
      while (index < lines.length) {
        const current = lines[index] ?? "";
        if (/^```\s*$/.test(current.trim())) {
          closed = true;
          index += 1;
          break;
        }
        codeLines.push(current);
        index += 1;
      }
      blocks.push({
        type: "code",
        language,
        code: codeLines.join("\n"),
        open: !closed,
      });
      continue;
    }

    // Display math block: $$ ... $$
    if (trimmed.startsWith("$$")) {
      if (trimmed.length > 4 && trimmed.endsWith("$$")) {
        blocks.push({ type: "math", expression: trimmed.slice(2, -2).trim() });
        index += 1;
        continue;
      }
      const mathLines: string[] = [];
      const firstLineRest = trimmed.slice(2).trim();
      if (firstLineRest) mathLines.push(firstLineRest);
      index += 1;
      while (index < lines.length) {
        const current = (lines[index] ?? "").trim();
        if (current.endsWith("$$")) {
          const before = current.slice(0, -2).trim();
          if (before) mathLines.push(before);
          index += 1;
          break;
        }
        mathLines.push(current);
        index += 1;
      }
      blocks.push({ type: "math", expression: mathLines.join("\n").trim() });
      continue;
    }

    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      index += 1;
      continue;
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = Math.min(4, headingMatch[1]?.length ?? 2) as 1 | 2 | 3 | 4;
      blocks.push({ type: "heading", level, text: headingMatch[2] ?? "" });
      index += 1;
      continue;
    }

    if (
      line.includes("|") &&
      index + 1 < lines.length &&
      isTableSeparator(lines[index + 1] ?? "")
    ) {
      const headers = splitTableRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length) {
        const rowLine = lines[index] ?? "";
        if (!rowLine.trim() || !rowLine.includes("|")) break;
        rows.push(splitTableRow(rowLine));
        index += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^>\s?/.test((lines[index] ?? "").trim())) {
        quoteLines.push((lines[index] ?? "").trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push({ type: "blockquote", lines: quoteLines });
      continue;
    }

    if (/^(?:[-*•])\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^(?:[-*•])\s+/.test((lines[index] ?? "").trim())) {
        items.push((lines[index] ?? "").trim().replace(/^(?:[-*•])\s+/, ""));
        index += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^\d+[.)]\s+/.test((lines[index] ?? "").trim())) {
        items.push((lines[index] ?? "").trim().replace(/^\d+[.)]\s+/, ""));
        index += 1;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (index < lines.length) {
      const current = lines[index] ?? "";
      const currentTrimmed = current.trim();
      if (
        !currentTrimmed ||
        /^```/.test(currentTrimmed) ||
        currentTrimmed.startsWith("$$") ||
        /^(#{1,4})\s+/.test(currentTrimmed) ||
        /^(?:---+|\*\*\*+|___+)$/.test(currentTrimmed) ||
        /^>\s?/.test(currentTrimmed) ||
        /^(?:[-*•])\s+/.test(currentTrimmed) ||
        /^\d+[.)]\s+/.test(currentTrimmed) ||
        (current.includes("|") &&
          index + 1 < lines.length &&
          isTableSeparator(lines[index + 1] ?? ""))
      ) {
        break;
      }
      paragraphLines.push(current);
      index += 1;
    }
    if (paragraphLines.length > 0) {
      blocks.push({ type: "paragraph", lines: paragraphLines });
    } else {
      index += 1;
    }
  }

  return blocks;
}

/**
 * Renders plain text with whole-word soft fade-in spans when `fadeWords` is true.
 * Words are never split mid-word so Arabic cursive joining remains 100% intact.
 */
function renderPlainTextSegment(
  segment: string,
  keyPrefix: string,
  fadeWords: boolean,
  wordCounter: { count: number },
): ReactNode {
  if (!fadeWords) return segment;
  const parts = splitIntoFadeWordParts(segment);
  return parts.map((part) => {
    const idx = wordCounter.count++;
    if (!part.isWord) {
      return <Fragment key={`${keyPrefix}-s-${idx}`}>{part.text}</Fragment>;
    }
    return (
      <span className="yf-stream-word" key={`${keyPrefix}-w-${idx}`}>
        {part.text}
      </span>
    );
  });
}

function InlineCitationChip({
  sources,
  onSelect,
}: {
  sources: TurnSource[];
  onSelect: (sources: TurnSource[]) => void;
}) {
  const timerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const primary = sources[0];
  if (!primary) return null;

  const extraCount = sources.length - 1;
  const label = primary.publisherLabel || derivePublisherLabel(primary.domain, primary.url);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  return (
    <button
      type="button"
      className="yf-cite-chip"
      dir="ltr"
      aria-label={
        extraCount > 0 ? `${label} +${extraCount}` : label
      }
      data-testid="inline-citation-chip"
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        longPressedRef.current = false;
        startPosRef.current = { x: e.clientX, y: e.clientY };
        clearTimer();
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          longPressedRef.current = true;
          onSelect(sources);
        }, 380);
      }}
      onPointerMove={(e) => {
        const s = startPosRef.current;
        if (!s || timerRef.current === null) return;
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) {
          clearTimer();
        }
      }}
      onPointerUp={clearTimer}
      onPointerCancel={clearTimer}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (longPressedRef.current) {
          longPressedRef.current = false;
          return;
        }
        onSelect(sources);
      }}
    >
      <span className="yf-cite-chip-label">{label}</span>
      {extraCount > 0 && <span className="yf-cite-chip-more">+{extraCount}</span>}
    </button>
  );
}

type InlineCitationCtx = {
  byIndex: Map<number, TurnSource>;
  byUrl: Map<string, TurnSource>;
  onSelect: (sources: TurnSource[]) => void;
};

function renderInline(
  rawText: string,
  keyPrefix: string,
  onLinkPress: (url: string, label: string) => void,
  fadeWords = false,
  wordCounter: { count: number } = { count: 0 },
  citationCtx?: InlineCitationCtx,
): ReactNode[] {
  const text = fadeWords ? stabilizeStreamingInlineSyntax(rawText) : rawText;
  const nodes: ReactNode[] = [];
  const tokenRegex =
    /`([^`]+)`|\$([^\s$][^$]*[^\s$]|[^\s$])\$|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>)\]"'»]+)|\*\*([^*]+)\*\*|~~([^~]+)~~|\*([^*]+)\*|((?:\[\d{1,2}(?:\s*,\s*\d{1,2})*\])+)|(<br\s*\/?>)/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIndex = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <Fragment key={`${keyPrefix}-t-${tokenIndex++}`}>
          {renderPlainTextSegment(
            text.slice(lastIndex, match.index),
            `${keyPrefix}-p`,
            fadeWords,
            wordCounter,
          )}
        </Fragment>,
      );
    }
    const key = `${keyPrefix}-${tokenIndex++}`;
    if (match[1] !== undefined) {
      nodes.push(
        <code
          className={`chat-md-inline-code ${fadeWords ? "yf-stream-word" : ""}`}
          dir="ltr"
          key={key}
        >
          {match[1]}
        </code>,
      );
    } else if (match[2] !== undefined) {
      nodes.push(
        <span
          className={`chat-md-math-inline ${fadeWords ? "yf-stream-word" : ""}`}
          dir="ltr"
          key={key}
        >
          {match[2]}
        </span>,
      );
    } else if (match[3] !== undefined && match[4] !== undefined) {
      const safeUrl = match[4];
      const linkLabel = match[3];
      if (isSafeExternalUrl(safeUrl)) {
        const matchedSource = citationCtx?.byUrl.get(normalizeUrlForDedup(safeUrl));
        nodes.push(
          <a
            className={`chat-md-link ${fadeWords ? "yf-stream-word" : ""}`}
            href={safeUrl}
            rel="noopener noreferrer"
            key={key}
            onClick={(e) => {
              e.preventDefault();
              if (matchedSource && citationCtx) {
                citationCtx.onSelect([matchedSource]);
              } else {
                onLinkPress(safeUrl, linkLabel);
              }
            }}
          >
            {linkLabel}
          </a>,
        );
      } else {
        nodes.push(linkLabel);
      }
    } else if (match[5] !== undefined) {
      const rawMatched = match[5];
      const { cleaned: cleanedUrl, trailing } = trimLinkPunct(rawMatched);
      if (isSafeExternalUrl(cleanedUrl)) {
        const matchedSource = citationCtx?.byUrl.get(normalizeUrlForDedup(cleanedUrl));
        nodes.push(
          <Fragment key={key}>
            <a
              className={`chat-md-link chat-md-bare-url ${fadeWords ? "yf-stream-word" : ""}`}
              href={cleanedUrl}
              dir="ltr"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.preventDefault();
                if (matchedSource && citationCtx) {
                  citationCtx.onSelect([matchedSource]);
                } else {
                  onLinkPress(cleanedUrl, cleanedUrl);
                }
              }}
            >
              {cleanedUrl}
            </a>
            {trailing}
          </Fragment>,
        );
      } else {
        nodes.push(rawMatched);
      }
    } else if (match[6] !== undefined) {
      nodes.push(
        <strong key={key}>
          {renderInline(match[6], key, onLinkPress, fadeWords, wordCounter, citationCtx)}
        </strong>,
      );
    } else if (match[7] !== undefined) {
      nodes.push(
        <del key={key}>
          {renderInline(match[7], key, onLinkPress, fadeWords, wordCounter, citationCtx)}
        </del>,
      );
    } else if (match[8] !== undefined) {
      nodes.push(
        <em key={key}>
          {renderInline(match[8], key, onLinkPress, fadeWords, wordCounter, citationCtx)}
        </em>,
      );
    } else if (match[9] !== undefined) {
      const rawCluster = match[9];
      if (citationCtx && citationCtx.byIndex.size > 0) {
        const indices = parseCitationCluster(rawCluster);
        const resolved = indices
          .map((idx) => citationCtx.byIndex.get(idx))
          .filter((s): s is TurnSource => Boolean(s));
        if (resolved.length > 0) {
          nodes.push(
            <InlineCitationChip
              key={key}
              sources={resolved}
              onSelect={citationCtx.onSelect}
            />,
          );
        } else {
          nodes.push(rawCluster);
        }
      } else {
        nodes.push(rawCluster);
      }
    } else if (match[10] !== undefined) {
      nodes.push(<br key={key} />);
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <Fragment key={`${keyPrefix}-tail-${tokenIndex++}`}>
        {renderPlainTextSegment(
          text.slice(lastIndex),
          `${keyPrefix}-pt`,
          fadeWords,
          wordCounter,
        )}
      </Fragment>,
    );
  }

  return nodes;
}

const CodeBlock = memo(function CodeBlock({
  language,
  code,
  copyLabel,
  copiedLabel,
  isStreamingOpen = false,
  onSaveMiniApp,
  saveMiniAppLabel = "Save as Mini-App",
}: {
  language: string;
  code: string;
  copyLabel: string;
  copiedLabel: string;
  isStreamingOpen?: boolean;
  onSaveMiniApp?: (htmlCode: string) => void;
  saveMiniAppLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const lineCount = useMemo(() => {
    if (!code) return 0;
    let count = 1;
    for (let i = 0; i < code.length; i += 1) {
      if (code.charCodeAt(i) === 10) count += 1;
    }
    return count;
  }, [code]);
  const codeLines = useMemo(
    () => (isStreamingOpen || collapsed ? null : code.split("\n")),
    [code, isStreamingOpen, collapsed],
  );
  const canSaveMiniApp =
    Boolean(onSaveMiniApp) &&
    !isStreamingOpen &&
    isSaveableMiniAppHtml(language, code);
  const canCollapse = !isStreamingOpen && lineCount >= 18;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  return (
    <div
      className={`chat-md-codeblock ${isStreamingOpen ? "is-streaming-code" : ""}`}
      dir="ltr"
      style={{ direction: "ltr", unicodeBidi: "isolate" }}
    >
      <div className="chat-md-code-header" style={{ flexWrap: "wrap", gap: 6 }}>
        <span className="chat-md-code-lang">
          {language || "code"}
          {lineCount > 0 ? ` · ${lineCount}L` : ""}
        </span>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {canCollapse && (
            <button
              type="button"
              className="chat-md-code-copy"
              onClick={() => setCollapsed((v) => !v)}
              aria-expanded={!collapsed}
            >
              <span>{collapsed ? "Expand" : "Collapse"}</span>
            </button>
          )}
          {canSaveMiniApp && (
            <button
              type="button"
              className="chat-md-code-copy"
              onClick={() => onSaveMiniApp?.(code)}
              data-testid="button-save-codeblock-miniapp"
              style={{
                borderColor: "rgba(229, 169, 59, 0.45)",
                color: "#E5A93B",
              }}
            >
              <AppWindow size={14} aria-hidden="true" />
              <span>{saveMiniAppLabel}</span>
            </button>
          )}
          <button
            type="button"
            className="chat-md-code-copy"
            onClick={() => void handleCopy()}
            aria-label={copied ? copiedLabel : copyLabel}
          >
            {copied ? (
              <Check size={14} aria-hidden="true" />
            ) : (
              <Copy size={14} aria-hidden="true" />
            )}
            <span>{copied ? copiedLabel : copyLabel}</span>
          </button>
        </div>
      </div>
      {!collapsed && (
        <div
          className="chat-md-code-body"
          dir="ltr"
          style={{ direction: "ltr", unicodeBidi: "isolate" }}
        >
          {isStreamingOpen || !codeLines ? (
            <pre
              dir="ltr"
              style={{
                direction: "ltr",
                unicodeBidi: "isolate",
                margin: 0,
                padding: "12px 14px",
                whiteSpace: "pre",
                overflowX: "auto",
              }}
            >
              <code dir="ltr" style={{ direction: "ltr", unicodeBidi: "isolate" }}>
                {code}
              </code>
            </pre>
          ) : (
            <pre dir="ltr" style={{ direction: "ltr", unicodeBidi: "isolate" }}>
              <code dir="ltr" style={{ direction: "ltr", unicodeBidi: "isolate" }}>
                {codeLines.map((line, lineIndex) => (
                  <span className="chat-md-code-line" dir="ltr" key={lineIndex}>
                    <span className="chat-md-line-num" aria-hidden="true">
                      {lineIndex + 1}
                    </span>
                    <span
                      className="chat-md-line-text"
                      dir="ltr"
                      style={{ unicodeBidi: "isolate" }}
                    >
                      {line || " "}
                    </span>
                  </span>
                ))}
              </code>
            </pre>
          )}
        </div>
      )}
    </div>
  );
});

type MemoMarkdownChunkProps = {
  raw: string;
  chunkIndex: number;
  isActive: boolean;
  copyLabel: string;
  copiedLabel: string;
  locale: string;
  codeVideoAssets?: CodeVideoMediaAsset[];
  videoEditSources?: ChatVideoEditMediaSource[];
  allowCodeVideoJsonFallback?: boolean;
  onSendCodeVideoToEdit?: (clip: CodeVideoClipDescriptor) => void;
  onOpenVideoEditPlan?: (plan: AiVideoEditPlan, project?: VideoEditProject) => void;
  onSaveMiniApp?: (htmlCode: string) => void;
  onLinkPress: (url: string, label: string) => void;
  citationCtx?: InlineCitationCtx;
};

/**
 * Memoized top-level Markdown chunk.
 * Settled chunks (isActive === false) keep their exact `raw` string across
 * streaming ticks so React skips re-parsing and re-rendering earlier
 * paragraphs for 60fps mobile performance.
 */
const MemoMarkdownChunk = memo(function MemoMarkdownChunk({
  raw,
  chunkIndex,
  isActive,
  copyLabel,
  copiedLabel,
  locale,
  codeVideoAssets,
  videoEditSources,
  allowCodeVideoJsonFallback = false,
  onSendCodeVideoToEdit,
  onOpenVideoEditPlan,
  onSaveMiniApp,
  onLinkPress,
  citationCtx,
}: MemoMarkdownChunkProps) {
  const blocks = useMemo(() => parseBlocks(raw), [raw]);

  return (
    <>
      {blocks.map((block, blockIndex) => {
        const key = `md-${chunkIndex}-${blockIndex}`;
        const fadeActive = isActive && blockIndex === blocks.length - 1;
        switch (block.type) {
          case "code": {
            const langLower = block.language.trim().toLowerCase();
            const isExplicitVideoEditFence =
              langLower === "yfactory-edit" ||
              langLower === "yfactory_edit" ||
              langLower === "video-edit";
            if (isExplicitVideoEditFence && !block.open) {
              return (
                <VideoEditSummaryCard
                  key={key}
                  rawJson={block.code}
                  locale={locale}
                  mediaAssets={codeVideoAssets}
                  extraSources={videoEditSources}
                  onOpenInStudio={onOpenVideoEditPlan}
                />
              );
            }
            const isExplicitVideoFence =
              langLower === "yfactory-video" ||
              langLower === "yfactory_video" ||
              langLower === "code-video";
            const isJsonFallbackVideo =
              allowCodeVideoJsonFallback &&
              (langLower === "json" || langLower === "") &&
              (block.open
                ? isLikelyStreamingCodeVideoJson(block.code)
                : isFallbackCodeVideoJson(block.code));
            if (isExplicitVideoFence || isJsonFallbackVideo) {
              if (block.open) {
                return (
                  <CodeVideoStreamingCard
                    key={key}
                    rawPartial={block.code}
                    locale={locale}
                  />
                );
              }
              return (
                <CodeVideoPlayerCard
                  key={key}
                  rawJson={block.code}
                  locale={locale}
                  mediaAssets={codeVideoAssets}
                  onSendToVideoEdit={onSendCodeVideoToEdit}
                />
              );
            }
            const lowerLoc = locale.toLowerCase();
            const saveMiniAppLabel = lowerLoc.startsWith("ar")
              ? "حفظ كتطبيق مصغّر"
              : lowerLoc.startsWith("fr")
                ? "Enregistrer en Mini-App"
                : "Save as Mini-App";
            return (
              <CodeBlock
                key={key}
                language={block.language}
                code={block.code}
                copyLabel={copyLabel}
                copiedLabel={copiedLabel}
                isStreamingOpen={fadeActive && Boolean(block.open)}
                onSaveMiniApp={onSaveMiniApp}
                saveMiniAppLabel={saveMiniAppLabel}
              />
            );
          }
          case "math":
            return (
              <div className="chat-md-math-block" dir="ltr" key={key}>
                <code>{block.expression}</code>
              </div>
            );
          case "heading": {
            const Tag = `h${block.level}` as "h1" | "h2" | "h3" | "h4";
            return (
              <Tag className={`chat-md-h${block.level}`} dir="auto" key={key}>
                {renderInline(block.text, key, onLinkPress, fadeActive, undefined, citationCtx)}
              </Tag>
            );
          }
          case "ul":
            return (
              <ul className="chat-md-list chat-md-ul" dir="auto" key={key}>
                {block.items.map((item, itemIndex) => (
                  <li dir="auto" key={`${key}-${itemIndex}`}>
                    {renderInline(
                      item,
                      `${key}-${itemIndex}`,
                      onLinkPress,
                      fadeActive && itemIndex === block.items.length - 1,
                      undefined,
                      citationCtx,
                    )}
                  </li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol className="chat-md-list chat-md-ol" dir="auto" key={key}>
                {block.items.map((item, itemIndex) => (
                  <li dir="auto" key={`${key}-${itemIndex}`}>
                    {renderInline(
                      item,
                      `${key}-${itemIndex}`,
                      onLinkPress,
                      fadeActive && itemIndex === block.items.length - 1,
                      undefined,
                      citationCtx,
                    )}
                  </li>
                ))}
              </ol>
            );
          case "blockquote":
            return (
              <blockquote className="chat-md-quote" dir="auto" key={key}>
                {block.lines.map((line, lineIndex) => (
                  <p dir="auto" key={`${key}-${lineIndex}`}>
                    {renderInline(
                      line,
                      `${key}-${lineIndex}`,
                      onLinkPress,
                      fadeActive && lineIndex === block.lines.length - 1,
                      undefined,
                      citationCtx,
                    )}
                  </p>
                ))}
              </blockquote>
            );
          case "table":
            return (
              <div
                className="chat-md-table-wrap w-full max-w-full overflow-x-auto my-3 rounded-xl border border-border/60 [-webkit-overflow-scrolling:touch]"
                key={key}
              >
                <table
                  className="chat-md-table w-max min-w-full border-collapse text-[13px] leading-relaxed"
                  dir="auto"
                >
                  <thead>
                    <tr>
                      {block.headers.map((header, headerIndex) => (
                        <th
                          className="min-w-[130px] max-w-[260px] px-3 py-2.5 text-start font-semibold whitespace-normal break-words bg-muted/40 border-b border-border/60"
                          dir="auto"
                          key={`${key}-h-${headerIndex}`}
                        >
                          {renderInline(
                            header,
                            `${key}-h-${headerIndex}`,
                            onLinkPress,
                            false,
                            undefined,
                            citationCtx,
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rowIndex) => (
                      <tr key={`${key}-r-${rowIndex}`}>
                        {block.headers.map((_, colIndex) => (
                          <td
                            className="min-w-[130px] max-w-[280px] px-3 py-2.5 text-start align-top whitespace-normal break-words border-b border-border/40"
                            dir="auto"
                            key={`${key}-c-${rowIndex}-${colIndex}`}
                          >
                            {renderInline(
                              row[colIndex] ?? "",
                              `${key}-c-${rowIndex}-${colIndex}`,
                              onLinkPress,
                              fadeActive && rowIndex === block.rows.length - 1,
                              undefined,
                              citationCtx,
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "hr":
            return <hr className="chat-md-hr" key={key} />;
          case "paragraph":
            return (
              <p className="chat-md-p" dir="auto" key={key}>
                {block.lines.map((line, lineIndex) => (
                  <Fragment key={`${key}-${lineIndex}`}>
                    {lineIndex > 0 && <br />}
                    {renderInline(
                      line,
                      `${key}-${lineIndex}`,
                      onLinkPress,
                      fadeActive && lineIndex === block.lines.length - 1,
                      undefined,
                      citationCtx,
                    )}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </>
  );
});

export default function ChatMarkdown({
  content,
  copyLabel = "Copy",
  copiedLabel = "Copied",
  streaming = false,
  locale = "en",
  sources,
  onSelectCitation,
  onCopyLink,
  codeVideoAssets,
  videoEditSources,
  allowCodeVideoJsonFallback = false,
  onSendCodeVideoToEdit,
  onOpenVideoEditPlan,
  onSaveMiniApp,
}: ChatMarkdownProps) {
  const [activeLink, setActiveLink] = useState<{
    url: string;
    label: string;
  } | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const isAr = locale.toLowerCase().startsWith("ar");
  const isFr = locale.toLowerCase().startsWith("fr");

  const openLinkLabel = isAr
    ? "فتح الرابط"
    : isFr
      ? "Ouvrir le lien"
      : "Open link";
  const copyLinkLabel = isAr
    ? "نسخ الرابط"
    : isFr
      ? "Copier le lien"
      : "Copy link";
  const copiedLinkLabel = isAr
    ? "تم النسخ"
    : isFr
      ? "Copié"
      : copiedLabel;
  const linkActionsTitle = isAr
    ? "خيارات الرابط"
    : isFr
      ? "Actions du lien"
      : "Link options";

  const handleLinkPress = useCallback((url: string, label: string) => {
    if (!isSafeExternalUrl(url)) return;
    setLinkCopied(false);
    setActiveLink({ url, label });
  }, []);

  const handleOpenExternal = () => {
    if (!activeLink || !isSafeExternalUrl(activeLink.url)) return;
    window.open(activeLink.url, "_blank", "noopener,noreferrer");
    setActiveLink(null);
  };

  const handleCopyActiveLink = async () => {
    if (!activeLink) return;
    try {
      await navigator.clipboard.writeText(activeLink.url);
      setLinkCopied(true);
      onCopyLink?.(activeLink.url);
      window.setTimeout(() => {
        setLinkCopied(false);
        setActiveLink(null);
      }, 900);
    } catch {
      setActiveLink(null);
    }
  };

  const citationCtx = useMemo<InlineCitationCtx | undefined>(() => {
    if (!sources || sources.length === 0 || !onSelectCitation) return undefined;
    const byIndex = new Map<number, TurnSource>();
    const byUrl = new Map<string, TurnSource>();
    for (const src of sources) {
      if (src.index >= 1) byIndex.set(src.index, src);
      byUrl.set(normalizeUrlForDedup(src.url), src);
    }
    return { byIndex, byUrl, onSelect: onSelectCitation };
  }, [sources, onSelectCitation]);

  const segments = useMemo(
    () => splitMarkdownIntoBlockChunks(content, streaming),
    [content, streaming],
  );

  return (
    <div
      className={`chat-markdown chat-md ${streaming ? "chat-markdown-streaming" : ""}`}
    >
      {segments.map((segment, index) => (
        <MemoMarkdownChunk
          key={`chunk-${index}`}
          raw={segment.raw}
          chunkIndex={index}
          isActive={segment.isActive}
          copyLabel={copyLabel}
          copiedLabel={copiedLabel}
          locale={locale}
          codeVideoAssets={codeVideoAssets}
          videoEditSources={videoEditSources}
          allowCodeVideoJsonFallback={allowCodeVideoJsonFallback}
          onSendCodeVideoToEdit={onSendCodeVideoToEdit}
          onOpenVideoEditPlan={onOpenVideoEditPlan}
          onSaveMiniApp={onSaveMiniApp}
          onLinkPress={handleLinkPress}
          citationCtx={citationCtx}
        />
      ))}

      {activeLink && (
        <div
          className="yf-link-action-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={linkActionsTitle}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setActiveLink(null);
          }}
          data-testid="chat-link-action-sheet"
        >
          <div className="yf-link-action-sheet" dir={isAr ? "rtl" : "ltr"}>
            <div className="yf-link-action-head">
              <span className="yf-link-action-title">
                <Link2 size={15} aria-hidden="true" />
                <strong>{linkActionsTitle}</strong>
              </span>
              <button
                type="button"
                className="yf-link-action-close"
                onClick={() => setActiveLink(null)}
                aria-label="Close"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <p className="yf-link-action-url" dir="ltr">
              {activeLink.url}
            </p>
            <div className="yf-link-action-buttons">
              <button
                type="button"
                className="yf-link-action-btn is-primary"
                onClick={handleOpenExternal}
                data-testid="button-link-open"
              >
                <ExternalLink size={15} aria-hidden="true" />
                <span>{openLinkLabel}</span>
              </button>
              <button
                type="button"
                className="yf-link-action-btn"
                onClick={() => void handleCopyActiveLink()}
                data-testid="button-link-copy"
              >
                {linkCopied ? (
                  <Check size={15} aria-hidden="true" />
                ) : (
                  <Copy size={15} aria-hidden="true" />
                )}
                <span>{linkCopied ? copiedLinkLabel : copyLinkLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}