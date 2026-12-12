import {
  moderateProfile,
  type ModerationDecision,
  type ModerationOpts,
} from '@bsky/sdk/moderation'

import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {type Shadow} from '#/state/cache/types'
import {inheritFetchedAt} from '#/state/entities/fetchedAt'
import {type PostActionContext} from '#/state/queries/post'
import {
  type FollowOptions,
  followProfile,
  type ProfileActionContext,
  unfollowProfile,
} from '#/state/queries/profile'
import type * as bsky from '#/types/bsky'

type ProfileEnhancements = {
  readonly display: {
    /** Sanitized, with a leading `@`. */
    readonly handle: string
    /** Sanitized; empty when moderation blurs the display name. */
    readonly name: string
  }
  /** Throws if moderation options haven't loaded yet. */
  readonly moderation: ModerationDecision
  follow(options: FollowOptions): Promise<string | undefined>
  unfollow(options: FollowOptions): Promise<string | undefined>
}

/**
 * Built on the class rather than {@link ProfileEnhancements}: TypeScript drops
 * a class's methods and getters from spreads, so `{...profile}` isn't typed as
 * having `follow()` or `moderation`, which it doesn't have at runtime either.
 */
export type EnhancedProfile<
  TProfileView extends bsky.profile.AnyProfileView =
    bsky.profile.AnyProfileView,
> = Shadow<TProfileView> & EnhancedProfileImpl

export type EnhanceContext = {
  moderationOpts: ModerationOpts | undefined
  /** Read at call time, so methods use the latest clients and analytics. */
  actions: {current: ProfileActionContext & PostActionContext}
}

type Internals = {
  ctx: EnhanceContext
  moderation?: ModerationDecision
  display?: ProfileEnhancements['display']
}

/*
 * Kept off the instance so spreading an enhanced profile only copies the
 * profile view's own fields.
 */
const internals = new WeakMap<object, Internals>()

/*
 * A class rather than a plain object so TanStack Query's structural sharing
 * compares instances by reference instead of deep-diffing them; the enhancer
 * already keeps unchanged profiles identity-stable.
 */
class EnhancedProfileImpl implements ProfileEnhancements {
  constructor(
    profile: Shadow<bsky.profile.AnyProfileView>,
    ctx: EnhanceContext,
  ) {
    Object.assign(this, profile)
    inheritFetchedAt(profile, this)
    internals.set(this, {ctx})
  }

  private get profile() {
    return this as unknown as Shadow<bsky.profile.AnyProfileView>
  }

  private get internals() {
    return internals.get(this)!
  }

  get moderation() {
    const state = this.internals
    if (!state.moderation) {
      const opts = state.ctx.moderationOpts
      if (!opts) {
        throw new Error(
          'EnhancedProfile.moderation read before moderationOpts loaded',
        )
      }
      state.moderation = moderateProfile(this.profile, opts)
    }
    return state.moderation
  }

  get display() {
    const state = this.internals
    if (!state.display) {
      const {handle, displayName} = this.profile
      const moderation = state.ctx.moderationOpts
        ? this.moderation.ui('displayName')
        : undefined
      state.display = {
        handle: sanitizeHandle(handle, '@'),
        name: sanitizeDisplayName(
          displayName || sanitizeHandle(handle),
          moderation,
        ),
      }
    }
    return state.display
  }

  follow(options: FollowOptions) {
    return followProfile(
      this.internals.ctx.actions.current,
      this.profile,
      options,
    )
  }

  unfollow(options: FollowOptions) {
    return unfollowProfile(
      this.internals.ctx.actions.current,
      this.profile,
      options,
    )
  }
}

export function createEnhancedProfile<
  TProfileView extends bsky.profile.AnyProfileView,
>(profile: Shadow<TProfileView>, ctx: EnhanceContext) {
  return new EnhancedProfileImpl(
    profile,
    ctx,
  ) as unknown as EnhancedProfile<TProfileView>
}
