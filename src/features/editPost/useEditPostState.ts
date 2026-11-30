import {useEffect, useState} from 'react'

import {useProfileQuery} from '#/state/queries/profile'
import {useSession} from '#/state/session'
import {useAnalytics} from '#/analytics'
import {IS_DEV} from '#/env'
import {type app} from '#/lexicons'
import {getAccountEditEligibility, getEditTimeRemaining} from './util'

export type EditPostState =
  | {status: 'unavailable'}
  | {status: 'accountTooNew'; daysLeft: number}
  | {status: 'available'; timeRemaining: number}

/**
 * Whether the viewer can edit this post, and how long they have left. While
 * the window is open, the time left updates every second.
 */
export function useEditPostState(
  post: app.bsky.feed.defs.PostView,
): EditPostState {
  const ax = useAnalytics()
  const {currentAccount} = useSession()
  const isAuthor = post.author.did === currentAccount?.did
  const isDevEnv = isLocalDevEnv(currentAccount?.service)
  const isEnabled =
    ax.features.enabled(ax.features.PostEditingEnable) || isDevEnv
  const isEditable = isAuthor && isEnabled && !post.editedAt
  const {data: profile} = useProfileQuery({
    did: isEditable ? currentAccount?.did : undefined,
  })
  const timeRemaining = useTimeRemaining(post, isEditable)

  if (!isEditable || timeRemaining === 0) {
    return {status: 'unavailable'}
  }
  const eligibility = getAccountEditEligibility(profile?.createdAt)
  if (!eligibility.eligible && !isDevEnv) {
    return {status: 'accountTooNew', daysLeft: eligibility.daysLeft}
  }
  return {status: 'available', timeRemaining}
}

function useTimeRemaining(post: app.bsky.feed.defs.PostView, enabled: boolean) {
  const [remaining, setRemaining] = useState(() =>
    enabled ? getEditTimeRemaining(post) : 0,
  )
  useEffect(() => {
    if (!enabled) return
    setRemaining(getEditTimeRemaining(post))
    const interval = setInterval(() => {
      const next = getEditTimeRemaining(post)
      setRemaining(next)
      if (next === 0) clearInterval(interval)
    }, 1e3)
    return () => clearInterval(interval)
  }, [post, enabled])
  return enabled ? remaining : 0
}

/**
 * Dev builds signed in to a local dev-env skip the feature gate and the
 * account age check, so the feature can be tried out there. Dev-env accounts
 * are always new, and the gate can't be turned on for them.
 */
function isLocalDevEnv(service: string | undefined) {
  if (!IS_DEV || !service) return false
  try {
    const {hostname} = new URL(service)
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '10.0.2.2'
    )
  } catch {
    return false
  }
}
