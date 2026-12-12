import type { ThemePreference } from '@/types/rule';

export type ResolvedTheme = 'light' | 'dark';

export interface ResolveThemeOptions {
  chromeThemeName?: string;
  prefersDark?: boolean;
}

/**
 * Resolves the effective UI theme ('light' | 'dark') from:
 * 1. Explicit user preference ('light' | 'dark' | 'auto')
 * 2. Chrome DevTools `chrome.devtools.panels.themeName` (when provided in DevTools)
 * 3. System `prefers-color-scheme: dark` fallback
 */
export function resolveAppTheme(
  preference: ThemePreference | undefined,
  options: ResolveThemeOptions = {},
): ResolvedTheme {
  if (preference === 'light') return 'light';
  if (preference === 'dark') return 'dark';

  const normalized = options.chromeThemeName?.trim().toLowerCase();
  if (normalized === 'dark') return 'dark';
  if (normalized === 'default' || normalized === 'light') return 'light';

  return options.prefersDark ? 'dark' : 'light';
}
