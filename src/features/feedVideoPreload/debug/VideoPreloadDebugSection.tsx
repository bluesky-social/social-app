import {useEffect, useState} from 'react'
import {View} from 'react-native'
import {
  addVideoBudgetChangeListener,
  getVideoPreloadStateAsync,
  type VideoDebugOverrides,
  type VideoPreloadState,
} from '@bsky.app/video'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {Text} from '#/components/Typography'
import {device, useStorage} from '#/storage'
import {
  formatPreloadBudget,
  formatPreloadSummary,
  getVideoDebugOverrides,
  updateVideoDebugOverrides,
} from './state'

const TIERS = ['high', 'mid', 'low'] as const
const PRESSURES = ['normal', 'elevated', 'critical'] as const

/**
 * Dev-only controls for feed video preloading: force the device tier or
 * memory pressure, read native's preload state, and toggle the overlay. Not
 * translated, as only developers see it.
 */
export function VideoPreloadDebugSection() {
  const t = useTheme()
  const [overrides, setOverrides] = useState(getVideoDebugOverrides)
  const [state, setState] = useState<VideoPreloadState>()
  const [error, setError] = useState<string>()
  const [overlayEnabled, setOverlayEnabled] = useStorage(device, [
    'videoPreloadDebugOverlay',
  ])

  // Stable, as the effect below subscribes with it.
  const refresh = useNonReactiveCallback(() => {
    getVideoPreloadStateAsync().then(
      next => {
        setState(next)
        setError(undefined)
      },
      (e: unknown) => setError(String(e)),
    )
  })

  const override = (next: VideoDebugOverrides) => {
    setOverrides({...updateVideoDebugOverrides(next)})
    refresh()
  }

  useEffect(() => {
    refresh()
    const sub = addVideoBudgetChangeListener(() => refresh())
    return () => sub.remove()
  }, [refresh])

  return (
    <View style={[a.p_xl, a.gap_md]}>
      <Text style={[a.text_lg, a.font_semi_bold]}>Feed video preloading</Text>

      <Text style={[t.atoms.text_contrast_medium]}>
        Tier: {overrides.tier ?? 'device'}
      </Text>
      <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
        {TIERS.map(tier => (
          <Button
            key={tier}
            label={`Force ${tier} tier`}
            color={overrides.tier === tier ? 'primary' : 'secondary'}
            size="small"
            onPress={() => override({tier})}>
            <ButtonText>{tier}</ButtonText>
          </Button>
        ))}
        <Button
          label="Clear tier override"
          color="secondary"
          size="small"
          onPress={() => override({tier: undefined})}>
          <ButtonText>clear</ButtonText>
        </Button>
      </View>

      <Text style={[t.atoms.text_contrast_medium]}>
        Pressure: {overrides.pressure ?? 'device'}
      </Text>
      <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
        {PRESSURES.map(pressure => (
          <Button
            key={pressure}
            label={`Force ${pressure} pressure`}
            color={overrides.pressure === pressure ? 'primary' : 'secondary'}
            size="small"
            onPress={() => override({pressure})}>
            <ButtonText>{pressure}</ButtonText>
          </Button>
        ))}
        <Button
          label="Clear pressure override"
          color="secondary"
          size="small"
          onPress={() => override({pressure: undefined})}>
          <ButtonText>clear</ButtonText>
        </Button>
      </View>

      <View style={[a.gap_xs]}>
        {error ? (
          <Text testID="videoPreloadDebugSection-error">{error}</Text>
        ) : state ? (
          <>
            <Text testID="videoPreloadDebugSection-summary">
              {formatPreloadSummary(state)}
            </Text>
            <Text testID="videoPreloadDebugSection-budget">
              {formatPreloadBudget(state)}
            </Text>
          </>
        ) : (
          <Text>Loading…</Text>
        )}
      </View>

      <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
        <Button
          label="Refresh video preload state"
          color="secondary"
          size="small"
          onPress={refresh}>
          <ButtonText>Refresh</ButtonText>
        </Button>
        <Button
          testID="videoPreloadDebugOverlayToggle"
          label="Toggle video preload overlay"
          color={overlayEnabled ? 'primary' : 'secondary'}
          size="small"
          onPress={() => setOverlayEnabled(!overlayEnabled)}>
          <ButtonText>
            {overlayEnabled ? 'Hide overlay' : 'Show overlay'}
          </ButtonText>
        </Button>
      </View>
    </View>
  )
}
