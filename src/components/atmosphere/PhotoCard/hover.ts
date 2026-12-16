/**
 * How much taller the gradient and blur behind the details grow on hover.
 * Compact cards are shorter, so theirs grow half as much.
 */
export const HOVER_SCALE = 1.3
export const COMPACT_HOVER_SCALE = 1.15

/** Eases out, so the gradient and blur rise quickly and settle. */
export const HOVER_TRANSITION = {
  transitionDuration: '400ms',
  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
}
