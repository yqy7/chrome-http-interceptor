import type { InterceptResourceType } from '@/types/rule';

export interface NameValuePair {
  name: string;
  value: string;
}

export interface KeyValuePair {
  key: string;
  value: string;
}

export interface CapturedNetworkRequest {
  id: string;
  startedAt: number;
  url: string;
  method: string;
  status: number;
  statusText: string;
  resourceType: InterceptResourceType;
  mimeType?: string;
  size?: number;
  durationMs?: number;
  queryParams: KeyValuePair[];
  requestHeaders: NameValuePair[];
  responseHeaders: NameValuePair[];
  requestBody?: string;
  responseBody?: string;
  responseBodyLoaded?: boolean;
  responseBodyEncoding?: string;
}

export const MAX_CAPTURED_REQUESTS = 500;
export const MAX_CAPTURED_BODY_CHARS = 200_000;

export function mapHarResourceType(harType?: string): InterceptResourceType {
  switch ((harType ?? '').toLowerCase()) {
    case 'xhr':
    case 'fetch':
      return 'xmlhttprequest';
    case 'document':
      return 'main_frame';
    case 'subdocument':
      return 'sub_frame';
    case 'script':
      return 'script';
    case 'stylesheet':
      return 'stylesheet';
    case 'image':
      return 'image';
    case 'font':
      return 'font';
    case 'media':
      return 'media';
    case 'websocket':
      return 'websocket';
    case 'ping':
      return 'ping';
    case 'object':
      return 'object';
    default:
      return 'other';
  }
}

export function parseQueryParamsFromUrl(url: string): KeyValuePair[] {
  try {
    const parsed = new URL(url);
    const out: KeyValuePair[] = [];
    parsed.searchParams.forEach((value, key) => {
      out.push({ key, value });
    });
    return out;
  } catch {
    return [];
  }
}

export function truncateCapturedBody(
  text: string | undefined,
  maxChars: number = MAX_CAPTURED_BODY_CHARS,
): string | undefined {
  if (text === undefined) return undefined;
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n/* ... truncated (${text.length} chars) */`;
}

export function harEntryToCapturedRequest(
  entry: chrome.devtools.network.Request,
  id?: string,
): CapturedNetworkRequest {
  const req = entry.request;
  const resp = entry.response;
  const rawHarType = (entry as unknown as { _resourceType?: string })._resourceType;

  let requestBody: string | undefined;
  if (req.postData?.text !== undefined) {
    requestBody = truncateCapturedBody(req.postData.text);
  } else if (Array.isArray(req.postData?.params) && req.postData.params.length > 0) {
    const sp = new URLSearchParams();
    for (const p of req.postData.params) {
      sp.append(p.name, p.value ?? '');
    }
    requestBody = truncateCapturedBody(sp.toString());
  }

  const queryParams =
    Array.isArray(req.queryString) && req.queryString.length > 0
      ? req.queryString.map((q) => ({ key: q.name, value: q.value }))
      : parseQueryParamsFromUrl(req.url);

  const startedAt = entry.startedDateTime
    ? Date.parse(entry.startedDateTime) || Date.now()
    : Date.now();

  const size =
    resp.content?.size !== undefined && resp.content.size >= 0
      ? resp.content.size
      : resp.bodySize >= 0
        ? resp.bodySize
        : undefined;

  return {
    id:
      id ??
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `net_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`),
    startedAt,
    url: req.url,
    method: (req.method || 'GET').toUpperCase(),
    status: resp.status ?? 0,
    statusText: resp.statusText ?? '',
    resourceType: mapHarResourceType(rawHarType),
    mimeType: resp.content?.mimeType,
    size,
    durationMs:
      typeof entry.time === 'number' && entry.time >= 0
        ? Math.round(entry.time)
        : undefined,
    queryParams,
    requestHeaders: (req.headers ?? []).map((h) => ({
      name: h.name,
      value: h.value,
    })),
    responseHeaders: (resp.headers ?? []).map((h) => ({
      name: h.name,
      value: h.value,
    })),
    requestBody,
    responseBodyLoaded: false,
  };
}
