import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  Pause,
  Trash2,
  Search,
  ExternalLink,
  Plus,
  ArrowRightLeft,
  FileCode2,
  Pencil,
  X,
  CheckCircle2,
  Globe,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { useInterceptorConfig } from '@/hooks/useInterceptorConfig';
import { useI18n } from '@/i18n/useI18n';
import { findMatchingRules } from '@/core/matcher';
import { RUNTIME_MSG_OPEN_OPTIONS_WITH_DRAFT } from '@/core/hook/protocol';
import {
  type CapturedNetworkRequest,
  MAX_CAPTURED_REQUESTS,
  harEntryToCapturedRequest,
  truncateCapturedBody,
} from '@/core/devtools/types';
import {
  type EditRuleIntent,
  buildRuleDraftFromNetworkEntry,
  setPendingRuleDraft,
} from '@/core/devtools/prefill';

type ResourceFilter = 'all' | 'xhr' | 'doc' | 'js' | 'css' | 'img' | 'other';
type DetailTab = 'headers' | 'payload' | 'response';

function matchesResourceFilter(
  resourceType: CapturedNetworkRequest['resourceType'],
  filter: ResourceFilter,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'xhr') return resourceType === 'xmlhttprequest';
  if (filter === 'doc') return resourceType === 'main_frame' || resourceType === 'sub_frame';
  if (filter === 'js') return resourceType === 'script';
  if (filter === 'css') return resourceType === 'stylesheet';
  if (filter === 'img') return resourceType === 'image';
  return !['xmlhttprequest', 'main_frame', 'sub_frame', 'script', 'stylesheet', 'image'].includes(
    resourceType,
  );
}

function getStatusBadgeClass(status: number): string {
  if (status >= 200 && status < 300) return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  if (status >= 300 && status < 400) return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
  if (status >= 400 && status < 500) return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  if (status >= 500) return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
  return 'bg-slate-800 text-slate-300 border-slate-700';
}

function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(ms?: number): string {
  if (ms === undefined || ms < 0) return '-';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatUrlDisplay(rawUrl: string): { path: string; host: string } {
  try {
    const parsed = new URL(rawUrl);
    const path = `${parsed.pathname}${parsed.search}` || '/';
    return { path, host: parsed.host };
  } catch {
    return { path: rawUrl, host: '' };
  }
}

function tryPrettyBody(body?: string): string {
  if (!body) return '';
  const trimmed = body.trim();
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      return body;
    }
  }
  return body;
}

export function App() {
  const { config, setLocale } = useInterceptorConfig();
  const { t } = useI18n(config.locale, setLocale, 'devtools.panelTitle');

  const [requests, setRequests] = useState<CapturedNetworkRequest[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(true);
  const [preserveLog, setPreserveLog] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [resourceFilter, setResourceFilter] = useState<ResourceFilter>('all');
  const [detailTab, setDetailTab] = useState<DetailTab>('headers');

  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;

  const preserveLogRef = useRef(preserveLog);
  preserveLogRef.current = preserveLog;

  const harEntriesRef = useRef<Map<string, chrome.devtools.network.Request>>(new Map());
  const seqRef = useRef(0);

  useEffect(() => {
    const networkApi = chrome.devtools?.network;
    if (!networkApi) return;

    const handleRequestFinished = (entry: chrome.devtools.network.Request) => {
      if (!isRecordingRef.current) return;
      seqRef.current += 1;
      const id = `req_${Date.now()}_${seqRef.current}`;
      const captured = harEntryToCapturedRequest(entry, id);
      harEntriesRef.current.set(id, entry);

      setRequests((prev) => {
        const next = [...prev, captured];
        if (next.length > MAX_CAPTURED_REQUESTS) {
          const removed = next.splice(0, next.length - MAX_CAPTURED_REQUESTS);
          for (const item of removed) {
            harEntriesRef.current.delete(item.id);
          }
        }
        return next;
      });
    };

    const handleNavigated = () => {
      if (preserveLogRef.current) return;
      harEntriesRef.current.clear();
      setRequests([]);
      setSelectedId(null);
    };

    networkApi.onRequestFinished.addListener(handleRequestFinished);
    networkApi.onNavigated.addListener(handleNavigated);

    return () => {
      networkApi.onRequestFinished.removeListener(handleRequestFinished);
      networkApi.onNavigated.removeListener(handleNavigated);
    };
  }, []);

  const selectedRequest = useMemo(
    () => requests.find((item) => item.id === selectedId) ?? null,
    [requests, selectedId],
  );

  // Lazy-load response body when a request is selected
  useEffect(() => {
    if (!selectedRequest || selectedRequest.responseBodyLoaded) return;
    const entry = harEntriesRef.current.get(selectedRequest.id);
    if (!entry || typeof entry.getContent !== 'function') {
      setRequests((prev) =>
        prev.map((item) =>
          item.id === selectedRequest.id ? { ...item, responseBodyLoaded: true } : item,
        ),
      );
      return;
    }

    let cancelled = false;
    entry.getContent((content, encoding) => {
      if (cancelled) return;
      setRequests((prev) =>
        prev.map((item) =>
          item.id === selectedRequest.id
            ? {
                ...item,
                responseBodyLoaded: true,
                responseBodyEncoding: encoding || undefined,
                responseBody:
                  encoding === 'base64' ? content : truncateCapturedBody(content ?? ''),
              }
            : item,
        ),
      );
    });

    return () => {
      cancelled = true;
    };
  }, [selectedRequest]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((req) => {
      if (!matchesResourceFilter(req.resourceType, resourceFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        req.url.toLowerCase().includes(q) ||
        req.method.toLowerCase().includes(q) ||
        String(req.status).includes(q)
      );
    });
  }, [requests, resourceFilter, searchQuery]);

  const matchedRulesMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof findMatchingRules>>();
    for (const req of filteredRequests) {
      map.set(req.id, findMatchingRules(req.url, req.method, config.rules, req.resourceType));
    }
    return map;
  }, [filteredRequests, config.rules]);

  const handleClear = useCallback(() => {
    harEntriesRef.current.clear();
    setRequests([]);
    setSelectedId(null);
  }, []);

  const handleOpenWorkbench = useCallback(() => {
    chrome.runtime.openOptionsPage();
  }, []);

  const jumpToWorkbenchWithIntent = useCallback(
    async (req: CapturedNetworkRequest, intent: EditRuleIntent) => {
      const payload = buildRuleDraftFromNetworkEntry(req, intent);
      await setPendingRuleDraft(payload);
      await chrome.runtime.sendMessage({ type: RUNTIME_MSG_OPEN_OPTIONS_WITH_DRAFT });
    },
    [],
  );

  const selectedMatchedRules = selectedRequest
    ? matchedRulesMap.get(selectedRequest.id) ?? []
    : [];

  const filterOptions: Array<{ key: ResourceFilter; label: string }> = [
    { key: 'all', label: t('devtools.filterAll') },
    { key: 'xhr', label: t('devtools.filterXhrFetch') },
    { key: 'doc', label: t('devtools.filterDoc') },
    { key: 'js', label: t('devtools.filterJs') },
    { key: 'css', label: t('devtools.filterCss') },
    { key: 'img', label: t('devtools.filterImg') },
    { key: 'other', label: t('devtools.filterOther') },
  ];

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100 select-text">
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 pr-2 border-r border-slate-800">
            <BrandLogo size={18} />
            <span className="text-xs font-semibold tracking-tight text-slate-100">
              HTTP Interceptor
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsRecording((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
              isRecording
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {isRecording ? (
              <Circle className="h-3 w-3 fill-rose-400 text-rose-400" />
            ) : (
              <Pause className="h-3 w-3" />
            )}
            <span>{isRecording ? t('devtools.recording') : t('devtools.paused')}</span>
          </button>

          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-1 text-xs text-slate-300 hover:bg-slate-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t('devtools.clear')}</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-1 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={preserveLog}
              onChange={(e) => setPreserveLog(e.target.checked)}
              className="rounded border-slate-600 bg-slate-800 text-indigo-500 focus:ring-indigo-500"
            />
            <span>{t('devtools.preserveLog')}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('devtools.searchPlaceholder')}
              className="w-56 rounded-md border border-slate-700 bg-slate-950 py-1 pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950 p-0.5">
            {filterOptions.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setResourceFilter(opt.key)}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  resourceFilter === opt.key
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <LocaleSwitcher value={config.locale ?? 'auto'} onChange={setLocale} t={t} compact />

          <button
            type="button"
            onClick={handleOpenWorkbench}
            className="inline-flex items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{t('devtools.openWorkbench')}</span>
          </button>
        </div>
      </header>

      {/* Main Split Pane */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left: Request List */}
        <aside className="flex w-[42%] min-w-[300px] max-w-[560px] flex-col border-r border-slate-800 bg-slate-950">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-1.5 text-[11px] text-slate-400">
            <span>{t('devtools.requestsCount', { count: filteredRequests.length })}</span>
          </div>

          {requests.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <Globe className="mb-3 h-8 w-8 text-slate-600" />
              <p className="text-sm font-medium text-slate-300">{t('devtools.emptyTitle')}</p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">{t('devtools.emptyDesc')}</p>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="flex flex-1 items-center justify-center px-6 text-center text-xs text-slate-500">
              {t('devtools.emptyFiltered')}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto divide-y divide-slate-900">
              {filteredRequests.map((req) => {
                const { path, host } = formatUrlDisplay(req.url);
                const matched = matchedRulesMap.get(req.id) ?? [];
                const isSelected = req.id === selectedId;
                return (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => setSelectedId(req.id)}
                    className={`w-full text-left px-3 py-2 transition-colors ${
                      isSelected
                        ? 'bg-indigo-600/20 border-l-2 border-l-indigo-400'
                        : 'hover:bg-slate-900/80 border-l-2 border-l-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-200">
                          {req.method}
                        </span>
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${getStatusBadgeClass(
                            req.status,
                          )}`}
                        >
                          {req.status || '-'}
                        </span>
                        <span className="truncate font-mono text-xs text-slate-100" title={req.url}>
                          {path}
                        </span>
                      </div>

                      {matched.length > 0 && (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 border border-emerald-500/30"
                          title={matched.map((r) => r.name).join(', ')}
                        >
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          {matched.length}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate">{host}</span>
                      <span className="shrink-0 font-mono">
                        {req.resourceType} · {formatDuration(req.durationMs)} ·{' '}
                        {formatBytes(req.size)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right: Detail Inspector */}
        <main className="flex flex-1 min-w-0 flex-col bg-slate-950">
          {!selectedRequest ? (
            <div className="flex flex-1 items-center justify-center px-6 text-center text-xs text-slate-500">
              {t('devtools.selectRequest')}
            </div>
          ) : (
            <>
              {/* Request summary & quick rule creation actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/50 px-4 py-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-200">
                    {selectedRequest.method}
                  </span>
                  <span
                    className="truncate font-mono text-xs text-slate-300"
                    title={selectedRequest.url}
                  >
                    {selectedRequest.url}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      jumpToWorkbenchWithIntent(selectedRequest, { type: 'create-rule' })
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('devtools.createRule')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      jumpToWorkbenchWithIntent(selectedRequest, { type: 'redirect-url' })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    <span>{t('devtools.redirectUrl')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      jumpToWorkbenchWithIntent(selectedRequest, { type: 'mock-response' })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700"
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                    <span>{t('devtools.mockResponse')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      jumpToWorkbenchWithIntent(selectedRequest, { type: 'edit-status-code' })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>{t('devtools.editStatusCode')}</span>
                  </button>
                </div>
              </div>

              {/* Detail Tabs */}
              <div className="flex items-center gap-1 border-b border-slate-800 px-4 pt-1.5 bg-slate-900/30">
                {(
                  [
                    { key: 'headers', label: t('devtools.tabHeaders') },
                    { key: 'payload', label: t('devtools.tabPayload') },
                    { key: 'response', label: t('devtools.tabResponse') },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setDetailTab(tab.key)}
                    className={`border-b-2 px-3 py-1.5 text-xs font-medium transition-colors ${
                      detailTab === tab.key
                        ? 'border-indigo-400 text-indigo-300'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                {detailTab === 'headers' && (
                  <>
                    {/* General */}
                    <section className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {t('devtools.sectionGeneral')}
                      </h3>
                      <dl className="grid grid-cols-[130px_1fr] gap-y-1.5 gap-x-3 text-xs">
                        <dt className="text-slate-400">{t('devtools.requestUrl')}</dt>
                        <dd className="break-all font-mono text-slate-100">
                          {selectedRequest.url}
                        </dd>

                        <dt className="text-slate-400">{t('devtools.requestMethod')}</dt>
                        <dd className="font-mono text-slate-100">{selectedRequest.method}</dd>

                        <dt className="text-slate-400">{t('devtools.statusCode')}</dt>
                        <dd className="font-mono text-slate-100">
                          {selectedRequest.status} {selectedRequest.statusText}
                        </dd>

                        <dt className="text-slate-400">{t('devtools.resourceType')}</dt>
                        <dd className="font-mono text-slate-100">{selectedRequest.resourceType}</dd>

                        <dt className="text-slate-400">{t('devtools.mimeType')}</dt>
                        <dd className="font-mono text-slate-100">
                          {selectedRequest.mimeType || '-'}
                        </dd>

                        <dt className="text-slate-400">{t('devtools.duration')}</dt>
                        <dd className="font-mono text-slate-100">
                          {formatDuration(selectedRequest.durationMs)}
                        </dd>

                        <dt className="text-slate-400">{t('devtools.size')}</dt>
                        <dd className="font-mono text-slate-100">
                          {formatBytes(selectedRequest.size)}
                        </dd>

                        {selectedMatchedRules.length > 0 && (
                          <>
                            <dt className="text-slate-400">
                              {t('devtools.matchedRules', { count: selectedMatchedRules.length })}
                            </dt>
                            <dd className="flex flex-wrap gap-1">
                              {selectedMatchedRules.map((rule) => (
                                <span
                                  key={rule.id}
                                  className="rounded bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[11px] text-emerald-300"
                                >
                                  {rule.name}
                                </span>
                              ))}
                            </dd>
                          </>
                        )}
                      </dl>
                    </section>

                    {/* Request Headers */}
                    <section className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {t('devtools.sectionRequestHeaders')} (
                        {selectedRequest.requestHeaders.length})
                      </h3>
                      {selectedRequest.requestHeaders.length === 0 ? (
                        <p className="text-xs text-slate-500">{t('devtools.noHeaders')}</p>
                      ) : (
                        <div className="divide-y divide-slate-800/80">
                          {selectedRequest.requestHeaders.map((h, idx) => (
                            <div
                              key={`${h.name}-${idx}`}
                              className="group flex items-start justify-between gap-3 py-1.5 text-xs"
                            >
                              <div className="grid min-w-0 flex-1 grid-cols-[180px_1fr] gap-2">
                                <span className="break-all font-mono font-medium text-indigo-300">
                                  {h.name}
                                </span>
                                <span className="break-all font-mono text-slate-200">{h.value}</span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1 opacity-80 group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToWorkbenchWithIntent(selectedRequest, {
                                      type: 'edit-request-header',
                                      name: h.name,
                                      value: h.value,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200 hover:bg-indigo-600 hover:border-indigo-500"
                                >
                                  <Pencil className="h-2.5 w-2.5" />
                                  <span>{t('devtools.editHeader')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToWorkbenchWithIntent(selectedRequest, {
                                      type: 'remove-request-header',
                                      name: h.name,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-rose-300 hover:bg-rose-600/30 hover:border-rose-500/50"
                                >
                                  <X className="h-2.5 w-2.5" />
                                  <span>{t('devtools.removeHeader')}</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* Response Headers */}
                    <section className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {t('devtools.sectionResponseHeaders')} (
                        {selectedRequest.responseHeaders.length})
                      </h3>
                      {selectedRequest.responseHeaders.length === 0 ? (
                        <p className="text-xs text-slate-500">{t('devtools.noHeaders')}</p>
                      ) : (
                        <div className="divide-y divide-slate-800/80">
                          {selectedRequest.responseHeaders.map((h, idx) => (
                            <div
                              key={`${h.name}-${idx}`}
                              className="group flex items-start justify-between gap-3 py-1.5 text-xs"
                            >
                              <div className="grid min-w-0 flex-1 grid-cols-[180px_1fr] gap-2">
                                <span className="break-all font-mono font-medium text-emerald-300">
                                  {h.name}
                                </span>
                                <span className="break-all font-mono text-slate-200">{h.value}</span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1 opacity-80 group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToWorkbenchWithIntent(selectedRequest, {
                                      type: 'edit-response-header',
                                      name: h.name,
                                      value: h.value,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200 hover:bg-indigo-600 hover:border-indigo-500"
                                >
                                  <Pencil className="h-2.5 w-2.5" />
                                  <span>{t('devtools.editHeader')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToWorkbenchWithIntent(selectedRequest, {
                                      type: 'remove-response-header',
                                      name: h.name,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-rose-300 hover:bg-rose-600/30 hover:border-rose-500/50"
                                >
                                  <X className="h-2.5 w-2.5" />
                                  <span>{t('devtools.removeHeader')}</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </>
                )}

                {detailTab === 'payload' && (
                  <>
                    {/* Query String Parameters */}
                    <section className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {t('devtools.sectionQueryParams')} ({selectedRequest.queryParams.length})
                      </h3>
                      {selectedRequest.queryParams.length === 0 ? (
                        <p className="text-xs text-slate-500">{t('devtools.noQueryParams')}</p>
                      ) : (
                        <div className="divide-y divide-slate-800/80">
                          {selectedRequest.queryParams.map((qp, idx) => (
                            <div
                              key={`${qp.key}-${idx}`}
                              className="group flex items-start justify-between gap-3 py-1.5 text-xs"
                            >
                              <div className="grid min-w-0 flex-1 grid-cols-[180px_1fr] gap-2">
                                <span className="break-all font-mono font-medium text-sky-300">
                                  {qp.key}
                                </span>
                                <span className="break-all font-mono text-slate-200">
                                  {qp.value}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1 opacity-80 group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToWorkbenchWithIntent(selectedRequest, {
                                      type: 'edit-query-param',
                                      key: qp.key,
                                      value: qp.value,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200 hover:bg-indigo-600 hover:border-indigo-500"
                                >
                                  <Pencil className="h-2.5 w-2.5" />
                                  <span>{t('devtools.editParam')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToWorkbenchWithIntent(selectedRequest, {
                                      type: 'remove-query-param',
                                      key: qp.key,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-rose-300 hover:bg-rose-600/30 hover:border-rose-500/50"
                                >
                                  <X className="h-2.5 w-2.5" />
                                  <span>{t('devtools.removeParam')}</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* Request Payload */}
                    <section className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          {t('devtools.sectionRequestBody')}
                        </h3>
                        <button
                          type="button"
                          onClick={() =>
                            jumpToWorkbenchWithIntent(selectedRequest, {
                              type: 'edit-request-body',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-indigo-600 hover:border-indigo-500"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                          <span>{t('devtools.editBody')}</span>
                        </button>
                      </div>
                      {!selectedRequest.requestBody ? (
                        <p className="text-xs text-slate-500">{t('devtools.noRequestBody')}</p>
                      ) : (
                        <pre className="max-h-[420px] overflow-auto rounded border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-200 whitespace-pre-wrap break-all">
                          {tryPrettyBody(selectedRequest.requestBody)}
                        </pre>
                      )}
                    </section>
                  </>
                )}

                {detailTab === 'response' && (
                  <section className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {t('devtools.sectionResponseBody')}
                      </h3>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            jumpToWorkbenchWithIntent(selectedRequest, {
                              type: 'edit-response-body',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-indigo-600 hover:border-indigo-500"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                          <span>{t('devtools.editBody')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            jumpToWorkbenchWithIntent(selectedRequest, { type: 'mock-response' })
                          }
                          className="inline-flex items-center gap-1 rounded border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[11px] text-indigo-300 hover:bg-indigo-500/25"
                        >
                          <FileCode2 className="h-2.5 w-2.5" />
                          <span>{t('devtools.mockResponse')}</span>
                        </button>
                      </div>
                    </div>

                    {!selectedRequest.responseBodyLoaded ? (
                      <p className="text-xs text-slate-400">{t('devtools.loadingResponse')}</p>
                    ) : selectedRequest.responseBodyEncoding === 'base64' ? (
                      <p className="text-xs text-slate-400">
                        {t('devtools.binaryResponse', {
                          mimeType: selectedRequest.mimeType || 'application/octet-stream',
                        })}
                      </p>
                    ) : !selectedRequest.responseBody ? (
                      <p className="text-xs text-slate-500">{t('devtools.noResponseBody')}</p>
                    ) : (
                      <pre className="max-h-[520px] overflow-auto rounded border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-200 whitespace-pre-wrap break-all">
                        {tryPrettyBody(selectedRequest.responseBody)}
                      </pre>
                    )}
                  </section>
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
