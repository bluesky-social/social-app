import {moderatePost, type ModerationDecision} from '@bsky/sdk/moderation'

import {type Shadow} from '#/state/cache/types'
import {inheritFetchedAt} from '#/state/entities/fetchedAt'
import {type PostToggleOptions} from '#/state/queries/post'
import {type app} from '#/lexicons'
import {type EnhanceActions} from './actions'
import {type EnhanceContext, type EnhancedProfile} from './profile'

type PostEnhancements = {
  readonly author: EnhancedProfile<app.bsky.actor.defs.ProfileViewBasic>
  /** True once the viewer deletes the post; lists drop these. */
  readonly isDeleted: boolean
  /**
   * Computed with the author's local changes applied, so a new mute or block
   * shows up here. Throws if moderation options haven't loaded yet.
   */
  readonly moderation: ModerationDecision
  like(options: PostToggleOptions): ReturnType<EnhanceActions['likePost']>
  unlike(options: PostToggleOptions): ReturnType<EnhanceActions['unlikePost']>
  repost(options: PostToggleOptions): ReturnType<EnhanceActions['repostPost']>
  unrepost(
    options: PostToggleOptions,
  ): ReturnType<EnhanceActions['unrepostPost']>
}

/** Built on the class so spreads lose the methods; see EnhancedProfile. */
export type EnhancedPost = Shadow<app.bsky.feed.defs.PostView> &
  EnhancedPostImpl &
  Pick<PostEnhancements, 'author'>

type Internals = {
  ctx: EnhanceContext
  isDeleted: boolean
  moderation?: ModerationDecision
}

// See the note in ./profile.
const internals = new WeakMap<object, Internals>()

class EnhancedPostImpl implements Omit<PostEnhancements, 'author'> {
  constructor(
    post: Shadow<app.bsky.feed.defs.PostView>,
    author: EnhancedProfile<app.bsky.actor.defs.ProfileViewBasic>,
    isDeleted: boolean,
    ctx: EnhanceContext,
  ) {
    Object.assign(this, post, {author})
    inheritFetchedAt(post, this)
    internals.set(this, {ctx, isDeleted})
  }

  private get post() {
    return this as unknown as EnhancedPost
  }

  private get internals() {
    return internals.get(this)!
  }

  get isDeleted() {
    return this.internals.isDeleted
  }

  get moderation() {
    const state = this.internals
    if (!state.moderation) {
      const opts = state.ctx.moderationOpts
      if (!opts) {
        throw new Error(
          'EnhancedPost.moderation read before moderationOpts loaded',
        )
      }
      state.moderation = moderatePost(this.post, opts)
    }
    return state.moderation
  }

  like(options: PostToggleOptions) {
    return this.internals.ctx.actions.likePost(this.post, options)
  }

  unlike(options: PostToggleOptions) {
    return this.internals.ctx.actions.unlikePost(this.post, options)
  }

  repost(options: PostToggleOptions) {
    return this.internals.ctx.actions.repostPost(this.post, options)
  }

  unrepost(options: PostToggleOptions) {
    return this.internals.ctx.actions.unrepostPost(this.post, options)
  }
}

export function createEnhancedPost(
  post: Shadow<app.bsky.feed.defs.PostView>,
  author: EnhancedProfile<app.bsky.actor.defs.ProfileViewBasic>,
  isDeleted: boolean,
  ctx: EnhanceContext,
) {
  return new EnhancedPostImpl(
    post,
    author,
    isDeleted,
    ctx,
  ) as unknown as EnhancedPost
}
