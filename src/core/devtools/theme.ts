import type { DevtoolsTheme } from '@/types/rule';

export type ResolvedDevToolsTheme = 'light' | 'dark';

/**
 * Resolves the effective DevTools panel theme ('light' | 'dark') from:
 * 1. Explicit user preference ('light' | 'dark' | 'auto')
 * 2. Chrome DevTools `chrome.devtools.panels.themeName` ('dark' | 'default' | 'light')
 * 3. System `prefers-color-scheme: dark` fallback
 */
export function resolveDevToolsTheme(
  preference: DevtoolsTheme | undefined,
  chromeThemeName?: string,
  prefersDark = false,
): ResolvedDevToolsTheme {
  if (preference === 'light') return 'light';
  if (preference === 'dark') return 'dark';

  const normalized = chromeThemeName?.trim().toLowerCase();
  if (normalized === 'dark') return 'dark';
  if (normalized === 'default' || normalized === 'light') return 'light';

  return prefersDark ? 'dark' : 'light';
}
