import { Plus, Trash2 } from 'lucide-react';
import type { I18nKey } from '@/i18n';
import type { HeaderOperation, QueryParamOperation } from '@/types/rule';

type TranslateFn = (key: I18nKey, params?: Record<string, string | number>) => string;

interface HeaderTableProps {
  title: string;
  items: HeaderOperation[];
  onChange: (items: HeaderOperation[]) => void;
  t: TranslateFn;
}

export function HeaderTable({ title, items, onChange, t }: HeaderTableProps) {
  const addRow = () => {
    onChange([...items, { op: 'set', name: '', value: '' }]);
  };

  const updateRow = (index: number, patch: Partial<HeaderOperation>) => {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const removeRow = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#3c4043] dark:bg-[#292a2d]">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9aa0a6]">
          {title}
        </h3>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t('table.addHeader')}</span>
        </button>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-slate-400 dark:text-[#9aa0a6]">{t('table.noHeaders')}</p>
      ) : (
        <div className="space-y-2">
          {items.map((row, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <select
                value={row.op}
                onChange={(e) =>
                  updateRow(idx, { op: e.target.value as HeaderOperation['op'] })
                }
                className="w-32 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8] dark:focus:bg-[#202124]"
              >
                <option value="set">{t('table.opSet')}</option>
                <option value="append">{t('table.opAppend')}</option>
                <option value="remove">{t('table.opRemove')}</option>
              </select>
              <input
                type="text"
                value={row.name}
                onChange={(e) => updateRow(idx, { name: e.target.value })}
                placeholder={t('table.headerNamePlaceholder')}
                className="flex-1 rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
              />
              <input
                type="text"
                value={row.op === 'remove' ? '' : (row.value ?? '')}
                disabled={row.op === 'remove'}
                onChange={(e) => updateRow(idx, { value: e.target.value })}
                placeholder={
                  row.op === 'remove'
                    ? t('table.removedPlaceholder')
                    : t('table.headerValuePlaceholder')
                }
                className="flex-1 rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:disabled:bg-[#1a1b1e] dark:disabled:text-[#5f6368] dark:focus:border-[#8ab4f8]"
              />
              <button
                type="button"
                onClick={() => removeRow(idx)}
                title={t('table.deleteRow')}
                className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-[#9aa0a6] dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface QueryParamTableProps {
  items: QueryParamOperation[];
  onChange: (items: QueryParamOperation[]) => void;
  t: TranslateFn;
}

export function QueryParamTable({ items, onChange, t }: QueryParamTableProps) {
  const addRow = () => {
    onChange([...items, { op: 'set', key: '', value: '' }]);
  };

  const updateRow = (index: number, patch: Partial<QueryParamOperation>) => {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const removeRow = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#3c4043] dark:bg-[#292a2d]">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9aa0a6]">
          {t('table.queryTitle')}
        </h3>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t('table.addParam')}</span>
        </button>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-slate-400 dark:text-[#9aa0a6]">{t('table.noParams')}</p>
      ) : (
        <div className="space-y-2">
          {items.map((row, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <select
                value={row.op}
                onChange={(e) =>
                  updateRow(idx, { op: e.target.value as QueryParamOperation['op'] })
                }
                className="w-32 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8] dark:focus:bg-[#202124]"
              >
                <option value="set">{t('table.opSetOrAdd')}</option>
                <option value="remove">{t('table.opRemove')}</option>
              </select>
              <input
                type="text"
                value={row.key}
                onChange={(e) => updateRow(idx, { key: e.target.value })}
                placeholder={t('table.queryKeyPlaceholder')}
                className="flex-1 rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
              />
              <input
                type="text"
                value={row.op === 'remove' ? '' : (row.value ?? '')}
                disabled={row.op === 'remove'}
                onChange={(e) => updateRow(idx, { value: e.target.value })}
                placeholder={
                  row.op === 'remove'
                    ? t('table.removedPlaceholder')
                    : t('table.queryValuePlaceholder')
                }
                className="flex-1 rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:disabled:bg-[#1a1b1e] dark:disabled:text-[#5f6368] dark:focus:border-[#8ab4f8]"
              />
              <button
                type="button"
                onClick={() => removeRow(idx)}
                title={t('table.deleteRow')}
                className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-[#9aa0a6] dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
