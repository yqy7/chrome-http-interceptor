import {
  applyBodyModificationWithStatus,
  modifyRequestBodyWithStatus,
} from '@/core/body';
import { findMatchingRules } from '@/core/matcher';
import { previewRedirectUrl } from '@/core/redirect';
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
    (resp.body !== undefined && resp.body.mode !== 'none')
  );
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
    const resolvedUrl = resolveAbsoluteUrl(rawUrl, targetWindow.location?.href);
    const method = (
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
    const actions: InterceptLogAction[] = [];
    let warningReason: InterceptLogReasonCode | undefined;
    let detail: string | undefined;

    // 1. Short-circuit mock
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
        statusCode: mock.status,
        durationMs: Date.now() - startTime,
      });
      return new targetWindow.Response(mock.bodyText, {
        status: mock.status,
        statusText: mock.statusText,
        headers: mock.headers,
      });
    }

    // Track DNR redirect match for observability while letting network stack handle actual redirect
    const redirectRule = matchedRules.find(
      (r) => r.requestModify?.redirect && r.requestModify.redirect.mode !== 'none',
    );
    if (redirectRule) {
      addUniqueAction(actions, 'redirect');
      const preview = previewRedirectUrl(resolvedUrl, redirectRule);
      if (preview.targetUrl) {
        detail = `-> ${preview.targetUrl}`;
      }
    }

    // 2. Request body modification
    let nextInput: RequestInfo | URL = input;
    let nextInit: RequestInit | undefined = init ? { ...init } : undefined;
    let requestBodyChanged = false;

    try {
      const hasReqBodyMod = matchedRules.some(
        (r) => r.requestModify?.body && r.requestModify.body.mode !== 'none',
      );

      if (hasReqBodyMod && method !== 'GET' && method !== 'HEAD') {
        let bodyCandidate: BodyInit | null | undefined = nextInit?.body;
        if (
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

        if (requestBodyChanged) {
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
          outcome: requestBodyChanged ? 'partial' : 'skipped',
          actions,
          reasonCode: 'opaque-no-cors',
          detail: `response.type=${response.type}, status=${response.status}`,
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

      const hasBodyChange = respMutators.some(
        (r) => r.responseModify?.body && r.responseModify.body.mode !== 'none',
      );

      let nextStatus = response.status;
      let nextStatusText = response.statusText;
      const nextHeaders = new targetWindow.Headers(response.headers);
      let nextBody: BodyInit | null = response.body;

      if (hasBodyChange) {
        let bodyText = await response.text();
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
    const actions: InterceptLogAction[] = [];
    let warningReason: InterceptLogReasonCode | undefined;
    let detail: string | undefined;

    // 1. Short-circuit mock XHR
    const mockRule = matchedRules.find((r) => r.responseModify?.shortCircuitMock);
    if (mockRule) {
      const mock = buildMockResponse(matchedRules);
      let mockReadyState = 1;

      const defineMockProp = (prop: string, getter: () => unknown) => {
        Object.defineProperty(this, prop, {
          configurable: true,
          get: getter,
        });
      };

      defineMockProp('readyState', () => mockReadyState);
      defineMockProp('status', () => (mockReadyState >= 2 ? mock.status : 0));
      defineMockProp('statusText', () => (mockReadyState >= 2 ? mock.statusText : ''));
      defineMockProp('responseURL', () => meta.url);
      defineMockProp('responseText', () => (mockReadyState === 4 ? mock.bodyText : ''));
      defineMockProp('response', () => {
        if (mockReadyState !== 4) return '';
        if (this.responseType === 'json') {
          try {
            return JSON.parse(mock.bodyText);
          } catch {
            return null;
          }
        }
        return mock.bodyText;
      });

      this.getResponseHeader = (name: string) => mock.headers.get(name);
      this.getAllResponseHeaders = () => serializeHeaders(mock.headers);

      const emit = (type: string) => {
        this.dispatchEvent(new targetWindow.Event(type));
      };

      addUniqueAction(actions, 'shortCircuitMock');
      if (mock.delayMs > 0) {
        addUniqueAction(actions, 'delay');
      }

      setTimeout(() => {
        mockReadyState = 2;
        emit('readystatechange');
        mockReadyState = 3;
        emit('readystatechange');
        mockReadyState = 4;
        emit('readystatechange');
        emit('load');
        emit('loadend');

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
      }, mock.delayMs);

      return;
    }

    // Track DNR redirect match for observability
    const redirectRule = matchedRules.find(
      (r) => r.requestModify?.redirect && r.requestModify.redirect.mode !== 'none',
    );
    if (redirectRule) {
      addUniqueAction(actions, 'redirect');
      const preview = previewRedirectUrl(meta.url, redirectRule);
      if (preview.targetUrl) {
        detail = `-> ${preview.targetUrl}`;
      }
    }

    // 2. Request body modification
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

    // 3. Response modification for real XHR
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
