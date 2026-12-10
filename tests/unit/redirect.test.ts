import { describe, expect, it } from 'vitest';
import {
  previewRedirectUrl,
  validateRedirectModification,
} from '@/core/redirect';
import { createEmptyRule } from '@/types/rule';

describe('URL Redirect Preview & Loop Detection', () => {
  it('computes full URL redirect preview and detects redirect loops', () => {
    const nonLoopRule = createEmptyRule({
      match: { matchType: 'wildcard', pattern: 'https://prod.example.com/api/*' },
      requestModify: {
        redirect: {
          mode: 'url',
          url: 'https://staging.example.com/api/v2',
        },
      },
    });
    expect(
      previewRedirectUrl('https://prod.example.com/api/users', nonLoopRule),
    ).toEqual({
      targetUrl: 'https://staging.example.com/api/v2',
      wouldLoop: false,
    });

    const loopRule = createEmptyRule({
      match: { matchType: 'contains', pattern: 'example.com/api' },
      requestModify: {
        redirect: {
          mode: 'url',
          url: 'https://example.com/api/v2',
        },
      },
    });
    expect(
      previewRedirectUrl('https://example.com/api/v1', loopRule),
    ).toEqual({
      targetUrl: 'https://example.com/api/v2',
      wouldLoop: true,
    });
  });

  it('computes transform redirect preview with scheme/host/port/path and queryParams', () => {
    const rule = createEmptyRule({
      match: { matchType: 'wildcard', pattern: 'https://api.example.com/*' },
      requestModify: {
        redirect: {
          mode: 'transform',
          transform: {
            scheme: 'http',
            host: 'localhost',
            port: '3000',
            path: '/local/users',
          },
        },
        queryParams: [
          { op: 'set', key: 'env', value: 'dev' },
          { op: 'remove', key: 'token' },
        ],
      },
    });

    expect(
      previewRedirectUrl(
        'https://api.example.com/v1/users?token=abc&page=1',
        rule,
      ),
    ).toEqual({
      targetUrl: 'http://localhost:3000/local/users?page=1&env=dev',
      wouldLoop: false,
    });
  });

  it('computes regex-substitution redirect preview with capture groups', () => {
    const rule = createEmptyRule({
      match: {
        matchType: 'regex',
        pattern: '^https://cdn\\.example\\.com/v1/(.*)$',
      },
      requestModify: {
        redirect: {
          mode: 'regex-substitution',
          regexSubstitution: 'http://localhost:8080/assets/\\1',
        },
      },
    });

    expect(
      previewRedirectUrl('https://cdn.example.com/v1/app.js', rule),
    ).toEqual({
      targetUrl: 'http://localhost:8080/assets/app.js',
      wouldLoop: false,
    });
  });

  it('validates redirect fields accurately', () => {
    expect(
      validateRedirectModification({ mode: 'url', url: 'ftp://bad.com' }, 'wildcard'),
    ).toBe('redirect.errInvalidUrl');
    expect(
      validateRedirectModification(
        { mode: 'transform', transform: { port: '99999' } },
        'wildcard',
      ),
    ).toBe('redirect.errInvalidPort');
    expect(
      validateRedirectModification(
        { mode: 'transform', transform: { path: 'no-slash' } },
        'wildcard',
      ),
    ).toBe('redirect.errInvalidPath');
    expect(
      validateRedirectModification(
        { mode: 'regex-substitution', regexSubstitution: 'http://a.com/\\1' },
        'wildcard',
      ),
    ).toBe('redirect.errRegexMatchRequired');
    expect(
      validateRedirectModification(
        { mode: 'regex-substitution', regexSubstitution: 'http://a.com/\\1' },
        'regex',
      ),
    ).toBeNull();
  });
});
