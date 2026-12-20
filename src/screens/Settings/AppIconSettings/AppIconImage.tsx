import {AppIcon} from '@bsky.app/expo-dynamic-app-icon'

import {type AppIconSet} from '#/screens/Settings/AppIconSettings/types'
import {useTheme} from '#/alf'

/**
 * The icon as the home screen shows it: rendered with its glass and dark
 * variant on iOS, and in the device's icon shape on Android.
 */
export function AppIconImage({icon, size}: {icon: AppIconSet; size: number}) {
  const t = useTheme()
  return (
    <AppIcon
      name={icon.id === 'default_light' ? null : icon.id}
      size={size}
      appearance={t.scheme}
    />
  )
}
