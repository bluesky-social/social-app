import {useSyncExternalStore} from 'react'
import {RichText} from '@bsky/sdk/richtext'

import {shortenLinks} from '#/lib/strings/rich-text-manip'
import {useThreadStore} from '#/components/ComposerV2/hooks/ThreadStoreContext'

/**
 * Derived RichText for a post's text. Subscribes to the text string alone, so
 * it rerenders only when the text changes (not on unrelated mutations like
 * alt-text or upload status). detectFacetsWithoutResolution is regex-only, so
 * this is cheap to run per-keystroke for typical post lengths.
 *
 * `shortenedGraphemeLength` matches the value the existing draft adapter
 * stores - the count after URL shortening, used for the post char limit.
 */
export function useThreadPostRichText(postId: string): {
  richtext: RichText
  shortenedGraphemeLength: number
} {
  const store = useThreadStore()
  const text = useSyncExternalStore(
    store.subscribe,
    () => store.getState().posts[postId]?.text ?? '',
  )
  const richtext = new RichText({text})
  richtext.detectFacetsWithoutResolution()
  return {
    richtext,
    shortenedGraphemeLength: shortenLinks(richtext).graphemeLength,
  }
}
