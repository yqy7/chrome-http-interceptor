import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  FlaskConical,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { testRuleMatch, validateMatchCondition } from '@/core/matcher';
import {
  previewRedirectUrl,
  validateRedirectModification,
} from '@/core/redirect';
import type { I18nKey } from '@/i18n';
import {
  ALL_HTTP_METHODS,
  ALL_RESOURCE_TYPES,
  type HttpMethod,
  type InterceptResourceType,
  type InterceptRule,
  type UrlMatchType,
} from '@/types/rule';
import { hasUnsavedChanges, isRuleDirty } from '../draftState';
import { BodyModifyEditor } from './BodyModifyEditor';
import { HeaderTable, QueryParamTable } from './KeyValueTable';
import { RedirectEditor } from './RedirectEditor';
import type { ResolvedTheme } from '@/core/theme';
import { ScriptEditor } from './ScriptEditor';

type TranslateFn = (key: I18nKey, params?: Record<string, string | number>) => string;

interface RuleEditorProps {
  rule: InterceptRule;
  isNewDraft?: boolean;
  initialTab?: 'request' | 'response';
  resolvedTheme?: ResolvedTheme;
  onSave: (updated: InterceptRule) => Promise<void>;
  onDiscard?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onGuardAction?: (action: () => void) => void;
  t: TranslateFn;
}

export function RuleEditor({
  rule,
  isNewDraft = false,
  initialTab = 'request',
  resolvedTheme = 'light',
  onSave,
  onDiscard,
  onDirtyChange,
  onGuardAction,
  t,
}: RuleEditorProps) {
  const [draft, setDraft] = useState<InterceptRule>(() => structuredClone(rule));
  const [activeTab, setActiveTab] = useState<'request' | 'response'>(initialTab);
  const [testUrl, setTestUrl] = useState('https://api.example.com/v1/users');
  const [testMethod, setTestMethod] = useState<HttpMethod>('GET');
  const [testResourceType, setTestResourceType] =
    useState<InterceptResourceType>('xmlhttprequest');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  // Reordering rules replaces rule objects during storage normalization without
  // changing their content. Comparing serialized content keeps the editor draft
  // (and its dirty state) intact across drag-to-reorder operations.
  const ruleSignature = useMemo(() => JSON.stringify(rule), [rule]);

  useEffect(() => {
    setDraft(structuredClone(rule));
    setActiveTab(initialTab);
    setValidationError(null);
    setSaveMessage(null);
  }, [ruleSignature, initialTab]);

  const isDirty = useMemo(() => isRuleDirty(rule, draft), [draft, rule]);
  const hasUnsaved = useMemo(
    () => hasUnsavedChanges(isNewDraft, rule, draft),
    [isNewDraft, rule, draft],
  );

  useEffect(() => {
    onDirtyChange?.(hasUnsaved);
  }, [hasUnsaved, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const matchValidation = useMemo(
    () => validateMatchCondition(draft.match),
    [draft.match],
  );

  const matchTestResult = useMemo(
    () => testRuleMatch(testUrl, testMethod, draft.match, testResourceType),
    [testUrl, testMethod, draft.match, testResourceType],
  );

  const redirectPreview = useMemo(() => {
    if (!matchTestResult.matched) {
      return { targetUrl: null, wouldLoop: false };
    }
    return previewRedirectUrl(testUrl.trim(), draft);
  }, [matchTestResult.matched, testUrl, draft]);

  const excludesXhrWithHookRules = useMemo(() => {
    const rts = draft.match.resourceTypes ?? [];
    if (rts.length === 0 || rts.includes('xmlhttprequest')) {
      return false;
    }
    const hasReqBody =
      draft.requestModify?.body !== undefined &&
      draft.requestModify.body.mode !== 'none';
    const resp = draft.responseModify;
    const hasRespHook =
      Boolean(resp?.shortCircuitMock) ||
      resp?.statusCode !== undefined ||
      resp?.statusText !== undefined ||
      (resp?.delayMs ?? 0) > 0 ||
      (resp?.body !== undefined && resp.body.mode !== 'none');
    return hasReqBody || hasRespHook;
  }, [draft.match.resourceTypes, draft.requestModify?.body, draft.responseModify]);

  const toggleMethod = (method: HttpMethod) => {
    const current = draft.match.methods ?? [];
    const next = current.includes(method)
      ? current.filter((m) => m !== method)
      : [...current, method];
    setDraft({
      ...draft,
      match: { ...draft.match, methods: next },
    });
  };

  const toggleResourceType = (rt: InterceptResourceType) => {
    const current = draft.match.resourceTypes ?? [];
    const next = current.includes(rt)
      ? current.filter((item) => item !== rt)
      : [...current, rt];
    setDraft({
      ...draft,
      match: { ...draft.match, resourceTypes: next },
    });
  };

  const handleSave = async () => {
    if (!draft.name.trim()) {
      setValidationError(t('editor.errEmptyName'));
      return;
    }
    if (!matchValidation.valid) {
      setValidationError(matchValidation.error ?? t('editor.errInvalidMatch'));
      return;
    }
    const redirectErrKey = validateRedirectModification(
      draft.requestModify?.redirect,
      draft.match.matchType,
    ) as I18nKey | null;
    if (redirectErrKey) {
      setValidationError(t(redirectErrKey));
      return;
    }

    const reqScript = draft.requestModify?.script;
    if (reqScript?.enabled) {
      if (!reqScript.code.trim()) {
        setValidationError(t('script.errEmptyCode'));
        return;
      }
      const tm = reqScript.timeoutMs ?? 3000;
      if (tm < 100 || tm > 15000) {
        setValidationError(t('script.errInvalidTimeout'));
        return;
      }
      const pr = reqScript.priority ?? 0;
      if (!Number.isInteger(pr) || pr < -9999 || pr > 9999) {
        setValidationError(t('script.errInvalidPriority'));
        return;
      }
    }

    const respScript = draft.responseModify?.script;
    if (respScript?.enabled) {
      if (!respScript.code.trim()) {
        setValidationError(t('script.errEmptyCode'));
        return;
      }
      const tm = respScript.timeoutMs ?? 3000;
      if (tm < 100 || tm > 15000) {
        setValidationError(t('script.errInvalidTimeout'));
        return;
      }
      const pr = respScript.priority ?? 0;
      if (!Number.isInteger(pr) || pr < -9999 || pr > 9999) {
        setValidationError(t('script.errInvalidPriority'));
        return;
      }
    }

    setValidationError(null);
    setSaving(true);
    try {
      await onSave(draft);
      setSaveMessage(t('editor.savedMsg'));
      setTimeout(() => setSaveMessage(null), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    const doReset = () => {
      setDraft(structuredClone(rule));
      setValidationError(null);
    };
    if (onGuardAction) {
      onGuardAction(doReset);
    } else {
      doReset();
    }
  };

  return (
    <div className="flex h-screen flex-1 flex-col overflow-hidden bg-slate-100 dark:bg-[#202124]">
      {/* Top Bar */}
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3.5 dark:border-[#3c4043] dark:bg-[#292a2d]">
        <div className="flex items-center gap-3">
          <ToggleSwitch
            checked={draft.enabled}
            onChange={(val) => setDraft({ ...draft, enabled: val })}
            ariaLabel={t('editor.toggleRuleAria')}
          />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#e8eaed]">
                {draft.name || t('editor.untitled')}
              </h2>
              {isNewDraft ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  {t('editor.draftBadge')}
                </span>
              ) : isDirty ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  {t('editor.unsaved')}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-slate-500 dark:text-[#9aa0a6]">
              {draft.match.matchType.toUpperCase()} · {draft.match.pattern}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {saveMessage && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {saveMessage}
            </span>
          )}
          {isNewDraft && onDiscard ? (
            <button
              type="button"
              disabled={saving}
              onClick={onDiscard}
              title={t('editor.discardTitle')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
            >
              <X className="h-3.5 w-3.5" />
              <span>{t('editor.discard')}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!isDirty || saving}
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('editor.reset')}</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium text-white transition-all disabled:opacity-50 ${
              hasUnsaved
                ? 'bg-indigo-600 shadow-sm ring-2 ring-amber-400 hover:bg-indigo-700 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]'
                : 'bg-indigo-600 hover:bg-indigo-700 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]'
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? t('editor.saving') : t('editor.save')}</span>
          </button>
        </div>
      </header>

      {hasUnsaved && (
        <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            <span>
              {isNewDraft
                ? t('editor.draftUnsavedBanner')
                : t('editor.unsavedBanner')}
            </span>
          </div>
        </div>
      )}

      {/* Scrollable Editor Content */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-4xl space-y-5">
          {validationError && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Basic & Match Condition */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-[#3c4043] dark:bg-[#292a2d]">
            <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9aa0a6]">
              {t('editor.sectionGeneral')}
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
                  {t('editor.ruleName')}
                </label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={t('editor.ruleNamePlaceholder')}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
                  {t('editor.description')}
                </label>
                <input
                  type="text"
                  value={draft.description ?? ''}
                  onChange={(e) =>
                    setDraft({ ...draft, description: e.target.value })
                  }
                  placeholder={t('editor.descriptionPlaceholder')}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
                  {t('editor.matchType')}
                </label>
                <select
                  value={draft.match.matchType}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      match: {
                        ...draft.match,
                        matchType: e.target.value as UrlMatchType,
                      },
                    })
                  }
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8] dark:focus:bg-[#202124]"
                >
                  <option value="wildcard">{t('editor.matchWildcard')}</option>
                  <option value="contains">{t('editor.matchContains')}</option>
                  <option value="exact">{t('editor.matchExact')}</option>
                  <option value="regex">{t('editor.matchRegex')}</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
                  {t('editor.urlPattern')}
                </label>
                <input
                  type="text"
                  value={draft.match.pattern}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      match: { ...draft.match, pattern: e.target.value },
                    })
                  }
                  placeholder={t('editor.urlPatternPlaceholder')}
                  className={`w-full rounded-md border px-3 py-1.5 font-mono text-xs text-slate-900 focus:outline-none dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] ${
                    matchValidation.valid
                      ? 'border-slate-200 focus:border-indigo-500 dark:border-[#3c4043] dark:focus:border-[#8ab4f8]'
                      : 'border-rose-400 bg-rose-50/40 dark:border-rose-500 dark:bg-rose-500/10'
                  }`}
                />
                {!matchValidation.valid && (
                  <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                    {matchValidation.error}
                  </p>
                )}
              </div>
            </div>

            {/* HTTP Methods */}
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
                {t('editor.httpMethods')}{' '}
                <span className="font-normal text-slate-400 dark:text-[#9aa0a6]">
                  {t('editor.httpMethodsHint')}
                </span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_HTTP_METHODS.map((method) => {
                  const selected = draft.match.methods?.includes(method) ?? false;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => toggleMethod(method)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        selected
                          ? 'border-indigo-600 bg-indigo-600 text-white dark:border-[#1a73e8] dark:bg-[#1a73e8]'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]'
                      }`}
                    >
                      {method}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Resource Types */}
            <div className="mt-4">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
                  {t('editor.resourceTypes')}{' '}
                  <span className="font-normal text-slate-400 dark:text-[#9aa0a6]">
                    {t('editor.resourceTypesHint')}
                  </span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        match: { ...draft.match, resourceTypes: [] },
                      })
                    }
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                  >
                    {t('editor.resourceTypesAllClear')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        match: {
                          ...draft.match,
                          resourceTypes: ['xmlhttprequest'],
                        },
                      })
                    }
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
                  >
                    {t('editor.resourceTypesXhrOnly')}
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_RESOURCE_TYPES.map((rt) => {
                  const selected =
                    draft.match.resourceTypes?.includes(rt) ?? false;
                  return (
                    <button
                      key={rt}
                      type="button"
                      onClick={() => toggleResourceType(rt)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        selected
                          ? 'border-indigo-600 bg-indigo-600 text-white dark:border-[#1a73e8] dark:bg-[#1a73e8]'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#9aa0a6] dark:hover:bg-[#35363a] dark:hover:text-[#e8eaed]'
                      }`}
                    >
                      {t(`editor.rt.${rt}`)}
                    </button>
                  );
                })}
              </div>
              {excludesXhrWithHookRules && (
                <div className="mt-2 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{t('editor.resourceTypesXhrWarning')}</span>
                </div>
              )}
            </div>

            {/* Instant URL Match Tester */}
            <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-[#3c4043] dark:bg-[#202124]">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
                  <FlaskConical className="h-3.5 w-3.5 text-indigo-600 dark:text-[#8ab4f8]" />
                  <span>{t('editor.testerTitle')}</span>
                </span>
                {matchTestResult.error ? (
                  <span className="cursor-text text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {t('editor.testerInvalid')}
                  </span>
                ) : matchTestResult.matched ? (
                  <span className="inline-flex cursor-text items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    {t('editor.testerMatched')}
                  </span>
                ) : (
                  <span className="cursor-text rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-[#35363a] dark:text-[#9aa0a6]">
                    {t('editor.testerNotMatched')}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={testMethod}
                  onChange={(e) => setTestMethod(e.target.value as HttpMethod)}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 dark:border-[#3c4043] dark:bg-[#292a2d] dark:text-[#e8eaed]"
                >
                  {ALL_HTTP_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  value={testResourceType}
                  onChange={(e) =>
                    setTestResourceType(e.target.value as InterceptResourceType)
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 dark:border-[#3c4043] dark:bg-[#292a2d] dark:text-[#e8eaed]"
                >
                  {ALL_RESOURCE_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {t(`editor.rt.${rt}`)}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={testUrl}
                  onChange={(e) => setTestUrl(e.target.value)}
                  placeholder={t('editor.testerPlaceholder')}
                  className="min-w-[200px] flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#292a2d] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
                />
              </div>

              {redirectPreview.targetUrl && (
                <div className="mt-2.5 space-y-1.5 border-t border-slate-200 pt-2 dark:border-[#3c4043]">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-medium text-slate-600 dark:text-[#9aa0a6]">
                      {t('redirect.previewLabel')}
                    </span>
                    <span className="cursor-text break-all font-mono text-purple-700 dark:text-purple-300">
                      {redirectPreview.targetUrl}
                    </span>
                  </div>
                  {redirectPreview.wouldLoop && (
                    <div className="flex items-center gap-1.5 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('redirect.loopWarning')}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Modification Tabs */}
          <div>
            <div className="mb-4 flex border-b border-slate-200 dark:border-[#3c4043]">
              <button
                type="button"
                onClick={() => setActiveTab('request')}
                className={`border-b-2 px-4 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'request'
                    ? 'border-indigo-600 text-indigo-600 dark:border-[#8ab4f8] dark:text-[#8ab4f8]'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
                }`}
              >
                {t('editor.tabRequest')}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('response')}
                className={`border-b-2 px-4 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'response'
                    ? 'border-indigo-600 text-indigo-600 dark:border-[#8ab4f8] dark:text-[#8ab4f8]'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed]'
                }`}
              >
                {t('editor.tabResponse')}
              </button>
            </div>

            {activeTab === 'request' ? (
              <div className="space-y-4">
                {/* Block Request (DNR Block) */}
                <div
                  className={`rounded-lg border p-4 transition-colors ${
                    draft.requestModify?.blockRequest
                      ? 'border-rose-300 bg-rose-50/70 dark:border-rose-500/40 dark:bg-rose-500/15'
                      : 'border-slate-200 bg-white dark:border-[#3c4043] dark:bg-[#292a2d]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Ban
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          draft.requestModify?.blockRequest
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-400 dark:text-[#9aa0a6]'
                        }`}
                      />
                      <div>
                        <h3 className="text-xs font-semibold text-slate-800 dark:text-[#e8eaed]">
                          {t('editor.blockRequestTitle')}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#9aa0a6]">
                          {t('editor.blockRequestDesc')}
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(draft.requestModify?.blockRequest)}
                      onChange={(blockRequest) =>
                        setDraft({
                          ...draft,
                          requestModify: { ...draft.requestModify, blockRequest },
                        })
                      }
                      ariaLabel={t('editor.blockRequestTitle')}
                    />
                  </div>
                </div>

                <RedirectEditor
                  value={draft.requestModify?.redirect ?? { mode: 'none' }}
                  matchType={draft.match.matchType}
                  hasQueryParams={
                    (draft.requestModify?.queryParams?.filter((q) => q.key.trim())
                      .length ?? 0) > 0
                  }
                  hasShortCircuitMock={Boolean(
                    draft.responseModify?.shortCircuitMock,
                  )}
                  t={t}
                  onChange={(redirect) =>
                    setDraft({
                      ...draft,
                      requestModify: { ...draft.requestModify, redirect },
                    })
                  }
                />
                <HeaderTable
                  title={t('editor.reqHeadersTitle')}
                  items={draft.requestModify?.headers ?? []}
                  t={t}
                  onChange={(headers) =>
                    setDraft({
                      ...draft,
                      requestModify: { ...draft.requestModify, headers },
                    })
                  }
                />
                <QueryParamTable
                  items={draft.requestModify?.queryParams ?? []}
                  t={t}
                  onChange={(queryParams) =>
                    setDraft({
                      ...draft,
                      requestModify: { ...draft.requestModify, queryParams },
                    })
                  }
                />
                <BodyModifyEditor
                  title={t('editor.reqBodyTitle')}
                  value={draft.requestModify?.body ?? { mode: 'none' }}
                  theme={resolvedTheme}
                  t={t}
                  onChange={(body) =>
                    setDraft({
                      ...draft,
                      requestModify: { ...draft.requestModify, body },
                    })
                  }
                />
                <ScriptEditor
                  phase="request"
                  theme={resolvedTheme}
                  value={
                    draft.requestModify?.script ?? {
                      enabled: false,
                      code: '',
                      timeoutMs: 3000,
                    }
                  }
                  t={t}
                  onChange={(script) =>
                    setDraft({
                      ...draft,
                      requestModify: { ...draft.requestModify, script },
                    })
                  }
                />
              </div>
            ) : (
              <div className="space-y-4">
                {/* Mock & Status Settings */}
                <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#3c4043] dark:bg-[#292a2d]">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-[#3c4043]">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-800 dark:text-[#e8eaed]">
                        {t('editor.shortCircuitTitle')}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-[#9aa0a6]">
                        {t('editor.shortCircuitDesc')}
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(draft.responseModify?.shortCircuitMock)}
                      onChange={(shortCircuitMock) =>
                        setDraft({
                          ...draft,
                          responseModify: {
                            ...draft.responseModify,
                            shortCircuitMock,
                          },
                        })
                      }
                      ariaLabel={t('editor.shortCircuitAria')}
                    />
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
                        {t('editor.statusCode')}
                      </label>
                      <input
                        type="number"
                        min={100}
                        max={599}
                        value={draft.responseModify?.statusCode ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setDraft({
                            ...draft,
                            responseModify: {
                              ...draft.responseModify,
                              statusCode: raw === '' ? undefined : Number(raw),
                            },
                          });
                        }}
                        placeholder={t('editor.statusCodePlaceholder')}
                        className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
                        {t('editor.statusText')}
                      </label>
                      <input
                        type="text"
                        value={draft.responseModify?.statusText ?? ''}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            responseModify: {
                              ...draft.responseModify,
                              statusText: e.target.value || undefined,
                            },
                          })
                        }
                        placeholder={t('editor.statusTextPlaceholder')}
                        className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:placeholder:text-[#9aa0a6] dark:focus:border-[#8ab4f8]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-[#e8eaed]">
                        {t('editor.delayMs')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={draft.responseModify?.delayMs ?? 0}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            responseModify: {
                              ...draft.responseModify,
                              delayMs: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8]"
                      />
                    </div>
                  </div>
                </div>

                <HeaderTable
                  title={t('editor.respHeadersTitle')}
                  items={draft.responseModify?.headers ?? []}
                  t={t}
                  onChange={(headers) =>
                    setDraft({
                      ...draft,
                      responseModify: { ...draft.responseModify, headers },
                    })
                  }
                />

                <BodyModifyEditor
                  title={t('editor.respBodyTitle')}
                  value={draft.responseModify?.body ?? { mode: 'none' }}
                  theme={resolvedTheme}
                  t={t}
                  onChange={(body) =>
                    setDraft({
                      ...draft,
                      responseModify: { ...draft.responseModify, body },
                    })
                  }
                />
                <ScriptEditor
                  phase="response"
                  theme={resolvedTheme}
                  value={
                    draft.responseModify?.script ?? {
                      enabled: false,
                      code: '',
                      timeoutMs: 3000,
                    }
                  }
                  t={t}
                  onChange={(script) =>
                    setDraft({
                      ...draft,
                      responseModify: { ...draft.responseModify, script },
                    })
                  }
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
