/**
 * Cookie protection & filtering model.
 *
 * Chrome MV3 has no API that can veto a cookie write (`webRequestBlocking` is
 * unavailable), so both features are reactive: they listen to
 * `chrome.cookies.onChanged` and rewrite (protection) or remove (filter) the
 * cookie right after the site wrote it. Everything in this module is pure so
 * the matching rules and the retry policy can be unit-tested without Chrome.
 */

export type CookieSameSiteValue =
  | 'no_restriction'
  | 'lax'
  | 'strict'
  | 'unspecified';

export interface CookiePartitionLike {
  topLevelSite?: string | null;
  hasCrossSiteAncestor?: boolean;
}

/** Minimal identity shared by display cookies and `chrome.cookies.Cookie`. */
export interface CookieIdentity {
  name: string;
  domain: string;
  path: string;
  partitionKey?: CookiePartitionLike | null;
}

/**
 * Cookie shape used to build a protection snapshot. Both the Popup's
 * `DisplayCookie` and `chrome.cookies.Cookie` satisfy it.
 */
export interface CookieSnapshotSource extends CookieIdentity {
  value: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite?: CookieSameSiteValue | null;
  expirationDate?: number | null;
}

export interface CookieProtectionSnapshot {
  value: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: CookieSameSiteValue;
  expirationDate?: number | null;
}

/** Stored under `cookie_protection_v1`. The value is kept locally only. */
export interface CookieProtection {
  id: string;
  /** Cookie name (also the display label). */
  name: string;
  domain: string;
  path: string;
  partitionKey?: { topLevelSite: string };
  /** Full snapshot used to write the cookie back after a site overwrite. */
  snapshot: CookieProtectionSnapshot;
  createdAt: number;
}

export interface CookieFilterMatch {
  /** Suffix match: `example.com` also matches `a.example.com`. */
  domain?: string;
  nameExact?: string;
  nameContains?: string;
  valueContains?: string;
  /** Invalid regular expressions are treated as "no match". */
  valueRegex?: string;
}

/** Stored under `cookie_filters_v1`. */
export interface CookieFilter {
  id: string;
  enabled: boolean;
  name: string;
  /** Every present condition must match (logical AND). */
  match: CookieFilterMatch;
  createdAt: number;
  /** Number of cookies removed by this filter (local statistics only). */
  hitCount?: number;
  /** Timestamp of the most recent removal. */
  lastHitAt?: number;
}

export interface CookieMatchInput {
  name: string;
  value: string;
  domain: string;
}

export type CookieQuickFilterMode = 'domain' | 'domain-name' | 'domain-value';

export interface CookieGuardEvent {
  id: string;
  time: number;
  action: 'restored' | 'blocked';
  domain: string;
  name: string;
}

export interface CookieGuardStats {
  restored: number;
  blocked: number;
}

export const MAX_FILTER_VALUE_LENGTH = 64;

export function createCookieGuardId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Stable key for the cookie jar entry, including its CHIPS partition. */
export function cookieGuardKey(cookie: CookieIdentity): string {
  return [
    normalizeIdentityDomain(cookie.domain),
    cookie.path || '/',
    cookie.name,
    normalizePartitionSite(cookie.partitionKey),
  ].join('::');
}

function normalizeIdentityDomain(domain: string): string {
  // Keep the leading dot: host-only (`example.com`) and domain
  // (`.example.com`) cookies are distinct entries in the cookie jar.
  return domain.trim().toLowerCase();
}

function normalizePartitionSite(
  partitionKey: CookiePartitionLike | null | undefined,
): string {
  return partitionKey?.topLevelSite?.trim().toLowerCase() ?? '';
}

export function buildProtectionFromCookie(
  cookie: CookieSnapshotSource,
  options: { id?: string; now?: number } = {},
): CookieProtection {
  const protection: CookieProtection = {
    id: options.id ?? createCookieGuardId(),
    name: cookie.name,
    domain: cookie.domain,
    path: cookie.path || '/',
    snapshot: {
      value: cookie.value,
      httpOnly: Boolean(cookie.httpOnly),
      secure: Boolean(cookie.secure),
      sameSite: cookie.sameSite ?? 'unspecified',
      expirationDate: cookie.expirationDate ?? null,
    },
    createdAt: options.now ?? Date.now(),
  };

  const topLevelSite = cookie.partitionKey?.topLevelSite?.trim();
  if (topLevelSite) {
    protection.partitionKey = { topLevelSite };
  }

  return protection;
}

/** `true` when the cookie and the protection refer to the same jar entry. */
export function isSameCookieKey(
  cookie: CookieIdentity,
  protection: CookieProtection,
): boolean {
  return (
    cookie.name === protection.name &&
    normalizeIdentityDomain(cookie.domain) ===
      normalizeIdentityDomain(protection.domain) &&
    (cookie.path || '/') === (protection.path || '/') &&
    normalizePartitionSite(cookie.partitionKey) ===
      normalizePartitionSite(protection.partitionKey)
  );
}

/**
 * `true` when the live cookie differs from the protected snapshot in value or
 * attributes, i.e. the snapshot needs to be written back.
 */
export function shouldRestoreCookie(
  cookie: CookieSnapshotSource,
  protection: CookieProtection,
): boolean {
  const snapshot = protection.snapshot;
  return (
    cookie.value !== snapshot.value ||
    Boolean(cookie.httpOnly) !== snapshot.httpOnly ||
    Boolean(cookie.secure) !== snapshot.secure ||
    (cookie.sameSite ?? 'unspecified') !== snapshot.sameSite ||
    (cookie.expirationDate ?? null) !== (snapshot.expirationDate ?? null)
  );
}

export function normalizeFilterDomain(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^\.+/, '')
    .replace(/\.+$/, '');
}

/**
 * Suffix match with a label boundary: `example.com` matches
 * `www.example.com` and `.example.com`, but never `notexample.com`.
 */
export function domainMatchesFilter(
  cookieDomain: string,
  filterDomain: string,
): boolean {
  const cookie = normalizeFilterDomain(cookieDomain);
  const filter = normalizeFilterDomain(filterDomain);
  if (!filter) return false;
  return cookie === filter || cookie.endsWith(`.${filter}`);
}

export function isValidFilterRegex(pattern: string): boolean {
  if (!pattern.trim()) return true;
  try {
    // Reject patterns the runtime would also reject; flags are not supported.
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

function compileFilterRegex(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern);
  } catch {
    return null;
  }
}

function hasText(value: string | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function includesInsensitive(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle.trim().toLowerCase());
}

/**
 * Every condition present on the filter must match (AND). A filter with no
 * conditions matches nothing, so an accidentally empty filter can never wipe
 * every cookie.
 */
export function matchesCookieFilter(
  cookie: CookieMatchInput,
  filter: Pick<CookieFilter, 'match'>,
): boolean {
  const match = filter.match ?? {};
  let hasCondition = false;

  if (hasText(match.domain)) {
    hasCondition = true;
    if (!domainMatchesFilter(cookie.domain, match.domain)) return false;
  }

  if (hasText(match.nameExact)) {
    hasCondition = true;
    if (cookie.name !== match.nameExact.trim()) return false;
  }

  if (hasText(match.nameContains)) {
    hasCondition = true;
    if (!includesInsensitive(cookie.name, match.nameContains)) return false;
  }

  if (hasText(match.valueContains)) {
    hasCondition = true;
    if (!includesInsensitive(cookie.value, match.valueContains)) return false;
  }

  if (hasText(match.valueRegex)) {
    hasCondition = true;
    const regex = compileFilterRegex(match.valueRegex);
    if (!regex || !regex.test(cookie.value)) return false;
  }

  return hasCondition;
}

export function truncateFilterValue(
  value: string,
  max = MAX_FILTER_VALUE_LENGTH,
): string {
  return value.length > max ? value.slice(0, max) : value;
}

/**
 * Builds a ready-to-save filter from a cookie, for the Popup's "Ban" menu.
 * The domain uses suffix matching, so the leading dot is dropped.
 */
export function buildFilterFromCookie(
  cookie: { name: string; value: string; domain: string },
  mode: CookieQuickFilterMode,
  options: { id?: string; now?: number } = {},
): CookieFilter {
  const domain = normalizeFilterDomain(cookie.domain);
  const match: CookieFilterMatch = { domain };
  let name = domain;

  if (mode !== 'domain') {
    match.nameExact = cookie.name;
    name = `${cookie.name} @ ${domain}`;
  }

  if (mode === 'domain-value') {
    const valueContains = truncateFilterValue(cookie.value);
    if (valueContains) match.valueContains = valueContains;
    name = `${cookie.name} @ ${domain} (value)`;
  }

  return {
    id: options.id ?? createCookieGuardId(),
    enabled: true,
    name,
    match,
    createdAt: options.now ?? Date.now(),
    hitCount: 0,
  };
}

// ---------------------------------------------------------------------------
// Loop protection
// ---------------------------------------------------------------------------

/** Ignore `onChanged` events caused by our own write for this long. */
export const SELF_WRITE_IGNORE_MS = 1500;
/** Sliding window used to cap repeated restores/removals per cookie. */
export const RESTORE_WINDOW_MS = 5000;
/** Maximum automatic actions per cookie key inside one window. */
export const MAX_ACTIONS_PER_WINDOW = 3;

/**
 * Prevents our own writes from re-triggering the guard and stops a stubborn
 * site from driving an endless write/restore fight. Once the cap is hit the
 * guard pauses for that cookie until the window slides forward.
 */
export class CookieChangeGuard {
  private readonly selfWrites = new Map<string, number>();
  private readonly actionTimes = new Map<string, number[]>();

  markSelfWrite(key: string, now: number = Date.now()): void {
    this.prune(now);
    this.selfWrites.set(key, now);
  }

  isSelfWrite(key: string, now: number = Date.now()): boolean {
    this.prune(now);
    const markedAt = this.selfWrites.get(key);
    return markedAt !== undefined && now - markedAt < SELF_WRITE_IGNORE_MS;
  }

  /**
   * Reserves one automatic action for `key`. Returns `false` when the cap for
   * the current window is already reached, in which case the caller must skip
   * the action (and may log it) rather than write again.
   */
  tryConsume(key: string, now: number = Date.now()): boolean {
    this.prune(now);
    const times = this.actionTimes.get(key) ?? [];
    if (times.length >= MAX_ACTIONS_PER_WINDOW) return false;
    times.push(now);
    this.actionTimes.set(key, times);
    return true;
  }

  /** Test/debug helper: number of actions currently inside the window. */
  actionCount(key: string, now: number = Date.now()): number {
    this.prune(now);
    return this.actionTimes.get(key)?.length ?? 0;
  }

  private prune(now: number): void {
    for (const [key, markedAt] of this.selfWrites) {
      if (now - markedAt >= SELF_WRITE_IGNORE_MS) this.selfWrites.delete(key);
    }
    for (const [key, times] of this.actionTimes) {
      const kept = times.filter((time) => now - time < RESTORE_WINDOW_MS);
      if (kept.length === 0) this.actionTimes.delete(key);
      else this.actionTimes.set(key, kept);
    }
  }
}
