import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  clearLogs as clearStoredLogs,
  getLogs,
  subscribeLogs,
} from '@/core/logs';
import type { InterceptLogEntry } from '@/types/log';

export function useInterceptLogs() {
  const [logs, setLogs] = useState<InterceptLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void getLogs().then((loaded) => {
      if (active) {
        setLogs(loaded);
        setLoading(false);
      }
    });

    const unsubscribe = subscribeLogs((next) => {
      if (active) {
        setLogs(next);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const clearLogs = useCallback(async () => {
    await clearStoredLogs();
    setLogs([]);
  }, []);

  const warnErrorCount = useMemo(
    () => logs.filter((l) => l.level === 'warn' || l.level === 'error').length,
    [logs],
  );

  return {
    logs,
    loading,
    clearLogs,
    warnErrorCount,
  };
}
