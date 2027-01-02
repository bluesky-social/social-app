import {
  RefreshControl as BaseRefreshControl,
  type RefreshControlProps as BaseRefreshControlProps,
} from '@bsky.app/react-native-scroll-forwarder'

import {useHapticsDisabled} from '#/state/preferences/disable-haptics'
import {useTheme} from '#/alf'

export type RefreshControlProps = Omit<
  BaseRefreshControlProps,
  'tintColor' | 'disableHaptics'
>

/**
 * Use this instead of the one from `react-native`. On iOS it has a much shorter
 * trigger distance than the system control.
 */
export function RefreshControl(props: RefreshControlProps) {
  const t = useTheme()
  const hapticsDisabled = useHapticsDisabled()

  // ScrollView clones this with `style` and `children` on Android
  return (
    <BaseRefreshControl
      {...props}
      tintColor={t.atoms.text.color}
      disableHaptics={hapticsDisabled}
    />
  )
}
