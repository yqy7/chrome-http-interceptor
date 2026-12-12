import { describe, expect, it } from 'vitest';
import {
  type CookieRequestContext,
  cookieDomainMatches,
  cookiePathMatches,
  detectCookieRuleModifications,
  diagnoseCookieIneligibility,
  parseCookieHeader,
  reconcileRequestCookies,
} from '@/core/cookies/reconcile';
import type { DisplayCookie } from '@/core/cookies';
import type { InterceptRule } from '@/types/rule';
import { createEmptyRule } from '@/types/rule';

const NOW = 1_800_000_000_000; // 2027-01-15T08:00:00Z

function makeCookie(overrides: Partial<DisplayCookie> = {}): DisplayCookie {
  return {
    name: 'sid',
    value: 'v1',
    domain: 'example.com',
    path: '/',
    expirationDate: NOW / 1000 + 3600,
    session: false,
    httpOnly: false,
    secure: false,
    sameSite: 'lax',
    hostOnly: false,
    storeId: '0',
    partitionKey: null,
    ...overrides,
  };
}

const context: CookieRequestContext = {
  url: 'https://app.example.com/api/data',
  siteUrl: 'https://app.example.com/page',
  now: NOW,
};

describe('parseCookieHeader', () => {
  it('parses a plain header with extra whitespace', () => {
    expect(parseCookieHeader('  a=1 ;   b = 2;c=3  ')).toEqual([
      { name: 'a', value: '1' },
      { name: 'b', value: '2' },
      { name: 'c', value: '3' },
    ]);
  });

  it('unquotes wrapped values and keeps semicolons inside quotes', () => {
    expect(parseCookieHeader('a="1 2"; b="x;y"; c="a\\"b"')).toEqual([
      { name: 'a', value: '1 2' },
      { name: 'b', value: 'x;y' },
      { name: 'c', value: 'a"b' },
    ]);
  });

  it('keeps empty values', () => {
    expect(parseCookieHeader('empty=; foo=bar')).toEqual([
      { name: 'empty', value: '' },
      { name: 'foo', value: 'bar' },
    ]);
  });

  it('lets later duplicates override the value but keeps the first position', () => {
    expect(parseCookieHeader('a=1; b=2; a=3; c=4')).toEqual([
      { name: 'a', value: '3' },
      { name: 'b', value: '2' },
      { name: 'c', value: '4' },
    ]);
  });

  it('skips invalid fragments without an equals sign or with a bad name', () => {
    expect(parseCookieHeader('=1; broken; good=2; bad name=3; a;b=4')).toEqual([
      { name: 'good', value: '2' },
      { name: 'b', value: '4' },
    ]);
  });

  it('returns an empty array for empty or whitespace-only input', () => {
    expect(parseCookieHeader('')).toEqual([]);
    expect(parseCookieHeader('   ')).toEqual([]);
  });
});

describe('cookiePathMatches / cookieDomainMatches', () => {
  it('matches paths per RFC 6265 boundaries', () => {
    expect(cookiePathMatches('/', '/anything')).toBe(true);
    expect(cookiePathMatches('/api', '/api')).toBe(true);
    expect(cookiePathMatches('/api', '/api/v1')).toBe(true);
    expect(cookiePathMatches('/api', '/apiv1')).toBe(false);
    expect(cookiePathMatches('/api/', '/api/v1')).toBe(true);
    expect(cookiePathMatches('/other', '/api')).toBe(false);
  });

  it('matches host-only and domain cookies', () => {
    expect(
      cookieDomainMatches({ domain: 'example.com', hostOnly: true }, 'example.com'),
    ).toBe(true);
    expect(
      cookieDomainMatches({ domain: 'example.com', hostOnly: true }, 'app.example.com'),
    ).toBe(false);
    expect(
      cookieDomainMatches({ domain: '.example.com', hostOnly: false }, 'app.example.com'),
    ).toBe(true);
    expect(
      cookieDomainMatches({ domain: 'example.com', hostOnly: false }, 'notexample.com'),
    ).toBe(false);
  });
});

describe('diagnoseCookieIneligibility', () => {
  it('returns no reasons for an eligible cookie', () => {
    expect(diagnoseCookieIneligibility(makeCookie(), context)).toEqual([]);
  });

  it('reports Secure-only cookies on an insecure request', () => {
    expect(
      diagnoseCookieIneligibility(makeCookie({ secure: true }), {
        ...context,
        url: 'http://app.example.com/api',
        siteUrl: 'http://app.example.com/page',
      }),
    ).toContain('secure-only');
  });

  it('reports expired, path and domain mismatches', () => {
    expect(
      diagnoseCookieIneligibility(
        makeCookie({ expirationDate: NOW / 1000 - 1 }),
        context,
      ),
    ).toContain('expired');
    expect(
      diagnoseCookieIneligibility(makeCookie({ path: '/other' }), context),
    ).toContain('path-mismatch');
    expect(
      diagnoseCookieIneligibility(
        makeCookie({ domain: 'other.test', hostOnly: false }),
        context,
      ),
    ).toContain('domain-mismatch');
  });

  it('reports SameSite=Strict on cross-site requests', () => {
    expect(
      diagnoseCookieIneligibility(makeCookie({ sameSite: 'strict' }), {
        ...context,
        url: 'https://third.test/api',
      }),
    ).toContain('same-site');
  });

  it('allows Lax only for top-level navigations', () => {
    const crossSite = {
      ...context,
      url: 'https://third.test/api',
    };
    expect(
      diagnoseCookieIneligibility(makeCookie({ sameSite: 'lax' }), crossSite),
    ).toContain('same-site');
    expect(
      diagnoseCookieIneligibility(makeCookie({ sameSite: 'lax' }), {
        ...crossSite,
        isTopLevelNavigation: true,
      }),
    ).not.toContain('same-site');
  });

  it('reports a partitioned cookie whose top-level site differs', () => {
    expect(
      diagnoseCookieIneligibility(
        makeCookie({
          partitionKey: { topLevelSite: 'https://other.test' },
        }),
        context,
      ),
    ).toContain('partitioned');
    expect(
      diagnoseCookieIneligibility(
        makeCookie({
          partitionKey: { topLevelSite: 'https://app.example.com' },
        }),
        context,
      ),
    ).not.toContain('partitioned');
  });
});

describe('reconcileRequestCookies', () => {
  it('marks identical name/value pairs as match', () => {
    expect(
      reconcileRequestCookies(
        [{ name: 'sid', value: 'v1' }],
        [makeCookie()],
        context,
      ),
    ).toEqual([
      expect.objectContaining({
        name: 'sid',
        sentValue: 'v1',
        storedValue: 'v1',
        status: 'match',
        reasons: [],
      }),
    ]);
  });

  it('marks a changed stored value as stale', () => {
    const [entry] = reconcileRequestCookies(
      [{ name: 'sid', value: 'old' }],
      [makeCookie({ value: 'new' })],
      context,
    );
    expect(entry!.status).toBe('stale');
    expect(entry!.sentValue).toBe('old');
    expect(entry!.storedValue).toBe('new');
  });

  it('marks stored-but-not-sent cookies as missing with reasons', () => {
    const entries = reconcileRequestCookies(
      [],
      [makeCookie({ name: 'secure_one', secure: true })],
      { ...context, url: 'http://app.example.com/api', siteUrl: 'http://app.example.com' },
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]!.status).toBe('missing');
    expect(entries[0]!.reasons).toContain('secure-only');
  });

  it('falls back to not-sent when no eligibility rule explains the omission', () => {
    const [entry] = reconcileRequestCookies([], [makeCookie()], context);
    expect(entry!.status).toBe('missing');
    expect(entry!.reasons).toEqual(['not-sent']);
  });

  it('marks sent-but-not-stored cookies as extra', () => {
    const [entry] = reconcileRequestCookies(
      [{ name: 'gone', value: 'v' }],
      [],
      context,
    );
    expect(entry!.status).toBe('extra');
    expect(entry!.storedValue).toBeNull();
    expect(entry!.stored).toBeNull();
  });

  it('handles same-name cookies from different partitions', () => {
    const entries = reconcileRequestCookies(
      [{ name: 'sid', value: 'v1' }],
      [
        makeCookie({
          value: 'v1',
          partitionKey: { topLevelSite: 'https://other.test' },
        }),
        makeCookie({
          value: 'v1',
          partitionKey: { topLevelSite: 'https://app.example.com' },
        }),
      ],
      context,
    );

    expect(entries).toHaveLength(2);
    const match = entries.find((entry) => entry.status === 'match');
    expect(match?.stored?.partitionKey?.topLevelSite).toBe(
      'https://app.example.com',
    );

    const missing = entries.find((entry) => entry.status === 'missing');
    expect(missing?.stored?.partitionKey?.topLevelSite).toBe(
      'https://other.test',
    );
    expect(missing?.reasons).toContain('partitioned');
  });

  it('lists sent cookies first, then stored cookies that were not sent', () => {
    const entries = reconcileRequestCookies(
      [{ name: 'a', value: '1' }],
      [makeCookie({ name: 'a', value: '1' }), makeCookie({ name: 'b', value: '2' })],
      context,
    );
    expect(entries.map((entry) => entry.name)).toEqual(['a', 'b']);
    expect(entries.map((entry) => entry.status)).toEqual(['match', 'missing']);
  });
});

function makeRule(
  id: string,
  overrides: Partial<InterceptRule> = {},
): InterceptRule {
  return createEmptyRule({
    id,
    name: `Rule ${id}`,
    match: {
      matchType: 'wildcard',
      pattern: 'https://api.example.com/*',
      methods: [],
      resourceTypes: [],
    },
    ...overrides,
  });
}

function cookieHeaderRule(
  id: string,
  op: 'set' | 'append' | 'remove',
): InterceptRule {
  const rule = makeRule(id);
  rule.requestModify = {
    ...rule.requestModify,
    headers: [{ op, name: 'Cookie', value: op === 'remove' ? undefined : 'a=1' }],
  };
  return rule;
}

describe('detectCookieRuleModifications', () => {
  const request = {
    url: 'https://api.example.com/v1/user',
    method: 'GET',
  };

  it('detects set, append and remove cookie-header operations', () => {
    const result = detectCookieRuleModifications(request, [
      cookieHeaderRule('r1', 'set'),
      cookieHeaderRule('r2', 'append'),
      cookieHeaderRule('r3', 'remove'),
    ]);
    expect(result).toEqual([
      { ruleId: 'r1', ruleName: 'Rule r1', action: 'set' },
      { ruleId: 'r2', ruleName: 'Rule r2', action: 'append' },
      { ruleId: 'r3', ruleName: 'Rule r3', action: 'remove' },
    ]);
  });

  it('ignores non-cookie headers, unmatched URLs and disabled rules', () => {
    const nonCookie = makeRule('non-cookie');
    nonCookie.requestModify = {
      ...nonCookie.requestModify,
      headers: [{ op: 'set', name: 'Authorization', value: 'x' }],
    };

    const unmatched = cookieHeaderRule('unmatched', 'set');
    unmatched.match = {
      matchType: 'exact',
      pattern: 'https://other.test/*',
      methods: [],
      resourceTypes: [],
    };

    const disabled = cookieHeaderRule('disabled', 'set');
    disabled.enabled = false;

    expect(
      detectCookieRuleModifications(request, [nonCookie, unmatched, disabled]),
    ).toEqual([]);
  });

  it('deduplicates repeated actions within a rule', () => {
    const rule = makeRule('dup');
    rule.requestModify = {
      ...rule.requestModify,
      headers: [
        { op: 'set', name: 'cookie', value: 'a=1' },
        { op: 'set', name: 'COOKIE', value: 'b=2' },
      ],
    };
    expect(detectCookieRuleModifications(request, [rule])).toEqual([
      { ruleId: 'dup', ruleName: 'Rule dup', action: 'set' },
    ]);
  });
});
