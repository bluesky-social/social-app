import {createContext, useContext, useEffect, useRef, useState} from 'react'
import {View} from 'react-native'

import {atoms as a} from '#/alf'
import {
  isFullscreenLayoutSuspended,
  useFullscreenLayoutSuspended,
} from '#/components/hooks/useFullscreen'

const NearScreenContext = createContext(false)
NearScreenContext.displayName = 'VideoNearScreenContext'

/**
 * How far beyond the viewport, as a fraction of its height, an embed counts as
 * near the screen and mounts its player.
 */
const NEAR_SCREEN_MARGIN = '50% 0px'

/**
 * Tracks whether the embed is near the screen, and reports its vertical centre
 * while it is so the most central video can become active.
 */
export function ViewportObserver({
  children,
  sendPosition,
  isAnyViewActive,
}: {
  children: React.ReactNode
  sendPosition: (position: number) => void
  isAnyViewActive: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [nearScreen, setNearScreen] = useState(false)
  const layoutSuspended = useFullscreenLayoutSuspended()

  /*
   * The look-ahead comes from rootMargin, not from the observed element:
   * ancestors with overflow: hidden (like the feed row) clip the target but
   * never the root.
   *
   * Paused while any video is fullscreen. Fullscreen resizes the window, so
   * the page behind the video can reflow into another layout (e.g. mobile to
   * desktop) and move this embed offscreen. Observing that would unmount the
   * fullscreen player via OnlyNearScreen, which exits fullscreen.
   */
  useEffect(() => {
    const element = ref.current
    if (!element || layoutSuspended) return
    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[0]
        if (!entry || isFullscreenLayoutSuspended()) return
        setNearScreen(entry.isIntersecting)
        sendPosition(
          entry.boundingClientRect.y + entry.boundingClientRect.height / 2,
        )
      },
      {rootMargin: NEAR_SCREEN_MARGIN},
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [sendPosition, layoutSuspended])

  /*
   * While near the screen, report the position as the page (or any inner
   * scroller, hence capture) scrolls, at most once per frame.
   */
  useEffect(() => {
    const element = ref.current
    if (!element || !nearScreen || layoutSuspended) return
    let frame = 0
    const measure = () => {
      frame = 0
      if (isFullscreenLayoutSuspended()) return
      const rect = element.getBoundingClientRect()
      sendPosition(rect.y + rect.height / 2)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    document.addEventListener('scroll', schedule, {
      capture: true,
      passive: true,
    })
    window.addEventListener('resize', schedule, {passive: true})
    return () => {
      document.removeEventListener('scroll', schedule, {capture: true})
      window.removeEventListener('resize', schedule)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [nearScreen, layoutSuspended, sendPosition])

  // In case scrolling hasn't started yet, send up the position
  useEffect(() => {
    const element = ref.current
    if (
      element &&
      !isAnyViewActive &&
      !layoutSuspended &&
      !isFullscreenLayoutSuspended()
    ) {
      const rect = element.getBoundingClientRect()
      sendPosition(rect.y + rect.height / 2)
    }
  }, [isAnyViewActive, layoutSuspended, sendPosition])

  return (
    <View
      ref={ref as unknown as React.Ref<React.ComponentRef<typeof View>>}
      style={[a.flex_1, a.flex_row]}>
      <NearScreenContext.Provider value={nearScreen}>
        {children}
      </NearScreenContext.Provider>
    </View>
  )
}

/**
 * Hides the player until the embed is near the screen. The observer wraps the
 * whole embed, while this sits inside the auto-resizing container, so the
 * state travels through context.
 */
export const OnlyNearScreen = ({children}: {children: React.ReactNode}) => {
  const nearScreen = useContext(NearScreenContext)

  return nearScreen ? children : null
}
