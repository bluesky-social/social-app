import {Fragment, useEffect, useEffectEvent, useRef, useState} from 'react'
import {AccessibilityInfo, View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'
import {countGraphemes, splitGraphemes} from 'unicode-segmenter/grapheme'

import {isIMEComposing} from '#/lib/ime'
import {formatDateTime} from '#/lib/strings/time'
import {useA11y} from '#/state/a11y'
import {textInputWebEmitter} from '#/view/com/composer/text-input/textInputWebEmitter'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {SortableList} from '#/components/DraggableList'
import * as TextField from '#/components/forms/TextField'
import {ChevronBottom_Stroke2_Corner0_Rounded as ChevronDownIcon} from '#/components/icons/Chevron'
import {DotGrid2x3_Stroke2_Corner0_Rounded as GripIcon} from '#/components/icons/DotGrid'
import {PlusSmall_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import * as Prompt from '#/components/Prompt'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {PollColorBar} from '#/features/polls/PollColorBar'
import {
  formatPollDuration,
  PollDurationDialog,
} from '#/features/polls/PollDurationDialog'
import {
  hasPollContent,
  hasVisibleText,
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
  POLL_OPTION_MAX_GRAPHEMES,
  type PollDraft,
  type PollEnd,
  type PollOptionDraft,
} from '#/features/polls/state'
import {
  compositeColor,
  getPollThemeColors,
  getPollThemeShades,
  type PollTheme,
  withContrast,
} from '#/features/polls/themes'
import {useHasPollEndPassed} from '#/features/polls/useHasPollEndPassed'

/**
 * Editable poll card shown below the post text in the composer.
 */
export function PollEditor({
  poll,
  hasQuestion,
  questionErrorKey = 0,
  onErrorShown,
  onAddOption,
  onRemoveOption,
  onChangeOption,
  onReorderOptions,
  onChangeEnd,
  onChangeTheme,
  onRemove,
  onFocus,
}: {
  poll: PollDraft
  /** Also focuses the first option on mount, since the question is done. */
  hasQuestion: boolean
  /**
   * Counts attempts to post without a question. Each attempt after this poll
   * was added shows the error and reveals it again.
   */
  questionErrorKey?: number
  /** Called with the error once it renders, so it can be scrolled into view. */
  onErrorShown?: (errorView: React.ComponentRef<typeof View>) => void
  onAddOption: () => void
  onRemoveOption: (optionId: string) => void
  onChangeOption: (optionId: string, text: string) => void
  onReorderOptions: (optionIds: string[]) => void
  onChangeEnd: (end: PollEnd) => void
  onChangeTheme: (theme: PollTheme) => void
  onRemove: () => void
  /** Called when an option field gains focus. */
  onFocus?: () => void
}) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const removePromptControl = Prompt.usePromptControl()
  const durationControl = Dialog.useDialogControl()
  const hasEndPassed = useHasPollEndPassed(poll.end)
  const isLight = t.name === 'light'
  const themeColors = getPollThemeColors(poll.theme)
  /*
   * The card keeps the standard colors; the theme shows on the option text,
   * the Add option pill and the swatches
   */
  const themeLine = themeColors
    ? getPollThemeShades(themeColors, isLight).line
    : undefined
  /** The palette suits the card; option fields need it adjusted to stay readable. */
  const themeText =
    themeLine && withContrast(themeLine, t.atoms.bg_contrast_50.backgroundColor)
  /** The pastel pills suit light mode; darker modes use a wash of the color. */
  const themeButton = themeColors &&
    themeLine && {
      bg: isLight
        ? themeColors.buttonBg
        : compositeColor(themeColors.strong, 0.2, t.atoms.bg.backgroundColor),
      bgPressed: isLight
        ? themeColors.buttonBgPressed
        : compositeColor(themeColors.strong, 0.28, t.atoms.bg.backgroundColor),
    }
  const themeButtonText =
    themeButton && themeLine && withContrast(themeLine, themeButton.bg)
  // One empty option at a time, so blank rows can't pile up
  const canAddOption = !poll.options.some(o => !hasVisibleText(o.text))
  /** Faded like the default button's disabled text, which sits near 1.5:1. */
  const themeAddOptionText =
    themeButton &&
    themeButtonText &&
    (canAddOption
      ? themeButtonText
      : compositeColor(themeButtonText, 0.3, themeButton.bg))
  const endLabel =
    'duration' in poll.end
      ? l`Poll ends in ${formatPollDuration(poll.end.duration)}`
      : l`Poll ends ${formatDateTime(i18n, poll.end.endsAt, {
          dateStyle: 'medium',
          timeStyle: 'short',
        })}`
  const {screenReaderEnabled} = useA11y()
  const canRemoveOption = poll.options.length > POLL_MIN_OPTIONS
  const [knownOptionIds, setKnownOptionIds] = useState(
    () => new Set(poll.options.map(o => o.id)),
  )
  /*
   * Only the option that should take focus, i.e. the first one when the
   * question is already written, or one just added. Cleared once it's focused,
   * so rows that remount (e.g. when a screen reader turns on) don't steal focus.
   */
  const [autoFocusId, setAutoFocusId] = useState(() =>
    hasQuestion ? poll.options[0]?.id : undefined,
  )
  const addedOption = poll.options.find(o => !knownOptionIds.has(o.id))
  if (addedOption) {
    setKnownOptionIds(new Set(poll.options.map(o => o.id)))
    setAutoFocusId(addedOption.id)
  }
  const [focusedOptionId, setFocusedOptionId] = useState<string | null>(null)
  // Swapping lists remounts the inputs without a blur, so forget the focus
  const [wasScreenReaderEnabled, setWasScreenReaderEnabled] =
    useState(screenReaderEnabled)
  if (wasScreenReaderEnabled !== screenReaderEnabled) {
    setWasScreenReaderEnabled(screenReaderEnabled)
    setFocusedOptionId(null)
  }
  const focusedIndex = poll.options.findIndex(o => o.id === focusedOptionId)
  const [rowHeights, setRowHeights] = useState<Record<string, number>>({})
  const measuredHeights = poll.options.flatMap(o => rowHeights[o.id] ?? [])
  // The list needs one height for every row, so fit the tallest
  const rowHeight = measuredHeights.length ? Math.max(...measuredHeights) : 56

  /** Moves an option one place, for screen reader actions. */
  const moveOption = (optionId: string, offset: -1 | 1) => {
    const ids = poll.options.map(o => o.id)
    const from = ids.indexOf(optionId)
    const to = from + offset
    if (to < 0 || to >= ids.length) return
    ids.splice(from, 1)
    ids.splice(to, 0, optionId)
    onReorderOptions(ids)
    AccessibilityInfo.announceForAccessibility(l`Moved to position ${to + 1}`)
  }

  const renderOption = (
    option: PollOptionDraft,
    dragHandle: React.ReactNode,
  ) => {
    const index = poll.options.indexOf(option)
    return (
      <PollOptionRow
        option={option}
        position={index + 1}
        canRemove={canRemoveOption}
        dragHandle={dragHandle}
        textColor={themeText}
        autoFocus={option.id === autoFocusId}
        onChangeText={text => onChangeOption(option.id, text)}
        onRemove={() => onRemoveOption(option.id)}
        onMove={offset => moveOption(option.id, offset)}
        onFocus={() => {
          setFocusedOptionId(option.id)
          setAutoFocusId(id => (id === option.id ? undefined : id))
          onFocus?.()
        }}
        onBlur={() => setFocusedOptionId(id => (id === option.id ? null : id))}
        onMeasure={height =>
          setRowHeights(prev =>
            prev[option.id] === height ? prev : {...prev, [option.id]: height},
          )
        }
      />
    )
  }

  /** Attempts made before this poll was added don't count against it. */
  const [mountErrorKey] = useState(questionErrorKey)
  const hasQuestionError = questionErrorKey > mountErrorKey

  const error = (() => {
    if (hasEndPassed) {
      return l`This poll’s end time has passed. Choose a new one.`
    }
    if (hasQuestionError && !hasQuestion) {
      return l`Add a question to your poll.`
    }
    if (!hasPollContent(poll)) return
    const isEditing = focusedIndex !== -1
    // Skip the focused option and those after it, which haven't been reached
    const reached = isEditing
      ? poll.options.slice(0, focusedIndex)
      : poll.options
    if (reached.some(o => !hasVisibleText(o.text))) {
      return l`Every poll option needs text.`
    }
  })()

  const errorRef = useRef<React.ComponentRef<typeof View>>(null)
  const revealError = useEffectEvent((message: string) => {
    if (errorRef.current) onErrorShown?.(errorRef.current)
    AccessibilityInfo.announceForAccessibility(message)
  })
  // Each attempt to post without a question reveals the error, even if it's showing
  useEffect(() => {
    if (hasQuestionError) revealError(l`Add a question to your poll.`)
  }, [hasQuestionError, questionErrorKey, l])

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
        <Button
          testID="pollDurationBtn"
          label={endLabel}
          accessibilityHint={l`Opens the poll duration picker`}
          size="tiny"
          variant="ghost"
          color="secondary"
          // Lines the text up with the option rows; the padding is only for the press highlight
          style={{marginLeft: -10}}
          onPress={() => durationControl.open()}>
          <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
            {'duration' in poll.end ? (
              <Trans>
                Poll ends in{' '}
                <Text style={[a.text_sm, a.font_semi_bold, t.atoms.text]}>
                  {formatPollDuration(poll.end.duration)}
                </Text>
              </Trans>
            ) : (
              <Trans>
                Poll ends{' '}
                <Text style={[a.text_sm, a.font_semi_bold, t.atoms.text]}>
                  {formatDateTime(i18n, poll.end.endsAt, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </Text>
              </Trans>
            )}
          </Text>
          <ButtonIcon icon={ChevronDownIcon} size="xs" />
        </Button>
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

      {/*
       * Rows split the gap above and below them, so a lifted row looks even.
       * Pull the siblings back in by the outer halves.
       */}
      <View style={{marginVertical: -a.gap_xs.gap}}>
        {/* Screen readers follow the view tree, where native drag rows are out of order */}
        {screenReaderEnabled ? (
          poll.options.map(option => (
            <Fragment key={option.id}>
              {renderOption(
                option,
                <View style={[a.px_sm, a.py_md]}>
                  <GripIcon
                    size="lg"
                    fill={t.atoms.text_contrast_medium.color}
                  />
                </View>,
              )}
            </Fragment>
          ))
        ) : (
          <SortableList
            data={poll.options}
            keyExtractor={option => option.id}
            itemHeight={rowHeight}
            onReorder={options => onReorderOptions(options.map(o => o.id))}
            renderItem={(option, dragHandle) => (
              // Fills the slot, which is the tallest row's height
              <View style={[a.flex_1, t.atoms.bg]}>
                {/* Out of the slot's layout, so the row measures its own height */}
                <View style={[a.absolute, {top: 0, left: 0, right: 0}]}>
                  {renderOption(option, dragHandle)}
                </View>
              </View>
            )}
          />
        )}
      </View>

      {poll.options.length < POLL_MAX_OPTIONS && (
        <Button
          testID="addPollOptionBtn"
          label={l`Add poll option`}
          size="small"
          color="primary_subtle"
          disabled={!canAddOption}
          style={themeButton && {backgroundColor: themeButton.bg}}
          hoverStyle={
            themeButton &&
            canAddOption && {backgroundColor: themeButton.bgPressed}
          }
          onPress={onAddOption}>
          {themeAddOptionText ? (
            // ButtonIcon only takes the button's own color
            <PlusIcon size="sm" fill={themeAddOptionText} />
          ) : (
            <ButtonIcon icon={PlusIcon} />
          )}
          <ButtonText style={themeAddOptionText && {color: themeAddOptionText}}>
            <Trans>Add option</Trans>
          </ButtonText>
        </Button>
      )}

      <PollColorBar value={poll.theme} onChange={onChangeTheme} />

      {error && (
        <View ref={errorRef}>
          <Admonition type="error">{error}</Admonition>
        </View>
      )}

      <PollDurationDialog
        control={durationControl}
        end={poll.end}
        onChangeEnd={onChangeEnd}
      />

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
  dragHandle,
  textColor,
  autoFocus,
  onChangeText,
  onRemove,
  onMove,
  onFocus,
  onBlur,
  onMeasure,
}: {
  option: PollOptionDraft
  /** 1-based, for labels. */
  position: number
  canRemove: boolean
  dragHandle: React.ReactNode
  /** The theme's text color; the default text color when unset. */
  textColor?: string
  autoFocus: boolean
  onChangeText: (text: string) => void
  onRemove: () => void
  /** Moves the option one place; does nothing past either end. */
  onMove: (offset: -1 | 1) => void
  onFocus: () => void
  onBlur: () => void
  /** Reports the row's height, including its half of the gaps around it. */
  onMeasure: (height: number) => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const remaining = POLL_OPTION_MAX_GRAPHEMES - countGraphemes(option.text)

  return (
    <View
      style={[a.flex_row, a.align_center, a.gap_xs, a.py_xs, t.atoms.bg]}
      onLayout={e => onMeasure(Math.ceil(e.nativeEvent.layout.height))}>
      {IS_WEB ? (
        // Web has no accessibility actions, so the handle is pointer-only
        <View testID={`pollOptionReorder-${position}`}>{dragHandle}</View>
      ) : (
        <View
          testID={`pollOptionReorder-${position}`}
          accessible
          accessibilityLabel={l`Reorder option ${position}`}
          accessibilityHint={l`Changes where this option appears in the poll`}
          // Fixed, since iOS keeps showing a view's old actions after they change
          accessibilityActions={[
            {name: 'moveUp', label: l`Move up`},
            {name: 'moveDown', label: l`Move down`},
          ]}
          onAccessibilityAction={e => {
            if (e.nativeEvent.actionName === 'moveUp') onMove(-1)
            if (e.nativeEvent.actionName === 'moveDown') onMove(1)
          }}>
          {dragHandle}
        </View>
      )}
      <View style={[a.flex_1]}>
        <TextField.Root>
          <TextField.Input
            testID={`pollOptionInput-${position}`}
            label={l`Poll option ${position}`}
            placeholder={l`Option ${position}`}
            value={option.text}
            style={textColor && {color: textColor}}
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
