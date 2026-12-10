import { installHttpHooks } from '@/core/hook/engine';
import {
  BRIDGE_NAMESPACE,
  MSG_CONFIG_SYNC,
  MSG_LOG_EVENT,
  MSG_READY_REQUEST,
  MSG_SCRIPT_EXEC_REQUEST,
  MSG_SCRIPT_EXEC_RESULT,
} from '@/core/hook/protocol';
import type {
  ScriptExecutionRequest,
  ScriptExecutionResult,
} from '@/core/script/executor';
import type { InterceptLogDraft } from '@/types/log';
import type { AppConfig } from '@/types/rule';

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_start',
  allFrames: true,
  world: 'MAIN',
  main() {
    const pendingScripts = new Map<
      string,
      {
        resolve: (res: ScriptExecutionResult) => void;
        timer: ReturnType<typeof setTimeout>;
      }
    >();

    const executeScript = (
      payload: ScriptExecutionRequest,
    ): Promise<ScriptExecutionResult> => {
      const requestId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `scr_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      const timeoutMs = Math.min(15000, Math.max(100, payload.timeoutMs ?? 3000)) + 1500;

      return new Promise<ScriptExecutionResult>((resolve) => {
        const timer = setTimeout(() => {
          pendingScripts.delete(requestId);
          resolve({
            ok: false,
            logs: [],
            error: `Script bridge timed out after ${timeoutMs}ms`,
          });
        }, timeoutMs);

        pendingScripts.set(requestId, { resolve, timer });

        window.postMessage(
          {
            namespace: BRIDGE_NAMESPACE,
            type: MSG_SCRIPT_EXEC_REQUEST,
            requestId,
            payload,
          },
          '*',
        );
      });
    };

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
      executeScript,
    });

    window.addEventListener('message', (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as {
        namespace?: string;
        type?: string;
        requestId?: string;
        payload?: AppConfig;
        result?: ScriptExecutionResult;
      } | null;

      if (!data || data.namespace !== BRIDGE_NAMESPACE) return;
      if (data.type === MSG_CONFIG_SYNC && data.payload) {
        runtime.setConfig(data.payload);
      } else if (
        data.type === MSG_SCRIPT_EXEC_RESULT &&
        data.requestId &&
        data.result
      ) {
        const entry = pendingScripts.get(data.requestId);
        if (entry) {
          clearTimeout(entry.timer);
          pendingScripts.delete(data.requestId);
          entry.resolve(data.result);
        }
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
