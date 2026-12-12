import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { FileUp, X } from 'lucide-react';
import {
  applyImportedCookies,
  type ImportCookieFailure,
  type ImportCookiesResult,
} from '@/core/cookies/import';
import {
  parseCookies,
  type CookieFileFormat,
  type CookieParseErrorReason,
  type ParsedCookieEntry,
} from '@/core/cookies/serialize';
import type { I18nKey } from '@/i18n';

type Translate = (
  key: I18nKey,
  params?: Record<string, string | number>,
) => string;

const FORMAT_LABEL_KEYS: Record<CookieFileFormat, I18nKey> = {
  json: 'cookie.importFormatJson',
  netscape: 'cookie.importFormatNetscape',
  pairs: 'cookie.importFormatPairs',
};

const PROBLEM_KEYS: Record<CookieParseErrorReason, I18nKey> = {
  invalidJson: 'cookie.importReasonInvalidJson',
  invalidEntry: 'cookie.importReasonInvalidEntry',
  invalidLine: 'cookie.importReasonInvalidLine',
  missingName: 'cookie.importReasonMissingName',
  missingDomain: 'cookie.importReasonMissingDomain',
  invalidDomain: 'cookie.importReasonInvalidDomain',
  invalidExpiry: 'cookie.importReasonInvalidExpiry',
  invalidPartitionKey: 'cookie.importReasonInvalidPartitionKey',
};

function failureReason(
  failure: ImportCookieFailure,
  t: Translate,
): string {
  if (failure.code === 'chrome') {
    return failure.message ?? t('cookie.importReasonInvalidEntry');
  }
  return t(PROBLEM_KEYS[failure.code]);
}

interface CookieImportDialogProps {
  t: Translate;
  /** Active tab host, used only for entries that carry no domain. */
  host: string;
  onImported: () => void;
  onClose: () => void;
}

export function CookieImportDialog({
  t,
  host,
  onImported,
  onClose,
}: CookieImportDialogProps) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportCookiesResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const parsed = useMemo(() => parseCookies(text), [text]);
  const entryHost = (entry: ParsedCookieEntry) => entry.domain || host;
  const canImport = parsed.entries.length > 0 && !importing;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !importing) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [importing, onClose]);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      setText(content);
      setFileName(file.name);
      setFileError(null);
      setResult(null);
    } catch (error) {
      setFileError(error instanceof Error ? error.message : String(error));
    }
  };

  const runImport = async () => {
    if (!canImport) return;
    setImporting(true);
    const imported = await applyImportedCookies(
      parsed.entries,
      host || undefined,
    );
    setImporting(false);
    setResult(imported);
    if (imported.imported > 0) onImported();
  };

  const inputClass =
    'w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 dark:bg-black/60"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !importing) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-full w-full max-w-[380px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-[#5f6368] dark:bg-[#292a2d]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-[#3c4043]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#e8eaed]">
            {t('cookie.importTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            aria-label={t('cookie.importClose')}
            title={t('cookie.importClose')}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-3 py-3 [scrollbar-gutter:stable]">
          {result ? (
            <div className="space-y-2">
              <p className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-700 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed]">
                {t('cookie.importResult', {
                  success: result.imported,
                  failed: result.failed,
                })}
              </p>
              {result.failures.length > 0 && (
                <ul className="max-h-52 space-y-1 overflow-y-auto rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-[10px] leading-relaxed text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                  {result.failures.map((failure, index) => (
                    <li key={index} className="break-all">
                      {t('cookie.importFailureLine', {
                        name: failure.entry.name,
                        domain: entryHost(failure.entry) || '—',
                        reason: failureReason(failure, t),
                      })}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-[#9aa0a6]">
                {t('cookie.importDesc')}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                >
                  <FileUp className="h-3 w-3" />
                  <span>{t('cookie.importFile')}</span>
                </button>
                {fileName && (
                  <span className="min-w-0 truncate font-mono text-[10px] text-slate-500 dark:text-[#9aa0a6]">
                    {fileName}
                  </span>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.txt,application/json,text/plain"
                  onChange={(event) => void handleFile(event)}
                  className="hidden"
                />
              </div>

              {fileError && (
                <p className="text-[10px] text-rose-600 dark:text-rose-300">
                  {fileError}
                </p>
              )}

              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-[#9aa0a6]">
                  {t('cookie.importPaste')}
                </span>
                <textarea
                  value={text}
                  onChange={(event) => {
                    setText(event.target.value);
                    setResult(null);
                  }}
                  placeholder={t('cookie.importPastePlaceholder')}
                  rows={5}
                  className={`${inputClass} resize-y font-mono`}
                />
              </label>

              {text.trim() !== '' && (
                <div className="space-y-1.5">
                  {parsed.format && (
                    <p className="text-[10px] text-slate-500 dark:text-[#9aa0a6]">
                      {t('cookie.importDetected', {
                        format: t(FORMAT_LABEL_KEYS[parsed.format]),
                      })}
                    </p>
                  )}
                  <p className="text-[11px] font-medium text-slate-700 dark:text-[#e8eaed]">
                    {parsed.entries.length > 0
                      ? t('cookie.importPreview', {
                          count: parsed.entries.length,
                        })
                      : t('cookie.importNoEntries')}
                  </p>

                  {parsed.format === 'pairs' && parsed.entries.length > 0 && (
                    <p className="text-[10px] leading-relaxed text-amber-700 dark:text-amber-300">
                      {t('cookie.importPairsHint', { host: host || '—' })}
                    </p>
                  )}

                  {parsed.entries.length > 0 && (
                    <ul className="max-h-32 space-y-0.5 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[10px] text-slate-600 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#9aa0a6]">
                      {parsed.entries.map((entry, index) => (
                        <li key={index} className="flex min-w-0 gap-1">
                          <span className="min-w-0 flex-1 truncate">
                            {entry.name}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-right">
                            {entryHost(entry) || '—'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {parsed.problems.length > 0 && (
                    <div className="space-y-0.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] leading-relaxed text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                      <p className="font-medium">
                        {t('cookie.importProblems', {
                          count: parsed.problems.length,
                        })}
                      </p>
                      {parsed.problems.map((problem, index) => (
                        <p key={index} className="break-all">
                          {t('cookie.importProblemLine', {
                            line: problem.line,
                            reason: t(PROBLEM_KEYS[problem.reason]),
                          })}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-3 py-2.5 dark:border-[#3c4043]">
          {result ? (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
            >
              {t('cookie.importClose')}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={importing}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#5f6368] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
              >
                {t('cookie.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void runImport()}
                disabled={!canImport}
                className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
              >
                {importing
                  ? t('cookie.importing')
                  : t('cookie.importAction', { count: parsed.entries.length })}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
