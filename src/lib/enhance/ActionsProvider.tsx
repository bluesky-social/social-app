import {useEffect, useRef, useState} from 'react'

import {
  likePost,
  repostPost,
  unlikePost,
  unrepostPost,
  usePostActionContext,
} from '#/state/queries/post'
import {
  followProfile,
  unfollowProfile,
  useProfileActionContext,
} from '#/state/queries/profile'
import {type EnhanceActions, EnhanceActionsContext} from './actions'

export function EnhanceActionsProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const profileContext = useProfileActionContext()
  const postContext = usePostActionContext()
  const latest = useRef({profileContext, postContext})
  useEffect(() => {
    latest.current = {profileContext, postContext}
  })

  /*
   * One stable object whose methods read the latest clients and analytics at
   * call time: a new value here would change every enhancer's identity and
   * re-run every select that uses one.
   */
  const [actions] = useState<EnhanceActions>(() => ({
    followProfile: (...args) =>
      followProfile(latest.current.profileContext, ...args),
    unfollowProfile: (...args) =>
      unfollowProfile(latest.current.profileContext, ...args),
    likePost: (...args) => likePost(latest.current.postContext, ...args),
    unlikePost: (...args) => unlikePost(latest.current.postContext, ...args),
    repostPost: (...args) => repostPost(latest.current.postContext, ...args),
    unrepostPost: (...args) =>
      unrepostPost(latest.current.postContext, ...args),
  }))

  return (
    <EnhanceActionsContext value={actions}>{children}</EnhanceActionsContext>
  )
}
