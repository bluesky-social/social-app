import {useSyncExternalStore} from 'react'
import {AlertDialog, Host, Text, TextButton} from '@expo/ui/jetpack-compose'
import {nanoid} from 'nanoid/non-secure'

import {atoms as a, useTheme} from '#/alf'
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
 * Renders alerts queued by `show()`. Mount once at the app root.
 */
export function AlertOutlet() {
  const t = useTheme()
  const current = useSyncExternalStore(subscribe, getCurrent)

  if (!current) return null

  const close = (callback?: () => void) => {
    setQueue(queue.filter(alert => alert.id !== current.id))
    callback?.()
  }

  return (
    <Host key={current.id} colorScheme={t.scheme} style={a.absolute}>
      <AlertDialog onDismissRequest={() => close(current.cancel?.onPress)}>
        <AlertDialog.Title>
          <Text>{current.title}</Text>
        </AlertDialog.Title>
        {current.message ? (
          <AlertDialog.Text>
            <Text>{current.message}</Text>
          </AlertDialog.Text>
        ) : null}
        <AlertDialog.ConfirmButton>
          <TextButton onClick={() => close(current.confirm.onPress)}>
            <Text>{current.confirm.label}</Text>
          </TextButton>
        </AlertDialog.ConfirmButton>
        {current.cancel ? (
          <AlertDialog.DismissButton>
            <TextButton onClick={() => close(current.cancel?.onPress)}>
              <Text>{current.cancel.label}</Text>
            </TextButton>
          </AlertDialog.DismissButton>
        ) : null}
      </AlertDialog>
    </Host>
  )
}
