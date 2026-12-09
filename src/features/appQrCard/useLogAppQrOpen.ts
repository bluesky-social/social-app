import {useEffect, useEffectEvent} from 'react'

import {useAnalytics} from '#/analytics'
import {getAppQrOpenType} from './urls'

/**
 * Logs `appQrCard:open` when the app is opened, via a universal/app link, from
 * a URL encoded in the QR card. Phones without the app are redirected to their
 * app store by bskyweb and never get here.
 */
export function useLogAppQrOpen(linkingUrl: string | null) {
  const ax = useAnalytics()

  const log = useEffectEvent((url: string) => {
    const context = getAppQrOpenType(url)
    if (context) ax.metric('appQrCard:open', {context})
  })

  useEffect(() => {
    if (linkingUrl) log(linkingUrl)
  }, [linkingUrl])
}
