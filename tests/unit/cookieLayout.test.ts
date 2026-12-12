import { describe, expect, it } from 'vitest';
import {
  COOKIE_SIDE_BY_SIDE_MIN_WIDTH,
  resolveCookieLayout,
} from '@/core/devtools/cookieLayout';

describe('resolveCookieLayout', () => {
  it('stacks the sections below the breakpoint', () => {
    expect(resolveCookieLayout(0)).toBe('stacked');
    expect(resolveCookieLayout(480)).toBe('stacked');
    expect(resolveCookieLayout(COOKIE_SIDE_BY_SIDE_MIN_WIDTH - 1)).toBe(
      'stacked',
    );
  });

  it('places the sections side by side at and above the breakpoint', () => {
    expect(resolveCookieLayout(COOKIE_SIDE_BY_SIDE_MIN_WIDTH)).toBe(
      'side-by-side',
    );
    expect(resolveCookieLayout(1024)).toBe('side-by-side');
    expect(resolveCookieLayout(1600)).toBe('side-by-side');
  });

  it('falls back to stacked for unmeasured or non-finite widths', () => {
    expect(resolveCookieLayout(Number.NaN)).toBe('stacked');
    expect(resolveCookieLayout(Number.POSITIVE_INFINITY)).toBe('stacked');
    expect(resolveCookieLayout(Number.NEGATIVE_INFINITY)).toBe('stacked');
  });
});
