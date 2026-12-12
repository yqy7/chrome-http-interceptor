import { Monitor, Moon, Sun } from 'lucide-react';
import type { ResolvedTheme } from '@/core/theme';
import type { I18nKey } from '@/i18n';
import type { ThemePreference } from '@/types/rule';

interface ThemeSwitcherProps {
  value: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onChange: (next: ThemePreference) => void;
  t: (key: I18nKey) => string;
  compact?: boolean;
  autoLabelKey?: I18nKey;
}

export function ThemeSwitcher({
  value,
  resolvedTheme,
  onChange,
  t,
  compact = false,
  autoLabelKey = 'theme.auto',
}: ThemeSwitcherProps) {
  const Icon = value === 'auto' ? Monitor : resolvedTheme === 'dark' ? Moon : Sun;

  return (
    <div className="inline-flex items-center gap-1" title={t('theme.label')}>
      <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-[#9aa0a6]" />
      <select
        aria-label={t('theme.label')}
        value={value}
        onChange={(e) => onChange(e.target.value as ThemePreference)}
        className={`rounded-md border border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a] ${
          compact ? 'px-1.5 py-1 text-[11px]' : 'px-2 py-1 text-xs'
        }`}
      >
        <option value="auto">{t(autoLabelKey)}</option>
        <option value="light">{t('theme.light')}</option>
        <option value="dark">{t('theme.dark')}</option>
      </select>
    </div>
  );
}
