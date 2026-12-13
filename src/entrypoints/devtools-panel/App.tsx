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
  Copy,
  Download,
  Image as ImageIcon,
  Terminal,
  Archive,
  Eye,
  Code2,
  Check,
  ListFilter,
  Ban,
  Cookie,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { CodeEditor } from '@/components/CodeEditor';
import { detectJsonOrTextLanguage } from '@/components/codeEditorUtils';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';
import { FieldCopyButton } from './FieldCopyButton';
import { CookiesView } from './CookiesView';
import { useAppTheme } from '@/hooks/useAppTheme';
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
import {
  ASSETS_MANIFEST_FILENAME,
  buildAssetsManifest,
  buildCurlCommand,
  buildImageDataUrl,
  classifyAssetCategory,
  createZipBlob,
  decodeCapturedContentToBytes,
  deriveFilenameFromEntry,
  isPreviewableImage,
  isSvgAsset,
  resolveUniqueAssetNames,
  triggerBlobDownload,
} from '@/core/devtools/export';
import type { InterceptRule } from '@/types/rule';

type MainView = 'requests' | 'assets' | 'cookies';
type ResourceFilter = 'all' | 'xhr' | 'doc' | 'js' | 'css' | 'img' | 'other';
type AssetFilter = 'all' | 'image' | 'json' | 'script' | 'stylesheet' | 'font' | 'other';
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
  if (status >= 200 && status < 300) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30';
  }
  if (status >= 300 && status < 400) {
    return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30';
  }
  if (status >= 400 && status < 500) {
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30';
  }
  if (status >= 500) {
    return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30';
  }
  return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-[#35363a] dark:text-[#9aa0a6] dark:border-[#3c4043]';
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

function collectRuleActions(rule: InterceptRule): string[] {
  const actions: string[] = [];
  const request = rule.requestModify;
  const response = rule.responseModify;

  if (request?.blockRequest) actions.push('block');
  if (request?.redirect && request.redirect.mode !== 'none') actions.push('redirect');
  if (request?.script?.enabled) actions.push('requestScript');
  if (request?.body && request.body.mode !== 'none') actions.push('requestBody');
  if (response?.script?.enabled) actions.push('responseScript');
  if (response?.body && response.body.mode !== 'none') actions.push('responseBody');
  if (response?.statusCode !== undefined) actions.push('responseStatus');
  if ((response?.headers?.filter((h) => h.name.trim().length > 0).length ?? 0) > 0) {
    actions.push('responseHeaders');
  }
  if (response?.shortCircuitMock) actions.push('shortCircuitMock');
  if ((response?.delayMs ?? 0) > 0) actions.push('delay');

  return actions;
}

/** Reads the inspected page URL; resolves `null` when it is unavailable. */
function readInspectedSourceUrl(): Promise<string | null> {
  return new Promise((resolve) => {
    const inspected = chrome.devtools?.inspectedWindow;
    if (!inspected || typeof inspected.eval !== 'function') {
      resolve(null);
      return;
    }
    try {
      inspected.eval('location.href', (result) => {
        resolve(typeof result === 'string' && result ? result : null);
      });
    } catch {
      resolve(null);
    }
  });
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
  const { config, setLocale, setTheme } = useInterceptorConfig();
  const { t } = useI18n(config.locale, setLocale, 'devtools.panelTitle');
  const resolvedTheme = useAppTheme(config.theme, { useDevToolsApi: true });

  const [mainView, setMainView] = useState<MainView>('requests');
  const [requests, setRequests] = useState<CapturedNetworkRequest[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectedUrl, setInspectedUrl] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(true);
  const [preserveLog, setPreserveLog] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [resourceFilter, setResourceFilter] = useState<ResourceFilter>('all');
  const [assetFilter, setAssetFilter] = useState<AssetFilter>('all');
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(() => new Set());
  const [detailTab, setDetailTab] = useState<DetailTab>('headers');
  const [svgViewMode, setSvgViewMode] = useState<'preview' | 'source'>('preview');
  const [imageDims, setImageDims] = useState<{ width: number; height: number } | null>(null);
  const [actionFeedback, setActionFeedback] = useState<Record<string, string>>({});
  const [exportingZip, setExportingZip] = useState(false);
  const [zipNotice, setZipNotice] = useState<string | null>(null);

  const refreshInspectedUrl = useCallback(async (): Promise<string | null> => {
    const url = await readInspectedSourceUrl();
    setInspectedUrl(url);
    return url;
  }, []);

  const inspectedTabId = chrome.devtools?.inspectedWindow?.tabId ?? null;

  useEffect(() => {
    void refreshInspectedUrl();
  }, [refreshInspectedUrl]);

  useEffect(() => {
    if (mainView !== 'cookies') return;
    void refreshInspectedUrl();
  }, [mainView, refreshInspectedUrl]);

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
      void refreshInspectedUrl();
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
  }, [refreshInspectedUrl]);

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
    setSelectedAssetIds(new Set());
    setZipNotice(null);
  }, []);

  const showFeedback = useCallback((key: string, label: string) => {
    setActionFeedback((prev) => ({ ...prev, [key]: label }));
    setTimeout(() => {
      setActionFeedback((prev) => {
        if (prev[key] !== label) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }, 1500);
  }, []);

  const copyTextWithFeedback = useCallback(
    async (key: string, text: string): Promise<boolean> => {
      try {
        await navigator.clipboard.writeText(text);
        showFeedback(key, t('devtools.copied'));
        return true;
      } catch {
        // Fallback textarea copy inside DevTools panel
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          const copied = document.execCommand('copy');
          document.body.removeChild(ta);
          if (!copied) throw new Error('Copy command was rejected');
          showFeedback(key, t('devtools.copied'));
          return true;
        } catch {
          showFeedback(key, t('devtools.copyFailed'));
          return false;
        }
      }
    },
    [showFeedback, t],
  );

  const ensureEntryContent = useCallback(
    async (
      req: CapturedNetworkRequest,
    ): Promise<{ body?: string; encoding?: string }> => {
      if (req.responseBodyLoaded) {
        return { body: req.responseBody, encoding: req.responseBodyEncoding };
      }
      const entry = harEntriesRef.current.get(req.id);
      if (!entry || typeof entry.getContent !== 'function') {
        setRequests((prev) =>
          prev.map((item) =>
            item.id === req.id ? { ...item, responseBodyLoaded: true } : item,
          ),
        );
        return { body: undefined, encoding: undefined };
      }

      return new Promise((resolve) => {
        entry.getContent((content, encoding) => {
          const normalizedBody =
            encoding === 'base64' ? content : truncateCapturedBody(content ?? '');
          const normalizedEncoding = encoding || undefined;
          setRequests((prev) =>
            prev.map((item) =>
              item.id === req.id
                ? {
                    ...item,
                    responseBodyLoaded: true,
                    responseBodyEncoding: normalizedEncoding,
                    responseBody: normalizedBody,
                  }
                : item,
            ),
          );
          resolve({ body: normalizedBody, encoding: normalizedEncoding });
        });
      });
    },
    [],
  );

  const saveSingleRequest = useCallback(
    async (req: CapturedNetworkRequest, feedbackKey = 'save-response') => {
      const { body, encoding } = await ensureEntryContent(req);
      if (!body) {
        showFeedback(feedbackKey, t('devtools.noContentToSave'));
        return;
      }
      const bytes = decodeCapturedContentToBytes(body, encoding);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const mime = req.mimeType?.split(';')[0]?.trim() || 'application/octet-stream';
      const blob = new Blob([copy.buffer], { type: mime });
      triggerBlobDownload(blob, deriveFilenameFromEntry(req));
      showFeedback(feedbackKey, t('devtools.saved'));
    },
    [ensureEntryContent, showFeedback, t],
  );

  useEffect(() => {
    setImageDims(null);
    setSvgViewMode('preview');
  }, [selectedId]);

  const assetItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests
      .map((req) => ({
        req,
        category: classifyAssetCategory(req),
        filename: deriveFilenameFromEntry(req),
      }))
      .filter(({ req, filename }) => {
        if (!q) return true;
        return (
          req.url.toLowerCase().includes(q) ||
          filename.toLowerCase().includes(q) ||
          (req.mimeType?.toLowerCase().includes(q) ?? false)
        );
      });
  }, [requests, searchQuery]);

  const assetCounts = useMemo(() => {
    const counts: Record<AssetFilter, number> = {
      all: assetItems.length,
      image: 0,
      json: 0,
      script: 0,
      stylesheet: 0,
      font: 0,
      other: 0,
    };
    for (const item of assetItems) {
      if (item.category === 'image') counts.image += 1;
      else if (item.category === 'json') counts.json += 1;
      else if (item.category === 'script') counts.script += 1;
      else if (item.category === 'stylesheet') counts.stylesheet += 1;
      else if (item.category === 'font') counts.font += 1;
      else counts.other += 1;
    }
    return counts;
  }, [assetItems]);

  const filteredAssets = useMemo(() => {
    if (assetFilter === 'all') return assetItems;
    if (assetFilter === 'other') {
      return assetItems.filter(
        (item) => item.category === 'other' || item.category === 'media',
      );
    }
    return assetItems.filter((item) => item.category === assetFilter);
  }, [assetItems, assetFilter]);

  // Lazy-load image thumbnails when viewing Assets
  useEffect(() => {
    if (mainView !== 'assets') return;
    const pendingImages = filteredAssets
      .filter(({ req }) => isPreviewableImage(req) && !req.responseBodyLoaded)
      .slice(0, 24);
    if (pendingImages.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const { req } of pendingImages) {
        if (cancelled) break;
        await ensureEntryContent(req);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mainView, filteredAssets, ensureEntryContent]);

  const toggleAssetSelection = useCallback((id: string) => {
    setSelectedAssetIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const allFilteredSelected =
    filteredAssets.length > 0 &&
    filteredAssets.every((item) => selectedAssetIds.has(item.req.id));

  const toggleSelectAllFiltered = useCallback(() => {
    setSelectedAssetIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const item of filteredAssets) {
          next.delete(item.req.id);
        }
      } else {
        for (const item of filteredAssets) {
          next.add(item.req.id);
        }
      }
      return next;
    });
  }, [allFilteredSelected, filteredAssets]);

  const exportSelectedAssetsAsZip = useCallback(async () => {
    const selectedReqs = requests.filter((r) => selectedAssetIds.has(r.id));
    if (selectedReqs.length === 0 || exportingZip) return;

    setExportingZip(true);
    setZipNotice(null);
    try {
      const prepared: Array<{
        req: CapturedNetworkRequest;
        body: string;
        encoding?: string;
        baseName: string;
      }> = [];
      let skipped = 0;

      for (const req of selectedReqs) {
        const { body, encoding } = await ensureEntryContent(req);
        if (!body) {
          skipped += 1;
          continue;
        }
        prepared.push({ req, body, encoding, baseName: deriveFilenameFromEntry(req) });
      }

      if (prepared.length === 0) {
        setZipNotice(t('devtools.assetsSkippedNotice', { count: skipped }));
        return;
      }

      // Resolve names up front (reserving the manifest) so manifest paths
      // always match the files actually present in the archive.
      const resolvedNames = resolveUniqueAssetNames(
        prepared.map((item) => item.baseName),
        [ASSETS_MANIFEST_FILENAME],
      );

      const files: Array<{ name: string; data: Uint8Array }> = prepared.map(
        (item, index) => ({
          name: resolvedNames[index]!,
          data: decodeCapturedContentToBytes(item.body, item.encoding),
        }),
      );

      const manifestAssets = prepared.map((item, index) => {
        const matchedRule = findMatchingRules(
          item.req.url,
          item.req.method,
          config.rules,
          item.req.resourceType,
        )[0];
        return {
          path: resolvedNames[index]!,
          url: item.req.url,
          method: item.req.method,
          status: item.req.status,
          mimeType: item.req.mimeType ?? null,
          size: item.req.size ?? null,
          ...(matchedRule
            ? {
                ruleId: matchedRule.id,
                ruleName: matchedRule.name,
                actions: collectRuleActions(matchedRule),
              }
            : {}),
        };
      });

      const manifest = buildAssetsManifest(manifestAssets, {
        generatedAt: new Date(),
        extensionVersion: chrome.runtime.getManifest().version,
        sourceUrl: await readInspectedSourceUrl(),
      });
      files.push({
        name: ASSETS_MANIFEST_FILENAME,
        data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)),
      });

      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const zipBlob = createZipBlob(files);
      triggerBlobDownload(zipBlob, `http-interceptor-assets-${stamp}.zip`);

      if (skipped > 0) {
        setZipNotice(t('devtools.assetsSkippedNotice', { count: skipped }));
      }
    } finally {
      setExportingZip(false);
    }
  }, [requests, selectedAssetIds, exportingZip, ensureEntryContent, t, config.rules]);

  const handleOpenWorkbench = useCallback(() => {
    chrome.runtime.openOptionsPage();
  }, []);

  const openRuleInOptions = useCallback((ruleId: string) => {
    const optionsUrl = chrome.runtime.getURL('/options.html');
    const target = `${optionsUrl}?ruleId=${encodeURIComponent(ruleId)}`;
    void chrome.tabs.create({ url: target });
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
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-white text-slate-900 select-text dark:bg-[#202124] dark:text-[#e8eaed]">
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-[#3c4043] dark:bg-[#292a2d]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 border-r border-slate-200 pr-2 dark:border-[#3c4043]">
            <BrandLogo size={18} />
            <span className="text-xs font-semibold tracking-tight text-slate-900 dark:text-[#e8eaed]">
              HTTP Interceptor
            </span>
          </div>

          <div className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-white p-0.5 dark:border-[#3c4043] dark:bg-[#202124]">
            <button
              type="button"
              onClick={() => setMainView('requests')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                mainView === 'requests'
                  ? 'bg-indigo-600 text-white dark:bg-[#1a73e8]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
              }`}
            >
              <ListFilter className="h-3 w-3" />
              <span>{t('devtools.viewRequests')}</span>
            </button>
            <button
              type="button"
              onClick={() => setMainView('assets')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                mainView === 'assets'
                  ? 'bg-indigo-600 text-white dark:bg-[#1a73e8]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
              }`}
            >
              <ImageIcon className="h-3 w-3" />
              <span>{t('devtools.viewAssets')}</span>
            </button>
            <button
              type="button"
              onClick={() => setMainView('cookies')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                mainView === 'cookies'
                  ? 'bg-indigo-600 text-white dark:bg-[#1a73e8]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
              }`}
            >
              <Cookie className="h-3 w-3" />
              <span>{t('devtools.viewCookies')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsRecording((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
              isRecording
                ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]'
            }`}
          >
            {isRecording ? (
              <Circle className="h-3 w-3 fill-rose-500 text-rose-500 dark:fill-rose-400 dark:text-rose-400" />
            ) : (
              <Pause className="h-3 w-3" />
            )}
            <span>{isRecording ? t('devtools.recording') : t('devtools.paused')}</span>
          </button>

          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t('devtools.clear')}</span>
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 px-1 text-xs text-slate-600 dark:text-[#9aa0a6]">
            <input
              type="checkbox"
              checked={preserveLog}
              onChange={(e) => setPreserveLog(e.target.checked)}
              className="rounded border-slate-300 bg-white text-indigo-600 focus:ring-indigo-500 dark:border-[#5f6368] dark:bg-[#202124]"
            />
            <span>{t('devtools.preserveLog')}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mainView !== 'cookies' && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-[#9aa0a6]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('devtools.searchPlaceholder')}
                className="w-56 rounded-md border border-slate-200 bg-white py-1 pl-7 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
              />
            </div>
          )}

          {mainView === 'requests' && (
            <div className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-white p-0.5 dark:border-[#3c4043] dark:bg-[#202124]">
              {filterOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setResourceFilter(opt.key)}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    resourceFilter === opt.key
                      ? 'bg-indigo-600 text-white dark:bg-[#1a73e8] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Theme Switcher */}
          <ThemeSwitcher
            compact
            value={config.theme ?? 'auto'}
            resolvedTheme={resolvedTheme}
            onChange={(next) => void setTheme(next)}
            t={t}
            autoLabelKey="devtools.themeAuto"
          />

          <LocaleSwitcher value={config.locale ?? 'auto'} onChange={setLocale} t={t} compact />

          <button
            type="button"
            onClick={handleOpenWorkbench}
            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-[#8ab4f8]/30 dark:bg-[#1a73e8]/15 dark:text-[#8ab4f8] dark:hover:bg-[#1a73e8]/25"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{t('devtools.openWorkbench')}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      {mainView === 'cookies' ? (
        <CookiesView
          t={t}
          pageUrl={inspectedUrl}
          inspectedTabId={inspectedTabId}
          selectedRequest={selectedRequest}
          rules={config.rules}
          onOpenRule={openRuleInOptions}
          onRefreshPageUrl={refreshInspectedUrl}
        />
      ) : mainView === 'assets' ? (
        <div className="flex min-h-0 flex-1 flex-col bg-white dark:bg-[#202124]">
          {/* Assets Sub-Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/60 px-4 py-2 dark:border-[#3c4043] dark:bg-[#292a2d]/60">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { key: 'all', label: t('devtools.assetsAll', { count: assetCounts.all }) },
                  { key: 'image', label: t('devtools.assetsImage', { count: assetCounts.image }) },
                  { key: 'json', label: t('devtools.assetsJson', { count: assetCounts.json }) },
                  { key: 'script', label: t('devtools.assetsScript', { count: assetCounts.script }) },
                  { key: 'stylesheet', label: t('devtools.assetsStylesheet', { count: assetCounts.stylesheet }) },
                  { key: 'font', label: t('devtools.assetsFont', { count: assetCounts.font }) },
                  { key: 'other', label: t('devtools.assetsOther', { count: assetCounts.other }) },
                ] as Array<{ key: AssetFilter; label: string }>
              ).map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setAssetFilter(cat.key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    assetFilter === cat.key
                      ? 'bg-indigo-600 text-white dark:bg-[#1a73e8]'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={filteredAssets.length === 0}
                onClick={toggleSelectAllFiltered}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
              >
                {allFilteredSelected
                  ? t('devtools.assetsClearSelection')
                  : t('devtools.assetsSelectAll')}
              </button>

              <button
                type="button"
                disabled={selectedAssetIds.size === 0 || exportingZip}
                onClick={() => void exportSelectedAssetsAsZip()}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>
                  {exportingZip
                    ? t('devtools.assetsExporting')
                    : t('devtools.assetsExportZip', { count: selectedAssetIds.size })}
                </span>
              </button>
            </div>
          </div>

          {zipNotice && (
            <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
              {zipNotice}
            </div>
          )}

          {/* Assets Grid */}
          <div className="flex-1 overflow-y-auto p-4">
            {filteredAssets.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-[#9aa0a6]">
                <ImageIcon className="mb-2 h-8 w-8 text-slate-300 dark:text-[#5f6368]" />
                <p>{t('devtools.assetsEmpty')}</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {filteredAssets.map(({ req, category, filename }) => {
                  const isChecked = selectedAssetIds.has(req.id);
                  const dataUrl =
                    category === 'image' ? buildImageDataUrl(req) : null;
                  const { host } = formatUrlDisplay(req.url);
                  const saveKey = `asset-save-${req.id}`;
                  const copyKey = `asset-copy-${req.id}`;

                  return (
                    <div
                      key={req.id}
                      className={`flex flex-col overflow-hidden rounded-lg border bg-white transition-colors dark:bg-[#292a2d] ${
                        isChecked
                          ? 'border-indigo-500 ring-1 ring-indigo-500/30 dark:border-[#8ab4f8] dark:ring-[#8ab4f8]/30'
                          : 'border-slate-200 hover:border-slate-300 dark:border-[#3c4043] dark:hover:border-[#5f6368]'
                      }`}
                    >
                      {/* Thumbnail / Type Preview */}
                      <div
                        onClick={() => {
                          setSelectedId(req.id);
                          setDetailTab('response');
                          setMainView('requests');
                        }}
                        className="relative flex h-28 cursor-pointer items-center justify-center overflow-hidden border-b border-slate-200 bg-slate-50 dark:border-[#3c4043] dark:bg-[#1a1b1e]"
                        style={
                          category === 'image'
                            ? {
                                backgroundImage:
                                  resolvedTheme === 'dark'
                                    ? 'linear-gradient(45deg, #25262a 25%, transparent 25%), linear-gradient(-45deg, #25262a 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #25262a 75%), linear-gradient(-45deg, transparent 75%, #25262a 75%)'
                                    : 'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
                                backgroundSize: '16px 16px',
                                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
                              }
                            : undefined
                        }
                      >
                        <label
                          onClick={(e) => e.stopPropagation()}
                          className="absolute left-2 top-2 z-10 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded border border-slate-300 bg-white/90 shadow-2xs dark:border-[#5f6368] dark:bg-[#202124]/90"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleAssetSelection(req.id)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                        </label>

                        {dataUrl ? (
                          <img
                            src={dataUrl}
                            alt={filename}
                            className="max-h-full max-w-full object-contain p-2"
                          />
                        ) : (
                          <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-semibold uppercase text-slate-600 dark:border-[#3c4043] dark:bg-[#292a2d] dark:text-[#9aa0a6]">
                            {category}
                          </span>
                        )}
                      </div>

                      {/* Card Body */}
                      <div className="flex flex-1 flex-col justify-between p-2.5">
                        <div>
                          <p
                            className="truncate font-mono text-xs font-medium text-slate-900 dark:text-[#e8eaed]"
                            title={filename}
                          >
                            {filename}
                          </p>
                          <p
                            className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-[#9aa0a6]"
                            title={req.url}
                          >
                            {host} · {formatBytes(req.size)}
                          </p>
                        </div>

                        <div className="mt-2.5 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(req.id);
                              setDetailTab('response');
                              setMainView('requests');
                            }}
                            className="flex-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                          >
                            {t('devtools.assetsInspect')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void saveSingleRequest(req, saveKey)}
                            title={t('devtools.assetsSaveFile')}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#1a73e8]/20 dark:hover:text-[#8ab4f8]"
                          >
                            <Download className="h-3 w-3" />
                            <span>
                              {actionFeedback[saveKey] ?? t('devtools.assetsSaveFile')}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void copyTextWithFeedback(copyKey, req.url)}
                            title={t('devtools.copyUrl')}
                            className="inline-flex items-center justify-center rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
                          >
                            {actionFeedback[copyKey] ? (
                              <Check className="h-3 w-3 text-emerald-500" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: Request List */}
        <aside className="flex w-[42%] min-w-[300px] max-w-[560px] flex-col border-r border-slate-200 bg-white dark:border-[#3c4043] dark:bg-[#202124]">
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-1.5 text-[11px] text-slate-500 dark:border-[#3c4043] dark:text-[#9aa0a6]">
            <span>{t('devtools.requestsCount', { count: filteredRequests.length })}</span>
          </div>

          {requests.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <Globe className="mb-3 h-8 w-8 text-slate-300 dark:text-[#5f6368]" />
              <p className="text-sm font-medium text-slate-700 dark:text-[#e8eaed]">
                {t('devtools.emptyTitle')}
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-[#9aa0a6]">
                {t('devtools.emptyDesc')}
              </p>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="flex flex-1 items-center justify-center px-6 text-center text-xs text-slate-500 dark:text-[#9aa0a6]">
              {t('devtools.emptyFiltered')}
            </div>
          ) : (
            <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-[#2e3034]">
              {filteredRequests.map((req) => {
                const { path, host } = formatUrlDisplay(req.url);
                const matched = matchedRulesMap.get(req.id) ?? [];
                const isSelected = req.id === selectedId;
                return (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => setSelectedId(req.id)}
                    className={`w-full border-l-2 px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-l-indigo-500 bg-indigo-50/80 dark:border-l-[#8ab4f8] dark:bg-[#1a73e8]/15'
                        : 'border-l-transparent hover:bg-slate-50 dark:hover:bg-[#292a2d]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-[#35363a] dark:text-[#e8eaed]">
                          {req.method}
                        </span>
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${getStatusBadgeClass(
                            req.status,
                          )}`}
                        >
                          {req.status || '-'}
                        </span>
                        <span
                          className="truncate font-mono text-xs text-slate-900 dark:text-[#e8eaed]"
                          title={req.url}
                        >
                          {path}
                        </span>
                      </div>

                      {matched.length > 0 && (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                          title={matched.map((r) => r.name).join(', ')}
                        >
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          {matched.length}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#9aa0a6]">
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
        <main className="flex min-w-0 flex-1 flex-col bg-white dark:bg-[#202124]">
          {!selectedRequest ? (
            <div className="flex flex-1 items-center justify-center px-6 text-center text-xs text-slate-500 dark:text-[#9aa0a6]">
              {t('devtools.selectRequest')}
            </div>
          ) : (
            <>
              {/* Request summary & quick rule creation actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5 dark:border-[#3c4043] dark:bg-[#292a2d]/70">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-800 dark:bg-[#35363a] dark:text-[#e8eaed]">
                    {selectedRequest.method}
                  </span>
                  <span
                    className="cursor-text truncate font-mono text-xs text-slate-700 dark:text-[#e8eaed]"
                    title={selectedRequest.url}
                  >
                    {selectedRequest.url}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextWithFeedback('copy-url', selectedRequest.url)
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                  >
                    {actionFeedback['copy-url'] ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{actionFeedback['copy-url'] ?? t('devtools.copyUrl')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void copyTextWithFeedback(
                        'copy-curl',
                        buildCurlCommand(selectedRequest),
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                  >
                    {actionFeedback['copy-curl'] ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Terminal className="h-3.5 w-3.5" />
                    )}
                    <span>{actionFeedback['copy-curl'] ?? t('devtools.copyCurl')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void saveSingleRequest(selectedRequest, 'save-response')
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {actionFeedback['save-response'] ?? t('devtools.saveResponse')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      jumpToWorkbenchWithIntent(selectedRequest, { type: 'create-rule' })
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('devtools.createRule')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      jumpToWorkbenchWithIntent(selectedRequest, { type: 'block-url' })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>{t('devtools.blockUrl')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      jumpToWorkbenchWithIntent(selectedRequest, { type: 'redirect-url' })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    <span>{t('devtools.redirectUrl')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      jumpToWorkbenchWithIntent(selectedRequest, { type: 'mock-response' })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                    <span>{t('devtools.mockResponse')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      jumpToWorkbenchWithIntent(selectedRequest, { type: 'edit-status-code' })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>{t('devtools.editStatusCode')}</span>
                  </button>
                </div>
              </div>

              {/* Detail Tabs */}
              <div className="flex items-center gap-1 border-b border-slate-200 bg-slate-50/40 px-4 pt-1.5 dark:border-[#3c4043] dark:bg-[#292a2d]/40">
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
                        ? 'border-indigo-600 text-indigo-700 dark:border-[#8ab4f8] dark:text-[#8ab4f8]'
                        : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Tab Content */}
              <div className="flex-1 space-y-4 overflow-y-auto p-4">
                {detailTab === 'headers' && (
                  <>
                    {/* General */}
                    <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-[#3c4043] dark:bg-[#292a2d]/50">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9aa0a6]">
                        {t('devtools.sectionGeneral')}
                      </h3>
                      <dl className="grid cursor-text grid-cols-[130px_1fr] gap-x-3 gap-y-1.5 text-xs">
                        <dt className="text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.requestUrl')}
                        </dt>
                        <dd className="break-all font-mono text-slate-900 dark:text-[#e8eaed]">
                          {selectedRequest.url}
                        </dd>

                        <dt className="text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.requestMethod')}
                        </dt>
                        <dd className="font-mono text-slate-900 dark:text-[#e8eaed]">
                          {selectedRequest.method}
                        </dd>

                        <dt className="text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.statusCode')}
                        </dt>
                        <dd className="font-mono text-slate-900 dark:text-[#e8eaed]">
                          {selectedRequest.status} {selectedRequest.statusText}
                        </dd>

                        <dt className="text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.resourceType')}
                        </dt>
                        <dd className="font-mono text-slate-900 dark:text-[#e8eaed]">
                          {selectedRequest.resourceType}
                        </dd>

                        <dt className="text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.mimeType')}
                        </dt>
                        <dd className="font-mono text-slate-900 dark:text-[#e8eaed]">
                          {selectedRequest.mimeType || '-'}
                        </dd>

                        <dt className="text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.duration')}
                        </dt>
                        <dd className="font-mono text-slate-900 dark:text-[#e8eaed]">
                          {formatDuration(selectedRequest.durationMs)}
                        </dd>

                        <dt className="text-slate-500 dark:text-[#9aa0a6]">{t('devtools.size')}</dt>
                        <dd className="font-mono text-slate-900 dark:text-[#e8eaed]">
                          {formatBytes(selectedRequest.size)}
                        </dd>

                        {selectedMatchedRules.length > 0 && (
                          <>
                            <dt className="text-slate-500 dark:text-[#9aa0a6]">
                              {t('devtools.matchedRules', { count: selectedMatchedRules.length })}
                            </dt>
                            <dd className="flex flex-wrap gap-1">
                              {selectedMatchedRules.map((rule) => (
                                <span
                                  key={rule.id}
                                  className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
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
                    <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-[#3c4043] dark:bg-[#292a2d]/50">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9aa0a6]">
                        {t('devtools.sectionRequestHeaders')} (
                        {selectedRequest.requestHeaders.length})
                      </h3>
                      {selectedRequest.requestHeaders.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.noHeaders')}
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200/80 dark:divide-[#3c4043]">
                          {selectedRequest.requestHeaders.map((h, idx) => (
                            <div
                              key={`${h.name}-${idx}`}
                              className="group flex items-start justify-between gap-3 py-1.5 text-xs"
                            >
                              <div className="grid min-w-0 flex-1 cursor-text grid-cols-[180px_1fr] gap-2">
                                <span className="break-all font-mono font-medium text-indigo-700 dark:text-[#8ab4f8]">
                                  {h.name}
                                </span>
                                <span className="break-all font-mono text-slate-800 dark:text-[#e8eaed]">
                                  {h.value}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1 opacity-85 group-hover:opacity-100">
                                <FieldCopyButton
                                  name={h.name}
                                  value={h.value}
                                  t={t}
                                  onCopy={(text) =>
                                    copyTextWithFeedback('field-copy', text)
                                  }
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToWorkbenchWithIntent(selectedRequest, {
                                      type: 'edit-request-header',
                                      name: h.name,
                                      value: h.value,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 hover:border-indigo-500 hover:bg-indigo-600 hover:text-white dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:border-[#8ab4f8] dark:hover:bg-[#1a73e8]"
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
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-rose-600 hover:border-rose-300 hover:bg-rose-50 dark:border-[#3c4043] dark:bg-[#202124] dark:text-rose-300 dark:hover:border-rose-500/50 dark:hover:bg-rose-500/20"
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
                    <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-[#3c4043] dark:bg-[#292a2d]/50">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9aa0a6]">
                        {t('devtools.sectionResponseHeaders')} (
                        {selectedRequest.responseHeaders.length})
                      </h3>
                      {selectedRequest.responseHeaders.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.noHeaders')}
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200/80 dark:divide-[#3c4043]">
                          {selectedRequest.responseHeaders.map((h, idx) => (
                            <div
                              key={`${h.name}-${idx}`}
                              className="group flex items-start justify-between gap-3 py-1.5 text-xs"
                            >
                              <div className="grid min-w-0 flex-1 cursor-text grid-cols-[180px_1fr] gap-2">
                                <span className="break-all font-mono font-medium text-emerald-700 dark:text-emerald-300">
                                  {h.name}
                                </span>
                                <span className="break-all font-mono text-slate-800 dark:text-[#e8eaed]">
                                  {h.value}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1 opacity-85 group-hover:opacity-100">
                                <FieldCopyButton
                                  name={h.name}
                                  value={h.value}
                                  t={t}
                                  onCopy={(text) =>
                                    copyTextWithFeedback('field-copy', text)
                                  }
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToWorkbenchWithIntent(selectedRequest, {
                                      type: 'edit-response-header',
                                      name: h.name,
                                      value: h.value,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 hover:border-indigo-500 hover:bg-indigo-600 hover:text-white dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:border-[#8ab4f8] dark:hover:bg-[#1a73e8]"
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
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-rose-600 hover:border-rose-300 hover:bg-rose-50 dark:border-[#3c4043] dark:bg-[#202124] dark:text-rose-300 dark:hover:border-rose-500/50 dark:hover:bg-rose-500/20"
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
                    <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-[#3c4043] dark:bg-[#292a2d]/50">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9aa0a6]">
                        {t('devtools.sectionQueryParams')} ({selectedRequest.queryParams.length})
                      </h3>
                      {selectedRequest.queryParams.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.noQueryParams')}
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200/80 dark:divide-[#3c4043]">
                          {selectedRequest.queryParams.map((qp, idx) => (
                            <div
                              key={`${qp.key}-${idx}`}
                              className="group flex items-start justify-between gap-3 py-1.5 text-xs"
                            >
                              <div className="grid min-w-0 flex-1 cursor-text grid-cols-[180px_1fr] gap-2">
                                <span className="break-all font-mono font-medium text-sky-700 dark:text-sky-300">
                                  {qp.key}
                                </span>
                                <span className="break-all font-mono text-slate-800 dark:text-[#e8eaed]">
                                  {qp.value}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1 opacity-85 group-hover:opacity-100">
                                <FieldCopyButton
                                  name={qp.key}
                                  value={qp.value}
                                  t={t}
                                  onCopy={(text) =>
                                    copyTextWithFeedback('field-copy', text)
                                  }
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    jumpToWorkbenchWithIntent(selectedRequest, {
                                      type: 'edit-query-param',
                                      key: qp.key,
                                      value: qp.value,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 hover:border-indigo-500 hover:bg-indigo-600 hover:text-white dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:border-[#8ab4f8] dark:hover:bg-[#1a73e8]"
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
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-rose-600 hover:border-rose-300 hover:bg-rose-50 dark:border-[#3c4043] dark:bg-[#202124] dark:text-rose-300 dark:hover:border-rose-500/50 dark:hover:bg-rose-500/20"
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
                    <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-[#3c4043] dark:bg-[#292a2d]/50">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.sectionRequestBody')}
                        </h3>
                        <button
                          type="button"
                          onClick={() =>
                            jumpToWorkbenchWithIntent(selectedRequest, {
                              type: 'edit-request-body',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:border-indigo-500 hover:bg-indigo-600 hover:text-white dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:border-[#8ab4f8] dark:hover:bg-[#1a73e8]"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                          <span>{t('devtools.editBody')}</span>
                        </button>
                      </div>
                      {!selectedRequest.requestBody ? (
                        <p className="text-xs text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.noRequestBody')}
                        </p>
                      ) : (
                        <CodeEditor
                          value={tryPrettyBody(selectedRequest.requestBody)}
                          language={detectJsonOrTextLanguage(selectedRequest.requestBody)}
                          theme={resolvedTheme}
                          readOnly
                          minHeight="120px"
                          maxHeight="420px"
                        />
                      )}
                    </section>
                  </>
                )}

                {detailTab === 'response' && (() => {
                  const previewImage = isPreviewableImage(selectedRequest);
                  const svgAsset = previewImage && isSvgAsset(selectedRequest);
                  const imageDataUrl = previewImage
                    ? buildImageDataUrl(selectedRequest)
                    : null;

                  return (
                    <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-[#3c4043] dark:bg-[#292a2d]/50">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.sectionResponseBody')}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {svgAsset && (
                            <div className="flex items-center rounded border border-slate-200 bg-white p-0.5 dark:border-[#3c4043] dark:bg-[#202124]">
                              <button
                                type="button"
                                onClick={() => setSvgViewMode('preview')}
                                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                                  svgViewMode === 'preview'
                                    ? 'bg-indigo-600 text-white dark:bg-[#1a73e8]'
                                    : 'text-slate-600 dark:text-[#9aa0a6]'
                                }`}
                              >
                                <Eye className="h-2.5 w-2.5" />
                                <span>{t('devtools.previewMode')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setSvgViewMode('source')}
                                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                                  svgViewMode === 'source'
                                    ? 'bg-indigo-600 text-white dark:bg-[#1a73e8]'
                                    : 'text-slate-600 dark:text-[#9aa0a6]'
                                }`}
                              >
                                <Code2 className="h-2.5 w-2.5" />
                                <span>{t('devtools.sourceMode')}</span>
                              </button>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              void saveSingleRequest(
                                selectedRequest,
                                previewImage ? 'save-image' : 'save-resp-tab',
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                          >
                            <Download className="h-2.5 w-2.5" />
                            <span>
                              {actionFeedback[previewImage ? 'save-image' : 'save-resp-tab'] ??
                                (previewImage
                                  ? t('devtools.saveImage')
                                  : t('devtools.saveResponse'))}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              jumpToWorkbenchWithIntent(selectedRequest, {
                                type: 'edit-response-body',
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:border-indigo-500 hover:bg-indigo-600 hover:text-white dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:border-[#8ab4f8] dark:hover:bg-[#1a73e8]"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                            <span>{t('devtools.editBody')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              jumpToWorkbenchWithIntent(selectedRequest, { type: 'mock-response' })
                            }
                            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700 hover:bg-indigo-100 dark:border-[#8ab4f8]/30 dark:bg-[#1a73e8]/15 dark:text-[#8ab4f8] dark:hover:bg-[#1a73e8]/25"
                          >
                            <FileCode2 className="h-2.5 w-2.5" />
                            <span>{t('devtools.mockResponse')}</span>
                          </button>
                        </div>
                      </div>

                      {!selectedRequest.responseBodyLoaded ? (
                        <p className="text-xs text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.loadingResponse')}
                        </p>
                      ) : imageDataUrl && (!svgAsset || svgViewMode === 'preview') ? (
                        <div className="space-y-2.5">
                          <div
                            className="flex min-h-[220px] max-h-[460px] items-center justify-center overflow-auto rounded-md border border-slate-200 p-4 dark:border-[#3c4043]"
                            style={{
                              backgroundImage:
                                resolvedTheme === 'dark'
                                  ? 'linear-gradient(45deg, #25262a 25%, transparent 25%), linear-gradient(-45deg, #25262a 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #25262a 75%), linear-gradient(-45deg, transparent 75%, #25262a 75%)'
                                  : 'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
                              backgroundSize: '16px 16px',
                              backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
                              backgroundColor: resolvedTheme === 'dark' ? '#1a1b1e' : '#ffffff',
                            }}
                          >
                            <img
                              src={imageDataUrl}
                              alt={deriveFilenameFromEntry(selectedRequest)}
                              onLoad={(e) => {
                                const img = e.currentTarget;
                                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                                  setImageDims({
                                    width: img.naturalWidth,
                                    height: img.naturalHeight,
                                  });
                                }
                              }}
                              className="max-h-[420px] max-w-full object-contain"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-[#9aa0a6]">
                            {imageDims && (
                              <span className="font-mono">
                                {t('devtools.imageDimensions', {
                                  width: imageDims.width,
                                  height: imageDims.height,
                                })}
                              </span>
                            )}
                            <span className="font-mono">
                              {selectedRequest.mimeType || 'image/*'}
                            </span>
                            <span className="font-mono">
                              {formatBytes(selectedRequest.size)}
                            </span>
                          </div>
                        </div>
                      ) : selectedRequest.responseBodyEncoding === 'base64' ? (
                        <p className="text-xs text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.binaryResponse', {
                            mimeType: selectedRequest.mimeType || 'application/octet-stream',
                          })}
                        </p>
                      ) : !selectedRequest.responseBody ? (
                        <p className="text-xs text-slate-500 dark:text-[#9aa0a6]">
                          {t('devtools.noResponseBody')}
                        </p>
                      ) : (
                        <CodeEditor
                          value={tryPrettyBody(selectedRequest.responseBody)}
                          language={detectJsonOrTextLanguage(selectedRequest.responseBody, {
                            mimeType: selectedRequest.mimeType,
                          })}
                          theme={resolvedTheme}
                          readOnly
                          minHeight="140px"
                          maxHeight="520px"
                        />
                      )}
                    </section>
                  );
                })()}
              </div>
            </>
          )}
        </main>
        </div>
      )}
    </div>
  );
}
