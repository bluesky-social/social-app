import {useEffect} from 'react'

import {overrideViewportMeta} from '#/lib/viewportMeta'
import {IS_WEB_MOBILE_IOS} from '#/env'

/**
 * iOS Safari zooms in when a text input with `font-size < 16px` gains focus.
 * To avoid that while still allowing users to pinch-zoom for accessibility, we
 * only pin `maximum-scale=1` while a text input is focused and restore the
 * original viewport on blur.
 *
 * Listeners run in the capture phase so we update the viewport before iOS
 * commits to auto-zooming the input.
 */
export function useViewportZoomLock({enabled} = {enabled: true}) {
  useEffect(() => {
    if (!IS_WEB_MOBILE_IOS) return
    if (!enabled) return

    let release: (() => void) | undefined

    const onFocus = (e: FocusEvent) => {
      if (isTextInput(e.target) && !release) {
        release = overrideViewportMeta({'maximum-scale': '1'})
      }
    }

    const onBlur = (e: FocusEvent) => {
      if (isTextInput(e.target)) {
        release?.()
        release = undefined
      }
    }

    document.addEventListener('focus', onFocus, true)
    document.addEventListener('blur', onBlur, true)

    return () => {
      document.removeEventListener('focus', onFocus, true)
      document.removeEventListener('blur', onBlur, true)
      release?.()
    }
  }, [enabled])
}

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
])

function isTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has(target.type)
  }
  return false
}
