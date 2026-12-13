import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FileText,
  GripVertical,
  Plus,
  Search,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { CapabilityBadges } from '@/components/CapabilityBadges';
import { GitHubLink } from '@/components/GitHubLink';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import type { DropPosition } from '@/core/rules/reorder';
import type { ResolvedTheme } from '@/core/theme';
import { exportConfigJson, importConfigJson } from '@/core/storage';
import { useDragSort } from '@/hooks/useDragSort';
import type { I18nKey } from '@/i18n';
import type { AppConfig, AppLocale, InterceptRule, ThemePreference } from '@/types/rule';

type TranslateFn = (key: I18nKey, params?: Record<string, string | number>) => string;

function getRuleId(rule: InterceptRule): string {
  return rule.id;
}

interface RuleSidebarProps {
  config: AppConfig;
  selectedRuleId: string | null;
  draftNewRule: InterceptRule | null;
  isEditorDirty: boolean;
  activeView: 'rules' | 'logs' | 'cookies';
  warnErrorCount: number;
  locale: AppLocale;
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onChangeLocale: (next: AppLocale) => void;
  onChangeTheme: (next: ThemePreference) => void;
  onChangeView: (view: 'rules' | 'logs' | 'cookies') => void;
  t: TranslateFn;
  onSelectRule: (id: string) => void;
  onCreateRule: () => void;
  onToggleGlobal: (enabled: boolean) => void;
  onToggleRule: (id: string, enabled: boolean) => void;
  onReorderRule: (
    sourceId: string,
    targetId: string,
    position: DropPosition,
  ) => void;
  onDuplicateRule: (id: string) => void;
  onRequestDeleteRule: (id: string) => void;
  onImportConfig: (next: AppConfig) => void;
}

export function RuleSidebar({
  config,
  selectedRuleId,
  draftNewRule,
  isEditorDirty,
  activeView,
  warnErrorCount,
  locale,
  theme,
  resolvedTheme,
  onChangeLocale,
  onChangeTheme,
  onChangeView,
  t,
  onSelectRule,
  onCreateRule,
  onToggleGlobal,
  onToggleRule,
  onReorderRule,
  onDuplicateRule,
  onRequestDeleteRule,
  onImportConfig,
}: RuleSidebarProps) {
  const [search, setSearch] = useState('');
  const [importNotice, setImportNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const dragSort = useDragSort({
    getId: getRuleId,
    onReorder: onReorderRule,
    containerRef: listRef,
  });

  const query = search.trim().toLowerCase();
  const filteredRules: InterceptRule[] = query
    ? config.rules.filter(
        (r) =>
          r.name.toLowerCase().includes(query) ||
          r.match.pattern.toLowerCase().includes(query),
      )
    : config.rules;

  const handleExport = () => {
    const json = exportConfigJson(config);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `http-interceptor-rules-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const text = await file.text();
    const res = importConfigJson(text);
    if (!res.ok) {
      setImportNotice({ type: 'err', text: res.error });
      return;
    }
    onImportConfig(res.config);
    setImportNotice({
      type: 'ok',
      text: t('sidebar.importedCount', { count: res.config.rules.length }),
    });
    setTimeout(() => setImportNotice(null), 3000);
  };

  return (
    <aside className="flex h-screen w-80 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-[#3c4043] dark:bg-[#292a2d]">
      {/* Brand + Global Switch */}
      <div className="border-b border-slate-200 px-4 py-3 dark:border-[#3c4043]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BrandLogo paused={!config.globalEnabled} size={32} />
            <div>
              <h1 className="text-sm font-semibold text-slate-900 dark:text-[#e8eaed]">
                {t('app.name')}
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-[#9aa0a6]">
                {config.globalEnabled
                  ? t('sidebar.statusActive')
                  : t('sidebar.statusPaused')}{' '}
                · {t('sidebar.rulesCount', { count: config.rules.length })}
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={config.globalEnabled}
            onChange={onToggleGlobal}
            ariaLabel={t('popup.toggleGlobalAria')}
          />
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 dark:border-[#3c4043]">
          <GitHubLink t={t} />
          <div className="flex items-center gap-1.5">
            <ThemeSwitcher
              compact
              value={theme}
              resolvedTheme={resolvedTheme}
              onChange={onChangeTheme}
              t={t}
            />
            <LocaleSwitcher
              compact
              value={locale}
              onChange={onChangeLocale}
              t={t}
            />
          </div>
        </div>

        {/* View Switcher */}
        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#202124]">
          <button
            type="button"
            onClick={() => onChangeView('rules')}
            className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-1 py-1.5 text-[10px] font-medium transition-colors ${
              activeView === 'rules'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#35363a] dark:text-[#e8eaed]'
                : 'text-slate-600 hover:text-slate-900 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
            }`}
          >
            <Sliders className="h-3.5 w-3.5 shrink-0" />
            <span>{t('nav.rules')}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('logs')}
            className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-1 py-1.5 text-[10px] font-medium transition-colors ${
              activeView === 'logs'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#35363a] dark:text-[#e8eaed]'
                : 'text-slate-600 hover:text-slate-900 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span>{t('nav.logs')}</span>
            {warnErrorCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                {warnErrorCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onChangeView('cookies')}
            className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-1 py-1.5 text-[10px] font-medium transition-colors ${
              activeView === 'cookies'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-[#35363a] dark:text-[#e8eaed]'
                : 'text-slate-600 hover:text-slate-900 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>{t('nav.cookies')}</span>
          </button>
        </div>
      </div>

      {/* Actions + Search */}
      <div className="space-y-2 border-b border-slate-200 p-3 dark:border-[#3c4043]">
        <button
          type="button"
          onClick={onCreateRule}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t('sidebar.newRule')}</span>
        </button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-[#9aa0a6]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('sidebar.searchPlaceholder')}
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8] dark:focus:bg-[#202124]"
          />
        </div>
      </div>

      {/* Rule List */}
      <div
        ref={listRef}
        {...dragSort.containerProps}
        className="flex-1 overflow-y-auto p-2"
      >
        {filteredRules.length === 0 && !draftNewRule ? (
          <div className="px-4 py-10 text-center text-xs text-slate-400 dark:text-[#9aa0a6]">
            {config.rules.length === 0
              ? t('sidebar.emptyRules')
              : t('sidebar.emptySearch')}
          </div>
        ) : (
          <ul className="space-y-1.5">
            {draftNewRule && (
              <li className="rounded-lg border border-dashed border-indigo-400 bg-indigo-50/70 p-2.5 dark:border-[#8ab4f8] dark:bg-[#1a73e8]/15">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-indigo-900 dark:text-[#e8eaed]">
                    {draftNewRule.name || t('editor.untitled')}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      {t('sidebar.unsavedBadge')}
                    </span>
                    <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-[#1a73e8]">
                      {t('sidebar.draftBadge')}
                    </span>
                  </div>
                </div>
                <p className="mt-0.5 truncate font-mono text-[11px] text-indigo-700/80 dark:text-[#8ab4f8]">
                  {draftNewRule.match.pattern || t('sidebar.emptyPattern')}
                </p>
                <p className="mt-1 text-[10px] text-indigo-600 dark:text-[#9aa0a6]">
                  {t('sidebar.draftSubtitle')}
                </p>
              </li>
            )}
            {filteredRules.map((rule) => {
              const visibleIdx = filteredRules.findIndex((r) => r.id === rule.id);
              const prevRule =
                visibleIdx > 0 ? filteredRules[visibleIdx - 1] : undefined;
              const nextRule =
                visibleIdx >= 0 && visibleIdx < filteredRules.length - 1
                  ? filteredRules[visibleIdx + 1]
                  : undefined;
              const isSelected = !draftNewRule && rule.id === selectedRuleId;
              const showUnsaved = isSelected && activeView === 'rules' && isEditorDirty;
              const isDragging = dragSort.draggingId === rule.id;
              const showDropBefore =
                dragSort.overId === rule.id && dragSort.dropPosition === 'before';
              const showDropAfter =
                dragSort.overId === rule.id && dragSort.dropPosition === 'after';

              return (
                <li
                  key={rule.id}
                  {...dragSort.getItemProps(rule)}
                  onClick={() => onSelectRule(rule.id)}
                  className={`group relative cursor-pointer rounded-lg border p-2.5 transition-colors ${
                    isDragging ? 'opacity-50' : ''
                  } ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/50 dark:border-[#8ab4f8] dark:bg-[#1a73e8]/15'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-[#3c4043] dark:bg-[#202124] dark:hover:border-[#5f6368]'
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
                      className="-ml-1 mt-0.5 shrink-0 cursor-grab touch-none rounded p-0.5 text-slate-300 opacity-0 transition-opacity hover:bg-slate-200 hover:text-slate-600 focus-visible:opacity-100 active:cursor-grabbing group-hover:opacity-100 dark:text-[#5f6368] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
                    >
                      <GripVertical className="h-3.5 w-3.5" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p
                          className={`truncate text-xs font-semibold ${
                            rule.enabled
                              ? 'text-slate-900 dark:text-[#e8eaed]'
                              : 'text-slate-400 dark:text-[#9aa0a6]'
                          }`}
                        >
                          {rule.name}
                        </p>
                        {showUnsaved && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            {t('sidebar.unsavedBadge')}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-[#9aa0a6]">
                        {rule.match.pattern || t('sidebar.emptyPattern')}
                      </p>
                    </div>
                    <ToggleSwitch
                      size="sm"
                      checked={rule.enabled}
                      onChange={(val) => onToggleRule(rule.id, val)}
                      ariaLabel={t('popup.toggleRuleAria', { name: rule.name })}
                    />
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <CapabilityBadges rule={rule} t={t} />
                    <div
                      className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={!prevRule}
                        onClick={() => {
                          if (prevRule) onReorderRule(rule.id, prevRule.id, 'before');
                        }}
                        title={t('sidebar.moveUp')}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-30 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={!nextRule}
                        onClick={() => {
                          if (nextRule) onReorderRule(rule.id, nextRule.id, 'after');
                        }}
                        title={t('sidebar.moveDown')}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-30 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateRule(rule.id)}
                        title={t('sidebar.duplicate')}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestDeleteRule(rule.id)}
                        title={t('sidebar.delete')}
                        aria-label={t('popup.deleteRuleAria', { name: rule.name })}
                        className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:text-[#9aa0a6] dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer Import/Export */}
      <div className="border-t border-slate-200 bg-slate-50 p-3 dark:border-[#3c4043] dark:bg-[#292a2d]">
        {importNotice && (
          <p
            className={`mb-2 rounded px-2 py-1 text-[11px] ${
              importNotice.type === 'ok'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300'
            }`}
          >
            {importNotice.text}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('sidebar.exportJson')}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{t('sidebar.importJson')}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
        </div>
      </div>
    </aside>
  );
}
