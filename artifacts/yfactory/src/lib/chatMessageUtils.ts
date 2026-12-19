import type { StoredChatProgressStep, StoredChatSource } from './chatApi';
import type { UnifiedToolCall } from './ai/toolProtocol';

export type ChatProgressStepStatus = StoredChatProgressStep['status'];
export type ChatProgressStepKind = NonNullable<StoredChatProgressStep['kind']>;
export type ChatProgressStep = StoredChatProgressStep;

export type ChatProgressStage =
  | 'understanding'
  | 'analyzing'
  | 'executing'
  | 'generating'
  | 'building_files'
  | 'reviewing'
  | 'done';

export function isSafeExternalUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const TRAILING_PUNCT_CHARS = new Set([
  '.',
  ',',
  ';',
  ':',
  '!',
  '?',
  ')',
  ']',
  '}',
  "'",
  '"',
  '»',
  '”',
]);

function stripTrailingPunctuation(url: string): string {
  let end = url.length;
  while (end > 0 && TRAILING_PUNCT_CHARS.has(url[end - 1]!)) {
    end -= 1;
  }
  return url.slice(0, end);
}

/**
 * Extracts ONLY real, valid http(s) sources actually present in an assistant's
 * reply (markdown links and bare URLs). Never invents sources.
 */
export function extractRealSourcesFromText(text: string): StoredChatSource[] {
  if (!text || !text.trim()) return [];
  const byUrl = new Map<string, StoredChatSource>();

  const register = (rawUrl: string, label?: string) => {
    const cleaned = stripTrailingPunctuation(rawUrl.trim());
    if (!isSafeExternalUrl(cleaned)) return;
    let normalized = cleaned;
    let domain = '';
    try {
      const parsed = new URL(cleaned);
      normalized = parsed.toString();
      domain = parsed.hostname.replace(/^www\./i, '');
    } catch {
      return;
    }
    const cleanLabel = (label ?? '').replace(/\s+/g, ' ').trim();
    const existing = byUrl.get(normalized);
    if (!existing) {
      byUrl.set(normalized, {
        title: cleanLabel || domain || normalized,
        url: normalized,
        domain: domain || undefined,
      });
    } else if (
      cleanLabel &&
      (existing.title === existing.domain || existing.title === existing.url)
    ) {
      byUrl.set(normalized, { ...existing, title: cleanLabel });
    }
  };

  const mdLinkRegex = /\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)<>]+)\)/gi;
  let match: RegExpExecArray | null;
  while ((match = mdLinkRegex.exec(text)) !== null) {
    if (match[2]) register(match[2], match[1]);
  }

  const bareUrlRegex = /(?:^|[\s(«"'\[])((?:https?:\/\/)[^\s<>)\]"'»]+)/gi;
  while ((match = bareUrlRegex.exec(text)) !== null) {
    if (match[1]) register(match[1]);
  }

  return Array.from(byUrl.values()).slice(0, 24);
}

/**
 * Hides internal yfactory-file / yfactory-action / mcp-call fenced blocks
 * cleanly during live streaming so the user never sees raw JSON payloads.
 */
export function stripStreamingActionBlocks(raw: string): string {
  if (!raw) return '';
  let out = raw.replace(
    /```(?:yfactory-file|yfactory-action|yfactory-mcp)\b[\s\S]*?```/gi,
    '',
  );
  // Hide completed internal memory/MCP XML tags
  out = out.replace(/<yfactory_memory_op\b[^>]*>[\s\S]*?<\/yfactory_memory_op>/gi, '');
  out = out.replace(/<yfactory_mcp_call\b[^>]*>[\s\S]*?<\/yfactory_mcp_call>/gi, '');
  // Hide an incomplete opening fenced action/file block or XML tag while still streaming
  const partialFenceIdx = out.search(/```(?:yfactory-file|yfactory-action|yfactory-mcp)\b/i);
  if (partialFenceIdx >= 0) {
    out = out.slice(0, partialFenceIdx);
  }
  const partialTagIdx = out.search(/<(?:yfactory_memory_op|yfactory_mcp_call)\b/i);
  if (partialTagIdx >= 0) {
    out = out.slice(0, partialTagIdx);
  }
  return out.trim();
}

type StepDef = {
  id: string;
  rank: number;
  kind: ChatProgressStepKind;
  label: string;
  detail?: string;
};

export function buildChatProgressSteps(input: {
  locale: string;
  hasAttachments: boolean;
  isAgentTask: boolean;
  willCreateFile?: boolean;
  stage: ChatProgressStage;
  failed?: boolean;
  cancelled?: boolean;
  attachmentNames?: string[];
  createdFileNames?: string[];
  modelName?: string;
}): ChatProgressStep[] {
  const lower = (input.locale || 'en').toLowerCase();
  const isAr = lower.startsWith('ar');
  const isFr = lower.startsWith('fr');

  const defs: StepDef[] = [
    {
      id: 'understanding',
      rank: 0,
      kind: 'think',
      label: isAr
        ? 'فهم الطلب وتحديد خطة العمل'
        : isFr
          ? 'Analyse de la demande et planification'
          : 'Understanding request & planning workflow',
      detail: input.modelName
        ? isAr
          ? `النموذج المستخدم: ${input.modelName}`
          : `Model: ${input.modelName}`
        : undefined,
    },
  ];

  if (input.hasAttachments) {
    const names = (input.attachmentNames ?? []).slice(0, 4).join('، ');
    defs.push({
      id: 'analyzing',
      rank: 1,
      kind: 'file',
      label: isAr
        ? 'قراءة وتحليل المرفقات والسياق'
        : isFr
          ? 'Lecture et analyse des pièces jointes'
          : 'Reading & analyzing attachments',
      detail: names
        ? isAr
          ? `الملفات المقروءة: ${names}`
          : `Files read: ${names}`
        : undefined,
    });
  }

  if (input.isAgentTask) {
    defs.push({
      id: 'executing',
      rank: 2,
      kind: 'tool',
      label: isAr
        ? 'تجهيز الأدوات وتنفيذ المهمة'
        : isFr
          ? 'Sélection des outils et exécution'
          : 'Running tools & executing task',
    });
  }

  defs.push({
    id: 'generating',
    rank: 3,
    kind: 'think',
    label: isAr
      ? 'صياغة المحتوى والنتيجة النهائية'
      : isFr
        ? 'Rédaction du contenu et de la réponse'
        : 'Drafting structured content & answer',
  });

  if (input.willCreateFile || (input.createdFileNames && input.createdFileNames.length > 0)) {
    const fileNames = (input.createdFileNames ?? []).join('، ');
    defs.push({
      id: 'building_files',
      rank: 4,
      kind: 'build',
      label: isAr
        ? 'إنشاء وتجهيز الملفات القابلة للتنزيل'
        : isFr
          ? 'Génération des fichiers téléchargeables'
          : 'Building downloadable files',
      detail: fileNames
        ? isAr
          ? `الملفات المُنشأة: ${fileNames}`
          : `Created files: ${fileNames}`
        : isAr
          ? 'جارٍ تحويل المحتوى إلى ملف حقيقي محفوظ في المحادثة...'
          : 'Packaging file and attaching to conversation...',
    });
  }

  defs.push({
    id: 'reviewing',
    rank: 5,
    kind: 'review',
    label: isAr
      ? 'مراجعة المخرجات وتأكيد الجاهزية'
      : isFr
        ? 'Vérification finale du résultat'
        : 'Final verification & delivery',
  });

  const stageOrder: Record<ChatProgressStage, number> = {
    understanding: 0,
    analyzing: 1,
    executing: 2,
    generating: 3,
    building_files: 4,
    reviewing: 5,
    done: 6,
  };
  const currentRank = stageOrder[input.stage];

  return defs.map((def) => {
    let status: ChatProgressStepStatus;
    if (input.stage === 'done') {
      status = 'completed';
    } else if (def.rank < currentRank) {
      status = 'completed';
    } else if (def.rank === currentRank) {
      status = input.cancelled
        ? 'cancelled'
        : input.failed
          ? 'failed'
          : 'running';
    } else {
      status = 'pending';
    }
    return {
      id: def.id,
      label: def.label,
      kind: def.kind,
      status,
      ...(def.detail ? { detail: def.detail } : {}),
    };
  });
}

/* ==================== LIVE EXECUTION TIMELINE HELPERS ==================== */

/**
 * Maximum number of steps emitted for any NEW live operation (Chat or Book
 * Publisher). Historical conversations may hold up to 24 steps per message
 * and are never truncated by these helpers.
 */
export const MAX_LIVE_EXECUTION_STEPS = 6;

const MAX_STEP_ID_LEN = 64;
const MAX_STEP_LABEL_LEN = 180;
const MAX_STEP_DETAIL_LEN = 500;

export type LiveExecutionStepEvent =
  | {
      type: 'start';
      id: string;
      label: string;
      kind?: ChatProgressStepKind;
      detail?: string;
    }
  | {
      type: 'update';
      id: string;
      label?: string;
      kind?: ChatProgressStepKind;
      detail?: string;
      status?: ChatProgressStepStatus;
    }
  | {
      type: 'complete';
      id: string;
      label?: string;
      detail?: string;
    }
  | {
      type: 'fail';
      id?: string;
      label?: string;
      kind?: ChatProgressStepKind;
      detail?: string;
    }
  | {
      type: 'cancel';
      id?: string;
      label?: string;
      kind?: ChatProgressStepKind;
      detail?: string;
    }
  | {
      type: 'finish_all';
    };

export type ExecutionStepsSummaryStatus =
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type ExecutionStepsSummary = {
  steps: ChatProgressStep[];
  activeStep: ChatProgressStep | null;
  status: ExecutionStepsSummaryStatus;
  completedCount: number;
  totalCount: number;
  headline: string;
};

function cleanStepString(value: string | undefined, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function stepEquals(a: ChatProgressStep, b: ChatProgressStep): boolean {
  return (
    a.id === b.id &&
    a.label === b.label &&
    a.status === b.status &&
    a.kind === b.kind &&
    a.detail === b.detail
  );
}

function mergeStep(
  prev: ChatProgressStep,
  patch: {
    label?: string;
    status?: ChatProgressStepStatus;
    kind?: ChatProgressStepKind;
    detail?: string;
  },
): ChatProgressStep {
  const nextLabel = cleanStepString(patch.label, MAX_STEP_LABEL_LEN) ?? prev.label;
  const nextStatus = patch.status ?? prev.status;
  const nextKind = patch.kind ?? prev.kind;
  const nextDetail =
    patch.detail !== undefined
      ? cleanStepString(patch.detail, MAX_STEP_DETAIL_LEN)
      : prev.detail;

  const candidate: ChatProgressStep = {
    id: prev.id,
    label: nextLabel,
    status: nextStatus,
    ...(nextKind ? { kind: nextKind } : {}),
    ...(nextDetail ? { detail: nextDetail } : {}),
  };
  return stepEquals(prev, candidate) ? prev : candidate;
}

/**
 * Pure reducer that applies a real execution event to a live steps list.
 * Enforces `maxSteps` (default 6) for newly appended steps without ever
 * truncating pre-existing/legacy steps. Returns the original array reference
 * when an event produces no state change.
 */
export function applyLiveStepEvent(
  steps: readonly ChatProgressStep[],
  event: LiveExecutionStepEvent,
  maxSteps = MAX_LIVE_EXECUTION_STEPS,
): ChatProgressStep[] {
  const cap = Math.max(1, maxSteps);

  if (event.type === 'start') {
    const id = cleanStepString(event.id, MAX_STEP_ID_LEN);
    const label = cleanStepString(event.label, MAX_STEP_LABEL_LEN);
    if (!id || !label) return steps as ChatProgressStep[];

    const existingIdx = steps.findIndex((s) => s.id === id);
    if (existingIdx >= 0) {
      const prev = steps[existingIdx]!;
      const next = mergeStep(prev, {
        label,
        status: 'running',
        kind: event.kind,
        detail: event.detail,
      });
      if (next === prev) return steps as ChatProgressStep[];
      const copy = steps.slice();
      copy[existingIdx] = next;
      return copy;
    }

    if (steps.length >= cap) return steps as ChatProgressStep[];
    const detail = cleanStepString(event.detail, MAX_STEP_DETAIL_LEN);
    return [
      ...steps,
      {
        id,
        label,
        status: 'running',
        ...(event.kind ? { kind: event.kind } : {}),
        ...(detail ? { detail } : {}),
      },
    ];
  }

  if (event.type === 'update') {
    const id = cleanStepString(event.id, MAX_STEP_ID_LEN);
    if (!id) return steps as ChatProgressStep[];
    const idx = steps.findIndex((s) => s.id === id);
    if (idx < 0) return steps as ChatProgressStep[];
    const prev = steps[idx]!;
    const next = mergeStep(prev, {
      label: event.label,
      status: event.status,
      kind: event.kind,
      detail: event.detail,
    });
    if (next === prev) return steps as ChatProgressStep[];
    const copy = steps.slice();
    copy[idx] = next;
    return copy;
  }

  if (event.type === 'complete') {
    const id = cleanStepString(event.id, MAX_STEP_ID_LEN);
    if (!id) return steps as ChatProgressStep[];
    const idx = steps.findIndex((s) => s.id === id);
    if (idx < 0) return steps as ChatProgressStep[];
    const prev = steps[idx]!;
    const next = mergeStep(prev, {
      label: event.label,
      status: 'completed',
      detail: event.detail,
    });
    if (next === prev) return steps as ChatProgressStep[];
    const copy = steps.slice();
    copy[idx] = next;
    return copy;
  }

  if (event.type === 'fail') {
    const targetId = cleanStepString(event.id, MAX_STEP_ID_LEN);
    const explicitIdx = targetId ? steps.findIndex((s) => s.id === targetId) : -1;
    let targetIdx = explicitIdx;

    if (targetIdx < 0) {
      for (let i = steps.length - 1; i >= 0; i -= 1) {
        if (steps[i]!.status === 'running') {
          targetIdx = i;
          break;
        }
      }
    }

    if (targetIdx >= 0) {
      let changed = false;
      const copy = steps.map((step, idx) => {
        if (idx === targetIdx) {
          const next = mergeStep(step, {
            label: event.label,
            status: 'failed',
            kind: event.kind,
            detail: event.detail,
          });
          if (next !== step) changed = true;
          return next;
        }
        if (step.status === 'running') {
          changed = true;
          return { ...step, status: 'cancelled' as const };
        }
        return step;
      });
      return changed ? copy : (steps as ChatProgressStep[]);
    }

    const fallbackLabel = cleanStepString(event.label, MAX_STEP_LABEL_LEN);
    if (fallbackLabel && steps.length < cap) {
      const detail = cleanStepString(event.detail, MAX_STEP_DETAIL_LEN);
      return [
        ...steps,
        {
          id: targetId ?? 'failed',
          label: fallbackLabel,
          status: 'failed',
          ...(event.kind ? { kind: event.kind } : {}),
          ...(detail ? { detail } : {}),
        },
      ];
    }

    if (steps.length > 0) {
      const lastIdx = steps.length - 1;
      const prev = steps[lastIdx]!;
      const next = mergeStep(prev, {
        label: event.label,
        status: 'failed',
        kind: event.kind,
        detail: event.detail,
      });
      if (next === prev) return steps as ChatProgressStep[];
      const copy = steps.slice();
      copy[lastIdx] = next;
      return copy;
    }

    return steps as ChatProgressStep[];
  }

  if (event.type === 'cancel') {
    const targetId = cleanStepString(event.id, MAX_STEP_ID_LEN);
    const explicitIdx = targetId ? steps.findIndex((s) => s.id === targetId) : -1;
    let lastRunningIdx = -1;
    for (let i = steps.length - 1; i >= 0; i -= 1) {
      if (steps[i]!.status === 'running') {
        lastRunningIdx = i;
        break;
      }
    }

    const primaryIdx = explicitIdx >= 0 ? explicitIdx : lastRunningIdx;
    if (primaryIdx >= 0) {
      let changed = false;
      const copy = steps.map((step, idx) => {
        if (idx === primaryIdx) {
          const next = mergeStep(step, {
            label: event.label,
            status: 'cancelled',
            kind: event.kind,
            detail: event.detail,
          });
          if (next !== step) changed = true;
          return next;
        }
        if (step.status === 'running') {
          changed = true;
          return { ...step, status: 'cancelled' as const };
        }
        return step;
      });
      return changed ? copy : (steps as ChatProgressStep[]);
    }

    if (steps.length === 0) {
      const fallbackLabel = cleanStepString(event.label, MAX_STEP_LABEL_LEN);
      if (fallbackLabel) {
        const detail = cleanStepString(event.detail, MAX_STEP_DETAIL_LEN);
        return [
          {
            id: targetId ?? 'cancelled',
            label: fallbackLabel,
            status: 'cancelled',
            ...(event.kind ? { kind: event.kind } : {}),
            ...(detail ? { detail } : {}),
          },
        ];
      }
    }

    return steps as ChatProgressStep[];
  }

  if (event.type === 'finish_all') {
    if (!steps.some((s) => s.status === 'running')) {
      return steps as ChatProgressStep[];
    }
    return steps.map((step) =>
      step.status === 'running' ? { ...step, status: 'completed' as const } : step,
    );
  }

  return steps as ChatProgressStep[];
}

/**
 * Projects stored/live progress steps for rendering without mutating or
 * truncating legacy conversation data. When an operation is idle (`isActive`
 * is false), any legacy step persisted in `running` state is resolved so
 * historical messages never show infinite loading indicators.
 */
export function resolveDisplayProgressSteps(
  steps: readonly ChatProgressStep[] | undefined,
  options?: { isActive?: boolean; stopped?: boolean },
): ChatProgressStep[] {
  if (!steps || steps.length === 0) return [];
  if (options?.isActive) return steps.slice();
  const resolvedTerminal: ChatProgressStepStatus = options?.stopped
    ? 'cancelled'
    : 'completed';
  return steps.map((step) =>
    step.status === 'running' ? { ...step, status: resolvedTerminal } : step,
  );
}

export function formatCompletedStepsHeadline(count: number, locale: string): string {
  const safeCount = Math.max(1, Math.floor(count));
  const lower = (locale || 'en').toLowerCase();
  if (lower.startsWith('ar')) {
    if (safeCount === 1) return 'اكتملت خطوة واحدة';
    if (safeCount === 2) return 'اكتملت خطوتان';
    if (safeCount <= 10) return `اكتملت ${safeCount} خطوات`;
    return `اكتملت ${safeCount} خطوة`;
  }
  if (lower.startsWith('fr')) {
    return safeCount === 1 ? '1 étape terminée' : `${safeCount} étapes terminées`;
  }
  return safeCount === 1 ? 'Completed 1 step' : `Completed ${safeCount} steps`;
}

export function getStepStatusLabel(
  status: ChatProgressStepStatus,
  locale: string,
): string {
  const lower = (locale || 'en').toLowerCase();
  const isAr = lower.startsWith('ar');
  const isFr = lower.startsWith('fr');

  if (status === 'running') {
    return isAr ? 'قيد التنفيذ' : isFr ? 'En cours' : 'Running';
  }
  if (status === 'completed') {
    return isAr ? 'اكتمل' : isFr ? 'Terminé' : 'Completed';
  }
  if (status === 'failed') {
    return isAr ? 'تعذّر' : isFr ? 'Échec' : 'Failed';
  }
  if (status === 'cancelled') {
    return isAr ? 'ملغى' : isFr ? 'Annulé' : 'Cancelled';
  }
  return isAr ? 'بانتظار' : isFr ? 'En attente' : 'Pending';
}

/**
 * Produces the collapsed live-row summary for a message or operation.
 * Returns `null` when no real steps exist so callers never render an empty row.
 */
export function summarizeExecutionSteps(
  steps: readonly ChatProgressStep[] | undefined,
  locale: string,
  options?: { isActive?: boolean; stopped?: boolean },
): ExecutionStepsSummary | null {
  const resolved = resolveDisplayProgressSteps(steps, options);
  if (resolved.length === 0) return null;

  const lower = (locale || 'en').toLowerCase();
  const isAr = lower.startsWith('ar');
  const isFr = lower.startsWith('fr');

  const activeStep = resolved.find((s) => s.status === 'running') ?? null;
  const hasFailed = resolved.some((s) => s.status === 'failed');
  const hasCancelled = resolved.some((s) => s.status === 'cancelled');
  const completedCount = resolved.filter((s) => s.status === 'completed').length;

  let status: ExecutionStepsSummaryStatus;
  let headline: string;

  if (activeStep) {
    status = 'running';
    headline = activeStep.label;
  } else if (hasFailed) {
    status = 'failed';
    headline = isAr
      ? 'تعذّرت إحدى خطوات التنفيذ'
      : isFr
        ? "Une étape a échoué"
        : 'A step failed';
  } else if (hasCancelled) {
    status = 'cancelled';
    headline = isAr
      ? 'تم إيقاف التنفيذ'
      : isFr
        ? 'Exécution arrêtée'
        : 'Execution stopped';
  } else {
    status = 'completed';
    headline = formatCompletedStepsHeadline(resolved.length, locale);
  }

  return {
    steps: resolved,
    activeStep,
    status,
    completedCount,
    totalCount: resolved.length,
    headline,
  };
}

export type SanitizableHistoryImage = {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  dataUrl: string;
};

export type SanitizableHistoryMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  images?: SanitizableHistoryImage[];
  toolCalls?: UnifiedToolCall[];
  toolCallId?: string;
  toolName?: string;
  progressSteps?: readonly ChatProgressStep[];
  failed?: boolean;
};

export type SanitizedHistoryMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  images?: SanitizableHistoryImage[];
  toolCalls?: UnifiedToolCall[];
  toolCallId?: string;
  toolName?: string;
};

/**
 * Determines whether an assistant turn failed and should be excluded from
 * outgoing provider conversation payloads (while still allowing a successful
 * reply whose cloud-sync `save` step failed, or an assistant turn carrying
 * native `toolCalls`).
 */
export function isFailedAssistantTurn(msg: {
  role: string;
  content?: string;
  text?: string;
  toolCalls?: readonly UnifiedToolCall[];
  progressSteps?: readonly ChatProgressStep[];
  failed?: boolean;
}): boolean {
  if (msg.role !== 'assistant') return false;
  if (msg.failed === true) return true;
  if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) return false;
  const body = (msg.content ?? msg.text ?? '').trim();
  if (!body) return true;
  if (
    Array.isArray(msg.progressSteps) &&
    msg.progressSteps.some((step) => step.status === 'failed' && step.id !== 'save')
  ) {
    return true;
  }
  return false;
}

/**
 * Sanitizes outgoing conversation history before sending to any AI provider:
 * 1. Excludes failed or empty assistant turns (unless carrying native `toolCalls`).
 * 2. Excludes empty user turns (unless images are attached).
 * 3. Preserves leading `system` messages and drops orphaned leading `assistant` turns.
 * 4. Preserves `tool` result messages and assistant `toolCalls` turns without merging.
 * 5. Merges consecutive plain-text same-role turns (`user`+`user` or `assistant`+`assistant`)
 *    so strict alternating-role providers (Gemini, Anthropic) never reject the payload.
 */
export function sanitizeConversationHistory(
  messages: ReadonlyArray<SanitizableHistoryMessage>,
): SanitizedHistoryMessage[] {
  const systemMsgs: SanitizedHistoryMessage[] = [];
  const turns: SanitizedHistoryMessage[] = [];

  for (const raw of messages) {
    const content = typeof raw.content === 'string' ? raw.content.trim() : '';
    const images =
      Array.isArray(raw.images) && raw.images.length > 0
        ? raw.images.slice(0, 4)
        : undefined;
    const toolCalls =
      Array.isArray(raw.toolCalls) && raw.toolCalls.length > 0
        ? raw.toolCalls
        : undefined;

    if (raw.role === 'system') {
      if (content) {
        systemMsgs.push({ role: 'system', content });
      }
      continue;
    }

    if (raw.role === 'tool') {
      if (!raw.toolCallId && !raw.toolName) continue;
      turns.push({
        role: 'tool',
        content,
        ...(raw.toolCallId ? { toolCallId: raw.toolCallId } : {}),
        ...(raw.toolName ? { toolName: raw.toolName } : {}),
      });
      continue;
    }

    if (raw.role === 'assistant') {
      if (isFailedAssistantTurn(raw)) continue;
      if (!content && !toolCalls) continue;
      const prev = turns[turns.length - 1];
      if (!prev) {
        // Drop orphaned leading assistant turns before the first user turn
        continue;
      }
      if (toolCalls) {
        turns.push({
          role: 'assistant',
          content,
          toolCalls,
        });
        continue;
      }
      if (prev.role === 'assistant' && !prev.toolCalls) {
        prev.content = prev.content ? `${prev.content}\n\n${content}` : content;
      } else {
        turns.push({ role: 'assistant', content });
      }
      continue;
    }

    // role === 'user'
    if (!content && !images) continue;
    const prev = turns[turns.length - 1];
    if (prev && prev.role === 'user') {
      if (content) {
        prev.content = prev.content ? `${prev.content}\n\n${content}` : content;
      }
      if (images && images.length > 0) {
        prev.images = [...(prev.images ?? []), ...images].slice(0, 4);
      }
    } else {
      turns.push({
        role: 'user',
        content,
        ...(images ? { images } : {}),
      });
    }
  }

  return [...systemMsgs, ...turns];
}