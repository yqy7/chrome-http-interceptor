import type { DisplayCookie } from './index';

/** `a=1; b=2` — the exact payload of a `Cookie:` request header. */
export function formatCookieHeader(
  cookies: ReadonlyArray<Pick<DisplayCookie, 'name' | 'value'>>,
): string {
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
}

/** Pretty JSON export with the fields a developer needs for debugging. */
export function formatCookiesAsJson(cookies: ReadonlyArray<DisplayCookie>): string {
  return JSON.stringify(
    cookies.map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      domain: cookie.domain,
      path: cookie.path,
      expirationDate: cookie.expirationDate,
      session: cookie.session,
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      sameSite: cookie.sameSite,
      hostOnly: cookie.hostOnly,
    })),
    null,
    2,
  );
}

/** `curl -b 'a=1; b=2' <url>` — ready to paste into a terminal. */
export function formatCookiesAsCurl(
  cookies: ReadonlyArray<Pick<DisplayCookie, 'name' | 'value'>>,
  url: string,
): string {
  return `curl -b ${shellQuote(formatCookieHeader(cookies))} ${url}`;
}

/** Session cookie label or a deterministic UTC timestamp. */
export function formatExpiry(
  cookie: Pick<DisplayCookie, 'session' | 'expirationDate'>,
  sessionLabel = 'Session',
): string {
  if (cookie.session || cookie.expirationDate === null) return sessionLabel;
  const date = new Date(cookie.expirationDate * 1000);
  if (Number.isNaN(date.getTime())) return sessionLabel;
  return `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

/** Collapses long values while keeping the result exactly `maxLength` chars. */
export function truncateCookieValue(value: string, maxLength = 80): string {
  if (maxLength <= 0) return '';
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1)}…`;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}
