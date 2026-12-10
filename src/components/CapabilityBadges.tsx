import type { I18nKey } from '@/i18n';
import {
  getRuleCapabilities,
  type InterceptRule,
  type RuleCapability,
} from '@/types/rule';

const BADGE_STYLES: Record<RuleCapability, string> = {
  Redirect: 'bg-purple-50 text-purple-700 border-purple-200',
  Script: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
  Header: 'bg-sky-50 text-sky-700 border-sky-200',
  Query: 'bg-violet-50 text-violet-700 border-violet-200',
  ReqBody: 'bg-amber-50 text-amber-700 border-amber-200',
  Resp: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Mock: 'bg-rose-50 text-rose-700 border-rose-200',
};

const CAP_KEYS: Record<RuleCapability, I18nKey> = {
  Redirect: 'cap.Redirect',
  Script: 'cap.Script',
  Header: 'cap.Header',
  Query: 'cap.Query',
  ReqBody: 'cap.ReqBody',
  Resp: 'cap.Resp',
  Mock: 'cap.Mock',
};

interface CapabilityBadgesProps {
  rule: InterceptRule;
  t: (key: I18nKey) => string;
}

export function CapabilityBadges({ rule, t }: CapabilityBadgesProps) {
  const caps = getRuleCapabilities(rule);
  if (caps.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1">
      {caps.map((cap) => (
        <span
          key={cap}
          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none ${BADGE_STYLES[cap] ?? ''}`}
        >
          {t(CAP_KEYS[cap])}
        </span>
      ))}
    </div>
  );
}
