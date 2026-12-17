import {useState} from 'react'
import {View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, web} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as Toggle from '#/components/forms/Toggle'
import {Text} from '#/components/Typography'
import {EndDatePicker} from '#/features/polls/EndDatePicker'
import {
  DAY,
  HOUR,
  MINUTE,
  POLL_DEFAULT_DURATION,
  POLL_DURATIONS,
  type PollEnd,
} from '#/features/polls/state'

const CUSTOM = 'custom'

/** A preset poll length in hours or days, e.g. "4 hours" or "1 day". */
export function formatPollDuration(duration: number) {
  return duration < DAY
    ? plural(duration / HOUR, {one: '# hour', other: '# hours'})
    : plural(duration / DAY, {one: '# day', other: '# days'})
}

export function PollDurationDialog({
  control,
  end,
  onChangeEnd,
}: {
  control: Dialog.DialogControlProps
  end: PollEnd
  onChangeEnd: (end: PollEnd) => void
}) {
  return (
    <Dialog.Outer control={control} nativeOptions={{preventExpansion: true}}>
      <Dialog.Handle />
      <DialogInner
        control={control}
        initialEnd={end}
        onChangeEnd={onChangeEnd}
      />
    </Dialog.Outer>
  )
}

function DialogInner({
  control,
  initialEnd,
  onChangeEnd,
}: {
  control: Dialog.DialogControlProps
  initialEnd: PollEnd
  onChangeEnd: (end: PollEnd) => void
}) {
  const {t: l} = useLingui()
  // Fixed when the dialog opens, so the picker's minimum doesn't move
  const [openedAt] = useState(Date.now)
  // The pickers choose whole minutes, so the earliest is the next one
  const earliest = Math.floor(openedAt / MINUTE) * MINUTE + MINUTE
  const [isCustom, setIsCustom] = useState('endsAt' in initialEnd)
  const [duration, setDuration] = useState(
    'duration' in initialEnd ? initialEnd.duration : POLL_DEFAULT_DURATION,
  )
  /*
   * Unset until the user picks a time, so it starts from the chosen preset. A
   * saved time that has since passed starts at the earliest allowed.
   */
  const [pickedDate, setPickedDate] = useState(() =>
    'endsAt' in initialEnd
      ? new Date(Math.max(new Date(initialEnd.endsAt).getTime(), earliest))
      : undefined,
  )
  const customDate =
    pickedDate ?? new Date(Math.ceil((openedAt + duration) / MINUTE) * MINUTE)
  const [customError, setCustomError] = useState<'past' | 'skipped'>()

  const onDone = () => {
    let end: PollEnd
    if (isCustom) {
      if (customError === 'skipped') return
      // Time may have passed while the dialog was open
      if (customDate.getTime() <= Date.now()) {
        setCustomError('past')
        return
      }
      end = {endsAt: customDate.toISOString()}
    } else {
      end = {duration}
    }
    control.close(() => onChangeEnd(end))
  }

  return (
    <Dialog.ScrollableInner
      label={l`Poll duration`}
      style={web({maxWidth: 400})}>
      <View style={[a.gap_lg]}>
        <Text style={[a.text_xl, a.font_semi_bold]}>
          <Trans>Poll duration</Trans>
        </Text>
        <Toggle.Group
          type="radio"
          label={l`Poll duration`}
          values={[isCustom ? CUSTOM : String(duration)]}
          onChange={([value]) => {
            setCustomError(undefined)
            if (value === CUSTOM) {
              setIsCustom(true)
            } else {
              setIsCustom(false)
              setDuration(Number(value))
            }
          }}>
          <View style={[a.gap_sm]}>
            {POLL_DURATIONS.map(option => {
              const label = formatPollDuration(option)
              return (
                <Toggle.Item
                  key={option}
                  highlightRow
                  name={String(option)}
                  label={label}>
                  {({selected}) => (
                    <Toggle.RadioWithLabel label={label} selected={selected} />
                  )}
                </Toggle.Item>
              )
            })}
            <Toggle.Item
              highlightRow
              name={CUSTOM}
              label={l`Custom date and time`}>
              {({selected}) => (
                <Toggle.RadioWithLabel
                  label={l`Custom date and time`}
                  selected={selected}
                />
              )}
            </Toggle.Item>
          </View>
        </Toggle.Group>
        {isCustom && (
          <EndDatePicker
            value={customDate}
            onChange={(date, {skipped} = {}) => {
              setPickedDate(date)
              // Android's time dialog has no minimum, so flag a past time now
              setCustomError(
                skipped
                  ? 'skipped'
                  : date.getTime() <= Date.now()
                    ? 'past'
                    : undefined,
              )
            }}
            minimumDate={new Date(earliest)}
          />
        )}
        {customError === 'past' && (
          <Admonition type="error">
            <Trans>Choose a time in the future.</Trans>
          </Admonition>
        )}
        {customError === 'skipped' && (
          <Admonition type="error">
            <Trans>
              That time doesn’t exist in your time zone because of a clock
              change. Choose another time.
            </Trans>
          </Admonition>
        )}
        <Button
          testID="pollDurationDoneBtn"
          label={l`Save poll duration`}
          size="large"
          color="primary"
          onPress={onDone}>
          <ButtonText>
            <Trans>Done</Trans>
          </ButtonText>
        </Button>
      </View>
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}
