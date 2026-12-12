import type {
  CookieSameSite,
  DisplayCookie,
  DisplayCookiePartitionKey,
} from './index';
import {
  isValidCookieDomain,
  normalizeCookiePath,
  normalizeImportDomain,
} from './index';

export type CookieFileFormat = 'json' | 'netscape' | 'pairs';

export type CookieParseErrorReason =
  | 'invalidJson'
  | 'invalidEntry'
  | 'invalidLine'
  | 'missingName'
  | 'missingDomain'
  | 'invalidDomain'
  | 'invalidExpiry'
  | 'invalidPartitionKey';

/** JSON element shape compatible with EditThisCookie / Cookie-Editor exports. */
export interface CookieExportRecord {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  session: boolean;
  expirationDate?: number;
  sameSite: CookieSameSite;
  hostOnly: boolean;
  storeId: string;
  partitionKey?: DisplayCookiePartitionKey;
}

export interface CookieParseProblem {
  /** 1-based line number for text formats, item index for JSON arrays. */
  line: number;
  reason: CookieParseErrorReason;
  raw: string;
}

export interface ParsedCookieEntry {
  name: string;
  value: string;
  /** Empty only for `name=value` pairs; the caller may apply the active host. */
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  session: boolean;
  expirationDate?: number;
  sameSite: CookieSameSite;
  hostOnly?: boolean;
  storeId?: string;
  partitionKey?: DisplayCookiePartitionKey;
}

export interface CookieParseResult {
  format: CookieFileFormat | null;
  entries: ParsedCookieEntry[];
  problems: CookieParseProblem[];
}

export const NETSCAPE_HEADER = '# Netscape HTTP Cookie File';

/** Maps every `DisplayCookie` into the documented JSON export shape. */
export function toCookieExportRecord(cookie: DisplayCookie): CookieExportRecord {
  const record: CookieExportRecord = {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    session: cookie.session,
    sameSite: cookie.sameSite,
    hostOnly: cookie.hostOnly,
    storeId: cookie.storeId,
  };
  if (!cookie.session && cookie.expirationDate !== null) {
    record.expirationDate = cookie.expirationDate;
  }
  if (cookie.partitionKey) {
    record.partitionKey = { ...cookie.partitionKey };
  }
  return record;
}

/** Pretty JSON array compatible with common cookie-editor import formats. */
export function serializeCookiesAsJson(
  cookies: ReadonlyArray<DisplayCookie>,
): string {
  return JSON.stringify(cookies.map(toCookieExportRecord), null, 2);
}

/** Escapes tabs/newlines/backslashes so a value stays inside one text line. */
export function escapeNetscapeField(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\t/g, '\\t')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

/** Inverse of {@link escapeNetscapeField}. */
export function unescapeNetscapeField(value: string): string {
  return value.replace(/\\([\\trn])/g, (_match, char: string) => {
    switch (char) {
      case 't':
        return '\t';
      case 'r':
        return '\r';
      case 'n':
        return '\n';
      default:
        return '\\';
    }
  });
}

/**
 * Netscape cookie file: 7 tab-separated columns, `0` expiry for session
 * cookies. Values have tabs/newlines backslash-escaped.
 */
export function serializeCookiesAsNetscape(
  cookies: ReadonlyArray<DisplayCookie>,
): string {
  const lines = [NETSCAPE_HEADER];
  for (const cookie of cookies) {
    const includeSubdomains = cookie.hostOnly ? 'FALSE' : 'TRUE';
    const expiry =
      cookie.session || cookie.expirationDate === null
        ? 0
        : Math.max(0, Math.floor(cookie.expirationDate));
    lines.push(
      [
        cookie.domain,
        includeSubdomains,
        normalizeCookiePath(cookie.path),
        cookie.secure ? 'TRUE' : 'FALSE',
        String(expiry),
        escapeNetscapeField(cookie.name),
        escapeNetscapeField(cookie.value),
      ].join('\t'),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** `cookies-<hostname>-YYYYMMDD-HHmmss.(json|txt)` in local time. */
export function deriveCookieExportFilename(
  hostname: string,
  date: Date,
  format: 'json' | 'netscape',
): string {
  const host =
    hostname
      .trim()
      .toLowerCase()
      .replace(/^\./, '')
      .replace(/[^a-z0-9.-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'site';
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(
    date.getDate(),
  )}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(
    date.getSeconds(),
  )}`;
  return `cookies-${host}-${stamp}.${format === 'json' ? 'json' : 'txt'}`;
}

/** Detects the payload format. JSON > Netscape > `name=value` pairs. */
export function detectCookieFormat(text: string): CookieFileFormat | null {
  const trimmed = stripBom(text).trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) return 'json';

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (
    lines.some((line) => /^#\s*Netscape HTTP Cookie File/i.test(line)) ||
    lines.some((line) => countTabColumns(stripHttpOnlyPrefix(line)) >= 7)
  ) {
    return 'netscape';
  }
  if (lines.some((line) => line.includes('='))) return 'pairs';
  return null;
}

/** Parses JSON, Netscape or `name=value` text into importable entries. */
export function parseCookies(text: string): CookieParseResult {
  const format = detectCookieFormat(text);
  if (!format) {
    return {
      format: null,
      entries: [],
      problems: text.trim()
        ? [{ line: 1, reason: 'invalidLine', raw: firstLine(text) }]
        : [],
    };
  }

  switch (format) {
    case 'json':
      return { format, ...parseJsonCookies(stripBom(text)) };
    case 'netscape':
      return { format, ...parseNetscapeCookies(stripBom(text)) };
    case 'pairs':
      return { format, ...parsePairCookies(stripBom(text)) };
  }
}

function parseJsonCookies(text: string): {
  entries: ParsedCookieEntry[];
  problems: CookieParseProblem[];
} {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return {
      entries: [],
      problems: [{ line: 1, reason: 'invalidJson', raw: firstLine(text) }],
    };
  }

  let list: unknown[] | null = null;
  if (Array.isArray(data)) {
    list = data;
  } else if (
    isRecord(data) &&
    Array.isArray((data as { cookies?: unknown }).cookies)
  ) {
    list = (data as { cookies: unknown[] }).cookies;
  }

  if (!list) {
    return {
      entries: [],
      problems: [{ line: 1, reason: 'invalidJson', raw: firstLine(text) }],
    };
  }

  const entries: ParsedCookieEntry[] = [];
  const problems: CookieParseProblem[] = [];
  list.forEach((item, index) => {
    const parsed = parseJsonEntry(item);
    if (parsed.ok) {
      entries.push(parsed.entry);
    } else {
      problems.push({
        line: index + 1,
        reason: parsed.reason,
        raw: safeJson(item),
      });
    }
  });
  return { entries, problems };
}

type EntryResult =
  | { ok: true; entry: ParsedCookieEntry }
  | { ok: false; reason: CookieParseErrorReason };

function parseJsonEntry(item: unknown): EntryResult {
  if (!isRecord(item)) return { ok: false, reason: 'invalidEntry' };

  const name = typeof item.name === 'string' ? item.name.trim() : '';
  if (!name) return { ok: false, reason: 'missingName' };

  const rawDomain = typeof item.domain === 'string' ? item.domain : '';
  if (!rawDomain.trim()) return { ok: false, reason: 'missingDomain' };
  const domain = normalizeImportDomain(rawDomain);
  if (!isValidCookieDomain(domain)) {
    return { ok: false, reason: 'invalidDomain' };
  }

  const value =
    typeof item.value === 'string'
      ? item.value
      : item.value === undefined || item.value === null
        ? ''
        : String(item.value);
  const path =
    typeof item.path === 'string' && item.path.trim()
      ? normalizeCookiePath(item.path)
      : '/';

  const parsedExpiry = toExpirationDate(item.expirationDate);
  const session = item.session === true || parsedExpiry === undefined;

  let partitionKey: DisplayCookiePartitionKey | undefined;
  if (item.partitionKey !== undefined && item.partitionKey !== null) {
    const parsedPartition = parsePartitionKey(item.partitionKey);
    if (!parsedPartition) return { ok: false, reason: 'invalidPartitionKey' };
    partitionKey = parsedPartition;
  }

  const entry: ParsedCookieEntry = {
    name,
    value,
    domain,
    path,
    secure: item.secure === true,
    httpOnly: item.httpOnly === true,
    session,
    sameSite: normalizeSameSite(item.sameSite),
  };
  if (!session && parsedExpiry !== undefined) {
    entry.expirationDate = parsedExpiry;
  }
  if (typeof item.hostOnly === 'boolean') entry.hostOnly = item.hostOnly;
  if (typeof item.storeId === 'string' && item.storeId) {
    entry.storeId = item.storeId;
  }
  if (partitionKey) entry.partitionKey = partitionKey;
  return { ok: true, entry };
}

function parseNetscapeCookies(text: string): {
  entries: ParsedCookieEntry[];
  problems: CookieParseProblem[];
} {
  const entries: ParsedCookieEntry[] = [];
  const problems: CookieParseProblem[] = [];

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const lineNumber = index + 1;
    const line = rawLine.trimEnd();
    if (!line.trim()) return;

    let working = line;
    let httpOnly = false;
    if (/^#HttpOnly_/i.test(working)) {
      httpOnly = true;
      working = working.replace(/^#HttpOnly_/i, '');
    } else if (working.trimStart().startsWith('#')) {
      return;
    }

    const fields = working.split('\t');
    if (fields.length !== 7) {
      problems.push({
        line: lineNumber,
        reason: 'invalidLine',
        raw: line,
      });
      return;
    }

    const [rawDomain, includeSubdomains, rawPath, rawSecure, rawExpiry, rawName, rawValue] =
      fields as [string, string, string, string, string, string, string];

    const domain = normalizeImportDomain(rawDomain);
    if (!domain) {
      problems.push({ line: lineNumber, reason: 'missingDomain', raw: line });
      return;
    }
    if (!isValidCookieDomain(domain)) {
      problems.push({ line: lineNumber, reason: 'invalidDomain', raw: line });
      return;
    }

    const name = unescapeNetscapeField(rawName).trim();
    if (!name) {
      problems.push({ line: lineNumber, reason: 'missingName', raw: line });
      return;
    }

    const expiryNumber = Number(rawExpiry.trim());
    if (!Number.isFinite(expiryNumber)) {
      problems.push({ line: lineNumber, reason: 'invalidExpiry', raw: line });
      return;
    }
    const expiry =
      expiryNumber > 0 ? Math.max(0, Math.floor(expiryNumber)) : undefined;

    const entry: ParsedCookieEntry = {
      name,
      value: unescapeNetscapeField(rawValue),
      domain,
      path: normalizeCookiePath(rawPath),
      secure: rawSecure.trim().toUpperCase() === 'TRUE',
      httpOnly,
      session: expiry === undefined,
      sameSite: 'unspecified',
      hostOnly: includeSubdomains.trim().toUpperCase() !== 'TRUE',
    };
    if (expiry !== undefined) entry.expirationDate = expiry;
    entries.push(entry);
  });

  return { entries, problems };
}

function parsePairCookies(text: string): {
  entries: ParsedCookieEntry[];
  problems: CookieParseProblem[];
} {
  const entries: ParsedCookieEntry[] = [];
  const problems: CookieParseProblem[] = [];

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const lineNumber = index + 1;
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) return;

    const segments = line.split(';');
    for (const segment of segments) {
      const pair = segment.trim();
      if (!pair) continue;
      const equals = pair.indexOf('=');
      if (equals < 0) {
        problems.push({ line: lineNumber, reason: 'invalidLine', raw: pair });
        continue;
      }
      const name = pair.slice(0, equals).trim();
      const value = pair.slice(equals + 1).trim();
      if (!name) {
        problems.push({ line: lineNumber, reason: 'missingName', raw: pair });
        continue;
      }
      entries.push({
        name,
        value,
        domain: '',
        path: '/',
        secure: false,
        httpOnly: false,
        session: true,
        sameSite: 'unspecified',
        hostOnly: true,
      });
    }
  });

  return { entries, problems };
}

function parsePartitionKey(value: unknown): DisplayCookiePartitionKey | null {
  if (!isRecord(value)) return null;
  const rawSite = typeof value.topLevelSite === 'string' ? value.topLevelSite : '';
  const topLevelSite = normalizePartitionTopLevelSite(rawSite);
  if (!topLevelSite) return null;

  const key: DisplayCookiePartitionKey = { topLevelSite };
  if (typeof value.hasCrossSiteAncestor === 'boolean') {
    key.hasCrossSiteAncestor = value.hasCrossSiteAncestor;
  }
  return key;
}

/**
 * Validates a partition top-level site and normalizes it to a schemeful origin
 * (`https://example.com`). Returns `null` for non-http(s) or malformed input.
 */
export function normalizePartitionTopLevelSite(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  return parsed.origin;
}

function normalizeSameSite(value: unknown): CookieSameSite {
  if (typeof value !== 'string') return 'unspecified';
  switch (value.trim().toLowerCase()) {
    case 'lax':
      return 'lax';
    case 'strict':
      return 'strict';
    case 'none':
    case 'no_restriction':
    case 'no-restriction':
      return 'no_restriction';
    default:
      return 'unspecified';
  }
}

function toExpirationDate(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.floor(value);
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function stripHttpOnlyPrefix(line: string): string {
  return line.replace(/^#HttpOnly_/i, '');
}

function countTabColumns(line: string): number {
  return line.split('\t').length;
}

function firstLine(text: string): string {
  return text.split(/\r?\n/, 1)[0] ?? '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeJson(value: unknown): string {
  try {
    const serialized = JSON.stringify(value);
    return serialized.length > 200 ? `${serialized.slice(0, 199)}…` : serialized;
  } catch {
    return String(value);
  }
}
