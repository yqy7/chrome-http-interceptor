/**
 * Pure-ish helpers around `chrome.cookies` for the Popup cookie manager.
 *
 * Every `chrome.*` call is wrapped in try/catch and converted into a
 * displayable result, so the UI never has to deal with thrown errors.
 */

export type CookieSameSite =
  | 'unspecified'
  | 'no_restriction'
  | 'lax'
  | 'strict';

/** Partition key of a CHIPS cookie. `topLevelSite` is a schemeful site URL. */
export interface DisplayCookiePartitionKey {
  topLevelSite: string;
  hasCrossSiteAncestor?: boolean;
}

export interface DisplayCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expirationDate: number | null;
  session: boolean;
  httpOnly: boolean;
  secure: boolean;
  sameSite: CookieSameSite;
  hostOnly: boolean;
  storeId: string;
  partitionKey: DisplayCookiePartitionKey | null;
}

/** Fields the cookie form can edit. Missing fields keep the original value. */
export interface CookiePatch {
  name?: string;
  value?: string;
  domain?: string;
  path?: string;
  expirationDate?: number | null;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: CookieSameSite;
  /** `null` removes the partition; `undefined` keeps the original partition. */
  partitionKey?: DisplayCookiePartitionKey | null;
}

export type CookieUrlFailure = 'missing' | 'unsupported';

export type CookieUrlResult =
  | { url: string; reason: null }
  | { url: null; reason: CookieUrlFailure };

export type CookieListResult =
  | { ok: true; cookies: DisplayCookie[] }
  | { ok: false; error: string };

export type CookieSaveResult =
  | { ok: true; cookie: DisplayCookie | null }
  | { ok: false; error: string };

export type CookieRemoveResult =
  | { ok: true }
  | { ok: false; error: string };

/** Scope used to target a cookie whose path/domain differs from the tab URL. */
export interface CookieScope {
  domain?: string;
  path?: string;
  secure?: boolean;
  partitionKey?: DisplayCookiePartitionKey | null;
}

export interface CookieRemovalFailure {
  cookie: DisplayCookie;
  error: string;
}

export interface CookieBulkRemoveResult {
  removed: number;
  failed: number;
  failures: CookieRemovalFailure[];
}

const SUPPORTED_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Derives the URL passed to `chrome.cookies.getAll({ url })` from the active
 * tab. Non-web pages (chrome://, chrome-extension://, about:, file:, ...)
 * cannot be managed with the cookies API and return a displayable reason.
 */
export function getCookieUrl(
  tabUrl: string | null | undefined,
): CookieUrlResult {
  const raw = tabUrl?.trim();
  if (!raw) return { url: null, reason: 'missing' };

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { url: null, reason: 'unsupported' };
  }

  if (!SUPPORTED_PROTOCOLS.has(parsed.protocol)) {
    return { url: null, reason: 'unsupported' };
  }

  return { url: parsed.href, reason: null };
}

export function toDisplayPartitionKey(
  partitionKey: chrome.cookies.CookiePartitionKey | undefined,
): DisplayCookiePartitionKey | null {
  const topLevelSite = partitionKey?.topLevelSite?.trim();
  if (!topLevelSite) return null;
  const displayed: DisplayCookiePartitionKey = { topLevelSite };
  if (partitionKey?.hasCrossSiteAncestor !== undefined) {
    displayed.hasCrossSiteAncestor = partitionKey.hasCrossSiteAncestor;
  }
  return displayed;
}

/** Converts a display partition key into the shape `chrome.cookies` expects. */
export function toChromePartitionKey(
  partitionKey: DisplayCookiePartitionKey | null | undefined,
): chrome.cookies.CookiePartitionKey | null {
  if (!partitionKey) return null;
  const details: chrome.cookies.CookiePartitionKey = {
    topLevelSite: partitionKey.topLevelSite,
  };
  if (partitionKey.hasCrossSiteAncestor !== undefined) {
    details.hasCrossSiteAncestor = partitionKey.hasCrossSiteAncestor;
  }
  return details;
}

export function toDisplayCookie(
  cookie: chrome.cookies.Cookie,
): DisplayCookie {
  return {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    expirationDate: cookie.expirationDate ?? null,
    session: cookie.session,
    httpOnly: cookie.httpOnly,
    secure: cookie.secure,
    sameSite: cookie.sameSite ?? 'unspecified',
    hostOnly: cookie.hostOnly,
    storeId: cookie.storeId,
    partitionKey: toDisplayPartitionKey(cookie.partitionKey),
  };
}

export async function listCookies(url: string): Promise<CookieListResult> {
  try {
    const cookies = await chrome.cookies.getAll({ url });
    const displayed = cookies
      .map(toDisplayCookie)
      .sort((a, b) => {
        const byName = a.name.localeCompare(b.name);
        if (byName !== 0) return byName;
        const byDomain = a.domain.localeCompare(b.domain);
        if (byDomain !== 0) return byDomain;
        return a.path.localeCompare(b.path);
      });
    return { ok: true, cookies: displayed };
  } catch (error) {
    return { ok: false, error: toErrorMessage(error) };
  }
}

/**
 * Creates or updates a cookie. When `original` is supplied, all fields that
 * are not part of `patch` are carried over verbatim so editing only the value
 * never drops httpOnly / secure / sameSite / path / expirationDate semantics.
 */
export async function saveCookie(
  original: DisplayCookie | null,
  patch: CookiePatch,
  url: string | null,
): Promise<CookieSaveResult> {
  const name = (patch.name ?? original?.name ?? '').trim();
  if (!name) return { ok: false, error: 'Cookie name is required.' };

  const domain = (patch.domain ?? original?.domain ?? '').trim();
  if (!isValidCookieDomain(domain)) {
    return { ok: false, error: 'Invalid cookie domain.' };
  }

  const path = normalizeCookiePath(patch.path ?? original?.path ?? '/');
  if (!isValidCookiePath(path)) {
    return { ok: false, error: 'Cookie path must start with "/".' };
  }

  const expirationDate =
    'expirationDate' in patch
      ? patch.expirationDate ?? null
      : original?.expirationDate ?? null;
  if (expirationDate !== null && !isValidExpirationDate(expirationDate)) {
    return { ok: false, error: 'Expiration must be a Unix timestamp in seconds.' };
  }

  const value = patch.value ?? original?.value ?? '';
  const httpOnly = patch.httpOnly ?? original?.httpOnly ?? false;
  const secure = patch.secure ?? original?.secure ?? false;
  const sameSite = patch.sameSite ?? original?.sameSite ?? 'unspecified';
  const partitionKey =
    patch.partitionKey !== undefined
      ? patch.partitionKey
      : original?.partitionKey ?? null;

  // Chrome only accepts partitioned cookies that are also Secure.
  if (partitionKey && !secure) {
    return {
      ok: false,
      error: 'Partitioned cookies require the Secure attribute.',
    };
  }

  const details: chrome.cookies.SetDetails = {
    url: resolveCookieSetUrl(url, domain, path, secure),
    name,
    value,
    path,
    httpOnly,
    secure,
    sameSite,
  };

  const chromePartitionKey = toChromePartitionKey(partitionKey);
  if (chromePartitionKey) {
    details.partitionKey = chromePartitionKey;
  }

  // Omitting `domain` keeps a host-only cookie host-only. Only send it when the
  // cookie is a domain cookie or the user explicitly changed the domain.
  const domainChanged =
    original !== null &&
    normalizeCookieDomain(domain) !== normalizeCookieDomain(original.domain);
  if (!(original?.hostOnly && !domainChanged)) {
    details.domain = domain;
  }

  if (expirationDate !== null) {
    details.expirationDate = expirationDate;
  }
  if (original?.storeId) {
    details.storeId = original.storeId;
  }

  try {
    const saved = await chrome.cookies.set(details);
    const renamed = original !== null && name !== original.name;
    // A partitioned cookie is a distinct cookie from its unpartitioned twin:
    // changing (or removing) the partition leaves the old entry behind.
    const partitionChanged =
      original !== null &&
      (original.partitionKey?.topLevelSite ?? null) !==
        (partitionKey?.topLevelSite ?? null);

    if (original && (renamed || partitionChanged)) {
      // The new cookie already exists; drop the old one afterwards. If removal
      // fails we keep the duplicate instead of losing the new value.
      const removeDetails: chrome.cookies.CookieDetails = {
        url: buildCookieScopeUrl(
          original.domain,
          original.path,
          original.secure,
        ),
        name: original.name,
      };
      if (original.storeId) removeDetails.storeId = original.storeId;
      const originalPartition = toChromePartitionKey(original.partitionKey);
      if (originalPartition?.topLevelSite) {
        removeDetails.partitionKey = {
          topLevelSite: originalPartition.topLevelSite,
        };
      }
      try {
        await chrome.cookies.remove(removeDetails);
      } catch {
        // Ignore: the new cookie has been written successfully.
      }
    }

    return { ok: true, cookie: saved ? toDisplayCookie(saved) : null };
  } catch (error) {
    return { ok: false, error: toErrorMessage(error) };
  }
}

export async function removeCookie(
  url: string,
  name: string,
  storeId?: string,
  scope?: CookieScope,
): Promise<CookieRemoveResult> {
  const targetUrl = scope?.domain
    ? buildCookieScopeUrl(
        scope.domain,
        scope.path ?? '/',
        scope.secure ?? false,
      )
    : url;

  const details: chrome.cookies.CookieDetails = { url: targetUrl, name };
  if (storeId) details.storeId = storeId;
  // `remove` identifies partitioned cookies by the top-level site only.
  if (scope?.partitionKey?.topLevelSite) {
    details.partitionKey = { topLevelSite: scope.partitionKey.topLevelSite };
  }

  try {
    const removed = await chrome.cookies.remove(details);
    if (!removed) {
      return { ok: false, error: 'Cookie not found.' };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: toErrorMessage(error) };
  }
}

/**
 * Removes cookies one by one, carrying each cookie's own domain / path /
 * partition key, and aggregates the outcome instead of aborting on the first
 * failure. Returns counts plus per-cookie failure reasons for the UI.
 */
export async function removeCookies(
  cookies: ReadonlyArray<DisplayCookie>,
  url: string,
): Promise<CookieBulkRemoveResult> {
  const failures: CookieRemovalFailure[] = [];
  let removed = 0;

  for (const cookie of cookies) {
    const result = await removeCookie(
      url,
      cookie.name,
      cookie.storeId || undefined,
      {
        domain: cookie.domain,
        path: cookie.path,
        secure: cookie.secure,
        partitionKey: cookie.partitionKey,
      },
    );
    if (result.ok) {
      removed += 1;
    } else {
      failures.push({ cookie, error: result.error });
    }
  }

  return { removed, failed: failures.length, failures };
}

export function isValidCookieDomain(domain: string): boolean {
  const normalized = domain.trim().replace(/^\./, '');
  if (!normalized || normalized.length > 253) return false;

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(normalized)) {
    return normalized
      .split('.')
      .every((part) => Number(part) >= 0 && Number(part) <= 255);
  }

  return /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(
    normalized,
  );
}

export function isValidCookiePath(path: string): boolean {
  return path.startsWith('/');
}

export function isValidExpirationDate(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

export function normalizeCookiePath(path: string): string {
  const trimmed = path.trim();
  return trimmed || '/';
}

export function normalizeCookieDomain(domain: string): string {
  return domain.trim().replace(/^\./, '').toLowerCase();
}

/**
 * Normalizes a domain coming from an import file: case-insensitive, no
 * trailing dots, while keeping the leading dot that marks a domain cookie.
 */
export function normalizeImportDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/\.+$/, '');
}

/**
 * Builds a URL whose host/path match the target cookie. The active tab URL is
 * reused when its host domain-matches the cookie domain, otherwise the URL is
 * derived from the cookie domain/path (needed when creating or moving a cookie).
 */
export function resolveCookieSetUrl(
  url: string | null,
  domain: string,
  path: string,
  secure: boolean,
): string {
  if (url) {
    try {
      const parsed = new URL(url);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        hostMatchesDomain(parsed.hostname, domain)
      ) {
        return parsed.href;
      }
    } catch {
      // Fall through to the derived URL.
    }
  }

  return buildCookieUrl(domain, path, secure);
}

function buildCookieUrl(
  domain: string,
  path: string,
  secure: boolean,
): string {
  const host = normalizeCookieDomain(domain);
  const scheme = secure ? 'https' : 'http';
  const normalizedPath = normalizeCookiePath(path);
  return `${scheme}://${host}${normalizedPath}`;
}

/**
 * Builds a URL from a cookie's own domain/path. Unlike `resolveCookieSetUrl`
 * this always uses the cookie path, which matters for `chrome.cookies.remove`
 * (removal has no explicit path field and identifies cookies by URL path).
 */
export function buildCookieScopeUrl(
  domain: string,
  path: string,
  secure: boolean,
): string {
  return buildCookieUrl(domain, path, secure);
}

function hostMatchesDomain(host: string, domain: string): boolean {
  const normalizedHost = host.toLowerCase();
  const normalizedDomain = normalizeCookieDomain(domain);
  return (
    normalizedHost === normalizedDomain ||
    normalizedHost.endsWith(`.${normalizedDomain}`)
  );
}

export function toErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}
