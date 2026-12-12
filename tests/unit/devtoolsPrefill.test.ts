import { describe, expect, it } from 'vitest';
import {
  type CapturedNetworkRequest,
  mapHarResourceType,
  parseQueryParamsFromUrl,
} from '@/core/devtools/types';
import { buildRuleDraftFromNetworkEntry } from '@/core/devtools/prefill';

function makeSampleRequest(
  overrides: Partial<CapturedNetworkRequest> = {},
): CapturedNetworkRequest {
  return {
    id: 'req_1',
    startedAt: 1700000000000,
    url: 'https://api.example.com/v1/users/42?include=profile&debug=1',
    method: 'POST',
    status: 200,
    statusText: 'OK',
    resourceType: 'xmlhttprequest',
    mimeType: 'application/json',
    size: 256,
    durationMs: 42,
    queryParams: [
      { key: 'include', value: 'profile' },
      { key: 'debug', value: '1' },
    ],
    requestHeaders: [
      { name: 'Authorization', value: 'Bearer token-123' },
      { name: 'Content-Type', value: 'application/json' },
    ],
    responseHeaders: [
      { name: 'Content-Type', value: 'application/json' },
      { name: 'X-Trace-Id', value: 'trace-abc' },
    ],
    requestBody: '{"name":"Alice"}',
    responseBody: '{"ok":true,"id":42}',
    responseBodyLoaded: true,
    ...overrides,
  };
}

describe('devtools types helpers', () => {
  it('maps HAR resource types to InterceptResourceType', () => {
    expect(mapHarResourceType('xhr')).toBe('xmlhttprequest');
    expect(mapHarResourceType('fetch')).toBe('xmlhttprequest');
    expect(mapHarResourceType('document')).toBe('main_frame');
    expect(mapHarResourceType('subdocument')).toBe('sub_frame');
    expect(mapHarResourceType('stylesheet')).toBe('stylesheet');
    expect(mapHarResourceType('script')).toBe('script');
    expect(mapHarResourceType('image')).toBe('image');
    expect(mapHarResourceType('font')).toBe('font');
    expect(mapHarResourceType('media')).toBe('media');
    expect(mapHarResourceType('websocket')).toBe('websocket');
    expect(mapHarResourceType('unknown-kind')).toBe('other');
  });

  it('parses query parameters from URL without throwing on invalid URLs', () => {
    expect(parseQueryParamsFromUrl('https://example.com/path?a=1&b=hello%20world')).toEqual([
      { key: 'a', value: '1' },
      { key: 'b', value: 'hello world' },
    ]);
    expect(parseQueryParamsFromUrl('not-a-valid-url')).toEqual([]);
  });
});

describe('buildRuleDraftFromNetworkEntry', () => {
  it('builds a clean base draft for create-rule', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, { type: 'create-rule' });

    expect(result.initialTab).toBe('request');
    expect(result.rule.enabled).toBe(true);
    expect(result.rule.match.pattern).toBe('https://api.example.com/v1/users/42*');
    expect(result.rule.match.matchType).toBe('wildcard');
    expect(result.rule.match.methods).toEqual(['POST']);
    expect(result.rule.match.resourceTypes).toEqual(['xmlhttprequest']);
    expect(result.rule.requestModify).toMatchObject({
      headers: [],
      queryParams: [],
      redirect: { mode: 'none' },
      body: { mode: 'none' },
    });
    expect(result.rule.responseModify).toMatchObject({
      shortCircuitMock: false,
      headers: [],
      body: { mode: 'none' },
    });
  });

  it('prefills edit-request-header', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, {
      type: 'edit-request-header',
      name: 'Authorization',
      value: 'Bearer token-123',
    });

    expect(result.initialTab).toBe('request');
    expect(result.rule.requestModify?.headers).toEqual([
      { op: 'set', name: 'Authorization', value: 'Bearer token-123' },
    ]);
  });

  it('prefills remove-request-header', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, {
      type: 'remove-request-header',
      name: 'Authorization',
    });

    expect(result.initialTab).toBe('request');
    expect(result.rule.requestModify?.headers).toEqual([
      { op: 'remove', name: 'Authorization' },
    ]);
  });

  it('prefills edit-response-header', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, {
      type: 'edit-response-header',
      name: 'X-Trace-Id',
      value: 'trace-abc',
    });

    expect(result.initialTab).toBe('response');
    expect(result.rule.responseModify?.headers).toEqual([
      { op: 'set', name: 'X-Trace-Id', value: 'trace-abc' },
    ]);
  });

  it('prefills remove-response-header', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, {
      type: 'remove-response-header',
      name: 'X-Trace-Id',
    });

    expect(result.initialTab).toBe('response');
    expect(result.rule.responseModify?.headers).toEqual([
      { op: 'remove', name: 'X-Trace-Id' },
    ]);
  });

  it('prefills edit-query-param', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, {
      type: 'edit-query-param',
      key: 'debug',
      value: '1',
    });

    expect(result.initialTab).toBe('request');
    expect(result.rule.requestModify?.queryParams).toEqual([
      { op: 'set', key: 'debug', value: '1' },
    ]);
  });

  it('prefills remove-query-param', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, {
      type: 'remove-query-param',
      key: 'debug',
    });

    expect(result.initialTab).toBe('request');
    expect(result.rule.requestModify?.queryParams).toEqual([{ op: 'remove', key: 'debug' }]);
  });

  it('prefills redirect-url', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, { type: 'redirect-url' });

    expect(result.initialTab).toBe('request');
    expect(result.rule.requestModify?.redirect).toEqual({
      mode: 'transform',
      transform: {
        scheme: 'https',
        host: 'api.example.com',
        port: '',
        path: '/v1/users/42',
      },
    });
  });

  it('prefills edit-request-body', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, { type: 'edit-request-body' });

    expect(result.initialTab).toBe('request');
    expect(result.rule.requestModify?.body).toEqual({
      mode: 'replace',
      content: '{"name":"Alice"}',
    });
  });

  it('prefills edit-response-body', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, { type: 'edit-response-body' });

    expect(result.initialTab).toBe('response');
    expect(result.rule.responseModify?.body).toEqual({
      mode: 'replace',
      content: '{"ok":true,"id":42}',
    });
  });

  it('prefills mock-response with captured status and body', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, { type: 'mock-response' });

    expect(result.initialTab).toBe('response');
    expect(result.rule.responseModify).toMatchObject({
      shortCircuitMock: true,
      statusCode: 200,
      statusText: 'OK',
      body: {
        mode: 'replace',
        content: '{"ok":true,"id":42}',
      },
    });
  });

  it('prefills edit-status-code', () => {
    const req = makeSampleRequest({ status: 404, statusText: 'Not Found' });
    const result = buildRuleDraftFromNetworkEntry(req, { type: 'edit-status-code' });

    expect(result.initialTab).toBe('response');
    expect(result.rule.responseModify).toMatchObject({
      statusCode: 404,
      statusText: 'Not Found',
    });
  });

  it('prefills block-url with blockRequest enabled and the request tab', () => {
    const req = makeSampleRequest();
    const result = buildRuleDraftFromNetworkEntry(req, { type: 'block-url' });

    expect(result.initialTab).toBe('request');
    expect(result.rule.name).toBe('[BLOCK] /v1/users/42');
    expect(result.rule.enabled).toBe(true);
    expect(result.rule.requestModify?.blockRequest).toBe(true);
    expect(result.rule.match).toMatchObject({
      matchType: 'wildcard',
      pattern: 'https://api.example.com/v1/users/42*',
      methods: ['POST'],
      resourceTypes: ['xmlhttprequest'],
    });
  });
});
