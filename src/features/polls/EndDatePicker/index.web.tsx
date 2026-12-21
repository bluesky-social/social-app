import {StyleSheet, type TextInput, type TextInputProps} from 'react-native'
// @ts-expect-error untyped
import {unstable_createElement} from 'react-native-web'
import {useLingui} from '@lingui/react/macro'

import * as TextField from '#/components/forms/TextField'
import {CalendarDays_Stroke2_Corner0_Rounded as CalendarDays} from '#/components/icons/CalendarDays'
import {type EndDatePickerProps} from '#/features/polls/EndDatePicker/types'

/** Renders a DOM element, converting React Native styles */
const createElement = unstable_createElement as (
  type: string,
  props: object,
) => React.ReactElement

function InputBase({
  accessibilityLabel,
  testID,
  value,
  onChange,
  onFocus,
  onBlur,
  min,
  max,
  style,
}: TextInputProps &
  Pick<React.InputHTMLAttributes<HTMLInputElement>, 'min' | 'max'>) {
  return createElement('input', {
    type: 'datetime-local',
    'aria-label': accessibilityLabel,
    testID,
    value,
    onChange,
    onFocus,
    onBlur,
    min,
    max,
    style: [StyleSheet.flatten(style), {background: 'transparent', border: 0}],
  })
}

const Input = TextField.createInput(InputBase as unknown as typeof TextInput)

/** The `YYYY-MM-DDTHH:mm` local time a datetime-local input expects */
function toInputValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  // The input clears itself unless the year has at least four digits
  const year = String(date.getFullYear()).padStart(4, '0')
  return `${year}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * The browser's date and time input, for a poll's custom end time.
 */
export function EndDatePicker({
  value,
  onChange,
  minimumDate,
}: EndDatePickerProps) {
  const {t: l} = useLingui()
  return (
    <TextField.Root>
      <TextField.Icon icon={CalendarDays} />
      <Input
        testID="pollEndDateInput"
        label={l`Poll end date and time`}
        value={toInputValue(value)}
        min={toInputValue(minimumDate)}
        // @ts-expect-error a DOM change event, since this is an <input>
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          // Without an offset, the input's value parses as local time
          const date = new Date(e.target.value)
          if (Number.isNaN(date.getTime())) return
          // A time in a daylight saving gap parses as a different time
          onChange(date, {skipped: toInputValue(date) !== e.target.value})
        }}
      />
    </TextField.Root>
  )
}
