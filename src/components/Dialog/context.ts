import {createContext, useContext, useLayoutEffect, useState} from 'react'
import {BottomSheetSnapPoint} from '@bsky.app/bottom-sheet/src/BottomSheet.types'

import {
  type DialogContextProps,
  type DialogControlProps,
  type DialogControlRefProps,
  type DialogOuterProps,
} from '#/components/Dialog/types'
import {IS_DEV} from '#/env'

export const Context = createContext<DialogContextProps>({
  close: () => {},
  isNativeDialog: false,
  availableWidth: undefined,
  presentationBottomOffset: 0,
  isNativePopover: false,
  nativeSnapPoint: BottomSheetSnapPoint.Hidden,
  disableDrag: false,
  preventDismiss: false,
  setDisableDrag: () => {},
  isWithinDialog: false,
  isHeightConstrained: false,
  setContentScrollViewTag: () => {},
})
Context.displayName = 'DialogContext'

export function useDialogContext() {
  return useContext(Context)
}

type OpenOptions = Parameters<DialogControlRefProps['open']>[0]

/**
 * Opens requested before any `Dialog.Outer` was attached to the control,
 * keyed by the control's ref.
 */
const queuedOpens = new WeakMap<object, {options: OpenOptions}>()

let nextControlId = 0

export function createDialogControl(): DialogOuterProps['control'] {
  const id = `dialog-${nextControlId++}`
  const ref: DialogControlProps['ref'] = {current: null}
  return {
    id,
    ref,
    open: options => {
      if (ref.current) {
        ref.current.open(options)
        return
      }
      /*
       * The Outer this opens can mount in the same update as the open, e.g.
       * a menu whose items only render once it has been opened. The first
       * Outer to attach before the next task presents it; after that the
       * open is dropped, so an Outer that mounts later doesn't pop open.
       */
      const queued = {
        // A press event's currentTarget is cleared once its handlers return
        options:
          options && 'currentTarget' in options
            ? {...options, currentTarget: options.currentTarget}
            : options,
      }
      queuedOpens.set(ref, queued)
      setTimeout(() => {
        if (queuedOpens.get(ref) !== queued) return
        queuedOpens.delete(ref)
        if (IS_DEV) {
          console.warn(
            'Attempted to open a dialog control that was not attached to a dialog!\n' +
              'Please ensure that the Dialog is mounted when calling open',
          )
        }
      })
    },
    close: cb => {
      if (ref.current) {
        ref.current.close(cb)
      } else {
        queuedOpens.delete(ref)
      }
    },
  }
}

export function useDialogControl(): DialogOuterProps['control'] {
  const [control] = useState(createDialogControl)
  return control
}

/**
 * Presents an open that was requested before this Outer attached to the
 * control. Call after attaching the handle to `control.ref`.
 */
export function useQueuedOpen(control: DialogControlProps) {
  useLayoutEffect(() => {
    const queued = queuedOpens.get(control.ref)
    if (!queued) return
    queuedOpens.delete(control.ref)
    control.ref.current?.open(queued.options)
  }, [control.ref])
}
