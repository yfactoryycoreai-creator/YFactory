import {
  listRemoteMcpTools,
  type RemoteMcpServerConfig,
} from "@/lib/mcp/remoteMcpClient";
import type { McpToolDefinition } from "@/lib/mcpApi";
import { upsertRemoteJob } from "@/lib/memory/memoryService";
import type { RemoteJobStatus, RemoteJobType } from "@/lib/memory/db";

export type GoogleFlowCapabilityGroup =
  | "video"
  | "image"
  | "character"
  | "scene"
  | "other";

export type GoogleFlowCapabilitiesResult = {
  totalTools: number;
  tools: McpToolDefinition[];
  groups: Record<GoogleFlowCapabilityGroup, McpToolDefinition[]>;
  counts: Record<GoogleFlowCapabilityGroup, number>;
};

export type NormalizedMcpLink = {
  label: string;
  url: string;
};

export type NormalizedMcpMediaOutput = {
  images: string[];
  videos: string[];
  links: NormalizedMcpLink[];
  pendingJobId?: string;
  summaryText: string;
};

type ServerTagLike = {
  presetId?: string | null;
  catalogId?: string | null;
  isGoogleFlow?: boolean;
};

/**
 * Identifies whether a stored MCP server represents a Google Flow connector.
 */
export function isGoogleFlowServer(server: ServerTagLike | null | undefined): boolean {
  if (!server) return false;
  return (
    server.isGoogleFlow === true ||
    server.presetId === "google_flow" ||
    server.catalogId === "google_flow_mcp"
  );
}

/**
 * Heuristically categorizes discovered MCP tools without hardcoding brittle names
 * so any compliant Google Flow Remote MCP server implementation works seamlessly.
 */
export function categorizeGoogleFlowTools(
  tools: ReadonlyArray<McpToolDefinition>,
): GoogleFlowCapabilitiesResult {
  const groups: Record<GoogleFlowCapabilityGroup, McpToolDefinition[]> = {
    video: [],
    image: [],
    character: [],
    scene: [],
    other: [],
  };

  for (const tool of tools) {
    const hay = `${tool.name} ${tool.description || ""}`.toLowerCase();
    if (/\b(video|clip|motion|animate|veo|render_video|i2v|t2v|mp4|film)\b/.test(hay)) {
      groups.video.push(tool);
    } else if (/\b(character|persona|avatar|cast|actor|portrait|identity)\b/.test(hay)) {
      groups.character.push(tool);
    } else if (/\b(scene|shot|storyboard|frame|camera|sequence|stage)\b/.test(hay)) {
      groups.scene.push(tool);
    } else if (/\b(image|img|photo|picture|imagen|draw|generate_image|upscale)\b/.test(hay)) {
      groups.image.push(tool);
    } else {
      groups.other.push(tool);
    }
  }

  return {
    totalTools: tools.length,
    tools: [...tools],
    groups,
    counts: {
      video: groups.video.length,
      image: groups.image.length,
      character: groups.character.length,
      scene: groups.scene.length,
      other: groups.other.length,
    },
  };
}

/**
 * Connects to a user's Google Flow Remote MCP endpoint and returns categorized tools.
 */
export async function discoverGoogleFlowCapabilities(
  server: RemoteMcpServerConfig,
  signal?: AbortSignal,
): Promise<GoogleFlowCapabilitiesResult> {
  const tools = await listRemoteMcpTools(server, signal);
  return categorizeGoogleFlowTools(tools);
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)(\?[^#\s]*)?(#[^\s]*)?$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov)(\?[^#\s]*)?(#[^\s]*)?$/i;
const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const URL_EXTRACT_RE = /https:\/\/[^\s"'<>)\]]+/gi;

const PENDING_STATUS_VALUES = new Set([
  "queued",
  "pending",
  "processing",
  "running",
  "in_progress",
  "in-progress",
  "started",
  "creating",
  "rendering",
]);

/**
 * Strict URL sanitizer allowing only `https://` URLs (or safe base64 image data URIs when allowed).
 * Blocks `javascript:`, `vbscript:`, `file:`, `data:text/html`, and arbitrary schemes.
 */
export function sanitizeMediaUrl(
  raw: unknown,
  options?: { allowDataImage?: boolean },
): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/[.,;]+$/, "");
  if (!trimmed) return null;

  if (options?.allowDataImage && SAFE_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function classifyAndPushUrl(
  rawUrl: string,
  images: Set<string>,
  videos: Set<string>,
  links: Map<string, NormalizedMcpLink>,
  fallbackLabel?: string,
  explicitKind?: "image" | "video" | "link",
): void {
  const clean = sanitizeMediaUrl(rawUrl, { allowDataImage: explicitKind === "image" });
  if (!clean) return;

  if (explicitKind === "video" || VIDEO_EXT_RE.test(clean)) {
    videos.add(clean);
    return;
  }
  if (
    explicitKind === "image" ||
    clean.startsWith("data:image/") ||
    IMAGE_EXT_RE.test(clean)
  ) {
    images.add(clean);
    return;
  }
  if (!links.has(clean)) {
    let label = fallbackLabel?.trim() || "";
    if (!label) {
      try {
        label = new URL(clean).hostname;
      } catch {
        label = "Open Link";
      }
    }
    links.set(clean, { label: label.slice(0, 48), url: clean });
  }
}

function inferJobTypeFromPayload(
  obj: Record<string, unknown>,
  hasVideo: boolean,
  hasImage: boolean,
): RemoteJobType {
  const hint = `${obj.jobType ?? ""} ${obj.type ?? ""} ${obj.mediaType ?? ""} ${obj.kind ?? ""}`.toLowerCase();
  if (hint.includes("video") || hasVideo) return "video";
  if (hint.includes("image") || hasImage) return "image";
  return "video";
}

function detectPendingJob(obj: Record<string, unknown>): {
  jobId: string;
  status: RemoteJobStatus;
  jobType: RemoteJobType;
} | null {
  const rawId =
    (typeof obj.jobId === "string" && obj.jobId.trim()) ||
    (typeof obj.job_id === "string" && obj.job_id.trim()) ||
    (typeof obj.operationId === "string" && obj.operationId.trim()) ||
    (typeof obj.operation_id === "string" && obj.operation_id.trim()) ||
    (typeof obj.taskId === "string" && obj.taskId.trim()) ||
    "";
  if (!rawId) return null;

  const rawStatus =
    typeof obj.status === "string" ? obj.status.trim().toLowerCase() : "";
  const explicitlyNotDone = obj.done === false;
  const isPending = explicitlyNotDone || PENDING_STATUS_VALUES.has(rawStatus);
  if (!isPending) return null;

  const mappedStatus: RemoteJobStatus =
    rawStatus === "processing" ||
    rawStatus === "running" ||
    rawStatus === "in_progress" ||
    rawStatus === "in-progress" ||
    rawStatus === "rendering"
      ? "processing"
      : "queued";

  return {
    jobId: rawId.slice(0, 120),
    status: mappedStatus,
    jobType: inferJobTypeFromPayload(obj, false, false),
  };
}

function inspectJsonObject(
  node: unknown,
  images: Set<string>,
  videos: Set<string>,
  links: Map<string, NormalizedMcpLink>,
  depth = 0,
): { jobId: string; status: RemoteJobStatus; jobType: RemoteJobType } | null {
  if (!node || typeof node !== "object" || depth > 4) return null;
  if (Array.isArray(node)) {
    let foundJob: { jobId: string; status: RemoteJobStatus; jobType: RemoteJobType } | null =
      null;
    for (const item of node) {
      const candidate = inspectJsonObject(item, images, videos, links, depth + 1);
      if (candidate && !foundJob) foundJob = candidate;
    }
    return foundJob;
  }

  const obj = node as Record<string, unknown>;
  let pendingJob = detectPendingJob(obj);

  const videoFields = ["videoUrl", "video_url", "mp4Url", "clipUrl"];
  for (const field of videoFields) {
    if (typeof obj[field] === "string") {
      classifyAndPushUrl(obj[field] as string, images, videos, links, "Video", "video");
    }
  }

  const imageFields = ["imageUrl", "image_url", "thumbnailUrl", "thumbnail_url", "posterUrl"];
  for (const field of imageFields) {
    if (typeof obj[field] === "string") {
      classifyAndPushUrl(obj[field] as string, images, videos, links, "Image", "image");
    }
  }

  if (typeof obj.mediaUrl === "string") {
    classifyAndPushUrl(obj.mediaUrl, images, videos, links, "Media");
  }
  if (typeof obj.media_url === "string") {
    classifyAndPushUrl(obj.media_url, images, videos, links, "Media");
  }
  if (typeof obj.deepLink === "string") {
    classifyAndPushUrl(obj.deepLink, images, videos, links, "Open in Google Flow", "link");
  }
  if (typeof obj.deep_link === "string") {
    classifyAndPushUrl(obj.deep_link, images, videos, links, "Open in Google Flow", "link");
  }
  if (typeof obj.url === "string") {
    classifyAndPushUrl(obj.url, images, videos, links);
  }

  for (const value of Object.values(obj)) {
    if (value && typeof value === "object") {
      const nestedJob = inspectJsonObject(value, images, videos, links, depth + 1);
      if (nestedJob && !pendingJob) pendingJob = nestedJob;
    }
  }

  return pendingJob;
}

function tryParseJson(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

export type ParseMcpMediaOptions = {
  provider?: string;
  toolName?: string;
  recordRemoteJob?: boolean;
};

/**
 * Normalizes standard MCP `callTool` results (`content[]`) into safe,
 * renderable media previews (`images`, `videos`, `links`) and optionally
 * records pending async generation jobs inside Batch 1's `memoryDb.remoteJobs`.
 */
export function parseMcpMediaResult(
  rawToolResult: {
    contentText?: string;
    rawContent?: Array<Record<string, unknown>>;
    isError?: boolean;
  } | null | undefined,
  options?: ParseMcpMediaOptions,
): NormalizedMcpMediaOutput {
  const images = new Set<string>();
  const videos = new Set<string>();
  const links = new Map<string, NormalizedMcpLink>();
  const summaryParts: string[] = [];
  let pendingJob: { jobId: string; status: RemoteJobStatus; jobType: RemoteJobType } | null =
    null;

  const contentBlocks = Array.isArray(rawToolResult?.rawContent)
    ? rawToolResult!.rawContent!
    : [];

  for (const block of contentBlocks) {
    if (!block || typeof block !== "object") continue;
    const type = typeof block.type === "string" ? block.type : "";

    if (type === "image" && typeof block.data === "string") {
      const mime =
        typeof block.mimeType === "string" &&
        /^image\/(png|jpe?g|webp|gif)$/i.test(block.mimeType.trim())
          ? block.mimeType.trim().toLowerCase()
          : "image/png";
      const dataUrl = `data:${mime};base64,${block.data.trim()}`;
      const safe = sanitizeMediaUrl(dataUrl, { allowDataImage: true });
      if (safe) images.add(safe);
      continue;
    }

    if (type === "resource" && block.resource && typeof block.resource === "object") {
      const res = block.resource as Record<string, unknown>;
      if (typeof res.uri === "string") {
        classifyAndPushUrl(res.uri, images, videos, links, "Resource");
      }
      if (typeof res.text === "string") {
        const parsed = tryParseJson(res.text);
        if (parsed) {
          const j = inspectJsonObject(parsed, images, videos, links);
          if (j && !pendingJob) pendingJob = j;
        }
        const matches = res.text.match(URL_EXTRACT_RE) ?? [];
        for (const m of matches) {
          classifyAndPushUrl(m, images, videos, links);
        }
        if (res.text.trim()) summaryParts.push(res.text.trim());
      }
      continue;
    }

    if (type === "text" && typeof block.text === "string") {
      const text = block.text.trim();
      if (!text) continue;
      summaryParts.push(text);
      const parsed = tryParseJson(text);
      if (parsed) {
        const j = inspectJsonObject(parsed, images, videos, links);
        if (j && !pendingJob) pendingJob = j;
      }
      const matches = text.match(URL_EXTRACT_RE) ?? [];
      for (const m of matches) {
        classifyAndPushUrl(m, images, videos, links);
      }
    }
  }

  // Fallback inspection if only `contentText` was provided
  if (contentBlocks.length === 0 && typeof rawToolResult?.contentText === "string") {
    const text = rawToolResult.contentText.trim();
    if (text) {
      summaryParts.push(text);
      const parsed = tryParseJson(text);
      if (parsed) {
        const j = inspectJsonObject(parsed, images, videos, links);
        if (j && !pendingJob) pendingJob = j;
      }
      const matches = text.match(URL_EXTRACT_RE) ?? [];
      for (const m of matches) {
        classifyAndPushUrl(m, images, videos, links);
      }
    }
  }

  const shouldRecordJob =
    pendingJob &&
    options?.recordRemoteJob !== false &&
    !rawToolResult?.isError;

  if (shouldRecordJob && pendingJob) {
    const provider = options?.provider || "google_flow_mcp";
    const jobType = inferJobTypeFromPayload(
      { jobType: pendingJob.jobType },
      videos.size > 0,
      images.size > 0,
    );
    // Fire-and-forget write into Batch 1's local Dexie `memoryDb.remoteJobs`.
    // Never stores credentials or raw auth headers.
    void upsertRemoteJob({
      id: `${provider}_${pendingJob.jobId}`,
      provider,
      jobType,
      externalJobId: pendingJob.jobId,
      status: pendingJob.status,
      payloadJson: JSON.stringify({
        toolName: options?.toolName ?? "mcp_tool",
        source: provider,
        recordedAt: Date.now(),
      }),
    }).catch(() => {
      // Non-fatal if IndexedDB is unavailable in private/restricted webviews
    });
  }

  return {
    images: Array.from(images),
    videos: Array.from(videos),
    links: Array.from(links.values()),
    pendingJobId: pendingJob?.jobId,
    summaryText: summaryParts.join("\n").trim().slice(0, 1200),
  };
}

export function hasRichMcpMedia(output: NormalizedMcpMediaOutput | undefined | null): boolean {
  if (!output) return false;
  return (
    output.images.length > 0 ||
    output.videos.length > 0 ||
    output.links.length > 0 ||
    Boolean(output.pendingJobId)
  );
}
