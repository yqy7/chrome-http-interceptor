import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FrameOriginSelect } from '@/components/FrameOriginSelect';
import { HelpTip } from '@/components/HelpTip';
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
  saveCookie,
} from '@/core/cookies';
import { formatExpiry, truncateCookieValue } from '@/core/cookies/format';
import {
  type CookieIssueReason,
  type CookieReconcileStatus,
  type ReconciledCookie,
  detectCookieRuleModifications,
  parseCookieHeader,
  reconcileRequestCookies,
} from '@/core/cookies/reconcile';
import { normalizePartitionTopLevelSite } from '@/core/cookies/serialize';
import { resolveCookieLayout } from '@/core/devtools/cookieLayout';
import {
  COOKIE_SECTIONS_STORAGE_KEY,
  DEFAULT_COOKIE_SECTION_STATE,
  readCookieSectionState,
  writeCookieSectionState,
  type CookieSectionId,
  type CookieSectionState,
} from '@/core/devtools/cookieSections';
import type { CapturedNetworkRequest } from '@/core/devtools/types';
import {
  FRAME_MSG_GET,
  groupFramesByOrigin,
  pickFrameOrigin,
  type FrameInfo,
  type FrameOrigin,
} from '@/core/frames';
import type { I18nKey } from '@/i18n';
import type { InterceptRule } from '@/types/rule';

type Translate = (
  key: I18nKey,
  params?: Record<string, string | number>,
) => string;

export interface CookiesViewProps {
  t: Translate;
  pageUrl: string | null;
  /** Tab id of the inspected page, used to enumerate its frame origins. */
  inspectedTabId: number | null;
  selectedRequest: CapturedNetworkRequest | null;
  rules: InterceptRule[];
  onOpenRule: (ruleId: string) => void;
  /** Re-reads `chrome.devtools.inspectedWindow.eval('location.href')`. */
  onRefreshPageUrl: () => Promise<string | null>;
}

const STATUS_KEYS: Record<CookieReconcileStatus, I18nKey> = {
  match: 'devtools.cookiesStatusMatch',
  stale: 'devtools.cookiesStatusStale',
  missing: 'devtools.cookiesStatusMissing',
  extra: 'devtools.cookiesStatusExtra',
};

const REASON_KEYS: Record<CookieIssueReason, I18nKey> = {
  expired: 'devtools.cookiesReasonExpired',
  'secure-only': 'devtools.cookiesReasonSecureOnly',
  'same-site': 'devtools.cookiesReasonSameSite',
  partitioned: 'devtools.cookiesReasonPartitioned',
  'path-mismatch': 'devtools.cookiesReasonPathMismatch',
  'domain-mismatch': 'devtools.cookiesReasonDomainMismatch',
  'not-sent': 'devtools.cookiesReasonNotSent',
};

function statusBadgeClass(status: CookieReconcileStatus): string {
  switch (status) {
    case 'match':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300';
    case 'stale':
      return 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300';
    case 'missing':
      return 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-300';
    case 'extra':
      return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300';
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

function partitionHostLabel(
  partitionKey: DisplayCookiePartitionKey,
): string {
  try {
    return new URL(partitionKey.topLevelSite).hostname || partitionKey.topLevelSite;
  } catch {
    return partitionKey.topLevelSite;
  }
}

function cookieKey(cookie: DisplayCookie): string {
  return `${cookie.storeId}::${cookie.domain}::${cookie.path}::${cookie.name}::${
    cookie.partitionKey?.topLevelSite ?? ''
  }`;
}

function cookieMatchesQuery(cookie: DisplayCookie, query: string): boolean {
  return (
    cookie.name.toLowerCase().includes(query) ||
    cookie.value.toLowerCase().includes(query) ||
    cookie.domain.toLowerCase().includes(query)
  );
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

function CenteredHint({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
      {title && (
        <p className="text-xs font-medium text-slate-600 dark:text-[#e8eaed]">
          {title}
        </p>
      )}
      <p className="mt-1 max-w-md text-[11px] leading-relaxed text-slate-400 dark:text-[#9aa0a6]">
        {children}
      </p>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  danger = false,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`rounded p-1 ${
        danger
          ? 'text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:text-[#9aa0a6] dark:hover:bg-rose-500/20 dark:hover:text-rose-300'
          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]'
      }`}
    >
      {children}
    </button>
  );
}

export function CookiesView({
  t,
  pageUrl,
  inspectedTabId,
  selectedRequest,
  rules,
  onOpenRule,
  onRefreshPageUrl,
}: CookiesViewProps) {
  const [pageCookies, setPageCookies] = useState<DisplayCookie[]>([]);
  const [pageLoading, setPageLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [pageReloadKey, setPageReloadKey] = useState(0);
  const [query, setQuery] = useState('');

  const [frameOrigins, setFrameOrigins] = useState<FrameOrigin[]>([]);
  const [selectedOrigin, setSelectedOrigin] = useState<string | null>(null);
  const [framesLoading, setFramesLoading] = useState(true);
  const [framesReloadKey, setFramesReloadKey] = useState(0);
  const [autoFollowEnabled, setAutoFollowEnabled] = useState(true);
  const [autoFollowedOrigin, setAutoFollowedOrigin] = useState<string | null>(
    null,
  );
  const lastSelectedRequestIdRef = useRef<string | null>(null);

  const [requestCookies, setRequestCookies] = useState<DisplayCookie[]>([]);
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestReloadKey, setRequestReloadKey] = useState(0);

  const [editTarget, setEditTarget] = useState<DisplayCookie | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DisplayCookie | null>(null);
  const [feedback, setFeedback] = useState<{
    message: string;
    ok: boolean;
  } | null>(null);

  const feedbackTimer = useRef<number | null>(null);

  const [sectionState, setSectionState] = useState<CookieSectionState>(
    DEFAULT_COOKIE_SECTION_STATE,
  );

  // Restore the last collapsed/expanded state of both sections.
  useEffect(() => {
    let cancelled = false;
    void chrome.storage.local
      .get(COOKIE_SECTIONS_STORAGE_KEY)
      .then((result) => {
        if (cancelled) return;
        setSectionState(
          readCookieSectionState(result[COOKIE_SECTIONS_STORAGE_KEY]),
        );
      })
      .catch(() => {
        // Storage unavailable; keep the default expanded state.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleSection = useCallback(
    (section: CookieSectionId) => {
      const next = writeCookieSectionState(
        sectionState,
        section,
        !sectionState[section],
      );
      setSectionState(next);
      // Persistence is best-effort; the in-memory state still applies.
      void Promise.resolve(
        chrome.storage.local.set({ [COOKIE_SECTIONS_STORAGE_KEY]: next }),
      ).catch(() => {});
    },
    [sectionState],
  );

  const requestSectionExpanded = sectionState.request;
  const pageSectionExpanded = sectionState.page;

  // In the wide, side-by-side layout both sections are always expanded, so the
  // header click must not collapse them (the chevron is hidden there too).
  const toggleSectionUnlessSideBySide = useCallback(
    (section: CookieSectionId) => {
      if (resolveCookieLayout(window.innerWidth) === 'side-by-side') return;
      toggleSection(section);
    },
    [toggleSection],
  );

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

  const pageTarget = useMemo(() => getCookieUrl(pageUrl), [pageUrl]);

  // Enumerate the inspected tab's frames through the background registry.
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setFramesLoading(true);
      let frames: FrameInfo[] = [];
      if (inspectedTabId !== null) {
        try {
          const response = (await chrome.runtime.sendMessage({
            type: FRAME_MSG_GET,
            tabId: inspectedTabId,
          })) as { frames?: unknown } | undefined;
          if (Array.isArray(response?.frames)) {
            frames = response.frames as FrameInfo[];
          }
        } catch {
          // Background unavailable; still show the top-level origin.
        }
      }
      if (cancelled) return;
      setFrameOrigins(groupFramesByOrigin(frames, pageUrl));
      setFramesLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [inspectedTabId, pageUrl, framesReloadKey]);

  // Keep the selection valid when the page navigates or frames disappear.
  useEffect(() => {
    setSelectedOrigin((previous) => {
      const picked = pickFrameOrigin(frameOrigins, previous);
      return picked?.origin ?? null;
    });
  }, [frameOrigins]);

  const selectedFrame = useMemo(
    () => pickFrameOrigin(frameOrigins, selectedOrigin),
    [frameOrigins, selectedOrigin],
  );
  const pageCookieUrl = selectedFrame?.sampleUrl ?? pageTarget.url;

  useEffect(() => {
    let cancelled = false;

    if (!pageCookieUrl) {
      setPageCookies([]);
      setPageError(null);
      setPageLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setPageLoading(true);
    setPageError(null);
    void listCookies(pageCookieUrl).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setPageCookies(result.cookies);
      } else {
        setPageCookies([]);
        setPageError(result.error);
      }
      setPageLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [pageCookieUrl, pageReloadKey]);

  // Selecting a request re-enables auto-follow, even after a manual switch.
  useEffect(() => {
    const id = selectedRequest?.id ?? null;
    if (id === null) {
      lastSelectedRequestIdRef.current = null;
      return;
    }
    if (lastSelectedRequestIdRef.current === id) return;
    lastSelectedRequestIdRef.current = id;
    setAutoFollowEnabled(true);
  }, [selectedRequest?.id]);

  // Follow the selected request's frame origin while auto-follow is enabled.
  useEffect(() => {
    if (!autoFollowEnabled || !selectedRequest) return;
    let origin: string | null = null;
    try {
      const parsed = new URL(selectedRequest.url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origin = parsed.origin;
      }
    } catch {
      origin = null;
    }
    if (!origin) return;
    const match = frameOrigins.find((entry) => entry.origin === origin);
    if (!match) return;
    setSelectedOrigin(match.origin);
    setAutoFollowedOrigin(match.origin);
  }, [autoFollowEnabled, selectedRequest, frameOrigins]);

  const handleSelectOrigin = useCallback((origin: string) => {
    setSelectedOrigin(origin);
    setAutoFollowEnabled(false);
    setAutoFollowedOrigin(null);
  }, []);

  const requestUrl = selectedRequest?.url ?? null;
  const selectedRequestId = selectedRequest?.id ?? null;
  const requestTarget = useMemo(() => getCookieUrl(requestUrl), [requestUrl]);

  useEffect(() => {
    let cancelled = false;

    if (!requestTarget.url) {
      setRequestCookies([]);
      setRequestError(null);
      setRequestLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setRequestLoading(true);
    setRequestError(null);
    void listCookies(requestTarget.url).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setRequestCookies(result.cookies);
      } else {
        setRequestCookies([]);
        setRequestError(result.error);
      }
      setRequestLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [requestTarget, requestReloadKey, selectedRequestId]);

  const sentCookies = useMemo(() => {
    if (!selectedRequest) return [];
    const header = selectedRequest.requestHeaders
      .filter((header) => header.name.trim().toLowerCase() === 'cookie')
      .map((header) => header.value)
      .join('; ');
    return parseCookieHeader(header);
  }, [selectedRequest]);

  const ruleModifications = useMemo(
    () =>
      selectedRequest
        ? detectCookieRuleModifications(selectedRequest, rules)
        : [],
    [selectedRequest, rules],
  );

  const reconciled = useMemo(() => {
    if (!selectedRequest || !requestTarget.url) return [];
    return reconcileRequestCookies(sentCookies, requestCookies, {
      url: selectedRequest.url,
      siteUrl: pageUrl ?? undefined,
      isTopLevelNavigation: selectedRequest.resourceType === 'main_frame',
    });
  }, [pageUrl, requestCookies, requestTarget, selectedRequest, sentCookies]);

  // Only cookies that were actually sent belong to the left column; stored-only
  // (missing) entries are surfaced in the right column instead.
  const sentReconciled = useMemo(
    () => reconciled.filter((entry) => entry.sent !== null),
    [reconciled],
  );

  // Index "stored but not sent" cookies so the page-cookie table can highlight
  // and explain them in place, by cookie identity.
  const missingByKey = useMemo(() => {
    const byKey = new Map<string, ReconciledCookie>();
    for (const entry of reconciled) {
      if (entry.status === 'missing' && entry.stored) {
        byKey.set(cookieKey(entry.stored), entry);
      }
    }
    return byKey;
  }, [reconciled]);

  const filteredPageCookies = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pageCookies;
    return pageCookies.filter((cookie) => cookieMatchesQuery(cookie, q));
  }, [pageCookies, query]);

  // Right-column rows: the page's cookies plus any "missing" stored cookie that
  // belongs to the request scope but is absent from the page list (for example
  // a path-specific request cookie). Those extras are highlighted like the rest.
  const rightCookieRows = useMemo(() => {
    if (missingByKey.size === 0) return filteredPageCookies;
    const q = query.trim().toLowerCase();
    const pageKeys = new Set(pageCookies.map(cookieKey));
    const extras: DisplayCookie[] = [];
    for (const entry of missingByKey.values()) {
      const stored = entry.stored;
      if (!stored) continue;
      if (pageKeys.has(cookieKey(stored))) continue;
      if (q && !cookieMatchesQuery(stored, q)) continue;
      extras.push(stored);
    }
    return extras.length === 0
      ? filteredPageCookies
      : [...filteredPageCookies, ...extras];
  }, [filteredPageCookies, missingByKey, pageCookies, query]);

  const reloadRequest = useCallback(() => {
    setRequestReloadKey((value) => value + 1);
  }, []);

  const refreshPageCookies = useCallback(async () => {
    await onRefreshPageUrl();
    setPageReloadKey((value) => value + 1);
    setRequestReloadKey((value) => value + 1);
    setFramesReloadKey((value) => value + 1);
  }, [onRefreshPageUrl]);

  const handleCopy = useCallback(
    async (value: string) => {
      const copied = await copyToClipboard(value);
      showFeedback(
        copied ? t('devtools.cookiesCopied') : t('devtools.cookiesCopyFailed'),
        copied,
      );
    },
    [showFeedback, t],
  );

  const handleSaved = useCallback(() => {
    setEditTarget(null);
    showFeedback(t('devtools.cookiesSaved'));
    setPageReloadKey((value) => value + 1);
    setRequestReloadKey((value) => value + 1);
  }, [showFeedback, t]);

  const confirmDelete = useCallback(() => {
    const cookie = deleteTarget;
    setDeleteTarget(null);
    if (!cookie || !pageCookieUrl) return;

    void removeCookie(
      pageCookieUrl,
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
        showFeedback(t('devtools.cookiesDeleted'));
        setPageReloadKey((value) => value + 1);
        setRequestReloadKey((value) => value + 1);
      } else {
        showFeedback(result.error, false);
      }
    });
  }, [deleteTarget, pageCookieUrl, showFeedback, t]);

  const ruleChangedEntries = ruleModifications.length > 0;
  const ruleChangedRuleCount = new Set(
    ruleModifications.map((modification) => modification.ruleId),
  ).size;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white dark:bg-[#202124]">
      {feedback && (
        <div
          className={`flex items-center gap-1 border-b px-4 py-1 text-[11px] ${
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

      {/*
        Wide panels lay the two sections out side by side (each column scrolls
        on its own); narrow panels fall back to the original stacked layout and
        keep the collapse controls.
      */}
      <div className="min-h-0 flex-1 overflow-y-auto min-[700px]:grid min-[700px]:grid-cols-2 min-[700px]:grid-rows-1 min-[700px]:overflow-hidden min-[700px]:divide-x min-[700px]:divide-slate-200 dark:min-[700px]:divide-[#3c4043]">
        {/* Request-sent cookies (left column on wide panels) */}
        <section className="min-w-0 border-b border-slate-200 dark:border-[#3c4043] min-[700px]:min-h-0 min-[700px]:overflow-y-auto min-[700px]:border-b-0">
          <div
            onClick={() => toggleSectionUnlessSideBySide('request')}
            className="flex cursor-pointer flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-2 dark:bg-[#292a2d] min-[700px]:sticky min-[700px]:top-0 min-[700px]:z-10 min-[700px]:cursor-default"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9aa0a6]">
                  {t('devtools.cookiesReconcileTitle', {
                    count: sentCookies.length,
                  })}
                </h2>
                <span onClick={(event) => event.stopPropagation()}>
                  <HelpTip
                    hint={t('devtools.cookiesHelpHint')}
                    label={t('devtools.cookiesHelpLabel')}
                  />
                </span>
              </div>
              {selectedRequest && (
                <p
                  className="mt-0.5 truncate font-mono text-[11px] text-slate-700 dark:text-[#e8eaed]"
                  title={selectedRequest.url}
                >
                  {selectedRequest.method} {selectedRequest.url}
                </p>
              )}
            </div>
            <div
              className="flex shrink-0 items-center gap-1"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                onClick={reloadRequest}
                disabled={!selectedRequest || requestLoading || !requestTarget.url}
                aria-label={t('devtools.cookiesRefreshReconcile')}
                title={t('devtools.cookiesRefreshReconcile')}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${requestLoading ? 'animate-spin' : ''}`}
                />
              </button>
              <button
                type="button"
                onClick={() => toggleSectionUnlessSideBySide('request')}
                aria-expanded={requestSectionExpanded}
                aria-label={
                  requestSectionExpanded
                    ? t('devtools.cookiesSectionCollapse')
                    : t('devtools.cookiesSectionExpand')
                }
                title={
                  requestSectionExpanded
                    ? t('devtools.cookiesSectionCollapse')
                    : t('devtools.cookiesSectionExpand')
                }
                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed] min-[700px]:hidden"
              >
                {requestSectionExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Forced open on wide panels, where the collapse state is ignored. */}
          <div
            className={
              requestSectionExpanded ? undefined : 'hidden min-[700px]:block'
            }
          >
            {!selectedRequest ? (
              <CenteredHint>{t('devtools.cookiesSelectRequest')}</CenteredHint>
            ) : !requestTarget.url ? (
              <CenteredHint>
                {t('devtools.cookiesRequestUnsupported')}
              </CenteredHint>
            ) : requestLoading ? (
              <CenteredHint>{t('devtools.cookiesLoading')}</CenteredHint>
            ) : requestError ? (
              <CenteredHint title={t('devtools.cookiesRequestError')}>
                <span className="break-all font-mono text-[10px]">
                  {requestError}
                </span>
              </CenteredHint>
            ) : (
              <>
                {ruleChangedEntries && (
                  <p className="mx-4 mt-2 rounded border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300">
                    {t('devtools.cookiesRuleModifiedBanner', {
                      count: ruleChangedRuleCount,
                    })}
                  </p>
                )}
                {sentCookies.length === 0 ? (
                  <CenteredHint>{t('devtools.cookiesNoCookieHeader')}</CenteredHint>
                ) : sentReconciled.length === 0 ? (
                  <CenteredHint>
                    {t('devtools.cookiesRequestEmpty')}
                  </CenteredHint>
                ) : (
                  <SentCookieTable
                    t={t}
                    entries={sentReconciled}
                    ruleModifications={ruleModifications}
                    onOpenRule={onOpenRule}
                  />
                )}
              </>
            )}
          </div>
        </section>

        {/* Page cookies (right column on wide panels) */}
        <section className="min-w-0 min-[700px]:min-h-0 min-[700px]:overflow-y-auto">
          <div
            onClick={() => toggleSectionUnlessSideBySide('page')}
            className="flex cursor-pointer flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-[#3c4043] dark:bg-[#292a2d] min-[700px]:sticky min-[700px]:top-0 min-[700px]:z-10 min-[700px]:cursor-default"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="shrink-0 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9aa0a6]">
                {t('devtools.cookiesPageTitle', {
                  count: rightCookieRows.length,
                })}
              </h2>
              <div
                className="min-w-0"
                onClick={(event) => event.stopPropagation()}
              >
                <FrameOriginSelect
                  t={t}
                  origins={frameOrigins}
                  value={selectedOrigin}
                  onChange={handleSelectOrigin}
                  disabled={framesLoading || !pageTarget.url}
                  highlight={
                    autoFollowedOrigin !== null &&
                    autoFollowedOrigin === selectedOrigin
                  }
                  className="w-[280px] max-w-full"
                />
              </div>
              {autoFollowedOrigin !== null &&
                autoFollowedOrigin === selectedOrigin && (
                  <span className="shrink-0 rounded bg-indigo-50 px-1 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-[#1a73e8]/15 dark:text-[#8ab4f8]">
                    {t('devtools.cookiesSourceAutoFollow')}
                  </span>
                )}
            </div>
            <div
              className="flex items-center gap-1.5"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400 dark:text-[#9aa0a6]" />
                <input
                  type="text"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label={t('devtools.cookiesAriaSearch')}
                  placeholder={t('devtools.cookiesSearchPlaceholder')}
                  disabled={!pageCookieUrl}
                  className="w-44 rounded-md border border-slate-200 bg-white py-1 pl-7 pr-2 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
                />
              </div>
              <button
                type="button"
                onClick={() => void refreshPageCookies()}
                disabled={pageLoading}
                aria-label={t('devtools.cookiesAriaRefresh')}
                title={t('devtools.cookiesRefresh')}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${pageLoading ? 'animate-spin' : ''}`}
                />
              </button>
              <button
                type="button"
                onClick={() => toggleSectionUnlessSideBySide('page')}
                aria-expanded={pageSectionExpanded}
                aria-label={
                  pageSectionExpanded
                    ? t('devtools.cookiesSectionCollapse')
                    : t('devtools.cookiesSectionExpand')
                }
                title={
                  pageSectionExpanded
                    ? t('devtools.cookiesSectionCollapse')
                    : t('devtools.cookiesSectionExpand')
                }
                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed] min-[700px]:hidden"
              >
                {pageSectionExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Forced open on wide panels, where the collapse state is ignored. */}
          <div
            className={
              pageSectionExpanded ? undefined : 'hidden min-[700px]:block'
            }
          >
            {pageTarget.reason === 'missing' ? (
              <CenteredHint title={t('devtools.cookiesMissingUrlTitle')}>
                {t('devtools.cookiesMissingUrlDesc')}
              </CenteredHint>
            ) : pageTarget.reason === 'unsupported' ? (
              <CenteredHint title={t('devtools.cookiesUnsupportedTitle')}>
                {t('devtools.cookiesUnsupportedDesc')}
              </CenteredHint>
            ) : pageLoading ? (
              <CenteredHint>{t('devtools.cookiesLoading')}</CenteredHint>
            ) : pageError ? (
              <CenteredHint title={t('devtools.cookiesLoadError')}>
                <span className="break-all font-mono text-[10px]">
                  {pageError}
                </span>
              </CenteredHint>
            ) : rightCookieRows.length === 0 ? (
              pageCookies.length === 0 ? (
                <CenteredHint>{t('devtools.cookiesPageEmpty')}</CenteredHint>
              ) : (
                <CenteredHint>
                  {t('devtools.cookiesPageEmptySearch')}
                </CenteredHint>
              )
            ) : (
              <PageCookieTable
                t={t}
                cookies={rightCookieRows}
                missingByKey={missingByKey}
                onCopy={(value) => void handleCopy(value)}
                onEdit={(cookie) => setEditTarget(cookie)}
                onDelete={(cookie) => setDeleteTarget(cookie)}
              />
            )}
          </div>
        </section>
      </div>

      {editTarget && pageCookieUrl && (
        <CookieEditDialog
          t={t}
          cookie={editTarget}
          pageUrl={pageCookieUrl}
          onClose={() => setEditTarget(null)}
          onSaved={handleSaved}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('devtools.cookiesDeleteTitle')}
        description={t('devtools.cookiesDeleteDesc', {
          name: deleteTarget?.name ?? '',
        })}
        confirmLabel={t('devtools.cookiesDeleteConfirm')}
        cancelLabel={t('devtools.cookiesCancel')}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

/**
 * Left column on wide panels: only the cookies the request actually sent, with
 * their reconciliation status. Stored-only ("missing") cookies live in the page
 * cookie table instead so the two sides stay distinct.
 */
function SentCookieTable({
  t,
  entries,
  ruleModifications,
  onOpenRule,
}: {
  t: Translate;
  entries: ReconciledCookie[];
  ruleModifications: ReturnType<typeof detectCookieRuleModifications>;
  onOpenRule: (ruleId: string) => void;
}) {
  return (
    <div className="divide-y divide-slate-100 dark:divide-[#2e3034]">
      {entries.map((entry, index) => {
        const ruleModified = ruleModifications.length > 0;
        const rowKey = `${entry.name}-${entry.status}-${index}`;
        return (
          <div key={rowKey} className="px-3 py-1.5">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-[0_1_30%]">
                <span
                  className="block cursor-text truncate font-mono text-xs font-semibold text-slate-800 dark:text-[#e8eaed]"
                  title={entry.name}
                >
                  {entry.name}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <ValueCell
                  value={entry.sentValue}
                  empty={t('devtools.cookiesStatusMissing')}
                />
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                <span
                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(
                    entry.status,
                  )}`}
                >
                  {t(STATUS_KEYS[entry.status])}
                </span>
                {ruleModified && (
                  <span className="inline-flex items-center rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300">
                    {t('devtools.cookiesStatusRuleModified')}
                  </span>
                )}
              </div>
            </div>
            {ruleModified && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {ruleModifications.map((modification) => (
                  <button
                    key={`${modification.ruleId}-${modification.action}`}
                    type="button"
                    onClick={() => onOpenRule(modification.ruleId)}
                    title={t('devtools.cookiesEditRule')}
                    className="inline-flex max-w-[220px] items-center gap-0.5 rounded border border-violet-200 bg-white px-1 py-0.5 text-[10px] text-violet-700 hover:bg-violet-50 dark:border-violet-500/30 dark:bg-[#202124] dark:text-violet-300 dark:hover:bg-violet-500/20"
                  >
                    <span className="truncate">{modification.ruleName}</span>
                    <span className="shrink-0 text-[9px] opacity-70">
                      {modification.action}
                    </span>
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ValueCell({
  value,
  empty,
}: {
  value: string | null;
  empty: string;
}) {
  if (value === null) {
    return (
      <span className="text-[10px] text-slate-400 dark:text-[#9aa0a6]">
        — <span className="sr-only">{empty}</span>
      </span>
    );
  }
  return (
    <span
      className="block cursor-text break-all font-mono text-[11px] text-slate-700 dark:text-[#e8eaed]"
      title={value}
    >
      {truncateCookieValue(value, 120)}
    </span>
  );
}

function PageCookieTable({
  t,
  cookies,
  missingByKey,
  onCopy,
  onEdit,
  onDelete,
}: {
  t: Translate;
  cookies: DisplayCookie[];
  /** "Stored but not sent" entries by cookie identity, highlighted amber. */
  missingByKey: ReadonlyMap<string, ReconciledCookie>;
  onCopy: (value: string) => void;
  onEdit: (cookie: DisplayCookie) => void;
  onDelete: (cookie: DisplayCookie) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-left text-[11px]">
        <thead>
          <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-400 dark:border-[#3c4043] dark:text-[#9aa0a6]">
            <th className="px-3 py-1.5 font-medium">
              {t('devtools.cookiesColumnName')}
            </th>
            <th className="px-3 py-1.5 font-medium">
              {t('cookie.fieldValue')}
            </th>
            <th className="px-3 py-1.5 font-medium">
              {t('devtools.cookiesColumnScope')}
            </th>
            <th className="px-3 py-1.5 font-medium">
              {t('devtools.cookiesColumnExpires')}
            </th>
            <th className="px-3 py-1.5 font-medium">
              {t('devtools.cookiesColumnFlags')}
            </th>
            <th className="px-3 py-1.5 text-right font-medium">
              {t('devtools.cookiesColumnActions')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#2e3034]">
          {cookies.map((cookie) => {
            const identity = cookieKey(cookie);
            const missing = missingByKey.get(identity);
            return (
              <tr
                key={identity}
                className={
                  missing
                    ? 'bg-amber-50/60 dark:bg-amber-500/10'
                    : 'hover:bg-slate-50 dark:hover:bg-[#292a2d]'
                }
              >
                <td className="max-w-[180px] px-3 py-1.5 align-top">
                  <span
                    className="block cursor-text truncate font-mono text-xs font-semibold text-slate-800 dark:text-[#e8eaed]"
                    title={cookie.name}
                  >
                    {cookie.name}
                  </span>
                  {cookie.partitionKey && (
                    <span
                      className="mt-0.5 inline-block max-w-[160px] truncate rounded bg-violet-100 px-1 py-0.5 text-[10px] font-medium text-violet-700 dark:bg-violet-500/20 dark:text-violet-300"
                      title={cookie.partitionKey.topLevelSite}
                    >
                      {t('cookie.partitionBadge')}:{' '}
                      {partitionHostLabel(cookie.partitionKey)}
                    </span>
                  )}
                  {missing && (
                    <span className="mt-0.5 inline-block rounded border border-amber-300 bg-amber-100 px-1 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-300">
                      {t('devtools.cookiesStatusMissing')}
                    </span>
                  )}
                </td>
                <td className="max-w-[220px] px-3 py-1.5 align-top">
                  <span
                    className="block cursor-text break-all font-mono text-[11px] text-slate-700 dark:text-[#e8eaed]"
                    title={cookie.value}
                  >
                    {truncateCookieValue(cookie.value, 100) || ' '}
                  </span>
                  {missing && missing.reasons.length > 0 && (
                    <ul className="mt-1 space-y-0.5">
                      {missing.reasons.map((reason) => (
                        <li
                          key={reason}
                          className="text-[10px] text-amber-700 dark:text-amber-300"
                        >
                          · {t(REASON_KEYS[reason])}
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="max-w-[180px] px-3 py-1.5 align-top font-mono text-[10px] text-slate-500 dark:text-[#9aa0a6]">
                  <span className="block truncate" title={`${cookie.domain}${cookie.path}`}>
                    {cookie.domain}
                    {cookie.path}
                  </span>
                </td>
                <td className="px-3 py-1.5 align-top text-[10px] text-slate-500 dark:text-[#9aa0a6]">
                  <span className="font-mono">
                    {formatExpiry(cookie, t('cookie.session'))}
                  </span>
                </td>
                <td className="px-3 py-1.5 align-top">
                  <div className="flex max-w-[220px] flex-wrap items-center gap-1">
                    {cookie.httpOnly && <Badge>{t('cookie.httpOnly')}</Badge>}
                    {cookie.secure && <Badge>{t('cookie.secure')}</Badge>}
                    {cookie.partitionKey && (
                      <Badge>{t('cookie.partitionBadge')}</Badge>
                    )}
                    <Badge>
                      {t('cookie.sameSiteBadge', {
                        value: sameSiteLabel(cookie.sameSite, t),
                      })}
                    </Badge>
                  </div>
                </td>
                <td className="px-3 py-1.5 align-top">
                  <div className="flex items-center justify-end gap-0.5">
                    <IconButton
                      label={t('devtools.cookiesAriaCopy')}
                      onClick={() => onCopy(cookie.value)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </IconButton>
                    <IconButton
                      label={t('devtools.cookiesAriaEdit')}
                      onClick={() => onEdit(cookie)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </IconButton>
                    <IconButton
                      label={t('devtools.cookiesAriaDelete')}
                      danger
                      onClick={() => onDelete(cookie)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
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

function CookieEditDialog({
  t,
  cookie,
  pageUrl,
  onClose,
  onSaved,
}: {
  t: Translate;
  cookie: DisplayCookie;
  pageUrl: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<CookieDraft>(() => ({
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    expires: cookie.expirationDate ? String(cookie.expirationDate) : '',
    httpOnly: cookie.httpOnly,
    secure: cookie.secure,
    sameSite: cookie.sameSite,
    partitionSite: cookie.partitionKey?.topLevelSite ?? '',
  }));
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
    setDraft((previous) => ({ ...previous, [key]: value }));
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
    // `partitionKey` is always explicit so a partitioned cookie keeps its key
    // (or drops it only when the user clears the field).
    const result = await saveCookie(
      cookie,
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
      pageUrl,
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
        className="flex max-h-full w-full max-w-[420px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-[#5f6368] dark:bg-[#292a2d]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-[#3c4043]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#e8eaed]">
            {t('cookie.formEditTitle')}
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

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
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

          <label className="block">
            <span className={labelClass}>{t('cookie.fieldDomain')}</span>
            <input
              type="text"
              value={draft.domain}
              onChange={(event) => update('domain', event.target.value)}
              placeholder={t('cookie.fieldDomainPlaceholder')}
              className={`${inputClass} font-mono`}
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block min-w-0">
              <span className={labelClass}>{t('cookie.fieldPath')}</span>
              <input
                type="text"
                value={draft.path}
                onChange={(event) => update('path', event.target.value)}
                placeholder={t('cookie.fieldPathPlaceholder')}
                className={`${inputClass} font-mono`}
              />
            </label>
            <label className="block min-w-0">
              <span className={labelClass}>{t('cookie.fieldExpires')}</span>
              <input
                type="text"
                inputMode="numeric"
                value={draft.expires}
                onChange={(event) => update('expires', event.target.value)}
                placeholder={t('cookie.fieldExpiresPlaceholder')}
                className={`${inputClass} font-mono`}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-[#e8eaed]">
              <input
                type="checkbox"
                checked={draft.httpOnly}
                onChange={(event) => update('httpOnly', event.target.checked)}
                className="rounded border-slate-300 bg-white text-indigo-600 focus:ring-indigo-500 dark:border-[#5f6368] dark:bg-[#202124]"
              />
              <span>{t('cookie.fieldHttpOnly')}</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-[#e8eaed]">
              <input
                type="checkbox"
                checked={draft.secure}
                onChange={(event) => update('secure', event.target.checked)}
                className="rounded border-slate-300 bg-white text-indigo-600 focus:ring-indigo-500 dark:border-[#5f6368] dark:bg-[#202124]"
              />
              <span>{t('cookie.fieldSecure')}</span>
            </label>
          </div>

          <label className="block">
            <span className={labelClass}>{t('cookie.fieldSameSite')}</span>
            <select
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
          </label>

          <label className="block">
            <span className={labelClass}>{t('cookie.fieldPartitionSite')}</span>
            <input
              type="text"
              value={draft.partitionSite}
              onChange={(event) => {
                const value = event.target.value;
                setDraft((previous) => ({
                  ...previous,
                  partitionSite: value,
                  secure: value.trim() ? true : previous.secure,
                }));
              }}
              placeholder={t('cookie.fieldPartitionSitePlaceholder')}
              className={`${inputClass} font-mono`}
            />
          </label>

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
