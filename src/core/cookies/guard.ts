/**
 * Background-enforced cookie protection and blocking.
 *
 * MV3 cannot veto a cookie write, so this listens to `chrome.cookies.onChanged`
 * and reacts immediately: protected cookies are written back from their local
 * snapshot, and cookies matching an enabled filter are removed. A small guard
 * ignores our own writes and caps retries per cookie so a site that keeps
 * writing cannot drive an endless loop.
 */

import { buildCookieScopeUrl, toErrorMessage } from './index';
import {
  CookieChangeGuard,
  cookieGuardKey,
  isSameCookieKey,
  MAX_ACTIONS_PER_WINDOW,
  matchesCookieFilter,
  RESTORE_WINDOW_MS,
  shouldRestoreCookie,
  type CookieFilter,
  type CookieProtection,
} from './protection';
import {
  getCookieFilters,
  getCookieProtections,
  recordCookieFilterHit,
  recordCookieGuardEvent,
} from './guardStorage';

const guard = new CookieChangeGuard();

/** Serializes reactions so the retry counters can never race each other. */
let processingQueue: Promise<void> = Promise.resolve();

export function registerCookieGuard(): void {
  if (!chrome.cookies?.onChanged) return;

  chrome.cookies.onChanged.addListener((change) => {
    processingQueue = processingQueue
      .then(() => processCookieChange(change))
      .catch((error) => {
        console.warn(
          '[HTTP Interceptor] Cookie guard failed:',
          toErrorMessage(error),
        );
      });
  });
}

async function processCookieChange(
  change: chrome.cookies.CookieChangeInfo,
): Promise<void> {
  const cookie = change.cookie;
  const key = cookieGuardKey(cookie);
  const now = Date.now();

  // Our own `set` / `remove` calls generate change events too; ignoring them
  // is what keeps the guard from reacting to itself.
  if (guard.isSelfWrite(key, now)) return;

  // Chrome reports an update as remove("overwrite") + add("explicit"). Acting
  // on the transient removal would fight the browser; the add carries the
  // real new state below.
  if (change.removed && change.cause === 'overwrite') return;

  const [protections, filters] = await Promise.all([
    getCookieProtections(),
    getCookieFilters(),
  ]);

  // An explicit protection always wins over a broad block filter, otherwise
  // the two features would delete and restore the same cookie forever.
  const protection = protections.find((entry) =>
    isSameCookieKey(cookie, entry),
  );

  if (!protection) {
    if (change.removed) return;
    const filter = filters.find(
      (entry) => entry.enabled && matchesCookieFilter(cookie, entry),
    );
    if (filter) {
      await blockCookie(cookie, filter, key, now);
    }
    return;
  }

  if (!change.removed && !shouldRestoreCookie(cookie, protection)) return;
  await restoreCookie(cookie, protection, key, now);
}

async function blockCookie(
  cookie: chrome.cookies.Cookie,
  filter: CookieFilter,
  key: string,
  now: number,
): Promise<void> {
  if (!guard.tryConsume(`block::${key}`, now)) {
    console.warn(
      `[HTTP Interceptor] Cookie block paused after ${MAX_ACTIONS_PER_WINDOW} retries in ${
        RESTORE_WINDOW_MS / 1000
      }s:`,
      `${cookie.domain} ${cookie.name}`,
    );
    return;
  }

  guard.markSelfWrite(key, now);

  const details: chrome.cookies.CookieDetails = {
    url: buildCookieScopeUrl(cookie.domain, cookie.path, cookie.secure),
    name: cookie.name,
  };
  if (cookie.storeId) details.storeId = cookie.storeId;
  const topLevelSite = cookie.partitionKey?.topLevelSite;
  if (topLevelSite) details.partitionKey = { topLevelSite };

  const removed = await chrome.cookies.remove(details);
  if (!removed) return;

  await Promise.all([
    recordCookieFilterHit(filter.id, now),
    recordCookieGuardEvent({
      time: now,
      action: 'blocked',
      domain: cookie.domain,
      name: cookie.name,
    }),
  ]);
}

async function restoreCookie(
  cookie: chrome.cookies.Cookie,
  protection: CookieProtection,
  key: string,
  now: number,
): Promise<void> {
  if (!guard.tryConsume(key, now)) {
    console.warn(
      `[HTTP Interceptor] Cookie protection paused after ${MAX_ACTIONS_PER_WINDOW} restores in ${
        RESTORE_WINDOW_MS / 1000
      }s:`,
      `${cookie.domain} ${cookie.name}`,
    );
    return;
  }

  guard.markSelfWrite(key, now);

  const restored = await chrome.cookies.set(
    buildRestoreDetails(protection, cookie.storeId),
  );
  if (!restored) return;

  await recordCookieGuardEvent({
    time: now,
    action: 'restored',
    domain: protection.domain,
    name: protection.name,
  });
}

export function buildRestoreDetails(
  protection: CookieProtection,
  storeId?: string,
): chrome.cookies.SetDetails {
  const snapshot = protection.snapshot;
  const details: chrome.cookies.SetDetails = {
    url: buildCookieScopeUrl(
      protection.domain,
      protection.path,
      snapshot.secure,
    ),
    name: protection.name,
    value: snapshot.value,
    domain: protection.domain,
    path: protection.path,
    httpOnly: snapshot.httpOnly,
    secure: snapshot.secure,
    sameSite: snapshot.sameSite,
  };

  if (
    typeof snapshot.expirationDate === 'number' &&
    snapshot.expirationDate > 0
  ) {
    details.expirationDate = snapshot.expirationDate;
  }
  if (storeId) details.storeId = storeId;
  if (protection.partitionKey?.topLevelSite) {
    details.partitionKey = {
      topLevelSite: protection.partitionKey.topLevelSite,
    };
  }

  return details;
}
