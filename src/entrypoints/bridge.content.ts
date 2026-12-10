import {
  BRIDGE_NAMESPACE,
  MSG_CONFIG_SYNC,
  MSG_LOG_EVENT,
  MSG_READY_REQUEST,
  RUNTIME_MSG_APPEND_LOG,
} from '@/core/hook/protocol';
import { getConfig, subscribeConfig } from '@/core/storage';
import type { InterceptLogDraft } from '@/types/log';
import type { AppConfig } from '@/types/rule';

function postConfigToMainWorld(config: AppConfig): void {
  window.postMessage(
    {
      namespace: BRIDGE_NAMESPACE,
      type: MSG_CONFIG_SYNC,
      payload: config,
    },
    '*',
  );
}

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_start',
  allFrames: true,
  main() {
    let latestConfig: AppConfig | null = null;

    const pushCurrent = async () => {
      try {
        latestConfig = await getConfig();
        postConfigToMainWorld(latestConfig);
      } catch {
        // Ignore if extension context is invalidated
      }
    };

    void pushCurrent();

    window.addEventListener('message', (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as {
        namespace?: string;
        type?: string;
        payload?: InterceptLogDraft;
      } | null;
      if (!data || data.namespace !== BRIDGE_NAMESPACE) return;

      if (data.type === MSG_READY_REQUEST) {
        if (latestConfig) {
          postConfigToMainWorld(latestConfig);
        } else {
          void pushCurrent();
        }
      } else if (data.type === MSG_LOG_EVENT && data.payload) {
        try {
          void chrome.runtime
            .sendMessage({
              type: RUNTIME_MSG_APPEND_LOG,
              payload: {
                ...data.payload,
                pageUrl: window.location.href,
              },
            })
            .catch(() => {
              // Ignore if background is unavailable or context invalidated
            });
        } catch {
          // Ignore if extension context is invalidated
        }
      }
    });

    subscribeConfig((nextConfig) => {
      latestConfig = nextConfig;
      postConfigToMainWorld(nextConfig);
    });
  },
});
