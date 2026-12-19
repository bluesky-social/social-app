import {useCallback} from 'react'
import {useLingui} from '@lingui/react'

import {cachedFormat} from '#/locale/cachedFormat'
import {getQuotedRecord} from '#/features/postImage/useCanSharePostImage'
import {type app} from '#/lexicons'

/**
 * Whether the post is only for logged-in people: its author asked for that,
 * or it quotes someone who did.
 */
export function isPostLoggedInOnly(post: app.bsky.feed.defs.PostView) {
  return [post.author, getQuotedRecord(post)?.author].some(
    author => !!author?.labels?.some(l => l.val === '!no-unauthenticated'),
  )
}

/**
 * This matches `formatCount` from `view/com/util/numeric/format.ts`, but has
 * additional truncation logic for large numbers. `roundingMode` should always
 * match the original impl, regardless of if we add more formatting here.
 */
export function useFormatPostStatCount() {
  const {i18n} = useLingui()

  return useCallback(
    (postStatCount: number) => {
      return cachedFormat(i18n, `postStatCount:${postStatCount}`, () => {
        const isOver10k = postStatCount >= 10_000
        return i18n.number(postStatCount, {
          notation: 'compact',
          maximumFractionDigits: isOver10k ? 0 : 1,
          roundingMode: 'trunc',
        })
      })
    },
    [i18n],
  )
}
