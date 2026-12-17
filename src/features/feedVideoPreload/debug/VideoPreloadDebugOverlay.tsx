import {useEffect, useState} from 'react'
import {View} from 'react-native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {getVideoPreloadStateAsync} from '@bsky.app/video'

import {atoms as a} from '#/alf'
import {Text} from '#/components/Typography'
import {device, useStorage} from '#/storage'
import {formatPreloadBudget, formatPreloadSummary} from './state'

const POLL_INTERVAL_MS = 1e3

/**
 * Dev-only readout of native's preload state, drawn over the app while it's
 * turned on in the developer options. Its text has stable test IDs so
 * automated checks can read it from the accessibility tree.
 */
export function VideoPreloadDebugOverlay() {
  const [enabled] = useStorage(device, ['videoPreloadDebugOverlay'])
  return enabled ? <Overlay /> : null
}

function Overlay() {
  const insets = useSafeAreaInsets()
  const [summary, setSummary] = useState('video loading')
  const [budget, setBudget] = useState<string>()

  useEffect(() => {
    let cancelled = false
    const poll = () => {
      getVideoPreloadStateAsync().then(
        state => {
          if (cancelled) return
          setSummary(formatPreloadSummary(state))
          setBudget(formatPreloadBudget(state))
        },
        (e: unknown) => {
          if (cancelled) return
          setSummary(`video error=${String(e)}`)
          setBudget(undefined)
        },
      )
    }
    poll()
    const interval = setInterval(poll, POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [])

  return (
    <View
      pointerEvents="none"
      testID="videoPreloadDebugOverlay"
      style={[
        a.absolute,
        a.px_sm,
        a.py_xs,
        a.rounded_sm,
        {
          top: insets.top + 4,
          left: 8,
          right: 8,
          backgroundColor: 'rgba(0, 0, 0, 0.7)',
        },
      ]}>
      <Text
        testID="videoPreloadDebugOverlay-summary"
        style={[a.text_2xs, {color: 'white'}]}>
        {summary}
      </Text>
      {budget && (
        <Text
          testID="videoPreloadDebugOverlay-budget"
          style={[a.text_2xs, {color: 'white'}]}>
          {budget}
        </Text>
      )}
    </View>
  )
}
