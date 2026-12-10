import type { InterceptLogDraft, InterceptLogEntry } from '@/types/log';

export const LOGS_STORAGE_KEY = 'chrome_http_interceptor_logs_v1';
export const MAX_LOG_ENTRIES = 200;

function generateLogId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `log_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createLogEntry(draft: InterceptLogDraft): InterceptLogEntry {
  return {
    ...draft,
    id: draft.id ?? generateLogId(),
    timestamp: draft.timestamp ?? Date.now(),
  };
}

export function prependLogWithCap(
  existing: InterceptLogEntry[],
  entry: InterceptLogEntry,
  maxEntries: number = MAX_LOG_ENTRIES,
): InterceptLogEntry[] {
  return [entry, ...existing].slice(0, maxEntries);
}

export async function getLogs(): Promise<InterceptLogEntry[]> {
  const result = await chrome.storage.local.get(LOGS_STORAGE_KEY);
  const raw = result[LOGS_STORAGE_KEY];
  return Array.isArray(raw) ? (raw as InterceptLogEntry[]) : [];
}

let writeQueue: Promise<unknown> = Promise.resolve();

export function appendLog(draft: InterceptLogDraft): Promise<InterceptLogEntry[]> {
  const entry = createLogEntry(draft);
  const task = writeQueue.then(async () => {
    const existing = await getLogs();
    const next = prependLogWithCap(existing, entry, MAX_LOG_ENTRIES);
    await chrome.storage.local.set({ [LOGS_STORAGE_KEY]: next });
    return next;
  });
  writeQueue = task.catch(() => undefined);
  return task;
}

export function clearLogs(): Promise<void> {
  const task = writeQueue.then(async () => {
    await chrome.storage.local.set({ [LOGS_STORAGE_KEY]: [] });
  });
  writeQueue = task.catch(() => undefined);
  return task;
}

export function subscribeLogs(
  callback: (logs: InterceptLogEntry[]) => void,
): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== 'local') return;
    const change = changes[LOGS_STORAGE_KEY];
    if (!change) return;
    callback(Array.isArray(change.newValue) ? (change.newValue as InterceptLogEntry[]) : []);
  };

  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
