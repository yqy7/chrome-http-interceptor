import type { InterceptLogEntry } from '@/types/log';
import { MAX_LOG_ENTRIES } from './index';

export const LOGS_EXPORT_SCHEMA_VERSION = 1;

/** Text request/response bodies are truncated at 32 KiB (~32768 UTF-8 bytes). */
export const LOG_TEXT_TRUNCATE_BYTES = 32 * 1024;

/**
 * Log entries may eventually carry textual request/response bodies. They are
 * optional so existing stored entries (which only have diagnostic fields) are
 * exported unchanged.
 */
export type ExportableLogEntry = InterceptLogEntry & {
  requestBody?: string;
  responseBody?: string;
};

export interface LogsExportMeta {
  exportedAt: string | number | Date;
  extensionVersion: string;
}

export interface LogsExportFile {
  schemaVersion: number;
  exportedAt: string;
  extensionVersion: string;
  count: number;
  logs: Array<Record<string, unknown>>;
}

interface TruncateResult {
  text: string;
  truncated: boolean;
}

function toIsoString(value: string | number | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString();
  }
  return date.toISOString();
}

/**
 * Truncates text so its UTF-8 byte length does not exceed `maxBytes`, without
 * splitting a multi-byte character or a surrogate pair.
 */
export function truncateUtf8Bytes(text: string, maxBytes: number): TruncateResult {
  const encoder = new TextEncoder();
  if (encoder.encode(text).length <= maxBytes) {
    return { text, truncated: false };
  }

  // Binary search the longest prefix whose encoded size fits the budget.
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (encoder.encode(text.slice(0, mid)).length <= maxBytes) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  // Never leave a dangling high surrogate at the cut point.
  let end = low;
  const lastCode = text.charCodeAt(end - 1);
  if (end > 0 && lastCode >= 0xd800 && lastCode <= 0xdbff) {
    end -= 1;
  }

  return { text: text.slice(0, end), truncated: true };
}

function omitUndefined(
  entry: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entry)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Serializes persisted intercept log entries into a portable JSON document.
 * Binary content is never embedded: only optional textual bodies are exported,
 * truncated to {@link LOG_TEXT_TRUNCATE_BYTES} and flagged with `truncated`.
 */
export function buildLogsExport(
  entries: ReadonlyArray<ExportableLogEntry>,
  meta: LogsExportMeta,
): LogsExportFile {
  const capped = entries.slice(0, MAX_LOG_ENTRIES);

  const logs = capped.map((entry) => {
    let truncated = false;
    const serialized = omitUndefined({
      id: entry.id,
      timestamp: entry.timestamp,
      level: entry.level,
      channel: entry.channel,
      method: entry.method,
      url: entry.url,
      pageUrl: entry.pageUrl,
      ruleId: entry.ruleId,
      ruleName: entry.ruleName,
      outcome: entry.outcome,
      actions: [...entry.actions],
      reasonCode: entry.reasonCode,
      detail: entry.detail,
      statusCode: entry.statusCode,
      durationMs: entry.durationMs,
    });

    if (entry.requestBody !== undefined) {
      const result = truncateUtf8Bytes(entry.requestBody, LOG_TEXT_TRUNCATE_BYTES);
      serialized.requestBody = result.text;
      truncated = truncated || result.truncated;
    }
    if (entry.responseBody !== undefined) {
      const result = truncateUtf8Bytes(entry.responseBody, LOG_TEXT_TRUNCATE_BYTES);
      serialized.responseBody = result.text;
      truncated = truncated || result.truncated;
    }
    if (truncated) {
      serialized.truncated = true;
    }

    return serialized;
  });

  return {
    schemaVersion: LOGS_EXPORT_SCHEMA_VERSION,
    exportedAt: toIsoString(meta.exportedAt),
    extensionVersion: meta.extensionVersion,
    count: logs.length,
    logs,
  };
}

/** Builds `http-interceptor-logs-YYYYMMDD-HHmmss.json` in local time. */
export function deriveLogsExportFilename(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `http-interceptor-logs-${stamp}.json`;
}
