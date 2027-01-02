import {
  RefreshControl as BaseRefreshControl,
  type RefreshControlProps as BaseRefreshControlProps,
} from '@bsky.app/react-native-scroll-forwarder'
import {useLingui} from '@lingui/react/macro'

import {useHapticsDisabled} from '#/state/preferences/disable-haptics'
import {useTheme} from '#/alf'
import {IS_IOS} from '#/env'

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
  const {t: l} = useLingui()
  const hapticsDisabled = useHapticsDisabled()

  // ScrollView clones this with `style` and `children` on Android
  return (
    // oxlint-disable-next-line react-native-a11y/has-accessibility-hint -- only ever announced
    <BaseRefreshControl
      // On Android, this would label the whole list, as it's inside this
      accessibilityLabel={
        IS_IOS
          ? l({
              message: 'Refreshing',
              comment:
                'Announced by VoiceOver when its scroll gesture refreshes a list.',
            })
          : undefined
      }
      {...props}
      tintColor={t.atoms.text_contrast_medium.color}
      disableHaptics={hapticsDisabled}
    />
  )
}
