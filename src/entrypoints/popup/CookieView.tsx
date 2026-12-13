import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  Ban,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FrameOriginSelect } from '@/components/FrameOriginSelect';
import { HelpTip } from '@/components/HelpTip';
import {
  createPendingConfirmState,
  pendingConfirmReducer,
  type PendingConfirmAction,
  type PendingConfirmState,
} from '@/core/confirm/pendingConfirm';
import {
  type CookieSameSite,
  type DisplayCookie,
  type DisplayCookiePartitionKey,
  getCookieUrl,
  isValidCookieDomain,
  isValidCookiePath,
  isValidExpirationDate,
  listCookies,
  normalizeCookiePath,
  removeCookie,
  removeCookies,
  saveCookie,
  toErrorMessage,
} from '@/core/cookies';
import {
  formatCookieHeader,
  formatCookiesAsCurl,
  formatCookiesAsJson,
  formatExpiry,
  truncateCookieValue,
} from '@/core/cookies/format';
import {
  addCookieFilter,
  addCookieProtection,
  getCookieFilters,
  getCookieProtections,
  removeCookieProtection,
} from '@/core/cookies/guardStorage';
import {
  buildFilterFromCookie,
  buildProtectionFromCookie,
  isSameCookieKey,
  matchesCookieFilter,
  type CookieFilter,
  type CookieProtection,
  type CookieQuickFilterMode,
} from '@/core/cookies/protection';
import {
  deriveCookieExportFilename,
  normalizePartitionTopLevelSite,
  serializeCookiesAsJson,
  serializeCookiesAsNetscape,
} from '@/core/cookies/serialize';
import { triggerBlobDownload } from '@/core/download';
import {
  FRAME_MSG_GET,
  groupFramesByOrigin,
  pickFrameOrigin,
  type FrameInfo,
  type FrameOrigin,
} from '@/core/frames';
import type { I18nKey } from '@/i18n';
import { COOKIE_FIELD_HINTS } from './cookieFieldHints';
import { CookieImportDialog } from './CookieImportDialog';

type Translate = (
  key: I18nKey,
  params?: Record<string, string | number>,
) => string;

interface CookieViewProps {
  t: Translate;
}

type DeleteState = PendingConfirmState<DisplayCookie>;

interface BulkDeleteRequest {
  cookies: DisplayCookie[];
  filtered: boolean;
}

type BulkDeleteState = PendingConfirmState<BulkDeleteRequest>;

function cookieDeleteReducer(
  state: DeleteState,
  action: PendingConfirmAction<DisplayCookie>,
): DeleteState {
  return pendingConfirmReducer(state, action);
}

function bulkDeleteReducer(
  state: BulkDeleteState,
  action: PendingConfirmAction<BulkDeleteRequest>,
): BulkDeleteState {
  return pendingConfirmReducer(state, action);
}

function cookieKey(cookie: DisplayCookie): string {
  return `${cookie.storeId}::${cookie.domain}::${cookie.path}::${cookie.name}::${
    cookie.partitionKey?.topLevelSite ?? ''
  }`;
}

/** Short host label for the partition badge (full value stays in the tip). */
function partitionHostLabel(partitionKey: DisplayCookiePartitionKey): string {
  try {
    return new URL(partitionKey.topLevelSite).hostname || partitionKey.topLevelSite;
  } catch {
    return partitionKey.topLevelSite;
  }
}

function sameSiteLabel(sameSite: CookieSameSite, t: Translate): string {
  switch (sameSite) {
    case 'lax':
      return t('cookie.sameSiteLax');
    case 'strict':
      return t('cookie.sameSiteStrict');
    case 'no_restriction':
      return t('cookie.sameSiteNone');
    default:
      return t('cookie.sameSiteUnspecified');
  }
}

function fallbackHost(url: string | null): string {
  if (!url) return '';
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }
}

function Badge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded bg-slate-100 px-1 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-[#35363a] dark:text-[#9aa0a6]">
      {children}
    </span>
  );
}

export function CookieView({ t }: CookieViewProps) {
  const [pageUrl, setPageUrl] = useState<string | null>(null);
  const [origins, setOrigins] = useState<FrameOrigin[]>([]);
  const [selectedOrigin, setSelectedOrigin] = useState<string | null>(null);
  const [framesLoading, setFramesLoading] = useState(true);
  const [framesReady, setFramesReady] = useState(false);
  const [urlFailure, setUrlFailure] = useState<'missing' | 'unsupported' | null>(
    null,
  );
  const [cookies, setCookies] = useState<DisplayCookie[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<{
    message: string;
    ok: boolean;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [form, setForm] = useState<{ cookie: DisplayCookie | null } | null>(
    null,
  );
  const [deleteState, dispatchDelete] = useReducer(
    cookieDeleteReducer,
    createPendingConfirmState<DisplayCookie>(),
  );
  const [bulkDeleteState, dispatchBulkDelete] = useReducer(
    bulkDeleteReducer,
    createPendingConfirmState<BulkDeleteRequest>(),
  );
  const [copyOpen, setCopyOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [protections, setProtections] = useState<CookieProtection[]>([]);
  const [filters, setFilters] = useState<CookieFilter[]>([]);
  const [banMenuKey, setBanMenuKey] = useState<string | null>(null);
  const copyMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const deleteMenuRef = useRef<HTMLDivElement | null>(null);
  const banMenuRef = useRef<HTMLDivElement | null>(null);
  const feedbackTimer = useRef<number | null>(null);

  const showFeedback = useCallback((message: string, ok = true) => {
    setFeedback({ message, ok });
    if (feedbackTimer.current !== null) {
      window.clearTimeout(feedbackTimer.current);
    }
    feedbackTimer.current = window.setTimeout(() => setFeedback(null), 1600);
  }, []);

  useEffect(
    () => () => {
      if (feedbackTimer.current !== null) {
        window.clearTimeout(feedbackTimer.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!copyOpen && !exportOpen && !deleteOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (copyOpen && !copyMenuRef.current?.contains(target)) {
        setCopyOpen(false);
      }
      if (exportOpen && !exportMenuRef.current?.contains(target)) {
        setExportOpen(false);
      }
      if (deleteOpen && !deleteMenuRef.current?.contains(target)) {
        setDeleteOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [copyOpen, exportOpen, deleteOpen]);

  // Protection snapshots and block filters live in chrome.storage.local; the
  // Popup only reads them to render badges and toggle actions.
  useEffect(() => {
    let cancelled = false;
    void Promise.all([getCookieProtections(), getCookieFilters()])
      .then(([nextProtections, nextFilters]) => {
        if (cancelled) return;
        setProtections(nextProtections);
        setFilters(nextFilters);
      })
      .catch(() => {
        // Storage unavailable; badges simply stay hidden.
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (banMenuKey === null) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!banMenuRef.current?.contains(event.target as Node)) {
        setBanMenuKey(null);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [banMenuKey]);

  // Enumerate the active tab and the frame origins reported by its content scripts.
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setFramesLoading(true);
      setFramesReady(false);
      setUrlFailure(null);
      try {
        const tabs = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (cancelled) return;

        const tab = tabs[0];
        const target = getCookieUrl(tab?.url);
        if (!target.url) {
          setPageUrl(null);
          setOrigins([]);
          setSelectedOrigin(null);
          setUrlFailure(target.reason);
          setCookies([]);
          return;
        }

        setPageUrl(target.url);

        let frames: FrameInfo[] = [];
        if (tab?.id !== undefined) {
          try {
            const response = (await chrome.runtime.sendMessage({
              type: FRAME_MSG_GET,
              tabId: tab.id,
            })) as { frames?: unknown } | undefined;
            if (Array.isArray(response?.frames)) {
              frames = response.frames as FrameInfo[];
            }
          } catch {
            // Background unavailable; fall back to the top-level origin.
          }
        }
        if (cancelled) return;

        const grouped = groupFramesByOrigin(frames, target.url);
        setOrigins(grouped);
        setSelectedOrigin((previous) =>
          pickFrameOrigin(grouped, previous)?.origin ?? null,
        );
      } catch (err) {
        if (!cancelled) {
          setPageUrl(null);
          setOrigins([]);
          setSelectedOrigin(null);
          setCookies([]);
          setError(toErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setFramesLoading(false);
          setFramesReady(true);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const selectedFrame = useMemo(
    () => pickFrameOrigin(origins, selectedOrigin),
    [origins, selectedOrigin],
  );
  const cookieUrl = selectedFrame?.sampleUrl ?? null;
  const host = selectedFrame?.host ?? fallbackHost(pageUrl);

  // Cookies are shared per origin; query the selected frame's actual URL so
  // path-scoped cookies are still listed.
  useEffect(() => {
    if (!framesReady) return;
    let cancelled = false;

    if (!cookieUrl) {
      setCookies([]);
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    setError(null);
    void listCookies(cookieUrl).then((listed) => {
      if (cancelled) return;
      if (listed.ok) {
        setCookies(listed.cookies);
      } else {
        setCookies([]);
        setError(listed.error);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [cookieUrl, framesReady, reloadKey]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cookies;
    return cookies.filter(
      (cookie) =>
        cookie.name.toLowerCase().includes(q) ||
        cookie.value.toLowerCase().includes(q) ||
        cookie.domain.toLowerCase().includes(q),
    );
  }, [cookies, query]);

  const toggleSet = (
    setter: Dispatch<SetStateAction<Set<string>>>,
    key: string,
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleCopy = useCallback(
    async (text: string) => {
      const copied = await copyToClipboard(text);
      showFeedback(
        copied ? t('cookie.copied') : t('cookie.copyFailed'),
        copied,
      );
    },
    [showFeedback, t],
  );

  const handleDelete = (cookie: DisplayCookie) => {
    dispatchDelete({ type: 'request', item: cookie });
  };

  const confirmDelete = () => {
    const cookie = deleteState.pending;
    dispatchDelete({ type: 'confirm' });
    if (!cookie) return;
    void removeCookie(
      cookieUrl ?? '',
      cookie.name,
      cookie.storeId || undefined,
      {
        domain: cookie.domain,
        path: cookie.path,
        secure: cookie.secure,
        partitionKey: cookie.partitionKey,
      },
    ).then((result) => {
      if (result.ok) {
        showFeedback(t('cookie.deleted'));
        setReloadKey((value) => value + 1);
      } else {
        showFeedback(result.error, false);
      }
    });
  };

  const canManage = cookieUrl !== null;

  const handleExport = (format: 'json' | 'netscape') => {
    setExportOpen(false);
    if (filtered.length === 0) return;
    const text =
      format === 'json'
        ? serializeCookiesAsJson(filtered)
        : serializeCookiesAsNetscape(filtered);
    const mime =
      format === 'json' ? 'application/json' : 'text/plain';
    triggerBlobDownload(
      new Blob([text], { type: `${mime};charset=utf-8` }),
      deriveCookieExportFilename(host, new Date(), format),
    );
  };

  const requestBulkDelete = (filteredOnly: boolean) => {
    const target = filteredOnly ? [...filtered] : [...cookies];
    if (target.length === 0) return;
    dispatchBulkDelete({
      type: 'request',
      item: { cookies: target, filtered: filteredOnly },
    });
  };

  const confirmBulkDelete = () => {
    const request = bulkDeleteState.pending;
    dispatchBulkDelete({ type: 'confirm' });
    if (!request) return;
    void removeCookies(request.cookies, cookieUrl ?? '').then((result) => {
      if (result.failed === 0) {
        showFeedback(t('cookie.bulkDeleted', { count: result.removed }));
      } else if (result.removed === 0) {
        showFeedback(
          t('cookie.bulkDeleteFailed', { failed: result.failed }),
          false,
        );
      } else {
        showFeedback(
          t('cookie.bulkDeletePartial', {
            success: result.removed,
            failed: result.failed,
          }),
          false,
        );
      }
      setReloadKey((value) => value + 1);
    });
  };

  const toggleProtection = (cookie: DisplayCookie) => {
    const existing = protections.find((entry) =>
      isSameCookieKey(cookie, entry),
    );
    const action = existing
      ? removeCookieProtection(existing.id).then(() =>
          showFeedback(t('cookie.protectionDisabled')),
        )
      : addCookieProtection(buildProtectionFromCookie(cookie)).then(() =>
          showFeedback(t('cookie.protectionEnabled')),
        );

    void action
      .then(() => setReloadKey((value) => value + 1))
      .catch(() => showFeedback(t('cookie.guardActionFailed'), false));
  };

  const createQuickFilter = (
    cookie: DisplayCookie,
    mode: CookieQuickFilterMode,
  ) => {
    setBanMenuKey(null);
    void addCookieFilter(buildFilterFromCookie(cookie, mode))
      .then(() => {
        showFeedback(t('cookie.filterCreated'));
        setReloadKey((value) => value + 1);
      })
      .catch(() => showFeedback(t('cookie.guardActionFailed'), false));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Source (main page / iframe origin) + refresh + search */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 bg-white px-3 py-2 dark:border-[#3c4043] dark:bg-[#292a2d]">
        <FrameOriginSelect
          t={t}
          origins={origins}
          value={selectedOrigin}
          onChange={setSelectedOrigin}
          disabled={framesLoading || urlFailure !== null}
          className="min-w-0 flex-1"
        />
        <button
          type="button"
          onClick={() => setReloadKey((value) => value + 1)}
          disabled={loading}
          aria-label={t('cookie.refreshTitle')}
          title={t('cookie.refreshTitle')}
          className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <div className="relative w-32 shrink-0">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400 dark:text-[#9aa0a6]" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('cookie.searchPlaceholder')}
            disabled={!canManage}
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1 pl-7 pr-2 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none disabled:opacity-50 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8] dark:focus:bg-[#202124]"
          />
        </div>
      </div>

      {/* Batch toolbar: single row, copy/export/import left, delete/new right */}
      <div className="flex flex-nowrap items-center border-b border-slate-200 bg-slate-50/70 px-2.5 py-1.5 dark:border-[#3c4043] dark:bg-[#292a2d]/60">
        <div className="flex min-w-0 shrink-0 items-center gap-1">
          <div ref={copyMenuRef} className="relative shrink-0">
            <button
              type="button"
              disabled={filtered.length === 0}
              aria-haspopup="menu"
              aria-expanded={copyOpen}
              onClick={() => setCopyOpen((value) => !value)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
            >
              <Copy className="h-2.5 w-2.5" />
              <span>{t('cookie.copy')}</span>
              <ChevronDown className="h-2.5 w-2.5" />
            </button>
            {copyOpen && (
              <div className="absolute left-0 top-full z-20 mt-1 w-max min-w-full max-w-[200px] overflow-hidden rounded-md border border-slate-200 bg-white py-0.5 shadow-lg dark:border-[#5f6368] dark:bg-[#292a2d]">
                <button
                  type="button"
                  onClick={() => {
                    setCopyOpen(false);
                    void handleCopy(formatCookieHeader(filtered));
                  }}
                  className="block w-full whitespace-nowrap px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                >
                  {t('cookie.copyHeader')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCopyOpen(false);
                    void handleCopy(formatCookiesAsJson(filtered));
                  }}
                  className="block w-full whitespace-nowrap px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                >
                  {t('cookie.copyJson')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCopyOpen(false);
                    void handleCopy(
                      formatCookiesAsCurl(filtered, cookieUrl ?? ''),
                    );
                  }}
                  className="block w-full whitespace-nowrap px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                >
                  {t('cookie.copyCurl')}
                </button>
              </div>
            )}
          </div>

          <div ref={exportMenuRef} className="relative shrink-0">
            <button
              type="button"
              disabled={filtered.length === 0}
              aria-haspopup="menu"
              aria-expanded={exportOpen}
              onClick={() => setExportOpen((value) => !value)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
            >
              <Download className="h-2.5 w-2.5" />
              <span>{t('cookie.export')}</span>
              <ChevronDown className="h-2.5 w-2.5" />
            </button>
            {exportOpen && (
              <div className="absolute left-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-md border border-slate-200 bg-white py-0.5 shadow-lg dark:border-[#5f6368] dark:bg-[#292a2d]">
                <button
                  type="button"
                  onClick={() => handleExport('json')}
                  className="block w-full whitespace-nowrap px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                >
                  {t('cookie.exportJson')}
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('netscape')}
                  className="block w-full whitespace-nowrap px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                >
                  {t('cookie.exportNetscape')}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!canManage}
            onClick={() => setImportOpen(true)}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
          >
            <Upload className="h-2.5 w-2.5" />
            <span>{t('cookie.import')}</span>
          </button>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1 pl-1">
          <div ref={deleteMenuRef} className="relative shrink-0">
            <button
              type="button"
              disabled={cookies.length === 0}
              aria-haspopup="menu"
              aria-expanded={deleteOpen}
              onClick={() => setDeleteOpen((value) => !value)}
              className="inline-flex items-center gap-1 rounded border border-rose-200 bg-white px-1.5 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-rose-500/40 dark:bg-[#202124] dark:text-rose-300 dark:hover:bg-rose-500/15"
            >
              <Trash2 className="h-2.5 w-2.5" />
              <span>{t('cookie.delete')}</span>
              <ChevronDown className="h-2.5 w-2.5" />
            </button>
            {deleteOpen && (
              <div className="absolute right-0 top-full z-20 mt-1 w-max min-w-full max-w-[220px] overflow-hidden rounded-md border border-rose-200 bg-white py-0.5 shadow-lg dark:border-rose-500/40 dark:bg-[#292a2d]">
                {query.trim() !== '' && (
                  <button
                    type="button"
                    disabled={filtered.length === 0}
                    onClick={() => {
                      setDeleteOpen(false);
                      requestBulkDelete(true);
                    }}
                    className="block w-full whitespace-nowrap px-2 py-1 text-left text-[11px] text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-300 dark:hover:bg-rose-500/15"
                  >
                    {t('cookie.bulkDeleteFiltered', {
                      count: filtered.length,
                    })}
                  </button>
                )}
                <button
                  type="button"
                  disabled={cookies.length === 0}
                  onClick={() => {
                    setDeleteOpen(false);
                    requestBulkDelete(false);
                  }}
                  className="block w-full whitespace-nowrap px-2 py-1 text-left text-[11px] text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-300 dark:hover:bg-rose-500/15"
                >
                  {t('cookie.bulkDeleteAll')}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!canManage}
            onClick={() => setForm({ cookie: null })}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-transparent bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-700 disabled:opacity-40 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
          >
            <Plus className="h-2.5 w-2.5" />
            <span>{t('cookie.newCookie')}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-1 border-b px-3 py-1 text-[11px] ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
          }`}
        >
          {feedback.ok ? (
            <Check className="h-3 w-3 shrink-0" />
          ) : (
            <X className="h-3 w-3 shrink-0" />
          )}
          <span className="truncate">{feedback.message}</span>
        </div>
      )}

      <main className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-2.5 [scrollbar-gutter:stable]">
        {loading ? (
          <CenteredHint>{t('cookie.loading')}</CenteredHint>
        ) : urlFailure === 'unsupported' ? (
          <CenteredHint title={t('cookie.unsupportedTitle')}>
            {t('cookie.unsupportedDesc')}
          </CenteredHint>
        ) : urlFailure === 'missing' ? (
          <CenteredHint title={t('cookie.missingUrlTitle')}>
            {t('cookie.missingUrlDesc')}
          </CenteredHint>
        ) : error ? (
          <CenteredHint title={t('cookie.loadErrorTitle')}>
            <span className="break-all font-mono text-[10px]">{error}</span>
          </CenteredHint>
        ) : cookies.length === 0 ? (
          <CenteredHint title={t('cookie.emptyTitle')}>
            {t('cookie.emptyDesc')}
          </CenteredHint>
        ) : filtered.length === 0 ? (
          <CenteredHint title={t('cookie.emptySearchTitle')}>
            {t('cookie.emptySearchDesc')}
          </CenteredHint>
        ) : (
          <ul className="space-y-2">
            {filtered.map((cookie) => {
              const key = cookieKey(cookie);
              const isHidden = hidden.has(key);
              const isExpanded = expanded.has(key);
              const isLong = cookie.value.length > 60;
              // Explicit protection wins in the background, so a protected
              // cookie is not reported as blocked even when a filter matches.
              const isProtected = protections.some((entry) =>
                isSameCookieKey(cookie, entry),
              );
              const isBlocked =
                !isProtected &&
                filters.some(
                  (entry) =>
                    entry.enabled && matchesCookieFilter(cookie, entry),
                );

              return (
                <li
                  key={key}
                  className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#3c4043] dark:bg-[#292a2d]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1">
                      <span
                        className="min-w-0 cursor-text truncate font-mono text-xs font-semibold text-slate-800 dark:text-[#e8eaed]"
                        title={cookie.name}
                      >
                        {cookie.name}
                      </span>
                      {cookie.httpOnly && <Badge>{t('cookie.httpOnly')}</Badge>}
                      {cookie.secure && <Badge>{t('cookie.secure')}</Badge>}
                      {cookie.partitionKey && (
                        <span className="inline-flex max-w-[160px] items-center gap-0.5">
                          <Badge>{t('cookie.partitionBadge')}</Badge>
                          <span
                            className="min-w-0 max-w-[90px] truncate font-mono text-[10px] text-slate-500 dark:text-[#9aa0a6]"
                            title={cookie.partitionKey.topLevelSite}
                          >
                            {partitionHostLabel(cookie.partitionKey) ||
                              t('cookie.partitionSiteUnknown')}
                          </span>
                          <HelpTip
                            hint={t('cookie.partitionTooltip', {
                              site:
                                cookie.partitionKey.topLevelSite ||
                                t('cookie.partitionSiteUnknown'),
                            })}
                          />
                        </span>
                      )}
                      <Badge>
                        {t('cookie.sameSiteBadge', {
                          value: sameSiteLabel(cookie.sameSite, t),
                        })}
                      </Badge>
                      {isProtected && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-indigo-100 px-1 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                          <Lock className="h-2.5 w-2.5" fill="currentColor" />
                          {t('cookie.protectedBadge')}
                        </span>
                      )}
                      {isBlocked && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1 py-0.5 text-[10px] font-medium text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                          <Ban className="h-2.5 w-2.5" />
                          {t('cookie.blockedBadge')}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <IconButton
                        label={
                          isProtected
                            ? t('cookie.unprotectTitle')
                            : t('cookie.protectTitle')
                        }
                        active={isProtected}
                        onClick={() => toggleProtection(cookie)}
                      >
                        <Lock
                          className="h-3.5 w-3.5"
                          fill={isProtected ? 'currentColor' : 'none'}
                        />
                      </IconButton>
                      <div
                        ref={banMenuKey === key ? banMenuRef : undefined}
                        className="relative"
                      >
                        <IconButton
                          label={t('cookie.blockMenuTitle')}
                          active={isBlocked}
                          onClick={() =>
                            setBanMenuKey(banMenuKey === key ? null : key)
                          }
                        >
                          <Ban className="h-3.5 w-3.5" />
                        </IconButton>
                        {banMenuKey === key && (
                          <div className="absolute right-0 top-full z-20 mt-1 w-max min-w-full max-w-[220px] overflow-hidden rounded-md border border-slate-200 bg-white py-0.5 shadow-lg dark:border-[#5f6368] dark:bg-[#292a2d]">
                            <button
                              type="button"
                              onClick={() =>
                                createQuickFilter(cookie, 'domain')
                              }
                              className="block w-full whitespace-nowrap px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                            >
                              {t('cookie.blockByDomain')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                createQuickFilter(cookie, 'domain-name')
                              }
                              className="block w-full whitespace-nowrap px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                            >
                              {t('cookie.blockByDomainName')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                createQuickFilter(cookie, 'domain-value')
                              }
                              className="block w-full whitespace-nowrap px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                            >
                              {t('cookie.blockByDomainValue')}
                            </button>
                          </div>
                        )}
                      </div>
                      <IconButton
                        label={t('cookie.copyValue')}
                        onClick={() => void handleCopy(cookie.value)}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton
                        label={t('cookie.edit')}
                        onClick={() => setForm({ cookie })}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton
                        label={t('cookie.delete')}
                        danger
                        onClick={() => handleDelete(cookie)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </IconButton>
                    </div>
                  </div>

                  <div className="mt-1.5 flex items-start gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (!isHidden && isLong) toggleSet(setExpanded, key);
                      }}
                      title={
                        isHidden
                          ? undefined
                          : isLong
                            ? isExpanded
                              ? t('cookie.collapseValue')
                              : t('cookie.expandValue')
                            : undefined
                      }
                      className={`min-w-0 flex-1 rounded bg-slate-50 px-1.5 py-1 text-left font-mono text-[11px] text-slate-700 dark:bg-[#202124] dark:text-[#e8eaed] ${
                        !isHidden && isLong ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      {isHidden ? (
                        <span className="cursor-text tracking-widest">••••••••</span>
                      ) : isExpanded ? (
                        <span className="block cursor-text whitespace-pre-wrap break-all">
                          {cookie.value}
                        </span>
                      ) : (
                        <span className="block cursor-text truncate">
                          {truncateCookieValue(cookie.value, 120)}
                        </span>
                      )}
                    </button>
                    <IconButton
                      label={isHidden ? t('cookie.showValue') : t('cookie.hideValue')}
                      onClick={() => toggleSet(setHidden, key)}
                    >
                      {isHidden ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" />
                      )}
                    </IconButton>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 dark:text-[#9aa0a6]">
                    <span className="break-all">
                      {t('cookie.domainLabel')}: {cookie.domain}
                    </span>
                    <span className="break-all">
                      {t('cookie.pathLabel')}: {cookie.path}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      {t('cookie.expiresLabel')}:
                      {cookie.session ? (
                        <span className="rounded bg-amber-100 px-1 py-0.5 font-medium text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                          {t('cookie.session')}
                        </span>
                      ) : (
                        <span className="font-mono">
                          {formatExpiry(cookie, t('cookie.session'))}
                        </span>
                      )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {form && (
        <CookieFormDialog
          key={form.cookie ? cookieKey(form.cookie) : 'new-cookie'}
          initial={form.cookie}
          fallbackDomain={host}
          url={cookieUrl}
          t={t}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            showFeedback(t('cookie.saved'));
            setReloadKey((value) => value + 1);
          }}
        />
      )}

      <ConfirmDialog
        open={deleteState.pending !== null}
        title={t('cookie.deleteConfirmTitle')}
        description={t('cookie.deleteConfirmDesc', {
          name: deleteState.pending?.name ?? '',
        })}
        confirmLabel={t('cookie.deleteConfirm')}
        cancelLabel={t('cookie.deleteCancel')}
        onCancel={() => dispatchDelete({ type: 'cancel' })}
        onConfirm={confirmDelete}
      />

      <ConfirmDialog
        open={bulkDeleteState.pending !== null}
        title={t('cookie.bulkDeleteTitle')}
        description={
          bulkDeleteState.pending?.filtered
            ? t('cookie.bulkDeleteFilteredDesc', {
                count: bulkDeleteState.pending.cookies.length,
              })
            : t('cookie.bulkDeleteAllDesc', {
                count: bulkDeleteState.pending?.cookies.length ?? 0,
              })
        }
        confirmLabel={t('cookie.bulkDeleteConfirm')}
        cancelLabel={t('cookie.deleteCancel')}
        onCancel={() => dispatchBulkDelete({ type: 'cancel' })}
        onConfirm={confirmBulkDelete}
      />

      {importOpen && (
        <CookieImportDialog
          t={t}
          host={host}
          onImported={() => setReloadKey((value) => value + 1)}
          onClose={() => {
            setImportOpen(false);
            setReloadKey((value) => value + 1);
          }}
        />
      )}
    </div>
  );
}

function CenteredHint({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      {title && (
        <p className="text-xs font-medium text-slate-600 dark:text-[#e8eaed]">
          {title}
        </p>
      )}
      <p className="mt-1 text-[11px] leading-relaxed text-slate-400 dark:text-[#9aa0a6]">
        {children}
      </p>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  danger = false,
  active = false,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active || undefined}
      title={label}
      className={`rounded p-1 ${
        active
          ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
          : danger
            ? 'text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:text-[#9aa0a6] dark:hover:bg-rose-500/20 dark:hover:text-rose-300'
            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]'
      }`}
    >
      {children}
    </button>
  );
}

interface CookieDraft {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: CookieSameSite;
  partitionSite: string;
}

function createDraft(
  cookie: DisplayCookie | null,
  fallbackDomain: string,
): CookieDraft {
  return {
    name: cookie?.name ?? '',
    value: cookie?.value ?? '',
    domain: cookie?.domain ?? fallbackDomain,
    path: cookie?.path ?? '/',
    expires: cookie?.expirationDate ? String(cookie.expirationDate) : '',
    httpOnly: cookie?.httpOnly ?? false,
    secure: cookie?.secure ?? false,
    sameSite: cookie?.sameSite ?? 'unspecified',
    partitionSite: cookie?.partitionKey?.topLevelSite ?? '',
  };
}

function FieldLabel({
  htmlFor,
  label,
  hint,
}: {
  htmlFor: string;
  label: string;
  hint: string;
}) {
  return (
    <div className="mb-1 flex items-center gap-1">
      <label
        htmlFor={htmlFor}
        className="text-[11px] font-medium text-slate-600 dark:text-[#9aa0a6]"
      >
        {label}
      </label>
      <HelpTip hint={hint} />
    </div>
  );
}

function CookieFormDialog({
  initial,
  fallbackDomain,
  url,
  t,
  onClose,
  onSaved,
}: {
  initial: DisplayCookie | null;
  fallbackDomain: string;
  url: string | null;
  t: Translate;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<CookieDraft>(() =>
    createDraft(initial, fallbackDomain),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const update = <K extends keyof CookieDraft>(
    key: K,
    value: CookieDraft[K],
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setFormError(t('cookie.errorNameRequired'));
      return;
    }

    const domain = draft.domain.trim();
    if (!isValidCookieDomain(domain)) {
      setFormError(t('cookie.errorDomainInvalid'));
      return;
    }

    const path = normalizeCookiePath(draft.path);
    if (!isValidCookiePath(path)) {
      setFormError(t('cookie.errorPathInvalid'));
      return;
    }

    const expiresText = draft.expires.trim();
    let expirationDate: number | null = null;
    if (expiresText) {
      const parsed = Number(expiresText);
      if (!isValidExpirationDate(parsed)) {
        setFormError(t('cookie.errorExpiresInvalid'));
        return;
      }
      expirationDate = parsed;
    }

    const partitionInput = draft.partitionSite.trim();
    let partitionKey: DisplayCookiePartitionKey | null = null;
    if (partitionInput) {
      const topLevelSite = normalizePartitionTopLevelSite(partitionInput);
      if (!topLevelSite) {
        setFormError(t('cookie.errorPartitionInvalid'));
        return;
      }
      partitionKey = { topLevelSite };
    }

    setSaving(true);
    setFormError(null);
    const result = await saveCookie(
      initial,
      {
        name,
        value: draft.value,
        domain,
        path,
        expirationDate,
        httpOnly: draft.httpOnly,
        secure: partitionKey ? true : draft.secure,
        sameSite: draft.sameSite,
        partitionKey,
      },
      url,
    );
    setSaving(false);

    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    onSaved();
  };

  const inputClass =
    'w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]';
  const labelClass =
    'mb-1 block text-[11px] font-medium text-slate-600 dark:text-[#9aa0a6]';
  const partitionInput = draft.partitionSite.trim();
  const partitionInvalid =
    partitionInput !== '' && !normalizePartitionTopLevelSite(partitionInput);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 dark:bg-black/60"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-full w-full max-w-[360px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-[#5f6368] dark:bg-[#292a2d]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-[#3c4043]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#e8eaed]">
            {initial ? t('cookie.formEditTitle') : t('cookie.formNewTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('cookie.cancel')}
            title={t('cookie.cancel')}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-3 py-3 [scrollbar-gutter:stable]">
          <label className="block">
            <span className={labelClass}>{t('cookie.fieldName')}</span>
            <input
              autoFocus
              type="text"
              value={draft.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder={t('cookie.fieldNamePlaceholder')}
              className={`${inputClass} font-mono`}
            />
          </label>

          <label className="block">
            <span className={labelClass}>{t('cookie.fieldValue')}</span>
            <textarea
              value={draft.value}
              onChange={(event) => update('value', event.target.value)}
              placeholder={t('cookie.fieldValuePlaceholder')}
              rows={2}
              className={`${inputClass} resize-y font-mono`}
            />
          </label>

          <div>
            <FieldLabel
              htmlFor="cookie-field-domain"
              label={t(COOKIE_FIELD_HINTS.domain.labelKey)}
              hint={t(COOKIE_FIELD_HINTS.domain.hintKey)}
            />
            <input
              id="cookie-field-domain"
              type="text"
              value={draft.domain}
              onChange={(event) => update('domain', event.target.value)}
              placeholder={t('cookie.fieldDomainPlaceholder')}
              className={`${inputClass} font-mono`}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <FieldLabel
                htmlFor="cookie-field-path"
                label={t(COOKIE_FIELD_HINTS.path.labelKey)}
                hint={t(COOKIE_FIELD_HINTS.path.hintKey)}
              />
              <input
                id="cookie-field-path"
                type="text"
                value={draft.path}
                onChange={(event) => update('path', event.target.value)}
                placeholder={t('cookie.fieldPathPlaceholder')}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="min-w-0">
              <FieldLabel
                htmlFor="cookie-field-expires"
                label={t(COOKIE_FIELD_HINTS.expires.labelKey)}
                hint={t(COOKIE_FIELD_HINTS.expires.hintKey)}
              />
              <input
                id="cookie-field-expires"
                type="text"
                inputMode="numeric"
                value={draft.expires}
                onChange={(event) => update('expires', event.target.value)}
                placeholder={t('cookie.fieldExpiresPlaceholder')}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5">
            <span className="inline-flex items-center gap-1">
              <label
                htmlFor="cookie-field-httponly"
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-[#e8eaed]"
              >
                <input
                  id="cookie-field-httponly"
                  type="checkbox"
                  checked={draft.httpOnly}
                  onChange={(event) => update('httpOnly', event.target.checked)}
                  className="rounded border-slate-300 bg-white text-indigo-600 focus:ring-indigo-500 dark:border-[#5f6368] dark:bg-[#202124]"
                />
                <span>{t(COOKIE_FIELD_HINTS.httpOnly.labelKey)}</span>
              </label>
              <HelpTip hint={t(COOKIE_FIELD_HINTS.httpOnly.hintKey)} />
            </span>
            <span className="inline-flex items-center gap-1">
              <label
                htmlFor="cookie-field-secure"
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-[#e8eaed]"
              >
                <input
                  id="cookie-field-secure"
                  type="checkbox"
                  checked={draft.secure}
                  onChange={(event) => update('secure', event.target.checked)}
                  className="rounded border-slate-300 bg-white text-indigo-600 focus:ring-indigo-500 dark:border-[#5f6368] dark:bg-[#202124]"
                />
                <span>{t(COOKIE_FIELD_HINTS.secure.labelKey)}</span>
              </label>
              <HelpTip hint={t(COOKIE_FIELD_HINTS.secure.hintKey)} />
            </span>
          </div>

          <div>
            <FieldLabel
              htmlFor="cookie-field-samesite"
              label={t(COOKIE_FIELD_HINTS.sameSite.labelKey)}
              hint={t(COOKIE_FIELD_HINTS.sameSite.hintKey)}
            />
            <select
              id="cookie-field-samesite"
              value={draft.sameSite}
              onChange={(event) =>
                update('sameSite', event.target.value as CookieSameSite)
              }
              className={inputClass}
            >
              <option value="unspecified">
                {t('cookie.sameSiteUnspecified')}
              </option>
              <option value="lax">{t('cookie.sameSiteLax')}</option>
              <option value="strict">{t('cookie.sameSiteStrict')}</option>
              <option value="no_restriction">{t('cookie.sameSiteNone')}</option>
            </select>
          </div>

          <div>
            <FieldLabel
              htmlFor="cookie-field-partition"
              label={t(COOKIE_FIELD_HINTS.partitionSite.labelKey)}
              hint={t(COOKIE_FIELD_HINTS.partitionSite.hintKey)}
            />
            <input
              id="cookie-field-partition"
              type="text"
              value={draft.partitionSite}
              onChange={(event) => {
                const value = event.target.value;
                setDraft((prev) => ({
                  ...prev,
                  partitionSite: value,
                  secure: value.trim() ? true : prev.secure,
                }));
              }}
              placeholder={t('cookie.fieldPartitionSitePlaceholder')}
              className={`${inputClass} font-mono ${
                partitionInvalid ? 'border-rose-400 dark:border-rose-500' : ''
              }`}
            />
            {partitionInvalid ? (
              <p className="mt-1 text-[10px] leading-relaxed text-rose-600 dark:text-rose-300">
                {t('cookie.errorPartitionInvalid')}
              </p>
            ) : (
              partitionInput !== '' && (
                <div className="mt-1 space-y-0.5 text-[10px] leading-relaxed text-amber-700 dark:text-amber-300">
                  <p>{t('cookie.partitionSecureNotice')}</p>
                  {draft.sameSite !== 'no_restriction' && (
                    <p>{t('cookie.partitionSameSiteNotice')}</p>
                  )}
                </div>
              )
            )}
          </div>

          {formError && (
            <p className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] leading-relaxed text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
              {formError}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-3 py-2.5 dark:border-[#3c4043]">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#5f6368] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
          >
            {t('cookie.cancel')}
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving}
            className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
          >
            {saving ? t('cookie.saving') : t('cookie.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
