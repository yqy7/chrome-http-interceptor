import { HelpCircle } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { computeHelpTipPosition } from './helpTipPosition';

interface HelpTipProps {
  /** Full explanation shown in the bubble and exposed as the accessible name. */
  hint: string;
  /** Accessible label for the trigger; defaults to the hint text. */
  label?: string;
}

/**
 * Compact "?" affordance for long field descriptions. Shows the hint on hover
 * or keyboard focus, and closes on Escape without bubbling to parent dialogs.
 * The bubble uses `position: fixed` so scroll containers with `overflow`
 * cannot clip it.
 */
export function HelpTip({ hint, label }: HelpTipProps) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const tipRef = useRef<HTMLSpanElement | null>(null);
  const tipId = useId();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);

  const updatePosition = useCallback(() => {
    const anchor = buttonRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const tip = tipRef.current;
    setPosition(
      computeHelpTipPosition({
        anchorLeft: rect.left,
        anchorRight: rect.right,
        anchorTop: rect.top,
        anchorBottom: rect.bottom,
        tipWidth: tip?.offsetWidth ?? 220,
        tipHeight: tip?.offsetHeight ?? 0,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      }),
    );
  }, []);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onViewportChange = () => updatePosition();
    window.addEventListener('scroll', onViewportChange, true);
    window.addEventListener('resize', onViewportChange);
    return () => {
      window.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('resize', onViewportChange);
    };
  }, [open, updatePosition]);

  const close = useCallback(() => {
    setOpen(false);
    setPosition(null);
  }, []);

  return (
    <span className="inline-flex shrink-0 align-middle">
      <button
        ref={buttonRef}
        type="button"
        tabIndex={0}
        aria-label={label ?? hint}
        aria-describedby={open ? tipId : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={close}
        onFocus={() => setOpen(true)}
        onBlur={close}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
        className="inline-flex rounded-full p-0.5 text-slate-400 transition-colors hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:text-[#9aa0a6] dark:hover:text-[#e8eaed] dark:focus-visible:ring-[#8ab4f8]/50"
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open && (
        <span
          ref={tipRef}
          id={tipId}
          role="tooltip"
          style={
            position
              ? { left: position.left, top: position.top }
              : { left: -9999, top: -9999 }
          }
          className="pointer-events-none fixed z-[70] max-w-[220px] rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-normal leading-relaxed text-slate-600 shadow-lg dark:border-[#5f6368] dark:bg-[#3c4043] dark:text-[#e8eaed]"
        >
          {hint}
        </span>
      )}
    </span>
  );
}
