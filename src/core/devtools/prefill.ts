import {
  ALL_HTTP_METHODS,
  createEmptyRule,
  type HttpMethod,
  type InterceptRule,
  type UrlMatchCondition,
} from '@/types/rule';
import type { CapturedNetworkRequest } from './types';

export const PENDING_DRAFT_STORAGE_KEY = 'chrome_http_interceptor_pending_draft_v1';

export type OptionsEditorTab = 'request' | 'response';

export interface PendingRuleDraftPayload {
  id: string;
  createdAt: number;
  rule: InterceptRule;
  initialTab: OptionsEditorTab;
}

export type EditRuleIntent =
  | { type: 'create-rule' }
  | { type: 'block-url' }
  | { type: 'edit-request-header'; name: string; value: string }
  | { type: 'remove-request-header'; name: string }
  | { type: 'edit-response-header'; name: string; value: string }
  | { type: 'remove-response-header'; name: string }
  | { type: 'edit-query-param'; key: string; value: string }
  | { type: 'remove-query-param'; key: string }
  | { type: 'redirect-url' }
  | { type: 'edit-request-body' }
  | { type: 'edit-response-body' }
  | { type: 'mock-response' }
  | { type: 'edit-status-code' };

function buildMatchFromUrl(
  entry: CapturedNetworkRequest,
): { match: UrlMatchCondition; ruleName: string } {
  const upperMethod = entry.method.toUpperCase();
  const methods: HttpMethod[] = ALL_HTTP_METHODS.includes(upperMethod as HttpMethod)
    ? [upperMethod as HttpMethod]
    : [];

  let matchType: UrlMatchCondition['matchType'] = 'exact';
  let pattern = entry.url;
  let pathLabel = entry.url;

  try {
    const parsed = new URL(entry.url);
    pathLabel = parsed.pathname || '/';
    if (parsed.search && parsed.search.length > 0) {
      matchType = 'wildcard';
      pattern = `${parsed.origin}${parsed.pathname}*`;
    } else {
      matchType = 'exact';
      pattern = `${parsed.origin}${parsed.pathname}`;
    }
  } catch {
    matchType = 'contains';
    pattern = entry.url;
  }

  const trimmedPath =
    pathLabel.length > 48 ? `${pathLabel.slice(0, 45)}...` : pathLabel;

  return {
    match: {
      matchType,
      pattern,
      methods,
      resourceTypes: [entry.resourceType],
    },
    ruleName: `[${upperMethod}] ${trimmedPath}`,
  };
}

export function buildRuleDraftFromNetworkEntry(
  entry: CapturedNetworkRequest,
  intent: EditRuleIntent,
): PendingRuleDraftPayload {
  const { match, ruleName } = buildMatchFromUrl(entry);
  const rule = createEmptyRule({
    name: ruleName,
    enabled: true,
    match,
  });

  let initialTab: OptionsEditorTab = 'request';

  switch (intent.type) {
    case 'create-rule':
      initialTab = 'request';
      break;

    case 'block-url':
      rule.name = rule.name.replace(/^\[[^\]]+\]\s*/, '[BLOCK] ');
      rule.requestModify = {
        ...rule.requestModify,
        blockRequest: true,
      };
      initialTab = 'request';
      break;

    case 'edit-request-header':
      rule.requestModify = {
        ...rule.requestModify,
        headers: [{ op: 'set', name: intent.name, value: intent.value }],
      };
      initialTab = 'request';
      break;

    case 'remove-request-header':
      rule.requestModify = {
        ...rule.requestModify,
        headers: [{ op: 'remove', name: intent.name }],
      };
      initialTab = 'request';
      break;

    case 'edit-response-header':
      rule.responseModify = {
        ...rule.responseModify,
        headers: [{ op: 'set', name: intent.name, value: intent.value }],
      };
      initialTab = 'response';
      break;

    case 'remove-response-header':
      rule.responseModify = {
        ...rule.responseModify,
        headers: [{ op: 'remove', name: intent.name }],
      };
      initialTab = 'response';
      break;

    case 'edit-query-param':
      rule.requestModify = {
        ...rule.requestModify,
        queryParams: [{ op: 'set', key: intent.key, value: intent.value }],
      };
      initialTab = 'request';
      break;

    case 'remove-query-param':
      rule.requestModify = {
        ...rule.requestModify,
        queryParams: [{ op: 'remove', key: intent.key }],
      };
      initialTab = 'request';
      break;

    case 'redirect-url': {
      let scheme: 'http' | 'https' | undefined;
      let host = '';
      let port = '';
      let path = '';
      try {
        const parsed = new URL(entry.url);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          scheme = parsed.protocol.slice(0, -1) as 'http' | 'https';
        }
        host = parsed.hostname;
        port = parsed.port;
        path = parsed.pathname;
      } catch {
        // Leave empty if URL fails to parse
      }
      rule.requestModify = {
        ...rule.requestModify,
        redirect: {
          mode: 'transform',
          transform: { scheme, host, port, path },
        },
      };
      initialTab = 'request';
      break;
    }

    case 'edit-request-body':
      rule.requestModify = {
        ...rule.requestModify,
        body: {
          mode: 'replace',
          content: entry.requestBody ?? '',
        },
      };
      initialTab = 'request';
      break;

    case 'edit-response-body':
      rule.responseModify = {
        ...rule.responseModify,
        body: {
          mode: 'replace',
          content: entry.responseBody ?? '',
        },
      };
      initialTab = 'response';
      break;

    case 'mock-response':
      rule.responseModify = {
        ...rule.responseModify,
        shortCircuitMock: true,
        statusCode: entry.status > 0 ? entry.status : 200,
        statusText: entry.statusText || 'OK',
        body: {
          mode: 'replace',
          content: entry.responseBody ?? '',
        },
      };
      initialTab = 'response';
      break;

    case 'edit-status-code':
      rule.responseModify = {
        ...rule.responseModify,
        statusCode: entry.status > 0 ? entry.status : 200,
        statusText: entry.statusText || 'OK',
      };
      initialTab = 'response';
      break;
  }

  return {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `pending_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    createdAt: Date.now(),
    rule,
    initialTab,
  };
}

export async function setPendingRuleDraft(
  payload: PendingRuleDraftPayload,
): Promise<void> {
  await chrome.storage.local.set({
    [PENDING_DRAFT_STORAGE_KEY]: payload,
  });
}

export async function getPendingRuleDraft(): Promise<PendingRuleDraftPayload | null> {
  const result = await chrome.storage.local.get(PENDING_DRAFT_STORAGE_KEY);
  const raw = result[PENDING_DRAFT_STORAGE_KEY];
  if (raw && typeof raw === 'object' && 'rule' in raw) {
    return raw as PendingRuleDraftPayload;
  }
  return null;
}

export async function clearPendingRuleDraft(): Promise<void> {
  await chrome.storage.local.remove(PENDING_DRAFT_STORAGE_KEY);
}

export function subscribePendingRuleDraft(
  callback: (payload: PendingRuleDraftPayload) => void,
): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName !== 'local') return;
    const change = changes[PENDING_DRAFT_STORAGE_KEY];
    if (!change?.newValue || typeof change.newValue !== 'object') return;
    if ('rule' in change.newValue) {
      callback(change.newValue as PendingRuleDraftPayload);
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
