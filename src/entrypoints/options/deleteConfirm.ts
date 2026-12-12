import {
  createDeleteConfirmState,
  deleteConfirmReducer,
  type DeleteConfirmAction,
  type DeleteConfirmState,
} from '@/core/rules/deleteConfirm';

export type OptionsDeleteConfirmState = DeleteConfirmState<string>;
export type OptionsDeleteConfirmAction = DeleteConfirmAction<string>;

export function createOptionsDeleteConfirmState(): OptionsDeleteConfirmState {
  return createDeleteConfirmState<string>();
}

export const optionsDeleteConfirmReducer = deleteConfirmReducer<string>;
