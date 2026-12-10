import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit as fsLimit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { requireSignedInUid } from "@/lib/e2eeBrowserVault";
import {
  fetchSmartProviderRecommendations,
  type RecommendationPriority,
  type RecommendationTask,
} from "@/lib/providerCenterApi";

export type AgentSectionTarget =
  | "image"
  | "stories"
  | "code"
  | "students"
  | "provider_center";

export type AgentToolName =
  | "generate_image"
  | "story_setup"
  | "code_workspace_task"
  | "student_study_assist"
  | "provider_recommend";

export type AgentTaskStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export type AgentTaskItem = {
  id: string;
  toolName: AgentToolName;
  section: AgentSectionTarget;
  title: string;
  status: AgentTaskStatus;
  progress: number;
  stepLabel: string;
  payload: Record<string, unknown>;
  resultSummary: string | null;
  targetRef: {
    storyId?: string;
    providerId?: string;
    ideSessionId?: string;
  } | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
};

export class AgentTasksApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "AgentTasksApiError";
    this.code = code;
    this.status = status;
  }
}

function tasksCollection(uid: string) {
  if (!firestore) {
    throw new AgentTasksApiError(
      "Firebase Firestore is not configured.",
      "firestore_unavailable",
      500,
    );
  }
  return collection(firestore, "users", uid, "agentTasks");
}

function toMillis(val: unknown, fallback = Date.now()): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  return fallback;
}

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function normalizeTask(id: string, data: DocumentData): AgentTaskItem {
  const createdAt = toMillis(data.createdAt);
  const updatedAt = toMillis(data.updatedAt, createdAt);
  return {
    id,
    toolName: (data.toolName as AgentToolName) ?? "provider_recommend",
    section: (data.section as AgentSectionTarget) ?? "provider_center",
    title: typeof data.title === "string" ? data.title : "Task",
    status: (data.status as AgentTaskStatus) ?? "queued",
    progress: typeof data.progress === "number" ? data.progress : 0,
    stepLabel: typeof data.stepLabel === "string" ? data.stepLabel : "",
    payload:
      data.payload && typeof data.payload === "object"
        ? (data.payload as Record<string, unknown>)
        : {},
    resultSummary:
      typeof data.resultSummary === "string" ? data.resultSummary : null,
    targetRef:
      data.targetRef && typeof data.targetRef === "object"
        ? (data.targetRef as AgentTaskItem["targetRef"])
        : null,
    errorMessage: typeof data.errorMessage === "string" ? data.errorMessage : null,
    createdAt,
    updatedAt,
  };
}

export async function fetchAgentTasks(
  _idToken: string,
): Promise<AgentTaskItem[]> {
  const uid = requireSignedInUid();
  const snap = await getDocs(
    query(tasksCollection(uid), orderBy("updatedAt", "desc"), fsLimit(50)),
  );
  return snap.docs.map((d) => normalizeTask(d.id, d.data()));
}

export async function createClientAgentTask(
  _idToken: string,
  input: {
    toolName: AgentToolName;
    section: AgentSectionTarget;
    title: string;
    status?: AgentTaskStatus;
    progress?: number;
    stepLabel?: string;
    payload?: Record<string, unknown>;
    resultSummary?: string | null;
    targetRef?: AgentTaskItem["targetRef"];
    errorMessage?: string | null;
  },
): Promise<AgentTaskItem> {
  const uid = requireSignedInUid();
  const now = Date.now();
  const ref = doc(tasksCollection(uid));
  const record = stripUndefined({
    toolName: input.toolName,
    section: input.section,
    title: input.title.trim().slice(0, 140),
    status: input.status ?? "queued",
    progress: typeof input.progress === "number" ? input.progress : 0,
    stepLabel: input.stepLabel ?? "",
    payload: input.payload ?? {},
    resultSummary: input.resultSummary ?? null,
    targetRef: input.targetRef ?? null,
    errorMessage: input.errorMessage ?? null,
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(ref, { ...record, serverUpdatedAt: serverTimestamp() });
  return normalizeTask(ref.id, record);
}

export async function patchClientAgentTask(
  _idToken: string,
  taskId: string,
  patch: Partial<{
    status: AgentTaskStatus;
    progress: number;
    stepLabel: string;
    resultSummary: string | null;
    targetRef: AgentTaskItem["targetRef"];
    errorMessage: string | null;
  }>,
): Promise<AgentTaskItem> {
  const uid = requireSignedInUid();
  const ref = doc(tasksCollection(uid), taskId);
  const existing = await getDoc(ref);
  if (!existing.exists()) {
    throw new AgentTasksApiError("Task not found.", "not_found", 404);
  }
  const updates = stripUndefined({ ...patch, updatedAt: Date.now() });
  await updateDoc(ref, { ...updates, serverUpdatedAt: serverTimestamp() });
  const refreshed = await getDoc(ref);
  return normalizeTask(refreshed.id, refreshed.data() ?? {});
}

export async function executeServerAgentToolApi(
  idToken: string,
  toolName: AgentToolName,
  payload: Record<string, unknown>,
): Promise<{ task: AgentTaskItem; data: Record<string, unknown> }> {
  if (toolName === "student_study_assist") {
    const topic = typeof payload.topic === "string" ? payload.topic.trim() : "";
    const subject =
      typeof payload.subject === "string" && payload.subject.trim()
        ? payload.subject.trim()
        : "General";
    const goal =
      typeof payload.goal === "string" && payload.goal.trim()
        ? payload.goal.trim()
        : "Explain & Quiz";
    if (!topic) {
      throw new AgentTasksApiError("Specify a study topic or question.", "invalid_topic", 400);
    }
    const summary = `Prepared study focus for "${topic}" (${subject} — ${goal}). Open the Students tab for visual study tools & interactive quizzes.`;
    const task = await createClientAgentTask(idToken, {
      toolName: "student_study_assist",
      section: "students",
      title: `Study: ${topic.slice(0, 70)}`,
      status: "completed",
      progress: 100,
      stepLabel: `${subject} · ${goal}`,
      payload: { topic, subject, goal },
      resultSummary: summary,
    });
    return { task, data: { ok: true, topic, subject, goal, summary } };
  }

  if (toolName === "provider_recommend") {
    const rawTask = typeof payload.task === "string" ? payload.task : "chat";
    const recTask: RecommendationTask =
      rawTask === "code" || rawTask === "image_generation" || rawTask === "video_generation"
        ? rawTask
        : "chat";
    const rawPrio = typeof payload.priority === "string" ? payload.priority : "balanced";
    const priority: RecommendationPriority =
      rawPrio === "speed" || rawPrio === "cost" ? rawPrio : "balanced";

    const res = await fetchSmartProviderRecommendations(idToken, recTask, priority);
    const top = res.recommendations[0] ?? null;
    const summary = top
      ? `Top recommendation for ${recTask} (${priority}): ${top.providerName} (${top.connectionStatus}${
          top.measuredApiMs ? `, API ${top.measuredApiMs} ms` : ""
        }).`
      : `No provider matched ${recTask}.`;

    const task = await createClientAgentTask(idToken, {
      toolName: "provider_recommend",
      section: "provider_center",
      title: `Provider Check (${recTask})`,
      status: "completed",
      progress: 100,
      stepLabel: top ? `Top: ${top.providerName}` : "No match",
      payload: { task: recTask, priority },
      resultSummary: summary,
      targetRef: top ? { providerId: top.providerId } : null,
    });
    return {
      task,
      data: {
        ok: true,
        summary,
        topProviderId: top?.providerId ?? null,
        recommendations: res.recommendations.slice(0, 4),
      },
    };
  }

  if (toolName === "code_workspace_task") {
    const prompt = typeof payload.prompt === "string" ? payload.prompt.trim() : "";
    const summary =
      "Zero-Server mode is active. Open the Code tab to run direct browser coding turns with your configured AI provider.";
    const task = await createClientAgentTask(idToken, {
      toolName: "code_workspace_task",
      section: "code",
      title: `Code: ${prompt.slice(0, 70) || "Workspace task"}`,
      status: "completed",
      progress: 100,
      stepLabel: "Ready in Browser Code Agent",
      payload: { prompt },
      resultSummary: summary,
    });
    return { task, data: { ok: true, connected: false, summary } };
  }

  throw new AgentTasksApiError(
    `Tool "${toolName}" is handled client-side.`,
    "unsupported_tool",
    400,
  );
}

export async function cancelAgentTaskApi(
  idToken: string,
  taskId: string,
): Promise<AgentTaskItem> {
  return patchClientAgentTask(idToken, taskId, {
    status: "cancelled",
    stepLabel: "Cancelled",
  });
}

export async function retryAgentTaskApi(
  idToken: string,
  taskId: string,
): Promise<{ task: AgentTaskItem; data: Record<string, unknown> }> {
  const uid = requireSignedInUid();
  const snap = await getDoc(doc(tasksCollection(uid), taskId));
  if (!snap.exists()) {
    throw new AgentTasksApiError("Task not found.", "not_found", 404);
  }
  const existing = normalizeTask(snap.id, snap.data());
  return executeServerAgentToolApi(idToken, existing.toolName, existing.payload);
}

export async function deleteAgentTaskApi(
  _idToken: string,
  taskId: string,
): Promise<void> {
  const uid = requireSignedInUid();
  await deleteDoc(doc(tasksCollection(uid), taskId));
}

export async function clearFinishedAgentTasksApi(
  _idToken: string,
): Promise<number> {
  const uid = requireSignedInUid();
  if (!firestore) return 0;
  const snap = await getDocs(tasksCollection(uid));
  const finished = snap.docs.filter((d) => {
    const st = (d.data() as { status?: unknown }).status;
    return st === "completed" || st === "failed" || st === "cancelled";
  });
  let cleared = 0;
  for (let i = 0; i < finished.length; i += 400) {
    const batch = writeBatch(firestore);
    for (const d of finished.slice(i, i + 400)) {
      batch.delete(d.ref);
      cleared += 1;
    }
    await batch.commit();
  }
  return cleared;
}