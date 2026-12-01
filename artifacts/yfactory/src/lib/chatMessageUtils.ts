import type { StoredChatSource } from './chatApi';

export type ChatProgressStepStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type ChatProgressStep = {
  id: string;
  label: string;
  status: ChatProgressStepStatus;
};

export type ChatProgressStage =
  | 'understanding'
  | 'analyzing'
  | 'executing'
  | 'generating'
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
 * reply (markdown links and bare URLs). Never invents sources or returns
 * placeholder entries.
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

  // 1. Markdown links: [Title](https://...)
  const mdLinkRegex = /\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)<>]+)\)/gi;
  let match: RegExpExecArray | null;
  while ((match = mdLinkRegex.exec(text)) !== null) {
    if (match[2]) register(match[2], match[1]);
  }

  // 2. Bare URLs outside markdown link parentheses
  const bareUrlRegex = /(?:^|[\s(«"'\[])((?:https?:\/\/)[^\s<>)\]"'»]+)/gi;
  while ((match = bareUrlRegex.exec(text)) !== null) {
    if (match[1]) register(match[1]);
  }

  return Array.from(byUrl.values()).slice(0, 24);
}

type StepLabelKey =
  | 'understanding'
  | 'analyzing'
  | 'executing'
  | 'generating'
  | 'reviewing';

function stepLabelsFor(locale: string): Record<StepLabelKey, string> {
  const lower = (locale || 'en').toLowerCase();
  if (lower.startsWith('ar')) {
    return {
      understanding: 'فهم الطلب',
      analyzing: 'تحليل الملفات والسياق',
      executing: 'تنفيذ المهمة',
      generating: 'إنشاء النتيجة',
      reviewing: 'مراجعة النتيجة',
    };
  }
  if (lower.startsWith('fr')) {
    return {
      understanding: 'Compréhension de la demande',
      analyzing: 'Analyse des fichiers et du contexte',
      executing: 'Exécution de la tâche',
      generating: 'Création du résultat',
      reviewing: 'Vérification du résultat',
    };
  }
  return {
    understanding: 'Understanding request',
    analyzing: 'Analyzing files & context',
    executing: 'Executing task',
    generating: 'Generating output',
    reviewing: 'Reviewing result',
  };
}

/**
 * Builds transparent, grounded progress steps for multi-step chat tasks
 * (attachments, agent tools, or multi-stage generation). Does not expose
 * internal chain-of-thought or sensitive metadata.
 */
export function buildChatProgressSteps(input: {
  locale: string;
  hasAttachments: boolean;
  isAgentTask: boolean;
  stage: ChatProgressStage;
  failed?: boolean;
  cancelled?: boolean;
}): ChatProgressStep[] {
  const labels = stepLabelsFor(input.locale);
  const keys: StepLabelKey[] = ['understanding'];
  if (input.hasAttachments) keys.push('analyzing');
  if (input.isAgentTask) keys.push('executing');
  keys.push('generating', 'reviewing');

  const stageOrder: Record<ChatProgressStage, number> = {
    understanding: 0,
    analyzing: 1,
    executing: 2,
    generating: 3,
    reviewing: 4,
    done: 5,
  };
  const currentRank = stageOrder[input.stage];

  return keys.map((key) => {
    const rank = stageOrder[key];
    let status: ChatProgressStepStatus;
    if (input.stage === 'done') {
      status = 'completed';
    } else if (rank < currentRank) {
      status = 'completed';
    } else if (rank === currentRank) {
      status = input.cancelled
        ? 'cancelled'
        : input.failed
          ? 'failed'
          : 'running';
    } else {
      status = 'pending';
    }
    return {
      id: key,
      label: labels[key],
      status,
    };
  });
}