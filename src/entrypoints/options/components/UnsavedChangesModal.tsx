import { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { I18nKey } from '@/i18n';

type TranslateFn = (key: I18nKey, params?: Record<string, string | number>) => string;

interface UnsavedChangesModalProps {
  open: boolean;
  isNewDraft?: boolean;
  onKeepEditing: () => void;
  onDiscardChanges: () => void;
  t: TranslateFn;
}

export function UnsavedChangesModal({
  open,
  isNewDraft = false,
  onKeepEditing,
  onDiscardChanges,
  t,
}: UnsavedChangesModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onKeepEditing();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onKeepEditing]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-modal-title"
      onClick={onKeepEditing}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-[#3c4043] dark:bg-[#292a2d]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3
              id="unsaved-modal-title"
              className="text-sm font-semibold text-slate-900 dark:text-[#e8eaed]"
            >
              {t('unsavedModal.title')}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-[#9aa0a6]">
              {isNewDraft
                ? t('unsavedModal.draftMessage')
                : t('unsavedModal.message')}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onKeepEditing}
            className="rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
          >
            {t('unsavedModal.keepEditing')}
          </button>
          <button
            type="button"
            onClick={onDiscardChanges}
            className="rounded-md bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
          >
            {t('unsavedModal.discardChanges')}
          </button>
        </div>
      </div>
    </div>
  );
}
