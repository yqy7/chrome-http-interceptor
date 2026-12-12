import { describe, expect, it } from 'vitest';
import {
  formatCopyField,
  formatFieldLine,
  formatFieldValue,
} from '@/core/devtools/copyField';

describe('formatFieldValue', () => {
  it('returns the raw value unchanged', () => {
    expect(formatFieldValue('Bearer abc.def')).toBe('Bearer abc.def');
    expect(formatFieldValue('')).toBe('');
  });
});

describe('formatFieldLine', () => {
  it('joins a header/param name and value with ": "', () => {
    expect(formatFieldLine('Authorization', 'Bearer abc')).toBe(
      'Authorization: Bearer abc',
    );
    expect(formatFieldLine('a', 'b')).toBe('a: b');
  });

  it('keeps colons, spaces and empty values intact', () => {
    expect(formatFieldLine('X-Time', '12:30:45')).toBe('X-Time: 12:30:45');
    expect(formatFieldLine('X-Empty', '')).toBe('X-Empty: ');
    expect(formatFieldLine('X-Spaces', '  keep  ')).toBe('X-Spaces:   keep  ');
  });
});

describe('formatCopyField', () => {
  it('switches between value-only and full-line formats', () => {
    expect(formatCopyField('Accept', 'application/json', 'value')).toBe(
      'application/json',
    );
    expect(formatCopyField('Accept', 'application/json', 'line')).toBe(
      'Accept: application/json',
    );
  });
});
