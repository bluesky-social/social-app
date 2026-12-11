import {createContext, useContext} from 'react'

import type * as Dialog from '#/components/Dialog'
import {type ItemPosition} from '#/components/InlineMenu/types'

export type ContextType =
  | {inline: false}
  | {
      inline: true
      control: Dialog.DialogControlProps
      /**
       * On iOS, the native menu takes the tap on the trigger, so the
       * trigger's own `onPress` never runs. `Trigger` hands it to the menu,
       * which calls it the first time it opens.
       */
      setTriggerOnPress: (onPress: (() => void) | undefined) => void
    }

export const Context = createContext<ContextType>({inline: false})
Context.displayName = 'InlineMenuContext'

export const ItemPositionContext = createContext<ItemPosition>({
  index: 0,
  count: 1,
})
ItemPositionContext.displayName = 'InlineMenuItemPositionContext'

export function useInlineMenuContext() {
  return useContext(Context)
}

/**
 * For the native menu's parts, which only render while the menu is inline.
 */
export function useNativeMenuContext() {
  const context = useContext(Context)
  if (!context.inline) {
    throw new Error('useNativeMenuContext must be used in an inline menu')
  }
  return context
}
