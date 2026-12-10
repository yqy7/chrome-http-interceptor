import { RUNTIME_MSG_OFFSCREEN_EXEC_SCRIPT } from '@/core/hook/protocol';
import type {
  ScriptExecutionRequest,
  ScriptExecutionResult,
} from '@/core/script/executor';

const iframe = document.getElementById('script-sandbox') as HTMLIFrameElement;

let sandboxReadyResolve: (() => void) | null = null;
const sandboxReady = new Promise<void>((resolve) => {
  sandboxReadyResolve = resolve;
});

iframe.addEventListener('load', () => {
  sandboxReadyResolve?.();
});

const pending = new Map<
  string,
  {
    resolve: (res: ScriptExecutionResult) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();

window.addEventListener('message', (event: MessageEvent) => {
  const data = event.data as {
    type?: string;
    requestId?: string;
    result?: ScriptExecutionResult;
  } | null;
  if (!data || data.type !== 'SANDBOX_RESULT' || !data.requestId) return;

  const entry = pending.get(data.requestId);
  if (!entry) return;
  clearTimeout(entry.timer);
  pending.delete(data.requestId);
  entry.resolve(
    data.result ?? { ok: false, logs: [], error: 'Empty sandbox result' },
  );
});

async function runInSandbox(
  payload: ScriptExecutionRequest,
): Promise<ScriptExecutionResult> {
  await sandboxReady;
  if (!iframe.contentWindow) {
    return { ok: false, logs: [], error: 'Sandbox iframe window unavailable' };
  }

  const requestId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  const timeoutMs = Math.min(15000, Math.max(100, payload.timeoutMs ?? 3000));

  return new Promise<ScriptExecutionResult>((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      resolve({
        ok: false,
        logs: [],
        error: `Script execution timed out after ${timeoutMs}ms`,
      });
    }, timeoutMs);

    pending.set(requestId, { resolve, timer });

    iframe.contentWindow!.postMessage(
      {
        type: 'SANDBOX_EXEC',
        requestId,
        payload,
      },
      '*',
    );
  });
}

chrome.runtime.onMessage.addListener(
  (
    message: unknown,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: ScriptExecutionResult) => void,
  ) => {
    const msg = message as {
      type?: string;
      payload?: ScriptExecutionRequest;
    } | null;

    if (msg?.type === RUNTIME_MSG_OFFSCREEN_EXEC_SCRIPT && msg.payload) {
      void runInSandbox(msg.payload).then(sendResponse);
      return true;
    }
    return false;
  },
);
