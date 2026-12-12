import { describe, expect, it } from 'vitest';
import { compileRulesToDnr } from '@/core/dnr';
import {
  ALL_RESOURCE_TYPES,
  createDefaultConfig,
  createEmptyRule,
} from '@/types/rule';

describe('DNR Rule Compiler', () => {
  it('returns empty array when globalEnabled is false', () => {
    const config = createDefaultConfig();
    config.globalEnabled = false;
    config.rules.push(
      createEmptyRule({
        requestModify: {
          headers: [{ op: 'set', name: 'X-Test', value: '1' }],
        },
      }),
    );
    expect(compileRulesToDnr(config)).toEqual([]);
  });

  it('splits header and query modifications into two distinct DNR rules', () => {
    const config = createDefaultConfig();
    config.rules.push(
      createEmptyRule({
        match: {
          matchType: 'wildcard',
          pattern: 'https://api.example.com/*',
          methods: ['GET', 'POST'],
        },
        requestModify: {
          headers: [{ op: 'set', name: 'Authorization', value: 'Bearer token' }],
          queryParams: [
            { op: 'set', key: 'debug', value: '1' },
            { op: 'remove', key: 'utm_source' },
          ],
        },
        responseModify: {
          headers: [{ op: 'set', name: 'Access-Control-Allow-Origin', value: '*' }],
        },
      }),
    );

    const dnrRules = compileRulesToDnr(config);
    expect(dnrRules).toHaveLength(2);
    const [headerRule, queryRule] = dnrRules;
    expect(headerRule).toBeDefined();
    expect(queryRule).toBeDefined();
    expect(headerRule!.id).toBe(1);
    expect(headerRule!.action.type).toBe('modifyHeaders');
    expect(headerRule!.action.requestHeaders).toHaveLength(1);
    expect(headerRule!.action.responseHeaders).toHaveLength(1);
    expect(headerRule!.condition.requestMethods).toEqual(['get', 'post']);

    expect(queryRule!.id).toBe(2);
    expect(queryRule!.action.type).toBe('redirect');
    expect(queryRule!.action.redirect?.transform?.queryTransform).toEqual({
      addOrReplaceParams: [{ key: 'debug', value: '1' }],
      removeParams: ['utm_source'],
    });
  });

  it('skips disabled rules and shortCircuitMock rules, and preserves descending priority', () => {
    const config = createDefaultConfig();
    const r1 = createEmptyRule({
      name: 'First',
      match: { matchType: 'exact', pattern: 'https://a.com/1' },
      requestModify: { headers: [{ op: 'set', name: 'X-1', value: '1' }] },
    });
    const r2Disabled = createEmptyRule({
      name: 'Disabled',
      enabled: false,
      requestModify: { headers: [{ op: 'set', name: 'X-2', value: '2' }] },
    });
    const r3Mock = createEmptyRule({
      name: 'Mocked',
      requestModify: { headers: [{ op: 'set', name: 'X-3', value: '3' }] },
      responseModify: { shortCircuitMock: true, statusCode: 200 },
    });
    const r4Regex = createEmptyRule({
      name: 'Regex',
      match: { matchType: 'regex', pattern: '^https://b\\.com/.*' },
      requestModify: { headers: [{ op: 'remove', name: 'Cookie' }] },
    });

    config.rules = [r1, r2Disabled, r3Mock, r4Regex];
    const dnrRules = compileRulesToDnr(config);

    expect(dnrRules).toHaveLength(2);
    const [firstDnr, regexDnr] = dnrRules;
    expect(firstDnr!.condition.urlFilter).toBe('|https://a.com/1|');
    expect(firstDnr!.priority).toBe(10000);
    expect(firstDnr!.condition.resourceTypes).toEqual(ALL_RESOURCE_TYPES);
    expect(firstDnr!.condition.resourceTypes).toContain('main_frame');
    expect(regexDnr!.condition.regexFilter).toBe('^https://b\\.com/.*');
    expect(regexDnr!.priority).toBe(9997);
  });

  it('outputs exact selected resourceTypes when non-empty', () => {
    const config = createDefaultConfig();
    config.rules.push(
      createEmptyRule({
        match: {
          matchType: 'wildcard',
          pattern: 'https://cdn.example.com/*',
          resourceTypes: ['image', 'script'],
        },
        requestModify: {
          headers: [{ op: 'set', name: 'X-CDN', value: '1' }],
        },
      }),
    );

    const dnrRules = compileRulesToDnr(config);
    expect(dnrRules).toHaveLength(1);
    expect(dnrRules[0]!.condition.resourceTypes).toEqual(['image', 'script']);
  });

  it('compiles url, transform (merged with queryParams), regex-substitution, and coexists with modifyHeaders', () => {
    const config = createDefaultConfig();

    const urlRedirectRule = createEmptyRule({
      match: { matchType: 'exact', pattern: 'https://a.com/old' },
      requestModify: {
        redirect: { mode: 'url', url: 'https://b.com/new' },
        queryParams: [{ op: 'set', key: 'ignored', value: '1' }],
        headers: [{ op: 'set', name: 'X-Via', value: 'redirect' }],
      },
    });

    const transformRule = createEmptyRule({
      match: { matchType: 'wildcard', pattern: 'https://api.test.com/*' },
      requestModify: {
        redirect: {
          mode: 'transform',
          transform: { scheme: 'http', host: 'localhost', port: '4000' },
        },
        queryParams: [{ op: 'set', key: 'debug', value: '1' }],
      },
    });

    const regexSubRule = createEmptyRule({
      match: { matchType: 'regex', pattern: '^https://old\\.com/(.*)$' },
      requestModify: {
        redirect: {
          mode: 'regex-substitution',
          regexSubstitution: 'https://new.com/\\1',
        },
      },
    });

    config.rules = [urlRedirectRule, transformRule, regexSubRule];
    const dnrRules = compileRulesToDnr(config);

    // urlRedirectRule -> 1 modifyHeaders + 1 redirect (queryParams not emitted separately)
    // transformRule -> 1 merged redirect (transform + queryTransform)
    // regexSubRule -> 1 redirect (regexSubstitution)
    expect(dnrRules).toHaveLength(4);
    expect(dnrRules[0]!.action.type).toBe('modifyHeaders');
    expect(dnrRules[1]!.action).toEqual({
      type: 'redirect',
      redirect: { url: 'https://b.com/new' },
    });
    expect(dnrRules[2]!.action).toEqual({
      type: 'redirect',
      redirect: {
        transform: {
          scheme: 'http',
          host: 'localhost',
          port: '4000',
          queryTransform: {
            addOrReplaceParams: [{ key: 'debug', value: '1' }],
          },
        },
      },
    });
    expect(dnrRules[3]!.action).toEqual({
      type: 'redirect',
      redirect: { regexSubstitution: 'https://new.com/\\1' },
    });
    expect(dnrRules[3]!.condition.regexFilter).toBe('^https://old\\.com/(.*)$');
  });

  it('compiles blockRequest into a single native block rule and skips other actions', () => {
    const config = createDefaultConfig();
    const headerRule = createEmptyRule({
      name: 'Header Rule',
      match: { matchType: 'contains', pattern: 'https://api.example.com/keep' },
      requestModify: { headers: [{ op: 'set', name: 'X-Keep', value: '1' }] },
    });
    const blockRule = createEmptyRule({
      id: 'block-1',
      name: 'Block Tracking',
      match: {
        matchType: 'wildcard',
        pattern: 'https://api.example.com/track/*',
        methods: ['POST'],
        resourceTypes: ['xmlhttprequest', 'ping'],
      },
      requestModify: {
        blockRequest: true,
        headers: [{ op: 'set', name: 'X-Ignored', value: '1' }],
        queryParams: [{ op: 'set', key: 'debug', value: '1' }],
        redirect: { mode: 'url', url: 'https://ignored.example.com' },
        script: { enabled: true, code: 'return req;' },
      },
      responseModify: {
        shortCircuitMock: true,
        statusCode: 200,
        headers: [{ op: 'set', name: 'X-Resp', value: '1' }],
      },
    });

    config.rules = [headerRule, blockRule];
    const dnrRules = compileRulesToDnr(config);

    // Header rule compiles normally; the block rule contributes exactly one rule.
    expect(dnrRules).toHaveLength(2);
    expect(dnrRules[0]!.action.type).toBe('modifyHeaders');

    const blockDnr = dnrRules[1]!;
    expect(blockDnr.action).toEqual({ type: 'block' });
    expect(blockDnr.condition).toEqual({
      urlFilter: 'https://api.example.com/track/*',
      requestMethods: ['post'],
      resourceTypes: ['xmlhttprequest', 'ping'],
    });
    expect(dnrRules.some((r) => r.action.type === 'redirect')).toBe(false);

    // A disabled block rule generates nothing.
    const disabledConfig = createDefaultConfig();
    disabledConfig.rules = [{ ...blockRule, enabled: false }];
    expect(compileRulesToDnr(disabledConfig)).toEqual([]);
  });
});
