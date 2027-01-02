export type AlertButton = {
  label: string
  onPress?: () => void
}

export type AlertOptions = {
  title: string
  message?: string
  confirm: AlertButton
  /**
   * Also called when the alert is dismissed without pressing a button, e.g.
   * by tapping outside it or pressing back on Android.
   */
  cancel?: AlertButton
}
