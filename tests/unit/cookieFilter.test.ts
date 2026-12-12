import { describe, expect, it } from 'vitest';
import {
  buildFilterFromCookie,
  domainMatchesFilter,
  isValidFilterRegex,
  MAX_FILTER_VALUE_LENGTH,
  matchesCookieFilter,
  truncateFilterValue,
  type CookieFilter,
} from '@/core/cookies/protection';

function makeFilter(match: CookieFilter['match']): Pick<CookieFilter, 'match'> {
  return { match };
}

describe('domainMatchesFilter', () => {
  it('matches exact domains and subdomains on a label boundary', () => {
    expect(domainMatchesFilter('example.com', 'example.com')).toBe(true);
    expect(domainMatchesFilter('a.example.com', 'example.com')).toBe(true);
    expect(domainMatchesFilter('www.example.com', 'example.com')).toBe(true);
    expect(domainMatchesFilter('.example.com', 'example.com')).toBe(true);
  });

  it('ignores case and leading dots on both sides', () => {
    expect(domainMatchesFilter('A.Example.COM', '.EXAMPLE.com')).toBe(true);
    expect(domainMatchesFilter('.a.example.com', 'example.com')).toBe(true);
  });

  it('does not match unrelated suffixes or parent domains', () => {
    expect(domainMatchesFilter('badexample.com', 'example.com')).toBe(false);
    expect(domainMatchesFilter('example.com.evil.test', 'example.com')).toBe(
      false,
    );
    expect(domainMatchesFilter('example.com', 'www.example.com')).toBe(false);
  });

  it('does not match when the filter domain is empty', () => {
    expect(domainMatchesFilter('example.com', '   ')).toBe(false);
    expect(domainMatchesFilter('example.com', '.')).toBe(false);
  });
});

describe('matchesCookieFilter', () => {
  const cookie = {
    name: 'Tracking_Id',
    value: 'abc-123',
    domain: 'a.example.com',
  };

  it('requires every configured condition to match (AND)', () => {
    expect(
      matchesCookieFilter(
        cookie,
        makeFilter({ domain: 'example.com', nameExact: 'Tracking_Id' }),
      ),
    ).toBe(true);
    expect(
      matchesCookieFilter(
        cookie,
        makeFilter({ domain: 'example.com', nameExact: 'other' }),
      ),
    ).toBe(false);
    expect(
      matchesCookieFilter(
        cookie,
        makeFilter({
          domain: 'example.com',
          nameContains: 'track',
          valueContains: '123',
        }),
      ),
    ).toBe(true);
  });

  it('treats nameExact as case-sensitive and contains as case-insensitive', () => {
    expect(
      matchesCookieFilter(cookie, makeFilter({ nameExact: 'tracking_id' })),
    ).toBe(false);
    expect(
      matchesCookieFilter(cookie, makeFilter({ nameContains: 'TRACK' })),
    ).toBe(true);
    expect(
      matchesCookieFilter(cookie, makeFilter({ valueContains: 'ABC' })),
    ).toBe(true);
  });

  it('supports value regular expressions', () => {
    expect(
      matchesCookieFilter(cookie, makeFilter({ valueRegex: '^abc-\\d+$' })),
    ).toBe(true);
    expect(
      matchesCookieFilter(cookie, makeFilter({ valueRegex: '^nope$' })),
    ).toBe(false);
  });

  it('treats an invalid regular expression as no match', () => {
    expect(isValidFilterRegex('([a-z')).toBe(false);
    expect(
      matchesCookieFilter(cookie, makeFilter({ valueRegex: '([a-z' })),
    ).toBe(false);
  });

  it('does not match a filter with no conditions', () => {
    expect(matchesCookieFilter(cookie, makeFilter({}))).toBe(false);
    expect(
      matchesCookieFilter(cookie, makeFilter({ domain: '  ', nameExact: '' })),
    ).toBe(false);
  });

  it('trims condition values before matching', () => {
    expect(
      matchesCookieFilter(
        cookie,
        makeFilter({ domain: '  example.com  ', nameExact: ' Tracking_Id ' }),
      ),
    ).toBe(true);
  });
});

describe('buildFilterFromCookie', () => {
  const cookie = {
    name: 'utm_source',
    value: 'x'.repeat(MAX_FILTER_VALUE_LENGTH + 20),
    domain: '.example.com',
  };

  it('builds a domain-only filter with a normalized domain', () => {
    const filter = buildFilterFromCookie(cookie, 'domain', { id: 'f1', now: 10 });
    expect(filter).toEqual({
      id: 'f1',
      enabled: true,
      name: 'example.com',
      match: { domain: 'example.com' },
      createdAt: 10,
      hitCount: 0,
    });
  });

  it('builds a domain + exact-name filter', () => {
    const filter = buildFilterFromCookie(cookie, 'domain-name', { id: 'f2' });
    expect(filter.match).toEqual({
      domain: 'example.com',
      nameExact: 'utm_source',
    });
  });

  it('truncates long values to the limit for value-based filters', () => {
    const filter = buildFilterFromCookie(cookie, 'domain-value', { id: 'f3' });
    expect(filter.match.domain).toBe('example.com');
    expect(filter.match.nameExact).toBe('utm_source');
    expect(filter.match.valueContains).toHaveLength(MAX_FILTER_VALUE_LENGTH);
    expect(truncateFilterValue('short')).toBe('short');
  });
});
