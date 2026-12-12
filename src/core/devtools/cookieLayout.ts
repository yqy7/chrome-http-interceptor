/**
 * Layout decisions for the DevTools cookie panel. The actual layout is driven
 * by the CSS `min-[700px]:` breakpoint; this helper mirrors that breakpoint in
 * JS so interaction logic (such as whether a section header can collapse) can
 * stay in sync with it.
 */

/** Minimum panel width (CSS px) that switches the sections side by side. */
export const COOKIE_SIDE_BY_SIDE_MIN_WIDTH = 700;

export type CookiePanelLayout = 'side-by-side' | 'stacked';

/**
 * Resolves how the two cookie sections are laid out for a given panel width.
 * Non-finite widths (unmeasured panels) fall back to the stacked layout.
 */
export function resolveCookieLayout(panelWidth: number): CookiePanelLayout {
  if (!Number.isFinite(panelWidth)) return 'stacked';
  return panelWidth >= COOKIE_SIDE_BY_SIDE_MIN_WIDTH
    ? 'side-by-side'
    : 'stacked';
}
