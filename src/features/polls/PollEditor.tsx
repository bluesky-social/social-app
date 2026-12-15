import {useState} from 'react'
import {View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'
import {countGraphemes, splitGraphemes} from 'unicode-segmenter/grapheme'

import {isIMEComposing} from '#/lib/ime'
import {textInputWebEmitter} from '#/view/com/composer/text-input/textInputWebEmitter'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as TextField from '#/components/forms/TextField'
import {PlusSmall_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import * as Prompt from '#/components/Prompt'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {
  hasPollContent,
  hasVisibleText,
  isPollValid,
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
  POLL_OPTION_MAX_GRAPHEMES,
  type PollDraft,
  type PollOptionDraft,
} from '#/features/polls/state'

/**
 * Editable poll card shown below the post text in the composer.
 */
export function PollEditor({
  poll,
  hasQuestion,
  onAddOption,
  onRemoveOption,
  onChangeOption,
  onRemove,
}: {
  poll: PollDraft
  /** Also focuses the first option on mount, since the question is done. */
  hasQuestion: boolean
  onAddOption: () => void
  onRemoveOption: (optionId: string) => void
  onChangeOption: (optionId: string, text: string) => void
  onRemove: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const removePromptControl = Prompt.usePromptControl()
  const canRemoveOption = poll.options.length > POLL_MIN_OPTIONS
  const [initialOptionIds] = useState(
    () => new Set(poll.options.map(o => o.id)),
  )
  const [focusedOptionId, setFocusedOptionId] = useState<string | null>(null)
  const focusedIndex = poll.options.findIndex(o => o.id === focusedOptionId)

  const error = (() => {
    if (!hasPollContent(poll)) return
    const isEditing = focusedIndex !== -1
    if (!hasQuestion && (!isEditing || isPollValid(poll))) {
      return l`Add a question to your poll.`
    }
    // Skip the focused option and those after it, which haven't been reached
    const reached = isEditing
      ? poll.options.slice(0, focusedIndex)
      : poll.options
    if (reached.some(o => !hasVisibleText(o.text))) {
      return l`Every poll option needs text.`
    }
  })()

  return (
    <View
      testID="pollEditor"
      style={[
        a.mt_md,
        a.p_md,
        a.gap_sm,
        a.rounded_md,
        a.border,
        t.atoms.border_contrast_low,
      ]}>
      <View style={[a.flex_row, a.align_center, a.justify_between]}>
        {/* Static until the duration picker lands */}
        <Text style={[a.flex_1, a.text_sm, t.atoms.text_contrast_medium]}>
          <Trans>
            Poll ends in{' '}
            <Text style={[a.text_sm, a.font_semi_bold, t.atoms.text]}>
              1 day
            </Text>
          </Trans>
        </Text>
        <Button
          testID="removePollBtn"
          label={l`Remove poll`}
          size="small"
          color="secondary"
          shape="round"
          onPress={() => {
            if (hasPollContent(poll)) {
              removePromptControl.open()
            } else {
              onRemove()
            }
          }}>
          <ButtonIcon icon={XIcon} />
        </Button>
      </View>

      {poll.options.map((option, index) => (
        <PollOptionRow
          key={option.id}
          option={option}
          position={index + 1}
          canRemove={canRemoveOption}
          // Options added after mount came from "Add option"
          autoFocus={
            initialOptionIds.has(option.id) ? hasQuestion && index === 0 : true
          }
          onChangeText={text => onChangeOption(option.id, text)}
          onRemove={() => {
            // The row unmounts without a blur, so clear its focus here
            setFocusedOptionId(id => (id === option.id ? null : id))
            onRemoveOption(option.id)
          }}
          onFocus={() => setFocusedOptionId(option.id)}
          onBlur={() =>
            setFocusedOptionId(id => (id === option.id ? null : id))
          }
        />
      ))}

      {poll.options.length < POLL_MAX_OPTIONS && (
        <Button
          testID="addPollOptionBtn"
          label={l`Add poll option`}
          size="small"
          color="primary_subtle"
          onPress={onAddOption}>
          <ButtonIcon icon={PlusIcon} />
          <ButtonText>
            <Trans>Add option</Trans>
          </ButtonText>
        </Button>
      )}

      {error && <Admonition type="error">{error}</Admonition>}

      <Prompt.Basic
        control={removePromptControl}
        title={l`Remove poll?`}
        description={l`This will remove the poll from your post. Your post text won’t be affected.`}
        confirmButtonCta={l`Remove poll`}
        confirmButtonColor="negative"
        onConfirm={onRemove}
      />
    </View>
  )
}

function PollOptionRow({
  option,
  position,
  canRemove,
  autoFocus,
  onChangeText,
  onRemove,
  onFocus,
  onBlur,
}: {
  option: PollOptionDraft
  /** 1-based, for labels. */
  position: number
  canRemove: boolean
  autoFocus: boolean
  onChangeText: (text: string) => void
  onRemove: () => void
  onFocus: () => void
  onBlur: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const remaining = POLL_OPTION_MAX_GRAPHEMES - countGraphemes(option.text)

  return (
    <View style={[a.flex_row, a.align_center, a.gap_xs]}>
      <View style={[a.flex_1]}>
        <TextField.Root>
          <TextField.Input
            testID={`pollOptionInput-${position}`}
            label={l`Poll option ${position}`}
            placeholder={l`Option ${position}`}
            value={option.text}
            autoFocus={autoFocus}
            onChangeText={text => onChangeText(truncateOption(text))}
            onFocus={onFocus}
            onBlur={onBlur}
            onKeyPress={
              IS_WEB
                ? e => {
                    // Match the post text field's publish shortcut
                    const event = e.nativeEvent as unknown as KeyboardEvent
                    if (isIMEComposing(event)) return
                    if (
                      event.key === 'Enter' &&
                      (event.metaKey || event.ctrlKey)
                    ) {
                      textInputWebEmitter.emit('publish')
                    }
                  }
                : undefined
            }
          />
          {option.text.length > 0 && (
            <TextField.SuffixText
              label={plural(remaining, {
                one: '# character left',
                other: '# characters left',
              })}
              style={[
                t.atoms.text_contrast_low,
                {fontVariant: ['tabular-nums']},
              ]}>
              {remaining}
            </TextField.SuffixText>
          )}
        </TextField.Root>
      </View>
      {canRemove && (
        <Button
          testID={`removePollOptionBtn-${position}`}
          label={l`Remove option ${position}`}
          size="small"
          color="secondary"
          variant="ghost"
          shape="round"
          onPress={onRemove}>
          <ButtonIcon icon={TrashIcon} />
        </Button>
      )}
    </View>
  )
}

/** Cuts by characters, so an emoji counts as one and is never split. */
function truncateOption(text: string) {
  const graphemes = Array.from(splitGraphemes(text))
  if (graphemes.length <= POLL_OPTION_MAX_GRAPHEMES) return text
  return graphemes.slice(0, POLL_OPTION_MAX_GRAPHEMES).join('')
}
