import {useEffect, useState} from 'react'

import {hasPollEndPassed, type PollEnd} from '#/features/polls/state'

/** Longest delay setTimeout supports, about 24.8 days. */
const MAX_TIMEOUT = 2 ** 31 - 1

/**
 * Whether the poll's custom end time has passed, updating when it does, so the
 * composer can flag a poll the user took too long to post.
 */
export function useHasPollEndPassed(end: PollEnd | undefined) {
  const endsAt = end && 'endsAt' in end ? end.endsAt : undefined
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    if (!endsAt) return
    const delay = new Date(endsAt).getTime() - Date.now()
    if (delay <= 0) {
      setNow(Date.now())
      return
    }
    if (delay > MAX_TIMEOUT) return
    const timeout = setTimeout(() => setNow(Date.now()), delay + 1)
    return () => clearTimeout(timeout)
  }, [endsAt])

  return endsAt !== undefined && hasPollEndPassed({endsAt}, now)
}
