/**
 * Frame enumeration for the cookie source picker.
 *
 * Content scripts registered with `allFrames: true` report their `location.href`
 * to the background (keyed by `sender.tab.id` / `sender.frameId`). These pure
 * helpers group the reported frames by origin so the Popup and the DevTools
 * panel can scope cookie queries to the top page or to any embedded iframe.
 *
 * Nothing here touches the `chrome.*` API, which keeps it unit-testable.
 */

export const FRAME_MSG_REPORT = 'frame-report';
export const FRAME_MSG_SCAN = 'frame-scan';
export const FRAME_MSG_GET = 'get-frames';

/** A frame report older than this is dropped when answering `get-frames`. */
export const FRAME_STALE_TTL_MS = 60_000;
/** How long `get-frames` waits for live `frame-scan` replies before answering. */
export const FRAME_SCAN_WAIT_MS = 150;

export interface FrameInfo {
  frameId: number;
  url: string;
  /** Epoch milliseconds when the frame last reported its URL. */
  updatedAt: number;
}

export interface FrameOrigin {
  /** `https://host[:port]` (URL.origin). */
  origin: string;
  /** Display host, including a non-default port. */
  host: string;
  /** True for the top-level page origin. */
  isTopLevel: boolean;
  /** True when the iframe's registrable site differs from the top page's. */
  isCrossSite: boolean;
  /** Frame ids that live under this origin. */
  frameIds: number[];
  /** A real frame URL used for `chrome.cookies.getAll({ url })`. */
  sampleUrl: string;
}

function parseHttpUrl(raw: string | null | undefined): URL | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Common multi-label public suffixes. A full public-suffix list is overkill for
 * a UI badge, but handling the frequent cases keeps `example.co.uk` from being
 * reduced to `co.uk` and flagged as cross-site against its own subdomains.
 */
const MULTI_LABEL_SUFFIXES = new Set([
  'ac.uk',
  'co.il',
  'co.in',
  'co.jp',
  'co.kr',
  'co.nz',
  'co.uk',
  'co.za',
  'com.au',
  'com.br',
  'com.cn',
  'com.hk',
  'com.mx',
  'com.ru',
  'com.sg',
  'com.tr',
  'com.tw',
  'edu.cn',
  'gov.cn',
  'gov.uk',
  'net.cn',
  'org.cn',
  'org.uk',
]);

/** Returns the registrable site (eTLD+1 approximation) of a hostname. */
export function getSiteKey(hostname: string): string {
  const host = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!host) return '';

  // IPv4 / IPv6 literals have no registrable site: use the whole host.
  if (host.startsWith('[') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return host;
  }

  const parts = host.split('.');
  if (parts.length <= 2) return host;

  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_LABEL_SUFFIXES.has(lastTwo)) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function isCrossSiteOrigin(
  url: URL,
  topOrigin: string | null,
  topSite: string | null,
): boolean {
  if (topOrigin === null || topSite === null) return false;
  if (url.origin === topOrigin) return false;
  return getSiteKey(url.hostname) !== topSite;
}

/**
 * Groups reported frames by origin. The top-level origin always comes first;
 * remaining origins are sorted by host. Frames with non-http(s) or invalid URLs
 * are skipped. When `topLevelUrl` is a valid web URL but no frame reported the
 * top document yet, a synthetic top-level entry is still returned.
 */
export function groupFramesByOrigin(
  frames: ReadonlyArray<FrameInfo>,
  topLevelUrl: string | null | undefined,
): FrameOrigin[] {
  const top = parseHttpUrl(topLevelUrl);
  const topOrigin = top?.origin ?? null;
  const topSite = top ? getSiteKey(top.hostname) : null;
  const byOrigin = new Map<string, FrameOrigin>();

  if (top) {
    byOrigin.set(top.origin, {
      origin: top.origin,
      host: top.host,
      isTopLevel: true,
      isCrossSite: false,
      frameIds: [],
      sampleUrl: top.href,
    });
  }

  for (const frame of frames) {
    const url = parseHttpUrl(frame.url);
    if (!url) continue;

    const existing = byOrigin.get(url.origin);
    if (existing) {
      if (!existing.frameIds.includes(frame.frameId)) {
        existing.frameIds.push(frame.frameId);
      }
      // Keep the top page URL for the top origin; for other origins use a
      // current URL from the group so iframe navigations keep matching
      // path-scoped cookies.
      if (!existing.isTopLevel) {
        existing.sampleUrl = url.href;
      }
      continue;
    }

    byOrigin.set(url.origin, {
      origin: url.origin,
      host: url.host,
      isTopLevel: url.origin === topOrigin,
      isCrossSite: isCrossSiteOrigin(url, topOrigin, topSite),
      frameIds: [frame.frameId],
      sampleUrl: url.href,
    });
  }

  return [...byOrigin.values()].sort((a, b) => {
    if (a.isTopLevel !== b.isTopLevel) return a.isTopLevel ? -1 : 1;
    const byHost = a.host.localeCompare(b.host);
    return byHost !== 0 ? byHost : a.origin.localeCompare(b.origin);
  });
}

/** Drops reports older than `ttlMs`; reports with an invalid timestamp go too. */
export function pruneStaleFrames(
  frames: ReadonlyArray<FrameInfo>,
  now: number,
  ttlMs: number,
): FrameInfo[] {
  return frames.filter(
    (frame) =>
      Number.isFinite(frame.updatedAt) &&
      Number.isFinite(now) &&
      now - frame.updatedAt <= ttlMs,
  );
}

/**
 * Picks the origin matching `preferredOrigin` when present, otherwise the
 * top-level origin, otherwise the first entry. Returns `null` for no frames.
 */
export function pickFrameOrigin(
  frames: ReadonlyArray<FrameOrigin>,
  preferredOrigin: string | null | undefined,
): FrameOrigin | null {
  if (frames.length === 0) return null;

  const preferred = preferredOrigin?.trim();
  if (preferred) {
    const match = frames.find(
      (frame) => frame.origin === preferred || frame.origin === `${preferred}/`,
    );
    if (match) return match;
  }

  return frames.find((frame) => frame.isTopLevel) ?? frames[0] ?? null;
}
