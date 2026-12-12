import { useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { formatCopyField, type CopyFieldMode } from '@/core/devtools/copyField';
import type { I18nKey } from '@/i18n';

type Translate = (
  key: I18nKey,
  params?: Record<string, string | number>,
) => string;

interface FieldCopyButtonProps {
  name: string;
  value: string;
  t: Translate;
  /** Returns true when the text reached the clipboard. */
  onCopy: (text: string) => Promise<boolean>;
}

type CopyStatus = 'idle' | 'copied' | 'failed';

/**
 * Compact "Copy" button with a two-item menu, shown before the Edit button of
 * header/query-param rows in the DevTools panel. Closes on Escape or an outside
 * click and degrades to a visible failure hint when the clipboard is blocked.
 */
export function FieldCopyButton({
  name,
  value,
  t,
  onCopy,
}: FieldCopyButtonProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<CopyStatus>('idle');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const copy = async (mode: CopyFieldMode) => {
    setOpen(false);
    const copied = await onCopy(formatCopyField(name, value, mode));
    setStatus(copied ? 'copied' : 'failed');
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setStatus('idle'), 1600);
  };

  const label =
    status === 'copied'
      ? t('devtools.copied')
      : status === 'failed'
        ? t('devtools.copyFailedShort')
        : t('devtools.copyField');

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('devtools.copyField')}
        className={`inline-flex items-center gap-1 rounded border bg-white px-1.5 py-0.5 text-[11px] hover:bg-slate-100 dark:bg-[#202124] ${
          status === 'failed'
            ? 'border-rose-300 text-rose-600 dark:border-rose-500/50 dark:text-rose-300'
            : 'border-slate-200 text-slate-700 dark:border-[#3c4043] dark:text-[#e8eaed] dark:hover:bg-[#35363a]'
        }`}
      >
        {status === 'copied' ? (
          <Check className="h-2.5 w-2.5 text-emerald-500 dark:text-emerald-400" />
        ) : status === 'failed' ? (
          <X className="h-2.5 w-2.5" />
        ) : (
          <Copy className="h-2.5 w-2.5" />
        )}
        <span>{label}</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-30 mt-1 w-52 overflow-hidden rounded-md border border-slate-200 bg-white py-0.5 shadow-lg dark:border-[#5f6368] dark:bg-[#292a2d]"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void copy('value')}
            className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
          >
            <Copy className="h-3 w-3 shrink-0" />
            <span>{t('devtools.copyFieldValue')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void copy('line')}
            className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
          >
            <Copy className="h-3 w-3 shrink-0" />
            <span>{t('devtools.copyFieldLine')}</span>
          </button>
        </div>
      )}
    </div>
  );
}
