import { describe, expect, it } from 'vitest';
import {
  discardNewRuleDraft,
  hasUnsavedChanges,
  isRuleDirty,
  resolveGuardedTransition,
  saveNewRuleDraft,
  selectExistingRule,
  shouldConfirmBeforeLeave,
  startNewRuleDraft,
  type OptionsDraftState,
} from '@/entrypoints/options/draftState';
import { createEmptyRule } from '@/types/rule';

describe('Options New Rule Draft Flow', () => {
  it('starts a new draft without modifying savedRules', () => {
    const existing = createEmptyRule({ id: 'r1', name: 'Existing Rule' });
    const initial: OptionsDraftState = {
      savedRules: [existing],
      selectedRuleId: 'r1',
      draftNewRule: null,
    };

    const next = startNewRuleDraft(initial, 'Rule 2');
    expect(next.savedRules).toHaveLength(1);
    expect(next.savedRules[0]?.id).toBe('r1');
    expect(next.draftNewRule).not.toBeNull();
    expect(next.draftNewRule?.name).toBe('Rule 2');
  });

  it('persists the new rule only when saveNewRuleDraft is called', () => {
    const existing = createEmptyRule({ id: 'r1', name: 'Existing Rule' });
    const initial: OptionsDraftState = {
      savedRules: [existing],
      selectedRuleId: 'r1',
      draftNewRule: null,
    };

    const withDraft = startNewRuleDraft(initial, 'Rule 2');
    const editedDraft = {
      ...withDraft.draftNewRule!,
      name: 'My Saved Mock',
    };

    const saved = saveNewRuleDraft(withDraft, editedDraft);
    expect(saved.draftNewRule).toBeNull();
    expect(saved.savedRules).toHaveLength(2);
    expect(saved.savedRules[0]?.name).toBe('My Saved Mock');
    expect(saved.selectedRuleId).toBe(editedDraft.id);
  });

  it('discards draft without touching savedRules on cancel or selecting another rule', () => {
    const r1 = createEmptyRule({ id: 'r1', name: 'Rule 1' });
    const r2 = createEmptyRule({ id: 'r2', name: 'Rule 2' });
    const initial: OptionsDraftState = {
      savedRules: [r1, r2],
      selectedRuleId: 'r1',
      draftNewRule: null,
    };

    const withDraft = startNewRuleDraft(initial, 'Rule 3');
    const cancelled = discardNewRuleDraft(withDraft);
    expect(cancelled.draftNewRule).toBeNull();
    expect(cancelled.savedRules).toHaveLength(2);
    expect(cancelled.selectedRuleId).toBe('r1');

    const withDraftAgain = startNewRuleDraft(cancelled, 'Rule 3');
    const switched = selectExistingRule(withDraftAgain, 'r2');
    expect(switched.draftNewRule).toBeNull();
    expect(switched.savedRules).toHaveLength(2);
    expect(switched.selectedRuleId).toBe('r2');
  });

  it('detects dirty state accurately across rule fields and reverts to false when restored', () => {
    const base = createEmptyRule({ id: 'r1', name: 'Base Rule' });
    const clone = structuredClone(base);
    expect(isRuleDirty(base, clone)).toBe(false);

    // Name change
    clone.name = 'Edited Rule';
    expect(isRuleDirty(base, clone)).toBe(true);
    clone.name = 'Base Rule';
    expect(isRuleDirty(base, clone)).toBe(false);

    // URL / resourceTypes change
    clone.match.resourceTypes = ['xmlhttprequest'];
    expect(isRuleDirty(base, clone)).toBe(true);
    clone.match.resourceTypes = [];
    expect(isRuleDirty(base, clone)).toBe(false);

    // Header / Query / Body change
    clone.requestModify = {
      ...clone.requestModify,
      headers: [{ op: 'set', name: 'X-Test', value: '1' }],
    };
    expect(isRuleDirty(base, clone)).toBe(true);

    // Block request toggle
    const cloneBlock = structuredClone(base);
    cloneBlock.requestModify = {
      ...cloneBlock.requestModify,
      blockRequest: true,
    };
    expect(isRuleDirty(base, cloneBlock)).toBe(true);

    // Redirect change
    const cloneRedirect = structuredClone(base);
    cloneRedirect.requestModify = {
      ...cloneRedirect.requestModify,
      redirect: { mode: 'url', url: 'https://redirected.example.com' },
    };
    expect(isRuleDirty(base, cloneRedirect)).toBe(true);

    // Script change
    const cloneScript = structuredClone(base);
    cloneScript.requestModify = {
      ...cloneScript.requestModify,
      script: {
        enabled: true,
        code: 'return req;',
        timeoutMs: 3000,
        priority: 0,
        runStage: 'after-declarative',
      },
    };
    expect(isRuleDirty(base, cloneScript)).toBe(true);

    // Priority & runStage change on existing script rule
    const clonePriority = structuredClone(cloneScript);
    clonePriority.requestModify!.script!.priority = 100;
    expect(isRuleDirty(cloneScript, clonePriority)).toBe(true);

    const cloneStage = structuredClone(cloneScript);
    cloneStage.requestModify!.script!.runStage = 'before-declarative';
    expect(isRuleDirty(cloneScript, cloneStage)).toBe(true);
  });

  it('guards navigation only when isDirty is true', () => {
    expect(shouldConfirmBeforeLeave(false)).toBe(false);
    expect(shouldConfirmBeforeLeave(true)).toBe(true);

    const clean = resolveGuardedTransition(false, 'switch-to-logs');
    expect(clean.needsConfirm).toBe(false);
    expect(clean.pendingAction).toBeNull();

    const dirty = resolveGuardedTransition(true, 'switch-to-logs');
    expect(dirty.needsConfirm).toBe(true);
    expect(dirty.pendingAction).toBe('switch-to-logs');
  });

  it('treats an unmodified new draft as having unsaved changes and guards leaving', () => {
    const draft = createEmptyRule({ id: 'draft-1', name: 'Rule 1' });
    const draftCopy = structuredClone(draft);

    // Even when no field has changed yet, isNewDraft=true => hasUnsavedChanges=true
    expect(isRuleDirty(draft, draftCopy)).toBe(false);
    expect(hasUnsavedChanges(true, draft, draftCopy)).toBe(true);
    expect(resolveGuardedTransition(hasUnsavedChanges(true, draft, draftCopy), 'cancel').needsConfirm).toBe(true);

    // Existing unmodified rule => hasUnsavedChanges=false
    expect(hasUnsavedChanges(false, draft, draftCopy)).toBe(false);
    expect(resolveGuardedTransition(hasUnsavedChanges(false, draft, draftCopy), 'switch').needsConfirm).toBe(false);
  });
});
