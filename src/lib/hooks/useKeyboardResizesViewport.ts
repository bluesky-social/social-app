import {useEffect} from 'react'

import {overrideViewportMeta} from '#/lib/viewportMeta'
import {IS_WEB} from '#/env'

/**
 * By default, mobile browsers draw the on-screen keyboard over the page and pan
 * it to keep the focused input visible, which pushes headers off screen. This
 * makes the keyboard shrink the layout viewport instead, so a full-height
 * screen fits above it, for as long as `enabled` is true.
 *
 * It's opt-in per screen because it applies to everything on the page: with it
 * on, UI pinned to the bottom of the viewport rides up above the keyboard.
 */
export function useKeyboardResizesViewport({enabled} = {enabled: true}) {
  useEffect(() => {
    if (!IS_WEB || !enabled) return
    return overrideViewportMeta({'interactive-widget': 'resizes-content'})
  }, [enabled])
}
