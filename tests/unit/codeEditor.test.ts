import { describe, expect, it } from 'vitest';
import { detectJsonOrTextLanguage } from '@/components/codeEditorUtils';

describe('detectJsonOrTextLanguage', () => {
  it('detects JSON from mimeType or leading brace/bracket', () => {
    expect(detectJsonOrTextLanguage('plain text', { mimeType: 'application/json' })).toBe('json');
    expect(detectJsonOrTextLanguage('  {"ok": true}')).toBe('json');
    expect(detectJsonOrTextLanguage('\n[1, 2, 3]')).toBe('json');
  });

  it('respects emptyAsJson option for empty content', () => {
    expect(detectJsonOrTextLanguage('', { emptyAsJson: true })).toBe('json');
    expect(detectJsonOrTextLanguage('   ', { emptyAsJson: false })).toBe('text');
    expect(detectJsonOrTextLanguage(undefined)).toBe('text');
  });

  it('falls back to text for non-JSON payloads', () => {
    expect(detectJsonOrTextLanguage('<!doctype html><html></html>', { mimeType: 'text/html' })).toBe(
      'text',
    );
    expect(detectJsonOrTextLanguage('hello world')).toBe('text');
  });
});
