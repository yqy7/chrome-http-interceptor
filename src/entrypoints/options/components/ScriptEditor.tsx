import { useState } from 'react';
import { Code2, Play, Terminal } from 'lucide-react';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { RUNTIME_MSG_EXEC_SCRIPT } from '@/core/hook/protocol';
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
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4 text-fuchsia-600" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            {phase === 'request' ? t('script.reqTitle') : t('script.respTitle')}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5" title={t('script.priorityHint')}>
            <span className="text-[11px] text-slate-500">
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
              className="w-20 rounded border border-slate-200 px-2 py-0.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-500">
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
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
            >
              <option value="after-declarative">{t('script.stageAfter')}</option>
              <option value="before-declarative">{t('script.stageBefore')}</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-500">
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
              className="w-20 rounded border border-slate-200 px-2 py-0.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-slate-600">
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

      <p className="mb-2.5 text-[11px] text-slate-500">
        {phase === 'request' ? t('script.reqHint') : t('script.respHint')}
      </p>

      {/* Templates */}
      <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-slate-500">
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
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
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
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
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
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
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
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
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
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
            >
              {t('script.tplCondStatus')}
            </button>
          </>
        )}
      </div>

      <textarea
        rows={8}
        value={value.code}
        onChange={(e) => onChange({ ...value, code: e.target.value })}
        placeholder={
          phase === 'request'
            ? t('script.codePlaceholderReq')
            : t('script.codePlaceholderResp')
        }
        spellCheck={false}
        className="w-full rounded-md border border-slate-200 bg-slate-900 p-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
      />

      {emptyCodeInvalid && (
        <p className="mt-1.5 text-xs text-rose-600">{t('script.errEmptyCode')}</p>
      )}
      {timeoutInvalid && (
        <p className="mt-1.5 text-xs text-rose-600">
          {t('script.errInvalidTimeout')}
        </p>
      )}
      {priorityInvalid && (
        <p className="mt-1.5 text-xs text-rose-600">
          {t('script.errInvalidPriority')}
        </p>
      )}

      {/* Dry-run Tester */}
      <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowTester((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-indigo-600"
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
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  {t('script.testSampleReq')}
                </label>
                <textarea
                  rows={5}
                  value={sampleReqText}
                  onChange={(e) => setSampleReqText(e.target.value)}
                  spellCheck={false}
                  className="w-full rounded border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {phase === 'response' && (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    {t('script.testSampleRes')}
                  </label>
                  <textarea
                    rows={5}
                    value={sampleResText}
                    onChange={(e) => setSampleResText(e.target.value)}
                    spellCheck={false}
                    className="w-full rounded border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {testResult && (
              <div className="space-y-2 rounded border border-slate-200 bg-white p-2.5">
                {testResult.logs.length > 0 && (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-slate-600">
                      {t('script.testConsole')}
                    </p>
                    <pre className="max-h-24 overflow-y-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-200">
                      {testResult.logs
                        .map((l) => `[${l.level}] ${l.text}`)
                        .join('\n')}
                    </pre>
                  </div>
                )}

                <div>
                  <p className="mb-1 text-[11px] font-semibold text-slate-600">
                    {t('script.testOutput')}
                  </p>
                  {testResult.ok ? (
                    <pre className="max-h-40 overflow-y-auto rounded bg-emerald-50 p-2 font-mono text-[11px] text-emerald-900">
                      {JSON.stringify(
                        testResult.mock
                          ? { mock: testResult.mock }
                          : phase === 'request'
                            ? testResult.req
                            : testResult.res,
                        null,
                        2,
                      )}
                    </pre>
                  ) : (
                    <pre className="rounded bg-rose-50 p-2 font-mono text-[11px] text-rose-700">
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
