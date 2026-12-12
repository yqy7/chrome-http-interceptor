import { useEffect, useId, useRef } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /**
   * `sm` (default) keeps the compact Popup sizing; `md` is roomier for the
   * full-page Options Workbench.
   */
  size?: 'sm' | 'md';
}

/**
 * Small themed confirmation layer for the Popup and Options Workbench. Uses a
 * custom overlay instead of `window.confirm` so it matches the extension theme
 * and is not blocked by the browser's popup UI.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  size = 'sm',
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancelRef.current();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  const isWide = size === 'md';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 dark:bg-black/60"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className={`w-full ${
          isWide ? 'max-w-[420px] p-5' : 'max-w-[320px] p-4'
        } rounded-xl border border-slate-200 bg-white shadow-xl dark:border-[#5f6368] dark:bg-[#292a2d]`}
      >
        <h2
          id={titleId}
          className={`${
            isWide ? 'text-base' : 'text-sm'
          } font-semibold text-slate-900 dark:text-[#e8eaed]`}
        >
          {title}
        </h2>
        <p
          id={descriptionId}
          className={`mt-1.5 ${
            isWide ? 'text-sm' : 'text-xs'
          } leading-relaxed text-slate-500 dark:text-[#9aa0a6]`}
        >
          {description}
        </p>
        <div className={`${isWide ? 'mt-5' : 'mt-4'} flex justify-end gap-2`}>
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className={`rounded-md border border-slate-200 bg-white ${
              isWide ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs'
            } font-medium text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 dark:border-[#5f6368] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]`}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-md bg-rose-600 ${
              isWide ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs'
            } font-medium text-white hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/40 dark:bg-rose-500 dark:hover:bg-rose-600`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
