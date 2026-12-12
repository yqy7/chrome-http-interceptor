/**
 * Generic two-step confirmation state machine shared by request-deletion and
 * log-clearing flows. Requesting an action only records a pending value; the
 * destructive work stays with the caller and runs only after a `confirm`
 * action. `cancel` and `confirm` both clear the pending value.
 */
export interface PendingConfirmState<T> {
  pending: T | null;
}

export type PendingConfirmAction<T> =
  | { type: 'request'; item: T }
  | { type: 'cancel' }
  | { type: 'confirm' };

export function createPendingConfirmState<T>(): PendingConfirmState<T> {
  return { pending: null };
}

export function pendingConfirmReducer<T>(
  _state: PendingConfirmState<T>,
  action: PendingConfirmAction<T>,
): PendingConfirmState<T> {
  switch (action.type) {
    case 'request':
      return { pending: action.item };
    case 'cancel':
    case 'confirm':
      return { pending: null };
  }
}
