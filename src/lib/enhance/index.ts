import {useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react'
import {type ModerationOpts} from '@bsky/sdk/moderation'

import {mergeShadow} from '#/state/cache/profile-shadow'
import {castAsShadow} from '#/state/cache/types'
import {type EntityStore, useEntityStore} from '#/state/entities'
import {resolveShadow} from '#/state/entities/ShadowTable'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {
  type ProfileActionContext,
  useProfileActionContext,
} from '#/state/queries/profile'
import type * as bsky from '#/types/bsky'
import {KeyTracker} from './KeyTracker'
import {
  createEnhancedProfile,
  type EnhanceContext,
  type EnhancedProfile,
} from './profile'

export type {EnhancedProfile} from './profile'

export type Enhancer = {
  profile<TProfileView extends bsky.profile.AnyProfileView>(
    profile: TProfileView,
  ): EnhancedProfile<TProfileView>
  profiles<TProfileView extends bsky.profile.AnyProfileView>(
    profiles: TProfileView[],
  ): EnhancedProfile<TProfileView>[]
}

/**
 * Pass `enhance.profile` (etc.) as a query's `select` to get entities with
 * local changes applied, moderation attached, and actions as methods.
 *
 * The enhancer's identity changes whenever an entity it handed out changes,
 * which makes `useQuery` re-run `select`. Unchanged entities come back as the
 * same objects, so memoized children skip re-rendering.
 */
export function useEnhancer(): Enhancer {
  const store = useEntityStore()
  const moderationOpts = useModerationOpts()
  const actionContext = useProfileActionContext()
  const actions = useRef(actionContext)
  useEffect(() => {
    actions.current = actionContext
  })

  const [tracker] = useState(() => new KeyTracker(store))
  const revision = useSyncExternalStore(tracker.subscribe, tracker.getRevision)

  /*
   * Explicit because the result is a `select` function: its identity is what
   * tells TanStack Query to re-run it, so it must change exactly when
   * `revision` or the moderation options do.
   */
  return useMemo(
    () => createEnhancer({store, tracker, moderationOpts, actions, revision}),
    [store, tracker, moderationOpts, actions, revision],
  )
}

type Cached = {
  entry: unknown
  moderationOpts: ModerationOpts | undefined
  enhanced: EnhancedProfile
}

function createEnhancer({
  tracker,
  moderationOpts,
  actions,
}: {
  store: EntityStore
  tracker: KeyTracker
  moderationOpts: ModerationOpts | undefined
  actions: {current: ProfileActionContext}
  revision: number
}): Enhancer {
  const ctx: EnhanceContext = {moderationOpts, actions}
  const profileCache = getProfileCache(tracker)

  function profile<TProfileView extends bsky.profile.AnyProfileView>(
    raw: TProfileView,
  ): EnhancedProfile<TProfileView> {
    const entry = tracker.read('profiles', raw.did)
    const cached = profileCache.get(raw)
    if (
      cached &&
      cached.entry === entry &&
      cached.moderationOpts === moderationOpts
    ) {
      return cached.enhanced as EnhancedProfile<TProfileView>
    }
    const shadow = resolveShadow(entry, raw)
    const enhanced = createEnhancedProfile(
      shadow ? mergeShadow(raw, shadow) : castAsShadow(raw),
      ctx,
    )
    profileCache.set(raw, {entry, moderationOpts, enhanced})
    return enhanced
  }

  return {
    profile,
    profiles: raws => raws.map(raw => profile(raw)),
  }
}

/*
 * One cache per component (keyed by its tracker, which outlives revisions),
 * holding enhanced objects by the raw server object they wrap: each fetch gets
 * fresh enhanced objects, and re-selects without a change reuse them.
 */
const profileCaches = new WeakMap<KeyTracker, WeakMap<object, Cached>>()

function getProfileCache(tracker: KeyTracker) {
  let cache = profileCaches.get(tracker)
  if (!cache) {
    cache = new WeakMap()
    profileCaches.set(tracker, cache)
  }
  return cache
}
