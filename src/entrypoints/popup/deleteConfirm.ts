import type { InterceptRule } from '@/types/rule';
import {
  createPendingConfirmState,
  pendingConfirmReducer,
  type PendingConfirmAction,
  type PendingConfirmState,
} from '@/core/confirm/pendingConfirm';

export type PopupDeleteConfirmState = PendingConfirmState<InterceptRule>;
export type PopupDeleteConfirmAction = PendingConfirmAction<InterceptRule>;

export function createDeleteConfirmState(): PopupDeleteConfirmState {
  return createPendingConfirmState<InterceptRule>();
}

export function deleteConfirmReducer(
  state: PopupDeleteConfirmState,
  action: PopupDeleteConfirmAction,
): PopupDeleteConfirmState {
  return pendingConfirmReducer(state, action);
}
