import { parseCodeVideoSpec } from "../codeVideo/parser";
import type { CodeVideoSpec } from "../codeVideo/types";
import type { ChatVideoEditMediaSource } from "./aiEditCommands";

export type LocalMediaInspection = {
  durationSec?: number;
  width?: number;
  height?: number;
  aspectRatio?: string;
  hasAudio?: boolean;
};

export type InspectedMediaMetadata = {
  refId: string;
  kind: "video" | "image" | "code-video";
  name: string;
  url?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  aspectRatio?: string;
  hasAudio?: boolean;
  codeVideoSpec?: CodeVideoSpec;
  sceneSummary?: string;
};

/**
 * Maps pixel dimensions to a compact aspect-ratio label for AI video editing.
 */
export function inferAspectRatioLabel(width?: number, height?: number): string | undefined {
  if (!width || !height || !Number.isFinite(width) || !Number.isFinite(height)) {
    return undefined;
  }
  const ratio = width / height;
  if (Math.abs(ratio - 9 / 16) < 0.08) return "9:16";
  if (Math.abs(ratio - 16 / 9) < 0.12) return "16:9";
  if (Math.abs(ratio - 1) < 0.08) return "1:1";
  if (Math.abs(ratio - 4 / 5) < 0.07) return "4:5";
  if (Math.abs(ratio - 4 / 3) < 0.08) return "4:3";
  if (Math.abs(ratio - 3 / 4) < 0.08) return "3:4";
  return ratio < 1 ? "9:16" : "16:9";
}

/**
 * Inspects a local video or image File in the browser (0 server calls) to extract
 * exact duration, dimensions, aspect ratio, and audio presence.
 */
export async function inspectLocalMediaFile(
  file: File,
  kind: "video" | "image",
): Promise<LocalMediaInspection> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return {};
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    if (kind === "image") {
      if (typeof createImageBitmap === "function") {
        const bitmap = await createImageBitmap(file);
        try {
          const width = bitmap.width;
          const height = bitmap.height;
          return {
            width,
            height,
            aspectRatio: inferAspectRatioLabel(width, height),
          };
        } finally {
          bitmap.close();
        }
      }
      return await new Promise<LocalMediaInspection>((resolve) => {
        const img = new Image();
        img.onload = () => {
          const width = img.naturalWidth;
          const height = img.naturalHeight;
          resolve({
            width,
            height,
            aspectRatio: inferAspectRatioLabel(width, height),
          });
        };
        img.onerror = () => resolve({});
        img.src = objectUrl;
      });
    }

    // Video inspection via offscreen HTMLVideoElement
    return await new Promise<LocalMediaInspection>((resolve) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      video.muted = true;
      video.playsInline = true;

      let settled = false;
      const finish = (result: LocalMediaInspection) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        try {
          video.pause();
          video.removeAttribute("src");
          video.load();
        } catch {
          // ignore
        }
        resolve(result);
      };

      const timer = window.setTimeout(() => finish({}), 4500);

      video.onloadedmetadata = () => {
        const durationSec =
          Number.isFinite(video.duration) && video.duration > 0
            ? Math.round(video.duration * 10) / 10
            : undefined;
        const width = video.videoWidth > 0 ? video.videoWidth : undefined;
        const height = video.videoHeight > 0 ? video.videoHeight : undefined;
        const vAny = video as unknown as {
          mozHasAudio?: boolean;
          webkitAudioDecodedByteCount?: number;
          audioTracks?: { length: number };
        };
        const hasAudio =
          typeof vAny.mozHasAudio === "boolean"
            ? vAny.mozHasAudio
            : vAny.audioTracks
              ? vAny.audioTracks.length > 0
              : typeof vAny.webkitAudioDecodedByteCount === "number"
                ? vAny.webkitAudioDecodedByteCount > 0 || true
                : true;

        finish({
          durationSec,
          width,
          height,
          aspectRatio: inferAspectRatioLabel(width, height),
          hasAudio,
        });
      };

      video.onerror = () => finish({});
      video.src = objectUrl;
      video.load();
    });
  } catch {
    return {};
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export type ExtractedCodeVideoRef = {
  refId: string;
  title: string;
  spec: CodeVideoSpec;
  totalDurationSec: number;
  sceneSummary: string;
};

/**
 * Extracts all valid ```yfactory-video specs from assistant turns in a conversation
 * so Video Edit mode can reference and edit them directly.
 */
export function extractCodeVideoSpecsFromMessages(
  messages: ReadonlyArray<{ role: string; text: string }>,
): ExtractedCodeVideoRef[] {
  const results: ExtractedCodeVideoRef[] = [];
  const fenceRe = /```(?:yfactory-video|yfactory_video|code-video)\s*\n([\s\S]*?)```/gi;
  let idx = 0;

  for (const msg of messages) {
    if (msg.role !== "assistant" || !msg.text) continue;
    fenceRe.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = fenceRe.exec(msg.text)) !== null) {
      const parsed = parseCodeVideoSpec(match[1] ?? "");
      if (!parsed.ok) continue;
      const spec = parsed.spec;
      const totalDurationSec =
        Math.round(
          spec.scenes.reduce((acc, s) => acc + (s.durationSec || 3), 0) * 10,
        ) / 10;
      const sceneParts = spec.scenes
        .slice(0, 8)
        .map((s, sIdx) => `${s.id || `s${sIdx + 1}`}:${(s.durationSec || 3).toFixed(1)}s`);
      results.push({
        refId: `code-video:${idx}`,
        title: spec.title || `Code Video ${idx + 1}`,
        spec,
        totalDurationSec,
        sceneSummary: `${spec.scenes.length} scenes [${sceneParts.join(", ")}]`,
      });
      idx += 1;
    }
  }

  return results;
}

/**
 * Builds a compact `[Attached Media Metadata]` system block so the AI trims,
 * speeds, filters, and times captions accurately without guessing clip durations.
 */
export function buildAttachedMediaMetadataContext(
  items: ReadonlyArray<InspectedMediaMetadata>,
): string {
  if (items.length === 0) return "";
  const lines = ["[Attached Media Metadata]"];

  for (const item of items.slice(0, 12)) {
    const parts: string[] = [item.kind];
    if (typeof item.durationSec === "number" && item.durationSec > 0) {
      parts.push(`duration=${item.durationSec.toFixed(1)}s`);
    }
    if (item.width && item.height) {
      parts.push(`${item.width}x${item.height}`);
    }
    if (item.aspectRatio) {
      parts.push(`aspect=${item.aspectRatio}`);
    }
    if (item.kind === "video" && typeof item.hasAudio === "boolean") {
      parts.push(`audio=${item.hasAudio ? "yes" : "no"}`);
    }
    if (item.sceneSummary) {
      parts.push(item.sceneSummary);
    }
    lines.push(`- ${item.refId} ("${item.name}"): ${parts.join(", ")}`);
  }

  lines.push(
    `Use these exact refIds, durations, and aspect ratios when trimming, splitting, adjusting speed/audio, or timing textOverlays in \`\`\`yfactory-edit.`,
  );
  return lines.join("\n");
}

/**
 * Converts inspected conversation media items into ChatVideoEditMediaSource entries
 * usable by buildProjectFromAiEditPlan.
 */
export function toChatVideoEditSources(
  items: ReadonlyArray<InspectedMediaMetadata>,
): ChatVideoEditMediaSource[] {
  const sources: ChatVideoEditMediaSource[] = [];
  for (const item of items) {
    if (item.kind === "code-video" && item.codeVideoSpec) {
      sources.push({
        id: item.refId,
        kind: "code-video",
        url: "",
        label: item.name,
        durationSec: item.durationSec,
        codeVideoSpec: item.codeVideoSpec,
      });
    } else if (item.url) {
      sources.push({
        id: item.refId,
        kind: item.kind === "video" ? "video" : "image",
        url: item.url,
        label: item.name,
        durationSec: item.durationSec,
      });
    }
  }
  return sources;
}
