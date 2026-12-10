import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FileText,
  Plus,
  Search,
  Shield,
  ShieldOff,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { CapabilityBadges } from '@/components/CapabilityBadges';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { exportConfigJson, importConfigJson } from '@/core/storage';
import type { I18nKey } from '@/i18n';
import type { AppConfig, AppLocale, InterceptRule } from '@/types/rule';

type TranslateFn = (key: I18nKey, params?: Record<string, string | number>) => string;

interface RuleSidebarProps {
  config: AppConfig;
  selectedRuleId: string | null;
  draftNewRule: InterceptRule | null;
  isEditorDirty: boolean;
  activeView: 'rules' | 'logs';
  warnErrorCount: number;
  locale: AppLocale;
  onChangeLocale: (next: AppLocale) => void;
  onChangeView: (view: 'rules' | 'logs') => void;
  t: TranslateFn;
  onSelectRule: (id: string) => void;
  onCreateRule: () => void;
  onToggleGlobal: (enabled: boolean) => void;
  onToggleRule: (id: string, enabled: boolean) => void;
  onMoveRule: (id: string, dir: 'up' | 'down') => void;
  onDuplicateRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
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
  onChangeLocale,
  onChangeView,
  t,
  onSelectRule,
  onCreateRule,
  onToggleGlobal,
  onToggleRule,
  onMoveRule,
  onDuplicateRule,
  onDeleteRule,
  onImportConfig,
}: RuleSidebarProps) {
  const [search, setSearch] = useState('');
  const [importNotice, setImportNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    <aside className="flex h-screen w-80 shrink-0 flex-col border-r border-slate-200 bg-white">
      {/* Brand + Global Switch */}
      <div className="border-b border-slate-200 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                config.globalEnabled
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-200 text-slate-500'
              }`}
            >
              {config.globalEnabled ? (
                <Shield className="h-4 w-4" />
              ) : (
                <ShieldOff className="h-4 w-4" />
              )}
            </div>
            <div>
              <h1 className="text-sm font-semibold text-slate-900">
                {t('app.name')}
              </h1>
              <p className="text-[11px] text-slate-500">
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

        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2">
          <span className="text-[11px] text-slate-500">{t('locale.label')}</span>
          <LocaleSwitcher
            compact
            value={locale}
            onChange={onChangeLocale}
            t={t}
          />
        </div>

        {/* View Switcher */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onChangeView('rules')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              activeView === 'rules'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>{t('nav.rules')}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('logs')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              activeView === 'logs'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{t('nav.logs')}</span>
            {warnErrorCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                {warnErrorCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Actions + Search */}
      <div className="space-y-2 border-b border-slate-200 p-3">
        <button
          type="button"
          onClick={onCreateRule}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t('sidebar.newRule')}</span>
        </button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('sidebar.searchPlaceholder')}
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Rule List */}
      <div className="flex-1 overflow-y-auto p-2">
        {filteredRules.length === 0 && !draftNewRule ? (
          <div className="px-4 py-10 text-center text-xs text-slate-400">
            {config.rules.length === 0
              ? t('sidebar.emptyRules')
              : t('sidebar.emptySearch')}
          </div>
        ) : (
          <ul className="space-y-1.5">
            {draftNewRule && (
              <li className="rounded-lg border border-dashed border-indigo-400 bg-indigo-50/70 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-indigo-900">
                    {draftNewRule.name || t('editor.untitled')}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      {t('sidebar.unsavedBadge')}
                    </span>
                    <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {t('sidebar.draftBadge')}
                    </span>
                  </div>
                </div>
                <p className="mt-0.5 truncate font-mono text-[11px] text-indigo-700/80">
                  {draftNewRule.match.pattern || t('sidebar.emptyPattern')}
                </p>
                <p className="mt-1 text-[10px] text-indigo-600">
                  {t('sidebar.draftSubtitle')}
                </p>
              </li>
            )}
            {filteredRules.map((rule) => {
              const realIdx = config.rules.findIndex((r) => r.id === rule.id);
              const isSelected = !draftNewRule && rule.id === selectedRuleId;
              const showUnsaved = isSelected && activeView === 'rules' && isEditorDirty;

              return (
                <li
                  key={rule.id}
                  onClick={() => onSelectRule(rule.id)}
                  className={`group cursor-pointer rounded-lg border p-2.5 transition-colors ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p
                          className={`truncate text-xs font-semibold ${
                            rule.enabled ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          {rule.name}
                        </p>
                        {showUnsaved && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            {t('sidebar.unsavedBadge')}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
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
                        disabled={realIdx <= 0}
                        onClick={() => onMoveRule(rule.id, 'up')}
                        title={t('sidebar.moveUp')}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={realIdx >= config.rules.length - 1}
                        onClick={() => onMoveRule(rule.id, 'down')}
                        title={t('sidebar.moveDown')}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateRule(rule.id)}
                        title={t('sidebar.duplicate')}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRule(rule.id)}
                        title={t('sidebar.delete')}
                        className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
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
      <div className="border-t border-slate-200 bg-slate-50 p-3">
        {importNotice && (
          <p
            className={`mb-2 rounded px-2 py-1 text-[11px] ${
              importNotice.type === 'ok'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-rose-50 text-rose-600'
            }`}
          >
            {importNotice.text}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('sidebar.exportJson')}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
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
