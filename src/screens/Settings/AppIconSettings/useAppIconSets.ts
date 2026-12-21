import {useLingui} from '@lingui/react/macro'

import {type AppIconSet} from '#/screens/Settings/AppIconSettings/types'

export function useAppIconSets() {
  const {t: l} = useLingui()

  const defaults = [
    {
      id: 'default_light',
      name: l({context: 'Name of app icon variant', message: 'Light'}),
    },
    {
      id: 'default_dark',
      name: l({context: 'Name of app icon variant', message: 'Dark'}),
    },
  ] satisfies AppIconSet[]

  /**
   * Bluesky+
   */
  const core = [
    {
      id: 'core_aurora',
      name: l({context: 'Name of app icon variant', message: 'Aurora'}),
    },
    // {id: 'core_bonfire', name: l({context: 'Name of app icon variant', message: 'Bonfire'})},
    {
      id: 'core_sunrise',
      name: l({context: 'Name of app icon variant', message: 'Sunrise'}),
    },
    {
      id: 'core_sunset',
      name: l({context: 'Name of app icon variant', message: 'Sunset'}),
    },
    {
      id: 'core_midnight',
      name: l({context: 'Name of app icon variant', message: 'Midnight'}),
    },
    {
      id: 'core_flat_blue',
      name: l({context: 'Name of app icon variant', message: 'Flat Blue'}),
    },
    {
      id: 'core_flat_white',
      name: l({context: 'Name of app icon variant', message: 'Flat White'}),
    },
    {
      id: 'core_flat_black',
      name: l({context: 'Name of app icon variant', message: 'Flat Black'}),
    },
    {
      id: 'core_classic',
      name: l({
        context: 'Name of app icon variant',
        message: 'Bluesky Classic™',
      }),
    },
  ] satisfies AppIconSet[]

  return {defaults, core}
}
