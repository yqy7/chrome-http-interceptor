import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import type { FrameOrigin } from '@/core/frames';
import type { I18nKey } from '@/i18n';

type Translate = (
  key: I18nKey,
  params?: Record<string, string | number>,
) => string;

export interface FrameOriginSelectProps {
  t: Translate;
  origins: FrameOrigin[];
  value: string | null;
  onChange: (origin: string) => void;
  disabled?: boolean;
  /** Highlights the control after DevTools auto-followed a selected request. */
  highlight?: boolean;
  className?: string;
}

function OriginBadge({
  children,
  tone = 'slate',
}: {
  children: ReactNode;
  tone?: 'slate' | 'rose';
}) {
  return (
    <span
      className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-medium ${
        tone === 'rose'
          ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
          : 'bg-slate-100 text-slate-600 dark:bg-[#35363a] dark:text-[#9aa0a6]'
      }`}
    >
      {children}
    </span>
  );
}

/**
 * Compact "Cookie source" dropdown shared by the Popup and the DevTools panel.
 * Each entry is one origin; same-origin iframes are already merged upstream.
 */
export function FrameOriginSelect({
  t,
  origins,
  value,
  onChange,
  disabled = false,
  highlight = false,
  className = '',
}: FrameOriginSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const selected =
    origins.find((origin) => origin.origin === value) ?? origins[0] ?? null;
  // No iframe origin means there is nothing to switch to; keep the control
  // visible (so the main page still has a source label) but disabled.
  const controlDisabled = disabled || origins.length <= 1;

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const buttonTitle = controlDisabled
    ? origins.length === 0
      ? t('cookie.noSite')
      : t('cookie.sourceNoFrames')
    : t('cookie.sourceLabel');

  return (
    <div ref={rootRef} className={`relative min-w-0 ${className}`}>
      <button
        type="button"
        disabled={controlDisabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t('cookie.sourceLabel')}: ${selected?.origin ?? ''}`}
        title={buttonTitle}
        onClick={() => setOpen((previous) => !previous)}
        className={`flex w-full min-w-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] disabled:cursor-default disabled:opacity-70 ${
          highlight
            ? 'border-indigo-400 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-400/40 dark:border-[#8ab4f8] dark:bg-[#1a73e8]/15 dark:text-[#8ab4f8] dark:ring-[#8ab4f8]/30'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]'
        }`}
      >
        <Globe className="h-3 w-3 shrink-0 text-slate-400 dark:text-[#9aa0a6]" />
        <span className="shrink-0 text-[10px] font-medium text-slate-400 dark:text-[#9aa0a6]">
          {t('cookie.sourceLabel')}
        </span>
        <span
          className="min-w-0 flex-1 truncate text-left font-mono"
          title={selected?.origin}
        >
          {selected?.host || t('cookie.noSite')}
        </span>
        {selected && !selected.isTopLevel && (
          <OriginBadge>{t('cookie.sourceIframe')}</OriginBadge>
        )}
        {selected?.isCrossSite && (
          <OriginBadge tone="rose">{t('cookie.sourceCrossSite')}</OriginBadge>
        )}
        <ChevronDown className="h-3 w-3 shrink-0" />
      </button>

      {open && !controlDisabled && (
        <div
          role="listbox"
          aria-label={t('cookie.sourceLabel')}
          className="absolute left-0 top-full z-30 mt-1 w-max min-w-full max-w-[320px] overflow-hidden rounded-md border border-slate-200 bg-white py-0.5 shadow-lg dark:border-[#5f6368] dark:bg-[#292a2d]"
        >
          {origins.map((origin) => {
            const isSelected = origin.origin === selected?.origin;
            return (
              <button
                key={origin.origin}
                type="button"
                role="option"
                aria-selected={isSelected}
                title={origin.origin}
                onClick={() => {
                  setOpen(false);
                  if (!isSelected) onChange(origin.origin);
                }}
                className={`flex w-full min-w-0 items-center gap-1 px-2 py-1 text-left hover:bg-slate-100 dark:hover:bg-[#35363a] ${
                  isSelected
                    ? 'text-indigo-700 dark:text-[#8ab4f8]'
                    : 'text-slate-700 dark:text-[#e8eaed]'
                }`}
              >
                <span className="min-w-0 flex-1 truncate font-mono text-[11px]">
                  {origin.host}
                </span>
                {origin.isTopLevel && (
                  <OriginBadge>{t('cookie.sourceTopLevel')}</OriginBadge>
                )}
                {!origin.isTopLevel && (
                  <OriginBadge>{t('cookie.sourceIframe')}</OriginBadge>
                )}
                {origin.isCrossSite && (
                  <OriginBadge tone="rose">
                    {t('cookie.sourceCrossSite')}
                  </OriginBadge>
                )}
                {isSelected && (
                  <Check className="h-3 w-3 shrink-0 text-indigo-600 dark:text-[#8ab4f8]" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
