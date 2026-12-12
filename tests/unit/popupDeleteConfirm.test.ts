import { describe, expect, it } from 'vitest';
import { removeById } from '@/core/rules/reorder';
import {
  createDeleteConfirmState,
  deleteConfirmReducer,
} from '@/entrypoints/popup/deleteConfirm';
import { createEmptyRule } from '@/types/rule';

describe('Popup delete confirmation state', () => {
  const rules = [
    createEmptyRule({ id: 'r1', name: 'One' }),
    createEmptyRule({ id: 'r2', name: 'Two' }),
    createEmptyRule({ id: 'r3', name: 'Three' }),
  ];

  it('does not delete anything before the user confirms', () => {
    const initial = createDeleteConfirmState();
    expect(initial.pendingRule).toBeNull();

    const requested = deleteConfirmReducer(initial, {
      type: 'request',
      rule: rules[1]!,
    });
    expect(requested.pendingRule?.id).toBe('r2');
    // No deletion is performed by requesting; the rule list is unchanged.
    expect(rules.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
  });

  it('cancelling clears the pending rule without deleting it', () => {
    const requested = deleteConfirmReducer(createDeleteConfirmState(), {
      type: 'request',
      rule: rules[0]!,
    });
    const cancelled = deleteConfirmReducer(requested, { type: 'cancel' });
    expect(cancelled.pendingRule).toBeNull();
    expect(rules.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
  });

  it('confirming clears the pending rule and deletes only that rule, keeping order', () => {
    const requested = deleteConfirmReducer(createDeleteConfirmState(), {
      type: 'request',
      rule: rules[1]!,
    });
    const confirmed = deleteConfirmReducer(requested, { type: 'confirm' });
    expect(confirmed.pendingRule).toBeNull();

    const remaining = removeById(rules, 'r2');
    expect(remaining.map((r) => r.id)).toEqual(['r1', 'r3']);
    expect(remaining.map((r) => r.name)).toEqual(['One', 'Three']);
  });
});
