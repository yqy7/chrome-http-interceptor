import { useState } from 'react';
import { Code2, Play, Terminal } from 'lucide-react';
import { CodeEditor } from '@/components/CodeEditor';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { RUNTIME_MSG_EXEC_SCRIPT } from '@/core/hook/protocol';
import type { ResolvedTheme } from '@/core/theme';
import type {
  ScriptExecutionRequest,
  ScriptExecutionResult,
  ScriptPhase,
} from '@/core/script/executor';
import type { I18nKey } from '@/i18n';
import type { ScriptModification, ScriptRunStage } from '@/types/rule';

type TranslateFn = (key: I18nKey, params?: Record<string, string | number>) => string;

interface ScriptEditorProps {
  phase: ScriptPhase;
  value: ScriptModification;
  onChange: (next: ScriptModification) => void;
  t: TranslateFn;
  theme?: ResolvedTheme;
}

const DEFAULT_SAMPLE_REQ = JSON.stringify(
  {
    url: 'https://api.example.com/v1/users?page=1',
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    query: { page: '1' },
    body: '{"name":"alice","role":"guest"}',
    bodyJson: { name: 'alice', role: 'guest' },
  },
  null,
  2,
);

const DEFAULT_SAMPLE_RES = JSON.stringify(
  {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    body: '{"ok":true,"data":{"role":"guest"}}',
    bodyJson: { ok: true, data: { role: 'guest' } },
  },
  null,
  2,
);

export function ScriptEditor({
  phase,
  value,
  onChange,
  t,
  theme = 'light',
}: ScriptEditorProps) {
  const [sampleReqText, setSampleReqText] = useState(DEFAULT_SAMPLE_REQ);
  const [sampleResText, setSampleResText] = useState(DEFAULT_SAMPLE_RES);
  const [running, setRunning] = useState(false);
  const [testResult, setTestResult] = useState<ScriptExecutionResult | null>(null);
  const [showTester, setShowTester] = useState(false);

  const timeoutMs = value.timeoutMs ?? 3000;
  const priority = value.priority ?? 0;
  const runStage: ScriptRunStage = value.runStage ?? 'after-declarative';
  const timeoutInvalid = timeoutMs < 100 || timeoutMs > 15000;
  const priorityInvalid =
    !Number.isInteger(priority) || priority < -9999 || priority > 9999;
  const emptyCodeInvalid = value.enabled && !value.code.trim();

  const applyTemplate = (code: string) => {
    onChange({
      ...value,
      enabled: true,
      code,
    });
  };

  const handleRunTest = async () => {
    setRunning(true);
    setTestResult(null);
    try {
      const parsedReq = JSON.parse(sampleReqText);
      const parsedRes =
        phase === 'response' ? JSON.parse(sampleResText) : undefined;
      const payload: ScriptExecutionRequest = {
        phase,
        code: value.code,
        timeoutMs,
        req: parsedReq,
        res: parsedRes,
      };
      const result = (await chrome.runtime.sendMessage({
        type: RUNTIME_MSG_EXEC_SCRIPT,
        payload,
      })) as ScriptExecutionResult;
      setTestResult(result);
    } catch (err) {
      setTestResult({
        ok: false,
        logs: [],
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#3c4043] dark:bg-[#292a2d]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4 text-fuchsia-600 dark:text-fuchsia-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-[#e8eaed]">
            {phase === 'request' ? t('script.reqTitle') : t('script.respTitle')}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5" title={t('script.priorityHint')}>
            <span className="text-[11px] text-slate-500 dark:text-[#9aa0a6]">
              {t('script.priorityLabel')}
            </span>
            <input
              type="number"
              min={-9999}
              max={9999}
              step={1}
              value={priority}
              onChange={(e) => {
                const raw = e.target.value;
                onChange({
                  ...value,
                  priority: raw === '' ? 0 : Number(raw),
                });
              }}
              className="w-20 rounded border border-slate-200 px-2 py-0.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-500 dark:text-[#9aa0a6]">
              {t('script.stageLabel')}
            </span>
            <select
              value={runStage}
              onChange={(e) =>
                onChange({
                  ...value,
                  runStage: e.target.value as ScriptRunStage,
                })
              }
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8] dark:focus:bg-[#202124]"
            >
              <option value="after-declarative">{t('script.stageAfter')}</option>
              <option value="before-declarative">{t('script.stageBefore')}</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-500 dark:text-[#9aa0a6]">
              {t('script.timeoutLabel')}
            </span>
            <input
              type="number"
              min={100}
              max={15000}
              step={100}
              value={timeoutMs}
              onChange={(e) =>
                onChange({
                  ...value,
                  timeoutMs: Number(e.target.value) || 3000,
                })
              }
              className="w-20 rounded border border-slate-200 px-2 py-0.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:focus:border-[#8ab4f8]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-[#9aa0a6]">
              {t('script.enableLabel')}
            </span>
            <ToggleSwitch
              size="sm"
              checked={value.enabled}
              onChange={(enabled) => onChange({ ...value, enabled })}
              ariaLabel={t('script.enableLabel')}
            />
          </div>
        </div>
      </div>

      <p className="mb-2.5 text-[11px] text-slate-500 dark:text-[#9aa0a6]">
        {phase === 'request' ? t('script.reqHint') : t('script.respHint')}
      </p>

      {/* Templates */}
      <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-slate-500 dark:text-[#9aa0a6]">
          {t('script.templatesLabel')}
        </span>
        {phase === 'request' ? (
          <>
            <button
              type="button"
              onClick={() =>
                applyTemplate(
                  `req.headers['x-timestamp'] = String(Date.now());\nconsole.log('Added timestamp header');\nreturn req;`,
                )
              }
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
            >
              {t('script.tplSignHeader')}
            </button>
            <button
              type="button"
              onClick={() =>
                applyTemplate(
                  `if (req.bodyJson && typeof req.bodyJson === 'object') {\n  req.bodyJson.injected = true;\n}\nreturn req;`,
                )
              }
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
            >
              {t('script.tplModifyReqJson')}
            </button>
            <button
              type="button"
              onClick={() =>
                applyTemplate(
                  `if (req.query.mock === '1') {\n  return {\n    mock: {\n      status: 200,\n      headers: { 'content-type': 'application/json' },\n      bodyJson: { mocked: true, from: 'onRequest' }\n    }\n  };\n}\nreturn req;`,
                )
              }
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
            >
              {t('script.tplCondMock')}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() =>
                applyTemplate(
                  `if (res.bodyJson && typeof res.bodyJson === 'object') {\n  res.bodyJson.patchedByScript = true;\n}\nconsole.log('Patched response JSON');\nreturn res;`,
                )
              }
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
            >
              {t('script.tplPatchRespJson')}
            </button>
            <button
              type="button"
              onClick={() =>
                applyTemplate(
                  `if (res.status >= 500) {\n  res.status = 200;\n  res.statusText = 'OK';\n  res.bodyJson = { fallback: true };\n}\nreturn res;`,
                )
              }
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 dark:border-[#3c4043] dark:bg-[#202124] dark:text-[#e8eaed] dark:hover:bg-[#35363a]"
            >
              {t('script.tplCondStatus')}
            </button>
          </>
        )}
      </div>

      <CodeEditor
        value={value.code}
        onChange={(code) => onChange({ ...value, code })}
        language="javascript"
        theme={theme}
        minHeight="180px"
        maxHeight="360px"
        placeholder={
          phase === 'request'
            ? t('script.codePlaceholderReq')
            : t('script.codePlaceholderResp')
        }
      />

      {emptyCodeInvalid && (
        <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">{t('script.errEmptyCode')}</p>
      )}
      {timeoutInvalid && (
        <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
          {t('script.errInvalidTimeout')}
        </p>
      )}
      {priorityInvalid && (
        <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
          {t('script.errInvalidPriority')}
        </p>
      )}

      {/* Dry-run Tester */}
      <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-[#3c4043] dark:bg-[#202124]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowTester((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-indigo-600 dark:text-[#e8eaed] dark:hover:text-[#8ab4f8]"
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>{t('script.testRunnerTitle')}</span>
          </button>

          <button
            type="button"
            disabled={running || !value.code.trim()}
            onClick={() => {
              setShowTester(true);
              void handleRunTest();
            }}
            className="inline-flex items-center gap-1 rounded-md bg-fuchsia-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-fuchsia-700 disabled:opacity-40"
          >
            <Play className="h-3 w-3" />
            <span>{running ? t('script.testRunning') : t('script.testRunBtn')}</span>
          </button>
        </div>

        {showTester && (
          <div className="mt-3 space-y-2.5">
            <div
              className={`grid grid-cols-1 gap-2.5 ${
                phase === 'response' ? 'sm:grid-cols-2' : ''
              }`}
            >
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-[#9aa0a6]">
                  {t('script.testSampleReq')}
                </label>
                <CodeEditor
                  value={sampleReqText}
                  onChange={setSampleReqText}
                  language="json"
                  theme={theme}
                  minHeight="120px"
                  maxHeight="220px"
                />
              </div>

              {phase === 'response' && (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-[#9aa0a6]">
                    {t('script.testSampleRes')}
                  </label>
                  <CodeEditor
                    value={sampleResText}
                    onChange={setSampleResText}
                    language="json"
                    theme={theme}
                    minHeight="120px"
                    maxHeight="220px"
                  />
                </div>
              )}
            </div>

            {testResult && (
              <div className="space-y-2 rounded border border-slate-200 bg-white p-2.5 dark:border-[#3c4043] dark:bg-[#292a2d]">
                {testResult.logs.length > 0 && (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-[#9aa0a6]">
                      {t('script.testConsole')}
                    </p>
                    <div className="max-h-28 space-y-1 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-800 dark:border-[#3c4043] dark:bg-[#1a1b1e] dark:text-[#e8eaed]">
                      {testResult.logs.map((l, idx) => {
                        const badgeClass =
                          l.level === 'error'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                            : l.level === 'warn'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                              : 'bg-slate-200/80 text-slate-700 dark:bg-[#35363a] dark:text-[#9aa0a6]';
                        const textClass =
                          l.level === 'error'
                            ? 'text-rose-700 dark:text-rose-300'
                            : l.level === 'warn'
                              ? 'text-amber-800 dark:text-amber-300'
                              : 'text-slate-800 dark:text-[#e8eaed]';
                        return (
                          <div key={idx} className="flex items-start gap-1.5 leading-relaxed">
                            <span
                              className={`shrink-0 rounded px-1 py-0.2 text-[10px] font-semibold uppercase ${badgeClass}`}
                            >
                              {l.level}
                            </span>
                            <span className={`break-all whitespace-pre-wrap ${textClass}`}>
                              {l.text}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <p className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-[#9aa0a6]">
                    {t('script.testOutput')}
                  </p>
                  {testResult.ok ? (
                    <CodeEditor
                      value={JSON.stringify(
                        testResult.mock
                          ? { mock: testResult.mock }
                          : phase === 'request'
                            ? testResult.req
                            : testResult.res,
                        null,
                        2,
                      )}
                      language="json"
                      theme={theme}
                      readOnly
                      minHeight="80px"
                      maxHeight="220px"
                    />
                  ) : (
                    <pre className="rounded border border-rose-200 bg-rose-50 p-2 font-mono text-[11px] text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                      {testResult.error}
                    </pre>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
