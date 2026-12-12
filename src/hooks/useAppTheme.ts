import { useEffect, useState } from 'react';
import { resolveAppTheme, type ResolvedTheme } from '@/core/theme';
import type { ThemePreference } from '@/types/rule';

interface UseAppThemeOptions {
  useDevToolsApi?: boolean;
}

export function useAppTheme(
  preference: ThemePreference | undefined,
  options: UseAppThemeOptions = {},
): ResolvedTheme {
  const useDevToolsApi = Boolean(options.useDevToolsApi);

  const [chromeThemeName, setChromeThemeName] = useState<string | undefined>(() =>
    useDevToolsApi ? chrome.devtools?.panels?.themeName : undefined,
  );
  const [prefersDark, setPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  useEffect(() => {
    let active = true;

    if (useDevToolsApi) {
      const panelsApi = chrome.devtools?.panels as
        | (typeof chrome.devtools.panels & {
            setThemeChangeHandler?: (cb: ((themeName: string) => void) | null) => void;
          })
        | undefined;

      if (panelsApi?.themeName) {
        setChromeThemeName(panelsApi.themeName);
      }
      if (typeof panelsApi?.setThemeChangeHandler === 'function') {
        panelsApi.setThemeChangeHandler((nextTheme: string) => {
          if (active) {
            setChromeThemeName(nextTheme);
          }
        });
      }
    }

    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (active) {
        setPrefersDark(e.matches);
      }
    };

    mediaQuery?.addEventListener('change', handleMediaChange);

    return () => {
      active = false;
      mediaQuery?.removeEventListener('change', handleMediaChange);
    };
  }, [useDevToolsApi]);

  const resolvedTheme = resolveAppTheme(preference, {
    chromeThemeName: useDevToolsApi ? chromeThemeName : undefined,
    prefersDark,
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  return resolvedTheme;
}
