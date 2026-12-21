import {useRef, useState} from 'react'
import {View} from 'react-native'

import {useGetPost} from '#/state/queries/post'
import {normalizePostReference} from '#/view/screens/DebugComposer/postUrl'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {
  ThreadStoreProvider,
  useThreadStore,
} from '#/components/ComposerV2/hooks'
import * as Dialog from '#/components/Dialog'
import * as TextField from '#/components/forms/TextField'
import * as toast from '#/components/Toast'
import {Text} from '#/components/Typography'

/**
 * Attach a URL to one post. "Resolve URL" reserves the record or media slot
 * and resolves through the real link resolver (posts, feeds, lists, starter
 * packs, external cards, chat invites). "Fetch & attach record" reads a real
 * post from the AppView and inserts it directly through setRecordAttachment,
 * exercising the direct-record path with genuine refs.
 *
 * Only the newest fetch for a post may land, and only while that post's
 * record slot is unchanged since the fetch began, so a slow fetch never
 * overwrites a newer fetch, attachment, or removal.
 */
export function AttachUrlDialogButton({
  postId,
  index,
}: {
  postId: string
  index: number
}) {
  const control = Dialog.useDialogControl()
  /*
   * Native dialogs portal their children to the app shell's bottom-sheet
   * outlet, outside this screen's ThreadStoreProvider. Capture the store
   * here, in the owning tree, and re-provide it inside Dialog.Outer so the
   * portalled content keeps reading the same store (see Menu/index.tsx for
   * the same pattern).
   */
  const store = useThreadStore()
  /* Outlives the dialog content, which unmounts when the dialog closes. */
  const latestFetch = useRef<object | undefined>(undefined)
  return (
    <>
      <Button
        label={`Attach a URL to post ${index + 1}`}
        accessibilityHint="Opens a dialog to attach a link, record, or card"
        testID={`debugComposer-post-${postId}-attach-url`}
        size="tiny"
        color="secondary"
        onPress={control.open}>
        <ButtonText>Attach URL</ButtonText>
      </Button>
      <Dialog.Outer control={control}>
        <Dialog.Handle />
        <ThreadStoreProvider store={store}>
          <AttachUrlDialogInner postId={postId} latestFetch={latestFetch} />
        </ThreadStoreProvider>
      </Dialog.Outer>
    </>
  )
}

function AttachUrlDialogInner({
  postId,
  latestFetch,
}: {
  postId: string
  latestFetch: React.RefObject<object | undefined>
}) {
  const t = useTheme()
  const control = Dialog.useDialogContext()
  const store = useThreadStore()
  const getPost = useGetPost()
  const [url, setUrl] = useState('')

  const trimmed = url.trim()
  const postReference = normalizePostReference({reference: trimmed})

  const onResolveLink = () => {
    if (!trimmed) return
    control.close(() => store.actions.addLink(postId, trimmed))
  }

  const onFetchRecord = () => {
    if (!postReference) return
    control.close(() => {
      const fetchToken = {}
      latestFetch.current = fetchToken
      /* Watch rather than compare, so a change undone meanwhile still counts. */
      const getRecord = () => store.getState().posts[postId]?.attachments.record
      const recordAtStart = getRecord()
      let recordChanged = false
      const unsubscribe = store.subscribe(() => {
        if (getRecord() !== recordAtStart) recordChanged = true
      })
      void (async () => {
        try {
          const post = await getPost({uri: postReference})
          if (latestFetch.current !== fetchToken || recordChanged) return
          store.actions.setRecordAttachment(postId, {
            kind: 'post',
            record: {uri: post.uri, cid: post.cid},
            view: post,
          })
        } catch {
          if (latestFetch.current !== fetchToken) return
          toast.show('Could not fetch that post.', {type: 'error'})
        } finally {
          unsubscribe()
        }
      })()
    })
  }

  return (
    <Dialog.ScrollableInner label="Attach a URL">
      <View style={[a.gap_md]}>
        <Text style={[a.text_lg, a.font_bold]}>Attach URL</Text>
        <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
          Post, feed, list, and starter pack URLs use the record slot; other
          URLs become external cards in the media slot.
        </Text>
        <TextField.Root>
          <Dialog.Input
            label="URL to attach"
            testID="debugComposer-attach-url-input"
            defaultValue=""
            onChangeText={setUrl}
            placeholder="https:// or at://"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
        </TextField.Root>
        <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
          <Button
            label="Resolve URL into an attachment"
            testID="debugComposer-attach-url-resolve"
            size="small"
            color="primary"
            disabled={!trimmed}
            onPress={onResolveLink}>
            <ButtonText>Resolve URL</ButtonText>
          </Button>
          <Button
            label="Fetch the post and attach it as a record"
            testID="debugComposer-attach-url-fetch-record"
            size="small"
            color="secondary"
            disabled={!postReference}
            onPress={onFetchRecord}>
            <ButtonText>Fetch & attach record</ButtonText>
          </Button>
        </View>
      </View>
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}
