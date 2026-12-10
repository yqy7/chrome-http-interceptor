import { useEffect, useState } from 'react';
import { Plus, Trash2, Wand2 } from 'lucide-react';
import type { I18nKey } from '@/i18n';
import type {
  BodyModification,
  BodyModifyMode,
  JsonPathPatch,
} from '@/types/rule';

type TranslateFn = (key: I18nKey, params?: Record<string, string | number>) => string;

interface BodyModifyEditorProps {
  title: string;
  value: BodyModification;
  onChange: (next: BodyModification) => void;
  t: TranslateFn;
}

export function BodyModifyEditor({
  title,
  value,
  onChange,
  t,
}: BodyModifyEditorProps) {
  const [mergeText, setMergeText] = useState(() =>
    JSON.stringify(value.jsonMerge ?? {}, null, 2),
  );
  const [jsonError, setJsonError] = useState<string | null>(null);

  useEffect(() => {
    setMergeText(JSON.stringify(value.jsonMerge ?? {}, null, 2));
    setJsonError(null);
  }, [value.mode, value.jsonMerge]);

  const handleModeChange = (mode: BodyModifyMode) => {
    setJsonError(null);
    if (mode === 'none') {
      onChange({ mode: 'none' });
    } else if (mode === 'replace') {
      onChange({ mode: 'replace', content: value.content ?? '' });
    } else if (mode === 'json-merge') {
      const mergeObj = value.jsonMerge ?? {};
      setMergeText(JSON.stringify(mergeObj, null, 2));
      onChange({ mode: 'json-merge', jsonMerge: mergeObj });
    } else if (mode === 'json-path') {
      onChange({
        mode: 'json-path',
        jsonPatches: value.jsonPatches ?? [{ path: '', op: 'set', value: '' }],
      });
    }
  };

  const handleMergeTextChange = (text: string) => {
    setMergeText(text);
    try {
      const parsed = text.trim() ? JSON.parse(text) : {};
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        setJsonError(t('body.jsonMergeObjError'));
        return;
      }
      setJsonError(null);
      onChange({ ...value, mode: 'json-merge', jsonMerge: parsed });
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : t('body.invalidJson'));
    }
  };

  const formatContentJson = () => {
    if (value.mode === 'replace') {
      try {
        const parsed = JSON.parse(value.content ?? '');
        setJsonError(null);
        onChange({ ...value, content: JSON.stringify(parsed, null, 2) });
      } catch (err) {
        setJsonError(err instanceof Error ? err.message : t('body.invalidJson'));
      }
    } else if (value.mode === 'json-merge') {
      try {
        const parsed = JSON.parse(mergeText);
        setJsonError(null);
        const formatted = JSON.stringify(parsed, null, 2);
        setMergeText(formatted);
        onChange({ ...value, jsonMerge: parsed });
      } catch (err) {
        setJsonError(err instanceof Error ? err.message : t('body.invalidJson'));
      }
    }
  };

  const patches = value.jsonPatches ?? [];

  const updatePatch = (idx: number, patch: Partial<JsonPathPatch>) => {
    const next = patches.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    onChange({ ...value, mode: 'json-path', jsonPatches: next });
  };

  const addPatch = () => {
    onChange({
      ...value,
      mode: 'json-path',
      jsonPatches: [...patches, { path: '', op: 'set', value: '' }],
    });
  };

  const removePatch = (idx: number) => {
    onChange({
      ...value,
      mode: 'json-path',
      jsonPatches: patches.filter((_, i) => i !== idx),
    });
  };

  const parsePatchValue = (raw: string): unknown => {
    const trimmed = raw.trim();
    if (trimmed === 'true') return true;
    if (trimmed === 'false') return false;
    if (trimmed === 'null') return null;
    if (trimmed !== '' && !Number.isNaN(Number(trimmed))) return Number(trimmed);
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return raw;
      }
    }
    return raw;
  };

  const stringifyPatchValue = (val: unknown): string => {
    if (val === undefined) return '';
    if (typeof val === 'string') return val;
    return JSON.stringify(val);
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
          {title}
        </h3>
        <div className="flex items-center gap-2">
          <select
            value={value.mode}
            onChange={(e) => handleModeChange(e.target.value as BodyModifyMode)}
            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            <option value="none">{t('body.modeNone')}</option>
            <option value="replace">{t('body.modeReplace')}</option>
            <option value="json-merge">{t('body.modeJsonMerge')}</option>
            <option value="json-path">{t('body.modeJsonPath')}</option>
          </select>

          {(value.mode === 'replace' || value.mode === 'json-merge') && (
            <button
              type="button"
              onClick={formatContentJson}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Wand2 className="h-3 w-3" />
              <span>{t('body.formatJson')}</span>
            </button>
          )}
        </div>
      </div>

      {value.mode === 'none' && (
        <p className="text-xs text-slate-400">{t('body.noneHint')}</p>
      )}

      {value.mode === 'replace' && (
        <div>
          <textarea
            rows={7}
            value={value.content ?? ''}
            onChange={(e) => {
              setJsonError(null);
              onChange({ ...value, mode: 'replace', content: e.target.value });
            }}
            placeholder={t('body.replacePlaceholder')}
            className="w-full rounded-md border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
      )}

      {value.mode === 'json-merge' && (
        <div>
          <p className="mb-1.5 text-[11px] text-slate-500">
            {t('body.jsonMergeHint')}
          </p>
          <textarea
            rows={6}
            value={mergeText}
            onChange={(e) => handleMergeTextChange(e.target.value)}
            placeholder={t('body.jsonMergePlaceholder')}
            className="w-full rounded-md border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
      )}

      {value.mode === 'json-path' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-slate-500">{t('body.jsonPathHint')}</p>
            <button
              type="button"
              onClick={addPatch}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3 w-3" />
              <span>{t('body.addPatch')}</span>
            </button>
          </div>

          {patches.map((patch, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <select
                value={patch.op}
                onChange={(e) =>
                  updatePatch(idx, { op: e.target.value as JsonPathPatch['op'] })
                }
                className="w-28 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700"
              >
                <option value="set">{t('table.opSet')}</option>
                <option value="remove">{t('table.opRemove')}</option>
              </select>
              <input
                type="text"
                value={patch.path}
                onChange={(e) => updatePatch(idx, { path: e.target.value })}
                placeholder={t('body.patchPathPlaceholder')}
                className="flex-1 rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                disabled={patch.op === 'remove'}
                value={patch.op === 'remove' ? '' : stringifyPatchValue(patch.value)}
                onChange={(e) =>
                  updatePatch(idx, { value: parsePatchValue(e.target.value) })
                }
                placeholder={
                  patch.op === 'remove'
                    ? t('table.removedPlaceholder')
                    : t('body.patchValuePlaceholder')
                }
                className="flex-1 rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => removePatch(idx)}
                title={t('table.deleteRow')}
                className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {jsonError && (
        <p className="mt-2 rounded bg-rose-50 px-2.5 py-1.5 text-xs text-rose-600">
          {jsonError}
        </p>
      )}
    </div>
  );
}
