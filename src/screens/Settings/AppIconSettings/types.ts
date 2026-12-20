import {type ImageSource} from 'expo-image'

/**
 * Must match the keys of the `@bsky.app/expo-dynamic-app-icon` plugin config
 * in app.config.js.
 */
type AlternateAppIcon =
  | 'default_dark'
  | 'core_aurora'
  | 'core_bonfire'
  | 'core_sunrise'
  | 'core_sunset'
  | 'core_midnight'
  | 'core_flat_blue'
  | 'core_flat_white'
  | 'core_flat_black'
  | 'core_classic'

declare module '@bsky.app/expo-dynamic-app-icon' {
  interface Register {
    iconName: AlternateAppIcon
  }
}

/**
 * `default_light` is the primary icon, which the native module calls `null`.
 */
export type AppIconId = 'default_light' | AlternateAppIcon

export type AppIconSet = {
  id: AppIconId
  name: string
  iosImage: () => ImageSource
  androidImage: () => ImageSource
}
