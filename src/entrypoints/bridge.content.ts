import {
  BRIDGE_NAMESPACE,
  MSG_CONFIG_SYNC,
  MSG_LOG_EVENT,
  MSG_READY_REQUEST,
  MSG_SCRIPT_EXEC_REQUEST,
  MSG_SCRIPT_EXEC_RESULT,
  RUNTIME_MSG_APPEND_LOG,
  RUNTIME_MSG_EXEC_SCRIPT,
} from '@/core/hook/protocol';
import type {
  ScriptExecutionRequest,
  ScriptExecutionResult,
} from '@/core/script/executor';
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
        requestId?: string;
        payload?: unknown;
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
                ...(data.payload as InterceptLogDraft),
                pageUrl: window.location.href,
              },
            })
            .catch(() => {
              // Ignore if background is unavailable or context invalidated
            });
        } catch {
          // Ignore if extension context is invalidated
        }
      } else if (
        data.type === MSG_SCRIPT_EXEC_REQUEST &&
        data.requestId &&
        data.payload
      ) {
        const requestId = data.requestId;
        const payload = data.payload as ScriptExecutionRequest;
        try {
          void chrome.runtime
            .sendMessage({
              type: RUNTIME_MSG_EXEC_SCRIPT,
              payload,
            })
            .then((result: ScriptExecutionResult | undefined) => {
              window.postMessage(
                {
                  namespace: BRIDGE_NAMESPACE,
                  type: MSG_SCRIPT_EXEC_RESULT,
                  requestId,
                  result: result ?? {
                    ok: false,
                    logs: [],
                    error: 'Empty script response',
                  },
                },
                '*',
              );
            })
            .catch((err: unknown) => {
              window.postMessage(
                {
                  namespace: BRIDGE_NAMESPACE,
                  type: MSG_SCRIPT_EXEC_RESULT,
                  requestId,
                  result: {
                    ok: false,
                    logs: [],
                    error: err instanceof Error ? err.message : String(err),
                  } satisfies ScriptExecutionResult,
                },
                '*',
              );
            });
        } catch (err) {
          window.postMessage(
            {
              namespace: BRIDGE_NAMESPACE,
              type: MSG_SCRIPT_EXEC_RESULT,
              requestId,
              result: {
                ok: false,
                logs: [],
                error: err instanceof Error ? err.message : String(err),
              } satisfies ScriptExecutionResult,
            },
            '*',
          );
        }
      }
    });

    subscribeConfig((nextConfig) => {
      latestConfig = nextConfig;
      postConfigToMainWorld(nextConfig);
    });
  },
});
