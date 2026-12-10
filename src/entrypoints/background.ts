import { compileRulesToDnr } from '@/core/dnr';
import { RUNTIME_MSG_APPEND_LOG } from '@/core/hook/protocol';
import { appendLog } from '@/core/logs';
import { getConfig, subscribeConfig } from '@/core/storage';
import type { InterceptLogDraft } from '@/types/log';
import type { AppConfig } from '@/types/rule';

async function syncDnrAndBadge(config: AppConfig): Promise<void> {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);
  const addRules = compileRulesToDnr(config);

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules,
  });

  if (!config.globalEnabled) {
    await chrome.action.setBadgeText({ text: 'OFF' });
    await chrome.action.setBadgeBackgroundColor({ color: '#64748b' });
    return;
  }

  const enabledCount = config.rules.filter((r) => r.enabled).length;
  if (enabledCount > 0) {
    await chrome.action.setBadgeText({ text: String(enabledCount) });
    await chrome.action.setBadgeBackgroundColor({ color: '#4f46e5' });
  } else {
    await chrome.action.setBadgeText({ text: '' });
  }
}

async function syncFromStorage(): Promise<void> {
  try {
    const config = await getConfig();
    await syncDnrAndBadge(config);
  } catch (err) {
    console.error('[HTTP Interceptor] Failed to sync DNR rules:', err);
  }
}

export default defineBackground(() => {
  void syncFromStorage();

  chrome.runtime.onInstalled.addListener(() => {
    void syncFromStorage();
  });

  chrome.runtime.onStartup.addListener(() => {
    void syncFromStorage();
  });

  chrome.runtime.onMessage.addListener((message: unknown) => {
    const msg = message as { type?: string; payload?: InterceptLogDraft } | null;
    if (msg?.type === RUNTIME_MSG_APPEND_LOG && msg.payload) {
      void appendLog(msg.payload);
    }
    return false;
  });

  subscribeConfig((nextConfig) => {
    void syncDnrAndBadge(nextConfig);
  });
});
