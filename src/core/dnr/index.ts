import {
  ALL_RESOURCE_TYPES,
  type AppConfig,
  type HeaderOperation,
  type InterceptRule,
  type QueryParamOperation,
} from '@/types/rule';

type DnrRule = chrome.declarativeNetRequest.Rule;
type DnrModifyHeaderInfo = chrome.declarativeNetRequest.ModifyHeaderInfo;
type DnrQueryKeyValue = chrome.declarativeNetRequest.QueryKeyValue;

function buildDnrUrlCondition(
  rule: InterceptRule,
): chrome.declarativeNetRequest.RuleCondition | null {
  const pattern = rule.match.pattern.trim();
  if (!pattern) return null;

  const condition: chrome.declarativeNetRequest.RuleCondition = {};

  switch (rule.match.matchType) {
    case 'exact':
      condition.urlFilter = `|${pattern}|`;
      break;
    case 'contains':
      condition.urlFilter = pattern;
      break;
    case 'wildcard':
      condition.urlFilter = pattern;
      break;
    case 'regex':
      try {
        new RegExp(pattern);
      } catch {
        return null;
      }
      condition.regexFilter = pattern;
      break;
    default:
      return null;
  }

  if (rule.match.methods && rule.match.methods.length > 0) {
    condition.requestMethods = rule.match.methods.map(
      (m) => m.toLowerCase() as chrome.declarativeNetRequest.RequestMethod,
    );
  }

  // In Chrome DNR, omitting resourceTypes excludes `main_frame`.
  // Explicitly set ALL_RESOURCE_TYPES so "empty = all" covers all resource types.
  const resourceTypes =
    rule.match.resourceTypes && rule.match.resourceTypes.length > 0
      ? rule.match.resourceTypes
      : ALL_RESOURCE_TYPES;
  condition.resourceTypes = [
    ...resourceTypes,
  ] as chrome.declarativeNetRequest.ResourceType[];

  return condition;
}

function toDnrHeaderInfos(ops: HeaderOperation[] | undefined): DnrModifyHeaderInfo[] {
  if (!ops || ops.length === 0) return [];
  const result: DnrModifyHeaderInfo[] = [];

  for (const op of ops) {
    const header = op.name.trim();
    if (!header) continue;

    if (op.op === 'remove') {
      result.push({
        header,
        operation: 'remove' as chrome.declarativeNetRequest.HeaderOperation,
      });
    } else if (op.op === 'append') {
      result.push({
        header,
        operation: 'append' as chrome.declarativeNetRequest.HeaderOperation,
        value: op.value ?? '',
      });
    } else {
      result.push({
        header,
        operation: 'set' as chrome.declarativeNetRequest.HeaderOperation,
        value: op.value ?? '',
      });
    }
  }

  return result;
}

function toDnrQueryTransform(
  ops: QueryParamOperation[] | undefined,
): chrome.declarativeNetRequest.QueryTransform | null {
  if (!ops || ops.length === 0) return null;

  const addOrReplaceParams: DnrQueryKeyValue[] = [];
  const removeParams: string[] = [];

  for (const op of ops) {
    const key = op.key.trim();
    if (!key) continue;

    if (op.op === 'remove') {
      removeParams.push(key);
    } else {
      addOrReplaceParams.push({
        key,
        value: op.value ?? '',
      });
    }
  }

  if (addOrReplaceParams.length === 0 && removeParams.length === 0) {
    return null;
  }

  const queryTransform: chrome.declarativeNetRequest.QueryTransform = {};
  if (addOrReplaceParams.length > 0) {
    queryTransform.addOrReplaceParams = addOrReplaceParams;
  }
  if (removeParams.length > 0) {
    queryTransform.removeParams = removeParams;
  }

  return queryTransform;
}

function buildDnrRedirectAction(
  rule: InterceptRule,
  queryTransform: chrome.declarativeNetRequest.QueryTransform | null,
): chrome.declarativeNetRequest.Redirect | null {
  const redirect = rule.requestModify?.redirect;

  if (redirect && redirect.mode === 'url') {
    const url = redirect.url?.trim() ?? '';
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return { url };
    }
    return null;
  }

  if (redirect && redirect.mode === 'regex-substitution') {
    const sub = redirect.regexSubstitution?.trim() ?? '';
    if (rule.match.matchType === 'regex' && sub.length > 0) {
      return { regexSubstitution: sub };
    }
    return null;
  }

  if (redirect && redirect.mode === 'transform') {
    const tf = redirect.transform;
    const urlTransform: chrome.declarativeNetRequest.URLTransform = {};
    let hasFields = false;

    if (tf?.scheme === 'http' || tf?.scheme === 'https') {
      urlTransform.scheme = tf.scheme;
      hasFields = true;
    }
    if (tf?.host && tf.host.trim()) {
      urlTransform.host = tf.host.trim();
      hasFields = true;
    }
    if (tf?.port && tf.port.trim()) {
      urlTransform.port = tf.port.trim();
      hasFields = true;
    }
    if (tf?.path && tf.path.trim()) {
      const p = tf.path.trim();
      urlTransform.path = p.startsWith('/') ? p : `/${p}`;
      hasFields = true;
    }
    if (queryTransform) {
      urlTransform.queryTransform = queryTransform;
      hasFields = true;
    }

    return hasFields ? { transform: urlTransform } : null;
  }

  if (queryTransform) {
    return { transform: { queryTransform } };
  }

  return null;
}

/**
 * Compile enabled AppConfig rules into Chrome declarativeNetRequest rules.
 *
 * Chrome DNR allows only a single action.type per rule (`modifyHeaders` OR `redirect`).
 * When a business rule configures both headers and redirect/query, it is split into
 * two DNR rules with distinct positive integer IDs.
 */
export function compileRulesToDnr(config: AppConfig): DnrRule[] {
  if (!config.globalEnabled) {
    return [];
  }

  const dnrRules: DnrRule[] = [];
  let nextId = 1;

  config.rules.forEach((rule, index) => {
    if (!rule.enabled) return;

    const condition = buildDnrUrlCondition(rule);
    if (!condition) return;

    const priority = Math.max(1, 10000 - index);

    // Blocking takes precedence over every other action: emit a single native
    // `block` rule and skip header/redirect compilation for this rule.
    if (rule.requestModify?.blockRequest) {
      dnrRules.push({
        id: nextId++,
        priority,
        action: {
          type: 'block' as chrome.declarativeNetRequest.RuleActionType,
        },
        condition: { ...condition },
      });
      return;
    }

    // Short-circuit mock rules are fulfilled directly in Main World without hitting the network.
    if (rule.responseModify?.shortCircuitMock) return;

    const requestHeaders = toDnrHeaderInfos(rule.requestModify?.headers);
    const responseHeaders = toDnrHeaderInfos(rule.responseModify?.headers);

    if (requestHeaders.length > 0 || responseHeaders.length > 0) {
      const action: chrome.declarativeNetRequest.RuleAction = {
        type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
      };
      if (requestHeaders.length > 0) {
        action.requestHeaders = requestHeaders;
      }
      if (responseHeaders.length > 0) {
        action.responseHeaders = responseHeaders;
      }

      dnrRules.push({
        id: nextId++,
        priority,
        action,
        condition: { ...condition },
      });
    }

    const queryTransform = toDnrQueryTransform(rule.requestModify?.queryParams);
    const redirectPayload = buildDnrRedirectAction(rule, queryTransform);
    if (redirectPayload) {
      dnrRules.push({
        id: nextId++,
        priority,
        action: {
          type: 'redirect' as chrome.declarativeNetRequest.RuleActionType,
          redirect: redirectPayload,
        },
        condition: { ...condition },
      });
    }
  });

  return dnrRules;
}
