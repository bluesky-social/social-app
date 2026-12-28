import {useLingui} from '@lingui/react/macro'

import {isNetworkError} from '#/lib/strings/errors'
import {logger} from '#/logger'
import * as Toast from '#/components/Toast'
import {copyImageToClipboard} from './manip'

/**
 * Same as `copyImageToClipboard`, but also shows a toast.
 */
export function useCopyImageToClipboard() {
  const {t: l} = useLingui()
  return async (uri: string) => {
    try {
      await copyImageToClipboard({uri})
      Toast.show(l`Image copied`)
    } catch (e) {
      if (!isNetworkError(e)) {
        logger.error('Failed to copy image', {safeMessage: e})
      }
      Toast.show(l`Failed to copy image`, {type: 'error'})
    }
  }
}
