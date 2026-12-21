import {describe, expect, jest, test} from '@jest/globals'
import {act, fireEvent, render, screen} from '@testing-library/react-native'

jest.mock('#/lib/api/resolve', () => ({resolveLink: jest.fn()}))
const mockGetPost = jest.fn<(args: {uri: string}) => Promise<unknown>>()
jest.mock('#/state/queries/post', () => ({useGetPost: () => mockGetPost}))
jest.mock('#/components/Toast', () => ({show: jest.fn()}))
/* Ships untransformed ESM that jest's transformIgnorePatterns excludes. */
jest.mock('@bsky.app/react-native-uitextview', () => {
  const {Text} = require('react-native') as typeof import('react-native')
  return {UITextView: Text}
})

/*
 * Reproduce the native Dialog ownership model: Dialog.Outer renders its
 * children through the real bottom-sheet portal group, so they mount under an
 * outlet at the root of the test tree - outside any screen-local provider -
 * exactly like BottomSheetOutlet in the app shell. A plain nested render
 * would hide missing-context crashes (the reproduced iOS redbox); this
 * harness cannot.
 */
jest.mock('#/components/Dialog', () => {
  const React = require('react') as typeof import('react')
  const {TextInput, View} =
    require('react-native') as typeof import('react-native')
  const {createPortalGroup_INTERNAL} =
    require('#/../modules/bottom-sheet/src/lib/Portal') as typeof import('#/../modules/bottom-sheet/src/lib/Portal')
  const portal = createPortalGroup_INTERNAL()
  return {
    __portal: portal,
    useDialogControl: () => ({
      id: 'test-dialog',
      ref: {current: null},
      open: jest.fn(),
      close: (cb?: () => void) => cb?.(),
    }),
    useDialogContext: () => ({close: (cb?: () => void) => cb?.()}),
    Outer: ({children}: {children: React.ReactNode}) =>
      React.createElement(portal.Portal, null, children),
    Handle: () => null,
    Close: () => null,
    ScrollableInner: ({children}: {children: React.ReactNode}) =>
      React.createElement(View, null, children),
    Input: (props: object) => React.createElement(TextInput, props),
  }
})

import {type LinkResolvers} from '#/lib/api/resolve'
import {AttachUrlDialogButton} from '#/view/screens/DebugComposer/components/RecordAttachControls'
import {
  ThreadStoreProvider,
  useThreadStore,
} from '#/components/ComposerV2/hooks'
import {createThreadStore} from '#/components/ComposerV2/store'
import {testUploadRuntime} from '#/components/ComposerV2/store/__tests__/uploadTestUtils'
import * as Dialog from '#/components/Dialog'

const portal = (Dialog as unknown as {__portal: PortalGroup}).__portal

type PortalGroup = {
  Provider: React.ComponentType<{children: React.ReactNode}>
  Outlet: React.ComponentType
  Portal: React.ComponentType<{children: React.ReactNode}>
}

function makeStore() {
  return createThreadStore({
    defaultLanguages: [],
    ...testUploadRuntime,
    resolvers: {} as LinkResolvers,
    __createId: () => 'post-1',
    initialState: {posts: [{text: ''}]},
  })
}

function Harness({
  store,
  children,
}: {
  store: ReturnType<typeof makeStore>
  children: React.ReactNode
}) {
  return (
    <portal.Provider>
      {/* The screen subtree owns the store... */}
      <ThreadStoreProvider store={store}>{children}</ThreadStoreProvider>
      {/* ...while dialog content mounts here, outside it, like the shell. */}
      <portal.Outlet />
    </portal.Provider>
  )
}

describe('tester dialogs under native portalling', () => {
  test('harness sanity: portalled children do not inherit the screen provider', () => {
    function Probe() {
      useThreadStore()
      return null
    }
    const Portal = portal.Portal
    /* Silence React's error boundary noise for the expected throw. */
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(() =>
        render(
          <Harness store={makeStore()}>
            <Portal>
              <Probe />
            </Portal>
          </Harness>,
        ),
      ).toThrow('useThreadStore must be used inside a <ThreadStoreProvider>')
    } finally {
      spy.mockRestore()
    }
  })

  test('attach-url dialog content reads and updates the owning store', () => {
    const store = makeStore()
    const addLink = jest
      .spyOn(store.actions, 'addLink')
      .mockImplementation(() => {})

    render(
      <Harness store={store}>
        <AttachUrlDialogButton postId="post-1" index={0} />
      </Harness>,
    )

    /* The portalled content rendered without a missing-context crash. */
    const input = screen.getByTestId('debugComposer-attach-url-input')
    fireEvent.changeText(input, 'https://example.com')
    fireEvent.press(screen.getByTestId('debugComposer-attach-url-resolve'))

    /*
     * The dialog dispatched into the same store instance owned by the screen
     * subtree - the component never constructs a store of its own.
     */
    expect(addLink).toHaveBeenCalledTimes(1)
    expect(addLink).toHaveBeenCalledWith('post-1', 'https://example.com')
  })
})

describe('fetch & attach record', () => {
  const A = 'at://did:plc:a/app.bsky.feed.post/a'
  const B = 'at://did:plc:b/app.bsky.feed.post/b'

  function postView(uri: string) {
    return {uri, cid: `cid-${uri}`, author: {did: 'did:plc:x', viewer: {}}}
  }

  function deferredPost() {
    let resolve!: (value: unknown) => void
    const promise = new Promise<unknown>(res => {
      resolve = res
    })
    return {promise, resolve}
  }

  function fetchRecord(uri: string) {
    fireEvent.changeText(
      screen.getByTestId('debugComposer-attach-url-input'),
      uri,
    )
    fireEvent.press(screen.getByTestId('debugComposer-attach-url-fetch-record'))
  }

  function recordUri(store: ReturnType<typeof makeStore>) {
    const record = store.getState().posts['post-1'].attachments.record
    return record?.state === 'resolved' ? record.record.uri : undefined
  }

  test('an older fetch that lands last does not replace a newer one', async () => {
    const store = makeStore()
    const a = deferredPost()
    const b = deferredPost()
    mockGetPost.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)
    render(
      <Harness store={store}>
        <AttachUrlDialogButton postId="post-1" index={0} />
      </Harness>,
    )
    fetchRecord(A)
    fetchRecord(B)
    b.resolve(postView(B))
    await act(() => b.promise)
    expect(recordUri(store)).toBe(B)
    a.resolve(postView(A))
    await act(() => a.promise)
    expect(recordUri(store)).toBe(B)
  })

  test('a fetch does not undo a record change made while it loads', async () => {
    const store = makeStore()
    const a = deferredPost()
    mockGetPost.mockReturnValueOnce(a.promise)
    render(
      <Harness store={store}>
        <AttachUrlDialogButton postId="post-1" index={0} />
      </Harness>,
    )
    fetchRecord(A)
    store.actions.setRecordAttachment('post-1', {
      kind: 'post',
      record: {uri: B, cid: 'cid-b'},
      view: postView(B) as never,
    })
    store.actions.removeRecordAttachment('post-1')
    a.resolve(postView(A))
    await act(() => a.promise)
    expect(store.getState().posts['post-1'].attachments.record).toBeUndefined()
  })
})
