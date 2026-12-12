import { describe, expect, it } from 'vitest';
import type { DisplayCookie } from '@/core/cookies';
import {
  detectCookieFormat,
  deriveCookieExportFilename,
  parseCookies,
  serializeCookiesAsJson,
  serializeCookiesAsNetscape,
} from '@/core/cookies/serialize';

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

describe('serializeCookiesAsJson', () => {
  it('exports the documented Chrome cookie fields and omits session expiry', () => {
    const parsed = JSON.parse(
      serializeCookiesAsJson([
        makeCookie(),
        makeCookie({
          name: 'token',
          value: 'xyz',
          session: false,
          expirationDate: 1893456000,
          secure: true,
          httpOnly: true,
          sameSite: 'strict',
          partitionKey: {
            topLevelSite: 'https://top.example',
            hasCrossSiteAncestor: true,
          },
        }),
      ]),
    ) as Array<Record<string, unknown>>;

    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      name: 'sid',
      value: 'abc123',
      domain: '.example.com',
      path: '/',
      secure: false,
      httpOnly: false,
      session: true,
      sameSite: 'lax',
      hostOnly: false,
      storeId: '0',
    });
    expect(parsed[0]).not.toHaveProperty('expirationDate');
    expect(parsed[0]).not.toHaveProperty('partitionKey');
    expect(parsed[1]).toMatchObject({
      name: 'token',
      expirationDate: 1893456000,
      partitionKey: {
        topLevelSite: 'https://top.example',
        hasCrossSiteAncestor: true,
      },
    });
  });
});

describe('serializeCookiesAsNetscape', () => {
  it('writes the header and 7 tab-separated columns with session expiry 0', () => {
    const text = serializeCookiesAsNetscape([
      makeCookie({ name: 'sid', value: 'abc', hostOnly: false }),
      makeCookie({
        name: 'persist',
        value: '1',
        session: false,
        expirationDate: 1893456000,
        secure: true,
        hostOnly: true,
        domain: 'example.com',
        path: '/app',
      }),
    ]);
    const lines = text.trimEnd().split('\n');
    expect(lines[0]).toBe('# Netscape HTTP Cookie File');
    expect(lines[1]).toBe('.example.com\tTRUE\t/\tFALSE\t0\tsid\tabc');
    expect(lines[2]).toBe(
      'example.com\tFALSE\t/app\tTRUE\t1893456000\tpersist\t1',
    );
  });

  it('escapes tabs, newlines and backslashes inside values', () => {
    const text = serializeCookiesAsNetscape([
      makeCookie({ value: 'a\tb\nc\\d' }),
    ]);
    const line = text.trimEnd().split('\n')[1] ?? '';
    const value = line.split('\t')[6];
    expect(value).toBe('a\\tb\\nc\\\\d');
    expect(line.split('\t')).toHaveLength(7);
  });

  it('round-trips session cookies, expiry and special values', () => {
    const cookies = [
      makeCookie({
        name: 'session',
        value: 'plain',
        hostOnly: false,
        domain: '.example.com',
      }),
      makeCookie({
        name: 'persist',
        value: 'line1\nline2\ttabbed\\slash',
        session: false,
        expirationDate: 1893456000,
        secure: true,
        hostOnly: true,
        domain: 'example.com',
        path: '/deep',
      }),
    ];
    const parsed = parseCookies(serializeCookiesAsNetscape(cookies));
    expect(parsed.format).toBe('netscape');
    expect(parsed.problems).toEqual([]);
    expect(parsed.entries).toHaveLength(2);

    expect(parsed.entries[0]).toMatchObject({
      name: 'session',
      value: 'plain',
      domain: '.example.com',
      session: true,
      hostOnly: false,
    });
    expect(parsed.entries[0]?.expirationDate).toBeUndefined();
    expect(parsed.entries[1]).toMatchObject({
      name: 'persist',
      value: 'line1\nline2\ttabbed\\slash',
      domain: 'example.com',
      path: '/deep',
      secure: true,
      session: false,
      expirationDate: 1893456000,
      hostOnly: true,
    });
  });
});

describe('detectCookieFormat', () => {
  it('detects JSON arrays and { cookies } objects first', () => {
    expect(detectCookieFormat('[{"name":"a"}]')).toBe('json');
    expect(detectCookieFormat('{"cookies":[]}')).toBe('json');
  });

  it('detects Netscape files by header or by 7 tab columns', () => {
    expect(detectCookieFormat('# Netscape HTTP Cookie File\na\tb')).toBe(
      'netscape',
    );
    expect(
      detectCookieFormat('.example.com\tTRUE\t/\tFALSE\t0\ta\tb'),
    ).toBe('netscape');
    expect(
      detectCookieFormat(
        '#HttpOnly_.example.com\tTRUE\t/\tTRUE\t0\ta\tb',
      ),
    ).toBe('netscape');
  });

  it('falls back to name=value pairs and returns null for empty text', () => {
    expect(detectCookieFormat('a=1; b=2')).toBe('pairs');
    expect(detectCookieFormat('   ')).toBeNull();
    expect(detectCookieFormat('no separator here')).toBeNull();
  });
});

describe('deriveCookieExportFilename', () => {
  it('builds cookies-<hostname>-YYYYMMDD-HHmmss names in local time', () => {
    const date = new Date(2024, 0, 2, 3, 4, 5);
    expect(deriveCookieExportFilename('www.example.com', date, 'json')).toBe(
      'cookies-www.example.com-20240102-030405.json',
    );
    expect(
      deriveCookieExportFilename('www.example.com', date, 'netscape'),
    ).toBe('cookies-www.example.com-20240102-030405.txt');
  });

  it('sanitizes unsafe hostname characters and falls back to site', () => {
    const date = new Date(2024, 0, 2, 3, 4, 5);
    expect(deriveCookieExportFilename('local:3000', date, 'json')).toBe(
      'cookies-local-3000-20240102-030405.json',
    );
    expect(deriveCookieExportFilename('', date, 'json')).toBe(
      'cookies-site-20240102-030405.json',
    );
  });
});
