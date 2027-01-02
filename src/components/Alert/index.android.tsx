import {useSyncExternalStore} from 'react'
import {type TextStyle} from 'react-native'
import {
  AlertDialog,
  Host,
  Text,
  TextButton,
  type TextProps,
} from '@expo/ui/jetpack-compose'
import {nanoid} from 'nanoid/non-secure'

import {atoms as a, useAlf} from '#/alf'
import {useMaterialTheme} from '#/alf/material'
import {normalizeTextStyles} from '#/alf/typography'
import {type AlertOptions} from './types'

export type {AlertButton, AlertOptions} from './types'

type QueuedAlert = AlertOptions & {id: string}

let queue: QueuedAlert[] = []
const listeners = new Set<() => void>()

function setQueue(next: QueuedAlert[]) {
  queue = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getCurrent() {
  return queue[0]
}

/**
 * Shows a Material 3 alert dialog. Safe to call from anywhere, including
 * outside React. Alerts shown while another is open are queued.
 */
export function show(options: AlertOptions) {
  setQueue([...queue, {...options, id: nanoid()}])
}

/**
 * The font, size, weight and leading our `Text` would use for these styles,
 * including the user's font family and scale settings, for a Compose `Text`.
 * Compose's `Text` doesn't inherit the text styles `AlertDialog` gives its
 * slots, so every slot needs one.
 */
function useComposeTextStyle(styles: TextStyle[]): TextProps['style'] {
  const {fonts, flags} = useAlf()
  const style = normalizeTextStyles(styles, {
    fontScale: fonts.scaleMultiplier,
    fontFamily: fonts.family,
    flags,
  })
  return {
    fontSize: style.fontSize,
    fontFamily: style.fontFamily,
    fontWeight: style.fontWeight as NonNullable<
      TextProps['style']
    >['fontWeight'],
    lineHeight: style.lineHeight,
  }
}

/**
 * Renders alerts queued by `show()`. Mount once at the app root.
 */
export function AlertOutlet() {
  const materialTheme = useMaterialTheme()
  // Material 3's headlineSmall, bodyMedium and labelLarge, in our font.
  const titleStyle = useComposeTextStyle([
    {fontSize: 24, lineHeight: 32 / 24, fontWeight: '400'},
  ])
  const messageStyle = useComposeTextStyle([
    {fontSize: 14, lineHeight: 20 / 14, fontWeight: '400'},
  ])
  const buttonStyle = useComposeTextStyle([
    {fontSize: 14, lineHeight: 20 / 14, fontWeight: '500'},
  ])
  const current = useSyncExternalStore(subscribe, getCurrent)

  if (!current) return null

  // A second tap can land before React unmounts the dialog, so check it's still open.
  const close = (callback?: () => void) => {
    if (queue[0] !== current) return
    setQueue(queue.slice(1))
    callback?.()
  }

  return (
    <Host key={current.id} {...materialTheme} style={a.absolute}>
      <AlertDialog onDismissRequest={() => close(current.cancel?.onPress)}>
        <AlertDialog.Title>
          <Text style={titleStyle}>{current.title}</Text>
        </AlertDialog.Title>
        {current.message ? (
          <AlertDialog.Text>
            <Text style={messageStyle}>{current.message}</Text>
          </AlertDialog.Text>
        ) : null}
        <AlertDialog.ConfirmButton>
          <TextButton onClick={() => close(current.confirm.onPress)}>
            <Text style={buttonStyle}>{current.confirm.label}</Text>
          </TextButton>
        </AlertDialog.ConfirmButton>
        {current.cancel ? (
          <AlertDialog.DismissButton>
            <TextButton onClick={() => close(current.cancel?.onPress)}>
              <Text style={buttonStyle}>{current.cancel.label}</Text>
            </TextButton>
          </AlertDialog.DismissButton>
        ) : null}
      </AlertDialog>
    </Host>
  )
}
