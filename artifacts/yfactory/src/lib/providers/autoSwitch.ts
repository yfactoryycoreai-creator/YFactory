export type AutoSwitchMode = "manual_lock" | "failover_only" | "smart_routing";
export type AutoSwitchTaskType = "fast" | "deep" | "vision" | "general";

export type FailoverChainEntry = {
  providerId: string;
  modelId: string;
  enabled: boolean;
};

export type TaskRouteTarget = {
  providerId: string;
  modelId: string;
};

export type AutoSwitchConfig = {
  mode: AutoSwitchMode;
  failoverChain: FailoverChainEntry[];
  cooldownMinutes: number;
  taskRouting: {
    fast?: TaskRouteTarget | null;
    deep?: TaskRouteTarget | null;
    vision?: TaskRouteTarget | null;
    general?: TaskRouteTarget | null;
  };
};

export type ModelCooldownEntry = {
  providerId: string;
  modelId: string;
  until: number;
  reason: string;
};

export type AutoSwitchEvent = {
  switchedFrom: { providerId: string; modelId: string };
  switchedTo: { providerId: string; modelId: string };
  reason: string;
  kind: "failover" | "task_routing";
};

export const AUTO_SWITCH_UPDATED_EVENT = "yfactory:auto-switch-updated";
export const MAX_FAILOVER_HOPS = 3;

const AUTO_SWITCH_STORAGE_KEY = "yfactory.auto_switch.v1";
const MODEL_COOLDOWNS_STORAGE_KEY = "yfactory.model_cooldowns.v1";

const DEFAULT_CONFIG: AutoSwitchConfig = {
  mode: "failover_only",
  failoverChain: [],
  cooldownMinutes: 10,
  taskRouting: {},
};

const memoryCooldowns = new Map<string, ModelCooldownEntry>();

function canUseStorage(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage !== null;
  } catch {
    return false;
  }
}

function makeModelKey(providerId: string, modelId: string): string {
  return `${providerId.trim().toLowerCase()}::${modelId.trim().toLowerCase()}`;
}

function notifyAutoSwitchUpdated(): void {
  try {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(new CustomEvent(AUTO_SWITCH_UPDATED_EVENT));
    }
  } catch {
    // non-browser context
  }
}

function sanitizeTarget(raw: unknown): TaskRouteTarget | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const providerId = typeof obj.providerId === "string" ? obj.providerId.trim().toLowerCase() : "";
  const modelId = typeof obj.modelId === "string" ? obj.modelId.trim() : "";
  if (!providerId || !modelId) return null;
  return { providerId, modelId };
}

function sanitizeConfig(raw: unknown): AutoSwitchConfig {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_CONFIG, taskRouting: {} };
  const obj = raw as Record<string, unknown>;
  const mode: AutoSwitchMode =
    obj.mode === "manual_lock" || obj.mode === "smart_routing" || obj.mode === "failover_only"
      ? obj.mode
      : "failover_only";

  const cooldownMinutesRaw = Number(obj.cooldownMinutes);
  const cooldownMinutes =
    Number.isFinite(cooldownMinutesRaw) && cooldownMinutesRaw >= 1 && cooldownMinutesRaw <= 120
      ? Math.round(cooldownMinutesRaw)
      : 10;

  const seen = new Set<string>();
  const failoverChain: FailoverChainEntry[] = [];
  if (Array.isArray(obj.failoverChain)) {
    for (const entry of obj.failoverChain) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      const providerId = typeof e.providerId === "string" ? e.providerId.trim().toLowerCase() : "";
      const modelId = typeof e.modelId === "string" ? e.modelId.trim() : "";
      if (!providerId || !modelId) continue;
      const key = makeModelKey(providerId, modelId);
      if (seen.has(key)) continue;
      seen.add(key);
      failoverChain.push({
        providerId,
        modelId,
        enabled: e.enabled !== false,
      });
    }
  }

  const trObj =
    obj.taskRouting && typeof obj.taskRouting === "object"
      ? (obj.taskRouting as Record<string, unknown>)
      : {};

  return {
    mode,
    failoverChain,
    cooldownMinutes,
    taskRouting: {
      fast: sanitizeTarget(trObj.fast),
      deep: sanitizeTarget(trObj.deep),
      vision: sanitizeTarget(trObj.vision),
      general: sanitizeTarget(trObj.general),
    },
  };
}

export function loadAutoSwitchConfig(): AutoSwitchConfig {
  if (!canUseStorage()) return { ...DEFAULT_CONFIG, taskRouting: {} };
  try {
    const raw = localStorage.getItem(AUTO_SWITCH_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG, taskRouting: {} };
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CONFIG, taskRouting: {} };
  }
}

export function saveAutoSwitchConfig(config: AutoSwitchConfig): AutoSwitchConfig {
  const sanitized = sanitizeConfig(config);
  if (canUseStorage()) {
    try {
      localStorage.setItem(AUTO_SWITCH_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // ignore storage errors
    }
  }
  notifyAutoSwitchUpdated();
  return sanitized;
}

function hydrateCooldowns(now = Date.now()): void {
  if (canUseStorage()) {
    try {
      const raw = localStorage.getItem(MODEL_COOLDOWNS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          memoryCooldowns.clear();
          for (const item of parsed) {
            if (!item || typeof item !== "object") continue;
            const c = item as Record<string, unknown>;
            const providerId = typeof c.providerId === "string" ? c.providerId.trim().toLowerCase() : "";
            const modelId = typeof c.modelId === "string" ? c.modelId.trim() : "";
            const until = typeof c.until === "number" ? c.until : 0;
            const reason = typeof c.reason === "string" ? c.reason : "limit";
            if (providerId && modelId && until > now) {
              memoryCooldowns.set(makeModelKey(providerId, modelId), {
                providerId,
                modelId,
                until,
                reason,
              });
            }
          }
        }
      }
    } catch {
      // ignore corrupt storage
    }
  }
  for (const [k, entry] of memoryCooldowns.entries()) {
    if (entry.until <= now) {
      memoryCooldowns.delete(k);
    }
  }
}

function persistCooldowns(): void {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(
      MODEL_COOLDOWNS_STORAGE_KEY,
      JSON.stringify([...memoryCooldowns.values()]),
    );
  } catch {
    // ignore storage errors
  }
}

export function recordModelCooldown(
  providerId: string,
  modelId: string,
  reason: string,
  cooldownMinutes?: number,
  now = Date.now(),
): ModelCooldownEntry {
  const mins = cooldownMinutes ?? loadAutoSwitchConfig().cooldownMinutes;
  const durationMs = Math.max(60_000, Math.round(mins * 60_000));
  const entry: ModelCooldownEntry = {
    providerId: providerId.trim().toLowerCase(),
    modelId: modelId.trim(),
    until: now + durationMs,
    reason: reason.trim() || "limit",
  };
  memoryCooldowns.set(makeModelKey(entry.providerId, entry.modelId), entry);
  persistCooldowns();
  notifyAutoSwitchUpdated();
  return entry;
}

export function isModelOnCooldown(
  providerId: string,
  modelId: string,
  now = Date.now(),
): boolean {
  hydrateCooldowns(now);
  const entry = memoryCooldowns.get(makeModelKey(providerId, modelId));
  return Boolean(entry && entry.until > now);
}

export function getActiveModelCooldowns(now = Date.now()): ModelCooldownEntry[] {
  hydrateCooldowns(now);
  return [...memoryCooldowns.values()]
    .filter((e) => e.until > now)
    .sort((a, b) => a.until - b.until);
}

export function clearModelCooldown(providerId: string, modelId: string): void {
  const key = makeModelKey(providerId, modelId);
  memoryCooldowns.delete(key);
  persistCooldowns();
  notifyAutoSwitchUpdated();
}

export function clearAllModelCooldowns(): void {
  memoryCooldowns.clear();
  persistCooldowns();
  notifyAutoSwitchUpdated();
}

export function detectRoutingTask(params: {
  messages: ReadonlyArray<{ role: string; content: string; images?: unknown[] }>;
  isDeepSearch?: boolean;
  hasTools?: boolean;
}): AutoSwitchTaskType {
  for (const msg of params.messages) {
    if (msg.role === "user" && Array.isArray(msg.images) && msg.images.length > 0) {
      return "vision";
    }
  }

  let lastUserContent = "";
  for (let i = params.messages.length - 1; i >= 0; i -= 1) {
    const m = params.messages[i];
    if (m?.role === "user") {
      lastUserContent = typeof m.content === "string" ? m.content.trim() : "";
      break;
    }
  }

  if (params.isDeepSearch || lastUserContent.length > 800) {
    return "deep";
  }

  if (lastUserContent.length > 0 && lastUserContent.length <= 160 && !params.hasTools) {
    return "fast";
  }

  return "general";
}

export function isFailoverRecoverableError(err: unknown): {
  recoverable: boolean;
  reason: string;
} {
  if (!err || typeof err !== "object") {
    return { recoverable: false, reason: "" };
  }

  const name = (err as { name?: unknown }).name;
  const msg = typeof (err as { message?: unknown }).message === "string"
    ? (err as { message: string }).message
    : "";
  if (
    name === "AbortError" ||
    name === "DirectStreamAbortedError" ||
    name === "ChatStreamAbortedError" ||
    msg === "aborted"
  ) {
    return { recoverable: false, reason: "" };
  }

  const status = (err as { httpStatus?: unknown }).httpStatus;
  if (status === 429) {
    return { recoverable: true, reason: "429 limit" };
  }
  if (status === 402) {
    return { recoverable: true, reason: "402 quota" };
  }
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return { recoverable: true, reason: `${status} error` };
  }

  const code = (err as { code?: unknown }).code;
  if (code === "rate_limited") {
    return { recoverable: true, reason: "429 limit" };
  }
  if (code === "timeout") {
    return { recoverable: true, reason: "timeout" };
  }

  return { recoverable: false, reason: "" };
}

export function pickNextFailoverCandidate(
  config: AutoSwitchConfig,
  triedKeys: ReadonlySet<string>,
  now = Date.now(),
): FailoverChainEntry | null {
  if (config.mode === "manual_lock") return null;
  hydrateCooldowns(now);
  for (const entry of config.failoverChain) {
    if (!entry.enabled) continue;
    const key = makeModelKey(entry.providerId, entry.modelId);
    if (triedKeys.has(key)) continue;
    const cd = memoryCooldowns.get(key);
    if (cd && cd.until > now) continue;
    return entry;
  }
  return null;
}

export function formatCooldownRemaining(until: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.ceil((until - now) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.ceil(diffSec / 60);
  return `${mins}m`;
}
