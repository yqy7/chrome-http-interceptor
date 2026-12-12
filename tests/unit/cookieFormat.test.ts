import { describe, expect, it } from 'vitest';
import type { DisplayCookie } from '@/core/cookies';
import {
  formatCookieHeader,
  formatCookiesAsCurl,
  formatCookiesAsJson,
  formatExpiry,
  truncateCookieValue,
} from '@/core/cookies/format';

function makeCookie(overrides: Partial<DisplayCookie> = {}): DisplayCookie {
  return {
    name: 'sid',
    value: 'abc123',
    domain: '.example.com',
    path: '/',
    expirationDate: null,
    session: true,
    httpOnly: false,
    secure: false,
    sameSite: 'lax',
    hostOnly: false,
    storeId: '0',
    partitionKey: null,
    ...overrides,
  };
}

describe('formatCookieHeader', () => {
  it('serializes cookies into a Cookie: request header value', () => {
    expect(
      formatCookieHeader([
        makeCookie({ name: 'a', value: '1' }),
        makeCookie({ name: 'b', value: '2' }),
      ]),
    ).toBe('a=1; b=2');
  });

  it('keeps empty values and returns an empty string for no cookies', () => {
    expect(formatCookieHeader([makeCookie({ name: 'empty', value: '' })])).toBe(
      'empty=',
    );
    expect(formatCookieHeader([])).toBe('');
  });
});

describe('formatCookiesAsJson', () => {
  it('exports the display fields as pretty JSON', () => {
    const json = formatCookiesAsJson([
      makeCookie({
        name: 'token',
        value: 'xyz',
        expirationDate: 1893456000,
        session: false,
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
      }),
    ]);
    const parsed = JSON.parse(json) as Array<Record<string, unknown>>;
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      name: 'token',
      value: 'xyz',
      domain: '.example.com',
      path: '/',
      expirationDate: 1893456000,
      session: false,
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      hostOnly: false,
    });
    expect(json).toContain('\n  ');
  });
});

describe('formatCookiesAsCurl', () => {
  it('builds a curl command with a quoted -b cookie header', () => {
    expect(
      formatCookiesAsCurl(
        [
          makeCookie({ name: 'a', value: '1' }),
          makeCookie({ name: 'b', value: '2' }),
        ],
        'https://example.com/api',
      ),
    ).toBe("curl -b 'a=1; b=2' https://example.com/api");
  });

  it('escapes single quotes inside cookie values', () => {
    expect(
      formatCookiesAsCurl(
        [makeCookie({ name: 'q', value: "it's" })],
        'https://example.com/',
      ),
    ).toBe("curl -b 'q=it'\\''s' https://example.com/");
  });
});

describe('formatExpiry', () => {
  it('labels session cookies', () => {
    expect(formatExpiry(makeCookie({ session: true }), 'Session')).toBe(
      'Session',
    );
    expect(formatExpiry(makeCookie({ session: true }), '会话')).toBe('会话');
  });

  it('renders persistent expiration dates in UTC', () => {
    expect(
      formatExpiry(
        makeCookie({ session: false, expirationDate: 1700000000 }),
        'Session',
      ),
    ).toBe('2023-11-14 22:13:20 UTC');
  });
});

describe('truncateCookieValue', () => {
  it('leaves short values untouched', () => {
    expect(truncateCookieValue('short', 10)).toBe('short');
  });

  it('collapses long values to the requested length with an ellipsis', () => {
    const value = 'x'.repeat(200);
    const truncated = truncateCookieValue(value, 20);
    expect(truncated).toHaveLength(20);
    expect(truncated.endsWith('…')).toBe(true);
    expect(truncated.startsWith('x'.repeat(19))).toBe(true);
  });

  it('returns an empty string for a non-positive limit', () => {
    expect(truncateCookieValue('value', 0)).toBe('');
  });
});
