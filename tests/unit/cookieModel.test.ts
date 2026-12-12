import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type DisplayCookie,
  getCookieUrl,
  listCookies,
  removeCookie,
  saveCookie,
} from '@/core/cookies';

function makeCookie(overrides: Partial<DisplayCookie> = {}): DisplayCookie {
  return {
    name: 'sid',
    value: 'old-value',
    domain: '.example.com',
    path: '/api',
    expirationDate: 1893456000,
    session: false,
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    hostOnly: false,
    storeId: '0',
    partitionKey: null,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getCookieUrl', () => {
  it('accepts http and https page URLs', () => {
    expect(getCookieUrl('https://example.com/path?q=1#hash')).toEqual({
      url: 'https://example.com/path?q=1#hash',
      reason: null,
    });
    expect(getCookieUrl('http://localhost:3000/app')).toEqual({
      url: 'http://localhost:3000/app',
      reason: null,
    });
  });

  it('rejects missing URLs', () => {
    expect(getCookieUrl(undefined)).toEqual({ url: null, reason: 'missing' });
    expect(getCookieUrl(null)).toEqual({ url: null, reason: 'missing' });
    expect(getCookieUrl('   ')).toEqual({ url: null, reason: 'missing' });
  });

  it('rejects non-web protocols such as chrome-extension, chrome, edge and about', () => {
    for (const url of [
      'chrome-extension://abcdef/popup.html',
      'chrome://extensions/',
      'edge://settings/',
      'about:blank',
      'file:///Users/me/index.html',
    ]) {
      expect(getCookieUrl(url)).toEqual({ url: null, reason: 'unsupported' });
    }
  });

  it('rejects malformed URLs', () => {
    expect(getCookieUrl('not a url')).toEqual({
      url: null,
      reason: 'unsupported',
    });
  });
});

describe('listCookies', () => {
  it('maps chrome cookies into display fields and sorts by name', async () => {
    const getAll = vi.fn().mockResolvedValue([
      {
        name: 'zeta',
        value: '2',
        domain: 'example.com',
        path: '/',
        expirationDate: undefined,
        session: true,
        httpOnly: false,
        secure: false,
        sameSite: 'unspecified',
        hostOnly: true,
        storeId: '0',
      },
      {
        name: 'alpha',
        value: '1',
        domain: '.example.com',
        path: '/',
        expirationDate: 1893456000,
        session: false,
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        hostOnly: false,
        storeId: '0',
      },
    ]);
    vi.stubGlobal('chrome', { cookies: { getAll } });

    const result = await listCookies('https://example.com/');
    expect(getAll).toHaveBeenCalledWith({ url: 'https://example.com/' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cookies.map((cookie) => cookie.name)).toEqual([
        'alpha',
        'zeta',
      ]);
      expect(result.cookies[0]).toMatchObject({
        expirationDate: 1893456000,
        session: false,
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
      });
      expect(result.cookies[1]).toMatchObject({
        expirationDate: null,
        session: true,
        hostOnly: true,
      });
    }
  });

  it('converts chrome errors into a displayable message', async () => {
    vi.stubGlobal('chrome', {
      cookies: {
        getAll: vi.fn().mockRejectedValue(new Error('Permission denied')),
      },
    });
    await expect(listCookies('https://example.com/')).resolves.toEqual({
      ok: false,
      error: 'Permission denied',
    });
  });
});

describe('saveCookie', () => {
  it('preserves httpOnly / secure / sameSite / path / expiration when only the value changes', async () => {
    const set = vi.fn().mockResolvedValue(makeCookie({ value: 'new-value' }));
    vi.stubGlobal('chrome', { cookies: { set } });

    const original = makeCookie();
    const result = await saveCookie(
      original,
      { value: 'new-value' },
      'https://sub.example.com/current',
    );

    expect(result.ok).toBe(true);
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith({
      url: 'https://sub.example.com/current',
      name: 'sid',
      value: 'new-value',
      domain: '.example.com',
      path: '/api',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      expirationDate: 1893456000,
      storeId: '0',
    });
  });

  it('omits expirationDate for session cookies instead of dropping session semantics', async () => {
    const set = vi.fn().mockResolvedValue(makeCookie());
    vi.stubGlobal('chrome', { cookies: { set } });

    await saveCookie(
      makeCookie({
        session: true,
        expirationDate: null,
        httpOnly: false,
        secure: false,
      }),
      {},
      'https://example.com/',
    );

    const details = set.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(details).not.toHaveProperty('expirationDate');
    expect(details.path).toBe('/api');
  });

  it('omits domain for host-only cookies so they stay host-only', async () => {
    const set = vi.fn().mockResolvedValue(makeCookie());
    vi.stubGlobal('chrome', { cookies: { set } });

    await saveCookie(
      makeCookie({
        domain: 'example.com',
        hostOnly: true,
      }),
      { value: 'updated' },
      'https://example.com/',
    );

    const details = set.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(details).not.toHaveProperty('domain');
  });

  it('creates new cookies with explicit fields and a domain-derived URL', async () => {
    const set = vi.fn().mockResolvedValue(null);
    vi.stubGlobal('chrome', { cookies: { set } });

    const result = await saveCookie(
      null,
      {
        name: 'fresh',
        value: '1',
        domain: '.example.com',
        path: '/',
        expirationDate: null,
        httpOnly: false,
        secure: true,
        sameSite: 'no_restriction',
      },
      'chrome-extension://abcdef/popup.html',
    );

    expect(result).toEqual({ ok: true, cookie: null });
    expect(set).toHaveBeenCalledWith({
      url: 'https://example.com/',
      name: 'fresh',
      value: '1',
      domain: '.example.com',
      path: '/',
      httpOnly: false,
      secure: true,
      sameSite: 'no_restriction',
    });
  });

  it('renames by writing the new name and removing the old one', async () => {
    const set = vi.fn().mockResolvedValue(makeCookie({ name: 'renamed' }));
    const remove = vi.fn().mockResolvedValue({ url: '', name: 'sid' });
    vi.stubGlobal('chrome', { cookies: { set, remove } });

    const result = await saveCookie(
      makeCookie(),
      { name: 'renamed' },
      'https://example.com/',
    );

    expect(result.ok).toBe(true);
    expect(set.mock.calls[0]?.[0].name).toBe('renamed');
    expect(remove).toHaveBeenCalledWith({
      url: 'https://example.com/api',
      name: 'sid',
      storeId: '0',
    });
  });

  it('rejects invalid input without calling chrome', async () => {
    const set = vi.fn();
    vi.stubGlobal('chrome', { cookies: { set } });

    await expect(
      saveCookie(null, { value: '1', domain: 'example.com' }, null),
    ).resolves.toEqual({ ok: false, error: 'Cookie name is required.' });
    await expect(
      saveCookie(
        null,
        { name: 'a', domain: 'bad domain', path: '/' },
        null,
      ),
    ).resolves.toEqual({ ok: false, error: 'Invalid cookie domain.' });
    expect(set).not.toHaveBeenCalled();
  });
});

describe('removeCookie', () => {
  it('targets the cookie path/domain instead of the current page path', async () => {
    const remove = vi.fn().mockResolvedValue({ url: '', name: 'sid' });
    vi.stubGlobal('chrome', { cookies: { remove } });

    const result = await removeCookie(
      'https://example.com/',
      'sid',
      '0',
      { domain: '.example.com', path: '/api', secure: true },
    );

    expect(result).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith({
      url: 'https://example.com/api',
      name: 'sid',
      storeId: '0',
    });
  });

  it('returns a displayable error when chrome throws', async () => {
    vi.stubGlobal('chrome', {
      cookies: {
        remove: vi.fn().mockRejectedValue(new Error('No permission')),
      },
    });
    await expect(
      removeCookie('https://example.com/', 'sid'),
    ).resolves.toEqual({ ok: false, error: 'No permission' });
  });
});
