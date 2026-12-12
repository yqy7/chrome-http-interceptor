import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type DisplayCookie,
  removeCookie,
  removeCookies,
  saveCookie,
  toDisplayCookie,
} from '@/core/cookies';

function chromeCookie(
  overrides: Partial<chrome.cookies.Cookie> = {},
): chrome.cookies.Cookie {
  return {
    name: 'sid',
    value: 'v',
    domain: '.example.com',
    path: '/',
    expirationDate: 1893456000,
    session: false,
    httpOnly: false,
    secure: true,
    sameSite: 'lax',
    hostOnly: false,
    storeId: '0',
    ...overrides,
  };
}

function makeCookie(overrides: Partial<DisplayCookie> = {}): DisplayCookie {
  return {
    name: 'sid',
    value: 'v',
    domain: '.example.com',
    path: '/',
    expirationDate: 1893456000,
    session: false,
    httpOnly: false,
    secure: true,
    sameSite: 'lax',
    hostOnly: false,
    storeId: '0',
    partitionKey: { topLevelSite: 'https://top.example' },
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('toDisplayCookie partitionKey', () => {
  it('maps the Chrome partition key including hasCrossSiteAncestor', () => {
    expect(
      toDisplayCookie(
        chromeCookie({
          partitionKey: {
            topLevelSite: 'https://top.example',
            hasCrossSiteAncestor: true,
          },
        }),
      ).partitionKey,
    ).toEqual({
      topLevelSite: 'https://top.example',
      hasCrossSiteAncestor: true,
    });
  });

  it('returns null for regular and malformed partition keys', () => {
    expect(toDisplayCookie(chromeCookie()).partitionKey).toBeNull();
    expect(
      toDisplayCookie(chromeCookie({ partitionKey: {} })).partitionKey,
    ).toBeNull();
  });
});

describe('saveCookie partition preservation', () => {
  it('carries the original partition key when only the value changes', async () => {
    const set = vi.fn().mockResolvedValue(chromeCookie());
    vi.stubGlobal('chrome', { cookies: { set } });

    const result = await saveCookie(
      makeCookie({
        partitionKey: {
          topLevelSite: 'https://top.example',
          hasCrossSiteAncestor: true,
        },
      }),
      { value: 'updated' },
      'https://app.example/',
    );

    expect(result.ok).toBe(true);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://example.com/',
        name: 'sid',
        value: 'updated',
        secure: true,
        partitionKey: {
          topLevelSite: 'https://top.example',
          hasCrossSiteAncestor: true,
        },
      }),
    );
  });

  it('carries the partition key when renaming and removes the old partitioned cookie', async () => {
    const set = vi.fn().mockResolvedValue(chromeCookie({ name: 'renamed' }));
    const remove = vi.fn().mockResolvedValue({ url: '', name: 'sid' });
    vi.stubGlobal('chrome', { cookies: { set, remove } });

    await saveCookie(
      makeCookie({
        partitionKey: { topLevelSite: 'https://top.example' },
      }),
      { name: 'renamed' },
      'https://app.example/',
    );

    expect(set.mock.calls[0]?.[0]).toMatchObject({
      name: 'renamed',
      partitionKey: { topLevelSite: 'https://top.example' },
    });
    expect(remove).toHaveBeenCalledWith({
      url: 'https://example.com/',
      name: 'sid',
      storeId: '0',
      partitionKey: { topLevelSite: 'https://top.example' },
    });
  });

  it('removes the old partitioned cookie when the partition is cleared', async () => {
    const set = vi.fn().mockResolvedValue(chromeCookie());
    const remove = vi.fn().mockResolvedValue({ url: '', name: 'sid' });
    vi.stubGlobal('chrome', { cookies: { set, remove } });

    await saveCookie(
      makeCookie({
        partitionKey: { topLevelSite: 'https://top.example' },
      }),
      { partitionKey: null },
      'https://app.example/',
    );

    expect(set.mock.calls[0]?.[0]).not.toHaveProperty('partitionKey');
    expect(remove).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'sid',
        partitionKey: { topLevelSite: 'https://top.example' },
      }),
    );
  });

  it('rejects partitioned cookies without Secure before calling Chrome', async () => {
    const set = vi.fn();
    vi.stubGlobal('chrome', { cookies: { set } });

    const result = await saveCookie(
      null,
      {
        name: 'chips',
        value: '1',
        domain: 'example.com',
        path: '/',
        secure: false,
        partitionKey: { topLevelSite: 'https://top.example' },
      },
      'https://example.com/',
    );

    expect(result).toEqual({
      ok: false,
      error: 'Partitioned cookies require the Secure attribute.',
    });
    expect(set).not.toHaveBeenCalled();
  });
});

describe('removeCookie partition targeting', () => {
  it('passes only topLevelSite in the remove partition key', async () => {
    const remove = vi.fn().mockResolvedValue({ url: '', name: 'sid' });
    vi.stubGlobal('chrome', { cookies: { remove } });

    const result = await removeCookie(
      'https://app.example/',
      'sid',
      '0',
      {
        domain: '.example.com',
        path: '/',
        secure: true,
        partitionKey: {
          topLevelSite: 'https://top.example',
          hasCrossSiteAncestor: true,
        },
      },
    );

    expect(result).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith({
      url: 'https://example.com/',
      name: 'sid',
      storeId: '0',
      partitionKey: { topLevelSite: 'https://top.example' },
    });
  });
});

describe('removeCookies bulk summary', () => {
  it('removes each cookie with its partition key and aggregates failures', async () => {
    const remove = vi.fn(async (details: chrome.cookies.CookieDetails) => {
      if (details.name === 'broken') throw new Error('No permission');
      return { url: '', name: details.name };
    });
    vi.stubGlobal('chrome', { cookies: { remove } });

    const result = await removeCookies(
      [
        makeCookie({ name: 'ok' }),
        makeCookie({
          name: 'broken',
          partitionKey: { topLevelSite: 'https://other.example' },
        }),
      ],
      'https://app.example/',
    );

    expect(result.removed).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.failures[0]?.cookie.name).toBe('broken');
    expect(result.failures[0]?.error).toBe('No permission');
    expect(remove.mock.calls[0]?.[0]).toMatchObject({
      name: 'ok',
      partitionKey: { topLevelSite: 'https://top.example' },
    });
    expect(remove.mock.calls[1]?.[0]).toMatchObject({
      name: 'broken',
      partitionKey: { topLevelSite: 'https://other.example' },
    });
  });
});
