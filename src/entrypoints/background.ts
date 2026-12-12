import { compileRulesToDnr } from '@/core/dnr';
import { registerCookieGuard } from '@/core/cookies/guard';
import {
  FRAME_MSG_GET,
  FRAME_MSG_REPORT,
  FRAME_MSG_SCAN,
  FRAME_SCAN_WAIT_MS,
  FRAME_STALE_TTL_MS,
  pruneStaleFrames,
  type FrameInfo,
} from '@/core/frames';
import {
  clearTabFrames,
  createFrameRegistry,
  getTabFrames,
  upsertFrame,
} from '@/core/frames/registry';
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

/** Live frame reports per tab, used by the Popup / DevTools cookie source picker. */
const frameRegistry = createFrameRegistry();

/**
 * Asks every frame in the tab to re-report its URL, waits briefly for those
 * replies, then returns the fresh reports merged with the still-fresh cache.
 */
async function collectTabFrames(
  tabId: number,
): Promise<{ frames: FrameInfo[]; topLevelUrl: string | null }> {
  let topLevelUrl: string | null = null;
  try {
    const tab = await chrome.tabs.get(tabId);
    topLevelUrl = tab.url ?? null;
  } catch {
    // Tab closed or otherwise inaccessible; fall back to the frame reports.
  }

  try {
    // Sending without a frameId broadcasts to every frame in the tab.
    await chrome.tabs.sendMessage(tabId, { type: FRAME_MSG_SCAN });
  } catch {
    // No content script can run here (chrome://, Web Store, PDF viewer, ...).
  }

  await new Promise<void>((resolve) => {
    setTimeout(resolve, FRAME_SCAN_WAIT_MS);
  });

  const frames = pruneStaleFrames(
    getTabFrames(frameRegistry, tabId),
    Date.now(),
    FRAME_STALE_TTL_MS,
  );

  return { frames, topLevelUrl };
}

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
  // Top-level registration keeps protection/blocking alive when the MV3
  // service worker is woken by a cookie change.
  registerCookieGuard();

  chrome.runtime.onInstalled.addListener(() => {
    void syncFromStorage();
  });

  chrome.runtime.onStartup.addListener(() => {
    void syncFromStorage();
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    clearTabFrames(frameRegistry, tabId);
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    // Any navigation (not just the top-level commit) invalidates frame ids.
    if (changeInfo.status === 'loading' || changeInfo.url !== undefined) {
      clearTabFrames(frameRegistry, tabId);
    }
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
        url?: unknown;
        tabId?: unknown;
      } | null;

      if (msg?.type === FRAME_MSG_REPORT && typeof msg.url === 'string') {
        const tabId = _sender.tab?.id;
        if (tabId !== undefined) {
          upsertFrame(
            frameRegistry,
            tabId,
            _sender.frameId ?? 0,
            msg.url,
            Date.now(),
          );
        }
        return false;
      }

      if (msg?.type === FRAME_MSG_GET) {
        const tabId = typeof msg.tabId === 'number' ? msg.tabId : null;
        if (tabId === null) {
          sendResponse({ frames: [], topLevelUrl: null });
          return false;
        }
        void collectTabFrames(tabId)
          .then(sendResponse)
          .catch(() => sendResponse({ frames: [], topLevelUrl: null }));
        return true;
      }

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
