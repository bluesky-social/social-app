import {describe, expect, jest, test} from '@jest/globals'
import {act, renderHook} from '@testing-library/react-native'

/* Avoid loading the UI module chain through the real link resolver. */
jest.mock('#/lib/api/resolve', () => ({resolveLink: jest.fn()}))

import {type LinkResolvers} from '#/lib/api/resolve'
import {ThreadStoreProvider} from '#/components/ComposerV2/hooks/ThreadStoreContext'
import {useThreadPostRichText} from '#/components/ComposerV2/hooks/useThreadPostRichText'
import {createThreadStore} from '#/components/ComposerV2/store'
import {
  manualUploadWorkers,
  testUploadRuntime,
} from '#/components/ComposerV2/store/__tests__/uploadTestUtils'

const resolvers = {} as LinkResolvers

describe('useThreadPostRichText', () => {
  test('rerenders for text changes only, not alt text or upload progress', () => {
    const {attempts, workers} = manualUploadWorkers()
    const store = createThreadStore({
      defaultLanguages: [],
      ...testUploadRuntime,
      resolvers,
      initialState: {posts: [{text: 'hello'}]},
      __uploadWorkers: workers,
    })
    const postId = Object.keys(store.getState().posts)[0]
    const {
      addedMediaIds: [mediaId],
    } = store.actions.addMedia(postId, [
      {kind: 'image', uri: 'file:///a.jpg', width: 10, height: 10},
    ])!
    let renders = 0
    const {result} = renderHook(
      () => {
        renders += 1
        return useThreadPostRichText(postId)
      },
      {
        wrapper: ({children}) => (
          <ThreadStoreProvider store={store}>{children}</ThreadStoreProvider>
        ),
      },
    )
    const baseline = renders

    act(() => {
      store.actions.updateMediaAltText(postId, mediaId, 'alt')
      attempts[0].report({
        state: 'uploading',
        phase: 'uploading',
        progress: 0.5,
      })
    })
    expect(renders).toBe(baseline)

    act(() => store.actions.setPostText(postId, 'hello world'))
    expect(renders).toBe(baseline + 1)
    expect(result.current.richtext.text).toBe('hello world')
    store.destroy()
  })
})
