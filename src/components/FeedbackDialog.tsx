import {useState} from 'react'
import {View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'
import {useMutation} from '@tanstack/react-query'

import {logger} from '#/logger'
import {Sentry} from '#/logger/sentry/lib'
import {useSession} from '#/state/session'
import {atoms as a, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'

const MAX_FEEDBACK_LENGTH = 300

/** Shared feedback form. Callers own feature-specific fields and analytics. */
export function FeedbackDialog({
  control,
  source,
  title,
  description,
  tags,
  contexts,
  canSubmit = true,
  children,
  onSuccess,
  onClose,
  testID,
}: {
  control: Dialog.DialogControlProps
  /** Stable, untranslated identifier used to route feedback in Sentry. */
  source: string
  title: string
  description: string
  tags?: Record<string, string>
  contexts?: Record<string, Record<string, unknown>>
  /** Additional validation for caller-provided fields. */
  canSubmit?: boolean
  children?: (props: {isPending: boolean}) => React.ReactNode
  onSuccess?: (result: {feedbackLength: number}) => void
  onClose?: () => void
  testID?: string
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {currentAccount} = useSession()
  const [feedback, setFeedback] = useState('')

  const {mutate: onSubmit, isPending} = useMutation({
    mutationFn: (message: string) => {
      /*
       * `captureFeedback` is a no-op when Sentry is disabled, including in
       * development. Don't falsely report success in that case.
       */
      const enabled = Sentry.getClient()?.getOptions().enabled ?? false
      if (!enabled) {
        throw new Error('Sentry is disabled; feedback was not sent')
      }
      Sentry.captureFeedback(
        {name: currentAccount?.handle, message},
        {
          captureContext: {
            tags: {...tags, feedbackSource: source},
            contexts,
          },
        },
      )
      return Promise.resolve()
    },
    onSuccess: (_data, message) => {
      control.close(() => {
        onSuccess?.({feedbackLength: message.length})
        Toast.show(l`Thanks for your feedback!`)
      })
    },
    onError: error => {
      logger.error('Failed to send feedback', {source, safeMessage: error})
      Toast.show(l`Something went wrong, please try again.`, {type: 'error'})
    },
  })

  const remaining = MAX_FEEDBACK_LENGTH - feedback.length
  const isSubmitDisabled = !canSubmit || !feedback.trim() || isPending

  return (
    <Dialog.Outer
      control={control}
      testID={testID}
      nativeOptions={{preventExpansion: true}}
      onClose={() => {
        setFeedback('')
        onClose?.()
      }}>
      <Dialog.Handle />
      <Dialog.ScrollableInner label={title} style={web({maxWidth: 400})}>
        <View style={[a.gap_lg]}>
          <View style={[a.gap_xs]}>
            <Text style={[a.text_2xl, a.font_semi_bold]}>{title}</Text>
            <Text
              style={[a.text_md, a.leading_snug, t.atoms.text_contrast_high]}>
              {description}
            </Text>
          </View>
          {children?.({isPending})}
          <View style={[a.gap_xs]}>
            <Text
              accessibilityLabel={plural(remaining, {
                one: '# character remaining',
                other: '# characters remaining',
              })}
              accessibilityHint=""
              style={[
                a.text_sm,
                a.text_right,
                t.atoms.text_contrast_medium,
                {fontVariant: ['tabular-nums']},
              ]}>
              {remaining}
            </Text>
            <Dialog.Input
              testID="feedbackInput"
              multiline
              autoFocus
              numberOfLines={5}
              label={l`Share your thoughts…`}
              value={feedback}
              maxLength={MAX_FEEDBACK_LENGTH}
              editable={!isPending}
              onChangeText={value =>
                setFeedback(value.slice(0, MAX_FEEDBACK_LENGTH))
              }
            />
          </View>
          <View style={[a.gap_sm]}>
            <Button
              label={l`Submit`}
              size="large"
              color="primary"
              disabled={isSubmitDisabled}
              onPress={() => {
                if (!isSubmitDisabled) onSubmit(feedback.trim())
              }}>
              <ButtonText>
                <Trans>Submit feedback</Trans>
              </ButtonText>
            </Button>
            <Button
              label={l`Cancel`}
              size="large"
              color="secondary"
              onPress={() => control.close()}>
              <ButtonText>
                <Trans>Cancel</Trans>
              </ButtonText>
            </Button>
          </View>
        </View>
      </Dialog.ScrollableInner>
      <Dialog.Close />
    </Dialog.Outer>
  )
}
