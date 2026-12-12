/**
 * Shared two-step delete confirmation state machine used by both the Popup and
 * the Options Workbench. Requesting a deletion only records a pending item;
 * nothing is removed until the caller handles a `confirm` action.
 */
export interface DeleteConfirmState<T> {
  pending: T | null;
}

export type DeleteConfirmAction<T> =
  | { type: 'request'; item: T }
  | { type: 'cancel' }
  | { type: 'confirm' };

export function createDeleteConfirmState<T>(): DeleteConfirmState<T> {
  return { pending: null };
}

export function deleteConfirmReducer<T>(
  _state: DeleteConfirmState<T>,
  action: DeleteConfirmAction<T>,
): DeleteConfirmState<T> {
  switch (action.type) {
    case 'request':
      return { pending: action.item };
    case 'cancel':
    case 'confirm':
      return { pending: null };
  }
}
