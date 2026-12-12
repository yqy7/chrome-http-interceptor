import { describe, expect, it } from 'vitest';
import {
  buildProtectionFromCookie,
  CookieChangeGuard,
  cookieGuardKey,
  isSameCookieKey,
  shouldRestoreCookie,
  SELF_WRITE_IGNORE_MS,
  MAX_ACTIONS_PER_WINDOW,
  RESTORE_WINDOW_MS,
  type CookieProtection,
  type CookieSnapshotSource,
} from '@/core/cookies/protection';

function makeCookie(
  overrides: Partial<CookieSnapshotSource> = {},
): CookieSnapshotSource {
  return {
    name: 'sid',
    value: 'secret-value',
    domain: '.example.com',
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    expirationDate: 1893456000,
    partitionKey: null,
    ...overrides,
  };
}

describe('buildProtectionFromCookie', () => {
  it('captures the full snapshot used to restore the cookie later', () => {
    const protection = buildProtectionFromCookie(makeCookie(), {
      id: 'p1',
      now: 1234,
    });

    expect(protection).toEqual({
      id: 'p1',
      name: 'sid',
      domain: '.example.com',
      path: '/',
      snapshot: {
        value: 'secret-value',
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        expirationDate: 1893456000,
      },
      createdAt: 1234,
    });
  });

  it('defaults sameSite to unspecified and keeps session cookies session-only', () => {
    const protection = buildProtectionFromCookie(
      makeCookie({ sameSite: undefined, expirationDate: undefined }),
      { id: 'p1', now: 1 },
    );

    expect(protection.snapshot.sameSite).toBe('unspecified');
    expect(protection.snapshot.expirationDate).toBeNull();
  });

  it('stores the CHIPS partition when present and omits it otherwise', () => {
    const partitioned = buildProtectionFromCookie(
      makeCookie({ partitionKey: { topLevelSite: 'https://top.test' } }),
      { id: 'p1' },
    );
    expect(partitioned.partitionKey).toEqual({
      topLevelSite: 'https://top.test',
    });

    const regular = buildProtectionFromCookie(makeCookie(), { id: 'p2' });
    expect(regular.partitionKey).toBeUndefined();
  });
});

describe('isSameCookieKey', () => {
  const protection: CookieProtection = buildProtectionFromCookie(
    makeCookie({ partitionKey: { topLevelSite: 'https://top.test' } }),
    { id: 'p1' },
  );

  it('matches name, domain (case-insensitive), path and partition', () => {
    expect(
      isSameCookieKey(
        makeCookie({
          domain: '.EXAMPLE.com',
          partitionKey: { topLevelSite: 'HTTPS://TOP.TEST' },
        }),
        protection,
      ),
    ).toBe(true);
  });

  it('treats different partitions as different cookies', () => {
    expect(
      isSameCookieKey(makeCookie({ partitionKey: null }), protection),
    ).toBe(false);
    expect(
      isSameCookieKey(
        makeCookie({ partitionKey: { topLevelSite: 'https://other.test' } }),
        protection,
      ),
    ).toBe(false);
  });

  it('does not merge host-only and domain cookies', () => {
    expect(
      isSameCookieKey(
        makeCookie({
          domain: 'example.com',
          partitionKey: { topLevelSite: 'https://top.test' },
        }),
        protection,
      ),
    ).toBe(false);
  });

  it('rejects a different name or path', () => {
    expect(
      isSameCookieKey(
        makeCookie({
          name: 'other',
          partitionKey: { topLevelSite: 'https://top.test' },
        }),
        protection,
      ),
    ).toBe(false);
    expect(
      isSameCookieKey(
        makeCookie({
          path: '/api',
          partitionKey: { topLevelSite: 'https://top.test' },
        }),
        protection,
      ),
    ).toBe(false);
  });
});

describe('shouldRestoreCookie', () => {
  const protection = buildProtectionFromCookie(makeCookie(), { id: 'p1' });

  it('is false when the live cookie matches the snapshot', () => {
    expect(shouldRestoreCookie(makeCookie(), protection)).toBe(false);
  });

  it('is true when the value changed', () => {
    expect(
      shouldRestoreCookie(makeCookie({ value: 'tampered' }), protection),
    ).toBe(true);
  });

  it('is true when a protected attribute changed', () => {
    expect(shouldRestoreCookie(makeCookie({ httpOnly: false }), protection)).toBe(
      true,
    );
    expect(shouldRestoreCookie(makeCookie({ secure: false }), protection)).toBe(
      true,
    );
    expect(shouldRestoreCookie(makeCookie({ sameSite: 'strict' }), protection)).toBe(
      true,
    );
    expect(
      shouldRestoreCookie(
        makeCookie({ expirationDate: 1893456001 }),
        protection,
      ),
    ).toBe(true);
  });

  it('treats missing sameSite/expiration as unspecified/session', () => {
    const session = buildProtectionFromCookie(
      makeCookie({ sameSite: undefined, expirationDate: undefined }),
      { id: 'p2' },
    );
    expect(
      shouldRestoreCookie(
        makeCookie({ sameSite: undefined, expirationDate: undefined }),
        session,
      ),
    ).toBe(false);
    expect(
      shouldRestoreCookie(
        makeCookie({ sameSite: 'unspecified', expirationDate: undefined }),
        session,
      ),
    ).toBe(false);
  });
});

describe('cookieGuardKey', () => {
  it('includes the partition top-level site', () => {
    const plain = cookieGuardKey(makeCookie());
    const partitioned = cookieGuardKey(
      makeCookie({ partitionKey: { topLevelSite: 'https://top.test' } }),
    );
    expect(plain).not.toBe(partitioned);
    expect(cookieGuardKey(makeCookie({ domain: '.EXAMPLE.com' }))).toBe(plain);
  });
});

describe('CookieChangeGuard loop protection', () => {
  it('ignores events caused by our own writes inside the 1.5s window', () => {
    const guard = new CookieChangeGuard();
    guard.markSelfWrite('k', 1000);

    expect(guard.isSelfWrite('k', 1000)).toBe(true);
    expect(guard.isSelfWrite('k', 1000 + SELF_WRITE_IGNORE_MS - 1)).toBe(true);
    expect(guard.isSelfWrite('k', 1000 + SELF_WRITE_IGNORE_MS)).toBe(false);
  });

  it(`allows at most ${MAX_ACTIONS_PER_WINDOW} actions per ${RESTORE_WINDOW_MS / 1000}s window`, () => {
    const guard = new CookieChangeGuard();

    expect(guard.tryConsume('k', 0)).toBe(true);
    expect(guard.tryConsume('k', 1000)).toBe(true);
    expect(guard.tryConsume('k', 2000)).toBe(true);
    expect(guard.actionCount('k', 2000)).toBe(MAX_ACTIONS_PER_WINDOW);

    // Fourth attempt inside the window is paused.
    expect(guard.tryConsume('k', 3000)).toBe(false);
    expect(guard.tryConsume('k', 4999)).toBe(false);

    // The first action slides out of the window; one slot frees up.
    expect(guard.tryConsume('k', 5001)).toBe(true);
  });

  it('tracks retry budgets per cookie key independently', () => {
    const guard = new CookieChangeGuard();
    for (let i = 0; i < MAX_ACTIONS_PER_WINDOW; i += 1) {
      expect(guard.tryConsume('a', i)).toBe(true);
    }
    expect(guard.tryConsume('a', 10)).toBe(false);
    expect(guard.tryConsume('b', 10)).toBe(true);
  });
});
