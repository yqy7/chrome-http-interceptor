import type {
  InterceptRule,
  ScriptModification,
  ScriptRunStage,
} from '@/types/rule';

export type ScriptPhase = 'request' | 'response';

export interface OrderedScriptItem {
  rule: InterceptRule;
  script: ScriptModification;
  priority: number;
  runStage: ScriptRunStage;
  originalIndex: number;
}

export function collectOrderedScripts(
  matchedRules: InterceptRule[],
  phase: ScriptPhase,
  stage: ScriptRunStage,
): OrderedScriptItem[] {
  const items: OrderedScriptItem[] = [];
  matchedRules.forEach((rule, index) => {
    const script =
      phase === 'request'
        ? rule.requestModify?.script
        : rule.responseModify?.script;
    if (!script?.enabled || !script.code.trim()) return;
    const itemStage: ScriptRunStage =
      script.runStage === 'before-declarative'
        ? 'before-declarative'
        : 'after-declarative';
    if (itemStage !== stage) return;
    const priority =
      typeof script.priority === 'number' && Number.isFinite(script.priority)
        ? Math.trunc(script.priority)
        : 0;
    items.push({
      rule,
      script,
      priority,
      runStage: itemStage,
      originalIndex: index,
    });
  });

  return items.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.originalIndex - b.originalIndex;
  });
}

export interface ScriptConsoleEntry {
  level: 'log' | 'info' | 'warn' | 'error';
  text: string;
}

export interface ScriptRequestContext {
  url: string;
  method: string;
  headers: Record<string, string>;
  query: Record<string, string>;
  body?: string;
  bodyJson?: unknown;
}

export interface ScriptResponseContext {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body?: string;
  bodyJson?: unknown;
}

export interface ScriptMockResponse {
  status?: number;
  statusText?: string;
  headers?: Record<string, string>;
  body?: string;
  bodyJson?: unknown;
  delayMs?: number;
}

export interface ScriptExecutionRequest {
  phase: ScriptPhase;
  code: string;
  timeoutMs?: number;
  req: ScriptRequestContext;
  res?: ScriptResponseContext;
}

export interface ScriptExecutionResult {
  ok: boolean;
  req?: ScriptRequestContext;
  res?: ScriptResponseContext;
  mock?: ScriptMockResponse;
  logs: ScriptConsoleEntry[];
  error?: string;
}

export function buildScriptRequestContext(input: {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
}): ScriptRequestContext {
  const query: Record<string, string> = {};
  try {
    const parsed = new URL(input.url);
    parsed.searchParams.forEach((v, k) => {
      query[k] = v;
    });
  } catch {
    // Keep empty query if URL cannot be parsed
  }

  let bodyJson: unknown;
  if (typeof input.body === 'string' && input.body.trim().length > 0) {
    try {
      bodyJson = JSON.parse(input.body);
    } catch {
      bodyJson = undefined;
    }
  }

  return {
    url: input.url,
    method: input.method.toUpperCase(),
    headers: { ...(input.headers ?? {}) },
    query,
    body: input.body,
    bodyJson,
  };
}

export function buildScriptResponseContext(input: {
  status: number;
  statusText: string;
  headers?: Record<string, string>;
  body?: string;
}): ScriptResponseContext {
  let bodyJson: unknown;
  if (typeof input.body === 'string' && input.body.trim().length > 0) {
    try {
      bodyJson = JSON.parse(input.body);
    } catch {
      bodyJson = undefined;
    }
  }

  return {
    status: input.status,
    statusText: input.statusText,
    headers: { ...(input.headers ?? {}) },
    body: input.body,
    bodyJson,
  };
}

function formatArg(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val instanceof Error) return val.stack ?? val.message;
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function safeClone<T>(val: T): T {
  try {
    return JSON.parse(JSON.stringify(val)) as T;
  } catch {
    return val;
  }
}

function syncQueryToUrl(
  urlStr: string,
  prevQuery: Record<string, string>,
  nextQuery: Record<string, string>,
): string {
  try {
    if (JSON.stringify(prevQuery) === JSON.stringify(nextQuery)) {
      return urlStr;
    }
    const parsed = new URL(urlStr);
    parsed.search = '';
    if (nextQuery && typeof nextQuery === 'object') {
      for (const [k, v] of Object.entries(nextQuery)) {
        if (v !== undefined && v !== null) {
          parsed.searchParams.set(k, String(v));
        }
      }
    }
    return parsed.href;
  } catch {
    return urlStr;
  }
}

function syncBodyJson<T extends { body?: string; bodyJson?: unknown }>(
  obj: T,
  prevBody: string | undefined,
  prevBodyJsonStr: string | undefined,
): T {
  const bodyChanged = obj.body !== prevBody;
  const nextBodyJsonStr =
    obj.bodyJson === undefined ? undefined : JSON.stringify(obj.bodyJson);
  const jsonChanged = nextBodyJsonStr !== prevBodyJsonStr;

  if (!bodyChanged && jsonChanged) {
    obj.body = obj.bodyJson === undefined ? undefined : nextBodyJsonStr;
  }
  return obj;
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (...fnArgs: unknown[]) => Promise<unknown>;

export async function executeScriptInProcess(
  payload: ScriptExecutionRequest,
): Promise<ScriptExecutionResult> {
  const logs: ScriptConsoleEntry[] = [];
  const sandboxConsole = {
    log: (...args: unknown[]) =>
      logs.push({ level: 'log', text: args.map(formatArg).join(' ') }),
    info: (...args: unknown[]) =>
      logs.push({ level: 'info', text: args.map(formatArg).join(' ') }),
    warn: (...args: unknown[]) =>
      logs.push({ level: 'warn', text: args.map(formatArg).join(' ') }),
    error: (...args: unknown[]) =>
      logs.push({ level: 'error', text: args.map(formatArg).join(' ') }),
  };

  const timeoutMs = Math.min(15000, Math.max(100, payload.timeoutMs ?? 3000));

  const run = async (): Promise<ScriptExecutionResult> => {
    try {
      if (payload.phase === 'request') {
        const reqClone = safeClone(payload.req);
        const origQuery = safeClone(reqClone.query ?? {});
        const origBody = reqClone.body;
        const origBodyJsonStr =
          reqClone.bodyJson === undefined
            ? undefined
            : JSON.stringify(reqClone.bodyJson);

        const fn = new AsyncFunction('req', 'console', payload.code);
        const returned = await fn(reqClone, sandboxConsole);

        if (
          returned &&
          typeof returned === 'object' &&
          'mock' in returned &&
          (returned as { mock?: unknown }).mock &&
          typeof (returned as { mock?: unknown }).mock === 'object'
        ) {
          const mockOut = safeClone(
            (returned as { mock: ScriptMockResponse }).mock,
          );
          if (mockOut.bodyJson !== undefined && mockOut.body === undefined) {
            mockOut.body = JSON.stringify(mockOut.bodyJson);
          }
          return { ok: true, mock: mockOut, logs };
        }

        const finalReq =
          returned && typeof returned === 'object'
            ? (returned as ScriptRequestContext)
            : reqClone;
        finalReq.url = syncQueryToUrl(
          finalReq.url,
          origQuery,
          finalReq.query ?? {},
        );
        syncBodyJson(finalReq, origBody, origBodyJsonStr);
        return { ok: true, req: safeClone(finalReq), logs };
      }

      if (payload.phase === 'response') {
        const resClone = safeClone(
          payload.res ?? {
            status: 200,
            statusText: 'OK',
            headers: {},
          },
        );
        const reqReadonly = safeClone(payload.req);
        const origResBody = resClone.body;
        const origResBodyJsonStr =
          resClone.bodyJson === undefined
            ? undefined
            : JSON.stringify(resClone.bodyJson);

        const fn = new AsyncFunction('res', 'req', 'console', payload.code);
        const returned = await fn(resClone, reqReadonly, sandboxConsole);

        const finalRes =
          returned && typeof returned === 'object'
            ? (returned as ScriptResponseContext)
            : resClone;
        syncBodyJson(finalRes, origResBody, origResBodyJsonStr);
        return { ok: true, res: safeClone(finalRes), logs };
      }

      return {
        ok: false,
        logs,
        error: `Unknown script phase: ${String(payload.phase)}`,
      };
    } catch (err) {
      return {
        ok: false,
        logs,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<ScriptExecutionResult>((resolve) => {
    timer = setTimeout(() => {
      resolve({
        ok: false,
        logs,
        error: `Script execution timed out after ${timeoutMs}ms`,
      });
    }, timeoutMs);
  });

  try {
    return await Promise.race([run(), timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
