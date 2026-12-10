import { installHttpHooks } from '@/core/hook/engine';
import {
  BRIDGE_NAMESPACE,
  MSG_CONFIG_SYNC,
  MSG_LOG_EVENT,
  MSG_READY_REQUEST,
} from '@/core/hook/protocol';
import type { InterceptLogDraft } from '@/types/log';
import type { AppConfig } from '@/types/rule';

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_start',
  allFrames: true,
  world: 'MAIN',
  main() {
    const runtime = installHttpHooks(window, undefined, {
      onLog(entry: InterceptLogDraft) {
        window.postMessage(
          {
            namespace: BRIDGE_NAMESPACE,
            type: MSG_LOG_EVENT,
            payload: entry,
          },
          '*',
        );
      },
    });

    window.addEventListener('message', (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as {
        namespace?: string;
        type?: string;
        payload?: AppConfig;
      } | null;

      if (!data || data.namespace !== BRIDGE_NAMESPACE) return;
      if (data.type === MSG_CONFIG_SYNC && data.payload) {
        runtime.setConfig(data.payload);
      }
    });

    window.postMessage(
      {
        namespace: BRIDGE_NAMESPACE,
        type: MSG_READY_REQUEST,
      },
      '*',
    );
  },
});
