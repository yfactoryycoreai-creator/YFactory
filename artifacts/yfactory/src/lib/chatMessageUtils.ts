import type { StoredChatProgressStep, StoredChatSource } from './chatApi';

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
  // Hide an incomplete opening fenced action/file block while still streaming
  const partialIdx = out.search(/```(?:yfactory-file|yfactory-action|yfactory-mcp)\b/i);
  if (partialIdx >= 0) {
    out = out.slice(0, partialIdx);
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