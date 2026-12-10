import { describe, expect, it } from 'vitest';
import {
  buildScriptRequestContext,
  buildScriptResponseContext,
  executeScriptInProcess,
} from '@/core/script/executor';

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
});
