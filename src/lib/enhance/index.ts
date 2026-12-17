import {useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react'
import {type ModerationOpts} from '@bsky/sdk/moderation'
import {type InfiniteData} from '@tanstack/react-query'

import {
  mergeShadow as mergePostShadow,
  POST_TOMBSTONE,
  type PostShadow,
} from '#/state/cache/post-shadow'
import {mergeShadow as mergeProfileShadow} from '#/state/cache/profile-shadow'
import {castAsShadow} from '#/state/cache/types'
import {type EntityStore, useEntityStore} from '#/state/entities'
import {resolveShadow} from '#/state/entities/ShadowTable'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useProfileActionContext} from '#/state/queries/profile'
import {type app} from '#/lexicons'
import type * as bsky from '#/types/bsky'
import {KeyTracker} from './KeyTracker'
import {createEnhancedPost, type EnhancedPost} from './post'
import {
  createEnhancedProfile,
  type EnhanceContext,
  type EnhancedProfile,
} from './profile'

export type {EnhancedPost} from './post'
export type {EnhancedProfile} from './profile'

export type Enhancer = {
  profile<TProfileView extends bsky.profile.AnyProfileView>(
    profile: TProfileView,
  ): EnhancedProfile<TProfileView>
  profiles<TProfileView extends bsky.profile.AnyProfileView>(
    profiles: TProfileView[],
  ): EnhancedProfile<TProfileView>[]
  post(post: app.bsky.feed.defs.PostView): EnhancedPost
  /** Drops posts the viewer has deleted. */
  posts(posts: app.bsky.feed.defs.PostView[]): EnhancedPost[]
  paginated: {
    /** Flattens the pages of an endpoint that returns `posts`. */
    posts(
      data: InfiniteData<{posts: app.bsky.feed.defs.PostView[]}>,
    ): EnhancedPost[]
  }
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

type CachedProfile = {
  entry: unknown
  moderationOpts: ModerationOpts | undefined
  enhanced: EnhancedProfile
}

type CachedPost = {
  entry: unknown
  author: EnhancedProfile
  moderationOpts: ModerationOpts | undefined
  enhanced: EnhancedPost
}

function createEnhancer({
  tracker,
  moderationOpts,
  actions,
}: {
  store: EntityStore
  tracker: KeyTracker
  moderationOpts: ModerationOpts | undefined
  actions: EnhanceContext['actions']
  revision: number
}): Enhancer {
  const ctx: EnhanceContext = {moderationOpts, actions}
  const {profiles: profileCache, posts: postCache} = getCaches(tracker)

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
      shadow ? mergeProfileShadow(raw, shadow) : castAsShadow(raw),
      ctx,
    )
    profileCache.set(raw, {entry, moderationOpts, enhanced})
    return enhanced
  }

  function post(raw: app.bsky.feed.defs.PostView): EnhancedPost {
    const author = profile(raw.author)
    const entry = tracker.read<PostShadow>('posts', raw.uri)
    const cached = postCache.get(raw)
    if (
      cached &&
      cached.entry === entry &&
      cached.author === author &&
      cached.moderationOpts === moderationOpts
    ) {
      return cached.enhanced
    }
    const shadow = resolveShadow(entry, raw)
    const merged = shadow ? mergePostShadow(raw, shadow) : castAsShadow(raw)
    const enhanced =
      merged === POST_TOMBSTONE
        ? createEnhancedPost(castAsShadow(raw), author, true, ctx)
        : createEnhancedPost(merged, author, false, ctx)
    postCache.set(raw, {entry, author, moderationOpts, enhanced})
    return enhanced
  }

  function posts(raws: app.bsky.feed.defs.PostView[]) {
    return raws.map(post).filter(p => !p.isDeleted)
  }

  return {
    profile,
    profiles: raws => raws.map(raw => profile(raw)),
    post,
    posts,
    paginated: {
      posts: data => posts(data.pages.flatMap(page => page.posts)),
    },
  }
}

/*
 * One cache per component (keyed by its tracker, which outlives revisions),
 * holding enhanced objects by the raw server object they wrap: each fetch gets
 * fresh enhanced objects, and re-selects without a change reuse them.
 */
const caches = new WeakMap<
  KeyTracker,
  {
    profiles: WeakMap<object, CachedProfile>
    posts: WeakMap<object, CachedPost>
  }
>()

function getCaches(tracker: KeyTracker) {
  let cache = caches.get(tracker)
  if (!cache) {
    cache = {profiles: new WeakMap(), posts: new WeakMap()}
    caches.set(tracker, cache)
  }
  return cache
}
