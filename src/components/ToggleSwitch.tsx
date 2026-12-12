interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
}

export function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  size = 'md',
}: ToggleSwitchProps) {
  const trackClass = size === 'sm' ? 'h-4 w-7' : 'h-5 w-9';
  const thumbClass = size === 'sm' ? 'h-3 w-3' : 'h-4 w-4';
  const translateClass =
    size === 'sm'
      ? checked
        ? 'translate-x-3.5'
        : 'translate-x-0.5'
      : checked
        ? 'translate-x-4.5'
        : 'translate-x-0.5';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`relative inline-flex shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${trackClass} ${
        checked
          ? 'bg-indigo-600 dark:bg-[#1a73e8]'
          : 'bg-slate-300 dark:bg-[#5f6368]'
      }`}
    >
      <span
        className={`inline-block transform rounded-full bg-white shadow-xs transition-transform ${thumbClass} ${translateClass}`}
      />
    </button>
  );
}
