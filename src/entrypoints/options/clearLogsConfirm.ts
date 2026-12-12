import {
  createPendingConfirmState,
  pendingConfirmReducer,
  type PendingConfirmAction,
  type PendingConfirmState,
} from '@/core/confirm/pendingConfirm';

/**
 * Pending value is the log count captured when the user requested a clear, so
 * the dialog can state exactly how many entries are about to be removed.
 */
export type ClearLogsConfirmState = PendingConfirmState<number>;
export type ClearLogsConfirmAction = PendingConfirmAction<number>;

export function createClearLogsConfirmState(): ClearLogsConfirmState {
  return createPendingConfirmState<number>();
}

export const clearLogsConfirmReducer = pendingConfirmReducer<number>;
