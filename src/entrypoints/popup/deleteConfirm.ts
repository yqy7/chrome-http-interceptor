import type { InterceptRule } from '@/types/rule';

export interface DeleteConfirmState {
  pendingRule: InterceptRule | null;
}

export type DeleteConfirmAction =
  | { type: 'request'; rule: InterceptRule }
  | { type: 'cancel' }
  | { type: 'confirm' };

export function createDeleteConfirmState(): DeleteConfirmState {
  return { pendingRule: null };
}

export function deleteConfirmReducer(
  _state: DeleteConfirmState,
  action: DeleteConfirmAction,
): DeleteConfirmState {
  switch (action.type) {
    case 'request':
      return { pendingRule: action.rule };
    case 'cancel':
      return { pendingRule: null };
    case 'confirm':
      return { pendingRule: null };
  }
}
