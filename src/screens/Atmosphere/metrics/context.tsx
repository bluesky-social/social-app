import {createContext, useContext, useEffect, useRef} from 'react'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {useAnalytics} from '#/analytics'
import {
  type AtmosphereContentMetricContext,
  type AtmosphereFeedInterstitial,
  type AtmosphereMetricContext,
  type AtmosphereProfilePressSource,
  type AtmosphereSurface,
} from './types'

type Scope = AtmosphereMetricContext & {
  /**
   * Whether the scope is in view: its screen focused, the app in the
   * foreground, and its tab, if any, selected. Impressions only count then.
   */
  isActive: boolean
}

type Item = Omit<AtmosphereContentMetricContext, keyof AtmosphereMetricContext>

const ScopeContext = createContext<Scope | null>(null)
ScopeContext.displayName = 'AtmosphereMetricsScopeContext'
const ItemContext = createContext<Item | null>(null)
ItemContext.displayName = 'AtmosphereMetricsItemContext'

/**
 * Turns on Atmosphere metrics for its children. Shared components, like the
 * card menu, also render in post embeds, and log nothing outside a scope.
 */
export function AtmosphereMetricsScope({
  children,
  ...scope
}: Scope & {children: React.ReactNode}) {
  return <ScopeContext value={scope}>{children}</ScopeContext>
}

/** Whether this Atmosphere surface is focused, foregrounded, and selected. */
export function useAtmosphereIsActive() {
  return useContext(ScopeContext)?.isActive ?? false
}

/** The tab and surface to log, or undefined outside Atmosphere. */
export function useAtmosphereMetricContext() {
  const scope = useContext(ScopeContext)
  return scope ? {tab: scope.tab, surface: scope.surface} : undefined
}

/**
 * The content card to log, or undefined outside an Atmosphere content card.
 */
export function useAtmosphereContentContext() {
  const scope = useContext(ScopeContext)
  const item = useContext(ItemContext)
  return scope && item
    ? {tab: scope.tab, surface: scope.surface, ...item}
    : undefined
}

/** Logs a press of the content card it's rendered in, if any. */
export function useLogContentPress() {
  const ax = useAnalytics()
  const content = useAtmosphereContentContext()
  return () => {
    if (content) ax.metric('atmosphere:content:press', content)
  }
}

/** Logs a press on a link to someone's profile, if in Atmosphere. */
export function useLogProfilePress(source: AtmosphereProfilePressSource) {
  const ax = useAnalytics()
  const context = useAtmosphereMetricContext()
  return (profileDid: string) => {
    if (context) {
      ax.metric('atmosphere:profile:press', {...context, profileDid, source})
    }
  }
}

/** Logs a recommend or favorite, or undoing one, on the current content. */
export function useLogContentAction() {
  const ax = useAnalytics()
  const content = useAtmosphereContentContext()
  return (action: {
    kind: 'recommend' | 'favorite' | 'subscribe'
    action: 'add' | 'remove'
    source: 'card' | 'cardMenu'
  }) => {
    if (content) ax.metric('atmosphere:content:action', {...content, ...action})
  }
}

/**
 * What the Atmosphere metrics providers above hold. Dialogs render in a
 * portal on web, outside those providers, so they take this from where
 * they're opened and pass it to `AtmosphereMetricsRestore`.
 */
type AtmosphereMetricsSnapshot = {
  scope: Scope | null
  item: Item | null
}

export function useAtmosphereMetricsSnapshot(): AtmosphereMetricsSnapshot {
  return {scope: useContext(ScopeContext), item: useContext(ItemContext)}
}

/** Restores a snapshot inside a dialog, as the given surface. */
export function AtmosphereMetricsRestore({
  snapshot: {scope, item},
  surface,
  children,
}: {
  snapshot: AtmosphereMetricsSnapshot
  surface: AtmosphereSurface
  children: React.ReactNode
}) {
  return (
    <ScopeContext value={scope && {...scope, surface}}>
      <ItemContext value={item}>{children}</ItemContext>
    </ScopeContext>
  )
}

/**
 * Gives a content card's presses, menu and dialog their attribution. Without
 * an `item` they log nothing.
 */
export function AtmosphereContentItem({
  children,
  item,
}: {
  item: Item | undefined
  children: React.ReactNode
}) {
  return <ItemContext value={item ?? null}>{children}</ItemContext>
}

/**
 * Logs each content item once per mounted list, using List's onItemSeen. A
 * list item can hold several, e.g. an activity group's cards. Inactive
 * notifications wait until activation, then only count content still
 * eligible in the current data. This is a queue, not a visibility map.
 */
export function useLogContentImpression<T>(
  items: readonly T[],
  getItems: (item: T, position: number) => Item | Item[] | undefined,
) {
  const ax = useAnalytics()
  return useLogSeen(
    items,
    (item: T, position: number) => {
      const content = getItems(item, position)
      return content ? [content].flat() : []
    },
    item => item.uri,
    (scope, item) =>
      ax.metric('atmosphere:content:impression', {
        tab: scope.tab,
        surface: scope.surface,
        ...item,
      }),
  )
}

/** Logs each interstitial slot in a list once, like content impressions. */
export function useLogInterstitialSeen<T>(
  items: readonly T[],
  getSlot: (
    item: T,
    position: number,
  ) => {key: string; interstitial: AtmosphereFeedInterstitial} | undefined,
) {
  const ax = useAnalytics()
  return useLogSeen(
    items,
    (item: T, position: number) => {
      const slot = getSlot(item, position)
      return slot ? [{...slot, position}] : []
    },
    slot => slot.key,
    (scope, {interstitial, position}) =>
      ax.metric('atmosphere:interstitial:seen', {
        tab: scope.tab,
        surface: scope.surface,
        interstitial,
        position,
      }),
  )
}

/**
 * Calls `emit` once per key while the list is mounted, for each of a list
 * item's entries, using List's onItemSeen. Notifications while the scope is
 * inactive wait until it's active, then only count entries still in the
 * current data.
 */
function useLogSeen<T, E>(
  items: readonly T[],
  getEntries: (item: T, position: number) => E[],
  getKey: (entry: E) => string,
  emit: (scope: Scope, entry: E) => void,
) {
  const scope = useContext(ScopeContext)
  const seen = useRef(new Set<string>())
  const pending = useRef(new Set<string>())
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const log = useNonReactiveCallback((entry: E) => {
    if (!mounted.current || !scope?.isActive) return
    const key = getKey(entry)
    pending.current.delete(key)
    if (seen.current.has(key)) return
    seen.current.add(key)
    emit(scope, entry)
  })
  const isPending = useNonReactiveCallback((entry: E) =>
    pending.current.has(getKey(entry)),
  )

  useEffect(() => {
    if (!scope?.isActive || !pending.current.size) return
    for (const [position, row] of items.entries()) {
      for (const entry of getEntries(row, position)) {
        if (isPending(entry)) log(entry)
      }
    }
    pending.current.clear()
  }, [scope?.isActive, items, getEntries, isPending, log])

  return useNonReactiveCallback((row: T, position: number | undefined) => {
    // List callbacks can still arrive after unmount or a data replacement.
    if (!mounted.current || !scope) return
    if (position == null || items[position] !== row) return
    for (const entry of getEntries(row, position)) {
      if (scope.isActive) {
        log(entry)
      } else if (!seen.current.has(getKey(entry))) {
        pending.current.add(getKey(entry))
      }
    }
  })
}
