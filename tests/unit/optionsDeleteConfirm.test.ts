import { describe, expect, it } from 'vitest';
import { removeById } from '@/core/rules/reorder';
import {
  createOptionsDeleteConfirmState,
  optionsDeleteConfirmReducer,
} from '@/entrypoints/options/deleteConfirm';
import { createEmptyRule } from '@/types/rule';

describe('Options delete confirmation state', () => {
  const rules = [
    createEmptyRule({ id: 'r1', name: 'One' }),
    createEmptyRule({ id: 'r2', name: 'Two' }),
    createEmptyRule({ id: 'r3', name: 'Three' }),
  ];

  it('does not delete anything before the user confirms', () => {
    const initial = createOptionsDeleteConfirmState();
    expect(initial.pending).toBeNull();

    const requested = optionsDeleteConfirmReducer(initial, {
      type: 'request',
      item: 'r2',
    });
    expect(requested.pending).toBe('r2');
    // Requesting only records the pending id; the config order is unchanged.
    expect(rules.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
  });

  it('cancelling clears the pending id without changing the config order', () => {
    const requested = optionsDeleteConfirmReducer(
      createOptionsDeleteConfirmState(),
      { type: 'request', item: 'r1' },
    );
    const cancelled = optionsDeleteConfirmReducer(requested, {
      type: 'cancel',
    });
    expect(cancelled.pending).toBeNull();
    expect(rules.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
    expect(rules.map((r) => r.name)).toEqual(['One', 'Two', 'Three']);
  });

  it('confirming clears the pending id and removes only that rule, keeping order', () => {
    const requested = optionsDeleteConfirmReducer(
      createOptionsDeleteConfirmState(),
      { type: 'request', item: 'r2' },
    );
    const confirmed = optionsDeleteConfirmReducer(requested, {
      type: 'confirm',
    });
    expect(confirmed.pending).toBeNull();

    const remaining = removeById(rules, 'r2');
    expect(remaining.map((r) => r.id)).toEqual(['r1', 'r3']);
    expect(remaining.map((r) => r.name)).toEqual(['One', 'Three']);
  });

  it('replaces a previously pending id when a different rule is requested', () => {
    const first = optionsDeleteConfirmReducer(
      createOptionsDeleteConfirmState(),
      { type: 'request', item: 'r1' },
    );
    const second = optionsDeleteConfirmReducer(first, {
      type: 'request',
      item: 'r3',
    });
    expect(second.pending).toBe('r3');
    expect(rules.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
  });
});
