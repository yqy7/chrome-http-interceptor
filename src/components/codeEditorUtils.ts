export type CodeLanguage = 'json' | 'javascript' | 'text';

export interface DetectLanguageOptions {
  mimeType?: string;
  emptyAsJson?: boolean;
}

/**
 * Detects whether content should be highlighted as JSON or plain text.
 */
export function detectJsonOrTextLanguage(
  content: string | undefined,
  options: DetectLanguageOptions = {},
): 'json' | 'text' {
  const trimmed = (content ?? '').trim();
  if (!trimmed) {
    return options.emptyAsJson ? 'json' : 'text';
  }
  if (options.mimeType?.toLowerCase().includes('json')) {
    return 'json';
  }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return 'json';
  }
  return 'text';
}
