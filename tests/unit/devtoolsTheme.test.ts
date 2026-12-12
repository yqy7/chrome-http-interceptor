import { describe, expect, it } from 'vitest';
import { resolveDevToolsTheme } from '@/core/devtools/theme';
import { resolveAppTheme } from '@/core/theme';
import { createDefaultConfig, validateAndNormalizeConfig } from '@/types/rule';

describe('resolveAppTheme & resolveDevToolsTheme', () => {
  it('honors explicit light and dark preferences across all surfaces', () => {
    expect(resolveAppTheme('light', { chromeThemeName: 'dark', prefersDark: true })).toBe('light');
    expect(resolveAppTheme('dark', { chromeThemeName: 'default', prefersDark: false })).toBe('dark');
    expect(resolveDevToolsTheme('light', 'dark', true)).toBe('light');
    expect(resolveDevToolsTheme('dark', 'default', false)).toBe('dark');
  });

  it('follows Chrome DevTools themeName when provided in auto mode', () => {
    expect(resolveAppTheme('auto', { chromeThemeName: 'dark', prefersDark: false })).toBe('dark');
    expect(resolveAppTheme('auto', { chromeThemeName: 'default', prefersDark: true })).toBe('light');
    expect(resolveAppTheme('auto', { chromeThemeName: 'light', prefersDark: true })).toBe('light');
    expect(resolveDevToolsTheme(undefined, 'dark', false)).toBe('dark');
  });

  it('falls back to system prefers-color-scheme in Options, Popup, or when Chrome themeName is absent', () => {
    expect(resolveAppTheme('auto', { prefersDark: true })).toBe('dark');
    expect(resolveAppTheme('auto', { prefersDark: false })).toBe('light');
    expect(resolveDevToolsTheme('auto', 'unknown-theme', true)).toBe('dark');
    expect(resolveDevToolsTheme('auto', '', false)).toBe('light');
  });
});

describe('AppConfig theme normalization & legacy devtoolsTheme migration', () => {
  it('defaults theme to auto in createDefaultConfig and legacy configs', () => {
    expect(createDefaultConfig().theme).toBe('auto');

    const legacy = validateAndNormalizeConfig({
      globalEnabled: true,
      rules: [],
      groups: [],
      version: 1,
    });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.config.theme).toBe('auto');
    }
  });

  it('migrates legacy devtoolsTheme into theme when theme is absent', () => {
    const migrated = validateAndNormalizeConfig({
      globalEnabled: true,
      devtoolsTheme: 'dark',
      rules: [],
      groups: [],
      version: 1,
    });
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.config.theme).toBe('dark');
      expect(migrated.config.devtoolsTheme).toBeUndefined();
    }
  });

  it('prefers explicit theme over legacy devtoolsTheme and falls back on invalid values', () => {
    const explicit = validateAndNormalizeConfig({
      globalEnabled: true,
      theme: 'light',
      devtoolsTheme: 'dark',
      rules: [],
      groups: [],
      version: 1,
    });
    expect(explicit.ok).toBe(true);
    if (explicit.ok) {
      expect(explicit.config.theme).toBe('light');
    }

    const invalid = validateAndNormalizeConfig({
      globalEnabled: true,
      theme: 'solarized',
      rules: [],
      groups: [],
      version: 1,
    });
    expect(invalid.ok).toBe(true);
    if (invalid.ok) {
      expect(invalid.config.theme).toBe('auto');
    }
  });
});
