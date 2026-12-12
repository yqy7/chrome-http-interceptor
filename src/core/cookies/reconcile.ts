/**
 * Pure helpers for reconciling the cookies a request actually sent against the
 * cookies currently held in the browser's cookie store.
 *
 * These functions never touch `chrome.*`: the DevTools panel feeds them the
 * parsed `Cookie` request header, the result of `chrome.cookies.getAll`, and a
 * request context, which keeps every branch unit-testable.
 */

import { matchesRule } from '@/core/matcher';
import type { DisplayCookie } from './index';
import type { InterceptResourceType, InterceptRule } from '@/types/rule';

export interface CookiePair {
  name: string;
  value: string;
}

export type CookieReconcileStatus = 'match' | 'stale' | 'missing' | 'extra';

export type CookieIssueReason =
  | 'expired'
  | 'secure-only'
  | 'same-site'
  | 'partitioned'
  | 'path-mismatch'
  | 'domain-mismatch'
  | 'not-sent';

export interface CookieRequestContext {
  /** URL of the request whose `Cookie` header is being reconciled. */
  url?: string;
  /** Top-level document URL, used for SameSite and CHIPS partition checks. */
  siteUrl?: string;
  /** True for document navigations; SameSite=Lax cookies may then be sent. */
  isTopLevelNavigation?: boolean;
  /** Current time in milliseconds. Defaults to `Date.now()`. */
  now?: number;
}

export interface ReconciledCookie {
  name: string;
  sentValue: string | null;
  storedValue: string | null;
  status: CookieReconcileStatus;
  /** Structured explanation for missing / stale cookies. Empty when healthy. */
  reasons: CookieIssueReason[];
  sent: CookiePair | null;
  /** Stored cookie that matched the sent name, when one exists. */
  stored: DisplayCookie | null;
}

export interface CookieRuleRequest {
  url: string;
  method: string;
  resourceType?: InterceptResourceType;
}

export interface CookieRuleModification {
  ruleId: string;
  ruleName: string;
  action: 'set' | 'append' | 'remove';
}

const COOKIE_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/**
 * Parses the payload of a `Cookie:` request header (`a=1; b=2`) into pairs.
 *
 * - Extra whitespace around fragments, names and values is ignored.
 * - Values wrapped in double quotes are unquoted (semicolons inside quotes are
 *   preserved because the header is split outside quotes only).
 * - Empty values are kept (`a=` → `{ name: 'a', value: '' }`).
 * - Duplicate names keep the first position but the last value wins.
 * - Fragments without `=` or with an invalid name are skipped.
 */
export function parseCookieHeader(value: string): CookiePair[] {
  const pairs: CookiePair[] = [];
  if (typeof value !== 'string' || value.trim() === '') return pairs;

  const positionByName = new Map<string, number>();

  for (const fragment of splitCookieFragments(value)) {
    const trimmed = fragment.trim();
    if (!trimmed) continue;

    const separator = trimmed.indexOf('=');
    if (separator < 0) continue;

    const name = trimmed.slice(0, separator).trim();
    if (!COOKIE_NAME_RE.test(name)) continue;

    const parsedValue = unquoteCookieValue(
      trimmed.slice(separator + 1).trim(),
    );

    const existing = positionByName.get(name);
    if (existing === undefined) {
      positionByName.set(name, pairs.length);
      pairs.push({ name, value: parsedValue });
    } else {
      // Later duplicates override the value but keep the first position.
      pairs[existing] = { name, value: parsedValue };
    }
  }

  return pairs;
}

/**
 * Explains why a stored cookie may not have been attached to a request.
 * Returns an empty array when nothing in the context disqualifies the cookie.
 */
export function diagnoseCookieIneligibility(
  cookie: DisplayCookie,
  context: CookieRequestContext = {},
): CookieIssueReason[] {
  const reasons: CookieIssueReason[] = [];
  const now = context.now ?? Date.now();

  if (
    cookie.expirationDate !== null &&
    cookie.expirationDate * 1000 <= now
  ) {
    reasons.push('expired');
  }

  const requestUrl = parseHttpUrl(context.url);
  if (requestUrl) {
    const secureRequest =
      requestUrl.protocol === 'https:' || requestUrl.protocol === 'wss:';
    if (cookie.secure && !secureRequest) reasons.push('secure-only');
    if (!cookieDomainMatches(cookie, requestUrl.hostname)) {
      reasons.push('domain-mismatch');
    }
    if (!cookiePathMatches(cookie.path, requestUrl.pathname || '/')) {
      reasons.push('path-mismatch');
    }
  }

  const requestSite = siteKey(context.url);
  const frameSite = siteKey(context.siteUrl) ?? requestSite;
  const crossSite =
    requestSite !== undefined &&
    frameSite !== undefined &&
    requestSite !== frameSite;

  if (crossSite) {
    if (cookie.sameSite === 'strict') {
      reasons.push('same-site');
    } else if (
      cookie.sameSite === 'lax' &&
      !context.isTopLevelNavigation
    ) {
      reasons.push('same-site');
    }
  }

  if (cookie.partitionKey) {
    const partitionSite = siteKey(cookie.partitionKey.topLevelSite);
    if (partitionSite && frameSite && partitionSite !== frameSite) {
      reasons.push('partitioned');
    }
  }

  return reasons;
}

/**
 * Compares sent cookies with stored cookies, producing one entry per sent
 * cookie followed by one entry per stored cookie that was not sent.
 *
 * When several stored cookies share a name (for example an unpartitioned and a
 * partitioned twin), the first eligible one is matched against the header and
 * the remaining twins surface as `missing` so the partition mismatch is obvious.
 */
export function reconcileRequestCookies(
  sent: ReadonlyArray<CookiePair>,
  stored: ReadonlyArray<DisplayCookie>,
  context: CookieRequestContext = {},
): ReconciledCookie[] {
  const entries: ReconciledCookie[] = [];
  const usedStored = new Set<number>();

  for (const pair of sent) {
    const candidateIndex = pickStoredCandidate(pair.name, stored, usedStored, context);

    if (candidateIndex === null) {
      entries.push({
        name: pair.name,
        sentValue: pair.value,
        storedValue: null,
        status: 'extra',
        reasons: [],
        sent: pair,
        stored: null,
      });
      continue;
    }

    usedStored.add(candidateIndex);
    const storedCookie = stored[candidateIndex];
    if (!storedCookie) continue;
    const isMatch = pair.value === storedCookie.value;
    entries.push({
      name: pair.name,
      sentValue: pair.value,
      storedValue: storedCookie.value,
      status: isMatch ? 'match' : 'stale',
      // A matching value was demonstrably sent, so eligibility diagnostics
      // (which describe the *current* context) would be contradictory here.
      reasons: isMatch ? [] : diagnoseCookieIneligibility(storedCookie, context),
      sent: pair,
      stored: storedCookie,
    });
  }

  stored.forEach((cookie, index) => {
    if (usedStored.has(index)) return;
    const reasons = diagnoseCookieIneligibility(cookie, context);
    entries.push({
      name: cookie.name,
      sentValue: null,
      storedValue: cookie.value,
      status: 'missing',
      reasons: reasons.length > 0 ? reasons : ['not-sent'],
      sent: null,
      stored: cookie,
    });
  });

  return entries;
}

/**
 * Returns every request-header modification that touches `Cookie` for rules
 * matching this request. One entry per rule and action, in rule order.
 */
export function detectCookieRuleModifications(
  request: CookieRuleRequest,
  rules: ReadonlyArray<InterceptRule>,
): CookieRuleModification[] {
  const modifications: CookieRuleModification[] = [];
  const seen = new Set<string>();

  for (const rule of rules) {
    if (!matchesRule(request.url, request.method, rule, request.resourceType)) {
      continue;
    }

    for (const header of rule.requestModify?.headers ?? []) {
      if (header.name.trim().toLowerCase() !== 'cookie') continue;
      const key = `${rule.id}::${header.op}`;
      if (seen.has(key)) continue;
      seen.add(key);
      modifications.push({
        ruleId: rule.id,
        ruleName: rule.name,
        action: header.op,
      });
    }
  }

  return modifications;
}

/** RFC 6265 path-match: exact match, or a prefix followed by `/`. */
export function cookiePathMatches(
  cookiePath: string,
  requestPath: string,
): boolean {
  const path = cookiePath.trim() || '/';
  if (path === '/') return true;
  const target = requestPath || '/';
  if (target === path) return true;
  if (!target.startsWith(path)) return false;
  return path.endsWith('/') || target.charAt(path.length) === '/';
}

/** Host-only cookies need an exact host; domain cookies also match subdomains. */
export function cookieDomainMatches(
  cookie: Pick<DisplayCookie, 'domain' | 'hostOnly'>,
  hostname: string,
): boolean {
  const domain = cookie.domain.trim().replace(/^\./, '').toLowerCase();
  const host = hostname.trim().toLowerCase();
  if (!domain || !host) return false;
  if (cookie.hostOnly) return host === domain;
  return host === domain || host.endsWith(`.${domain}`);
}

function pickStoredCandidate(
  name: string,
  stored: ReadonlyArray<DisplayCookie>,
  usedStored: ReadonlySet<number>,
  context: CookieRequestContext,
): number | null {
  let firstMatch: number | null = null;
  let firstEligible: number | null = null;

  for (let index = 0; index < stored.length; index += 1) {
    const cookie = stored[index];
    if (!cookie || usedStored.has(index) || cookie.name !== name) continue;
    if (firstMatch === null) firstMatch = index;
    if (
      firstEligible === null &&
      diagnoseCookieIneligibility(cookie, context).length === 0
    ) {
      firstEligible = index;
    }
  }

  return firstEligible ?? firstMatch;
}

function splitCookieFragments(header: string): string[] {
  const fragments: string[] = [];
  let current = '';
  let inQuotes = false;
  let escaped = false;

  for (const char of header) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (inQuotes && char === '\\') {
      current += char;
      escaped = true;
      continue;
    }
    if (char === '"') {
      inQuotes = !inQuotes;
      current += char;
      continue;
    }
    if (char === ';' && !inQuotes) {
      fragments.push(current);
      current = '';
      continue;
    }
    current += char;
  }

  fragments.push(current);
  return fragments;
}

function unquoteCookieValue(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\(["\\])/g, '$1');
  }
  return value;
}

function parseHttpUrl(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/**
 * Schemeful site used for SameSite / CHIPS comparisons. This collapses
 * subdomains to the registrable domain with a pragmatic last-two-labels rule;
 * exact PSL awareness is unnecessary for a diagnostic hint.
 */
function siteKey(raw: string | undefined): string | undefined {
  const url = parseHttpUrl(raw);
  if (!url) return undefined;
  const host = url.hostname.toLowerCase();
  return `${url.protocol}//${registrableHost(host)}`;
}

function registrableHost(host: string): string {
  if (
    host === 'localhost' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(':')
  ) {
    return host;
  }
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return host;
  return parts.slice(-2).join('.');
}
