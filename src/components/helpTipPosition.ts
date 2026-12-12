export const HELP_TIP_GAP = 6;
export const HELP_TIP_VIEWPORT_MARGIN = 8;

export type HelpTipPlacement = 'top' | 'bottom';

export interface HelpTipPosition {
  left: number;
  top: number;
  placement: HelpTipPlacement;
}

export interface HelpTipGeometry {
  /** Anchor (the question-mark button) viewport rect. */
  anchorLeft: number;
  anchorRight: number;
  anchorTop: number;
  anchorBottom: number;
  tipWidth: number;
  tipHeight: number;
  viewportWidth: number;
  viewportHeight: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Places a tooltip below the anchor, flipping above when there is not enough
 * room underneath, and clamps it horizontally so it never spills past either
 * side of the viewport (e.g. the right edge of the 390px Popup).
 */
export function computeHelpTipPosition({
  anchorLeft,
  anchorRight,
  anchorTop,
  anchorBottom,
  tipWidth,
  tipHeight,
  viewportWidth,
  viewportHeight,
}: HelpTipGeometry): HelpTipPosition {
  const anchorCenter = (anchorLeft + anchorRight) / 2;

  const maxLeft = Math.max(
    HELP_TIP_VIEWPORT_MARGIN,
    viewportWidth - tipWidth - HELP_TIP_VIEWPORT_MARGIN,
  );
  const left = clamp(
    anchorCenter - tipWidth / 2,
    HELP_TIP_VIEWPORT_MARGIN,
    maxLeft,
  );

  const spaceBelow = viewportHeight - anchorBottom - HELP_TIP_VIEWPORT_MARGIN;
  const spaceAbove = anchorTop - HELP_TIP_VIEWPORT_MARGIN;

  let placement: HelpTipPlacement = 'bottom';
  let top = anchorBottom + HELP_TIP_GAP;

  if (spaceBelow < tipHeight && spaceAbove > spaceBelow) {
    placement = 'top';
    top = anchorTop - HELP_TIP_GAP - tipHeight;
  }

  const maxTop = Math.max(
    HELP_TIP_VIEWPORT_MARGIN,
    viewportHeight - tipHeight - HELP_TIP_VIEWPORT_MARGIN,
  );
  top = clamp(top, HELP_TIP_VIEWPORT_MARGIN, maxTop);

  return { left, top, placement };
}
