import type {
  InterceptResourceType,
  InterceptRule,
  UrlMatchCondition,
} from '@/types/rule';

export interface MatchValidationResult {
  valid: boolean;
  error?: string;
}

export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function wildcardToRegex(pattern: string): RegExp {
  const escaped = pattern
    .split('*')
    .map((part) => escapeRegex(part))
    .join('.*');
  return new RegExp(`^${escaped}$`);
}

export function validateMatchCondition(match: UrlMatchCondition): MatchValidationResult {
  const pattern = match.pattern.trim();
  if (!pattern) {
    return { valid: false, error: 'URL pattern cannot be empty.' };
  }

  if (match.matchType === 'regex') {
    try {
      new RegExp(pattern);
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : 'Invalid regular expression.',
      };
    }
  }

  return { valid: true };
}

export function matchesUrl(url: string, match: UrlMatchCondition): boolean {
  const pattern = match.pattern.trim();
  if (!pattern) return false;

  switch (match.matchType) {
    case 'exact':
      return url === pattern;
    case 'contains':
      return url.includes(pattern);
    case 'wildcard':
      return wildcardToRegex(pattern).test(url);
    case 'regex':
      try {
        return new RegExp(pattern).test(url);
      } catch {
        return false;
      }
    default:
      return false;
  }
}

export function matchesMethod(method: string, match: UrlMatchCondition): boolean {
  if (!match.methods || match.methods.length === 0) {
    return true;
  }
  const upper = method.toUpperCase();
  return match.methods.some((m) => m.toUpperCase() === upper);
}

export function matchesResourceType(
  resourceType: InterceptResourceType | undefined,
  match: UrlMatchCondition,
): boolean {
  if (!match.resourceTypes || match.resourceTypes.length === 0) {
    return true;
  }
  if (!resourceType) {
    return true;
  }
  return match.resourceTypes.includes(resourceType);
}

export function matchesRule(
  url: string,
  method: string,
  rule: InterceptRule,
  resourceType?: InterceptResourceType,
): boolean {
  if (!rule.enabled) return false;
  return (
    matchesMethod(method, rule.match) &&
    matchesResourceType(resourceType, rule.match) &&
    matchesUrl(url, rule.match)
  );
}

export function findMatchingRules(
  url: string,
  method: string,
  rules: InterceptRule[],
  resourceType?: InterceptResourceType,
): InterceptRule[] {
  return rules.filter((rule) => matchesRule(url, method, rule, resourceType));
}

export function testRuleMatch(
  testUrl: string,
  method: string,
  match: UrlMatchCondition,
  resourceType?: InterceptResourceType,
): { matched: boolean; error?: string } {
  const validation = validateMatchCondition(match);
  if (!validation.valid) {
    return { matched: false, error: validation.error };
  }
  const trimmedUrl = testUrl.trim();
  if (!trimmedUrl) {
    return { matched: false };
  }
  return {
    matched:
      matchesMethod(method, match) &&
      matchesResourceType(resourceType, match) &&
      matchesUrl(trimmedUrl, match),
  };
}
