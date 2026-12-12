export type InterceptLogLevel = 'info' | 'warn' | 'error';

export type InterceptLogChannel = 'fetch' | 'xhr';

export type InterceptLogOutcome =
  | 'modified'
  | 'mocked'
  | 'blocked'
  | 'skipped'
  | 'partial'
  | 'error';

export type InterceptLogAction =
  | 'block'
  | 'redirect'
  | 'requestScript'
  | 'responseScript'
  | 'requestBody'
  | 'responseBody'
  | 'responseStatus'
  | 'responseHeaders'
  | 'shortCircuitMock'
  | 'delay';

export type InterceptLogReasonCode =
  | 'opaque-no-cors'
  | 'invalid-json-body'
  | 'unsupported-body-type'
  | 'script-error'
  | 'sync-xhr-script-skipped'
  | 'hook-error';

export interface InterceptLogEntry {
  id: string;
  timestamp: number;
  level: InterceptLogLevel;
  channel: InterceptLogChannel;
  method: string;
  url: string;
  pageUrl?: string;
  ruleId: string;
  ruleName: string;
  outcome: InterceptLogOutcome;
  actions: InterceptLogAction[];
  reasonCode?: InterceptLogReasonCode;
  detail?: string;
  statusCode?: number;
  durationMs?: number;
}

export type InterceptLogDraft = Omit<InterceptLogEntry, 'id' | 'timestamp'> & {
  id?: string;
  timestamp?: number;
};
