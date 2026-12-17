import {useEffect} from 'react'

import {overrideViewportMeta} from '#/lib/viewportMeta'
import {IS_WEB, IS_WEB_MOBILE_IOS} from '#/env'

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
    const release = overrideViewportMeta({
      'interactive-widget': 'resizes-content',
    })
    if (!IS_WEB_MOBILE_IOS) return release

    /*
     * Safari 27.3 resizes the layout viewport, but then still scrolls to reveal
     * the focused input using its position from before the resize. When the
     * input sits near the bottom of a page that fits the screen, that scroll
     * ends up past the end of the page: the header goes off screen, and the
     * visual viewport is left shorter than the layout viewport, with a blank
     * band under the content. Scroll back by the difference.
     */
    const vv = window.visualViewport
    const onResize = () => {
      // pinch zoom also shrinks vv.height
      if (!vv || vv.scale !== 1) return
      const overscroll = document.documentElement.clientHeight - vv.height
      if (overscroll >= 1 && window.scrollY > 0) {
        window.scrollTo(
          window.scrollX,
          Math.max(0, window.scrollY - overscroll),
        )
      }
    }
    vv?.addEventListener('resize', onResize)
    return () => {
      vv?.removeEventListener('resize', onResize)
      release()
    }
  }, [enabled])
}
