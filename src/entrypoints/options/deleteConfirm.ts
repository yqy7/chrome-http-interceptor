import {
  createPendingConfirmState,
  pendingConfirmReducer,
  type PendingConfirmAction,
  type PendingConfirmState,
} from '@/core/confirm/pendingConfirm';

export type OptionsDeleteConfirmState = PendingConfirmState<string>;
export type OptionsDeleteConfirmAction = PendingConfirmAction<string>;

export function createOptionsDeleteConfirmState(): OptionsDeleteConfirmState {
  return createPendingConfirmState<string>();
}

export const optionsDeleteConfirmReducer = pendingConfirmReducer<string>;
