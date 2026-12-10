import { matchesUrl } from '@/core/matcher';
import type {
  InterceptRule,
  RedirectModification,
  UrlMatchType,
} from '@/types/rule';

export interface RedirectPreviewResult {
  targetUrl: string | null;
  wouldLoop: boolean;
}

export function validateRedirectModification(
  redirect: RedirectModification | undefined,
  matchType: UrlMatchType,
): string | null {
  if (!redirect || redirect.mode === 'none') return null;

  if (redirect.mode === 'url') {
    const raw = redirect.url?.trim() ?? '';
    if (!raw || (!raw.startsWith('http://') && !raw.startsWith('https://'))) {
      return 'redirect.errInvalidUrl';
    }
    try {
      new URL(raw);
    } catch {
      return 'redirect.errInvalidUrl';
    }
    return null;
  }

  if (redirect.mode === 'transform') {
    const tf = redirect.transform;
    if (tf?.port && tf.port.trim() !== '') {
      const portNum = Number(tf.port.trim());
      if (!/^\d+$/.test(tf.port.trim()) || portNum < 1 || portNum > 65535) {
        return 'redirect.errInvalidPort';
      }
    }
    if (tf?.path && tf.path.trim() !== '' && !tf.path.trim().startsWith('/')) {
      return 'redirect.errInvalidPath';
    }
    return null;
  }

  if (redirect.mode === 'regex-substitution') {
    if (matchType !== 'regex') {
      return 'redirect.errRegexMatchRequired';
    }
    if (!redirect.regexSubstitution || !redirect.regexSubstitution.trim()) {
      return 'redirect.errEmptyRegexSub';
    }
    return null;
  }

  return null;
}

export function previewRedirectUrl(
  sourceUrl: string,
  rule: InterceptRule,
): RedirectPreviewResult {
  const redirect = rule.requestModify?.redirect;
  if (!redirect || redirect.mode === 'none') {
    return { targetUrl: null, wouldLoop: false };
  }

  let targetUrl: string | null = null;

  if (redirect.mode === 'url') {
    const raw = redirect.url?.trim() ?? '';
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      try {
        targetUrl = new URL(raw).href;
      } catch {
        targetUrl = null;
      }
    }
  } else if (redirect.mode === 'transform') {
    try {
      const parsed = new URL(sourceUrl);
      const tf = redirect.transform;
      if (tf?.scheme) {
        parsed.protocol = `${tf.scheme}:`;
      }
      if (tf?.host && tf.host.trim()) {
        parsed.hostname = tf.host.trim();
      }
      if (tf?.port !== undefined && tf.port.trim() !== '') {
        parsed.port = tf.port.trim();
      }
      if (tf?.path && tf.path.trim()) {
        const cleanPath = tf.path.trim();
        parsed.pathname = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
      }

      const queryOps = rule.requestModify?.queryParams ?? [];
      for (const op of queryOps) {
        const key = op.key.trim();
        if (!key) continue;
        if (op.op === 'remove') {
          parsed.searchParams.delete(key);
        } else {
          parsed.searchParams.set(key, op.value ?? '');
        }
      }

      targetUrl = parsed.href;
    } catch {
      targetUrl = null;
    }
  } else if (redirect.mode === 'regex-substitution') {
    if (
      rule.match.matchType === 'regex' &&
      redirect.regexSubstitution &&
      redirect.regexSubstitution.trim()
    ) {
      try {
        const re = new RegExp(rule.match.pattern.trim());
        const match = re.exec(sourceUrl);
        if (match) {
          targetUrl = redirect.regexSubstitution
            .trim()
            .replace(/\\(\d)/g, (_full, groupIdx: string) => {
              const idx = Number(groupIdx);
              return match[idx] ?? '';
            });
        }
      } catch {
        targetUrl = null;
      }
    }
  }

  const wouldLoop =
    targetUrl !== null && matchesUrl(targetUrl, rule.match);

  return { targetUrl, wouldLoop };
}
