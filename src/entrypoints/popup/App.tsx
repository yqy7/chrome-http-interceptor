import { useMemo, useState } from 'react';
import {
  FileText,
  Search,
  Sliders,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { CapabilityBadges } from '@/components/CapabilityBadges';
import { GitHubLink } from '@/components/GitHubLink';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { useAppTheme } from '@/hooks/useAppTheme';
import { useInterceptorConfig } from '@/hooks/useInterceptorConfig';
import { useInterceptLogs } from '@/hooks/useInterceptLogs';
import { useI18n } from '@/i18n/useI18n';

export default function App() {
  const { config, loading, setGlobalEnabled, setLocale, toggleRule } =
    useInterceptorConfig();
  useAppTheme(config.theme);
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

  const openOptions = (ruleId?: string, hash?: '#logs') => {
    const base = chrome.runtime.getURL('/options.html');
    const params = new URLSearchParams();
    if (ruleId) params.set('ruleId', ruleId);
    const qs = params.toString();
    const url = `${base}${qs ? `?${qs}` : ''}${hash ?? ''}`;
    void chrome.tabs.create({ url });
  };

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
      <main className="flex-1 overflow-y-auto p-2.5">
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
            {filteredRules.map((rule) => (
              <li
                key={rule.id}
                onClick={() => openOptions(rule.id)}
                className={`cursor-pointer rounded-lg border bg-white p-2.5 transition-colors hover:border-indigo-300 dark:bg-[#292a2d] dark:hover:border-[#8ab4f8]/60 ${
                  rule.enabled && config.globalEnabled
                    ? 'border-slate-200 dark:border-[#3c4043]'
                    : 'border-slate-200/80 opacity-65 dark:border-[#3c4043]/80'
                }`}
              >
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
    </div>
  );
}
