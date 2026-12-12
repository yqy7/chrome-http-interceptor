import {
  buildCookieScopeUrl,
  isValidCookieDomain,
  normalizeImportDomain,
  normalizeCookiePath,
  toChromePartitionKey,
  toErrorMessage,
} from './index';
import type { ParsedCookieEntry } from './serialize';

export type ImportBuildErrorCode =
  | 'missingName'
  | 'missingDomain'
  | 'invalidDomain';

export type ImportFailureCode = ImportBuildErrorCode | 'chrome';

export interface ImportCookieFailure {
  entry: ParsedCookieEntry;
  code: ImportFailureCode;
  /** Raw browser error, only set for `code === 'chrome'`. */
  message?: string;
}

export interface ImportCookiesResult {
  imported: number;
  failed: number;
  failures: ImportCookieFailure[];
}

export type ImportSetDetailsResult =
  | { ok: true; details: chrome.cookies.SetDetails }
  | { ok: false; code: ImportBuildErrorCode };

/**
 * Pure conversion from a parsed import entry to `chrome.cookies.set` details.
 * The URL is derived from the entry's own domain/path — never from the active
 * tab — so an import can never target a different site by accident. Entries
 * without a domain (`name=value` pairs) use `fallbackDomain` and become
 * host-only cookies on that host.
 */
export function buildImportSetDetails(
  entry: ParsedCookieEntry,
  fallbackDomain?: string,
): ImportSetDetailsResult {
  const name = entry.name.trim();
  if (!name) return { ok: false, code: 'missingName' };

  const usesFallback = !entry.domain.trim();
  const rawDomain = usesFallback ? (fallbackDomain ?? '') : entry.domain;
  if (!rawDomain.trim()) return { ok: false, code: 'missingDomain' };

  const domain = normalizeImportDomain(rawDomain);
  if (!isValidCookieDomain(domain)) {
    return { ok: false, code: 'invalidDomain' };
  }

  const path = normalizeCookiePath(entry.path);
  // Chrome rejects partitioned cookies without Secure; imports often omit the
  // flag, so upgrade it instead of failing the whole entry.
  const secure = entry.secure || entry.partitionKey !== undefined;

  const details: chrome.cookies.SetDetails = {
    url: buildCookieScopeUrl(domain, path, secure),
    name,
    value: entry.value,
    path,
    secure,
    httpOnly: entry.httpOnly,
    sameSite: entry.sameSite,
  };

  const hostOnly = usesFallback ? true : entry.hostOnly === true;
  if (!hostOnly) details.domain = domain;

  if (!entry.session && entry.expirationDate !== undefined) {
    details.expirationDate = entry.expirationDate;
  }
  if (entry.storeId) details.storeId = entry.storeId;
  if (entry.partitionKey) {
    const partitionKey = toChromePartitionKey(entry.partitionKey);
    if (partitionKey) details.partitionKey = partitionKey;
  }

  return { ok: true, details };
}

/**
 * Writes parsed entries one by one. A rejected entry is recorded with its
 * reason and does not abort the remaining imports.
 */
export async function applyImportedCookies(
  entries: ReadonlyArray<ParsedCookieEntry>,
  fallbackDomain?: string,
): Promise<ImportCookiesResult> {
  const failures: ImportCookieFailure[] = [];
  let imported = 0;

  for (const entry of entries) {
    const built = buildImportSetDetails(entry, fallbackDomain);
    if (!built.ok) {
      failures.push({ entry, code: built.code });
      continue;
    }
    try {
      await chrome.cookies.set(built.details);
      imported += 1;
    } catch (error) {
      failures.push({
        entry,
        code: 'chrome',
        message: toErrorMessage(error),
      });
    }
  }

  return { imported, failed: failures.length, failures };
}
