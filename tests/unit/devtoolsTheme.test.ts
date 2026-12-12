import { describe, expect, it } from 'vitest';
import { resolveDevToolsTheme } from '@/core/devtools/theme';
import { createDefaultConfig, validateAndNormalizeConfig } from '@/types/rule';

describe('resolveDevToolsTheme', () => {
  it('honors explicit light and dark preferences regardless of DevTools or system theme', () => {
    expect(resolveDevToolsTheme('light', 'dark', true)).toBe('light');
    expect(resolveDevToolsTheme('dark', 'default', false)).toBe('dark');
  });

  it('follows Chrome DevTools themeName when preference is auto or undefined', () => {
    expect(resolveDevToolsTheme('auto', 'dark', false)).toBe('dark');
    expect(resolveDevToolsTheme('auto', 'default', true)).toBe('light');
    expect(resolveDevToolsTheme('auto', 'light', true)).toBe('light');
    expect(resolveDevToolsTheme(undefined, 'dark', false)).toBe('dark');
  });

  it('falls back to system prefers-color-scheme when Chrome themeName is unavailable or unknown', () => {
    expect(resolveDevToolsTheme('auto', undefined, true)).toBe('dark');
    expect(resolveDevToolsTheme('auto', undefined, false)).toBe('light');
    expect(resolveDevToolsTheme('auto', 'unknown-theme', true)).toBe('dark');
    expect(resolveDevToolsTheme('auto', '', false)).toBe('light');
  });
});

describe('AppConfig devtoolsTheme normalization', () => {
  it('defaults devtoolsTheme to auto in createDefaultConfig and legacy configs', () => {
    expect(createDefaultConfig().devtoolsTheme).toBe('auto');

    const legacy = validateAndNormalizeConfig({
      globalEnabled: true,
      rules: [],
      groups: [],
      version: 1,
    });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.config.devtoolsTheme).toBe('auto');
    }
  });

  it('preserves valid devtoolsTheme and falls back on invalid values', () => {
    const valid = validateAndNormalizeConfig({
      globalEnabled: true,
      devtoolsTheme: 'dark',
      rules: [],
      groups: [],
      version: 1,
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.config.devtoolsTheme).toBe('dark');
    }

    const invalid = validateAndNormalizeConfig({
      globalEnabled: true,
      devtoolsTheme: 'solarized',
      rules: [],
      groups: [],
      version: 1,
    });
    expect(invalid.ok).toBe(true);
    if (invalid.ok) {
      expect(invalid.config.devtoolsTheme).toBe('auto');
    }
  });
});
