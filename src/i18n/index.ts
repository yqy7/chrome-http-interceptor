import type { AppLocale } from '@/types/rule';
import { en, type I18nDictionary, type I18nKey } from './en';
import { zhCN } from './zh-CN';

export type ResolvedLocale = 'zh-CN' | 'en';

export const DICTIONARIES: Record<ResolvedLocale, I18nDictionary> = {
  en,
  'zh-CN': zhCN,
};

export function getBrowserLanguage(): string {
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language;
  }
  return 'en';
}

export function resolveLocale(
  locale: AppLocale | undefined,
  browserLang: string = getBrowserLanguage(),
): ResolvedLocale {
  if (locale === 'zh-CN' || locale === 'en') {
    return locale;
  }
  return browserLang.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

export function translate(
  locale: ResolvedLocale,
  key: I18nKey,
  params?: Record<string, string | number>,
): string {
  const dict = DICTIONARIES[locale] ?? en;
  let text = dict[key] ?? en[key] ?? key;

  if (params) {
    for (const [paramKey, paramValue] of Object.entries(params)) {
      text = text.replaceAll(`{${paramKey}}`, String(paramValue));
    }
  }

  return text;
}

export type { I18nKey, I18nDictionary };
