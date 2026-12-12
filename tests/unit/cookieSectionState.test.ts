import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COOKIE_SECTION_STATE,
  readCookieSectionState,
  writeCookieSectionState,
} from '@/core/devtools/cookieSections';

describe('cookie section collapse state', () => {
  it('defaults both sections to expanded for missing or corrupt data', () => {
    for (const raw of [undefined, null, 42, 'expanded', [], false]) {
      expect(readCookieSectionState(raw)).toEqual({
        request: true,
        page: true,
      });
    }
    expect(DEFAULT_COOKIE_SECTION_STATE).toEqual({ request: true, page: true });
  });

  it('keeps valid booleans and fills missing fields with expanded', () => {
    expect(readCookieSectionState({ request: false, page: true })).toEqual({
      request: false,
      page: true,
    });
    expect(readCookieSectionState({ request: false })).toEqual({
      request: false,
      page: true,
    });
    expect(readCookieSectionState({ page: false })).toEqual({
      request: true,
      page: false,
    });
    expect(readCookieSectionState({ request: 'no', page: 1 })).toEqual({
      request: true,
      page: true,
    });
  });

  it('updates only the targeted section without mutating the input', () => {
    const current = { request: true, page: true };
    const next = writeCookieSectionState(current, 'request', false);
    expect(next).toEqual({ request: false, page: true });
    expect(current).toEqual({ request: true, page: true });
    expect(writeCookieSectionState(next, 'page', false)).toEqual({
      request: false,
      page: false,
    });
    expect(writeCookieSectionState(next, 'request', true)).toEqual({
      request: true,
      page: true,
    });
  });
});
