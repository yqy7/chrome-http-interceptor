import {
  createDefaultConfig,
  validateAndNormalizeConfig,
  type AppConfig,
} from '@/types/rule';

export const CONFIG_STORAGE_KEY = 'http_interceptor_config';

export async function getConfig(): Promise<AppConfig> {
  const result = await chrome.storage.local.get(CONFIG_STORAGE_KEY);
  const raw = result[CONFIG_STORAGE_KEY];
  if (!raw) {
    return createDefaultConfig();
  }
  const validated = validateAndNormalizeConfig(raw);
  return validated.ok ? validated.config : createDefaultConfig();
}

export async function saveConfig(config: AppConfig): Promise<void> {
  await chrome.storage.local.set({
    [CONFIG_STORAGE_KEY]: config,
  });
}

export async function updateConfig(
  updater: (prev: AppConfig) => AppConfig,
): Promise<AppConfig> {
  const current = await getConfig();
  const next = updater(current);
  await saveConfig(next);
  return next;
}

export function subscribeConfig(callback: (config: AppConfig) => void): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== 'local') return;
    const change = changes[CONFIG_STORAGE_KEY];
    if (!change) return;
    const validated = validateAndNormalizeConfig(change.newValue);
    callback(validated.ok ? validated.config : createDefaultConfig());
  };

  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export function exportConfigJson(config: AppConfig): string {
  return JSON.stringify(config, null, 2);
}

export function importConfigJson(
  jsonText: string,
): { ok: true; config: AppConfig } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText);
    return validateAndNormalizeConfig(parsed);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON format.',
    };
  }
}
