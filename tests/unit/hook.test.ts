import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installHttpHooks, type HookRuntime } from '@/core/hook/engine';
import { executeScriptInProcess } from '@/core/script/executor';
import type { InterceptLogDraft } from '@/types/log';
import { createDefaultConfig, createEmptyRule } from '@/types/rule';

describe('Main World fetch & XHR Hooks', () => {
  let runtime: HookRuntime;
  let mockOrigFetch: ReturnType<typeof vi.fn>;
  let capturedLogs: InterceptLogDraft[];

  beforeEach(() => {
    capturedLogs = [];
    mockOrigFetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      return new Response(JSON.stringify({ server: true, user: { role: 'user' } }), {
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
      });
    });
    window.fetch = mockOrigFetch as unknown as typeof fetch;
    runtime = installHttpHooks(window, createDefaultConfig(), {
      onLog: (entry) => capturedLogs.push(entry),
      executeScript: executeScriptInProcess,
    });
  });

  afterEach(() => {
    runtime?.uninstall();
  });

  it('passes through fetch when globalEnabled is false', async () => {
    const config = createDefaultConfig();
    config.globalEnabled = false;
    config.rules.push(
      createEmptyRule({
        match: { matchType: 'contains', pattern: '/api/me' },
        responseModify: {
          shortCircuitMock: true,
          statusCode: 418,
          body: { mode: 'replace', content: '{"mock":true}' },
        },
      }),
    );
    runtime.setConfig(config);

    const res = await window.fetch('/api/me');
    expect(mockOrigFetch).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ server: true, user: { role: 'user' } });
    expect(capturedLogs).toHaveLength(0);
  });

  it('modifies fetch request body and response body/status and records info log', async () => {
    const config = createDefaultConfig();
    config.rules.push(
      createEmptyRule({
        id: 'rule-update',
        name: 'Update Rule',
        match: {
          matchType: 'exact',
          pattern: 'http://localhost:3000/api/update',
          methods: ['POST'],
        },
        requestModify: {
          body: { mode: 'json-merge', jsonMerge: { injected: true } },
        },
        responseModify: {
          statusCode: 201,
          body: {
            mode: 'json-path',
            jsonPatches: [{ path: 'user.role', op: 'set', value: 'admin' }],
          },
        },
      }),
    );
    runtime.setConfig(config);

    const res = await window.fetch('/api/update', {
      method: 'POST',
      body: JSON.stringify({ name: 'alice' }),
    });

    expect(mockOrigFetch).toHaveBeenCalledTimes(1);
    const sentInit = mockOrigFetch.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(sentInit.body as string)).toEqual({
      name: 'alice',
      injected: true,
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      server: true,
      user: { role: 'admin' },
    });

    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: 'info',
      channel: 'fetch',
      method: 'POST',
      ruleId: 'rule-update',
      outcome: 'modified',
      statusCode: 201,
    });
    expect(capturedLogs[0]?.actions).toEqual(
      expect.arrayContaining(['requestBody', 'responseBody', 'responseStatus']),
    );
  });

  it('short-circuits fetch mock without calling original fetch and records mocked log', async () => {
    const config = createDefaultConfig();
    config.rules.push(
      createEmptyRule({
        id: 'rule-mock',
        name: 'Mock Rule',
        match: { matchType: 'wildcard', pattern: 'http://localhost:3000/api/mock/*' },
        responseModify: {
          shortCircuitMock: true,
          statusCode: 403,
          statusText: 'Forbidden',
          headers: [{ op: 'set', name: 'x-mocked', value: 'yes' }],
          body: { mode: 'replace', content: '{"error":"blocked"}' },
        },
      }),
    );
    runtime.setConfig(config);

    const res = await window.fetch('/api/mock/test');
    expect(mockOrigFetch).not.toHaveBeenCalled();
    expect(res.status).toBe(403);
    expect(res.headers.get('x-mocked')).toBe('yes');
    expect(await res.json()).toEqual({ error: 'blocked' });

    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: 'info',
      channel: 'fetch',
      outcome: 'mocked',
      actions: ['shortCircuitMock'],
      statusCode: 403,
    });
  });

  it('passes through opaque no-cors response untouched and logs opaque-no-cors warning', async () => {
    const opaqueResponse = {
      type: 'opaque',
      status: 0,
      statusText: '',
      headers: new Headers(),
    } as unknown as Response;

    mockOrigFetch.mockResolvedValueOnce(opaqueResponse);

    const config = createDefaultConfig();
    config.rules.push(
      createEmptyRule({
        id: 'rule-opaque',
        name: 'Opaque Test',
        match: { matchType: 'contains', pattern: 'https://third-party.test/data' },
        responseModify: {
          statusCode: 200,
          body: { mode: 'replace', content: '{"patched":true}' },
        },
      }),
    );
    runtime.setConfig(config);

    const res = await window.fetch('https://third-party.test/data', {
      mode: 'no-cors',
    });

    expect(res).toBe(opaqueResponse);
    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: 'warn',
      channel: 'fetch',
      ruleId: 'rule-opaque',
      outcome: 'skipped',
      reasonCode: 'opaque-no-cors',
      statusCode: 0,
    });
  });

  it('logs partial outcome with opaque-no-cors when requestBody modified but response is opaque', async () => {
    const opaqueResponse = {
      type: 'opaque',
      status: 0,
      statusText: '',
      headers: new Headers(),
    } as unknown as Response;

    mockOrigFetch.mockResolvedValueOnce(opaqueResponse);

    const config = createDefaultConfig();
    config.rules.push(
      createEmptyRule({
        id: 'rule-partial-opaque',
        name: 'Partial Opaque',
        match: { matchType: 'contains', pattern: 'https://third-party.test/post' },
        requestModify: {
          body: { mode: 'json-merge', jsonMerge: { extra: 1 } },
        },
        responseModify: {
          body: { mode: 'replace', content: '{"ok":true}' },
        },
      }),
    );
    runtime.setConfig(config);

    const res = await window.fetch('https://third-party.test/post', {
      method: 'POST',
      mode: 'no-cors',
      body: '{"hello":"world"}',
    });

    expect(res).toBe(opaqueResponse);
    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: 'warn',
      outcome: 'partial',
      reasonCode: 'opaque-no-cors',
      actions: ['requestBody'],
    });
  });

  it('logs invalid-json-body warning when json-merge receives non-JSON response', async () => {
    mockOrigFetch.mockResolvedValueOnce(
      new Response('<html>Not JSON</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    );

    const config = createDefaultConfig();
    config.rules.push(
      createEmptyRule({
        id: 'rule-bad-json',
        name: 'JSON Merge Rule',
        match: { matchType: 'contains', pattern: '/api/html' },
        responseModify: {
          body: { mode: 'json-merge', jsonMerge: { ok: true } },
        },
      }),
    );
    runtime.setConfig(config);

    const res = await window.fetch('/api/html');
    expect(await res.text()).toBe('<html>Not JSON</html>');
    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: 'warn',
      outcome: 'skipped',
      reasonCode: 'invalid-json-body',
    });
  });

  it('does not emit logs when loggingEnabled is false', async () => {
    const config = createDefaultConfig();
    config.loggingEnabled = false;
    config.rules.push(
      createEmptyRule({
        match: { matchType: 'contains', pattern: '/api/quiet' },
        responseModify: {
          shortCircuitMock: true,
          statusCode: 200,
          body: { mode: 'replace', content: '{"quiet":true}' },
        },
      }),
    );
    runtime.setConfig(config);

    const res = await window.fetch('/api/quiet');
    expect(await res.json()).toEqual({ quiet: true });
    expect(capturedLogs).toHaveLength(0);
  });

  it('short-circuits XMLHttpRequest mock and fires load events', async () => {
    const config = createDefaultConfig();
    config.rules.push(
      createEmptyRule({
        match: { matchType: 'contains', pattern: '/api/xhr-mock' },
        responseModify: {
          shortCircuitMock: true,
          statusCode: 202,
          statusText: 'Accepted',
          headers: [{ op: 'set', name: 'x-xhr-mock', value: '1' }],
          body: { mode: 'replace', content: '{"xhr":"mocked"}' },
        },
      }),
    );
    runtime.setConfig(config);

    const result = await new Promise<{
      status: number;
      text: string;
      header: string | null;
    }>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', '/api/xhr-mock');
      xhr.onload = () => {
        resolve({
          status: xhr.status,
          text: xhr.responseText,
          header: xhr.getResponseHeader('x-xhr-mock'),
        });
      };
      xhr.send();
    });

    expect(result.status).toBe(202);
    expect(result.header).toBe('1');
    expect(JSON.parse(result.text)).toEqual({ xhr: 'mocked' });
    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: 'info',
      channel: 'xhr',
      outcome: 'mocked',
      statusCode: 202,
    });
  });

  it('skips fetch and XHR when resourceTypes excludes xmlhttprequest, and intercepts when included', async () => {
    const config = createDefaultConfig();
    const rule = createEmptyRule({
      id: 'rt-rule',
      name: 'Image Only Rule',
      match: {
        matchType: 'contains',
        pattern: '/api/rt-check',
        resourceTypes: ['image'],
      },
      responseModify: {
        shortCircuitMock: true,
        statusCode: 418,
        body: { mode: 'replace', content: '{"mocked":true}' },
      },
    });
    config.rules.push(rule);
    runtime.setConfig(config);

    // Excluded for fetch
    const fetchPass = await window.fetch('/api/rt-check');
    expect(mockOrigFetch).toHaveBeenCalledTimes(1);
    expect(fetchPass.status).toBe(200);
    expect(capturedLogs).toHaveLength(0);

    // Now allow xmlhttprequest
    runtime.setConfig({
      ...config,
      rules: [
        {
          ...rule,
          match: { ...rule.match, resourceTypes: ['xmlhttprequest'] },
        },
      ],
    });

    const fetchHit = await window.fetch('/api/rt-check');
    expect(fetchHit.status).toBe(418);
    expect(await fetchHit.json()).toEqual({ mocked: true });
    expect(capturedLogs).toHaveLength(1);
  });

  it('passes redirect rules through to network stack and logs redirect action with target preview', async () => {
    const config = createDefaultConfig();
    config.rules.push(
      createEmptyRule({
        id: 'redir-rule',
        name: 'Redirect to Staging',
        match: { matchType: 'contains', pattern: '/api/v1/profile' },
        requestModify: {
          redirect: {
            mode: 'url',
            url: 'https://staging.example.com/api/v2/profile',
          },
        },
      }),
    );
    runtime.setConfig(config);

    const res = await window.fetch('/api/v1/profile');
    expect(mockOrigFetch).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);

    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: 'info',
      channel: 'fetch',
      ruleId: 'redir-rule',
      outcome: 'modified',
      actions: ['redirect'],
      detail: '-> https://staging.example.com/api/v2/profile',
    });
  });

  it('executes custom onRequest and onResponse scripts on fetch and logs actions', async () => {
    const config = createDefaultConfig();
    config.rules.push(
      createEmptyRule({
        id: 'script-rule',
        name: 'Custom Script Rule',
        match: { matchType: 'contains', pattern: '/api/scripted' },
        requestModify: {
          script: {
            enabled: true,
            code: `
              console.log('req script');
              req.headers['x-from-script'] = '1';
              req.bodyJson.added = true;
              return req;
            `,
          },
        },
        responseModify: {
          script: {
            enabled: true,
            code: `
              res.status = 206;
              res.bodyJson.scriptPatched = true;
              return res;
            `,
          },
        },
      }),
    );
    runtime.setConfig(config);

    const res = await window.fetch('/api/scripted', {
      method: 'POST',
      body: JSON.stringify({ initial: true }),
    });

    expect(mockOrigFetch).toHaveBeenCalledTimes(1);
    const sentInit = mockOrigFetch.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(sentInit.body as string)).toEqual({
      initial: true,
      added: true,
    });
    expect(res.status).toBe(206);
    expect(await res.json()).toEqual({
      server: true,
      user: { role: 'user' },
      scriptPatched: true,
    });

    expect(capturedLogs).toHaveLength(1);
    expect(capturedLogs[0]).toMatchObject({
      level: 'info',
      channel: 'fetch',
      outcome: 'modified',
      actions: ['requestScript', 'responseScript'],
      statusCode: 206,
    });
    expect(capturedLogs[0]?.detail).toContain('[log] req script');
  });

  it('skips custom scripts on synchronous XHR and logs sync-xhr-script-skipped warning', () => {
    const origSend = XMLHttpRequest.prototype.send;
    const sendSpy = vi.fn();
    runtime.uninstall();
    XMLHttpRequest.prototype.send = sendSpy;

    const localRuntime = installHttpHooks(window, createDefaultConfig(), {
      onLog: (entry) => capturedLogs.push(entry),
      executeScript: executeScriptInProcess,
    });

    try {
      const config = createDefaultConfig();
      config.rules.push(
        createEmptyRule({
          id: 'sync-xhr-rule',
          name: 'Sync XHR Script Rule',
          match: { matchType: 'contains', pattern: '/api/sync' },
          requestModify: {
            script: { enabled: true, code: 'return req;' },
          },
        }),
      );
      localRuntime.setConfig(config);

      const xhr = new XMLHttpRequest();
      xhr.open('GET', '/api/sync', false);
      xhr.send();

      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(capturedLogs).toHaveLength(1);
      expect(capturedLogs[0]).toMatchObject({
        level: 'warn',
        channel: 'xhr',
        outcome: 'skipped',
        reasonCode: 'sync-xhr-script-skipped',
      });
    } finally {
      localRuntime.uninstall();
      XMLHttpRequest.prototype.send = origSend;
    }
  });
});
