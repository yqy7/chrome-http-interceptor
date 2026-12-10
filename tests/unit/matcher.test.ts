import { describe, expect, it } from 'vitest';
import {
  findMatchingRules,
  matchesRule,
  matchesUrl,
  testRuleMatch,
  validateMatchCondition,
} from '@/core/matcher';
import { createEmptyRule } from '@/types/rule';

describe('URL & Method Matcher', () => {
  it('matches exact URLs only', () => {
    const cond = { matchType: 'exact' as const, pattern: 'https://api.example.com/v1/user' };
    expect(matchesUrl('https://api.example.com/v1/user', cond)).toBe(true);
    expect(matchesUrl('https://api.example.com/v1/user?a=1', cond)).toBe(false);
  });

  it('matches contains patterns', () => {
    const cond = { matchType: 'contains' as const, pattern: '/v1/orders' };
    expect(matchesUrl('https://shop.test/api/v1/orders?page=2', cond)).toBe(true);
    expect(matchesUrl('https://shop.test/api/v2/orders', cond)).toBe(false);
  });

  it('matches wildcard patterns with special regex chars escaped', () => {
    const cond = {
      matchType: 'wildcard' as const,
      pattern: 'https://api.example.com/v1/items?id=*',
    };
    expect(matchesUrl('https://api.example.com/v1/items?id=123', cond)).toBe(true);
    expect(matchesUrl('https://api.example.com/v1/itemsXid=123', cond)).toBe(false);
  });

  it('matches regex patterns and rejects invalid regex safely', () => {
    const valid = {
      matchType: 'regex' as const,
      pattern: '^https://api\\.example\\.com/users/\\d+$',
    };
    expect(validateMatchCondition(valid).valid).toBe(true);
    expect(matchesUrl('https://api.example.com/users/42', valid)).toBe(true);
    expect(matchesUrl('https://api.example.com/users/abc', valid)).toBe(false);

    const invalid = { matchType: 'regex' as const, pattern: '[unclosed(' };
    expect(validateMatchCondition(invalid).valid).toBe(false);
    expect(matchesUrl('https://api.example.com', invalid)).toBe(false);
    expect(testRuleMatch('https://api.example.com', 'GET', invalid).error).toBeDefined();
  });

  it('filters by HTTP method and enabled flag', () => {
    const rule = createEmptyRule({
      enabled: true,
      match: {
        matchType: 'contains',
        pattern: '/users',
        methods: ['POST', 'PUT'],
      },
    });
    expect(matchesRule('https://a.com/users', 'post', rule)).toBe(true);
    expect(matchesRule('https://a.com/users', 'GET', rule)).toBe(false);

    const disabled = { ...rule, enabled: false };
    expect(findMatchingRules('https://a.com/users', 'POST', [disabled])).toHaveLength(0);
  });

  it('filters by resourceTypes (empty = all)', () => {
    const allTypesRule = createEmptyRule({
      match: {
        matchType: 'contains',
        pattern: '/asset',
        resourceTypes: [],
      },
    });
    expect(matchesRule('https://a.com/asset', 'GET', allTypesRule, 'image')).toBe(true);
    expect(matchesRule('https://a.com/asset', 'GET', allTypesRule, 'xmlhttprequest')).toBe(true);

    const imageOnlyRule = createEmptyRule({
      match: {
        matchType: 'contains',
        pattern: '/asset',
        resourceTypes: ['image', 'stylesheet'],
      },
    });
    expect(matchesRule('https://a.com/asset', 'GET', imageOnlyRule, 'image')).toBe(true);
    expect(matchesRule('https://a.com/asset', 'GET', imageOnlyRule, 'xmlhttprequest')).toBe(false);
    expect(
      testRuleMatch('https://a.com/asset', 'GET', imageOnlyRule.match, 'xmlhttprequest').matched,
    ).toBe(false);
    expect(
      testRuleMatch('https://a.com/asset', 'GET', imageOnlyRule.match, 'image').matched,
    ).toBe(true);
  });
});
