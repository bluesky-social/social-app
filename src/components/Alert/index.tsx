import {Alert as RNAlert, type AlertButton as RNAlertButton} from 'react-native'

import {type AlertOptions} from './types'

export type {AlertButton, AlertOptions} from './types'

/**
 * Shows a native alert. Safe to call from anywhere, including outside React.
 *
 * On iOS this is a `UIAlertController`, presented over whatever is on top,
 * including native sheets.
 */
export function show({title, message, confirm, cancel}: AlertOptions) {
  const buttons: RNAlertButton[] = []
  if (cancel) {
    buttons.push({text: cancel.label, style: 'cancel', onPress: cancel.onPress})
  }
  buttons.push({text: confirm.label, onPress: confirm.onPress})
  RNAlert.alert(title, message, buttons)
}

/**
 * Renders alerts queued by `show()`. Only does anything on Android, but mount
 * it once at the app root on all native platforms.
 */
export function AlertOutlet() {
  return null
}
