import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import {
  addCookieFilter,
  COOKIE_FILTERS_KEY,
  COOKIE_GUARD_EVENTS_KEY,
  COOKIE_GUARD_STATS_KEY,
  COOKIE_PROTECTION_KEY,
  getCookieFilters,
  getCookieGuardEvents,
  getCookieGuardStats,
  getCookieProtections,
  removeCookieFilter,
  removeCookieProtection,
  updateCookieFilter,
  type CookieFilterPatch,
} from '@/core/cookies/guardStorage';
import {
  createCookieGuardId,
  isValidFilterRegex,
  type CookieFilter,
  type CookieFilterMatch,
  type CookieGuardEvent,
  type CookieGuardStats,
  type CookieProtection,
} from '@/core/cookies/protection';
import type { I18nKey } from '@/i18n';

type TranslateFn = (
  key: I18nKey,
  params?: Record<string, string | number>,
) => string;

interface CookieGuardViewProps {
  t: TranslateFn;
}

interface FilterDraft {
  id: string | null;
  name: string;
  enabled: boolean;
  domain: string;
  nameExact: string;
  nameContains: string;
  valueContains: string;
  valueRegex: string;
}

const EMPTY_DRAFT: FilterDraft = {
  id: null,
  name: '',
  enabled: true,
  domain: '',
  nameExact: '',
  nameContains: '',
  valueContains: '',
  valueRegex: '',
};

function draftFromFilter(filter: CookieFilter | null): FilterDraft {
  if (!filter) return { ...EMPTY_DRAFT };
  return {
    id: filter.id,
    name: filter.name,
    enabled: filter.enabled,
    domain: filter.match.domain ?? '',
    nameExact: filter.match.nameExact ?? '',
    nameContains: filter.match.nameContains ?? '',
    valueContains: filter.match.valueContains ?? '',
    valueRegex: filter.match.valueRegex ?? '',
  };
}

function buildMatch(draft: FilterDraft): CookieFilterMatch {
  const match: CookieFilterMatch = {};
  const domain = draft.domain.trim();
  const nameExact = draft.nameExact.trim();
  const nameContains = draft.nameContains.trim();
  const valueContains = draft.valueContains.trim();
  const valueRegex = draft.valueRegex.trim();
  if (domain) match.domain = domain;
  if (nameExact) match.nameExact = nameExact;
  if (nameContains) match.nameContains = nameContains;
  if (valueContains) match.valueContains = valueContains;
  if (valueRegex) match.valueRegex = valueRegex;
  return match;
}

function formatTime(time: number): string {
  try {
    return new Date(time).toLocaleString();
  } catch {
    return String(time);
  }
}

function conditionSummaries(filter: CookieFilter, t: TranslateFn): string[] {
  const match = filter.match;
  const summaries: string[] = [];
  if (match.domain) {
    summaries.push(t('guard.filterSummaryDomain', { value: match.domain }));
  }
  if (match.nameExact) {
    summaries.push(
      t('guard.filterSummaryNameExact', { value: match.nameExact }),
    );
  }
  if (match.nameContains) {
    summaries.push(
      t('guard.filterSummaryNameContains', { value: match.nameContains }),
    );
  }
  if (match.valueContains) {
    summaries.push(
      t('guard.filterSummaryValueContains', { value: match.valueContains }),
    );
  }
  if (match.valueRegex) {
    summaries.push(
      t('guard.filterSummaryValueRegex', { value: match.valueRegex }),
    );
  }
  return summaries;
}

export function CookieGuardView({ t }: CookieGuardViewProps) {
  const [protections, setProtections] = useState<CookieProtection[]>([]);
  const [filters, setFilters] = useState<CookieFilter[]>([]);
  const [events, setEvents] = useState<CookieGuardEvent[]>([]);
  const [stats, setStats] = useState<CookieGuardStats>({
    restored: 0,
    blocked: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [form, setForm] = useState<FilterDraft | null>(null);
  const [formError, setFormError] = useState<I18nKey | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CookieFilter | null>(null);

  const reload = useCallback(async () => {
    const [nextProtections, nextFilters, nextEvents, nextStats] =
      await Promise.all([
        getCookieProtections(),
        getCookieFilters(),
        getCookieGuardEvents(),
        getCookieGuardStats(),
      ]);
    setProtections(nextProtections);
    setFilters(nextFilters);
    setEvents(nextEvents);
    setStats(nextStats);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void reload()
      .then(() => {
        if (!cancelled) {
          setLoadError(false);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  // The background writes events and filter hit counters; refresh the view
  // when those keys change so the statistics stay live.
  useEffect(() => {
    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if (
        changes[COOKIE_PROTECTION_KEY] ||
        changes[COOKIE_FILTERS_KEY] ||
        changes[COOKIE_GUARD_EVENTS_KEY] ||
        changes[COOKIE_GUARD_STATS_KEY]
      ) {
        void reload().catch(() => undefined);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [reload]);

  const toggleReveal = (id: string) => {
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openNewFilter = () => {
    setFormError(null);
    setForm({ ...EMPTY_DRAFT });
  };

  const openEditFilter = (filter: CookieFilter) => {
    setFormError(null);
    setForm(draftFromFilter(filter));
  };

  const saveFilter = async () => {
    if (!form || saving) return;
    const name = form.name.trim();
    if (!name) {
      setFormError('guard.filterNameRequired');
      return;
    }
    if (form.valueRegex.trim() && !isValidFilterRegex(form.valueRegex)) {
      setFormError('guard.filterRegexInvalid');
      return;
    }
    const match = buildMatch(form);
    if (Object.keys(match).length === 0) {
      setFormError('guard.filterConditionRequired');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (form.id) {
        const patch: CookieFilterPatch = {
          name,
          enabled: form.enabled,
          match,
        };
        await updateCookieFilter(form.id, patch);
      } else {
        await addCookieFilter({
          id: createCookieGuardId(),
          enabled: form.enabled,
          name,
          match,
          createdAt: Date.now(),
          hitCount: 0,
        });
      }
      setForm(null);
      await reload();
    } catch {
      setFormError('guard.saveFailed');
    } finally {
      setSaving(false);
    }
  };

  const toggleFilter = async (filter: CookieFilter) => {
    await updateCookieFilter(filter.id, { enabled: !filter.enabled });
    await reload();
  };

  const unprotect = async (protection: CookieProtection) => {
    await removeCookieProtection(protection.id);
    await reload();
  };

  const confirmDeleteFilter = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    await removeCookieFilter(target.id);
    await reload();
  };

  const recentEvents = useMemo(() => events.slice(0, 20), [events]);

  const regexInvalid =
    form !== null &&
    form.valueRegex.trim().length > 0 &&
    !isValidFilterRegex(form.valueRegex);

  return (
    <div className="flex h-screen flex-1 flex-col overflow-hidden bg-slate-100 dark:bg-[#202124]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4 dark:border-[#3c4043] dark:bg-[#292a2d]">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600 dark:bg-[#1a73e8]/15 dark:text-[#8ab4f8]">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#e8eaed]">
              {t('guard.title')}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#9aa0a6]">
            {t('guard.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Lock className="h-3 w-3" />
            {t('guard.statsRestored', { count: stats.restored })}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
            <Ban className="h-3 w-3" />
            {t('guard.statsBlocked', { count: stats.blocked })}
          </span>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-5xl space-y-5">
          {loading ? (
            <p className="py-10 text-center text-xs text-slate-400 dark:text-[#9aa0a6]">
              {t('guard.loading')}
            </p>
          ) : loadError ? (
            <p className="py-10 text-center text-xs text-rose-600 dark:text-rose-300">
              {t('guard.loadFailed')}
            </p>
          ) : (
            <>
              {/* Recent events */}
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#3c4043] dark:bg-[#292a2d]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-[#3c4043]">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#e8eaed]">
                    {t('guard.eventsTitle')}
                  </h3>
                  <span className="text-[11px] text-slate-400 dark:text-[#9aa0a6]">
                    {t('guard.eventsHint')}
                  </span>
                </div>
                {recentEvents.length === 0 ? (
                  <p className="px-4 py-6 text-xs text-slate-400 dark:text-[#9aa0a6]">
                    {t('guard.eventsEmpty')}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-[#3c4043]">
                    {recentEvents.map((event) => (
                      <li
                        key={event.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              event.action === 'restored'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                            }`}
                          >
                            {event.action === 'restored'
                              ? t('guard.eventRestored')
                              : t('guard.eventBlocked')}
                          </span>
                          <span
                            className="min-w-0 truncate font-mono font-medium text-slate-800 dark:text-[#e8eaed]"
                            title={event.name}
                          >
                            {event.name}
                          </span>
                          <span className="break-all text-[11px] text-slate-500 dark:text-[#9aa0a6]">
                            {event.domain}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400 dark:text-[#9aa0a6]">
                          {formatTime(event.time)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <div className="grid gap-5 lg:grid-cols-2">
                {/* Protect list */}
                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#3c4043] dark:bg-[#292a2d]">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#3c4043]">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#e8eaed]">
                      {t('guard.protectionsTitle', {
                        count: protections.length,
                      })}
                    </h3>
                  </div>
                  {protections.length === 0 ? (
                    <p className="px-4 py-6 text-xs leading-relaxed text-slate-400 dark:text-[#9aa0a6]">
                      {t('guard.protectionsEmpty')}
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-[#3c4043]">
                      {protections.map((protection) => {
                        const isRevealed = revealed.has(protection.id);
                        return (
                          <li key={protection.id} className="px-4 py-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate font-mono text-xs font-semibold text-slate-800 dark:text-[#e8eaed]">
                                  {protection.name}
                                </p>
                                <p className="mt-0.5 break-all text-[11px] text-slate-500 dark:text-[#9aa0a6]">
                                  {t('cookie.domainLabel')}: {protection.domain}{' '}
                                  · {t('cookie.pathLabel')}: {protection.path}
                                </p>
                                {protection.partitionKey && (
                                  <p className="mt-0.5 break-all text-[11px] text-slate-500 dark:text-[#9aa0a6]">
                                    {t('guard.partitionLabel')}:{' '}
                                    {protection.partitionKey.topLevelSite}
                                  </p>
                                )}
                                <p className="mt-0.5 text-[11px] text-slate-400 dark:text-[#9aa0a6]">
                                  {t('guard.protectedAt', {
                                    time: formatTime(protection.createdAt),
                                  })}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void unprotect(protection)}
                                aria-label={t('guard.unprotectAria', {
                                  name: protection.name,
                                })}
                                className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#9aa0a6] dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                              >
                                {t('guard.unprotect')}
                              </button>
                            </div>
                            <div className="mt-2 flex items-center gap-1">
                              <span
                                className="min-w-0 flex-1 truncate rounded bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-700 dark:bg-[#202124] dark:text-[#e8eaed]"
                                title={isRevealed ? undefined : t('guard.showValue')}
                              >
                                {isRevealed
                                  ? protection.snapshot.value
                                  : '••••••••••'}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleReveal(protection.id)}
                                aria-label={
                                  isRevealed
                                    ? t('guard.hideValue')
                                    : t('guard.showValue')
                                }
                                title={
                                  isRevealed
                                    ? t('guard.hideValue')
                                    : t('guard.showValue')
                                }
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
                              >
                                {isRevealed ? (
                                  <EyeOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                {/* Filter list */}
                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#3c4043] dark:bg-[#292a2d]">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#3c4043]">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#e8eaed]">
                      {t('guard.filtersTitle', { count: filters.length })}
                    </h3>
                    <button
                      type="button"
                      onClick={openNewFilter}
                      className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-700 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
                    >
                      <Plus className="h-3 w-3" />
                      {t('guard.filterAdd')}
                    </button>
                  </div>
                  {filters.length === 0 ? (
                    <p className="px-4 py-6 text-xs leading-relaxed text-slate-400 dark:text-[#9aa0a6]">
                      {t('guard.filtersEmpty')}
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-[#3c4043]">
                      {filters.map((filter) => (
                        <li key={filter.id} className="px-4 py-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p
                                className={`truncate text-xs font-semibold ${
                                  filter.enabled
                                    ? 'text-slate-800 dark:text-[#e8eaed]'
                                    : 'text-slate-400 dark:text-[#9aa0a6]'
                                }`}
                              >
                                {filter.name}
                              </p>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {conditionSummaries(filter, t).map(
                                  (summary) => (
                                    <span
                                      key={summary}
                                      className="max-w-full truncate rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-[#35363a] dark:text-[#9aa0a6]"
                                      title={summary}
                                    >
                                      {summary}
                                    </span>
                                  ),
                                )}
                              </div>
                              <p className="mt-1 text-[10px] text-slate-400 dark:text-[#9aa0a6]">
                                {filter.hitCount
                                  ? t('guard.filterHits', {
                                      count: filter.hitCount,
                                    })
                                  : t('guard.filterNeverHit')}
                                {filter.lastHitAt
                                  ? ` · ${t('guard.filterLastHit', {
                                      time: formatTime(filter.lastHitAt),
                                    })}`
                                  : ''}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <ToggleSwitch
                                size="sm"
                                checked={filter.enabled}
                                onChange={() => void toggleFilter(filter)}
                                ariaLabel={t('guard.filterToggleAria', {
                                  name: filter.name,
                                })}
                              />
                              <button
                                type="button"
                                onClick={() => openEditFilter(filter)}
                                aria-label={t('guard.filterEditAria', {
                                  name: filter.name,
                                })}
                                title={t('guard.filterEditAria', {
                                  name: filter.name,
                                })}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(filter)}
                                aria-label={t('guard.filterDeleteAria', {
                                  name: filter.name,
                                })}
                                title={t('guard.filterDeleteAria', {
                                  name: filter.name,
                                })}
                                className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:text-[#9aa0a6] dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11px] leading-relaxed text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                <p>{t('guard.limitationNote')}</p>
                <p>{t('guard.privacyNote')}</p>
              </div>
            </>
          )}
        </div>
      </div>

      {form && (
        <FilterDialog
          draft={form}
          error={formError}
          regexInvalid={regexInvalid}
          saving={saving}
          t={t}
          onChange={setForm}
          onClose={() => {
            if (!saving) setForm(null);
          }}
          onSave={() => void saveFilter()}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        size="md"
        title={t('guard.filterDeleteTitle')}
        description={t('guard.filterDeleteDesc', {
          name: deleteTarget?.name ?? '',
        })}
        confirmLabel={t('guard.filterDeleteConfirm')}
        cancelLabel={t('guard.filterCancel')}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteFilter()}
      />
    </div>
  );
}

function FilterDialog({
  draft,
  error,
  regexInvalid,
  saving,
  t,
  onChange,
  onClose,
  onSave,
}: {
  draft: FilterDraft;
  error: I18nKey | null;
  regexInvalid: boolean;
  saving: boolean;
  t: TranslateFn;
  onChange: (next: FilterDraft) => void;
  onClose: () => void;
  onSave: () => void;
}) {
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

  const update = <K extends keyof FilterDraft>(
    key: K,
    value: FilterDraft[K],
  ) => {
    onChange({ ...draft, [key]: value });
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
            {draft.id ? t('guard.filterEditTitle') : t('guard.filterNewTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('guard.filterCancel')}
            title={t('guard.filterCancel')}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
          <label className="block">
            <span className={labelClass}>{t('guard.filterName')}</span>
            <input
              autoFocus
              type="text"
              value={draft.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder={t('guard.filterNamePlaceholder')}
              className={inputClass}
            />
          </label>

          <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-[#3c4043] dark:bg-[#202124]">
            <span className="text-xs text-slate-700 dark:text-[#e8eaed]">
              {t('guard.filterEnabled')}
            </span>
            <ToggleSwitch
              size="sm"
              checked={draft.enabled}
              onChange={(checked) => update('enabled', checked)}
              ariaLabel={t('guard.filterEnabled')}
            />
          </div>

          <p className="text-[11px] font-medium text-slate-500 dark:text-[#9aa0a6]">
            {t('guard.filterAndHint')}
          </p>

          <div className="grid grid-cols-2 gap-2">
            <label className="block min-w-0">
              <span className={labelClass}>{t('guard.filterDomain')}</span>
              <input
                type="text"
                value={draft.domain}
                onChange={(event) => update('domain', event.target.value)}
                placeholder={t('guard.filterDomainPlaceholder')}
                className={`${inputClass} font-mono`}
              />
            </label>
            <label className="block min-w-0">
              <span className={labelClass}>{t('guard.filterNameExact')}</span>
              <input
                type="text"
                value={draft.nameExact}
                onChange={(event) => update('nameExact', event.target.value)}
                placeholder={t('guard.filterNameExactPlaceholder')}
                className={`${inputClass} font-mono`}
              />
            </label>
            <label className="block min-w-0">
              <span className={labelClass}>
                {t('guard.filterNameContains')}
              </span>
              <input
                type="text"
                value={draft.nameContains}
                onChange={(event) =>
                  update('nameContains', event.target.value)
                }
                placeholder={t('guard.filterNameContainsPlaceholder')}
                className={`${inputClass} font-mono`}
              />
            </label>
            <label className="block min-w-0">
              <span className={labelClass}>
                {t('guard.filterValueContains')}
              </span>
              <input
                type="text"
                value={draft.valueContains}
                onChange={(event) =>
                  update('valueContains', event.target.value)
                }
                placeholder={t('guard.filterValueContainsPlaceholder')}
                className={`${inputClass} font-mono`}
              />
            </label>
          </div>

          <label className="block">
            <span className={labelClass}>{t('guard.filterValueRegex')}</span>
            <input
              type="text"
              value={draft.valueRegex}
              onChange={(event) => update('valueRegex', event.target.value)}
              placeholder={t('guard.filterValueRegexPlaceholder')}
              className={`${inputClass} font-mono ${
                regexInvalid ? 'border-rose-400 dark:border-rose-500' : ''
              }`}
            />
            {regexInvalid && (
              <span className="mt-1 block text-[10px] text-rose-600 dark:text-rose-300">
                {t('guard.filterRegexInvalid')}
              </span>
            )}
          </label>

          {error && (
            <p className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] leading-relaxed text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
              {t(error)}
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
            {t('guard.filterCancel')}
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
          >
            {saving ? t('guard.filterSaving') : t('guard.filterSave')}
          </button>
        </div>
      </div>
    </div>
  );
}
