import { AlertCircle, ArrowRightLeft } from 'lucide-react';
import { validateRedirectModification } from '@/core/redirect';
import type { I18nKey } from '@/i18n';
import type {
  RedirectMode,
  RedirectModification,
  UrlMatchType,
} from '@/types/rule';

type TranslateFn = (key: I18nKey, params?: Record<string, string | number>) => string;

interface RedirectEditorProps {
  value: RedirectModification;
  matchType: UrlMatchType;
  hasQueryParams: boolean;
  hasShortCircuitMock: boolean;
  onChange: (next: RedirectModification) => void;
  t: TranslateFn;
}

export function RedirectEditor({
  value,
  matchType,
  hasQueryParams,
  hasShortCircuitMock,
  onChange,
  t,
}: RedirectEditorProps) {
  const errKey = validateRedirectModification(value, matchType) as I18nKey | null;

  const handleModeChange = (mode: RedirectMode) => {
    if (mode === 'none') {
      onChange({ mode: 'none' });
    } else if (mode === 'url') {
      onChange({ mode: 'url', url: value.url ?? '' });
    } else if (mode === 'transform') {
      onChange({
        mode: 'transform',
        transform: value.transform ?? {},
      });
    } else if (mode === 'regex-substitution') {
      onChange({
        mode: 'regex-substitution',
        regexSubstitution: value.regexSubstitution ?? '',
      });
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#3c4043] dark:bg-[#292a2d]">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9aa0a6]">
          <ArrowRightLeft className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
          <span>{t('redirect.title')}</span>
        </h3>
        <select
          value={value.mode}
          onChange={(e) => handleModeChange(e.target.value as RedirectMode)}
          className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8] dark:focus:bg-[#202124]"
        >
          <option value="none">{t('redirect.modeNone')}</option>
          <option value="url">{t('redirect.modeUrl')}</option>
          <option value="transform">{t('redirect.modeTransform')}</option>
          <option value="regex-substitution">{t('redirect.modeRegexSub')}</option>
        </select>
      </div>
      <p className="mb-3 text-xs text-slate-500 dark:text-[#9aa0a6]">{t('redirect.subtitle')}</p>

      {value.mode === 'none' && (
        <p className="text-xs text-slate-400 dark:text-[#9aa0a6]">{t('redirect.noneHint')}</p>
      )}

      {value.mode === 'url' && (
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
            {t('redirect.urlLabel')}
          </label>
          <input
            type="text"
            value={value.url ?? ''}
            onChange={(e) =>
              onChange({ ...value, mode: 'url', url: e.target.value })
            }
            placeholder={t('redirect.urlPlaceholder')}
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
          />
        </div>
      )}

      {value.mode === 'transform' && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500 dark:text-[#9aa0a6]">{t('redirect.transformHint')}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
              {t('redirect.schemeLabel')}
            </label>
            <select
              value={value.transform?.scheme ?? ''}
              onChange={(e) => {
                const raw = e.target.value;
                onChange({
                  ...value,
                  mode: 'transform',
                  transform: {
                    ...value.transform,
                    scheme:
                      raw === 'http' || raw === 'https' ? raw : undefined,
                  },
                });
              }}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8] dark:focus:bg-[#202124]"
            >
              <option value="">{t('redirect.schemeKeep')}</option>
              <option value="https">https</option>
              <option value="http">http</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
              {t('redirect.hostLabel')}
            </label>
            <input
              type="text"
              value={value.transform?.host ?? ''}
              onChange={(e) =>
                onChange({
                  ...value,
                  mode: 'transform',
                  transform: { ...value.transform, host: e.target.value },
                })
              }
              placeholder={t('redirect.hostPlaceholder')}
              className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
              {t('redirect.portLabel')}
            </label>
            <input
              type="text"
              value={value.transform?.port ?? ''}
              onChange={(e) =>
                onChange({
                  ...value,
                  mode: 'transform',
                  transform: { ...value.transform, port: e.target.value },
                })
              }
              placeholder={t('redirect.portPlaceholder')}
              className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
              {t('redirect.pathLabel')}
            </label>
            <input
              type="text"
              value={value.transform?.path ?? ''}
              onChange={(e) =>
                onChange({
                  ...value,
                  mode: 'transform',
                  transform: { ...value.transform, path: e.target.value },
                })
              }
              placeholder={t('redirect.pathPlaceholder')}
              className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
            />
          </div>
          </div>
        </div>
      )}

      {value.mode === 'regex-substitution' && (
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
            {t('redirect.regexSubLabel')}
          </label>
          <input
            type="text"
            value={value.regexSubstitution ?? ''}
            onChange={(e) =>
              onChange({
                ...value,
                mode: 'regex-substitution',
                regexSubstitution: e.target.value,
              })
            }
            placeholder={t('redirect.regexSubPlaceholder')}
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
          />
          <p className="mt-1 text-[11px] text-slate-500 dark:text-[#9aa0a6]">
            {t('redirect.regexHint')}
          </p>
        </div>
      )}

      {errKey && (
        <div className="mt-2.5 flex items-center gap-1.5 rounded bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{t(errKey)}</span>
        </div>
      )}

      {value.mode !== 'none' && (
        <div className="mt-3 space-y-1.5 text-[11px] text-slate-500 dark:text-[#9aa0a6]">
          <p>{t('redirect.loopTip')}</p>
          {(value.mode === 'url' || value.mode === 'regex-substitution') &&
            hasQueryParams && (
              <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                {t('redirect.queryOverrideNote')}
              </p>
            )}
          {hasShortCircuitMock && (
            <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
              {t('redirect.mockOverrideNote')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
