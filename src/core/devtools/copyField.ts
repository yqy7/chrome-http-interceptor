/**
 * Formatting helpers for the DevTools per-field copy menu.
 *
 * `value` copies only the field value; `line` copies a `Name: Value` line that
 * can be pasted directly into a request/response header or rule editor.
 */
export type CopyFieldMode = 'value' | 'line';

export function formatFieldValue(value: string): string {
  return value;
}

export function formatFieldLine(name: string, value: string): string {
  return `${name}: ${value}`;
}

export function formatCopyField(
  name: string,
  value: string,
  mode: CopyFieldMode,
): string {
  return mode === 'value'
    ? formatFieldValue(value)
    : formatFieldLine(name, value);
}
