/**
 * Collapse state for the DevTools cookie panel sections. Persisted separately
 * from the app config so the DevTools panel can remember it without touching
 * the interception rules.
 */
export const COOKIE_SECTIONS_STORAGE_KEY = 'devtools_cookie_sections_v1';

export type CookieSectionId = 'request' | 'page';

export interface CookieSectionState {
  /** "Cookies sent by this request" section. */
  request: boolean;
  /** "Page cookies" section. */
  page: boolean;
}

/** Both sections start expanded. */
export const DEFAULT_COOKIE_SECTION_STATE: CookieSectionState = Object.freeze({
  request: true,
  page: true,
});

/**
 * Normalizes a persisted value into a complete state. Missing fields, corrupt
 * values, and non-boolean flags fall back to the default (expanded).
 */
export function readCookieSectionState(raw: unknown): CookieSectionState {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_COOKIE_SECTION_STATE };
  }
  const record = raw as Record<string, unknown>;
  return {
    request:
      typeof record.request === 'boolean'
        ? record.request
        : DEFAULT_COOKIE_SECTION_STATE.request,
    page:
      typeof record.page === 'boolean'
        ? record.page
        : DEFAULT_COOKIE_SECTION_STATE.page,
  };
}

/** Returns a new state with one section's expanded flag updated. */
export function writeCookieSectionState(
  current: CookieSectionState,
  section: CookieSectionId,
  expanded: boolean,
): CookieSectionState {
  return {
    ...readCookieSectionState(current),
    [section]: expanded,
  };
}
