import {useState} from 'react'
import {View} from 'react-native'
import {getCalendars} from 'expo-localization'
import {DateTimePicker} from '@expo/ui/community/datetime-picker'
import {useLingui} from '@lingui/react/macro'

import {formatDateTime} from '#/lib/strings/time'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {type EndDatePickerProps} from '#/features/polls/EndDatePicker/types'

/**
 * Date and time buttons for a poll's custom end time. Android has no combined
 * date and time picker, so each button opens its own system dialog.
 */
export function EndDatePicker({
  value,
  onChange,
  minimumDate,
  maximumDate,
}: EndDatePickerProps) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const [mode, setMode] = useState<'date' | 'time' | null>(null)
  const dateText = i18n.date(value, {dateStyle: 'medium'})
  // Follows the device's 12 or 24-hour setting, as the time dialog does
  const timeText = formatDateTime(i18n, value, {timeStyle: 'short'})

  return (
    <View style={[a.flex_row, a.gap_sm]}>
      <Button
        testID="pollEndDateBtn"
        label={l`End date: ${dateText}`}
        accessibilityHint={l`Opens a date picker`}
        size="large"
        color="secondary"
        style={[a.flex_1]}
        onPress={() => setMode('date')}>
        <ButtonText>{dateText}</ButtonText>
      </Button>
      <Button
        testID="pollEndTimeBtn"
        label={l`End time: ${timeText}`}
        accessibilityHint={l`Opens a time picker`}
        size="large"
        color="secondary"
        style={[a.flex_1]}
        onPress={() => setMode('time')}>
        <ButtonText>{timeText}</ButtonText>
      </Button>
      {mode && (
        <DateTimePicker
          value={value}
          mode={mode}
          is24Hour={getCalendars()[0]?.uses24hourClock ?? undefined}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          themeVariant={t.scheme}
          onValueChange={(_event, date) => {
            setMode(null)
            onChange(date)
          }}
          onDismiss={() => setMode(null)}
        />
      )}
    </View>
  )
}
