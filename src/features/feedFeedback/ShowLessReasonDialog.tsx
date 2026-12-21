import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {useGlobalDialogsControlContext} from '#/components/dialogs/Context'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {
  type ShowLessReason,
  type UnspeccedInteractionPayload,
} from '#/features/feedFeedback'

/**
 * What the dialog needs from whoever opened it. `sendUnspecced` must already
 * be bound to the post, its `feedContext` and `reqId`, and the feed's queue,
 * since the dialog is mounted outside of any feed.
 */
export type ShowLessReasonDialogState = {
  sendUnspecced: (payload: UnspeccedInteractionPayload) => void
  /** The post, for metrics. */
  uri: string
  /** The post's author, for metrics. */
  authorDid: string
  /** The feed the post was shown in, for metrics. */
  feedDescriptor?: string
}

/**
 * The global "Show less like this" reason dialog. Open it after sending
 * `requestLess`, so that dismissing it loses nothing.
 */
export function useShowLessReasonDialogControl() {
  return useGlobalDialogsControlContext().showLessReasonDialogControl
}

export function GlobalShowLessReasonDialog() {
  const {control, value, clear} = useShowLessReasonDialogControl()
  return (
    <Dialog.Outer
      control={control}
      onClose={clear}
      nativeOptions={{preventExpansion: true}}
      testID="showLessReasonDialog">
      <Dialog.Handle />
      {value && <ShowLessReasonDialogInner state={value} />}
    </Dialog.Outer>
  )
}

function ShowLessReasonDialogInner({
  state,
}: {
  state: ShowLessReasonDialogState
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const control = Dialog.useDialogContext()

  const reasons: {reason: ShowLessReason; label: string}[] = [
    {reason: 'author', label: l`Not interested in this account`},
    {reason: 'topic', label: l`Not interested in this topic`},
    {reason: 'repetitive', label: l`I’ve seen this too often`},
    {reason: 'language', label: l`Wrong language`},
    {reason: 'lowQuality', label: l`Low quality or spam`},
  ]

  const onSelect = (reason: ShowLessReason) => {
    control.close(() => {
      state.sendUnspecced({type: 'showLess', reason})
      ax.metric('post:showLessReason', {
        uri: state.uri,
        authorDid: state.authorDid,
        reason,
        feedDescriptor: state.feedDescriptor,
      })
      Toast.show(l({message: 'Thanks for letting us know', context: 'toast'}))
    })
  }

  return (
    <Dialog.ScrollableInner
      label={l`Why do you want to see less like this?`}
      style={web({maxWidth: 400})}>
      <View style={[a.gap_xs, a.pb_lg]}>
        <Text
          role="heading"
          style={[a.text_2xl, a.font_bold, a.leading_tight, web(a.pr_4xl)]}>
          <Trans>Why do you want to see less like this?</Trans>
        </Text>
        <Text style={[a.text_md, a.leading_snug, t.atoms.text_contrast_medium]}>
          <Trans>
            Your feedback has been sent. Telling us why is optional, but it
            helps us improve your feed.
          </Trans>
        </Text>
      </View>
      <View style={[a.gap_sm]}>
        {reasons.map(({reason, label}) => (
          <Button
            key={reason}
            testID={`showLessReason-${reason}`}
            label={label}
            color="secondary"
            size="large"
            onPress={() => onSelect(reason)}>
            <ButtonText>{label}</ButtonText>
          </Button>
        ))}
      </View>
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}
