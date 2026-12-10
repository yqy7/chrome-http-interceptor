import { useMemo, useState } from 'react';
import {
  ExternalLink,
  FileText,
  Plus,
  Search,
  Shield,
  ShieldOff,
} from 'lucide-react';
import { CapabilityBadges } from '@/components/CapabilityBadges';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { useInterceptorConfig } from '@/hooks/useInterceptorConfig';
import { useInterceptLogs } from '@/hooks/useInterceptLogs';
import { useI18n } from '@/i18n/useI18n';

export default function App() {
  const { config, loading, setGlobalEnabled, setLocale, toggleRule } =
    useInterceptorConfig();
  const { warnErrorCount } = useInterceptLogs();
  const { t, locale } = useI18n(config.locale, setLocale, 'app.name');
  const [query, setQuery] = useState('');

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

  const openOptions = (action?: 'new', ruleId?: string, hash?: '#logs') => {
    const base = chrome.runtime.getURL('/options.html');
    const params = new URLSearchParams();
    if (action) params.set('action', action);
    if (ruleId) params.set('ruleId', ruleId);
    const qs = params.toString();
    const url = `${base}${qs ? `?${qs}` : ''}${hash ?? ''}`;
    void chrome.tabs.create({ url });
  };

  return (
    <div className="flex h-[500px] w-[390px] flex-col bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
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
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold leading-tight text-slate-900">
              {t('app.name')}
            </h1>
            <p className="truncate text-[11px] text-slate-500">
              {config.globalEnabled
                ? t('popup.activeRulesSummary', {
                    enabled: enabledCount,
                    total: config.rules.length,
                  })
                : t('popup.paused')}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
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
          <button
            type="button"
            onClick={() => openOptions()}
            title={t('popup.workbenchTitle')}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <span>{t('popup.workbenchBtn')}</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </header>

      {/* Search */}
      <div className="border-b border-slate-200 bg-white px-3 py-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('popup.searchPlaceholder')}
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Rules List */}
      <main className="flex-1 overflow-y-auto p-2.5">
        {loading ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-400">
            {t('popup.loadingRules')}
          </div>
        ) : filteredRules.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="text-xs font-medium text-slate-600">
              {config.rules.length === 0
                ? t('popup.emptyTitle')
                : t('popup.emptySearchTitle')}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              {config.rules.length === 0
                ? t('popup.emptyDesc')
                : t('popup.emptySearchDesc')}
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {filteredRules.map((rule) => (
              <li
                key={rule.id}
                onClick={() => openOptions(undefined, rule.id)}
                className={`cursor-pointer rounded-lg border bg-white p-2.5 transition-colors hover:border-indigo-300 ${
                  rule.enabled && config.globalEnabled
                    ? 'border-slate-200'
                    : 'border-slate-200/80 opacity-65'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-slate-800">
                        {rule.name}
                      </span>
                      <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[10px] font-medium uppercase text-slate-500">
                        {rule.match.matchType}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                      {rule.match.pattern || t('popup.emptyPattern')}
                    </p>
                  </div>
                  <ToggleSwitch
                    size="sm"
                    checked={rule.enabled}
                    onChange={(val) => void toggleRule(rule.id, val)}
                    ariaLabel={t('popup.toggleRuleAria', { name: rule.name })}
                  />
                </div>
                <div className="mt-2">
                  <CapabilityBadges rule={rule} t={t} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>

      {/* Footer */}
      <footer className="flex items-center gap-2 border-t border-slate-200 bg-white px-3 py-2.5">
        <button
          type="button"
          onClick={() => openOptions('new')}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t('popup.newRule')}</span>
        </button>

        <button
          type="button"
          onClick={() => openOptions(undefined, undefined, '#logs')}
          title={t('popup.logsTitle')}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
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
    </div>
  );
}
