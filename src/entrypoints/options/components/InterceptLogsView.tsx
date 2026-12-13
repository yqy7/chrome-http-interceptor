import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import type { I18nKey } from '@/i18n';
import {
  buildLogsExport,
  deriveLogsExportFilename,
} from '@/core/logs/export';
import { triggerBlobDownload } from '@/core/devtools/export';
import type {
  InterceptLogAction,
  InterceptLogEntry,
  InterceptLogLevel,
  InterceptLogOutcome,
  InterceptLogReasonCode,
} from '@/types/log';

type TranslateFn = (key: I18nKey, params?: Record<string, string | number>) => string;

interface InterceptLogsViewProps {
  logs: InterceptLogEntry[];
  loading: boolean;
  loggingEnabled: boolean;
  onToggleLogging: (enabled: boolean) => void;
  onRequestClearLogs: () => void;
  onJumpToRule: (ruleId: string) => void;
  t: TranslateFn;
}

const LEVEL_STYLES: Record<InterceptLogLevel, string> = {
  info: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  warn: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  error: 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
};

const OUTCOME_KEYS: Record<InterceptLogOutcome, I18nKey> = {
  modified: 'logs.outcome.modified',
  mocked: 'logs.outcome.mocked',
  blocked: 'logs.outcome.blocked',
  skipped: 'logs.outcome.skipped',
  partial: 'logs.outcome.partial',
  error: 'logs.outcome.error',
};

const ACTION_KEYS: Record<InterceptLogAction, I18nKey> = {
  block: 'logs.action.block',
  redirect: 'logs.action.redirect',
  requestScript: 'logs.action.requestScript',
  responseScript: 'logs.action.responseScript',
  requestBody: 'logs.action.requestBody',
  responseBody: 'logs.action.responseBody',
  responseStatus: 'logs.action.responseStatus',
  responseHeaders: 'logs.action.responseHeaders',
  shortCircuitMock: 'logs.action.shortCircuitMock',
  delay: 'logs.action.delay',
};

const REASON_KEYS: Record<InterceptLogReasonCode, I18nKey> = {
  'opaque-no-cors': 'logs.reason.opaque-no-cors',
  'invalid-json-body': 'logs.reason.invalid-json-body',
  'unsupported-body-type': 'logs.reason.unsupported-body-type',
  'script-error': 'logs.reason.script-error',
  'sync-xhr-script-skipped': 'logs.reason.sync-xhr-script-skipped',
  'hook-error': 'logs.reason.hook-error',
};

function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

export function InterceptLogsView({
  logs,
  loading,
  loggingEnabled,
  onToggleLogging,
  onRequestClearLogs,
  onJumpToRule,
  t,
}: InterceptLogsViewProps) {
  const [levelFilter, setLevelFilter] = useState<'all' | InterceptLogLevel>('all');
  const [search, setSearch] = useState('');
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!exportNotice) return;
    const timer = setTimeout(() => setExportNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [exportNotice]);

  const warnErrorCount = useMemo(
    () => logs.filter((l) => l.level === 'warn' || l.level === 'error').length,
    [logs],
  );

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (!q) return true;
      const reasonText = entry.reasonCode ? t(REASON_KEYS[entry.reasonCode]) : '';
      return (
        entry.url.toLowerCase().includes(q) ||
        entry.ruleName.toLowerCase().includes(q) ||
        (entry.pageUrl?.toLowerCase().includes(q) ?? false) ||
        (entry.reasonCode?.toLowerCase().includes(q) ?? false) ||
        reasonText.toLowerCase().includes(q)
      );
    });
  }, [logs, levelFilter, search, t]);

  const handleExportJson = () => {
    if (filteredLogs.length === 0) return;
    const now = new Date();
    const payload = buildLogsExport(filteredLogs, {
      exportedAt: now,
      extensionVersion: chrome.runtime.getManifest().version,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    triggerBlobDownload(blob, deriveLogsExportFilename(now));
    setExportNotice(t('logs.exportSuccess', { count: payload.count }));
  };

  return (
    <div className="flex h-screen flex-1 flex-col overflow-hidden bg-slate-100 dark:bg-[#202124]">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4 dark:border-[#3c4043] dark:bg-[#292a2d]">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#e8eaed]">
              {t('logs.title')}
            </h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-[#35363a] dark:text-[#9aa0a6]">
              {t('logs.totalCount', { count: logs.length })}
            </span>
            {warnErrorCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                <AlertTriangle className="h-3 w-3" />
                {t('logs.warnErrorCount', { count: warnErrorCount })}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#9aa0a6]">{t('logs.subtitle')}</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-[#3c4043] dark:bg-[#202124]">
            <span className="text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
              {t('logs.loggingToggle')}
            </span>
            <ToggleSwitch
              size="sm"
              checked={loggingEnabled}
              onChange={onToggleLogging}
              ariaLabel={t('logs.loggingToggle')}
            />
          </div>

          <button
            type="button"
            disabled={filteredLogs.length === 0}
            onClick={handleExportJson}
            title={
              filteredLogs.length === 0
                ? t('logs.exportEmptyHint')
                : t('logs.exportTooltip', { count: filteredLogs.length })
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-40 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('logs.exportBtn')}</span>
          </button>

          {exportNotice && (
            <span
              role="status"
              className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
            >
              {exportNotice}
            </span>
          )}

          {/* Wrap the button so the empty-state hint still shows as a
              tooltip while the button itself is disabled. */}
          <span
            className="inline-flex"
            title={
              logs.length === 0 ? t('logs.clearEmptyHint') : undefined
            }
          >
            <button
              type="button"
              disabled={logs.length === 0}
              onClick={onRequestClearLogs}
              title={
                logs.length === 0
                  ? undefined
                  : t('logs.clearTooltip', { count: logs.length })
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('logs.clearBtn')}</span>
            </button>
          </span>
        </div>
      </header>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-2.5 dark:border-[#3c4043] dark:bg-[#292a2d]">
        <div className="flex items-center gap-1.5">
          {(['all', 'info', 'warn', 'error'] as const).map((lvl) => {
            const labelKey: Record<typeof lvl, I18nKey> = {
              all: 'logs.filterAll',
              info: 'logs.filterInfo',
              warn: 'logs.filterWarn',
              error: 'logs.filterError',
            };
            const active = levelFilter === lvl;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white dark:bg-[#1a73e8]'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#202124] dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]'
                }`}
              >
                {t(labelKey[lvl])}
              </button>
            );
          })}
        </div>

        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-[#9aa0a6]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('logs.searchPlaceholder')}
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8] dark:focus:bg-[#202124]"
          />
        </div>
      </div>

      {/* Log List */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-5xl">
          {loading ? (
            <div className="py-16 text-center text-xs text-slate-400 dark:text-[#9aa0a6]">
              {t('app.loading')}
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-[#3c4043] dark:bg-[#292a2d]">
              <p className="text-sm font-medium text-slate-700 dark:text-[#e8eaed]">
                {logs.length === 0
                  ? t('logs.emptyTitle')
                  : t('logs.emptyFilterTitle')}
              </p>
              <p className="mt-1 text-xs text-slate-400 dark:text-[#9aa0a6]">
                {logs.length === 0
                  ? t('logs.emptyDesc')
                  : t('logs.emptyFilterDesc')}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {filteredLogs.map((entry) => (
                <li
                  key={entry.id}
                  className={`rounded-lg border bg-white p-4 shadow-2xs dark:bg-[#292a2d] ${
                    entry.level === 'warn'
                      ? 'border-amber-300 dark:border-amber-500/40'
                      : entry.level === 'error'
                        ? 'border-rose-300 dark:border-rose-500/40'
                        : 'border-slate-200 dark:border-[#3c4043]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${LEVEL_STYLES[entry.level]}`}
                      >
                        {entry.level === 'info' && (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        {entry.level === 'warn' && (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        {entry.level === 'error' && (
                          <XCircle className="h-3 w-3" />
                        )}
                        {t(`logs.level.${entry.level}`)}
                      </span>

                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-600 dark:bg-[#35363a] dark:text-[#9aa0a6]">
                        {entry.channel}
                      </span>

                      <span className="cursor-text rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 dark:bg-[#1a73e8]/15 dark:text-[#8ab4f8]">
                        {entry.method}
                      </span>

                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-[#35363a] dark:text-[#e8eaed]">
                        {t(OUTCOME_KEYS[entry.outcome])}
                      </span>

                      {entry.statusCode !== undefined && (
                        <span className="font-mono text-[11px] font-medium text-slate-600 dark:text-[#9aa0a6]">
                          HTTP {entry.statusCode}
                        </span>
                      )}

                      {entry.durationMs !== undefined && (
                        <span className="font-mono text-[11px] text-slate-400 dark:text-[#9aa0a6]">
                          {entry.durationMs}ms
                        </span>
                      )}
                    </div>

                    <span className="font-mono text-[11px] text-slate-400 dark:text-[#9aa0a6]">
                      {formatTime(entry.timestamp)}
                    </span>
                  </div>

                  {/* URL */}
                  <p className="mt-2 cursor-text break-all font-mono text-xs font-medium text-slate-900 dark:text-[#e8eaed]">
                    {entry.url}
                  </p>

                  {/* Rule + Actions + Page */}
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-[#9aa0a6]">
                    <button
                      type="button"
                      onClick={() => onJumpToRule(entry.ruleId)}
                      title={t('logs.editRuleTitle')}
                      className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-[#8ab4f8]"
                    >
                      <span>
                        {t('logs.ruleLabel')} {entry.ruleName}
                      </span>
                      <ExternalLink className="h-3 w-3" />
                    </button>

                    {entry.pageUrl && (
                      <span className="cursor-text truncate">
                        {t('logs.pageLabel')}{' '}
                        <span className="font-mono">{entry.pageUrl}</span>
                      </span>
                    )}
                  </div>

                  {entry.actions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {entry.actions.map((act) => (
                        <span
                          key={act}
                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#9aa0a6]"
                        >
                          {t(ACTION_KEYS[act])}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Diagnostic Warning / Error Card */}
                  {entry.reasonCode && (
                    <div
                      className={`mt-3 rounded-md border px-3 py-2 text-xs ${
                        entry.level === 'error'
                          ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
                          : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                      }`}
                    >
                      <p className="font-medium">
                        {t(REASON_KEYS[entry.reasonCode])}
                      </p>
                      {entry.detail && (
                        <p className="mt-1 cursor-text font-mono text-[11px] opacity-80">
                          {entry.detail}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
