import {useEffect} from 'react'

import {overrideViewportMeta} from '#/lib/viewportMeta'
import {IS_WEB, IS_WEB_SAFARI} from '#/env'

/**
 * By default, mobile browsers draw the on-screen keyboard over the page and pan
 * it to keep the focused input visible, which pushes headers off screen. This
 * makes the keyboard shrink the layout viewport instead, so a full-height
 * screen fits above it, for as long as `enabled` is true.
 *
 * It's opt-in per screen because it applies to everything on the page: with it
 * on, UI pinned to the bottom of the viewport rides up above the keyboard.
 *
 * Skipped on WebKit (every iOS browser): Safari 27.3 resizes the viewport but
 * then also scrolls to reveal the focused input as if it hadn't, leaving the
 * page scrolled past its end. https://bugs.webkit.org/show_bug.cgi?id=336534
 */
export function useKeyboardResizesViewport({enabled} = {enabled: true}) {
  useEffect(() => {
    if (!IS_WEB || IS_WEB_SAFARI || !enabled) return
    return overrideViewportMeta({'interactive-widget': 'resizes-content'})
  }, [enabled])
}
