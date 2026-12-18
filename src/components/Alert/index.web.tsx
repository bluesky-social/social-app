import {type AlertOptions} from './types'

export type {AlertButton, AlertOptions} from './types'

export function show({title, message, confirm, cancel}: AlertOptions) {
  const text = [title, message].filter(Boolean).join('\n')

  if (!cancel) {
    window.alert(text)
    confirm.onPress?.()
    return
  }

  if (window.confirm(text)) {
    confirm.onPress?.()
  } else {
    cancel.onPress?.()
  }
}

export function AlertOutlet() {
  return null
}
