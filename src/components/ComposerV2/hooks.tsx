import {createContext, useContext, useSyncExternalStore} from 'react'
import {RichText} from '@bsky/sdk/richtext'

import {shortenLinks} from '#/lib/strings/rich-text-manip'
import {type createThreadStore} from '#/components/ComposerV2/store'
import {
  type ThreadPost,
  type ThreadState,
} from '#/components/ComposerV2/store/types'

export type ThreadStore = ReturnType<typeof createThreadStore>

const ThreadStoreContext = createContext<ThreadStore | null>(null)

/**
 * Provides a session's store to React. It does not own the store: the session
 * owner creates it once and destroys it on replacement or unmount.
 *
 * Native dialogs can portal into a separate root outside this provider, so
 * dialog content that reads the store must re-provide it inside
 * `Dialog.Outer`.
 */
export function ThreadStoreProvider({
  store,
  children,
}: {
  store: ThreadStore
  children: React.ReactNode
}) {
  return (
    <ThreadStoreContext.Provider value={store}>
      {children}
    </ThreadStoreContext.Provider>
  )
}

export function useThreadStore(): ThreadStore {
  const store = useContext(ThreadStoreContext)
  if (!store) {
    throw new Error(
      'useThreadStore must be used inside a <ThreadStoreProvider>',
    )
  }
  return store
}

/**
 * Subscribe to the full thread state. Rerenders whenever any post changes.
 * For finer-grained subscriptions use `useThreadPost(id)`.
 */
export function useThreadState(): ThreadState {
  const store = useThreadStore()
  return useSyncExternalStore(store.subscribe, store.getState)
}

/**
 * Subscribe to a single post by id. Returns undefined if no such post
 * exists. Rerenders only when this specific post's reference changes -
 * unrelated post mutations don't propagate here because the store's
 * actions spread `{...post, ...}` only on the touched post.
 */
export function useThreadPost(postId: string): ThreadPost | undefined {
  const store = useThreadStore()
  return useSyncExternalStore(
    store.subscribe,
    () => store.getState().posts[postId],
  )
}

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
