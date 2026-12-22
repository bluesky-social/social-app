import {useCallback, useSyncExternalStore} from 'react'

import {IS_WEB, IS_WEB_FIREFOX, IS_WEB_SAFARI} from '#/env'

function fullscreenSubscribe(onChange: () => void) {
  document.addEventListener('fullscreenchange', onChange)
  return () => document.removeEventListener('fullscreenchange', onChange)
}

function getFullscreenSnapshot() {
  return Boolean(document.fullscreenElement)
}

const layoutListeners = new Set<() => void>()
let holdingFullscreenLayout = false

export function isFullscreenLayoutSuspended() {
  return holdingFullscreenLayout || getFullscreenSnapshot()
}

export function subscribeToFullscreenLayout(onChange: () => void) {
  const unsubscribe = fullscreenSubscribe(onChange)
  layoutListeners.add(onChange)
  return () => {
    unsubscribe()
    layoutListeners.delete(onChange)
  }
}

export function useFullscreenLayoutSuspended() {
  return useSyncExternalStore(
    subscribeToFullscreenLayout,
    isFullscreenLayoutSuspended,
  )
}

function requestFullscreen(element: HTMLElement) {
  if (holdingFullscreenLayout) return

  // The browser can move the document's scroll position before React has
  // rendered the fullscreen state. Keep the row and player mounted from
  // before the request until the scroll position has been restored on exit.
  const scrollY = window.scrollY
  const page = window.location.href
  const restoreScroll = !IS_WEB_FIREFOX && !IS_WEB_SAFARI
  let restoreTimer: ReturnType<typeof setTimeout> | undefined

  const finish = () => {
    if (restoreTimer !== undefined) clearTimeout(restoreTimer)
    document.removeEventListener('fullscreenchange', onChange)
    holdingFullscreenLayout = false
    for (const listener of layoutListeners) listener()
  }
  const onChange = () => {
    if (document.fullscreenElement || restoreTimer !== undefined) return
    if (!restoreScroll) {
      finish()
      return
    }
    // Chromium can keep the fullscreen scroll offset on exit. Preserve the
    // existing delay, but do not let viewport observers act on that offset.
    restoreTimer = setTimeout(() => {
      if (window.location.href === page && !document.fullscreenElement) {
        window.scrollTo(0, scrollY)
      }
      finish()
    }, 100)
  }
  holdingFullscreenLayout = true
  document.addEventListener('fullscreenchange', onChange)
  for (const listener of layoutListeners) listener()
  try {
    void element.requestFullscreen().catch(finish)
  } catch {
    finish()
  }
}

export function useFullscreen(ref?: React.RefObject<HTMLElement | null>) {
  if (!IS_WEB) throw new Error("'useFullscreen' is a web-only hook")
  const isFullscreen = useSyncExternalStore(
    fullscreenSubscribe,
    getFullscreenSnapshot,
  )

  const toggleFullscreen = useCallback(() => {
    if (getFullscreenSnapshot()) {
      void document.exitFullscreen()
    } else {
      if (!ref) throw new Error('No ref provided')
      if (ref.current) requestFullscreen(ref.current)
    }
  }, [ref])

  return [isFullscreen, toggleFullscreen] as const
}
