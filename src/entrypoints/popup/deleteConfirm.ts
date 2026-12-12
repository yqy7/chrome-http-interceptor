import type { InterceptRule } from '@/types/rule';
import {
  createDeleteConfirmState as createSharedDeleteConfirmState,
  deleteConfirmReducer as sharedDeleteConfirmReducer,
  type DeleteConfirmAction,
  type DeleteConfirmState,
} from '@/core/rules/deleteConfirm';

export type PopupDeleteConfirmState = DeleteConfirmState<InterceptRule>;
export type PopupDeleteConfirmAction = DeleteConfirmAction<InterceptRule>;

export function createDeleteConfirmState(): PopupDeleteConfirmState {
  return createSharedDeleteConfirmState<InterceptRule>();
}

export function deleteConfirmReducer(
  state: PopupDeleteConfirmState,
  action: PopupDeleteConfirmAction,
): PopupDeleteConfirmState {
  return sharedDeleteConfirmReducer(state, action);
}
