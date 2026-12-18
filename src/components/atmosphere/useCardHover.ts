import {type PointerEvent} from 'react-native'

import {web} from '#/alf'
import {useInteractionState} from '#/components/hooks/useInteractionState'

/**
 * Hover state for a whole card, from `hoverProps` spread on its outer View.
 * The card's link can't track it: the action row is laid over the link as a
 * sibling, so moving onto a pill would end the link's hover. Web only, and
 * touches don't count.
 */
export function useCardHover() {
  const {state: hovered, onIn, onOut} = useInteractionState()
  return {
    hovered,
    hoverProps: web({
      onPointerEnter: (e: PointerEvent) => {
        if (e.nativeEvent.pointerType !== 'touch') onIn()
      },
      onPointerLeave: onOut,
    }),
  }
}
