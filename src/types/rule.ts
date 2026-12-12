export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS';

export const ALL_HTTP_METHODS: HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

export type UrlMatchType = 'exact' | 'contains' | 'wildcard' | 'regex';

export type InterceptResourceType =
  | 'xmlhttprequest'
  | 'main_frame'
  | 'sub_frame'
  | 'script'
  | 'stylesheet'
  | 'image'
  | 'font'
  | 'media'
  | 'websocket'
  | 'ping'
  | 'object'
  | 'other';

export const ALL_RESOURCE_TYPES: InterceptResourceType[] = [
  'xmlhttprequest',
  'main_frame',
  'sub_frame',
  'script',
  'stylesheet',
  'image',
  'font',
  'media',
  'websocket',
  'ping',
  'object',
  'other',
];

export interface RuleGroup {
  id: string;
  name: string;
  collapsed?: boolean;
}

export interface UrlMatchCondition {
  matchType: UrlMatchType;
  pattern: string;
  /** Empty or undefined matches all HTTP methods */
  methods?: HttpMethod[];
  /** Empty or undefined matches all resource types (empty = all) */
  resourceTypes?: InterceptResourceType[];
}

export interface HeaderOperation {
  op: 'set' | 'append' | 'remove';
  name: string;
  value?: string;
}

export interface QueryParamOperation {
  op: 'set' | 'remove';
  key: string;
  value?: string;
}

export type BodyModifyMode = 'none' | 'replace' | 'json-merge' | 'json-path';

export interface JsonPathPatch {
  path: string;
  op: 'set' | 'remove';
  value?: unknown;
}

export interface BodyModification {
  mode: BodyModifyMode;
  content?: string;
  jsonMerge?: Record<string, unknown>;
  jsonPatches?: JsonPathPatch[];
}

export type RedirectMode = 'none' | 'url' | 'transform' | 'regex-substitution';

export interface RedirectTransform {
  scheme?: 'http' | 'https';
  host?: string;
  port?: string;
  path?: string;
}

export interface RedirectModification {
  mode: RedirectMode;
  /** mode === 'url': full target URL (must start with http:// or https://) */
  url?: string;
  /** mode === 'transform': rewrite scheme/host/port/path */
  transform?: RedirectTransform;
  /** mode === 'regex-substitution': e.g. http://localhost:3000/\1 (requires matchType === 'regex') */
  regexSubstitution?: string;
}

export type ScriptRunStage = 'before-declarative' | 'after-declarative';

export interface ScriptModification {
  enabled: boolean;
  code: string;
  timeoutMs?: number;
  /** Higher priority executes first (default 0; ties keep rule list order) */
  priority?: number;
  /** Relative execution stage vs declarative modifications (default 'after-declarative') */
  runStage?: ScriptRunStage;
}

export interface RequestModification {
  blockRequest?: boolean;
  headers?: HeaderOperation[];
  queryParams?: QueryParamOperation[];
  body?: BodyModification;
  redirect?: RedirectModification;
  script?: ScriptModification;
}

export interface ResponseModification {
  /** If true, short-circuit network request and return mocked response directly */
  shortCircuitMock?: boolean;
  /** Simulated network delay in milliseconds */
  delayMs?: number;
  statusCode?: number;
  statusText?: string;
  headers?: HeaderOperation[];
  body?: BodyModification;
  script?: ScriptModification;
}

export interface InterceptRule {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  groupId?: string;
  match: UrlMatchCondition;
  requestModify?: RequestModification;
  responseModify?: ResponseModification;
  createdAt: number;
  updatedAt: number;
}

export type AppLocale = 'auto' | 'zh-CN' | 'en';

export const VALID_LOCALES: AppLocale[] = ['auto', 'zh-CN', 'en'];

export type ThemePreference = 'auto' | 'light' | 'dark';

export const VALID_THEMES: ThemePreference[] = ['auto', 'light', 'dark'];

export type DevtoolsTheme = ThemePreference;

export const VALID_DEVTOOLS_THEMES: ThemePreference[] = VALID_THEMES;

export interface AppConfig {
  globalEnabled: boolean;
  locale?: AppLocale;
  theme?: ThemePreference;
  /** @deprecated Legacy field migrated into `theme` during normalization */
  devtoolsTheme?: ThemePreference;
  loggingEnabled?: boolean;
  rules: InterceptRule[];
  groups: RuleGroup[];
  version: number;
}

export type RuleCapability =
  | 'Block'
  | 'Redirect'
  | 'Script'
  | 'Header'
  | 'Query'
  | 'ReqBody'
  | 'Resp'
  | 'Mock';

export const DEFAULT_CONFIG_VERSION = 1;

export function generateRuleId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rule_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createEmptyRule(overrides?: Partial<InterceptRule>): InterceptRule {
  const now = Date.now();
  return {
    id: generateRuleId(),
    name: 'New Intercept Rule',
    description: '',
    enabled: true,
    match: {
      matchType: 'wildcard',
      pattern: 'https://api.example.com/*',
      methods: [],
      resourceTypes: [],
    },
    requestModify: {
      headers: [],
      queryParams: [],
      body: { mode: 'none' },
      redirect: { mode: 'none' },
      script: {
        enabled: false,
        code: '',
        timeoutMs: 3000,
        priority: 0,
        runStage: 'after-declarative',
      },
    },
    responseModify: {
      shortCircuitMock: false,
      delayMs: 0,
      headers: [],
      body: { mode: 'none' },
      script: {
        enabled: false,
        code: '',
        timeoutMs: 3000,
        priority: 0,
        runStage: 'after-declarative',
      },
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function createDefaultConfig(): AppConfig {
  return {
    globalEnabled: true,
    locale: 'auto',
    theme: 'auto',
    loggingEnabled: true,
    rules: [],
    groups: [],
    version: DEFAULT_CONFIG_VERSION,
  };
}

export function getRuleCapabilities(rule: InterceptRule): RuleCapability[] {
  if (rule.requestModify?.blockRequest) {
    return ['Block'];
  }
  const caps: RuleCapability[] = [];
  if (rule.requestModify?.redirect && rule.requestModify.redirect.mode !== 'none') {
    caps.push('Redirect');
  }
  if (
    rule.requestModify?.script?.enabled ||
    rule.responseModify?.script?.enabled
  ) {
    caps.push('Script');
  }
  const reqHeaders = rule.requestModify?.headers?.filter((h) => h.name.trim().length > 0) ?? [];
  const respHeaders = rule.responseModify?.headers?.filter((h) => h.name.trim().length > 0) ?? [];
  if (reqHeaders.length > 0 || respHeaders.length > 0) {
    caps.push('Header');
  }

  const queryParams =
    rule.requestModify?.queryParams?.filter((q) => q.key.trim().length > 0) ?? [];
  if (queryParams.length > 0) {
    caps.push('Query');
  }

  if (rule.requestModify?.body && rule.requestModify.body.mode !== 'none') {
    caps.push('ReqBody');
  }

  if (rule.responseModify?.shortCircuitMock) {
    caps.push('Mock');
  } else if (
    (rule.responseModify?.body && rule.responseModify.body.mode !== 'none') ||
    rule.responseModify?.statusCode !== undefined ||
    (rule.responseModify?.delayMs ?? 0) > 0
  ) {
    caps.push('Resp');
  }

  return caps;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeRedirect(raw: unknown): RedirectModification {
  if (!isObject(raw)) return { mode: 'none' };
  const validModes: RedirectMode[] = ['none', 'url', 'transform', 'regex-substitution'];
  const mode = validModes.includes(raw.mode as RedirectMode)
    ? (raw.mode as RedirectMode)
    : 'none';

  const result: RedirectModification = { mode };
  if (typeof raw.url === 'string') {
    result.url = raw.url;
  }
  if (typeof raw.regexSubstitution === 'string') {
    result.regexSubstitution = raw.regexSubstitution;
  }
  if (isObject(raw.transform)) {
    const tf: RedirectTransform = {};
    if (raw.transform.scheme === 'http' || raw.transform.scheme === 'https') {
      tf.scheme = raw.transform.scheme;
    }
    if (typeof raw.transform.host === 'string') {
      tf.host = raw.transform.host;
    }
    if (typeof raw.transform.port === 'string') {
      tf.port = raw.transform.port;
    }
    if (typeof raw.transform.path === 'string') {
      tf.path = raw.transform.path;
    }
    result.transform = tf;
  }
  return result;
}

function sanitizeScript(raw: unknown): ScriptModification {
  if (!isObject(raw)) {
    return {
      enabled: false,
      code: '',
      timeoutMs: 3000,
      priority: 0,
      runStage: 'after-declarative',
    };
  }
  const timeoutRaw = typeof raw.timeoutMs === 'number' ? raw.timeoutMs : 3000;
  const rawPriority =
    typeof raw.priority === 'number' && Number.isFinite(raw.priority)
      ? Math.trunc(raw.priority)
      : 0;
  const runStage: ScriptRunStage =
    raw.runStage === 'before-declarative' ? 'before-declarative' : 'after-declarative';

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : false,
    code: typeof raw.code === 'string' ? raw.code : '',
    timeoutMs: Math.min(15000, Math.max(100, timeoutRaw)),
    priority: Math.min(9999, Math.max(-9999, rawPriority)),
    runStage,
  };
}

export function validateAndNormalizeConfig(
  input: unknown,
): { ok: true; config: AppConfig } | { ok: false; error: string } {
  if (!isObject(input)) {
    return { ok: false, error: 'Configuration must be a JSON object.' };
  }

  if (!Array.isArray(input.rules)) {
    return { ok: false, error: 'Configuration must contain a "rules" array.' };
  }

  const normalizedRules: InterceptRule[] = [];
  const validMatchTypes: UrlMatchType[] = ['exact', 'contains', 'wildcard', 'regex'];

  for (let i = 0; i < input.rules.length; i++) {
    const raw = input.rules[i];
    if (!isObject(raw)) {
      return { ok: false, error: `Rule at index ${i} must be an object.` };
    }
    if (typeof raw.name !== 'string' || !raw.name.trim()) {
      return { ok: false, error: `Rule at index ${i} is missing a valid "name".` };
    }
    if (!isObject(raw.match)) {
      return { ok: false, error: `Rule "${raw.name}" is missing a "match" object.` };
    }
    const matchType = raw.match.matchType as UrlMatchType;
    if (!validMatchTypes.includes(matchType)) {
      return {
        ok: false,
        error: `Rule "${raw.name}" has invalid matchType "${String(raw.match.matchType)}".`,
      };
    }
    if (typeof raw.match.pattern !== 'string') {
      return { ok: false, error: `Rule "${raw.name}" is missing a string "match.pattern".` };
    }

    const base = createEmptyRule();
    const rawReqModify = isObject(raw.requestModify)
      ? (raw.requestModify as Partial<RequestModification>)
      : undefined;
    const rawRespModify = isObject(raw.responseModify)
      ? (raw.responseModify as Partial<ResponseModification>)
      : undefined;
    normalizedRules.push({
      ...base,
      ...(raw as Partial<InterceptRule>),
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : generateRuleId(),
      name: raw.name.trim(),
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      requestModify: {
        ...base.requestModify,
        ...rawReqModify,
        blockRequest: Boolean(rawReqModify?.blockRequest),
        redirect: sanitizeRedirect(rawReqModify?.redirect),
        script: sanitizeScript(rawReqModify?.script),
      },
      responseModify: {
        ...base.responseModify,
        ...rawRespModify,
        script: sanitizeScript(rawRespModify?.script),
      },
      match: {
        matchType,
        pattern: raw.match.pattern,
        methods: Array.isArray(raw.match.methods)
          ? (raw.match.methods.filter((m): m is HttpMethod => typeof m === 'string') as HttpMethod[])
          : [],
        resourceTypes: Array.isArray(raw.match.resourceTypes)
          ? raw.match.resourceTypes.filter(
              (rt): rt is InterceptResourceType =>
                typeof rt === 'string' &&
                ALL_RESOURCE_TYPES.includes(rt as InterceptResourceType),
            )
          : [],
      },
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    });
  }

  const groups: RuleGroup[] = Array.isArray(input.groups)
    ? input.groups
        .filter((g): g is RuleGroup => isObject(g) && typeof g.id === 'string' && typeof g.name === 'string')
        .map((g) => ({ id: g.id, name: g.name, collapsed: Boolean(g.collapsed) }))
    : [];

  const rawLocale = input.locale;
  const locale: AppLocale =
    typeof rawLocale === 'string' && VALID_LOCALES.includes(rawLocale as AppLocale)
      ? (rawLocale as AppLocale)
      : 'auto';

  const rawTheme = input.theme;
  const rawLegacyDevtoolsTheme = input.devtoolsTheme;
  const theme: ThemePreference =
    typeof rawTheme === 'string' && VALID_THEMES.includes(rawTheme as ThemePreference)
      ? (rawTheme as ThemePreference)
      : typeof rawLegacyDevtoolsTheme === 'string' &&
          VALID_THEMES.includes(rawLegacyDevtoolsTheme as ThemePreference)
        ? (rawLegacyDevtoolsTheme as ThemePreference)
        : 'auto';

  return {
    ok: true,
    config: {
      globalEnabled: typeof input.globalEnabled === 'boolean' ? input.globalEnabled : true,
      locale,
      theme,
      loggingEnabled:
        typeof input.loggingEnabled === 'boolean' ? input.loggingEnabled : true,
      rules: normalizedRules,
      groups,
      version: typeof input.version === 'number' ? input.version : DEFAULT_CONFIG_VERSION,
    },
  };
}
