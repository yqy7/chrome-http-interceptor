import { useMemo, useReducer, useRef, useState } from 'react';
import {
  Cookie,
  FileText,
  GripVertical,
  Search,
  Settings,
  Sliders,
  Trash2,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { CapabilityBadges } from '@/components/CapabilityBadges';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { GitHubLink } from '@/components/GitHubLink';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { useAppTheme } from '@/hooks/useAppTheme';
import { useDragSort } from '@/hooks/useDragSort';
import { useInterceptorConfig } from '@/hooks/useInterceptorConfig';
import { useInterceptLogs } from '@/hooks/useInterceptLogs';
import { useI18n } from '@/i18n/useI18n';
import type { InterceptRule } from '@/types/rule';
import { CookieView } from './CookieView';
import {
  createDeleteConfirmState,
  deleteConfirmReducer,
} from './deleteConfirm';

function getRuleId(rule: InterceptRule): string {
  return rule.id;
}

export default function App() {
  const {
    config,
    loading,
    setGlobalEnabled,
    setLocale,
    toggleRule,
    deleteRule,
    reorderRule,
  } = useInterceptorConfig();
  useAppTheme(config.theme);
  const { warnErrorCount } = useInterceptLogs();
  const { t, locale } = useI18n(config.locale, setLocale, 'app.name');
  const [view, setView] = useState<'rules' | 'cookies'>('rules');
  const [query, setQuery] = useState('');
  const [deleteState, dispatchDelete] = useReducer(
    deleteConfirmReducer,
    undefined,
    createDeleteConfirmState,
  );
  const listRef = useRef<HTMLDivElement | null>(null);
  const dragSort = useDragSort({
    getId: getRuleId,
    onReorder: (sourceId, targetId, position) => {
      void reorderRule(sourceId, targetId, position);
    },
    containerRef: listRef,
  });

  const enabledCount = useMemo(
    () => config.rules.filter((r) => r.enabled).length,
    [config.rules],
  );

  const filteredRules = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return config.rules;
    return config.rules.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.match.pattern.toLowerCase().includes(q),
    );
  }, [config.rules, query]);

  const openOptions = (ruleId?: string, hash?: '#logs' | '#cookies') => {
    const base = chrome.runtime.getURL('/options.html');
    const params = new URLSearchParams();
    if (ruleId) params.set('ruleId', ruleId);
    const qs = params.toString();
    const url = `${base}${qs ? `?${qs}` : ''}${hash ?? ''}`;
    void chrome.tabs.create({ url });
  };

  const shortcutLabel =
    view === 'cookies' ? t('popup.openCookieGuard') : t('popup.openManager');
  const shortcutHash: '#cookies' | undefined =
    view === 'cookies' ? '#cookies' : undefined;

  return (
    <div className="flex h-[500px] w-[390px] flex-col bg-slate-50 text-slate-900 dark:bg-[#202124] dark:text-[#e8eaed]">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-3 dark:border-[#3c4043] dark:bg-[#292a2d]">
        <div className="flex min-w-0 items-center gap-2">
          <BrandLogo paused={!config.globalEnabled} size={32} />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold leading-tight text-slate-900 dark:text-[#e8eaed]">
              {t('app.name')}
            </h1>
            <p className="truncate text-[11px] text-slate-500 dark:text-[#9aa0a6]">
              {config.globalEnabled
                ? t('popup.activeRulesSummary', {
                    enabled: enabledCount,
                    total: config.rules.length,
                  })
                : t('popup.paused')}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => openOptions(undefined, shortcutHash)}
            title={shortcutLabel}
            aria-label={shortcutLabel}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
          >
            <Settings className="h-4 w-4" />
          </button>
          <GitHubLink t={t} />
          <LocaleSwitcher
            compact
            value={locale}
            onChange={(next) => void setLocale(next)}
            t={t}
          />
          <ToggleSwitch
            checked={config.globalEnabled}
            onChange={(val) => void setGlobalEnabled(val)}
            ariaLabel={t('popup.toggleGlobalAria')}
          />
        </div>
      </header>

      {/* View Switcher */}
      <div className="border-b border-slate-200 bg-white px-3 py-2 dark:border-[#3c4043] dark:bg-[#292a2d]">
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-[#202124]">
          <button
            type="button"
            onClick={() => setView('rules')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              view === 'rules'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#35363a] dark:text-[#e8eaed]'
                : 'text-slate-600 hover:text-slate-900 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>{t('popup.tabRules')}</span>
          </button>
          <button
            type="button"
            onClick={() => setView('cookies')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              view === 'cookies'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#35363a] dark:text-[#e8eaed]'
                : 'text-slate-600 hover:text-slate-900 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
            }`}
          >
            <Cookie className="h-3.5 w-3.5" />
            <span>{t('popup.tabCookies')}</span>
          </button>
        </div>
      </div>

      {view === 'cookies' ? (
        <CookieView t={t} />
      ) : (
        <>
          {/* Search */}
      <div className="border-b border-slate-200 bg-white px-3 py-2 dark:border-[#3c4043] dark:bg-[#292a2d]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-[#9aa0a6]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('popup.searchPlaceholder')}
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8] dark:focus:bg-[#202124]"
          />
        </div>
      </div>

      {/* Rules List */}
      <main
        ref={listRef}
        {...dragSort.containerProps}
        className="flex-1 overflow-x-hidden overflow-y-auto p-2.5 [scrollbar-gutter:stable]"
      >
        {loading ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-400 dark:text-[#9aa0a6]">
            {t('popup.loadingRules')}
          </div>
        ) : filteredRules.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="text-xs font-medium text-slate-600 dark:text-[#e8eaed]">
              {config.rules.length === 0
                ? t('popup.emptyTitle')
                : t('popup.emptySearchTitle')}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 dark:text-[#9aa0a6]">
              {config.rules.length === 0
                ? t('popup.emptyDesc')
                : t('popup.emptySearchDesc')}
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {filteredRules.map((rule) => {
              const isDragging = dragSort.draggingId === rule.id;
              const showDropBefore =
                dragSort.overId === rule.id && dragSort.dropPosition === 'before';
              const showDropAfter =
                dragSort.overId === rule.id && dragSort.dropPosition === 'after';

              return (
                <li
                  key={rule.id}
                  {...dragSort.getItemProps(rule)}
                  onClick={() => openOptions(rule.id)}
                  className={`group relative cursor-pointer rounded-lg border bg-white p-2.5 transition-colors hover:border-indigo-300 dark:bg-[#292a2d] dark:hover:border-[#8ab4f8]/60 ${
                    isDragging ? 'opacity-50' : ''
                  } ${
                    rule.enabled && config.globalEnabled
                      ? 'border-slate-200 dark:border-[#3c4043]'
                      : 'border-slate-200/80 opacity-65 dark:border-[#3c4043]/80'
                  }`}
                >
                  {showDropBefore && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1 top-0 h-0.5 rounded-full bg-indigo-500 dark:bg-[#8ab4f8]"
                    />
                  )}
                  {showDropAfter && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-indigo-500 dark:bg-[#8ab4f8]"
                    />
                  )}
                  <div className="flex items-start gap-1.5">
                    <button
                      type="button"
                      {...dragSort.getHandleProps(rule)}
                      data-drag-handle
                      aria-label={t('drag.handleAria', { name: rule.name })}
                      title={t('drag.hint')}
                      className="-ml-1 mt-0.5 shrink-0 cursor-grab touch-none rounded p-0.5 text-slate-300 hover:bg-slate-200 hover:text-slate-600 active:cursor-grabbing dark:text-[#5f6368] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
                    >
                      <GripVertical className="h-3.5 w-3.5" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-slate-800 dark:text-[#e8eaed]">
                              {rule.name}
                            </span>
                            <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[10px] font-medium uppercase text-slate-500 dark:bg-[#35363a] dark:text-[#9aa0a6]">
                              {rule.match.matchType}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-[#9aa0a6]">
                            {rule.match.pattern || t('popup.emptyPattern')}
                          </p>
                        </div>
                        <div
                          className="flex shrink-0 items-center gap-0.5"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <ToggleSwitch
                            size="sm"
                            checked={rule.enabled}
                            onChange={(val) => void toggleRule(rule.id, val)}
                            ariaLabel={t('popup.toggleRuleAria', { name: rule.name })}
                          />
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              dispatchDelete({ type: 'request', item: rule });
                            }}
                            aria-label={t('popup.deleteRuleAria', {
                              name: rule.name,
                            })}
                            title={t('popup.deleteRuleAria', { name: rule.name })}
                            className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:text-[#9aa0a6] dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2">
                        <CapabilityBadges rule={rule} t={t} />
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {/* Footer */}
      <footer className="flex items-center gap-2 border-t border-slate-200 bg-white px-3 py-2.5 dark:border-[#3c4043] dark:bg-[#292a2d]">
        <button
          type="button"
          onClick={() => openOptions()}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
        >
          <Sliders className="h-3.5 w-3.5" />
          <span>{t('popup.manageRules')}</span>
        </button>

        <button
          type="button"
          onClick={() => openOptions(undefined, '#logs')}
          title={t('popup.logsTitle')}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
        >
          <FileText className="h-3.5 w-3.5" />
          <span>{t('popup.logsBtn')}</span>
          {warnErrorCount > 0 && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
              {warnErrorCount}
            </span>
          )}
        </button>
      </footer>
        </>
      )}

      <ConfirmDialog
        open={deleteState.pending !== null}
        title={t('popup.deleteConfirmTitle')}
        description={t('popup.deleteConfirmDesc', {
          name: deleteState.pending?.name ?? '',
        })}
        confirmLabel={t('popup.deleteConfirm')}
        cancelLabel={t('popup.deleteCancel')}
        onCancel={() => dispatchDelete({ type: 'cancel' })}
        onConfirm={() => {
          const rule = deleteState.pending;
          dispatchDelete({ type: 'confirm' });
          if (rule) void deleteRule(rule.id);
        }}
      />
    </div>
  );
}
