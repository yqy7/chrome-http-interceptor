import { describe, expect, it } from 'vitest';
import {
  computeHelpTipPosition,
  HELP_TIP_GAP,
  HELP_TIP_VIEWPORT_MARGIN,
  type HelpTipGeometry,
} from '@/components/helpTipPosition';
import {
  COOKIE_FIELD_HINTS,
  COOKIE_HINT_FIELDS,
} from '@/entrypoints/popup/cookieFieldHints';
import { en } from '@/i18n/en';
import { zhCN } from '@/i18n/zh-CN';

const VIEWPORT = { viewportWidth: 390, viewportHeight: 500 };

function geometry(overrides: Partial<HelpTipGeometry> = {}): HelpTipGeometry {
  return {
    anchorLeft: 100,
    anchorRight: 114,
    anchorTop: 100,
    anchorBottom: 114,
    tipWidth: 200,
    tipHeight: 60,
    ...VIEWPORT,
    ...overrides,
  };
}

describe('computeHelpTipPosition', () => {
  it('places the bubble below and centered on the anchor', () => {
    const position = computeHelpTipPosition(geometry());
    expect(position.placement).toBe('bottom');
    // Center 107 - width/2 100 => 7, clamped to the 8px viewport margin.
    expect(position.left).toBe(HELP_TIP_VIEWPORT_MARGIN);
    expect(position.top).toBe(114 + HELP_TIP_GAP);
  });

  it('avoids the right edge by clamping inside the viewport', () => {
    const position = computeHelpTipPosition(
      geometry({ anchorLeft: 370, anchorRight: 384 }),
    );
    expect(position.left).toBe(
      VIEWPORT.viewportWidth - 200 - HELP_TIP_VIEWPORT_MARGIN,
    );
    expect(position.left + 200).toBeLessThanOrEqual(
      VIEWPORT.viewportWidth - HELP_TIP_VIEWPORT_MARGIN,
    );
  });

  it('flips above when there is not enough room below', () => {
    const position = computeHelpTipPosition(
      geometry({ anchorTop: 440, anchorBottom: 454 }),
    );
    expect(position.placement).toBe('top');
    expect(position.top).toBe(440 - HELP_TIP_GAP - 60);
  });

  it('clamps vertically when neither side fully fits', () => {
    const position = computeHelpTipPosition(
      geometry({
        anchorTop: 10,
        anchorBottom: 24,
        tipHeight: 480,
      }),
    );
    expect(position.placement).toBe('bottom');
    expect(position.top).toBeGreaterThanOrEqual(HELP_TIP_VIEWPORT_MARGIN);
    expect(position.top).toBeLessThanOrEqual(
      VIEWPORT.viewportHeight - 480 - HELP_TIP_VIEWPORT_MARGIN,
    );
  });
});

describe('cookie field hint map', () => {
  it('covers every long-description cookie field', () => {
    expect(COOKIE_HINT_FIELDS.sort()).toEqual([
      'domain',
      'expires',
      'httpOnly',
      'partitionSite',
      'path',
      'sameSite',
      'secure',
    ]);
  });

  it('points every label and hint at a non-empty bilingual key', () => {
    for (const field of COOKIE_HINT_FIELDS) {
      const { labelKey, hintKey } = COOKIE_FIELD_HINTS[field];
      expect(labelKey in en, `missing en label ${labelKey}`).toBe(true);
      expect(labelKey in zhCN, `missing zh-CN label ${labelKey}`).toBe(true);
      expect(hintKey in en, `missing en hint ${hintKey}`).toBe(true);
      expect(hintKey in zhCN, `missing zh-CN hint ${hintKey}`).toBe(true);
      expect(en[labelKey].trim().length).toBeGreaterThan(0);
      expect(en[hintKey].trim().length).toBeGreaterThan(0);
      expect(zhCN[labelKey].trim().length).toBeGreaterThan(0);
      expect(zhCN[hintKey].trim().length).toBeGreaterThan(0);
      expect(hintKey).not.toBe(labelKey);
    }
  });

  it('keeps the expires label short and moves the explanation to the hint', () => {
    expect(en['cookie.fieldExpires']).toBe('Expires');
    expect(en['cookie.hintExpires']).toContain('Unix');
    expect(zhCN['cookie.fieldExpires']).toBe('过期时间');
    expect(zhCN['cookie.hintExpires']).toContain('Unix');
  });
});
