import { Globe } from 'lucide-react';
import type { I18nKey } from '@/i18n';
import type { AppLocale } from '@/types/rule';

interface LocaleSwitcherProps {
  value: AppLocale;
  onChange: (next: AppLocale) => void;
  t: (key: I18nKey) => string;
  compact?: boolean;
}

export function LocaleSwitcher({
  value,
  onChange,
  t,
  compact = false,
}: LocaleSwitcherProps) {
  return (
    <div className="inline-flex items-center gap-1" title={t('locale.label')}>
      <Globe className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      <select
        aria-label={t('locale.label')}
        value={value}
        onChange={(e) => onChange(e.target.value as AppLocale)}
        className={`rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a] ${
          compact ? 'px-1.5 py-1 text-[11px]' : 'px-2 py-1'
        }`}
      >
        <option value="auto">{t('locale.auto')}</option>
        <option value="zh-CN">{t('locale.zhCN')}</option>
        <option value="en">{t('locale.en')}</option>
      </select>
    </div>
  );
}
