import { describe, expect, it, vi } from 'vitest';
import {
  clearLogsConfirmReducer,
  createClearLogsConfirmState,
  type ClearLogsConfirmAction,
  type ClearLogsConfirmState,
} from '@/entrypoints/options/clearLogsConfirm';
import type { InterceptLogEntry } from '@/types/log';

function createLogs(count: number): InterceptLogEntry[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `log-${i}`,
    timestamp: 1000 + i,
    level: 'info' as const,
    channel: 'fetch' as const,
    method: 'GET',
    url: `https://api.example.com/item/${i}`,
    ruleId: 'r1',
    ruleName: 'Rule 1',
    outcome: 'modified' as const,
    actions: ['responseBody' as const],
  }));
}

/**
 * Mirrors the Options Workbench wiring: the reducer only tracks the pending
 * clear request, and `clearLogs` runs solely from a `confirm` action while a
 * request is pending.
 */
function createHarness(initialLogs: InterceptLogEntry[]) {
  let logs = initialLogs;
  let state: ClearLogsConfirmState = createClearLogsConfirmState();
  const clearLogs = vi.fn(() => {
    logs = [];
  });

  const dispatch = (action: ClearLogsConfirmAction) => {
    const wasPending = state.pending !== null;
    state = clearLogsConfirmReducer(state, action);
    if (action.type === 'confirm' && wasPending) {
      clearLogs();
    }
    return state;
  };

  return {
    get logs() {
      return logs;
    },
    get state() {
      return state;
    },
    dispatch,
    clearLogs,
  };
}

describe('Clear intercept logs confirmation state', () => {
  it('only records a pending count before the user confirms', () => {
    const harness = createHarness(createLogs(3));

    const pending = harness.dispatch({ type: 'request', item: harness.logs.length });

    expect(pending.pending).toBe(3);
    expect(harness.logs).toHaveLength(3);
    expect(harness.clearLogs).not.toHaveBeenCalled();
  });

  it('cancelling keeps every log entry intact', () => {
    const harness = createHarness(createLogs(2));

    harness.dispatch({ type: 'request', item: harness.logs.length });
    harness.dispatch({ type: 'cancel' });

    expect(harness.state.pending).toBeNull();
    expect(harness.logs.map((log) => log.id)).toEqual(['log-0', 'log-1']);
    expect(harness.clearLogs).not.toHaveBeenCalled();
  });

  it('confirming clears all logs exactly once', () => {
    const harness = createHarness(createLogs(4));

    harness.dispatch({ type: 'request', item: harness.logs.length });
    const confirmed = harness.dispatch({ type: 'confirm' });

    expect(confirmed.pending).toBeNull();
    expect(harness.clearLogs).toHaveBeenCalledTimes(1);
    expect(harness.logs).toEqual([]);
  });

  it('does not clear when a confirm arrives without a pending request', () => {
    const harness = createHarness(createLogs(1));

    const confirmed = harness.dispatch({ type: 'confirm' });

    expect(confirmed.pending).toBeNull();
    expect(harness.clearLogs).not.toHaveBeenCalled();
    expect(harness.logs).toHaveLength(1);
  });

  it('replaces the pending count when a newer clear request arrives', () => {
    const harness = createHarness(createLogs(3));

    harness.dispatch({ type: 'request', item: harness.logs.length });
    const replaced = harness.dispatch({ type: 'request', item: 5 });

    expect(replaced.pending).toBe(5);
    expect(harness.logs).toHaveLength(3);
    expect(harness.clearLogs).not.toHaveBeenCalled();
  });
});
