import * as SystemUI from 'expo-system-ui'
import {type Theme} from '@bsky.app/alf'

import {logger} from '#/logger'
import {IS_ANDROID} from '#/env'

export function setSystemUITheme(themeType: 'theme' | 'lightbox', t: Theme) {
  if (IS_ANDROID) {
    const color = themeType === 'theme' ? t.atoms.bg.backgroundColor : 'black'
    // Rejects with 'The current activity is no longer available' - no big deal
    SystemUI.setBackgroundColorAsync(color).catch(error => {
      logger.debug('Could not set system UI theme', {safeMessage: error})
    })
  }
}
