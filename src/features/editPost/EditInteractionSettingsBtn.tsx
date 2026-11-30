import {Keyboard} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {usePostgateQuery} from '#/state/queries/postgate'
import {useThreadgateViewQuery} from '#/state/queries/threadgate'
import {threadgateViewToAllowUISetting} from '#/state/queries/threadgate/util'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {PostInteractionSettingsDialog} from '#/components/dialogs/PostInteractionSettingsDialog'
import {TinyChevronBottom_Stroke2_Corner0_Rounded as TinyChevronIcon} from '#/components/icons/Chevron'
import {Earth_Stroke2_Corner0_Rounded as EarthIcon} from '#/components/icons/Globe'
import {Group3_Stroke2_Corner0_Rounded as GroupIcon} from '#/components/icons/Group'
import {IS_NATIVE} from '#/env'
import {type app} from '#/lexicons'

/**
 * Opens the post's interaction settings, the same dialog as the post menu's
 * "Edit interaction settings". Unlike the post itself, these can be changed at
 * any time, so the dialog saves them straight away rather than with the edit.
 */
export function EditInteractionSettingsBtn({
  post,
  record,
}: {
  post: app.bsky.feed.defs.PostView
  record: app.bsky.feed.post.Main
}) {
  const {t: l} = useLingui()
  const control = Dialog.useDialogControl()
  const rootUri = record.reply?.root?.uri || post.uri

  const {data: threadgateView} = useThreadgateViewQuery({
    postUri: rootUri,
    initialData: post.threadgate,
  })
  const {data: postgate} = usePostgateQuery({postUri: post.uri})

  const allow = threadgateViewToAllowUISetting(threadgateView ?? undefined)
  const anyoneCanReply = allow.length === 1 && allow[0].type === 'everybody'
  const anyoneCanQuote = !postgate?.embeddingRules?.length
  const anyoneCanInteract = anyoneCanReply && anyoneCanQuote
  const label = anyoneCanInteract
    ? l`Anyone can interact`
    : l`Interaction limited`

  const onPress = () => {
    if (IS_NATIVE && Keyboard.isVisible()) {
      Keyboard.dismiss()
    }
    control.open()
  }

  return (
    <>
      <Button
        color="secondary"
        size="small"
        testID="editPostInteractionSettingsBtn"
        onPress={onPress}
        label={label}
        accessibilityHint={l`Opens a dialog to choose who can interact with this post`}>
        <ButtonIcon icon={anyoneCanInteract ? EarthIcon : GroupIcon} />
        <ButtonText numberOfLines={1} maxFontSizeMultiplier={2}>
          {label}
        </ButtonText>
        <ButtonIcon icon={TinyChevronIcon} size="2xs" />
      </Button>
      <PostInteractionSettingsDialog
        control={control}
        postUri={post.uri}
        rootPostUri={rootUri}
        initialThreadgateView={post.threadgate}
      />
    </>
  )
}
