export type EndDatePickerProps = {
  value: Date
  /**
   * `skipped` is set when the entered local time doesn't exist, such as one
   * inside a daylight saving gap, and `date` is the time it was moved to.
   */
  onChange: (date: Date, options?: {skipped?: boolean}) => void
  minimumDate: Date
}
