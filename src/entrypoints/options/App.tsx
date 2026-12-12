import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Plus, Shield } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  clearPendingRuleDraft,
  getPendingRuleDraft,
  subscribePendingRuleDraft,
  type OptionsEditorTab,
  type PendingRuleDraftPayload,
} from '@/core/devtools/prefill';
import { useAppTheme } from '@/hooks/useAppTheme';
import { useInterceptorConfig } from '@/hooks/useInterceptorConfig';
import { useInterceptLogs } from '@/hooks/useInterceptLogs';
import { useI18n } from '@/i18n/useI18n';
import { createEmptyRule, type InterceptRule } from '@/types/rule';
import { InterceptLogsView } from './components/InterceptLogsView';
import { CookieGuardView } from './components/CookieGuardView';
import { RuleEditor } from './components/RuleEditor';
import { RuleSidebar } from './components/RuleSidebar';
import { UnsavedChangesModal } from './components/UnsavedChangesModal';
import {
  createClearLogsConfirmState,
  clearLogsConfirmReducer,
} from './clearLogsConfirm';
import {
  createOptionsDeleteConfirmState,
  optionsDeleteConfirmReducer,
} from './deleteConfirm';
import { resolveGuardedTransition } from './draftState';

type OptionsView = 'rules' | 'logs' | 'cookies';

function resolveHashView(hash: string): OptionsView {
  if (hash === '#logs') return 'logs';
  if (hash === '#cookies') return 'cookies';
  return 'rules';
}

function clearNewRuleUrlMarkers(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  let changed = false;
  if (url.searchParams.get('action') === 'new') {
    url.searchParams.delete('action');
    changed = true;
  }
  if (url.hash === '#new') {
    url.hash = '';
    changed = true;
  }
  if (changed) {
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }
}

export default function App() {
  const {
    config,
    loading,
    setGlobalEnabled,
    setLocale,
    setTheme,
    setLoggingEnabled,
    toggleRule,
    upsertRule,
    deleteRule,
    duplicateRule,
    reorderRule,
    replaceConfig,
  } = useInterceptorConfig();

  const {
    logs,
    loading: logsLoading,
    clearLogs,
    warnErrorCount,
  } = useInterceptLogs();

  const resolvedTheme = useAppTheme(config.theme);

  const { t, locale } = useI18n(
    config.locale,
    setLocale,
    'app.workbenchTitle',
  );

  const [activeView, setActiveView] = useState<OptionsView>(() =>
    typeof window !== 'undefined' ? resolveHashView(window.location.hash) : 'rules',
  );
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [draftNewRule, setDraftNewRule] = useState<InterceptRule | null>(null);
  const [draftInitialTab, setDraftInitialTab] = useState<OptionsEditorTab>('request');
  const [isEditorDirty, setIsEditorDirty] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [deleteState, dispatchDelete] = useReducer(
    optionsDeleteConfirmReducer,
    undefined,
    createOptionsDeleteConfirmState,
  );
  const [clearLogsState, dispatchClearLogs] = useReducer(
    clearLogsConfirmReducer,
    undefined,
    createClearLogsConfirmState,
  );
  const handledUrlAction = useRef(false);

  // Protect browser tab close / refresh when unsaved edits exist
  useEffect(() => {
    if (!isEditorDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isEditorDirty]);

  const runWithDirtyGuard = useCallback(
    (action: () => void) => {
      const res = resolveGuardedTransition(isEditorDirty, action);
      if (res.needsConfirm) {
        setPendingAction(() => res.pendingAction);
        return;
      }
      action();
    },
    [isEditorDirty],
  );

  const startNewDraft = useCallback(() => {
    const defaultName = t('options.defaultRuleName', {
      index: config.rules.length + 1,
    });
    setDraftInitialTab('request');
    setDraftNewRule(createEmptyRule({ name: defaultName }));
    setActiveView('rules');
  }, [config.rules.length, t]);

  const applyPendingDraft = useCallback(
    (payload: PendingRuleDraftPayload) => {
      void clearPendingRuleDraft();
      const acceptDraft = () => {
        setDraftInitialTab(payload.initialTab);
        setDraftNewRule(payload.rule);
        setActiveView('rules');
        if (
          typeof window !== 'undefined' &&
          (window.location.hash === '#logs' ||
            window.location.hash === '#cookies')
        ) {
          window.location.hash = '';
        }
      };
      runWithDirtyGuard(acceptDraft);
    },
    [runWithDirtyGuard],
  );

  useEffect(() => {
    return subscribePendingRuleDraft((payload) => {
      applyPendingDraft(payload);
    });
  }, [applyPendingDraft]);

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash;
      if (hash === '#logs') {
        setDraftNewRule(null);
        setActiveView('logs');
      } else if (hash === '#cookies') {
        setActiveView('cookies');
      } else if (hash === '#new') {
        const defaultName = t('options.defaultRuleName', {
          index: config.rules.length + 1,
        });
        setDraftNewRule(createEmptyRule({ name: defaultName }));
        setActiveView('rules');
      } else {
        setActiveView('rules');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [config.rules.length, t]);

  useEffect(() => {
    if (loading || handledUrlAction.current) return;
    handledUrlAction.current = true;

    void getPendingRuleDraft().then((pending) => {
      if (pending) {
        void clearPendingRuleDraft();
        setDraftInitialTab(pending.initialTab);
        setDraftNewRule(pending.rule);
        setActiveView('rules');
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const action = params.get('action');
      const ruleId = params.get('ruleId');

      if (action === 'new' || window.location.hash === '#new') {
        const defaultName = t('options.defaultRuleName', {
          index: config.rules.length + 1,
        });
        setDraftInitialTab('request');
        setDraftNewRule(createEmptyRule({ name: defaultName }));
        setActiveView('rules');
        return;
      }

      if (ruleId && config.rules.some((r) => r.id === ruleId)) {
        setSelectedRuleId(ruleId);
        setActiveView('rules');
        return;
      }

      const firstRule = config.rules[0];
      if (firstRule) {
        setSelectedRuleId(firstRule.id);
      }
    });
  }, [loading, config.rules, t]);

  useEffect(() => {
    if (loading || !handledUrlAction.current) return;
    if (selectedRuleId && config.rules.some((r) => r.id === selectedRuleId)) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const paramRuleId = params.get('ruleId');
    if (
      selectedRuleId === null &&
      paramRuleId &&
      config.rules.some((r) => r.id === paramRuleId)
    ) {
      setSelectedRuleId(paramRuleId);
      return;
    }
    if (selectedRuleId !== null) {
      setSelectedRuleId(config.rules[0]?.id ?? null);
    }
  }, [loading, config.rules, selectedRuleId]);

  const selectedRule = useMemo(
    () => config.rules.find((r) => r.id === selectedRuleId) ?? null,
    [config.rules, selectedRuleId],
  );

  const applyViewChange = (view: OptionsView) => {
    if (view === 'logs') {
      setDraftNewRule(null);
    }
    setActiveView(view);
    if (typeof window !== 'undefined') {
      window.location.hash =
        view === 'logs' ? '#logs' : view === 'cookies' ? '#cookies' : '';
    }
  };

  const handleChangeView = (view: OptionsView) => {
    if (view === activeView) return;
    // The cookie guard saves immediately and does not own a draft, so opening
    // it never raises the unsaved-rule prompt. The rule editor stays mounted
    // (hidden) to preserve any in-progress edits.
    if (view === 'cookies') {
      applyViewChange(view);
      return;
    }
    runWithDirtyGuard(() => applyViewChange(view));
  };

  const handleSaveRule = async (updated: InterceptRule) => {
    const isSavingNew = draftNewRule !== null && updated.id === draftNewRule.id;
    await upsertRule(updated);
    setIsEditorDirty(false);
    if (isSavingNew) {
      setDraftNewRule(null);
      setSelectedRuleId(updated.id);
      clearNewRuleUrlMarkers();
    }
  };

  const handleDiscardDraft = () => {
    runWithDirtyGuard(() => {
      setDraftNewRule(null);
      clearNewRuleUrlMarkers();
    });
  };

  const handleDuplicateRule = (id: string) => {
    runWithDirtyGuard(() => {
      setDraftNewRule(null);
      void duplicateRule(id).then((created) => {
        if (created) {
          setSelectedRuleId(created.id);
          applyViewChange('rules');
        }
      });
    });
  };

  const performDeleteRule = async (id: string) => {
    const wasEditingSelectedRule = draftNewRule === null && selectedRuleId === id;
    await deleteRule(id);
    if (selectedRuleId === id) {
      setSelectedRuleId(null);
    }
    // Deleting the rule currently open in the editor must not leave a stale
    // dirty draft that would keep triggering the unsaved-changes guard.
    if (wasEditingSelectedRule) {
      setIsEditorDirty(false);
    }
  };

  const requestDeleteRule = (id: string) => {
    dispatchDelete({ type: 'request', item: id });
  };

  const confirmDeleteRule = () => {
    const id = deleteState.pending;
    dispatchDelete({ type: 'confirm' });
    if (id !== null) {
      void performDeleteRule(id);
    }
  };

  const requestClearLogs = () => {
    dispatchClearLogs({ type: 'request', item: logs.length });
  };

  const confirmClearLogs = () => {
    dispatchClearLogs({ type: 'confirm' });
    void clearLogs();
  };

  const handleJumpToRule = (ruleId: string) => {
    setDraftNewRule(null);
    if (config.rules.some((r) => r.id === ruleId)) {
      setSelectedRuleId(ruleId);
    }
    applyViewChange('rules');
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-100 text-sm text-slate-500 dark:bg-[#202124] dark:text-[#9aa0a6]">
        {t('app.workbenchLoading')}
      </div>
    );
  }

  const activeEditorRule = draftNewRule ?? selectedRule;

  const pendingDeleteRule =
    deleteState.pending === null
      ? null
      : (config.rules.find((rule) => rule.id === deleteState.pending) ?? null);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-100 dark:bg-[#202124]">
      <RuleSidebar
        config={config}
        selectedRuleId={selectedRuleId}
        draftNewRule={draftNewRule}
        isEditorDirty={isEditorDirty}
        activeView={activeView}
        warnErrorCount={warnErrorCount}
        locale={locale}
        theme={config.theme ?? 'auto'}
        resolvedTheme={resolvedTheme}
        onChangeLocale={(next) => void setLocale(next)}
        onChangeTheme={(next) => void setTheme(next)}
        onChangeView={handleChangeView}
        t={t}
        onSelectRule={(id) => {
          if (!draftNewRule && id === selectedRuleId && activeView === 'rules') {
            return;
          }
          runWithDirtyGuard(() => {
            setDraftNewRule(null);
            clearNewRuleUrlMarkers();
            setSelectedRuleId(id);
            applyViewChange('rules');
          });
        }}
        onCreateRule={() => runWithDirtyGuard(startNewDraft)}
        onToggleGlobal={(val) => void setGlobalEnabled(val)}
        onToggleRule={(id, val) => void toggleRule(id, val)}
        onReorderRule={(sourceId, targetId, position) =>
          void reorderRule(sourceId, targetId, position)
        }
        onDuplicateRule={handleDuplicateRule}
        onRequestDeleteRule={requestDeleteRule}
        onImportConfig={(next) => {
          runWithDirtyGuard(() => {
            setDraftNewRule(null);
            void replaceConfig(next);
            setSelectedRuleId(next.rules[0]?.id ?? null);
          });
        }}
      />

      {activeView === 'logs' ? (
        <InterceptLogsView
          logs={logs}
          loading={logsLoading}
          loggingEnabled={config.loggingEnabled !== false}
          onToggleLogging={(val) => void setLoggingEnabled(val)}
          onRequestClearLogs={requestClearLogs}
          onJumpToRule={handleJumpToRule}
          t={t}
        />
      ) : (
        <div className={activeView === 'cookies' ? 'hidden' : 'contents'}>
          {activeEditorRule ? (
            <RuleEditor
              rule={activeEditorRule}
              isNewDraft={draftNewRule !== null}
              initialTab={draftNewRule ? draftInitialTab : 'request'}
              resolvedTheme={resolvedTheme}
              onSave={handleSaveRule}
              onDiscard={handleDiscardDraft}
              onDirtyChange={setIsEditorDirty}
              onGuardAction={runWithDirtyGuard}
              t={t}
            />
          ) : (
            <main className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600 dark:bg-[#1a73e8]/15 dark:text-[#8ab4f8]">
                <Shield className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-[#e8eaed]">
                {t('options.noRuleTitle')}
              </h2>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-[#9aa0a6]">
                {t('options.noRuleDesc')}
              </p>
              <button
                type="button"
                onClick={() => runWithDirtyGuard(startNewDraft)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 dark:bg-[#1a73e8] dark:hover:bg-[#1967d2]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('options.createFirstRule')}</span>
              </button>
            </main>
          )}
        </div>
      )}

      {activeView === 'cookies' && <CookieGuardView t={t} />}

      <UnsavedChangesModal
        open={pendingAction !== null}
        isNewDraft={draftNewRule !== null}
        onKeepEditing={() => setPendingAction(null)}
        onDiscardChanges={() => {
          const act = pendingAction;
          setPendingAction(null);
          setIsEditorDirty(false);
          act?.();
        }}
        t={t}
      />

      <ConfirmDialog
        open={deleteState.pending !== null}
        size="md"
        title={t('popup.deleteConfirmTitle')}
        description={t('popup.deleteConfirmDesc', {
          name: pendingDeleteRule?.name ?? '',
        })}
        confirmLabel={t('popup.deleteConfirm')}
        cancelLabel={t('popup.deleteCancel')}
        onCancel={() => dispatchDelete({ type: 'cancel' })}
        onConfirm={confirmDeleteRule}
      />

      <ConfirmDialog
        open={clearLogsState.pending !== null}
        size="md"
        title={t('logs.clearConfirmTitle')}
        description={t('logs.clearConfirmDesc', {
          count: clearLogsState.pending ?? 0,
        })}
        confirmLabel={t('logs.clearConfirm')}
        cancelLabel={t('logs.clearCancel')}
        onCancel={() => dispatchClearLogs({ type: 'cancel' })}
        onConfirm={confirmClearLogs}
      />
    </div>
  );
}
