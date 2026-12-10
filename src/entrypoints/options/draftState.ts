import { createEmptyRule, type InterceptRule } from '@/types/rule';

export interface OptionsDraftState {
  savedRules: InterceptRule[];
  selectedRuleId: string | null;
  draftNewRule: InterceptRule | null;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  if (isPlainRecord(a) && isPlainRecord(b)) {
    const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
    const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!deepEqual(a[k], b[k])) return false;
    }
    return true;
  }

  return false;
}

export function isRuleDirty(
  baseline: InterceptRule | null,
  current: InterceptRule | null,
): boolean {
  if (!baseline || !current) return false;
  return !deepEqual(baseline, current);
}

export function hasUnsavedChanges(
  isNewDraft: boolean,
  baseline: InterceptRule | null,
  current: InterceptRule | null,
): boolean {
  return isNewDraft || isRuleDirty(baseline, current);
}

export function shouldConfirmBeforeLeave(hasUnsaved: boolean): boolean {
  return hasUnsaved;
}

export function resolveGuardedTransition<T>(
  isDirty: boolean,
  action: T,
): { needsConfirm: true; pendingAction: T } | { needsConfirm: false; pendingAction: null } {
  if (shouldConfirmBeforeLeave(isDirty)) {
    return { needsConfirm: true, pendingAction: action };
  }
  return { needsConfirm: false, pendingAction: null };
}

export function startNewRuleDraft(
  state: OptionsDraftState,
  defaultName: string,
): OptionsDraftState {
  return {
    ...state,
    draftNewRule: createEmptyRule({ name: defaultName }),
  };
}

export function saveNewRuleDraft(
  state: OptionsDraftState,
  ruleToSave: InterceptRule,
): OptionsDraftState {
  const now = Date.now();
  const finalized: InterceptRule = {
    ...ruleToSave,
    createdAt: ruleToSave.createdAt || now,
    updatedAt: now,
  };
  return {
    savedRules: [finalized, ...state.savedRules],
    selectedRuleId: finalized.id,
    draftNewRule: null,
  };
}

export function discardNewRuleDraft(
  state: OptionsDraftState,
): OptionsDraftState {
  const stillExists =
    state.selectedRuleId !== null &&
    state.savedRules.some((r) => r.id === state.selectedRuleId);
  return {
    ...state,
    draftNewRule: null,
    selectedRuleId: stillExists
      ? state.selectedRuleId
      : (state.savedRules[0]?.id ?? null),
  };
}

export function selectExistingRule(
  state: OptionsDraftState,
  ruleId: string,
): OptionsDraftState {
  return {
    ...state,
    draftNewRule: null,
    selectedRuleId: ruleId,
  };
}
