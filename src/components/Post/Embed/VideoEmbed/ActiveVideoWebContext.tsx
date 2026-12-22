import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import {useWindowDimensions} from 'react-native'

import {IS_NATIVE, IS_WEB} from '#/env'

const Context = createContext<{
  activeViewId: string | null
  setActiveView: (viewId: string) => void
  sendViewPosition: (viewId: string, y: number) => void
  releaseView: (viewId: string) => void
} | null>(null)
Context.displayName = 'ActiveVideoWebContext'

export function Provider({children}: {children: React.ReactNode}) {
  if (!IS_WEB) {
    throw new Error('ActiveVideoWebContext may only be used on web.')
  }

  const [activeViewId, setActiveViewId] = useState<string | null>(null)
  const activeViewLocationRef = useRef(Infinity)
  const {height: windowHeight} = useWindowDimensions()

  // minimising re-renders by using refs
  const manuallySetRef = useRef(false)
  const activeViewIdRef = useRef(activeViewId)
  useEffect(() => {
    activeViewIdRef.current = activeViewId
  }, [activeViewId])

  const setActiveView = useCallback(
    (viewId: string) => {
      setActiveViewId(viewId)
      activeViewIdRef.current = viewId
      manuallySetRef.current = true
      // we don't know the exact position, but it's definitely on screen
      // so just guess that it's in the middle. Any value is fine
      // so long as it's not offscreen
      activeViewLocationRef.current = windowHeight / 2
    },
    [windowHeight],
  )

  const sendViewPosition = useCallback(
    (viewId: string, y: number) => {
      if (IS_NATIVE) return

      if (viewId === activeViewIdRef.current) {
        activeViewLocationRef.current = y
      } else {
        if (
          distanceToIdealPosition(y) <
          distanceToIdealPosition(activeViewLocationRef.current)
        ) {
          // if the old view was manually set, only usurp if the old view is offscreen
          if (
            manuallySetRef.current &&
            withinViewport(activeViewLocationRef.current)
          ) {
            return
          }

          setActiveViewId(viewId)
          activeViewIdRef.current = viewId
          activeViewLocationRef.current = y
          manuallySetRef.current = false
        }
      }

      function distanceToIdealPosition(yPos: number) {
        return Math.abs(yPos - windowHeight / 2.5)
      }

      function withinViewport(yPos: number) {
        return yPos > 0 && yPos < windowHeight
      }
    },
    [windowHeight],
  )

  /*
   * An unmounting view can't report that it left the screen, e.g. when the web
   * List virtualizes its row away during a jump scroll. Without this, its last
   * position would keep winning against every other view.
   */
  const releaseView = useCallback((viewId: string) => {
    if (viewId !== activeViewIdRef.current) return
    activeViewIdRef.current = null
    activeViewLocationRef.current = Infinity
    manuallySetRef.current = false
    setActiveViewId(null)
  }, [])

  const value = useMemo(
    () => ({
      activeViewId,
      setActiveView,
      sendViewPosition,
      releaseView,
    }),
    [activeViewId, setActiveView, sendViewPosition, releaseView],
  )

  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useActiveVideoWeb() {
  const context = useContext(Context)
  if (!context) {
    throw new Error(
      'useActiveVideoWeb must be used within a ActiveVideoWebProvider',
    )
  }

  const {activeViewId, setActiveView, sendViewPosition, releaseView} = context
  const id = useId()

  useEffect(() => {
    return () => releaseView(id)
  }, [releaseView, id])

  return {
    active: activeViewId === id,
    setActive: useCallback(() => {
      setActiveView(id)
    }, [setActiveView, id]),
    currentActiveView: activeViewId,
    sendPosition: useCallback(
      (y: number) => {
        sendViewPosition(id, y)
      },
      [sendViewPosition, id],
    ),
  }
}
