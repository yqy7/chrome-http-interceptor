import { describe, expect, it } from 'vitest';
import {
  buildScriptRequestContext,
  buildScriptResponseContext,
  collectOrderedScripts,
  executeScriptInProcess,
} from '@/core/script/executor';
import { createEmptyRule } from '@/types/rule';

describe('Sandboxed Script Executor', () => {
  it('modifies request URL, query, headers, bodyJson and captures console logs', async () => {
    const req = buildScriptRequestContext({
      url: 'https://api.example.com/v1/items?page=1',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"name":"item1"}',
    });

    const result = await executeScriptInProcess({
      phase: 'request',
      code: `
        console.log('running onRequest');
        req.headers['x-signed'] = 'sig-123';
        req.query.page = '2';
        req.query.env = 'staging';
        req.bodyJson.extra = true;
        return req;
      `,
      req,
    });

    expect(result.ok).toBe(true);
    expect(result.logs).toEqual([{ level: 'log', text: 'running onRequest' }]);
    expect(result.req?.headers['x-signed']).toBe('sig-123');
    expect(result.req?.url).toBe('https://api.example.com/v1/items?page=2&env=staging');
    expect(JSON.parse(result.req?.body ?? '{}')).toEqual({
      name: 'item1',
      extra: true,
    });
  });

  it('supports dynamic short-circuit mock from onRequest', async () => {
    const req = buildScriptRequestContext({
      url: 'https://api.example.com/v1/auth?mock=1',
      method: 'GET',
    });

    const result = await executeScriptInProcess({
      phase: 'request',
      code: `
        if (req.query.mock === '1') {
          return {
            mock: {
              status: 201,
              headers: { 'x-mock': 'script' },
              bodyJson: { ok: true, user: 'demo' }
            }
          };
        }
      `,
      req,
    });

    expect(result.ok).toBe(true);
    expect(result.mock).toBeDefined();
    expect(result.mock?.status).toBe(201);
    expect(result.mock?.headers?.['x-mock']).toBe('script');
    expect(JSON.parse(result.mock?.body ?? '{}')).toEqual({
      ok: true,
      user: 'demo',
    });
  });

  it('modifies response status, headers, and bodyJson in onResponse', async () => {
    const req = buildScriptRequestContext({
      url: 'https://api.example.com/v1/user',
      method: 'GET',
    });
    const res = buildScriptResponseContext({
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      body: '{"role":"guest"}',
    });

    const result = await executeScriptInProcess({
      phase: 'response',
      code: `
        res.status = 202;
        res.headers['x-patched'] = 'yes';
        res.bodyJson.role = 'admin';
        res.bodyJson.urlSeen = req.url;
        return res;
      `,
      req,
      res,
    });

    expect(result.ok).toBe(true);
    expect(result.res?.status).toBe(202);
    expect(result.res?.headers['x-patched']).toBe('yes');
    expect(JSON.parse(result.res?.body ?? '{}')).toEqual({
      role: 'admin',
      urlSeen: 'https://api.example.com/v1/user',
    });
  });

  it('handles runtime errors and timeouts gracefully', async () => {
    const req = buildScriptRequestContext({
      url: 'https://api.example.com/v1/err',
      method: 'GET',
    });

    const errRes = await executeScriptInProcess({
      phase: 'request',
      code: `console.warn('about to fail'); throw new Error('boom');`,
      req,
    });
    expect(errRes.ok).toBe(false);
    expect(errRes.error).toContain('boom');
    expect(errRes.logs).toEqual([{ level: 'warn', text: 'about to fail' }]);

    const timeoutRes = await executeScriptInProcess({
      phase: 'request',
      timeoutMs: 100,
      code: `await new Promise((r) => setTimeout(r, 400)); return req;`,
      req,
    });
    expect(timeoutRes.ok).toBe(false);
    expect(timeoutRes.error).toContain('timed out');
  });

  it('orders matched scripts by descending priority and preserves rule order on ties', () => {
    const r1 = createEmptyRule({
      id: 'r1',
      name: 'Low Priority First',
      requestModify: {
        script: { enabled: true, code: 'return req;', priority: 50, runStage: 'after-declarative' },
      },
    });
    const r2 = createEmptyRule({
      id: 'r2',
      name: 'High Priority Second',
      requestModify: {
        script: { enabled: true, code: 'return req;', priority: 200, runStage: 'after-declarative' },
      },
    });
    const r3 = createEmptyRule({
      id: 'r3',
      name: 'Same Low Priority Third',
      requestModify: {
        script: { enabled: true, code: 'return req;', priority: 50, runStage: 'after-declarative' },
      },
    });
    const r4 = createEmptyRule({
      id: 'r4',
      name: 'Before Declarative',
      requestModify: {
        script: { enabled: true, code: 'return req;', priority: 10, runStage: 'before-declarative' },
      },
    });

    const afterItems = collectOrderedScripts([r1, r2, r3, r4], 'request', 'after-declarative');
    expect(afterItems.map((i) => i.rule.id)).toEqual(['r2', 'r1', 'r3']);

    const beforeItems = collectOrderedScripts([r1, r2, r3, r4], 'request', 'before-declarative');
    expect(beforeItems.map((i) => i.rule.id)).toEqual(['r4']);
  });
});
