import { compileRulesToDnr } from '@/core/dnr';
import {
  RUNTIME_MSG_APPEND_LOG,
  RUNTIME_MSG_EXEC_SCRIPT,
  RUNTIME_MSG_OFFSCREEN_EXEC_SCRIPT,
  RUNTIME_MSG_OPEN_OPTIONS_WITH_DRAFT,
} from '@/core/hook/protocol';
import { appendLog } from '@/core/logs';
import type {
  ScriptExecutionRequest,
  ScriptExecutionResult,
} from '@/core/script/executor';
import { getConfig, subscribeConfig } from '@/core/storage';
import type { InterceptLogDraft } from '@/types/log';
import type { AppConfig } from '@/types/rule';

let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreenDocument(): Promise<void> {
  const offscreenUrl = chrome.runtime.getURL('/offscreen.html');

  if (typeof chrome.runtime.getContexts === 'function') {
    const existing = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType],
      documentUrls: [offscreenUrl],
    });
    if (existing.length > 0) return;
  }

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: ['IFRAME_SCRIPTING' as chrome.offscreen.Reason],
      justification:
        'Execute user-defined HTTP request and response scripts inside a sandboxed iframe.',
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('single offscreen')) {
        throw err;
      }
    })
    .finally(() => {
      creatingOffscreen = null;
    });

  await creatingOffscreen;
}

async function runScriptInOffscreen(
  payload: ScriptExecutionRequest,
): Promise<ScriptExecutionResult> {
  try {
    await ensureOffscreenDocument();
    const res = (await chrome.runtime.sendMessage({
      type: RUNTIME_MSG_OFFSCREEN_EXEC_SCRIPT,
      payload,
    })) as ScriptExecutionResult | undefined;
    return (
      res ?? {
        ok: false,
        logs: [],
        error: 'No response from offscreen script runner.',
      }
    );
  } catch (err) {
    return {
      ok: false,
      logs: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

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

  chrome.runtime.onMessage.addListener(
    (
      message: unknown,
      _sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void,
    ) => {
      const msg = message as {
        type?: string;
        payload?: unknown;
      } | null;

      if (msg?.type === RUNTIME_MSG_APPEND_LOG && msg.payload) {
        void appendLog(msg.payload as InterceptLogDraft);
        return false;
      }

      if (msg?.type === RUNTIME_MSG_EXEC_SCRIPT && msg.payload) {
        void runScriptInOffscreen(msg.payload as ScriptExecutionRequest).then(
          sendResponse,
        );
        return true;
      }

      if (msg?.type === RUNTIME_MSG_OPEN_OPTIONS_WITH_DRAFT) {
        const optionsUrl = chrome.runtime.getURL('/options.html');
        void chrome.tabs
          .query({ url: `${optionsUrl}*` })
          .then(async (tabs) => {
            const existing = tabs[0];
            if (existing?.id !== undefined) {
              await chrome.tabs.update(existing.id, { active: true });
              if (existing.windowId !== undefined) {
                await chrome.windows.update(existing.windowId, { focused: true });
              }
            } else {
              await chrome.tabs.create({ url: optionsUrl });
            }
          })
          .catch(() => {
            void chrome.tabs.create({ url: optionsUrl });
          });
        return false;
      }

      return false;
    },
  );

  subscribeConfig((nextConfig) => {
    void syncDnrAndBadge(nextConfig);
  });
});
