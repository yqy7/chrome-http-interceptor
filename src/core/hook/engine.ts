import {
  applyBodyModificationWithStatus,
  modifyRequestBodyWithStatus,
} from '@/core/body';
import { findMatchingRules } from '@/core/matcher';
import { previewRedirectUrl } from '@/core/redirect';
import {
  buildScriptRequestContext,
  buildScriptResponseContext,
  collectOrderedScripts,
  type OrderedScriptItem,
  type ScriptConsoleEntry,
  type ScriptExecutionRequest,
  type ScriptExecutionResult,
  type ScriptRequestContext,
} from '@/core/script/executor';
import type {
  InterceptLogAction,
  InterceptLogDraft,
  InterceptLogReasonCode,
} from '@/types/log';
import {
  createDefaultConfig,
  type AppConfig,
  type HeaderOperation,
  type InterceptRule,
} from '@/types/rule';

export interface HookInstallOptions {
  onLog?: (entry: InterceptLogDraft) => void;
  executeScript?: (payload: ScriptExecutionRequest) => Promise<ScriptExecutionResult>;
}

export interface HookRuntime {
  setConfig(config: AppConfig): void;
  getConfig(): AppConfig;
  isReady(): boolean;
  waitForReady(timeoutMs?: number): Promise<void>;
  uninstall(): void;
}

function resolveAbsoluteUrl(rawUrl: string, baseHref?: string): string {
  try {
    if (baseHref && baseHref !== 'about:blank') {
      return new URL(rawUrl, baseHref).href;
    }
    return new URL(rawUrl).href;
  } catch {
    return rawUrl;
  }
}

function applyHeaderOperations(headers: Headers, ops?: HeaderOperation[]): boolean {
  if (!ops || ops.length === 0) return false;
  let changed = false;
  for (const op of ops) {
    const name = op.name.trim();
    if (!name) continue;
    if (op.op === 'remove') {
      headers.delete(name);
      changed = true;
    } else if (op.op === 'append') {
      headers.append(name, op.value ?? '');
      changed = true;
    } else {
      headers.set(name, op.value ?? '');
      changed = true;
    }
  }
  return changed;
}

function headersToRecord(headers: HeadersInit | undefined): Record<string, string> {
  const rec: Record<string, string> = {};
  if (!headers) return rec;
  const h = new Headers(headers);
  h.forEach((v, k) => {
    rec[k] = v;
  });
  return rec;
}

function parseRawHeaders(rawHeaders: string): Headers {
  const headers = new Headers();
  for (const line of rawHeaders.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (key) {
      headers.append(key, val);
    }
  }
  return headers;
}

function serializeHeaders(headers: Headers): string {
  const lines: string[] = [];
  headers.forEach((value, key) => {
    lines.push(`${key}: ${value}`);
  });
  return lines.join('\r\n');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hasResponseMutation(rule: InterceptRule): boolean {
  const resp = rule.responseModify;
  if (!resp) return false;
  return (
    Boolean(resp.shortCircuitMock) ||
    resp.statusCode !== undefined ||
    resp.statusText !== undefined ||
    (resp.delayMs ?? 0) > 0 ||
    (resp.headers?.some((h) => h.name.trim().length > 0) ?? false) ||
    (resp.body !== undefined && resp.body.mode !== 'none') ||
    Boolean(resp.script?.enabled && resp.script.code.trim().length > 0)
  );
}

function formatConsoleSummary(logs: ScriptConsoleEntry[]): string | undefined {
  if (!logs || logs.length === 0) return undefined;
  return logs
    .slice(0, 10)
    .map((l) => `[${l.level}] ${l.text}`)
    .join('\n');
}

function appendDetail(
  existing: string | undefined,
  extra: string | undefined,
): string | undefined {
  if (!extra) return existing;
  return existing ? `${existing}\n${extra}` : extra;
}

function buildMockResponse(rules: InterceptRule[]): {
  bodyText: string;
  status: number;
  statusText: string;
  headers: Headers;
  delayMs: number;
} {
  let bodyText = '';
  let status = 200;
  let statusText = 'OK';
  let delayMs = 0;
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
  });

  for (const rule of rules) {
    const resp = rule.responseModify;
    if (!resp) continue;
    if (resp.delayMs && resp.delayMs > delayMs) {
      delayMs = resp.delayMs;
    }
    if (resp.statusCode !== undefined) {
      status = resp.statusCode;
    }
    if (resp.statusText !== undefined) {
      statusText = resp.statusText;
    }
    applyHeaderOperations(headers, resp.headers);
    if (resp.body && resp.body.mode !== 'none') {
      bodyText = applyBodyModificationWithStatus(bodyText, resp.body).text;
    }
  }

  return { bodyText, status, statusText, headers, delayMs };
}

function addUniqueAction(actions: InterceptLogAction[], action: InterceptLogAction): void {
  if (!actions.includes(action)) {
    actions.push(action);
  }
}

interface XhrMeta {
  method: string;
  url: string;
  async: boolean;
  requestHeaders: Record<string, string>;
}

export function installHttpHooks(
  targetWindow: Window & typeof globalThis,
  initialConfig?: AppConfig,
  options?: HookInstallOptions,
): HookRuntime {
  let currentConfig: AppConfig = initialConfig ?? createDefaultConfig();
  let ready = Boolean(initialConfig);
  const readyResolvers: Array<() => void> = [];

  const emitLog = (draft: InterceptLogDraft) => {
    if (currentConfig.loggingEnabled === false) return;
    try {
      options?.onLog?.(draft);
    } catch {
      // Never break page requests due to logging
    }
  };

  const waitForReady = (timeoutMs = 30): Promise<void> => {
    if (ready) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve();
      }, timeoutMs);
      readyResolvers.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  };

  const origFetch = targetWindow.fetch.bind(targetWindow);
  const XhrProto = targetWindow.XMLHttpRequest.prototype;
  const origXhrOpen = XhrProto.open;
  const origXhrSend = XhrProto.send;
  const origXhrSetRequestHeader = XhrProto.setRequestHeader;

  const xhrMetaMap = new WeakMap<XMLHttpRequest, XhrMeta>();

  async function runRequestScriptPipeline(
    items: OrderedScriptItem[],
    channel: 'fetch' | 'xhr',
    startTime: number,
    actions: InterceptLogAction[],
    initialState: {
      url: string;
      method: string;
      reqCtx: ScriptRequestContext;
      bodyCandidate: BodyInit | null | undefined;
      detail: string | undefined;
    },
  ): Promise<{
    url: string;
    method: string;
    reqCtx: ScriptRequestContext;
    bodyCandidate: BodyInit | null | undefined;
    detail: string | undefined;
    scriptMutated: boolean;
    mock?: {
      rule: InterceptRule;
      status: number;
      statusText: string;
      headers: Headers;
      body: string;
      delayMs: number;
    };
  }> {
    let { url, method, reqCtx, bodyCandidate, detail } = initialState;
    let scriptMutated = false;

    if (items.length === 0 || !options?.executeScript) {
      return { url, method, reqCtx, bodyCandidate, detail, scriptMutated };
    }

    for (const item of items) {
      const execRes = await options.executeScript({
        phase: 'request',
        code: item.script.code,
        timeoutMs: item.script.timeoutMs,
        req: reqCtx,
      });

      const tag = `[P${item.priority}] ${item.rule.name}`;
      detail = appendDetail(detail, tag);
      detail = appendDetail(detail, formatConsoleSummary(execRes.logs));

      if (!execRes.ok) {
        const errText = execRes.error ?? 'Script execution failed';
        emitLog({
          level: 'error',
          channel,
          method,
          url,
          ruleId: item.rule.id,
          ruleName: item.rule.name,
          outcome: 'error',
          actions: [...actions],
          reasonCode: 'script-error',
          detail: appendDetail(tag, appendDetail(formatConsoleSummary(execRes.logs), errText)),
          durationMs: Date.now() - startTime,
        });
        continue;
      }

      if (execRes.mock) {
        addUniqueAction(actions, 'requestScript');
        addUniqueAction(actions, 'shortCircuitMock');
        const delayMs = execRes.mock.delayMs ?? 0;
        if (delayMs > 0) {
          addUniqueAction(actions, 'delay');
        }
        return {
          url,
          method,
          reqCtx,
          bodyCandidate,
          detail,
          scriptMutated: true,
          mock: {
            rule: item.rule,
            status: execRes.mock.status ?? 200,
            statusText: execRes.mock.statusText ?? 'OK',
            headers: new targetWindow.Headers(
              execRes.mock.headers ?? { 'content-type': 'application/json; charset=utf-8' },
            ),
            body: execRes.mock.body ?? '',
            delayMs,
          },
        };
      }

      if (execRes.req) {
        reqCtx = execRes.req;
        url = execRes.req.url;
        method = execRes.req.method.toUpperCase();
        if (execRes.req.body !== undefined) {
          bodyCandidate = execRes.req.body;
        }
        scriptMutated = true;
        addUniqueAction(actions, 'requestScript');
      }
    }

    return { url, method, reqCtx, bodyCandidate, detail, scriptMutated };
  }

  async function runResponseScriptPipeline(
    items: OrderedScriptItem[],
    channel: 'fetch' | 'xhr',
    startTime: number,
    actions: InterceptLogAction[],
    reqCtx: ScriptRequestContext,
    state: {
      status: number;
      statusText: string;
      headers: Headers;
      bodyText: string;
      detail: string | undefined;
    },
  ): Promise<{
    status: number;
    statusText: string;
    headers: Headers;
    bodyText: string;
    detail: string | undefined;
    scriptMutated: boolean;
  }> {
    let { status, statusText, headers, bodyText, detail } = state;
    let scriptMutated = false;

    if (items.length === 0 || !options?.executeScript) {
      return { status, statusText, headers, bodyText, detail, scriptMutated };
    }

    for (const item of items) {
      const execRes = await options.executeScript({
        phase: 'response',
        code: item.script.code,
        timeoutMs: item.script.timeoutMs,
        req: reqCtx,
        res: buildScriptResponseContext({
          status,
          statusText,
          headers: headersToRecord(headers),
          body: bodyText,
        }),
      });

      const tag = `[P${item.priority}] ${item.rule.name}`;
      detail = appendDetail(detail, tag);
      detail = appendDetail(detail, formatConsoleSummary(execRes.logs));

      if (!execRes.ok) {
        const errText = execRes.error ?? 'Response script execution failed';
        emitLog({
          level: 'error',
          channel,
          method: reqCtx.method,
          url: reqCtx.url,
          ruleId: item.rule.id,
          ruleName: item.rule.name,
          outcome: 'error',
          actions: [...actions],
          reasonCode: 'script-error',
          detail: appendDetail(tag, appendDetail(formatConsoleSummary(execRes.logs), errText)),
          statusCode: status,
          durationMs: Date.now() - startTime,
        });
        continue;
      }

      if (execRes.res) {
        status = execRes.res.status ?? status;
        statusText = execRes.res.statusText ?? statusText;
        if (execRes.res.body !== undefined) {
          bodyText = execRes.res.body;
        }
        if (execRes.res.headers) {
          for (const k of Array.from(headers.keys())) {
            headers.delete(k);
          }
          for (const [k, v] of Object.entries(execRes.res.headers)) {
            headers.set(k, v);
          }
          headers.delete('content-length');
        }
        scriptMutated = true;
        addUniqueAction(actions, 'responseScript');
      }
    }

    return { status, statusText, headers, bodyText, detail, scriptMutated };
  }

  // Install fetch hook
  targetWindow.fetch = async function interceptedFetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    if (!ready) {
      await waitForReady(30);
    }

    if (!currentConfig.globalEnabled || currentConfig.rules.length === 0) {
      return origFetch(input, init);
    }

    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    let resolvedUrl = resolveAbsoluteUrl(rawUrl, targetWindow.location?.href);
    let method = (
      init?.method ??
      (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')
    ).toUpperCase();

    const matchedRules = findMatchingRules(
      resolvedUrl,
      method,
      currentConfig.rules,
      'xmlhttprequest',
    );
    if (matchedRules.length === 0) {
      return origFetch(input, init);
    }

    const primaryRule = matchedRules[0]!;
    const startTime = Date.now();
    const blockRule = matchedRules.find((r) => r.requestModify?.blockRequest);
    if (blockRule) {
      emitLog({
        level: 'info',
        channel: 'fetch',
        method,
        url: resolvedUrl,
        ruleId: blockRule.id,
        ruleName: blockRule.name,
        outcome: 'blocked',
        actions: ['block'],
        durationMs: Date.now() - startTime,
      });
      return origFetch(input, init);
    }
    const actions: InterceptLogAction[] = [];
    let warningReason: InterceptLogReasonCode | undefined;
    let detail: string | undefined;

    // Track DNR redirect match for observability while letting network stack handle actual redirect
    const redirectRule = matchedRules.find(
      (r) => r.requestModify?.redirect && r.requestModify.redirect.mode !== 'none',
    );
    if (redirectRule) {
      addUniqueAction(actions, 'redirect');
      const preview = previewRedirectUrl(resolvedUrl, redirectRule);
      if (preview.targetUrl) {
        detail = appendDetail(detail, `-> ${preview.targetUrl}`);
      }
    }

    let nextInput: RequestInfo | URL = input;
    let nextInit: RequestInit | undefined = init ? { ...init } : undefined;
    let requestBodyChanged = false;
    let reqScriptMutated = false;
    let reqCtx: ScriptRequestContext;

    try {
      const hasReqBodyMod = matchedRules.some(
        (r) => r.requestModify?.body && r.requestModify.body.mode !== 'none',
      );
      const beforeReqScripts = collectOrderedScripts(
        matchedRules,
        'request',
        'before-declarative',
      );
      const afterReqScripts = collectOrderedScripts(
        matchedRules,
        'request',
        'after-declarative',
      );

      let bodyCandidate: BodyInit | null | undefined = nextInit?.body;
      if (
        (hasReqBodyMod || beforeReqScripts.length > 0 || afterReqScripts.length > 0) &&
        method !== 'GET' &&
        method !== 'HEAD' &&
        bodyCandidate === undefined &&
        typeof Request !== 'undefined' &&
        input instanceof Request
      ) {
        try {
          bodyCandidate = await input.clone().text();
        } catch {
          bodyCandidate = undefined;
        }
      }

      const baseHeaders = headersToRecord(
        nextInit?.headers ??
          (typeof Request !== 'undefined' && input instanceof Request
            ? input.headers
            : undefined),
      );
      reqCtx = buildScriptRequestContext({
        url: resolvedUrl,
        method,
        headers: baseHeaders,
        body: typeof bodyCandidate === 'string' ? bodyCandidate : undefined,
      });

      // Stage 1: before-declarative request scripts
      const beforeStage = await runRequestScriptPipeline(
        beforeReqScripts,
        'fetch',
        startTime,
        actions,
        { url: resolvedUrl, method, reqCtx, bodyCandidate, detail },
      );
      resolvedUrl = beforeStage.url;
      method = beforeStage.method;
      reqCtx = beforeStage.reqCtx;
      bodyCandidate = beforeStage.bodyCandidate;
      detail = beforeStage.detail;
      if (beforeStage.scriptMutated) reqScriptMutated = true;

      if (beforeStage.mock) {
        if (beforeStage.mock.delayMs > 0) {
          await sleep(beforeStage.mock.delayMs);
        }
        emitLog({
          level: 'info',
          channel: 'fetch',
          method,
          url: resolvedUrl,
          ruleId: beforeStage.mock.rule.id,
          ruleName: beforeStage.mock.rule.name,
          outcome: 'mocked',
          actions,
          detail,
          statusCode: beforeStage.mock.status,
          durationMs: Date.now() - startTime,
        });
        return new targetWindow.Response(beforeStage.mock.body, {
          status: beforeStage.mock.status,
          statusText: beforeStage.mock.statusText,
          headers: beforeStage.mock.headers,
        });
      }

      // Stage 2: Declarative short-circuit mock
      const mockRule = matchedRules.find((r) => r.responseModify?.shortCircuitMock);
      if (mockRule) {
        const mock = buildMockResponse(matchedRules);
        if (mock.delayMs > 0) {
          await sleep(mock.delayMs);
          addUniqueAction(actions, 'delay');
        }
        addUniqueAction(actions, 'shortCircuitMock');
        emitLog({
          level: 'info',
          channel: 'fetch',
          method,
          url: resolvedUrl,
          ruleId: mockRule.id,
          ruleName: mockRule.name,
          outcome: 'mocked',
          actions,
          detail,
          statusCode: mock.status,
          durationMs: Date.now() - startTime,
        });
        return new targetWindow.Response(mock.bodyText, {
          status: mock.status,
          statusText: mock.statusText,
          headers: mock.headers,
        });
      }

      // Stage 3: Declarative request body modification
      if (hasReqBodyMod && method !== 'GET' && method !== 'HEAD') {
        for (const rule of matchedRules) {
          const res = modifyRequestBodyWithStatus(bodyCandidate, rule.requestModify?.body);
          if (res.modified) {
            bodyCandidate = res.body as BodyInit | null | undefined;
            requestBodyChanged = true;
            addUniqueAction(actions, 'requestBody');
          } else if (res.warningReason && !warningReason) {
            warningReason = res.warningReason;
          }
        }
        if (typeof bodyCandidate === 'string') {
          reqCtx = buildScriptRequestContext({
            url: resolvedUrl,
            method,
            headers: reqCtx.headers,
            body: bodyCandidate,
          });
        }
      }

      // Stage 4: after-declarative request scripts
      const afterStage = await runRequestScriptPipeline(
        afterReqScripts,
        'fetch',
        startTime,
        actions,
        { url: resolvedUrl, method, reqCtx, bodyCandidate, detail },
      );
      resolvedUrl = afterStage.url;
      method = afterStage.method;
      reqCtx = afterStage.reqCtx;
      bodyCandidate = afterStage.bodyCandidate;
      detail = afterStage.detail;
      if (afterStage.scriptMutated) reqScriptMutated = true;

      if (afterStage.mock) {
        if (afterStage.mock.delayMs > 0) {
          await sleep(afterStage.mock.delayMs);
        }
        emitLog({
          level: 'info',
          channel: 'fetch',
          method,
          url: resolvedUrl,
          ruleId: afterStage.mock.rule.id,
          ruleName: afterStage.mock.rule.name,
          outcome: 'mocked',
          actions,
          detail,
          statusCode: afterStage.mock.status,
          durationMs: Date.now() - startTime,
        });
        return new targetWindow.Response(afterStage.mock.body, {
          status: afterStage.mock.status,
          statusText: afterStage.mock.statusText,
          headers: afterStage.mock.headers,
        });
      }

      if (reqScriptMutated) {
        nextInit = nextInit ?? {};
        nextInit.method = method;
        nextInit.headers = reqCtx.headers;
        if (method !== 'GET' && method !== 'HEAD' && bodyCandidate !== undefined) {
          nextInit.body = bodyCandidate;
        }
        nextInput = resolvedUrl;
      } else if (requestBodyChanged) {
        if (typeof Request !== 'undefined' && input instanceof Request) {
          nextInput = new targetWindow.Request(input, {
            body: bodyCandidate,
          });
          if (nextInit) {
            delete nextInit.body;
          }
        } else {
          nextInit = nextInit ?? {};
          nextInit.body = bodyCandidate;
        }
      }
    } catch (err) {
      emitLog({
        level: 'error',
        channel: 'fetch',
        method,
        url: resolvedUrl,
        ruleId: primaryRule.id,
        ruleName: primaryRule.name,
        outcome: 'error',
        actions,
        reasonCode: 'hook-error',
        detail: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - startTime,
      });
      return origFetch(input, init);
    }

    const response = await origFetch(nextInput, nextInit);

    try {
      const maxDelay = matchedRules.reduce(
        (max, r) => Math.max(max, r.responseModify?.delayMs ?? 0),
        0,
      );
      if (maxDelay > 0) {
        await sleep(maxDelay);
        addUniqueAction(actions, 'delay');
      }

      const respMutators = matchedRules.filter(hasResponseMutation);
      const isNoCorsRequest =
        init?.mode === 'no-cors' ||
        (typeof Request !== 'undefined' &&
          input instanceof Request &&
          input.mode === 'no-cors');
      const isOpaque =
        response.type === 'opaque' || (isNoCorsRequest && response.status === 0);

      if (respMutators.length > 0 && isOpaque) {
        emitLog({
          level: 'warn',
          channel: 'fetch',
          method,
          url: resolvedUrl,
          ruleId: respMutators[0]!.id,
          ruleName: respMutators[0]!.name,
          outcome: requestBodyChanged || reqScriptMutated ? 'partial' : 'skipped',
          actions,
          reasonCode: 'opaque-no-cors',
          detail: appendDetail(detail, `response.type=${response.type}, status=${response.status}`),
          statusCode: response.status,
          durationMs: Date.now() - startTime,
        });
        return response;
      }

      if (respMutators.length === 0) {
        if (warningReason) {
          emitLog({
            level: 'warn',
            channel: 'fetch',
            method,
            url: resolvedUrl,
            ruleId: primaryRule.id,
            ruleName: primaryRule.name,
            outcome: actions.length > 0 ? 'partial' : 'skipped',
            actions,
            reasonCode: warningReason,
            detail,
            statusCode: response.status,
            durationMs: Date.now() - startTime,
          });
        } else if (actions.length > 0) {
          emitLog({
            level: 'info',
            channel: 'fetch',
            method,
            url: resolvedUrl,
            ruleId: primaryRule.id,
            ruleName: primaryRule.name,
            outcome: 'modified',
            actions,
            detail,
            statusCode: response.status,
            durationMs: Date.now() - startTime,
          });
        }
        return response;
      }

      const beforeRespScripts = collectOrderedScripts(
        respMutators,
        'response',
        'before-declarative',
      );
      const afterRespScripts = collectOrderedScripts(
        respMutators,
        'response',
        'after-declarative',
      );
      const hasBodyChange =
        beforeRespScripts.length > 0 ||
        afterRespScripts.length > 0 ||
        respMutators.some(
          (r) => r.responseModify?.body && r.responseModify.body.mode !== 'none',
        );

      let nextStatus = response.status;
      let nextStatusText = response.statusText;
      let nextHeaders = new targetWindow.Headers(response.headers);
      let bodyText = hasBodyChange ? await response.text() : '';
      let nextBody: BodyInit | null = hasBodyChange ? bodyText : response.body;

      // Response Stage 1: before-declarative response scripts
      if (beforeRespScripts.length > 0) {
        const beforeRes = await runResponseScriptPipeline(
          beforeRespScripts,
          'fetch',
          startTime,
          actions,
          reqCtx,
          { status: nextStatus, statusText: nextStatusText, headers: nextHeaders, bodyText, detail },
        );
        nextStatus = beforeRes.status;
        nextStatusText = beforeRes.statusText;
        nextHeaders = beforeRes.headers;
        bodyText = beforeRes.bodyText;
        nextBody = bodyText;
        detail = beforeRes.detail;
      }

      // Response Stage 2: Declarative response modifications
      if (hasBodyChange) {
        let respBodyModified = false;
        for (const rule of respMutators) {
          const res = applyBodyModificationWithStatus(
            bodyText,
            rule.responseModify?.body,
          );
          bodyText = res.text;
          if (res.modified) {
            respBodyModified = true;
          } else if (res.warningReason && !warningReason) {
            warningReason = res.warningReason;
          }
        }
        nextBody = bodyText;
        if (respBodyModified) {
          addUniqueAction(actions, 'responseBody');
          nextHeaders.delete('content-length');
        }
      }

      for (const rule of respMutators) {
        const resp = rule.responseModify;
        if (!resp) continue;
        if (resp.statusCode !== undefined) {
          nextStatus = resp.statusCode;
          addUniqueAction(actions, 'responseStatus');
        }
        if (resp.statusText !== undefined) {
          nextStatusText = resp.statusText;
          addUniqueAction(actions, 'responseStatus');
        }
        if (applyHeaderOperations(nextHeaders, resp.headers)) {
          addUniqueAction(actions, 'responseHeaders');
        }
      }

      // Response Stage 3: after-declarative response scripts
      if (afterRespScripts.length > 0) {
        const afterRes = await runResponseScriptPipeline(
          afterRespScripts,
          'fetch',
          startTime,
          actions,
          reqCtx,
          { status: nextStatus, statusText: nextStatusText, headers: nextHeaders, bodyText, detail },
        );
        nextStatus = afterRes.status;
        nextStatusText = afterRes.statusText;
        nextHeaders = afterRes.headers;
        bodyText = afterRes.bodyText;
        nextBody = bodyText;
        detail = afterRes.detail;
      }

      if (warningReason) {
        emitLog({
          level: 'warn',
          channel: 'fetch',
          method,
          url: resolvedUrl,
          ruleId: respMutators[0]!.id,
          ruleName: respMutators[0]!.name,
          outcome: actions.length > 0 ? 'partial' : 'skipped',
          actions,
          reasonCode: warningReason,
          detail,
          statusCode: nextStatus,
          durationMs: Date.now() - startTime,
        });
      } else if (actions.length > 0) {
        emitLog({
          level: 'info',
          channel: 'fetch',
          method,
          url: resolvedUrl,
          ruleId: respMutators[0]!.id,
          ruleName: respMutators[0]!.name,
          outcome: 'modified',
          actions,
          detail,
          statusCode: nextStatus,
          durationMs: Date.now() - startTime,
        });
      }

      return new targetWindow.Response(nextBody, {
        status: nextStatus,
        statusText: nextStatusText,
        headers: nextHeaders,
      });
    } catch (err) {
      emitLog({
        level: 'error',
        channel: 'fetch',
        method,
        url: resolvedUrl,
        ruleId: primaryRule.id,
        ruleName: primaryRule.name,
        outcome: 'error',
        actions,
        reasonCode: 'hook-error',
        detail: err instanceof Error ? err.message : String(err),
        statusCode: response.status,
        durationMs: Date.now() - startTime,
      });
      return response;
    }
  };

  // Install XMLHttpRequest hooks
  XhrProto.open = function interceptedOpen(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async: boolean = true,
    username?: string | null,
    password?: string | null,
  ) {
    const rawUrl = typeof url === 'string' ? url : url.href;
    const resolvedUrl = resolveAbsoluteUrl(rawUrl, targetWindow.location?.href);
    xhrMetaMap.set(this, {
      method: method.toUpperCase(),
      url: resolvedUrl,
      async,
      requestHeaders: {},
    });
    return origXhrOpen.call(
      this,
      method,
      rawUrl,
      async,
      username ?? null,
      password ?? null,
    );
  };

  XhrProto.setRequestHeader = function interceptedSetRequestHeader(
    this: XMLHttpRequest,
    name: string,
    value: string,
  ) {
    const meta = xhrMetaMap.get(this);
    if (meta) {
      meta.requestHeaders[name] = value;
    }
    return origXhrSetRequestHeader.call(this, name, value);
  };

  const statusDesc = Object.getOwnPropertyDescriptor(XhrProto, 'status');
  const statusTextDesc = Object.getOwnPropertyDescriptor(XhrProto, 'statusText');
  const responseDesc = Object.getOwnPropertyDescriptor(XhrProto, 'response');
  const responseTextDesc = Object.getOwnPropertyDescriptor(XhrProto, 'responseText');
  const origGetResponseHeader = XhrProto.getResponseHeader;
  const origGetAllResponseHeaders = XhrProto.getAllResponseHeaders;

  function fulfillSyntheticXhr(
    xhr: XMLHttpRequest,
    url: string,
    status: number,
    statusText: string,
    headers: Headers,
    bodyText: string,
    delayMs: number,
    onDone?: () => void,
  ) {
    let mockReadyState = 1;
    const defineMockProp = (prop: string, getter: () => unknown) => {
      Object.defineProperty(xhr, prop, {
        configurable: true,
        get: getter,
      });
    };

    defineMockProp('readyState', () => mockReadyState);
    defineMockProp('status', () => (mockReadyState >= 2 ? status : 0));
    defineMockProp('statusText', () => (mockReadyState >= 2 ? statusText : ''));
    defineMockProp('responseURL', () => url);
    defineMockProp('responseText', () => (mockReadyState === 4 ? bodyText : ''));
    defineMockProp('response', () => {
      if (mockReadyState !== 4) return '';
      if (xhr.responseType === 'json') {
        try {
          return JSON.parse(bodyText);
        } catch {
          return null;
        }
      }
      return bodyText;
    });

    xhr.getResponseHeader = (name: string) => headers.get(name);
    xhr.getAllResponseHeaders = () => serializeHeaders(headers);

    const emit = (type: string) => {
      xhr.dispatchEvent(new targetWindow.Event(type));
    };

    setTimeout(() => {
      mockReadyState = 2;
      emit('readystatechange');
      mockReadyState = 3;
      emit('readystatechange');
      mockReadyState = 4;
      emit('readystatechange');
      emit('load');
      emit('loadend');
      onDone?.();
    }, delayMs);
  }

  XhrProto.send = function interceptedSend(
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null,
  ) {
    const meta = xhrMetaMap.get(this);
    if (!meta || !currentConfig.globalEnabled || currentConfig.rules.length === 0) {
      return origXhrSend.call(this, body);
    }

    const matchedRules = findMatchingRules(
      meta.url,
      meta.method,
      currentConfig.rules,
      'xmlhttprequest',
    );
    if (matchedRules.length === 0) {
      return origXhrSend.call(this, body);
    }

    const primaryRule = matchedRules[0]!;
    const startTime = Date.now();
    const blockRule = matchedRules.find((r) => r.requestModify?.blockRequest);
    if (blockRule) {
      emitLog({
        level: 'info',
        channel: 'xhr',
        method: meta.method,
        url: meta.url,
        ruleId: blockRule.id,
        ruleName: blockRule.name,
        outcome: 'blocked',
        actions: ['block'],
        durationMs: Date.now() - startTime,
      });
      return origXhrSend.call(this, body);
    }
    const actions: InterceptLogAction[] = [];
    let warningReason: InterceptLogReasonCode | undefined;
    let detail: string | undefined;

    // Track DNR redirect match for observability
    const redirectRule = matchedRules.find(
      (r) => r.requestModify?.redirect && r.requestModify.redirect.mode !== 'none',
    );
    if (redirectRule) {
      addUniqueAction(actions, 'redirect');
      const preview = previewRedirectUrl(meta.url, redirectRule);
      if (preview.targetUrl) {
        detail = appendDetail(detail, `-> ${preview.targetUrl}`);
      }
    }

    const beforeReqScripts = collectOrderedScripts(
      matchedRules,
      'request',
      'before-declarative',
    );
    const afterReqScripts = collectOrderedScripts(
      matchedRules,
      'request',
      'after-declarative',
    );
    const beforeRespScripts = collectOrderedScripts(
      matchedRules,
      'response',
      'before-declarative',
    );
    const afterRespScripts = collectOrderedScripts(
      matchedRules,
      'response',
      'after-declarative',
    );
    const hasAnyScript =
      beforeReqScripts.length > 0 ||
      afterReqScripts.length > 0 ||
      beforeRespScripts.length > 0 ||
      afterRespScripts.length > 0;

    if (hasAnyScript && options?.executeScript) {
      if (!meta.async) {
        emitLog({
          level: 'warn',
          channel: 'xhr',
          method: meta.method,
          url: meta.url,
          ruleId: primaryRule.id,
          ruleName: primaryRule.name,
          outcome: 'skipped',
          actions,
          reasonCode: 'sync-xhr-script-skipped',
          durationMs: Date.now() - startTime,
        });
        return origXhrSend.call(this, body);
      }

      void (async () => {
        let finalUrl = meta.url;
        let finalMethod = meta.method;
        let bodyCandidate: BodyInit | null | undefined =
          typeof body === 'string' ? body : (body as BodyInit | null | undefined);
        let reqCtx = buildScriptRequestContext({
          url: finalUrl,
          method: finalMethod,
          headers: meta.requestHeaders,
          body: typeof bodyCandidate === 'string' ? bodyCandidate : undefined,
        });

        // Stage 1: before-declarative request scripts
        const beforeStage = await runRequestScriptPipeline(
          beforeReqScripts,
          'xhr',
          startTime,
          actions,
          { url: finalUrl, method: finalMethod, reqCtx, bodyCandidate, detail },
        );
        finalUrl = beforeStage.url;
        finalMethod = beforeStage.method;
        reqCtx = beforeStage.reqCtx;
        bodyCandidate = beforeStage.bodyCandidate;
        detail = beforeStage.detail;

        if (beforeStage.mock) {
          fulfillSyntheticXhr(
            this,
            finalUrl,
            beforeStage.mock.status,
            beforeStage.mock.statusText,
            beforeStage.mock.headers,
            beforeStage.mock.body,
            beforeStage.mock.delayMs,
            () => {
              emitLog({
                level: 'info',
                channel: 'xhr',
                method: finalMethod,
                url: finalUrl,
                ruleId: beforeStage.mock!.rule.id,
                ruleName: beforeStage.mock!.rule.name,
                outcome: 'mocked',
                actions,
                detail,
                statusCode: beforeStage.mock!.status,
                durationMs: Date.now() - startTime,
              });
            },
          );
          return;
        }

        // Stage 2: Declarative short-circuit mock
        const mockRule = matchedRules.find((r) => r.responseModify?.shortCircuitMock);
        if (mockRule) {
          const mock = buildMockResponse(matchedRules);
          addUniqueAction(actions, 'shortCircuitMock');
          if (mock.delayMs > 0) addUniqueAction(actions, 'delay');
          fulfillSyntheticXhr(
            this,
            finalUrl,
            mock.status,
            mock.statusText,
            mock.headers,
            mock.bodyText,
            mock.delayMs,
            () => {
              emitLog({
                level: 'info',
                channel: 'xhr',
                method: finalMethod,
                url: finalUrl,
                ruleId: mockRule.id,
                ruleName: mockRule.name,
                outcome: 'mocked',
                actions,
                detail,
                statusCode: mock.status,
                durationMs: Date.now() - startTime,
              });
            },
          );
          return;
        }

        // Stage 3: Declarative request body modification
        let nextBody: Document | XMLHttpRequestBodyInit | null | undefined =
          bodyCandidate as Document | XMLHttpRequestBodyInit | null | undefined;
        for (const rule of matchedRules) {
          const res = modifyRequestBodyWithStatus(nextBody, rule.requestModify?.body);
          if (res.modified) {
            nextBody = res.body as Document | XMLHttpRequestBodyInit | null | undefined;
            addUniqueAction(actions, 'requestBody');
          } else if (res.warningReason && !warningReason) {
            warningReason = res.warningReason;
          }
        }
        if (typeof nextBody === 'string') {
          reqCtx = buildScriptRequestContext({
            url: finalUrl,
            method: finalMethod,
            headers: reqCtx.headers,
            body: nextBody,
          });
        }

        // Stage 4: after-declarative request scripts
        const afterStage = await runRequestScriptPipeline(
          afterReqScripts,
          'xhr',
          startTime,
          actions,
          { url: finalUrl, method: finalMethod, reqCtx, bodyCandidate: nextBody as BodyInit, detail },
        );
        finalUrl = afterStage.url;
        finalMethod = afterStage.method;
        reqCtx = afterStage.reqCtx;
        if (afterStage.scriptMutated && afterStage.bodyCandidate !== undefined) {
          nextBody = afterStage.bodyCandidate as XMLHttpRequestBodyInit;
        }
        detail = afterStage.detail;

        if (afterStage.mock) {
          fulfillSyntheticXhr(
            this,
            finalUrl,
            afterStage.mock.status,
            afterStage.mock.statusText,
            afterStage.mock.headers,
            afterStage.mock.body,
            afterStage.mock.delayMs,
            () => {
              emitLog({
                level: 'info',
                channel: 'xhr',
                method: finalMethod,
                url: finalUrl,
                ruleId: afterStage.mock!.rule.id,
                ruleName: afterStage.mock!.rule.name,
                outcome: 'mocked',
                actions,
                detail,
                statusCode: afterStage.mock!.status,
                durationMs: Date.now() - startTime,
              });
            },
          );
          return;
        }

        if (beforeRespScripts.length === 0 && afterRespScripts.length === 0) {
          if (finalUrl !== meta.url || finalMethod !== meta.method) {
            origXhrOpen.call(this, finalMethod, finalUrl, true);
            for (const [k, v] of Object.entries(reqCtx.headers)) {
              origXhrSetRequestHeader.call(this, k, v);
            }
          }
          this.addEventListener('loadend', () => {
            emitLog({
              level: 'info',
              channel: 'xhr',
              method: finalMethod,
              url: finalUrl,
              ruleId: primaryRule.id,
              ruleName: primaryRule.name,
              outcome: 'modified',
              actions,
              detail,
              statusCode: this.status,
              durationMs: Date.now() - startTime,
            });
          });
          origXhrSend.call(this, nextBody);
          return;
        }

        // Async XHR with response scripts: execute via origFetch and run staged response pipeline
        try {
          const fetchInit: RequestInit = {
            method: finalMethod,
            headers: reqCtx.headers,
          };
          if (
            finalMethod !== 'GET' &&
            finalMethod !== 'HEAD' &&
            nextBody !== undefined &&
            nextBody !== null
          ) {
            fetchInit.body = nextBody as BodyInit;
          }
          const fetched = await origFetch(finalUrl, fetchInit);
          let nextStatus = fetched.status;
          let nextStatusText = fetched.statusText;
          let nextHeaders = new targetWindow.Headers(fetched.headers);
          let bodyText = await fetched.text();

          if (beforeRespScripts.length > 0) {
            const beforeRes = await runResponseScriptPipeline(
              beforeRespScripts,
              'xhr',
              startTime,
              actions,
              reqCtx,
              { status: nextStatus, statusText: nextStatusText, headers: nextHeaders, bodyText, detail },
            );
            nextStatus = beforeRes.status;
            nextStatusText = beforeRes.statusText;
            nextHeaders = beforeRes.headers;
            bodyText = beforeRes.bodyText;
            detail = beforeRes.detail;
          }

          for (const rule of matchedRules) {
            const resp = rule.responseModify;
            if (!resp) continue;
            const bodyRes = applyBodyModificationWithStatus(bodyText, resp.body);
            bodyText = bodyRes.text;
            if (bodyRes.modified) addUniqueAction(actions, 'responseBody');
            if (resp.statusCode !== undefined) {
              nextStatus = resp.statusCode;
              addUniqueAction(actions, 'responseStatus');
            }
            if (resp.statusText !== undefined) {
              nextStatusText = resp.statusText;
              addUniqueAction(actions, 'responseStatus');
            }
            if (applyHeaderOperations(nextHeaders, resp.headers)) {
              addUniqueAction(actions, 'responseHeaders');
            }
          }

          if (afterRespScripts.length > 0) {
            const afterRes = await runResponseScriptPipeline(
              afterRespScripts,
              'xhr',
              startTime,
              actions,
              reqCtx,
              { status: nextStatus, statusText: nextStatusText, headers: nextHeaders, bodyText, detail },
            );
            nextStatus = afterRes.status;
            nextStatusText = afterRes.statusText;
            nextHeaders = afterRes.headers;
            bodyText = afterRes.bodyText;
            detail = afterRes.detail;
          }

          fulfillSyntheticXhr(
            this,
            finalUrl,
            nextStatus,
            nextStatusText,
            nextHeaders,
            bodyText,
            0,
            () => {
              emitLog({
                level: 'info',
                channel: 'xhr',
                method: finalMethod,
                url: finalUrl,
                ruleId: primaryRule.id,
                ruleName: primaryRule.name,
                outcome: 'modified',
                actions,
                detail,
                statusCode: nextStatus,
                durationMs: Date.now() - startTime,
              });
            },
          );
        } catch (err) {
          this.dispatchEvent(new targetWindow.Event('error'));
          this.dispatchEvent(new targetWindow.Event('loadend'));
          emitLog({
            level: 'error',
            channel: 'xhr',
            method: finalMethod,
            url: finalUrl,
            ruleId: primaryRule.id,
            ruleName: primaryRule.name,
            outcome: 'error',
            actions,
            reasonCode: 'hook-error',
            detail: err instanceof Error ? err.message : String(err),
            durationMs: Date.now() - startTime,
          });
        }
      })();
      return;
    }

    // Declarative-only XHR path (no scripts)
    const mockRule = matchedRules.find((r) => r.responseModify?.shortCircuitMock);
    if (mockRule) {
      const mock = buildMockResponse(matchedRules);
      addUniqueAction(actions, 'shortCircuitMock');
      if (mock.delayMs > 0) addUniqueAction(actions, 'delay');
      fulfillSyntheticXhr(
        this,
        meta.url,
        mock.status,
        mock.statusText,
        mock.headers,
        mock.bodyText,
        mock.delayMs,
        () => {
          emitLog({
            level: 'info',
            channel: 'xhr',
            method: meta.method,
            url: meta.url,
            ruleId: mockRule.id,
            ruleName: mockRule.name,
            outcome: 'mocked',
            actions,
            statusCode: mock.status,
            durationMs: Date.now() - startTime,
          });
        },
      );
      return;
    }

    let nextBody: Document | XMLHttpRequestBodyInit | null | undefined = body;
    for (const rule of matchedRules) {
      const res = modifyRequestBodyWithStatus(nextBody, rule.requestModify?.body);
      if (res.modified) {
        nextBody = res.body as Document | XMLHttpRequestBodyInit | null | undefined;
        addUniqueAction(actions, 'requestBody');
      } else if (res.warningReason && !warningReason) {
        warningReason = res.warningReason;
      }
    }

    const respMutators = matchedRules.filter(hasResponseMutation);
    let getModifiedText = (): string => '';

    if (respMutators.length > 0) {
      let cachedModifiedText: string | null = null;
      let cachedModifiedHeaders: Headers | null = null;

      const getNativeText = (): string => {
        if (responseTextDesc?.get) {
          return String(responseTextDesc.get.call(this) ?? '');
        }
        return '';
      };

      getModifiedText = (): string => {
        if (cachedModifiedText !== null) return cachedModifiedText;
        let text = getNativeText();
        let respModified = false;
        for (const rule of respMutators) {
          const res = applyBodyModificationWithStatus(text, rule.responseModify?.body);
          text = res.text;
          if (res.modified) {
            respModified = true;
          } else if (res.warningReason && !warningReason) {
            warningReason = res.warningReason;
          }
        }
        if (respModified) {
          addUniqueAction(actions, 'responseBody');
        }
        cachedModifiedText = text;
        return text;
      };

      const getModifiedHeaders = (): Headers => {
        if (cachedModifiedHeaders) return cachedModifiedHeaders;
        const raw = origGetAllResponseHeaders.call(this);
        const h = parseRawHeaders(raw);
        for (const rule of respMutators) {
          if (applyHeaderOperations(h, rule.responseModify?.headers)) {
            addUniqueAction(actions, 'responseHeaders');
          }
        }
        cachedModifiedHeaders = h;
        return h;
      };

      const hasBodyChange = respMutators.some(
        (r) => r.responseModify?.body && r.responseModify.body.mode !== 'none',
      );

      Object.defineProperty(this, 'status', {
        configurable: true,
        get: () => {
          const nativeStatus = statusDesc?.get ? (statusDesc.get.call(this) as number) : 0;
          if (this.readyState < 2) return nativeStatus;
          let s = nativeStatus;
          for (const rule of respMutators) {
            if (rule.responseModify?.statusCode !== undefined) {
              s = rule.responseModify.statusCode;
              addUniqueAction(actions, 'responseStatus');
            }
          }
          return s;
        },
      });

      Object.defineProperty(this, 'statusText', {
        configurable: true,
        get: () => {
          const nativeText = statusTextDesc?.get
            ? String(statusTextDesc.get.call(this) ?? '')
            : '';
          if (this.readyState < 2) return nativeText;
          let st = nativeText;
          for (const rule of respMutators) {
            if (rule.responseModify?.statusText !== undefined) {
              st = rule.responseModify.statusText;
              addUniqueAction(actions, 'responseStatus');
            }
          }
          return st;
        },
      });

      if (hasBodyChange) {
        Object.defineProperty(this, 'responseText', {
          configurable: true,
          get: () => {
            if (this.readyState !== 4) return getNativeText();
            return getModifiedText();
          },
        });

        Object.defineProperty(this, 'response', {
          configurable: true,
          get: () => {
            if (this.readyState !== 4) {
              return responseDesc?.get ? responseDesc.get.call(this) : '';
            }
            const text = getModifiedText();
            if (this.responseType === 'json') {
              try {
                return JSON.parse(text);
              } catch {
                return null;
              }
            }
            return text;
          },
        });
      }

      this.getResponseHeader = (name: string) => {
        if (this.readyState < 2) return origGetResponseHeader.call(this, name);
        return getModifiedHeaders().get(name);
      };

      this.getAllResponseHeaders = () => {
        if (this.readyState < 2) return origGetAllResponseHeaders.call(this);
        return serializeHeaders(getModifiedHeaders());
      };
    }

    this.addEventListener('loadend', () => {
      if (respMutators.length > 0) {
        const hasBodyChange = respMutators.some(
          (r) => r.responseModify?.body && r.responseModify.body.mode !== 'none',
        );
        if (hasBodyChange) {
          getModifiedText();
        }
      }
      const finalStatus = this.status;
      if (warningReason) {
        emitLog({
          level: 'warn',
          channel: 'xhr',
          method: meta.method,
          url: meta.url,
          ruleId: primaryRule.id,
          ruleName: primaryRule.name,
          outcome: actions.length > 0 ? 'partial' : 'skipped',
          actions,
          reasonCode: warningReason,
          detail,
          statusCode: finalStatus,
          durationMs: Date.now() - startTime,
        });
      } else if (actions.length > 0) {
        emitLog({
          level: 'info',
          channel: 'xhr',
          method: meta.method,
          url: meta.url,
          ruleId: primaryRule.id,
          ruleName: primaryRule.name,
          outcome: 'modified',
          actions,
          detail,
          statusCode: finalStatus,
          durationMs: Date.now() - startTime,
        });
      }
    });

    return origXhrSend.call(this, nextBody);
  };

  return {
    setConfig(config: AppConfig) {
      currentConfig = config;
      if (!ready) {
        ready = true;
        while (readyResolvers.length > 0) {
          readyResolvers.shift()?.();
        }
      }
    },
    getConfig() {
      return currentConfig;
    },
    isReady() {
      return ready;
    },
    waitForReady,
    uninstall() {
      targetWindow.fetch = origFetch;
      XhrProto.open = origXhrOpen;
      XhrProto.send = origXhrSend;
      XhrProto.setRequestHeader = origXhrSetRequestHeader;
    },
  };
}
