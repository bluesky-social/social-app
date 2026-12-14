import {useState} from 'react'
import {View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, web} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as Toggle from '#/components/forms/Toggle'
import {ChevronLeft_Stroke2_Corner0_Rounded as ChevronLeftIcon} from '#/components/icons/Chevron'
import {Text} from '#/components/Typography'
import {EndDatePicker} from '#/features/polls/EndDatePicker'
import {
  DAY,
  HOUR,
  isPollEndDateValid,
  MINUTE,
  POLL_DEFAULT_DURATION,
  POLL_DURATIONS,
  POLL_MAX_DURATION,
  POLL_MIN_DURATION,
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
  // The custom range is fixed when the dialog opens, so the picker's bounds don't move
  const [openedAt] = useState(Date.now)
  const [isCustom, setIsCustom] = useState('endsAt' in initialEnd)
  // Kept while the custom picker shows, so "Show all durations" restores it
  const [duration, setDuration] = useState(
    'duration' in initialEnd ? initialEnd.duration : POLL_DEFAULT_DURATION,
  )
  // Unset until the user picks a time, so it starts from the chosen preset
  const [pickedDate, setPickedDate] = useState(() =>
    'endsAt' in initialEnd ? new Date(initialEnd.endsAt) : undefined,
  )
  const customDate =
    pickedDate ?? new Date(Math.ceil((openedAt + duration) / MINUTE) * MINUTE)
  const [isCustomInvalid, setIsCustomInvalid] = useState(false)

  const onDone = () => {
    let end: PollEnd
    if (isCustom) {
      /*
       * Checked against the same range as the picker, so its earliest time
       * stays valid. Android's time dialog has no range of its own.
       */
      if (!isPollEndDateValid(customDate, openedAt)) {
        setIsCustomInvalid(true)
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
        {isCustom ? (
          <>
            <Button
              testID="pollShowDurationsBtn"
              label={l`Show all durations`}
              size="small"
              color="secondary"
              style={[a.self_start]}
              onPress={() => {
                setIsCustom(false)
                setIsCustomInvalid(false)
              }}>
              <ButtonIcon icon={ChevronLeftIcon} />
              <ButtonText>
                <Trans>Show all durations</Trans>
              </ButtonText>
            </Button>
            <EndDatePicker
              value={customDate}
              onChange={date => {
                setPickedDate(date)
                setIsCustomInvalid(false)
              }}
              minimumDate={new Date(openedAt + POLL_MIN_DURATION)}
              maximumDate={new Date(openedAt + POLL_MAX_DURATION)}
            />
          </>
        ) : (
          <Toggle.Group
            type="radio"
            label={l`Poll duration`}
            values={[String(duration)]}
            onChange={([value]) => {
              if (value === CUSTOM) {
                setIsCustom(true)
              } else {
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
                      <Toggle.RadioWithLabel
                        label={label}
                        selected={selected}
                      />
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
        )}
        {isCustomInvalid && (
          <Admonition type="error">
            <Trans>Choose a time between 5 minutes and 7 days from now.</Trans>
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
