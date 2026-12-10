import { useCallback, useEffect, useMemo } from 'react';
import type { AppLocale } from '@/types/rule';
import {
  resolveLocale,
  translate,
  type I18nKey,
  type ResolvedLocale,
} from './index';

export function useI18n(
  locale: AppLocale | undefined,
  setLocale: (next: AppLocale) => Promise<void>,
  titleKey: I18nKey = 'app.name',
) {
  const resolvedLocale: ResolvedLocale = useMemo(
    () => resolveLocale(locale),
    [locale],
  );

  const t = useCallback(
    (key: I18nKey, params?: Record<string, string | number>) =>
      translate(resolvedLocale, key, params),
    [resolvedLocale],
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = resolvedLocale;
      document.title = translate(resolvedLocale, titleKey);
    }
  }, [resolvedLocale, titleKey]);

  return {
    t,
    locale: locale ?? 'auto',
    resolvedLocale,
    setLocale,
  };
}
