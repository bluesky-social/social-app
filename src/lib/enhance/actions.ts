import {createContext, useContext} from 'react'

import type * as postActions from '#/state/queries/post'
import type * as profileActions from '#/state/queries/profile'

type WithoutContext<T> = T extends (ctx: never, ...args: infer A) => infer R
  ? (...args: A) => R
  : never

/**
 * The writes enhanced entities expose as methods. They come from context, so
 * the enhancer (and every query that uses it) doesn't import the mutation
 * modules and everything they pull in.
 */
export type EnhanceActions = {
  followProfile: WithoutContext<typeof profileActions.followProfile>
  unfollowProfile: WithoutContext<typeof profileActions.unfollowProfile>
  likePost: WithoutContext<typeof postActions.likePost>
  unlikePost: WithoutContext<typeof postActions.unlikePost>
  repostPost: WithoutContext<typeof postActions.repostPost>
  unrepostPost: WithoutContext<typeof postActions.unrepostPost>
}

function missingProvider(): never {
  throw new Error(
    'Enhanced entity action called outside EnhanceActionsProvider',
  )
}

export const EnhanceActionsContext = createContext<EnhanceActions>({
  followProfile: missingProvider,
  unfollowProfile: missingProvider,
  likePost: missingProvider,
  unlikePost: missingProvider,
  repostPost: missingProvider,
  unrepostPost: missingProvider,
})

export function useEnhanceActions() {
  return useContext(EnhanceActionsContext)
}
