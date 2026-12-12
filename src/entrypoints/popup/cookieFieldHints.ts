import type { I18nKey } from '@/i18n';

/**
 * Cookie form fields whose long explanation lives in a `?` hover hint. The
 * label is the short noun shown inline; the hint is the full sentence.
 */
export const COOKIE_FIELD_HINTS = {
  domain: {
    labelKey: 'cookie.fieldDomain',
    hintKey: 'cookie.hintDomain',
  },
  path: {
    labelKey: 'cookie.fieldPath',
    hintKey: 'cookie.hintPath',
  },
  expires: {
    labelKey: 'cookie.fieldExpires',
    hintKey: 'cookie.hintExpires',
  },
  httpOnly: {
    labelKey: 'cookie.fieldHttpOnly',
    hintKey: 'cookie.hintHttpOnly',
  },
  secure: {
    labelKey: 'cookie.fieldSecure',
    hintKey: 'cookie.hintSecure',
  },
  sameSite: {
    labelKey: 'cookie.fieldSameSite',
    hintKey: 'cookie.hintSameSite',
  },
  partitionSite: {
    labelKey: 'cookie.fieldPartitionSite',
    hintKey: 'cookie.hintPartitionSite',
  },
} as const satisfies Record<
  string,
  { labelKey: I18nKey; hintKey: I18nKey }
>;

export type CookieHintField = keyof typeof COOKIE_FIELD_HINTS;

export const COOKIE_HINT_FIELDS = Object.keys(
  COOKIE_FIELD_HINTS,
) as CookieHintField[];
