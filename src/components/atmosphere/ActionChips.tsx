import {createContext, useContext} from 'react'

import {utils} from '#/alf'

type ActionChip = {
  /** The icon and count color. */
  color: string
  /** The chip's fill at rest. */
  backgroundColor: string
  /** The chip's fill when liked, hovered or pressed. */
  activeBackgroundColor: string
}

/** Padding inside a chip, either side of its icon and count. */
export const CHIP_PADDING_X = 10
/**
 * Every chip on a card is this tall, with or without a count, and so is a
 * button that sits beside them, like Subscribe.
 */
export const CHIP_HEIGHT = 28

const Context = createContext<ActionChip | undefined>(undefined)
Context.displayName = 'ActionChipsContext'

/**
 * Draws a card's like, share and menu buttons as filled chips in the card's
 * text color, so they read as buttons on any card color. Over a photo the
 * chips are a translucent white instead.
 */
export function ActionChips({
  color,
  overPhoto = false,
  backgroundColor,
  children,
}: {
  /** The card's text color, used for the icons and counts. */
  color: string
  overPhoto?: boolean
  /**
   * A solid fill for the chips, e.g. to match a button beside them. By
   * default they're a light wash of `color`.
   */
  backgroundColor?: string
  children: React.ReactNode
}) {
  const value: ActionChip = backgroundColor
    ? {
        color,
        backgroundColor,
        activeBackgroundColor: utils.alpha(backgroundColor, 0.85),
      }
    : overPhoto
      ? {
          color,
          backgroundColor: 'rgba(255, 255, 255, 0.18)',
          activeBackgroundColor: 'rgba(255, 255, 255, 0.3)',
        }
      : {
          color,
          backgroundColor: utils.alpha(color, 0.12),
          activeBackgroundColor: utils.alpha(color, 0.22),
        }
  return <Context.Provider value={value}>{children}</Context.Provider>
}

/** The chip look for a card action, or undefined outside `ActionChips`. */
export function useActionChip() {
  return useContext(Context)
}
