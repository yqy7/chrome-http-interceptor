/**
 * Local persistence for the cookie guard (protection snapshots, block filters,
 * recent events and counters). All data stays in `chrome.storage.local`.
 */

import {
  createCookieGuardId,
  type CookieFilter,
  type CookieFilterMatch,
  type CookieGuardEvent,
  type CookieGuardStats,
  type CookieProtection,
  type CookieProtectionSnapshot,
  type CookieSameSiteValue,
} from './protection';

export const COOKIE_PROTECTION_KEY = 'cookie_protection_v1';
export const COOKIE_FILTERS_KEY = 'cookie_filters_v1';
export const COOKIE_GUARD_EVENTS_KEY = 'cookie_guard_events_v1';
export const COOKIE_GUARD_STATS_KEY = 'cookie_guard_stats_v1';

/** Events are kept newest-first; only the 50 most recent are stored. */
export const MAX_COOKIE_GUARD_EVENTS = 50;

let writeQueue: Promise<unknown> = Promise.resolve();

/** Serializes read-modify-write cycles from any extension context. */
function serialize<T>(task: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(task, task);
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isSameSite(value: unknown): value is CookieSameSiteValue {
  return (
    value === 'no_restriction' ||
    value === 'lax' ||
    value === 'strict' ||
    value === 'unspecified'
  );
}

function readSnapshot(value: unknown): CookieProtectionSnapshot | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.value !== 'string' ||
    typeof value.httpOnly !== 'boolean' ||
    typeof value.secure !== 'boolean' ||
    !isSameSite(value.sameSite)
  ) {
    return null;
  }
  return {
    value: value.value,
    httpOnly: value.httpOnly,
    secure: value.secure,
    sameSite: value.sameSite,
    expirationDate:
      typeof value.expirationDate === 'number' ? value.expirationDate : null,
  };
}

function readProtection(value: unknown): CookieProtection | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.domain !== 'string' ||
    typeof value.path !== 'string' ||
    typeof value.createdAt !== 'number'
  ) {
    return null;
  }
  const snapshot = readSnapshot(value.snapshot);
  if (!snapshot) return null;

  const protection: CookieProtection = {
    id: value.id,
    name: value.name,
    domain: value.domain,
    path: value.path,
    snapshot,
    createdAt: value.createdAt,
  };

  if (
    isRecord(value.partitionKey) &&
    typeof value.partitionKey.topLevelSite === 'string' &&
    value.partitionKey.topLevelSite.trim()
  ) {
    protection.partitionKey = {
      topLevelSite: value.partitionKey.topLevelSite,
    };
  }

  return protection;
}

function readMatch(value: unknown): CookieFilterMatch {
  if (!isRecord(value)) return {};
  const match: CookieFilterMatch = {};
  for (const key of [
    'domain',
    'nameExact',
    'nameContains',
    'valueContains',
    'valueRegex',
  ] as const) {
    const field = value[key];
    if (typeof field === 'string' && field.trim()) {
      match[key] = field;
    }
  }
  return match;
}

function readFilter(value: unknown): CookieFilter | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.createdAt !== 'number'
  ) {
    return null;
  }

  const filter: CookieFilter = {
    id: value.id,
    enabled: value.enabled !== false,
    name: value.name,
    match: readMatch(value.match),
    createdAt: value.createdAt,
  };
  if (typeof value.hitCount === 'number' && value.hitCount >= 0) {
    filter.hitCount = value.hitCount;
  }
  if (typeof value.lastHitAt === 'number' && value.lastHitAt > 0) {
    filter.lastHitAt = value.lastHitAt;
  }
  return filter;
}

function readEvent(value: unknown): CookieGuardEvent | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== 'string' ||
    typeof value.time !== 'number' ||
    typeof value.domain !== 'string' ||
    typeof value.name !== 'string' ||
    (value.action !== 'restored' && value.action !== 'blocked')
  ) {
    return null;
  }
  return {
    id: value.id,
    time: value.time,
    action: value.action,
    domain: value.domain,
    name: value.name,
  };
}

async function readArray<T>(
  key: string,
  reader: (value: unknown) => T | null,
): Promise<T[]> {
  const result = await chrome.storage.local.get(key);
  const raw = result[key];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => reader(entry))
    .filter((entry): entry is T => entry !== null);
}

export async function getCookieProtections(): Promise<CookieProtection[]> {
  return readArray(COOKIE_PROTECTION_KEY, readProtection);
}

export async function addCookieProtection(
  protection: CookieProtection,
): Promise<void> {
  await serialize(async () => {
    const current = await getCookieProtections();
    if (current.some((entry) => entry.id === protection.id)) return;
    await chrome.storage.local.set({
      [COOKIE_PROTECTION_KEY]: [...current, protection],
    });
  });
}

export async function removeCookieProtection(id: string): Promise<void> {
  await serialize(async () => {
    const current = await getCookieProtections();
    const next = current.filter((entry) => entry.id !== id);
    if (next.length !== current.length) {
      await chrome.storage.local.set({ [COOKIE_PROTECTION_KEY]: next });
    }
  });
}

export async function getCookieFilters(): Promise<CookieFilter[]> {
  return readArray(COOKIE_FILTERS_KEY, readFilter);
}

export async function addCookieFilter(filter: CookieFilter): Promise<void> {
  await serialize(async () => {
    const current = await getCookieFilters();
    if (current.some((entry) => entry.id === filter.id)) return;
    await chrome.storage.local.set({
      [COOKIE_FILTERS_KEY]: [...current, filter],
    });
  });
}

export type CookieFilterPatch = Partial<
  Pick<CookieFilter, 'name' | 'enabled' | 'match'>
>;

export async function updateCookieFilter(
  id: string,
  patch: CookieFilterPatch,
): Promise<void> {
  await serialize(async () => {
    const current = await getCookieFilters();
    let changed = false;
    const next = current.map((entry) => {
      if (entry.id !== id) return entry;
      changed = true;
      return {
        ...entry,
        ...patch,
        id: entry.id,
        createdAt: entry.createdAt,
        hitCount: entry.hitCount,
        lastHitAt: entry.lastHitAt,
      };
    });
    if (changed) {
      await chrome.storage.local.set({ [COOKIE_FILTERS_KEY]: next });
    }
  });
}

export async function removeCookieFilter(id: string): Promise<void> {
  await serialize(async () => {
    const current = await getCookieFilters();
    const next = current.filter((entry) => entry.id !== id);
    if (next.length !== current.length) {
      await chrome.storage.local.set({ [COOKIE_FILTERS_KEY]: next });
    }
  });
}

export async function recordCookieFilterHit(
  id: string,
  time: number = Date.now(),
): Promise<void> {
  await serialize(async () => {
    const current = await getCookieFilters();
    let changed = false;
    const next = current.map((entry) => {
      if (entry.id !== id) return entry;
      changed = true;
      return {
        ...entry,
        hitCount: (entry.hitCount ?? 0) + 1,
        lastHitAt: time,
      };
    });
    if (changed) {
      await chrome.storage.local.set({ [COOKIE_FILTERS_KEY]: next });
    }
  });
}

export async function getCookieGuardEvents(): Promise<CookieGuardEvent[]> {
  return readArray(COOKIE_GUARD_EVENTS_KEY, readEvent);
}

export async function getCookieGuardStats(): Promise<CookieGuardStats> {
  const result = await chrome.storage.local.get(COOKIE_GUARD_STATS_KEY);
  const raw = result[COOKIE_GUARD_STATS_KEY];
  if (!isRecord(raw)) return { restored: 0, blocked: 0 };
  return {
    restored: typeof raw.restored === 'number' ? raw.restored : 0,
    blocked: typeof raw.blocked === 'number' ? raw.blocked : 0,
  };
}

/**
 * Appends one event (newest first, capped) and bumps the matching counter in a
 * single serialized write. Cookie values are never stored.
 */
export async function recordCookieGuardEvent(
  event: Omit<CookieGuardEvent, 'id'>,
): Promise<void> {
  await serialize(async () => {
    const [events, stats] = await Promise.all([
      getCookieGuardEvents(),
      getCookieGuardStats(),
    ]);
    const withId: CookieGuardEvent = {
      ...event,
      id: createCookieGuardId(),
    };
    const nextEvents = [withId, ...events].slice(0, MAX_COOKIE_GUARD_EVENTS);
    const nextStats: CookieGuardStats = {
      restored: stats.restored + (event.action === 'restored' ? 1 : 0),
      blocked: stats.blocked + (event.action === 'blocked' ? 1 : 0),
    };
    await chrome.storage.local.set({
      [COOKIE_GUARD_EVENTS_KEY]: nextEvents,
      [COOKIE_GUARD_STATS_KEY]: nextStats,
    });
  });
}
