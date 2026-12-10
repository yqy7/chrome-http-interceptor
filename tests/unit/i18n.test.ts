import { describe, expect, it } from 'vitest';
import { resolveLocale, translate } from '@/i18n';
import { en } from '@/i18n/en';
import { zhCN } from '@/i18n/zh-CN';
import { validateAndNormalizeConfig } from '@/types/rule';

describe('i18n Dictionaries & Locale Resolution', () => {
  it('keeps en and zh-CN dictionary keys 100% aligned with no empty values', () => {
    const enKeys = Object.keys(en).sort();
    const zhKeys = Object.keys(zhCN).sort();
    expect(zhKeys).toEqual(enKeys);

    for (const key of enKeys) {
      const k = key as keyof typeof en;
      expect(en[k].trim().length, `Empty en value for ${key}`).toBeGreaterThan(0);
      expect(zhCN[k].trim().length, `Empty zh-CN value for ${key}`).toBeGreaterThan(0);
    }
  });

  it('interpolates placeholder params correctly', () => {
    expect(
      translate('en', 'popup.activeRulesSummary', { enabled: 2, total: 5 }),
    ).toBe('2 / 5 rules active');
    expect(
      translate('zh-CN', 'popup.activeRulesSummary', { enabled: 2, total: 5 }),
    ).toBe('已启用 2 / 5 条规则');
  });

  it('resolves auto locale from browser language codes', () => {
    expect(resolveLocale('auto', 'zh-CN')).toBe('zh-CN');
    expect(resolveLocale('auto', 'zh-TW')).toBe('zh-CN');
    expect(resolveLocale('auto', 'zh')).toBe('zh-CN');
    expect(resolveLocale('auto', 'en-US')).toBe('en');
    expect(resolveLocale('auto', 'ja')).toBe('en');
    expect(resolveLocale('zh-CN', 'en-US')).toBe('zh-CN');
    expect(resolveLocale('en', 'zh-CN')).toBe('en');
  });

  it('defaults missing or invalid locale to auto when normalizing config', () => {
    const legacy = validateAndNormalizeConfig({
      globalEnabled: true,
      rules: [],
      version: 1,
    });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.config.locale).toBe('auto');
    }

    const invalidLocale = validateAndNormalizeConfig({
      globalEnabled: true,
      locale: 'fr-FR',
      rules: [],
      version: 1,
    });
    expect(invalidLocale.ok).toBe(true);
    if (invalidLocale.ok) {
      expect(invalidLocale.config.locale).toBe('auto');
    }

    const explicitLocale = validateAndNormalizeConfig({
      globalEnabled: true,
      locale: 'zh-CN',
      rules: [],
      version: 1,
    });
    expect(explicitLocale.ok).toBe(true);
    if (explicitLocale.ok) {
      expect(explicitLocale.config.locale).toBe('zh-CN');
    }
  });
});
