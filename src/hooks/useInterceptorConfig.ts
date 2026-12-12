import { useCallback, useEffect, useState } from 'react';
import {
  reorderById,
  removeById,
  type DropPosition,
} from '@/core/rules/reorder';
import {
  getConfig,
  saveConfig,
  subscribeConfig,
  updateConfig,
} from '@/core/storage';
import {
  createDefaultConfig,
  createEmptyRule,
  generateRuleId,
  type AppConfig,
  type AppLocale,
  type InterceptRule,
  type ThemePreference,
} from '@/types/rule';

export function useInterceptorConfig() {
  const [config, setConfig] = useState<AppConfig>(createDefaultConfig);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void getConfig().then((loaded) => {
      if (active) {
        setConfig(loaded);
        setLoading(false);
      }
    });

    const unsubscribe = subscribeConfig((next) => {
      if (active) {
        setConfig(next);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const setGlobalEnabled = useCallback(async (enabled: boolean) => {
    const next = await updateConfig((prev) => ({
      ...prev,
      globalEnabled: enabled,
    }));
    setConfig(next);
  }, []);

  const setLocale = useCallback(async (locale: AppLocale) => {
    const next = await updateConfig((prev) => ({
      ...prev,
      locale,
    }));
    setConfig(next);
  }, []);

  const setTheme = useCallback(async (theme: ThemePreference) => {
    const next = await updateConfig((prev) => {
      const { devtoolsTheme: _legacy, ...rest } = prev;
      return {
        ...rest,
        theme,
      };
    });
    setConfig(next);
  }, []);

  const setLoggingEnabled = useCallback(async (loggingEnabled: boolean) => {
    const next = await updateConfig((prev) => ({
      ...prev,
      loggingEnabled,
    }));
    setConfig(next);
  }, []);

  const toggleRule = useCallback(async (ruleId: string, enabled: boolean) => {
    const next = await updateConfig((prev) => ({
      ...prev,
      rules: prev.rules.map((r) =>
        r.id === ruleId ? { ...r, enabled, updatedAt: Date.now() } : r,
      ),
    }));
    setConfig(next);
  }, []);

  const upsertRule = useCallback(async (rule: InterceptRule) => {
    const now = Date.now();
    const next = await updateConfig((prev) => {
      const exists = prev.rules.some((r) => r.id === rule.id);
      const updatedRule = { ...rule, updatedAt: now };
      return {
        ...prev,
        rules: exists
          ? prev.rules.map((r) => (r.id === rule.id ? updatedRule : r))
          : [updatedRule, ...prev.rules],
      };
    });
    setConfig(next);
  }, []);

  const deleteRule = useCallback(async (ruleId: string) => {
    const next = await updateConfig((prev) => ({
      ...prev,
      rules: removeById(prev.rules, ruleId),
    }));
    setConfig(next);
  }, []);

  const duplicateRule = useCallback(async (ruleId: string) => {
    let created: InterceptRule | null = null;
    const next = await updateConfig((prev) => {
      const idx = prev.rules.findIndex((r) => r.id === ruleId);
      const source = prev.rules[idx];
      if (idx === -1 || !source) return prev;
      const now = Date.now();
      const copy: InterceptRule = {
        ...structuredClone(source),
        id: generateRuleId(),
        name: `${source.name} (Copy)`,
        createdAt: now,
        updatedAt: now,
      };
      created = copy;
      const rules = [...prev.rules];
      rules.splice(idx + 1, 0, copy);
      return { ...prev, rules };
    });
    setConfig(next);
    return created as InterceptRule | null;
  }, []);

  const reorderRule = useCallback(
    async (sourceId: string, targetId: string, position: DropPosition) => {
      const next = await updateConfig((prev) => {
        const rules = reorderById(prev.rules, sourceId, targetId, position);
        const unchanged =
          rules.length === prev.rules.length &&
          rules.every((rule, index) => rule === prev.rules[index]);
        return unchanged ? prev : { ...prev, rules };
      });
      setConfig(next);
    },
    [],
  );

  const moveRule = useCallback(async (ruleId: string, direction: 'up' | 'down') => {
    const next = await updateConfig((prev) => {
      const idx = prev.rules.findIndex((r) => r.id === ruleId);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.rules.length) return prev;
      const rules = [...prev.rules];
      const [item] = rules.splice(idx, 1);
      if (!item) return prev;
      rules.splice(targetIdx, 0, item);
      return { ...prev, rules };
    });
    setConfig(next);
  }, []);

  const createRule = useCallback(
    async (defaultName?: string) => {
      const rule = createEmptyRule({
        name: defaultName ?? `Rule ${config.rules.length + 1}`,
      });
      await upsertRule(rule);
      return rule;
    },
    [config.rules.length, upsertRule],
  );

  const replaceConfig = useCallback(async (nextConfig: AppConfig) => {
    await saveConfig(nextConfig);
    setConfig(nextConfig);
  }, []);

  return {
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
    moveRule,
    createRule,
    replaceConfig,
  };
}
