import { describe, expect, it } from 'vitest';
import {
  LOG_TEXT_TRUNCATE_BYTES,
  LOGS_EXPORT_SCHEMA_VERSION,
  buildLogsExport,
  deriveLogsExportFilename,
  truncateUtf8Bytes,
  type ExportableLogEntry,
} from '@/core/logs/export';
import { MAX_LOG_ENTRIES } from '@/core/logs';

function makeEntry(overrides: Partial<ExportableLogEntry> = {}): ExportableLogEntry {
  return {
    id: 'log_1',
    timestamp: Date.parse('2026-12-13T04:00:00.000Z'),
    level: 'info',
    channel: 'fetch',
    method: 'POST',
    url: 'https://api.example.com/v1/users',
    pageUrl: 'https://app.example.com/',
    ruleId: 'rule_1',
    ruleName: 'Rewrite Users',
    outcome: 'modified',
    actions: ['requestBody', 'responseStatus'],
    statusCode: 200,
    durationMs: 42,
    ...overrides,
  };
}

describe('buildLogsExport', () => {
  it('serializes log metadata, actions, and optional diagnostics', () => {
    const entry = makeEntry({
      level: 'warn',
      reasonCode: 'invalid-json-body',
      detail: 'Unexpected token',
    });

    const result = buildLogsExport([entry], {
      exportedAt: '2026-12-13T04:00:00.000Z',
      extensionVersion: '0.3.0',
    });

    expect(result.schemaVersion).toBe(LOGS_EXPORT_SCHEMA_VERSION);
    expect(result.exportedAt).toBe('2026-12-13T04:00:00.000Z');
    expect(result.extensionVersion).toBe('0.3.0');
    expect(result.count).toBe(1);
    expect(result.logs[0]).toMatchObject({
      id: 'log_1',
      timestamp: Date.parse('2026-12-13T04:00:00.000Z'),
      level: 'warn',
      channel: 'fetch',
      method: 'POST',
      url: 'https://api.example.com/v1/users',
      pageUrl: 'https://app.example.com/',
      ruleId: 'rule_1',
      ruleName: 'Rewrite Users',
      outcome: 'modified',
      actions: ['requestBody', 'responseStatus'],
      statusCode: 200,
      durationMs: 42,
      reasonCode: 'invalid-json-body',
      detail: 'Unexpected token',
    });
    expect(result.logs[0]).not.toHaveProperty('truncated');
    expect(result.logs[0]).not.toHaveProperty('requestBody');
  });

  it('caps exported entries at MAX_LOG_ENTRIES', () => {
    const entries = Array.from({ length: MAX_LOG_ENTRIES + 5 }, (_, i) =>
      makeEntry({ id: `log_${i}` }),
    );
    const result = buildLogsExport(entries, {
      exportedAt: new Date('2026-12-13T04:00:00.000Z'),
      extensionVersion: '0.3.0',
    });
    expect(result.count).toBe(MAX_LOG_ENTRIES);
    expect(result.logs).toHaveLength(MAX_LOG_ENTRIES);
  });

  it('returns an empty document for an empty list', () => {
    const result = buildLogsExport([], {
      exportedAt: new Date('2026-12-13T04:00:00.000Z'),
      extensionVersion: '0.3.0',
    });
    expect(result).toMatchObject({
      schemaVersion: 1,
      exportedAt: '2026-12-13T04:00:00.000Z',
      extensionVersion: '0.3.0',
      count: 0,
      logs: [],
    });
  });

  it('truncates textual bodies over 32 KiB and flags the entry', () => {
    const longBody = 'x'.repeat(LOG_TEXT_TRUNCATE_BYTES + 1024);
    const result = buildLogsExport(
      [makeEntry({ responseBody: longBody, requestBody: 'small-body' })],
      { exportedAt: new Date(), extensionVersion: '0.3.0' },
    );

    const exported = result.logs[0]!;
    expect(exported.truncated).toBe(true);
    expect(exported.requestBody).toBe('small-body');
    expect((exported.responseBody as string).length).toBe(LOG_TEXT_TRUNCATE_BYTES);
    expect(exported.responseBody).toBe(
      longBody.slice(0, LOG_TEXT_TRUNCATE_BYTES),
    );
  });

  it('does not flag small bodies as truncated', () => {
    const result = buildLogsExport(
      [makeEntry({ requestBody: '{"a":1}', responseBody: 'ok' })],
      { exportedAt: new Date(), extensionVersion: '0.3.0' },
    );
    expect(result.logs[0]).not.toHaveProperty('truncated');
  });
});

describe('truncateUtf8Bytes', () => {
  it('truncates on UTF-8 byte boundaries without splitting characters', () => {
    // Each CJK character is 3 bytes in UTF-8.
    const text = '中'.repeat(100);
    const result = truncateUtf8Bytes(text, 10);
    expect(result.truncated).toBe(true);
    expect(result.text).toBe('中'.repeat(3));
    expect(new TextEncoder().encode(result.text).length).toBe(9);
  });

  it('returns the original text when it fits', () => {
    const result = truncateUtf8Bytes('hello', 32);
    expect(result).toEqual({ text: 'hello', truncated: false });
  });
});

describe('deriveLogsExportFilename', () => {
  it('formats local time as http-interceptor-logs-YYYYMMDD-HHmmss.json', () => {
    const date = new Date(2026, 11, 13, 4, 5, 6);
    expect(deriveLogsExportFilename(date)).toBe(
      'http-interceptor-logs-20261213-040506.json',
    );
  });
});
