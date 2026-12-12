import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyImportedCookies,
  buildImportSetDetails,
} from '@/core/cookies/import';
import { parseCookies } from '@/core/cookies/serialize';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parseCookies JSON', () => {
  it('accepts a bare array and a { cookies: [...] } wrapper', () => {
    const item = {
      name: 'sid',
      value: 'abc',
      domain: '.Example.COM.',
      path: '/',
      secure: true,
      httpOnly: true,
      session: false,
      expirationDate: 1893456000,
      sameSite: 'strict',
      hostOnly: false,
      storeId: '1',
    };
    for (const text of [JSON.stringify([item]), JSON.stringify({ cookies: [item] })]) {
      const parsed = parseCookies(text);
      expect(parsed.format).toBe('json');
      expect(parsed.problems).toEqual([]);
      expect(parsed.entries).toHaveLength(1);
      expect(parsed.entries[0]).toMatchObject({
        name: 'sid',
        value: 'abc',
        domain: '.example.com',
        secure: true,
        httpOnly: true,
        session: false,
        expirationDate: 1893456000,
        sameSite: 'strict',
        hostOnly: false,
        storeId: '1',
      });
    }
  });

  it('skips invalid entries and records a reason per item', () => {
    const parsed = parseCookies(
      JSON.stringify([
        { name: 'ok', value: '1', domain: 'example.com' },
        { value: 'no-name', domain: 'example.com' },
        { name: 'no-domain', value: '1' },
        { name: 'bad-domain', value: '1', domain: 'not a domain' },
        {
          name: 'bad-partition',
          value: '1',
          domain: 'example.com',
          partitionKey: { topLevelSite: 'ftp://example.com' },
        },
      ]),
    );

    expect(parsed.entries.map((entry) => entry.name)).toEqual(['ok']);
    expect(parsed.problems.map((problem) => problem.reason)).toEqual([
      'missingName',
      'missingDomain',
      'invalidDomain',
      'invalidPartitionKey',
    ]);
  });

  it('reports invalid JSON instead of throwing', () => {
    const parsed = parseCookies('[{"name":');
    expect(parsed.format).toBe('json');
    expect(parsed.entries).toEqual([]);
    expect(parsed.problems).toEqual([
      { line: 1, reason: 'invalidJson', raw: '[{"name":' },
    ]);
  });

  it('normalizes partition top-level sites to their origin', () => {
    const parsed = parseCookies(
      JSON.stringify([
        {
          name: 'chips',
          value: '1',
          domain: 'example.com',
          secure: true,
          partitionKey: {
            topLevelSite: 'https://top.example/path?q=1',
            hasCrossSiteAncestor: true,
          },
        },
      ]),
    );
    expect(parsed.entries[0]?.partitionKey).toEqual({
      topLevelSite: 'https://top.example',
      hasCrossSiteAncestor: true,
    });
  });
});

describe('parseCookies Netscape', () => {
  it('parses comments, #HttpOnly_, session expiry and values with escapes', () => {
    const parsed = parseCookies(
      [
        '# Netscape HTTP Cookie File',
        '# plain comment',
        '#HttpOnly_.example.com\tTRUE\t/\tTRUE\t1893456000\tsid\ta\\tb',
        'example.com\tFALSE\t/app\tFALSE\t0\tsession\tline\\nnext',
      ].join('\n'),
    );

    expect(parsed.format).toBe('netscape');
    expect(parsed.problems).toEqual([]);
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.entries[0]).toMatchObject({
      name: 'sid',
      value: 'a\tb',
      domain: '.example.com',
      secure: true,
      httpOnly: true,
      session: false,
      expirationDate: 1893456000,
      hostOnly: false,
    });
    expect(parsed.entries[1]).toMatchObject({
      name: 'session',
      value: 'line\nnext',
      domain: 'example.com',
      session: true,
      hostOnly: true,
    });
  });

  it('records malformed rows with line numbers', () => {
    const parsed = parseCookies(
      [
        '# Netscape HTTP Cookie File',
        'too\tfew\tcolumns',
        'example.com\tTRUE\t/\tFALSE\tnot-a-number\ta\tb',
      ].join('\n'),
    );
    expect(parsed.entries).toEqual([]);
    expect(parsed.problems.map((problem) => problem.reason)).toEqual([
      'invalidLine',
      'invalidExpiry',
    ]);
  });
});

describe('parseCookies name=value pairs', () => {
  it('trims extra spaces, keeps empty values and duplicate names', () => {
    const parsed = parseCookies('  a = 1 ; b= ; c = two words  \ndup=x\ndup=y');
    expect(parsed.format).toBe('pairs');
    expect(parsed.problems).toEqual([]);
    expect(parsed.entries.map((entry) => [entry.name, entry.value])).toEqual([
      ['a', '1'],
      ['b', ''],
      ['c', 'two words'],
      ['dup', 'x'],
      ['dup', 'y'],
    ]);
    expect(parsed.entries.every((entry) => entry.domain === '')).toBe(true);
  });

  it('reports segments without = and empty names', () => {
    const parsed = parseCookies('a=1; broken; =value');
    expect(parsed.entries.map((entry) => entry.name)).toEqual(['a']);
    expect(parsed.problems.map((problem) => problem.reason)).toEqual([
      'invalidLine',
      'missingName',
    ]);
  });
});

describe('buildImportSetDetails', () => {
  it('derives the URL from the entry domain and forces Secure for partitions', () => {
    const result = buildImportSetDetails({
      name: 'chips',
      value: '1',
      domain: '.Example.com',
      path: '/app',
      secure: false,
      httpOnly: true,
      session: true,
      sameSite: 'no_restriction',
      hostOnly: false,
      partitionKey: { topLevelSite: 'https://top.example' },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.details).toMatchObject({
        url: 'https://example.com/app',
        name: 'chips',
        value: '1',
        domain: '.example.com',
        path: '/app',
        secure: true,
        httpOnly: true,
        sameSite: 'no_restriction',
        partitionKey: { topLevelSite: 'https://top.example' },
      });
      expect(result.details).not.toHaveProperty('expirationDate');
    }
  });

  it('uses the fallback host as a host-only cookie for domainless pairs', () => {
    const result = buildImportSetDetails(
      {
        name: 'token',
        value: '1',
        domain: '',
        path: '/',
        secure: false,
        httpOnly: false,
        session: true,
        sameSite: 'unspecified',
        hostOnly: true,
      },
      'current.test',
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.details.url).toBe('http://current.test/');
      expect(result.details).not.toHaveProperty('domain');
    }
  });

  it('returns structured errors for missing name/domain and invalid domains', () => {
    const base = {
      value: '1',
      path: '/',
      secure: false,
      httpOnly: false,
      session: true,
      sameSite: 'unspecified' as const,
    };
    expect(
      buildImportSetDetails({ ...base, name: ' ', domain: 'example.com' }),
    ).toEqual({ ok: false, code: 'missingName' });
    expect(
      buildImportSetDetails({ ...base, name: 'a', domain: '' }),
    ).toEqual({ ok: false, code: 'missingDomain' });
    expect(
      buildImportSetDetails({ ...base, name: 'a', domain: 'bad domain' }),
    ).toEqual({ ok: false, code: 'invalidDomain' });
  });
});

describe('applyImportedCookies', () => {
  it('writes valid entries, aggregates failures and keeps per-entry details', async () => {
    const set = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('Cookie rejected by Chrome'));
    vi.stubGlobal('chrome', { cookies: { set } });

    const result = await applyImportedCookies(
      [
        {
          name: 'ok',
          value: '1',
          domain: '.example.com',
          path: '/',
          secure: true,
          httpOnly: false,
          session: true,
          sameSite: 'unspecified',
        },
        {
          name: 'pairs',
          value: '2',
          domain: '',
          path: '/',
          secure: false,
          httpOnly: false,
          session: true,
          sameSite: 'unspecified',
          hostOnly: true,
        },
        {
          name: 'bad',
          value: '3',
          domain: 'bad domain',
          path: '/',
          secure: false,
          httpOnly: false,
          session: true,
          sameSite: 'unspecified',
        },
        {
          name: 'rejected',
          value: '4',
          domain: 'example.com',
          path: '/',
          secure: false,
          httpOnly: false,
          session: true,
          sameSite: 'unspecified',
        },
      ],
      'current.test',
    );

    expect(set).toHaveBeenCalledTimes(3);
    expect(set.mock.calls[0]?.[0]).toMatchObject({
      url: 'https://example.com/',
      domain: '.example.com',
    });
    expect(set.mock.calls[1]?.[0]).toMatchObject({
      url: 'http://current.test/',
      name: 'pairs',
    });
    expect(set.mock.calls[1]?.[0]).not.toHaveProperty('domain');
    expect(result).toMatchObject({ imported: 2, failed: 2 });
    expect(result.failures.map((failure) => [failure.entry.name, failure.code]))
      .toEqual([
        ['bad', 'invalidDomain'],
        ['rejected', 'chrome'],
      ]);
    expect(result.failures[1]?.message).toBe('Cookie rejected by Chrome');
  });
});
