import {useEffect, useMemo, useState, useSyncExternalStore} from 'react'
import {type AtUriString} from '@atproto/lex'
import {type QueryClient} from '@tanstack/react-query'
import {EventEmitter} from 'eventemitter3'

import {batchedUpdates} from '#/lib/batchedUpdates'
import {getEntityStore, useEntityStore} from '#/state/entities'
import {inheritFetchedAt} from '#/state/entities/fetchedAt'
import {resolveShadow, type ShadowTable} from '#/state/entities/ShadowTable'
import {type FeedPage} from '#/state/queries/post-feed'
import {type app} from '#/lexicons'
import type * as bsky from '#/types/bsky'
import {castAsShadow, type Shadow} from './types'

export type {Shadow} from './types'

export interface ProfileShadow {
  followingUri: string | undefined
  muted: boolean | undefined
  mutedOnlyReposts: boolean | undefined
  blockingUri: string | undefined
  verification: app.bsky.actor.defs.VerificationState
  status: app.bsky.actor.defs.StatusView | undefined
  activitySubscription:
    app.bsky.notification.defs.ActivitySubscription | undefined
}

/*
 * Global rather than per-account, for non-React consumers that don't hold a
 * QueryClient. They're torn down with the account anyway.
 */
const emitter = new EventEmitter()

type ShadowUpdateEventPayload = {did: string; shadow: Partial<ProfileShadow>}

/**
 * Subscribe to all profile shadow updates, regardless of did. Useful for
 * non-React consumers like the Convo agent. Returns an unlisten function.
 */
export function listenProfileShadowUpdate(
  listener: (payload: ShadowUpdateEventPayload) => void,
): () => void {
  emitter.addListener('shadow-update', listener)
  return () => {
    emitter.removeListener('shadow-update', listener)
  }
}

/**
 * @deprecated Read profiles through the enhancer: `select: enhance.profile`
 * (etc.) from `useEnhancer()`, or `useEnhancer().profile(profile)` for a
 * profile passed in as a prop. See src/lib/enhance/README.md.
 */
export function useProfileShadow<
  TProfileView extends bsky.profile.AnyProfileView,
>(profile: TProfileView): Shadow<TProfileView> {
  const {profiles} = useEntityStore()
  const entry = useSyncExternalStore(
    onChange => profiles.subscribe(profile.did, onChange),
    () => profiles.get(profile.did),
  )
  const shadow = resolveShadow(entry, profile)
  return shadow ? mergeShadow(profile, shadow) : castAsShadow(profile)
}

/**
 * Same as useProfileShadow, but allows for the profile to be undefined.
 * This is useful for when the profile is not guaranteed to be loaded yet.
 */
export function useMaybeProfileShadow<
  TProfileView extends bsky.profile.AnyProfileView,
>(profile?: TProfileView): Shadow<TProfileView> | undefined {
  const {profiles} = useEntityStore()
  const did = profile?.did
  const entry = useSyncExternalStore(
    onChange => (did ? profiles.subscribe(did, onChange) : () => {}),
    () => (did ? profiles.get(did) : undefined),
  )
  if (!profile) return undefined
  const shadow = resolveShadow(entry, profile)
  return shadow ? mergeShadow(profile, shadow) : castAsShadow(profile)
}

/**
 * For derived data outside components, like a query's `select`: returns a
 * function that applies each profile's shadow. The function's identity changes
 * on every shadow update, so a `select` that closes over it re-runs.
 */
export function useApplyProfileShadow() {
  const {profiles} = useEntityStore()
  const [apply, setApply] = useState(() => createApplyProfileShadow(profiles))
  useEffect(
    () =>
      profiles.subscribeAll(() => {
        setApply(() => createApplyProfileShadow(profiles))
      }),
    [profiles],
  )
  return apply
}

function createApplyProfileShadow(profiles: ShadowTable<ProfileShadow>) {
  return <TProfileView extends bsky.profile.AnyProfileView>(
    profile: TProfileView,
  ): Shadow<TProfileView> => {
    const shadow = resolveShadow(profiles.get(profile.did), profile)
    return shadow ? mergeShadow(profile, shadow) : castAsShadow(profile)
  }
}

/**
 * Takes a list of posts, and returns a list of DIDs that should be filtered out
 *
 * Note: it doesn't retroactively scan the cache, but only listens to new updates.
 * The use case here is intended for removing a post from a feed after you mute the author
 */
export function usePostAuthorShadowFilter(data?: Pick<FeedPage, 'slices'>[]) {
  const [trackedDids, setTrackedDids] = useState<string[]>(
    () =>
      data?.flatMap(page =>
        page.slices.flatMap(slice =>
          slice.items.map(item => item.post.author.did),
        ),
      ) ?? [],
  )
  const [authors, setAuthors] = useState(
    new Map<string, {muted: boolean; blocked: boolean}>(),
  )

  useEffect(() => {
    setTrackedDids(prev => {
      const currentDids = new Set(prev)
      let hasNew = false
      for (const slice of data?.flatMap(page => page.slices) ?? []) {
        for (const item of slice.items) {
          const author = item.post.author
          if (!currentDids.has(author.did)) {
            hasNew = true
            currentDids.add(author.did)
          }
        }
      }
      return hasNew ? [...currentDids] : prev
    })
  }, [data])

  const {profiles} = useEntityStore()
  useEffect(() => {
    const unsubs: Array<() => void> = []

    for (const did of trackedDids) {
      function onUpdate(_did: string, value: Partial<ProfileShadow>) {
        setAuthors(prev => {
          const prevValue = prev.get(did)
          const next = new Map(prev)
          next.set(did, {
            blocked: Boolean(value.blockingUri ?? prevValue?.blocked ?? false),
            muted: Boolean(value.muted ?? prevValue?.muted ?? false),
          })
          return next
        })
      }
      unsubs.push(profiles.subscribe(did, onUpdate))
    }

    return () => {
      unsubs.map(fn => fn())
    }
  }, [trackedDids, profiles])

  return useMemo(() => {
    const dids: Array<string> = []

    for (const [did, value] of authors.entries()) {
      if (value.blocked || value.muted) {
        dids.push(did)
      }
    }

    return dids
  }, [authors])
}

export function updateProfileShadow(
  queryClient: QueryClient,
  did: string,
  value: Partial<ProfileShadow>,
) {
  getEntityStore(queryClient).profiles.update(did, value)
  batchedUpdates(() => {
    emitter.emit('shadow-update', {
      did,
      shadow: value,
    } satisfies ShadowUpdateEventPayload)
  })
}

/**
 * Returns true if merging `shadow` into `profile` would change nothing, i.e.
 * `mergeShadow` would be a no-op. Object-valued fields are compared by
 * reference, so this can return false negatives - callers may do redundant
 * merges, but never skip a real change.
 */
export function isProfileShadowApplied<
  TProfileView extends bsky.profile.AnyProfileView,
>(profile: TProfileView, shadow: Partial<ProfileShadow>): boolean {
  if ('followingUri' in shadow) {
    if (profile.viewer?.following !== shadow.followingUri) return false
  }
  if ('muted' in shadow) {
    if (profile.viewer?.muted !== shadow.muted) return false
  }
  if ('mutedOnlyReposts' in shadow) {
    if (profile.viewer?.mutedOnlyReposts !== shadow.mutedOnlyReposts) {
      return false
    }
  }
  if ('blockingUri' in shadow) {
    if (profile.viewer?.blocking !== shadow.blockingUri) return false
  }
  if ('activitySubscription' in shadow) {
    if (profile.viewer?.activitySubscription !== shadow.activitySubscription) {
      return false
    }
  }
  if ('verification' in shadow) {
    if (profile.verification !== shadow.verification) return false
  }
  if ('status' in shadow) {
    const current = 'status' in profile ? profile.status : undefined
    if (current !== shadow.status) return false
  }
  return true
}

export function mergeShadow<TProfileView extends bsky.profile.AnyProfileView>(
  profile: TProfileView,
  shadow: Partial<ProfileShadow>,
): Shadow<TProfileView> {
  // See the note in post-shadow's mergeShadow.
  const merged = inheritFetchedAt(profile, {
    ...profile,
    viewer: {
      ...(profile.viewer || {}),
      following:
        'followingUri' in shadow
          ? (shadow.followingUri as AtUriString)
          : profile.viewer?.following,
      muted: 'muted' in shadow ? shadow.muted : profile.viewer?.muted,
      mutedOnlyReposts:
        'mutedOnlyReposts' in shadow
          ? shadow.mutedOnlyReposts
          : profile.viewer?.mutedOnlyReposts,
      blocking:
        'blockingUri' in shadow
          ? (shadow.blockingUri as AtUriString)
          : profile.viewer?.blocking,
      activitySubscription:
        'activitySubscription' in shadow
          ? shadow.activitySubscription
          : profile.viewer?.activitySubscription,
    } satisfies app.bsky.actor.defs.ViewerState,
    verification:
      'verification' in shadow ? shadow.verification : profile.verification,
    status:
      'status' in shadow
        ? shadow.status
        : 'status' in profile
          ? profile.status
          : undefined,
  })
  return castAsShadow(merged)
}
