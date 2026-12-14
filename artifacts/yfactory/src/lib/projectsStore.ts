import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  type DocumentData,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { requireSignedInUid } from "@/lib/e2eeBrowserVault";
import type { ChatImageAttachment } from "@/lib/chatApi";

export type ProjectFileKind = "text" | "image";

export type ProjectFileItem = {
  id: string;
  name: string;
  kind: ProjectFileKind;
  mimeType: string;
  sizeBytes: number;
  contentText?: string;
  dataUrl?: string;
  createdAt: number;
};

export type ProjectRecord = {
  id: string;
  name: string;
  description: string;
  instructions: string;
  files: ProjectFileItem[];
  createdAt: number;
  updatedAt: number;
};

export const MAX_PROJECT_NAME_CHARS = 100;
export const MAX_PROJECT_DESC_CHARS = 800;
export const MAX_PROJECT_INSTRUCTIONS_CHARS = 32_000;
export const MAX_PROJECT_FILES = 20;
export const MAX_PROJECT_TEXT_FILE_BYTES = 120_000;
export const MAX_PROJECT_IMAGE_FILE_BYTES = 220_000;
export const MAX_PROJECT_TOTAL_BYTES = 600_000;

const LOCAL_STORAGE_PREFIX = "yfactory.projects.v1.";

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "json",
  "csv",
  "tsv",
  "xml",
  "yaml",
  "yml",
  "html",
  "htm",
  "css",
  "scss",
  "js",
  "jsx",
  "ts",
  "tsx",
  "mjs",
  "cjs",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "swift",
  "c",
  "cpp",
  "h",
  "hpp",
  "cs",
  "php",
  "sql",
  "sh",
  "bash",
  "zsh",
  "toml",
  "ini",
  "env",
  "log",
  "graphql",
  "vue",
  "svelte",
]);

const IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export type ProjectFileValidationErrorCode =
  | "limit_reached"
  | "unsupported_type"
  | "empty_file"
  | "file_too_large"
  | "project_quota_exceeded"
  | "read_failed";

export class ProjectFileValidationError extends Error {
  constructor(readonly code: ProjectFileValidationErrorCode) {
    super(code);
    this.name = "ProjectFileValidationError";
  }
}

function makeProjectId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `proj_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  return `proj_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function makeProjectFileId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pfile_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  }
  return `pfile_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  return text.length * 2;
}

export function estimateProjectFileBytes(file: ProjectFileItem): number {
  if (file.kind === "image" && file.dataUrl) {
    return utf8ByteLength(file.dataUrl);
  }
  if (file.contentText) {
    return utf8ByteLength(file.contentText);
  }
  return Math.max(0, file.sizeBytes || 0);
}

export function calculateProjectFilesTotalBytes(files: ProjectFileItem[]): number {
  let total = 0;
  for (const f of files) {
    total += estimateProjectFileBytes(f);
  }
  return total;
}

function toMillis(val: unknown, fallback = Date.now()): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  return fallback;
}

function sanitizeProjectFile(raw: unknown): ProjectFileItem | null {
  if (!raw || typeof raw !== "object") return null;
  const f = raw as Record<string, unknown>;
  const kind: ProjectFileKind = f.kind === "image" ? "image" : "text";
  const name =
    typeof f.name === "string" && f.name.trim()
      ? f.name.trim().slice(0, 140)
      : kind === "image"
        ? "image.png"
        : "note.txt";
  const id =
    typeof f.id === "string" && f.id.trim()
      ? f.id.trim().slice(0, 128)
      : makeProjectFileId();
  const mimeType =
    typeof f.mimeType === "string" && f.mimeType.trim()
      ? f.mimeType.trim().slice(0, 80)
      : kind === "image"
        ? "image/jpeg"
        : "text/plain";
  const createdAt = toMillis(f.createdAt);

  if (kind === "image") {
    const dataUrl = typeof f.dataUrl === "string" ? f.dataUrl : "";
    if (!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(dataUrl)) {
      return null;
    }
    const sizeBytes =
      typeof f.sizeBytes === "number" && Number.isFinite(f.sizeBytes) && f.sizeBytes > 0
        ? f.sizeBytes
        : utf8ByteLength(dataUrl);
    return {
      id,
      name,
      kind: "image",
      mimeType,
      sizeBytes,
      dataUrl,
      createdAt,
    };
  }

  const contentText = typeof f.contentText === "string" ? f.contentText : "";
  const sizeBytes =
    typeof f.sizeBytes === "number" && Number.isFinite(f.sizeBytes) && f.sizeBytes >= 0
      ? f.sizeBytes
      : utf8ByteLength(contentText);
  return {
    id,
    name,
    kind: "text",
    mimeType,
    sizeBytes,
    contentText,
    createdAt,
  };
}

function sanitizeProjectRecord(id: string, data: DocumentData): ProjectRecord {
  const createdAt = toMillis(data.createdAt);
  const updatedAt = toMillis(data.updatedAt, createdAt);
  const name =
    typeof data.name === "string" && data.name.trim()
      ? data.name.replace(/\s+/g, " ").trim().slice(0, MAX_PROJECT_NAME_CHARS)
      : "Untitled Project";
  const description =
    typeof data.description === "string"
      ? data.description.trim().slice(0, MAX_PROJECT_DESC_CHARS)
      : "";
  const instructions =
    typeof data.instructions === "string"
      ? data.instructions.slice(0, MAX_PROJECT_INSTRUCTIONS_CHARS)
      : "";
  const rawFiles = Array.isArray(data.files) ? data.files : [];
  const files: ProjectFileItem[] = [];
  for (const item of rawFiles.slice(0, MAX_PROJECT_FILES)) {
    const clean = sanitizeProjectFile(item);
    if (clean) files.push(clean);
  }
  return {
    id,
    name,
    description,
    instructions,
    files,
    createdAt,
    updatedAt,
  };
}

function storageKeyForUid(uid: string | null | undefined): string {
  return `${LOCAL_STORAGE_PREFIX}${uid || "guest"}`;
}

export function readLocalProjects(uid: string | null | undefined): ProjectRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKeyForUid(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list: ProjectRecord[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : makeProjectId();
      list.push(sanitizeProjectRecord(id, obj));
    }
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function writeLocalProjects(
  uid: string | null | undefined,
  projects: ProjectRecord[],
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKeyForUid(uid), JSON.stringify(projects));
  } catch {
    // Ignore localStorage quota failures; Firestore remains primary when signed in
  }
}

function projectsCollection(uid: string) {
  if (!firestore) return null;
  return collection(firestore, "users", uid, "projects");
}

function serializeProjectForFirestore(project: ProjectRecord): Record<string, unknown> {
  return {
    name: project.name.trim().slice(0, MAX_PROJECT_NAME_CHARS),
    description: project.description.trim().slice(0, MAX_PROJECT_DESC_CHARS),
    instructions: project.instructions.slice(0, MAX_PROJECT_INSTRUCTIONS_CHARS),
    files: project.files.slice(0, MAX_PROJECT_FILES).map((f) =>
      f.kind === "image"
        ? {
            id: f.id,
            name: f.name,
            kind: "image",
            mimeType: f.mimeType,
            sizeBytes: f.sizeBytes,
            dataUrl: f.dataUrl ?? "",
            createdAt: f.createdAt,
          }
        : {
            id: f.id,
            name: f.name,
            kind: "text",
            mimeType: f.mimeType,
            sizeBytes: f.sizeBytes,
            contentText: f.contentText ?? "",
            createdAt: f.createdAt,
          },
    ),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    serverUpdatedAt: serverTimestamp(),
  };
}

export async function listProjects(uid?: string | null): Promise<ProjectRecord[]> {
  const local = readLocalProjects(uid);
  let resolvedUid = uid ?? null;
  if (!resolvedUid) {
    try {
      resolvedUid = requireSignedInUid();
    } catch {
      return local;
    }
  }
  const col = projectsCollection(resolvedUid);
  if (!col) return local;

  try {
    const snap = await getDocs(query(col, orderBy("updatedAt", "desc")));
    const remote = snap.docs.map((d) => sanitizeProjectRecord(d.id, d.data()));
    // Merge remote with any local-only records that haven't synced yet
    const byId = new Map<string, ProjectRecord>();
    for (const r of remote) byId.set(r.id, r);
    for (const l of local) {
      const existing = byId.get(l.id);
      if (!existing || l.updatedAt > existing.updatedAt) {
        byId.set(l.id, l);
      }
    }
    const merged = Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    writeLocalProjects(resolvedUid, merged);
    return merged;
  } catch {
    return local;
  }
}

export async function createProject(
  uid: string | null | undefined,
  input: {
    name: string;
    description?: string;
    instructions?: string;
    files?: ProjectFileItem[];
  },
): Promise<ProjectRecord> {
  const now = Date.now();
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, MAX_PROJECT_NAME_CHARS);
  if (!name) {
    throw new Error("Project name is required");
  }
  const record: ProjectRecord = {
    id: makeProjectId(),
    name,
    description: (input.description ?? "").trim().slice(0, MAX_PROJECT_DESC_CHARS),
    instructions: (input.instructions ?? "").slice(0, MAX_PROJECT_INSTRUCTIONS_CHARS),
    files: (input.files ?? []).slice(0, MAX_PROJECT_FILES),
    createdAt: now,
    updatedAt: now,
  };

  const current = readLocalProjects(uid);
  const next = [record, ...current.filter((p) => p.id !== record.id)];
  writeLocalProjects(uid, next);

  const col = uid ? projectsCollection(uid) : null;
  if (col) {
    try {
      await setDoc(doc(col, record.id), serializeProjectForFirestore(record));
    } catch {
      // Kept in localStorage so user never loses work offline
    }
  }
  return record;
}

export async function updateProject(
  uid: string | null | undefined,
  projectId: string,
  patch: Partial<Pick<ProjectRecord, "name" | "description" | "instructions" | "files">>,
): Promise<ProjectRecord> {
  const current = readLocalProjects(uid);
  const existing = current.find((p) => p.id === projectId);
  const now = Date.now();
  const updated: ProjectRecord = {
    id: projectId,
    name: (patch.name !== undefined ? patch.name : existing?.name ?? "Untitled Project")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_PROJECT_NAME_CHARS) || "Untitled Project",
    description: (patch.description !== undefined ? patch.description : existing?.description ?? "")
      .trim()
      .slice(0, MAX_PROJECT_DESC_CHARS),
    instructions: (
      patch.instructions !== undefined ? patch.instructions : existing?.instructions ?? ""
    ).slice(0, MAX_PROJECT_INSTRUCTIONS_CHARS),
    files: (patch.files !== undefined ? patch.files : existing?.files ?? []).slice(
      0,
      MAX_PROJECT_FILES,
    ),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  const next = [updated, ...current.filter((p) => p.id !== projectId)].sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
  writeLocalProjects(uid, next);

  const col = uid ? projectsCollection(uid) : null;
  if (col) {
    try {
      await setDoc(doc(col, projectId), serializeProjectForFirestore(updated));
    } catch {
      // Kept in localStorage
    }
  }
  return updated;
}

export async function deleteProject(
  uid: string | null | undefined,
  projectId: string,
): Promise<void> {
  const current = readLocalProjects(uid);
  writeLocalProjects(
    uid,
    current.filter((p) => p.id !== projectId),
  );
  const col = uid ? projectsCollection(uid) : null;
  if (col) {
    try {
      await deleteDoc(doc(col, projectId));
    } catch {
      // Already removed locally
    }
  }
}

async function compressImageFileForProject(file: File): Promise<{
  dataUrl: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  sizeBytes: number;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image_load_failed"));
      el.src = objectUrl;
    });

    const maxDim = 1024;
    let width = img.naturalWidth || img.width || 1;
    let height = img.naturalHeight || img.height || 1;
    if (width > maxDim || height > maxDim) {
      const scale = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas_unavailable");
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.78, 0.62, 0.48];
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL("image/jpeg", q);
      const bytes = utf8ByteLength(dataUrl);
      if (bytes <= MAX_PROJECT_IMAGE_FILE_BYTES) {
        return { dataUrl, mimeType: "image/jpeg", sizeBytes: bytes };
      }
    }
    throw new ProjectFileValidationError("file_too_large");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareProjectFileUpload(
  file: File,
  existingFiles: ProjectFileItem[],
): Promise<ProjectFileItem> {
  if (existingFiles.length >= MAX_PROJECT_FILES) {
    throw new ProjectFileValidationError("limit_reached");
  }
  if (file.size <= 0) {
    throw new ProjectFileValidationError("empty_file");
  }

  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const isImage =
    IMAGE_MIME_TYPES.has(file.type.toLowerCase()) ||
    (!file.type && ["jpg", "jpeg", "png", "webp", "gif"].includes(ext));
  const isText =
    file.type.startsWith("text/") ||
    file.type === "application/json" ||
    file.type === "application/xml" ||
    file.type === "application/javascript" ||
    TEXT_EXTENSIONS.has(ext);

  const currentTotal = calculateProjectFilesTotalBytes(existingFiles);

  if (isImage) {
    let compressed: {
      dataUrl: string;
      mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
      sizeBytes: number;
    };
    try {
      compressed = await compressImageFileForProject(file);
    } catch (err) {
      if (err instanceof ProjectFileValidationError) throw err;
      throw new ProjectFileValidationError("read_failed");
    }
    if (currentTotal + compressed.sizeBytes > MAX_PROJECT_TOTAL_BYTES) {
      throw new ProjectFileValidationError("project_quota_exceeded");
    }
    return {
      id: makeProjectFileId(),
      name: file.name.trim().slice(0, 140) || "reference.jpg",
      kind: "image",
      mimeType: compressed.mimeType,
      sizeBytes: compressed.sizeBytes,
      dataUrl: compressed.dataUrl,
      createdAt: Date.now(),
    };
  }

  if (!isText) {
    throw new ProjectFileValidationError("unsupported_type");
  }

  if (file.size > MAX_PROJECT_TEXT_FILE_BYTES) {
    throw new ProjectFileValidationError("file_too_large");
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new ProjectFileValidationError("read_failed");
  }

  if (!text.trim()) {
    throw new ProjectFileValidationError("empty_file");
  }

  const bytes = utf8ByteLength(text);
  if (bytes > MAX_PROJECT_TEXT_FILE_BYTES) {
    throw new ProjectFileValidationError("file_too_large");
  }
  if (currentTotal + bytes > MAX_PROJECT_TOTAL_BYTES) {
    throw new ProjectFileValidationError("project_quota_exceeded");
  }

  return {
    id: makeProjectFileId(),
    name: file.name.trim().slice(0, 140) || "document.txt",
    kind: "text",
    mimeType: file.type || "text/plain",
    sizeBytes: bytes,
    contentText: text,
    createdAt: Date.now(),
  };
}

export function createProjectTextNote(
  title: string,
  content: string,
  existingFiles: ProjectFileItem[],
): ProjectFileItem {
  if (existingFiles.length >= MAX_PROJECT_FILES) {
    throw new ProjectFileValidationError("limit_reached");
  }
  const cleanContent = content.trim();
  if (!cleanContent) {
    throw new ProjectFileValidationError("empty_file");
  }
  const bytes = utf8ByteLength(cleanContent);
  if (bytes > MAX_PROJECT_TEXT_FILE_BYTES) {
    throw new ProjectFileValidationError("file_too_large");
  }
  const currentTotal = calculateProjectFilesTotalBytes(existingFiles);
  if (currentTotal + bytes > MAX_PROJECT_TOTAL_BYTES) {
    throw new ProjectFileValidationError("project_quota_exceeded");
  }
  const cleanName = title.trim().slice(0, 140) || "Note.md";
  return {
    id: makeProjectFileId(),
    name: cleanName.includes(".") ? cleanName : `${cleanName}.md`,
    kind: "text",
    mimeType: "text/markdown",
    sizeBytes: bytes,
    contentText: cleanContent,
    createdAt: Date.now(),
  };
}

/**
 * Builds the project-level system context block (instructions + knowledge files)
 * injected into every model turn for conversations belonging to a Project.
 */
export function buildProjectSystemContext(project: ProjectRecord | null): {
  systemBlock: string;
  referenceImages: ChatImageAttachment[];
} {
  if (!project) {
    return { systemBlock: "", referenceImages: [] };
  }

  const parts: string[] = [];
  const headerLines = [`[ACTIVE PROJECT: ${project.name}]`];
  if (project.description.trim()) {
    headerLines.push(`Project Goal: ${project.description.trim()}`);
  }
  parts.push(headerLines.join("\n"));

  if (project.instructions.trim()) {
    parts.push(
      `[PROJECT INSTRUCTIONS — FOLLOW THESE FOR THIS CONVERSATION]\n${project.instructions.trim()}`,
    );
  }

  const textFiles = project.files.filter(
    (f) => f.kind === "text" && (f.contentText?.trim().length ?? 0) > 0,
  );
  if (textFiles.length > 0) {
    const fileBlocks = textFiles.map(
      (f) => `--- File: ${f.name} ---\n${f.contentText ?? ""}`,
    );
    parts.push(
      `[PROJECT KNOWLEDGE FILES (${textFiles.length})]\n${fileBlocks.join("\n\n")}`,
    );
  }

  const referenceImages: ChatImageAttachment[] = [];
  const imageFiles = project.files.filter(
    (f) => f.kind === "image" && typeof f.dataUrl === "string" && f.dataUrl.startsWith("data:image/"),
  );
  if (imageFiles.length > 0) {
    parts.push(
      `[PROJECT REFERENCE IMAGES (${imageFiles.length})]: ${imageFiles
        .map((img) => img.name)
        .join(", ")}`,
    );
    for (const img of imageFiles.slice(0, 2)) {
      const mime = (
        IMAGE_MIME_TYPES.has(img.mimeType) ? img.mimeType : "image/jpeg"
      ) as ChatImageAttachment["mimeType"];
      referenceImages.push({
        mimeType: mime,
        dataUrl: img.dataUrl!,
      });
    }
  }

  return {
    systemBlock: parts.join("\n\n"),
    referenceImages,
  };
}
