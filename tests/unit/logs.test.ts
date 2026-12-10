import { describe, expect, it } from 'vitest';
import {
  createLogEntry,
  MAX_LOG_ENTRIES,
  prependLogWithCap,
} from '@/core/logs';
import type { InterceptLogEntry } from '@/types/log';
import { validateAndNormalizeConfig } from '@/types/rule';

describe('Intercept Logs Storage & Normalization', () => {
  it('prepends newest logs first and caps at MAX_LOG_ENTRIES (200)', () => {
    let logs: InterceptLogEntry[] = [];
    for (let i = 0; i < MAX_LOG_ENTRIES + 25; i++) {
      const entry = createLogEntry({
        id: `log-${i}`,
        timestamp: 1000 + i,
        level: 'info',
        channel: 'fetch',
        method: 'GET',
        url: `https://api.example.com/item/${i}`,
        ruleId: 'r1',
        ruleName: 'Rule 1',
        outcome: 'modified',
        actions: ['responseBody'],
      });
      logs = prependLogWithCap(logs, entry);
    }

    expect(logs).toHaveLength(MAX_LOG_ENTRIES);
    expect(logs[0]?.id).toBe(`log-${MAX_LOG_ENTRIES + 24}`);
    expect(logs[MAX_LOG_ENTRIES - 1]?.id).toBe('log-25');
  });

  it('defaults loggingEnabled to true when missing from legacy config', () => {
    const legacy = validateAndNormalizeConfig({
      globalEnabled: true,
      rules: [],
      version: 1,
    });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.config.loggingEnabled).toBe(true);
    }

    const disabled = validateAndNormalizeConfig({
      globalEnabled: true,
      loggingEnabled: false,
      rules: [],
      version: 1,
    });
    expect(disabled.ok).toBe(true);
    if (disabled.ok) {
      expect(disabled.config.loggingEnabled).toBe(false);
    }
  });
});
