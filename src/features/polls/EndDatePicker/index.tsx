import {DateTimePicker} from '@expo/ui/community/datetime-picker'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {toAppleLocale} from '#/components/forms/DateField/utils'
import {type EndDatePickerProps} from '#/features/polls/EndDatePicker/types'

/**
 * Date and time wheel for a poll's custom end time.
 */
export function EndDatePicker({
  value,
  onChange,
  minimumDate,
  maximumDate,
}: EndDatePickerProps) {
  const t = useTheme()
  const {i18n} = useLingui()
  return (
    <DateTimePicker
      testID="pollEndDatePicker"
      style={[a.w_full]}
      value={value}
      onValueChange={(_event, date) => onChange(date)}
      mode="datetime"
      display="spinner"
      minimumDate={minimumDate}
      maximumDate={maximumDate}
      themeVariant={t.scheme}
      locale={toAppleLocale(i18n.locale)}
    />
  )
}
