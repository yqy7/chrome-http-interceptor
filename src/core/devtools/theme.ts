import { resolveAppTheme, type ResolvedTheme } from '@/core/theme';
import type { DevtoolsTheme } from '@/types/rule';

export type ResolvedDevToolsTheme = ResolvedTheme;

export function resolveDevToolsTheme(
  preference: DevtoolsTheme | undefined,
  chromeThemeName?: string,
  prefersDark = false,
): ResolvedDevToolsTheme {
  return resolveAppTheme(preference, { chromeThemeName, prefersDark });
}
